import { type Fetch, getJson, type PlaceSearcher, type SearchHit } from "./types.ts";
import { DEFAULT_USER_AGENT } from "./nominatim.ts";

// Place search through the public Photon instance (komoot), OSM data: attribution "© OpenStreetMap contributors".
// Photon asks for fair use (no heavy automated traffic); the handler applies a per-user daily limit.

export const PHOTON_URL = "https://photon.komoot.io/api/";
/** Greater Bengaluru, as minLon,minLat,maxLon,maxLat. */
export const BENGALURU_BBOX = [77.35, 12.78, 77.85, 13.25] as const;
export const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };
export const MAX_RESULTS = 5;

type PhotonFeature = { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function parsePhoton(data: unknown): SearchHit[] {
  const features = ((data ?? {}) as { features?: PhotonFeature[] }).features ?? [];
  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const f of features) {
    const [lng, lat] = f.geometry?.coordinates ?? [];
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const p = f.properties ?? {};
    const street = [str(p.housenumber), str(p.street)].filter(Boolean).join(" ");
    const parts = [str(p.name), street, str(p.district) || str(p.locality), str(p.city), str(p.state), str(p.postcode)].filter(Boolean);
    const label = parts.filter((x, i) => parts.indexOf(x) === i).join(", ");
    const key = `${label}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (!label || seen.has(key)) continue;
    seen.add(key);
    hits.push({ label, lat, lng });
    if (hits.length === MAX_RESULTS) break;
  }
  return hits;
}

export function photonSearch(opts: { userAgent?: string; fetch?: Fetch; baseUrl?: string } = {}): PlaceSearcher {
  const f = opts.fetch ?? fetch;
  const headers = { "user-agent": opts.userAgent || DEFAULT_USER_AGENT, accept: "application/json" };
  return {
    async search(q, bias) {
      const qs = new URLSearchParams({
        q, limit: String(MAX_RESULTS), lang: "en", lat: String(bias.lat), lon: String(bias.lng), bbox: BENGALURU_BBOX.join(","),
      });
      return parsePhoton(await getJson("photon", f, `${opts.baseUrl ?? PHOTON_URL}?${qs}`, headers));
    },
  };
}
