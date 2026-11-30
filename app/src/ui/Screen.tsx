import { useEffect, type ReactNode } from "react";
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLUMN_MAX_WIDTH, gutter, spacing, tokens } from "../theme";

export type ScreenProps = {
  children: ReactNode;
  /** Scroll the content (default). Turn off for screens that manage their own list or map. */
  scroll?: boolean;
  /** Pinned below the content, e.g. <StickyActions>. It takes over the bottom safe area. */
  footer?: ReactNode;
  /** Browser tab title for this route (web only). */
  title?: string;
  /** Set false where a navigator already pads that edge (e.g. under a tab bar). */
  safeTop?: boolean;
  safeBottom?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
};

/** Paper background, safe areas, and one centred column no wider than 560px, so web desktop and phones share a layout. */
export function Screen({ children, scroll = true, footer, title, safeTop = true, safeBottom = true, contentStyle }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const pad = gutter(width);
  useEffect(() => { if (Platform.OS === "web" && title) globalThis.document.title = title; }, [title]);
  const inner: StyleProp<ViewStyle> = [styles.column, { paddingHorizontal: pad, paddingTop: (safeTop ? insets.top : 0) + spacing[4], paddingBottom: footer || !safeBottom ? spacing[4] : insets.bottom + spacing[4] }, contentStyle];
  return (
    <View style={styles.root}>
      {scroll ? (
        <ScrollView style={styles.flex} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={inner}>{children}</View>
        </ScrollView>
      ) : <View style={[styles.flex, styles.scrollContent]}><View style={[inner, styles.flex]}>{children}</View></View>}
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tokens.paper },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, alignItems: "center" },
  column: { width: "100%", maxWidth: COLUMN_MAX_WIDTH, gap: spacing[4] },
});
