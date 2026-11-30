import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright";
import { ApprovalBoundaryError, englishLabel, guardUntilApproved, IpgrsFiler, normalizeMobile, rehearsalContext, REHEARSAL_REJECTED_OTP } from "../src/portals/ipgrs/filer.ts";
import { pickOfficer } from "../src/portals/ipgrs/form.ts";
import { NoAnswerError, type Citizen, type ClaimedComplaint } from "../src/types.ts";

// Runs the real filer in Chromium against worker/fixtures/ipgrs (offline: all network is blocked).

let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const pothole: ClaimedComplaint = {
  id: "c1", user_id: "u1", category: "pothole", summary: "Large pothole near Domluru flyover",
  description: "Big pothole! Bikes slip.", severity: "high", location_text: "100 Feet Road near Domluru flyover",
  address: "100 Feet Road, Domluru, Bengaluru 560071", lat: 12.9609, lng: 77.6387, portal_id: "karnataka_ipgrs", photo_paths: [],
};

test("without a citizen it fills steps 1 and 2 and submits nothing", { timeout: 120_000 }, async () => {
  const steps: string[] = [];
  const result = await new IpgrsFiler(browser).file(pothole, async (s) => { steps.push(s); });
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.deepEqual(steps, ["opening_portal", "filling_details"]);
  assert.equal(result.filled.taluk, "11"); // Bengaluru East
  assert.equal(result.filled.pincode, "560071");
  assert.match(result.filled.officer!, /^Assistant Executive Engineer-BBMP -112-Domluru/);
  assert.ok(result.filled.description!.split(" ").length >= 25);
  assert.ok(result.screenshot!.byteLength > 10_000);
});

test("a geocoded address with a Plus Code and 'Domlur' spelling still reaches the OTP gate", { timeout: 120_000 }, async () => {
  const result = await new IpgrsFiler(browser).file({
    ...pothole, location_text: "100 Feet Road near Domlur flyover",
    address: "XJ6Q+9FX, Domlur I Stage, Domlur Village, Domlur, Bengaluru, Karnataka 560071, India",
  }, async () => {});
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.equal(result.filled.address, "Domlur I Stage, Domlur Village, Domlur, Bengaluru, Karnataka 560071, India");
});

test("an unmapped category stops before opening the portal", async () => {
  const result = await new IpgrsFiler(browser).file({ ...pothole, category: "garbage" }, async () => {});
  assert.deepEqual(result, { ok: false, reason: "ipgrs_category_not_mapped:garbage" });
});

test("no ward name in the address: the officer comes from the coordinates' ward polygon", { timeout: 120_000 }, async () => {
  const result = await new IpgrsFiler(browser).file(
    { ...pothole, address: "Somewhere in Bengaluru", location_text: "near my house" }, async () => {});
  // The address text has no ward, but lat/lng resolve to one, so the officer is found.
  assert.notEqual(!result.ok && result.reason, "ipgrs_ward_officer_not_found");
});

test("pickOfficer matches whole ward names only, longest first", () => {
  const opts = [
    { value: "1", text: "Assistant Executive Engineer-BBMP -87-HAL Airport-Bengaluru Urban" },
    { value: "2", text: "Assistant Executive Engineer-BBMP -112-Domluru-Bengaluru Urban" },
    { value: "3", text: "Senior Health Inspector-BBMP-112-Domluru-Bengaluru Urban" },
  ];
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "Old Airport Road, HAL Airport area")?.value, "1");
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "near Domluru flyover")?.value, "2");
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "Domlurux layout"), null);
  // geocoders write "Domlur", the portal "Domluru"
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "Domlur I Stage, Domlur, Bengaluru")?.value, "2");
});

test("step 3: asks once for what is missing, fills the details, and submits after approval", { timeout: 120_000 }, async () => {
  const asked: string[][] = [];
  let otpAsked = false;
  const citizen: Citizen = {
    profile: { full_name: "प्रिया शर्मा", mobile: "9876543210", language: "hi" },
    answers: {},
    practiceOtp: true,
    async ask(specs) {
      asked.push(specs.map((s) => s.field));
      assert.deepEqual(specs.find((s) => s.field === "gender")?.options?.map((o) => o.label), ["MALE", "FEMALE", "OTHER"]);
      return { full_name_english: "Priya Sharma", gender: "2", father_spouse_name: "Ravi Sharma" };
    },
    async askOtp() { otpAsked = true; return "12345"; },
    async approve() {},
  };
  const result = await new IpgrsFiler(browser).file(pothole, async () => {}, citizen);
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  // a Devanagari profile name is asked for again in English letters; the mobile is already known
  assert.deepEqual(asked, [["full_name_english", "gender", "father_spouse_name"]]);
  assert.ok(otpAsked);
  assert.deepEqual([result.filled.name, result.filled.mobile, result.filled.gender, result.filled.fatherSpouse],
    ["Priya Sharma", "9876543210", "2", "Ravi Sharma"]);
});

