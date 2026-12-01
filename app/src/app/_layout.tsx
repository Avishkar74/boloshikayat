import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../i18n";
import { DialogHost } from "../components/DialogHost";
import { MAIN_ID, SkipLink } from "../components/SkipLink";
import { useAccount } from "../lib/account";
import { pageTitle, routeTitleKey } from "../lib/pageTitle";
import { enablePush, onNotificationOpen } from "../lib/push";
import { missingBackendKey } from "../lib/supabase";
import { useOtpCallout } from "../lib/useOtpCallout";
import { installWebFonts } from "../lib/webFonts";
import { spacing, tokens } from "../theme";
import { Callout, Column } from "../ui";

export default function RootLayout() {
  const { t, i18n } = useTranslation();
  const { status } = useAccount();
  const pathname = usePathname();
  const pendingUrl = useRef<string | null>(null);
  const flush = useRef<() => void>(() => {});
  useOtpCallout(status === "ready");
  // If the backend is not configured, the app still opens and says why (graceful degradation).
  const problem = missingBackendKey ? t("errors.keyNotSet", { key: missingBackendKey }) : null;

  // A tap (or a cold start from a tap) can arrive before the account is known; it waits in pendingUrl until then.
  useEffect(() => onNotificationOpen((url) => { pendingUrl.current = url; flush.current(); }), []);
  flush.current = () => {
    if (status !== "ready" || !pendingUrl.current) return;
    const url = pendingUrl.current;
    pendingUrl.current = null;
    router.push(url as never);
  };
  useEffect(() => {
    if (status !== "ready") return;
    enablePush(false).catch(() => {}); // refresh this device's push address if notifications are already allowed
    flush.current();
  }, [status]);

  // Web: one document title per route (WCAG 2.4.2) and the fonts for the scripts this language needs.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const key = routeTitleKey(pathname);
    document.title = pageTitle(key ? t(key) : null, t("app.name"));
  }, [pathname, t, i18n.language]);
  useEffect(() => { installWebFonts(i18n.language); }, [i18n.language]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SkipLink />
      {problem && (
        <View style={styles.problem}>
          <Column><Callout tone="danger" title={t("errors.backendTitle")}>{t("errors.backendUnavailable", { reason: problem })}</Callout></Column>
        </View>
      )}
      {/* the page content: one main landmark, reachable from the skip link */}
      <View role="main" nativeID={MAIN_ID} tabIndex={-1} style={styles.main}>
        <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: tokens.paper } }}>
          <Stack.Screen name="onboarding" options={{ animation: "fade", gestureEnabled: false }} />
        </Stack>
      </View>
      <DialogHost />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  main: { flex: 1, backgroundColor: tokens.paper, outlineStyle: "none" } as never,
  problem: { backgroundColor: tokens.paper, paddingTop: spacing[2] },
});
