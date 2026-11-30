import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import type { AddressSuggestion } from "../lib/api";
import type { Place } from "../lib/location";
import { hit, radii, spacing, tokens } from "../theme";
import { Button, Callout, Icon, Sheet, useFocusRing, useFont } from "../ui";
import { AddressSearch } from "./AddressSearch";
import { LocationCard } from "./LocationCard";

export type LocStatus = "locating" | "denied" | "unavailable" | "found";

/**
 * Where the problem is, as one 48px chip: Locating, Found (with the address) or Off. Location decides whether the agent can file,
 * so it stays on screen; the map, the address search and the keyboard pin controls live in a sheet that the chip opens.
 */
export function LocationChip({ status, place, accuracyM, unsupported, onRetry, onPick, onMove }: {
  status: LocStatus; place: Place | null; accuracyM: number | null; unsupported: boolean;
  onRetry: () => void; onPick: (s: AddressSuggestion) => void; onMove: (lat: number, lng: number) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { handlers, ring } = useFocusRing();
  const label = useFont("label");
  const caption = useFont("caption");
  const found = status === "found" && !!place;
  const word = unsupported ? t("loc.outsideTitle") : found ? t("report.loc.found") : status === "locating" ? t("loc.locating") : t("report.loc.off");
  const detail = found ? (place!.location.address || `${place!.location.lat.toFixed(4)}, ${place!.location.lng.toFixed(4)}`)
    : status === "locating" ? null : t("report.loc.offHint");
  const tone = unsupported ? tokens.danger : found ? tokens.edge : status === "locating" ? tokens.progress : tokens.amberEdge;
  return (
    <>
      <Pressable {...handlers} onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={detail ? `${word}. ${detail}` : word}
        accessibilityHint={t("report.loc.open")} style={[styles.chip, { borderColor: tone }, ring]}>
        {status === "locating" ? <ActivityIndicator size="small" color={tokens.progress} /> : <Icon name={found && !unsupported ? "map-pin" : "alert"} size={20} color={found && !unsupported ? tokens.primary : tone} />}
        <View style={styles.text}>
          <Text style={[label, { color: tokens.ink }]} numberOfLines={1}>{word}</Text>
          {detail ? <Text style={[caption, { color: tokens.muted }]} numberOfLines={1}>{detail}</Text> : null}
        </View>
        <Icon name="chevron" size={18} color={tokens.muted} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={t("report.loc.sheetTitle")} closeLabel={t("shell.close")}>
        {unsupported && <Callout tone="danger" title={t("loc.outsideTitle")}>{t("loc.outsideBody")}</Callout>}
        {!found && !unsupported && <Callout tone={status === "locating" ? "info" : "needsYou"}>{status === "denied" ? t("loc.denied") : status === "locating" ? t("loc.locating") : t("loc.unavailable")}</Callout>}
        {found && <LocationCard place={place!} accuracyM={accuracyM} onMove={onMove} />}
        <View style={styles.actions}>
          <Button label={t("report.loc.useMine")} icon="map-pin" variant="secondary" onPress={onRetry} />
          {status === "denied" && Platform.OS !== "web" && <Button label={t("loc.openSettings")} variant="secondary" onPress={() => { Linking.openSettings().catch(() => {}); }} />}
        </View>
        <AddressSearch near={place?.location} onPick={(s) => { onPick(s); setOpen(false); }} />
        <Button label={t("report.loc.done")} onPress={() => setOpen(false)} icon="check" />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: hit.visual + spacing[1], paddingHorizontal: spacing[3], paddingVertical: spacing[1],
    borderRadius: radii.card, borderWidth: 1.5, backgroundColor: tokens.surface },
  text: { flex: 1, minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
});
