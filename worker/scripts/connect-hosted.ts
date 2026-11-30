// Connects the worker to the hosted project (DEVELOPMENT.md 5): asks for the project's JWT secret without
// echoing it, mints the filing_worker token, checks the project accepts it, and writes worker/.env.hosted
// (untracked). The secret is never stored or printed. Then: npm run start:hosted
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

// Both are public values: the project URL and publishable key ship in every web build.
const URL_ = process.env.SUPABASE_URL || "https://liuidllpsqzjxfbmdapl.supabase.co";
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_tUD00oJdYXlyzBT2W04tag_no7Y_CJ7";

const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
process.stdout.write("Legacy JWT secret (Supabase dashboard, Project Settings, JWT Keys). Typing is hidden: ");
const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
const secret = (await rl.question("")).trim();
rl.close();
process.stdout.write("\n");
if (secret.length < 20) {
  console.error("That is too short to be the JWT secret. Nothing was written.");
  process.exit(1);
}

const token = execFileSync(process.execPath, [fileURLToPath(new URL("./mint-worker-token.ts", import.meta.url))], {
  env: { ...process.env, SUPABASE_JWT_SECRET: secret }, encoding: "utf8",
}).trim();

// A real worker call: it fails stale jobs only, which the worker does on every poll anyway.
const res = await fetch(`${URL_}/rest/v1/rpc/worker_reap_jobs`, {
  method: "POST", headers: { apikey: KEY, authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}",
});
if (!res.ok) {
  console.error(`The project rejected the token (HTTP ${res.status}). Check that you copied the legacy JWT secret. Nothing was written.`);
  process.exit(1);
}

const local = new URL("../.env", import.meta.url);
const keep = existsSync(local)
  ? readFileSync(local, "utf8").split(/\r?\n/).filter((l) => /^(VAPID_|EXPO_ACCESS_TOKEN)/.test(l))
  : [];
const lines = [`SUPABASE_URL=${URL_}`, `SUPABASE_PUBLISHABLE_KEY=${KEY}`, `WORKER_JWT=${token}`, "POLL_MS=3000", "HEADLESS=true", ...keep];
writeFileSync(new URL("../.env.hosted", import.meta.url), `${lines.join("\n")}\n`);
console.log("Connected. worker/.env.hosted is written; the token lasts 30 days.");
console.log("Start the worker with:  npm run start:hosted --workspace worker");
if (!keep.some((l) => /^VAPID_PRIVATE_KEY=./.test(l))) console.log("Note: no VAPID keys in worker/.env, so web push will be off.");