test("step 3: earlier answers are reused, so nothing is asked", { timeout: 120_000 }, async () => {
  const citizen: Citizen = {
    approve: async () => {},
    profile: { full_name: "Priya Sharma", mobile: "9876543210", language: "en" },
    answers: { gender: "2", father_spouse_name: "Ravi Sharma" },
    practiceOtp: false,
    ask: async () => assert.fail("nothing should be asked"),
    askOtp: async () => assert.fail("the practice code is off"),
  };
  const result = await new IpgrsFiler(browser).file(pothole, async () => {}, citizen);
  assert.ok(result.ok);
  assert.equal(result.filled.fatherSpouse, "Ravi Sharma");
});

// Wraps the real browser so a test can see every click (by selector and as a DOM event), every context opened and
// closed, and every request that left the page.
function spyBrowser() {
  const log = { selectorClicks: [] as string[], domClicks: [] as string[], opened: 0, closed: 0, requests: [] as string[] };
  const spy = new Proxy(browser, {
    get(target, prop) {
      if (prop !== "newContext") { const v = Reflect.get(target, prop, target); return typeof v === "function" ? v.bind(target) : v; }
      return async (...a: Parameters<Browser["newContext"]>) => {
        const ctx = await target.newContext(...a);
        log.opened++;
        await ctx.exposeFunction("__spyClick", (id: string) => { log.domClicks.push(id); });
        await ctx.addInitScript(() => {
          document.addEventListener("click", (e) => {
            const t = e.target as Element;
            const hit = t.closest?.("#btnOtpGenerate, #subgrie");
            if (hit) (window as unknown as { __spyClick(id: string): void }).__spyClick(hit.id);
          }, true); // capture phase, before the page's own listeners
        });
        const close = ctx.close.bind(ctx);
        ctx.close = async (...x) => { log.closed++; return close(...x); };
        ctx.on("request", (r) => log.requests.push(`${r.method()} ${r.url()}`));
        const newPage = ctx.newPage.bind(ctx);
        ctx.newPage = async () => {
          const page = await newPage();
          const click = page.click.bind(page);
          page.click = ((sel: string, ...r: never[]) => { log.selectorClicks.push(sel); return click(sel, ...r); }) as typeof page.click;
          return page;
        };
        return ctx;
      };
    },
  }) as Browser;
  return { spy, log };
}

const fullCitizen = (): Citizen => ({
  profile: { full_name: "Priya Sharma", mobile: "+91 98765-43210", language: "en" },
  answers: { gender: "2", father_spouse_name: "Ravi Sharma" },
  practiceOtp: true, ask: async () => assert.fail("nothing to ask"), askOtp: async () => "12345", approve: async () => {},
});

const GUARDED = ["#btnOtpGenerate", "#subgrie"];
const SUBMIT_URLS = /otp|submit|save|register/i;

test("approval boundary: until the user allows it, Send OTP and Submit are never clicked and nothing is posted", { timeout: 120_000 }, async () => {
  const { spy, log } = spyBrowser();
  let review: Parameters<Citizen["approve"]>[0] | undefined;
  const declines: Citizen = { ...fullCitizen(), approve: async (r) => { review = r; throw new NoAnswerError("cancelled"); } };
  await assert.rejects(new IpgrsFiler(spy).file(pothole, async () => {}, declines), NoAnswerError);
  assert.ok(log.selectorClicks.length > 3, "the spy saw the form being filled");
  for (const guarded of GUARDED) assert.ok(!log.selectorClicks.some((c) => c.includes(guarded.slice(1))), `clicked ${guarded}`);
  assert.deepEqual(log.domClicks, [], "no click event reached Send OTP or Submit");
  assert.deepEqual(log.requests.filter((r) => SUBMIT_URLS.test(r)), [], "no request to an OTP or submit endpoint");
  assert.equal(log.opened, log.closed, "context closed");
  // what the user was shown
  assert.equal(review!.mode, "rehearsal");
  assert.ok(review!.screenshot.byteLength > 10_000);
  assert.deepEqual([review!.fields.name, review!.fields.mobile, review!.fields.district && review!.fields.taluk && "chosen"], ["Priya Sharma", "9876543210", "chosen"]);
  for (const key of ["gender", "fatherSpouse", "description", "address", "pincode", "department", "category", "officer"]) assert.ok(review!.fields[key], key);
});

