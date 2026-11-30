// Portal routing (TRD decision 6, amended 29 Nov 2026): Bengaluru -> Karnataka iPGRS. Pune PMC stays in the
// registry but is disabled (PMC CARE is unreachable), so Pune and everywhere else are unsupported.
// Re-enabling a portal is one flag here plus `portals.enabled` in the database.

import { inBengaluru } from "./geo.ts";

export const PORTALS = {
  karnataka_ipgrs: { name: "Karnataka iPGRS", enabled: true, anonymousAllowed: true, needsAccount: false }, // verified 29 Nov 2026 (step 3 Yes/No)
  pune_pmc: { name: "Pune PMC", enabled: false, anonymousAllowed: false, needsAccount: true },
} as const;
// shortcut: Pune PMC anonymousAllowed stays false until its form is verified.
export type PortalId = keyof typeof PORTALS;

const enabled = (p: PortalId | undefined): PortalId | null => (p && Object.hasOwn(PORTALS, p) && PORTALS[p].enabled ? p : null);

const CITY_TO_PORTAL: Record<string, PortalId> = {
  bengaluru: "karnataka_ipgrs",
  bangalore: "karnataka_ipgrs",
  "bengaluru urban": "karnataka_ipgrs",
  pune: "pune_pmc",
};

export function portalForCity(city: string): PortalId | null {
  const key = String(city ?? "").trim().toLowerCase();
  // hasOwn: a city called "constructor" or "__proto__" must not resolve to an Object.prototype member.
  return Object.hasOwn(CITY_TO_PORTAL, key) ? enabled(CITY_TO_PORTAL[key]) : null;
}

// Bengaluru is decided by the BBMP ward polygons (geo.ts), so Hosur, Anekal and Ramanagara are not routed to
// iPGRS. Pune keeps a radius only because its portal is disabled anyway (and so it routes to null).
// shortcut: replace the Pune radius with PMC boundary polygons when PMC CARE is re-enabled.
const PUNE = { lat: 18.5204, lng: 73.8567, radiusKm: 20 };

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function portalForCoordinates(lat: number, lng: number): PortalId | null {
  if (inBengaluru(lat, lng)) return enabled("karnataka_ipgrs");
  if (distanceKm(lat, lng, PUNE.lat, PUNE.lng) <= PUNE.radiusKm) return enabled("pune_pmc");
  return null;
}

const hasCoordinates = (l: { lat?: number | null; lng?: number | null }): l is { lat: number; lng: number } =>
  typeof l.lat === "number" && typeof l.lng === "number" && Number.isFinite(l.lat) && Number.isFinite(l.lng);

// When coordinates exist they decide, and a city string never overrides a point outside the polygon
// (the geocoder says "Bengaluru" for Hosur Road addresses). The city name is only for text-only input.
export function portalForLocation(location: { city: string; lat?: number | null; lng?: number | null }): PortalId | null {
  return hasCoordinates(location) ? portalForCoordinates(location.lat, location.lng) : portalForCity(location.city);
}
