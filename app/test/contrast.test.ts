import { test } from "node:test";
import assert from "node:assert/strict";
import { tokens, colors } from "../src/theme.ts";
import { BUTTON_DISABLED, BUTTON_LOOK, TONES } from "../src/ui/tones.ts";

// WCAG 2.x relative luminance and contrast ratio.
function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
export function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

type Pair = [name: string, fg: string, bg: string, min: number];
const t = tokens;
const TEXT = 4.5;
const STRONG = 7; // primary text
const NON_TEXT = 3; // borders, icons, focus ring

const pairs: Pair[] = [
  // primary text
  ["ink on paper", t.ink, t.paper, STRONG],
  ["ink on surface", t.ink, t.surface, STRONG],
  ["ink on sunk", t.ink, t.sunk, STRONG],
  ["ink on haldi (your-turn fill)", t.ink, t.haldi, STRONG],
  ["ink on amberSoft", t.ink, t.amberSoft, STRONG],
  ["ink on dangerSoft", t.ink, t.dangerSoft, STRONG],
  ["ink on primarySoft", t.ink, t.primarySoft, STRONG],
  ["onPrimary on primary", t.onPrimary, t.primary, STRONG],
  ["onPrimary on primaryPressed", t.onPrimary, t.primaryPressed, STRONG],
  ["primary link on paper", t.primary, t.paper, STRONG],
  ["primary on surface", t.primary, t.surface, STRONG],
  // secondary text
  ["muted on paper", t.muted, t.paper, TEXT],
  ["muted on surface (placeholder)", t.muted, t.surface, TEXT],
  ["muted on sunk", t.muted, t.sunk, TEXT],
  ["muted on sunkDisabled", t.muted, t.sunkDisabled, TEXT],
  ["disabledText on sunkDisabled", t.disabledText, t.sunkDisabled, TEXT],
  ["amberText on amberSoft", t.amberText, t.amberSoft, TEXT],
  ["amberText on surface", t.amberText, t.surface, TEXT],
  ["danger on surface", t.danger, t.surface, TEXT],
  ["danger on paper", t.danger, t.paper, TEXT],
  ["danger on dangerSoft", t.danger, t.dangerSoft, TEXT],
  ["success on successSoft", t.success, t.successSoft, TEXT],
  ["success on surface", t.success, t.surface, TEXT],
  ["progress on progressSoft", t.progress, t.progressSoft, TEXT],
  ["progress on surface", t.progress, t.surface, TEXT],
  ["primary on primarySoft", t.primary, t.primarySoft, TEXT],
  ["primary on primarySoft pressed (secondary button)", t.primary, t.primarySoft, TEXT],
  ["danger on dangerSoft pressed (danger button)", t.danger, t.dangerSoft, TEXT],
  ["primary on sunk pressed (quiet button)", t.primary, t.sunk, TEXT],
  // borders and non-text
  ["edge on surface (field border)", t.edge, t.surface, NON_TEXT],
  ["edge on paper (field border)", t.edge, t.paper, NON_TEXT],
  ["primary border (focused field) on surface", t.primary, t.surface, NON_TEXT],
  ["danger border (error field) on surface", t.danger, t.surface, NON_TEXT],
  ["amberEdge on paper", t.amberEdge, t.paper, NON_TEXT],
  ["amberEdge on surface", t.amberEdge, t.surface, NON_TEXT],
  ["amberText icon on amberSoft", t.amberText, t.amberSoft, NON_TEXT],
  ["haldi fill against paper (needs-you pill without border)", t.haldi, t.paper, 1], // identified by icon, word and amberEdge outline, not by the fill
  ["focus outer ring on paper", t.focusOuter, t.paper, NON_TEXT],
  ["focus outer ring on surface", t.focusOuter, t.surface, NON_TEXT],
  ["focus outer ring on primary button", t.focusOuter, t.primary, 1], // the white inner ring carries it there, below
  ["focus inner ring on primary button", t.focusInner, t.primary, NON_TEXT],
  ["focus inner ring on primaryPressed", t.focusInner, t.primaryPressed, NON_TEXT],
  // batch A: chat, mic, location chip, recording bar, language list, landing
  ["onPrimary on primary (user bubble)", t.onPrimary, t.primary, STRONG],
  ["muted sender label on paper", t.muted, t.paper, TEXT],
  ["stop square (onPrimary) on danger mic", t.onPrimary, t.danger, NON_TEXT],
  ["mic icon (disabledText) on sunkDisabled", t.disabledText, t.sunkDisabled, NON_TEXT],
  ["success disc icon on surface", t.success, t.surface, NON_TEXT],
  ["primary icon on surface (location chip)", t.primary, t.surface, NON_TEXT],
  ["progress icon on surface (locating)", t.progress, t.surface, NON_TEXT],
  ["danger recording bar fill on sunk", t.danger, t.sunk, NON_TEXT],
  ["primary recording bar fill on sunk", t.primary, t.sunk, NON_TEXT],
  ["ink on primarySoft (selected language)", t.ink, t.primarySoft, STRONG],
  ["muted on primarySoft (selected language, English name)", t.muted, t.primarySoft, TEXT],
  ["primary on primarySoft (landing kicker)", t.primary, t.primarySoft, TEXT],
  ["muted on surface (landing bands)", t.muted, t.surface, TEXT],
  ["ink disc with onPrimary icon (photo remove)", t.onPrimary, t.ink, NON_TEXT],
];

