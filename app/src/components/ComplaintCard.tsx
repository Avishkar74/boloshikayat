import { localeTag } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { currentLanguage } from "../i18n";
import type { ComplaintRow } from "../lib/complaints";
import { portalName } from "../lib/portalName";
import { colors, radius, space, type } from "../theme";
import { StateChip } from "./StateChip";

export type CardComplaint = Pick<ComplaintRow, "category" | "state" | "summary" | "portal_id" | "ticket_number" | "created_at">;

// One row of My complaints: category, live state, summary, portal and date.
export function ComplaintCard({ item, onPress }: { item: CardComplaint; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`${t(`category.${item.category}`)}: ${item.summary}`}>
      <View style={styles.top}>
        <Text style={styles.category}>{t(`category.${item.category}`)}</Text>
        <StateChip state={item.state} dryRun={!item.ticket_number} />
      </View>
      <Text style={styles.summary} numberOfLines={2}>{item.summary}</Text>
      <Text style={styles.meta}>
        {item.portal_id ? portalName(t, item.portal_id) : t("complaints.noChannel")}
        {" · "}{new Date(item.created_at).toLocaleString(localeTag(currentLanguage()), { dateStyle: "medium", timeStyle: "short" })}
        {item.ticket_number ? ` · ${item.ticket_number}` : ""}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.sm },
  category: { color: colors.primary, fontWeight: "700", fontSize: type.body },
  summary: { color: colors.text, fontSize: type.body, marginTop: space.sm },
  meta: { color: colors.muted, fontSize: type.small, marginTop: space.sm },
});
