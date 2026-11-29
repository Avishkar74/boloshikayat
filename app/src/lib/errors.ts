import type { TFunction } from "i18next";

// A required key or setting is missing (app env or server secret). Screens show "<KEY> is not set"
// instead of crashing (graceful degradation for clean clones and the Docker web build).
export class KeyNotSetError extends Error {
  readonly key: string;
  constructor(key: string) {
    super(`${key} is not set`);
    this.name = "KeyNotSetError";
    this.key = key;
  }
}

type T = TFunction;

export function describeError(e: unknown, t: T): string {
  if (e instanceof KeyNotSetError) return t("errors.keyNotSet", { key: e.key });
  // Supabase Auth returns this code when "Allow anonymous sign-ins" is off on the project.
  if ((e as { code?: string } | null)?.code === "anonymous_provider_disabled") return t("errors.anonymousDisabled");
  return t("home.error");
}
