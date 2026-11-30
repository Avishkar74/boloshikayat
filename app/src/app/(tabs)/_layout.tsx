import { usePathname } from "expo-router";
import Tabs from "expo-router/tabs";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { AccountGate } from "../../components/AccountGate";
import { AttentionCallout, useWaiting } from "../../components/AttentionCallout";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLUMN_MAX_WIDTH, fonts, hit, spacing, tokens } from "../../theme";
import { Icon, type IconName } from "../../ui";

const icon = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} size={24} color={String(color)} />;

export default function TabsLayout() {
  const { t, i18n } = useTranslation();
  const labelLine = i18n.language === "en" ? fonts.tab.lineHeight : fonts.tab.lineHeight + spacing[1]; // stacked marks in Indic and Arabic scripts need room
  const insets = useSafeAreaInsets();
  const waiting = useWaiting();
  const count = waiting.ids.length;
  // My complaints opens on its own "Needs you" section, so the callout there would only repeat it (with a different count)
  const onList = usePathname() === "/complaints";
  return (
    <AccountGate>
      <View style={{ flex: 1, backgroundColor: tokens.paper, paddingTop: insets.top }}>
        <AttentionCallout ids={onList ? [] : waiting.ids} firstSummary={waiting.firstSummary} />
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: tokens.primary,
            tabBarInactiveTintColor: tokens.muted,
            tabBarLabelStyle: { ...fonts.tab, lineHeight: labelLine, marginTop: spacing[1] },
            tabBarStyle: {
              backgroundColor: tokens.surface, borderTopColor: tokens.rule, height: hit.large + spacing[2] + spacing[1] + insets.bottom, paddingBottom: insets.bottom,
              ...(Platform.OS === "web" ? { width: "100%", maxWidth: COLUMN_MAX_WIDTH, alignSelf: "center" } : {}),
            },
            tabBarItemStyle: { minHeight: hit.visual, paddingVertical: spacing[1] },
            tabBarBadgeStyle: { backgroundColor: tokens.haldi, color: tokens.ink, ...fonts.tab, borderWidth: 1.5, borderColor: tokens.amberEdge },
            sceneStyle: { backgroundColor: tokens.paper },
          }}
        >
          <Tabs.Screen name="report" options={{ title: t("tabs.report"), tabBarIcon: icon("mic") }} />
          <Tabs.Screen name="complaints" options={{
            title: t("tabs.complaints"), tabBarIcon: icon("file"), tabBarBadge: count > 0 ? count : undefined,
            tabBarAccessibilityLabel: count > 0 ? t("a11y.tabWaiting", { name: t("tabs.complaints"), count }) : t("tabs.complaints"),
          }} />
          <Tabs.Screen name="settings" options={{ title: t("tabs.settings"), tabBarIcon: icon("user") }} />
        </Tabs>
      </View>
    </AccountGate>
  );
}
