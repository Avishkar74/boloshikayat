import type { ReactNode } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { fonts, tokens } from "../theme";

/** A real heading (h1 to h6 on the web, a heading role on Android). One level 1 per screen; the look comes from `token`, not from the level. */
export function Heading({ level = 1, token, children, style }: {
  level?: 1 | 2 | 3; /** Type token; defaults to h1 for level 1 and h2 below. */ token?: "display" | "h1" | "h2" | "label"; children: ReactNode; style?: StyleProp<TextStyle>;
}) {
  const look = token ?? (level === 1 ? "h1" : "h2");
  return <Text role="heading" aria-level={level} style={[fonts[look], { color: tokens.ink }, style]}>{children}</Text>;
}
