import type { Fetch } from "../ai/ports.ts";
import { authenticate, INTERNAL_TIMEOUT_MS, json, postOnly, readJson } from "../http/common.ts";

// POST /functions/v1/send-otp {requestId, otp}: the user's OTP for a waiting filing job (TRD 7.3).
// The OTP is forwarded to the worker over a Realtime broadcast on the job's otp_channel and is never
// written to the database or logged. Flow: claim the request atomically (open -> answered), broadcast, then
// wait for the worker's ack (status 'consumed'). Realtime REST returns 2xx even with zero subscribers, so
// the ack is the only proof the OTP arrived; without it the request is reopened and the user can retry.

export type SendOtpDeps = {
  url: string;
  serviceKey: string;
  ackWaitMs?: number;
  pollMs?: number;
  fetch?: Fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

type Row = { id: number; user_id: string; kind: string; status: string; job: { otp_channel: string | null } | null };

export function createSendOtpHandler(deps: SendOtpDeps) {
  const f = deps.fetch ?? fetch;
  const ackWaitMs = deps.ackWaitMs ?? 8000;
  const pollMs = deps.pollMs ?? 300;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;

  // PostgREST as the service role: this function checks ownership itself, below.
  async function rest(path: string, init: RequestInit = {}) {
    const res = await f(`${deps.url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: deps.serviceKey, authorization: `Bearer ${deps.serviceKey}`, "content-type": "application/json", ...init.headers },
      signal: AbortSignal.timeout(INTERNAL_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`rest ${res.status}`);
    return res.status === 204 ? null : res.json();
  }

  return postOnly(async (request) => {
    if (!deps.serviceKey) return json({ error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" }, 503);

    const auth = await authenticate(request, { url: deps.url, serviceKey: deps.serviceKey, fetch: deps.fetch });
    if ("response" in auth) return auth.response;
    const user = auth.caller;

    const parsed = await readJson(request, 2048);
    if (!parsed.ok) return parsed.response;
    const body = (parsed.value ?? {}) as { requestId?: unknown; otp?: unknown };
    const requestId = typeof body.requestId === "number" ? body.requestId : typeof body.requestId === "string" && /^\d{1,15}$/.test(body.requestId) ? Number(body.requestId) : NaN;
    const otp = typeof body.otp === "string" ? body.otp : typeof body.otp === "number" ? String(body.otp) : "";
    if (!Number.isSafeInteger(requestId) || requestId < 1 || !/^\d{4,8}$/.test(otp)) return json({ error: "invalid request" }, 400);

    const [r] = await rest(`info_requests?id=eq.${requestId}&select=id,user_id,kind,status,job:filing_jobs(otp_channel)`) as Row[];
    if (!r || r.user_id !== user.id || r.kind !== "otp") return json({ error: "request not found" }, 404);
    const channel = r.job?.otp_channel;
    if (r.status !== "open" || !channel) return json({ error: "request_closed" }, 409);

    // Atomic claim: only one concurrent caller gets a row back, so a double tap sends one broadcast.
    const claimed = await rest(`info_requests?id=eq.${requestId}&status=eq.open&user_id=eq.${user.id}&select=id`, {
      method: "PATCH", headers: { prefer: "return=representation" },
      body: JSON.stringify({ status: "answered", answered_at: new Date(now()).toISOString() }),
    }) as { id: number }[];
    if (!claimed.length) return json({ error: "request_closed" }, 409);

    // Back to open so the user can retry; a no-op if the worker acked in the meantime.
    const reopen = () => rest(`info_requests?id=eq.${requestId}&status=eq.answered&select=id`, {
      method: "PATCH", headers: { prefer: "return=representation" },
      body: JSON.stringify({ status: "open", answered_at: null }),
    }) as Promise<{ id: number }[]>;
    const statusNow = async () => ((await rest(`info_requests?id=eq.${requestId}&select=status`)) as { status: string }[])[0]?.status;

    try {
      const sent = await f(`${deps.url}/realtime/v1/api/broadcast`, {
        method: "POST",
        headers: { apikey: deps.serviceKey, authorization: `Bearer ${deps.serviceKey}`, "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ topic: channel, event: "otp", payload: { requestId, otp } }] }),
        signal: AbortSignal.timeout(INTERNAL_TIMEOUT_MS),
      });
      if (!sent.ok) throw new Error("broadcast");

      const deadline = now() + ackWaitMs;
      while (now() < deadline) {
        const status = await statusNow();
        if (status === "consumed") return json({ ok: true }, 200);
        if (status === "expired") return json({ error: "request_closed" }, 409);
        await sleep(pollMs);
      }
      throw new Error("no_ack");
    } catch {
      try {
        if ((await reopen()).length) return json({ error: "worker_unreachable" }, 502);
        // Not reopened: the worker acked (or the request was closed) just now.
        if ((await statusNow()) === "consumed") return json({ ok: true }, 200);
        return json({ error: "request_closed" }, 409);
      } catch {
        return json({ error: "worker_unreachable" }, 502);
      }
    }
  }, "send-otp");
}
