import { type Language, SpeakRequest } from "../../../../shared/src/index.ts";
import { type Audio, type Fetch, MissingKeyError, ProviderError } from "../ai/ports.ts";
import { authenticate, errorTag, json, postOnly, readJson } from "../http/common.ts";
import { consumeUsage, type Limits, secondsUntilUtcMidnight } from "../usage/guard.ts";
import { isOnboarded } from "./converse.ts";

// POST /functions/v1/speak {text, language}: the words in the server's voice, for the read-back of a complaint and
// the call for an OTP (TRD decision 37). Same order as converse: caller -> onboarded -> body -> daily budget -> speech.

export type SpeakDeps = {
  url: string;
  serviceKey: string;
  limits: Limits;
  /** null when this server has no voice for the language. */
  speak: (text: string, language: Language) => Promise<Audio | null>;
  fetch?: Fetch;
  log?: (message: string) => void;
};

export function createSpeakHandler(deps: SpeakDeps) {
  const log = deps.log ?? console.error;
  return postOnly(async (request) => {
    if (!deps.serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);
    const config = { url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch };
    const auth = await authenticate(request, config);
    if ("response" in auth) return auth.response;
    const onboarded = await isOnboarded(deps, auth.caller.id).catch(() => null);
    if (onboarded === null) return json({ error: "usage_check_failed" }, 503);
    if (!onboarded) return json({ error: "onboarding_required" }, 403);

    const body = await readJson(request, 20_000);
    if (!body.ok) return body.response;
    const parsed = SpeakRequest.safeParse(body.value);
    if (!parsed.success) return json({ error: "invalid request" }, 400);

    // each request counts as one of the day's turns, so speech cannot be asked for without end
    const usage = await consumeUsage(config, auth.caller.id, false, deps.limits).catch((e) => {
      log(`speak: usage check failed (${errorTag(e)})`);
      return null;
    });
    if (!usage) return json({ error: "usage_check_failed" }, 503);
    if (!usage.allowed) {
      const retry = secondsUntilUtcMidnight();
      return json({ error: "rate_limited", retry_after_seconds: retry }, 429, { "retry-after": String(retry) });
    }
    try {
      return json({ audio: await deps.speak(parsed.data.text, parsed.data.language) }, 200);
    } catch (e) {
      if (e instanceof MissingKeyError) return json({ error: "key_not_set", missing: e.key }, 503);
      log(`speak: speech failed (${errorTag(e)}${e instanceof ProviderError ? ` ${e.status}` : ""})`);
      return json({ error: "speech_failed" }, 502);
    }
  }, "speak", log);
}
