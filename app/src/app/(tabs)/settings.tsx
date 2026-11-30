import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LanguagePicker } from "../../components/LanguagePicker";
import { refreshAccount, useAccount } from "../../lib/account";
import { confirmAction, notify } from "../../lib/dialog";
import { enablePush, forgetPush, pushPermission } from "../../lib/push";
import { deleteMyData, getProfile, saveProfile, type Profile } from "../../lib/profile";
import { normalizeProfile, validateProfile } from "../../lib/validation";
import { supabase } from "../../lib/supabase";
import { colors, radius, space, type } from "../../theme";

// Profile and settings (TRD 4.5): language, details, permission status, delete my data.

type Field = "full_name" | "mobile" | "email" | "city" | "father_name" | "address";

export default function Settings() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [perms, setPerms] = useState<Record<string, boolean>>({});
  const account = useAccount();
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);

  useFocusEffect(useCallback(() => {
    getProfile().then(setProfile).catch(() => {});
    Promise.all([getRecordingPermissionsAsync(), Location.getForegroundPermissionsAsync(), getCameraPermissionsAsync(), pushPermission()])
      .then(([mic, loc, cam, push]) => setPerms({ microphone: mic.granted, location: loc.granted, camera: cam.granted, notifications: push }))
      .catch(() => {});
  }, []));

  async function onSave() {
    if (!profile) return;
    const input = {
      full_name: profile.full_name ?? "", mobile: profile.mobile ?? "", email: profile.email ?? "", city: profile.city ?? "",
      father_name: profile.father_name ?? "", address: profile.address ?? "",
    };
    const errors = validateProfile(input);
    if (errors.full_name) return notify(t(`onboarding.error.${errors.full_name}`, { field: t("settings.name") }));
    if (errors.mobile) return notify(t("settings.invalidMobile"));
    if (errors.father_name) return notify(t(`onboarding.error.${errors.father_name}`, { field: t("onboarding.field.father_name") }));
    if (errors.address) return notify(t(`onboarding.error.${errors.address}`, { field: t("onboarding.field.address") }));
    try {
      await saveProfile(normalizeProfile(input));
    } catch (e) {
      // 23505: the number belongs to another account
      return notify(t((e as { code?: string }).code === "23505" ? "onboarding.mobileTaken" : "home.error"));
    }
    setSaved(true);
    clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), 2000);
  }

  async function onDelete() {
    const yes = await confirmAction({
      title: t("settings.deleteTitle"), body: t("settings.deleteBody"), confirm: t("settings.deleteConfirm"), cancel: t("detail.cancel"), destructive: true,
    });
    if (!yes) return;
    try {
      await forgetPush(); // stop push to this device before the account goes
      await deleteMyData();
      notify(t("settings.deleted"));
      await refreshAccount(); // the account has no details now, so the app asks for them again
    } catch {
      notify(t("home.error"));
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
      notify(t("home.error"));
    }
  }

  const field = (key: Field, label: string, keyboard: "default" | "phone-pad" | "email-address" = "default") => (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={profile?.[key] ?? ""} keyboardType={keyboard} autoCapitalize={key === "email" ? "none" : "words"}
        editable={key !== "email"}
        onChangeText={(v) => setProfile((p) => (p ? { ...p, [key]: v } : p))} accessibilityLabel={label} />
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>{t("tabs.settings")}</Text>

          <Section title={t("language.label")}>
            <LanguagePicker />
          </Section>

          <Section title={t("settings.profile")}>
            <Text style={styles.hint}>{t("settings.profileNote")}</Text>
            {field("full_name", t("settings.name"))}
            {field("mobile", t("settings.mobile"), "phone-pad")}
            {field("email", t("settings.email"), "email-address")}
            {field("father_name", t("onboarding.field.father_name"))}
            {field("address", t("onboarding.field.address"))}
            {field("city", t("settings.city"))}
            <Pressable style={styles.primary} onPress={onSave} accessibilityRole="button" accessibilityLabel={t("settings.save")}>
              <Text style={styles.primaryText}>{saved ? t("settings.saved") : t("settings.save")}</Text>
            </Pressable>
          </Section>

          <Section title={t("settings.account")}>
            <Text style={styles.hint}>{t("settings.signedInEmail", { email: account.email })}</Text>
            <Pressable style={[styles.danger, { marginTop: space.sm }]} onPress={onSignOut} accessibilityRole="button" accessibilityLabel={t("settings.signOut")}>
              <Text style={styles.dangerText}>{t("settings.signOut")}</Text>
            </Pressable>
          </Section>

          <Section title={t("settings.permissions")}>
            {(["microphone", "location", "camera", "notifications"] as const).map((p) => (
              <View key={p} style={styles.permRow}>
                <Text style={styles.permName}>{t(`settings.perm.${p}`)}</Text>
                {p === "notifications" && !perms[p] ? (
                  <Pressable onPress={() => enablePush(true).then((on) => setPerms((x) => ({ ...x, notifications: on })))} accessibilityRole="button"
                    accessibilityLabel={`${t(`settings.perm.${p}`)}: ${t("onboarding.allow")}`}>
                    <Text style={styles.link}>{t("onboarding.allow")}</Text>
                  </Pressable>
                ) : (
                  <Text style={[styles.permState, { color: perms[p] ? colors.primary : colors.danger }]}>
                    {perms[p] ? t("settings.allowed") : t("settings.notAllowed")}
                  </Text>
                )}
              </View>
            ))}
            <Pressable onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="button" accessibilityLabel={t("settings.openSystem")} style={{ marginTop: space.sm }}>
              <Text style={styles.link}>{t("settings.openSystem")}</Text>
            </Pressable>
          </Section>

          <Section title={t("onboarding.againTitle")}>
            <Pressable onPress={() => router.push("/onboarding?replay=1")} accessibilityRole="button" accessibilityLabel={t("onboarding.again")}>
              <Text style={styles.link}>{t("onboarding.again")}</Text>
            </Pressable>
          </Section>

          <Section title={t("settings.privacy")}>
            <Pressable style={styles.danger} onPress={onDelete} accessibilityRole="button" accessibilityLabel={t("settings.deleteTitle")}>
              <Text style={styles.dangerText}>{t("settings.deleteTitle")}</Text>
            </Pressable>
          </Section>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  body: { padding: space.lg, paddingBottom: space.xxl },
  title: { fontSize: type.title, fontWeight: "700", color: colors.primary },
  section: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, marginTop: space.lg },
  sectionTitle: { fontSize: type.small, color: colors.muted, fontWeight: "700", textTransform: "uppercase", marginBottom: space.sm },
  hint: { color: colors.muted, fontSize: type.small, marginTop: space.sm },
  label: { color: colors.muted, fontSize: type.small, marginBottom: space.xs },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: type.body, color: colors.text, backgroundColor: colors.surface },
  primary: { marginTop: space.lg, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
  permRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: space.xs },
  permName: { color: colors.text, fontSize: type.body },
  permState: { fontSize: type.body, fontWeight: "600" },
  link: { color: colors.primary, fontWeight: "600", fontSize: type.body },
  danger: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.danger, alignItems: "center", justifyContent: "center" },
  dangerText: { color: colors.danger, fontWeight: "700", fontSize: type.body },
});
