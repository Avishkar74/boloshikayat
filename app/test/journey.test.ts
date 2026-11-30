import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COMPLAINT_SECTIONS, FILING_PHASES, PHASES, RAIL_STEPS, STATES } from "@bolo/shared";
import { BUILD_FILING_MODE, filingModeOf } from "../src/lib/filingMode.ts";
import { ANSWER_WINDOW_MS, COUNTDOWN_LAST_SECONDS, requestWindow, secondsSince } from "../src/lib/requestWindow.ts";
import { tokens } from "../src/theme.ts";

const en = JSON.parse(readFileSync(new URL("../src/i18n/en.json", import.meta.url), "utf8")) as Record<string, unknown>;
const at = (path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], en);

test("every dynamic key the filing screens build exists in English (and so, by the parity test, in every language)", () => {
  const keys: string[] = [];
  for (const p of FILING_PHASES) keys.push(`status.${p}`, `list.line.${p}`);
  // the hand-off phase has no progress block: the hand-off card says it
  for (const p of FILING_PHASES.filter((x) => x !== "handoff")) keys.push(`progress.phase.${p}.title`);
  for (const p of FILING_PHASES.filter((x) => PHASES[x].next)) keys.push(`progress.phase.${p}.next`);
  for (const p of FILING_PHASES.filter((x) => PHASES[x].eta)) keys.push(`progress.phase.${p}.eta`);
  for (const s of RAIL_STEPS) keys.push(`progress.rail.${s}`);
  for (const g of ["pending", "none", "practice", "maybe", "yes", "testMode"]) keys.push(`progress.gov.${g}`);
  for (const s of COMPLAINT_SECTIONS) keys.push(`list.section.${s}`);
  for (const s of STATES) keys.push(`state.${s}`);
  for (const g of ["you", "problem", "portal"]) keys.push(`approval.group.${g}`);
  for (const r of ["gap", "area", "category"]) keys.push(`plan.reason.${r}`);
  const missing = keys.filter((k) => typeof at(k) !== "string");
  assert.deepEqual(missing, []);
});

test("a test run is never called filed, and never says it was sent", () => {
  assert.match(String(at("state.dryRunDone")), /not sent/i);
  assert.match(String(at("status.practice_done")), /not sent/i);
  assert.doesNotMatch(String(at("status.practice_done")), /\bfiled\b/i);
  assert.doesNotMatch(String(at("list.line.practice_done")), /\bfiled\b/i);
  assert.doesNotMatch(String(at("progress.gov.practice")), /\bfiled\b/i);
});

test("filing mode: the approval says it, then the code request, then only the build setting before approval", () => {
  assert.equal(filingModeOf({ previewMode: "live", fields: ["otp_practice"] }), "live");
  assert.equal(filingModeOf({ previewMode: "rehearsal" }, "live"), "rehearsal");
  assert.equal(filingModeOf({ fields: ["otp_practice"] }, "live"), "rehearsal");
  assert.equal(filingModeOf({ fields: ["otp"] }, "rehearsal"), "live");
  assert.equal(filingModeOf({ fields: ["gender"] }, "rehearsal"), "rehearsal");
  assert.equal(filingModeOf({}, null), null); // after the approval nothing on the screen knows: say nothing
  assert.equal(BUILD_FILING_MODE, "rehearsal"); // the default is the safe, honest one
});

test("request window: open, then a countdown only in the last seconds, then possibly closed", () => {
  const created = "2026-11-30T10:00:00.000Z";
  const t0 = Date.parse(created);
  assert.equal(requestWindow(created, t0).kind, "open");
  assert.equal(requestWindow(created, t0 + ANSWER_WINDOW_MS - (COUNTDOWN_LAST_SECONDS + 1) * 1000).kind, "open");
  const closing = requestWindow(created, t0 + ANSWER_WINDOW_MS - 3500);
  assert.equal(closing.kind, "closing");
  assert.equal(closing.kind === "closing" ? closing.secondsLeft : -1, 4);
  assert.equal(requestWindow(created, t0 + ANSWER_WINDOW_MS).kind, "expired");
  assert.equal(requestWindow("not a date", t0).kind, "open"); // a bad timestamp never claims it closed
});

test("seconds since a request opened never go negative", () => {
  assert.equal(secondsSince("2026-11-30T10:00:00.000Z", Date.parse("2026-11-30T10:01:05.900Z")), 65);
  assert.equal(secondsSince("2026-11-30T10:00:00.000Z", Date.parse("2026-11-30T09:59:00.000Z")), 0);
  assert.equal(secondsSince("nope", 5), 0);
});

// contrast of the combinations only this batch draws
function lum(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
test("contrast of the status rows, stamp and rail", () => {
  assert.ok(ratio(tokens.ink, tokens.successSoft) >= 7, "ink on the green reached-the-government row");
  assert.ok(ratio(tokens.success, tokens.surface) >= 4.5, "portal ticket stamp label");
  assert.ok(ratio(tokens.muted, tokens.surface) >= 4.5, "rail steps not reached yet");
  assert.ok(ratio(tokens.primary, tokens.surface) >= 4.5, "current rail step number");
  assert.ok(ratio(tokens.edge, tokens.surface) >= 3, "rail marker outline");
  assert.ok(ratio(tokens.onPrimary, tokens.primary) >= 4.5, "tick on a finished rail step");
});
