import { chromium, type Browser } from "playwright";
import { hostname } from "node:os";
import { createCitizen } from "./citizen.ts";
import { loadConfig } from "./config.ts";
import { createNotifier, pushMessage } from "./notify.ts";
import { IpgrsFiler } from "./portals/ipgrs/filer.ts";
import { SupabaseJobQueue } from "./queue.ts";
import { processJob, type RunnerDeps } from "./runner.ts";
import type { ClaimedJob } from "./types.ts";

// Composition root: the only file that reads the environment. Polls filing_jobs (TRD decision 4).

const env = (name: string, fallback?: string): string => process.env[name] || fallback || "";

// One shutdown signal for the whole process: SIGTERM/SIGINT abort the current job (which is released back to the
// queue) and wake the idle sleep, then the process exits cleanly.
const shutdown = new AbortController();
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => shutdown.abort());
// A stray rejection must never take the worker down silently, nor leave it half-alive.
process.on("unhandledRejection", (e) => console.error("unhandled rejection:", (e as Error)?.message ?? e));

const loaded = loadConfig(process.env, hostname());
if (loaded.status === "invalid") {
  console.error(`worker settings are invalid:\n${loaded.errors.map((e) => `  - ${e}`).join("\n")}\n(see worker/.env.example)`);
  process.exit(1);
}
// Graceful degradation: without its settings the worker says what is missing and waits, instead of
// crashing or restart-looping (e.g. `docker compose --profile worker up` on a clean clone).
if (loaded.status === "disabled") {
  console.log(`filing disabled: ${loaded.missing.join(", ")} not set (see worker/.env.example)`);
  await new Promise<void>((resolve) => shutdown.signal.addEventListener("abort", () => resolve(), { once: true }));
  process.exit(0);
}
const cfg = loaded.config;

const sleep = (ms: number) => new Promise<void>((resolve) => {
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); shutdown.signal.removeEventListener("abort", done); resolve(); }
  shutdown.signal.addEventListener("abort", done, { once: true });
});

const queue = new SupabaseJobQueue(cfg.supabaseUrl, cfg.publishableKey, cfg.workerJwt, cfg.workerId);

// One Chromium for all jobs, relaunched if it crashed or was killed (the next job would otherwise fail forever).
let browser: Browser | undefined;
async function getBrowser(): Promise<Browser> {
  if (!browser?.isConnected()) {
    browser = await chromium.launch({ headless: cfg.headless });
    browser.on("disconnected", () => console.error("browser disconnected"));
  }
  return browser;
}
const filers = new Map([["karnataka_ipgrs", new IpgrsFiler(getBrowser, { mode: cfg.submitMode })]]);
const notifier = createNotifier(env, console.log, (tokens) => queue.dropPushTokens(tokens));
const send = async (c: ClaimedJob, kind: Parameters<typeof pushMessage>[1], reason?: string) =>
  notifier.send(c.push_tokens ?? [], pushMessage(c.profile?.language ?? "en", kind, `/complaint/${c.complaint.id}`, { reason }));
const deps: RunnerDeps = {
  queue, filers, notify: send, shutdown: shutdown.signal,
  timeoutMs: cfg.jobTimeoutMs, // working time; waiting for the user is excluded
  citizenFor: (c, signal) => createCitizen(c, {
    queue, notify: (kind) => send(c, kind), signal,
    waitMs: cfg.answerWaitMs, pollMs: 3000,
    practiceOtp: cfg.submitMode === "rehearsal" && cfg.practiceOtp,
  }),
};

const modeNote = cfg.submitMode === "live"
  ? "LIVE: approved complaints are submitted to the government portal"
  : "rehearsal: recorded portal, nothing is submitted";
console.log(`filing worker started (${modeNote}), polling every ${cfg.pollMs} ms; web push ${env("VAPID_PRIVATE_KEY") ? "on" : "off"}`);

while (!shutdown.signal.aborted) {
  try {
    const reaped = await queue.reapLost().catch((e) => { console.error("reaper error:", (e as Error).message); return 0; });
    if (reaped) console.log(`reaper: failed ${reaped} lost job(s)`);
    if (shutdown.signal.aborted) break;
    const claimed = await queue.claim();
    if (claimed) {
      console.log(`job ${claimed.job.id}: complaint ${claimed.complaint.id} (${claimed.complaint.category})`);
      await processJob(claimed, deps);
      continue;
    }
  } catch (e) {
    console.error("poll error:", (e as Error).message);
  }
  await sleep(cfg.pollMs);
}
await browser?.close().catch(() => {});
console.log("filing worker stopped");
process.exit(0); // realtime sockets may keep the event loop alive
