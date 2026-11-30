import { type Fetch, getJson, type ReverseGeo, type ReverseGeocoder } from "./types.ts";

// Reverse geocoding through the public Nominatim instance. Usage policy
// (https://operations.osmfoundation.org/policies/nominatim/): max 1 request/second, a descriptive
// User-Agent, cache results, no bulk use, attribution "© OpenStreetMap contributors" (ODbL) in the UI.

export const NOMINATIM_URL = "https://nominatim.openstreetmap.org/reverse";
export const DEFAULT_USER_AGENT = "BoloShikayat/1.0 (hackathon)";

type NominatimAddress = Record<string, string | undefined>;
type NominatimReverse = { display_name?: string; address?: NominatimAddress; error?: string };

const first = (a: NominatimAddress, keys: string[]) => keys.map((k) => a[k]?.trim()).find((v) => v) ?? null;

export function parseNominatim(data: unknown): ReverseGeo {
  const d = (data ?? {}) as NominatimReverse;
  const a = d.address ?? {};
  const pin = (a.postcode ?? "").replace(/\s+/g, "");
  return {
    address: d.display_name?.trim() ?? "",
    city: first(a, ["city", "town", "village", "municipality", "state_district", "county"]) ?? "",
    pincode: /^\d{6}$/.test(pin) ? pin : null,
    sublocality: first(a, ["suburb", "neighbourhood", "city_district", "quarter"]),
  };
}

export function nominatimReverse(opts: { userAgent?: string; fetch?: Fetch; baseUrl?: string } = {}): ReverseGeocoder {
  const f = opts.fetch ?? fetch;
  const headers = { "user-agent": opts.userAgent || DEFAULT_USER_AGENT, "accept-language": "en", accept: "application/json" };
  return {
    async reverse(lat, lng) {
      const qs = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lng), zoom: "18", addressdetails: "1", "accept-language": "en" });
      const data = await getJson("nominatim", f, `${opts.baseUrl ?? NOMINATIM_URL}?${qs}`, headers);
      return parseNominatim(data);
    },
  };
}
