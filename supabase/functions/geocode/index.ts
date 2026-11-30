// POST /functions/v1/geocode (user JWT). Free maps backend for the app, so no map key ships in the client:
//   {action:"reverse", lat, lng} -> {address, city, pincode, ward, sublocality, portal}
//   {action:"search", q, lat?, lng?} -> {results:[{label, lat, lng}]}   (max 5, Bengaluru bias)
// Errors: 400 invalid_request, 401 not signed in, 429 rate_limited (daily limit), 503 provider_busy.
// Data: OpenStreetMap contributors (ODbL) via Nominatim and Photon; the app must show that attribution.
import { handleGeocode } from "../_shared/geo/handler.ts";
import { dbReverseCache } from "../_shared/geo/cache.ts";
import { nominatimReverse } from "../_shared/geo/nominatim.ts";
import { photonSearch } from "../_shared/geo/photon.ts";
import { createThrottle } from "../_shared/geo/throttle.ts";
import { consumeGeocodeUsage, geocodeLimitFromEnv } from "../_shared/geo/usage.ts";

const env = (name: string) => Deno.env.get(name);
const url = env("SUPABASE_URL") ?? "";
const service = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const userAgent = env("GEOCODE_USER_AGENT") || undefined;
const limit = geocodeLimitFromEnv(env);

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const deps = {
  reverse: nominatimReverse({ userAgent }),
  search: photonSearch({ userAgent }),
  cache: dbReverseCache({ url, serviceKey: service }),
  throttle: createThrottle(), // Nominatim: 1 request/second per instance
  consume: (userId: string) => consumeGeocodeUsage({ url, serviceKey: service }, userId, limit),
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!service) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);

  // The caller (verify_jwt already checked the token is valid).
  const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: service, authorization: request.headers.get("authorization") ?? "" } });
  const user = who.ok ? await who.json() as { id: string } : null;
  if (!user?.id) return json({ error: "not signed in" }, 401);

  const body = await request.json().catch(() => null);
  try {
    const out = await handleGeocode(user.id, body, deps);
    return json(out.body, out.status);
  } catch {
    return json({ error: "internal_error" }, 500);
  }
});
