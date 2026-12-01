import { test } from "node:test";
import assert from "node:assert/strict";
import { createConverseHandler, type TurnAgent } from "./converse.ts";
import { createSendOtpHandler } from "./sendOtp.ts";
import { createSpeakHandler } from "./speak.ts";
import { createGeocodeHandler } from "./geocode.ts";
import { createLinkPhoneHandler } from "./linkPhone.ts";
import { MissingKeyError, ProviderError } from "../ai/ports.ts";
import { type GeocodeDeps } from "../geo/handler.ts";
import { GeoProviderError } from "../geo/types.ts";
import type { CachedReverse } from "../geo/cache.ts";
import { type Jwk, cachedJwks, verifyFirebasePhoneToken } from "../phone/firebase.ts";
import type { PhoneAdmin } from "../phone/link.ts";
import { linkPhone } from "../phone/link.ts";

// HTTP-level tests: each handler gets a fake fetch / fake ports, so no network, Deno or Supabase is needed.

const URL_BASE = "http://supabase.test";
const KEY = "service-key";
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const quiet = () => {};

type Route = (url: string, init: RequestInit) => Response | undefined | Promise<Response | undefined>;
/** A fake fetch: the caller's /auth/v1/user answer is built in, other URLs go to `route`. */
function fakeFetch(route: Route = () => undefined, auth: Response | (() => Response) = () => reply({ id: "u1", is_anonymous: true })) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url === `${URL_BASE}/auth/v1/user`) return typeof auth === "function" ? auth() : auth;
    const r = await route(url, init);
    if (!r) throw new Error(`unexpected fetch ${url}`);
    return r;
  }) as typeof fetch;
  return { f, calls };
}

const post = (body: unknown, headers: Record<string, string> = { authorization: "Bearer user-jwt" }) =>
  new Request("http://fn.test/", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const errorOf = async (r: Response) => (await r.json() as { error: string }).error;
const hasCors = (r: Response) => assert.equal(r.headers.get("access-control-allow-origin"), "*");

// ------------------------------------------------------------------ shared behaviour, all five functions

const handlers = (): [string, (r: Request) => Promise<Response>][] => {
  const { f } = fakeFetch();
  const geo: GeocodeDeps = { reverse: { reverse: async () => { throw new Error("no"); } }, search: { search: async () => [] }, cache: { get: async () => null, put: async () => {} }, throttle: { run: (_p, fn) => fn() }, consume: async () => true };
  return [
    ["converse", createConverseHandler({ url: URL_BASE, serviceKey: KEY, limits: { daily: 5, audio: 2 }, buildAgent: () => ({ turn: async () => { throw new Error("x"); } }), fetch: f, log: quiet })],
    ["send-otp", createSendOtpHandler({ url: URL_BASE, serviceKey: KEY, fetch: f })],
    ["speak", createSpeakHandler({ url: URL_BASE, serviceKey: KEY, limits: { daily: 5, audio: 2 }, speak: async () => null, fetch: f, log: quiet })],
    ["geocode", createGeocodeHandler({ url: URL_BASE, serviceKey: KEY, geo, fetch: f, log: quiet })],
    ["link-phone", createLinkPhoneHandler({ url: URL_BASE, serviceKey: KEY, projectId: "p", admin: {} as PhoneAdmin, fetchJwks: async () => [], fetch: f, log: quiet })],
  ];
};

test("every function answers the CORS preflight with 204 and rejects non-POST with a JSON 405", async () => {
  for (const [name, h] of handlers()) {
    const pre = await h(new Request("http://fn.test/", { method: "OPTIONS" }));
    assert.equal(pre.status, 204, name);
    assert.match(pre.headers.get("access-control-allow-headers") ?? "", /authorization/, name);
    assert.match(pre.headers.get("access-control-allow-methods") ?? "", /POST/, name);
    hasCors(pre);
    const get = await h(new Request("http://fn.test/", { method: "GET" }));
    assert.equal(get.status, 405, name);
    assert.equal(await errorOf(get), "method not allowed");
    hasCors(get);
  }
});

test("every function refuses a missing or malformed Authorization header before calling anything", async () => {
  for (const [name, h] of handlers()) {
    for (const headers of [{} as Record<string, string>, { authorization: "Basic abc" }, { authorization: "Bearer" }]) {
      const r = await h(post({}, headers));
      assert.equal(r.status, 401, name);
      assert.equal(await errorOf(r), "not signed in");
      hasCors(r);
    }
  }
});

test("every function answers 401 for a rejected token, and 503 when Auth itself is down or hangs", async () => {
  for (const [auth, status] of [[reply({}, 401), 401], [reply({}, 403), 401], [reply({}, 500), 503], [reply({ nope: 1 }), 401]] as const) {
    const { f } = fakeFetch(undefined, auth);
    const h = createGeocodeHandler({ url: URL_BASE, serviceKey: KEY, geo: {} as GeocodeDeps, fetch: f, log: quiet });
    assert.equal((await h(post({}))).status, status);
  }
  const down = (async () => { throw new DOMException("timed out", "TimeoutError"); }) as typeof fetch;
  const r = await createSendOtpHandler({ url: URL_BASE, serviceKey: KEY, fetch: down })(post({ requestId: 1, otp: "123456" }));
  assert.equal(r.status, 503);
  assert.equal(await errorOf(r), "auth_unavailable");
});

test("outbound calls to Supabase carry a timeout signal", async () => {
  const { f, calls } = fakeFetch(() => reply([]));
  await createSendOtpHandler({ url: URL_BASE, serviceKey: KEY, fetch: f })(post({ requestId: 7, otp: "123456" }));
  assert.ok(calls.length >= 2);
  for (const c of calls) assert.ok(c.init.signal, c.url);
});

test("a missing service key is 503 key_not_set, never a crash", async () => {
  const r = await createSendOtpHandler({ url: URL_BASE, serviceKey: "", fetch: fakeFetch().f })(post({ requestId: 1, otp: "123456" }));
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: "key_not_set", missing: "SUPABASE_SERVICE_ROLE_KEY" });
});

