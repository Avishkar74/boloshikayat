// Tells the database the worker is alive, so the app can say so when a queued complaint is waiting for nobody
// (TRD decision 35). It runs on its own timer, never inside the job loop: a long form fill must not look like
// a dead worker. A failed beat is logged once until one succeeds again; it never stops the worker.

export type HeartbeatDeps = {
  beat: () => Promise<void>;
  intervalMs: number;
  signal: AbortSignal;
  log?: (message: string) => void;
};

export function startHeartbeat({ beat, intervalMs, signal, log = console.error }: HeartbeatDeps): void {
  let failing = false;
  const tick = async () => {
    try {
      await beat();
      failing = false;
    } catch (e) {
      if (!failing) log(`heartbeat failed: ${(e as Error).message}`);
      failing = true;
    }
  };
  void tick();
  const timer = setInterval(() => { void tick(); }, intervalMs);
  timer.unref();
  signal.addEventListener("abort", () => clearInterval(timer), { once: true });
}
