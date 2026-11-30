import { channelById } from "@bolo/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, Share, StyleSheet, Text, View } from "react-native";
import { portalName } from "../lib/portalName";
import { radii, spacing, tokens } from "../theme";
import { Button } from "../ui";
import { Heading, useTextStyle } from "./typo";

// A portal the agent cannot fill yet (TRD decision 31), in the order the user does it: the prepared text, Copy, then
// Open the portal (opening it leaves the app). Nothing is sent anywhere by us.
export function PortalHandoff({ channelId, description, place, headingLevel = 2 }: { channelId: string; description: string; place?: string | null; headingLevel?: 1 | 2 | 3 }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  const [copied, setCopied] = useState(false);
  const channel = channelById(channelId);
  if (!channel) return null;
  const prepared = place ? `${description}\n\n${t("handoff.place", { place })}` : description;
  const needs = /^(none|unknown|n\/a)?$/i.test(channel.steps) ? null : channel.steps;
  const canCopy = Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.clipboard;

  async function copy() {
    try {
      if (!canCopy) return void (await Share.share({ message: prepared }));
      await navigator.clipboard.writeText(prepared);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* blocked or closed: the text stays selectable */ }
  }

  return (
    <View style={{ gap: spacing[3] }}>
      <Heading level={headingLevel}>{t("handoff.title", { portal: portalName(t, channelId) })}</Heading>
      <View style={styles.text}>
        <Text style={text("body")} selectable>{prepared}</Text>
      </View>
      <Button label={copied ? t("handoff.copied") : t(canCopy ? "handoff.copy" : "handoff.share")} variant="secondary" icon="file" fullWidth onPress={copy} />
      {copied ? <Text role="status" accessibilityLiveRegion="polite" style={text("caption", tokens.muted)}>{t("handoff.copied")}</Text> : null}
      {channel.verdict !== "A" ? <Text style={text("caption", tokens.muted)}>{t("handoff.untested")}</Text> : null}
      {channel.login === "yes" ? <Text style={text("caption", tokens.muted)}>{t("handoff.login")}</Text> : null}
      {needs ? <Text style={text("caption", tokens.muted)}>{t("handoff.steps", { steps: needs })}</Text> : null}
      <Button label={t("handoff.open")} icon="globe" fullWidth onPress={() => { Linking.openURL(channel.url).catch(() => {}); }}
        accessibilityHint={t("handoff.opensNew")} />
    </View>
  );
}

const styles = StyleSheet.create({
  text: { padding: spacing[3], borderRadius: radii.field, borderWidth: 1, borderColor: tokens.rule, backgroundColor: tokens.sunk },
});
