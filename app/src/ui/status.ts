import type { ComplaintState, FilingPhase } from "@bolo/shared";
import type { IconName } from "./iconPaths";
import type { ToneName } from "./tones";

// Which tone and icon each filing phase and complaint state wears. The words come from i18n at the call site
// (progress.phase.* / state.*), so a status is always icon + word + colour, never colour alone.
export type PillLook = { tone: ToneName; icon: IconName };

export const PHASE_PILL: Record<FilingPhase, PillLook> = {
  handoff: { tone: "needsYou", icon: "user" }, // you file this
  ready: { tone: "neutral", icon: "file" }, // draft, nothing sent yet
  queued: { tone: "neutral", icon: "clock" }, // waiting for the agent
  offline: { tone: "neutral", icon: "clock" },
  filling: { tone: "progress", icon: "refresh" }, // agent working
  details: { tone: "needsYou", icon: "user" },
  approval: { tone: "needsYou", icon: "check" }, // check and approve
  code_wait: { tone: "progress", icon: "clock" },
  code: { tone: "needsYou", icon: "lock" }, // enter OTP
  submitting: { tone: "progress", icon: "send" },
  filed: { tone: "success", icon: "check" }, // really filed
  practice_done: { tone: "test", icon: "info" }, // test finished, not sent
  unknown: { tone: "needsYou", icon: "alert" }, // outcome unclear: check the portal
  failed: { tone: "danger", icon: "alert" }, // not filed
};

export const STATE_PILL: Record<ComplaintState, PillLook> = {
  drafted: { tone: "neutral", icon: "file" },
  filing: { tone: "progress", icon: "refresh" },
  needs_you: { tone: "needsYou", icon: "user" },
  filed: { tone: "success", icon: "check" },
  failed: { tone: "danger", icon: "alert" },
};

/** A rehearsal ends in `filed` with no portal ticket; it must never wear the green "filed" look (TRD decision 33). */
export const PRACTICE_PILL: PillLook = { tone: "test", icon: "info" };

export const pillForPhase = (phase: FilingPhase): PillLook => PHASE_PILL[phase];
export const pillForState = (state: ComplaintState, practice = false): PillLook =>
  state === "filed" && practice ? PRACTICE_PILL : STATE_PILL[state];
