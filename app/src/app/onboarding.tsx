import { requestRecordingPermissionsAsync } from "expo-audio";
import { requestCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { AccountGate } from "../components/AccountGate";
import { LanguagePicker } from "../components/LanguagePicker";
import { Tour } from "../components/Tour";
import { refreshAccount, useAccount } from "../lib/account";
import { enablePush } from "../lib/push";
import { completeOnboarding, getProfile } from "../lib/profile";
import { normalizeProfile, validateProfile, type ProfileErrors, type ProfileInput } from "../lib/validation";
import { hit, radii, spacing, tokens } from "../theme";
import { Button, Callout, Card, Field, Heading, Icon, LinkButton, Screen, StatusPill, StickyActions, useFocusRing, useFont, type IconName } from "../ui";

// First sign-in (TRD decision 32), in three steps: choose a language, give the required details and agree, then allow what the
// app needs on one screen. A short demo on the real screens is offered at the end and can be replayed from Settings.
// The account can report problems only once the details are saved.

const STEPS = ["language", "details", "permissions"] as const;
type Step = (typeof STEPS)[number] | "demo";
const PERMISSIONS = ["microphone", "location", "camera", "notifications"] as const;
type Permission = (typeof PERMISSIONS)[number];
const PERMISSION_ICON: Record<Permission, IconName> = { microphone: "mic", location: "map-pin", camera: "camera", notifications: "info" };

const EMPTY: ProfileInput = { full_name: "", mobile: "", email: "", city: "", father_name: "", address: "" };

async function ask(permission: Permission): Promise<boolean> {
  try {
    if (permission === "microphone") return (await requestRecordingPermissionsAsync()).granted;
    if (permission === "location") return (await Location.requestForegroundPermissionsAsync()).granted;
    if (permission === "notifications") return await enablePush(true);
    return (await requestCameraPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export default function Onboarding() {
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const account = useAccount();
  // Whether the account was already finished on arrival: finishing here must still show the permission step.
  const arrivedReady = useRef<boolean | null>(null);
  if (arrivedReady.current === null && (account.status === "ready" || account.status === "new")) arrivedReady.current = account.status === "ready";

  if (account.status === "guest") return <Redirect href="/signin" />;
  if (account.status === "loading" || account.status === "offline") return <AccountGate>{null}</AccountGate>;
  if (arrivedReady.current && !replay) return <Redirect href="/report" />;
  return <Flow replay={!!replay} />;
}

function Flow({ replay }: { replay: boolean }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>(replay ? "demo" : "language");
  const [details, setDetails] = useState<ProfileInput>(EMPTY);
  const [taken, setTaken] = useState(false);
  const [afterDemo, setAfterDemo] = useState(false);
  const index = step === "demo" ? -1 : STEPS.indexOf(step);
  const back = () => { if (index > 0 && step !== "permissions") setStep(STEPS[index - 1]!); };

  // Android back goes to the previous step instead of closing the app mid-onboarding.
  useEffect(() => {
    if (Platform.OS === "web") return; // no hardware back on web (BackHandler only logs there)
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index <= 0) return false;
      back();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (step === "demo") {
    return <Tour doneLabel={t(replay ? "tour.finish" : "onboarding.backToSetup")} onDone={() => (replay ? router.replace("/settings") : (setAfterDemo(true), setStep("permissions")))} />;
  }

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "web" ? undefined : "padding"}>
      {/* the language list is long: its Continue stays pinned so nobody has to scroll past 23 rows to find it */}
      <Screen contentStyle={styles.page}
        footer={step === "language" ? <StickyActions><Button label={t("onboarding.continue")} onPress={() => setStep("details")} size="lg" fullWidth /></StickyActions> : undefined}>
        <View style={styles.top}>
          {index > 0 && step !== "permissions" ? <LinkButton label={t("detail.back")} icon="chevron" tone="muted" onPress={back} /> : <View />}
          <Progress index={index} />
        </View>
        {step === "language" && <LanguageStep />}
        {step === "details" && (
          <DetailsStep initial={details} taken={taken} onTaken={() => setTaken(false)} onDetails={setDetails} onDone={() => setStep("permissions")} onMobileTaken={() => setTaken(true)} />
        )}
        {step === "permissions" && <Permissions showDemo={!afterDemo} onDemo={() => setStep("demo")} onDone={() => router.replace("/report")} />}
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** "Step 2 of 3" in words with a bar, announced as a progress indicator. */
function Progress({ index }: { index: number }) {
  const { t } = useTranslation();
  const label = useFont("label");
  return (
    <View style={styles.progress} role="progressbar" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-valuetext={t("onboarding.progress", { step: index + 1, total: STEPS.length })}>
      <Text style={[label, { color: tokens.muted }]}>{t("onboarding.progress", { step: index + 1, total: STEPS.length })}</Text>
      <View style={styles.bars} aria-hidden>{STEPS.map((s, i) => <View key={s} style={[styles.bar, i <= index && { backgroundColor: tokens.primary }]} />)}</View>
    </View>
  );
}

function LanguageStep() {
  const { t } = useTranslation();
  const body = useFont("body");
  return (
    <>
      <View style={styles.head}>
        <Heading level={1}>{t("onboarding.languageTitle")}</Heading>
        <Text style={[body, { color: tokens.muted }]}>{t("onboarding.languageLead")}</Text>
      </View>
      <LanguagePicker />
    </>
  );
}

function DetailsStep({ initial, taken, onTaken, onDetails, onDone, onMobileTaken }: {
  initial: ProfileInput; taken: boolean; onTaken: () => void; onDetails: (d: ProfileInput) => void; onDone: () => void; onMobileTaken: () => void;
}) {
  const { t } = useTranslation();
  const account = useAccount();
  const body = useFont("body");
  const caption = useFont("caption");
  const [form, setForm] = useState<ProfileInput>({ ...initial, full_name: initial.full_name || account.name, email: account.email });
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [agreed, setAgreed] = useState(false);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const points = ["consent1", "consent2", "consent3", "consent4"] as const;

  useEffect(() => {
    getProfile()
      .then((p) => setForm((f) => ({ // only fill blanks: the person may already be typing
        ...f, full_name: f.full_name || (p.full_name ?? ""), mobile: f.mobile || (p.mobile ?? ""), city: f.city || (p.city ?? ""),
        father_name: f.father_name || (p.father_name ?? ""), address: f.address || (p.address ?? ""),
      })))
      .catch(() => {});
  }, []);

  async function onAgree() {
    const found = validateProfile(form);
    setErrors(found);
    if (Object.keys(found).length || !agreed) return;
    setBusy(true);
    setFailed(false);
    onDetails(form);
    try {
      await completeOnboarding(normalizeProfile(form));
      await refreshAccount();
      onDone();
    } catch (e) {
      if ((e as { message?: string }).message === "mobile_taken") { onMobileTaken(); setErrors({ mobile: "invalid" }); }
      else setFailed(true);
      setBusy(false);
    }
  }

  const field = (key: keyof ProfileInput, opts: { required?: boolean; keyboard?: "default" | "phone-pad"; hint?: string; locked?: boolean; lines?: number } = {}) => (
    <Field label={`${t(`onboarding.field.${key}`)}${opts.required ? " *" : ` (${t("onboarding.optional")})`}`} value={form[key]} keyboardType={opts.keyboard} editable={!opts.locked}
      multiline={!!opts.lines} numberOfLines={opts.lines} maxLength={key === "address" ? 400 : 100} hint={opts.hint}
      autoCapitalize={key === "email" ? "none" : "words"} autoComplete={key === "mobile" ? "tel" : key === "full_name" ? "name" : key === "email" ? "email" : undefined}
      error={key === "mobile" && taken ? t("onboarding.mobileTaken") : errors[key] ? t(`onboarding.error.${errors[key]}`, { field: t(`onboarding.field.${key}`) }) : undefined}
      onChangeText={(v) => { setForm((f) => ({ ...f, [key]: v })); setErrors((e) => ({ ...e, [key]: undefined })); if (key === "mobile") onTaken(); }} />
  );

  return (
    <>
      <View style={styles.head}>
        <Heading level={1}>{t("onboarding.profileTitle")}</Heading>
        <Text style={[body, { color: tokens.muted }]}>{t("onboarding.profileLead")}</Text>
      </View>
      <View style={styles.form}>
        {field("full_name", { required: true })}
        {field("mobile", { required: true, keyboard: "phone-pad", hint: t("onboarding.mobileNote") })}
        {field("email", { required: true, locked: true, hint: t("onboarding.emailNote") })}
        {field("father_name", { hint: t("onboarding.fatherNote") })}
        {field("address", { lines: 3 })}
        {field("city")}
      </View>

      <Card>
        <Heading level={2}>{t("onboarding.consentTitle")}</Heading>
        {points.map((p) => (
          <View key={p} style={styles.point}>
            <Icon name="check" size={18} color={tokens.primary} />
            <Text style={[body, styles.flex, { color: tokens.ink }]}>{t(`onboarding.${p}`)}</Text>
          </View>
        ))}
        <LinkButton label={full ? t("onboarding.hideFull") : t("onboarding.readFull")} onPress={() => setFull((v) => !v)} />
        {full && <Text style={[caption, { color: tokens.ink }]}>{t("onboarding.consentFull")}</Text>}
        <CheckRow checked={agreed} onToggle={() => setAgreed((v) => !v)} label={t("onboarding.consentCheck")} />
      </Card>
      {failed && <Callout tone="danger">{t("home.error")}</Callout>}
      <Button label={t("onboarding.agree")} onPress={() => { void onAgree(); }} loading={busy} disabled={!agreed} disabledReason={t("onboarding.tickFirst")} size="lg" fullWidth />
    </>
  );
}

function CheckRow({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  const { handlers, ring } = useFocusRing();
  const body = useFont("body");
  return (
    <Pressable {...handlers} onPress={onToggle} accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} style={[styles.check, ring]}>
      <View style={[styles.box, checked && { backgroundColor: tokens.primary, borderColor: tokens.primary }]}>{checked && <Icon name="check" size={18} color={tokens.onPrimary} />}</View>
      <Text style={[body, styles.flex, { color: tokens.ink }]}>{label}</Text>
    </Pressable>
  );
}

function Permissions({ showDemo, onDemo, onDone }: { showDemo: boolean; onDemo: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const body = useFont("body");
  const caption = useFont("caption");
  const [state, setState] = useState<Partial<Record<Permission, boolean>>>({});
  return (
    <>
      <View style={styles.head}>
        <Heading level={1}>{t("onboarding.permissionsTitle")}</Heading>
        <Text style={[body, { color: tokens.muted }]}>{t("onboarding.permissionNote")}</Text>
      </View>
      {PERMISSIONS.map((p) => (
        <Card key={p}>
          <View style={styles.permHead}>
            <Icon name={PERMISSION_ICON[p]} size={24} color={tokens.primary} />
            <Heading level={2} token="label" style={styles.flex}>{t(`settings.perm.${p}`)}</Heading>
            {state[p] === true && <StatusPill label={t("settings.allowed")} tone="success" icon="check" />}
            {state[p] === false && <StatusPill label={t("settings.notAllowed")} tone="neutral" icon="alert" />}
          </View>
          <Text style={[caption, { color: tokens.muted }]}>{t(`onboarding.why.${p}`)}</Text>
          {state[p] !== true && <Button label={t("onboarding.allow")} variant="secondary" onPress={() => { void ask(p).then((ok) => setState((s) => ({ ...s, [p]: ok }))); }} accessibilityHint={t(`settings.perm.${p}`)} />}
        </Card>
      ))}
      <Button label={t("onboarding.finish")} onPress={onDone} size="lg" fullWidth />
      {showDemo && <View style={styles.demo}><LinkButton label={t("onboarding.watchDemo")} icon="chevron" onPress={onDemo} /></View>}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.paper },
  page: { gap: spacing[4], paddingBottom: spacing[8] },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: hit.visual },
  progress: { gap: spacing[1], alignItems: "flex-end" },
  bars: { flexDirection: "row", gap: spacing[1] },
  bar: { width: spacing[6], height: spacing[1], borderRadius: radii.pill, backgroundColor: tokens.rule },
  head: { gap: spacing[2] },
  form: { gap: spacing[4] },
  flex: { flex: 1, minWidth: 0 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: spacing[2] },
  check: { flexDirection: "row", alignItems: "center", gap: spacing[3], minHeight: hit.visual, borderRadius: radii.field },
  box: { width: spacing[6], height: spacing[6], borderRadius: radii.field / 2, borderWidth: 2, borderColor: tokens.edge, alignItems: "center", justifyContent: "center", backgroundColor: tokens.surface },
  permHead: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  demo: { alignItems: "center" },
});
