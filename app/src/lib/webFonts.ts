import { Platform } from "react-native";
import { FONT_STACK, fontFaceCss, scriptsForLanguage } from "./fontCss";

const STYLE_ID = "bolo-fonts";

/** Web only: sets the font stack and the @font-face rules for the scripts of `lang` (see fontCss.ts). Safe to call on every language change. */
export function installWebFonts(lang: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = `${fontFaceCss(scriptsForLanguage(lang))}\nhtml,body,#root,input,textarea,select,button{font-family:${FONT_STACK}}`;
}
