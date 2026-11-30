// Design tokens: "Civic Paper, status-first" (docs/DESIGN.md). Every screen reads from here. Light mode only.
// New code uses the semantic names (`tokens`, `fonts`, `spacing`, `radii`, `hit`, `motion`). The old exports at the
// bottom (colors, space, radius, type) stay as aliases so unmigrated screens keep compiling and rendering.

/** Semantic colour tokens. Contrast of every text/border pairing is enforced by app/test/contrast.test.ts. */
export const tokens = {
  paper: "#FBF8F1", // page background
  sunk: "#F1EDE2", // recessed areas
  sunkDisabled: "#E9E5DA", // disabled fills
  surface: "#FFFFFF", // cards, inputs
  rule: "#E4DFD3", // decorative dividers only, never a control border
  edge: "#88928E", // control borders: 3.02:1 on paper, 3.2:1 on white (design value #8C9692 was 2.87:1 on paper)
  ink: "#1B2321", // primary text
  muted: "#56605C", // secondary text
  disabledText: "#5E6763", // on sunkDisabled
  primary: "#0F5C58", // brand and main action
  primaryPressed: "#0A4541",
  primarySoft: "#E3F0EE",
  onPrimary: "#FFFFFF",
  haldi: "#F2B134", // turmeric: "your turn" FILL behind ink text only, never text or a border on white
  amberText: "#7A4E00", // attention, test mode
  amberEdge: "#A86B00",
  amberSoft: "#FFF3D9",
  progress: "#33449B", // agent working
  progressSoft: "#E8ECFA",
  success: "#1D6F37", // really filed
  successSoft: "#E2F3E7",
  danger: "#B42318", // failure, destructive
  dangerSoft: "#FDECEA",
  // Two-tone focus ring: white inner, ink outer, so it shows on teal, paper and white alike.
  focusInner: "#FFFFFF",
  focusOuter: "#1B2321",
} as const;

/** Type scale. Sizes are px (react-native-web scales them with the user's text size); lineHeight is px. */
export const fonts = {
  display: { fontSize: 32, lineHeight: 40, fontWeight: "700" },
  h1: { fontSize: 26, lineHeight: 34, fontWeight: "700" },
  h2: { fontSize: 20, lineHeight: 28, fontWeight: "600" },
  body: { fontSize: 16, lineHeight: 24, fontWeight: "400" },
  label: { fontSize: 14, lineHeight: 20, fontWeight: "600" },
  caption: { fontSize: 14, lineHeight: 20, fontWeight: "400" },
  tab: { fontSize: 12, lineHeight: 16, fontWeight: "600" }, // the only text under 14px
} as const;
export type FontToken = keyof typeof fonts;

/** Non-Latin scripts (Indic, Arabic) need taller lines for stacked marks: body uses 28. No uppercase or letter-spacing on them. */
export const INDIC_BODY_LINE_HEIGHT = 28;
/** Line height for a font token in a language; only body, label and caption grow outside English. */
export function lineHeightFor(token: FontToken, lang: string): number {
  if (lang.split("-")[0] === "en") return fonts[token].lineHeight;
  if (token === "body") return INDIC_BODY_LINE_HEIGHT;
  if (token === "label" || token === "caption") return 24;
  return fonts[token].lineHeight;
}

/** 4px base spacing scale. */
export const spacing = { 1: 4, 2: 8, 3: 12, 4: 16, 6: 24, 8: 32, 12: 48 } as const;

/** 8 fields, 12 cards and buttons, 16 sheets; pill only for StatusPill and language chips. */
export const radii = { field: 8, card: 12, button: 12, sheet: 16, pill: 999 } as const;

/** Hit targets: 48 visual, 44 floor. */
export const hit = { visual: 48, floor: 44, large: 56, gap: 8 } as const;

/** App column: centred, never wider than this on desktop. */
export const COLUMN_MAX_WIDTH = 560;
/** Page gutter: 16, and 24 from 600px up. */
export const gutter = (width: number): number => (width >= 600 ? 24 : 16);
/** StickyActions never grows past this. */
export const STICKY_MAX_HEIGHT = 112;

/** Motion: transform and opacity only, 200ms or less, reduced motion honoured (see ui/useReducedMotion). */
export const motion = { fast: 100, base: 150, slow: 200 } as const;

// ---------------------------------------------------------------- legacy aliases (new code uses the names above)

export const colors = {
  bg: tokens.paper,
  surface: tokens.surface,
  primary: tokens.primary,
  onPrimary: tokens.onPrimary,
  secondary: tokens.haldi, // was saffron; turmeric is a fill behind ink text
  onSecondary: tokens.ink,
  text: tokens.ink,
  muted: tokens.muted,
  border: tokens.rule, // decorative; use tokens.edge on a control
  successBg: tokens.successSoft,
  onSuccess: tokens.success,
  danger: tokens.danger,
  userBubble: tokens.primary,
  agentBubble: tokens.surface,
};
export const space = { xs: spacing[1], sm: spacing[2], md: spacing[3], lg: spacing[4], xl: spacing[6], xxl: spacing[8] };
export const radius = { sm: radii.field, md: radii.card, lg: radii.sheet, pill: radii.pill };
export const type = { small: fonts.caption.fontSize, body: fonts.body.fontSize, title: fonts.h2.fontSize, hero: fonts.h1.fontSize };
