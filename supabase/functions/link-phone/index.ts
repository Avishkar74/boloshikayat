// POST /functions/v1/link-phone {idToken, confirmSwitch?} (user JWT). Ties the signed-in (anonymous) user to a
// phone number proven with Firebase Phone Auth, so complaints survive clearing app data.
//   -> {mode:"linked"}                                   this account is now permanent, nothing moved
//   -> {mode:"recovered", token_hash}                    a permanent account owns this phone: call
//                                                        supabase.auth.verifyOtp({token_hash, type:"magiclink"})
//   -> {mode:"merge_not_supported", has_complaints}      same, but this device has complaints that would be left
//                                                        behind; repeat with confirmSwitch:true after the user agrees
// Errors: 400 invalid_request|unsupported_number, 401 invalid_token|not signed in, 409 already_permanent,
// 413 payload_too_large, 429 rate_limited (daily limit), 502 verifier_unavailable, 503 key_not_set.
// Secrets: FIREBASE_PROJECT_ID. Optional: PHONE_LINK_DAILY_LIMIT (default 10).
import { createLinkPhoneHandler } from "../_shared/handlers/linkPhone.ts";
import { supabasePhoneAdmin } from "../_shared/phone/admin.ts";
import { cachedJwks } from "../_shared/phone/firebase.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const url = env("SUPABASE_URL");
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
const limit = Number(env("PHONE_LINK_DAILY_LIMIT"));
const dailyLimit = Number.isInteger(limit) && limit > 0 ? limit : 10;

Deno.serve(createLinkPhoneHandler({
  url,
  serviceKey,
  projectId: env("FIREBASE_PROJECT_ID"),
  admin: supabasePhoneAdmin({ url, serviceKey, dailyLimit }),
  fetchJwks: cachedJwks(),
}));
