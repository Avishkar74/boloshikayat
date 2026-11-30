import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { supabase } from "./supabase";

// Sign in and sign up with Google, or with e-mail and password (TRD decision 32).

/** Where Google and the confirmation e-mail send the user back to; must be in the project's redirect URLs. */
const returnTo = () => (Platform.OS === "web" ? `${window.location.origin}/signin` : Linking.createURL("/signin"));

export type AuthSettings = { google: boolean };

/** What the project has switched on, so the screen never offers a button that would fail. */
export async function authSettings(): Promise<AuthSettings> {
  const res = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
    headers: { apikey: process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "" },
  });
  if (!res.ok) throw new Error(`auth settings ${res.status}`);
  const body = (await res.json()) as { external?: { google?: boolean } };
  return { google: !!body.external?.google };
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export async function signUp(email: string, password: string): Promise<"signed_in" | "check_email" | "exists"> {
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: returnTo() } });
  if (error) throw error;
  if (data.session) return "signed_in";
  // With e-mail confirmation on, an address that already has an account comes back with no identities.
  return data.user?.identities?.length === 0 ? "exists" : "check_email";
}

export async function signInWithGoogle(): Promise<void> {
  const native = Platform.OS !== "web";
  const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: returnTo(), skipBrowserRedirect: native } });
  if (error) throw error;
  if (native && data.url) await Linking.openURL(data.url); // comes back as boloshikayat://signin?code=…
}

/** Native only: the web client reads the code from the address by itself. */
export async function finishRedirect(code: string): Promise<void> {
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) throw error;
}
