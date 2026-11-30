import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { pickAttention, waitingComplaintIds } from "../lib/attention";
import { isTestMode } from "../lib/filingMode";
import { useOnline } from "../lib/online";
import { openRequests, watchRequests } from "../lib/requests";
import { supabase } from "../lib/supabase";
import { Callout, Column, LinkButton } from "../ui";
import { spacing } from "../theme";

/** How many complaints wait for the user, and the name of the first one (null until known). Drives the callout and the tab badge. */
export function useWaiting(): { ids: string[]; firstSummary: string | null } {
  const [ids, setIds] = useState<string[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const load = useCallback(() => openRequests().then(async (rs) => {
    const found = waitingComplaintIds(rs);
    setIds(found);
    if (!found.length) return setSummary(null);
    const { data } = await supabase.from("complaints").select("id,summary").in("id", found);
    const row = (data as { id: string; summary: string }[] | null)?.find((r) => r.id === found[0]);
    setSummary(row?.summary ?? null);
  }).catch(() => {}), []);
  useEffect(() => { void load(); return watchRequests(() => { void load(); }); }, [load]);
  return { ids, firstSummary: summary };
}

/**
 * The one message above the fold on the tab screens, in the page flow (it pushes content down instead of covering it):
 * offline, then a complaint that waits for the user (named, with a link to it), then the permanent test-mode notice.
 */
export function AttentionCallout({ ids, firstSummary }: { ids: string[]; firstSummary: string | null }) {
  const { t } = useTranslation();
  const online = useOnline();
  const kind = pickAttention({ offline: !online, needsYou: ids.length, testMode: isTestMode() });
  if (!kind) return null;
  return (
    <View style={styles.wrap}>
      <Column>
        {kind === "offline" && <Callout tone="danger" title={t("errors.offlineTitle")}>{t("errors.offline")}</Callout>}
        {kind === "needsYou" && (
          <Callout tone="needsYou" title={t("state.needs_you")}
            action={<LinkButton label={ids.length > 1 ? t("shell.needsYou.review") : t("needsYou.open")} icon="chevron"
              onPress={() => router.push(ids.length > 1 ? "/complaints" : `/complaint/${ids[0]}`)} />}>
            {ids.length > 1 ? t("shell.needsYou.many", { count: ids.length }) : firstSummary ? t("shell.needsYou.one", { summary: firstSummary }) : t("needsYou.banner")}
          </Callout>
        )}
        {kind === "testMode" && <Callout tone="testMode" title={t("shell.testMode")} />}
      </Column>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { paddingTop: spacing[2] } });
