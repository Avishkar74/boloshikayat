import {
  portalForLocation,
  type ChatMessage,
  type ConverseRequest,
  type ConverseResponse,
  type GeoLocation,
  type InputMode,
  type Language,
  type PortalId,
  type StructuredComplaint,
} from "@bolo/shared";
import { supabase } from "./supabase";

export async function converse(req: ConverseRequest): Promise<ConverseResponse> {
  const { data, error } = await supabase.functions.invoke<ConverseResponse>("converse", { body: req });
  if (error || !data) throw error ?? new Error("empty converse response");
  return data;
}

export type Turn = ChatMessage & { mode: InputMode };

export type SaveResult = { complaintId: string; portal: PortalId | null };

// Saves the draft with its conversation. If the location has a portal, confirms it (Drafted -> Filing,
// which queues a dry-run filing job); otherwise it stays Drafted (TRD decision 6).
export async function saveAndConfirm(args: {
  complaint: StructuredComplaint;
  location: GeoLocation | null;
  language: Language;
  turns: Turn[];
}): Promise<SaveResult> {
  const { complaint: c, location, language, turns } = args;
  const portal = location ? portalForLocation(location) : null;

  const { data, error } = await supabase
    .from("complaints")
    .insert({
      language,
      category: c.category,
      summary: c.summary,
      description: c.description,
      severity: c.severity,
      location_text: c.locationText,
      user_words: c.userWords,
      anonymous_requested: c.anonymousRequested,
      lat: location?.lat ?? null,
      lng: location?.lng ?? null,
      address: location?.address ?? null,
      city: location?.city ?? null,
      portal_id: portal,
    })
    .select("id")
    .single();
  if (error) throw error;
  const complaintId = data.id as string;

  const { error: msgError } = await supabase.from("conversation_messages").insert(
    turns.map((t) => ({ complaint_id: complaintId, role: t.role, mode: t.mode, language, text: t.text })),
  );
  if (msgError) throw msgError;

  if (portal) {
    const { error: rpcError } = await supabase.rpc("confirm_complaint", { p_complaint_id: complaintId });
    if (rpcError) throw rpcError;
  }
  return { complaintId, portal };
}
