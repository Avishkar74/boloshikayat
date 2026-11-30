import { test } from "node:test";
import assert from "node:assert/strict";
import { BusyTracker, capHistory, consumeUsage, isProviderBusy, limitsFromEnv, secondsUntilUtcMidnight } from "./guard.ts";
import { ProviderError } from "../ai/ports.ts";

test("limits: defaults, env overrides, junk falls back", () => {
  assert.deepEqual(limitsFromEnv(() => undefined), { daily: 60, audio: 25 });
  const env = (n: string) => ({ CONVERSE_DAILY_LIMIT: "10", CONVERSE_DAILY_AUDIO_LIMIT: "3" })[n];
  assert.deepEqual(limitsFromEnv(env), { daily: 10, audio: 3 });
  assert.deepEqual(limitsFromEnv(() => "abc"), { daily: 60, audio: 25 });
  assert.deepEqual(limitsFromEnv(() => "0"), { daily: 60, audio: 25 });
});

test("capHistory keeps the last 12 messages", () => {
  const history = Array.from({ length: 30 }, (_, i) => ({ role: "user" as const, text: String(i) }));
  const capped = capHistory(history);
  assert.equal(capped.length, 12);
  assert.equal(capped[0]!.text, "18");
  assert.equal(capHistory(history.slice(0, 3)).length, 3);
});

test("secondsUntilUtcMidnight", () => {
  assert.equal(secondsUntilUtcMidnight(new Date("2026-11-30T23:59:00Z")), 60);
  assert.equal(secondsUntilUtcMidnight(new Date("2026-11-30T00:00:00Z")), 86400);
});

test("isProviderBusy: quota and overload only", () => {
  assert.equal(isProviderBusy(new ProviderError("gemini", 429, "x")), true);
  assert.equal(isProviderBusy(new ProviderError("openai", 503, "x")), true);
  assert.equal(isProviderBusy(new ProviderError("sarvam", 403, '{"error":{"code":"invalid_api_key_error"}}')), true);
  assert.equal(isProviderBusy(new ProviderError("sarvam", 402, "No credits available.")), true);
  assert.equal(isProviderBusy(new ProviderError("openai", 400, "insufficient_quota")), true);
  assert.equal(isProviderBusy(new ProviderError("gemini", 400, "bad schema")), false);
  assert.equal(isProviderBusy(new Error("429")), false);
});

test("BusyTracker remembers a failed last call and clears on success", async () => {
  const tracker = new BusyTracker();
  let fail = true;
  const chat = tracker.chat({ completeJson: async () => { if (fail) throw new ProviderError("gemini", 429, "quota"); return {}; } });
  await assert.rejects(chat.completeJson({ system: "", messages: [], schema: {} }));
  assert.equal(tracker.busy, true);
  fail = false;
  await chat.completeJson({ system: "", messages: [], schema: {} });
  assert.equal(tracker.busy, false);
});

test("consumeUsage calls the rpc with the service key and maps the row", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify([{ allowed: false, converse_calls: 60, audio_calls: 4 }]), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await consumeUsage({ url: "http://x", serviceKey: "sk", fetch: fakeFetch }, "u1", true, { daily: 60, audio: 25 });
  assert.deepEqual(r, { allowed: false, converseCalls: 60, audioCalls: 4 });
  assert.equal(calls[0]!.url, "http://x/rest/v1/rpc/consume_usage");
  assert.deepEqual(JSON.parse(calls[0]!.init.body as string), { p_user: "u1", p_audio: true, p_limit: 60, p_audio_limit: 25 });
  const failing = (async () => new Response("no", { status: 500 })) as unknown as typeof fetch;
  await assert.rejects(consumeUsage({ url: "http://x", serviceKey: "sk", fetch: failing }, "u1", false, { daily: 1, audio: 1 }));
});
