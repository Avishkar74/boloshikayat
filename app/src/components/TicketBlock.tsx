import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { colors, radius, space, type } from "../theme";

/** Our own reference, derived from the complaint id (never a portal ticket): BS-XXXXXXXX. */
export const boloReference = (complaintId: string): string => `BS-${complaintId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

const canCopy = () => Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.clipboard;

// The reference to keep: large and copyable, with Share. A real portal ticket (only once the portal gave one)
// is shown separately; we never invent one.
export function TicketBlock({ complaintId, portalTicket }: { complaintId: string; portalTicket?: string | null }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const ref = boloReference(complaintId);

  async function copy() {
    try {
      await navigator.clipboard.writeText(ref);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard blocked: the reference is still selectable */ }
  }

  async function share() {
    const message = t("ticket.shareText", { ref });
    try {
      if (Platform.OS === "web") {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") await navigator.share({ text: message });
        else if (canCopy()) await copy();
      } else {
        await Share.share({ message });
      }
    } catch { /* the person closed the share sheet */ }
  }

  return (
    <View style={styles.box} accessibilityRole="summary">
      <Text style={styles.label}>{t("ticket.reference")}</Text>
      <Text style={styles.ref} selectable accessibilityLabel={`${t("ticket.reference")} ${ref.split("").join(" ")}`}>{ref}</Text>
      <View style={styles.actions}>
        {canCopy() && (
          <Pressable onPress={copy} style={styles.btn} accessibilityRole="button" accessibilityLabel={t("ticket.copy")}>
            <Text style={styles.btnText}>{copied ? t("ticket.copied") : t("ticket.copy")}</Text>
          </Pressable>
        )}
        <Pressable onPress={share} style={styles.btn} accessibilityRole="button" accessibilityLabel={t("ticket.share")}>
          <Text style={styles.btnText}>{t("ticket.share")}</Text>
        </Pressable>
      </View>
      {portalTicket ? (
        <View style={styles.portal}>
          <Text style={styles.label}>{t("ticket.portalTicket")}</Text>
          <Text style={styles.portalRef} selectable>{portalTicket}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center" },
  label: { color: colors.muted, fontSize: type.small, fontWeight: "700", textTransform: "uppercase" },
  ref: { color: colors.text, fontSize: 32, fontWeight: "800", letterSpacing: 2, marginTop: space.xs },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.md },
  btn: { minHeight: 44, minWidth: 44, paddingHorizontal: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  btnText: { color: colors.primary, fontWeight: "700", fontSize: type.body },
  portal: { marginTop: space.lg, alignItems: "center" },
  portalRef: { color: colors.text, fontSize: type.title, fontWeight: "700", marginTop: space.xs },
});
