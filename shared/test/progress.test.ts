import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agentPresence, filingPhase, filingPlan, FILING_PHASES, PHASES, PROGRESS_STEPS, stepIndex, type ProgressInput,
} from "../src/index.ts";

const BLR = { lat: 12.9716, lng: 77.5946 };
const PUNE = { lat: 18.5204, lng: 73.8567 };

test("who files: the agent only for a supported category in Bengaluru on iPGRS", () => {
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", ...BLR, category: "pothole" }), { who: "agent", reason: "supported" });
});

test("who files: garbage in Bengaluru is the user's job because the portal has no verified menu for it", () => {
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", ...BLR, category: "garbage" }), { who: "you", reason: "category" });
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", ...BLR, category: "other" }), { who: "you", reason: "category" });
});

test("who files: a pothole elsewhere is the user's job because of the area", () => {
  assert.deepEqual(filingPlan({ channelId: "pune_pmc", ...PUNE, category: "pothole" }), { who: "you", reason: "area" });
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", category: "pothole" }), { who: "you", reason: "area" }); // no coordinates
});

test("who files: no portal means nobody can file yet", () => {
  assert.deepEqual(filingPlan({ channelId: null, category: "pothole" }), { who: "nobody", reason: "no_portal" });
});

const base: ProgressInput = { state: "filing", assisted: true };
const at = (over: Partial<ProgressInput>) => filingPhase({ ...base, ...over });
const job = (status: "queued" | "running" | "waiting", submitStarted = false) => ({ status, submitStarted });

// state -> phase -> (step, actor, government), one row per real combination of complaint and job state
const TABLE: [string, ProgressInput, string, string | null, string, string][] = [
  ["drafted, user files", { state: "drafted", assisted: false }, "handoff", null, "you", "none"],
  ["drafted, agent not started", { state: "drafted", assisted: true }, "ready", null, "you", "pending"],
  ["filing, job queued, agent online", { ...base, job: job("queued"), agent: "online" }, "queued", "queued", "agent", "pending"],
  ["filing, job queued, agent unknown", { ...base, job: job("queued"), agent: "unknown" }, "queued", "queued", "agent", "pending"],
  ["filing, no job row yet", { ...base }, "queued", "queued", "agent", "pending"],
  ["filing, job queued, agent offline", { ...base, job: job("queued"), agent: "offline" }, "offline", "queued", "agent", "pending"],
  ["filing, job running", { ...base, job: job("running"), lastStep: "filling_details" }, "filling", "filling", "agent", "pending"],
  ["needs_you, missing details", { state: "needs_you", assisted: true, needsYouReason: "missing_info", open: [{ field: "gender", kind: "choice" }] }, "details", "filling", "you", "pending"],
  ["needs_you, approval", { state: "needs_you", assisted: true, needsYouReason: "missing_info", open: [{ field: "submit_approval", kind: "choice" }] }, "approval", "approval", "you", "pending"],
  ["filing, approved, waiting for the portal's code", { ...base, job: job("running"), lastStep: "approved" }, "code_wait", "code", "portal", "pending"],
  ["needs_you, code", { state: "needs_you", assisted: true, needsYouReason: "otp", open: [{ field: "otp", kind: "otp" }] }, "code", "code", "you", "pending"],
  ["filing, code given", { ...base, job: job("running"), lastStep: "resumed", lastStepFields: ["otp"] }, "submitting", "submitting", "agent", "maybe"],
  ["filing, submit started", { ...base, job: job("running", true), lastStep: "submitting" }, "submitting", "submitting", "agent", "maybe"],
  ["filed with a ticket", { state: "filed", assisted: true, ticket: "BBMP/123" }, "filed", "done", "portal", "yes"],
  ["filed in rehearsal (no ticket)", { state: "filed", assisted: true }, "practice_done", "done", "agent", "practice"],
  ["failed before submit", { state: "failed", assisted: true, failureReason: "form_changed" }, "failed", null, "agent", "none"],
  ["failed, outcome unknown", { state: "failed", assisted: true, failureReason: "submit_outcome_unknown" }, "unknown", "submitting", "portal", "maybe"],
];
for (const [name, input, phase, step, actor, government] of TABLE) {
  test(`progress: ${name}`, () => {
    const p = filingPhase(input);
    assert.equal(p, phase);
    assert.equal(PHASES[p].step, step);
    assert.equal(PHASES[p].actor, actor);
    assert.equal(PHASES[p].government, government);
  });
}

