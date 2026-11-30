import type { Fetch } from "../ai/ports.ts";

// Shared HTTP plumbing for the Edge Function entrypoints: CORS, JSON replies, bounded body reads,
// caller authentication, and a last-resort error boundary. Free of Deno globals so Node tests can run it.
// Every error reply is {error: "<code>"} (plus optional extra fields) and carries the CORS headers.

export const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-max-age": "86400",
};

/** Upper bound for calls to Supabase's own services (Auth, PostgREST, Realtime). */
export const INTERNAL_TIMEOUT_MS = 5000;

export function json(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "content-type": "application/json", ...headers } });
}

export const preflight = (): Response => new Response(null, { status: 204, headers: CORS_HEADERS });

/** Names the failure for the log without its message: messages can carry user text, tokens or provider output. */
export const errorTag = (e: unknown): string => (e instanceof Error ? e.name : typeof e);

/**
 * OPTIONS -> 204, anything but POST -> 405, and an uncaught exception -> 500 {error:"internal_error"} with CORS
 * headers (a bare platform 500 has none, so the browser would hide the status).
 */
export function postOnly(handler: (request: Request) => Promise<Response>, name: string, log: (m: string) => void = console.error) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS") return preflight();
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: "POST, OPTIONS" });
    try {
      return await handler(request);
    } catch (e) {
      log(`${name}: unhandled ${errorTag(e)}`);
      return json({ error: "internal_error" }, 500);
    }
  };
}

export type Body = { ok: true; value: unknown } | { ok: false; response: Response };

/** Reads a JSON body, refusing more than `maxBytes` before buffering it all. Malformed JSON gives value null. */
export async function readJson(request: Request, maxBytes: number): Promise<Body> {
  const tooLarge = { ok: false as const, response: json({ error: "payload_too_large" }, 413) };
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge;
  if (!request.body) return { ok: true, value: null };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return tooLarge;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(all)) };
  } catch {
    return { ok: true, value: null };
  }
}

export type Caller = { id: string; isAnonymous: boolean };
export type AuthConfig = { url: string; serviceKey: string; fetch?: Fetch };

/**
 * Re-verifies the caller. verify_jwt only proves the token is validly signed (an anon-key token passes too);
 * GoTrue's /user also checks the session still exists and resolves the user. The user's own token is forwarded,
 * the service key only identifies the project.
 */
export async function authenticate(request: Request, cfg: AuthConfig): Promise<{ caller: Caller } | { response: Response }> {
  const header = request.headers.get("authorization") ?? "";
  const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
  if (!token) return { response: json({ error: "not signed in" }, 401) };
  let res: Response;
  try {
    res = await (cfg.fetch ?? fetch)(`${cfg.url}/auth/v1/user`, {
      headers: { apikey: cfg.serviceKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(INTERNAL_TIMEOUT_MS),
    });
  } catch {
    return { response: json({ error: "auth_unavailable" }, 503) };
  }
  if (res.status >= 500) return { response: json({ error: "auth_unavailable" }, 503) };
  if (!res.ok) return { response: json({ error: "not signed in" }, 401) };
  const user = await res.json().catch(() => null) as { id?: unknown; is_anonymous?: unknown } | null;
  if (typeof user?.id !== "string" || !user.id) return { response: json({ error: "not signed in" }, 401) };
  return { caller: { id: user.id, isAnonymous: user.is_anonymous === true } };
}
