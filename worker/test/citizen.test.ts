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

test("a rejected practice OTP is re-requested (up to 2 times), then accepted", async () => {
  const { queue, calls } = scriptedQueue([{ state: "needs_you", requests: [] }], ["000000", "000000", "54321"]);
  const otp = await createCitizen(claimed, deps(queue)).askOtp({ field: "otp", kind: "otp", label: "OTP", reason: "r" });
  assert.equal(otp, "54321");
  assert.equal(calls.filter((c) => c === "ask:otp:channel").length, 3);
});

test("a third rejected OTP gives up and still cleans up the channel", async () => {
  const { queue, calls } = scriptedQueue([{ state: "needs_you", requests: [] }], "000000");
  await assert.rejects(createCitizen(claimed, deps(queue)).askOtp({ field: "otp", kind: "otp", label: "OTP", reason: "r" }), NoAnswerError);
  assert.equal(calls.filter((c) => c === "ask:otp:channel").length, 3);
  assert.deepEqual(calls.slice(-2), ["channel-closed", "close"]);
});

test("runner: a user who does not answer fails the complaint; a cancel changes nothing", async () => {
  const run = async (why: "timeout" | "cancelled") => {
    const calls: string[] = [];
    const queue = { addStep: async (_j: number, c: string) => { calls.push(`step:${c}`); }, setState: async (_j: number, s: string, x?: { error?: string }) => { calls.push(`state:${s}:${x?.error}`); } } as unknown as JobQueue;
    const filer = { portalId: "karnataka_ipgrs", dryRun: async () => { throw new NoAnswerError(why); } };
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