test("progress: a next line only while Bolo or the portal acts (and on filed / unknown); no time estimate on the user's turn", () => {
  for (const p of FILING_PHASES) {
    if (PHASES[p].actor === "you") { assert.equal(PHASES[p].next, false, p); assert.equal(PHASES[p].eta, false, p); }
  }
  for (const p of ["queued", "offline", "filling", "code_wait", "submitting", "filed", "unknown"] as const) assert.equal(PHASES[p].next, true, p);
  for (const p of ["practice_done", "failed"] as const) assert.equal(PHASES[p].next, false, p);
});

test("progress: details still being asked for after a code request ends is not mistaken for the code", () => {
  assert.equal(at({ state: "needs_you", needsYouReason: "missing_info", open: [{ field: "mobile", kind: "text" }] }), "details");
  // no open rows loaded yet: the reason decides
  assert.equal(at({ state: "needs_you", needsYouReason: "otp", open: [] }), "code");
  assert.equal(at({ state: "needs_you", needsYouReason: "missing_info", open: [] }), "details");
});

test("progress: the government is only 'yes' for a filed complaint with a portal ticket", () => {
  for (const p of FILING_PHASES) if (PHASES[p].government === "yes") assert.equal(p, "filed");
  assert.equal(at({ state: "filed", ticket: "" }), "practice_done");
});

test("progress: nothing is said to have reached the government before Submit starts", () => {
  for (const p of ["handoff", "ready", "queued", "offline", "filling", "details", "approval", "code_wait", "code", "failed"] as const) {
    assert.ok(["pending", "none"].includes(PHASES[p].government), p);
  }
});

test("progress: every phase has a step in the list or none, and steps never run backwards through a normal filing", () => {
  const order = ["queued", "filling", "details", "approval", "code_wait", "code", "submitting", "filed"] as const;
  const idx = order.map((p) => stepIndex(PHASES[p].step));
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
  assert.ok(PROGRESS_STEPS.length === 6);
});

test("progress: a retried job that is queued again reads as queued, not as the old failure", () => {
  assert.equal(at({ state: "filing", job: job("queued"), failureReason: "form_changed" }), "queued");
});

test("agent presence: unknown without a reading, offline after a minute, online within it", () => {
  assert.equal(agentPresence(null), "unknown");
  assert.equal(agentPresence(undefined), "unknown");
  assert.equal(agentPresence(Number.NaN), "unknown");
  assert.equal(agentPresence(0), "online");
  assert.equal(agentPresence(60), "online");
  assert.equal(agentPresence(61), "offline");
});

// ---------------------------------------------------------------- design batch B additions
import { COMPLAINT_SECTIONS, failureRecovery, inWardGap, listPhase, railIndex, railStep, RAIL_STEPS, sectionOf, sectionRows } from "../src/index.ts";

test("who files: a pothole in a gap between ward polygons goes to the nearest ward, so the agent files it", () => {
  const gap = { lat: 12.9719, lng: 77.6412 }; // inside Indiranagar's neighbourhood, between two ward polygons
  assert.equal(inWardGap(gap.lat, gap.lng), false); // the nearest ward within EDGE_KM claims it
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", ...gap, category: "pothole" }), { who: "agent", reason: "supported" });
  // a wrong kind of complaint is still about the category, and a far-away point is still about the area
  assert.deepEqual(filingPlan({ channelId: "karnataka_ipgrs", ...gap, category: "garbage" }), { who: "you", reason: "category" });
  assert.equal(inWardGap(PUNE.lat, PUNE.lng), false);
  assert.equal(inWardGap(BLR.lat, BLR.lng), false); // inside a ward: not a gap
  assert.equal(inWardGap(Number.NaN, 77), false);
});

