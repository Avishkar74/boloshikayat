import type { SubmitPreview } from "@bolo/shared";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { cancelComplaint, confirmComplaint, discardComplaint, signedUrl } from "../lib/complaints";
import { otpErrorKey } from "../lib/errors";
import { filingModeOf, type FilingMode } from "../lib/filingMode";
import { answerRequest, openRequests, sendOtp, watchRequests, type InfoRequest } from "../lib/requests";
import { CODE_HELP_AFTER_SECONDS, CODE_RESTART_AFTER_SECONDS, requestWindow, secondsSince } from "../lib/requestWindow";
import { hit, radii, spacing, tokens } from "../theme";
import { Button, Callout, Card, Field, Icon, LinkButton, StickyActions, useConfirm, useFocusRing } from "../ui";
import { Disclosure } from "./Disclosure";
import { useFooter, type FooterHost } from "./footerHost";
import { Heading, useTextStyle } from "./typo";

// What the filing worker is waiting for on this complaint (TRD decision 24): each detail with the reason the portal
// needs it, the code, or permission to submit the filled form (decision 33). Answers go back while the worker keeps
// the portal form open. This is the complaint screen's one action area. In a rehearsal every screen of it says so.

/** Maps a send failure to a message key (send-otp answers {error} with 409/502; answer_info_request fails with the code as its message). */
async function errorKey(e: unknown): Promise<string> {
  const message = (e as { message?: string } | null)?.message;
  if (message === "request_closed" || message === "invalid_answer") return otpErrorKey(undefined, message);
  try {
    const res = (e as { context?: Response }).context;
    const code = res ? ((await res.clone().json().catch(() => null)) as { error?: string } | null)?.error : undefined;
    return otpErrorKey(res?.status, code);
  } catch { /* fall through */ }
  return "home.error";
}

/** A server-supplied pattern that is not a valid regex must not crash the form: the server still validates. */
function matches(pattern: string, v: string): boolean {
  try { return new RegExp(pattern).test(v); } catch { return true; }
}

