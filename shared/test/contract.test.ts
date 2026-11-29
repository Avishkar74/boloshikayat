import { test } from "node:test";
import assert from "node:assert/strict";
import { AgentTurn, ConverseRequest, STATES, canTransition, portalForCity } from "../src/index.ts";

test("state machine: actors and terminal state", () => {
  assert.ok(canTransition("drafted", "filing", "app"));
  assert.ok(!canTransition("drafted", "filing", "worker"));
  assert.ok(canTransition("filing", "filed", "worker"));
  assert.ok(!canTransition("filing", "filed", "app"));
  assert.ok(canTransition("failed", "filing", "app")); // retry
  assert.ok(canTransition("needs_you", "drafted", "app")); // cancel
  for (const s of STATES) assert.ok(!canTransition("filed", s, "app") && !canTransition("filed", s, "worker"));
});

test("routing: two cities, else null", () => {
  assert.equal(portalForCity(" Bengaluru "), "karnataka_ipgrs");
  assert.equal(portalForCity("Pune"), "pune_pmc");
  assert.equal(portalForCity("Mumbai"), null);
});

test("converse request: mode must match payload", () => {
  assert.ok(ConverseRequest.safeParse({ language: "hi", mode: "text", history: [], text: "khadda" }).success);
  assert.ok(!ConverseRequest.safeParse({ language: "hi", mode: "voice", history: [], text: "x" }).success);
});

test("agent turn: rejects unknown category", () => {
  const turn = {
    transcript: "pothole near bus stop",
    reply: "Got it.",
    ready: true,
    complaint: {
      category: "pothole", summary: "Pothole near bus stop", description: "Large pothole",
      severity: "high", locationText: "Karve Road", anonymousRequested: false, userWords: "pothole near bus stop",
    },
  };
  assert.ok(AgentTurn.safeParse(turn).success);
  assert.ok(!AgentTurn.safeParse({ ...turn, complaint: { ...turn.complaint, category: "aliens" } }).success);
});
