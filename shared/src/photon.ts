// Photon (komoot): place search and reverse geocoding on OpenStreetMap data; attribution
// "© OpenStreetMap contributors". The app calls it straight from the device, because the public instance
// answers 403 to Supabase's servers (TRD decision 29).

export const PHOTON_URL = "https://photon.komoot.io/api/";
export const PHOTON_REVERSE_URL = "https://photon.komoot.io/reverse";
/** Greater Bengaluru, as minLon,minLat,maxLon,maxLat. */
export const BENGALURU_BBOX = [77.35, 12.78, 77.85, 13.25] as const;
export const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };
export const MAX_RESULTS = 5;

export type PlaceHit = { label: string; lat: number; lng: number };
export type PhotonPlace = {
  address: string; city: string; pincode: string | null; sublocality: string | null;
  state: string; county: string; country: string; // country is the ISO code, e.g. "IN"
};

type PhotonFeature = { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> };

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const features = (data: unknown) => ((data ?? {}) as { features?: PhotonFeature[] }).features ?? [];

function labelOf(p: Record<string, unknown>): string {
  const street = [str(p.housenumber), str(p.street)].filter(Boolean).join(" ");
  const parts = [str(p.name), street, str(p.district) || str(p.locality), str(p.city), str(p.state), str(p.postcode)].filter(Boolean);
  return parts.filter((x, i) => parts.indexOf(x) === i).join(", ");
}

export function photonSearchUrl(q: string, near: { lat: number; lng: number } = BENGALURU_CENTER, base: string = PHOTON_URL): string {
  const qs = new URLSearchParams({
    q, limit: String(MAX_RESULTS), lang: "en", lat: String(near.lat), lon: String(near.lng), bbox: BENGALURU_BBOX.join(","),
  });
  return `${base}?${qs}`;
}

export const photonReverseUrl = (lat: number, lng: number): string =>
  `${PHOTON_REVERSE_URL}?${new URLSearchParams({ lat: String(lat), lon: String(lng), lang: "en", limit: "1" })}`;

export function parsePhoton(data: unknown): PlaceHit[] {
  const seen = new Set<string>();
  const hits: PlaceHit[] = [];
  for (const f of features(data)) {
    const [lng, lat] = f.geometry?.coordinates ?? [];
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    const label = labelOf(f.properties ?? {});
    const key = `${label}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (!label || seen.has(key)) continue;
    seen.add(key);
    hits.push({ label, lat, lng });
    if (hits.length === MAX_RESULTS) break;
  }
  return hits;
}

/** The nearest place to a point; every field empty when Photon knows nothing there. */
export function parsePhotonReverse(data: unknown): PhotonPlace {
  const p = features(data)[0]?.properties ?? {};
  const pin = str(p.postcode).replace(/\s+/g, "");
  return {
    address: labelOf(p),
    city: str(p.city) || str(p.county) || str(p.state),
    pincode: /^\d{6}$/.test(pin) ? pin : null,
    sublocality: str(p.district) || str(p.locality) || null,
    state: str(p.state),
    county: str(p.county),
    country: str(p.countrycode).toUpperCase(),
  };
}
