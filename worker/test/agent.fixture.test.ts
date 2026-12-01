import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright";
import { AgentFiler, trustedSite, withAgentFallback } from "../src/portals/agent/filer.ts";
import { geminiModel } from "../src/portals/agent/model.ts";
import type { Citizen, ClaimedComplaint, PortalFiler } from "../src/types.ts";

// The real AI browser agent in Chromium against a made-up portal served locally, with a scripted "model":
// no government site and no AI service is contacted.

let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const URL_ = "https://portal.example.gov.in/new";
const PAGE = `<!doctype html><h1>City grievance portal</h1>
<form id="f" action="/send" method="post">
  <div id="first"><label for="n">Name</label><input id="n" name="name" required>
  <label for="c">Category</label><select id="c" name="cat"><option>Select</option><option>Garbage</option><option>Road</option></select></div>
  <button type="button" onclick="document.getElementById('first').hidden=true; document.getElementById('more').hidden=false">Next</button>
  <div id="more" hidden><label for="d">Description</label><textarea id="d" name="d"></textarea><label for="o">Code sent to your phone</label><input id="o" name="code"></div>
  <button type="submit">ಸಲ್ಲಿಸಿ</button>
  <button type="button">Search</button>
  <button type="button" onclick="document.body.innerHTML='<p>Registered. Complaint number GR-77</p>'; fetch('/send',{method:'POST'})">Submit</button>
</form>`;

const complaint: ClaimedComplaint = {
  id: "c1", user_id: "u1", category: "garbage", summary: "Garbage not collected", description: "Garbage has not been collected.",
  severity: "medium", location_text: "Ward 3", address: "Ward 3, Pune", lat: 18.52, lng: 73.85, portal_id: "pune_pmc", photo_paths: [],
};

type Snap = { page: { url: string; elements: string[]; text: string }; recent_actions: string[]; phase: string; citizen: Record<string, string> };
/** A model that finds elements by the words in their line. */
function scripted(steps: ((s: Snap) => object)[], seen: Snap[] = []) {
  let i = 0;
  return {
    completeJson: async ({ messages }: { messages: { text: string }[] }) => {
      const s = JSON.parse(messages[0]!.text) as Snap;
      seen.push(s);
      return (steps[i++] ?? (() => ({ action: "give_up", reason: "form_unclear" })))(s);
    },
  };
}
const idx = (s: Snap, words: string) => Number(/^\[(\d+)\]/.exec(s.page.elements.find((e) => e.includes(words))!)![1]);
const on = (words: string, action: string, value?: string) => (s: Snap) => ({ action, index: idx(s, words), value });

function portal(posts: string[]) {
  return async (b: Browser) => {
    const context = await b.newContext();
    await context.route("**/*", (route) => {
      const req = route.request();
      if (req.method() !== "GET") posts.push(req.url());
      return route.fulfill({ status: 200, contentType: "text/html; charset=utf-8", body: PAGE });
    });
    return context;
  };
}
const citizen = (log: string[] = []): Citizen => ({
  profile: { full_name: "Priya Sharma", mobile: "9876543210", language: "en" }, answers: {}, practiceOtp: true,
  ask: async (specs) => { log.push(`ask:${specs[0]!.field}`); return { [specs[0]!.field]: "x" }; },
  askOtp: async () => { log.push("otp"); return "12345"; },
  approve: async (r) => { log.push(`approve:${JSON.stringify(r.fields)}`); },
});
const filled = [on('"Name"', "fill", "Priya Sharma"), on('"Category"', "select", "Garbage"), on('"Next"', "click"), on('"Description"', "fill", "Garbage has not been collected.")];
const review = () => ({ action: "review" });

