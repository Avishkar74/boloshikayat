import type { Category, ComplaintState, NeedsYouReason, Severity, StepCode, StepParams } from "@bolo/shared";
import { supabase, userId } from "./supabase";

// Read side of My complaints (TRD 4.4), plus the user's Retry and Cancel actions (state RPCs).

export type ComplaintRow = {
  id: string;
  state: ComplaintState;
  needs_you_reason: NeedsYouReason | null;
  category: Category;
  summary: string;
  description: string;
  severity: Severity;
  location_text: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  portal_id: string | null;
  ticket_number: string | null;
  failure_reason: string | null;
  photo_paths: string[];
  created_at: string;
};

export type StepRow = { id: number; code: StepCode; params: StepParams; created_at: string };

const COLUMNS = "id,state,needs_you_reason,category,summary,description,severity,location_text,address,lat,lng,portal_id,ticket_number,failure_reason,photo_paths,created_at";

export async function listComplaints(): Promise<ComplaintRow[]> {
  const { data, error } = await supabase.from("complaints").select(COLUMNS).eq("user_id", await userId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as ComplaintRow[];
}

export async function getComplaint(id: string): Promise<{ complaint: ComplaintRow; steps: StepRow[]; screenshotPath: string | null }> {
  const [c, s, j] = await Promise.all([
    supabase.from("complaints").select(COLUMNS).eq("id", id).eq("user_id", await userId()).single(),
    supabase.from("complaint_steps").select("id,code,params,created_at").eq("complaint_id", id).order("id"),
    supabase.from("filing_jobs").select("screenshot_path").eq("complaint_id", id).not("screenshot_path", "is", null)
      .order("id", { ascending: false }).limit(1),
  ]);
  if (c.error) throw c.error;
  if (s.error) throw s.error;
  return { complaint: c.data as ComplaintRow, steps: (s.data ?? []) as StepRow[], screenshotPath: j.data?.[0]?.screenshot_path ?? null };
}

/** Live updates while the app is open (TRD 5.4). Returns an unsubscribe function. */
export function watchComplaints(onChange: () => void, complaintId?: string): () => void {
  const filter = complaintId ? `complaint_id=eq.${complaintId}` : undefined;
  const channel = supabase
    .channel(`complaints-${complaintId ?? "all"}-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "complaints", ...(complaintId ? { filter: `id=eq.${complaintId}` } : {}) }, onChange)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "complaint_steps", ...(filter ? { filter } : {}) }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

export async function signedUrl(bucket: "complaint-photos" | "dry-run-screenshots", path: string): Promise<string | null> {
  const { data } = await supabase.storage.from(bucket).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Starts the agent on a drafted complaint: it fills the form and asks before submitting. */
export async function confirmComplaint(id: string) {
  const { error } = await supabase.rpc("confirm_complaint", { p_complaint_id: id });
  if (error) throw error;
}

export async function retryComplaint(id: string) {
  const { error } = await supabase.rpc("retry_complaint", { p_complaint_id: id });
  if (error) throw error;
}

export async function cancelComplaint(id: string) {
  const { error } = await supabase.rpc("cancel_complaint", { p_complaint_id: id });
  if (error) throw error;
}
