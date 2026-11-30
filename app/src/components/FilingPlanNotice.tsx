import type { Category, FilingPlan } from "@bolo/shared";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { spacing } from "../theme";
import { Button, Card, Icon, type IconName, type ToneName } from "../ui";
import { Heading, useTextStyle } from "./typo";

// Who files this complaint, said before and after the user confirms: the Bolo agent, or the user themselves
// and the plain reason (the agent files one kind of complaint in one city today; nothing else is guessed).
/** Why the user files it themselves, in one sentence; null when Bolo files it or no portal was chosen. */
export function planReason(t: TFunction, plan: FilingPlan, category: Category): string | null {
  return plan.reason === "category" ? t("plan.reason.category", { category: t(`category.${category}`) })
    : plan.reason === "area" ? t("plan.reason.area")
    : plan.reason === "gap" ? t("plan.reason.gap") : null;
}

const LOOK: Record<FilingPlan["who"], { accent: ToneName; icon: IconName }> = {
  agent: { accent: "info", icon: "refresh" },
  you: { accent: "needsYou", icon: "user" },
  nobody: { accent: "neutral", icon: "info" },
};

export function FilingPlanNotice({ plan, portal, category, onAdjustPin }: {
  plan: FilingPlan; portal: string | null; category: Category;
  /** Offered when the point fell between ward polygons: the pin may only need a nudge. */
  onAdjustPin?: () => void;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const agent = plan.who === "agent";
  const title = plan.who === "nobody" ? t("plan.nobody.title") : t(agent ? "plan.agent.title" : "plan.you.title", { portal });
  const body = t(`plan.${plan.who}.body`);
  const reason = planReason(t, plan, category);
  const look = LOOK[plan.who];
  return (
    <Card accent={look.accent}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing[2] }}>
        <Icon name={look.icon} size={20} />
        <Heading level={2}>{t("plan.heading")}</Heading>
      </View>
      <Heading level={3}>{title}</Heading>
      <Text style={text("body")}>{body}</Text>
      {reason ? <Text style={text("body")}>{reason}</Text> : null}
      {plan.reason === "gap" && onAdjustPin ? <View style={{ alignItems: "flex-start" }}><Button label={t("plan.adjustPin")} variant="secondary" onPress={onAdjustPin} icon="map-pin" /></View> : null}
    </Card>
  );
}
