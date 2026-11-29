import { ConverseRequest, type ConverseResponse } from "../../../shared/src/index.ts";
import { agentTurn } from "../_shared/llm.ts";

// POST /functions/v1/converse — one conversation turn (TRD 5.3). The caller's Supabase JWT is
// verified by the platform (verify_jwt). Returns text; the app speaks voice replies on-device.

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

  const parsed = ConverseRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid request", issues: parsed.error.issues }, 400);

  const turn = await agentTurn(parsed.data);
  const response: ConverseResponse = { ...turn, mode: parsed.data.mode };
  return json(response, 200);
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
