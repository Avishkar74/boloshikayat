import type { InfoRequestSpec } from "@bolo/shared";
import { NoAnswerError, type Citizen, type ClaimedJob, type JobQueue, type PolledRequest } from "./types.ts";

// Builds the Citizen a filer talks to for one job (TRD decision 24): asking moves the complaint to Needs you
// and notifies the user; the worker then polls (keeping its lease) until every answer is in, the user
// cancels, or the wait times out. Answers resume the complaint to Filing.

export type CitizenDeps = {
  queue: JobQueue;
  /** Sends the user a notification of this kind (text in their language, opening the complaint). */
  notify: (kind: "needsInfo" | "otp" | "otpPractice") => Promise<void>;
  waitMs: number;
  pollMs: number;
  practiceOtp: boolean;
};

export const PRACTICE_REJECTED_OTP = "000000";
const MAX_OTP_RETRIES = 2;
const OTP_RETRY_REASON = "That code was not accepted. Enter the newest code.";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createCitizen({ job, profile, answers }: ClaimedJob, deps: CitizenDeps): Citizen {
  const { queue } = deps;

  async function waitFor<T>(check: (requests: PolledRequest[]) => T | undefined): Promise<T> {
    const deadline = Date.now() + deps.waitMs;
    for (;;) {
      const polled = await queue.pollInfo(job.id);
      if (polled.state !== "needs_you") throw new NoAnswerError("cancelled");
      const value = check(polled.requests);
      if (value !== undefined) return value;
      if (Date.now() >= deadline) {
        await queue.closeRequests(job.id);
        throw new NoAnswerError("timeout");
      }
      await sleep(deps.pollMs);
    }
  }

  async function resume(fields: string[]) {
    await queue.setState(job.id, "filing");
    await queue.addStep(job.id, "resumed", { fields });
  }

  return {
    profile: profile ?? { full_name: null, mobile: null, language: "en" },
    answers: answers ?? {},
    practiceOtp: deps.practiceOtp,

    async ask(specs: InfoRequestSpec[]) {
      await queue.requestInfo(job.id, specs);
      await deps.notify("needsInfo");
      const got = await waitFor((requests) => {
        const latest = specs.map((s) => requests.filter((r) => r.field === s.field).at(-1));
        if (latest.some((r) => r?.status === "expired")) throw new NoAnswerError("cancelled");
        if (!latest.every((r) => r?.status === "answered" && r.answer)) return undefined;
        return Object.fromEntries(latest.map((r) => [r!.field, r!.answer!]));
      });
      await resume(specs.map((s) => s.field));
      return got;
    },

    async askOtp(spec: InfoRequestSpec) {
      const channel = await queue.openOtpChannel();
      try {
        for (let attempt = 0; ; attempt++) {
          let otp: string | undefined;
          void channel.next().then((v) => { otp = v; });
          await queue.requestInfo(job.id, [attempt ? { ...spec, reason: OTP_RETRY_REASON } : spec], channel.name);
          await deps.notify(deps.practiceOtp ? "otpPractice" : "otp");
          const value = await waitFor(() => otp);
          // Practice mode simulates the portal rejecting a code so the retry path can be demoed.
          if (deps.practiceOtp && value === PRACTICE_REJECTED_OTP && attempt < MAX_OTP_RETRIES) continue;
          if (deps.practiceOtp && value === PRACTICE_REJECTED_OTP) throw new NoAnswerError("cancelled");
          await resume([spec.field]);
          return value;
        }
      } finally {
        await channel.close();
        await queue.closeRequests(job.id).catch(() => {}); // expires leftovers and the stale otp_channel
      }
    },
  };
}
