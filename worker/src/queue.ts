import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ClaimedJob, JobQueue } from "./types.ts";

// JobQueue over Supabase. The worker's JWT carries role=filing_worker, which can only call the worker
// RPCs and upload dry-run screenshots (supabase/migrations); it has no direct table access.

export class SupabaseJobQueue implements JobQueue {
  private readonly db: SupabaseClient;
  private readonly workerId: string;

  constructor(url: string, apiKey: string, workerJwt: string, workerId: string) {
    this.db = createClient(url, apiKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${workerJwt}` } },
    });
    this.workerId = workerId;
  }

  async claim(): Promise<ClaimedJob | null> {
    const { data, error } = await this.db.rpc("claim_filing_job", { p_worker_id: this.workerId });
    if (error) throw new Error(`claim_filing_job: ${error.message}`);
    return (data as ClaimedJob | null) ?? null;
  }

  async addStep(jobId: number, code: string, params: object = {}): Promise<void> {
    const { error } = await this.db.rpc("worker_add_step", { p_job_id: jobId, p_code: code, p_params: params });
    if (error) throw new Error(`worker_add_step: ${error.message}`);
  }

  async setState(jobId: number, state: string, extra: { reason?: string; error?: string; screenshotPath?: string } = {}) {
    const { error } = await this.db.rpc("worker_set_state", {
      p_job_id: jobId, p_state: state, p_reason: extra.reason ?? null, p_error: extra.error ?? null,
      p_screenshot_path: extra.screenshotPath ?? null,
    });
    if (error) throw new Error(`worker_set_state: ${error.message}`);
  }

  async release(jobId: number, error: string): Promise<void> {
    const res = await this.db.rpc("worker_release_job", { p_job_id: jobId, p_error: error });
    if (res.error) throw new Error(`worker_release_job: ${res.error.message}`);
  }

  async uploadScreenshot(path: string, png: Uint8Array): Promise<void> {
    const { error } = await this.db.storage.from("dry-run-screenshots").upload(path, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`screenshot upload: ${error.message}`);
  }
}