// ------------------------------------------------------------------ converse

const turnOk = { reply: "Ok", ready: false, complaint: null, transcript: "hello" };
const textBody = { language: "en", mode: "text", history: [], text: "hello" };
type Speak = Parameters<typeof createConverseHandler>[0]["speak"];
function converse(over: { agent?: (t: import("../usage/guard.ts").BusyTracker) => TurnAgent; usage?: Response; auth?: Response; profile?: Response; speak?: Speak } = {}) {
  const usageCalls: unknown[] = [];
  const { f } = fakeFetch((url, init) => {
    if (url.includes("/rest/v1/profiles?")) return over.profile ?? reply([{ onboarded_at: "2026-11-30T00:00:00Z" }]);
    if (url.endsWith("/rpc/consume_usage")) {
      usageCalls.push(JSON.parse(String(init.body)));
      return over.usage ?? reply([{ allowed: true, converse_calls: 1, audio_calls: 0 }]);
    }
  }, over.auth);
  const handler = createConverseHandler({
    url: URL_BASE, serviceKey: KEY, limits: { daily: 5, audio: 2 }, fetch: f, log: quiet,
    buildAgent: over.agent ? (t) => over.agent!(t) : () => ({ turn: async () => turnOk }),
    speak: over.speak,
  });
  return { handler, usageCalls };
}

test("converse: a voice turn carries the spoken reply; a typed one does not; a failed voice still answers", async () => {
  const voice = { language: "hi", mode: "voice", history: [], audioBase64: "QUFB", audioMimeType: "audio/mp4" };
  const said: unknown[] = [];
  const speaking = converse({ speak: async (...a) => { said.push(a); return { base64: "SUQz", mimeType: "audio/mpeg" }; } });
  const spoken = await (await speaking.handler(post(voice))).json() as { replyAudio?: unknown };
  assert.deepEqual(spoken.replyAudio, { base64: "SUQz", mimeType: "audio/mpeg" });
  assert.deepEqual(said, [["Ok", "hi"]]);
  const typed = await (await speaking.handler(post(textBody))).json() as { replyAudio?: unknown };
  assert.equal(typed.replyAudio, undefined);
  assert.equal(said.length, 1, "no speech is paid for on a typed turn");
  for (const speak of [async () => null, async () => { throw new ProviderError("sarvam", 402, "No credits available."); }]) {
    const r = await converse({ speak }).handler(post(voice));
    assert.equal(r.status, 200);
    assert.equal("replyAudio" in (await r.json() as object), false);
  }
});

