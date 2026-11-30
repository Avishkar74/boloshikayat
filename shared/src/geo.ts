import { BENGALURU_WARDS } from "./data/bengaluruWards.ts";

// Point-in-polygon over the BBMP ward polygons (shared/src/data/bengaluruWards.ts). The union of the wards is
// the Bengaluru municipal boundary used for routing; a point inside a ward also gives its ward number and name.

export type Ward = { no: number; name: string };

type Ring = { pts: readonly number[]; minLng: number; minLat: number; maxLng: number; maxLat: number };
type IndexedWard = Ward & { rings: Ring[] };

const EDGE_EPS = 1e-12;

/** True when (lng, lat) lies on the segment (xi,yi)-(xj,yj), within floating point tolerance. */
function onSegment(lng: number, lat: number, xi: number, yi: number, xj: number, yj: number): boolean {
  const cross = (lng - xi) * (yj - yi) - (lat - yi) * (xj - xi);
  if (Math.abs(cross) > EDGE_EPS) return false;
  return lng >= Math.min(xi, xj) - EDGE_EPS && lng <= Math.max(xi, xj) + EDGE_EPS
    && lat >= Math.min(yi, yj) - EDGE_EPS && lat <= Math.max(yi, yj) + EDGE_EPS;
}

/**
 * Ray casting on a flat [lng, lat, lng, lat, ...] ring (implicitly closed). A point exactly on an edge or a
 * vertex counts as inside, so the result does not depend on which way the ray happens to graze the boundary.
 */
export function pointInRing(lng: number, lat: number, pts: readonly number[]): boolean {
  let inside = false;
  const n = pts.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i]!, yi = pts[2 * i + 1]!, xj = pts[2 * j]!, yj = pts[2 * j + 1]!;
    if (onSegment(lng, lat, xi, yi, xj, yj)) return true;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

let index: IndexedWard[] | undefined;
function wards(): IndexedWard[] {
  index ??= BENGALURU_WARDS.map(([no, name, rings]) => ({
    no, name,
    rings: rings.map((pts) => {
      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (let i = 0; i < pts.length; i += 2) {
        minLng = Math.min(minLng, pts[i]!); maxLng = Math.max(maxLng, pts[i]!);
        minLat = Math.min(minLat, pts[i + 1]!); maxLat = Math.max(maxLat, pts[i + 1]!);
      }
      return { pts, minLng, maxLng, minLat, maxLat };
    }),
  }));
  return index;
}

// Real numbers only (null, strings, NaN and Infinity are rejected) and within the valid coordinate ranges,
// so a swapped (lng, lat) pair such as (77.6, 12.9) is refused instead of being tested as a point.
const valid = (lat: unknown, lng: unknown): lat is number =>
  typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)
  && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

// Places just outside the ward map (Electronics City, the city's edge) belong to the nearest ward, whose
// officer the user sees before approving. 3 km reaches Electronics City but not Anekal or Hosur.
export const EDGE_KM = 3;
const km = (lat1: number, lng1: number, lat2: number, lng2: number) => {
  const r = Math.PI / 180;
  return 6371 * Math.hypot((lng2 - lng1) * r * Math.cos(((lat1 + lat2) / 2) * r), (lat2 - lat1) * r);
};

/** The BBMP ward containing the point, else the nearest ward within EDGE_KM, else null (outside the city). */
export function wardAt(lat: number, lng: number): Ward | null {
  if (!valid(lat, lng)) return null;
  for (const w of wards()) {
    for (const r of w.rings) {
      if (lng < r.minLng || lng > r.maxLng || lat < r.minLat || lat > r.maxLat) continue;
      if (pointInRing(lng, lat, r.pts)) return { no: w.no, name: w.name };
    }
  }
  // shortcut: distance to the nearest ward corner, not edge; fine at this scale, use edges if wards get sparse
  let best: Ward | null = null, bestKm = EDGE_KM;
  for (const w of wards()) {
    for (const r of w.rings) {
      for (let i = 0; i < r.pts.length; i += 2) {
        const d = km(lat, lng, r.pts[i + 1]!, r.pts[i]!);
        if (d < bestKm) { bestKm = d; best = { no: w.no, name: w.name }; }
      }
    }
  }
  return best;
}

/** True inside the BBMP municipal limits (the union of the ward polygons). */
export const inBengaluru = (lat: number, lng: number): boolean => wardAt(lat, lng) !== null;