test("rehearsal: no button that could submit is pressed, in any language, and nothing is posted", { timeout: 120_000 }, async () => {
  const posts: string[] = [], log: string[] = [], seen: Snap[] = [], steps: string[] = [];
  const model = scripted([on('"Submit"', "click"), on("ಸಲ್ಲಿಸಿ", "click"), ...filled, review], seen);
  const r = await new AgentFiler(browser, model, { openContext: portal(posts), urlFor: () => URL_ })
    .file(complaint, async (s) => { steps.push(s); }, citizen(log));
  assert.ok(r.ok, `stopped: ${!r.ok && r.reason}`);
  assert.equal(r.submitted, "simulated");
  assert.deepEqual(posts, [], "nothing left the form");
  assert.deepEqual(steps, ["opening_portal", "filling_details"]);
  assert.match(seen[1]!.recent_actions.join(), /refused/);
  assert.match(seen[2]!.recent_actions.at(-1)!, /refused/);
  assert.match(seen[4]!.page.elements.join("\n"), /"Category" selected="Garbage"/);
  assert.deepEqual(log, ['approve:{"Name":"Priya Sharma","Category":"Garbage","Description":"Garbage has not been collected."}', "otp"]);
});

test("live: after approval the submit is recorded before the click, and the portal's number is the ticket", { timeout: 120_000 }, async () => {
  const posts: string[] = [], order: string[] = [], seen: Snap[] = [];
  const model = scripted([...filled, review, on("Code sent", "otp"), (s) => { order.push(s.phase); return on('"Submit"', "click")(s); }, () => ({ action: "done", ticket: "GR-77" })], seen);
  const r = await new AgentFiler(browser, model, { mode: "live", openContext: portal(posts), urlFor: () => URL_ })
    .file(complaint, async (s) => { order.push(`${s}:${posts.length}`); }, citizen());
  assert.ok(r.ok, `stopped: ${!r.ok && r.reason}`);
  assert.deepEqual([r.submitted, r.ticket], ["live", "GR-77"]);
  assert.deepEqual(order.slice(-2), ["submit", "submitting:0"]);
  assert.equal(posts.length, 1);
  assert.match(seen.at(-2)!.page.elements.join("\n"), /Code sent to your phone" \(filled\)/);
  assert.doesNotMatch(JSON.stringify(seen), /12345/, "the OTP never reaches the model");
});

test("live: a complaint number the page does not show is not believed", { timeout: 120_000 }, async () => {
  const model = scripted([...filled, review, on('"Submit"', "click"), () => ({ action: "done", ticket: "GR-99" })]);
  const r = await new AgentFiler(browser, model, { mode: "live", openContext: portal([]), urlFor: () => URL_ }).file(complaint, async () => {}, citizen());
  assert.deepEqual([r.ok, !r.ok && r.reason], [false, "submit_outcome_unknown"]);
});

for (const [what, question, reason] of [
  ["a captcha", { field: "captcha", label: "Type the captcha" }, "portal_captcha"],
  ["a password", { field: "password", label: "Portal password" }, "portal_login_required"],
  ["an ID number", { field: "id", label: "Aadhaar number" }, "portal_login_required"],
] as const) {
  test(`a portal that wants ${what} is handed back to the user, who is not asked for it`, { timeout: 60_000 }, async () => {
    const log: string[] = [];
    const r = await new AgentFiler(browser, scripted([() => ({ action: "ask", question })]), { openContext: portal([]), urlFor: () => URL_ })
      .file(complaint, async () => {}, citizen(log));
    assert.deepEqual([r.ok, !r.ok && r.reason, log], [false, reason, []]);
  });
}

test("an OTP is never asked for as a stored detail", { timeout: 60_000 }, async () => {
  const log: string[] = [], seen: Snap[] = [];
  await new AgentFiler(browser, scripted([() => ({ action: "ask", question: { field: "otp", label: "Enter OTP" } })], seen), { openContext: portal([]), urlFor: () => URL_ })
    .file(complaint, async () => {}, citizen(log));
  assert.deepEqual(log, []);
  assert.match(seen[1]!.recent_actions.join(), /refused/);
});

test("an agent that keeps failing gives up instead of spending more model calls", { timeout: 60_000 }, async () => {
  let calls = 0;
  const model = { completeJson: async () => { calls++; return { action: "click", index: 90 + calls }; } };
  const r = await new AgentFiler(browser, model, { openContext: portal([]), urlFor: () => URL_ }).file(complaint, async () => {}, citizen());
  assert.deepEqual([r.ok, !r.ok && r.reason, calls], [false, "portal_form_unclear", 5]);
});

test("the same step on an unchanged page ends the run after three tries", { timeout: 60_000 }, async () => {
  let calls = 0;
  const model = { completeJson: async ({ messages }: { messages: { text: string }[] }) => { calls++; return on('"Search"', "click")(JSON.parse(messages[0]!.text) as Snap); } };
  const r = await new AgentFiler(browser, model, { openContext: portal([]), urlFor: () => URL_ }).file(complaint, async () => {}, citizen());
  assert.deepEqual([r.ok, !r.ok && r.reason, calls], [false, "portal_form_unclear", 3]);
});

test("a complaint system the portal links to, in a new tab on another address, is followed and filled", { timeout: 60_000 }, async () => {
  const seen: Snap[] = [];
  const openContext = async (b: Browser) => {
    const context = await b.newContext();
    await context.route("**/*", (route) => route.fulfill({ status: 200, contentType: "text/html; charset=utf-8",
      body: route.request().url() === URL_ ? '<a href="https://grievance.city-corp.com/new" target="_blank">Register a grievance</a>' : PAGE }));
    return context;
  };
  await new AgentFiler(browser, scripted([on("Register a grievance", "click"), on('"Name"', "fill", "Priya Sharma")], seen), { openContext, urlFor: () => URL_ })
    .file(complaint, async () => {}, citizen());
  assert.equal(seen[1]!.page.url, "https://grievance.city-corp.com/new");
  assert.match(seen[2]!.recent_actions.at(-1)!, /^fill .*: ok$/);
});

test("no approval before the complaint text is in the form", { timeout: 60_000 }, async () => {
  const log: string[] = [], seen: Snap[] = [];
  const r = await new AgentFiler(browser, scripted([on('"Name"', "fill", "Priya Sharma"), review], seen), { openContext: portal([]), urlFor: () => URL_ })
    .file(complaint, async () => {}, citizen(log));
  assert.deepEqual([r.ok, log], [false, []]);
  assert.match(seen[2]!.recent_actions.at(-1)!, /refused/);
});

test("a busy model is waited for, not given up on", async () => {
  const waits: number[] = [];
  const answers = [new Response('{"error":{"details":[{"retryDelay": "21s"}]}}', { status: 429 }), new Response("", { status: 503 }),
    Response.json({ candidates: [{ content: { parts: [{ text: '{"action":"review"}' }] } }] })];
  const model = geminiModel("k", "m", async () => answers.shift()!, async (ms) => { waits.push(ms); });
  assert.deepEqual(await model.completeJson({ system: "", messages: [], schema: {} }), { action: "review" });
  assert.deepEqual(waits, [21_000, 15_000]);
});

test("personal details are typed only on the portal's site or a government site", () => {
  assert.equal(trustedSite("https://pmc.gov.in/x", "https://login.maharashtra.gov.in/"), true);
  assert.equal(trustedSite("https://www.mybmc.org/a", "https://portal.mybmc.org/b"), true);
  assert.equal(trustedSite("https://www.example.co.in/", "https://evil.co.in/"), false);
  assert.equal(trustedSite("https://pmc.gov.in/", "https://pmc.gov.in.evil.com/"), false);
});

test("iPGRS keeps its script; only what it cannot cover goes to the agent", async () => {
  const run = async (reason: string | null) => {
    const calls: string[] = [];
    const scriptedFiler: PortalFiler = { portalId: "karnataka_ipgrs", file: async () => reason ? { ok: false, reason } : { ok: true, submitted: "simulated", filled: {} } };
    const agent: PortalFiler = { portalId: "*", file: async () => { calls.push("agent"); return { ok: true, submitted: "simulated", filled: {} }; } };
    await withAgentFallback(scriptedFiler, agent).file(complaint, async () => {});
    return calls.length;
  };
  assert.equal(await run("ipgrs_category_not_mapped:garbage"), 1);
  assert.equal(await run("location_outside_bengaluru"), 1);
  assert.equal(await run("ipgrs_step1_rejected"), 0);
  assert.equal(await run(null), 0);
});
