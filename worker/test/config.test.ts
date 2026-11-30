import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.ts";

const good = { SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x", WORKER_JWT: "a.b.c" };

test("a complete environment gets defaults", () => {
  const r = loadConfig(good, "host1");
  assert.equal(r.status, "ok");
  if (r.status !== "ok") return;
  assert.deepEqual([r.config.pollMs, r.config.jobTimeoutMs, r.config.answerWaitMs, r.config.headless, r.config.practiceOtp, r.config.workerId],
    [3000, 300_000, 900_000, true, true, "worker-host1"]);
});

test("any missing required setting idles with the list of what is missing", () => {
  const r = loadConfig({ SUPABASE_URL: good.SUPABASE_URL });
  assert.deepEqual(r, { status: "disabled", missing: ["SUPABASE_PUBLISHABLE_KEY", "WORKER_JWT"] });
  assert.equal(loadConfig({ ...good, WORKER_JWT: "  " }).status, "disabled");
});

test("numbers that would break timers are refused, with a message naming the variable and not the secrets", () => {
  const r = loadConfig({ ...good, POLL_MS: "abc", JOB_TIMEOUT_MS: "-5", ANSWER_WAIT_MS: "1.5", HEADLESS: "maybe", PRACTICE_OTP: "yes" });
  assert.equal(r.status, "invalid");
  if (r.status !== "invalid") return;
  assert.equal(r.errors.length, 5);
  for (const v of ["POLL_MS", "JOB_TIMEOUT_MS", "ANSWER_WAIT_MS", "HEADLESS", "PRACTICE_OTP"]) assert.ok(r.errors.some((e) => e.startsWith(v)), v);
  assert.ok(!JSON.stringify(r).includes("sb_publishable_x"));
});

test("the URL and the JWT shape are checked", () => {
  const r = loadConfig({ ...good, SUPABASE_URL: "not a url", WORKER_JWT: "secret-without-dots" });
  assert.equal(r.status, "invalid");
  if (r.status !== "invalid") return;
  assert.equal(r.errors.length, 2);
  assert.ok(!JSON.stringify(r).includes("secret-without-dots"), "never echoes the token");
  assert.equal(loadConfig({ ...good, SUPABASE_URL: "ftp://x" }).status, "invalid");
});

test("explicit values are used", () => {
  const r = loadConfig({ ...good, POLL_MS: "500", HEADLESS: "false", PRACTICE_OTP: "off", WORKER_ID: "w9" });
  assert.equal(r.status, "ok");
  if (r.status === "ok") assert.deepEqual([r.config.pollMs, r.config.headless, r.config.practiceOtp, r.config.workerId, r.config.concurrency], [500, false, false, "w9", 3]);
  assert.equal(loadConfig({ ...good, CONCURRENCY: "0" }).status, "invalid");
});

test("submitting to the real portal is opt-in: rehearsal unless SUBMIT_MODE says live, and nothing else passes", () => {
  const mode = (v?: string) => { const r = loadConfig({ ...good, ...(v === undefined ? {} : { SUBMIT_MODE: v }) }); return r.status === "ok" ? r.config.submitMode : r.status; };
  assert.deepEqual([mode(), mode(""), mode("rehearsal"), mode("live"), mode("yes"), mode("on"), mode("true")],
    ["rehearsal", "rehearsal", "rehearsal", "live", "invalid", "invalid", "invalid"]);
});