test("rehearsal: after approval it sends the OTP, verifies it, marks the submit and then submits; no ticket", { timeout: 120_000 }, async () => {
  const { spy, log } = spyBrowser();
  const events: string[] = [];
  const citizen: Citizen = { ...fullCitizen(), approve: async () => { events.push("approve"); }, askOtp: async () => { events.push("otp"); return "54321"; } };
  const result = await new IpgrsFiler(spy).file(pothole, async (code) => { events.push(code); }, citizen);
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.equal(result.submitted, "simulated");
  assert.equal(result.ticket, undefined, "a rehearsal never invents a grievance number");
  assert.ok(result.screenshot);
  assert.deepEqual(events, ["opening_portal", "filling_details", "approve", "otp", "submitting"]);
  const sent = log.requests.filter((r) => SUBMIT_URLS.test(r)).map((r) => r.split("/").pop());
  assert.deepEqual(sent, ["OTPGenerationForQRcode", "ValidateotpQRCode", "SaveRegistration", "SaveGrevience"]);
});

test("a wrong code is asked for again; three wrong codes give up before submitting", { timeout: 120_000 }, async () => {
  const once = [REHEARSAL_REJECTED_OTP, "54321"];
  const reasons: string[] = [];
  const retried = await new IpgrsFiler(browser).file(pothole, async () => {},
    { ...fullCitizen(), askOtp: async (spec) => { reasons.push(spec.reason); return once.shift()!; } });
  assert.ok(retried.ok, `stopped: ${!retried.ok && retried.reason}`);
  assert.match(reasons[1]!, /not accepted/);

  const steps: string[] = [];
  await assert.rejects(new IpgrsFiler(browser).file(pothole, async (c) => { steps.push(c); },
    { ...fullCitizen(), askOtp: async () => REHEARSAL_REJECTED_OTP }), (e) => e instanceof NoAnswerError && e.why === "rejected");
  assert.ok(!steps.includes("submitting"));
});

test("an anonymous complaint is marked so on the form, and can be submitted", { timeout: 120_000 }, async () => {
  let shown: Record<string, string> = {};
  const result = await new IpgrsFiler(browser).file({ ...pothole, anonymous_requested: true }, async () => {},
    { ...fullCitizen(), approve: async (r) => { shown = r.fields; } });
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.equal(result.submitted, "simulated");
  assert.equal(shown.anonymous, "yes");
  assert.equal(shown.name, "Priya Sharma"); // the portal asks for it even then
});

// The live code path, against stand-ins: the recording plus a portal that answers the save in one of these ways.
const liveAgainst = (url: string, reply: { status?: number; body: unknown }) => new IpgrsFiler(browser, {
  mode: "live",
  openContext: async (b) => {
    const context = await rehearsalContext(b);
    await context.route(url, (route) => route.fulfill({ status: reply.status ?? 200, contentType: "application/json", body: JSON.stringify(reply.body) }));
    return context;
  },
});
const save = "**/Citizens/SaveGrevience";

test("live path (against stand-ins): the portal's number becomes the ticket, and a real OTP is asked for", { timeout: 120_000 }, async () => {
  const fields: string[] = [];
  const result = await liveAgainst(save, { body: { GrievanceId: "GR-2026-77", Token: 3 } })
    .file(pothole, async () => {}, { ...fullCitizen(), practiceOtp: false, askOtp: async (s) => { fields.push(s.field); return "54321"; } });
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.deepEqual([result.submitted, result.ticket, fields], ["live", "GR-2026-77", ["otp"]]);
});

for (const [what, url, reply, reason] of [
  ["refuses the grievance", save, { body: { success: false, reason: "stale_form", message: "Reload" } }, "portal_refused"],
  ["refuses the registration", "**/Registration/SaveRegistration", { body: 0 }, "portal_refused"],
  ["will not send an OTP", "**/Registration/OTPGenerationForQRcode", { body: 404 }, "portal_refused"],
  ["fails while saving", save, { status: 500, body: "error" }, "submit_outcome_unknown"],
  ["answers the save with nothing", save, { body: "" }, "submit_outcome_unknown"],
] as const) {
  test(`live path: when the portal ${what}, the job stops with ${reason}`, { timeout: 120_000 }, async () => {
    const result = await liveAgainst(url, reply).file(pothole, async () => {}, { ...fullCitizen(), practiceOtp: false });
    assert.deepEqual([result.ok, !result.ok && result.reason], [false, reason]);
  });
}

test("approval boundary: the guarded page refuses a click on Send OTP or Submit until approved", { timeout: 60_000 }, async () => {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.setContent('<button id="btnOtpGenerate">send</button><button id="subgrie">submit</button>');
    let approved = false;
    guardUntilApproved(page, () => approved);
    for (const sel of [...GUARDED, "button#subgrie"]) {
      await assert.rejects(page.click(sel), (e) => e instanceof ApprovalBoundaryError && /refused to click/.test((e as Error).message), sel);
      await assert.rejects(page.dispatchEvent(sel, "click"), ApprovalBoundaryError, sel);
    }
    approved = true;
    await page.click("#subgrie");
  } finally { await ctx.close(); }
});

