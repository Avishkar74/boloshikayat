import { I18nManager, Platform } from "react-native";
import { useTranslation } from "react-i18next";

/**
 * True when the layout runs right-to-left. react-native-web resolves start/end styles from its own I18nManager, which the app
 * never flips (it sets <html dir> instead), so anything edge-specific reads this and picks the physical side itself.
 * Re-renders on language change.
 */
export function useIsRtl(): boolean {
  useTranslation();
  return Platform.OS === "web" ? globalThis.document?.documentElement?.dir === "rtl" : I18nManager.isRTL;
}
