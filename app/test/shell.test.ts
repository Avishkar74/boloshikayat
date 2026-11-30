import { test } from "node:test";
import assert from "node:assert/strict";
import { pageTitle, routeTitleKey } from "../src/lib/pageTitle.ts";
import { fontFaceCss, scriptsForLanguage, SCRIPT_FACES } from "../src/lib/fontCss.ts";
import { pickAttention, waitingComplaintIds } from "../src/lib/attention.ts";
import { canRetry, classifySendFailure, failureKey } from "../src/lib/reportErrors.ts";
import { nudge } from "../src/lib/geoNudge.ts";
import { moveIndex } from "../src/lib/roving.ts";
import { recordingView } from "../src/lib/recordingUi.ts";
import { isTestMode } from "../src/lib/filingMode.ts";
import { confirmAction, currentConfirm, notify, currentNotice, dismissNotice, settleConfirm } from "../src/lib/dialog.ts";
import { searchLanguages } from "../src/lib/languageSearch.ts";
import { LANGUAGES } from "@bolo/shared";

test("every route has a title key; unknown routes get the not-found title; trailing slashes do not matter", () => {
  assert.equal(routeTitleKey("/"), "shell.title.landing");
  assert.equal(routeTitleKey("/report"), "tabs.report");
  assert.equal(routeTitleKey("/complaints/"), "tabs.complaints");
  assert.equal(routeTitleKey("/complaint/abc"), "shell.title.complaint");
  assert.equal(routeTitleKey("/admin"), null);
  assert.equal(routeTitleKey("/nope"), "shell.notFound.title");
  assert.equal(pageTitle("Report", "Bolo Shikayat"), "Report · Bolo Shikayat");
  assert.equal(pageTitle(null, "Bolo Shikayat"), "Bolo Shikayat");
});

test("font rules are emitted only for the scripts a language needs, with unicode-range and swap", () => {
  assert.deepEqual(scriptsForLanguage("en"), ["latin"]);
  assert.deepEqual(scriptsForLanguage("hi"), ["latin", "devanagari"]);
  assert.deepEqual(scriptsForLanguage("ur"), ["latin", "arabic"]);
  assert.deepEqual(scriptsForLanguage("sat"), ["latin", "olchiki"]);
  const css = fontFaceCss(scriptsForLanguage("ta"));
  assert.equal((css.match(/@font-face/g) ?? []).length, 2);
  assert.ok(css.includes("U+0B80-0BFF") && css.includes("font-display:swap") && !css.includes("url("));
  assert.ok(!css.includes("Devanagari"));
  for (const f of Object.values(SCRIPT_FACES)) assert.ok(f.local.length > 0);
});

test("one attention message: offline beats needs-you beats test mode", () => {
  assert.equal(pickAttention({ offline: true, needsYou: 2, testMode: true }), "offline");
  assert.equal(pickAttention({ offline: false, needsYou: 2, testMode: true }), "needsYou");
  assert.equal(pickAttention({ offline: false, needsYou: 0, testMode: true }), "testMode");
  assert.equal(pickAttention({ offline: false, needsYou: 0, testMode: false }), null);
  assert.deepEqual(waitingComplaintIds([{ complaint_id: "a" }, { complaint_id: "b" }, { complaint_id: "a" }]), ["a", "b"]);
});

test("the site is in test mode unless the build says live", () => {
  assert.equal(isTestMode(undefined), true);
  assert.equal(isTestMode("rehearsal"), true);
  assert.equal(isTestMode("live"), false);
});

test("send failures are told apart, and only some can be retried", () => {
  const converse = (status: number, code?: string) => Object.assign(new Error("x"), { name: "ConverseError", status, code });
  assert.equal(classifySendFailure(converse(503, "provider_busy")), "busy");
  assert.equal(classifySendFailure(converse(429)), "limit");
  assert.equal(classifySendFailure(converse(403, "onboarding_required")), "onboarding");
  assert.equal(classifySendFailure(new TypeError("Failed to fetch")), "offline");
  assert.equal(classifySendFailure(Object.assign(new Error("x"), { name: "FunctionsFetchError" })), "offline");
  assert.equal(classifySendFailure(new Error("boom"), false), "offline");
  assert.equal(classifySendFailure(new Error("boom")), "other");
  assert.equal(canRetry("busy"), true);
  assert.equal(canRetry("limit"), false);
  assert.equal(failureKey("offline"), "errors.offline");
});

test("nudging the pin moves it about ten metres in the named direction", () => {
  const n = nudge(12.9784, 77.6408, "north");
  assert.ok(n.lat > 12.9784 && Math.abs((n.lat - 12.9784) * 111320 - 10) < 0.01 && n.lng === 77.6408);
  const e = nudge(12.9784, 77.6408, "east");
  assert.ok(e.lng > 77.6408 && e.lat === 12.9784);
  assert.ok(nudge(0, 0, "south").lat < 0 && nudge(0, 0, "west").lng < 0);
});

test("arrow keys move one step and stop at the ends", () => {
  assert.equal(moveIndex(0, "ArrowDown", 3), 1);
  assert.equal(moveIndex(2, "ArrowDown", 3), 2);
  assert.equal(moveIndex(0, "ArrowUp", 3), 0);
  assert.equal(moveIndex(1, "End", 5), 4);
  assert.equal(moveIndex(3, "Home", 5), 0);
  assert.equal(moveIndex(0, "x", 3), 0);
  assert.equal(moveIndex(0, "ArrowDown", 0), -1);
});

test("the recording bar shows a countdown only in the last five seconds", () => {
  assert.equal(recordingView(0, 28_000).secondsLeft, null);
  assert.equal(recordingView(22_900, 28_000).secondsLeft, null);
  assert.equal(recordingView(23_000, 28_000).secondsLeft, 5);
  assert.equal(recordingView(27_500, 28_000).secondsLeft, 1);
  assert.equal(recordingView(30_000, 28_000).used, 1);
  assert.equal(recordingView(14_000, 28_000).used, 0.5);
});

test("language search matches either name or the code and keeps all 23 when empty", () => {
  assert.equal(searchLanguages("").length, LANGUAGES.length);
  assert.deepEqual(searchLanguages("tamil"), ["ta"]);
  assert.ok(searchLanguages("हिन्दी").includes("hi"));
  assert.ok(searchLanguages("ur").includes("ur"));
  assert.deepEqual(searchLanguages("zzzz"), []);
});

test("in-app dialogs replace the browser ones: a confirmation resolves once, a newer one cancels the older", async () => {
  const first = confirmAction({ title: "a", body: "b", confirm: "c", cancel: "d" });
  const second = confirmAction({ title: "a2", body: "b", confirm: "c", cancel: "d" });
  assert.equal(await first, false);
  assert.equal(currentConfirm()?.options.title, "a2");
  settleConfirm(true);
  assert.equal(await second, true);
  assert.equal(currentConfirm(), null);
  notify("oops");
  assert.deepEqual([currentNotice()?.message, currentNotice()?.tone], ["oops", "danger"]);
  dismissNotice();
  assert.equal(currentNotice(), null);
});
