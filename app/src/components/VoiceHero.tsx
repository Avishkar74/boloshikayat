import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { Linking, Platform } from "react-native";
import { spacing, tokens } from "../theme";
import { Callout, Heading, LinkButton, useFont } from "../ui";
import { MicButton, type MicState } from "./Chat";

/** The empty Report screen: one big mic with words for what it is doing, an example to say, and the way to type instead. */
export function VoiceHero({ state, denied, onMic }: { state: MicState; denied: boolean; onMic: () => void }) {
  const { t } = useTranslation();
  const body = useFont("body");
  const caption = useFont("caption");
  const word = state === "recording" ? t("home.listening") : state === "busy" ? t("home.transcribing") : t("report.micIdle");
  return (
    <View style={styles.hero}>
      <Heading level={2} token="h1" style={styles.centered}>{t("home.prompt")}</Heading>
      <MicButton hero state={state} onPress={onMic} label={state === "recording" ? t("home.listening") : t("home.prompt")} />
      <Text role="status" style={[body, styles.centered, { color: tokens.ink }]}>{word}</Text>
      <Text style={[caption, styles.centered, { color: tokens.muted }]}>{t("report.example")}</Text>
      <Text style={[caption, styles.centered, { color: tokens.muted }]}>{t("report.orType")}</Text>
      {denied && (
        <Callout tone="needsYou" title={t("report.micOffTitle")}
          action={Platform.OS !== "web" ? <LinkButton label={t("home.openSettings")} onPress={() => { Linking.openSettings().catch(() => {}); }} /> : undefined}>
          {t("home.micDenied")}
        </Callout>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", gap: spacing[4], paddingTop: spacing[6] },
  centered: { textAlign: "center" },
});
