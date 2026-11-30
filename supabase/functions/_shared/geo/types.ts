import type { Fetch } from "../ai/ports.ts";

// Provider-neutral ports for the `geocode` function. Nominatim (reverse) and Photon (search) are adapters;
// a Google adapter can implement the same two interfaces later without touching the handler.

export type { Fetch };

/** What a reverse geocoder knows about a point. The handler adds the ward and the portal. */
export type ReverseGeo = {
  address: string;
  city: string;
  pincode: string | null;
  sublocality: string | null;
};

export type SearchHit = { label: string; lat: number; lng: number };

export interface ReverseGeocoder {
  reverse(lat: number, lng: number): Promise<ReverseGeo>;
}

export interface PlaceSearcher {
  search(q: string, bias: { lat: number; lng: number }): Promise<SearchHit[]>;
}

/** A provider refusal or outage. `busy` means quota, rate limit, overload or timeout: the caller may retry later. */
export class GeoProviderError extends Error {
  provider: string;
  status: number;
  busy: boolean;
  constructor(provider: string, status: number, message: string) {
    super(`${provider} ${status}: ${message}`);
    this.provider = provider;
    this.status = status;
    this.busy = status === 0 || status === 429 || status >= 500;
  }
}

/** Fetches JSON, turning network errors, timeouts and non-2xx answers into GeoProviderError. */
export async function getJson(provider: string, f: Fetch, url: string, headers: Record<string, string>, timeoutMs = 6000): Promise<unknown> {
  let res: Response;
  try {
    res = await f(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new GeoProviderError(provider, 0, e instanceof Error ? e.message : "network error");
  }
  if (!res.ok) throw new GeoProviderError(provider, res.status, (await res.text().catch(() => "")).slice(0, 200));
  try {
    return await res.json();
  } catch {
    throw new GeoProviderError(provider, 502, "invalid JSON");
  }
}
