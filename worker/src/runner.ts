import { NoAnswerError, PermanentError, type Citizen, type ClaimedJob, type FilingResult, type JobQueue, type PortalFiler } from "./types.ts";

// Processes one claimed job: fill, ask the user for what is missing (TRD decision 24), show them what was filled
// and submit only with their permission (TRD decision 33). Once Submit may have been pressed the job is never
// retried or released: an error from then on means nobody knows whether the portal took it.
// Only a live submit has a ticket; a rehearsal ends Filed without one.

export type RunnerDeps = {
  queue: JobQueue;
  filers: Map<string, PortalFiler>;
  /** Files on any other portal (the AI browser agent); without it those jobs fail with portal_not_supported. */
  anyPortal?: PortalFiler;
  /** The citizen a filer may ask; without it the filer stops at the first page that needs them.
   *  `signal` aborts when the job times out or the worker shuts down: stop waiting then. */
  citizenFor?: (claimed: ClaimedJob, signal: AbortSignal) => Citizen;
  /** Tells the user how it ended (push notification). */
  notify?: (claimed: ClaimedJob, kind: "done" | "submitted" | "failed" | "noAnswer", reason?: string) => Promise<void>;
  log?: (m: string) => void;
  /** Overall working time per job (default 5 min); time spent waiting for the user does not count. */
  timeoutMs?: number;
  /** How often the lease is renewed during long browser steps (default 60 s). */
  heartbeatMs?: number;
  /** Aborts when the worker is shutting down: the job is released back to the queue. */
  shutdown?: AbortSignal;
  /** How long to wait for the filer to close its browser after an abort (default 10 s). */
  closeGraceMs?: number;
};

class JobTimeout extends Error {
  constructor() { super("job_timeout"); }
}
class WorkerShutdown extends Error {
  constructor() { super("worker_shutdown"); }
}

export type PollDeps = {
  claim: () => Promise<ClaimedJob | null>;
  process: (claimed: ClaimedJob) => Promise<unknown>;
  /** Runs before each claim, e.g. failing jobs whose worker died. */
  before?: () => Promise<void>;
  concurrency: number;
  pollMs: number;
  shutdown: AbortSignal;
  log?: (m: string) => void;
};

/** Claims and works on up to `concurrency` jobs at once until shutdown, then waits for the running ones to settle. */
export async function pollJobs({ claim, process: work, before, concurrency, pollMs, shutdown, log = console.error }: PollDeps): Promise<void> {
  const running = new Set<Promise<void>>();
  while (!shutdown.aborted) {
    if (running.size < concurrency) {
      try {
        await before?.();
        const claimed = shutdown.aborted ? null : await claim();
        if (claimed) {
          const job: Promise<void> = work(claimed)
            .then(() => {}, (e) => log(`job ${claimed.job.id}: ${(e as Error).message}`))
            .finally(() => running.delete(job));
          running.add(job);
          continue;
        }
      } catch (e) {
        log(`poll error: ${(e as Error).message}`);
      }
    }
    // wake for the next poll, for a freed slot, or for shutdown
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake = () => {};
    const pause = new Promise<void>((resolve) => { wake = resolve; timer = setTimeout(resolve, pollMs); });
    shutdown.addEventListener("abort", wake, { once: true });
    if (!shutdown.aborted) await Promise.race([pause, ...(running.size >= concurrency ? running : [])]);
    clearTimeout(timer);
    shutdown.removeEventListener("abort", wake);
  }
  await Promise.all(running);
}

