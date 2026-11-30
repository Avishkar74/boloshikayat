import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccount } from "../lib/account";
import { authSettings, finishRedirect, signIn, signInWithGoogle, signUp } from "../lib/auth";
import { authErrorKey } from "../lib/errors";
import { missingBackendKey } from "../lib/supabase";
import { colors, radius, space, type } from "../theme";
import { LanguagePicker } from "./LanguagePicker";

// Sign in and sign up (TRD decision 32): Google, or e-mail and password. Anyone can sign up; onboarding follows.

const MIN_PASSWORD = 8;

export function AuthScreen({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useTranslation();
  const signup = mode === "signup";
  const account = useAccount();
  const { code, error_description: refused } = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(refused ? "auth.error.failed" : null);
  const [notice, setNotice] = useState<string | null>(null);
  const [google, setGoogle] = useState<boolean | null>(null);

  useEffect(() => { authSettings().then((s) => setGoogle(s.google)).catch(() => setGoogle(false)); }, []);
  useEffect(() => {
    if (Platform.OS !== "web" && code) finishRedirect(code).catch((e) => setError(authErrorKey(e)));
  }, [code]);

  if (account.status === "ready") return <Redirect href="/report" />;
  if (account.status === "new" || account.status === "offline") return <Redirect href="/onboarding" />;

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && password.length >= (signup ? MIN_PASSWORD : 1);

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (missingBackendKey) throw new Error(missingBackendKey);
      await work();
    } catch (e) {
      setError(authErrorKey(e));
    } finally {
      setBusy(false);
    }
  }

  const submit = () => {
    if (!valid || busy) return;
    void run(async () => {
      if (!signup) return signIn(email, password);
      const outcome = await signUp(email, password);
      if (outcome === "exists") setError("auth.error.exists");
      if (outcome === "check_email") setNotice(t("auth.checkEmail", { email: email.trim() }));
    });
  };

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.top}>
              {Platform.OS === "web" ? (
                <Pressable onPress={() => router.replace("/")} accessibilityRole="link" accessibilityLabel={t("auth.home")} style={styles.linkBox}>
                  <Text style={styles.link}>‹ {t("auth.home")}</Text>
                </Pressable>
              ) : <View />}
              <LanguagePicker compact />
            </View>
            <Text style={styles.title} accessibilityRole="header">{t(signup ? "auth.signUpTitle" : "auth.signInTitle")}</Text>
            <Text style={styles.lead}>{t(signup ? "auth.signUpLead" : "auth.signInLead")}</Text>

            <Pressable onPress={() => { void run(signInWithGoogle); }} disabled={busy || !google} accessibilityRole="button"
              accessibilityLabel={t("auth.google")} accessibilityState={{ disabled: busy || !google }}
              style={[styles.google, (busy || !google) && { opacity: 0.5 }]}>
              <Text style={styles.googleMark}>G</Text>
              <Text style={styles.googleText}>{t("auth.google")}</Text>
            </Pressable>
            {google === false && <Text style={styles.hint}>{t("auth.googleOff")}</Text>}

            <View style={styles.orRow}><View style={styles.rule} /><Text style={styles.or}>{t("auth.or")}</Text><View style={styles.rule} /></View>

            <Text style={styles.label}>{t("auth.email")}</Text>
            <TextInput style={styles.input} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none"
              autoCorrect={false} autoComplete="email" textContentType="emailAddress" accessibilityLabel={t("auth.email")} />
            <Text style={styles.label}>{t("auth.password")}</Text>
            <TextInput style={styles.input} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
              autoComplete={signup ? "new-password" : "current-password"} textContentType={signup ? "newPassword" : "password"}
              onSubmitEditing={submit} accessibilityLabel={t("auth.password")} />
            {signup && <Text style={styles.hint}>{t("auth.passwordHint", { n: MIN_PASSWORD })}</Text>}

            <Pressable onPress={submit} disabled={!valid || busy} accessibilityRole="button" accessibilityState={{ disabled: !valid || busy, busy }}
              accessibilityLabel={t(signup ? "auth.createAccount" : "auth.signIn")} style={[styles.primary, (!valid || busy) && { opacity: 0.4 }]}>
              {busy ? <ActivityIndicator color={colors.onPrimary} />
                : <Text style={styles.primaryText}>{t(signup ? "auth.createAccount" : "auth.signIn")}</Text>}
            </Pressable>

            {notice && <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text>}
            {error && <Text style={styles.error} accessibilityRole="alert">{t(error)}</Text>}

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
  google: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, flexDirection: "row", gap: space.sm, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface },
  googleMark: { fontSize: type.title, fontWeight: "800", color: colors.primary },
  googleText: { fontSize: type.body, fontWeight: "700", color: colors.text },
  orRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.lg },
  rule: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { color: colors.muted, fontSize: type.small },
  label: { color: colors.muted, fontSize: type.small, marginTop: space.md, marginBottom: space.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  notice: { color: colors.text, borderLeftWidth: 4, borderColor: colors.primary, paddingLeft: space.sm, marginTop: space.lg },
  error: { color: colors.danger, marginTop: space.md },
  primary: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
  linkBox: { minHeight: 44, justifyContent: "center" },
  link: { color: colors.primary, fontWeight: "600", fontSize: type.body },
});
