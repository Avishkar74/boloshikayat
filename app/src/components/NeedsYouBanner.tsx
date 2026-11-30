import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { openRequests, watchRequests } from "../lib/requests";
import { colors, radius, space, type } from "../theme";

// The in-app notice that the filing worker is waiting for the user (TRD decision 24). Shown above the tabs
// while the app is open, in the layout flow: it used to float over the screen and covered the Saved screen's
// first lines and its action. Push notifications cover the closed app.
export function NeedsYouBanner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [complaints, setComplaints] = useState<string[]>([]);
  const load = useCallback(() => openRequests()
    .then((rs) => setComplaints([...new Set(rs.map((r) => r.complaint_id))]))
    .catch(() => {}), []);
  useEffect(() => { load(); return watchRequests(load); }, [load]);

  if (!complaints.length) return null;
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.bg }}>
      <Pressable onPress={() => router.push(`/complaint/${complaints[0]}`)} accessibilityRole="button"
        accessibilityLiveRegion="assertive" style={styles.banner}>
        <Text style={styles.icon}>🔔</Text>
        <Text style={styles.text}>
          {complaints.length > 1 ? t("needsYou.bannerMany", { count: complaints.length }) : t("needsYou.banner")}
        </Text>
        <Text style={styles.open}>{t("needsYou.open")} ›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { margin: space.sm, flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.md,
    borderRadius: radius.lg, backgroundColor: colors.secondary },
  icon: { fontSize: 20 },
  text: { flex: 1, color: colors.onSecondary, fontSize: type.small, fontWeight: "600" },
  open: { color: colors.onSecondary, fontWeight: "800", fontSize: type.body },
});
