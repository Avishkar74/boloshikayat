import { test } from "node:test";
import assert from "node:assert/strict";
import { createCitizen } from "../src/citizen.ts";
import { pushMessage } from "../src/notify.ts";
import { processJob } from "../src/runner.ts";
import { NoAnswerError, type ClaimedJob, type JobQueue, type PolledRequest } from "../src/types.ts";

const claimed: ClaimedJob = {
  job: { id: 9, complaint_id: "c1", mode: "dry_run", attempts: 1, max_attempts: 3 },
  complaint: { id: "c1", user_id: "u1", category: "pothole", summary: "s", description: "d", severity: "high",
    location_text: null, address: null, lat: 12.9, lng: 77.6, portal_id: "karnataka_ipgrs", photo_paths: [] },
  profile: { full_name: "Priya", mobile: "9876543210", language: "hi" },
};

/** A queue whose poll answers come from a script, one per poll. */
function scriptedQueue(polls: { state: string; requests: PolledRequest[] }[], otp?: string | string[]) {
  const otps = Array.isArray(otp) ? [...otp] : otp ? [otp] : [];
  const calls: string[] = [];
  const queue = {
    requestInfo: async (_j: number, specs: { field: string }[], channel?: string) => { calls.push(`ask:${specs.map((s) => s.field)}${channel ? ":channel" : ""}`); },
    pollInfo: async () => polls.shift() ?? polls.at(-1) ?? { state: "needs_you", requests: [] },
    closeRequests: async () => { calls.push("close"); },
    setState: async (_j: number, s: string) => { calls.push(`state:${s}`); },
    addStep: async (_j: number, code: string) => { calls.push(`step:${code}`); },
    openOtpChannel: async () => ({ name: "otp-x", next: () => (otps.length ? Promise.resolve(otps.length > 1 ? otps.shift()! : otps[0]!) : new Promise<string>(() => {})), close: async () => { calls.push("channel-closed"); } }),
  } as unknown as JobQueue;
  return { queue, calls };
}
const req = (field: string, status: PolledRequest["status"], answer: string | null = null): PolledRequest => ({ id: 1, field, kind: "text", status, answer });
const deps = (queue: JobQueue, notified: string[] = []) =>
  ({ queue, notify: async (k: string) => { notified.push(k); }, waitMs: 50, pollMs: 1, practiceOtp: true });

test("ask notifies, waits until every answer is in, then resumes filing", async () => {
  const { queue, calls } = scriptedQueue([
    { state: "needs_you", requests: [req("gender", "open")] },
    { state: "needs_you", requests: [req("gender", "answered", "2")] },
  ]);
  const notified: string[] = [];
  const got = await createCitizen(claimed, deps(queue, notified)).ask([{ field: "gender", kind: "choice", label: "Gender", reason: "r" }]);
  assert.deepEqual(got, { gender: "2" });
  assert.deepEqual(notified, ["needsInfo"]);
  assert.deepEqual(calls, ["ask:gender", "state:filing", "step:resumed"]);
});

test("a cancel while waiting stops with 'cancelled'; no answer in time closes the requests", async () => {
  const cancelled = scriptedQueue([{ state: "drafted", requests: [] }]);
  await assert.rejects(createCitizen(claimed, deps(cancelled.queue)).ask([{ field: "gender", kind: "choice", label: "", reason: "" }]),
    (e) => e instanceof NoAnswerError && e.why === "cancelled");
  const silent = scriptedQueue([{ state: "needs_you", requests: [req("gender", "open")] }]);
  await assert.rejects(createCitizen(claimed, deps(silent.queue)).ask([{ field: "gender", kind: "choice", label: "", reason: "" }]),
    (e) => e instanceof NoAnswerError && e.why === "timeout");
  assert.ok(silent.calls.includes("close"));
});

test("the OTP arrives over the job's channel, not the database", async () => {
  const { queue, calls } = scriptedQueue([{ state: "needs_you", requests: [] }], "12345");
  const notified: string[] = [];
  const otp = await createCitizen(claimed, deps(queue, notified)).askOtp({ field: "otp", kind: "otp", label: "OTP", reason: "r" });
  assert.equal(otp, "12345");
  assert.deepEqual(notified, ["otpPractice"]);
  assert.deepEqual(calls, ["ask:otp:channel", "state:filing", "step:resumed", "channel-closed", "close"]);
});

test("permission to submit: the picture is uploaded, the user is told, and only 'submit' passes", async () => {
  const asked: { field: string; preview?: unknown; options?: { value: string }[] }[] = [];
  const { queue, calls } = scriptedQueue([{ state: "needs_you", requests: [req("submit_approval", "answered", "submit")] }]);
  Object.assign(queue, {
    uploadScreenshot: async (path: string) => { calls.push(`upload:${path}`); },
    requestInfo: async (_j: number, specs: typeof asked) => { asked.push(...specs); },
  });
  const notified: string[] = [];
  await createCitizen(claimed, deps(queue, notified)).approve({ mode: "live", fields: { name: "Priya" }, screenshot: new Uint8Array([1]) });
  assert.deepEqual(asked[0]!.preview, { mode: "live", screenshotPath: "u1/c1/9-review.png", fields: { name: "Priya" } });
  assert.deepEqual(asked[0]!.options!.map((o) => o.value), ["submit"]);
  assert.deepEqual(notified, ["approval"]);
  assert.deepEqual(calls, ["upload:u1/c1/9-review.png", "state:filing", "step:resumed", "step:approved"]);
});

