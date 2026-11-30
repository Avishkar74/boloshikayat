// What went wrong while sending a message, in a form the Report screen can show with the right next step.
export type SendFailure = "offline" | "busy" | "limit" | "onboarding" | "other";

/** Browsers say "Failed to fetch" / "Load failed" / "NetworkError", Supabase wraps them as FunctionsFetchError. */
const NETWORK = /failed to fetch|load failed|network ?error|network request failed|internet|offline/i;

export function classifySendFailure(e: unknown, online = true): SendFailure {
  const c = e as { name?: string; status?: number; code?: string; message?: string } | null;
  if (!online) return "offline";
  if (c?.name === "ConverseError") {
    if (c.code === "onboarding_required") return "onboarding";
    if (c.status === 429 || c.code === "rate_limited") return "limit";
    if (c.status === 503 || ["provider_busy", "usage_check_failed", "auth_unavailable"].includes(c.code ?? "")) return "busy";
    return "other";
  }
  if (c?.name === "FunctionsFetchError" || c?.name === "TypeError" || (typeof c?.message === "string" && NETWORK.test(c.message))) return "offline";
  return "other";
}

/** A rate limit will not clear by pressing again; every other failure can be retried. */
export const canRetry = (f: SendFailure): boolean => f !== "limit" && f !== "onboarding";

export const failureKey = (f: SendFailure): string =>
  ({ offline: "errors.offline", busy: "errors.busy", limit: "errors.dailyLimit", onboarding: "errors.onboarding", other: "report.sendFailed" })[f];
