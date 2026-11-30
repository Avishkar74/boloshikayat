import { mapFirebaseError, PhoneAuthError } from "./phoneShared";

// Phone verification on Android/iOS with @react-native-firebase/auth (needs a development build; not Expo Go).
// The native module is loaded lazily inside try/catch so Expo Go and builds without google-services still start.
// Interface (same in phone.web.ts): phoneUnavailable, sendCode, confirmCode (resolves to a Firebase ID token).

type FirebaseAuth = typeof import("@react-native-firebase/auth");

let mod: FirebaseAuth | null | undefined;
function load(): FirebaseAuth | null {
  if (mod !== undefined) return mod;
  try {
    const m = require("@react-native-firebase/auth") as FirebaseAuth;
    m.getAuth(); // throws when the native module or the default Firebase app is missing
    mod = m;
  } catch {
    mod = null;
  }
  return mod;
}

/** Why phone verification cannot run here, or null when it can. */
export const phoneUnavailable = (): "needs_native_build" | "not_configured" | null => (load() ? null : "needs_native_build");

type Pending = { confirm(code: string): Promise<unknown> };
let pending: Pending | null = null;

/** Sends the SMS code. `e164` like +919876543210. */
export async function sendCode(e164: string): Promise<void> {
  const m = load();
  if (!m) throw new PhoneAuthError("needs_native_build");
  try {
    pending = await m.signInWithPhoneNumber(m.getAuth(), e164);
  } catch (e) {
    throw mapFirebaseError(e);
  }
}

/** Checks the 6-digit code and returns a fresh Firebase ID token. Firebase's own session is dropped afterwards:
 *  the token is only proof of the number for link-phone; Supabase is the app's session. */
export async function confirmCode(code: string): Promise<string> {
  const m = load();
  if (!m) throw new PhoneAuthError("needs_native_build");
  if (!pending) throw new PhoneAuthError("no_pending_code");
  try {
    const credential = await pending.confirm(code) as { user: Parameters<FirebaseAuth["getIdToken"]>[0] };
    const token = await m.getIdToken(credential.user, true);
    pending = null;
    await m.signOut(m.getAuth()).catch(() => {});
    return token;
  } catch (e) {
    throw mapFirebaseError(e);
  }
}

export function cancelPending(): void {
  pending = null;
}
