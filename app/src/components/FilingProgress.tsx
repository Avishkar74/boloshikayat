import { filingPhase, PHASES, RAIL_STEPS, railIndex, type FilingPhase, type GovernmentReached, type StepParams } from "@bolo/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAgentPresence } from "../lib/agentStatus";
import type { ComplaintDetail } from "../lib/complaints";
import { BUILD_FILING_MODE, filingModeOf, type FilingMode } from "../lib/filingMode";
import type { InfoRequest } from "../lib/requests";
import { radii, spacing, tokens } from "../theme";
import { Button, Icon, pillForPhase, StatusPill, TONES, useReducedMotion, type IconName, type ToneName } from "../ui";
import { Heading, useTextStyle } from "./typo";

/** The one phase a complaint is in now, and the mode (rehearsal or live) the screen should state for it. */
export function useFilingPhase(detail: ComplaintDetail, open: InfoRequest[], assisted: boolean): { phase: FilingPhase; mode: FilingMode | null } {
  const { complaint: c, job, steps } = detail;
  const last = steps[steps.length - 1];
  const waitingForWorker = c.state === "filing" && (!job || job.status === "queued");
  const agent = useAgentPresence(waitingForWorker);
  const phase = filingPhase({
    state: c.state, needsYouReason: c.needs_you_reason, assisted, job, open: open.map((r) => ({ field: r.field, kind: r.kind })),
    lastStep: last?.code ?? null, lastStepFields: (last?.params as StepParams | undefined)?.fields ?? null,
    ticket: c.ticket_number, failureReason: c.failure_reason, agent,
  });
  // before the approval only the build setting is known; after it nothing is, until the code is asked for
  const mode = filingModeOf({ previewMode: open.find((r) => r.field === "submit_approval")?.preview?.mode, fields: open.map((r) => r.field) },
    BEFORE_APPROVAL.includes(phase) ? BUILD_FILING_MODE : null);
  return { phase, mode };
}

// Who is acting is said while something is going on; a finished or failed complaint has no one acting.
const ACTOR_SHOWN: readonly FilingPhase[] = ["queued", "offline", "filling", "details", "approval", "code_wait", "code", "submitting", "ready"];
const BEFORE_APPROVAL: readonly FilingPhase[] = ["ready", "queued", "offline", "filling", "details"];

const GOV: Record<GovernmentReached, { tone: ToneName; icon: IconName }> = {
  pending: { tone: "neutral", icon: "lock" },
  none: { tone: "neutral", icon: "lock" },
  practice: { tone: "test", icon: "info" },
  maybe: { tone: "needsYou", icon: "alert" },
  yes: { tone: "success", icon: "check" },
};

