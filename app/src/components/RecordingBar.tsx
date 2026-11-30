import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { clock, MAX_RECORDING_MS } from "../lib/recorder";
import { colors, radius, space, type } from "../theme";

// Shown while recording: elapsed time with the time left before the 28 s limit, a level meter (a gentle
// pulse when the device reports no level), and Cancel, which discards the audio.
export function RecordingBar({ elapsedMs, level, onCancel }: { elapsedMs: number; level: number | null; onCancel: () => void }) {
  const { t } = useTranslation();
  const pulse = useRef(new Animated.Value(0.3)).current;
  useEffect(() => {
    if (level !== null) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 600, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 0.3, duration: 600, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [level, pulse]);

  const left = Math.max(0, MAX_RECORDING_MS - elapsedMs);
  const widthPct = level !== null ? `${Math.round(level * 100)}%` as const : pulse.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] });
  const nearEnd = left <= 5000;
  return (
    <View style={styles.bar} accessibilityRole="timer" accessibilityLiveRegion="none">
      <Text style={[styles.time, nearEnd && { color: colors.danger }]}
        accessibilityLabel={t("home.recordingTime", { elapsed: clock(elapsedMs), left: clock(left) })}>
        {clock(elapsedMs)} · {t("home.timeLeft", { left: clock(left) })}
      </Text>
      <View style={styles.meter} importantForAccessibility="no-hide-descendants">
        <Animated.View style={[styles.meterFill, { width: widthPct }]} />
      </View>
      <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button" accessibilityLabel={t("home.cancelRecording")}>
        <Text style={styles.cancelText}>{t("home.cancelRecording")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm, backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border },
  time: { color: colors.text, fontSize: type.small, fontWeight: "700", minWidth: 96 },
  meter: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: "hidden" },
  meterFill: { height: 8, backgroundColor: colors.danger },
  cancel: { minHeight: 44, minWidth: 44, paddingHorizontal: space.md, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger },
  cancelText: { color: colors.danger, fontWeight: "700", fontSize: type.small },
});
