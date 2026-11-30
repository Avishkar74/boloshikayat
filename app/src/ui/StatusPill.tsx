import { StyleSheet, Text, View } from "react-native";
import { fonts, radii, spacing } from "../theme";
import { Icon, type IconName } from "./Icon";
import { TONES, type ToneName } from "./tones";

/**
 * Status as icon + word + colour, so it reads in greyscale. `label` is already translated.
 * Get tone and icon from pillForPhase(phase) or pillForState(state, practice): <StatusPill label={t(..)} {...pillForState(s)} />.
 */
export function StatusPill({ label, tone, icon }: { label: string; tone: ToneName; icon: IconName }) {
  const look = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: look.bg, borderColor: look.edge, borderStyle: look.dashed ? "dashed" : "solid" }]}>
      <Icon name={icon} size={16} color={look.icon} />
      <Text style={[fonts.label, { color: look.fg, flexShrink: 1 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: spacing[1], minHeight: 28, paddingHorizontal: spacing[2], paddingVertical: 2, borderRadius: radii.pill, borderWidth: 1, maxWidth: "100%" },
});
