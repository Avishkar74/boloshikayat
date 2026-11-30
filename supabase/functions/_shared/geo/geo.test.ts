import { test } from "node:test";
import assert from "node:assert/strict";
import { handleGeocode, type GeocodeDeps } from "./handler.ts";
import { cacheKey, dbReverseCache, type CachedReverse, type ReverseCache } from "./cache.ts";
import { nominatimReverse, parseNominatim } from "./nominatim.ts";
import { parsePhoton, photonSearch } from "./photon.ts";
import { createThrottle } from "./throttle.ts";
import { consumeGeocodeUsage, geocodeLimitFromEnv } from "./usage.ts";
import { GeoProviderError } from "./types.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const NOMINATIM_BLR = {
  display_name: "100 Feet Road, Domlur, Bengaluru, Karnataka, 560071, India",
  address: { road: "100 Feet Road", suburb: "Domlur", city: "Bengaluru", postcode: "560 071", state: "Karnataka" },
};

function memoryCache(): ReverseCache & { store: Map<string, CachedReverse> } {
  const store = new Map<string, CachedReverse>();
  const k = (lat: number, lng: number) => JSON.stringify(cacheKey(lat, lng));
  return { store, get: async (lat, lng) => store.get(k(lat, lng)) ?? null, put: async (lat, lng, v) => { store.set(k(lat, lng), v); } };
}

function deps(over: Partial<GeocodeDeps> = {}, counters = { reverse: 0, search: 0 }): GeocodeDeps & { counters: typeof counters } {
  return {
    reverse: { reverse: async () => { counters.reverse++; return parseNominatim(NOMINATIM_BLR); } },
    search: { search: async () => { counters.search++; return [{ label: "MG Road, Bengaluru", lat: 12.97, lng: 77.6 }]; } },
    cache: memoryCache(),
    throttle: { run: (_p, fn) => fn() },
    consume: async () => true,
    counters,
    ...over,
  };
}

test("parseNominatim: pincode, locality and city fallbacks", () => {
  assert.deepEqual(parseNominatim(NOMINATIM_BLR), {
    address: NOMINATIM_BLR.display_name, city: "Bengaluru", pincode: "560071", sublocality: "Domlur",
  });
  const hosur = parseNominatim({ display_name: "x", address: { town: "Hosur", postcode: "635109" } });
  assert.equal(hosur.city, "Hosur");
  assert.equal(parseNominatim({ display_name: "x", address: { postcode: "ABC" } }).pincode, null);
  assert.deepEqual(parseNominatim({ error: "Unable to geocode" }), { address: "", city: "", pincode: null, sublocality: null });
});

test("nominatim adapter sends zoom 18, addressdetails, language and the configured User-Agent", async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: string, init: RequestInit) => { seen.push({ url, headers: init.headers as Record<string, string> }); return json(NOMINATIM_BLR); }) as unknown as typeof fetch;
  await nominatimReverse({ fetch: f, userAgent: "Test/1 (me@example.com)" }).reverse(12.96, 77.64);
  const u = new URL(seen[0]!.url);
  assert.equal(u.origin + u.pathname, "https://nominatim.openstreetmap.org/reverse");
  assert.equal(u.searchParams.get("zoom"), "18");
  assert.equal(u.searchParams.get("addressdetails"), "1");
  assert.equal(u.searchParams.get("lat"), "12.96");
  assert.equal(u.searchParams.get("lon"), "77.64");
  assert.equal(seen[0]!.headers["user-agent"], "Test/1 (me@example.com)");
  assert.equal(seen[0]!.headers["accept-language"], "en");
  await nominatimReverse({ fetch: f }).reverse(1, 1);
  assert.equal(seen[1]!.headers["user-agent"], "BoloShikayat/1.0 (hackathon)");
});

