// Pure helpers shared by phone.ts (native) and phone.web.ts, and by the phone UI. No React Native imports,
// so they are unit-tested with node --test.

export const RESEND_COOLDOWN_S = 30;

export type PhoneErrorCode =
  | "invalid_number" | "invalid_code" | "code_expired" | "too_many_requests" | "network"
  | "needs_native_build" | "not_configured" | "no_pending_code" | "rate_limited" | "invalid_token"
  | "already_permanent" | "verifier_unavailable" | "failed";

export class PhoneAuthError extends Error {
  readonly code: PhoneErrorCode;
  constructor(code: PhoneErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.name = "PhoneAuthError";
  }
}

/** "+91 98765 43210", "09876543210", "9876543210" -> "+919876543210"; null when not an Indian mobile. */
export function toE164India(input: string): string | null {
  const digits = input.replace(/[\s()-]/g, "").replace(/^\+/, "");
  const national = /^91[6-9]\d{9}$/.test(digits) ? digits.slice(2) : /^0?([6-9]\d{9})$/.exec(digits)?.[1];
  return national && /^[6-9]\d{9}$/.test(national) ? `+91${national}` : null;
}

/** Keeps only what a user may type into the number box: digits, at most 10 (a pasted +91 or 0 prefix is dropped). */
export function cleanNumberInput(input: string): string {
  const digits = input.replace(/\D/g, "");
  const stripped = digits.length > 10 && digits.startsWith("91") ? digits.slice(2) : digits.length > 10 && digits.startsWith("0") ? digits.slice(1) : digits;
  return stripped.slice(0, 10);
}

/** Seconds left before "Resend code" is allowed again (0 when allowed). */
export function cooldownLeft(sentAt: number | null, now: number, total = RESEND_COOLDOWN_S): number {
  return sentAt === null ? 0 : Math.max(0, Math.ceil(total - (now - sentAt) / 1000));
}

/** Maps Firebase Auth error codes (native "auth/…" and web "auth/…") to our codes. */
export function mapFirebaseError(e: unknown): PhoneAuthError {
  if (e instanceof PhoneAuthError) return e;
  const code = String((e as { code?: unknown } | null)?.code ?? "");
  if (/invalid-phone-number|missing-phone-number/.test(code)) return new PhoneAuthError("invalid_number");
  if (/invalid-verification-code|missing-verification-code/.test(code)) return new PhoneAuthError("invalid_code");
  if (/code-expired|session-expired/.test(code)) return new PhoneAuthError("code_expired");
  if (/too-many-requests|quota-exceeded/.test(code)) return new PhoneAuthError("too_many_requests");
  if (/network-request-failed|network/.test(code)) return new PhoneAuthError("network");
  if (/operation-not-allowed|app-not-authorized|invalid-app-credential|missing-client-identifier|unauthorized-domain/.test(code)) {
    return new PhoneAuthError("not_configured", code);
  }
  return new PhoneAuthError("failed", code || undefined);
}

/** i18n key (under phone.error.) for an error. */
export const errorKey = (e: unknown): string => {
  const code = e instanceof PhoneAuthError ? e.code : "failed";
  return `phone.error.${code}`;
};

/** Which link-phone error body maps to which code. */
export function mapLinkError(body: { error?: string } | null): PhoneAuthError {
  switch (body?.error) {
    case "rate_limited": return new PhoneAuthError("rate_limited");
    case "invalid_token": return new PhoneAuthError("invalid_token");
    case "unsupported_number": return new PhoneAuthError("invalid_number");
    case "already_permanent": return new PhoneAuthError("already_permanent");
    case "verifier_unavailable": return new PhoneAuthError("verifier_unavailable");
    default: return new PhoneAuthError("failed", body?.error);
  }
}
