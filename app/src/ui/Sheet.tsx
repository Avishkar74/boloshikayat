import type { ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLUMN_MAX_WIDTH, fonts, hit, radii, spacing, tokens } from "../theme";
import { useFocusRing } from "./focus";
import { Icon } from "./Icon";
import { useReducedMotion } from "./useReducedMotion";

/** Bottom sheet (16px top radius, 560px wide at most). Closes on the backdrop, the close button, Escape and Android Back. */
export function Sheet({ visible, onClose, title, closeLabel, children }: { visible: boolean; onClose: () => void; title: string; /** Translated "Close". */ closeLabel: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const close = useFocusRing();
  return (
    <Modal visible={visible} transparent animationType={reduced ? "none" : "fade"} onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" />
        <View role="dialog" aria-modal accessibilityViewIsModal accessibilityLabel={title} style={[styles.sheet, { paddingBottom: insets.bottom + spacing[4] }]}>
          <View style={styles.header}>
            <Text role="heading" aria-level={2} style={[fonts.h2, styles.title]}>{title}</Text>
            <Pressable {...close.handlers} onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel} style={[styles.close, close.ring]}>
              <Icon name="close" size={20} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: "rgba(27,35,33,0.5)" },
  sheet: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, maxHeight: "85%", backgroundColor: tokens.paper, borderTopStartRadius: radii.sheet, borderTopEndRadius: radii.sheet, paddingTop: spacing[2], paddingHorizontal: spacing[4] },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing[2] },
  title: { flex: 1, color: tokens.ink },
  close: { width: hit.floor, height: hit.floor, alignItems: "center", justifyContent: "center", borderRadius: radii.field },
  content: { gap: spacing[3], paddingBottom: spacing[2] },
});
