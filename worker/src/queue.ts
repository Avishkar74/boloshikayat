import type { InfoRequestSpec } from "@bolo/shared";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { isPlausibleOtp } from "./citizen.ts";
import type { ClaimedJob, JobQueue, OtpChannel, PolledRequest } from "./types.ts";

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
    this.db.realtime.setAuth(workerJwt);
    this.workerId = workerId;
  }

  async claim(): Promise<ClaimedJob | null> {
    const { data, error } = await this.db.rpc("claim_filing_job", { p_worker_id: this.workerId });
    if (error) throw new Error(`claim_filing_job: ${error.message}`);
    return (data as ClaimedJob | null) ?? null;
  }

  /** Says this worker is alive (read by the app through filing_agent_age_seconds). */
  async beat(): Promise<void> {
    const { error } = await this.db.rpc("worker_beat", { p_worker_id: this.workerId });
    if (error) throw new Error(`worker_beat: ${error.message}`);
  }

  async addStep(jobId: number, code: string, params: object = {}): Promise<void> {
    const { error } = await this.db.rpc("worker_add_step", { p_job_id: jobId, p_code: code, p_params: params });
    if (error) throw new Error(`worker_add_step: ${error.message}`);
  }

  async setState(jobId: number, state: string, extra: { reason?: string; error?: string; screenshotPath?: string; ticket?: string } = {}) {
    const { error } = await this.db.rpc("worker_set_state", {
      p_job_id: jobId, p_state: state, p_reason: extra.reason ?? null, p_error: extra.error ?? null,
      p_screenshot_path: extra.screenshotPath ?? null, p_ticket: extra.ticket ?? null,
    });
    if (error) throw new Error(`worker_set_state: ${error.message}`);
  }

  async markSubmitting(jobId: number): Promise<void> {
    const { error } = await this.db.rpc("worker_mark_submitting", { p_job_id: jobId });
    if (error) throw new Error(`worker_mark_submitting: ${error.message}`);
  }

  async release(jobId: number, error: string): Promise<void> {
    const res = await this.db.rpc("worker_release_job", { p_job_id: jobId, p_error: error });
    if (res.error) throw new Error(`worker_release_job: ${res.error.message}`);
  }

  async reapLost(): Promise<number> {
    const { data, error } = await this.db.rpc("worker_reap_jobs");
    if (error) throw new Error(`worker_reap_jobs: ${error.message}`);
    return Number(data ?? 0);
  }

  /** Forgets push tokens the push services reported as dead. */
  async dropPushTokens(tokens: string[]): Promise<void> {
    if (!tokens.length) return;
    const { error } = await this.db.rpc("worker_drop_push_tokens", { p_tokens: tokens });
    if (error) throw new Error(`worker_drop_push_tokens: ${error.message}`);
  }

  async uploadScreenshot(path: string, png: Uint8Array): Promise<void> {
    const { error } = await this.db.storage.from("dry-run-screenshots").upload(path, png, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`screenshot upload: ${error.message}`);
  }

  async requestInfo(jobId: number, specs: InfoRequestSpec[], otpChannel?: string): Promise<void> {
    const { error } = await this.db.rpc("worker_request_info", { p_job_id: jobId, p_requests: specs, p_otp_channel: otpChannel ?? null });
    if (error) throw new Error(`worker_request_info: ${error.message}`);
  }

  async pollInfo(jobId: number) {
    const { data, error } = await this.db.rpc("worker_poll_info", { p_job_id: jobId });
    if (error) throw new Error(`worker_poll_info: ${error.message}`);
    return data as { state: "drafted" | "filing" | "needs_you" | "filed" | "failed"; requests: PolledRequest[] };
  }

  async closeRequests(jobId: number): Promise<void> {
    const { error } = await this.db.rpc("worker_close_requests", { p_job_id: jobId });
    if (error) throw new Error(`worker_close_requests: ${error.message}`);
  }

  // A public broadcast channel with a random 122-bit name, known only to this worker and (through
  // filing_jobs.otp_channel) the send-otp function. Nothing on it is stored.
  async openOtpChannel(): Promise<OtpChannel> {
    const name = `otp-${randomUUID()}`;
    const waiting: ((otp: string) => void)[] = [];
    const received: string[] = [];
    // The code is only handed on once the database confirms send-otp claimed that request for this channel
    // (worker_ack_otp); that same call is the ack send-otp waits for. A late code for a request that was
    // reopened or expired is dropped. Never log the code.
    const channel = this.db.channel(name).on("broadcast", { event: "otp" }, async ({ payload }) => {
      try {
        const p = (payload ?? {}) as { otp?: unknown; requestId?: unknown };
        const otp = typeof p.otp === "string" || typeof p.otp === "number" ? String(p.otp).trim() : "";
        const requestId = Number(p.requestId);
        // Junk must not use up the request's single ack, so check it before asking the database.
        if (!isPlausibleOtp(otp) || !Number.isSafeInteger(requestId)) return;
        const { data, error } = await this.db.rpc("worker_ack_otp", { p_request_id: requestId, p_channel: name });
        if (error || data !== true) return;
        const next = waiting.shift();
        if (next) next(otp); else received.push(otp);
      } catch {
        // A failed ack drops this code; the user can resend. Never log the payload: it is the OTP.
      }
    });
    try {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("otp channel: subscribe timed out")), 15_000);
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED") { clearTimeout(t); resolve(); }
          else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { clearTimeout(t); reject(new Error(`otp channel: ${status}`)); }
        });
      });
    } catch (e) {
      await this.db.removeChannel(channel).catch(() => {}); // do not leave a half-open subscription behind
      throw e;
    }
    return {
      name,
      next: () => (received.length ? Promise.resolve(received.shift()!) : new Promise<string>((r) => waiting.push(r))),
      close: async () => { waiting.length = 0; received.length = 0; await this.db.removeChannel(channel); },
    };
  }
}
