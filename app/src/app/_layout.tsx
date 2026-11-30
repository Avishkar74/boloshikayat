import { Stack, router, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../i18n";
import { describeError } from "../lib/errors";
import { loadOnboarding } from "../lib/onboarding";
import { enablePush, onNotificationOpen } from "../lib/push";
import { ensureSession } from "../lib/supabase";
import { colors } from "../theme";

export default function RootLayout() {
  const { t } = useTranslation();
  const [onboardingLoaded, setOnboardingLoaded] = useState(false);
  const [session, setSession] = useState<"none" | "starting" | "done">("none");
  const [problem, setProblem] = useState<string | null>(null);
  const pendingUrl = useRef<string | null>(null);
  const flush = useRef<() => void>(() => {});

  // Sign in the anonymous user (the MVP identity, TRD 13.1) and read whether onboarding was completed.
  // If the backend is not configured or reachable, the app still opens and says why (graceful degradation).
  // The admin dashboard signs in on its own client, and the web landing page needs no user, so neither
  // creates an anonymous citizen; the session starts when a visitor enters the app.
  const path = usePathname();
  const citizen = !path.startsWith("/admin") && !(Platform.OS === "web" && path === "/");
  useEffect(() => {
    loadOnboarding().finally(() => setOnboardingLoaded(true));
    // A tap (or a cold start from a tap) can arrive before the screens exist; it waits in pendingUrl until ready.
    return onNotificationOpen((url) => { pendingUrl.current = url; flush.current(); });
  }, []);
  useEffect(() => {
    if (!citizen || session !== "none") return;
    setSession("starting");
    ensureSession()
      .then(() => enablePush(false)) // refresh this device's push address if notifications are already allowed
      .catch((e) => setProblem(describeError(e, t)))
      .finally(() => setSession("done"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [citizen]);

  const ready = onboardingLoaded && (!citizen || session === "done");
  flush.current = () => {
    if (!ready || !pendingUrl.current) return;
    const url = pendingUrl.current;
    pendingUrl.current = null;
    router.push(url as never);
  };
  useEffect(() => { flush.current(); }, [ready]);
  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: 24 }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {problem && (
        <Text accessibilityRole="alert" style={{ backgroundColor: colors.surface, color: colors.text, borderBottomWidth: 3,
          borderColor: colors.secondary, paddingTop: Platform.OS === "web" ? 10 : 36, paddingBottom: 8, paddingHorizontal: 16, fontWeight: "600" }}>
          {t("errors.backendUnavailable", { reason: problem })}
        </Text>
      )}
      <Stack screenOptions={{ headerShown: false, animation: "slide_from_right", contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="onboarding" options={{ animation: "fade", gestureEnabled: false }} />
      </Stack>
    </SafeAreaProvider>
  );
}
