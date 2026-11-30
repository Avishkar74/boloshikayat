import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { hit, radii, spacing, tokens } from "../theme";
import { useFocusRing } from "../ui";
import { useTextStyle } from "./typo";

/** A titled block that opens and closes (screenshots, long text, the activity log). Closed by default; the button says which. */
export function Disclosure({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const { handlers, ring } = useFocusRing();
  const text = useTextStyle();
  const { t } = useTranslation();
  return (
    <View style={styles.box}>
      <Pressable {...handlers} onPress={() => setOpen((v) => !v)} accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }}
        aria-expanded={open} style={({ pressed }) => [styles.head, pressed && { backgroundColor: tokens.sunk }, ring]}>
        <Text style={[text("label"), { flex: 1 }]}>{title}</Text>
        <Text style={text("label", tokens.primary)}>{t(open ? "detail.hide" : "detail.show")}</Text>
      </Pressable>
      {open ? <View style={styles.body}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: tokens.surface, borderRadius: radii.card, borderWidth: 1, borderColor: tokens.rule, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: spacing[2], minHeight: hit.visual, paddingHorizontal: spacing[4], paddingVertical: spacing[2] },
  body: { padding: spacing[4], paddingTop: spacing[1], gap: spacing[2] },
});
