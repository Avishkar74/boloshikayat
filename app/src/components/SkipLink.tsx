import { createElement, useEffect } from "react";
import { Platform } from "react-native";
import { useTranslation } from "react-i18next";
import { FOCUS_RING } from "../ui";
import { fonts, hit, radii, spacing, tokens } from "../theme";

export const MAIN_ID = "main-content";
const CSS_ID = "bolo-skip-link";

/** Web only: the first Tab stop, which jumps past the header and tab bar to the page content (WCAG 2.4.1). Hidden until focused. */
export function SkipLink() {
  const { t } = useTranslation();
  useEffect(() => {
    if (document.getElementById(CSS_ID)) return;
    const el = document.createElement("style");
    el.id = CSS_ID;
    el.textContent = `.bolo-skip{position:absolute;inset-inline-start:${spacing[2]}px;top:${spacing[2]}px;z-index:1000;transform:translateY(-200%);` +
      `display:flex;align-items:center;min-height:${hit.visual}px;padding:0 ${spacing[4]}px;border-radius:${radii.button}px;background:${tokens.primary};color:${tokens.onPrimary};` +
      `font-size:${fonts.label.fontSize}px;font-weight:${fonts.label.fontWeight};text-decoration:underline}` +
      `.bolo-skip:focus{transform:none;box-shadow:${FOCUS_RING.boxShadow}}`;
    document.head.appendChild(el);
  }, []);
  if (Platform.OS !== "web") return null;
  return createElement("a", {
    href: `#${MAIN_ID}`, className: "bolo-skip",
    onClick: (e: { preventDefault: () => void }) => { e.preventDefault(); const main = document.getElementById(MAIN_ID); main?.focus(); main?.scrollIntoView?.(); },
  }, t("shell.skip"));
}
