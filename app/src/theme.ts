// Design tokens (TRD 4.6): Warm Ivory + Deep Teal + Muted Saffron. Every screen reads from here.
const palette = {
  ivory: "#FAF8F2",
  teal: "#176B5B",
  saffron: "#E8A23A",
  charcoal: "#252B2A",
  white: "#FFFFFF",
  softGreen: "#DDF3E5",
  warmGray: "#E8E4DB",
};

export const colors = {
  bg: palette.ivory,
  surface: palette.white, // cards
  primary: palette.teal,
  onPrimary: palette.white, // 6.2:1 on teal
  secondary: palette.saffron,
  onSecondary: palette.charcoal, // charcoal on saffron, not white (white fails contrast)
  text: palette.charcoal,
  muted: "#5F6664", // charcoal tint, 5.5:1 on ivory
  border: palette.warmGray,
  successBg: palette.softGreen,
  onSuccess: palette.teal, // soft green is a surface; text on it uses teal
  danger: "#B3261E",
  userBubble: palette.teal,
  agentBubble: palette.white,
};
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };
export const type = { small: 13, body: 16, title: 20, hero: 26 };
