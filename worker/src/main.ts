import { chromium } from "playwright";
import { hostname } from "node:os";
import { IpgrsFiler } from "./portals/ipgrs/filer.ts";
import { SupabaseJobQueue } from "./queue.ts";
import { processJob } from "./runner.ts";

// Composition root: the only file that reads the environment. Polls filing_jobs (TRD decision 4).

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (!v) throw new Error(`${name} is not set (see worker/.env.example)`);
  return v;
}

const queue = new SupabaseJobQueue(
  env("SUPABASE_URL"), env("SUPABASE_PUBLISHABLE_KEY"), env("WORKER_JWT"), env("WORKER_ID", `worker-${hostname()}`),
);
const pollMs = Number(env("POLL_MS", "3000"));
const browser = await chromium.launch({ headless: env("HEADLESS", "true") !== "false" });
const filers = new Map([["karnataka_ipgrs", new IpgrsFiler(browser)]]);

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { stopping = true; });
console.log(`filing worker started (dry run only), polling every ${pollMs} ms`);

while (!stopping) {
  try {
    const claimed = await queue.claim();
    if (claimed) {
      console.log(`job ${claimed.job.id}: complaint ${claimed.complaint.id} (${claimed.complaint.category})`);
      await processJob(claimed, { queue, filers });
      continue;
    }
  } catch (e) {
    console.error("poll error:", (e as Error).message);
  }
  await new Promise((r) => setTimeout(r, pollMs));
}
await browser.close();
console.log("filing worker stopped");
