// Step codes for complaint_steps, push and email (TRD 8). Stored as code + params,
// rendered in the user's language by the app (app/src/i18n) and the email templates.

export const STEP_CODES = [
  "confirmed",
  "opening_portal",
  "account_created",
  "logging_in",
  "filling_details",
  "uploading_photo",
  "needs_you",
  "resumed",
  "dry_run_complete",
  "approved",
  "submitting",
  "submit_simulated",
  "submitted",
  "filed",
  "failed",
  "cancelled",
  "retry_requested",
] as const;
export type StepCode = (typeof STEP_CODES)[number];

export type StepParams = {
  portal?: string; // portal id, e.g. "pune_pmc"
  reason?: string; // NeedsYouReason or a failure reason code
  ticket?: string;
  fields?: string[]; // needs_you and resumed: the details asked for (TRD decision 24)
};
