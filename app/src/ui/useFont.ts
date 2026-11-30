import type { TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { fonts, lineHeightFor, type FontToken } from "../theme";

/** A type token as a Text style, with the taller line height Indic and Arabic scripts need (no uppercase or letter-spacing on them). */
export function useFont(token: FontToken): TextStyle {
  const { i18n } = useTranslation();
  return { ...fonts[token], lineHeight: lineHeightFor(token, i18n.language) };
}
