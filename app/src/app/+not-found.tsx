import { router } from "expo-router";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import { fonts, hit, radii, spacing, tokens } from "../theme";
import { Button, Heading, Screen } from "../ui";

// Any address the app does not know (a mistyped link, an old bookmark): say so in the app's own voice and offer a way home.
export default function NotFound() {
  const { t } = useTranslation();
  return (
    <Screen contentStyle={styles.page}>
      <View style={styles.mark}><Text style={[fonts.h2, styles.markText]}>बो</Text></View>
      <Heading level={1}>{t("shell.notFound.title")}</Heading>
      <Text style={[fonts.body, styles.body]}>{t("shell.notFound.body")}</Text>
      <Button label={t("shell.home")} icon="chevron" size="lg" onPress={() => router.replace(Platform.OS === "web" ? "/" : "/report")} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { paddingTop: spacing[12], gap: spacing[4], alignItems: "flex-start" },
  mark: { width: hit.visual, height: hit.visual, borderRadius: radii.card, backgroundColor: tokens.primary, alignItems: "center", justifyContent: "center" },
  markText: { color: tokens.onPrimary },
  body: { color: tokens.muted },
});
