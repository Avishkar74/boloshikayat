import type { Category, FilingPlan } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { SaveResult } from "../lib/api";
import { useComplaintLive } from "../lib/useComplaintLive";
import { portalName } from "../lib/portalName";
import { colors, radius, space, type } from "../theme";
import { FilingPlanNotice } from "./FilingPlanNotice";
import { FilingProgress } from "./FilingProgress";
import { PortalHandoff } from "./PortalHandoff";
import { TicketBlock } from "./TicketBlock";

// What happened to a saved complaint: the agent is filing it (live progress), or here is the portal to file it on.
export function SavedView({ result, plan, category, description, place, onView, onNew }: {
  result: SaveResult; plan?: FilingPlan; category?: Category; description: string; place?: string | null; onView: () => void; onNew: () => void;
}) {
  const { t } = useTranslation();
  const ok = result.assisted;
  const portal = result.portal ? portalName(t, result.portal) : null;
  const title = ok ? t("done.title") : result.portal ? t("handoff.saved") : t("done.noRouteTitle");
  const body = ok ? t("done.body", { portal }) : result.portal ? null : t("done.noRouteBody");
  return (
    <ScrollView contentContainerStyle={styles.done}>
      <View style={[styles.badge, { backgroundColor: ok ? colors.successBg : colors.surface, borderColor: ok ? colors.successBg : colors.secondary }]}>
        <Text style={[styles.icon, { color: ok ? colors.onSuccess : colors.secondary }]}>{ok || result.portal ? "✓" : "!"}</Text>
      </View>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      {body && <Text style={styles.body}>{body}</Text>}
      {ok && <Progress complaintId={result.complaintId} />}
      {!ok && result.portal && plan && category && <FilingPlanNotice plan={plan} portal={portal} category={category} />}
      {result.portal && <TicketBlock complaintId={result.complaintId} />}
      {!ok && result.portal && <PortalHandoff channelId={result.portal} description={description} place={place} />}
      {result.portal && (
        <Pressable onPress={onView} style={[styles.primary, { marginTop: space.xl }]}
          accessibilityRole="button" accessibilityLabel={t(ok ? "done.viewProgress" : "handoff.view")}>
          <Text style={styles.primaryText}>{t(ok ? "done.viewProgress" : "handoff.view")}</Text>
        </Pressable>
      )}
      <Pressable onPress={onNew} style={[styles.secondary, { marginTop: result.portal ? space.md : space.xl }]} accessibilityRole="button"
        accessibilityLabel={t("home.newComplaint")}>
        <Text style={styles.secondaryText}>{t("home.newComplaint")}</Text>
      </Pressable>
    </ScrollView>
  );
}

// The same live view the complaint's own screen shows, so the saved screen never says less than it does.
function Progress({ complaintId }: { complaintId: string }) {
  const { data, open, loadError } = useComplaintLive(complaintId);
  if (!data) return loadError ? null : <ActivityIndicator style={{ marginTop: space.lg }} color={colors.primary} />; // the first-time demo has no real complaint
  return <FilingProgress detail={data} open={open} assisted />;
}

const styles = StyleSheet.create({
  done: { flexGrow: 1, justifyContent: "center", padding: space.xl },
  badge: { alignSelf: "center", width: 72, height: 72, borderRadius: 36, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 36, fontWeight: "700" },
  title: { fontSize: type.hero, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.lg },
  body: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.md },
  primary: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700" },
  secondary: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.primary, fontSize: type.body, fontWeight: "700" },
});
