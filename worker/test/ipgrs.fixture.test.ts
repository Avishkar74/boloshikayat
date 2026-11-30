import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser } from "playwright";
import { IpgrsFiler } from "../src/portals/ipgrs/filer.ts";
import { pickOfficer } from "../src/portals/ipgrs/form.ts";
import type { Citizen, ClaimedComplaint } from "../src/types.ts";

// Runs the real filer in Chromium against worker/fixtures/ipgrs (offline: all network is blocked).

let browser: Browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

const pothole: ClaimedComplaint = {
  id: "c1", user_id: "u1", category: "pothole", summary: "Large pothole near Domluru flyover",
  description: "Big pothole! Bikes slip.", severity: "high", location_text: "100 Feet Road near Domluru flyover",
  address: "100 Feet Road, Domluru, Bengaluru 560071", lat: 12.9609, lng: 77.6387, portal_id: "karnataka_ipgrs", photo_paths: [],
};

test("dry run fills steps 1 and 2 and stops at the OTP gate", { timeout: 120_000 }, async () => {
  const steps: string[] = [];
  const result = await new IpgrsFiler(browser).dryRun(pothole, async (s) => { steps.push(s); });
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.deepEqual(steps, ["opening_portal", "filling_details"]);
  assert.equal(result.filled.taluk, "11"); // Bengaluru East
  assert.equal(result.filled.pincode, "560071");
  assert.match(result.filled.officer!, /^Assistant Executive Engineer-BBMP -112-Domluru/);
  assert.ok(result.filled.description!.split(" ").length >= 25);
  assert.ok(result.screenshot.byteLength > 10_000);
});

test("a geocoded address with a Plus Code and 'Domlur' spelling still reaches the OTP gate", { timeout: 120_000 }, async () => {
  const result = await new IpgrsFiler(browser).dryRun({
    ...pothole, location_text: "100 Feet Road near Domlur flyover",
    address: "XJ6Q+9FX, Domlur I Stage, Domlur Village, Domlur, Bengaluru, Karnataka 560071, India",
  }, async () => {});
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  assert.equal(result.filled.address, "Domlur I Stage, Domlur Village, Domlur, Bengaluru, Karnataka 560071, India");
});

test("an unmapped category stops before opening the portal", async () => {
  const result = await new IpgrsFiler(browser).dryRun({ ...pothole, category: "garbage" }, async () => {});
  assert.deepEqual(result, { ok: false, reason: "ipgrs_category_not_mapped:garbage" });
});

test("no ward name in the address: the officer comes from the coordinates' ward polygon", { timeout: 120_000 }, async () => {
  const result = await new IpgrsFiler(browser).dryRun(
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

test("step 3: asks once for what is missing, fills the details, takes a practice OTP, never submits", { timeout: 120_000 }, async () => {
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
  };
  const result = await new IpgrsFiler(browser).dryRun(pothole, async () => {}, citizen);
  assert.ok(result.ok, `stopped: ${!result.ok && result.reason}`);
  // a Devanagari profile name is asked for again in English letters; the mobile is already known
  assert.deepEqual(asked, [["full_name_english", "gender", "father_spouse_name"]]);
  assert.ok(otpAsked);
  assert.deepEqual([result.filled.name, result.filled.mobile, result.filled.gender, result.filled.fatherSpouse],
    ["Priya Sharma", "9876543210", "2", "Ravi Sharma"]);
});

test("step 3: earlier answers are reused, so nothing is asked", { timeout: 120_000 }, async () => {
  const citizen: Citizen = {
    profile: { full_name: "Priya Sharma", mobile: "9876543210", language: "en" },
    answers: { gender: "2", father_spouse_name: "Ravi Sharma" },
    practiceOtp: false,
    ask: async () => assert.fail("nothing should be asked"),
    askOtp: async () => assert.fail("no OTP in this run"),
  };
  const result = await new IpgrsFiler(browser).dryRun(pothole, async () => {}, citizen);
  assert.ok(result.ok);
  assert.equal(result.filled.fatherSpouse, "Ravi Sharma");
});
