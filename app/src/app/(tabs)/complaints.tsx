import { COMPLAINT_SECTIONS, sectionRows, type ComplaintSection } from "@bolo/shared";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Text, View } from "react-native";
import { ComplaintCard, phaseOfRow } from "../../components/ComplaintCard";
import { Heading, useTextStyle } from "../../components/typo";
import { listComplaints, watchComplaints, type ComplaintRow } from "../../lib/complaints";
import { openRequests, watchRequests, type InfoRequest } from "../../lib/requests";
import { spacing, tokens } from "../../theme";
import { Button, Callout, Card, Screen } from "../../ui";

// My complaints (TRD 4.4), sectioned by what the user has to do: Needs you, In progress, Done. Each row is one sentence and a status pill.

export default function Complaints() {
  const { t } = useTranslation(); // re-renders on a language change
  const text = useTextStyle();
  const [rows, setRows] = useState<ComplaintRow[] | null>(null);
  const [open, setOpen] = useState<Record<string, { field: string; kind: string }[]>>({});
  const [error, setError] = useState(false);

  const load = useCallback(() => Promise.all([listComplaints(), openRequests().catch(() => [] as InfoRequest[])])
    .then(([r, reqs]) => {
      const byComplaint: Record<string, { field: string; kind: string }[]> = {};
      for (const q of reqs) (byComplaint[q.complaint_id] ??= []).push({ field: q.field, kind: q.kind });
      setRows(r); setOpen(byComplaint); setError(false);
    }).catch(() => setError(true)), []);

  useFocusEffect(useCallback(() => {
    void load();
    const stopComplaints = watchComplaints(() => { void load(); });
    const stopRequests = watchRequests(() => { void load(); });
    return () => { stopComplaints(); stopRequests(); };
  }, [load]));

  const sections = sectionRows(rows ?? [], (r) => phaseOfRow(r, open[r.id]));
  const loading = !rows && !error;

  return (
    <Screen title={t("complaints.title")} safeBottom={false}>
      <Heading level={1}>{t("complaints.title")}</Heading>
      {error ? (
        <Callout tone="danger" action={<Button label={t("detail.retry")} variant="secondary" onPress={() => { void load(); }} />}>{t("list.loadError")}</Callout>
      ) : null}
      {loading ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing[2] }} accessibilityLiveRegion="polite">
          <ActivityIndicator color={tokens.primary} /><Text style={text("body", tokens.muted)}>{t("list.loading")}</Text>
        </View>
      ) : null}
      {rows && rows.length === 0 ? (
        <Card>
          <Heading level={2}>{t("list.emptyTitle")}</Heading>
          <Text style={text("body")}>{t("complaints.empty")}</Text>
          <Button label={t("list.emptyAction")} icon="mic" fullWidth onPress={() => router.push("/report")} />
        </Card>
      ) : null}
      {rows && rows.length > 0 ? COMPLAINT_SECTIONS.map((s) => <Section key={s} id={s} items={sections[s]}
        onOpen={(id) => router.push(`/complaint/${id}`)} open={open} />) : null}
    </Screen>
  );
}

function Section({ id, items, open, onOpen }: { id: ComplaintSection; items: ComplaintRow[]; open: Record<string, { field: string; kind: string }[]>; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  // Needs you is always there, so "nothing to do" is something the user can see; the others only when they hold something.
  if (!items.length && id !== "needsYou") return null;
  return (
    <View style={{ gap: spacing[3] }}>
      <Heading level={2}>{t(`list.section.${id}`)}{items.length ? ` (${items.length})` : ""}</Heading>
      {items.length === 0 ? <Text style={text("body", tokens.muted)}>{t("list.nothingNeedsYou")}</Text> : (
        <View role="list" style={{ gap: spacing[3] }}>
          {items.map((r) => <View key={r.id} role="listitem"><ComplaintCard item={r} open={open[r.id]} onPress={() => onOpen(r.id)} /></View>)}
        </View>
      )}
    </View>
  );
}
