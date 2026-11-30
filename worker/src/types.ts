import type { Category, ComplaintState, InfoRequestSpec, Language, NeedsYouReason, Severity, StepCode, StepParams, SubmitMode } from "@bolo/shared";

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
  /** Ward name stored by the geocode function (BBMP ward or nearby locality text), if any. */
  ward?: string | null;
  pincode?: string | null;
  portal_id: string | null;
  photo_paths: string[];
  anonymous_requested?: boolean;
};

export type ClaimedProfile = { full_name: string | null; mobile: string | null; language: Language; father_name?: string | null };
export type PushToken = { token: string; platform: string };

export type ClaimedJob = {
  job: { id: number; complaint_id: string; mode: "dry_run" | "submit"; attempts: number; max_attempts: number };
  complaint: ClaimedComplaint;
  profile?: ClaimedProfile | null;
  /** The user's latest answer per field from earlier requests, so a detail is asked for once. */
  answers?: Record<string, string>;
  push_tokens?: PushToken[];
};

export type PolledRequest = { id: number; field: string; kind: string; status: "open" | "answered" | "expired"; answer: string | null };

/** A per-job broadcast channel the OTP arrives on (TRD 7.3); its name is unguessable. */
export interface OtpChannel {
  readonly name: string;
  next(): Promise<string>;
  close(): Promise<void>;
}

export interface JobQueue {
  claim(): Promise<ClaimedJob | null>;
  addStep(jobId: number, code: StepCode, params?: StepParams): Promise<void>;
  setState(jobId: number, state: Exclude<ComplaintState, "drafted">, extra?: {
    reason?: NeedsYouReason; error?: string; screenshotPath?: string; ticket?: string;
  }): Promise<void>;
  /** Records that Submit is about to be pressed; refuses a second time or a cancelled complaint. */
  markSubmitting(jobId: number): Promise<void>;
  release(jobId: number, error: string): Promise<void>;
  /** Fails jobs whose worker died on the last attempt (complaint -> failed, worker_lost); returns how many. */
  reapLost(): Promise<number>;
  uploadScreenshot(path: string, png: Uint8Array): Promise<void>;
  requestInfo(jobId: number, specs: InfoRequestSpec[], otpChannel?: string): Promise<void>;
  pollInfo(jobId: number): Promise<{ state: ComplaintState; requests: PolledRequest[] }>;
  closeRequests(jobId: number): Promise<void>;
  openOtpChannel(): Promise<OtpChannel>;
}

export type PushMessage = {
  title: string; body: string; url: string;
  /** Event type; with the complaint id it makes the web tag (`<complaintId>:<event>`) and the Android collapse tag. */
  event?: string;
  tag?: string;
  /** Android channel: "otp" (max importance) or "status". */
  channel?: "otp" | "status";
  /** Seconds the push service may hold the message; an OTP is useless after two minutes. */
  ttl?: number;
  urgent?: boolean;
};
export interface Notifier {
  send(tokens: PushToken[], message: PushMessage): Promise<void>;
}

/** The user stopped the wait (cancelled) or did not answer in time. */
export class NoAnswerError extends Error {
  /** "rejected": the OTP was refused more often than the retry limit allows. */
  readonly why: "timeout" | "cancelled" | "rejected";
  constructor(why: "timeout" | "cancelled" | "rejected") {
    super(`no answer: ${why}`);
    this.why = why;
  }
}

/** A failure that retrying cannot fix (bad input, portal changed shape): the job fails at once. */
export class PermanentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentError";
  }
}

/** The person behind a job as a filer sees them: what we know, and a way to ask for the rest. */
export type Citizen = {
  profile: ClaimedProfile;
  answers: Record<string, string>;
  /** Asks for details and waits (the form stays open); resolves with field -> answer. */
  ask(specs: InfoRequestSpec[]): Promise<Record<string, string>>;
  /** Asks for the OTP the portal sent and waits; it arrives over the job's channel, never the database. */
  askOtp(spec: InfoRequestSpec): Promise<string>;
  /** Rehearsal: there is no real OTP, so ask for a practice one to exercise the path end to end. */
  practiceOtp: boolean;
  /** Shows the user what was filled and waits for their permission to submit. Declining cancels the complaint,
   *  which ends the wait with NoAnswerError("cancelled"). */
  approve(review: { mode: SubmitMode; fields: Record<string, string>; screenshot: Uint8Array }): Promise<void>;
  /** Shows the user what the agent's browser shows right now (the app refreshes it while filing). */
  showLive?(png: Uint8Array): Promise<void>;
};

export type FilingResult =
  /** "none": filled only; "simulated": submitted on the recorded copy; "live": the portal gave `ticket`. */
  | { ok: true; submitted: "none" | "simulated" | "live"; ticket?: string; screenshot?: Uint8Array; filled: Record<string, string> }
  // A permanent problem with this complaint on this portal: retrying by itself will not help.
  | { ok: false; reason: string; screenshot?: Uint8Array };

export interface PortalFiler {
  readonly portalId: string;
  /** Fills the form, asking the citizen for what is missing, and submits only after citizen.approve resolves.
   *  It must await progress("submitting") before pressing Submit. Without a citizen it stops with the form
   *  filled. When `signal` aborts (job timeout or worker shutdown) it closes its browser context and stops. */
  file(complaint: ClaimedComplaint, progress: (code: StepCode) => Promise<void>, citizen?: Citizen, signal?: AbortSignal): Promise<FilingResult>;
}
