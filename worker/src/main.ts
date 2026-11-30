import { chromium } from "playwright";
import { hostname } from "node:os";
import { createCitizen } from "./citizen.ts";
import { createNotifier, pushMessage } from "./notify.ts";
import { IpgrsFiler } from "./portals/ipgrs/filer.ts";
import { SupabaseJobQueue } from "./queue.ts";
import { processJob, type RunnerDeps } from "./runner.ts";
import type { ClaimedJob } from "./types.ts";

// Composition root: the only file that reads the environment. Polls filing_jobs (TRD decision 4).

const env = (name: string, fallback?: string): string => process.env[name] || fallback || "";

// Graceful degradation: without its settings the worker says what is missing and waits, instead of
// crashing or restart-looping (e.g. `docker compose --profile worker up` on a clean clone).
const missing = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "WORKER_JWT"].filter((k) => !process.env[k]);
if (missing.length) {
  console.log(`filing disabled: ${missing.join(", ")} not set (see worker/.env.example)`);
  const keepAlive = setInterval(() => {}, 60 * 60 * 1000); // waits until stopped
  await new Promise<void>((resolve) => {
    for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => resolve());
  });
  clearInterval(keepAlive);
  process.exit(0);
}

const queue = new SupabaseJobQueue(
  env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), env("WORKER_JWT"), env("WORKER_ID", `worker-${hostname()}`),
);
const pollMs = Number(env("POLL_MS", "3000"));
const browser = await chromium.launch({ headless: env("HEADLESS", "true") !== "false" });
const filers = new Map([["karnataka_ipgrs", new IpgrsFiler(browser)]]);
const notifier = createNotifier(env, console.log, (tokens) => queue.dropPushTokens(tokens));
const send = (c: ClaimedJob, kind: Parameters<typeof pushMessage>[1], reason?: string) =>
  notifier.send(c.push_tokens ?? [], pushMessage(c.profile?.language ?? "en", kind, `/complaint/${c.complaint.id}`, { reason }));
const deps: RunnerDeps = {
  queue, filers, notify: send,
  timeoutMs: Number(env("JOB_TIMEOUT_MS", String(5 * 60_000))), // working time; waiting for the user is excluded
  citizenFor: (c) => createCitizen(c, {
    queue, notify: (kind) => send(c, kind),
    waitMs: Number(env("ANSWER_WAIT_MS", String(15 * 60_000))), pollMs: 3000,
    practiceOtp: env("PRACTICE_OTP", "on") !== "off",
  }),
};

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { stopping = true; });
console.log(`filing worker started (dry run only), polling every ${pollMs} ms; web push ${env("VAPID_PRIVATE_KEY") ? "on" : "off"}`);

while (!stopping) {
  try {
    const reaped = await queue.reapLost().catch((e) => { console.error("reaper error:", (e as Error).message); return 0; });
    if (reaped) console.log(`reaper: failed ${reaped} lost job(s)`);
    const claimed = await queue.claim();
    if (claimed) {
      console.log(`job ${claimed.job.id}: complaint ${claimed.complaint.id} (${claimed.complaint.category})`);
      await processJob(claimed, deps);
      continue;
    }
  } catch (e) {
    console.error("poll error:", (e as Error).message);
  }
  await new Promise((r) => setTimeout(r, pollMs));
}
await browser.close();
console.log("filing worker stopped");
