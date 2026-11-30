import { ConverseRequest, type ConverseResponse, formatIpgrsDescription } from "../../../shared/src/index.ts";
import { createChatModel, createTranscriber } from "../_shared/ai/factory.ts";
import { ComplaintAgent } from "../_shared/agent/complaintAgent.ts";
import { MissingKeyError } from "../_shared/ai/ports.ts";
import { BusyTracker, capHistory, consumeUsage, limitsFromEnv, secondsUntilUtcMidnight } from "../_shared/usage/guard.ts";

// POST /functions/v1/converse — one conversation turn (TRD 5.3). The caller's Supabase JWT is
// verified by the platform (verify_jwt). Returns text; the app speaks voice replies on-device.
// This file is the composition root: it is the only place that reads the environment.

const env = (name: string) => Deno.env.get(name);
// iPGRS is the only enabled portal, so every description is shaped to its rules before the read-back,
// and the user confirms exactly the text that will be filed.
// Built per request (cheap) so a missing key becomes a clear 503 "key_not_set" answer instead of a boot crash,
// and so provider quota errors can be seen: the agent turns provider failures into "not understood".
function buildAgent(tracker: BusyTracker): ComplaintAgent {
  return new ComplaintAgent(tracker.chat(createChatModel(env)), tracker.transcriber(createTranscriber(env)), {
    finalize: (c) => ({ ...c, description: formatIpgrsDescription(c) }),
  });
}

const limits = limitsFromEnv(env);
const supabaseUrl = env("SUPABASE_URL") ?? "";
const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

  const parsed = ConverseRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid request", issues: parsed.error.issues }, 400);

  const tracker = new BusyTracker();
  let turnAgent: ComplaintAgent;
  try {
    turnAgent = buildAgent(tracker);
  } catch (e) {
    if (e instanceof MissingKeyError) return json({ error: "key_not_set", missing: e.key }, 503);
    throw e;
  }

  // Cost guard: count this turn against the caller's daily budget before spending any LLM/STT money.
  if (!serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);
  const who = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: serviceKey, authorization: request.headers.get("authorization") ?? "" } });
  const user = who.ok ? await who.json() as { id: string } : null;
  if (!user) return json({ error: "not signed in" }, 401);
  const usage = await consumeUsage({ url: supabaseUrl, serviceKey }, user.id, parsed.data.mode === "voice", limits).catch(() => null);
  if (!usage) return json({ error: "usage_check_failed" }, 503); // fail closed: never run unmetered LLM calls
  if (!usage.allowed) {
    const retry = secondsUntilUtcMidnight();
    return json({ error: "rate_limited", retry_after_seconds: retry }, 429, { "retry-after": String(retry) });
  }

  const input = { ...parsed.data, history: capHistory(parsed.data.history) };
  const turn = await turnAgent.turn(input);
  if (tracker.busy) return json({ error: "provider_busy", retry_after_seconds: 30 }, 503, { "retry-after": "30" });
  const response: ConverseResponse = { ...turn, mode: parsed.data.mode };
  return json(response, 200);
});

function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json", ...headers } });
}
