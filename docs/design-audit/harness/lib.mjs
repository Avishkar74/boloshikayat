import { chromium } from "/home/claude/bsrev/node_modules/playwright/index.mjs";
import fs from "fs";
export const BASE = "http://localhost:8099";
export const SB = "http://127.0.0.1:54321";
export const UID = "11111111-1111-4111-8111-111111111111";
const png = fs.readFileSync("/tmp/audit-ux-out/stub.png");
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = `${b64({alg:"HS256",typ:"JWT"})}.${b64({sub:UID,role:"authenticated",exp:4102444800,aud:"authenticated"})}.sig`;
export const session = { access_token: jwt, refresh_token: "r", expires_in: 3600*24*365, expires_at: 4102444800, token_type: "bearer",
  user: { id: UID, aud: "authenticated", role: "authenticated", email: "asha@example.com", is_anonymous: false, app_metadata: {provider:"email"}, user_metadata: { full_name: "Asha Rao" }, created_at: "2026-11-01T00:00:00Z", identities: [{}] } };

const iso = (min) => new Date(Date.now() - min*60000).toISOString();
export function mkComplaint(id, o) {
  return { id, state: "drafted", needs_you_reason: null, category: "pothole", summary: "Large pothole on 12th Main, Indiranagar", description: "There is a large pothole about two feet wide on 12th Main Road near Indiranagar metro. Two-wheelers are slipping.",
    severity: "high", location_text: "12th Main, Indiranagar", address: "12th Main Road, Indiranagar, Bengaluru, Karnataka 560038", lat: 12.9784, lng: 77.6408,
    portal_id: "karnataka_ipgrs", ticket_number: null, failure_reason: null, photo_paths: [], created_at: iso(10), user_id: UID, ...o };
}
export function newWorld() {
  return {
    profile: { id: UID, onboarded_at: "2026-11-02T00:00:00Z", full_name: "Asha Rao", mobile: "9876543210", email: "asha@example.com", city: "Bengaluru", language: "en", father_name: "Ramesh Rao", address: "12 Indiranagar" },
    complaints: [], steps: {}, requests: [], jobs: {}, authGoogle: true, inserted: [], log: [], offlineRest: false, restDelay: 0,
    converse: (text) => /garbage|kachra|trash/i.test(text)
      ? { reply: "I understood: garbage has not been collected on your street. Please check the details below.", ready: true, transcript: text, mode: "text",
          complaint: { category: "garbage", summary: "Garbage not collected for 3 days on 5th Cross", description: "Garbage has not been collected on 5th Cross, Indiranagar for three days. It is piling up near the corner.", severity: "medium", locationText: "5th Cross, Indiranagar", anonymousRequested: false, userWords: text } }
      : /pothole|khadda|gaddha/i.test(text)
      ? { reply: "I understood: a large pothole on 12th Main. Please check the details below.", ready: true, transcript: text, mode: "text",
          complaint: { category: "pothole", summary: "Large pothole on 12th Main, Indiranagar", description: "There is a large pothole about two feet wide on 12th Main Road near Indiranagar metro. Two-wheelers are slipping.", severity: "high", locationText: "12th Main, Indiranagar", anonymousRequested: false, userWords: text } }
      : { reply: "Where exactly is this? Please tell me the street or a landmark.", ready: false, transcript: text, mode: "text", complaint: null },
  };
}

