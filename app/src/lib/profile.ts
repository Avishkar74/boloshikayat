import type { Language } from "@bolo/shared";
import { supabase, userId as uid } from "./supabase";
import type { normalizeProfile } from "./validation";

// Profile and settings (TRD 4.5). The worker never reads these in a dry run: it stops before step 3.

export type Profile = {
  full_name: string | null; mobile: string | null; email: string | null; city: string | null; language: Language;
  father_name: string | null; address: string | null; consent_at?: string | null;
};

export async function getProfile(): Promise<Profile> {
  const { data, error } = await supabase.from("profiles").select("full_name,mobile,email,city,language,father_name,address").eq("id", await uid()).single();
  if (error) throw error;
  return data as Profile;
}

/** The e-mail is the one signed in with, so it is never written from here. */
export async function saveProfile({ email: _email, ...p }: Partial<Profile>): Promise<void> {
  const { error } = await supabase.from("profiles").update(p).eq("id", await uid());
  if (error) throw error;
}

/** Saves the required details and opens the app to this account. Fails with `mobile_taken` for a used number. */
export async function completeOnboarding(p: ReturnType<typeof normalizeProfile>): Promise<void> {
  const { error } = await supabase.rpc("complete_onboarding", {
    p_full_name: p.full_name, p_mobile: p.mobile, p_father_name: p.father_name, p_address: p.address, p_city: p.city,
  });
  if (error) throw error;
}

/** Deletes every complaint, photo, screenshot and profile detail of this user (PRD privacy). */
export async function deleteMyData(): Promise<void> {
  const id = await uid();
  for (const bucket of ["complaint-photos", "dry-run-screenshots"] as const) {
    const { data: folders } = await supabase.storage.from(bucket).list(id);
    for (const f of folders ?? []) {
      // dry-run screenshots sit one level deeper: <user>/<complaint>/<job>.png
      const { data: inner } = f.id ? { data: null } : await supabase.storage.from(bucket).list(`${id}/${f.name}`);
      const paths = inner ? inner.map((x) => `${id}/${f.name}/${x.name}`) : [`${id}/${f.name}`];
      if (paths.length) await supabase.storage.from(bucket).remove(paths);
    }
  }
  const { error } = await supabase.rpc("delete_my_data");
  if (error) throw error;
}
