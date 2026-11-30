import { Stack, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../i18n";
import { useAccount } from "../lib/account";
import { enablePush, onNotificationOpen } from "../lib/push";
import { missingBackendKey } from "../lib/supabase";
import { colors } from "../theme";

export default function RootLayout() {
  const { t } = useTranslation();
  const { status } = useAccount();
  const pendingUrl = useRef<string | null>(null);
  const flush = useRef<() => void>(() => {});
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
