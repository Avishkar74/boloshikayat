import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { radii, spacing, tokens } from "../theme";
import { useFocusRing } from "./focus";
import { useIsRtl } from "./rtl";
import { TONES, type ToneName } from "./tones";

type Common = { children: ReactNode; /** A 4px bar on the reading-start edge in the tone colour; always paired with a StatusPill, never alone. */ accent?: ToneName; style?: StyleProp<ViewStyle> };
export type CardProps = Common & { onPress?: undefined; accessibilityLabel?: undefined } | Common & { onPress: () => void; /** Required when the card is pressable. */ accessibilityLabel: string };

/** White surface on paper. Pressable when given onPress (then it is one button with a label and a focus ring). */
export function Card(props: CardProps) {
  const { children, accent, style } = props;
  const { handlers, ring } = useFocusRing();
  const rtl = useIsRtl();
  const bar = accent && (rtl ? { borderRightWidth: 4, borderRightColor: TONES[accent].edge } : { borderLeftWidth: 4, borderLeftColor: TONES[accent].edge });
  const base = [styles.card, bar, style];
  if (!props.onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable {...handlers} onPress={props.onPress} accessibilityRole="button" accessibilityLabel={props.accessibilityLabel}
      style={({ pressed }) => [base, pressed && { backgroundColor: tokens.sunk }, ring]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: tokens.surface, borderRadius: radii.card, borderWidth: 1, borderColor: tokens.rule, padding: spacing[4], gap: spacing[2] },
});
