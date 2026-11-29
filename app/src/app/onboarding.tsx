import { requestRecordingPermissionsAsync } from "expo-audio";
import { requestCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated, BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { currentLanguage, setLanguage } from "../i18n";
import { finishOnboarding } from "../lib/onboarding";
import { getProfile, saveProfile } from "../lib/profile";
import { normalizeProfile, validateProfile, type ProfileErrors, type ProfileInput } from "../lib/validation";
import { colors, radius, space, type } from "../theme";

// Onboarding (TRD 4.1): welcome, language, a short demo, profile, consent, then permissions one at a time.
// Nothing blocks: the backend may be down (saves are best effort) and every permission can be skipped.
// Phone OTP verification (Firebase) is Phase 3; the number is collected and marked as not yet verified.

const STEPS = ["welcome", "language", "demo", "profile", "consent", "permissions"] as const;
type Step = (typeof STEPS)[number];
const COMING_SOON = ["मराठी", "বাংলা", "தமிழ்", "తెలుగు", "ಕನ್ನಡ", "മലയാളം", "ગુજરાતી", "ਪੰਜਾਬੀ", "ଓଡ଼ିଆ"];
const PERMISSIONS = ["microphone", "location", "camera"] as const;
type Permission = (typeof PERMISSIONS)[number];

const best = (p: Promise<unknown>) => p.catch((e) => console.log("[onboarding] save skipped:", String(e)));

async function ask(permission: Permission): Promise<boolean> {
  try {
    if (permission === "microphone") return (await requestRecordingPermissionsAsync()).granted;
    if (permission === "location") return (await Location.requestForegroundPermissionsAsync()).granted;
    return (await requestCameraPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export default function Onboarding() {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>("welcome");
  const fade = useRef(new Animated.Value(1)).current;
  const index = STEPS.indexOf(step);

  function go(next: Step) {
    Animated.timing(fade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setStep(next);
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    });
  }
  const next = () => (index < STEPS.length - 1 ? go(STEPS[index + 1]!) : done());
  const back = () => index > 0 && go(STEPS[index - 1]!);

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

  async function done() {
    await finishOnboarding();
    router.replace("/");
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        {index > 0 ? (
          <Pressable onPress={back} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("detail.back")}>
            <Text style={styles.back}>‹ {t("detail.back")}</Text>
          </Pressable>
        ) : <View />}
        <View style={styles.dots} accessibilityLabel={t("onboarding.progress", { step: index + 1, total: STEPS.length })}>
          {STEPS.map((s, i) => <View key={s} style={[styles.dot, i <= index && styles.dotOn]} />)}
        </View>
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Animated.View style={{ flex: 1, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>
          {step === "welcome" && <Welcome onNext={next} />}
          {step === "language" && <LanguageStep onNext={next} />}
          {step === "demo" && <Demo onNext={next} />}
          {step === "profile" && <ProfileStep onNext={next} />}
          {step === "consent" && <Consent onNext={next} />}
          {step === "permissions" && <Permissions onDone={done} />}
        </Animated.View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Primary({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
      style={[styles.primary, disabled && { opacity: 0.4 }]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.center}>
      <View style={styles.logo}><Text style={styles.logoText}>🗣️</Text></View>
      <Text style={styles.hero}>Bolo Shikayat</Text>
      <Text style={styles.heroAlt}>बोलो शिकायत</Text>
      <Text style={styles.lead}>{t("onboarding.welcome")}</Text>
      <View style={{ height: space.xxl }} />
      <Primary label={t("onboarding.start")} onPress={onNext} />
    </View>
  );
}

function LanguageStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const choose = async (l: "en" | "hi") => {
    await setLanguage(l);
    void best(saveProfile({ language: l }));
  };
  return (
    <ScrollView contentContainerStyle={styles.body}>
      <Text style={styles.title}>{t("onboarding.languageTitle")}</Text>
      <Text style={styles.lead}>{t("onboarding.languageLead")}</Text>
      {(["en", "hi"] as const).map((l) => (
        <Pressable key={l} onPress={() => choose(l)} accessibilityRole="radio" accessibilityState={{ selected: lang === l }}
          style={[styles.option, lang === l && styles.optionOn]}>
          <Text style={[styles.optionText, lang === l && styles.optionTextOn]}>{l === "en" ? "English" : "हिन्दी"}</Text>
          {lang === l && <Text style={styles.optionTextOn}>✓</Text>}
        </Pressable>
      ))}
      <View style={styles.soonRow}>
        {COMING_SOON.map((n) => <Text key={n} style={styles.soon}>{n}</Text>)}
        <Text style={styles.soon}>{t("language.other")}</Text>
      </View>
      <Text style={styles.hint}>{t("settings.comingSoon")}</Text>
      <Primary label={t("onboarding.continue")} onPress={onNext} />
    </ScrollView>
  );
}

const SLIDES = [
  { icon: "🎤", key: "demo1" },
  { icon: "✅", key: "demo2" },
  { icon: "🏛️", key: "demo3" },
] as const;

function Demo({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const [i, setI] = useState(0);
  const slide = SLIDES[i]!;
  return (
    <View style={styles.center}>
      <View style={styles.card}>
        <Text style={styles.slideIcon}>{slide.icon}</Text>
        <Text style={styles.slideTitle}>{t(`onboarding.${slide.key}Title`)}</Text>
        <Text style={styles.slideBody}>{t(`onboarding.${slide.key}Body`)}</Text>
      </View>
      <View style={[styles.dots, { marginTop: space.lg }]}>
        {SLIDES.map((s, k) => <View key={s.key} style={[styles.dot, k === i && styles.dotOn]} />)}
      </View>
      <View style={{ height: space.xl }} />
      <Primary label={i < SLIDES.length - 1 ? t("onboarding.next") : t("onboarding.continue")}
        onPress={() => (i < SLIDES.length - 1 ? setI(i + 1) : onNext())} />
      <Pressable onPress={onNext} accessibilityRole="button" style={{ marginTop: space.md }}>
        <Text style={styles.link}>{t("onboarding.skip")}</Text>
      </Pressable>
    </View>
  );
}

function ProfileStep({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const [form, setForm] = useState<ProfileInput>({ full_name: "", mobile: "", email: "", city: "" });
  const [errors, setErrors] = useState<ProfileErrors>({});

  useEffect(() => {
    getProfile()
      .then((p) => setForm({ full_name: p.full_name ?? "", mobile: p.mobile ?? "", email: p.email ?? "", city: p.city ?? "" }))
      .catch(() => {});
  }, []);

  function onContinue() {
    const found = validateProfile(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    void best(saveProfile(normalizeProfile(form)));
    onNext();
  }

  const field = (key: keyof ProfileInput, keyboard: "default" | "phone-pad" | "email-address" = "default", required = false) => (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{t(`onboarding.field.${key}`)}{required ? " *" : ""}</Text>
      <TextInput value={form[key]} keyboardType={keyboard}
        onChangeText={(v) => { setForm((f) => ({ ...f, [key]: v })); setErrors((e) => ({ ...e, [key]: undefined })); }}
        autoCapitalize={key === "email" ? "none" : "words"} accessibilityLabel={t(`onboarding.field.${key}`)}
        style={[styles.input, errors[key] && { borderColor: colors.danger }]} />
      {errors[key] && <Text style={styles.error}>{t(`onboarding.error.${errors[key]}`, { field: t(`onboarding.field.${key}`) })}</Text>}
      {key === "mobile" && <Text style={styles.hint}>{t("onboarding.mobileNote")}</Text>}
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>{t("onboarding.profileTitle")}</Text>
      <Text style={styles.lead}>{t("onboarding.profileLead")}</Text>
      {field("full_name", "default", true)}
      {field("mobile", "phone-pad", true)}
      {field("email", "email-address")}
      {field("city")}
      <View style={{ height: space.lg }} />
      <Primary label={t("onboarding.continue")} onPress={onContinue} />
    </ScrollView>
  );
}

function Consent({ onNext }: { onNext: () => void }) {
  const { t } = useTranslation();
  const [agreed, setAgreed] = useState(false);
  const [full, setFull] = useState(false);
  const points = ["consent1", "consent2", "consent3", "consent4"] as const;

  function onAgree() {
    void best(saveProfile({ consent_at: new Date().toISOString() }));
    onNext();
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
      <Pressable onPress={() => setFull((v) => !v)} accessibilityRole="button" style={{ marginTop: space.sm }}>
        <Text style={styles.link}>{full ? t("onboarding.hideFull") : t("onboarding.readFull")}</Text>
      </Pressable>
      {full && <Text style={styles.fullText}>{t("onboarding.consentFull")}</Text>}
      <Pressable onPress={() => setAgreed((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }}
        style={styles.checkRow}>
        <View style={[styles.box, agreed && styles.boxOn]}>{agreed && <Text style={styles.boxTick}>✓</Text>}</View>
        <Text style={styles.checkText}>{t("onboarding.consentCheck")}</Text>
      </Pressable>
      <Primary label={t("onboarding.agree")} onPress={onAgree} disabled={!agreed} />
    </ScrollView>
  );
}

const PERMISSION_ICON: Record<Permission, string> = { microphone: "🎤", location: "📍", camera: "📷" };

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
      <Pressable onPress={advance} accessibilityRole="button" style={{ marginTop: space.md }}>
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
  center: { flex: 1, padding: space.xl, justifyContent: "center", alignItems: "stretch" },
  body: { padding: space.xl, paddingBottom: space.xxl },
  logo: { alignSelf: "center", width: 96, height: 96, borderRadius: 48, backgroundColor: colors.successBg, alignItems: "center", justifyContent: "center" },
  logoText: { fontSize: 44 },
  hero: { fontSize: 32, fontWeight: "800", color: colors.primary, textAlign: "center", marginTop: space.lg },
  heroAlt: { fontSize: type.title, color: colors.primary, textAlign: "center", marginTop: space.xs },
  title: { fontSize: type.hero, fontWeight: "700", color: colors.text },
  lead: { fontSize: type.body, color: colors.muted, marginTop: space.sm, lineHeight: 22, textAlign: "left" },
  option: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 56, paddingHorizontal: space.lg,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginTop: space.md },
  optionOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  optionText: { fontSize: type.title, color: colors.text },
  optionTextOn: { fontSize: type.title, color: colors.onPrimary, fontWeight: "700" },
  soonRow: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.lg },
  soon: { paddingHorizontal: space.md, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, color: colors.muted, opacity: 0.6 },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.sm, marginBottom: space.lg },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl, alignItems: "center" },
  slideIcon: { fontSize: 56 },
  slideTitle: { fontSize: type.title, fontWeight: "700", color: colors.text, textAlign: "center", marginTop: space.md },
  slideBody: { fontSize: type.body, color: colors.muted, textAlign: "center", marginTop: space.sm, lineHeight: 22 },
  label: { color: colors.muted, fontSize: type.small, marginBottom: space.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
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
