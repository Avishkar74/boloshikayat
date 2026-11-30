import type { Category } from "./complaint.ts";
import { BENGALURU_WARDS } from "./data/bengaluruWards.ts";
import { inBengaluru } from "./geo.ts";
import { ASSISTED_CATEGORIES } from "./routing.ts";
import type { ComplaintState, NeedsYouReason } from "./stateMachine.ts";
import type { StepCode } from "./steps.ts";

// What the citizen is told about a complaint, derived from the facts the database already holds (TRD decision 35):
// who files it before they confirm, and where it stands afterwards. Pure, so every screen says the same thing and
// each state can be tested. The app turns the ids below into words (progress.* in app/src/i18n).

// ---------------------------------------------------------------- who files, before confirming

export type FilingWho = "agent" | "you" | "nobody";
/**
 * Why the user files it themselves: nothing is guessed, the reason is always one of these.
 * gap: the point sits beside a Bengaluru ward but inside none of the ward polygons, so the area could not be matched (the user can move the pin).
 */
export type FilingReason = "supported" | "category" | "area" | "gap" | "no_portal";
export type FilingPlan = { who: FilingWho; reason: FilingReason };

/** True when the point is inside the bounding box of some ward but inside no ward polygon: a gap between polygons, not another city. */
export function inWardGap(lat: number, lng: number): boolean {
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng) || inBengaluru(lat, lng)) return false;
  for (const ward of BENGALURU_WARDS) {
    for (const pts of ward[2]) {
      let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (let i = 0; i < pts.length; i += 2) {
        minLng = Math.min(minLng, pts[i]!); maxLng = Math.max(maxLng, pts[i]!);
        minLat = Math.min(minLat, pts[i + 1]!); maxLat = Math.max(maxLat, pts[i + 1]!);
      }
      if (lng >= minLng && lng <= maxLng && lat >= minLat && lat <= maxLat) return true;
    }
  }
  return false;
}

/** The agent files only the categories in ASSISTED_CATEGORIES, only in Bengaluru, only on Karnataka iPGRS. */
export function filingPlan(about: { channelId: string | null; lat?: number | null; lng?: number | null; category: Category }): FilingPlan {
  if (!about.channelId) return { who: "nobody", reason: "no_portal" };
  const inCity = typeof about.lat === "number" && typeof about.lng === "number" && inBengaluru(about.lat, about.lng);
  if (about.channelId === "karnataka_ipgrs" && inCity && ASSISTED_CATEGORIES.includes(about.category)) return { who: "agent", reason: "supported" };
  const supportedKind = ASSISTED_CATEGORIES.includes(about.category);
  // a point between ward polygons beside Bengaluru is probably in the city: say the area could not be matched, so the user can nudge the pin
  const gap = about.channelId === "karnataka_ipgrs" && typeof about.lat === "number" && typeof about.lng === "number" && inWardGap(about.lat, about.lng);
  if (inCity || (gap && !supportedKind)) return { who: "you", reason: "category" };
  return { who: "you", reason: gap ? "gap" : "area" };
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
  /** Whether the phase has a line on what happens next (progress.phase.<phase>.next): only while Bolo or the portal acts, and on filed / unknown. On the user's turn the action itself is the next step. */
  next: boolean;
  /** Whether the phase has a time estimate (progress.phase.<phase>.eta). Not on the user's turn: the request's own clock says it. */
  eta: boolean;
  /** The agent is working: the screen may show activity. */
  working: boolean;
};