export async function processJob(claimed: ClaimedJob, deps: RunnerDeps): Promise<"done" | "failed" | "retry"> {
  const { job, complaint } = claimed;
  const { queue, log = console.log } = deps;
  // Never throws, even when the notifier does so synchronously: a lost push must not change how a job ends.
  const tell = async (kind: "done" | "submitted" | "failed" | "noAnswer", reason?: string) => {
    try { await deps.notify?.(claimed, kind, reason); } catch (e) { log(`notify: ${(e as Error).message}`); }
  };
  const fail = async (error: string) => {
    await queue.addStep(job.id, "failed", { reason: error });
    await queue.setState(job.id, "failed", { error });
    await tell(error === "user_did_not_answer" ? "noAnswer" : "failed", error);
    log(`job ${job.id}: failed (${error})`);
    return "failed" as const;
  };

  if (job.mode !== "dry_run") return fail("submit_mode_disabled");
  const filer = complaint.portal_id ? deps.filers.get(complaint.portal_id) ?? deps.anyPortal : undefined;
  if (!filer) return fail("portal_not_supported");

  // Working-time budget: waiting for the user (citizen.ask/askOtp) is paused time, not counted.
  const timeoutMs = deps.timeoutMs ?? 5 * 60_000;
  const started = Date.now();
  let waited = 0;
  let waiting = 0; // nesting depth, and the time the current wait began
  let waitStart = 0;
  let completed = false; // the complaint reached its final state: later errors must not undo that
  let submitting = false; // Submit may have been pressed
  const abort = new AbortController();
  const paused = async <T>(f: () => Promise<T>): Promise<T> => {
    if (waiting++ === 0) waitStart = Date.now();
    try { return await f(); } finally { if (--waiting === 0) waited += Date.now() - waitStart; }
  };
  const onShutdown = () => abort.abort(new WorkerShutdown());
  if (deps.shutdown?.aborted) onShutdown(); else deps.shutdown?.addEventListener("abort", onShutdown, { once: true });
  const aborted = new Promise<never>((_, reject) => {
    const settle = () => reject(abort.signal.reason);
    if (abort.signal.aborted) settle(); else abort.signal.addEventListener("abort", settle, { once: true });
  });
  aborted.catch(() => {}); // only ever observed through the race below
  const timer = setInterval(() => {
    if ((waiting ? waitStart : Date.now()) - started - waited > timeoutMs) abort.abort(new JobTimeout());
  }, Math.max(10, Math.min(1000, timeoutMs / 4)));
  // Renews the lease (worker_poll_info does) so a long step is not reclaimed while it is still working.
  const beat = setInterval(() => { queue.pollInfo(job.id).catch((e) => log(`heartbeat: ${(e as Error).message}`)); }, deps.heartbeatMs ?? 60_000);
  let run: Promise<FilingResult> | undefined;

  try {
    const rawCitizen = deps.citizenFor?.(claimed, abort.signal);
    const citizen: Citizen | undefined = rawCitizen && {
      ...rawCitizen,
      ask: (specs) => paused(() => rawCitizen.ask(specs)),
      askOtp: (spec) => paused(() => rawCitizen.askOtp(spec)),
      approve: (review) => paused(() => rawCitizen.approve(review)),
    };
    run = filer.file(complaint, async (code) => {
      if (code === "submitting") {
        // The database records this step itself and from now on hands the job to nobody else. A filer that is
        // told no (cancelled, timed out) must not press Submit, so this throws instead of staying quiet.
        abort.signal.throwIfAborted();
        await queue.markSubmitting(job.id);
        submitting = true;
        abort.signal.throwIfAborted();
        return;
      }
      if (!abort.signal.aborted) await queue.addStep(job.id, code, { portal: filer.portalId });
    }, citizen, abort.signal);
    const result = await Promise.race([run, aborted]);
    clearInterval(timer); // the work is over; the time budget no longer applies
    let screenshotPath: string | undefined;
    if (result.screenshot) {
      const path = `${complaint.user_id}/${complaint.id}/${job.id}.png`;
      try {
        await queue.uploadScreenshot(path, result.screenshot);
        screenshotPath = path;
      } catch (e) {
        if (!submitting) throw e;
        log(`job ${job.id}: ${(e as Error).message}`); // a picture is evidence, never the outcome
      }
    }
    if (!result.ok) {
      await queue.addStep(job.id, "failed", { reason: result.reason });
      await queue.setState(job.id, "failed", { error: result.reason, screenshotPath });
      completed = true;
      await tell("failed", result.reason);
      log(`job ${job.id}: stopped (${result.reason})`);
      return "failed";
    }
    if (result.submitted === "live") {
      log(`job ${job.id}: the portal accepted it, ticket ${result.ticket}`); // first, so the number is never lost
      const record = () => queue.setState(job.id, "filed", { ticket: result.ticket, screenshotPath });
      await record().catch(record); // shortcut: one immediate retry; the log above is the fallback
      completed = true;
      await queue.addStep(job.id, "submitted", { portal: filer.portalId, ticket: result.ticket }).catch((e) => log(`step: ${(e as Error).message}`));
      await tell("submitted");
      return "done";
    }
    await queue.addStep(job.id, result.submitted === "simulated" ? "submit_simulated" : "dry_run_complete", { portal: filer.portalId });
    await queue.setState(job.id, "filed", { screenshotPath });
    completed = true;
    await tell("done");
    log(`job ${job.id}: ${result.submitted === "simulated" ? "rehearsal submitted, nothing was sent" : "form filled, not submitted"}`);
    return "done";
  } catch (e) {
    if (completed) { log(`job ${job.id}: ignored error after completion: ${(e as Error).message}`); return "done"; }
    // Make sure the browser is closed before the job is settled or the next one starts.
    if (abort.signal.aborted) await settleAfterAbort(run, deps.closeGraceMs ?? 10_000);
    if (submitting) {
      log(`job ${job.id}: error after Submit may have been pressed (${String((e as Error)?.message ?? e).slice(0, 300)})`);
      return fail("submit_outcome_unknown");
    }
    if (e instanceof WorkerShutdown) {
      // SIGTERM: give the job back so another worker (or this one after restart) picks it up at once.
      if (job.attempts < job.max_attempts) {
        await queue.release(job.id, "worker_shutdown");
        log(`job ${job.id}: released on shutdown`);
        return "retry";
      }
      return fail("worker_shutdown");
    }
    if (e instanceof JobTimeout) return fail("job_timeout");
    if (e instanceof NoAnswerError) {
      // Cancelled: the app already moved the complaint back to drafted and closed the job.
      if (e.why === "cancelled") { log(`job ${job.id}: cancelled by the user while waiting`); return "failed"; }
      if (e.why === "rejected") return fail("otp_rejected");
      return fail("user_did_not_answer");
    }
    // Permanent: retrying cannot help (bad data, the portal's form changed). Fail right away.
    if (e instanceof PermanentError) return fail(e.message.slice(0, 300));
    // Unexpected (browser crash, network): retry while attempts remain, then fail (PRD: at most two retries).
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
    deps.shutdown?.removeEventListener("abort", onShutdown);
  }
}

/** After an abort the filer closes its browser context; wait (bounded) so it is gone before moving on. */
async function settleAfterAbort(run: Promise<unknown> | undefined, graceMs: number): Promise<void> {
  if (!run) return;
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([run.catch(() => {}), new Promise<void>((r) => { t = setTimeout(r, graceMs); })]);
  clearTimeout(t);
}
