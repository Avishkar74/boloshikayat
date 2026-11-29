import { Stack, usePathname } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Platform, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../i18n";
import { describeError } from "../lib/errors";
import { loadOnboarding } from "../lib/onboarding";
import { ensureSession } from "../lib/supabase";
import { colors } from "../theme";

export default function RootLayout() {
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Sign in the anonymous user (the MVP identity, TRD 13.1) and read whether onboarding was completed.
  // If the backend is not configured or reachable, the app still opens and says why (graceful degradation).
  // The admin dashboard signs in on its own client and never creates an anonymous citizen user.
  const admin = usePathname().startsWith("/admin");
  useEffect(() => {
    Promise.all([admin ? null : ensureSession().catch((e) => setProblem(describeError(e, t))), loadOnboarding()])
      .finally(() => setReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
