import type { Fetch } from "./types.ts";

// Per-user daily cap on geocode provider calls, via public.consume_geocode_usage (same pattern as converse).
export const DEFAULT_GEOCODE_DAILY_LIMIT = 200;

export function geocodeLimitFromEnv(env: (name: string) => string | undefined): number {
  const raw = env("GEOCODE_DAILY_LIMIT");
  const n = Number(raw);
  return raw && Number.isInteger(n) && n > 0 ? n : DEFAULT_GEOCODE_DAILY_LIMIT;
}

/** Atomically counts one call; false when the user is over the limit. */
export async function consumeGeocodeUsage(
  config: { url: string; serviceKey: string; fetch?: Fetch },
  userId: string,
  limit: number,
): Promise<boolean> {
  const res = await (config.fetch ?? fetch)(`${config.url}/rest/v1/rpc/consume_geocode_usage`, {
    method: "POST",
    headers: { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`, "content-type": "application/json" },
    body: JSON.stringify({ p_user: userId, p_limit: limit }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`consume_geocode_usage ${res.status}`);
  const [row] = await res.json() as { allowed: boolean }[];
  if (!row) throw new Error("consume_geocode_usage returned no row");
  return row.allowed;
}
