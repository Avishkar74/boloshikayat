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