// Live progress of a complaint the agent files (TRD decision 35): which step it is on, who is acting, what happens
// next, how long it should take, and whether anything has reached the government. The words for every state come
// from one place, shared/src/progress.ts; this only draws them. The question or the approval is not in here: the
// complaint screen draws it as its own action area, so the primary action is never inside a status box.
export function FilingProgress({ detail, open, assisted, compact, onOpen, headingLevel = 1, actions }: {
  detail: ComplaintDetail; open: InfoRequest[]; assisted: boolean;
  /** The screen's one action area, drawn between the status and the rail so the thing to do is never below the fold. */
  actions?: ReactNode;
  /** The saved screen: status and next step only, no rail, with a way to the full screen. */
  compact?: boolean; onOpen?: () => void; headingLevel?: 1 | 2;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const reduced = useReducedMotion();
  const { phase, mode } = useFilingPhase(detail, open, assisted);
  const info = PHASES[phase];
  if (phase === "handoff") return <>{actions}</>; // the user files it: the hand-off card says so
  const done = phase === "filed" || phase === "practice_done";
  const test = mode === "rehearsal" && (info.government === "pending" || (info.government === "maybe" && phase !== "unknown"));
  const gov: GovernmentReached = test ? "practice" : info.government;
  const reached = test ? t("progress.reached.test") : t(`progress.reached.${info.government}`);
  const govBody = test ? t(phase === "submitting" || phase === "unknown" ? "progress.gov.testSubmitting" : "progress.gov.testMode") : t(`progress.gov.${info.government}`);
  // the agent's own question or approval card carries the test-mode notice, so the line does not say it twice
  const noteElsewhere = test && open.length > 0;
  const govLook = TONES[GOV[gov].tone];
  const now = railIndex(phase);

  return (
    <View style={{ gap: spacing[3] }}>
      <View accessibilityLiveRegion="polite" style={{ gap: spacing[2] }}>
        <View style={styles.pillRow}>
          <StatusPill label={t(`status.${phase}`)} {...pillForPhase(phase)} />
          {ACTOR_SHOWN.includes(phase) ? <Text style={text("caption", tokens.muted)}>{t("progress.now")}: {t(`progress.actor.${info.actor}`)}</Text> : null}
          {info.working && !reduced ? <ActivityIndicator size="small" color={tokens.progress} accessibilityLabel={t("progress.updating")} /> : null}
        </View>
        <Heading level={headingLevel}>{t(`progress.phase.${phase}.title`)}</Heading>
        <Text style={text("body")}><Text style={text("label", tokens.muted)}>{t("progress.next")}: </Text>{t(`progress.phase.${phase}.next`)}</Text>
        {info.eta ? <Text style={text("body")}><Text style={text("label", tokens.muted)}>{t("progress.eta")}: </Text>{t(`progress.phase.${phase}.eta`)}</Text> : null}
      </View>

      <View style={[styles.gov, { backgroundColor: gov === "maybe" ? tokens.amberSoft : govLook.bg, borderColor: govLook.edge, borderStyle: govLook.dashed ? "dashed" : "solid" }]}>
        <Icon name={GOV[gov].icon} size={20} color={govLook.icon} />
        <View style={{ flex: 1, gap: spacing[1] }}>
          <Text style={text("label")}>{t("progress.reachedLabel")} <Text style={text("label", gov === "yes" ? tokens.success : tokens.ink)}>{reached}</Text></Text>
          {noteElsewhere ? null : <Text style={text("body")}>{govBody}</Text>}
        </View>
      </View>

      {actions}

      {!compact && now >= 0 ? (
        <View accessibilityLabel={t("progress.railTitle")} role="list" style={styles.rail}>
          <Text style={text("label", tokens.muted)}>{t("progress.railTitle")}</Text>
          {RAIL_STEPS.map((step, i) => {
            const state = done || i < now ? "done" : i === now ? "now" : "later";
            const label = t(step === "result" && phase === "practice_done" ? "progress.rail.resultTest" : `progress.rail.${step}`);
            return (
              <View key={step} role="listitem" aria-current={state === "now" ? "step" : undefined}
                accessibilityLabel={`${i + 1}. ${label}, ${t(`progress.stepState.${state}`)}`} accessible style={styles.step}>
                <View style={[styles.marker, state === "done" && styles.markerDone, state === "now" && styles.markerNow]}>
                  {state === "done" ? <Icon name="check" size={16} color={tokens.onPrimary} /> : <Text style={text("label", state === "now" ? tokens.primary : tokens.muted)}>{i + 1}</Text>}
                </View>
                <Text style={[text("body", state === "later" ? tokens.muted : tokens.ink), { flex: 1 }, state === "now" && { fontWeight: "700" }]}>{label}</Text>
                <Text style={text("caption", state === "now" ? tokens.primary : tokens.muted)}>{t(`progress.stepState.${state}`)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {compact && onOpen ? <Button label={t(openLabel(phase))} variant={info.actor === "you" ? "primary" : "secondary"} onPress={onOpen} fullWidth /> : null}
    </View>
  );
}

/** The label of the button from the saved screen to the full screen: say what is waiting when it is the user's turn. */
const openLabel = (phase: FilingPhase): string => (PHASES[phase].actor === "you" ? "progress.answerNow" : "done.viewProgress");

const styles = StyleSheet.create({
  pillRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing[2] },
  gov: { flexDirection: "row", alignItems: "flex-start", gap: spacing[3], padding: spacing[3], borderRadius: radii.card, borderWidth: 1.5 },
  rail: { gap: spacing[2], padding: spacing[3], borderRadius: radii.card, borderWidth: 1, borderColor: tokens.rule, backgroundColor: tokens.surface },
  step: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: 36 },
  marker: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: tokens.edge, alignItems: "center", justifyContent: "center", backgroundColor: tokens.surface },
  markerDone: { backgroundColor: tokens.primary, borderColor: tokens.primary },
  markerNow: { borderColor: tokens.primary, borderWidth: 3 },
});
