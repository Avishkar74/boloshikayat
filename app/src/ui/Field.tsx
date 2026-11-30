import { useState } from "react";
import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { fonts, hit, radii, spacing, tokens } from "../theme";
import { FOCUS_RING } from "./focus";
import { Icon } from "./Icon";

export type FieldProps = Pick<TextInputProps, "value" | "onChangeText" | "placeholder" | "keyboardType" | "inputMode" | "secureTextEntry" | "autoComplete" | "autoCapitalize" | "autoCorrect" | "maxLength" | "multiline" | "editable" | "returnKeyType" | "onSubmitEditing" | "textContentType"> & {
  label: string;
  /** Help shown under the label, before anything goes wrong. */
  hint?: string;
  /** What is wrong and how to fix it. Replaces the hint; announced to screen readers. */
  error?: string;
  /** Visible lines for a multiline field. */
  numberOfLines?: number;
};

/** Label above, hint, input with a 3:1 border, error with icon. The label is always visible (a placeholder is not a label). */
export function Field({ label, hint, error, multiline, numberOfLines = 4, ...input }: FieldProps) {
  const [focused, setFocused] = useState(false);
  const help = error ?? hint;
  return (
    <View style={styles.wrap}>
      <Text style={[fonts.label, styles.label]}>{label}</Text>
      <TextInput {...input} multiline={multiline} accessibilityLabel={label} accessibilityHint={help} aria-invalid={!!error}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} placeholderTextColor={tokens.muted}
        style={[fonts.body, styles.input, multiline && { minHeight: numberOfLines * 24 + 24, textAlignVertical: "top" },
          { borderColor: error ? tokens.danger : focused ? tokens.primary : tokens.edge, borderWidth: error || focused ? 2 : 1.5 }, focused && FOCUS_RING]} />
      {error ? (
        <View role="alert" style={styles.errorRow}>
          <Icon name="alert" size={16} color={tokens.danger} />
          <Text style={[fonts.caption, styles.error]}>{error}</Text>
        </View>
      ) : hint ? <Text style={[fonts.caption, styles.hint]}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing[1] },
  label: { color: tokens.ink },
  input: { minHeight: hit.visual, paddingHorizontal: spacing[3], paddingVertical: spacing[2], backgroundColor: tokens.surface, color: tokens.ink, borderRadius: radii.field },
  hint: { color: tokens.muted },
  errorRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing[1] },
  error: { color: tokens.danger, flexShrink: 1 },
});
