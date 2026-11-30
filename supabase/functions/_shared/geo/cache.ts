import type { Fetch } from "./types.ts";

// Reverse-geocode cache in public.geocode_cache (service role only), keyed by lat/lng rounded to 4 decimals
// (about 11 m), 30 day TTL. A cache failure never fails the request: it only costs a provider call.

export const CACHE_TTL_DAYS = 30;
const CACHE_TIMEOUT_MS = 3000;
export type CachedReverse = { address: string; city: string; pincode: string | null; sublocality: string | null; ward: string | null };

export type ReverseCache = {
  get(lat: number, lng: number): Promise<CachedReverse | null>;
  put(lat: number, lng: number, value: CachedReverse): Promise<void>;
};

export const cacheKey = (lat: number, lng: number) => ({ lat_e4: Math.round(lat * 1e4), lng_e4: Math.round(lng * 1e4) });

export function dbReverseCache(config: { url: string; serviceKey: string; fetch?: Fetch; now?: () => Date }): ReverseCache {
  const f = config.fetch ?? fetch;
  const now = config.now ?? (() => new Date());
  const headers = { apikey: config.serviceKey, authorization: `Bearer ${config.serviceKey}`, "content-type": "application/json" };
  return {
    async get(lat, lng) {
      try {
        const k = cacheKey(lat, lng);
        const q = `lat_e4=eq.${k.lat_e4}&lng_e4=eq.${k.lng_e4}&expires_at=gt.${encodeURIComponent(now().toISOString())}&select=result`;
        const res = await f(`${config.url}/rest/v1/geocode_cache?${q}`, { headers, signal: AbortSignal.timeout(CACHE_TIMEOUT_MS) });
        if (!res.ok) return null;
        const [row] = await res.json() as { result: CachedReverse }[];
        return row?.result ?? null;
      } catch {
        return null;
      }
    },
    async put(lat, lng, value) {
      try {
        const t = now();
        const expires = new Date(t.getTime() + CACHE_TTL_DAYS * 86_400_000);
        await f(`${config.url}/rest/v1/geocode_cache`, {
          method: "POST",
          headers: { ...headers, prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({ ...cacheKey(lat, lng), result: value, fetched_at: t.toISOString(), expires_at: expires.toISOString() }),
          signal: AbortSignal.timeout(CACHE_TIMEOUT_MS),
        });
      } catch { /* the cache is best effort */ }
    },
  };
}
