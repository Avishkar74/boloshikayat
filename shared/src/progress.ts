import type { Category } from "./complaint.ts";
import { inBengaluru } from "./geo.ts";
import { ASSISTED_CATEGORIES } from "./routing.ts";
import type { ComplaintState, NeedsYouReason } from "./stateMachine.ts";
import type { StepCode } from "./steps.ts";

// What the citizen is told about a complaint, derived from the facts the database already holds (TRD decision 35):
// who files it before they confirm, and where it stands afterwards. Pure, so every screen says the same thing and
// each state can be tested. The app turns the ids below into words (progress.* in app/src/i18n).

// ---------------------------------------------------------------- who files, before confirming

export type FilingWho = "agent" | "you" | "nobody";
/** Why the user files it themselves: nothing is guessed, the reason is always one of these. */
export type FilingReason = "supported" | "category" | "area" | "no_portal";
export type FilingPlan = { who: FilingWho; reason: FilingReason };

/** The agent files only the categories in ASSISTED_CATEGORIES, only in Bengaluru, only on Karnataka iPGRS. */
export function filingPlan(about: { channelId: string | null; lat?: number | null; lng?: number | null; category: Category }): FilingPlan {
  if (!about.channelId) return { who: "nobody", reason: "no_portal" };
  const inCity = typeof about.lat === "number" && typeof about.lng === "number" && inBengaluru(about.lat, about.lng);
  if (about.channelId === "karnataka_ipgrs" && inCity && ASSISTED_CATEGORIES.includes(about.category)) return { who: "agent", reason: "supported" };
  return { who: "you", reason: inCity ? "category" : "area" };
}

// ---------------------------------------------------------------- where it stands, after confirming

export type ProgressActor = "agent" | "you" | "portal";
/** pending: nothing is sent until the user approves. none: nothing reached it. practice: a rehearsal. maybe: unclear. yes: filed. */
export type GovernmentReached = "pending" | "none" | "practice" | "maybe" | "yes";
export type JobStatus = "queued" | "running" | "waiting" | "done" | "failed";
export type AgentPresence = "online" | "offline" | "unknown";

export const FILING_PHASES = [
  "handoff", "ready", "queued", "offline", "filling", "details", "approval", "code_wait", "code",
  "submitting", "filed", "practice_done", "unknown", "failed",
] as const;
export type FilingPhase = (typeof FILING_PHASES)[number];

/** The steps shown as a list; a phase highlights one of them (null: the phase is outside the list). */
export const PROGRESS_STEPS = ["queued", "filling", "approval", "code", "submitting", "done"] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];

export type PhaseInfo = {
  actor: ProgressActor;
  step: ProgressStep | null;
  government: GovernmentReached;
  /** Whether the phase has a time window to show (progress.phase.<phase>.eta). */
  eta: boolean;
  /** The agent is working: the screen may show activity. */
  working: boolean;
};

export const PHASES: Record<FilingPhase, PhaseInfo> = {
  handoff:      { actor: "you",    step: null,         government: "none",     eta: false, working: false },
  ready:        { actor: "you",    step: null,         government: "pending",  eta: false, working: false },
  queued:       { actor: "agent",  step: "queued",     government: "pending",  eta: true,  working: true },
  offline:      { actor: "agent",  step: "queued",     government: "pending",  eta: false, working: false },
  filling:      { actor: "agent",  step: "filling",    government: "pending",  eta: true,  working: true },
  details:      { actor: "you",    step: "filling",    government: "pending",  eta: true,  working: false },
  approval:     { actor: "you",    step: "approval",   government: "pending",  eta: true,  working: false },
  code_wait:    { actor: "portal", step: "code",       government: "pending",  eta: true,  working: true },
  code:         { actor: "you",    step: "code",       government: "pending",  eta: true,  working: false },
  submitting:   { actor: "agent",  step: "submitting", government: "maybe",    eta: true,  working: true },
  filed:        { actor: "portal", step: "done",       government: "yes",      eta: false, working: false },
  practice_done:{ actor: "agent",  step: "done",       government: "practice", eta: false, working: false },
  unknown:      { actor: "portal", step: "submitting", government: "maybe",    eta: false, working: false },
  failed:       { actor: "agent",  step: null,         government: "none",     eta: false, working: false },
};

export type ProgressInput = {
  state: ComplaintState;
  needsYouReason?: NeedsYouReason | null;
  /** Whether the agent can file this complaint at all (see filingPlan). */
  assisted: boolean;
  /** The latest filing job, if one exists. */
  job?: { status: JobStatus; submitStarted: boolean } | null;
  /** The user's open requests: the field name and kind of each. */
  open?: { field: string; kind: string }[];
  /** The newest activity step: its code and, for "resumed", the details it was about (StepParams.fields). */
  lastStep?: StepCode | null;
  lastStepFields?: string[] | null;
  ticket?: string | null;
  failureReason?: string | null;
  agent?: AgentPresence;
};

export const SUBMIT_UNKNOWN = "submit_outcome_unknown";

/** The one phase a complaint is in, from the complaint row, its latest job and the user's open requests. */
export function filingPhase(i: ProgressInput): FilingPhase {
  switch (i.state) {
    case "drafted":
      return i.assisted ? "ready" : "handoff";
    case "filed":
      return i.ticket ? "filed" : "practice_done";
    case "failed":
      return (i.failureReason ?? "").split(":")[0] === SUBMIT_UNKNOWN ? "unknown" : "failed";
    case "needs_you": {
      const open = i.open ?? [];
      if (open.some((r) => r.field === "submit_approval")) return "approval";
      if (open.some((r) => r.kind === "otp") || (open.length === 0 && i.needsYouReason === "otp")) return "code";
      return "details";
    }
    case "filing": {
      const codeGiven = i.lastStep === "resumed" && (i.lastStepFields ?? []).some((f) => f === "otp" || f === "otp_practice");
      if (i.job?.submitStarted || i.lastStep === "submitting" || codeGiven) return "submitting";
      if (i.lastStep === "approved") return "code_wait";
      if (!i.job || i.job.status === "queued") return i.agent === "offline" ? "offline" : "queued";
      return "filling";
    }
  }
}

/** A worker is online when it beat within the last minute; no reading is unknown, never offline (the migration may not be applied yet). */
export const AGENT_OFFLINE_AFTER_SECONDS = 60;
export function agentPresence(ageSeconds: number | null | undefined): AgentPresence {
  if (typeof ageSeconds !== "number" || !Number.isFinite(ageSeconds)) return "unknown";
  return ageSeconds > AGENT_OFFLINE_AFTER_SECONDS ? "offline" : "online";
}

/** The actor for a phase; the code is the user's once the portal has asked for it. */
export const phaseActor = (phase: FilingPhase): ProgressActor => PHASES[phase].actor;

/** Index of a step in PROGRESS_STEPS, or -1. */
export const stepIndex = (step: ProgressStep | null): number => (step ? PROGRESS_STEPS.indexOf(step) : -1);
