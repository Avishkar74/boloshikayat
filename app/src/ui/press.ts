// A button that is not ready stays pressable and says why (DESIGN.md "Disabled buttons"): a greyed button hides the reason.
export type PressOutcome = "run" | "explain" | "ignore";

/**
 * run: call onPress. explain: show the reason. ignore: do nothing (a request is already in flight,
 * or the button is not ready and has no reason to give).
 */
export function resolvePress(s: { disabled?: boolean; loading?: boolean; reason?: string | null }): PressOutcome {
  if (s.loading) return "ignore";
  if (s.disabled) return s.reason ? "explain" : "ignore";
  return "run";
}
