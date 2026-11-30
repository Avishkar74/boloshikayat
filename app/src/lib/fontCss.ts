// Web fonts without downloads. Each script gets its own @font-face rule whose unicode-range limits it to that
// script, and whose sources are the best fonts already installed on the device (Noto where it exists, the
// Windows and Apple UI fonts otherwise). The browser only touches a rule when a character in its range is drawn,
// and a rule is only emitted for the scripts the current language needs, so a page pays for nothing it does not show.
// No font file is fetched: that keeps the export small on 2G/3G, which matters more here than one identical typeface.

export type Script = "latin" | "devanagari" | "bengali" | "gurmukhi" | "gujarati" | "odia" | "tamil" | "telugu" | "kannada" | "malayalam" | "arabic" | "olchiki" | "meetei";

type Face = { range: string; local: readonly string[] };
export const SCRIPT_FACES: Record<Script, Face> = {
  latin: { range: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122", local: ["Noto Sans", "Segoe UI", "Roboto"] },
  devanagari: { range: "U+0900-097F, U+1CD0-1CF9, U+A8E0-A8FF", local: ["Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari", "Mangal"] },
  bengali: { range: "U+0980-09FF", local: ["Noto Sans Bengali", "Nirmala UI", "Kohinoor Bangla", "Vrinda"] },
  gurmukhi: { range: "U+0A00-0A7F", local: ["Noto Sans Gurmukhi", "Nirmala UI", "Gurmukhi MN", "Raavi"] },
  gujarati: { range: "U+0A80-0AFF", local: ["Noto Sans Gujarati", "Nirmala UI", "Kohinoor Gujarati", "Shruti"] },
  odia: { range: "U+0B00-0B7F", local: ["Noto Sans Oriya", "Nirmala UI", "Oriya Sangam MN", "Kalinga"] },
  tamil: { range: "U+0B80-0BFF", local: ["Noto Sans Tamil", "Nirmala UI", "Tamil Sangam MN", "Latha"] },
  telugu: { range: "U+0C00-0C7F", local: ["Noto Sans Telugu", "Nirmala UI", "Kohinoor Telugu", "Gautami"] },
  kannada: { range: "U+0C80-0CFF", local: ["Noto Sans Kannada", "Nirmala UI", "Kannada Sangam MN", "Tunga"] },
  malayalam: { range: "U+0D00-0D7F", local: ["Noto Sans Malayalam", "Nirmala UI", "Malayalam Sangam MN", "Kartika"] },
  arabic: { range: "U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF", local: ["Noto Naskh Arabic", "Noto Sans Arabic", "Segoe UI", "Geeza Pro", "Tahoma"] },
  olchiki: { range: "U+1C50-1C7F", local: ["Noto Sans Ol Chiki", "Nirmala UI"] },
  meetei: { range: "U+AAE0-AAFF, U+ABC0-ABFF", local: ["Noto Sans Meetei Mayek", "Nirmala UI"] },
};

/** Scripts a language is written in (the app's 23 languages). Latin is always included for names, numbers and portal terms. */
const LANGUAGE_SCRIPTS: Record<string, Script> = {
  hi: "devanagari", mr: "devanagari", ne: "devanagari", sa: "devanagari", mai: "devanagari", doi: "devanagari", kok: "devanagari", brx: "devanagari",
  bn: "bengali", as: "bengali", mni: "meetei", pa: "gurmukhi", gu: "gujarati", od: "odia", ta: "tamil", te: "telugu", kn: "kannada", ml: "malayalam",
  ur: "arabic", ks: "arabic", sd: "arabic", sat: "olchiki",
};

export function scriptsForLanguage(lang: string): Script[] {
  const own = LANGUAGE_SCRIPTS[lang.split("-")[0]!];
  return own ? ["latin", own] : ["latin"];
}

export const FONT_FAMILY_NAME = "Bolo Script";
/** System fonts first, then the per-script rules above for any character the system font lacks. */
export const FONT_STACK = `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "${FONT_FAMILY_NAME}", sans-serif`;

export function fontFaceCss(scripts: readonly Script[]): string {
  return scripts.map((s) => {
    const f = SCRIPT_FACES[s];
    const src = f.local.map((n) => `local("${n}")`).join(", ");
    return `@font-face{font-family:"${FONT_FAMILY_NAME}";font-style:normal;font-weight:100 900;font-display:swap;src:${src};unicode-range:${f.range}}`;
  }).join("\n");
}