test("converse: a finished complaint is not spoken here, the app reads it back whole", async () => {
  let spoken = 0;
  const { handler } = converse({
    agent: () => ({ turn: async () => ({ ...turnOk, ready: true }) as never }),
    speak: async () => { spoken++; return { base64: "SUQz", mimeType: "audio/mpeg" }; },
  });
  const r = await handler(post({ language: "hi", mode: "voice", history: [], audioBase64: "QUFB", audioMimeType: "audio/mp4" }));
  assert.deepEqual([r.status, spoken, "replyAudio" in (await r.json() as object)], [200, 0, false]);
});

test("speak: counts the request, then returns the audio; nothing is paid for a stranger's, too long or over-limit one", async () => {
  const run = (body: unknown, over: { usage?: Response; profile?: Response; speak?: () => Promise<never> } = {}) => {
    const said: unknown[] = [];
    const { f, calls } = fakeFetch((url) => {
      if (url.includes("/rest/v1/profiles?")) return over.profile ?? reply([{ onboarded_at: "2026-11-30T00:00:00Z" }]);
      if (url.endsWith("/rpc/consume_usage")) return over.usage ?? reply([{ allowed: true, converse_calls: 1, audio_calls: 0 }]);
    });
    const handler = createSpeakHandler({ url: URL_BASE, serviceKey: KEY, limits: { daily: 5, audio: 2 }, fetch: f, log: quiet,
      speak: over.speak ?? (async (...a) => { said.push(a); return { base64: "SUQz", mimeType: "audio/mpeg" }; }) });
    return handler(post(body)).then(async (r) => ({ status: r.status, json: await r.json() as Record<string, unknown>, said, counted: calls.filter((c) => c.url.endsWith("consume_usage")).length }));
  };
  const ok = await run({ text: " नमस्ते ", language: "hi" });
  assert.deepEqual([ok.status, ok.json.audio, ok.said, ok.counted], [200, { base64: "SUQz", mimeType: "audio/mpeg" }, [["नमस्ते", "hi"]], 1]);
  for (const body of [{ text: "x".repeat(2501), language: "en" }, { text: "  ", language: "en" }, { text: "hi", language: "xx" }]) {
    const r = await run(body);
    assert.deepEqual([r.status, r.said.length, r.counted], [400, 0, 0]);
  }
  const stranger = await run({ text: "hi", language: "en" }, { profile: reply([]) });
  assert.deepEqual([stranger.status, stranger.said.length, stranger.counted], [403, 0, 0]);
  const over = await run({ text: "hi", language: "en" }, { usage: reply([{ allowed: false, converse_calls: 5, audio_calls: 0 }]) });
  assert.deepEqual([over.status, over.said.length], [429, 0]);
  const broke = await run({ text: "hi", language: "en" }, { speak: async () => { throw new ProviderError("sarvam", 402, "No credits available."); } });
  assert.deepEqual([broke.status, broke.json.error], [502, "speech_failed"]);
});

test("converse: a user who has not finished onboarding is refused before any quota or model call", async () => {
  for (const [profile, status, error] of [
    [reply([{ onboarded_at: null }]), 403, "onboarding_required"],
    [reply([]), 403, "onboarding_required"],
    [reply({ message: "down" }, 500), 503, "usage_check_failed"],
  ] as const) {
    const { handler, usageCalls } = converse({ profile, agent: () => ({ turn: async () => { throw new Error("model called"); } }) });
    const r = await handler(post(textBody));
    assert.deepEqual([r.status, (await r.json()).error], [status, error]);
    assert.deepEqual(usageCalls, []);
  }
});

test("converse: 200 with the turn and the mode; history is capped", async () => {
  let seen = 0;
  const { handler, usageCalls } = converse({ agent: () => ({ turn: async (i) => { seen = i.history.length; return turnOk; } }) });
  const history = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? "agent" : "user", text: `m${i}` }));
  const r = await handler(post({ ...textBody, history }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ...turnOk, mode: "text" });
  assert.equal(seen, 12);
  assert.deepEqual(usageCalls, [{ p_user: "u1", p_audio: false, p_limit: 5, p_audio_limit: 2 }]);
});

test("converse: 400 for a body that is not valid, and 413 for an oversized one", async () => {
  const { handler, usageCalls } = converse();
  for (const body of ["not json", { ...textBody, language: "xx" }, { ...textBody, text: undefined }, { ...textBody, mode: "voice" }]) {
    const r = await handler(post(body));
    assert.equal(r.status, 400);
    assert.equal(await errorOf(r), "invalid request");
    hasCors(r);
  }
  const big = await handler(post("x".repeat(9_000_000)));
  assert.equal(big.status, 413);
  assert.equal(await errorOf(big), "payload_too_large");
  assert.equal(usageCalls.length, 0, "invalid requests are not metered");
});

