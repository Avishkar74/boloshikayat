import { tokens } from "../theme.ts";

// One table for every coloured surface in the kit (pills, callouts, cards' status bar). Never colour-only:
// each tone is always drawn with an icon and words. app/test/contrast.test.ts checks every pair below.
export type ToneName = "neutral" | "needsYou" | "progress" | "success" | "danger" | "test" | "info";
export type Tone = {
  bg: string;
  /** Text on bg (4.5:1). */
  fg: string;
  /** Icon on bg (3:1). */
  icon: string;
  /** Outline against the page and cards (3:1). */
  edge: string;
  dashed?: boolean;
};

export const TONES: Record<ToneName, Tone> = {
  neutral: { bg: tokens.sunk, fg: tokens.muted, icon: tokens.muted, edge: tokens.edge },
  needsYou: { bg: tokens.haldi, fg: tokens.ink, icon: tokens.ink, edge: tokens.amberEdge },
  progress: { bg: tokens.progressSoft, fg: tokens.progress, icon: tokens.progress, edge: tokens.progress },
  success: { bg: tokens.successSoft, fg: tokens.success, icon: tokens.success, edge: tokens.success },
  danger: { bg: tokens.dangerSoft, fg: tokens.danger, icon: tokens.danger, edge: tokens.danger },
  test: { bg: tokens.amberSoft, fg: tokens.ink, icon: tokens.amberText, edge: tokens.amberEdge, dashed: true },
  info: { bg: tokens.primarySoft, fg: tokens.primary, icon: tokens.primary, edge: tokens.primary },
};

/** Button colours per variant: label on fill, plus the border where one exists. Disabled never relies on opacity. */
export const BUTTON_LOOK = {
  primary: { bg: tokens.primary, pressedBg: tokens.primaryPressed, fg: tokens.onPrimary, border: tokens.primary },
  secondary: { bg: tokens.surface, pressedBg: tokens.primarySoft, fg: tokens.primary, border: tokens.primary },
  danger: { bg: tokens.surface, pressedBg: tokens.dangerSoft, fg: tokens.danger, border: tokens.danger },
  quiet: { bg: "transparent", pressedBg: tokens.sunk, fg: tokens.primary, border: "transparent" },
} as const;
export type ButtonVariant = keyof typeof BUTTON_LOOK;
export const BUTTON_DISABLED = { bg: tokens.sunkDisabled, fg: tokens.disabledText } as const;
