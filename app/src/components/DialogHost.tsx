import { useEffect, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { currentConfirm, currentNotice, dismissNotice, settleConfirm, subscribeDialogs } from "../lib/dialog";
import { COLUMN_MAX_WIDTH, spacing } from "../theme";
import { Callout, ConfirmDialog, LinkButton } from "../ui";

/** Draws notify() and confirmAction() from lib/dialog.ts. Mounted once in the root layout. */
export function DialogHost() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const notice = useSyncExternalStore(subscribeDialogs, currentNotice, currentNotice);
  const confirm = useSyncExternalStore(subscribeDialogs, currentConfirm, currentConfirm);
  // A confirmation (tone info) is not urgent and fades after a few seconds; an error stays until the person dismisses it.
  useEffect(() => {
    if (!notice || notice.tone !== "info") return;
    const timer = setTimeout(dismissNotice, 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <>
      {notice ? (
        <View pointerEvents="box-none" style={[styles.layer, { top: insets.top + spacing[2] }]}>
          <View style={styles.box}>
            <Callout tone={notice.tone} action={<LinkButton label={t("shell.dismiss")} onPress={dismissNotice} tone="muted" />}>{notice.message}</Callout>
          </View>
        </View>
      ) : null}
      {confirm ? <ConfirmDialog {...confirm.options} visible onConfirm={() => settleConfirm(true)} onCancel={() => settleConfirm(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  layer: { position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: spacing[4], zIndex: 100 },
  box: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, backgroundColor: "transparent" },
});
