import { portalForCoordinates, wardAt } from "../../../../shared/src/index.ts";
import { BENGALURU_CENTER } from "./photon.ts";
import type { CachedReverse, ReverseCache } from "./cache.ts";
import type { Throttle } from "./throttle.ts";
import { GeoProviderError, type PlaceSearcher, type ReverseGeocoder } from "./types.ts";

// The `geocode` request logic, free of Deno and Supabase so it can be tested with fakes.
// Order for reverse: validate -> cache -> daily limit -> throttle -> Nominatim -> ward/portal -> cache.
// Cache hits are free and do not count against the daily limit; every provider call does.

export type GeocodeDeps = {
  reverse: ReverseGeocoder;
  search: PlaceSearcher;
  cache: ReverseCache;
  throttle: Throttle;
  /** false when the user is over the daily limit. */
  consume: (userId: string) => Promise<boolean>;
};

export type Reply = { status: number; body: unknown };
const reply = (status: number, body: unknown): Reply => ({ status, body });
const bad = (msg: string) => reply(400, { error: "invalid_request", message: msg });

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const inRange = (lat: number, lng: number) => lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

/** The BBMP ward from the polygons; outside them, the nearby locality text from the geocoder (ward-ish). */
export function withWard(geo: Omit<CachedReverse, "ward">, lat: number, lng: number): CachedReverse {
  const polygon = wardAt(lat, lng);
  return {
    ...geo,
    city: polygon ? "Bengaluru" : geo.city,
    ward: polygon ? polygon.name : geo.sublocality,
  };
}

export async function handleGeocode(userId: string, body: unknown, deps: GeocodeDeps): Promise<Reply> {
  const b = (body ?? {}) as Record<string, unknown>;

  if (b.action === "reverse") {
    if (!isNum(b.lat) || !isNum(b.lng) || !inRange(b.lat, b.lng)) return bad("lat and lng must be valid coordinates");
    const { lat, lng } = b;
    const respond = (r: CachedReverse) => reply(200, { ...r, portal: portalForCoordinates(lat, lng) });

    const cached = await deps.cache.get(lat, lng);
    if (cached) return respond(cached);
    return guarded(userId, deps, async () => {
      const geo = await deps.throttle.run("nominatim", () => deps.reverse.reverse(lat, lng));
      const result = withWard({ address: geo.address, city: geo.city, pincode: geo.pincode, sublocality: geo.sublocality }, lat, lng);
      if (result.address) await deps.cache.put(lat, lng, result); // "unable to geocode" answers are not worth 30 days
      return respond(result);
    });
  }

  if (b.action === "search") {
    const q = typeof b.q === "string" ? b.q.trim().replace(/\s+/g, " ") : "";
    if (q.length < 3 || q.length > 200) return bad("q must be 3 to 200 characters");
    if ((b.lat !== undefined && !isNum(b.lat)) || (b.lng !== undefined && !isNum(b.lng))) return bad("lat and lng must be numbers");
    const bias = isNum(b.lat) && isNum(b.lng) && inRange(b.lat, b.lng) ? { lat: b.lat, lng: b.lng } : BENGALURU_CENTER;
    return guarded(userId, deps, async () => reply(200, { results: await deps.search.search(q, bias) }));
  }

  return bad("action must be 'reverse' or 'search'");
}

async function guarded(userId: string, deps: GeocodeDeps, run: () => Promise<Reply>): Promise<Reply> {
  let allowed: boolean;
  try {
    allowed = await deps.consume(userId);
  } catch {
    return reply(503, { error: "provider_busy" }); // cannot prove the user is under the limit: fail closed
  }
  if (!allowed) return reply(429, { error: "rate_limited" });
  try {
    return await run();
  } catch (e) {
    if (e instanceof GeoProviderError) {
      console.error(`geocode: ${e.provider} answered ${e.status}`); // no message: it can echo the user's query
      return reply(503, { error: "provider_busy" });
    }
    throw e;
  }
}
