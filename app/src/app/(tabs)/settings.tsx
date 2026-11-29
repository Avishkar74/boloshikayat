import { getRecordingPermissionsAsync } from "expo-audio";
import { getCameraPermissionsAsync } from "expo-image-picker";
import * as Location from "expo-location";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, KeyboardAvoidingView, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { currentLanguage, setLanguage } from "../../i18n";
import { onboardingEnabled, resetOnboarding } from "../../lib/onboarding";
import { deleteMyData, getProfile, saveProfile, type Profile } from "../../lib/profile";
import { normalizeProfile, validateProfile } from "../../lib/validation";
import { supabase } from "../../lib/supabase";
import { colors, radius, space, type } from "../../theme";

// Profile and settings (TRD 4.5): language, details, permission status, delete my data.

const COMING_SOON = ["मराठी", "বাংলা", "தமிழ்", "తెలుగు", "ಕನ್ನಡ", "മലയാളം", "ગુજરાતી", "ਪੰਜਾਬੀ", "ଓଡ଼ିଆ"];
type Field = "full_name" | "mobile" | "email" | "city";

export default function Settings() {
  const { t } = useTranslation();
  const lang = currentLanguage();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [saved, setSaved] = useState(false);
  const [perms, setPerms] = useState<Record<string, boolean>>({});

  useFocusEffect(useCallback(() => {
    getProfile().then(setProfile).catch(() => {});
    Promise.all([getRecordingPermissionsAsync(), Location.getForegroundPermissionsAsync(), getCameraPermissionsAsync()])
      .then(([mic, loc, cam]) => setPerms({ microphone: mic.granted, location: loc.granted, camera: cam.granted }))
      .catch(() => {});
  }, []));

  async function onLanguage(next: "en" | "hi") {
    await setLanguage(next);
    await saveProfile({ language: next }).catch(() => {});
  }

  async function onSave() {
    if (!profile) return;
    const input = { full_name: profile.full_name ?? "", mobile: profile.mobile ?? "", email: profile.email ?? "", city: profile.city ?? "" };
    const errors = validateProfile(input);
    if (errors.full_name) return Alert.alert(t(`onboarding.error.${errors.full_name}`, { field: t("settings.name") }));
    if (errors.mobile) return Alert.alert(t("settings.invalidMobile"));
    if (errors.email) return Alert.alert(t("settings.invalidEmail"));
    await saveProfile(normalizeProfile(input));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  function onDelete() {
    Alert.alert(t("settings.deleteTitle"), t("settings.deleteBody"), [
      { text: t("detail.cancel"), style: "cancel" },
      {
        text: t("settings.deleteConfirm"), style: "destructive", onPress: async () => {
          try {
            await deleteMyData();
            await supabase.auth.signOut();
            await supabase.auth.signInAnonymously(); // MVP: a fresh development user
            setProfile(await getProfile());
            Alert.alert(t("settings.deleted"));
          } catch {
            Alert.alert(t("home.error"));
          }
        },
      },
    ]);
  }

  const field = (key: Field, label: string, keyboard: "default" | "phone-pad" | "email-address" = "default") => (
    <View style={{ marginTop: space.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={profile?.[key] ?? ""} keyboardType={keyboard} autoCapitalize={key === "email" ? "none" : "words"}
        onChangeText={(v) => setProfile((p) => (p ? { ...p, [key]: v } : p))} accessibilityLabel={label} />
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>{t("tabs.settings")}</Text>

          <Section title={t("language.label")}>
            <View style={styles.pills}>
              {(["en", "hi"] as const).map((l) => (
                <Pressable key={l} onPress={() => onLanguage(l)} style={[styles.pill, lang === l && styles.pillActive]}
                  accessibilityRole="button" accessibilityState={{ selected: lang === l }}>
                  <Text style={[styles.pillText, lang === l && styles.pillTextActive]}>{t(`language.${l}`)}</Text>
                </Pressable>
              ))}
              {COMING_SOON.map((name) => (
                <View key={name} style={[styles.pill, styles.pillDisabled]} accessibilityState={{ disabled: true }}>
                  <Text style={styles.pillTextDisabled}>{name}</Text>
                </View>
              ))}
            </View>
            <Text style={styles.hint}>{t("settings.comingSoon")}</Text>
          </Section>

          <Section title={t("settings.profile")}>
            <Text style={styles.hint}>{t("settings.profileNote")}</Text>
            {field("full_name", t("settings.name"))}
            {field("mobile", t("settings.mobile"), "phone-pad")}
            {field("email", t("settings.email"), "email-address")}
            {field("city", t("settings.city"))}
            <Pressable style={styles.primary} onPress={onSave} accessibilityRole="button">
              <Text style={styles.primaryText}>{saved ? t("settings.saved") : t("settings.save")}</Text>
            </Pressable>
          </Section>

          <Section title={t("settings.permissions")}>
            {(["microphone", "location", "camera"] as const).map((p) => (
              <View key={p} style={styles.permRow}>
                <Text style={styles.permName}>{t(`settings.perm.${p}`)}</Text>
                <Text style={[styles.permState, { color: perms[p] ? colors.primary : colors.danger }]}>
                  {perms[p] ? t("settings.allowed") : t("settings.notAllowed")}
                </Text>
              </View>
            ))}
            <Pressable onPress={() => Linking.openSettings().catch(() => {})} accessibilityRole="button" style={{ marginTop: space.sm }}>
              <Text style={styles.link}>{t("settings.openSystem")}</Text>
            </Pressable>
          </Section>

          {onboardingEnabled && (
            <Section title={t("onboarding.againTitle")}>
              <Pressable onPress={async () => { await resetOnboarding(); router.replace("/onboarding"); }} accessibilityRole="button">
                <Text style={styles.link}>{t("onboarding.again")}</Text>
              </Pressable>
            </Section>
          )}

          <Section title={t("settings.privacy")}>
            <Pressable style={styles.danger} onPress={onDelete} accessibilityRole="button">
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
  pills: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  pill: { paddingHorizontal: space.md, minHeight: 36, justifyContent: "center", borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  pillActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  pillDisabled: { opacity: 0.5 },
  pillText: { color: colors.text },
  pillTextActive: { color: colors.onPrimary, fontWeight: "600" },
  pillTextDisabled: { color: colors.muted },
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