// Every tone the kit draws: text, icon and outline, on its own fill and on the page.
for (const [name, tone] of Object.entries(TONES)) {
  pairs.push([`tone ${name}: text on fill`, tone.fg, tone.bg, TEXT]);
  pairs.push([`tone ${name}: icon on fill`, tone.icon, tone.bg, NON_TEXT]);
  pairs.push([`tone ${name}: outline on paper`, tone.edge, t.paper, NON_TEXT]);
  pairs.push([`tone ${name}: outline on surface`, tone.edge, t.surface, NON_TEXT]);
}
for (const [name, b] of Object.entries(BUTTON_LOOK)) {
  const page = b.bg === "transparent" ? t.paper : b.bg;
  pairs.push([`button ${name}: label on fill`, b.fg, page, TEXT]);
  pairs.push([`button ${name}: label on pressed fill`, b.fg, b.pressedBg, TEXT]);
  if (b.border !== "transparent") pairs.push([`button ${name}: border on paper`, b.border, t.paper, NON_TEXT]);
}
pairs.push(["button disabled: label on fill", BUTTON_DISABLED.fg, BUTTON_DISABLED.bg, TEXT]);
// Legacy aliases still render legibly until their screens are migrated.
pairs.push(["alias text on bg", colors.text, colors.bg, STRONG], ["alias muted on bg", colors.muted, colors.bg, TEXT],
  ["alias onPrimary on primary", colors.onPrimary, colors.primary, STRONG], ["alias onSecondary on secondary", colors.onSecondary, colors.secondary, STRONG],
  ["alias onSuccess on successBg", colors.onSuccess, colors.successBg, TEXT], ["alias danger on surface", colors.danger, colors.surface, TEXT]);

test("every text, border and non-text colour pair meets its contrast minimum", () => {
  const failures = pairs.map(([n, fg, bg, min]) => ({ n, fg, bg, min, r: ratio(fg, bg) })).filter((p) => p.r < p.min);
  assert.deepEqual(failures.map((f) => `${f.n}: ${f.fg} on ${f.bg} = ${f.r.toFixed(2)} (need ${f.min})`), []);
});

test("the contrast helper matches known values", () => {
  assert.ok(Math.abs(ratio("#000000", "#FFFFFF") - 21) < 0.01);
  assert.ok(Math.abs(ratio("#777777", "#FFFFFF") - 4.48) < 0.02);
});

test("haldi (turmeric) is only ever a fill behind ink text", () => {
  // The design rule: it fails as text or border on white, so no tone may use it for fg, icon or edge.
  assert.ok(ratio(t.haldi, t.surface) < NON_TEXT);
  for (const tone of Object.values(TONES)) for (const c of [tone.fg, tone.icon, tone.edge]) assert.notEqual(c, t.haldi);
});

test("the old saffron colour is gone from the legacy aliases", () => {
  assert.equal(colors.secondary, t.haldi);
  assert.notEqual(colors.primary.toLowerCase(), "#176b5b");
  assert.equal(colors.primary, "#0F5C58");
});