test("rail: five labelled steps and every filing phase lands on one, in order", () => {
  assert.equal(RAIL_STEPS.length, 5);
  const order = ["queued", "filling", "details", "approval", "code_wait", "code", "submitting", "filed"] as const;
  const idx = order.map((p) => railIndex(p));
  assert.deepEqual(idx, [...idx].sort((a, b) => a - b));
  assert.equal(railStep("practice_done"), "result");
  for (const p of ["handoff", "ready", "failed"] as const) assert.equal(railStep(p), null, p);
  assert.equal(railIndex("failed"), -1);
});

test("sections: needs you / in progress / done by phase", () => {
  const want: Record<string, string> = {
    handoff: "needsYou", ready: "needsYou", details: "needsYou", approval: "needsYou", code: "needsYou", unknown: "needsYou", failed: "needsYou",
    queued: "inProgress", offline: "inProgress", filling: "inProgress", code_wait: "inProgress", submitting: "inProgress",
    filed: "done", practice_done: "done",
  };
  for (const p of FILING_PHASES) assert.equal(sectionOf(p), want[p], p);
  assert.deepEqual([...COMPLAINT_SECTIONS], ["needsYou", "inProgress", "done"]);
});

test("list phase: a filing row is the agent working; a test run with no ticket is finished, not filed", () => {
  assert.equal(listPhase({ state: "filing", assisted: true }), "filling");
  assert.equal(listPhase({ state: "filed", assisted: true, ticket: null }), "practice_done");
  assert.equal(listPhase({ state: "filed", assisted: true, ticket: "BBMP/9" }), "filed");
  assert.equal(listPhase({ state: "drafted", assisted: false }), "handoff");
  assert.equal(listPhase({ state: "needs_you", assisted: true, open: [{ field: "submit_approval", kind: "choice" }] }), "approval");
  assert.equal(listPhase({ state: "needs_you", assisted: true, needsYouReason: "otp" }), "code");
  assert.equal(listPhase({ state: "failed", assisted: true, failureReason: "submit_outcome_unknown" }), "unknown");
});

test("needs you is ordered by urgency: approval, code, details, then failures, then drafts; ties keep the given order", () => {
  const rows = [
    { id: "draft", c: { state: "drafted" as const, assisted: false } },
    { id: "failed", c: { state: "failed" as const, assisted: true, failureReason: "x" } },
    { id: "details1", c: { state: "needs_you" as const, assisted: true, needsYouReason: "missing_info" as const } },
    { id: "approval", c: { state: "needs_you" as const, assisted: true, open: [{ field: "submit_approval", kind: "choice" }] } },
    { id: "details2", c: { state: "needs_you" as const, assisted: true, needsYouReason: "missing_info" as const } },
    { id: "code", c: { state: "needs_you" as const, assisted: true, needsYouReason: "otp" as const } },
  ];
  assert.deepEqual(sectionRows(rows, (r) => listPhase(r.c)).needsYou.map((r) => r.id), ["approval", "code", "details1", "details2", "failed", "draft"]);
});

test("sectioning keeps order within each section and keeps empty sections", () => {
  const rows = [
    { id: "a", c: { state: "filed" as const, assisted: true, ticket: "T" } },
    { id: "b", c: { state: "needs_you" as const, assisted: true, needsYouReason: "missing_info" as const } },
    { id: "c", c: { state: "filing" as const, assisted: true } },
    { id: "d", c: { state: "failed" as const, assisted: true, failureReason: "x" } },
  ];
  const out = sectionRows(rows, (r) => listPhase(r.c));
  assert.deepEqual(out.needsYou.map((r) => r.id), ["b", "d"]); // details before a failure
  assert.deepEqual(out.inProgress.map((r) => r.id), ["c"]);
  assert.deepEqual(out.done.map((r) => r.id), ["a"]);
  assert.deepEqual(sectionRows([], () => "failed"), { needsYou: [], inProgress: [], done: [] });
});

test("failure recovery: an address problem offers the address first, an unmapped category the portal, the rest a retry", () => {
  assert.equal(failureRecovery("ipgrs_ward_officer_not_found"), "edit_address");
  assert.equal(failureRecovery("location_missing"), "edit_address");
  assert.equal(failureRecovery("ipgrs_category_not_mapped"), "file_yourself");
  assert.equal(failureRecovery("portal_not_supported:x"), "file_yourself");
  assert.equal(failureRecovery("job_timeout"), "retry");
  assert.equal(failureRecovery(null), "retry");
});