export async function setup(browser, world, { w = 390, h = 844, lang, reduced, locale = "en-IN", sessionOn = true, geo = true, geoAt, extraInit } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, locale, ...(w < 600 ? { hasTouch: true, isMobile: true } : {}),
    ...(geo ? { geolocation: geoAt ?? { latitude: 12.9784, longitude: 77.6408, accuracy: 25 }, permissions: ["geolocation", "microphone"] } : {}),
    ...(reduced ? { reducedMotion: "reduce" } : {}) });
  if (world.allowMic) await ctx.addInitScript(() => { window.__allowMic = true; });
  await ctx.addInitScript(({ s, on, lang }) => {
    if (on) localStorage.setItem("sb-127-auth-token", JSON.stringify(s));
    if (lang) localStorage.setItem("language", lang);
    if (!window.__allowMic && navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("denied", "NotAllowedError"); };
  }, { s: session, on: sessionOn, lang });
  const page = await ctx.newPage();
  page.__world = world; page.__ws = [];
  const unhandled = (world.unhandled = []);
  page.on("console", (m) => { if (m.type() === "error") world.log.push("console.error: " + m.text().slice(0, 200)); });
  page.on("pageerror", (e) => world.log.push("pageerror: " + String(e).slice(0, 300)));
  await page.routeWebSocket(/realtime/, (ws) => {
    page.__ws.push(ws);
    ws.onMessage((raw) => { try { const m = JSON.parse(raw); if (!Array.isArray(m)) return; const [jref, ref, topic, event, payload] = m;
      const resp = event === "phx_join" ? { postgres_changes: (payload?.config?.postgres_changes ?? []).map((c, i) => ({ ...c, id: i + 1 })) } : {};
      ws.send(JSON.stringify([jref, ref, topic, "phx_reply", { status: "ok", response: resp }])); (ws.__topics ??= new Set()).add(topic); } catch (e) { world.log.push("ws stub " + e); } });
  });
  await page.route(/./, (route) => handle(route, world, unhandled));
  return { ctx, page };
}
export async function pushRealtime(page) {
  for (const ws of page.__ws) for (const topic of ws.__topics ?? []) { try { ws.send(JSON.stringify([null, null, topic, "postgres_changes", { ids: [1], data: { schema: "public", table: "complaints", commit_timestamp: new Date().toISOString(), type: "UPDATE", record: {}, old_record: {}, columns: [], errors: null } }])); } catch {} }
}

