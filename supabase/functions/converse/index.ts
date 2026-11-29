import { ConverseRequest, type ConverseResponse, formatIpgrsDescription } from "../../../shared/src/index.ts";
import { createChatModel, createTranscriber } from "../_shared/ai/factory.ts";
import { ComplaintAgent } from "../_shared/agent/complaintAgent.ts";

// POST /functions/v1/converse — one conversation turn (TRD 5.3). The caller's Supabase JWT is
// verified by the platform (verify_jwt). Returns text; the app speaks voice replies on-device.
// This file is the composition root: it is the only place that reads the environment.

const env = (name: string) => Deno.env.get(name);
// iPGRS is the only enabled portal, so every description is shaped to its rules before the read-back,
// and the user confirms exactly the text that will be filed.
const agent = new ComplaintAgent(createChatModel(env), createTranscriber(env), {
  finalize: (c) => ({ ...c, description: formatIpgrsDescription(c) }),
});

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);

  const parsed = ConverseRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid request", issues: parsed.error.issues }, 400);

  const response: ConverseResponse = { ...(await agent.turn(parsed.data)), mode: parsed.data.mode };
  return json(response, 200);
});

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
