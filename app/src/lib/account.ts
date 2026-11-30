import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { phoneUnavailable } from "./phone";
import { supabase } from "./supabase";

// A citizen account is a Supabase user made permanent by verifying a mobile number (TRD decision 31); until
// then the visitor is a guest, anonymous or not signed in.

export type AccountStatus = "loading" | "guest" | "account";

/** The web app asks for an account whenever phone sign-in can work; without its settings guests are let in. */
export const accountRequired = (): boolean => Platform.OS === "web" && phoneUnavailable() === null;

/** Follows the session without creating one. */
export function useAccount(): AccountStatus {
  const [status, setStatus] = useState<AccountStatus>("loading");
  useEffect(() => {
    const of = (user?: { is_anonymous?: boolean } | null) => (user && !user.is_anonymous ? "account" : "guest");
    supabase.auth.getSession().then(({ data }) => setStatus(of(data.session?.user))).catch(() => setStatus("guest"));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setStatus(of(session?.user)));
    return () => data.subscription.unsubscribe();
  }, []);
  return status;
}
