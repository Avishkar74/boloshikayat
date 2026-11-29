import * as Location from "expo-location";
import type { GeoLocation } from "@bolo/shared";

// GPS + reverse geocode. No ward lookup (TRD decision 8f). Routing works from the coordinates
// alone (portalForLocation), so a failed geocode only loses the address text.
// shortcut: uses the Android platform geocoder, not the Google Maps geocodeProxy; switch when the map pin lands.

const RECENT_MS = 5 * 60_000;

async function position(): Promise<Location.LocationObject | null> {
  const recent = await Location.getLastKnownPositionAsync({ maxAge: RECENT_MS }).catch(() => null);
  if (recent) return recent;
  // High accuracy uses GPS, which works even when the user declined Google's network
  // "Location Accuracy"; Balanced needs that network provider and fails without it.
  return Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High, mayShowUserSettingsDialog: false })
    .catch(() => null);
}

export async function currentLocation(): Promise<GeoLocation | null> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return null;
  const pos = await position();
  if (!pos) return null;
  return describeLocation(pos.coords.latitude, pos.coords.longitude);
}

/** Address and city for a point, e.g. after the user moves the map pin. */
export async function describeLocation(lat: number, lng: number): Promise<GeoLocation> {
  const [place] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  const address = place?.formattedAddress
    ?? [place?.name, place?.street, place?.district, place?.city].filter(Boolean).join(", ");
  return { lat, lng, address: address ?? "", city: place?.city ?? place?.subregion ?? "" };
}
