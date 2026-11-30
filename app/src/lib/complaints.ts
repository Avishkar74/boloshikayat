import type { Category, ComplaintState, JobStatus, NeedsYouReason, Severity, StepCode, StepParams } from "@bolo/shared";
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

/** The latest filing job: whether it is waiting for a worker, running, or past the point of no return (Submit pressed). */
export type JobRow = { id: number; status: JobStatus; submitStarted: boolean; createdAt: string };

const COLUMNS = "id,state,needs_you_reason,category,summary,description,severity,location_text,address,lat,lng,portal_id,ticket_number,failure_reason,photo_paths,created_at";

export async function listComplaints(): Promise<ComplaintRow[]> {
  const { data, error } = await supabase.from("complaints").select(COLUMNS).eq("user_id", await userId())
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as ComplaintRow[];
}

export type ComplaintDetail = { complaint: ComplaintRow; steps: StepRow[]; screenshotPath: string | null; job: JobRow | null };

export async function getComplaint(id: string): Promise<ComplaintDetail> {
  const [c, s, j] = await Promise.all([
    supabase.from("complaints").select(COLUMNS).eq("id", id).eq("user_id", await userId()).single(),
    supabase.from("complaint_steps").select("id,code,params,created_at").eq("complaint_id", id).order("id"),
    supabase.from("filing_jobs").select("id,status,submit_started_at,created_at,screenshot_path").eq("complaint_id", id)
      .order("id", { ascending: false }).limit(5),
  ]);
  if (c.error) throw c.error;
  if (s.error) throw s.error;
  const jobs = (j.data ?? []) as { id: number; status: JobStatus; submit_started_at: string | null; created_at: string; screenshot_path: string | null }[];
  const latest = jobs[0];
  return {
    complaint: c.data as ComplaintRow,
    steps: (s.data ?? []) as StepRow[],
    screenshotPath: jobs.find((x) => x.screenshot_path)?.screenshot_path ?? null,
    job: latest ? { id: latest.id, status: latest.status, submitStarted: !!latest.submit_started_at, createdAt: latest.created_at } : null,
  };
}

/** The one-line titles of some complaints, by id (for the banner that names which complaint needs the user). */
export async function complaintTitles(ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await supabase.from("complaints").select("id,summary").in("id", ids).eq("user_id", await userId());
  if (error) throw error;
  return Object.fromEntries((data ?? []).map((r: { id: string; summary: string }) => [r.id, r.summary]));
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

/** Stops the agent and puts the complaint back to a draft ("Keep as draft"). Nothing is sent. */
export async function cancelComplaint(id: string) {
  const { error } = await supabase.rpc("cancel_complaint", { p_complaint_id: id });
  if (error) throw error;
}

/** Removes a draft for good (the policy lets an owner delete a drafted complaint only). Used after cancelComplaint for "Cancel this complaint". */
export async function deleteDraft(id: string) {
  const { error } = await supabase.from("complaints").delete().eq("id", id).eq("state", "drafted");
  if (error) throw error;
}

/** Cancels the complaint: the agent stops, the portal form closes, nothing is sent and the complaint is removed from My complaints. */
export async function discardComplaint(id: string) {
  await cancelComplaint(id);
  await deleteDraft(id);
}

/** A drafted complaint's place can be corrected (edit policy: drafts only). */
export async function updateDraftLocation(id: string, place: { address: string; lat: number; lng: number }) {
  const { error } = await supabase.from("complaints").update({ address: place.address, location_text: place.address, lat: place.lat, lng: place.lng }).eq("id", id);
  if (error) throw error;
}

/** Corrects the address of a failed complaint and files it again: back to a draft (the only state that may be edited), edit, confirm. */
export async function fixAddressAndRetry(id: string, place: { address: string; lat: number; lng: number }, refile: boolean) {
  await cancelComplaint(id);
  await updateDraftLocation(id, place);
  if (refile) await confirmComplaint(id);
}
