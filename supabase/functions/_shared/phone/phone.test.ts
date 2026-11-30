import { test } from "node:test";
import assert from "node:assert/strict";
import { maskPhone, nationalNumber, phoneAlias } from "./alias.ts";
import { supabasePhoneAdmin } from "./admin.ts";
import { cachedJwks, type Jwk, JWKS_URL, TokenError, verifyFirebasePhoneToken } from "./firebase.ts";
import { type Caller, linkPhone, type PhoneAdmin } from "./link.ts";

const PROJECT = "bolo-test";
const NOW = 1_800_000_000_000;
const b64u = (b: ArrayBuffer | Uint8Array | string) =>
  Buffer.from(typeof b === "string" ? b : new Uint8Array(b)).toString("base64url");

async function keypair(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  return { priv: pair.privateKey, jwk: { kid, kty: "RSA", n: jwk.n!, e: jwk.e!, alg: "RS256" } as Jwk };
}
const good = (over: Record<string, unknown> = {}) => ({
  iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: "fb-uid", iat: NOW / 1000 - 10, auth_time: NOW / 1000 - 10, exp: NOW / 1000 + 3000,
  phone_number: "+918007006017", firebase: { sign_in_provider: "phone", identities: {} }, ...over,
});
async function sign(priv: CryptoKey, claims: object, header: object = { alg: "RS256", kid: "k1", typ: "JWT" }) {
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(claims))}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, new TextEncoder().encode(input));
  return `${input}.${b64u(sig)}`;
}
const now = () => NOW;

test("alias and number helpers", () => {
  assert.equal(nationalNumber("+918007006017"), "8007006017");
  assert.equal(nationalNumber("+14155550100"), null);
  assert.equal(nationalNumber("+915007006017"), null);
  assert.equal(phoneAlias("+918007006017"), "918007006017@phone.bolo.invalid");
  assert.equal(phoneAlias("nope"), null);
  assert.equal(maskPhone("+918007006017"), "*********6017");
});

test("verifyFirebasePhoneToken accepts a valid phone token and rejects every bad claim", async () => {
  const k = await keypair("k1");
  const other = await keypair("k1");
  const fetchJwks = async () => [k.jwk];
  const check = (token: string) => verifyFirebasePhoneToken(token, { projectId: PROJECT, fetchJwks, now });
  const reason = async (token: string) => {
    try { await check(token); } catch (e) { return e instanceof TokenError ? e.reason : "other"; }
    return "accepted";
  };

  assert.deepEqual(await check(await sign(k.priv, good())), { uid: "fb-uid", phoneNumber: "+918007006017" });
  assert.equal(await reason(await sign(other.priv, good())), "bad_signature");
  assert.equal(await reason(await sign(k.priv, good(), { alg: "RS256", kid: "zzz" })), "unknown_key");
  assert.equal(await reason(await sign(k.priv, good(), { alg: "none", kid: "k1" })), "bad_header");
  assert.equal(await reason(await sign(k.priv, good({ iss: "https://securetoken.google.com/other" }))), "bad_issuer");
  assert.equal(await reason(await sign(k.priv, good({ aud: "other" }))), "bad_audience");
  assert.equal(await reason(await sign(k.priv, good({ exp: NOW / 1000 - 120 }))), "expired");
  assert.equal(await reason(await sign(k.priv, good({ iat: NOW / 1000 + 600 }))), "issued_in_future");
  assert.equal(await reason(await sign(k.priv, good({ sub: "" }))), "no_subject");
  assert.equal(await reason(await sign(k.priv, good({ firebase: { sign_in_provider: "anonymous" } }))), "not_phone_sign_in");
  assert.equal(await reason(await sign(k.priv, good({ phone_number: undefined }))), "no_phone");
  assert.equal(await reason("a.b"), "malformed");
  assert.equal(await reason("x.y.z"), "malformed");
});

test("cachedJwks fetches once within the TTL and refetches after it", async () => {
  let calls = 0, t = 0;
  const fakeFetch = (async (u: string) => {
    assert.equal(u, JWKS_URL);
    calls++;
    return new Response(JSON.stringify({ keys: [{ kid: "a", kty: "RSA", n: "n", e: "AQAB" }] }));
  }) as unknown as typeof fetch;
  const get = cachedJwks(fakeFetch, () => t);
  await get(); await get();
  assert.equal(calls, 1);
  t = 61 * 60 * 1000;
  await get();
  assert.equal(calls, 2);
});

