import { test } from "node:test";
import assert from "node:assert/strict";
import { AgentTurn, ConverseRequest, STATES, canTransition, TRANSITIONS, portalForCity, portalForLocation } from "../src/index.ts";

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
  assert.equal(portalForCity("Pune"), null); // PMC is disabled
  assert.equal(portalForCity("Mumbai"), null);
});

test("routing: falls back to GPS when the geocoder gives no city", () => {
  assert.equal(portalForLocation({ city: "", lat: 18.5074, lng: 73.8077 }), null); // Kothrud: PMC disabled
  assert.equal(portalForLocation({ city: "", lat: 12.9784, lng: 77.6408 }), "karnataka_ipgrs"); // Indiranagar
  assert.equal(portalForLocation({ city: "", lat: 19.076, lng: 72.8777 }), null); // Mumbai
  assert.equal(portalForLocation({ city: "Bangalore", lat: 0, lng: 0 }), null); // coordinates decide; a city name never overrides them
  assert.equal(portalForLocation({ city: "Bangalore" }), "karnataka_ipgrs"); // text-only input uses the city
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


test("canTransition ignores unknown and inherited keys", () => {
  assert.equal(canTransition("constructor" as never, "filing", "app"), false);
  assert.equal(canTransition("drafted", "toString" as never, "app"), false);
  assert.equal(canTransition("drafted", "filing", "app"), true);
  assert.equal(canTransition("drafted", "filing", "worker"), false);
  assert.equal(canTransition("filed", "failed", "worker"), false); // filed is terminal
  assert.deepEqual(TRANSITIONS.filed, {});
});