test("converse: 429 rate_limited with Retry-After when over the daily budget", async () => {
  let agentRan = false;
  const { handler } = converse({ usage: reply([{ allowed: false, converse_calls: 6, audio_calls: 0 }]), agent: () => ({ turn: async () => { agentRan = true; return turnOk; } }) });
  const r = await handler(post(textBody));
  assert.equal(r.status, 429);
  const body = await r.json() as { error: string; retry_after_seconds: number };
  assert.equal(body.error, "rate_limited");
  assert.equal(r.headers.get("retry-after"), String(body.retry_after_seconds));
  assert.equal(agentRan, false);
});

test("converse: fails closed (503) when the usage counter is unavailable", async () => {
  const { handler } = converse({ usage: reply({}, 500) });
  const r = await handler(post(textBody));
  assert.equal(r.status, 503);
  assert.equal(await errorOf(r), "usage_check_failed");
});

test("converse: 503 provider_busy when the provider reports quota, 503 key_not_set for a missing key", async () => {
  const busy = converse({
    agent: (tracker) => ({ turn: async () => { await tracker.chat({ completeJson: async () => { throw new ProviderError("gemini", 429, "quota"); } }).completeJson({ system: "", messages: [], schema: {} }).catch(() => {}); return turnOk; } }),
  });
  const r = await busy.handler(post(textBody));
  assert.equal(r.status, 503);
  assert.equal(r.headers.get("retry-after"), "30");
  assert.equal(await errorOf(r), "provider_busy");

  const missing = converse({ agent: () => { throw new MissingKeyError("GEMINI_API_KEY"); } });
  const m = await missing.handler(post(textBody));
  assert.equal(m.status, 503);
  assert.deepEqual(await m.json(), { error: "key_not_set", missing: "GEMINI_API_KEY" });
  assert.equal(missing.usageCalls.length, 0, "a misconfigured server does not burn the user's budget");
});

test("converse: an agent crash is a JSON 500 with CORS headers", async () => {
  const { handler } = converse({ agent: () => ({ turn: async () => { throw new Error("boom with user text"); } }) });
  const r = await handler(post(textBody));
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { error: "internal_error" });
  hasCors(r);
});

// ------------------------------------------------------------------ send-otp

type Row = { id: number; user_id: string; kind: string; status: string; job: { otp_channel: string | null } | null };
/** An in-memory info_requests table behind fake PostgREST + Realtime. */
function otpWorld(row: Row | null, opts: { ackAfterPolls?: number; broadcastStatus?: number; claimLost?: boolean } = {}) {
  const state = { row, polls: 0, broadcasts: [] as unknown[], patches: [] as string[] };
  const { f, calls } = fakeFetch((url, init) => {
    const u = new URL(url);
    if (u.pathname === "/realtime/v1/api/broadcast") {
      state.broadcasts.push(JSON.parse(String(init.body)));
      return new Response(null, { status: opts.broadcastStatus ?? 202 });
    }
    if (u.pathname !== "/rest/v1/info_requests") return undefined;
    if (init.method === "PATCH") {
      state.patches.push(String(init.body));
      const want = u.searchParams.get("status")?.replace("eq.", "");
      if (!state.row || state.row.status !== want || opts.claimLost) return reply([]);
      state.row.status = JSON.parse(String(init.body)).status;
      return reply([{ id: state.row.id }]);
    }
    if (u.searchParams.get("select") === "status") {
      state.polls++;
      if (state.row && opts.ackAfterPolls !== undefined && state.polls > opts.ackAfterPolls) state.row.status = "consumed";
      return reply(state.row ? [{ status: state.row.status }] : []);
    }
    return reply(state.row ? [state.row] : []);
  });
  let t = 0;
  const handler = createSendOtpHandler({ url: URL_BASE, serviceKey: KEY, fetch: f, ackWaitMs: 1000, pollMs: 300, now: () => t, sleep: async (ms) => { t += ms; } });
  return { state, handler, calls };
}
const openRow = (over: Partial<Row> = {}): Row => ({ id: 5, user_id: "u1", kind: "otp", status: "open", job: { otp_channel: "otp-secret-chan" }, ...over });

