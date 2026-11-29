import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { localeTag } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StateChip } from "../../components/StateChip";
import { listComplaints, watchComplaints, type ComplaintRow } from "../../lib/complaints";
import { currentLanguage } from "../../i18n";
import { colors, radius, space, type } from "../../theme";

// My complaints (TRD 4.4): newest first, with portal, date, ticket and a live state chip.

export default function Complaints() {
  const { t } = useTranslation(); // re-renders on a language change
  const [rows, setRows] = useState<ComplaintRow[] | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(() => listComplaints().then((r) => { setRows(r); setError(false); }).catch(() => setError(true)), []);

  useFocusEffect(useCallback(() => {
    load();
    return watchComplaints(load);
  }, [load]));

  if (!rows && !error) return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <Text style={styles.title}>{t("complaints.title")}</Text>
      {error && <Text style={styles.error}>{t("home.error")}</Text>}
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} colors={[colors.primary]}
          onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={styles.empty}>{t("complaints.empty")}</Text>}
        renderItem={({ item }) => (
          <Pressable style={styles.row} onPress={() => router.push(`/complaint/${item.id}`)} accessibilityRole="button">
            <View style={styles.rowTop}>
              <Text style={styles.category}>{t(`category.${item.category}`)}</Text>
              <StateChip state={item.state} dryRun={!item.ticket_number} />
            </View>
            <Text style={styles.summary} numberOfLines={2}>{item.summary}</Text>
            <Text style={styles.meta}>
              {item.portal_id ? t(`portal.${item.portal_id}`) : t("complaints.noPortal")}
              {" · "}{new Date(item.created_at).toLocaleString(localeTag(currentLanguage()), { dateStyle: "medium", timeStyle: "short" })}
              {item.ticket_number ? ` · ${item.ticket_number}` : ""}
            </Text>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  title: { fontSize: type.title, fontWeight: "700", color: colors.primary, paddingHorizontal: space.lg, paddingTop: space.md },
  error: { color: colors.danger, paddingHorizontal: space.lg, marginTop: space.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: space.xxl * 2, fontSize: type.body },
  row: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  rowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  category: { color: colors.muted, fontSize: type.small, fontWeight: "600" },
  summary: { color: colors.text, fontSize: type.body, fontWeight: "600", marginTop: space.xs },
  meta: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
});
