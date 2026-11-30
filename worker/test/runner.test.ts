import { test } from "node:test";
import assert from "node:assert/strict";
import { processJob } from "../src/runner.ts";
import type { ClaimedComplaint, ClaimedJob, DryRunResult, JobQueue, PortalFiler } from "../src/types.ts";

const complaint: ClaimedComplaint = {
  id: "c1", user_id: "u1", category: "pothole", summary: "Pothole", description: "Big pothole", severity: "high",
  location_text: "near Domluru flyover", address: "100 Feet Road, Domluru", lat: 12.96, lng: 77.64,
  portal_id: "karnataka_ipgrs", photo_paths: [],
};
const claimed = (over: Partial<ClaimedJob["job"]> = {}): ClaimedJob => ({
  job: { id: 7, complaint_id: "c1", mode: "dry_run", attempts: 1, max_attempts: 3, ...over }, complaint,
});

function fakeQueue() {
  const calls: string[] = [];
  const queue: JobQueue = {
    claim: async () => null,
    addStep: async (_id, code) => { calls.push(`step:${code}`); },
    setState: async (_id, state, extra) => { calls.push(`state:${state}${extra?.error ? `:${extra.error}` : ""}${extra?.screenshotPath ? ":shot" : ""}`); },
    release: async (_id, e) => { calls.push(`release:${e}`); },
    reapLost: async () => 0,
    uploadScreenshot: async (path) => { calls.push(`upload:${path}`); },
    requestInfo: async () => {}, pollInfo: async () => ({ state: "needs_you", requests: [] }),
    closeRequests: async () => {}, openOtpChannel: async () => { throw new Error("unused"); },
  };
  return { queue, calls };
}
const filer = (result: DryRunResult | Error): PortalFiler => ({
  portalId: "karnataka_ipgrs",
  async dryRun(_c, progress) {
    await progress("opening_portal");
    if (result instanceof Error) throw result;
    return result;
  },
});
const shot = new Uint8Array([1]);
const quiet = () => {};

test("a successful dry run uploads the screenshot and ends Filed with dry_run_complete", async () => {
  const { queue, calls } = fakeQueue();
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", filer({ ok: true, screenshot: shot, filled: {} })]]), log: quiet });
  assert.equal(out, "done");
  assert.deepEqual(calls, ["step:opening_portal", "upload:u1/c1/7.png", "step:dry_run_complete", "state:filed:shot"]);
});

test("a portal-side stop fails with its reason and keeps the screenshot", async () => {
  const { queue, calls } = fakeQueue();
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", filer({ ok: false, reason: "ipgrs_ward_officer_not_found", screenshot: shot })]]), log: quiet });
  assert.equal(out, "failed");
  assert.deepEqual(calls.slice(-2), ["step:failed", "state:failed:ipgrs_ward_officer_not_found:shot"]);
});

test("unexpected errors are retried while attempts remain, then fail", async () => {
  const boom = filer(new Error("browser crashed"));
  const a = fakeQueue();
  assert.equal(await processJob(claimed({ attempts: 1 }), { queue: a.queue, filers: new Map([["karnataka_ipgrs", boom]]), log: quiet }), "retry");
  assert.ok(a.calls.includes("release:browser crashed"));
  const b = fakeQueue();
  assert.equal(await processJob(claimed({ attempts: 3 }), { queue: b.queue, filers: new Map([["karnataka_ipgrs", boom]]), log: quiet }), "failed");
  assert.match(b.calls.at(-1)!, /^state:failed:unexpected_error: browser crashed/);
});

test("submit mode and unknown portals never reach a filer", async () => {
  const { queue, calls } = fakeQueue();
  assert.equal(await processJob(claimed({ mode: "submit" }), { queue, filers: new Map(), log: quiet }), "failed");
  assert.equal(calls.at(-1), "state:failed:submit_mode_disabled");
  const c = fakeQueue();
  const pmc = { ...claimed(), complaint: { ...complaint, portal_id: "pune_pmc" } };
  assert.equal(await processJob(pmc, { queue: c.queue, filers: new Map(), log: quiet }), "failed");
  assert.equal(c.calls.at(-1), "state:failed:portal_not_supported");
});

test("a job that outlives the working-time budget fails cleanly with job_timeout", async () => {
  const { queue, calls } = fakeQueue();
  const hang: PortalFiler = { portalId: "karnataka_ipgrs", dryRun: () => new Promise(() => {}) };
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", hang]]), log: quiet, timeoutMs: 50, heartbeatMs: 10_000 });
  assert.equal(out, "failed");
  assert.deepEqual(calls.slice(-2), ["step:failed", "state:failed:job_timeout"]);
});

test("time spent waiting for the user does not count towards the budget", async () => {
  const { queue } = fakeQueue();
  const slowAsk: PortalFiler = {
    portalId: "karnataka_ipgrs",
    async dryRun(_c, _p, citizen) {
      await citizen!.ask([]); // waits 200 ms, over the 100 ms budget
      return { ok: true, screenshot: shot, filled: {} };
    },
  };
  const citizenFor = () => ({ profile: { full_name: null, mobile: null, language: "en" as const }, answers: {}, practiceOtp: false,
    ask: async () => { await new Promise((r) => setTimeout(r, 200)); return {}; }, askOtp: async () => "" });
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", slowAsk]]), citizenFor, log: quiet, timeoutMs: 100, heartbeatMs: 10_000 });
  assert.equal(out, "done");
});
