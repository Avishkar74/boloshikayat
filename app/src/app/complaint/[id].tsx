import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { isAssisted, localeTag } from "@bolo/shared";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AccountGate } from "../../components/AccountGate";
import { MapPicker } from "../../components/MapPicker";
import { NeedsYouCard } from "../../components/NeedsYouCard";
import { PortalHandoff } from "../../components/PortalHandoff";
import { StateChip } from "../../components/StateChip";
import { TicketBlock } from "../../components/TicketBlock";
import {
  cancelComplaint, confirmComplaint, getComplaint, retryComplaint, signedUrl, watchComplaints, type ComplaintRow, type StepRow,
} from "../../lib/complaints";
import { currentLanguage } from "../../i18n";
import { notify } from "../../lib/dialog";
import { portalName } from "../../lib/portalName";
import { colors, radius, space, type } from "../../theme";

// Complaint detail (PRD story 5): full text, photo, map, activity log streamed live, the filled form's picture,
// Retry / Cancel when filing failed, and nothing to press when nobody knows whether the portal accepted it.

export default function ComplaintScreen() {
  return <AccountGate><ComplaintDetail /></AccountGate>;
}

function ComplaintDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(); // re-renders on a language change
  const [data, setData] = useState<{ complaint: ComplaintRow; steps: StepRow[]; screenshotPath: string | null } | null>(null);
  const [images, setImages] = useState<{ photos: string[]; screenshot: string | null }>({ photos: [], screenshot: null });
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(() => getComplaint(id).then((d) => { setData(d); setLoadError(false); }).catch(() => setLoadError(true)), [id]);
  useEffect(() => { load(); return watchComplaints(load, id); }, [id, load]);

  useEffect(() => {
    if (!data) return;
    let stale = false;
    Promise.all([
      Promise.all(data.complaint.photo_paths.map((p) => signedUrl("complaint-photos", p))),
      data.screenshotPath ? signedUrl("dry-run-screenshots", data.screenshotPath) : Promise.resolve(null),
    ]).then(([photos, screenshot]) => { if (!stale) setImages({ photos: photos.filter(Boolean) as string[], screenshot }); })
      .catch(() => {}); // a missing image only hides it
    return () => { stale = true; };
  }, [data?.complaint.photo_paths.join(","), data?.screenshotPath]);

  if (!data && loadError) {
    return (
      <SafeAreaView style={[styles.screen, styles.center, { padding: space.xl }]}>
        <Text style={styles.text} accessibilityRole="alert">{t("home.error")}</Text>
        <Pressable style={[styles.primary, { flex: 0, alignSelf: "stretch", marginTop: space.lg }]} onPress={() => { setLoadError(false); void load(); }}
          accessibilityRole="button" accessibilityLabel={t("detail.retry")}>
          <Text style={styles.primaryText}>{t("detail.retry")}</Text>
        </Pressable>
        <Pressable style={[styles.secondary, { flex: 0, alignSelf: "stretch", marginTop: space.sm }]} onPress={() => router.back()}
          accessibilityRole="button" accessibilityLabel={t("detail.back")}>
          <Text style={styles.secondaryText}>{t("detail.back")}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  if (!data) return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;
  const c = data.complaint;
  const failure = (c.failure_reason ?? "").split(":")[0]!;
  const unknown = failure === "submit_outcome_unknown";
  const assisted = isAssisted(c.portal_id, { lat: c.lat ?? undefined, lng: c.lng ?? undefined }, c.category);
  const time = (iso: string) => new Date(iso).toLocaleTimeString(localeTag(currentLanguage()), { timeStyle: "short" });

  async function act(fn: (id: string) => Promise<void>) {
    setBusy(true);
    try { await fn(c.id); await load(); } catch { notify(t("home.error")); } finally { setBusy(false); }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={t("detail.back")} hitSlop={12}>
          <Text style={styles.back}>‹ {t("detail.back")}</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <StateChip state={c.state} dryRun={!c.ticket_number} />
        <Text style={styles.summary}>{c.summary}</Text>
        <Text style={styles.meta}>
          {t(`category.${c.category}`)} · {t(`severity.${c.severity}`)} · {c.portal_id ? portalName(t, c.portal_id) : t("complaints.noChannel")}
        </Text>

        <TicketBlock complaintId={c.id} portalTicket={c.ticket_number} />

        {c.state === "needs_you" && <NeedsYouCard complaintId={c.id} />}

        {c.state === "drafted" && c.portal_id && !assisted && <PortalHandoff channelId={c.portal_id} description={c.description} place={c.address || c.location_text} />}

        {c.state === "drafted" && assisted && (
          <View style={styles.draftBox}>
            <Text style={styles.failText}>{t("detail.notSubmitted")}</Text>
            <View style={styles.actions}>
              <Pressable style={styles.primary} disabled={busy} onPress={() => act(confirmComplaint)} accessibilityRole="button" accessibilityLabel={t("detail.prepare")} accessibilityState={{ disabled: busy }}>
                <Text style={styles.primaryText}>{t("detail.prepare")}</Text>
              </Pressable>
            </View>
          </View>
        )}

        {c.state === "failed" && (
          <View style={styles.failBox}>
            <Text style={styles.failText}>{unknown ? t("detail.unknown") : t("detail.failed", { reason: t(`reasons.${failure}`, { defaultValue: c.failure_reason ?? "" }) })}</Text>
            {!unknown && <View style={styles.actions}>
              <Pressable style={styles.primary} disabled={busy} onPress={() => act(retryComplaint)} accessibilityRole="button" accessibilityLabel={t("detail.retry")} accessibilityState={{ disabled: busy }}>
                <Text style={styles.primaryText}>{t("detail.retry")}</Text>
              </Pressable>
              <Pressable style={styles.secondary} disabled={busy} onPress={() => act(cancelComplaint)} accessibilityRole="button" accessibilityLabel={t("detail.cancel")} accessibilityState={{ disabled: busy }}>
                <Text style={styles.secondaryText}>{t("detail.cancel")}</Text>
              </Pressable>
            </View>}
          </View>
        )}

        <Section title={t("detail.activity")}>
          {data.steps.length === 0 && <Text style={styles.muted}>{t("detail.noActivity")}</Text>}
          {data.steps.map((s) => (
            <View key={s.id} style={styles.step}>
              <View style={[styles.dot, s.code === "failed" && { backgroundColor: colors.danger }]} />
              <Text style={styles.stepText}>
                {t(`steps.${s.code}`, { portal: s.params.portal ? portalName(t, s.params.portal) : "" })}
              </Text>
              <Text style={styles.stepTime}>{time(s.created_at)}</Text>
            </View>
          ))}
          {c.state === "filing" && <ActivityIndicator style={{ marginTop: space.sm, alignSelf: "flex-start" }} color={colors.primary} />}
        </Section>

        {images.screenshot && (
          <Section title={t("detail.screenshot")}>
            <Text style={styles.muted}>{t(c.state === "filed" ? (c.ticket_number ? "detail.screenshotSubmitted" : "detail.screenshotNote")
              : unknown ? "detail.screenshotUnknown" : "detail.screenshotStopped")}</Text>
            <Image source={{ uri: images.screenshot }} style={styles.screenshot} resizeMode="contain" accessibilityLabel={t("detail.screenshot")} />
          </Section>
        )}

        <Section title={t("readback.description")}><Text style={styles.text}>{c.description}</Text></Section>

        <Section title={t("readback.location")}>
          <Text style={styles.text}>{c.address || c.location_text || t("readback.noLocation")}</Text>
          {c.lat != null && c.lng != null && <MapPicker lat={c.lat} lng={c.lng} height={160} />}
        </Section>

        {images.photos.length > 0 && (
          <Section title={t("photo.title")}>
            <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
              {images.photos.map((u) => <Image key={u} source={{ uri: u }} style={styles.photo} accessibilityLabel={t("photo.thumbnail")} />)}
            </View>
          </Section>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  header: { paddingHorizontal: space.lg, paddingVertical: space.md },
  back: { color: colors.primary, fontSize: type.body, fontWeight: "600" },
  body: { padding: space.lg, paddingTop: 0, paddingBottom: space.xxl },
  summary: { fontSize: type.title, fontWeight: "700", color: colors.text, marginTop: space.sm },
  meta: { color: colors.muted, fontSize: type.small, marginTop: space.xs },
  section: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, marginTop: space.lg },
  sectionTitle: { fontSize: type.small, color: colors.muted, fontWeight: "700", textTransform: "uppercase", marginBottom: space.sm },
  text: { color: colors.text, fontSize: type.body, lineHeight: 22 },
  muted: { color: colors.muted, fontSize: type.small },
  step: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  stepText: { flex: 1, color: colors.text, fontSize: type.body },
  stepTime: { color: colors.muted, fontSize: type.small },
  screenshot: { width: "100%", height: 420, marginTop: space.sm, borderRadius: radius.sm, backgroundColor: colors.bg },
  photo: { width: 96, height: 96, borderRadius: radius.sm },
  failBox: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface },
  failText: { color: colors.text, fontSize: type.body },
  draftBox: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.secondary, backgroundColor: colors.surface },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.md },
  primary: { flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700" },
  secondary: { flex: 1, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.primary, fontWeight: "700" },
});