test("send-otp: 400 for a bad request id or OTP shape", async () => {
  const { handler } = otpWorld(openRow());
  for (const body of [{ requestId: 5 }, { requestId: 5, otp: "12" }, { requestId: 5, otp: "abcdef" }, { requestId: 0, otp: "123456" }, { requestId: null, otp: "123456" }, { requestId: true, otp: "123456" }, { requestId: 1.5, otp: "123456" }, "nope"]) {
    const r = await handler(post(body));
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(await errorOf(r), "invalid request");
  }
  assert.equal((await handler(post("x".repeat(5000)))).status, 413);
});

test("send-otp: 404 for a missing request, someone else's request, or a non-otp request", async () => {
  for (const row of [null, openRow({ user_id: "other" }), openRow({ kind: "text" })]) {
    const r = await otpWorld(row).handler(post({ requestId: 5, otp: "123456" }));
    assert.equal(r.status, 404);
  }
});

test("send-otp: 409 request_closed when the request is not open or the claim was lost", async () => {
  const closed = await otpWorld(openRow({ status: "consumed" })).handler(post({ requestId: 5, otp: "123456" }));
  assert.equal(closed.status, 409);
  assert.equal(await errorOf(closed), "request_closed");
  const noChannel = await otpWorld(openRow({ job: { otp_channel: null } })).handler(post({ requestId: 5, otp: "123456" }));
  assert.equal(noChannel.status, 409);
  const lost = otpWorld(openRow(), { claimLost: true });
  assert.equal((await lost.handler(post({ requestId: 5, otp: "123456" }))).status, 409);
  assert.equal(lost.state.broadcasts.length, 0, "no broadcast without the claim");
});

