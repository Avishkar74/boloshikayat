import { Redirect, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccount } from "../lib/account";
import { notify } from "../lib/dialog";
import { describeError } from "../lib/errors";
import { finishOnboarding, needsOnboarding } from "../lib/onboarding";
import { phoneUnavailable } from "../lib/phone";
import type { LinkOutcome } from "../lib/phoneLink";
import { saveProfile } from "../lib/profile";
import { ensureSession } from "../lib/supabase";
import { validateProfile } from "../lib/validation";
import { colors, radius, space, type } from "../theme";
import { LanguagePicker } from "./LanguagePicker";
import { PhoneSignIn } from "./PhoneSignIn";

// Sign in and sign up (TRD decision 31). Both prove the mobile number with a code; link-phone then makes the
// account for a new number or signs into the number's one account. Sign up also takes the name and consent.

export function AuthScreen({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useTranslation();
  const signup = mode === "signup";
  const account = useAccount();
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // link-phone needs a signed-in caller: a visitor gets the anonymous session that the number is then added to.
  useEffect(() => { ensureSession().catch((e) => setError(describeError(e, t))); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Redirect only someone who arrived signed in; signing in here finishes in onDone, after the name is saved.
  const arrived = useRef<boolean | null>(null);
  if (arrived.current === null && account !== "loading") arrived.current = account === "account";
  if (arrived.current) return <Redirect href="/report" />;

  const unavailable = phoneUnavailable() !== null;
  const nameOk = !validateProfile({ full_name: name, mobile: "9000000000", email: "", city: "" }).full_name;
  const ready = !signup || (nameOk && agreed);

  async function onDone(outcome: LinkOutcome) {
    if (signup && outcome === "linked") {
      await saveProfile({ full_name: name.trim(), consent_at: new Date().toISOString() }).catch(() => {}); // editable in Settings
    }
    if (signup && outcome === "recovered") notify(t("auth.alreadyExists"));
    await finishOnboarding();
    router.replace("/report");
  }

  const guest = () => (needsOnboarding() ? router.replace({ pathname: "/onboarding", params: { demo: "1" } }) : router.replace("/report"));

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.top}>
              <Pressable onPress={() => router.replace("/")} accessibilityRole="link" accessibilityLabel={t("auth.home")} style={styles.linkBox}>
                <Text style={styles.link}>‹ {t("auth.home")}</Text>
              </Pressable>
              <LanguagePicker compact />
            </View>
            <Text style={styles.title} accessibilityRole="header">{t(signup ? "auth.signUpTitle" : "auth.signInTitle")}</Text>
            <Text style={styles.lead}>{t(signup ? "auth.signUpLead" : "auth.signInLead")}</Text>

            {unavailable ? (
              <>
                <Text style={styles.warning} accessibilityRole="alert">{t("auth.unavailable")}</Text>
                <Pressable onPress={guest} style={styles.primary} accessibilityRole="button" accessibilityLabel={t("auth.guest")}>
                  <Text style={styles.primaryText}>{t("auth.guest")}</Text>
                </Pressable>
              </>
            ) : (
              <>
                {signup && (
                  <>
                    <Text style={styles.label}>{t("auth.name")}</Text>
                    <TextInput style={styles.input} value={name} onChangeText={setName} autoCapitalize="words" autoComplete="name"
                      accessibilityLabel={t("auth.name")} />
                    <Pressable onPress={() => setAgreed((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }}
                      accessibilityLabel={t("auth.consent")} style={styles.checkRow}>
                      <View style={[styles.box, agreed && styles.boxOn]}>{agreed && <Text style={styles.tick}>✓</Text>}</View>
                      <Text style={styles.checkText}>{t("auth.consent")}</Text>
                    </Pressable>
                  </>
                )}
                {ready ? <PhoneSignIn onDone={(o) => { void onDone(o); }} /> : <Text style={styles.hint}>{t("auth.nameFirst")}</Text>}
              </>
            )}
            {error && <Text style={styles.warning} accessibilityRole="alert">{error}</Text>}

            <Pressable onPress={() => router.replace(signup ? "/signin" : "/signup")} accessibilityRole="link"
              accessibilityLabel={t(signup ? "auth.haveAccount" : "auth.noAccount")} style={[styles.linkBox, { marginTop: space.lg, alignSelf: "center" }]}>
              <Text style={styles.link}>{t(signup ? "auth.haveAccount" : "auth.noAccount")}</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { flexGrow: 1, justifyContent: "center", padding: space.lg },
  card: { width: "100%", maxWidth: 440, alignSelf: "center", backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: type.hero, fontWeight: "700", color: colors.text, marginTop: space.md },
  lead: { fontSize: type.body, color: colors.muted, marginTop: space.sm, lineHeight: 22 },
  label: { color: colors.muted, fontSize: type.small, marginTop: space.lg, marginBottom: space.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  checkRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.lg, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.primary },
  tick: { color: colors.onPrimary, fontWeight: "800" },
  checkText: { flex: 1, color: colors.text, fontSize: type.body },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.md },
  warning: { color: colors.text, borderLeftWidth: 4, borderColor: colors.secondary, paddingLeft: space.sm, marginTop: space.lg },
  primary: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
  linkBox: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontWeight: "600", fontSize: type.body },
});
