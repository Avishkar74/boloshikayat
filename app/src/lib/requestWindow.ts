// How long the filing agent keeps the portal form open for an answer (worker ANSWER_WAIT_MS, 15 minutes by default),
// and what the screen may say about it. A ticking clock is stressful, so the seconds only show in the last few.
// The device clock can be wrong, so this is advice for the screen and never blocks an answer: the server decides.

export const ANSWER_WINDOW_MS = 15 * 60_000;
export const COUNTDOWN_LAST_SECONDS = 5;
/** The "Did not get the code?" help appears after this long. */
export const CODE_HELP_AFTER_SECONDS = 60;
/** Starting again with a new code is offered after this long. */
export const CODE_RESTART_AFTER_SECONDS = 120;

export type RequestWindow =
  | { kind: "open"; closesAt: number }
  | { kind: "closing"; closesAt: number; secondsLeft: number }
  | { kind: "expired"; closesAt: number };

export function requestWindow(createdAtIso: string, now: number, windowMs = ANSWER_WINDOW_MS): RequestWindow {
  const created = Date.parse(createdAtIso);
  const closesAt = (Number.isFinite(created) ? created : now) + windowMs;
  const left = closesAt - now;
  if (left <= 0) return { kind: "expired", closesAt };
  if (left <= COUNTDOWN_LAST_SECONDS * 1000) return { kind: "closing", closesAt, secondsLeft: Math.ceil(left / 1000) };
  return { kind: "open", closesAt };
}

/** Whole seconds since the request opened (never negative). */
export const secondsSince = (iso: string, now: number): number => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 1000)) : 0;
};
