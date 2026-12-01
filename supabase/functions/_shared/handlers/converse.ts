import { ConverseRequest, type AgentTurn, type ConverseResponse, type Language } from "../../../../shared/src/index.ts";
import type { Audio, Fetch } from "../ai/ports.ts";
import { MissingKeyError, ProviderError } from "../ai/ports.ts";
import { authenticate, errorTag, INTERNAL_TIMEOUT_MS, json, postOnly, readJson } from "../http/common.ts";
import { BusyTracker, capHistory, consumeUsage, type Limits, secondsUntilUtcMidnight } from "../usage/guard.ts";

// POST /functions/v1/converse: one conversation turn (TRD 5.3). Order: method -> caller -> onboarded -> body ->
// agent config -> daily budget -> LLM/STT. Nothing costly runs before the caller is known, onboarded and under budget.

export type TurnAgent = { turn(input: ConverseRequest): Promise<AgentTurn> };

export type ConverseDeps = {
  url: string;
  serviceKey: string;
  limits: Limits;
  /** Builds the agent around the tracker; throws MissingKeyError when a provider key is not configured. */
  buildAgent: (tracker: BusyTracker) => TurnAgent;
  /** Speaks a voice turn's reply; null when there is no server voice. */
  speak?: (text: string, language: Language) => Promise<Audio | null>;
  fetch?: Fetch;
  log?: (message: string) => void;
};

/** audioBase64 is capped at 8M characters by the schema; the rest of the body is small. */
export const MAX_BODY_BYTES = 8_500_000;

export async function isOnboarded(deps: Pick<ConverseDeps, "url" | "serviceKey" | "fetch">, userId: string): Promise<boolean> {
  const res = await (deps.fetch ?? fetch)(`${deps.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=onboarded_at`, {
    headers: { apikey: deps.serviceKey, authorization: `Bearer ${deps.serviceKey}` },
    signal: AbortSignal.timeout(INTERNAL_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`profiles ${res.status}`);
  const [row] = await res.json() as { onboarded_at: string | null }[];
  return !!row?.onboarded_at;
}

export function createConverseHandler(deps: ConverseDeps) {
  const log = deps.log ?? console.error;
  return postOnly(async (request) => {
    if (!deps.serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);

    const auth = await authenticate(request, { url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch });
    if ("response" in auth) return auth.response;

    // Only a user who finished onboarding talks to the agent (TRD decision 32).
    const onboarded = await isOnboarded(deps, auth.caller.id).catch((e) => {
      log(`converse: onboarding check failed (${errorTag(e)})`);
      return null;
    });
    if (onboarded === null) return json({ error: "usage_check_failed" }, 503);
    if (!onboarded) return json({ error: "onboarding_required" }, 403);

    const body = await readJson(request, MAX_BODY_BYTES);
    if (!body.ok) return body.response;
    const parsed = ConverseRequest.safeParse(body.value);
    if (!parsed.success) return json({ error: "invalid request", issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })) }, 400);

    const tracker = new BusyTracker();
    let agent: TurnAgent;
    try {
      agent = deps.buildAgent(tracker);
    } catch (e) {
      if (e instanceof MissingKeyError) return json({ error: "key_not_set", missing: e.key }, 503);
      throw e;
    }

    // Count this turn against the caller's daily budget before spending any LLM/STT money.
    const usage = await consumeUsage({ url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch }, auth.caller.id, parsed.data.mode === "voice", deps.limits)
      .catch((e) => {
        log(`converse: usage check failed (${errorTag(e)})`);
        return null;
      });
    if (!usage) return json({ error: "usage_check_failed" }, 503); // fail closed: never run unmetered LLM calls
    if (!usage.allowed) {
      const retry = secondsUntilUtcMidnight();
      return json({ error: "rate_limited", retry_after_seconds: retry }, 429, { "retry-after": String(retry) });
    }

    const turn = await agent.turn({ ...parsed.data, history: capHistory(parsed.data.history) });
    if (tracker.busy) return json({ error: "provider_busy", retry_after_seconds: 30 }, 503, { "retry-after": "30" });
    // A voice turn is answered aloud, never at the cost of the turn. A finished complaint is instead read back whole
    // by the app through `speak` (TRD decision 37), so its short reply is not paid for as well.
    const replyAudio = parsed.data.mode === "voice" && !turn.ready && deps.speak
      ? await deps.speak(turn.reply, parsed.data.language).catch((e) => {
        log(`converse: speech failed (${errorTag(e)}${e instanceof ProviderError ? ` ${e.status}` : ""})`);
        return null;
      })
      : null;
    const response: ConverseResponse = { ...turn, mode: parsed.data.mode, ...(replyAudio ? { replyAudio } : {}) };
    return json(response, 200);
  }, "converse", log);
}
