import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { confirmAction } from "../lib/dialog";
import { confirmCode, phoneUnavailable, sendCode } from "../lib/phone";
import { linkVerifiedPhone, type LinkOutcome } from "../lib/phoneLink";
import { cleanNumberInput, cooldownLeft, errorKey, PhoneAuthError, RESEND_COOLDOWN_S, toE164India } from "../lib/phoneShared";
import { colors, radius, space, type } from "../theme";

// Phone verification and sign-in: enter a +91 number, get a code, enter it. If the number already belongs to an
// account (recovery on a new device) the app signs into that account, after warning when this device has complaints.

type Phase = "number" | "code";

export function PhoneSignIn({ initialNumber = "", onDone }: { initialNumber?: string; onDone?: (outcome: LinkOutcome) => void }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>("number");
  const [number, setNumber] = useState(cleanNumberInput(initialNumber));
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState<string | null>(null);
  const token = useRef<string | null>(null);
  const unavailable = phoneUnavailable();

  useEffect(() => {
    if (sentAt === null || cooldownLeft(sentAt, now) === 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sentAt, now]);

  if (unavailable) {
    return <Text style={styles.hint} accessibilityRole="text">{t(unavailable === "needs_native_build" ? "phone.needsBuild" : "phone.notConfigured")}</Text>;
  }

  const e164 = toE164India(number);
  const left = cooldownLeft(sentAt, now);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(t(errorKey(e)));
      if (e instanceof PhoneAuthError && (e.code === "code_expired" || e.code === "no_pending_code")) setPhase("number");
    } finally {
      setBusy(false);
    }
  }

  const send = () => run(async () => {
    if (!e164) throw new PhoneAuthError("invalid_number");
    token.current = null; // a new code means a new proof
    await sendCode(e164);
    setSentAt(Date.now());
    setNow(Date.now());
    setCode("");
    setPhase("code");
  });

  async function finish(confirmSwitch: boolean) {
    const outcome = await linkVerifiedPhone(token.current!, confirmSwitch);
    if (outcome === "needs_confirm") {
      // Same number already has an account: switching leaves this device's anonymous complaints behind.
      // The token is kept so a confirmed switch needs no new SMS code (the code can be used only once).
      if (await confirmAction({ title: t("phone.switchTitle"), body: t("phone.switchBody"), confirm: t("phone.switchConfirm"), cancel: t("phone.switchCancel") })) {
        return finish(true);
      }
      return;
    }
    token.current = null;
    setNotice(t(outcome === "linked" ? "phone.linked" : "phone.recovered"));
    setPhase("number");
    onDone?.(outcome);
  }

  const verify = () => run(async () => {
    if (!/^\d{6}$/.test(code)) throw new PhoneAuthError("invalid_code");
    token.current ??= await confirmCode(code); // kept when linking failed after the code was accepted, so Verify can be retried
    await finish(false);
  });

  return (
    <View>
      {notice && <Text style={styles.ok} accessibilityLiveRegion="polite">{notice}</Text>}
      {phase === "number" ? (
        <>
          <Text style={styles.label}>{t("phone.numberLabel")}</Text>
          <View style={styles.row}>
            <Text style={styles.prefix} accessibilityLabel={t("phone.countryCode")}>+91</Text>
            <TextInput style={[styles.input, { flex: 1 }]} value={number} keyboardType="phone-pad" maxLength={14}
              autoComplete="tel-national" textContentType="telephoneNumber" editable={!busy}
              onChangeText={(v) => { setNumber(cleanNumberInput(v)); setError(null); }}
              accessibilityLabel={t("phone.numberLabel")} />
          </View>
          <Button label={busy ? t("phone.sending") : t("phone.sendCode")} onPress={send} disabled={busy || !e164} busy={busy} />
        </>
      ) : (
        <>
          <Text style={styles.hint} accessibilityLiveRegion="polite">{t("phone.codeSent", { mobile: `+91 ${number}` })}</Text>
          <Text style={styles.label}>{t("phone.codeLabel")}</Text>
          <TextInput style={[styles.input, styles.code]} value={code} keyboardType="number-pad" maxLength={6}
            autoComplete="sms-otp" textContentType="oneTimeCode" editable={!busy} autoFocus
            onChangeText={(v) => { setCode(v.replace(/\D/g, "").slice(0, 6)); setError(null); }}
            accessibilityLabel={t("phone.codeLabel")} />
          <Button label={busy ? t("phone.verifying") : t("phone.verify")} onPress={verify} disabled={busy || code.length !== 6} busy={busy} />
          <View style={styles.links}>
            <Pressable onPress={send} disabled={busy || left > 0} accessibilityRole="button" accessibilityState={{ disabled: busy || left > 0 }}
              accessibilityLabel={left > 0 ? t("phone.resendIn", { s: left }) : t("phone.resend")} style={styles.linkBox}>
              <Text style={[styles.link, (busy || left > 0) && { opacity: 0.4 }]}>
                {left > 0 ? t("phone.resendIn", { s: left }) : t("phone.resend")}
              </Text>
            </Pressable>
            <Pressable onPress={() => { setPhase("number"); setError(null); }} accessibilityRole="button" style={styles.linkBox}
              accessibilityLabel={t("phone.changeNumber")}>
              <Text style={styles.link}>{t("phone.changeNumber")}</Text>
            </Pressable>
          </View>
        </>
      )}
      {error && <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="assertive">{error}</Text>}
      <Text style={styles.small}>{t("phone.cooldownNote", { s: RESEND_COOLDOWN_S })}</Text>
    </View>
  );
}

function Button({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled: boolean; busy: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, busy }} style={[styles.primary, disabled && { opacity: 0.4 }]}>
      {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.muted, fontSize: type.small, marginTop: space.md, marginBottom: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  prefix: { minHeight: 48, textAlignVertical: "center", lineHeight: 48, color: colors.text, fontSize: type.body, fontWeight: "600" },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  code: { letterSpacing: 6, textAlign: "center", fontSize: type.title },
  primary: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: space.sm },
  linkBox: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontWeight: "600", fontSize: type.body },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.sm },
  small: { color: colors.muted, fontSize: type.small, marginTop: space.md },
  error: { color: colors.danger, fontSize: type.small, marginTop: space.md },
  ok: { color: colors.primary, fontSize: type.body, fontWeight: "600", marginTop: space.sm },
});
