import { chromium, type Browser } from "playwright";
import { hostname } from "node:os";
import { createCitizen } from "./citizen.ts";
import { loadConfig } from "./config.ts";
import { startHeartbeat } from "./heartbeat.ts";
import { createNotifier, pushMessage } from "./notify.ts";
import { AgentFiler, withAgentFallback } from "./portals/agent/filer.ts";
import { geminiModel } from "./portals/agent/model.ts";
import { IpgrsFiler } from "./portals/ipgrs/filer.ts";
import { SupabaseJobQueue } from "./queue.ts";
import { pollJobs, processJob, type RunnerDeps } from "./runner.ts";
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

const queue = new SupabaseJobQueue(cfg.supabaseUrl, cfg.publishableKey, cfg.workerJwt, cfg.workerId);

// One Chromium for all jobs, relaunched if it crashed or was killed (the next job would otherwise fail forever).
let browser: Browser | undefined;
let launching: Promise<Browser> | undefined; // jobs asking at the same time share one launch
async function getBrowser(): Promise<Browser> {
  if (browser?.isConnected()) return browser;
  launching ??= chromium.launch({ headless: cfg.headless }).then((b) => {
    b.on("disconnected", () => console.error("browser disconnected"));
    return (browser = b);
  }).finally(() => { launching = undefined; });
  return launching;
}
// The AI browser agent asks Gemini for each step; without the key only Karnataka iPGRS potholes are filed.
const agent = env("GEMINI_API_KEY") ? new AgentFiler(getBrowser, geminiModel(env("GEMINI_API_KEY"), env("GEMINI_MODEL") || undefined), { mode: cfg.submitMode, log: console.log }) : undefined;
if (!agent) console.log("AI browser agent off: GEMINI_API_KEY is not set, so only Karnataka iPGRS potholes are filed");
const ipgrs = new IpgrsFiler(getBrowser, { mode: cfg.submitMode });
const filers = new Map([["karnataka_ipgrs", agent ? withAgentFallback(ipgrs, agent) : ipgrs]]);
const notifier = createNotifier(env, console.log, (tokens) => queue.dropPushTokens(tokens));
const send = async (c: ClaimedJob, kind: Parameters<typeof pushMessage>[1], reason?: string) =>
  notifier.send(c.push_tokens ?? [], pushMessage(c.profile?.language ?? "en", kind, `/complaint/${c.complaint.id}`, { reason }));
const deps: RunnerDeps = {
  queue, filers, anyPortal: agent, notify: send, shutdown: shutdown.signal,
  timeoutMs: cfg.jobTimeoutMs, // working time; waiting for the user is excluded
  citizenFor: (c, signal) => createCitizen(c, {
    queue, notify: (kind) => send(c, kind), signal,
    waitMs: cfg.answerWaitMs, pollMs: 3000,
    practiceOtp: cfg.submitMode === "rehearsal" && cfg.practiceOtp,
  }),
};

const modeNote = cfg.submitMode === "live"
  ? "LIVE: approved complaints are submitted to the government portal"
  : agent ? "rehearsal: nothing is submitted; the AI agent opens real portals" : "rehearsal: recorded portal, nothing is submitted";
console.log(`filing worker started (${modeNote}), polling every ${cfg.pollMs} ms, up to ${cfg.concurrency} at once; web push ${env("VAPID_PRIVATE_KEY") ? "on" : "off"}`);

startHeartbeat({ beat: () => queue.beat(), intervalMs: 15_000, signal: shutdown.signal });
await pollJobs({
  concurrency: cfg.concurrency, pollMs: cfg.pollMs, shutdown: shutdown.signal,
  before: async () => {
    const reaped = await queue.reapLost().catch((e) => { console.error("reaper error:", (e as Error).message); return 0; });
    if (reaped) console.log(`reaper: failed ${reaped} lost job(s)`);
  },
  claim: () => queue.claim(),
  process: (claimed) => {
    console.log(`job ${claimed.job.id}: complaint ${claimed.complaint.id} (${claimed.complaint.category})`);
    return processJob(claimed, deps);
  },
});
await browser?.close().catch(() => {});
console.log("filing worker stopped");
process.exit(0); // realtime sockets may keep the event loop alive
