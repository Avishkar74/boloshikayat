import { channelById } from "@bolo/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "../theme";

// A portal the agent cannot fill yet: the prepared text to copy, what the portal will ask for, and a link to it
// (TRD decision 31). Nothing is sent anywhere by us.
export function PortalHandoff({ channelId, description, place }: { channelId: string; description: string; place?: string | null }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const channel = channelById(channelId);
  if (!channel) return null;
  const text = place ? `${description}\n\n${t("handoff.place", { place })}` : description;
  const needs = /^(none|unknown|n\/a)?$/i.test(channel.steps) ? null : channel.steps;
  const canCopy = Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.clipboard;

  async function copy() {
    try {
      if (!canCopy) return void (await Share.share({ message: text }));
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* blocked or closed: the text stays selectable */ }
  }

  return (
    <View style={styles.box}>
      <Text style={styles.title} accessibilityRole="header">{t("handoff.title", { portal: channel.name })}</Text>
      <Text style={styles.body}>{t("handoff.body")}</Text>
      {channel.verdict !== "A" && <Text style={styles.hint}>{t("handoff.untested")}</Text>}
      {channel.login === "yes" && <Text style={styles.hint}>{t("handoff.login")}</Text>}
      {needs && <Text style={styles.hint}>{t("handoff.steps", { steps: needs })}</Text>}
      <Text style={styles.text} selectable>{text}</Text>
      <Pressable onPress={copy} style={styles.secondary} accessibilityRole="button" accessibilityLabel={t(canCopy ? "handoff.copy" : "handoff.share")}>
        <Text style={styles.secondaryText}>{copied ? t("handoff.copied") : t(canCopy ? "handoff.copy" : "handoff.share")}</Text>
      </Pressable>
      <Pressable onPress={() => { Linking.openURL(channel.url).catch(() => {}); }} style={styles.primary}
        accessibilityRole="link" accessibilityLabel={t("handoff.open")}>
        <Text style={styles.primaryText}>{t("handoff.open")} ↗</Text>
      </Pressable>
      <Text style={styles.url} selectable>{channel.url}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.secondary, backgroundColor: colors.surface },
  title: { fontSize: type.title, fontWeight: "700", color: colors.text },
  body: { fontSize: type.body, color: colors.text, marginTop: space.sm, lineHeight: 22 },
  hint: { fontSize: type.small, color: colors.muted, marginTop: space.xs },
  text: { fontSize: type.body, color: colors.text, marginTop: space.md, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  secondary: { minHeight: 48, marginTop: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  secondaryText: { color: colors.primary, fontWeight: "700", fontSize: type.body },
  primary: { minHeight: 48, marginTop: space.sm, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  primaryText: { color: colors.onPrimary, fontWeight: "700", fontSize: type.body },
  url: { fontSize: type.small, color: colors.muted, marginTop: space.sm, textAlign: "center" },
});
