import { Platform } from "react-native";
import { tokens } from "../theme";
import { FONT_STACK, fontFaceCss, scriptsForLanguage } from "./fontCss";

const STYLE_ID = "bolo-fonts";
// The tab bar items are plain links drawn by the navigator; give them the same two-tone ring as the kit, inside their box so nothing clips it.
const LINK_FOCUS = `a[role="tab"]:focus-visible,a[href]:focus-visible{outline:none;box-shadow:inset 0 0 0 2px ${tokens.focusInner},inset 0 0 0 4px ${tokens.focusOuter}}`;

/** Web only: sets the font stack and the @font-face rules for the scripts of `lang` (see fontCss.ts). Safe to call on every language change. */
export function installWebFonts(lang: string): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = STYLE_ID;
    document.head.appendChild(el);
  }
  el.textContent = `${fontFaceCss(scriptsForLanguage(lang))}\nhtml,body,#root,input,textarea,select,button{font-family:${FONT_STACK}}\n${LINK_FOCUS}`;
}
