import * as Location from "expo-location";
import type { GeoLocation } from "@bolo/shared";

// GPS + reverse geocode. No ward lookup (TRD decision 8f).
// shortcut: uses the Android platform geocoder, not the Google Maps geocodeProxy; switch when the map pin lands.
export async function currentLocation(): Promise<GeoLocation | null> {
  const { granted } = await Location.requestForegroundPermissionsAsync();
  if (!granted) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const { latitude: lat, longitude: lng } = pos.coords;
  const [place] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng }).catch(() => []);
  const address = place?.formattedAddress
    ?? [place?.name, place?.street, place?.district, place?.city].filter(Boolean).join(", ");
  return { lat, lng, address: address ?? "", city: place?.city ?? place?.subregion ?? "" };
}
