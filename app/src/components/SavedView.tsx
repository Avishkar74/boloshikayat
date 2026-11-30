import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { SaveResult } from "../lib/api";
import { portalName } from "../lib/portalName";
import { colors, radius, space, type } from "../theme";
import { PortalHandoff } from "./PortalHandoff";
import { TicketBlock } from "./TicketBlock";

// What happened to a saved complaint: the agent is preparing it, or here is the portal to file it on.
export function SavedView({ result, description, place, onView, onNew }: {
  result: SaveResult; description: string; place?: string | null; onView: () => void; onNew: () => void;
}) {
  const { t } = useTranslation();
  const ok = result.assisted;
  const title = ok ? t("done.title") : result.portal ? t("handoff.saved") : t("done.noRouteTitle");
  const body = ok ? t("done.body", { portal: portalName(t, result.portal!) }) : result.portal ? null : t("done.noRouteBody");
  return (
    <ScrollView contentContainerStyle={styles.done}>
      <View style={[styles.badge, { backgroundColor: ok ? colors.successBg : colors.surface, borderColor: ok ? colors.successBg : colors.secondary }]}>
        <Text style={[styles.icon, { color: ok ? colors.onSuccess : colors.secondary }]}>{ok || result.portal ? "✓" : "!"}</Text>
      </View>
      <Text style={styles.title}>{title}</Text>
      {body && <Text style={styles.body}>{body}</Text>}
      {result.portal && <TicketBlock complaintId={result.complaintId} />}
      {!ok && result.portal && <PortalHandoff channelId={result.portal} description={description} place={place} />}
      {result.portal && (
        <Pressable onPress={onView} style={[styles.primary, { marginTop: space.xxl }]}
          accessibilityRole="button" accessibilityLabel={t(ok ? "done.viewProgress" : "handoff.view")}>
          <Text style={styles.primaryText}>{t(ok ? "done.viewProgress" : "handoff.view")}</Text>
        </Pressable>
      )}
      <Pressable onPress={onNew} style={[styles.secondary, { marginTop: result.portal ? space.md : space.xxl }]} accessibilityRole="button"
        accessibilityLabel={t("home.newComplaint")}>
        <Text style={styles.secondaryText}>{t("home.newComplaint")}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  done: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  badge: { alignSelf: "center", width: 112, height: 112, borderRadius: 56, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 56, fontWeight: "700" },
  title: { fontSize: type.hero, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.lg },
  body: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.md },
  primary: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700" },
  secondary: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.primary, fontSize: type.body, fontWeight: "700" },
});
