import { requestRecordingPermissionsAsync } from "expo-audio";
import { requestCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AccountGate } from "../components/AccountGate";
import { LanguagePicker } from "../components/LanguagePicker";
import { Tour } from "../components/Tour";
import { refreshAccount, useAccount } from "../lib/account";
import { enablePush } from "../lib/push";
import { completeOnboarding, getProfile } from "../lib/profile";
import { normalizeProfile, validateProfile, type ProfileErrors, type ProfileInput } from "../lib/validation";
import { colors, radius, space, type } from "../theme";

// First sign-in (TRD decision 32): choose a language, watch the demo on the real screens, then the required
// details, consent and permissions. The account can report problems only once the details are saved.
// The mobile number is not yet verified by a code (on hold for the demo).

const STEPS = ["language", "demo", "details", "consent", "permissions"] as const;
type Step = (typeof STEPS)[number];
const PERMISSIONS = ["microphone", "location", "camera", "notifications"] as const;
type Permission = (typeof PERMISSIONS)[number];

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
  const [step, setStep] = useState<Step>("language");
  const [details, setDetails] = useState<ProfileInput>(EMPTY);
  const [taken, setTaken] = useState(false);
  const index = STEPS.indexOf(step);
  const back = () => index > 0 && setStep(STEPS[index - 1]!);

  // Android back goes to the previous step instead of closing the app mid-onboarding.
  useEffect(() => {
    if (Platform.OS === "web") return; // no hardware back on web (BackHandler only logs there)
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (index === 0) return false;
      back();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  if (step === "demo") {
    return <Tour doneLabel={t(replay ? "tour.finish" : "tour.start")} onDone={() => (replay ? router.replace("/settings") : setStep("details"))} />;
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        {index > 0 && step !== "permissions" ? (
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("detail.back")}>
            <Text style={styles.back}>‹ {t("detail.back")}</Text>
          </Pressable>
        ) : <View />}
        <View style={styles.dots} accessibilityLabel={t("onboarding.progress", { step: index + 1, total: STEPS.length })}>
          {STEPS.map((s, i) => <View key={s} style={[styles.dot, i <= index && styles.dotOn]} />)}
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {step === "language" && <LanguageStep onNext={() => setStep("demo")} />}
        {step === "details" && (
          <DetailsStep initial={details} taken={taken} onNext={(d) => { setDetails(d); setTaken(false); setStep("consent"); }} />
        )}
        {step === "consent" && (
          <Consent details={details} onTaken={() => { setTaken(true); setStep("details"); }} onDone={() => setStep("permissions")} />
        )}
        {step === "permissions" && <Permissions onDone={() => router.replace("/report")} />}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Primary({ label, onPress, disabled, busy }: { label: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }} style={[styles.primary, (disabled || busy) && { opacity: 0.4 }]}>
      {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{label}</Text>}
    </Pressable>
  );
}

function LanguageStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.title}>{t("onboarding.languageTitle")}</Text>
      <Text style={styles.lead}>{t("onboarding.languageLead")}</Text>
      <LanguagePicker />
      <View style={{ height: space.lg }} />
      <Primary label={t("onboarding.continue")} onPress={onNext} />
    </ScrollView>
  );
}

