import type { ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLUMN_MAX_WIDTH, STICKY_MAX_HEIGHT, gutter, spacing, tokens } from "../theme";
import { useKeyboardOpen } from "./useKeyboardOpen";

/**
 * Pinned action bar for approval and read-back only. Pass it to <Screen footer>. At most two stacked 48px Buttons fit
 * (content is capped at 112px); it hides while the keyboard is open so it never covers the field being typed in.
 */
export function StickyActions({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const keyboardOpen = useKeyboardOpen();
  if (keyboardOpen) return null;
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      <View style={[styles.content, { paddingHorizontal: gutter(width) }]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: tokens.surface, borderTopWidth: 1, borderTopColor: tokens.rule, alignItems: "center" },
  content: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, maxHeight: STICKY_MAX_HEIGHT, overflow: "hidden", paddingVertical: spacing[1], gap: spacing[2] },
});
