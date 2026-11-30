// Reads and validates the worker's settings from the environment. Pure (takes the env as a map) so it is testable;
// main.ts is the only caller. Messages name the variable and what is wrong, and never include a secret's value.

import type { SubmitMode } from "@bolo/shared";

export type WorkerConfig = {
  supabaseUrl: string;
  publishableKey: string;
  workerJwt: string;
  workerId: string;
  pollMs: number;
  /** Complaints worked on at once: one waiting for its user's answer must not hold up the others. */
  concurrency: number;
  jobTimeoutMs: number;
  answerWaitMs: number;
  headless: boolean;
  practiceOtp: boolean;
  /** "live" submits approved complaints to the real government portal; the default only rehearses. */
  submitMode: SubmitMode;
};

export type ConfigResult =
  | { status: "ok"; config: WorkerConfig }
  /** Settings not provided at all: the worker idles and says so (e.g. `docker compose up` on a clean clone). */
  | { status: "disabled"; missing: string[] }
  /** Settings provided but wrong: the worker must refuse to start. */
  | { status: "invalid"; errors: string[] };

const REQUIRED = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "WORKER_JWT"] as const;

export function loadConfig(env: Record<string, string | undefined>, hostname = "unknown"): ConfigResult {
  const get = (k: string) => (env[k] ?? "").trim();
  const missing = REQUIRED.filter((k) => !get(k));
  // Any required setting absent means "not configured" (docker-compose always provides SUPABASE_URL, so a clean
  // clone has only that): idle with a clear message instead of crash-looping.
  if (missing.length) return { status: "disabled", missing: [...missing] };
  const errors: string[] = [];

  const url = get("SUPABASE_URL");
  if (url) {
    try {
      const u = new URL(url);
      if (u.protocol !== "http:" && u.protocol !== "https:") errors.push("SUPABASE_URL must start with http:// or https://");
    } catch {
      errors.push("SUPABASE_URL is not a valid URL");
    }
  }
  const jwt = get("WORKER_JWT");
  if (jwt && jwt.split(".").length !== 3) errors.push("WORKER_JWT is not a JWT (expected three dot-separated parts)");

  const int = (name: string, fallback: number, min: number, max: number): number => {
    const raw = get(name);
    if (!raw) return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) {
      errors.push(`${name} must be a whole number between ${min} and ${max} (got "${raw.slice(0, 20)}")`);
      return fallback;
    }
    return n;
  };
  const flag = (name: string, fallback: boolean, off: string, on: string): boolean => {
    const raw = get(name).toLowerCase();
    if (!raw) return fallback;
    if (raw === off) return false;
    if (raw === on) return true;
    errors.push(`${name} must be "${on}" or "${off}" (got "${raw.slice(0, 20)}")`);
    return fallback;
  };

  const config: WorkerConfig = {
    supabaseUrl: url,
    publishableKey: get("SUPABASE_PUBLISHABLE_KEY"),
    workerJwt: jwt,
    workerId: get("WORKER_ID") || `worker-${hostname}`,
    pollMs: int("POLL_MS", 3000, 100, 600_000),
    concurrency: int("CONCURRENCY", 3, 1, 10),
    jobTimeoutMs: int("JOB_TIMEOUT_MS", 5 * 60_000, 1000, 6 * 60 * 60_000),
    answerWaitMs: int("ANSWER_WAIT_MS", 15 * 60_000, 1000, 24 * 60 * 60_000),
    headless: flag("HEADLESS", true, "false", "true"),
    practiceOtp: flag("PRACTICE_OTP", true, "off", "on"),
    submitMode: flag("SUBMIT_MODE", false, "rehearsal", "live") ? "live" : "rehearsal",
  };
  return errors.length ? { status: "invalid", errors } : { status: "ok", config };
}
