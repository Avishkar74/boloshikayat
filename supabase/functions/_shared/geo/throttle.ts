import { GeoProviderError } from "./types.ts";

// Keeps provider calls at least `minIntervalMs` apart (Nominatim: 1 request/second). Slots are reserved
// synchronously, so concurrent requests queue in order. A request that would wait longer than `maxWaitMs`
// is refused (the caller answers 503 provider_busy) instead of piling up.
// Scope: one Edge Function instance. With several instances the DB cache is what keeps the total low.

export type Throttle = { run<T>(provider: string, fn: () => Promise<T>): Promise<T> };

export function createThrottle(opts: {
  minIntervalMs?: number;
  maxWaitMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
} = {}): Throttle {
  const minInterval = opts.minIntervalMs ?? 1100; // a little over 1 s for clock jitter
  const maxWait = opts.maxWaitMs ?? 5000;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let nextSlot = 0;
  return {
    async run(provider, fn) {
      const t = now();
      const slot = Math.max(t, nextSlot);
      if (slot - t > maxWait) throw new GeoProviderError(provider, 429, "local throttle queue full");
      nextSlot = slot + minInterval;
      if (slot > t) await sleep(slot - t);
      return fn();
    },
  };
}
