import type { InfoRequestKind, SubmitPreview } from "@bolo/shared";
import { supabase, userId } from "./supabase";

// "Needs you" requests (TRD decision 24): what the filing worker asked this user for, and the answers.

export type InfoRequest = {
  id: number; complaint_id: string; field: string; kind: InfoRequestKind; label: string; reason: string;
  pattern: string | null; options: { value: string; label: string }[] | null; preview: SubmitPreview | null; created_at: string;
};

const COLUMNS = "id,complaint_id,field,kind,label,reason,pattern,options,preview,created_at";

export async function openRequests(complaintId?: string): Promise<InfoRequest[]> {
  let q = supabase.from("info_requests").select(COLUMNS).eq("user_id", await userId()).eq("status", "open").order("id");
  if (complaintId) q = q.eq("complaint_id", complaintId);
  const { data, error } = await q;
  if (error) throw error;
  return data as InfoRequest[];
}

export async function answerRequest(id: number, answer: string): Promise<void> {
  const { error } = await supabase.rpc("answer_info_request", { p_request_id: id, p_answer: answer });
  if (error) throw error;
}

/** The OTP goes to the send-otp function, which hands it to the waiting worker; it is never stored. */
export async function sendOtp(id: number, otp: string): Promise<void> {
  const { error } = await supabase.functions.invoke("send-otp", { body: { requestId: id, otp } });
  if (error) throw error;
}

export function watchRequests(onChange: () => void): () => void {
  const channel = supabase.channel(`requests-${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "info_requests" }, onChange)
    .subscribe();
  return () => { supabase.removeChannel(channel); };
}

/** Saves this device's push address for the signed-in user (TRD 8.1). Refreshes last_seen, and moves a token
 * that another user registered earlier on this device to the current user. */
export async function savePushToken(token: string, platform: string): Promise<void> {
  const { error } = await supabase.rpc("register_push_token", { p_token: token, p_platform: platform });
  if (error) throw error;
}

/** Forgets this device's push address (sign-out). */
export async function forgetPushToken(token: string): Promise<void> {
  const { error } = await supabase.rpc("unregister_push_token", { p_token: token });
  if (error) throw error;
}
