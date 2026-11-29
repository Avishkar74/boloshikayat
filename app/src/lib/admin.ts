import type { StepCode, StepParams } from "@bolo/shared";
import type { ComplaintRow } from "./complaints";
import { KeyNotSetError } from "./errors";
import { adminSupabase as db, missingBackendKey } from "./supabase";

// Read side of the admin dashboard (TRD decision 22). Everything here is a plain select: the
// "admins read ..." policies decide what an admin sees, and there is no write path at all.

export type AdminComplaint = ComplaintRow & {
  user_id: string; language: string; city: string | null; user_words: string | null;
  anonymous_requested: boolean; confirmed_at: string | null; updated_at: string;
};
export type AdminProfile = {
  id: string; full_name: string | null; mobile: string | null; email: string | null; city: string | null;
  language: string; consent_at: string | null; created_at: string;
};
export type AdminJob = {
  id: number; complaint_id: string; mode: string; status: string; attempts: number; max_attempts: number;
  worker_id: string | null; last_error: string | null; screenshot_path: string | null; created_at: string; updated_at: string;
};
export type AdminSteps = { id: number; code: StepCode; params: StepParams; created_at: string }[];
export type AdminMessages = { id: number; role: "user" | "agent"; mode: string; language: string; text: string; created_at: string }[];

const LIMIT = 500; // shortcut: newest 500 of each, add paging when there are more

export async function adminSignIn(email: string, password: string): Promise<void> {
  if (missingBackendKey) throw new KeyNotSetError(missingBackendKey);
  const { error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw error;
}

export const adminSignOut = () => db.auth.signOut();

/** The signed-in admin's email, "not_admin" for any other account, or null when signed out. */
export async function adminWho(): Promise<string | "not_admin" | null> {
  const { data } = await db.auth.getSession();
  if (!data.session) return null;
  const { data: ok, error } = await db.rpc("is_admin");
  if (error) throw error;
  return ok ? (data.session.user.email ?? "admin") : "not_admin";
}

export async function loadOverview() {
  const [c, p, j] = await Promise.all([
    db.from("complaints").select("*").order("created_at", { ascending: false }).limit(LIMIT),
    db.from("profiles").select("id,full_name,mobile,email,city,language,consent_at,created_at")
      .order("created_at", { ascending: false }).limit(LIMIT),
    db.from("filing_jobs").select("id,complaint_id,mode,status,attempts,max_attempts,worker_id,last_error,screenshot_path,created_at,updated_at")
      .order("id", { ascending: false }).limit(LIMIT),
  ]);
  for (const r of [c, p, j]) if (r.error) throw r.error;
  return { complaints: c.data as AdminComplaint[], profiles: p.data as AdminProfile[], jobs: j.data as AdminJob[] };
}

export async function loadComplaintDetail(id: string) {
  const [s, m] = await Promise.all([
    db.from("complaint_steps").select("id,code,params,created_at").eq("complaint_id", id).order("id"),
    db.from("conversation_messages").select("id,role,mode,language,text,created_at").eq("complaint_id", id).order("id"),
  ]);
  if (s.error) throw s.error;
  if (m.error) throw m.error;
  return { steps: s.data as AdminSteps, messages: m.data as AdminMessages };
}

export async function adminSignedUrl(bucket: "complaint-photos" | "dry-run-screenshots", path: string) {
  const { data } = await db.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Reloads on any complaint or step change, for every user (Realtime applies the admin policies). */
export function watchEverything(onChange: () => void): () => void {
  const channel = db.channel(`admin-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "complaints" }, onChange)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "complaint_steps" }, onChange)
    .subscribe();
  return () => { db.removeChannel(channel); };
}
