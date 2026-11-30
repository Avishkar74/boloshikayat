import { Redirect, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { useAccount } from "../lib/account";
import { authSettings, finishRedirect, signIn, signInWithGoogle, signUp } from "../lib/auth";
import { authErrorKey } from "../lib/errors";
import { isTestMode } from "../lib/filingMode";
import { missingBackendKey } from "../lib/supabase";
import { spacing, tokens } from "../theme";
import { Button, Callout, Field, Heading, LinkButton, Screen, useFont } from "../ui";
import { Brand } from "./Brand";
import { LanguagePicker } from "./LanguagePicker";

// Sign in and sign up (TRD decision 32): Google, or e-mail and password. Anyone can sign up; onboarding follows.

const MIN_PASSWORD = 8;

export function AuthScreen({ mode }: { mode: "signin" | "signup" }) {
  const { t } = useTranslation();
  const signup = mode === "signup";
  const account = useAccount();
  const body = useFont("body");
  const caption = useFont("caption");
  const { code, error_description: refused } = useLocalSearchParams<{ code?: string; error_description?: string }>();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [error, setError] = useState<string | null>(refused ? "auth.error.failed" : null);
  const [notice, setNotice] = useState<string | null>(null);
  const [google, setGoogle] = useState<boolean | null>(null);

  useEffect(() => { authSettings().then((s) => setGoogle(s.google)).catch(() => setGoogle(false)); }, []);
  useEffect(() => {
    if (Platform.OS !== "web" && code) finishRedirect(code).catch((e) => setError(authErrorKey(e)));
  }, [code]);

  if (account.status === "ready") return <Redirect href="/report" />;
  if (account.status === "new" || account.status === "offline") return <Redirect href="/onboarding" />;

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const passwordOk = password.length >= (signup ? MIN_PASSWORD : 1);
  const valid = emailOk && passwordOk;
  // The button stays pressable and says what is missing instead of going grey without a reason.
  const reason = !emailOk ? t("auth.needEmail") : !passwordOk ? t("auth.needPassword", { n: MIN_PASSWORD }) : undefined;

  async function run(work: () => Promise<void>, via: "google" | "email") {
    setBusy(via);
    setError(null);
    setNotice(null);
    try {
      if (missingBackendKey) throw new Error(missingBackendKey);
      await work();
    } catch (e) {
      setError(authErrorKey(e));
    } finally {
      setBusy(null);
    }
  }

  const submit = () => {
    if (!valid || busy) return;
    void run(async () => {
      if (!signup) return signIn(email, password);
      const outcome = await signUp(email, password);
      if (outcome === "exists") setError("auth.error.exists");
      if (outcome === "check_email") setNotice(t("auth.checkEmail", { email: email.trim() }));
    }, "email");
  };

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <Screen contentStyle={styles.page}>
        <View style={styles.top}>
          {Platform.OS === "web" ? <LinkButton label={t("auth.home")} icon="chevron" onPress={() => router.replace("/")} tone="muted" /> : <View />}
          <LanguagePicker compact />
        </View>
        <Brand />
        <View style={styles.head}>
          <Heading level={1}>{t(signup ? "auth.signUpTitle" : "auth.signInTitle")}</Heading>
          <Text style={[body, { color: tokens.muted }]}>{t(signup ? "auth.signUpLead" : "auth.signInLead")}</Text>
        </View>
        {isTestMode() && <Callout tone="testMode" title={t("shell.testMode")} />}

        <View style={styles.form}>
          <Button label={t("auth.google")} variant="secondary" onPress={() => { void run(signInWithGoogle, "google"); }} loading={busy === "google"} disabled={!google || !!busy}
            disabledReason={google === false ? t("auth.googleOff") : undefined} fullWidth />
          <View style={styles.orRow} aria-hidden><View style={styles.rule} /><Text style={[caption, { color: tokens.muted }]}>{t("auth.or")}</Text><View style={styles.rule} /></View>
          <Field label={t("auth.email")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" />
          <Field label={t("auth.password")} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" hint={signup ? t("auth.passwordHint", { n: MIN_PASSWORD }) : undefined}
            autoComplete={signup ? "new-password" : "current-password"} textContentType={signup ? "newPassword" : "password"} onSubmitEditing={submit} />
          <Button label={t(signup ? "auth.createAccount" : "auth.signIn")} onPress={submit} loading={busy === "email"} disabled={!valid} disabledReason={reason} size="lg" fullWidth />
        </View>

        {notice && <Callout tone="info">{notice}</Callout>}
        {error && <Callout tone="danger">{t(error)}</Callout>}

        <View style={styles.switch}><LinkButton label={t(signup ? "auth.haveAccount" : "auth.noAccount")} onPress={() => router.replace(signup ? "/signin" : "/signup")} /></View>
        <Text style={[caption, { color: tokens.muted }]}>{t("auth.terms")}</Text>
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.paper },
  page: { gap: spacing[4], paddingBottom: spacing[8] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  head: { gap: spacing[2] },
  form: { gap: spacing[4] },
  orRow: { flexDirection: "row", alignItems: "center", gap: spacing[3] },
  rule: { flex: 1, height: 1, backgroundColor: tokens.rule },
  switch: { alignItems: "center" },
});
