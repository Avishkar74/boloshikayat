// Portal routing (TRD decision 6, amended 29 Nov 2026): Bengaluru -> Karnataka iPGRS. Pune PMC stays in the
// registry but is disabled (PMC CARE is unreachable), so Pune and everywhere else are unsupported.
// Re-enabling a portal is one flag here plus `portals.enabled` in the database.

export const PORTALS = {
  karnataka_ipgrs: { name: "Karnataka iPGRS", enabled: true, anonymousAllowed: true, needsAccount: false }, // verified 29 Nov 2026 (step 3 Yes/No)
  pune_pmc: { name: "Pune PMC", enabled: false, anonymousAllowed: false, needsAccount: true },
} as const;
// shortcut: Pune PMC anonymousAllowed stays false until its form is verified.
export type PortalId = keyof typeof PORTALS;

const enabled = (p: PortalId | undefined): PortalId | null => (p && PORTALS[p].enabled ? p : null);

const CITY_TO_PORTAL: Record<string, PortalId> = {
  bengaluru: "karnataka_ipgrs",
  bangalore: "karnataka_ipgrs",
  "bengaluru urban": "karnataka_ipgrs",
  pune: "pune_pmc",
};

export function portalForCity(city: string): PortalId | null {
  return enabled(CITY_TO_PORTAL[city.trim().toLowerCase()]);
}

// shortcut: a radius around each city centre approximates the municipal limits; switch to the
// corporations' boundary polygons when more cities are added or edge areas get misrouted.
const CITY_AREAS: { portal: PortalId; lat: number; lng: number; radiusKm: number }[] = [
  { portal: "karnataka_ipgrs", lat: 12.9716, lng: 77.5946, radiusKm: 30 }, // Bengaluru
  { portal: "pune_pmc", lat: 18.5204, lng: 73.8567, radiusKm: 20 }, // Pune
];

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function portalForCoordinates(lat: number, lng: number): PortalId | null {
  return enabled(CITY_AREAS.find((a) => distanceKm(lat, lng, a.lat, a.lng) <= a.radiusKm)?.portal);
}

// The geocoder's city name when it has one, else the GPS position (geocoders often return no city).
export function portalForLocation(location: { city: string; lat: number; lng: number }): PortalId | null {
  return portalForCity(location.city) ?? portalForCoordinates(location.lat, location.lng);
}