test("a point outside the Bengaluru wards (Hosur, swapped lat/lng, NaN) is not filed; no browser is opened", async () => {
  const { spy, log } = spyBrowser();
  for (const [lat, lng, reason] of [
    [12.7409, 77.8253, "location_outside_bengaluru"], // Hosur
    [12.7209, 77.2816, "location_outside_bengaluru"], // Ramanagara
    [12.7107, 77.6963, "location_outside_bengaluru"], // Anekal
    [77.6387, 12.9609, "location_outside_bengaluru"], // lat/lng swapped
    [NaN, 77.6, "location_missing"], [12.9, Infinity, "location_missing"], [null, 77.6, "location_missing"],
  ] as [number, number, string][]) {
    const r = await new IpgrsFiler(spy).file({ ...pothole, lat, lng }, async () => {});
    assert.deepEqual(r, { ok: false, reason }, `${lat},${lng}`);
  }
  assert.equal(log.opened, 0);
});

test("Bengaluru centre routes: MG Road gets a ward officer", { timeout: 120_000 }, async () => {
  const r = await new IpgrsFiler(browser).file({ ...pothole, address: "MG Road, Bengaluru", location_text: "MG Road", lat: 12.9756, lng: 77.6068 }, async () => {});
  assert.ok(r.ok, `stopped: ${!r.ok && r.reason}`);
});

test("an abort closes the browser context and rejects, so nothing keeps running", { timeout: 60_000 }, async () => {
  const { spy, log } = spyBrowser();
  const stop = new AbortController();
  const run = new IpgrsFiler(spy).file(pothole, async (code) => { if (code === "filling_details") stop.abort(new Error("stop")); }, undefined, stop.signal);
  await assert.rejects(run);
  assert.equal(log.opened, 1);
  assert.equal(log.closed >= 1, true);
  // an already-aborted signal opens nothing
  const before = log.opened;
  await assert.rejects(new IpgrsFiler(spy).file(pothole, async () => {}, undefined, AbortSignal.abort(new Error("late"))));
  assert.equal(log.opened, before);
});

test("the context is closed when the dry run throws, and when setup fails", { timeout: 60_000 }, async () => {
  const { spy, log } = spyBrowser();
  await assert.rejects(new IpgrsFiler(spy).file(pothole, async () => { throw new Error("progress failed"); }), /progress failed/);
  assert.equal(log.opened, log.closed);
  // setup failure: a browser whose context cannot be configured must not leak it
  let closed = 0;
  const broken = { newContext: async () => ({ route: async () => { throw new Error("setup"); }, close: async () => { closed++; } }) } as unknown as Browser;
  await assert.rejects(new IpgrsFiler(broken).file(pothole, async () => {}), /setup/);
  assert.equal(closed, 1);
});

test("a browser factory is used, so a crashed Chromium can be replaced", { timeout: 120_000 }, async () => {
  let asked = 0;
  const r = await new IpgrsFiler(async () => { asked++; return browser; }).file(pothole, async () => {});
  assert.ok(r.ok);
  assert.equal(asked, 1);
});

test("a bilingual portal label is shown in English; other text is left alone", () => {
  assert.equal(englishLabel("ಬೆಂಗಳೂರು - ಪೂರ್ವ/Bengaluru East"), "Bengaluru East");
  assert.equal(englishLabel("ರಸ್ತೆ ನಿರ್ವಹಣೆ ಮಾಡಿಲ್ಲ -4 / Road broken / not maintained"), "Road broken / not maintained");
  assert.equal(englishLabel("ಪುರುಷ/MALE"), "MALE");
  assert.equal(englishLabel(" Urban Development / BBMP "), "Urban Development / BBMP");
});

test("mobile numbers are normalised; the profile's +91 form is accepted without asking", async () => {
  assert.equal(normalizeMobile("+91 98765-43210"), "9876543210");
  assert.equal(normalizeMobile("09876543210"), "9876543210");
  assert.equal(normalizeMobile("919876543210"), "9876543210");
  assert.equal(normalizeMobile("12345"), "12345");
  assert.equal(normalizeMobile(null), "");
});

test("pickOfficer reads ward names that contain hyphens", () => {
  const opts = [{ value: "9", text: "Assistant Executive Engineer-BBMP -45-Kempe-Gowda-Bengaluru Urban" }];
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "near Kempe Gowda circle")?.value, "9");
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "elsewhere", { no: 45 })?.value, "9");
  assert.equal(pickOfficer(opts, "Assistant Executive Engineer", "elsewhere", { no: 46 }), null);
});
