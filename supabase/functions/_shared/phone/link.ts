import { nationalNumber, phoneAlias } from "./alias.ts";
import { type FetchJwks, TokenError, verifyFirebasePhoneToken } from "./firebase.ts";

// The decision logic of link-phone, behind a port so it is tested without Supabase.

export type Caller = { id: string; isAnonymous: boolean };

export type PhoneAdmin = {
  /** Counts one attempt for the user; false when over the daily limit. */
  consumeAttempt(userId: string): Promise<boolean>;
  /** The permanent account that owns this alias e-mail, if any. */
  findByAlias(alias: string): Promise<{ id: string } | null>;
  hasComplaints(userId: string): Promise<boolean>;
  /** Upgrades the anonymous caller in place: alias e-mail, phone, verified profile. */
  upgrade(userId: string, alias: string, e164: string): Promise<void>;
  /** Hashed one-time token the client exchanges with verifyOtp({type: "magiclink"}). */
  magicLinkHash(alias: string): Promise<string>;
};

export type LinkResult =
  | { status: 200; body: { mode: "linked" } | { mode: "recovered"; token_hash: string } | { mode: "merge_not_supported"; has_complaints: true } }
  | { status: 400 | 401 | 409 | 429 | 502; body: { error: string } };

export type LinkInput = { idToken: unknown; confirmSwitch?: unknown };

export async function linkPhone(
  deps: { admin: PhoneAdmin; projectId: string; fetchJwks: FetchJwks; now?: () => number; log?: (msg: string) => void },
  caller: Caller,
  input: LinkInput,
): Promise<LinkResult> {
  const log = deps.log ?? (() => {});
  if (typeof input.idToken !== "string" || input.idToken.length < 20 || input.idToken.length > 4096) {
    return { status: 400, body: { error: "invalid_request" } };
  }
  if (!(await deps.admin.consumeAttempt(caller.id))) return { status: 429, body: { error: "rate_limited" } };

  let phone: string;
  try {
    phone = (await verifyFirebasePhoneToken(input.idToken, { projectId: deps.projectId, fetchJwks: deps.fetchJwks, now: deps.now })).phoneNumber;
  } catch (e) {
    if (e instanceof TokenError) {
      log(`link-phone: token rejected (${e.reason})`);
      return { status: 401, body: { error: "invalid_token" } };
    }
    log("link-phone: could not load Firebase keys");
    return { status: 502, body: { error: "verifier_unavailable" } };
  }
  const alias = phoneAlias(phone);
  if (!alias || !nationalNumber(phone)) return { status: 400, body: { error: "unsupported_number" } };

  const existing = await deps.admin.findByAlias(alias);
  if (existing?.id === caller.id) {
    // A retry after a half-finished upgrade, or after "delete my data" cleared the number, completes it again.
    await deps.admin.upgrade(caller.id, alias, phone);
    return { status: 200, body: { mode: "linked" } };
  }

  if (existing) {
    // Recovery on a new device: sign in as the permanent account. The anonymous account's data stays behind.
    if (caller.isAnonymous && input.confirmSwitch !== true && (await deps.admin.hasComplaints(caller.id))) {
      return { status: 200, body: { mode: "merge_not_supported", has_complaints: true } };
    }
    await deps.admin.upgrade(existing.id, alias, phone); // puts the verified number back if the profile lost it
    return { status: 200, body: { mode: "recovered", token_hash: await deps.admin.magicLinkHash(alias) } };
  }

  if (!caller.isAnonymous) return { status: 409, body: { error: "already_permanent" } };
  await deps.admin.upgrade(caller.id, alias, phone);
  return { status: 200, body: { mode: "linked" } };
}
