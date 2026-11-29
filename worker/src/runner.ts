import { NoAnswerError, type Citizen, type ClaimedJob, type JobQueue, type PortalFiler } from "./types.ts";

// Processes one claimed job. Dry run is the only mode (TRD decision 1): fill, ask the user for what is
// missing (TRD decision 24), screenshot, stop before Send OTP and Submit. A dry run ends with the
// dry_run_complete step and the complaint in Filed with no ticket.

export type RunnerDeps = {
  queue: JobQueue;
  filers: Map<string, PortalFiler>;
  /** The citizen a filer may ask; without it the filer stops at the first page that needs them. */
  citizenFor?: (claimed: ClaimedJob) => Citizen;
  /** Tells the user how it ended (push notification). */
  notify?: (claimed: ClaimedJob, kind: "done" | "failed") => Promise<void>;
  log?: (m: string) => void;
};

export async function processJob(claimed: ClaimedJob, deps: RunnerDeps): Promise<"done" | "failed" | "retry"> {
  const { job, complaint } = claimed;
  const { queue, log = console.log } = deps;
  const tell = (kind: "done" | "failed") => deps.notify?.(claimed, kind).catch((e) => log(`notify: ${(e as Error).message}`));
  const fail = async (error: string) => {
    await queue.addStep(job.id, "failed", { reason: error });
    await queue.setState(job.id, "failed", { error });
    await tell("failed");
    log(`job ${job.id}: failed (${error})`);
    return "failed" as const;
  };

  if (job.mode !== "dry_run") return fail("submit_mode_disabled");
  const filer = complaint.portal_id ? deps.filers.get(complaint.portal_id) : undefined;
  if (!filer) return fail("portal_not_supported");

  try {
    const result = await filer.dryRun(complaint, (code) => queue.addStep(job.id, code, { portal: filer.portalId }), deps.citizenFor?.(claimed));
    const shotPath = `${complaint.user_id}/${complaint.id}/${job.id}.png`;
    if (result.screenshot) await queue.uploadScreenshot(shotPath, result.screenshot);
    if (!result.ok) {
      await queue.addStep(job.id, "failed", { reason: result.reason });
      await queue.setState(job.id, "failed", { error: result.reason, screenshotPath: result.screenshot ? shotPath : undefined });
      await tell("failed");
      log(`job ${job.id}: stopped (${result.reason})`);
      return "failed";
    }
    await queue.addStep(job.id, "dry_run_complete", { portal: filer.portalId });
    await queue.setState(job.id, "filed", { screenshotPath: shotPath });
    await tell("done");
    log(`job ${job.id}: dry run complete`);
    return "done";
  } catch (e) {
    if (e instanceof NoAnswerError) {
      // Cancelled: the app already moved the complaint back to drafted and closed the job.
      if (e.why === "cancelled") { log(`job ${job.id}: cancelled by the user while waiting`); return "failed"; }
      return fail("user_did_not_answer");
    }
    // Unexpected (browser crash, timeout): retry while attempts remain, then fail (PRD: at most two retries).
    const error = String((e as Error)?.message ?? e).slice(0, 300);
    if (job.attempts < job.max_attempts) {
      await queue.release(job.id, error);
      log(`job ${job.id}: attempt ${job.attempts} failed, will retry (${error})`);
      return "retry";
    }
    return fail(`unexpected_error: ${error}`);
  }
}
