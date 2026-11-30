import type { Fetch } from "../ai/ports.ts";
import { authenticate, errorTag, json, postOnly, readJson } from "../http/common.ts";
import type { FetchJwks } from "../phone/firebase.ts";
import { linkPhone, type PhoneAdmin } from "../phone/link.ts";

// POST /functions/v1/link-phone {idToken, confirmSwitch?} (user JWT). The decision logic is in phone/link.ts.

export type LinkPhoneHttpDeps = {
  url: string;
  serviceKey: string;
  projectId: string;
  admin: PhoneAdmin;
  fetchJwks: FetchJwks;
  fetch?: Fetch;
  now?: () => number;
  log?: (message: string) => void;
};

export function createLinkPhoneHandler(deps: LinkPhoneHttpDeps) {
  const log = deps.log ?? console.error;
  return postOnly(async (request) => {
    if (!deps.serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);
    if (!deps.projectId) return json({ error: "key_not_set", missing: "FIREBASE_PROJECT_ID" }, 503);

    const auth = await authenticate(request, { url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch });
    if ("response" in auth) return auth.response;
    const body = await readJson(request, 8192);
    if (!body.ok) return body.response;
    const b = (body.value ?? {}) as { idToken?: unknown; confirmSwitch?: unknown };
    try {
      const result = await linkPhone(
        { admin: deps.admin, projectId: deps.projectId, fetchJwks: deps.fetchJwks, now: deps.now, log },
        auth.caller,
        { idToken: b.idToken, confirmSwitch: b.confirmSwitch },
      );
      return json(result.body, result.status);
    } catch (e) {
      log(`link-phone: failed (${errorTag(e)})`);
      return json({ error: "server_error" }, 500);
    }
  }, "link-phone", log);
}
