import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { refreshAccount, useAccount } from "../lib/account";
import { colors, radius, space, type } from "../theme";

/** Screens for finished accounts only: guests sign in, new users onboard first (TRD decision 32). */
export function AccountGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { status } = useAccount();
  if (status === "ready") return <>{children}</>;
  if (status === "guest") return <Redirect href="/signin" />;
  if (status === "new") return <Redirect href="/onboarding" />;
  if (status === "loading") return <View style={styles.center}><ActivityIndicator color={colors.primary} /></View>;
  return (
    <View style={styles.center}>
      <Text style={styles.text} accessibilityRole="alert">{t("home.error")}</Text>
      <Pressable style={styles.button} onPress={() => { void refreshAccount(); }} accessibilityRole="button" accessibilityLabel={t("detail.retry")}>
        <Text style={styles.buttonText}>{t("detail.retry")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: space.xl },
  text: { color: colors.text, fontSize: type.body, textAlign: "center" },
  button: { marginTop: space.lg, minHeight: 48, paddingHorizontal: space.xl, borderRadius: radius.md, backgroundColor: colors.primary, justifyContent: "center" },
  buttonText: { color: colors.onPrimary, fontWeight: "700" },
});
