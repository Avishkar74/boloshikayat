import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { complaintTitles } from "../lib/complaints";
import { openRequests, watchRequests, type InfoRequest } from "../lib/requests";
import { COLUMN_MAX_WIDTH, gutter, spacing, tokens } from "../theme";
import { Button, Callout } from "../ui";

// The in-app notice that the filing worker is waiting for the user (TRD decision 24). It sits in the layout flow above
// the tabs (it used to float over the screen and covered titles and actions), names the complaint, and is a polite
// status, not an interruption. Push notifications cover the closed app. Several complaints: one line and a way to the list.
export function NeedsYouBanner() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [requests, setRequests] = useState<InfoRequest[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const load = useCallback(() => openRequests().then(setRequests).catch(() => {}), []);
  useEffect(() => { load(); return watchRequests(load); }, [load]);

  const ids = [...new Set(requests.map((r) => r.complaint_id))];
  const first = ids[0];
  useEffect(() => {
    if (ids.length !== 1 || !first || titles[first]) return;
    complaintTitles([first]).then((m) => setTitles((x) => ({ ...x, ...m }))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, ids.length]);

  if (!ids.length) return null;
  const mine = requests.filter((r) => r.complaint_id === first);
  const what = mine.some((r) => r.field === "submit_approval") ? t("needsYou.bannerApproval") : mine.some((r) => r.kind === "otp") ? t("needsYou.bannerCode")
    : t("needsYou.bannerAnswer", { field: t(`needsYou.field.${mine[0]!.field}`, { defaultValue: mine[0]!.label }) });
  const many = ids.length > 1;
  return (
    <View style={{ alignItems: "center", paddingTop: insets.top + spacing[2], paddingHorizontal: gutter(width), backgroundColor: tokens.paper }}>
      <View style={{ width: "100%", maxWidth: COLUMN_MAX_WIDTH }}>
        <Callout tone="needsYou" title={many ? t("needsYou.bannerManyTitle", { count: ids.length }) : t("needsYou.bannerTitle", { complaint: titles[first!] ?? t("needsYou.bannerThis") })}
          action={<Button label={many ? t("needsYou.review") : t("needsYou.open")} variant="secondary" onPress={() => router.push(many ? "/complaints" : `/complaint/${first}`)} />}>
          {many ? null : what}
        </Callout>
      </View>
    </View>
  );
}