test("permission to submit: declined or unanswered never passes", async () => {
  for (const [polls, why] of [
    [[{ state: "drafted", requests: [] }], "cancelled"],
    [[{ state: "needs_you", requests: [req("submit_approval", "open")] }], "timeout"],
    [[{ state: "needs_you", requests: [req("submit_approval", "answered", "no")] }], "cancelled"],
  ] as const) {
    const { queue, calls } = scriptedQueue([...polls] as never);
    Object.assign(queue, { uploadScreenshot: async () => {} });
    await assert.rejects(createCitizen(claimed, deps(queue)).approve({ mode: "rehearsal", fields: {}, screenshot: new Uint8Array([1]) }),
      (e) => e instanceof NoAnswerError && e.why === why);
    assert.ok(!calls.includes("step:approved"));
  }
});

test("runner: a user who does not answer fails the complaint; a cancel changes nothing", async () => {
  const run = async (why: "timeout" | "cancelled") => {
    const calls: string[] = [];
    const queue = { addStep: async (_j: number, c: string) => { calls.push(`step:${c}`); }, setState: async (_j: number, s: string, x?: { error?: string }) => { calls.push(`state:${s}:${x?.error}`); } } as unknown as JobQueue;
    const filer = { portalId: "karnataka_ipgrs", file: async () => { throw new NoAnswerError(why); } };
    const notified: string[] = [];
    await processJob(claimed, { queue, filers: new Map([["karnataka_ipgrs", filer]]), notify: async (_c, k) => { notified.push(k); }, log: () => {} });
    return { calls, notified };
  };
  assert.deepEqual(await run("timeout"), { calls: ["step:failed", "state:failed:user_did_not_answer"], notified: ["noAnswer"] });
  assert.deepEqual(await run("cancelled"), { calls: [], notified: [] });
});

test("push text is in the user's language, falling back to English", () => {
  const en = pushMessage("en", "needsInfo", "/complaint/c1");
  assert.ok(en.title.length > 0 && en.url === "/complaint/c1");
  assert.equal(pushMessage("xx", "needsInfo", "/c").title, en.title);
});

const specOtp = { field: "otp", kind: "otp" as const, label: "OTP", reason: "r" };

test("a non-numeric or empty code is ignored and the next real one is used", async () => {
  const { queue } = scriptedQueue([{ state: "needs_you", requests: [] }], ["", "abc", "  ", "246810"]);
  assert.equal(await createCitizen(claimed, deps(queue)).askOtp(specOtp), "246810");
});

test("a failed poll does not end the wait; a lasting outage does", async () => {
  let n = 0;
  const { queue } = scriptedQueue([]);
  (queue as unknown as { pollInfo: unknown }).pollInfo = async () => {
    if (++n < 3) throw new Error("blip");
    return { state: "needs_you", requests: [req("gender", "answered", "2")] };
  };
  const ok = await createCitizen(claimed, { ...deps(queue), waitMs: 1000 }).ask([{ field: "gender", kind: "choice", label: "", reason: "" }]);
  assert.deepEqual(ok, { gender: "2" });
  (queue as unknown as { pollInfo: unknown }).pollInfo = async () => { throw new Error("down"); };
  await assert.rejects(createCitizen(claimed, { ...deps(queue), waitMs: 1000 }).ask([{ field: "gender", kind: "choice", label: "", reason: "" }]), /down/);
});

test("an aborted signal (timeout, shutdown) stops the wait at once with the signal's reason", async () => {
  const stop = new AbortController();
  const { queue } = scriptedQueue([{ state: "needs_you", requests: [req("gender", "open")] }]);
  const pending = createCitizen(claimed, { ...deps(queue), waitMs: 60_000, pollMs: 1000, signal: stop.signal })
    .ask([{ field: "gender", kind: "choice", label: "", reason: "" }]);
  setTimeout(() => stop.abort(new Error("stop")), 20);
  const t = Date.now();
  await assert.rejects(pending, /stop/);
  assert.ok(Date.now() - t < 500, "did not sleep out the poll interval");
});

test("an OTP wait that ends in any way closes the channel and the requests", async () => {
  const { queue, calls } = scriptedQueue([{ state: "drafted", requests: [] }]); // user cancelled
  await assert.rejects(createCitizen(claimed, deps(queue)).askOtp(specOtp), NoAnswerError);
  assert.deepEqual(calls.slice(-2), ["channel-closed", "close"]);
  const failing = scriptedQueue([{ state: "needs_you", requests: [] }]);
  const opened = failing.queue.openOtpChannel;
  failing.queue.openOtpChannel = async () => { const c = await opened(); return { ...c, close: async () => { throw new Error("close failed"); } }; };
  failing.queue.closeRequests = async () => { failing.calls.push("close"); };
  await assert.rejects(createCitizen(claimed, { ...deps(failing.queue), waitMs: 5 }).askOtp(specOtp), NoAnswerError);
  assert.equal(failing.calls.at(-1), "close", "closeRequests still ran after close() threw");
});

test("pushMessage always returns something sendable, even for an unknown language, key or reason", () => {
  const m = pushMessage("zz", "failed", "/complaint/c9", { reason: "unknown_reason: x" });
  assert.ok(m.title.length > 0);
  assert.equal(m.tag, "c9:failed");
  assert.equal(m.channel, "status");
  const otp = pushMessage("hi", "otp", "/complaint/c9");
  assert.deepEqual([otp.channel, otp.ttl, otp.urgent], ["otp", 120, true]);
  assert.ok(!JSON.stringify(otp).match(/\d{6}/), "no code in a notification");
});
