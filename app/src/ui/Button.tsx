import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { fonts, hit, radii, spacing, tokens } from "../theme";
import { useFocusRing } from "./focus";
import { Icon, type IconName } from "./Icon";
import { resolvePress } from "./press";
import { BUTTON_DISABLED, BUTTON_LOOK, type ButtonVariant } from "./tones";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** md is 48 high, lg is 56. */
  size?: "md" | "lg";
  icon?: IconName;
  /** A request is running: the label stays, a spinner shows, and further presses are ignored. */
  loading?: boolean;
  /** Not ready yet. The button looks inactive but stays pressable and says why (see disabledReason). */
  disabled?: boolean;
  /** Why it is not ready, in the person's language ("Add a photo first"). Pressing a disabled button shows it under the button. */
  disabledReason?: string;
  /** Called with the reason instead of showing it inline (for a screen-level callout or toast). */
  onPressDisabledReason?: (reason: string) => void;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = "primary", size = "md", icon, loading, disabled, disabledReason, onPressDisabledReason, fullWidth, accessibilityHint, style }: ButtonProps) {
  const [shown, setShown] = useState<string | null>(null);
  const { handlers, ring } = useFocusRing();
  const look = BUTTON_LOOK[variant];
  const inactive = !!disabled && !loading;
  const fg = inactive ? BUTTON_DISABLED.fg : look.fg;

  const press = () => {
    const outcome = resolvePress({ disabled, loading, reason: disabledReason });
    if (outcome === "run") { setShown(null); onPress(); }
    else if (outcome === "explain" && disabledReason) { if (onPressDisabledReason) onPressDisabledReason(disabledReason); else setShown(disabledReason); }
  };

  return (
    <View style={[fullWidth && styles.full, style]}>
      <Pressable {...handlers} onPress={press} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: inactive, busy: !!loading }}
        style={({ pressed }) => [styles.base, { minHeight: size === "lg" ? hit.large : hit.visual, backgroundColor: inactive ? BUTTON_DISABLED.bg : pressed ? look.pressedBg : look.bg,
          borderColor: inactive ? BUTTON_DISABLED.bg : look.border }, ring]}>
        {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Text style={[fonts.label, styles.label, { color: fg }]}>{label}</Text>
      </Pressable>
      {shown ? <Text role="status" accessibilityLiveRegion="polite" style={[fonts.caption, styles.reason]}>{shown}</Text> : null}
    </View>
  );
}

/** A text link with a 44px tap target. */
export function LinkButton({ label, onPress, icon, tone = "primary", accessibilityHint }: { label: string; onPress: () => void; icon?: IconName; tone?: "primary" | "danger" | "muted"; accessibilityHint?: string }) {
  const { handlers, ring } = useFocusRing();
  const color = tone === "danger" ? tokens.danger : tone === "muted" ? tokens.muted : tokens.primary;
  return (
    <Pressable {...handlers} onPress={onPress} accessibilityRole="link" accessibilityLabel={label} accessibilityHint={accessibilityHint}
      style={({ pressed }) => [styles.link, pressed && { backgroundColor: tokens.sunk }, ring]}>
      {icon ? <Icon name={icon} size={18} color={color} /> : null}
      <Text style={[fonts.label, styles.linkText, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  full: { alignSelf: "stretch" },
  base: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing[2], paddingHorizontal: spacing[4], borderRadius: radii.button, borderWidth: 1.5, minWidth: hit.visual },
  label: { textAlign: "center", flexShrink: 1 },
  reason: { color: tokens.ink, marginTop: spacing[1], textAlign: "center" },
  link: { flexDirection: "row", alignItems: "center", gap: spacing[1], minHeight: hit.floor, minWidth: hit.floor, paddingHorizontal: spacing[2], borderRadius: radii.field, alignSelf: "flex-start", justifyContent: "center" },
  linkText: { textDecorationLine: "underline" },
});
