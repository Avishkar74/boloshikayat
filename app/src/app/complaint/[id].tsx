import { failureRecovery, filingPlan, inWardGap, localeTag, type FilingPlan } from "@bolo/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { AccountGate } from "../../components/AccountGate";
import { AddressSearch } from "../../components/AddressSearch";
import { Disclosure } from "../../components/Disclosure";
import { planReason } from "../../components/FilingPlanNotice";
import { FilingProgress } from "../../components/FilingProgress";
import { MapPicker } from "../../components/MapPicker";
import { NeedsYouCard } from "../../components/NeedsYouCard";
import { PortalHandoff } from "../../components/PortalHandoff";
import { PortalStamp, TicketBlock } from "../../components/TicketBlock";
import { Heading, useTextStyle } from "../../components/typo";
import { currentLanguage } from "../../i18n";
import { confirmComplaint, discardComplaint, fixAddressAndRetry, retryComplaint, signedUrl, type ComplaintRow } from "../../lib/complaints";
import { portalName } from "../../lib/portalName";
import { userId } from "../../lib/supabase";
import { useComplaintLive } from "../../lib/useComplaintLive";
import { radii, spacing, tokens } from "../../theme";
import { Button, Callout, Card, LinkButton, pillForPhase, Screen, Sheet, StatusPill, useConfirm } from "../../ui";
import type { TFunction } from "i18next";

// Complaint detail (PRD story 5), status first: where it stands, what comes next, whether anything reached the government;
// then the one thing to do; everything else (the complaint, the form's picture, the activity log, the reference) sits in one
// closed "Your complaint" block. Opened from a notification or a link there is nothing to go back to, so Back falls back to the list.

export default function ComplaintScreen() {
  return <AccountGate><ComplaintDetail /></AccountGate>;
}

const goBack = () => { if (router.canGoBack()) router.back(); else router.replace("/complaints"); };

/** What the agent's browser shows right now: the worker uploads a picture every 2 s while it works. */
function LiveView({ complaintId, jobId }: { complaintId: string; jobId: number }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const url = await signedUrl("dry-run-screenshots", `${await userId()}/${complaintId}/${jobId}-live.png`).catch(() => null);
      if (alive && url) setUri(`${url}&t=${Date.now()}`);
    };
    void tick();
    const timer = setInterval(() => { void tick(); }, 3000);
    return () => { alive = false; clearInterval(timer); };
  }, [complaintId, jobId]);
  if (!uri) return null;
  return (
    <Card>
      <Heading level={2}>{t("detail.live")}</Heading>
      <Text style={text("caption", tokens.muted)}>{t("detail.liveNote")}</Text>
      <Image source={{ uri }} style={styles.screenshot} resizeMode="contain" accessibilityLabel={t("detail.live")}
        onError={() => setUri(null)} />
    </Card>
  );
}

function ComplaintDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(); // re-renders on a language change
  const text = useTextStyle();
  const [images, setImages] = useState<{ photos: string[]; screenshot: string | null }>({ photos: [], screenshot: null });
  const [footer, setFooter] = useState<ReactNode | null>(null);
  const { data, open, loadError, reload: load, clearError } = useComplaintLive(id);

  useEffect(() => {
    if (!data) return;
    let stale = false;
    Promise.all([
      Promise.all(data.complaint.photo_paths.map((p) => signedUrl("complaint-photos", p))),
      data.screenshotPath ? signedUrl("dry-run-screenshots", data.screenshotPath) : Promise.resolve(null),
    ]).then(([photos, screenshot]) => { if (!stale) setImages({ photos: photos.filter(Boolean) as string[], screenshot }); })
      .catch(() => {}); // a missing image only hides it
    return () => { stale = true; };
  }, [data?.complaint.photo_paths.join(","), data?.screenshotPath]);

  if (!data && loadError) {
    return (
      <Screen title={t("complaints.title")}>
        <Callout tone="danger">{t("list.loadError")}</Callout>
        <Button label={t("detail.retry")} fullWidth onPress={() => { clearError(); void load(); }} />
        <Button label={t("detail.back")} variant="secondary" fullWidth onPress={goBack} />
      </Screen>
    );
  }
  if (!data) return <Screen title={t("complaints.title")}><View accessibilityLiveRegion="polite" style={styles.loading}><ActivityIndicator color={tokens.primary} /><Text style={text("body", tokens.muted)}>{t("list.loading")}</Text></View></Screen>;

  const c = data.complaint;
  const plan = filingPlan({ channelId: c.portal_id, lat: c.lat, lng: c.lng, category: c.category });
  const assisted = plan.who === "agent";
  const portal = c.portal_id ? portalName(t, c.portal_id) : null;
  const time = (iso: string) => new Date(iso).toLocaleTimeString(localeTag(currentLanguage()), { timeStyle: "short" });
  const progress = !!c.portal_id && (assisted || c.state !== "drafted");
  const action = <ActionArea c={c} plan={plan} assisted={assisted} reload={load} setFooter={setFooter} />;

  return (
    <Screen title={`${c.summary} · ${t("detail.documentTitle")}`} footer={footer}>
      <View style={{ alignItems: "flex-start" }}><LinkButton label={t("detail.back")} onPress={goBack} /></View>

      {progress ? <FilingProgress detail={data} open={open} assisted={assisted} actions={action} /> : (
        <>
          <View style={{ gap: spacing[2] }}>
            <StatusPill label={t(c.portal_id ? "status.handoff" : "status.ready")} {...pillForPhase(c.portal_id ? "handoff" : "ready")} />
            {/* the hand-off's own heading ("File this on …") is the page title */}
            {c.portal_id ? null : <>
              <Heading level={1}>{t("done.noRouteTitle")}</Heading>
              <Text style={text("label", tokens.primary)}>{t(`category.${c.category}`)} · {c.summary}</Text>
              <Text style={text("body")}>{t("done.noRouteBody")}</Text>
            </>}
          </View>
          {action}
        </>
      )}

      {data.job && (c.state === "filing" || c.state === "needs_you") ? <LiveView complaintId={c.id} jobId={data.job.id} /> : null}

      <Disclosure title={t("detail.whatFiled")}>
        <Text style={text("label", tokens.primary)}>{t(`category.${c.category}`)} · {t(`severity.${c.severity}`)}{portal ? ` · ${portal}` : ` · ${t("complaints.noChannel")}`}</Text>
        <Text style={text("body")}>{c.description}</Text>
        <Text style={text("caption", tokens.muted)}>{t("readback.location")}</Text>
        <Text style={text("body")}>{c.address || c.location_text || t("readback.noLocation")}</Text>
        {c.lat != null && c.lng != null ? <MapPicker lat={c.lat} lng={c.lng} height={160} /> : null}
        {images.photos.length > 0 ? (
          <View style={styles.photos}>{images.photos.map((u) => <Image key={u} source={{ uri: u }} style={styles.photo} accessibilityLabel={t("photo.thumbnail")} />)}</View>
        ) : null}
        {images.screenshot ? <>
          <Text style={[text("label"), styles.sub]}>{t("detail.screenshot")}</Text>
          <Image source={{ uri: images.screenshot }} style={styles.screenshot} resizeMode="contain" accessibilityLabel={t("detail.screenshot")} />
        </> : null}
        <Text style={[text("label"), styles.sub]}>{t("detail.activity")}</Text>
        {data.steps.length === 0 ? <Text style={text("body", tokens.muted)}>{t("detail.noActivity")}</Text> : null}
        {data.steps.map((s) => (
          <View key={s.id} style={styles.step}>
            <View style={[styles.dot, s.code === "failed" && { backgroundColor: tokens.danger }]} />
            <Text style={[text("body"), { flex: 1 }]}>{t(`steps.${s.code}`, { portal: s.params.portal ? portalName(t, s.params.portal) : "" })}</Text>
            <Text style={text("caption", tokens.muted)}>{time(s.created_at)}</Text>
          </View>
        ))}
        <View style={styles.sub}><TicketBlock complaintId={c.id} /></View>
      </Disclosure>
    </Screen>
  );
}

