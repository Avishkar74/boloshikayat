import type { Category, ComplaintState, NeedsYouReason, Severity, StepCode, StepParams } from "@bolo/shared";

// Ports the runner depends on. Supabase and Playwright are adapters behind them.

export type ClaimedComplaint = {
  id: string;
  user_id: string;
  category: Category;
  summary: string;
  description: string;
  severity: Severity;
  location_text: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  portal_id: string | null;
  photo_paths: string[];
};

export type ClaimedJob = {
  job: { id: number; complaint_id: string; mode: "dry_run" | "submit"; attempts: number; max_attempts: number };
  complaint: ClaimedComplaint;
};

export interface JobQueue {
  claim(): Promise<ClaimedJob | null>;
  addStep(jobId: number, code: StepCode, params?: StepParams): Promise<void>;
  setState(jobId: number, state: Exclude<ComplaintState, "drafted">, extra?: {
    reason?: NeedsYouReason; error?: string; screenshotPath?: string;
  }): Promise<void>;
  release(jobId: number, error: string): Promise<void>;
  uploadScreenshot(path: string, png: Uint8Array): Promise<void>;
}

export type DryRunResult =
  | { ok: true; screenshot: Uint8Array; filled: Record<string, string> }
  // A permanent problem with this complaint on this portal: retrying will not help.
  | { ok: false; reason: string; screenshot?: Uint8Array };

export interface PortalFiler {
  readonly portalId: string;
  /** Fills the form up to the portal's human gate (OTP) and stops. Never submits. */
  dryRun(complaint: ClaimedComplaint, progress: (code: StepCode) => Promise<void>): Promise<DryRunResult>;
}
