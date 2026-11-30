import { filingPlan, type GeoLocation, type Route, type StructuredComplaint } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { portalName } from "../lib/portalName";
import { colors, radius, space, type } from "../theme";
import { FilingPlanNotice } from "./FilingPlanNotice";
import { MapPicker } from "./MapPicker";
import { PhotoPicker } from "./PhotoPicker";

// The complaint read back before anything is saved (TRD 4.2): what, where on the map, which portal, and Confirm.
export function ReadBack({ complaint: c, location, ward, accuracyM, route, unsupported, busy, onConfirm, photos, onPhotos, onMovePin }: {
  complaint: StructuredComplaint; location: GeoLocation | null; ward: string | null; accuracyM: number | null;
  route: Route | null; unsupported: boolean; busy: boolean; onConfirm: () => void;
  photos: string[]; onPhotos: (uris: string[]) => void; onMovePin: (lat: number, lng: number) => void;
}) {
  const { t } = useTranslation();
  const blocked = busy || unsupported;
  const portal = route ? portalName(t, route.channel.id) : null;
  const plan = filingPlan({ channelId: route?.channel.id ?? null, lat: location?.lat, lng: location?.lng, category: c.category });
  const assisted = plan.who === "agent";
  // The button says what will happen: the agent files it, the user files it on the portal, or it is only kept.
  const label = assisted ? t("readback.fileForMe") : plan.who === "you" ? t("readback.saveGoto", { portal }) : t("readback.saveDraft");
  const action = busy ? t("readback.saving") : label;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t("readback.title")}</Text>
      <Row label={t("readback.category")} value={`${t(`category.${c.category}`)} · ${c.summary}`} />
      <Row label={t("readback.location")} value={location?.address || c.locationText || t("readback.noLocation")} />
      {location && <MapPicker lat={location.lat} lng={location.lng} onMove={onMovePin} />}
      {location && ward && <Text style={styles.hint}>{t("loc.ward", { ward })}</Text>}
      {location && accuracyM !== null && <Text style={styles.hint}>{t("loc.accuracy", { m: Math.max(1, Math.round(accuracyM)) })}</Text>}
      {location && <Text style={styles.hint}>{t("readback.movePin")}</Text>}
      <Row label={t("readback.severity")} value={t(`severity.${c.severity}`)} />
      {route && <Row label={t(assisted ? "readback.portal" : "readback.portalYou")} value={portal!} />}
      <Row label={t("readback.description")} value={c.description} />
      <Text style={[styles.rowLabel, { marginTop: space.md }]}>{t("photo.title")}</Text>
      <PhotoPicker uris={photos} onChange={onPhotos} />
      {c.anonymousRequested && assisted && <Text style={styles.hint}>{t("readback.anonymous")}</Text>}
      {!unsupported && <FilingPlanNotice plan={plan} portal={portal} category={c.category} />}
      {unsupported && <Text style={styles.warning} accessibilityRole="alert">{t("loc.confirmBlocked")}</Text>}
      <Pressable onPress={onConfirm} disabled={blocked} style={[styles.confirm, blocked && { opacity: 0.5 }]} accessibilityRole="button"
        accessibilityLabel={action} accessibilityState={{ disabled: blocked, busy }}>
        <Text style={styles.confirmText}>{action}</Text>
      </Pressable>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ marginTop: space.sm }}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  title: { fontSize: type.title, fontWeight: "700", color: colors.text },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  rowLabel: { fontSize: type.small, color: colors.muted },
  rowValue: { fontSize: type.body, color: colors.text },
  // saffron text on ivory is too low-contrast, so warnings are charcoal on white with a saffron edge
  warning: { color: colors.text, backgroundColor: colors.surface, borderLeftWidth: 4, borderColor: colors.secondary, marginTop: space.sm, padding: space.sm, fontWeight: "600" },
  confirm: { marginTop: space.lg, minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  confirmText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700" },
});
