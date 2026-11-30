import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SubmitPreview } from "@bolo/shared";
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { cancelComplaint, signedUrl } from "../lib/complaints";
import { otpErrorKey } from "../lib/errors";
import { answerRequest, openRequests, sendOtp, watchRequests, type InfoRequest } from "../lib/requests";
import { colors, radius, space, type } from "../theme";

// What the filing worker is waiting for on this complaint (TRD decision 24): each detail with the reason
// the portal needs it, the OTP, or permission to submit the filled form (decision 33). Answers go back while
// the worker keeps the portal form open.

/** Maps a send-otp failure to a message key (the function answers {error} with 409/502). */
async function errorKey(e: unknown): Promise<string> {
  // answer_info_request (a Postgres function) fails with the code as the message: request_closed or invalid_answer.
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

export function NeedsYouCard({ complaintId }: { complaintId: string }) {
  const { t } = useTranslation();
  const [requests, setRequests] = useState<InfoRequest[]>([]);
  const [values, setValues] = useState<Record<number, string>>({});
  const [invalid, setInvalid] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => openRequests(complaintId).then(setRequests).catch(() => {}), [complaintId]);
  useEffect(() => { load(); return watchRequests(load); }, [load]);

  if (!requests.length) return sent ? <Text style={[styles.card, styles.sent]}>{t("needsYou.sent")}</Text> : null;

  async function decide(action: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await action(); await load(); }
    catch (e) { setError(await errorKey(e)); }
    finally { setBusy(false); }
  }

  // Permission to submit is only offered next to what would be submitted.
  const approval = requests.find((r) => r.field === "submit_approval" && r.preview);
  if (approval) {
    return <Approval preview={approval.preview!} busy={busy} error={error}
      onSubmit={() => decide(async () => { await answerRequest(approval.id, "submit"); setSent(true); })}
      onDecline={() => decide(() => cancelComplaint(complaintId))} />;
  }

  const label = (r: InfoRequest) => t(`needsYou.field.${r.field}`, { defaultValue: r.label });
  const reason = (r: InfoRequest) => t(`needsYou.reason.${r.field}`, { defaultValue: r.reason });
  const otpOnly = requests.every((r) => r.kind === "otp");
  const valid = (r: InfoRequest, v: string) =>
    r.kind === "otp" ? /^\d{4,8}$/.test(v) : !!v && (!r.pattern || matches(r.pattern, v));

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
      setSent(true); setValues({});
      await load();
    } catch (e) {
      setError(await errorKey(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.title}>{otpOnly ? t("needsYou.otpTitle") : t("needsYou.title")}</Text>
      <Text style={styles.lead}>{otpOnly ? t("needsYou.otpLead") : t("needsYou.lead")}</Text>
      {requests.map((r) => (
        <View key={r.id} style={styles.field}>
          <Text style={styles.label}>{label(r)}</Text>
          <Text style={styles.reason}><Text style={styles.why}>{t("needsYou.why")}: </Text>{reason(r)}</Text>
          {r.kind === "choice" ? (
            <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel={label(r)}>
              {(r.options ?? []).map((o) => {
                const on = values[r.id] === o.value;
                const name = t(`needsYou.option.${o.label.toLowerCase()}`, { defaultValue: o.label });
                return (
                  <Pressable key={o.value} onPress={() => setValues((x) => ({ ...x, [r.id]: o.value }))} accessibilityRole="radio"
                    accessibilityState={{ checked: on }} accessibilityLabel={name} style={[styles.option, on && styles.optionOn]}>
                    <Text style={[styles.optionText, on && styles.optionTextOn]}>{name}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <TextInput
              style={[styles.input, invalid[r.id] && styles.inputBad, r.kind === "otp" && styles.otp]}
              value={values[r.id] ?? ""}
              onChangeText={(v) => { setValues((x) => ({ ...x, [r.id]: v })); setInvalid((x) => ({ ...x, [r.id]: false })); }}
              accessibilityLabel={label(r)}
              placeholder={r.kind === "otp" ? t("needsYou.otpPlaceholder") : undefined}
              keyboardType={r.kind === "otp" || r.field === "mobile" ? "number-pad" : "default"}
              maxLength={r.kind === "otp" ? 8 : 100}
              autoComplete={r.kind === "otp" ? "sms-otp" : "off"}
              textContentType={r.kind === "otp" ? "oneTimeCode" : "none"}
            />
          )}
          {invalid[r.id] && <Text accessibilityRole="alert" style={styles.bad}>{t("needsYou.invalid")}</Text>}
        </View>
      ))}
      {error && <Text accessibilityRole="alert" style={styles.bad}>{t(error)}</Text>}
      <Pressable onPress={submit} disabled={busy} accessibilityRole="button" accessibilityLabel={t("needsYou.send")}
        style={[styles.button, busy && { opacity: 0.6 }]}>
        <Text style={styles.buttonText}>{busy ? t("needsYou.sending") : t("needsYou.send")}</Text>
      </Pressable>
    </View>
  );
}

// The order the portal's form asks in (the database does not keep the order of the preview's keys).
const FIELD_ORDER = ["description", "address", "pincode", "district", "taluk", "department", "category", "officer",
  "anonymous", "name", "mobile", "gender", "fatherSpouse"];

/** The filled form, shown before anything is submitted: the values, a picture, and the user's decision. */
function Approval({ preview, busy, error, onSubmit, onDecline }: {
  preview: SubmitPreview; busy: boolean; error: string | null; onSubmit: () => void; onDecline: () => void;
}) {
  const { t } = useTranslation();
  const [picture, setPicture] = useState<string | null>(null);
  useEffect(() => { signedUrl("dry-run-screenshots", preview.screenshotPath).then(setPicture).catch(() => {}); }, [preview.screenshotPath]);
  const live = preview.mode === "live";

  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={styles.title} accessibilityRole="header">{t("approval.title")}</Text>
      <Text style={[styles.mode, live && styles.modeLive]}>{t(live ? "approval.live" : "approval.rehearsal")}</Text>
      {Object.entries(preview.fields).sort(([a], [b]) => FIELD_ORDER.indexOf(a) - FIELD_ORDER.indexOf(b)).map(([key, value]) => (
        <View key={key} style={styles.row}>
          <Text style={styles.reason}>{t(`approval.field.${key}`, { defaultValue: key })}</Text>
          <Text style={styles.value} selectable>{key === "anonymous" ? t("approval.yes") : value}</Text>
        </View>
      ))}
      {picture && (
        <Pressable onPress={() => { Linking.openURL(picture).catch(() => {}); }} accessibilityRole="link" accessibilityLabel={t("approval.picture")}>
          <Image source={{ uri: picture }} style={styles.picture} resizeMode="contain" />
          <Text style={styles.link}>{t("approval.picture")} ↗</Text>
        </Pressable>
      )}
      <Text style={styles.lead}>{t(live ? "approval.otpNext" : "approval.otpNextRehearsal")}</Text>
      {error && <Text accessibilityRole="alert" style={styles.bad}>{t(error)}</Text>}
      <Pressable onPress={onSubmit} disabled={busy} accessibilityRole="button" accessibilityLabel={t("approval.submit")}
        accessibilityState={{ disabled: busy }} style={[styles.button, busy && { opacity: 0.6 }]}>
        <Text style={styles.buttonText}>{busy ? t("needsYou.sending") : t("approval.submit")}</Text>
      </Pressable>
      <Pressable onPress={onDecline} disabled={busy} accessibilityRole="button" accessibilityLabel={t("approval.decline")}
        accessibilityState={{ disabled: busy }} style={styles.decline}>
        <Text style={styles.declineText}>{t("approval.decline")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  mode: { marginTop: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, color: colors.text, fontSize: type.body, lineHeight: 22 },
  modeLive: { borderColor: colors.danger, borderWidth: 2, fontWeight: "700" },
  row: { marginTop: space.md },
  value: { color: colors.text, fontSize: type.body, lineHeight: 22 },
  picture: { width: "100%", height: 360, marginTop: space.md, borderRadius: radius.sm, backgroundColor: colors.bg },
  link: { color: colors.primary, fontWeight: "600", textAlign: "center", marginVertical: space.sm },
  decline: { marginTop: space.sm, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  declineText: { color: colors.primary, fontWeight: "700", fontSize: type.body },
  card: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.secondary, backgroundColor: colors.surface },
  sent: { color: colors.onSuccess, backgroundColor: colors.successBg, borderColor: colors.successBg, fontWeight: "600" },
  title: { color: colors.text, fontSize: type.title, fontWeight: "700" },
  lead: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  field: { marginTop: space.lg },
  label: { color: colors.text, fontSize: type.body, fontWeight: "700" },
  reason: { color: colors.muted, fontSize: type.small, marginTop: 2, lineHeight: 18 },
  why: { fontWeight: "700" },
  input: { marginTop: space.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.bg },
  inputBad: { borderColor: colors.danger },
  otp: { fontSize: type.hero, letterSpacing: 8, textAlign: "center" },
  bad: { color: colors.danger, marginTop: space.xs },
  options: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
  option: { paddingHorizontal: space.lg, minHeight: 44, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.primary },
  optionOn: { backgroundColor: colors.primary },
  optionText: { color: colors.primary, fontWeight: "600" },
  optionTextOn: { color: colors.onPrimary },
  button: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  buttonText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
});
