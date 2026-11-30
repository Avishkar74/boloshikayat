import { useCallback, useState } from "react";
import { Platform, type NativeSyntheticEvent, type TargetedEvent, type ViewStyle } from "react-native";
import { tokens } from "../theme";

/** Two-tone focus ring: white inner, ink outer, so it is visible on teal, paper and white alike (3:1 against both). */
export const FOCUS_RING: ViewStyle = { boxShadow: `0 0 0 2px ${tokens.focusInner}, 0 0 0 4px ${tokens.focusOuter}` };

/**
 * Keyboard-focus ring. On the web it only shows for keyboard focus (:focus-visible), not for a mouse click.
 * Spread `handlers` on the Pressable or TextInput and add `ring` to its style.
 */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback((e: NativeSyntheticEvent<TargetedEvent>) => {
    if (Platform.OS !== "web") return setFocused(true);
    const el = e?.target as unknown as { matches?: (q: string) => boolean } | undefined;
    let visible = true;
    try { visible = el?.matches?.(":focus-visible") ?? true; } catch { visible = true; }
    setFocused(visible);
  }, []);
  const onBlur = useCallback(() => setFocused(false), []);
  return { focused, handlers: { onFocus, onBlur }, ring: focused ? FOCUS_RING : undefined };
}
