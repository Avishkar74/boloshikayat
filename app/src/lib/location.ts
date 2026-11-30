import * as Location from "expo-location";
import type { GeoLocation, PortalId } from "@bolo/shared";
import { reverseGeocode } from "./api";

// GPS + reverse geocode through the geocode proxy (works on web too). A failed geocode only loses the
// address text: routing still works from coordinates alone, so it never blocks the complaint.

const LAST_KNOWN_MAX_AGE_MS = 60_000;
const LAST_KNOWN_MAX_ACCURACY_M = 100;
const FIX_TIMEOUT_MS = 15_000;

export type Place = {
  location: GeoLocation;
  ward: string | null;
  /** From the geocode proxy. Meaningful only when `geocoded` is true. */
  portal: PortalId | null;
  /** False when the proxy failed, so the area could not be checked. */
  geocoded: boolean;
};

export type LocationResult =
  | { reason: "ok"; place: Place; accuracyM: number | null }
  | { reason: "denied" | "unavailable" | "timeout" };

type Fix = { lat: number; lng: number; accuracyM: number | null };

async function fix(): Promise<Fix | "timeout" | null> {
  const known = await Location.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS, requiredAccuracy: LAST_KNOWN_MAX_ACCURACY_M }).catch(() => null);
  const fresh = known && Date.now() - known.timestamp < LAST_KNOWN_MAX_AGE_MS && (known.coords.accuracy ?? Infinity) < LAST_KNOWN_MAX_ACCURACY_M;
  if (known && fresh) return { lat: known.coords.latitude, lng: known.coords.longitude, accuracyM: known.coords.accuracy };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => { timer = setTimeout(() => resolve("timeout"), FIX_TIMEOUT_MS); });
  const pos = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced, mayShowUserSettingsDialog: false }).catch(() => null);
  const got = await Promise.race([pos, timeout]);
  clearTimeout(timer);
  if (got === "timeout" || got === null) return got;
  return { lat: got.coords.latitude, lng: got.coords.longitude, accuracyM: got.coords.accuracy };
}

export async function currentLocation(): Promise<LocationResult> {
  const perm = await Location.requestForegroundPermissionsAsync().catch(() => null);
  if (!perm) return { reason: "unavailable" };
  if (!perm.granted) return { reason: "denied" };
  const f = await fix();
  if (f === "timeout") return { reason: "timeout" };
  if (!f) return { reason: "unavailable" };
  return { reason: "ok", place: await describeLocation(f.lat, f.lng), accuracyM: f.accuracyM };
}

/** Address, city and ward for a point, e.g. after the user moves the pin or picks a searched address. */
export async function describeLocation(lat: number, lng: number): Promise<Place> {
  try {
    const r = await reverseGeocode(lat, lng);
    return { location: { lat, lng, address: r.address ?? "", city: r.city ?? "", pincode: r.pincode ?? null, ward: r.ward ?? null }, ward: r.ward ?? null, portal: r.portal ?? null, geocoded: true };
  } catch {
    return { location: { lat, lng, address: "", city: "" }, ward: null, portal: null, geocoded: false };
  }
}
