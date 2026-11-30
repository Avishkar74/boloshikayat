import type { Category, FilingPlan } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import type { SaveResult } from "../lib/api";
import { BUILD_FILING_MODE } from "../lib/filingMode";
import { useComplaintLive } from "../lib/useComplaintLive";
import { portalName } from "../lib/portalName";
import { COLUMN_MAX_WIDTH, gutter, spacing, tokens } from "../theme";
import { Button, Callout, pillForPhase, StatusPill } from "../ui";
import { FilingPlanNotice } from "./FilingPlanNotice";
import { FilingProgress } from "./FilingProgress";
import { PortalHandoff } from "./PortalHandoff";
import { TicketBlock } from "./TicketBlock";
import { Heading, useTextStyle } from "./typo";

// What happened to a saved complaint, in one of three outcomes by who acts next:
//   agent: the Bolo agent files it (live progress; this is not "done")
//   you:   not filed, the user submits it on the portal (no success tick: nothing has been sent)
//   draft: saved, but no portal could be chosen yet
export function SavedView({ result, plan, category, description, place, onView, onNew }: {
  result: SaveResult; plan?: FilingPlan; category?: Category; description: string; place?: string | null; onView: () => void; onNew: () => void;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const { width } = useWindowDimensions();
  const outcome: "agent" | "you" | "draft" = result.assisted ? "agent" : result.portal ? "you" : "draft";
  const portal = result.portal ? portalName(t, result.portal) : null;

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.column, { paddingHorizontal: gutter(width) }]}>
        {outcome === "agent" ? (
          <>
            <Heading level={1}>{t("done.title")}</Heading>
            <Text style={text("body")}>{t("done.body", { portal })}</Text>
            {BUILD_FILING_MODE === "rehearsal" ? <Callout tone="testMode" title={t("approval.testModeTitle")}>{t("done.testModeBody")}</Callout> : null}
            <Progress complaintId={result.complaintId} onOpen={onView} />
          </>
        ) : outcome === "you" ? (
          <>
            <StatusPill label={t("status.handoff")} {...pillForPhase("handoff")} />
            <Heading level={1}>{t("handoff.notFiled", { portal })}</Heading>
            <Callout tone="needsYou" title={t("handoff.nothingSentTitle")}>{t("handoff.nothingSent")}</Callout>
            {plan?.reason === "gap" && category ? <FilingPlanNotice plan={plan} portal={portal} category={category} /> : null}
            <PortalHandoff channelId={result.portal!} description={description} place={place} />
            {plan && category && plan.reason !== "gap" ? <FilingPlanNotice plan={plan} portal={portal} category={category} /> : null}
          </>
        ) : (
          <>
            <StatusPill label={t("status.ready")} {...pillForPhase("ready")} />
            <Heading level={1}>{t("done.noRouteTitle")}</Heading>
            <Text style={text("body")}>{t("done.noRouteBody")}</Text>
          </>
        )}
        {result.portal ? <TicketBlock complaintId={result.complaintId} /> : null}
        {result.portal && outcome !== "agent" ? <Button label={t("handoff.view")} variant="secondary" fullWidth onPress={onView} /> : null}
        <Button label={t("home.newComplaint")} variant={result.portal ? "quiet" : "primary"} fullWidth onPress={onNew} />
      </View>
    </ScrollView>
  );
}

// The same live view the complaint's own screen shows (without the rail), so the saved screen never says less than it does.
function Progress({ complaintId, onOpen }: { complaintId: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const { data, open, loadError } = useComplaintLive(complaintId);
  // the first-time demo has no real complaint: no status to read, so only the way on
  if (!data) return loadError ? <Button label={t("done.viewProgress")} fullWidth onPress={onOpen} /> : <ActivityIndicator style={{ marginTop: spacing[4] }} color={tokens.primary} />;
  return <FilingProgress detail={data} open={open} assisted compact onOpen={onOpen} headingLevel={2} />;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, alignItems: "center", paddingVertical: spacing[6] },
  column: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, gap: spacing[4] },
});
