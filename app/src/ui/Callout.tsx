import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fonts, radii, spacing, tokens } from "../theme";
import { Icon, type IconName } from "./Icon";
import { TONES, type ToneName } from "./tones";

export type CalloutTone = "danger" | "needsYou" | "testMode" | "info";
const MAP: Record<CalloutTone, { tone: ToneName; icon: IconName; role: "alert" | "status" }> = {
  danger: { tone: "danger", icon: "alert", role: "alert" },
  needsYou: { tone: "needsYou", icon: "user", role: "status" },
  testMode: { tone: "test", icon: "info", role: "status" },
  info: { tone: "info", icon: "info", role: "status" },
};

/**
 * In-flow message (never an overlay). Show at most one above the fold; priority danger > needsYou > testMode > info.
 * Text is ink on a soft fill, with an icon, so the tone is never colour-only. Danger is announced at once (alert); the rest politely (status).
 */
export function Callout({ tone, title, children, action }: { tone: CalloutTone; title?: string; children?: ReactNode; /** e.g. a Button or LinkButton. */ action?: ReactNode }) {
  const m = MAP[tone];
  const look = TONES[m.tone];
  const fill = tone === "needsYou" ? tokens.amberSoft : look.bg;
  return (
    <View role={m.role} style={[styles.box, { backgroundColor: fill, borderColor: look.edge, borderStyle: look.dashed ? "dashed" : "solid" }]}>
      <Icon name={m.icon} size={20} color={tone === "needsYou" ? tokens.amberText : look.icon} />
      <View style={styles.body}>
        {title ? <Text style={[fonts.label, { color: tokens.ink }]}>{title}</Text> : null}
        {typeof children === "string" ? <Text style={[fonts.body, { color: tokens.ink }]}>{children}</Text> : children}
        {action}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3], padding: spacing[3], borderRadius: radii.card, borderWidth: 1.5 },
  body: { flex: 1, gap: spacing[1], alignItems: "flex-start" },
});
