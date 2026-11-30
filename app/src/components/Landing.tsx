import { LANGUAGE_INFO, LANGUAGES } from "@bolo/shared";
import { router } from "expo-router";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Linking, ScrollView, type ScrollViewInstance, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useAccount } from "../lib/account";
import { isTestMode } from "../lib/filingMode";
import { web } from "../lib/webProps";
import { COLUMN_MAX_WIDTH, gutter, hit, radii, spacing, tokens } from "../theme";
import { Button, Callout, Card, Heading, Icon, LinkButton, StatusPill, useFont, type IconName } from "../ui";
import { Brand } from "./Brand";
import { ChatBubble } from "./Chat";
import { LanguagePicker } from "./LanguagePicker";

// The web landing page at "/" (TRD decision 25). Everything on it is translated like the app. It says what is true today:
// the agent files one kind of complaint in one city, and production runs in test mode until the owner switches it to live.

const SOURCE = "https://github.com/Avishkar74/boloshikayat";
const WIDE = 900;
const STEPS: readonly [IconName, string][] = [["mic", "step1"], ["map-pin", "step2"], ["file", "step3"], ["user", "step4"]];
const FEATURES: readonly [IconName, string][] = [["globe", "f1"], ["check", "f2"], ["clock", "f3"], ["lock", "f4"]];

export function Landing() {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const pad = gutter(width);
  const scroll = useRef<ScrollViewInstance>(null);
  const sections = useRef<Record<string, number>>({});
  const mark = (id: string) => ({ onLayout: (e: { nativeEvent: { layout: { y: number } } }) => { sections.current[id] = e.nativeEvent.layout.y; } });
  const go = (id: string) => scroll.current?.scrollTo({ y: (sections.current[id] ?? 0) - spacing[4], animated: false });
  const { status } = useAccount();
  const signedIn = status === "ready" || status === "new" || status === "offline";
  const body = useFont("body");
  const caption = useFont("caption");
  const label = useFont("label");
  // Guests sign up first; a new account finishes onboarding; everyone else goes straight to Report.
  const start = () => router.push(status === "ready" ? "/report" : signedIn ? "/onboarding" : "/signup");
  const inner = [styles.inner, { paddingHorizontal: pad }];
  const test = isTestMode();

  return (
    <ScrollView ref={scroll} style={styles.page} contentContainerStyle={styles.pageContent}>
      <View style={styles.nav} {...web({ role: "banner" })}>
        <View style={[inner, styles.navInner]}>
          <Brand />
          <View style={styles.navLinks} {...web({ role: "navigation", "aria-label": t("a11y.mainNav") })}>
            {wide && <LinkButton label={t("landing.how")} onPress={() => go("how")} tone="muted" />}
            {wide && <LinkButton label={t("landing.languages")} onPress={() => go("languages")} tone="muted" />}
            <LanguagePicker compact />
            {!signedIn && <LinkButton label={t("auth.signIn")} onPress={() => router.push("/signin")} />}
            {wide && <Button label={t(signedIn ? "landing.open" : "auth.signUp")} onPress={signedIn ? start : () => router.push("/signup")} />}
            {!wide && signedIn && <LinkButton label={t("landing.open")} onPress={start} />}
          </View>
        </View>
      </View>

      <View style={styles.hero}>
        <View style={[inner, wide && styles.heroWide]}>
          <View style={[styles.heroText, wide && styles.flex]}>
            <Text style={[styles.kicker, label]}>{t("landing.kicker")}</Text>
            <Heading level={1} token="display">{t("landing.title")}</Heading>
            <Text style={[body, styles.lead]}>{t("landing.body")}</Text>
            <View style={styles.ctaRow}>
              <Button label={t("landing.cta")} icon="chevron" size="lg" onPress={start} />
              <Button label={t("landing.ctaSecondary")} variant="secondary" size="lg" onPress={() => go("how")} />
            </View>
            {test && <Callout tone="testMode" title={t("shell.testMode")}>{t("landing.testBody")}</Callout>}
            <Text style={[caption, { color: tokens.muted }]}>{t("landing.coverage")}</Text>
          </View>
          <View style={[styles.specimen, wide && styles.flex]} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Card>
              <ChatBubble role="user" text={t("landing.sampleUser")} />
              <ChatBubble role="agent" text={t("landing.sampleAgent")} />
              <View style={styles.specimenRow}>
                <Icon name="map-pin" size={18} color={tokens.muted} />
                <Text style={[caption, styles.flex, { color: tokens.muted }]}>{t("tour.address")}</Text>
              </View>
              <StatusPill label={t("progress.phase.approval.title")} tone="needsYou" icon="check" />
            </Card>
          </View>
        </View>
      </View>

      <Band id="how" mark={mark} title={t("landing.howTitle")} inner={inner}>
        <View style={styles.grid}>
          {STEPS.map(([icon, key], i) => (
            <View key={key} style={[styles.cell, wide && styles.cell4]}>
              <Card>
                <View style={styles.stepTop}>
                  <View style={styles.stepNo}><Text style={[label, { color: tokens.primary }]}>{i + 1}</Text></View>
                  <Icon name={icon} size={24} color={tokens.primary} />
                </View>
                <Heading level={3} token="h2">{t(`landing.${key}Title`)}</Heading>
                <Text style={[body, { color: tokens.muted }]}>{t(`landing.${key}Body`)}</Text>
              </Card>
            </View>
          ))}
        </View>
      </Band>

      <Band tint title={t("landing.featuresTitle")} inner={inner}>
        <View style={styles.grid}>
          {FEATURES.map(([icon, key]) => (
            <View key={key} style={[styles.cell, wide && styles.cell2]}>
              <Card>
                <View style={styles.feature}>
                  <View style={styles.featureIcon}><Icon name={icon} size={24} color={tokens.primary} /></View>
                  <View style={styles.flex}>
                    <Heading level={3} token="h2">{t(`landing.${key}Title`)}</Heading>
                    <Text style={[body, { color: tokens.muted }]}>{t(`landing.${key}Body`)}</Text>
                  </View>
                </View>
              </Card>
            </View>
          ))}
        </View>
      </Band>

      <Band id="languages" mark={mark} title={t("landing.languagesTitle")} lead={`${t("landing.languagesBody")} ${t("landing.languagesCount", { n: LANGUAGES.length })}`} inner={inner}>
        <View style={styles.chips} {...web({ role: "list" })}>
          {LANGUAGES.map((l) => (
            <View key={l} style={styles.chip} {...web({ role: "listitem" })}>
              <Text style={[body, { color: tokens.ink }]} accessibilityLabel={LANGUAGE_INFO[l].english} {...web({ lang: l, dir: "auto" })}>{LANGUAGE_INFO[l].native}</Text>
            </View>
          ))}
        </View>
      </Band>

      <Band tint title={t("landing.finalTitle")} lead={t("landing.finalBody")} inner={inner}>
        <View style={styles.final}><Button label={t("landing.cta")} icon="chevron" size="lg" onPress={start} /></View>
      </Band>

      <View style={styles.footer} {...web({ role: "contentinfo" })}>
        <View style={inner}>
          <Text style={[caption, styles.footerText]}>{t("landing.footer")}</Text>
          <LinkButton label={t("landing.source")} icon="chevron" onPress={() => { void Linking.openURL(SOURCE); }} />
        </View>
      </View>
    </ScrollView>
  );
}