export const PHASES: Record<FilingPhase, PhaseInfo> = {
  handoff:      { actor: "you",    step: null,         government: "none",     next: false, eta: false, working: false },
  ready:        { actor: "you",    step: null,         government: "pending",  next: false, eta: false, working: false },
  queued:       { actor: "agent",  step: "queued",     government: "pending",  next: true,  eta: true,  working: true },
  offline:      { actor: "agent",  step: "queued",     government: "pending",  next: true,  eta: false, working: false },
  filling:      { actor: "agent",  step: "filling",    government: "pending",  next: true,  eta: true,  working: true },
  details:      { actor: "you",    step: "filling",    government: "pending",  next: false, eta: false, working: false },
  approval:     { actor: "you",    step: "approval",   government: "pending",  next: false, eta: false, working: false },
  code_wait:    { actor: "portal", step: "code",       government: "pending",  next: true,  eta: true,  working: true },
  code:         { actor: "you",    step: "code",       government: "pending",  next: false, eta: false, working: false },
  submitting:   { actor: "agent",  step: "submitting", government: "maybe",    next: true,  eta: true,  working: true },
  filed:        { actor: "portal", step: "done",       government: "yes",      next: true,  eta: false, working: false },
  practice_done:{ actor: "agent",  step: "done",       government: "practice", next: false, eta: false, working: false },
  unknown:      { actor: "portal", step: "submitting", government: "maybe",    next: true,  eta: false, working: false },
  failed:       { actor: "agent",  step: null,         government: "none",     next: false, eta: false, working: false },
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

// ---------------------------------------------------------------- the five-step rail (detail screen only)

/** The labelled rail on the complaint screen: five steps, merged from the finer phases above. */
export const RAIL_STEPS = ["fill", "approval", "code", "submit", "result"] as const;
export type RailStep = (typeof RAIL_STEPS)[number];

const RAIL_OF: Partial<Record<FilingPhase, RailStep>> = {
  queued: "fill", offline: "fill", filling: "fill", details: "fill", approval: "approval", code_wait: "code", code: "code",
  submitting: "submit", unknown: "submit", filed: "result", practice_done: "result",
};
/** The rail step a phase is on; null when the phase is outside the rail (draft, hand-off, failed). */
export const railStep = (phase: FilingPhase): RailStep | null => RAIL_OF[phase] ?? null;
/** Index of the rail step, or -1. */
export const railIndex = (phase: FilingPhase): number => { const s = railStep(phase); return s ? RAIL_STEPS.indexOf(s) : -1; };

// ---------------------------------------------------------------- My complaints: one sentence and one section per row

export type ComplaintSection = "needsYou" | "inProgress" | "done";
export const COMPLAINT_SECTIONS: readonly ComplaintSection[] = ["needsYou", "inProgress", "done"];

/** Needs you: the user's turn, or a failure to deal with. Done: finished (a test run is finished too). Everything else is in progress. */
export function sectionOf(phase: FilingPhase): ComplaintSection {
  if (phase === "filed" || phase === "practice_done") return "done";
  if (PHASES[phase].actor === "you" || phase === "failed" || phase === "unknown") return "needsYou";
  return "inProgress";
}

/** Within Needs you, what is waiting on a deadline comes first (the portal form closes), then failures, then drafts and hand-offs. */
const NEEDS_YOU_ORDER: readonly FilingPhase[] = ["approval", "code", "details", "unknown", "failed", "ready", "handoff"];
export const needsYouRank = (phase: FilingPhase): number => { const i = NEEDS_YOU_ORDER.indexOf(phase); return i < 0 ? NEEDS_YOU_ORDER.length : i; };

/**
 * The phase a row of the list stands in, from the complaint row alone (the list does not load jobs). A filing complaint reads
 * as the agent working; the finer queued / offline / code-wait phases are only known on the detail screen.
 */
export function listPhase(c: {
  state: ComplaintState; needsYouReason?: NeedsYouReason | null; assisted: boolean; ticket?: string | null;
  failureReason?: string | null; open?: { field: string; kind: string }[];
}): FilingPhase {
  if (c.state === "filing") return "filling";
  return filingPhase({ state: c.state, needsYouReason: c.needsYouReason, assisted: c.assisted, ticket: c.ticket, failureReason: c.failureReason, open: c.open });
}

/** Rows grouped into the three sections (empty ones are kept, in order), each keeping the order it was given; Needs you is ordered by urgency (see needsYouRank), ties keep the given order. */
export function sectionRows<T>(rows: readonly T[], phaseOf: (row: T) => FilingPhase): Record<ComplaintSection, T[]> {
  const out: Record<ComplaintSection, T[]> = { needsYou: [], inProgress: [], done: [] };
  const rank = new Map<T, number>();
  for (const r of rows) { const p = phaseOf(r); out[sectionOf(p)].push(r); rank.set(r, needsYouRank(p)); }
  out.needsYou = out.needsYou.map((r, i) => ({ r, i })).sort((a, b) => rank.get(a.r)! - rank.get(b.r)! || a.i - b.i).map((x) => x.r);
  return out;
}

// ---------------------------------------------------------------- failed: what the user can do about it

export type RecoveryAction = "edit_address" | "retry" | "file_yourself";
/** The first thing to offer after a failure, by failure code; the other actions are still offered. */
export function failureRecovery(failureReason: string | null | undefined): RecoveryAction {
  const code = (failureReason ?? "").split(":")[0];
  if (code === "ipgrs_ward_officer_not_found" || code === "location_missing" || code === "ipgrs_step1_rejected") return "edit_address";
  if (code === "ipgrs_category_not_mapped" || code === "portal_not_supported") return "file_yourself";
  return "retry";
}