test("send-otp: ok once the worker acks; the OTP only travels in the broadcast", async () => {
  const w = otpWorld(openRow(), { ackAfterPolls: 2 });
  const r = await w.handler(post({ requestId: 5, otp: "123456" }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  assert.deepEqual(w.state.broadcasts, [{ messages: [{ topic: "otp-secret-chan", event: "otp", payload: { requestId: 5, otp: "123456" } }] }]);
  for (const c of w.calls) if (!c.url.includes("/realtime/")) assert.ok(!String(c.init.body ?? "").includes("123456"), "OTP must not reach the database");
  for (const c of w.calls) assert.ok(!c.url.includes("123456"), "OTP must not be in a URL");
});

test("send-otp: 502 worker_unreachable and the request is reopened when nobody acks or the broadcast fails", async () => {
  const noAck = otpWorld(openRow());
  const r = await noAck.handler(post({ requestId: 5, otp: "123456" }));
  assert.equal(r.status, 502);
  assert.equal(await errorOf(r), "worker_unreachable");
  assert.equal(noAck.state.row?.status, "open");

  const bad = otpWorld(openRow(), { broadcastStatus: 500 });
  assert.equal((await bad.handler(post({ requestId: 5, otp: "123456" }))).status, 502);
  assert.equal(bad.state.row?.status, "open");
});

// ------------------------------------------------------------------ geocode

const REV: CachedReverse = { address: "100 Feet Road, Domlur, Bengaluru", city: "Bengaluru", pincode: "560071", sublocality: "Domlur", ward: "Domlur" };
function geocode(over: Partial<GeocodeDeps> = {}) {
  const counts = { provider: 0, consume: 0, put: 0 };
  const store = new Map<string, CachedReverse>();
  const geo: GeocodeDeps = {
    reverse: { reverse: async () => { counts.provider++; return { address: REV.address, city: "Bengaluru", pincode: "560071", sublocality: "Domlur" }; } },
    search: { search: async () => [{ label: "MG Road", lat: 12.97, lng: 77.6 }] },
    cache: { get: async (a, b) => store.get(`${a},${b}`) ?? null, put: async (a, b, v) => { counts.put++; store.set(`${a},${b}`, v); } },
    throttle: { run: (_p, fn) => fn() },
    consume: async () => { counts.consume++; return true; },
    ...over,
  };
  return { handler: createGeocodeHandler({ url: URL_BASE, serviceKey: KEY, geo, fetch: fakeFetch().f, log: quiet }), counts };
}

test("geocode: 400 for bad input, 401 handled above", async () => {
  const { handler } = geocode();
  for (const body of [null, "x", { action: "nope" }, { action: "reverse", lat: "1", lng: 2 }, { action: "reverse", lat: 91, lng: 0 }, { action: "search", q: "ab" }]) {
    const r = await handler(post(body ?? "null"));
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(await errorOf(r), "invalid_request");
  }
});

test("geocode: a cache miss calls the provider and caches, a hit does not and is not metered", async () => {
  const { handler, counts } = geocode();
  const ask = () => handler(post({ action: "reverse", lat: 12.9716, lng: 77.5946 }));
  const first = await ask();
  assert.equal(first.status, 200);
  assert.equal(((await first.json()) as { city: string }).city, "Bengaluru");
  assert.deepEqual(counts, { provider: 1, consume: 1, put: 1 });
  const second = await ask();
  assert.equal(second.status, 200);
  assert.deepEqual(counts, { provider: 1, consume: 1, put: 1 });
});

test("geocode: an empty provider answer is returned but not cached", async () => {
  const { handler, counts } = geocode({ reverse: { reverse: async () => ({ address: "", city: "", pincode: null, sublocality: null }) } });
  assert.equal((await handler(post({ action: "reverse", lat: 12.9716, lng: 77.5946 }))).status, 200);
  assert.equal(counts.put, 0);
});

test("geocode: 429 over the daily limit, 503 when the provider fails, 500 JSON for a bug", async () => {
  const limited = geocode({ consume: async () => false });
  const r = await limited.handler(post({ action: "search", q: "mg road" }));
  assert.equal(r.status, 429);
  assert.equal(await errorOf(r), "rate_limited");

  const down = geocode({ reverse: { reverse: async () => { throw new GeoProviderError("nominatim", 0, "timeout"); } } });
  const d = await down.handler(post({ action: "reverse", lat: 12.9, lng: 77.5 }));
  assert.equal(d.status, 503);
  assert.equal(await errorOf(d), "provider_busy");

  const bug = geocode({ search: { search: async () => { throw new TypeError("oops"); } } });
  const b = await bug.handler(post({ action: "search", q: "mg road" }));
  assert.equal(b.status, 500);
  hasCors(b);
});

test("geocode: search returns results", async () => {
  const r = await geocode().handler(post({ action: "search", q: "  mg   road " }));
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { results: [{ label: "MG Road", lat: 12.97, lng: 77.6 }] });
});

// ------------------------------------------------------------------ link-phone

const PROJECT = "bolo-test";
const NOW = 1_800_000_000_000;
const ALIAS = "918007006017@phone.bolo.invalid";
const b64u = (b: ArrayBuffer | string) => Buffer.from(typeof b === "string" ? b : new Uint8Array(b)).toString("base64url");
async function firebaseToken(kid = "k1", over: Record<string, unknown> = {}) {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const claims = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: "fb", iat: NOW / 1000 - 10, exp: NOW / 1000 + 3000, phone_number: "+918007006017", firebase: { sign_in_provider: "phone" }, ...over };
  const input = `${b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }))}.${b64u(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pair.privateKey, new TextEncoder().encode(input));
  return { token: `${input}.${b64u(sig)}`, jwk: { kid, kty: "RSA", n: pub.n!, e: pub.e!, alg: "RS256" } as Jwk };
}

async function linker(opts: { owner?: string; complaints?: boolean; allow?: boolean; anonymous?: boolean; logs?: string[]; jwks?: (t: Jwk) => Jwk[] } = {}) {
  const t = await firebaseToken();
  const calls: string[] = [];
  const admin: PhoneAdmin = {
    consumeAttempt: async () => opts.allow !== false,
    findByAlias: async (a) => (opts.owner && a === ALIAS ? { id: opts.owner } : null),
    hasComplaints: async () => opts.complaints === true,
    upgrade: async (id) => { calls.push(`upgrade ${id}`); },
    magicLinkHash: async () => "hash123",
  };
  const logs = opts.logs ?? [];
  const handler = createLinkPhoneHandler({
    url: URL_BASE, serviceKey: KEY, projectId: PROJECT, admin, now: () => NOW, log: (m) => logs.push(m),
    fetchJwks: async () => (opts.jwks ? opts.jwks(t.jwk) : [t.jwk]),
    fetch: fakeFetch(undefined, () => reply({ id: "anon1", is_anonymous: opts.anonymous !== false })).f,
  });
  return { handler, token: t.token, calls };
}

test("link-phone: 401 invalid_token for a forged token, 400 for a missing one, 503 when unconfigured", async () => {
  const { handler, token } = await linker();
  const forged = await handler(post({ idToken: token.slice(0, -4) + "AAAA" }));
  assert.equal(forged.status, 401);
  assert.equal(await errorOf(forged), "invalid_token");
  assert.equal((await handler(post({}))).status, 400);
  assert.equal((await handler(post("{"))).status, 400);
  const off = createLinkPhoneHandler({ url: URL_BASE, serviceKey: KEY, projectId: "", admin: {} as PhoneAdmin, fetchJwks: async () => [], fetch: fakeFetch().f });
  assert.deepEqual(await (await off(post({ idToken: token }))).json(), { error: "key_not_set", missing: "FIREBASE_PROJECT_ID" });
});

test("link-phone: linked, recovered, merge_not_supported, rate limited", async () => {
  const linked = await linker();
  const l = await linked.handler(post({ idToken: linked.token }));
  assert.deepEqual([l.status, await l.json()], [200, { mode: "linked" }]);
  assert.deepEqual(linked.calls, ["upgrade anon1"]);

  const rec = await linker({ owner: "perm" });
  assert.deepEqual(await (await rec.handler(post({ idToken: rec.token }))).json(), { mode: "recovered", token_hash: "hash123" });

  const merge = await linker({ owner: "perm", complaints: true });
  assert.deepEqual(await (await merge.handler(post({ idToken: merge.token }))).json(), { mode: "merge_not_supported", has_complaints: true });
  assert.deepEqual(await (await merge.handler(post({ idToken: merge.token, confirmSwitch: true }))).json(), { mode: "recovered", token_hash: "hash123" });

  const limited = await linker({ allow: false });
  const r = await limited.handler(post({ idToken: limited.token }));
  assert.equal(r.status, 429);
  assert.equal(await errorOf(r), "rate_limited");

  const perm = await linker({ anonymous: false });
  assert.equal((await perm.handler(post({ idToken: perm.token }))).status, 409);
});

test("link-phone: logs never contain the phone number or the token", async () => {
  const logs: string[] = [];
  const bad = await linker({ logs });
  await bad.handler(post({ idToken: bad.token.slice(0, -4) + "AAAA" }));
  const ok = await linker({ logs, owner: "perm" });
  await ok.handler(post({ idToken: ok.token }));
  const text = logs.join("\n");
  assert.ok(!/8007006017|6017/.test(text), text);
  assert.ok(!text.includes(ok.token.slice(20, 60)));
});

test("link-phone: a retry after a half-finished upgrade completes it", async () => {
  const half = await linker({ owner: "anon1", anonymous: true });
  const r = await half.handler(post({ idToken: half.token }));
  assert.deepEqual(await r.json(), { mode: "linked" });
  assert.deepEqual(half.calls, ["upgrade anon1"]);
  const done = await linker({ owner: "anon1", anonymous: false });
  await done.handler(post({ idToken: done.token }));
  assert.deepEqual(done.calls, ["upgrade anon1"]); // restores the number if the profile lost it
});

test("firebase keys: an unknown key id refreshes the cached key set once before the token is refused", async () => {
  const t = await firebaseToken("rotated");
  let t0 = 0;
  let fetches = 0;
  const jwks = cachedJwks((async () => { fetches++; return reply({ keys: fetches === 1 ? [] : [t.jwk] }); }) as typeof fetch, () => t0);
  await jwks(); // warm cache with the old, empty key set
  t0 += 2 * 60_000; // past the refresh cool-down, within the TTL
  const claims = await verifyFirebasePhoneToken(t.token, { projectId: PROJECT, fetchJwks: jwks, now: () => NOW });
  assert.equal(claims.phoneNumber, "+918007006017");
  assert.equal(fetches, 2);
  // Forged key ids cannot make us refetch more than once a minute.
  const stranger = await firebaseToken("nobody");
  await assert.rejects(verifyFirebasePhoneToken(stranger.token, { projectId: PROJECT, fetchJwks: jwks, now: () => NOW }));
  await assert.rejects(verifyFirebasePhoneToken(stranger.token, { projectId: PROJECT, fetchJwks: jwks, now: () => NOW }));
  assert.equal(fetches, 2);
  void linkPhone;
});
