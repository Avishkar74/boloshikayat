import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import { radii, spacing, tokens } from "../theme";
import { Button } from "../ui";
import { useTextStyle } from "./typo";

/** Our own reference, derived from the complaint id (never a portal ticket): BS-XXXXXXXX. */
export const boloReference = (complaintId: string): string => `BS-${complaintId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

const canCopy = () => Platform.OS === "web" && typeof navigator !== "undefined" && !!navigator.clipboard;

// Two different things, drawn differently on purpose. A real portal ticket (only once the portal gave one) is a stamp: it
// means an authority received the complaint. Our own reference is a plain chip: it only lets the user find the complaint here.
// We never invent a portal ticket.
export function TicketBlock({ complaintId, portalTicket }: { complaintId: string; portalTicket?: string | null }) {
  const { t } = useTranslation();
  const text = useTextStyle();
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
    <View style={{ gap: spacing[3] }}>
      {portalTicket ? <PortalStamp ticket={portalTicket} /> : null}
      <View style={styles.row}>
        <View style={styles.chip} accessible accessibilityLabel={`${t("ticket.reference")} ${ref.split("").join(" ")}`}>
          <Text style={text("caption", tokens.muted)}>{t("ticket.reference")}</Text>
          <Text style={[text("label"), styles.ref]} selectable>{ref}</Text>
        </View>
        {canCopy() ? <Button label={copied ? t("ticket.copied") : t("ticket.copy")} onPress={copy} icon="file" variant="quiet" /> : null}
        <Button label={t("ticket.share")} onPress={share} icon="send" variant="quiet" />
      </View>
    </View>
  );
}

// The only stamp in the app: a double rule around the number the government portal itself issued.
export function PortalStamp({ ticket }: { ticket: string }) {
  const { t } = useTranslation();
  const text = useTextStyle();
  return (
    <View style={styles.stampOuter} accessible accessibilityLabel={`${t("ticket.portalTicket")} ${ticket}`}>
      <View style={styles.stampInner}>
        <Text style={text("label", tokens.success)}>{t("ticket.portalTicket")}</Text>
        <Text style={[text("h2", tokens.ink), styles.stampNo]} selectable>{ticket}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing[2] },
  chip: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: 32, paddingHorizontal: spacing[3], paddingVertical: spacing[1], borderRadius: radii.field, backgroundColor: tokens.sunk, borderWidth: 1, borderColor: tokens.rule },
  ref: { letterSpacing: 0.5 },
  stampOuter: { alignSelf: "flex-start", maxWidth: "100%", borderWidth: 2, borderColor: tokens.success, borderRadius: radii.field, padding: 3, backgroundColor: tokens.surface },
  stampInner: { borderWidth: 1, borderColor: tokens.success, borderRadius: 4, paddingHorizontal: spacing[4], paddingVertical: spacing[2], gap: spacing[1] },
  stampNo: { letterSpacing: 1 },
});
