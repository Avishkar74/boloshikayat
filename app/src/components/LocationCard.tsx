import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { nudge, NUDGE_METRES, type Direction } from "../lib/geoNudge";
import type { Place } from "../lib/location";
import { spacing, tokens } from "../theme";
import { Button, Card, Heading, useFont } from "../ui";
import { MapPicker } from "./MapPicker";

const DIRECTIONS: readonly Direction[] = ["north", "south", "east", "west"];

// The shared location with its map, so the person can check and correct it. On Report it opens from the location chip
// inside a sheet; the first-time demo shows it inline. Dragging the pin has a keyboard and screen-reader alternative:
// four buttons that move it a few metres.
export function LocationCard({ place, accuracyM, onMove, inline }: {
  place: Place; accuracyM: number | null; onMove?: (lat: number, lng: number) => void; /** Draw as a card with its own heading (the demo). */ inline?: boolean;
}) {
  const { t } = useTranslation();
  const caption = useFont("caption");
  const body = useFont("body");
  const { lat, lng, address } = place.location;
  const content = (
    <>
      {inline && <Heading level={2}>{t("loc.yourLocation")}</Heading>}
      <Text selectable style={[body, { color: tokens.ink }]}>{address || `${lat.toFixed(5)}, ${lng.toFixed(5)}`}</Text>
      <MapPicker lat={lat} lng={lng} onMove={onMove} height={inline ? 180 : 220} />
      {place.ward && <Text style={[caption, styles.hint]}>{t("loc.ward", { ward: place.ward })}</Text>}
      {accuracyM !== null && <Text style={[caption, styles.hint]}>{t("loc.accuracy", { m: Math.max(1, Math.round(accuracyM)) })}</Text>}
      {onMove && (
        <>
          <Text style={[caption, styles.hint]}>{t("readback.movePin")}</Text>
          <View style={styles.nudges} role="group" aria-label={t("a11y.nudgeGroup")}>
            {DIRECTIONS.map((d) => (
              <Button key={d} label={t(`a11y.nudge.${d}`)} variant="secondary" accessibilityHint={t("a11y.nudgeHint", { m: NUDGE_METRES })}
                onPress={() => { const p = nudge(lat, lng, d); onMove(p.lat, p.lng); }} style={styles.nudge} />
            ))}
          </View>
        </>
      )}
    </>
  );
  return inline ? <Card>{content}</Card> : <View style={styles.plain}>{content}</View>;
}

const styles = StyleSheet.create({
  plain: { gap: spacing[2] },
  hint: { color: tokens.muted },
  nudges: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  nudge: { flexGrow: 1, flexBasis: "45%" },
});
