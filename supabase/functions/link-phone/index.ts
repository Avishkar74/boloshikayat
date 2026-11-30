// POST /functions/v1/link-phone {idToken, confirmSwitch?} (user JWT). Ties the signed-in (anonymous) user to a
// phone number proven with Firebase Phone Auth, so complaints survive clearing app data.
//   -> {mode:"linked"}                                   this account is now permanent, nothing moved
//   -> {mode:"recovered", token_hash}                    a permanent account owns this phone: call
//                                                        supabase.auth.verifyOtp({token_hash, type:"magiclink"})
//   -> {mode:"merge_not_supported", has_complaints}      same, but this device has complaints that would be left
//                                                        behind; repeat with confirmSwitch:true after the user agrees
// Errors: 400 invalid_request|unsupported_number, 401 invalid_token|not signed in, 409 already_permanent,
// 429 rate_limited (daily limit), 502 verifier_unavailable, 503 key_not_set.
// Secrets: FIREBASE_PROJECT_ID. Optional: PHONE_LINK_DAILY_LIMIT (default 10).
import { supabasePhoneAdmin } from "../_shared/phone/admin.ts";
import { cachedJwks } from "../_shared/phone/firebase.ts";
import { linkPhone } from "../_shared/phone/link.ts";

const env = (name: string) => Deno.env.get(name) ?? "";
const url = env("SUPABASE_URL");
const service = env("SUPABASE_SERVICE_ROLE_KEY");
const projectId = env("FIREBASE_PROJECT_ID");
const dailyLimit = Number.isInteger(Number(env("PHONE_LINK_DAILY_LIMIT"))) && Number(env("PHONE_LINK_DAILY_LIMIT")) > 0
  ? Number(env("PHONE_LINK_DAILY_LIMIT")) : 10;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

const deps = {
  admin: supabasePhoneAdmin({ url, serviceKey: service, dailyLimit }),
  projectId,
  fetchJwks: cachedJwks(),
  log: (m: string) => console.log(m),
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!service) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);
  if (!projectId) return json({ error: "key_not_set", missing: "FIREBASE_PROJECT_ID" }, 503);

  // The caller (verify_jwt already checked the token is valid).
  const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: service, authorization: request.headers.get("authorization") ?? "" } });
  const user = who.ok ? await who.json() as { id: string; is_anonymous?: boolean } : null;
  if (!user) return json({ error: "not signed in" }, 401);

  const body = await request.json().catch(() => null) as { idToken?: unknown; confirmSwitch?: unknown } | null;
  try {
    const result = await linkPhone(deps, { id: user.id, isAnonymous: user.is_anonymous === true }, { idToken: body?.idToken, confirmSwitch: body?.confirmSwitch });
    return json(result.body, result.status);
  } catch {
    return json({ error: "server_error" }, 500);
  }
});
