import type { Fetch } from "../ai/ports.ts";
import { type GeocodeDeps, handleGeocode } from "../geo/handler.ts";
import { authenticate, errorTag, json, postOnly, readJson } from "../http/common.ts";

// POST /functions/v1/geocode (user JWT). See geo/handler.ts for the request logic; this adds the HTTP edge.

export type GeocodeHttpDeps = { url: string; serviceKey: string; geo: GeocodeDeps; fetch?: Fetch; log?: (message: string) => void };

export function createGeocodeHandler(deps: GeocodeHttpDeps) {
  const log = deps.log ?? console.error;
  return postOnly(async (request) => {
    if (!deps.serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);
    const auth = await authenticate(request, { url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch });
    if ("response" in auth) return auth.response;
    const body = await readJson(request, 4096);
    if (!body.ok) return body.response;
    try {
      const out = await handleGeocode(auth.caller.id, body.value, deps.geo);
      return json(out.body, out.status);
    } catch (e) {
      log(`geocode: failed (${errorTag(e)})`);
      return json({ error: "internal_error" }, 500);
    }
  }, "geocode", log);
}
