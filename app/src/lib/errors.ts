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
  const c = e as { name?: string; status?: number; code?: string } | null;
  if (c?.name === "ConverseError") {
    if (c.code === "onboarding_required") return t("errors.onboarding");
    if (c.status === 429 || c.code === "rate_limited") return t("errors.dailyLimit");
    if (c.status === 503 || ["provider_busy", "usage_check_failed", "auth_unavailable"].includes(c.code ?? "")) return t("errors.busy");
  }
  return t("home.error");
}

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "credentials", email_not_confirmed: "unconfirmed", user_already_exists: "exists", email_exists: "exists",
  weak_password: "weak", over_email_send_rate_limit: "rate", over_request_rate_limit: "rate",
  email_address_invalid: "email", email_address_not_authorized: "emailBlocked",
};

/** Message key for a Supabase Auth failure, by its error code. */
export const authErrorKey = (e: unknown): string => `auth.error.${AUTH_ERRORS[(e as { code?: string } | null)?.code ?? ""] ?? "failed"}`;

/** Message key for a send-otp failure: 409 request_closed, 413 body too large, 502 worker_unreachable, 503 auth_unavailable.
 * Everything else (and anything unknown) gets the generic "try again" message, never a crash. */
export function otpErrorKey(status: number | undefined, code: string | undefined): string {
  if (code === "invalid_answer") return "needsYou.invalid";
  if (code === "request_closed") return "otp.requestClosed";
  if (code === "worker_unreachable" || code === "auth_unavailable" || status === 503) return "otp.workerUnreachable";
  return "home.error"; // includes 413: an OTP is a few digits, so a too-large body is a bug or tampering, not something to explain
}
