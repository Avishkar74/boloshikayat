import type { ComplaintState } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text } from "react-native";
import { colors, radius, space, type } from "../theme";

// A prepared complaint ends in Filed with no portal ticket; it reads "Ready to file, waiting for your OTP" (TRD 7.2).
const LOOK: Record<ComplaintState, { bg: string; fg: string; border: string }> = {
  drafted: { bg: colors.surface, fg: colors.muted, border: colors.border },
  filing: { bg: colors.surface, fg: colors.primary, border: colors.primary },
  needs_you: { bg: colors.surface, fg: colors.text, border: colors.secondary },
  filed: { bg: colors.successBg, fg: colors.onSuccess, border: colors.successBg },
  failed: { bg: colors.surface, fg: colors.danger, border: colors.danger },
};

export function StateChip({ state, dryRun }: { state: ComplaintState; dryRun?: boolean }) {
  const { t } = useTranslation();
  const look = LOOK[state];
  const label = state === "filed" && dryRun ? t("state.dryRunDone") : t(`state.${state}`);
  return <Text accessibilityLabel={label} style={[styles.chip, { backgroundColor: look.bg, color: look.fg, borderColor: look.border }]}>{label}</Text>;
}

const styles = StyleSheet.create({
  chip: { alignSelf: "flex-start", paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, fontSize: type.small, fontWeight: "600", overflow: "hidden" },
});
