import { filingPhase, PHASES, PROGRESS_STEPS, stepIndex, type StepParams } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAgentPresence } from "../lib/agentStatus";
import type { ComplaintDetail } from "../lib/complaints";
import type { InfoRequest } from "../lib/requests";
import { colors, radius, space, type } from "../theme";
import { NeedsYouCard } from "./NeedsYouCard";

// Live progress of a complaint the agent files (TRD decision 35): which step it is on, who is acting, what
// happens next, how long it should take, and whether anything has reached the government. The text for every
// state comes from one place, shared/src/progress.ts; this only draws it.
export function FilingProgress({ detail, open, assisted }: { detail: ComplaintDetail; open: InfoRequest[]; assisted: boolean }) {
  const { t } = useTranslation();
  const { complaint: c, job, steps } = detail;
  const last = steps[steps.length - 1];
  const waitingForWorker = c.state === "filing" && (!job || job.status === "queued");
  const agent = useAgentPresence(waitingForWorker);
  const phase = filingPhase({
    state: c.state, needsYouReason: c.needs_you_reason, assisted, job, open: open.map((r) => ({ field: r.field, kind: r.kind })),
    lastStep: last?.code ?? null, lastStepFields: (last?.params as StepParams | undefined)?.fields ?? null,
    ticket: c.ticket_number, failureReason: c.failure_reason, agent,
  });
  const info = PHASES[phase];
  if (phase === "handoff") return null; // the user files it: the hand-off card says so
  const now = stepIndex(info.step);
  const done = phase === "filed" || phase === "practice_done";

  return (
    <>
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={[styles.actor, info.actor === "you" && styles.actorYou]}>
        <Text style={styles.actorText}>{t("progress.now")}: {t(`progress.actor.${info.actor}`)}</Text>
      </View>
      <View style={styles.titleRow}>
        <Text style={styles.title} accessibilityRole="header">{t(`progress.phase.${phase}.title`)}</Text>
        {info.working && <ActivityIndicator color={colors.primary} />}
      </View>
      <Text style={styles.line}><Text style={styles.label}>{t("progress.next")}: </Text>{t(`progress.phase.${phase}.next`)}</Text>
      {info.eta && <Text style={styles.line}><Text style={styles.label}>{t("progress.eta")}: </Text>{t(`progress.phase.${phase}.eta`)}</Text>}
      <Text style={[styles.gov, info.government === "maybe" && styles.govMaybe, info.government === "yes" && styles.govYes]}>
        {t(`progress.gov.${info.government}`)}
      </Text>

      {phase !== "failed" && phase !== "unknown" && phase !== "ready" && (
        <View style={styles.steps} accessibilityRole="list">
          {PROGRESS_STEPS.map((s, i) => {
            const state = done || i < now ? "done" : i === now ? "now" : "later";
            const label = t(`progress.step.${s}`);
            return (
              <View key={s} style={styles.step} accessibilityRole="text" accessibilityLabel={`${label}, ${t(`progress.stepState.${state}`)}`}>
                <View style={[styles.marker, state === "done" && styles.markerDone, state === "now" && styles.markerNow]}>
                  <Text style={[styles.markerText, state === "done" && { color: colors.onPrimary }]}>{state === "done" ? "✓" : i + 1}</Text>
                </View>
                <Text style={[styles.stepText, state === "now" && styles.stepNow, state === "later" && { color: colors.muted }]}>{label}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
    {/* the question or the approval is its own card below the status, so the primary action is never inside a status box */}
    {c.state === "needs_you" && <NeedsYouCard complaintId={c.id} />}
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  actor: { alignSelf: "flex-start", paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary },
  actorYou: { borderColor: colors.secondary, borderWidth: 2 },
  actorText: { color: colors.text, fontSize: type.small, fontWeight: "700" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
  title: { flex: 1, color: colors.text, fontSize: type.title, fontWeight: "700" },
  line: { color: colors.text, fontSize: type.body, lineHeight: 22, marginTop: space.sm },
  label: { color: colors.muted, fontWeight: "700" },
  // the line a citizen most needs: has anything reached the government? charcoal on ivory with an edge, never saffron text
  gov: { marginTop: space.md, padding: space.md, borderRadius: radius.md, borderLeftWidth: 4, borderColor: colors.primary, backgroundColor: colors.bg, color: colors.text, fontSize: type.body, fontWeight: "600", lineHeight: 22 },
  govMaybe: { borderColor: colors.danger },
  govYes: { borderColor: colors.onSuccess, backgroundColor: colors.successBg, color: colors.onSuccess },
  steps: { marginTop: space.md, gap: space.sm },
  step: { flexDirection: "row", alignItems: "center", gap: space.md },
  marker: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  markerDone: { backgroundColor: colors.primary, borderColor: colors.primary },
  markerNow: { borderColor: colors.primary, borderWidth: 3 },
  markerText: { color: colors.text, fontSize: type.small, fontWeight: "700" },
  stepText: { flex: 1, color: colors.text, fontSize: type.body },
  stepNow: { fontWeight: "700" },
});
