// POST /functions/v1/geocode (user JWT). Free maps backend for the app, so no map key ships in the client:
//   {action:"reverse", lat, lng} -> {address, city, pincode, ward, sublocality, portal}
//   {action:"search", q, lat?, lng?} -> {results:[{label, lat, lng}]}   (max 5, Bengaluru bias)
// Errors: 400 invalid_request, 401 not signed in, 413 payload_too_large, 429 rate_limited (daily limit),
// 503 provider_busy. Data: OpenStreetMap contributors (ODbL) via Nominatim and Photon; the app must show that attribution.
import { createGeocodeHandler } from "../_shared/handlers/geocode.ts";
import { dbReverseCache } from "../_shared/geo/cache.ts";
import { nominatimReverse } from "../_shared/geo/nominatim.ts";
import { photonSearch } from "../_shared/geo/photon.ts";
import { createThrottle } from "../_shared/geo/throttle.ts";
import { consumeGeocodeUsage, geocodeLimitFromEnv } from "../_shared/geo/usage.ts";

const env = (name: string) => Deno.env.get(name);
const url = env("SUPABASE_URL") ?? "";
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const userAgent = env("GEOCODE_USER_AGENT") || undefined;
const limit = geocodeLimitFromEnv(env);

Deno.serve(createGeocodeHandler({
  url,
  serviceKey,
  geo: {
    reverse: nominatimReverse({ userAgent }),
    search: photonSearch({ userAgent }),
    cache: dbReverseCache({ url, serviceKey }),
    throttle: createThrottle(), // Nominatim: 1 request/second per instance
    consume: (userId) => consumeGeocodeUsage({ url, serviceKey }, userId, limit),
  },
}));
