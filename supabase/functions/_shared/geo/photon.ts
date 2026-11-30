import { parsePhoton, photonSearchUrl } from "../../../../shared/src/index.ts";
import { type Fetch, getJson, type PlaceSearcher } from "./types.ts";
import { DEFAULT_USER_AGENT } from "./nominatim.ts";

// Server-side Photon adapter. The app no longer uses it: the public instance answers 403 to Supabase's servers
// (TRD decision 29). Kept behind the PlaceSearcher port for a self-hosted or keyed instance.

export { BENGALURU_BBOX, BENGALURU_CENTER, MAX_RESULTS, parsePhoton, PHOTON_URL } from "../../../../shared/src/index.ts";

export function photonSearch(opts: { userAgent?: string; fetch?: Fetch; baseUrl?: string } = {}): PlaceSearcher {
  const f = opts.fetch ?? fetch;
  const headers = { "user-agent": opts.userAgent || DEFAULT_USER_AGENT, accept: "application/json" };
  return {
    async search(q, bias) {
      return parsePhoton(await getJson("photon", f, photonSearchUrl(q, bias, opts.baseUrl), headers));
    },
  };
}