function DetailsStep({ initial, taken, onNext }: { initial: ProfileInput; taken: boolean; onNext: (d: ProfileInput) => void }) {
  const { t } = useTranslation();
  const account = useAccount();
  const [form, setForm] = useState<ProfileInput>({ ...initial, full_name: initial.full_name || account.name, email: account.email });
  const [errors, setErrors] = useState<ProfileErrors>({});

  useEffect(() => {
    getProfile()
      .then((p) => setForm((f) => ({ // only fill blanks: the person may already be typing
        ...f, full_name: f.full_name || (p.full_name ?? ""), mobile: f.mobile || (p.mobile ?? ""), city: f.city || (p.city ?? ""),
        father_name: f.father_name || (p.father_name ?? ""), address: f.address || (p.address ?? ""),
      })))
      .catch(() => {});
  }, []);

  function onContinue() {
    const found = validateProfile(form);
    setErrors(found);
    if (!Object.keys(found).length) onNext(form);
  }

  const field = (key: keyof ProfileInput, opts: { required?: boolean; keyboard?: "default" | "phone-pad"; note?: string; locked?: boolean; lines?: number } = {}) => (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{t(`onboarding.field.${key}`)}{opts.required ? " *" : ` (${t("onboarding.optional")})`}</Text>
      <TextInput value={form[key]} keyboardType={opts.keyboard ?? "default"} editable={!opts.locked}
        multiline={!!opts.lines} numberOfLines={opts.lines}
        maxLength={key === "address" ? 400 : 100}
        onChangeText={(v) => { setForm((f) => ({ ...f, [key]: v })); setErrors((e) => ({ ...e, [key]: undefined })); }}
        autoCapitalize={key === "email" ? "none" : "words"} accessibilityLabel={t(`onboarding.field.${key}`)}
        style={[styles.input, !!opts.lines && styles.multiline, opts.locked && styles.locked, errors[key] && { borderColor: colors.danger }]} />
      {errors[key] && <Text style={styles.error} accessibilityRole="alert">{t(`onboarding.error.${errors[key]}`, { field: t(`onboarding.field.${key}`) })}</Text>}
      {opts.note && <Text style={styles.hint}>{opts.note}</Text>}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t("onboarding.profileTitle")}</Text>
      <Text style={styles.lead}>{t("onboarding.profileLead")}</Text>
      {taken && <Text style={styles.warning} accessibilityRole="alert">{t("onboarding.mobileTaken")}</Text>}
      {field("full_name", { required: true })}
      {field("mobile", { required: true, keyboard: "phone-pad", note: t("onboarding.mobileNote") })}
      {field("email", { required: true, locked: true, note: t("onboarding.emailNote") })}
      {field("father_name")}
      {field("address", { lines: 3 })}
      {field("city")}
      <View style={{ height: space.lg }} />
      <Primary label={t("onboarding.continue")} onPress={onContinue} />
    </ScrollView>
  );
}

