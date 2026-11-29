import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { KeyNotSetError } from "./errors";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY; // publishable key only; secrets stay in Edge Functions

/** The first missing setting, or null when the backend is configured. */
export const missingBackendKey: string | null = !url ? "EXPO_PUBLIC_SUPABASE_URL" : !key ? "EXPO_PUBLIC_SUPABASE_KEY" : null;

// Without settings the client points nowhere useful; every call then fails and screens show "not set"
// (via ensureSession and describeError) instead of the app refusing to start.
const client = (storageKey?: string) => createClient(url || "http://backend-not-configured.invalid", key || "not-set", {
  auth: { storage: AsyncStorage, storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
export const supabase = client();
/** The admin dashboard signs in on its own, so it never replaces the citizen's anonymous session. */
export const adminSupabase = client("bolo-admin");

// MVP: onboarding is skipped, so the development user is an anonymous Supabase user (TRD 13.1).
// It is linked to the Firebase-verified identity when onboarding is turned on.
export async function ensureSession(): Promise<void> {
  if (missingBackendKey) throw new KeyNotSetError(missingBackendKey);
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
}
