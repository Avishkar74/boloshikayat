import { LANGUAGE_INFO, LANGUAGES } from "@bolo/shared";
import { router } from "expo-router";
import { accountRequired, useAccount } from "../lib/account";
import { needsOnboarding } from "../lib/onboarding";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { colors, radius, space } from "../theme";
import { LanguagePicker } from "./LanguagePicker";

// The web landing page at "/" (TRD decision 25). Everything on it is translated like the app.

const SOURCE = "https://github.com/Avishkar74/boloshikayat";
const STEPS = [["🎤", "step1"], ["🗺️", "step2"], ["🏛️", "step3"], ["🔔", "step4"]] as const;
const FEATURES = [["🗣️", "f1"], ["✅", "f2"], ["👁️", "f3"], ["🔒", "f4"]] as const;

export function Landing() {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const scroll = useRef<ScrollViewInstance>(null);
  const sections = useRef<Record<string, number>>({});
  const mark = (id: string) => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => { sections.current[id] = e.nativeEvent.layout.y; } });
  const go = (id: string) => scroll.current?.scrollTo({ y: (sections.current[id] ?? 0) - 16, animated: true });
  const account = useAccount();
  const signedIn = account === "account";
  // With phone sign-in set up, a guest signs up first. Without it, first-time visitors take the demo fast path
  // (demo profile, consent, straight to Report) and returning ones go to Report.
  const start = () => {
    if (accountRequired() && !signedIn) return router.push("/signup");
    return needsOnboarding() && !signedIn ? router.push({ pathname: "/onboarding", params: { demo: "1" } }) : router.push("/report");
  };

  return (
    <ScrollView ref={scroll} style={styles.page} contentContainerStyle={{ minHeight: "100%" }}>
      {/* navigation */}
      <View style={styles.nav}>
        <View style={[styles.inner, styles.navInner]}>
          <View style={styles.brandRow}>
            <View style={styles.logo}><Text style={styles.logoText}>बो</Text></View>
            <Text style={styles.brand}>Bolo Shikayat</Text>
          </View>
          <View style={styles.navLinks}>
            {wide && <NavLink label={t("landing.how")} onPress={() => go("how")} />}
            {wide && <NavLink label={t("landing.languages")} onPress={() => go("languages")} />}
            <LanguagePicker compact />
            {!signedIn && <NavLink label={t("auth.signIn")} onPress={() => router.push("/signin")} />}
            {wide && <Button label={t(signedIn ? "landing.open" : "auth.signUp")} onPress={signedIn ? start : () => router.push("/signup")} small />}
            {!wide && signedIn && <NavLink label={t("landing.open")} onPress={start} />}
          </View>
        </View>
      </View>

      {/* hero */}
      <View style={styles.hero}>
        <View style={[styles.blob, { width: 420, height: 420, top: -140, right: -120, backgroundColor: "#1E7C69" }]} />
        <View style={[styles.blob, { width: 260, height: 260, bottom: -120, left: -80, backgroundColor: "#12584A" }]} />
        <View style={[styles.inner, wide && styles.heroWide]}>
          <View style={[styles.heroText, wide && { flex: 1.15 }]}>
            <Text style={styles.kicker}>{t("landing.kicker")}</Text>
            <Text style={[styles.h1, !wide && styles.h1Small]} accessibilityRole="header">{t("landing.title")}</Text>
            <Text style={styles.heroBody}>{t("landing.body")}</Text>
            <View style={styles.ctaRow}>
              <Button label={`${t("landing.cta")}  →`} onPress={start} />
              <Button label={t("landing.ctaSecondary")} onPress={() => go("how")} ghost />
            </View>
            <Text style={styles.practice}>ⓘ  {t("landing.practice")}</Text>
            <View style={styles.stats}>
              <Stat n="23" label={t("landing.statLanguages")} />
              <Stat n="~1" label={t("landing.statSteps")} />
              <Stat n="0" label={t("landing.statStored")} />
            </View>
          </View>
          <View style={[styles.phoneWrap, wide ? { flex: 0.85 } : { marginTop: space.xxl }]}>
            <Phone />
          </View>
        </View>
      </View>

      {/* how it works */}
      <View style={styles.section} {...mark("how")}>
        <View style={styles.inner}>
          <Text style={styles.h2} accessibilityRole="header">{t("landing.howTitle")}</Text>
          <View style={styles.grid}>
            {STEPS.map(([icon, key], i) => (
              <View key={key} style={[styles.card, wide && styles.card4]}>
                <View style={styles.stepTop}>
                  <Text style={styles.stepNo}>{i + 1}</Text>
                  <Text style={styles.cardIcon}>{icon}</Text>
                </View>
                <Text style={styles.cardTitle}>{t(`landing.${key}Title`)}</Text>
                <Text style={styles.cardBody}>{t(`landing.${key}Body`)}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* trust */}
      <View style={[styles.section, styles.tinted]}>
        <View style={styles.inner}>
          <Text style={styles.h2} accessibilityRole="header">{t("landing.featuresTitle")}</Text>
          <View style={styles.grid}>
            {FEATURES.map(([icon, key]) => (
              <View key={key} style={[styles.feature, wide && styles.card2]}>
                <Text style={styles.featureIcon}>{icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{t(`landing.${key}Title`)}</Text>
                  <Text style={styles.cardBody}>{t(`landing.${key}Body`)}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* languages */}
      <View style={styles.section} {...mark("languages")}>
        <View style={styles.inner}>
          <Text style={styles.h2} accessibilityRole="header">{t("landing.languagesTitle")}</Text>
          <Text style={styles.sectionLead}>{t("landing.languagesBody")}</Text>
          <View style={styles.chips}>
            {LANGUAGES.map((l) => (
              <View key={l} style={styles.chip} accessibilityLabel={LANGUAGE_INFO[l].english}>
                <Text style={styles.chipText}>{LANGUAGE_INFO[l].native}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* final call to action */}
      <View style={styles.section}>
        <View style={[styles.inner, styles.final]}>
          <Text style={[styles.h2, { color: colors.onSecondary, textAlign: "center" }]}>{t("landing.finalTitle")}</Text>
          <Text style={[styles.sectionLead, { color: colors.onSecondary, textAlign: "center", alignSelf: "center" }]}>{t("landing.finalBody")}</Text>
          <View style={{ alignItems: "center", marginTop: space.lg }}>
            <Button label={`${t("landing.cta")}  →`} onPress={start} dark />
          </View>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.inner}>
          <Text style={styles.footerText}>{t("landing.footer")}</Text>
          <Text style={styles.footerLink} accessibilityRole="link" onPress={() => Linking.openURL(SOURCE)}>{t("landing.source")} ↗</Text>
        </View>
      </View>
    </ScrollView>
  );
}

function Phone() {
  const { t } = useTranslation();
  return (
    <View style={styles.phone} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.notch} />
      <Text style={styles.phoneTitle}>Bolo Shikayat</Text>
      {/* sample conversation: one user in Hindi, the agent replying in Hindi */}
      <View style={[styles.bubble, styles.userBubble]}><Text style={styles.userText}>🎤 डोमलूर फ्लाईओवर के पास 100 फीट रोड पर बड़ा गड्ढा है</Text></View>
      <View style={[styles.bubble, styles.agentBubble]}><Text style={styles.agentText}>समझ गया। गड्ढा, 100 फीट रोड, डोमलूर फ्लाईओवर के पास। क्या मैं इसे दर्ज करूँ?</Text></View>
      <View style={styles.mapMock}>
        <View style={styles.road} />
        <View style={styles.pin} />
      </View>
      <View style={styles.confirm}><Text style={styles.confirmText}>✓ {t("readback.confirm")}</Text></View>
      <View style={styles.toast}>
        <Text style={styles.toastIcon}>🔔</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.toastTitle}>{t("push.needsInfoTitle")}</Text>
          <Text style={styles.toastBody} numberOfLines={2}>{t("needsYou.field.father_spouse_name")}</Text>
        </View>
      </View>
    </View>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statN}>{n}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function NavLink({ label, onPress }: { label: string; onPress: () => void }) {
  return <Pressable onPress={onPress} accessibilityRole="link"><Text style={styles.navLink}>{label}</Text></Pressable>;
}

function Button({ label, onPress, ghost, small, dark }: { label: string; onPress: () => void; ghost?: boolean; small?: boolean; dark?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
        styles.btn, small && styles.btnSmall, ghost && styles.btnGhost, dark && styles.btnDark,
        (hovered || pressed) && { transform: [{ translateY: -1 }], opacity: 0.92 },
      ]}>
      <Text style={[styles.btnText, ghost && { color: colors.onPrimary }, dark && { color: colors.onPrimary }, small && { fontSize: 14, color: colors.onPrimary }]}>{label}</Text>
    </Pressable>
  );
}

const MAX = 1160;
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  inner: { width: "100%", maxWidth: MAX, alignSelf: "center", paddingHorizontal: space.lg },
  nav: { backgroundColor: colors.bg, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: space.md },
  navInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
  brandRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  logo: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  logoText: { color: colors.onPrimary, fontWeight: "800", fontSize: 16 },
  brand: { color: colors.text, fontWeight: "800", fontSize: 19, letterSpacing: -0.3 },
  navLinks: { flexDirection: "row", alignItems: "center", gap: space.lg },
  navLink: { color: colors.text, fontWeight: "600", fontSize: 15 },

  hero: { backgroundColor: colors.primary, overflow: "hidden", paddingVertical: 72 },
  blob: { position: "absolute", borderRadius: 999, opacity: 0.55 },
  heroWide: { flexDirection: "row", alignItems: "center", gap: 56 },
  heroText: {},
  kicker: { alignSelf: "flex-start", backgroundColor: colors.secondary, color: colors.onSecondary, fontWeight: "700", fontSize: 13,
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, overflow: "hidden", letterSpacing: 0.3 },
  h1: { color: colors.onPrimary, fontSize: 52, lineHeight: 60, fontWeight: "800", letterSpacing: -1, marginTop: space.lg },
  h1Small: { fontSize: 34, lineHeight: 42 },
  heroBody: { color: "#D9EEE8", fontSize: 18, lineHeight: 28, marginTop: space.lg, maxWidth: 600 },
  ctaRow: { flexDirection: "row", flexWrap: "wrap", gap: space.md, marginTop: space.xl },
  practice: { color: "#BFE3D8", fontSize: 13, marginTop: space.lg },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: space.xl, marginTop: space.xl, paddingTop: space.lg, borderTopWidth: 1, borderColor: "rgba(255,255,255,0.18)" },
  stat: {},
  statN: { color: colors.secondary, fontSize: 30, fontWeight: "800" },
  statLabel: { color: "#D9EEE8", fontSize: 13 },

  phoneWrap: { alignItems: "center" },
  phone: { width: 300, borderRadius: 36, backgroundColor: colors.bg, padding: space.lg, paddingTop: 34, borderWidth: 8, borderColor: "#0F473C",
    shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 30, shadowOffset: { width: 0, height: 18 } },
  notch: { position: "absolute", top: 8, alignSelf: "center", width: 90, height: 16, borderRadius: 10, backgroundColor: "#0F473C" },
  phoneTitle: { color: colors.primary, fontWeight: "800", fontSize: 15, marginBottom: space.md },
  bubble: { padding: space.md, borderRadius: 16, marginBottom: space.sm, maxWidth: "88%" },
  userBubble: { alignSelf: "flex-end", backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  agentBubble: { alignSelf: "flex-start", backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderBottomLeftRadius: 4 },
  userText: { color: colors.onPrimary, fontSize: 13, lineHeight: 19 },
  agentText: { color: colors.text, fontSize: 13, lineHeight: 19 },
  mapMock: { height: 92, borderRadius: 14, backgroundColor: colors.successBg, marginTop: space.xs, overflow: "hidden", justifyContent: "center" },
  road: { height: 14, backgroundColor: "#F3E6C6", transform: [{ rotate: "-8deg" }], marginHorizontal: -20 },
  pin: { position: "absolute", left: "52%", top: 30, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.surface },
  confirm: { marginTop: space.md, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 10, alignItems: "center" },
  confirmText: { color: colors.onPrimary, fontWeight: "700" },
  toast: { position: "absolute", left: -36, right: 24, bottom: -26, flexDirection: "row", gap: space.sm, alignItems: "center", backgroundColor: colors.surface,
    borderRadius: 16, padding: space.md, borderLeftWidth: 4, borderColor: colors.secondary,
    shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  toastIcon: { fontSize: 22 },
  toastTitle: { color: colors.text, fontWeight: "700", fontSize: 13 },
  toastBody: { color: colors.muted, fontSize: 12 },

  section: { paddingVertical: 72 },
  tinted: { backgroundColor: "#F2EEE4" },
  h2: { color: colors.text, fontSize: 34, lineHeight: 42, fontWeight: "800", letterSpacing: -0.6 },
  sectionLead: { color: colors.muted, fontSize: 17, lineHeight: 26, marginTop: space.sm, maxWidth: 680 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.lg, marginTop: space.xl },
  card: { flexGrow: 1, flexBasis: 240, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.xl },
  card4: { flexBasis: 0 },
  card2: { flexBasis: "45%" },
  stepTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepNo: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.successBg, color: colors.primary, fontWeight: "800", textAlign: "center", lineHeight: 34, overflow: "hidden" },
  cardIcon: { fontSize: 26 },
  cardTitle: { color: colors.text, fontSize: 19, fontWeight: "700", marginTop: space.md },
  cardBody: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: space.sm },
  feature: { flexGrow: 1, flexBasis: 280, flexDirection: "row", gap: space.lg, backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: colors.border },
  featureIcon: { fontSize: 30, width: 52, height: 52, textAlign: "center", lineHeight: 52, borderRadius: 14, backgroundColor: colors.successBg, overflow: "hidden" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xl },
  chip: { paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipText: { color: colors.text, fontSize: 17, fontWeight: "600" },
  final: { backgroundColor: colors.secondary, borderRadius: 28, paddingVertical: 56 },

  footer: { borderTopWidth: 1, borderColor: colors.border, paddingVertical: space.xl },
  footerText: { color: colors.muted, fontSize: 13, lineHeight: 20, maxWidth: 760 },
  footerLink: { color: colors.primary, fontWeight: "700", marginTop: space.sm },

  btn: { maxWidth: "100%", backgroundColor: colors.secondary, paddingHorizontal: 26, paddingVertical: 12, minHeight: 52, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  btnSmall: { minHeight: 40, paddingHorizontal: 18, backgroundColor: colors.primary },
  btnGhost: { backgroundColor: "transparent", borderWidth: 1.5, borderColor: "rgba(255,255,255,0.7)" },
  btnDark: { backgroundColor: colors.primary },
  btnText: { color: colors.onSecondary, fontWeight: "800", fontSize: 16, textAlign: "center" },
});
