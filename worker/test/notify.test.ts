import { test } from "node:test";
import assert from "node:assert/strict";
import { ExpoPushNotifier, OTP_TTL_SECONDS, PushNotifier, WebPushNotifier, pushMessage } from "../src/notify.ts";
import type { PushToken } from "../src/types.ts";

const quiet = () => {};
const tokens: PushToken[] = [{ token: "ExponentPushToken[a]", platform: "android" }, { token: "ExponentPushToken[b]", platform: "ios" }];
const otp = pushMessage("en", "otp", "/complaint/c1");

function fakeExpo(reply: unknown, status = 200) {
  const sent: { body: any[] }[] = [];
  const fetchFn = (async (_url: string, init: { body: string }) => {
    sent.push({ body: JSON.parse(init.body) });
    return { ok: status < 400, status, json: async () => reply };
  }) as unknown as typeof fetch;
  return { fetchFn, sent };
}

test("expo: an OTP push has ttl 120, high priority, the otp channel and a tag", async () => {
  const { fetchFn, sent } = fakeExpo({ data: [{ status: "ok" }, { status: "ok" }] });
  await new ExpoPushNotifier(undefined, { fetch: fetchFn, log: quiet }).send(tokens, otp);
  assert.equal(otp.ttl, OTP_TTL_SECONDS);
  const m = sent[0].body[0];
  assert.equal(m.ttl, 120);
  assert.equal(m.priority, "high");
  assert.equal(m.channelId, "otp");
  assert.equal(m.data.tag, "c1:otp");
});

test("expo: a status push has no short ttl and uses the status channel", async () => {
  const { fetchFn, sent } = fakeExpo({ data: [{ status: "ok" }] });
  await new ExpoPushNotifier(undefined, { fetch: fetchFn, log: quiet }).send(tokens.slice(0, 1), pushMessage("en", "done", "/complaint/c1"));
  assert.equal(sent[0].body[0].ttl, undefined);
  assert.equal(sent[0].body[0].channelId, "status");
});

test("expo: tickets are matched per message and DeviceNotRegistered tokens are dropped", async () => {
  const { fetchFn } = fakeExpo({ data: [{ status: "ok" }, { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }] });
  const dead: string[][] = [];
  await new ExpoPushNotifier(undefined, { fetch: fetchFn, log: quiet, onDead: async (t) => { dead.push(t); } }).send(tokens, otp);
  assert.deepEqual(dead, [["ExponentPushToken[b]"]]);
});

test("expo: other ticket errors are logged and keep the token", async () => {
  const { fetchFn } = fakeExpo({ data: [{ status: "error", message: "slow down", details: { error: "MessageRateExceeded" } }] });
  const logs: string[] = []; const dead: string[][] = [];
  await new ExpoPushNotifier(undefined, { fetch: fetchFn, log: (m) => logs.push(m), onDead: async (t) => { dead.push(t); } }).send(tokens.slice(0, 1), otp);
  assert.equal(dead.length, 0);
  assert.match(logs.join("\n"), /MessageRateExceeded/);
});

test("expo: an HTTP error is logged, not thrown", async () => {
  const { fetchFn } = fakeExpo({}, 503);
  const logs: string[] = [];
  await new ExpoPushNotifier(undefined, { fetch: fetchFn, log: (m) => logs.push(m) }).send(tokens, otp);
  assert.match(logs[0], /HTTP 503/);
});

const sub = (id: string): PushToken => ({ token: JSON.stringify({ endpoint: `https://push.test/${id}`, keys: { p256dh: "x", auth: "y" } }), platform: "web" });
const vapid = { subject: "https://example.org", publicKey: "p", privateKey: "k" };

test("web: 404 and 410 delete the subscription, other errors keep it, a bad token is dropped, and one failure does not stop the rest", async () => {
  const web = [sub("ok"), sub("gone"), sub("expired"), sub("flaky"), { token: "not json", platform: "web" }];
  const calls: any[] = [];
  const send = async (s: any, _p: string, o: any) => {
    calls.push(o);
    if (s.endpoint.endsWith("gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
    if (s.endpoint.endsWith("expired")) throw Object.assign(new Error("nf"), { statusCode: 404 });
    if (s.endpoint.endsWith("flaky")) throw Object.assign(new Error("boom"), { statusCode: 500 });
  };
  const dead: string[][] = [];
  await new WebPushNotifier(vapid, { send, log: quiet, onDead: async (t) => { dead.push(t); } }).send(web, otp);
  assert.equal(calls.length, 4);
  assert.deepEqual(dead[0].sort(), [web[1].token, web[2].token, web[4].token].sort());
});

test("web: an OTP push has TTL 120 and high urgency", async () => {
  const calls: any[] = [];
  await new WebPushNotifier(vapid, { send: async (_s, _p, o) => { calls.push(o); }, log: quiet }).send([sub("a")], otp);
  assert.equal(calls[0].TTL, 120);
  assert.equal(calls[0].urgency, "high");
});

test("web: a status push has a distinct tag per event and normal urgency", async () => {
  const bodies: string[] = []; const calls: any[] = [];
  const n = new WebPushNotifier(vapid, { send: async (_s, p, o) => { bodies.push(p); calls.push(o); }, log: quiet });
  await n.send([sub("a")], pushMessage("en", "done", "/complaint/c1"));
  await n.send([sub("a")], pushMessage("en", "failed", "/complaint/c1"));
  assert.deepEqual(bodies.map((b) => JSON.parse(b).tag), ["c1:done", "c1:failed"]);
  assert.equal(calls[0].urgency, "normal");
});

test("PushNotifier never throws when a channel fails", async () => {
  const boom = { send: async () => { throw new Error("down"); } };
  const logs: string[] = [];
  await new PushNotifier({ native: boom, web: boom }, (m) => logs.push(m)).send([...tokens, sub("a")], otp);
  assert.equal(logs.length, 2);
});

test("pushMessage: failed uses the localized reason; unknown reason keeps the generic body; noAnswer exists", () => {
  const withReason = pushMessage("en", "failed", "/complaint/c1", { reason: "location_missing" });
  assert.equal(withReason.body, "The location is missing");
  assert.match(pushMessage("en", "failed", "/complaint/c1", { reason: "unexpected_error: x" }).body, /something went wrong/i);
  assert.equal(pushMessage("en", "failed", "/complaint/c1", { reason: "weird" }).body, "Tap to see why and try again.");
  const none = pushMessage("hi", "noAnswer", "/complaint/c1");
  assert.ok(none.title && none.body);
  assert.equal(pushMessage("en", "needsInfo", "/complaint/c1").channel, "status");
});