function fakeAdmin(opts: { alias?: string; owner?: string; complaints?: boolean; allow?: boolean } = {}) {
  const calls: string[] = [];
  const admin: PhoneAdmin = {
    consumeAttempt: async () => opts.allow !== false,
    findByAlias: async (a) => (a === opts.alias ? { id: opts.owner ?? "perm" } : null),
    hasComplaints: async () => opts.complaints === true,
    upgrade: async (id, alias, phone) => { calls.push(`upgrade ${id} ${alias} ${phone}`); },
    magicLinkHash: async (a) => { calls.push(`magic ${a}`); return "hash123"; },
  };
  return { admin, calls };
}

async function harness(admin: PhoneAdmin, caller: Caller, claims: object = good(), confirmSwitch?: boolean) {
  const k = await keypair("k1");
  const idToken = await sign(k.priv, claims);
  return linkPhone({ admin, projectId: PROJECT, fetchJwks: async () => [k.jwk], now }, caller, { idToken, confirmSwitch });
}
const ALIAS = "918007006017@phone.bolo.invalid";

test("linkPhone upgrades an anonymous caller in place when no account has the phone", async () => {
  const { admin, calls } = fakeAdmin();
  const r = await harness(admin, { id: "anon1", isAnonymous: true });
  assert.deepEqual(r, { status: 200, body: { mode: "linked" } });
  assert.deepEqual(calls, [`upgrade anon1 ${ALIAS} +918007006017`]);
});

test("linkPhone recovers an existing permanent account with a magic-link token", async () => {
  const { admin, calls } = fakeAdmin({ alias: ALIAS });
  const r = await harness(admin, { id: "anon1", isAnonymous: true });
  assert.deepEqual(r, { status: 200, body: { mode: "recovered", token_hash: "hash123" } });
  assert.deepEqual(calls, [`upgrade perm ${ALIAS} +918007006017`, `magic ${ALIAS}`]);
});

test("linkPhone warns before leaving complaints behind, then recovers after confirmation", async () => {
  const { admin, calls } = fakeAdmin({ alias: ALIAS, complaints: true });
  const warn = await harness(admin, { id: "anon1", isAnonymous: true });
  assert.deepEqual(warn, { status: 200, body: { mode: "merge_not_supported", has_complaints: true } });
  assert.deepEqual(calls, []);
  const ok = await harness(admin, { id: "anon1", isAnonymous: true }, good(), true);
  assert.equal(ok.status === 200 && ok.body.mode, "recovered");
});

test("linkPhone is idempotent for the owner and refuses a permanent caller taking another phone", async () => {
  const mine = fakeAdmin({ alias: ALIAS, owner: "me" });
  const same = await harness(mine.admin, { id: "me", isAnonymous: false });
  assert.deepEqual(same, { status: 200, body: { mode: "linked" } });
  assert.deepEqual(mine.calls, [`upgrade me ${ALIAS} +918007006017`]);
  const clash = await harness(fakeAdmin().admin, { id: "perm2", isAnonymous: false });
  assert.deepEqual(clash, { status: 409, body: { error: "already_permanent" } });
});

test("linkPhone rejects rate-limited callers, bad tokens, bad requests and non-Indian numbers", async () => {
  assert.equal((await harness(fakeAdmin({ allow: false }).admin, { id: "a", isAnonymous: true })).status, 429);
  assert.equal((await harness(fakeAdmin().admin, { id: "a", isAnonymous: true }, good({ aud: "x" }))).status, 401);
  assert.equal((await harness(fakeAdmin().admin, { id: "a", isAnonymous: true }, good({ phone_number: "+14155550100" }))).status, 400);
  const r = await linkPhone({ admin: fakeAdmin().admin, projectId: PROJECT, fetchJwks: async () => [], now }, { id: "a", isAnonymous: true }, { idToken: 5 });
  assert.equal(r.status, 400);
  const down = await linkPhone({ admin: fakeAdmin().admin, projectId: PROJECT, fetchJwks: async () => { throw new Error("net"); }, now },
    { id: "a", isAnonymous: true }, { idToken: await sign((await keypair("k1")).priv, good()) });
  assert.equal(down.status, 502);
});

test("upgrading marks the account as the owner of its alias", async () => {
  const bodies: Record<string, unknown>[] = [];
  const admin = supabasePhoneAdmin({
    url: "http://sb", serviceKey: "k", dailyLimit: 5,
    fetch: async (_url, init) => { bodies.push(JSON.parse(String(init?.body))); return new Response(null, { status: 204 }); }, // what a void RPC returns
  });
  await admin.upgrade("u1", "918007006017@phone.bolo.invalid", "+918007006017");
  assert.deepEqual(bodies[0]!.app_metadata, { phone_alias: "918007006017@phone.bolo.invalid" });
});
