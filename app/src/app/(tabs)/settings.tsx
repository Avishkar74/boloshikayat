import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LanguagePicker } from "../../components/LanguagePicker";
import { PhoneSignIn } from "../../components/PhoneSignIn";
import { useAccount } from "../../lib/account";
import { confirmAction, notify } from "../../lib/dialog";
import { enablePush, forgetPush, pushPermission } from "../../lib/push";
import { onboardingEnabled, resetOnboarding } from "../../lib/onboarding";
import { getPhoneStatus, type PhoneStatus } from "../../lib/phoneLink";
import { deleteMyData, getProfile, saveProfile, type Profile } from "../../lib/profile";
import { normalizeProfile, validateProfile } from "../../lib/validation";
import { supabase } from "../../lib/supabase";
import { colors, radius, space, type } from "../../theme";

// Profile and settings (TRD 4.5): language, details, permission status, delete my data.

type Field = "full_name" | "mobile" | "email" | "city";

export default function Settings() {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [perms, setPerms] = useState<Record<string, boolean>>({});
  const [phone, setPhone] = useState<PhoneStatus>({ verified: false, mobile: null });
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimer.current), []);
  const refreshPhone = useCallback(() => { getPhoneStatus().then(setPhone).catch(() => {}); }, []);
  const signedIn = useAccount() === "account";

  useFocusEffect(useCallback(() => {
    getProfile().then(setProfile).catch(() => {});
    refreshPhone();
    Promise.all([getRecordingPermissionsAsync(), Location.getForegroundPermissionsAsync(), getCameraPermissionsAsync(), pushPermission()])
      .then(([mic, loc, cam, push]) => setPerms({ microphone: mic.granted, location: loc.granted, camera: cam.granted, notifications: push }))
      .catch(() => {});
  }, [refreshPhone]));

  async function onSave() {
    if (!profile) return;
    const input = { full_name: profile.full_name ?? "", mobile: profile.mobile ?? "", email: profile.email ?? "", city: profile.city ?? "" };
    const errors = validateProfile(input);
    if (errors.full_name) return notify(t(`onboarding.error.${errors.full_name}`, { field: t("settings.name") }));
    if (errors.mobile) return notify(t("settings.invalidMobile"));
    if (errors.email) return notify(t("settings.invalidEmail"));
    try {
      await saveProfile(normalizeProfile(input));
    } catch {
      return notify(t("home.error"));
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
      await supabase.auth.signOut();
      const { error } = await supabase.auth.signInAnonymously(); // MVP: a fresh development user
      if (error) throw error;
      setProfile(await getProfile());
      refreshPhone();
      notify(t("settings.deleted"));
    } catch {
      notify(t("home.error"));
    }
  }

  // Only this device is signed out. The web goes to the landing page; the app carries on as a fresh guest.
  async function onSignOut() {
    try {
      await forgetPush();
      if (Platform.OS === "web") router.replace("/");
      await supabase.auth.signOut({ scope: "local" });
      if (Platform.OS === "web") return;
      const { error } = await supabase.auth.signInAnonymously();
      if (error) throw error;
      setProfile(await getProfile());
      refreshPhone();
    } catch {
      notify(t("home.error"));
    }
  }

  const field = (key: Field, label: string, keyboard: "default" | "phone-pad" | "email-address" = "default") => (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={profile?.[key] ?? ""} keyboardType={keyboard} autoCapitalize={key === "email" ? "none" : "words"}
        editable={!(key === "mobile" && phone.verified)}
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
            {phone.verified && <Text style={styles.hint}>{t("settings.mobileLocked")}</Text>}
            {field("email", t("settings.email"), "email-address")}
            {field("city", t("settings.city"))}
            <Pressable style={styles.primary} onPress={onSave} accessibilityRole="button" accessibilityLabel={t("settings.save")}>
              <Text style={styles.primaryText}>{saved ? t("settings.saved") : t("settings.save")}</Text>
            </Pressable>
          </Section>

          <Section title={t("phone.title")}>
            {phone.verified ? (
              <>
                <Text style={styles.verified} accessibilityRole="text">{t("phone.verifiedTitle")}</Text>
                <Text style={styles.hint}>{t("phone.verifiedBody", { mobile: `+91 ${phone.mobile ?? ""}` })}</Text>
              </>
            ) : (
              <>
                <Text style={styles.hint}>{t("phone.lead")}</Text>
                <PhoneSignIn initialNumber={profile?.mobile ?? ""} onDone={() => { refreshPhone(); getProfile().then(setProfile).catch(() => {}); }} />
              </>
            )}
          </Section>

          {signedIn && (
            <Section title={t("settings.account")}>
              {phone.mobile && <Text style={styles.hint}>{t("settings.signedInAs", { mobile: `+91 ${phone.mobile}` })}</Text>}
              <Pressable style={styles.danger} onPress={onSignOut} accessibilityRole="button" accessibilityLabel={t("settings.signOut")}>
                <Text style={styles.dangerText}>{t("settings.signOut")}</Text>
              </Pressable>
            </Section>
          )}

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

          {onboardingEnabled && (
            <Section title={t("onboarding.againTitle")}>
              <Pressable onPress={async () => { await resetOnboarding(); router.replace("/onboarding"); }} accessibilityRole="button" accessibilityLabel={t("onboarding.again")}>
                <Text style={styles.link}>{t("onboarding.again")}</Text>
              </Pressable>
            </Section>
          )}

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
  verified: { color: colors.primary, fontSize: type.body, fontWeight: "700" },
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
