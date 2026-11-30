import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { LanguagePicker } from "../../components/LanguagePicker";
import { refreshAccount, useAccount } from "../../lib/account";
import { notify } from "../../lib/dialog";
import { enablePush, forgetPush, pushPermission } from "../../lib/push";
import { deleteMyData, getProfile, saveProfile, type Profile } from "../../lib/profile";
import { normalizeProfile, validateProfile, type ProfileErrors } from "../../lib/validation";
import { supabase } from "../../lib/supabase";
import { spacing, tokens } from "../../theme";
import { Button, Callout, Card, Field, Heading, Icon, LinkButton, Screen, StatusPill, useConfirm, useFont } from "../../ui";

// Profile and settings (TRD 4.5): language, details, permission status, delete my data.

type Key = "full_name" | "mobile" | "email" | "city" | "father_name" | "address";

export default function Settings() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [perms, setPerms] = useState<Record<string, boolean>>({});
  const account = useAccount();
  const { confirm, dialog } = useConfirm();
  const body = useFont("body");
  const caption = useFont("caption");
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  useFocusEffect(useCallback(() => {
    getProfile().then(setProfile).catch(() => {});
    Promise.all([getRecordingPermissionsAsync(), Location.getForegroundPermissionsAsync(), getCameraPermissionsAsync(), pushPermission()])
      .then(([mic, loc, cam, push]) => setPerms({ microphone: mic.granted, location: loc.granted, camera: cam.granted, notifications: push }))
      .catch(() => {});
  }, []));

  const messages = (found: ProfileErrors): Partial<Record<Key, string>> => {
    const out: Partial<Record<Key, string>> = {};
    const label = (k: Key) => (k === "full_name" ? t("settings.name") : t(`onboarding.field.${k}`));
    for (const k of Object.keys(found) as Key[]) {
      if (k === "mobile") out[k] = t("settings.invalidMobile");
      else if (k === "email") out[k] = t("settings.invalidEmail");
      else out[k] = t(`onboarding.error.${found[k]}`, { field: label(k) });
    }
    return out;
  };

  async function onSave() {
    if (!profile) return;
    setProblem(null);
    const input = {
      full_name: profile.full_name ?? "", mobile: profile.mobile ?? "", email: profile.email ?? "", city: profile.city ?? "",
      father_name: profile.father_name ?? "", address: profile.address ?? "",
    };
    const found = messages(validateProfile(input));
    setErrors(found);
    if (Object.keys(found).length) return;
    try {
      await saveProfile(normalizeProfile(input));
    } catch (e) {
      // 23505: the number belongs to another account
      if ((e as { code?: string }).code === "23505") setErrors({ mobile: t("onboarding.mobileTaken") });
      else setProblem(t("home.error"));
      return;
    }
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 4000);
  }

  async function onDelete() {
    const yes = await confirm({
      title: t("settings.deleteTitle"), body: t("settings.deleteBody"), confirm: t("settings.deleteConfirm"), cancel: t("shell.cancel"), destructive: true,
    });
    if (!yes) return;
    try {
      await forgetPush(); // stop push to this device before the account goes
      await deleteMyData();
      notify(t("settings.deleted"), "info");
      await refreshAccount(); // the account has no details now, so the app asks for them again
    } catch {
      setProblem(t("home.error"));
    }
  }

  // Only this device is signed out.
  async function onSignOut() {
    try {
      await forgetPush();
      router.replace(Platform.OS === "web" ? "/" : "/signin");
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch {
      setProblem(t("home.error"));
    }
  }

  const field = (key: Key, label: string, opts: { keyboard?: "default" | "phone-pad" | "email-address"; lines?: number } = {}) => (
    <Field label={label} value={profile?.[key] ?? ""} keyboardType={opts.keyboard} autoCapitalize={key === "email" ? "none" : "words"} editable={key !== "email"}
      multiline={!!opts.lines} numberOfLines={opts.lines} error={errors[key]} autoComplete={key === "email" ? "email" : key === "mobile" ? "tel" : key === "full_name" ? "name" : undefined}
      onChangeText={(v) => { setProfile((p) => (p ? { ...p, [key]: v } : p)); setErrors((e) => ({ ...e, [key]: undefined })); }} />
  );

  return (
    <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <Screen safeTop={false} contentStyle={styles.page}>
        <Heading level={1}>{t("tabs.settings")}</Heading>
        {problem && <Callout tone="danger">{problem}</Callout>}

        <LanguagePicker row />

        <Section title={t("settings.profile")}>
          <Text style={[caption, styles.muted]}>{t("settings.profileNote")}</Text>
          {field("full_name", t("settings.name"))}
          {field("mobile", t("settings.mobile"), { keyboard: "phone-pad" })}
          {field("email", t("settings.email"), { keyboard: "email-address" })}
          {field("father_name", t("onboarding.field.father_name"))}
          {field("address", t("onboarding.field.address"), { lines: 3 })}
          {field("city", t("settings.city"))}
          <Button label={t("settings.save")} onPress={() => { void onSave(); }} fullWidth />
          {saved && (
            <View role="status" aria-live="polite" style={styles.savedRow}>
              <Icon name="check" size={18} color={tokens.success} />
              <Text style={[body, { color: tokens.ink }]}>{t("settings.saved")}</Text>
            </View>
          )}
        </Section>

        <Section title={t("settings.account")}>
          <Text style={[body, { color: tokens.ink }]}>{t("settings.signedInEmail", { email: account.email })}</Text>
          <Button label={t("settings.signOut")} variant="secondary" onPress={() => { void onSignOut(); }} fullWidth />
        </Section>

        <Section title={t("settings.permissions")}>
          {(["microphone", "location", "camera", "notifications"] as const).map((p) => (
            <View key={p} style={styles.permRow}>
              <Text style={[body, styles.flex, { color: tokens.ink }]}>{t(`settings.perm.${p}`)}</Text>
              {p === "notifications" && !perms[p] ? (
                <LinkButton label={`${t("onboarding.allow")} (${t(`settings.perm.${p}`)})`}
                  onPress={() => { void enablePush(true).then((on) => setPerms((x) => ({ ...x, notifications: on }))); }} />
              ) : perms[p] ? <StatusPill label={t("settings.allowed")} tone="success" icon="check" /> : <StatusPill label={t("settings.notAllowed")} tone="neutral" icon="alert" />}
            </View>
          ))}
          <LinkButton label={t("settings.openSystem")} onPress={() => { Linking.openSettings().catch(() => {}); }} />
        </Section>

        <Section title={t("onboarding.againTitle")}>
          <LinkButton label={t("onboarding.again")} icon="chevron" onPress={() => router.push("/onboarding?replay=1")} />
        </Section>

        <Section title={t("settings.privacy")}>
          <Text style={[caption, styles.muted]}>{t("settings.deleteBody")}</Text>
          <Button label={t("settings.deleteTitle")} variant="danger" onPress={() => { void onDelete(); }} fullWidth />
        </Section>
        {dialog}
      </Screen>
    </KeyboardAvoidingView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <Heading level={2}>{title}</Heading>
      <View style={styles.section}>{children}</View>
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: tokens.paper },
  page: { paddingBottom: spacing[8] },
  section: { gap: spacing[3] },
  muted: { color: tokens.muted },
  flex: { flex: 1 },
  permRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[3], minHeight: spacing[8] },
  savedRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },
});
