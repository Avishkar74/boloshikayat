import type { ReactNode } from "react";
import { Text, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { fonts, lineHeightFor, tokens, type FontToken } from "../theme";

/** A Text style for a type token in the current language (Indic and Arabic scripts get taller lines), in ink unless told otherwise. */
export function useTextStyle(): (token: FontToken, color?: string) => TextStyle {
  const { i18n } = useTranslation();
  return (token, color = tokens.ink) => ({ ...fonts[token], lineHeight: lineHeightFor(token, i18n.language), color });
}

/** A real heading (h1 to h3 on the web, header role on Android). Only the level is chosen here; size follows it. */
export function Heading({ level = 2, children, color }: { level?: 1 | 2 | 3; children: ReactNode; color?: string }) {
  const text = useTextStyle();
  return <Text role="heading" aria-level={level} accessibilityRole="header" style={text(level === 1 ? "h1" : level === 2 ? "h2" : "label", color)}>{children}</Text>;
}
