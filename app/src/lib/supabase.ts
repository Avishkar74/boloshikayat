import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY; // publishable key only; secrets stay in Edge Functions

/** The first missing setting, or null when the backend is configured. */
export const missingBackendKey: string | null = !url ? "EXPO_PUBLIC_SUPABASE_URL" : !key ? "EXPO_PUBLIC_SUPABASE_KEY" : null;

// Without settings the client points nowhere useful; every call then fails and screens say so instead of the
// app refusing to start.
// `fromUrl`: the web app reads the sign-in code Google or the confirmation e-mail sends back in the address.
const client = (storageKey: string | undefined, fromUrl: boolean) => createClient(url || "http://backend-not-configured.invalid", key || "not-set", {
  auth: {
    storage: AsyncStorage, ...(storageKey ? { storageKey } : {}), persistSession: true, autoRefreshToken: true,
    flowType: "pkce", detectSessionInUrl: fromUrl,
  },
});
export const supabase = client(undefined, typeof document !== "undefined");
/** The admin dashboard signs in on its own, so it never replaces the citizen's session. */
export const adminSupabase = client("bolo-admin", false);

/** The signed-in user's id. Citizen reads filter on it: an admin's account could otherwise read every row. */
export async function userId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("not signed in");
  return data.session.user.id;
}