function Consent({ details, onDone, onTaken }: { details: ProfileInput; onDone: () => void; onTaken: () => void }) {
  const { t } = useTranslation();
  const [agreed, setAgreed] = useState(false);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const points = ["consent1", "consent2", "consent3", "consent4"] as const;

  async function onAgree() {
    setBusy(true);
    setFailed(false);
    try {
      await completeOnboarding(normalizeProfile(details));
      await refreshAccount();
      onDone();
    } catch (e) {
      if ((e as { message?: string }).message === "mobile_taken") onTaken();
      else setFailed(true);
      setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.title}>{t("onboarding.consentTitle")}</Text>
      {points.map((p) => (
        <View key={p} style={styles.point}>
          <Text style={styles.pointDot}>•</Text>
          <Text style={styles.pointText}>{t(`onboarding.${p}`)}</Text>
        </View>
      ))}
      <Pressable onPress={() => setFull((v) => !v)} accessibilityRole="button" accessibilityLabel={full ? t("onboarding.hideFull") : t("onboarding.readFull")} style={{ marginTop: space.sm }}>
        <Text style={styles.link}>{full ? t("onboarding.hideFull") : t("onboarding.readFull")}</Text>
      </Pressable>
      {full && <Text style={styles.fullText}>{t("onboarding.consentFull")}</Text>}
      <Pressable onPress={() => setAgreed((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} accessibilityLabel={t("onboarding.consentCheck")}
        style={styles.checkRow}>
        <View style={[styles.box, agreed && styles.boxOn]}>{agreed && <Text style={styles.boxTick}>✓</Text>}</View>
        <Text style={styles.checkText}>{t("onboarding.consentCheck")}</Text>
      </Pressable>
      {failed && <Text style={styles.error} accessibilityRole="alert">{t("home.error")}</Text>}
      <Primary label={t("onboarding.agree")} onPress={() => { void onAgree(); }} disabled={!agreed} busy={busy} />
    </ScrollView>
  );
}

const PERMISSION_ICON: Record<Permission, string> = { microphone: "🎤", location: "📍", camera: "📷", notifications: "🔔" };

function Permissions({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const permission = PERMISSIONS[i]!;
  const advance = () => (i < PERMISSIONS.length - 1 ? setI(i + 1) : onDone());

  return (
    <View style={styles.center}>
      <Text style={styles.small}>{t("onboarding.permissionCount", { n: i + 1, total: PERMISSIONS.length })}</Text>
      <View style={styles.card}>
        <Text style={styles.slideIcon}>{PERMISSION_ICON[permission]}</Text>
        <Text style={styles.slideTitle}>{t(`settings.perm.${permission}`)}</Text>
        <Text style={styles.slideBody}>{t(`onboarding.why.${permission}`)}</Text>
      </View>
      <View style={{ height: space.xl }} />
      <Primary label={t("onboarding.allow")} onPress={async () => { await ask(permission); advance(); }} />
      <Pressable onPress={advance} accessibilityRole="button" accessibilityLabel={t("onboarding.notNow")} style={{ marginTop: space.md }}>
        <Text style={styles.link}>{t("onboarding.notNow")}</Text>
      </Pressable>
      <Text style={[styles.hint, { textAlign: "center", marginTop: space.lg }]}>{t("onboarding.permissionNote")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: space.lg, paddingVertical: space.md, minHeight: 48 },
  back: { color: colors.primary, fontSize: type.body, fontWeight: "600" },
  dots: { flexDirection: "row", gap: 6, alignSelf: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotOn: { backgroundColor: colors.primary, width: 18 },
  center: { flex: 1, padding: space.xl, justifyContent: "center", alignItems: "stretch", width: "100%", maxWidth: 560, alignSelf: "center" },
  body: { padding: space.xl, paddingBottom: space.xxl, width: "100%", maxWidth: 560, alignSelf: "center" },
  title: { fontSize: type.hero, fontWeight: "700", color: colors.text },
  lead: { fontSize: type.body, color: colors.muted, marginTop: space.sm, lineHeight: 22, textAlign: "left" },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  warning: { color: colors.text, borderLeftWidth: 4, borderColor: colors.secondary, paddingLeft: space.sm, marginTop: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl, alignItems: "center" },
  slideIcon: { fontSize: 56 },
  slideTitle: { fontSize: type.title, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.md },
  slideBody: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.sm, lineHeight: 22 },
  label: { color: colors.muted, fontSize: type.small, marginBottom: space.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  multiline: { minHeight: 84, paddingVertical: space.sm, textAlignVertical: "top" },
  locked: { backgroundColor: colors.bg, color: colors.muted },
  error: { color: colors.danger, fontSize: type.small, marginTop: space.xs },
  point: { flexDirection: "row", gap: space.sm, marginTop: space.md },
  pointDot: { color: colors.primary, fontSize: type.body, fontWeight: "700" },
  pointText: { flex: 1, color: colors.text, fontSize: type.body, lineHeight: 22 },
  fullText: { color: colors.muted, fontSize: type.small, lineHeight: 20, marginTop: space.sm, padding: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  checkRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginVertical: space.xl },
  box: { width: 26, height: 26, borderRadius: 6, borderWidth: 2, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary },
  boxTick: { color: colors.onPrimary, fontWeight: "800" },
  checkText: { flex: 1, color: colors.text, fontSize: type.body, fontWeight: "600" },
  primary: { minHeight: 52, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontSize: type.body, fontWeight: "700" },
  link: { color: colors.primary, fontSize: type.body, fontWeight: "600", textAlign: "center" },
  small: { color: colors.muted, fontSize: type.small, textAlign: "center", marginBottom: space.md },
});
