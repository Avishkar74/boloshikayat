import { useEffect, useSyncExternalStore } from "react";
import { missingBackendKey, supabase } from "./supabase";

// Who is using the app (TRD decision 32): a guest, a signed-in user who still has to finish onboarding ("new"),
// or one who may report problems ("ready"). One shared copy, so every gate agrees.

export type AccountStatus = "loading" | "guest" | "new" | "ready" | "offline";
export type Account = { status: AccountStatus; email: string; name: string };

const GUEST: Account = { status: "guest", email: "", name: "" };
let account: Account = { ...GUEST, status: "loading" };
const listeners = new Set<() => void>();

function set(next: Account) {
  account = next;
  listeners.forEach((f) => f());
}

/** Reads the session and the profile again, e.g. right after onboarding. */
export async function refreshAccount(): Promise<void> {
  if (missingBackendKey) return set(GUEST);
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user || user.is_anonymous) return set(GUEST); // guest sessions from earlier versions do not count
  const meta = user.user_metadata as { full_name?: string; name?: string };
  const who = { email: user.email ?? "", name: meta.full_name ?? meta.name ?? "" };
  const { data: row, error } = await supabase.from("profiles").select("onboarded_at").eq("id", user.id).single();
  if (error) {
    if (account.status !== "ready") set({ ...who, status: "offline" }); // a blip must not throw a working user out
    return;
  }
  set({ ...who, status: row.onboarded_at ? "ready" : "new" });
}

let started = false;
function start() {
  if (started) return;
  started = true;
  const refresh = () => { refreshAccount().catch(() => set({ ...account, status: "offline" })); };
  // Supabase calls must not run inside its own auth callback, hence the timeout.
  supabase.auth.onAuthStateChange((event) => { if (event !== "TOKEN_REFRESHED") setTimeout(refresh, 0); });
  refresh();
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => { listeners.delete(f); };
};
const read = () => account;

/** Follows the account without creating a session. */
export function useAccount(): Account {
  useEffect(start, []);
  return useSyncExternalStore(subscribe, read, read);
}
