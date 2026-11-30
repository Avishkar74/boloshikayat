// POST /functions/v1/send-otp {requestId, otp} — the user's OTP for a waiting filing job (TRD 7.3).
// The OTP is forwarded to the worker over a Realtime broadcast on the job's otp_channel and is never
// written to the database or logged. Flow: claim the request atomically (open -> answered), broadcast, then
// wait for the worker's ack (status 'consumed'). Realtime REST returns 2xx even with zero subscribers, so
// the ack is the only proof the OTP arrived; without it the request is reopened and the user can retry.

const env = (name: string) => Deno.env.get(name) ?? "";
const url = env("SUPABASE_URL");
const service = env("SUPABASE_SERVICE_ROLE_KEY");

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};
const ACK_WAIT_MS = Number(env("OTP_ACK_WAIT_MS")) || 8000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
  const channel = r.job?.otp_channel;
  if (r.status !== "open" || !channel) return json({ error: "request_closed" }, 409);

  // Atomic claim: only one concurrent caller gets a row back, so a double tap sends one broadcast.
  const claimed = await rest(`info_requests?id=eq.${requestId}&status=eq.open&user_id=eq.${user.id}&select=id`, {
    method: "PATCH", headers: { prefer: "return=representation" },
    body: JSON.stringify({ status: "answered", answered_at: new Date().toISOString() }),
  }) as { id: number }[];
  if (!claimed.length) return json({ error: "request_closed" }, 409);

  // Back to open so the user can retry; a no-op if the worker acked in the meantime.
  const reopen = () => rest(`info_requests?id=eq.${requestId}&status=eq.answered&select=id`, {
    method: "PATCH", headers: { prefer: "return=representation" },
    body: JSON.stringify({ status: "open", answered_at: null }),
  }) as Promise<{ id: number }[]>;

  try {
    const sent = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { apikey: service, authorization: `Bearer ${service}`, "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ topic: channel, event: "otp", payload: { requestId, otp } }] }),
    });
    if (!sent.ok) throw new Error("broadcast");

    const deadline = Date.now() + ACK_WAIT_MS;
    while (Date.now() < deadline) {
      const [now] = await rest(`info_requests?id=eq.${requestId}&select=status`) as { status: string }[];
      if (now?.status === "consumed") return json({ ok: true }, 200);
      if (now?.status === "expired") return json({ error: "request_closed" }, 409);
      await sleep(300);
    }
    throw new Error("no_ack");
  } catch {
    try {
      if ((await reopen()).length) return json({ error: "worker_unreachable" }, 502);
      // Not reopened: the worker acked (or the request was closed) just now.
      const [now] = await rest(`info_requests?id=eq.${requestId}&select=status`) as { status: string }[];
      if (now?.status === "consumed") return json({ ok: true }, 200);
      return json({ error: "request_closed" }, 409);
    } catch {
      return json({ error: "worker_unreachable" }, 502);
    }
  }
});
