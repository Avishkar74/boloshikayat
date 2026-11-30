import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ComplaintCard } from "../../components/ComplaintCard";
import { listComplaints, watchComplaints, type ComplaintRow } from "../../lib/complaints";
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
      {error && (
        <View style={styles.errorRow} accessibilityRole="alert">
          <Text style={[styles.error, { flex: 1, marginTop: 0, paddingHorizontal: 0 }]}>{t("home.error")}</Text>
          <Pressable style={styles.retry} onPress={() => { void load(); }} accessibilityRole="button" accessibilityLabel={t("detail.retry")}>
            <Text style={styles.retryText}>{t("detail.retry")}</Text>
          </Pressable>
        </View>
      )}
      <FlatList
        data={rows ?? []}
        keyExtractor={(r) => r.id}
        contentContainerStyle={{ padding: space.lg, gap: space.md, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} colors={[colors.primary]}
          onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListEmptyComponent={<Text style={styles.empty}>{t("complaints.empty")}</Text>}
        renderItem={({ item }) => <ComplaintCard item={item} onPress={() => router.push(`/complaint/${item.id}`)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  title: { fontSize: type.title, fontWeight: "700", color: colors.primary, paddingHorizontal: space.lg, paddingTop: space.md },
  errorRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.lg, marginTop: space.sm },
  retry: { minHeight: 44, minWidth: 44, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  retryText: { color: colors.primary, fontWeight: "700" },
  error: { color: colors.danger, paddingHorizontal: space.lg, marginTop: space.sm },
  empty: { color: colors.muted, textAlign: "center", marginTop: space.xxl * 2, fontSize: type.body },
});
