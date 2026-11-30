import { FunctionsHttpError } from "@supabase/supabase-js";
import { mapLinkError, PhoneAuthError } from "./phoneShared";
import { supabase } from "./supabase";

// Ties the Supabase user to a phone proven with Firebase, through the link-phone Edge Function.

export type LinkOutcome = "linked" | "recovered" | "needs_confirm";

type LinkResponse =
  | { mode: "linked" }
  | { mode: "recovered"; token_hash: string }
  | { mode: "merge_not_supported"; has_complaints: true };

/** `confirmSwitch` is true after the user agreed to leave this device's unsaved complaints behind. */
export async function linkVerifiedPhone(idToken: string, confirmSwitch = false): Promise<LinkOutcome> {
  const { data, error } = await supabase.functions.invoke<LinkResponse>("link-phone", { body: { idToken, confirmSwitch } });
  if (error instanceof FunctionsHttpError) {
    throw mapLinkError(await error.context.json().catch(() => null) as { error?: string } | null);
  }
  if (error || !data) throw new PhoneAuthError("network");
  if (data.mode === "merge_not_supported") return "needs_confirm";
  if (data.mode === "recovered") {
    const { error: otpError } = await supabase.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" });
    if (otpError) throw new PhoneAuthError("failed", "verifyOtp");
    return "recovered";
  }
  await supabase.auth.refreshSession(); // the token's is_anonymous claim is stale after the upgrade
  return "linked";
}

export type PhoneStatus = { verified: boolean; mobile: string | null };

/** Verified = a permanent (non-anonymous) account whose profile number was verified by link-phone. */
export async function getPhoneStatus(): Promise<PhoneStatus> {
  const { data } = await supabase.auth.getUser();
  if (!data.user || data.user.is_anonymous) return { verified: false, mobile: null };
  const { data: row } = await supabase.from("profiles").select("mobile,mobile_verified").eq("id", data.user.id).single();
  const p = row as { mobile: string | null; mobile_verified: boolean } | null;
  return { verified: !!p?.mobile_verified, mobile: p?.mobile ?? null };
}
