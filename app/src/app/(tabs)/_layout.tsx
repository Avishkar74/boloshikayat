import { Redirect } from "expo-router";
import Tabs from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Text, View } from "react-native";
import { NeedsYouBanner } from "../../components/NeedsYouBanner";
import { accountRequired, useAccount } from "../../lib/account";
import { needsOnboarding } from "../../lib/onboarding";
import { colors } from "../../theme";

const icon = (glyph: string) => ({ focused }: { focused: boolean }) => (
  <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>
);

export default function TabsLayout() {
  const { t } = useTranslation();
  const account = useAccount();
  // The web app is for account holders once phone sign-in is set up (TRD decision 31).
  if (accountRequired() && account !== "account") {
    return account === "loading" ? <ActivityIndicator style={{ flex: 1 }} color={colors.primary} /> : <Redirect href="/signin" />;
  }
  // First launch (or "Show the introduction again"): onboarding comes before the tabs.
  if (needsOnboarding()) return <Redirect href="/onboarding" />;
  return (
    <View style={{ flex: 1 }}>
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="report" options={{ title: t("tabs.report"), tabBarIcon: icon("🎤") }} />
      <Tabs.Screen name="complaints" options={{ title: t("tabs.complaints"), tabBarIcon: icon("📋") }} />
      <Tabs.Screen name="settings" options={{ title: t("tabs.settings"), tabBarIcon: icon("⚙️") }} />
    </Tabs>
    <NeedsYouBanner />
    </View>
  );
}
