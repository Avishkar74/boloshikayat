import { getApp, getApps, initializeApp } from "firebase/app";
import {
  type Auth, type ConfirmationResult, getAuth, getIdToken, RecaptchaVerifier, signInWithPhoneNumber, signOut,
} from "firebase/auth";
import { mapFirebaseError, PhoneAuthError } from "./phoneShared";

// Phone verification on the web with the Firebase JS SDK and an invisible reCAPTCHA. Config comes from
// EXPO_PUBLIC_FIREBASE_* (see app/.env.example); nothing is hardcoded. Same interface as phone.ts.

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const phoneUnavailable = (): "needs_native_build" | "not_configured" | null =>
  config.apiKey && config.authDomain && config.projectId && config.appId ? null : "not_configured";

let auth: Auth | null = null;
let verifier: RecaptchaVerifier | null = null;
let pending: ConfirmationResult | null = null;

function getFirebaseAuth(): Auth {
  if (!auth) auth = getAuth(getApps().length ? getApp() : initializeApp(config));
  return auth;
}

function freshVerifier(a: Auth): RecaptchaVerifier {
  verifier?.clear();
  const holder = document.createElement("div");
  holder.style.display = "none";
  document.body.appendChild(holder);
  verifier = new RecaptchaVerifier(a, holder, { size: "invisible" });
  return verifier;
}

export async function sendCode(e164: string): Promise<void> {
  if (phoneUnavailable()) throw new PhoneAuthError("not_configured");
  try {
    const a = getFirebaseAuth();
    pending = await signInWithPhoneNumber(a, e164, freshVerifier(a));
  } catch (e) {
    verifier?.clear();
    verifier = null;
    throw mapFirebaseError(e);
  }
}

export async function confirmCode(code: string): Promise<string> {
  if (!pending) throw new PhoneAuthError("no_pending_code");
  try {
    const credential = await pending.confirm(code);
    const token = await getIdToken(credential.user, true);
    pending = null;
    await signOut(getFirebaseAuth()).catch(() => {});
    return token;
  } catch (e) {
    throw mapFirebaseError(e);
  }
}

export function cancelPending(): void {
  pending = null;
}