/** The one place the user acts on this complaint: the hand-off, the first step, the agent's question, or the way out of a failure. */
function ActionArea({ c, plan, assisted, reload, setFooter }: {
  c: ComplaintRow; plan: FilingPlan; assisted: boolean; reload: () => Promise<void>; setFooter: (n: ReactNode | null) => void;
}) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);

  async function act(fn: () => Promise<void>) {
    setBusy(true); setProblem(false);
    try { await fn(); await reload(); } catch { setProblem(true); } finally { setBusy(false); }
  }
  const leave = () => router.replace("/complaints");
  async function discard(title: string, body: string) {
    if (await confirm({ title, body, confirm: t("approval.cancelYes"), cancel: t("approval.cancelNo"), destructive: true })) await act(async () => { await discardComplaint(c.id); leave(); });
  }
  const error = problem ? <Callout tone="danger">{t("home.error")}</Callout> : null;

  if (c.state === "needs_you") return <NeedsYouCard complaintId={c.id} onFooter={setFooter} onChanged={() => { void reload(); }} onDiscarded={leave} />;

  if (c.state === "drafted") {
    return (
      <View style={{ gap: spacing[4] }}>
        {assisted ? <Button label={t("readback.fileForMe")} icon="send" fullWidth loading={busy} onPress={() => act(() => confirmComplaint(c.id))} /> : null}
        {!assisted && c.portal_id ? <>
          <PortalHandoff channelId={c.portal_id} description={c.description} place={c.address || c.location_text} headingLevel={1} />
          <Reason t={t} plan={plan} category={c.category} />
        </> : null}
        {error}
        <LinkButton label={t("detail.deleteDraft")} tone="danger" onPress={() => { void discard(t("detail.deleteDraftTitle"), t("detail.deleteDraftBody")); }} />
        {dialog}
      </View>
    );
  }

  if (c.state === "failed") {
    // not sure it was filed: the status says to check the SMS first, and nothing here may file it again
    if ((c.failure_reason ?? "").split(":")[0] === "submit_outcome_unknown") return null;
    return (
      <FailedRecovery c={c} busy={busy} problem={error} onRetry={() => act(() => retryComplaint(c.id))} onFix={(place, refile) => act(() => fixAddressAndRetry(c.id, place, refile))}
        onCancel={() => { void discard(t("approval.cancelTitle"), t("approval.cancelBody")); }} dialog={dialog} />
    );
  }

  // finished: the number the government portal issued (if it was filed for real) comes first, as the stamp, then the next report
  if (c.state === "filed") {
    return (
      <View style={{ gap: spacing[4] }}>
        {c.ticket_number ? <PortalStamp ticket={c.ticket_number} /> : null}
        <Button label={t("done.another")} icon="mic" fullWidth onPress={() => router.replace("/report")} />
      </View>
    );
  }
  return error ? <>{error}</> : null;
}