/** The current time, once a second while `active`. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const time = (ms: number, lang: string) => new Date(ms).toLocaleTimeString(lang, { timeStyle: "short" });

export function NeedsYouCard({ complaintId, onFooter, onChanged, onDiscarded }: {
  complaintId: string;
  /** The screen's sticky bar slot: the approval's actions go there (see footerHost). */
  onFooter?: FooterHost;
  /** The complaint changed state (kept as a draft, restarted): the screen reloads it. */
  onChanged?: () => void;
  /** The complaint was cancelled and removed: the screen leaves. */
  onDiscarded?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [requests, setRequests] = useState<InfoRequest[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [invalid, setInvalid] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<"info" | "otp" | "approval" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(() => openRequests(complaintId).then(setRequests).catch(() => {}), [complaintId]);
  useEffect(() => { load(); return watchRequests(load); }, [load]);

  const approval = requests.find((r) => r.field === "submit_approval" && r.preview);
  const otp = requests.find((r) => r.kind === "otp");
  const mode = filingModeOf({ previewMode: approval?.preview?.mode, fields: requests.map((r) => r.field) });
  const watched = approval ?? otp ?? requests[0];
  const now = useNow(!!watched);

  async function decide(action: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await action(); await load(); }
    catch (e) { setError(await errorKey(e)); }
    finally { setBusy(false); }
  }

  const approve = () => decide(async () => { await answerRequest(approval!.id, "submit"); setSent("approval"); });
  const keepDraft = () => decide(async () => { await cancelComplaint(complaintId); onChanged?.(); });
  async function cancelAll() {
    if (!(await confirm({ title: t("approval.cancelTitle"), body: t("approval.cancelBody"), confirm: t("approval.cancelYes"), cancel: t("approval.cancelNo"), destructive: true }))) return;
    await decide(async () => { await discardComplaint(complaintId); onDiscarded?.(); });
  }
  async function restart() {
    if (!(await confirm({ title: t("needsYou.restartTitle"), body: t("needsYou.restartBody"), confirm: t("needsYou.restartYes"), cancel: t("approval.cancelNo") }))) return;
    await decide(async () => { await cancelComplaint(complaintId); await confirmComplaint(complaintId); onChanged?.(); });
  }

  // The approval's actions live in the screen's sticky bar (or draw their own bar when no screen offers one).
  const act = useRef({ approve, keepDraft });
  act.current = { approve, keepDraft };
  const footerNode = approval ? (
    <StickyActions>
      <Button label={t(mode === "live" ? "approval.submit" : "approval.submitTest")} icon="check" fullWidth loading={busy} onPress={() => { void act.current.approve(); }} />
      <Button label={t("approval.keepDraft")} variant="secondary" fullWidth onPress={() => { void act.current.keepDraft(); }} accessibilityHint={t("approval.keepDraftHint")} />
    </StickyActions>
  ) : null;
  const hosted = useFooter(onFooter, footerNode, [!!approval, busy, mode, i18n.language]);

  if (!requests.length) {
    const msg = sent === "approval" ? "needsYou.sentApproval" : sent === "otp" ? "needsYou.otpSent" : sent ? "needsYou.sent" : null;
    return <>{msg ? <Callout tone="info">{t(msg)}</Callout> : null}{dialog}</>;
  }

  const notice = <ModeNotice mode={mode} />;

  if (approval) {
    return (
      <View style={{ gap: spacing[4] }}>
        {notice}
        <Approval preview={approval.preview!} error={error} onCancel={cancelAll} busy={busy} until={<Window request={approval} now={now} lang={i18n.language} />} />
        {hosted ? null : footerNode}
        {dialog}
      </View>
    );
  }

  const label = (r: InfoRequest) => t(`needsYou.field.${r.field}`, { defaultValue: r.label });
  const reason = (r: InfoRequest) => t(`needsYou.reason.${r.field}`, { defaultValue: r.reason });
  const otpOnly = requests.every((r) => r.kind === "otp");
  const valid = (r: InfoRequest, v: string) => r.kind === "otp" ? /^\d{4,8}$/.test(v) : !!v && (!r.pattern || matches(r.pattern, v));

  async function submit() {
    const bad = Object.fromEntries(requests.map((r) => [r.id, !valid(r, (values[r.id] ?? "").trim())]));
    setInvalid(bad);
    if (Object.values(bad).some(Boolean)) return;
    setBusy(true); setError(null);
    try {
      for (const r of requests) {
        const v = values[r.id]!.trim();
        await (r.kind === "otp" ? sendOtp(r.id, v) : answerRequest(r.id, v));
      }
      setSent(otpOnly ? "otp" : "info"); setValues({});
      await load();
    } catch (e) {
      setError(await errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  const failedSend = error === "otp.workerUnreachable" || error === "otp.requestClosed";
  return (
    <View style={{ gap: spacing[4] }}>
      {notice}
      <Card accent="needsYou">
        <Heading level={2}>{otpOnly ? t("needsYou.otpTitle") : t("needsYou.title")}</Heading>
        <Body>{otpOnly ? t("needsYou.otpLead") : t("needsYou.lead")}</Body>
        {requests.map((r) => r.kind === "choice" ? (
          <Choice key={r.id} label={label(r)} why={reason(r)} options={r.options ?? []} value={values[r.id]} error={invalid[r.id] ? t("needsYou.choose") : undefined}
            onChange={(v) => { setValues((x) => ({ ...x, [r.id]: v })); setInvalid((x) => ({ ...x, [r.id]: false })); }} />
        ) : (
          <Field key={r.id} label={label(r)} value={values[r.id] ?? ""}
            hint={r.kind === "otp" ? `${t("needsYou.why")}: ${reason(r)} ${t("needsYou.otpHint")}` : `${t("needsYou.why")}: ${reason(r)}`}
            error={invalid[r.id] ? t(r.kind === "otp" ? "needsYou.otpInvalid" : "needsYou.invalid") : undefined}
            onChangeText={(v) => { setValues((x) => ({ ...x, [r.id]: r.kind === "otp" ? v.replace(/\D/g, "") : v })); setInvalid((x) => ({ ...x, [r.id]: false })); }}
            keyboardType={r.kind === "otp" || r.field === "mobile" ? "number-pad" : "default"} inputMode={r.kind === "otp" || r.field === "mobile" ? "numeric" : "text"}
            maxLength={r.kind === "otp" ? 8 : 100} autoComplete={r.kind === "otp" ? "one-time-code" : "off"} textContentType={r.kind === "otp" ? "oneTimeCode" : "none"} />
        ))}
        {error ? <SendError code={error} /> : null}
        <Button label={busy ? t("needsYou.sending") : t(failedSend ? "needsYou.sendAgain" : otpOnly ? "needsYou.sendCode" : "needsYou.send")} fullWidth loading={busy} onPress={() => { void submit(); }} />
        {otp ? <CodeHelp request={otp} now={now} lang={i18n.language} onRestart={restart} /> : <Window request={watched!} now={now} lang={i18n.language} />}
      </Card>
      <Button label={t("approval.cancel")} variant="danger" fullWidth onPress={() => { void cancelAll(); }} accessibilityHint={t("approval.cancelHint")} />
      {dialog}
    </View>
  );
}

function Body({ children }: { children: string }) {
  const text = useTextStyle();
  return <Text style={text("body")}>{children}</Text>;
}

/** A rehearsal says so on every screen of the approval flow; a real submission says that instead. */
function ModeNotice({ mode }: { mode: FilingMode | null }) {
  const { t } = useTranslation();
  if (mode === "rehearsal") return <Callout tone="testMode" title={t("approval.testModeTitle")}>{t("approval.rehearsal")}</Callout>;
  return null;
}

function SendError({ code }: { code: string }) {
  const { t } = useTranslation();
  const title = code === "otp.workerUnreachable" ? t("needsYou.offlineTitle") : code === "otp.requestClosed" ? t("needsYou.expiredTitle") : undefined;
  return <Callout tone="danger" title={title}>{t(code)}</Callout>;
}

/** How long the form stays open. Plain until the last seconds, then a countdown; never blocks (the server decides). */
function Window({ request, now, lang }: { request: InfoRequest; now: number; lang: string }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const w = requestWindow(request.created_at, now);
  if (w.kind === "closing") return <Text role="timer" accessibilityLiveRegion="assertive" style={text("label", tokens.danger)}>{t("needsYou.closingIn", { seconds: w.secondsLeft })}</Text>;
  if (w.kind === "expired") return <Text role="status" style={text("caption", tokens.muted)}>{t("needsYou.mayHaveClosed")}</Text>;
  return <Text style={text("caption", tokens.muted)}>{t("needsYou.openUntil", { time: time(w.closesAt, lang) })}</Text>;
}

/** After a minute without a code: what to expect. After two: a way to ask for a new one (the portal form is reopened from the start). */
function CodeHelp({ request, now, lang, onRestart }: { request: InfoRequest; now: number; lang: string; onRestart: () => void }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const waited = secondsSince(request.created_at, now);
  return (
    <View style={{ gap: spacing[2] }}>
      <Window request={request} now={now} lang={lang} />
      {waited >= CODE_HELP_AFTER_SECONDS ? (
        <View style={{ gap: spacing[2] }}>
          <Text style={text("label")}>{t("needsYou.noCodeTitle")}</Text>
          <Text style={text("body")}>{t("needsYou.noCodeBody")}</Text>
          {waited >= CODE_RESTART_AFTER_SECONDS ? <Button label={t("needsYou.restart")} variant="secondary" icon="refresh" fullWidth onPress={onRestart} /> : null}
        </View>
      ) : null}
    </View>
  );
}

function Choice({ label, why, options, value, error, onChange }: {
  label: string; why: string; options: { value: string; label: string }[]; value: string | undefined; error?: string; onChange: (v: string) => void;
}) {
  const { t } = useTranslation();
  const text = useTextStyle();
  return (
    <View style={{ gap: spacing[2] }}>
      <Text style={text("label")}>{label}</Text>
      <Text style={text("caption", tokens.muted)}>{t("needsYou.why")}: {why}</Text>
      <View role="radiogroup" accessibilityLabel={label} style={styles.options}>
        {options.map((o) => <Option key={o.value} name={t(`needsYou.option.${o.label.toLowerCase()}`, { defaultValue: o.label })} on={value === o.value} onPress={() => onChange(o.value)} />)}
      </View>
      {error ? <View role="alert" style={{ flexDirection: "row", gap: spacing[1] }}><Icon name="alert" size={16} color={tokens.danger} /><Text style={text("caption", tokens.danger)}>{error}</Text></View> : null}
    </View>
  );
}

// A choice is shown by a check and a filled look, not by colour alone.
function Option({ name, on, onPress }: { name: string; on: boolean; onPress: () => void }) {
  const text = useTextStyle();
  const { handlers, ring } = useFocusRing();
  return (
    <Pressable {...handlers} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={name}
      style={[styles.option, on && styles.optionOn, ring]}>
      {on ? <Icon name="check" size={16} color={tokens.onPrimary} /> : null}
      <Text style={text("label", on ? tokens.onPrimary : tokens.primary)}>{name}</Text>
    </Pressable>
  );
}

// The order the portal's form asks in (the database does not keep the order of the preview's keys), in three groups.
const GROUPS: { id: "you" | "problem" | "portal"; keys: string[] }[] = [
  { id: "you", keys: ["name", "mobile", "gender", "fatherSpouse", "anonymous"] },
  { id: "problem", keys: ["description", "address", "pincode", "district", "taluk"] },
  { id: "portal", keys: ["department", "category", "officer"] },
];
const LONG_TEXT = 180;

/** The filled form, shown before anything is submitted: your details first and open, then the problem, then the portal's own fields, then a picture. The decision is in the sticky bar. */
function Approval({ preview, error, busy, onCancel, until }: { preview: SubmitPreview; error: string | null; busy: boolean; onCancel: () => void; until: ReactNode }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => { signedUrl("dry-run-screenshots", preview.screenshotPath).then(setPicture).catch(() => {}); }, [preview.screenshotPath]);
  const live = preview.mode === "live";
  const known = new Set(GROUPS.flatMap((g) => g.keys));
  const extra = Object.keys(preview.fields).filter((k) => !known.has(k));

  return (
    <View style={{ gap: spacing[4] }}>
      <Heading level={2}>{t("approval.title")}</Heading>
      {live ? <Callout tone="needsYou" title={t("approval.liveTitle")}>{t("approval.live")}</Callout> : null}
      {GROUPS.map((g) => {
        const keys = [...g.keys, ...(g.id === "portal" ? extra : [])].filter((k) => preview.fields[k] !== undefined);
        if (!keys.length) return null;
        return (
          <Card key={g.id}>
            <Heading level={3}>{t(`approval.group.${g.id}`)}</Heading>
            {g.id === "you" ? <Text style={text("caption", tokens.muted)}>{t("approval.youNote")}</Text> : null}
            {keys.map((k) => <Row key={k} label={t(`approval.field.${k}`, { defaultValue: k })} value={k === "anonymous" ? t("approval.yes") : preview.fields[k]!} />)}
          </Card>
        );
      })}
      {picture ? (
        <Disclosure title={t("approval.picture")}>
          <Image source={{ uri: picture }} style={styles.picture} resizeMode="contain" accessibilityLabel={t("approval.pictureAlt")} />
          <LinkButton label={t("approval.pictureOpen")} icon="file" onPress={() => { Linking.openURL(picture).catch(() => {}); }} />
        </Disclosure>
      ) : null}
      <Text style={text("body")}>{t(live ? "approval.otpNext" : "approval.otpNextRehearsal")}</Text>
      {until}
      {error ? <SendError code={error} /> : null}
      <View style={{ gap: spacing[1] }}>
        <Text style={text("caption", tokens.muted)}>{t("approval.keepDraftHint")}</Text>
        <Button label={t("approval.cancel")} variant="danger" fullWidth onPress={onCancel} accessibilityHint={t("approval.cancelHint")} />
        {busy ? <Text role="status" style={text("caption", tokens.muted)}>{t("needsYou.sending")}</Text> : null}
      </View>
    </View>
  );
}

/** One value. A long text shows its first lines and opens in place. */
function Row({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [more, setMore] = useState(false);
  const long = value.length > LONG_TEXT;
  return (
    <View style={{ gap: 2 }}>
      <Text style={text("caption", tokens.muted)}>{label}</Text>
      <Text style={text("body")} selectable numberOfLines={long && !more ? 3 : undefined}>{value}</Text>
      {long ? <View style={{ alignItems: "flex-start" }}><Button label={t(more ? "detail.showLess" : "detail.showMore")} variant="quiet" onPress={() => setMore((v) => !v)} /></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  option: { flexDirection: "row", alignItems: "center", gap: spacing[1], paddingHorizontal: spacing[4], minHeight: hit.floor, borderRadius: radii.pill, borderWidth: 1.5, borderColor: tokens.primary, backgroundColor: tokens.surface },
  optionOn: { backgroundColor: tokens.primary },
  picture: { width: "100%", height: 360, borderRadius: radii.field, backgroundColor: tokens.sunk },
});
