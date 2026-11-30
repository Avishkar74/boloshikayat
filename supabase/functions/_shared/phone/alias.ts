// Phone number helpers for link-phone. Only Indian (+91) mobile numbers are accepted.

const E164_IN = /^\+91([6-9]\d{9})$/;

/** The 10-digit national number from a Firebase E.164 value, or null when it is not an Indian mobile. */
export function nationalNumber(e164: unknown): string | null {
  return typeof e164 === "string" ? (E164_IN.exec(e164)?.[1] ?? null) : null;
}

/** Stable alias e-mail of the permanent account for a phone (the .invalid TLD can never receive mail). */
export function phoneAlias(e164: string): string | null {
  const national = nationalNumber(e164);
  return national ? `91${national}@phone.bolo.invalid` : null;
}

/** For logs only: +91 ******3210. */
export const maskPhone = (e164: string): string => (e164.length > 4 ? `${"*".repeat(Math.max(0, e164.length - 4))}${e164.slice(-4)}` : "****");
