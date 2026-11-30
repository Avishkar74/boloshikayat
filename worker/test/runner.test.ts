import { test } from "node:test";
import assert from "node:assert/strict";
import { pollJobs, processJob } from "../src/runner.ts";
import { NoAnswerError, PermanentError } from "../src/types.ts";
import type { ClaimedComplaint, ClaimedJob, FilingResult, JobQueue, PortalFiler } from "../src/types.ts";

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
    setState: async (_id, state, extra) => { calls.push(`state:${state}${extra?.error ? `:${extra.error}` : ""}${extra?.ticket ? `:${extra.ticket}` : ""}${extra?.screenshotPath ? ":shot" : ""}`); },
    release: async (_id, e) => { calls.push(`release:${e}`); },
    reapLost: async () => 0,
    markSubmitting: async () => { calls.push("mark"); },
    uploadScreenshot: async (path) => { calls.push(`upload:${path}`); },
    requestInfo: async () => {}, pollInfo: async () => ({ state: "needs_you", requests: [] }),
    closeRequests: async () => {}, openOtpChannel: async () => { throw new Error("unused"); },
  };
  return { queue, calls };
}
const filer = (result: FilingResult | Error): PortalFiler => ({
  portalId: "karnataka_ipgrs",
  async file(_c, progress) {
    await progress("opening_portal");
    if (result instanceof Error) throw result;
    return result;
  },
});
const shot = new Uint8Array([1]);
const quiet = () => {};

test("a successful dry run uploads the screenshot and ends Filed with dry_run_complete", async () => {
  const { queue, calls } = fakeQueue();
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", filer({ ok: true, submitted: "none", screenshot: shot, filled: {} })]]), log: quiet });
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
  const hang: PortalFiler = { portalId: "karnataka_ipgrs", file: () => new Promise(() => {}) };
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", hang]]), log: quiet, timeoutMs: 50, heartbeatMs: 10_000, closeGraceMs: 20 });
  assert.equal(out, "failed");
  assert.deepEqual(calls.slice(-2), ["step:failed", "state:failed:job_timeout"]);
});

