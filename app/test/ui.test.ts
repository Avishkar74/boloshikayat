import { test } from "node:test";
import assert from "node:assert/strict";
import { FILING_PHASES, PHASES, STATES as COMPLAINT_STATES_FOR_TEST } from "@bolo/shared";
import { PHASE_PILL, STATE_PILL, pillForPhase, pillForState } from "../src/ui/status.ts";
import { TONES } from "../src/ui/tones.ts";
import { DIRECTIONAL_ICONS, ICON_PATHS } from "../src/ui/iconPaths.ts";
import { resolvePress } from "../src/ui/press.ts";
import { COLUMN_MAX_WIDTH, STICKY_MAX_HEIGHT, fonts, gutter, hit, lineHeightFor, motion, radii, space, spacing, radius, type } from "../src/theme.ts";

test("every filing phase has a pill with a known tone and icon", () => {
  assert.deepEqual(Object.keys(PHASE_PILL).sort(), [...FILING_PHASES].sort());
  for (const p of FILING_PHASES) {
    const look = pillForPhase(p);
    assert.ok(look.tone in TONES, p);
    assert.ok(look.icon in ICON_PATHS, p);
  }
});

test("every complaint state has a pill with a known tone and icon", () => {
  assert.deepEqual(Object.keys(STATE_PILL).sort(), [...COMPLAINT_STATES_FOR_TEST].sort());
  for (const s of COMPLAINT_STATES_FOR_TEST) {
    const look = pillForState(s);
    assert.ok(look.tone in TONES && look.icon in ICON_PATHS, s);
  }
});

test("a rehearsal never looks filed", () => {
  assert.equal(pillForState("filed").tone, "success");
  assert.equal(pillForState("filed", true).tone, "test");
  assert.equal(pillForPhase("practice_done").tone, "test");
  assert.notEqual(pillForPhase("practice_done").icon, pillForPhase("filed").icon);
});

test("only a real filing is green, and only a failure is red", () => {
  for (const p of FILING_PHASES) {
    assert.equal(pillForPhase(p).tone === "success", p === "filed", p);
    assert.equal(pillForPhase(p).tone === "danger", p === "failed", p);
  }
});

test("phases where the user must act wear the your-turn look", () => {
  for (const p of FILING_PHASES) if (PHASES[p].actor === "you" && p !== "ready") assert.equal(pillForPhase(p).tone, "needsYou", p);
});

test("a status is never told apart by colour alone: tones with the same fill differ by icon or outline", () => {
  const sig = (tn: string) => { const x = TONES[tn as keyof typeof TONES]; return `${x.bg}|${x.dashed ? "dashed" : "solid"}`; };
  const seen = new Map<string, string>();
  for (const tn of Object.keys(TONES)) { assert.equal(seen.has(sig(tn)), false, tn); seen.set(sig(tn), tn); }
});

test("the icon set has the 16 required names, each with path data, and directional ones exist", () => {
  const want = ["mic", "send", "check", "alert", "clock", "info", "close", "chevron", "map-pin", "camera", "globe", "lock", "user", "phone", "file", "refresh"];
  assert.deepEqual(Object.keys(ICON_PATHS).sort(), [...want].sort());
  for (const d of Object.values(ICON_PATHS)) assert.ok(d.length > 0 && d.every((p) => p.startsWith("M")));
  for (const n of DIRECTIONAL_ICONS) assert.ok(n in ICON_PATHS);
});

test("press resolution: a not-ready button explains instead of acting", () => {
  assert.equal(resolvePress({}), "run");
  assert.equal(resolvePress({ disabled: true, reason: "Add a photo first" }), "explain");
  assert.equal(resolvePress({ disabled: true }), "ignore");
  assert.equal(resolvePress({ disabled: true, reason: "" }), "ignore");
  assert.equal(resolvePress({ loading: true }), "ignore");
  assert.equal(resolvePress({ loading: true, disabled: true, reason: "x" }), "ignore");
});

test("layout constants follow the design system", () => {
  assert.equal(COLUMN_MAX_WIDTH, 560);
  assert.equal(STICKY_MAX_HEIGHT, 112);
  assert.deepEqual([hit.visual, hit.floor], [48, 44]);
  assert.deepEqual([radii.field, radii.card, radii.sheet], [8, 12, 16]);
  assert.ok(Object.values(spacing).every((n) => n % 4 === 0));
  assert.ok(Object.values(motion).every((n) => n <= 200));
  assert.equal(gutter(390), 16);
  assert.equal(gutter(1440), 24);
  // two stacked 48px buttons plus the 8px gap and 4px padding fit the sticky bar exactly
  assert.ok(2 * hit.visual + spacing[2] + 2 * spacing[1] <= STICKY_MAX_HEIGHT);
});

test("type tokens: minimum 14px except tabs, line heights per the scale", () => {
  for (const [k, f] of Object.entries(fonts)) if (k !== "tab") assert.ok(f.fontSize >= 14, k);
  assert.deepEqual([fonts.display.lineHeight, fonts.h1.lineHeight, fonts.h2.lineHeight, fonts.body.lineHeight], [40, 34, 28, 24]);
  assert.equal(lineHeightFor("body", "en"), 24);
  for (const lang of ["hi", "ta", "ur", "sat", "mni"]) assert.equal(lineHeightFor("body", lang), 28);
  assert.equal(lineHeightFor("h1", "hi"), 34);
});

test("legacy names keep working with the new values", () => {
  assert.deepEqual(space, { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 });
  assert.deepEqual(radius, { sm: 8, md: 12, lg: 16, pill: 999 });
  assert.deepEqual(type, { small: 14, body: 16, title: 20, hero: 26 });
});
