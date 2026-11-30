import {
  parsePhoton,
  parsePhotonReverse,
  photonReverseUrl,
  photonSearchUrl,
  routeComplaint,
  wardAt,
  type ChatMessage,
  type ConverseRequest,
  type ConverseResponse,
  type GeoLocation,
  type InputMode,
  type Language,
  type PlaceHit,
  type Route,
  type StructuredComplaint,
} from "@bolo/shared";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { readArrayBuffer } from "./bytes";
import { KeyNotSetError } from "./errors";
import { supabase } from "./supabase";

/** A converse failure with the HTTP status and the function's error code (see describeError for the messages). */
export class ConverseError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, code?: string) {
    super(`converse failed (${status}${code ? ` ${code}` : ""})`);
    this.name = "ConverseError";
    this.status = status;
    this.code = code;
  }
}

export async function converse(req: ConverseRequest): Promise<ConverseResponse> {
  const { data, error } = await supabase.functions.invoke<ConverseResponse>("converse", { body: req });
  if (error instanceof FunctionsHttpError) {
    // The function answers 503 {error: "key_not_set", missing: "GEMINI_API_KEY"} when a server secret is missing.
    const body = await error.context.json().catch(() => null) as { error?: string; missing?: string } | null;
    if (body?.error === "key_not_set" && body.missing) throw new KeyNotSetError(body.missing);
    throw new ConverseError(error.context.status, body?.error);
  }
  if (error || !data) throw error ?? new Error("empty converse response");
  return data;
}

export type Turn = ChatMessage & { mode: InputMode };

/** `assisted`: the worker will fill the form. Otherwise the user files it on `portal` themselves, if one was found. */
export type SaveResult = { complaintId: string; portal: string | null; assisted: boolean };

export const routeFor = (location: GeoLocation | null, c: StructuredComplaint): Route | null =>
  routeComplaint({ ...(location ?? {}), text: c.locationText }, c);

// Saves the draft with its conversation. When the agent can fill the portal, confirms it (Drafted -> Filing,
// which queues a dry-run filing job); otherwise it stays Drafted with the portal chosen (TRD decisions 6, 31).
/** Progress of one save, kept by the caller between tries so a retry continues instead of inserting a second draft. */
export type SaveAttempt = { complaintId?: string; photoPaths?: string[]; messagesSaved?: boolean };

export async function saveAndConfirm(args: {
  complaint: StructuredComplaint;
  location: GeoLocation | null;
  language: Language;
  turns: Turn[];
  photoUris: string[];
  attempt?: SaveAttempt;
}): Promise<SaveResult> {
  const { complaint: c, location, language, turns, photoUris } = args;
  const attempt = args.attempt ?? {};
  const route = routeFor(location, c);
  const portal = route?.channel.id ?? null;
  if (!attempt.complaintId) {
    attempt.photoPaths ??= await Promise.all(photoUris.map(uploadPhoto));
    attempt.complaintId = await insertDraft(c, location, language, portal, attempt.photoPaths);
  }
  const complaintId = attempt.complaintId;

  if (!attempt.messagesSaved) {
    const { error: msgError } = await supabase.from("conversation_messages").insert(
      turns.map((t) => ({ complaint_id: complaintId, role: t.role, mode: t.mode, language, text: t.text })),
    );
    if (msgError) throw msgError;
    attempt.messagesSaved = true;
  }

  const assisted = route?.assisted ?? false;
  if (assisted) {
    const { error: rpcError } = await supabase.rpc("confirm_complaint", { p_complaint_id: complaintId });
    if (rpcError) throw rpcError;
  }
  return { complaintId, portal, assisted };
}

async function insertDraft(
  c: StructuredComplaint, location: GeoLocation | null, language: Language, portal: string | null, photoPaths: string[],
): Promise<string> {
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
      pincode: location?.pincode ?? null,
      ward: location?.ward ?? null,
      accuracy_m: location?.accuracyM ?? null,
      portal_id: portal,
      photo_paths: photoPaths,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

// Photos live under complaint-photos/<user id>/ (Storage policy "own photos write").
async function uploadPhoto(uri: string): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  const path = `${auth.user!.id}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.jpg`;
  const bytes = await readArrayBuffer(uri);
  const { error } = await supabase.storage.from("complaint-photos").upload(path, bytes, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

// ---- Address lookup: Photon, called from the device (shared/src/photon.ts says why). ----

export type ReverseGeocode = {
  address: string;
  city: string;
  pincode: string | null;
  ward: string | null;
  sublocality: string | null;
  state: string;
  county: string;
  country: string;
};
export type AddressSuggestion = PlaceHit;

/** Thrown by the lookups; `status` is 429 rate limited, 503 the service refused or is down, or 0 offline. */
export class GeocodeError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`geocode failed (${status})`);
    this.name = "GeocodeError";
    this.status = status;
  }
}

const LOOKUP_TIMEOUT_MS = 8000;

async function lookup(url: string): Promise<unknown> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), LOOKUP_TIMEOUT_MS);
  try {
    // Browsers name themselves; the native apps must say who they are (Photon's fair-use policy).
    const headers: Record<string, string> = typeof document === "undefined" ? { "User-Agent": "BoloShikayat/1.0" } : {};
    const res = await fetch(url, { headers, signal: abort.signal });
    if (!res.ok) throw new GeocodeError(res.status === 429 ? 429 : 503);
    return await res.json();
  } catch (e) {
    throw e instanceof GeocodeError ? e : new GeocodeError(0);
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocode(lat: number, lng: number): Promise<ReverseGeocode> {
  const place = parsePhotonReverse(await lookup(photonReverseUrl(lat, lng)));
  const ward = wardAt(lat, lng); // the polygons decide the ward and whether this is Bengaluru
  return {
    ...place,
    city: ward ? "Bengaluru" : place.city,
    ward: ward?.name ?? place.sublocality,
    state: ward ? "Karnataka" : place.state,
    country: ward ? "IN" : place.country,
  };
}

export async function searchAddress(q: string, near?: { lat: number; lng: number }): Promise<AddressSuggestion[]> {
  return parsePhoton(await lookup(photonSearchUrl(q, near)));
}
