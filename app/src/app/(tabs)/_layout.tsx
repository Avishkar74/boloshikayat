import Tabs from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { colors } from "../../theme";

const icon = (glyph: string) => ({ focused }: { focused: boolean }) => (
  <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.55 }}>{glyph}</Text>
);

export default function TabsLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t("tabs.report"), tabBarIcon: icon("🎤") }} />
      <Tabs.Screen name="complaints" options={{ title: t("tabs.complaints"), tabBarIcon: icon("📋") }} />
      <Tabs.Screen name="settings" options={{ title: t("tabs.settings"), tabBarIcon: icon("⚙️") }} />
    </Tabs>
  );
}