function Band({ id, mark, title, lead, tint, inner, children }: {
  id?: string; mark?: (id: string) => object; title: string; lead?: string; tint?: boolean; inner: object[]; children: React.ReactNode;
}) {
  const body = useFont("body");
  return (
    <View style={[styles.section, tint && styles.tint]} {...(id && mark ? mark(id) : {})} {...web({ role: "region", "aria-label": title })}>
      <View style={[...inner, styles.sectionInner]}>
        <Heading level={2} token="h1">{title}</Heading>
        {lead ? <Text style={[body, styles.sectionLead]}>{lead}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const MAX = 1160;
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tokens.paper },
  pageContent: { minHeight: "100%" },
  inner: { width: "100%", maxWidth: MAX, alignSelf: "center" },
  flex: { flex: 1, minWidth: 0 },
  nav: { backgroundColor: tokens.paper, borderBottomWidth: 1, borderColor: tokens.rule, paddingVertical: spacing[2] },
  navInner: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[3], flexWrap: "wrap" },
  navLinks: { flexDirection: "row", alignItems: "center", gap: spacing[2], flexWrap: "wrap" },

  hero: { paddingVertical: spacing[8] },
  heroWide: { flexDirection: "row", alignItems: "center", gap: spacing[12] },
  heroText: { gap: spacing[4], maxWidth: COLUMN_MAX_WIDTH + spacing[12] },
  kicker: { alignSelf: "flex-start", backgroundColor: tokens.primarySoft, color: tokens.primary, paddingHorizontal: spacing[3], paddingVertical: spacing[1], borderRadius: radii.pill, overflow: "hidden" },
  lead: { color: tokens.muted },
  ctaRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing[3] },
  specimen: { marginTop: spacing[8], maxWidth: COLUMN_MAX_WIDTH },
  specimenRow: { flexDirection: "row", alignItems: "center", gap: spacing[2] },

  section: { paddingVertical: spacing[8] },
  tint: { backgroundColor: tokens.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: tokens.rule },
  sectionInner: { gap: spacing[4] },
  sectionLead: { color: tokens.muted, maxWidth: COLUMN_MAX_WIDTH + spacing[8] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing[4] },
  cell: { flexGrow: 1, flexBasis: "100%" },
  cell4: { flexBasis: "22%" },
  cell2: { flexBasis: "45%" },
  stepTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepNo: { width: hit.floor - spacing[2], height: hit.floor - spacing[2], borderRadius: radii.pill, backgroundColor: tokens.primarySoft, alignItems: "center", justifyContent: "center" },
  feature: { flexDirection: "row", gap: spacing[4], alignItems: "flex-start" },
  featureIcon: { width: hit.visual, height: hit.visual, borderRadius: radii.card, backgroundColor: tokens.primarySoft, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing[2] },
  chip: { minHeight: hit.floor, justifyContent: "center", paddingHorizontal: spacing[4], borderRadius: radii.pill, backgroundColor: tokens.surface, borderWidth: 1, borderColor: tokens.edge },
  final: { alignItems: "flex-start" },
  footer: { borderTopWidth: 1, borderColor: tokens.rule, paddingVertical: spacing[6] },
  footerText: { color: tokens.muted, maxWidth: COLUMN_MAX_WIDTH + spacing[8] },
});
