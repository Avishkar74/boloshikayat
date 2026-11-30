// Whether the filing agent really submits (live) or runs a rehearsal on a saved copy of the portal (TRD decision 33).
// The approval request carries the authoritative mode. Before it exists (the read-back, the saved screen, the first
// questions) the app only knows the build setting, which defaults to rehearsal until the owner sets
// EXPO_PUBLIC_FILING_MODE=live: a screen may say "test mode" too early, never "real" too early. After the approval the
// mode is not on any open request until the code is asked for, so a screen in between states nothing about it.

export type FilingMode = "rehearsal" | "live";

export const BUILD_FILING_MODE: FilingMode = process.env.EXPO_PUBLIC_FILING_MODE === "live" ? "live" : "rehearsal";

/**
 * The mode a screen should state: the approval preview wins, then a practice code request, then a real code request, then
 * `fallback`. Pass null as the fallback after the approval, when nothing on the screen knows the mode any more: the
 * caller then says nothing about it rather than guessing.
 */
export function filingModeOf(
  about: { previewMode?: string | null; fields?: readonly string[] },
  fallback: FilingMode | null = BUILD_FILING_MODE,
): FilingMode | null {
  if (about.previewMode === "rehearsal" || about.previewMode === "live") return about.previewMode;
  const fields = about.fields ?? [];
  if (fields.includes("otp_practice")) return "rehearsal";
  if (fields.includes("otp")) return "live";
  return fallback;
}

// Used by the shell (landing, banners) where only the build setting is known.
export const isTestMode = (mode: string | undefined = process.env.EXPO_PUBLIC_FILING_MODE): boolean => mode !== "live";
