import type { Category, FilingPlan } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "../theme";

// Who files this complaint, said before and after the user confirms: the Bolo agent, or the user themselves
// and the plain reason (the agent files one kind of complaint in one city today; nothing else is guessed).
export function FilingPlanNotice({ plan, portal, category }: { plan: FilingPlan; portal: string | null; category: Category }) {
  const { t } = useTranslation();
  const agent = plan.who === "agent";
  const title = plan.who === "nobody" ? t("plan.nobody.title") : t(agent ? "plan.agent.title" : "plan.you.title", { portal });
  const body = t(`plan.${plan.who}.body`);
  const reason = plan.reason === "category" ? t("plan.reason.category", { category: t(`category.${category}`) })
    : plan.reason === "area" ? t("plan.reason.area") : null;
  return (
    <View style={[styles.box, agent && styles.agent]} accessibilityRole="summary">
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {reason && <Text style={styles.reason}>{reason}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.secondary, backgroundColor: colors.bg },
  agent: { borderColor: colors.primary },
  title: { color: colors.text, fontSize: type.body, fontWeight: "700" },
  body: { color: colors.text, fontSize: type.small, marginTop: space.xs, lineHeight: 18 },
  reason: { color: colors.muted, fontSize: type.small, marginTop: space.xs, lineHeight: 18 },
});
