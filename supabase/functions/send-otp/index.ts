// POST /functions/v1/send-otp {requestId, otp} — the user's OTP for a waiting filing job (TRD 7.3).
// The OTP is forwarded to the worker over a Realtime broadcast on the job's otp_channel and is never
// written to the database or logged; only the request's status changes to answered.

const env = (name: string) => Deno.env.get(name) ?? "";
const url = env("SUPABASE_URL");
const service = env("SUPABASE_SERVICE_ROLE_KEY");

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

// PostgREST as the service role: this function checks ownership itself, below.
async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`rest ${res.status}`);
  return res.status === 204 ? null : res.json();
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
  if (!service) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);

  const body = await request.json().catch(() => null) as { requestId?: unknown; otp?: unknown } | null;
  const requestId = Number(body?.requestId);
  const otp = String(body?.otp ?? "");
  if (!Number.isSafeInteger(requestId) || !/^\d{4,8}$/.test(otp)) return json({ error: "invalid request" }, 400);

  // The caller (verify_jwt already checked the token is valid).
  const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: service, authorization: request.headers.get("authorization") ?? "" } });
  const user = who.ok ? await who.json() as { id: string } : null;
  if (!user) return json({ error: "not signed in" }, 401);

  const [r] = await rest(`info_requests?id=eq.${requestId}&select=id,user_id,kind,status,job:filing_jobs(otp_channel)`) as
    { id: number; user_id: string; kind: string; status: string; job: { otp_channel: string | null } | null }[];
  if (!r || r.user_id !== user.id || r.kind !== "otp") return json({ error: "request not found" }, 404);
  if (r.status !== "open" || !r.job?.otp_channel) return json({ error: "request_closed" }, 409);

  const sent = await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: "POST",
    headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ topic: r.job.otp_channel, event: "otp", payload: { requestId, otp } }] }),
  });
  if (!sent.ok) return json({ error: "worker_unreachable" }, 502);

  await rest(`info_requests?id=eq.${requestId}`, {
    method: "PATCH", headers: { prefer: "return=minimal" },
    body: JSON.stringify({ status: "answered", answered_at: new Date().toISOString() }),
  });
  return json({ ok: true }, 200);
});
