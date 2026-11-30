import type { InfoRequestSpec } from "@bolo/shared";
import { NoAnswerError, type Citizen, type ClaimedJob, type JobQueue, type PolledRequest } from "./types.ts";

// Builds the Citizen a filer talks to for one job (TRD decision 24): asking moves the complaint to Needs you
// and notifies the user; the worker then polls (keeping its lease) until every answer is in, the user
// cancels, or the wait times out. Answers resume the complaint to Filing. Permission to submit is asked the
// same way (TRD decision 33).

export type CitizenDeps = {
  queue: JobQueue;
  /** Sends the user a notification of this kind (text in their language, opening the complaint). */
  notify: (kind: "needsInfo" | "approval" | "otp" | "otpPractice") => Promise<void>;
  waitMs: number;
  pollMs: number;
  practiceOtp: boolean;
  /** Aborts when the job times out or the worker shuts down: stop polling and throw the signal's reason. */
  signal?: AbortSignal;
};

const MAX_POLL_FAILURES = 5;
// An OTP is digits (iPGRS sends 5 or 6); anything else is noise and must not consume the one-time ack.
export const isPlausibleOtp = (v: unknown): v is string => typeof v === "string" && /^[0-9]{4,8}$/.test(v.trim());

/** Sleeps, but wakes at once when the signal aborts. */
const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (signal?.aborted) return resolve();
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); signal?.removeEventListener("abort", done); resolve(); }
  signal?.addEventListener("abort", done, { once: true });
});

export function createCitizen({ job, complaint, profile, answers }: ClaimedJob, deps: CitizenDeps): Citizen {
  const { queue } = deps;

  async function waitFor<T>(check: (requests: PolledRequest[]) => T | undefined): Promise<T> {
    const deadline = Date.now() + deps.waitMs;
    let failures = 0;
    for (;;) {
      if (deps.signal?.aborted) throw deps.signal.reason;
      let polled: Awaited<ReturnType<JobQueue["pollInfo"]>>;
      try {
        polled = await queue.pollInfo(job.id);
        failures = 0;
      } catch (e) {
        // One dropped request must not throw away a 15 minute wait; a lasting outage still ends it.
        if (++failures >= MAX_POLL_FAILURES) throw e;
        await sleep(deps.pollMs, deps.signal);
        continue;
      }
      if (polled.state !== "needs_you") throw new NoAnswerError("cancelled");
      const value = check(polled.requests);
      if (value !== undefined) return value;
      if (Date.now() >= deadline) {
        await queue.closeRequests(job.id).catch(() => {}); // the timeout is the outcome, whatever this call does
        throw new NoAnswerError("timeout");
      }
      await sleep(deps.pollMs, deps.signal);
    }
  }

  async function resume(fields: string[]) {
    await queue.setState(job.id, "filing");
    await queue.addStep(job.id, "resumed", { fields });
  }

  async function ask(specs: InfoRequestSpec[]) {
    await queue.requestInfo(job.id, specs);
    await deps.notify(specs.some((s) => s.field === "submit_approval") ? "approval" : "needsInfo");
    const got = await waitFor((requests) => {
      const latest = specs.map((s) => requests.filter((r) => r.field === s.field).at(-1));
      if (latest.some((r) => r?.status === "expired")) throw new NoAnswerError("cancelled");
      if (!latest.every((r) => r?.status === "answered" && r.answer)) return undefined;
      return Object.fromEntries(latest.map((r) => [r!.field, r!.answer!]));
    });
    await resume(specs.map((s) => s.field));
    return got;
  }

  return {
    profile: profile ?? { full_name: null, mobile: null, language: "en" },
    answers: answers ?? {},
    practiceOtp: deps.practiceOtp,

    ask,

    async showLive(png) {
      await queue.uploadScreenshot(`${complaint.user_id}/${complaint.id}/${job.id}-live.png`, png);
    },

    async approve({ mode, fields, screenshot }) {
      const screenshotPath = `${complaint.user_id}/${complaint.id}/${job.id}-review.png`;
      await queue.uploadScreenshot(screenshotPath, screenshot);
      const got = await ask([{
        field: "submit_approval", kind: "choice", label: "Submit this complaint?",
        reason: "Check what we filled in. Nothing is submitted until you allow it.",
        options: [{ value: "submit", label: "Submit" }], preview: { mode, screenshotPath, fields },
      }]);
      if (got.submit_approval !== "submit") throw new NoAnswerError("cancelled");
      await queue.addStep(job.id, "approved");
    },

    async askOtp(spec: InfoRequestSpec) {
      const channel = await queue.openOtpChannel();
      try {
        let otp: string | undefined;
        const listen = () => void channel.next().then((v) => { if (isPlausibleOtp(v)) otp = v.trim(); else listen(); });
        listen();
        await queue.requestInfo(job.id, [spec], channel.name);
        await deps.notify(deps.practiceOtp ? "otpPractice" : "otp");
        const value = await waitFor(() => otp);
        await resume([spec.field]);
        return value;
      } finally {
        await channel.close().catch(() => {});
        await queue.closeRequests(job.id).catch(() => {}); // expires leftovers and the stale otp_channel
      }
    },
  };
}
