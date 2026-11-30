import type { ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { COLUMN_MAX_WIDTH, gutter } from "../theme";

/** The centred 560px column with the page gutter, for pinned bars (composer, tab strip) that sit outside a Screen's scroll area. */
export function Column({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { width } = useWindowDimensions();
  return <View style={[styles.column, { paddingHorizontal: gutter(width) }, style]}>{children}</View>;
}

const styles = StyleSheet.create({ column: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, alignSelf: "center" } });
