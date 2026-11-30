import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { clock, MAX_RECORDING_MS } from "../lib/recorder";
import { recordingView } from "../lib/recordingUi";
import { hit, radii, spacing, tokens } from "../theme";
import { Button, Icon, useFont } from "../ui";
import { Announcer } from "./Announcer";

// Shown while recording: what is happening in words, the time used against the 28 s limit (a bar, so nothing moves
// under reduced motion), a countdown only in the last five seconds, the sound level when the device reports one,
// and Cancel, which discards the audio.
export function RecordingBar({ elapsedMs, level, onCancel }: { elapsedMs: number; level: number | null; onCancel: () => void }) {
  const { t } = useTranslation();
  const label = useFont("label");
  const caption = useFont("caption");
  const view = recordingView(elapsedMs, MAX_RECORDING_MS);
  const ending = view.secondsLeft !== null;
  // One announcement when the countdown starts; the ticking number itself is hidden from screen readers.
  const [said, setSaid] = useState("");
  useEffect(() => { if (ending) setSaid(t("report.lastSeconds", { s: view.secondsLeft })); }, [ending]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={styles.bar} role="timer">
      <View style={styles.top}>
        <View style={styles.status}>
          <Icon name="mic" size={20} color={tokens.danger} />
          <Text style={[label, { color: tokens.ink }]}>{t("report.recording")}</Text>
          <Text style={[label, styles.time]} aria-hidden>{clock(elapsedMs)}</Text>
        </View>
        <Button label={t("home.cancelRecording")} variant="secondary" onPress={onCancel} />
      </View>
      <View style={styles.track} aria-hidden>
        <View style={[styles.fill, { width: `${Math.round(view.used * 100)}%`, backgroundColor: ending ? tokens.danger : tokens.primary }]} />
      </View>
      {level !== null && (
        <View style={styles.level} aria-hidden><View style={[styles.levelFill, { width: `${Math.round(level * 100)}%` }]} /></View>
      )}
      {ending ? (
        <View style={styles.row} aria-hidden>
          <Icon name="alert" size={16} color={tokens.danger} />
          <Text style={[label, { color: tokens.danger }]}>{t("home.timeLeft", { left: `${view.secondsLeft} s` })}</Text>
        </View>
      ) : <Text style={[caption, { color: tokens.muted }]}>{t("report.limit", { s: Math.round(MAX_RECORDING_MS / 1000) })}</Text>}
      <Announcer message={said} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing[2], paddingVertical: spacing[2] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2], flexWrap: "wrap" },
  status: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: hit.floor },
  time: { color: tokens.muted, fontVariant: ["tabular-nums"] },
  track: { height: spacing[2], borderRadius: radii.pill, backgroundColor: tokens.sunk, overflow: "hidden" },
  fill: { height: spacing[2] },
  level: { height: spacing[1], borderRadius: radii.pill, backgroundColor: tokens.sunk, overflow: "hidden" },
  levelFill: { height: spacing[1], backgroundColor: tokens.edge },
  row: { flexDirection: "row", alignItems: "center", gap: spacing[1] },
});
