import type { ClaimedJob, JobQueue, PortalFiler } from "./types.ts";

// Processes one claimed job. Dry run is the only mode (TRD decision 1): fill, screenshot, stop before
// the OTP gate. A dry run ends with the dry_run_complete step and the complaint in Filed with no ticket.

export type RunnerDeps = { queue: JobQueue; filers: Map<string, PortalFiler>; log?: (m: string) => void };

export async function processJob({ job, complaint }: ClaimedJob, deps: RunnerDeps): Promise<"done" | "failed" | "retry"> {
  const { queue, log = console.log } = deps;
  const fail = async (error: string) => {
    await queue.addStep(job.id, "failed", { reason: error });
    await queue.setState(job.id, "failed", { error });
    log(`job ${job.id}: failed (${error})`);
    return "failed" as const;
  };

  if (job.mode !== "dry_run") return fail("submit_mode_disabled");
  const filer = complaint.portal_id ? deps.filers.get(complaint.portal_id) : undefined;
  if (!filer) return fail("portal_not_supported");

  try {
    const result = await filer.dryRun(complaint, (code) => queue.addStep(job.id, code, { portal: filer.portalId }));
    const shotPath = `${complaint.user_id}/${complaint.id}/${job.id}.png`;
    if (result.screenshot) await queue.uploadScreenshot(shotPath, result.screenshot);
    if (!result.ok) {
      await queue.addStep(job.id, "failed", { reason: result.reason });
      await queue.setState(job.id, "failed", { error: result.reason, screenshotPath: result.screenshot ? shotPath : undefined });
      log(`job ${job.id}: stopped (${result.reason})`);
      return "failed";
    }
    await queue.addStep(job.id, "dry_run_complete", { portal: filer.portalId });
    await queue.setState(job.id, "filed", { screenshotPath: shotPath });
    log(`job ${job.id}: dry run complete`);
    return "done";
  } catch (e) {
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