/** A failed filing is never a dead end: fix the address, try again, or file it yourself on the portal; the first of these follows from why it failed. */
function FailedRecovery({ c, busy, problem, onRetry, onFix, onCancel, dialog }: {
  c: ComplaintRow; busy: boolean; problem: ReactNode; onRetry: () => void; onFix: (place: { address: string; lat: number; lng: number }, refile: boolean) => void; onCancel: () => void; dialog: ReactNode;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [sheet, setSheet] = useState(false);
  const failure = (c.failure_reason ?? "").split(":")[0]!;
  const first = failureRecovery(c.failure_reason);
  const fix = <Button key="fix" label={t("detail.fixAddress")} icon="map-pin" fullWidth variant={first === "edit_address" ? "primary" : "secondary"} onPress={() => setSheet(true)} />;
  const retry = <Button key="retry" label={t("detail.retry")} icon="refresh" fullWidth loading={busy} variant={first === "retry" ? "primary" : "secondary"} onPress={onRetry} />;
  return (
    <View style={{ gap: spacing[4] }}>
      <Text style={text("body")}>{t("detail.failed", { reason: t(`reasons.${failure}`, { defaultValue: c.failure_reason ?? "" }) })}</Text>
      {problem}
      {first === "edit_address" ? [fix, retry] : first === "retry" ? [retry, fix] : [retry]}
      {c.portal_id ? (first === "file_yourself"
        ? <PortalHandoff channelId={c.portal_id} description={c.description} place={c.address || c.location_text} headingLevel={2} />
        : <Disclosure title={t("detail.fileYourself", { portal: portalName(t, c.portal_id) })}><PortalHandoff channelId={c.portal_id} description={c.description} place={c.address || c.location_text} headingLevel={3} /></Disclosure>) : null}
      <LinkButton label={t("approval.cancel")} tone="danger" onPress={onCancel} accessibilityHint={t("approval.cancelHint")} />
      <AddressSheet visible={sheet} onClose={() => setSheet(false)} current={c.address || c.location_text} category={c.category} portalId={c.portal_id} busy={busy}
        onSave={(place, refile) => { setSheet(false); onFix(place, refile); }} />
      {dialog}
    </View>
  );
}

/** Why Bolo cannot file it, in one line, under the hand-off. */
function Reason({ t, plan, category }: { t: TFunction; plan: FilingPlan; category: ComplaintRow["category"] }) {
  const text = useTextStyle();
  const reason = planReason(t, plan, category);
  return reason ? <Text style={text("caption", tokens.muted)}>{reason}</Text> : null;
}

/** Pick a better address from the search, then save it and file again. If the new spot is outside what the agent files, it is saved as a draft with the hand-off. */
function AddressSheet({ visible, onClose, current, category, portalId, busy, onSave }: {
  visible: boolean; onClose: () => void; current: string | null; category: ComplaintRow["category"]; portalId: string | null; busy: boolean;
  onSave: (place: { address: string; lat: number; lng: number }, refile: boolean) => void;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [pick, setPick] = useState<{ label: string; lat: number; lng: number } | null>(null);
  const plan = pick ? filingPlan({ channelId: portalId, lat: pick.lat, lng: pick.lng, category }) : null;
  const refile = plan?.who === "agent";
  return (
    <Sheet visible={visible} onClose={onClose} title={t("detail.fixAddress")} closeLabel={t("detail.close")}>
      <View style={{ gap: spacing[3] }}>
        {current ? <Text style={text("body", tokens.muted)}>{t("detail.addressNow", { address: current })}</Text> : null}
        <Text style={text("body")}>{t("detail.addressHelp")}</Text>
        <AddressSearch onPick={(s) => setPick(s)} />
        {pick ? (
          <View style={{ gap: spacing[2] }}>
            <Text style={text("label")}>{t("detail.addressNew", { address: pick.label })}</Text>
            {!refile ? <Callout tone="needsYou">{t(plan && inWardGap(pick.lat, pick.lng) ? "plan.reason.gap" : "detail.addressOutside")}</Callout> : null}
            <Button label={t(refile ? "detail.saveAndRetry" : "detail.saveAddress")} fullWidth loading={busy} onPress={() => onSave({ address: pick.label, lat: pick.lat, lng: pick.lng }, refile)} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  loading: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
  photos: { flexDirection: "row", gap: spacing[2], flexWrap: "wrap" },
  photo: { width: 96, height: 96, borderRadius: radii.field },
  screenshot: { width: "100%", height: 420, borderRadius: radii.field, backgroundColor: tokens.sunk },
  step: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: 28 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: tokens.primary },
  sub: { marginTop: spacing[3] },
});
