// Complaint state machine (TRD 7.2). The database enforces the same table in
// supabase/migrations; keep the two in sync.

export const STATES = ["drafted", "filing", "needs_you", "filed", "failed"] as const;
export type ComplaintState = (typeof STATES)[number];

export const NEEDS_YOU_REASONS = [
  "otp",
  "captcha",
  "email_verification",
  "anonymity_decision",
  "other",
  "missing_info", // a detail the profile does not have (TRD decision 24)
] as const;
export type NeedsYouReason = (typeof NEEDS_YOU_REASONS)[number];

// "app" means the user acting through an Edge Function; "worker" is the filing worker.
export type Actor = "app" | "worker";

export const TRANSITIONS: Record<ComplaintState, Partial<Record<ComplaintState, Actor>>> = {
  drafted: { filing: "app" }, // confirm
  filing: { needs_you: "worker", filed: "worker", failed: "worker" },
  needs_you: { filing: "worker", failed: "worker", drafted: "app" }, // drafted = cancel
  failed: { filing: "app", drafted: "app" }, // filing = retry (new filing_jobs row), drafted = cancel
  filed: {},
};

export function canTransition(from: ComplaintState, to: ComplaintState, actor: Actor): boolean {
  if (!Object.hasOwn(TRANSITIONS, from)) return false;
  const row = TRANSITIONS[from];
  return Object.hasOwn(row, to) && row[to] === actor;
}
