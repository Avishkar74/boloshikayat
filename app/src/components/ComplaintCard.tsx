import { filingPlan, localeTag, listPhase, type FilingPhase } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { currentLanguage } from "../i18n";
import type { ComplaintRow } from "../lib/complaints";
import { portalName } from "../lib/portalName";
import { spacing, tokens } from "../theme";
import { Card, pillForPhase, StatusPill } from "../ui";
import { useTextStyle } from "./typo";

export type CardComplaint = Pick<ComplaintRow, "category" | "state" | "summary" | "portal_id" | "ticket_number" | "created_at">
  & Partial<Pick<ComplaintRow, "needs_you_reason" | "failure_reason" | "lat" | "lng">>;

/** The phase a row stands in, from the row alone (plus its open requests when the list loaded them). */
export function phaseOfRow(item: CardComplaint, open?: { field: string; kind: string }[]): FilingPhase {
  const assisted = filingPlan({ channelId: item.portal_id, lat: item.lat, lng: item.lng, category: item.category }).who === "agent";
  return listPhase({ state: item.state, needsYouReason: item.needs_you_reason, assisted, ticket: item.ticket_number, failureReason: item.failure_reason, open });
}

// One row of My complaints: what it is, one sentence on where it stands, and its status pill. No stepper here (that is on the complaint's own screen).
export function ComplaintCard({ item, onPress, open }: { item: CardComplaint; onPress: () => void; open?: { field: string; kind: string }[] }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const phase = phaseOfRow(item, open);
  const status = t(`status.${phase}`);
  const line = t(`list.line.${phase}`);
  const when = new Date(item.created_at).toLocaleString(localeTag(currentLanguage()), { dateStyle: "medium", timeStyle: "short" });
  return (
    <Card onPress={onPress} accent={pillForPhase(phase).tone} accessibilityLabel={`${t(`category.${item.category}`)}: ${item.summary}. ${status}. ${line}`}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2], flexWrap: "wrap" }}>
        <Text style={text("label", tokens.primary)}>{t(`category.${item.category}`)}</Text>
        <StatusPill label={status} {...pillForPhase(phase)} />
      </View>
      <Text style={text("body")} numberOfLines={2}>{item.summary}</Text>
      <Text style={text("body")}>{line}</Text>
      <Text style={text("caption", tokens.muted)}>
        {item.portal_id ? portalName(t, item.portal_id) : t("complaints.noChannel")}{" · "}{when}{item.ticket_number ? ` · ${item.ticket_number}` : ""}
      </Text>
    </Card>
  );
}
