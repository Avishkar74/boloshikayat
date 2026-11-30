import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import type { Place } from "../lib/location";
import { colors, radius, space, type } from "../theme";
import { MapPicker } from "./MapPicker";

// The shared location on the map, shown as soon as it is known so the user can check and correct it.
export function LocationCard({ place, accuracyM, onMove }: {
  place: Place; accuracyM: number | null; onMove?: (lat: number, lng: number) => void;
}) {
  const { t } = useTranslation();
  const { lat, lng, address } = place.location;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>📍 {t("loc.yourLocation")}</Text>
      <Text style={styles.address} selectable>{address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}</Text>
      <MapPicker lat={lat} lng={lng} onMove={onMove} />
      {place.ward && <Text style={styles.hint}>{t("loc.ward", { ward: place.ward })}</Text>}
      {accuracyM !== null && <Text style={styles.hint}>{t("loc.accuracy", { m: Math.max(1, Math.round(accuracyM)) })}</Text>}
      {onMove && <Text style={styles.hint}>{t("readback.movePin")}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: type.body, fontWeight: "700", color: colors.text },
  address: { fontSize: type.small, color: colors.text, marginTop: space.xs },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
});
