// What the recording bar shows, from the elapsed time. Pure, so it can be tested without a recorder.
export const COUNTDOWN_MS = 5_000;

export type RecordingView = {
  /** 0..1 of the time limit already used. */
  used: number;
  /** Whole seconds left, shown (and counted down) only in the last five seconds. */
  secondsLeft: number | null;
};

export function recordingView(elapsedMs: number, limitMs: number): RecordingView {
  const left = Math.max(0, limitMs - elapsedMs);
  return { used: Math.min(1, Math.max(0, elapsedMs / limitMs)), secondsLeft: left <= COUNTDOWN_MS ? Math.ceil(left / 1000) : null };
}
