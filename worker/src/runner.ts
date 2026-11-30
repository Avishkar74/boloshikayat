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
  notify?: (claimed: ClaimedJob, kind: "done" | "failed" | "noAnswer", reason?: string) => Promise<void>;
  log?: (m: string) => void;
  /** Overall working time per job (default 5 min); time spent waiting for the user does not count. */
  timeoutMs?: number;
  /** How often the lease is renewed during long browser steps (default 60 s). */
  heartbeatMs?: number;
};

class JobTimeout extends Error {
  constructor() { super("job_timeout"); }
}

export async function processJob(claimed: ClaimedJob, deps: RunnerDeps): Promise<"done" | "failed" | "retry"> {
  const { job, complaint } = claimed;
  const { queue, log = console.log } = deps;
  const tell = (kind: "done" | "failed" | "noAnswer", reason?: string) => deps.notify?.(claimed, kind, reason).catch((e) => log(`notify: ${(e as Error).message}`));
  const fail = async (error: string) => {
    await queue.addStep(job.id, "failed", { reason: error });
    await queue.setState(job.id, "failed", { error });
    await tell(error === "user_did_not_answer" ? "noAnswer" : "failed", error);
    log(`job ${job.id}: failed (${error})`);
    return "failed" as const;
  };

  if (job.mode !== "dry_run") return fail("submit_mode_disabled");
  const filer = complaint.portal_id ? deps.filers.get(complaint.portal_id) : undefined;
  if (!filer) return fail("portal_not_supported");

  // Working-time budget: waiting for the user (citizen.ask/askOtp) is paused time, not counted.
  const timeoutMs = deps.timeoutMs ?? 5 * 60_000;
  const started = Date.now();
  let waited = 0;
  let waitStart: number | null = null;
  let over = false;
  const paused = async <T>(f: () => Promise<T>): Promise<T> => {
    waitStart = Date.now();
    try { return await f(); } finally { waited += Date.now() - waitStart!; waitStart = null; }
  };
  const rawCitizen = deps.citizenFor?.(claimed);
  const citizen: Citizen | undefined = rawCitizen && {
    ...rawCitizen,
    ask: (specs) => paused(() => rawCitizen.ask(specs)),
    askOtp: (spec) => paused(() => rawCitizen.askOtp(spec)),
  };
  let timer: ReturnType<typeof setInterval> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setInterval(() => {
      if ((waitStart ?? Date.now()) - started - waited > timeoutMs) { over = true; reject(new JobTimeout()); }
    }, Math.max(10, Math.min(1000, timeoutMs / 4)));
  });
  deadline.catch(() => {});
  // Renews the lease (worker_poll_info does) so a long step is not reclaimed while it is still working.
  const beat = setInterval(() => { queue.pollInfo(job.id).catch((e) => log(`heartbeat: ${(e as Error).message}`)); }, deps.heartbeatMs ?? 60_000);

  try {
    const result = await Promise.race([
      filer.dryRun(complaint, async (code) => { if (!over) await queue.addStep(job.id, code, { portal: filer.portalId }); }, citizen),
      deadline,
    ]);
    const shotPath = `${complaint.user_id}/${complaint.id}/${job.id}.png`;
    if (result.screenshot) await queue.uploadScreenshot(shotPath, result.screenshot);
    if (!result.ok) {
      await queue.addStep(job.id, "failed", { reason: result.reason });
      await queue.setState(job.id, "failed", { error: result.reason, screenshotPath: result.screenshot ? shotPath : undefined });
      await tell("failed", result.reason);
      log(`job ${job.id}: stopped (${result.reason})`);
      return "failed";
    }
    await queue.addStep(job.id, "dry_run_complete", { portal: filer.portalId });
    await queue.setState(job.id, "filed", { screenshotPath: shotPath });
    await tell("done");
    log(`job ${job.id}: dry run complete`);
    return "done";
  } catch (e) {
    if (e instanceof JobTimeout) return fail("job_timeout");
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
  } finally {
    clearInterval(timer);
    clearInterval(beat);
  }
}