test("adapter maps 429, 5xx and network errors to a busy GeoProviderError", async () => {
  for (const f of [
    (async () => new Response("slow down", { status: 429 })) as unknown as typeof fetch,
    (async () => new Response("", { status: 503 })) as unknown as typeof fetch,
    (async () => { throw new Error("timeout"); }) as unknown as typeof fetch,
  ]) {
    await assert.rejects(nominatimReverse({ fetch: f }).reverse(1, 1), (e) => e instanceof GeoProviderError && e.busy);
  }
  const notBusy = (async () => new Response("bad", { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(photonSearch({ fetch: notBusy }).search("abc", { lat: 1, lng: 1 }), (e) => e instanceof GeoProviderError && !e.busy);
});

test("parsePhoton: labels, dedupe, max 5", () => {
  const feature = (i: number, name = `Place ${i}`) => ({
    geometry: { coordinates: [77.6 + i / 1000, 12.9] }, properties: { name, street: "MG Road", district: "Ashok Nagar", city: "Bengaluru", state: "Karnataka" },
  });
  const hits = parsePhoton({ features: [feature(1), feature(1), feature(2), feature(3), feature(4), feature(5), feature(6), { properties: {} }] });
  assert.equal(hits.length, 5);
  assert.deepEqual(hits[0], { label: "Place 1, MG Road, Ashok Nagar, Bengaluru, Karnataka", lat: 12.9, lng: 77.601 });
  assert.deepEqual(parsePhoton(null), []);
});

test("photon adapter biases to the given point and the Bengaluru bbox", async () => {
  let url = "";
  const f = (async (u: string) => { url = u; return json({ features: [] }); }) as unknown as typeof fetch;
  await photonSearch({ fetch: f }).search("koramangala", { lat: 12.93, lng: 77.62 });
  const p = new URL(url).searchParams;
  assert.equal(p.get("q"), "koramangala");
  assert.equal(p.get("lat"), "12.93");
  assert.equal(p.get("lon"), "77.62");
  assert.equal(p.get("limit"), "5");
  assert.equal(p.get("bbox"), "77.35,12.78,77.85,13.25");
});

test("throttle spaces calls by the minimum interval and refuses when the queue is too long", async () => {
  let t = 1000;
  const slept: number[] = [];
  const throttle = createThrottle({ minIntervalMs: 1000, maxWaitMs: 2500, now: () => t, sleep: async (ms) => { slept.push(ms); t += ms; } });
  await throttle.run("n", async () => "a"); // immediate
  await throttle.run("n", async () => "b"); // waits 1000
  assert.deepEqual(slept, [1000]);
  t += 5000; // idle: no wait
  await throttle.run("n", async () => "c");
  assert.deepEqual(slept, [1000]);
  // three at once: slots at +0 (free), +1000, +2000; the fourth would wait 3000 > 2500
  const frozen = createThrottle({ minIntervalMs: 1000, maxWaitMs: 2500, now: () => 0, sleep: async () => {} }); // clock does not advance
  const burst = [0, 1, 2].map(() => frozen.run("n", async () => "x"));
  await assert.rejects(frozen.run("n", async () => "y"), (e) => e instanceof GeoProviderError && e.busy);
  await Promise.all(burst);
});

test("reverse: Domlur resolves ward, pincode, city and portal; second call is a cache hit", async () => {
  const d = deps();
  const first = await handleGeocode("u1", { action: "reverse", lat: 12.9609, lng: 77.6387 }, d);
  assert.equal(first.status, 200);
  const body = first.body as Record<string, unknown>;
  assert.equal(body.portal, "karnataka_ipgrs");
  assert.equal(body.city, "Bengaluru");
  assert.equal(body.pincode, "560071");
  assert.equal(body.sublocality, "Domlur");
  assert.match(String(body.ward), /domlu/i);
  const second = await handleGeocode("u1", { action: "reverse", lat: 12.96091, lng: 77.63869 }, d); // same 4-decimal cell
  assert.deepEqual(second.body, first.body);
  assert.equal(d.counters.reverse, 1);
});

test("reverse outside the city: Hosur gets no portal and keeps the locality as ward text", async () => {
  const d = deps({ reverse: { reverse: async () => parseNominatim({ display_name: "Hosur Road, Hosur", address: { town: "Hosur", suburb: "Mathigiri", postcode: "635110" } }) } });
  const r = await handleGeocode("u1", { action: "reverse", lat: 12.7409, lng: 77.8253 }, d);
  assert.deepEqual(r.body, { address: "Hosur Road, Hosur", city: "Hosur", pincode: "635110", sublocality: "Mathigiri", ward: "Mathigiri", portal: null });
});

test("a Bengaluru city string from the geocoder does not make a point outside the polygon routable", async () => {
  const d = deps(); // fake Nominatim says Bengaluru for everything
  const r = await handleGeocode("u1", { action: "reverse", lat: 12.7209, lng: 77.2816 }, d); // Ramanagara
  assert.equal((r.body as { portal: unknown }).portal, null);
});

test("daily limit: blocked after the limit, cache hits are free, provider calls are counted", async () => {
  let used = 0;
  const d = deps({ consume: async () => ++used <= 2 });
  const call = (lat: number) => handleGeocode("u1", { action: "reverse", lat, lng: 77.6 }, d);
  assert.equal((await call(12.91)).status, 200);
  assert.equal((await call(12.91)).status, 200); // cache hit: not counted
  assert.equal((await call(12.92)).status, 200);
  const blocked = await call(12.93);
  assert.deepEqual(blocked, { status: 429, body: { error: "rate_limited" } });
  assert.equal(used, 3);
  assert.equal((await call(12.91)).status, 200); // still served from cache when over the limit
});

test("provider failures answer 503 provider_busy; a failing usage counter fails closed", async () => {
  const busy = deps({ reverse: { reverse: async () => { throw new GeoProviderError("nominatim", 429, "x"); } } });
  assert.deepEqual(await handleGeocode("u", { action: "reverse", lat: 12.9, lng: 77.6 }, busy), { status: 503, body: { error: "provider_busy" } });
  const noCounter = deps({ consume: async () => { throw new Error("db down"); } });
  assert.equal((await handleGeocode("u", { action: "search", q: "mg road" }, noCounter)).status, 503);
});

test("validation: 400 for bad action, coordinates and short queries", async () => {
  const d = deps();
  for (const body of [
    null, {}, { action: "nope" },
    { action: "reverse", lat: "12", lng: 77 }, { action: "reverse", lat: 91, lng: 77 }, { action: "reverse", lat: NaN, lng: 1 }, { action: "reverse" },
    { action: "search" }, { action: "search", q: "ab" }, { action: "search", q: "   a  " }, { action: "search", q: "x".repeat(201) },
    { action: "search", q: "mg road", lat: "12" },
  ]) {
    assert.equal((await handleGeocode("u", body, d)).status, 400, JSON.stringify(body));
  }
  assert.equal(d.counters.reverse + d.counters.search, 0);
});

test("search returns results and defaults the bias to Bengaluru", async () => {
  let bias: unknown;
  const d = deps({ search: { search: async (_q, b) => { bias = b; return []; } } });
  assert.deepEqual(await handleGeocode("u", { action: "search", q: " mg  road " }, d), { status: 200, body: { results: [] } });
  assert.deepEqual(bias, { lat: 12.9716, lng: 77.5946 });
  await handleGeocode("u", { action: "search", q: "mg road", lat: 12.9, lng: 77.5 }, d);
  assert.deepEqual(bias, { lat: 12.9, lng: 77.5 });
});

test("db cache: key rounding, TTL on write, expiry filter on read, errors are swallowed", async () => {
  assert.deepEqual(cacheKey(12.96091, 77.63869), { lat_e4: 129609, lng_e4: 776387 });
  const calls: { url: string; init?: RequestInit }[] = [];
  const now = () => new Date("2026-11-30T00:00:00Z");
  const f = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return init?.method === "POST" ? new Response(null, { status: 201 }) : json([{ result: { address: "a", city: "c", pincode: null, sublocality: null, ward: null } }]);
  }) as unknown as typeof fetch;
  const cache = dbReverseCache({ url: "http://x", serviceKey: "sk", fetch: f, now });
  const hit = await cache.get(12.96091, 77.63869);
  assert.equal(hit?.address, "a");
  assert.match(calls[0]!.url, /lat_e4=eq\.129609&lng_e4=eq\.776387&expires_at=gt\.2026-11-30T00%3A00%3A00\.000Z/);
  await cache.put(12.96091, 77.63869, hit!);
  const row = JSON.parse(calls[1]!.init!.body as string);
  assert.equal(row.expires_at, "2026-12-30T00:00:00.000Z");
  assert.match((calls[1]!.init!.headers as Record<string, string>).prefer!, /merge-duplicates/);
  const broken = dbReverseCache({ url: "http://x", serviceKey: "sk", fetch: (async () => { throw new Error("down"); }) as unknown as typeof fetch });
  assert.equal(await broken.get(1, 1), null);
  await broken.put(1, 1, hit!); // must not throw
});

test("usage: env limit and rpc mapping", async () => {
  assert.equal(geocodeLimitFromEnv(() => undefined), 200);
  assert.equal(geocodeLimitFromEnv(() => "50"), 50);
  assert.equal(geocodeLimitFromEnv(() => "-1"), 200);
  let body: unknown;
  const f = (async (_u: string, init: RequestInit) => { body = JSON.parse(init.body as string); return json([{ allowed: false, geocode_calls: 200 }]); }) as unknown as typeof fetch;
  assert.equal(await consumeGeocodeUsage({ url: "http://x", serviceKey: "k", fetch: f }, "u1", 200), false);
  assert.deepEqual(body, { p_user: "u1", p_limit: 200 });
  await assert.rejects(consumeGeocodeUsage({ url: "http://x", serviceKey: "k", fetch: (async () => new Response("", { status: 500 })) as unknown as typeof fetch }, "u1", 1));
});