test("time spent waiting for the user does not count towards the budget", async () => {
  const { queue } = fakeQueue();
  const slowAsk: PortalFiler = {
    portalId: "karnataka_ipgrs",
    async file(_c, _p, citizen) {
      await citizen!.ask([]); // waits 200 ms, over the 100 ms budget
      return { ok: true, submitted: "none", screenshot: shot, filled: {} };
    },
  };
  const citizenFor = () => ({ profile: { full_name: null, mobile: null, language: "en" as const }, answers: {}, practiceOtp: false,
    ask: async () => { await new Promise((r) => setTimeout(r, 200)); return {}; }, askOtp: async () => "", approve: async () => {} });
  const out = await processJob(claimed(), { queue, filers: new Map([["karnataka_ipgrs", slowAsk]]), citizenFor, log: quiet, timeoutMs: 100, heartbeatMs: 10_000 });
  assert.equal(out, "done");
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const only = (f: PortalFiler) => new Map([["karnataka_ipgrs", f]]);

test("a timeout aborts the filer's signal and waits for it to close the browser before failing", async () => {
  const { queue, calls } = fakeQueue();
  let closed = false;
  const f: PortalFiler = {
    portalId: "karnataka_ipgrs",
    file: (_c, _p, _z, signal) => new Promise((_, reject) => signal!.addEventListener("abort", () => { setTimeout(() => { closed = true; reject(new Error("closed")); }, 30); })),
  };
  const out = await processJob(claimed(), { queue, filers: only(f), log: quiet, timeoutMs: 50, heartbeatMs: 10_000 });
  assert.equal(out, "failed");
  assert.ok(closed, "the filer had finished closing when the job was settled");
  assert.equal(calls.at(-1), "state:failed:job_timeout");
});

test("a filer that finishes after the timeout cannot complete the job a second time", async () => {
  const { queue, calls } = fakeQueue();
  const f: PortalFiler = { portalId: "karnataka_ipgrs", file: async () => { await wait(150); return { ok: true, submitted: "none", screenshot: shot, filled: {} }; } };
  await processJob(claimed(), { queue, filers: only(f), log: quiet, timeoutMs: 40, heartbeatMs: 10_000, closeGraceMs: 10 });
  await wait(250);
  assert.equal(calls.filter((c) => c.startsWith("state:")).length, 1);
  assert.ok(!calls.some((c) => c.startsWith("state:filed") || c.startsWith("upload:")));
});

test("shutdown releases the running job back to the queue and aborts the filer", async () => {
  const { queue, calls } = fakeQueue();
  const stop = new AbortController();
  let aborted = false;
  const f: PortalFiler = { portalId: "karnataka_ipgrs", file: (_c, _p, _z, s) => new Promise((_, rej) => s!.addEventListener("abort", () => { aborted = true; rej(new Error("closed")); })) };
  const run = processJob(claimed({ attempts: 1 }), { queue, filers: only(f), log: quiet, shutdown: stop.signal, heartbeatMs: 10_000 });
  await wait(20);
  stop.abort();
  assert.equal(await run, "retry");
  assert.ok(aborted);
  assert.equal(calls.at(-1), "release:worker_shutdown");
});

test("shutdown on the last attempt fails the job instead of leaving it queued forever", async () => {
  const { queue, calls } = fakeQueue();
  const stop = new AbortController();
  stop.abort();
  const f: PortalFiler = { portalId: "karnataka_ipgrs", file: () => new Promise(() => {}) };
  assert.equal(await processJob(claimed({ attempts: 3 }), { queue, filers: only(f), log: quiet, shutdown: stop.signal, closeGraceMs: 10 }), "failed");
  assert.equal(calls.at(-1), "state:failed:worker_shutdown");
});

test("a notifier that throws synchronously cannot undo a completed job", async () => {
  const { queue, calls } = fakeQueue();
  const notify = () => { throw new Error("push exploded"); };
  const out = await processJob(claimed(), { queue, filers: only(filer({ ok: true, submitted: "none", screenshot: shot, filled: {} })), notify: notify as never, log: quiet });
  assert.equal(out, "done");
  assert.deepEqual(calls.filter((c) => c.startsWith("state:") || c.startsWith("release")), ["state:filed:shot"]);
});

test("an error after the complaint reached Filed is logged, never retried or failed", async () => {
  const { queue, calls } = fakeQueue();
  const q = { ...queue, addStep: async (_: number, code: string) => { calls.push(`step:${code}`); } } as JobQueue;
  q.setState = async (_id, state) => { calls.push(`state:${state}`); };
  const out = await processJob(claimed(), { queue: q, filers: only(filer({ ok: true, submitted: "none", screenshot: shot, filled: {} })),
    notify: async () => { throw new Error("late"); }, log: quiet });
  assert.equal(out, "done");
  assert.ok(!calls.some((c) => c.startsWith("release") || c === "state:failed"));
});

test("a PermanentError fails at once without a retry, even with attempts left", async () => {
  const { queue, calls } = fakeQueue();
  const out = await processJob(claimed({ attempts: 1 }), { queue, filers: only(filer(new PermanentError("portal_changed"))), log: quiet });
  assert.equal(out, "failed");
  assert.equal(calls.at(-1), "state:failed:portal_changed");
  assert.ok(!calls.some((c) => c.startsWith("release")));
});

test("a rejected OTP fails with otp_rejected, not as a cancel", async () => {
  const { queue, calls } = fakeQueue();
  const out = await processJob(claimed(), { queue, filers: only(filer(new NoAnswerError("rejected"))), log: quiet });
  assert.equal(out, "failed");
  assert.equal(calls.at(-1), "state:failed:otp_rejected");
});

test("the heartbeat renews the lease during the job and stops when it ends", async () => {
  const { queue } = fakeQueue();
  let beats = 0;
  queue.pollInfo = async () => { beats++; return { state: "filing", requests: [] }; };
  const slow: PortalFiler = { portalId: "karnataka_ipgrs", file: async () => { await wait(120); return { ok: true, submitted: "none", screenshot: shot, filled: {} }; } };
  await processJob(claimed(), { queue, filers: only(slow), log: quiet, heartbeatMs: 20 });
  assert.ok(beats >= 3, `beats ${beats}`);
  const after = beats;
  await wait(100);
  assert.equal(beats, after);
});

test("a failing heartbeat is logged, not thrown", async () => {
  const { queue } = fakeQueue();
  queue.pollInfo = async () => { throw new Error("net down"); };
  const logs: string[] = [];
  const slow: PortalFiler = { portalId: "karnataka_ipgrs", file: async () => { await wait(60); return { ok: true, submitted: "none", screenshot: shot, filled: {} }; } };
  assert.equal(await processJob(claimed(), { queue, filers: only(slow), log: (m) => logs.push(m), heartbeatMs: 10 }), "done");
  assert.ok(logs.some((l) => l.includes("heartbeat: net down")));
});

// ---- after the user allows it (TRD decision 33)

/** A filer that presses Submit and then does `after`. */
const submits = (after: () => Promise<FilingResult>): PortalFiler => ({
  portalId: "karnataka_ipgrs",
  async file(_c, progress) { await progress("submitting"); return after(); },
});
const accepted: FilingResult = { ok: true, submitted: "live", ticket: "KA/42", screenshot: shot, filled: {} };

test("a live submit stores the ticket before anything else, and says so", async () => {
  const { queue, calls } = fakeQueue();
  const notified: string[] = [];
  const out = await processJob(claimed(), { queue, filers: only(submits(async () => accepted)), notify: async (_c, k) => { notified.push(k); }, log: quiet });
  assert.equal(out, "done");
  assert.deepEqual(calls, ["mark", "upload:u1/c1/7.png", "state:filed:KA/42:shot", "step:submitted"]);
  assert.deepEqual(notified, ["submitted"]);
});

test("a ticket survives a failed screenshot upload and one failed write", async () => {
  const { queue, calls } = fakeQueue();
  let tries = 0;
  const set = queue.setState;
  queue.setState = async (...a) => { if (++tries === 1) throw new Error("blip"); return set(...a); };
  queue.uploadScreenshot = async () => { throw new Error("storage down"); };
  assert.equal(await processJob(claimed(), { queue, filers: only(submits(async () => accepted)), log: quiet }), "done");
  assert.deepEqual(calls, ["mark", "state:filed:KA/42", "step:submitted"]);
});

test("a rehearsal ends Filed without a ticket", async () => {
  const { queue, calls } = fakeQueue();
  await processJob(claimed(), { queue, filers: only(submits(async () => ({ ok: true, submitted: "simulated", screenshot: shot, filled: {} }))), log: quiet });
  assert.deepEqual(calls, ["mark", "upload:u1/c1/7.png", "step:submit_simulated", "state:filed:shot"]);
});

test("once Submit may have been pressed nothing is retried or released: the outcome is unknown", async () => {
  for (const error of [new Error("browser crashed"), new NoAnswerError("cancelled"), new PermanentError("portal_changed")]) {
    const { queue, calls } = fakeQueue();
    assert.equal(await processJob(claimed({ attempts: 1 }), { queue, filers: only(submits(async () => { throw error; })), log: quiet }), "failed");
    assert.equal(calls.at(-1), "state:failed:submit_outcome_unknown", error.message);
    assert.ok(!calls.some((c) => c.startsWith("release")));
  }
  const stop = new AbortController();
  const { queue, calls } = fakeQueue();
  const run = processJob(claimed({ attempts: 1 }), { queue, shutdown: stop.signal, log: quiet, closeGraceMs: 10,
    filers: only(submits(() => new Promise(() => {}))) });
  await wait(20);
  stop.abort();
  assert.equal(await run, "failed");
  assert.equal(calls.at(-1), "state:failed:submit_outcome_unknown");
});

test("a portal's refusal is reported as such, so the user can try again", async () => {
  const { queue, calls } = fakeQueue();
  await processJob(claimed(), { queue, filers: only(submits(async () => ({ ok: false, reason: "portal_refused" }))), log: quiet });
  assert.equal(calls.at(-1), "state:failed:portal_refused");
});

test("when the database refuses to start the submit, the filer is stopped before it", async () => {
  const { queue, calls } = fakeQueue();
  queue.markSubmitting = async () => { throw new Error("cannot_submit"); };
  let pressed = false;
  await processJob(claimed(), { queue, filers: only(submits(async () => { pressed = true; return accepted; })), log: quiet });
  assert.equal(pressed, false);
  assert.ok(!calls.some((c) => c.includes("submit_outcome_unknown") || c.startsWith("state:filed")));
});

test("a job waiting on its user does not hold up the next ones, and the limit is respected", async () => {
  const waiting = [1, 2, 3, 4].map((id) => ({ ...claimed(), job: { ...claimed().job, id } }));
  const stop = new AbortController();
  const finish = new Map<number, () => void>();
  const started: number[] = [];
  let most = 0, now = 0;
  const run = pollJobs({
    concurrency: 2, pollMs: 5, shutdown: stop.signal, log: quiet,
    claim: async () => waiting.shift() ?? null,
    process: (c) => new Promise<void>((resolve) => {
      started.push(c.job.id);
      most = Math.max(most, ++now);
      finish.set(c.job.id, () => { now--; resolve(); });
      if (c.job.id === 3) finish.get(3)!(); // job 1 keeps waiting; the others come and go
    }),
  });
  await wait(30);
  assert.deepEqual(started, [1, 2]);
  finish.get(2)!();
  await wait(30);
  assert.deepEqual(started, [1, 2, 3, 4], "jobs 3 and 4 ran while job 1 still waited");
  assert.equal(most, 2);
  stop.abort();
  let ended = false;
  void run.then(() => { ended = true; });
  await wait(20);
  assert.equal(ended, false, "shutdown waits for running jobs");
  finish.get(1)!();
  finish.get(4)!();
  await run;
});

test("a failed claim or job is logged and polling goes on", async () => {
  const stop = new AbortController();
  const logs: string[] = [];
  let calls = 0;
  const run = pollJobs({
    concurrency: 1, pollMs: 2, shutdown: stop.signal, log: (m) => logs.push(m),
    claim: async () => { calls++; if (calls === 1) throw new Error("net down"); return calls === 2 ? claimed() : null; },
    process: async () => { throw new Error("boom"); },
  });
  await wait(40);
  stop.abort();
  await run;
  assert.ok(calls > 3);
  assert.deepEqual(logs.slice(0, 2), ["poll error: net down", "job 7: boom"]);
});