function qparam(url, k) { const v = new URL(url).searchParams.get(k); return v && v.startsWith("eq.") ? v.slice(3) : v; }
function restJson(route, body, status = 200, single = false) {
  const req = route.request(); const wantObj = (req.headers()["accept"] || "").includes("pgrst.object");
  if (wantObj) { const row = Array.isArray(body) ? body[0] : body; if (!row) return route.fulfill({ status: 406, contentType: "application/json", body: JSON.stringify({ code: "PGRST116", message: "no rows" }) });
    return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(row) }); }
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}
async function handle(route, world, unhandled) {
  const req = route.request(); const u = new URL(req.url()); const method = req.method();
  if (u.origin === BASE) return route.fallback();
  if (u.origin === SB) {
    const p = u.pathname;
    if (world.offlineRest && !p.startsWith("/auth")) return route.abort("internetdisconnected");
    if (world.restDelay) await new Promise((r) => setTimeout(r, world.restDelay));
    if (p === "/auth/v1/settings") return route.fulfill({ json: { external: { google: world.authGoogle, email: true }, disable_signup: false } });
    if (p === "/auth/v1/user") return route.fulfill({ json: session.user });
    if (p.startsWith("/auth/v1/token")) return route.fulfill({ json: session });
    if (p.startsWith("/auth/v1/signup")) return route.fulfill({ json: { id: UID, email: "x@example.com", identities: [{}] } });
    if (p.startsWith("/auth/v1/")) return route.fulfill({ json: {} });
    if (p === "/rest/v1/profiles") { if (method === "PATCH") return route.fulfill({ status: 204, body: "" }); return restJson(route, [world.profile]); }
    if (p === "/rest/v1/complaints") {
      if (method === "POST") { const id = "99999999-0000-4000-8000-" + String(world.inserted.length).padStart(12, "0"); const b = JSON.parse(req.postData() || "{}"); const row = mkComplaint(id, { ...b, state: "drafted" }); world.inserted.push(row); world.complaints.unshift(row); world.onInsert?.(row); return restJson(route, [{ id }], 201); }
      const id = qparam(req.url(), "id"); const rows = id ? world.complaints.filter((c) => c.id === id) : world.complaints; return restJson(route, rows);
    }
    if (p === "/rest/v1/complaint_steps") { const cid = qparam(req.url(), "complaint_id"); if (method === "POST") return route.fulfill({ status: 201, body: "" }); return restJson(route, (world.steps[cid] ?? []).map((s, i) => ({ id: i + 1, params: {}, ...s }))); }
    if (p === "/rest/v1/filing_jobs") { const cid = qparam(req.url(), "complaint_id"); const j = world.jobs[cid]; return restJson(route, j ? [{ screenshot_path: j }] : []); }
    if (p === "/rest/v1/info_requests") { const cid = qparam(req.url(), "complaint_id"); return restJson(route, world.requests.filter((r) => !cid || r.complaint_id === cid)); }
    if (p === "/rest/v1/conversation_messages") return route.fulfill({ status: 201, body: "" });
    if (p.startsWith("/rest/v1/rpc/")) { const fn = p.split("/").pop(); world.log.push("rpc " + fn); if (fn === "complete_onboarding") { world.profile.onboarded_at = new Date().toISOString(); } world.onRpc?.(fn, req.postData()); return route.fulfill({ status: 200, contentType: "application/json", body: "null" }); }
    if (p === "/functions/v1/converse") { const b = JSON.parse(req.postData() || "{}"); if (world.converseFail) return route.fulfill({ status: world.converseFail, json: { error: "provider_busy" } }); return route.fulfill({ json: world.converse(b.text ?? "voice sample") }); }
    if (p === "/functions/v1/send-otp") return route.fulfill({ json: { ok: true } });
    if (p.startsWith("/storage/v1/object/sign/") && method === "POST") return route.fulfill({ json: { signedURL: p.replace("/storage/v1", "") + "?token=t" } });
    if (p.startsWith("/storage/v1/object/")) return route.fulfill({ body: png, contentType: "image/png" });
    if (p.startsWith("/storage/v1/")) return route.fulfill({ json: [] });
    unhandled.push(method + " " + req.url()); return route.fulfill({ status: 404, json: {} });
  }
  if (u.host === "photon.komoot.io") {
    if (u.pathname === "/reverse") return route.fulfill({ json: { features: [{ geometry: { coordinates: [77.6412, 12.9719] }, properties: { name: "12th Main Road", street: "12th Main Road", district: "Indiranagar", city: "Bengaluru", state: "Karnataka", postcode: "560038", countrycode: world.photonCountry ?? "IN" } }] } });
    return route.fulfill({ json: { features: [{ geometry: { coordinates: [77.6412, 12.9719] }, properties: { name: "Indiranagar Metro Station", district: "Indiranagar", city: "Bengaluru", state: "Karnataka", postcode: "560038" } }] } });
  }
  if (/openstreetmap|tile/.test(u.host)) return route.fulfill({ body: png, contentType: "image/png" });
  if (u.host.includes("fonts") || u.protocol === "data:" || u.protocol === "blob:") return route.fallback();
  unhandled.push(method + " " + req.url()); return route.abort();
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
export async function shot(page, name, full = false) { await sleep(500); const f = `/tmp/audit-ux-out/shots/${name}.png`; await page.screenshot({ path: f, fullPage: full }); return f; }

// Interactive-element audit: sizes, names, roles.
export async function audit(page) {
  return page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"; };
    const sel = 'a[href],button,input,textarea,select,[role=button],[role=link],[role=radio],[role=checkbox],[role=tab],[tabindex]:not([tabindex="-1"])';
    const out = [];
    document.querySelectorAll(sel).forEach((e) => { if (!vis(e)) return; const r = e.getBoundingClientRect();
      const name = e.getAttribute("aria-label") || e.innerText?.trim().slice(0, 40) || e.getAttribute("placeholder") || e.getAttribute("title") || "";
      out.push({ tag: e.tagName.toLowerCase(), role: e.getAttribute("role") || "", name, w: Math.round(r.width), h: Math.round(r.height), tabindex: e.getAttribute("tabindex"), disabled: e.getAttribute("aria-disabled") }); });
    return out;
  });
}
// Tab through the page; record what receives focus and whether a focus indicator is visible.
export async function tabWalk(page, max = 40) {
  const seq = [];
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const info = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
      return { tag: e.tagName.toLowerCase(), role: e.getAttribute("role") || "", name: (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || "").trim().slice(0, 40),
        outline: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 ? `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor}` : "none", boxShadow: s.boxShadow === "none" ? "" : s.boxShadow, y: Math.round(r.top), x: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }; });
    if (!info) { seq.push(null); if (seq.slice(-2).every((x) => x === null)) break; continue; }
    if (seq.length && seq.some((x) => x && x.name === info.name && x.x === info.x && x.y === info.y) && seq.length > 3 && seq[0] && seq[0].name === info.name) { seq.push({ ...info, cycled: true }); break; }
    seq.push(info);
  }
  return seq;
}
export async function launch() { return chromium.launch({ executablePath: undefined }); }
export async function aria(page) { return page.locator("body").ariaSnapshot().catch((e) => "ERR " + e.message); }
