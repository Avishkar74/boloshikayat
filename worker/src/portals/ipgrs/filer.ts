import { formatIpgrsAddress, formatIpgrsDescription, type InfoRequestSpec, type StepCode, wardAt } from "@bolo/shared";
import type { Browser, BrowserContext, Page } from "playwright";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PermanentError, type Citizen, type ClaimedComplaint, type DryRunResult, type PortalFiler } from "../../types.ts";
import {
  BENGALURU_URBAN_DISTRICT, IPGRS_CLASSIFICATION, IPGRS_PATTERNS as P, IPGRS_SELECTORS as S, IPGRS_URL, nearestTaluk, pickOfficer,
  type Option,
} from "./form.ts";

// Dry run on Karnataka iPGRS against the recorded fixtures (TRD decision 2: never the live site).
// Every request to the portal is answered from worker/fixtures/ipgrs/flow.har and anything else is
// blocked, so nothing leaves this machine. Step 3 (citizen details) is filled with what we know and what
// the citizen tells us when asked; Send OTP and Submit are never clicked.

const HAR = fileURLToPath(new URL("../../../fixtures/ipgrs/flow.har", import.meta.url));
const PORTAL_HOST = /ipgrs\.karnataka\.gov\.in/;

// A dry run never presses these. Enforced three ways: the filer's code does not click them, the page object
// throws if asked to (guardDryRun), and the page itself swallows any click that lands on them.
const FORBIDDEN_SELECTORS: string[] = [S.sendOtp, S.submit];
const FORBIDDEN_IDS = FORBIDDEN_SELECTORS.map((s) => s.replace(/^#/, ""));
export class DryRunBoundaryError extends PermanentError {
  constructor(selector: string) { super(`dry_run_boundary: refused to click ${selector}`); }
}

export function guardDryRun(page: Page) {
  const refuse = (selector: unknown) => {
    if (typeof selector === "string" && FORBIDDEN_IDS.some((id) => selector.includes(id))) throw new DryRunBoundaryError(selector);
  };
  for (const method of ["click", "dblclick", "tap", "dispatchEvent"] as const) {
    const original = page[method].bind(page) as (...a: unknown[]) => Promise<void>;
    (page as unknown as Record<string, unknown>)[method] = (selector: unknown, ...rest: unknown[]) => {
      try { refuse(selector); } catch (e) { return Promise.reject(e); }
      return original(selector, ...rest);
    };
  }
}

async function offlineContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: "en-IN", viewport: { width: 1280, height: 1400 } });
  try {
    await configureOffline(context);
  } catch (e) {
    await context.close().catch(() => {}); // do not leak the context when setup fails
    throw e;
  }
  return context;
}

async function configureOffline(context: BrowserContext): Promise<void> {
  await context.addInitScript((ids: string[]) => {
    document.addEventListener("click", (e) => {
      const t = e.target as Element | null;
      if (t && ids.some((id) => t.closest?.(`#${id}`))) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }, FORBIDDEN_IDS);
  await context.route("**/*", (route) => route.abort()); // nothing goes to the network
  await context.routeFromHAR(HAR, { url: PORTAL_HOST, notFound: "abort" });
  // The step-1 summary call is a POST keyed on the description, so it never matches the HAR exactly;
  // answer it with the recorded response minus the portal's own classification suggestion. The page
  // applies that suggestion on its own (it sent a Bengaluru pothole to BDA), and we choose the
  // department ourselves (PRD "Department choice").
  const har = JSON.parse(await readFile(HAR, "utf8"));
  const summary = har.log.entries.find((e: { request: { url: string } }) => e.request.url.endsWith("/GrievanceFiling/Summary"));
  if (summary) {
    const body = JSON.stringify({ ...JSON.parse(summary.response.content.text), recommendation: null });
    await context.route("**/GrievanceFiling/Summary", (route) => route.fulfill({ status: 200, contentType: "application/json", body }));
  }
}

async function selectWhenLoaded(page: Page, sel: string, value: string) {
  await page.waitForFunction(([s, v]) => [...(document.querySelector(s) as HTMLSelectElement).options].some((o) => o.value === v),
    [sel, value] as const, { timeout: 15_000 });
  await page.selectOption(sel, value);
  await page.waitForLoadState("networkidle").catch(() => {});
}

const currentStep = (page: Page) => page.$eval(S.currentStep, (b) => b.textContent!.replace(/\D/g, "").charAt(0)).catch(() => "");
/** The 10 digit mobile number from what people type: "+91 98765-43210", "09876543210". Anything else is returned as is. */
export function normalizeMobile(v: string | null | undefined): string {
  const digits = (v ?? "").replace(/[\s().-]/g, "");
  const m = /^(?:\+?91|0)?([0-9]{10})$/.exec(digits);
  return m ? m[1]! : (v ?? "").trim();
}
const pincodeOf = (text: string) => text.match(/\b(5[0-9]{5})\b/)?.[1] ?? "";

export class IpgrsFiler implements PortalFiler {
  readonly portalId = "karnataka_ipgrs";
  private readonly browser: Browser | (() => Promise<Browser>);

  /** A function lets the caller hand out a fresh browser after Chromium crashed. */
  constructor(browser: Browser | (() => Promise<Browser>)) {
    this.browser = browser;
  }

  async dryRun(c: ClaimedComplaint, progress: (code: StepCode) => Promise<void>, citizen?: Citizen, signal?: AbortSignal): Promise<DryRunResult> {
    const path = IPGRS_CLASSIFICATION[c.category];
    if (!path) return { ok: false, reason: `ipgrs_category_not_mapped:${c.category}` };
    if (typeof c.lat !== "number" || typeof c.lng !== "number" || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) return { ok: false, reason: "location_missing" };
    const { lat, lng } = c as { lat: number; lng: number };
    // The ward polygons are the routing authority: a point outside them (Hosur, Anekal, a swapped lat/lng)
    // must not be filed with a Bengaluru taluk and officer.
    const polygonWard = wardAt(lat, lng);
    if (!polygonWard) return { ok: false, reason: "location_outside_bengaluru" };
    signal?.throwIfAborted();

    const browser = typeof this.browser === "function" ? await this.browser() : this.browser;
    let context: BrowserContext | undefined;
    // On abort (job timeout, shutdown) close the browser context at once, which also unblocks every pending
    // Playwright call, so nothing keeps running in Chromium after the runner gave up on this job.
    const onAbort = () => { void context?.close().catch(() => {}); };
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      context = await offlineContext(browser);
      if (signal?.aborted) throw signal.reason;
      const page = await context.newPage();
      guardDryRun(page);
      await progress("opening_portal");
      await page.goto(IPGRS_URL, { waitUntil: "networkidle", timeout: 60_000 });
      if ((await page.inputValue(S.languageToggle).catch(() => "")) === "English") await page.click(S.languageToggle);

      await progress("filling_details");
      const description = formatIpgrsDescription({ ...c, locationText: c.location_text ?? "" });
      const address = formatIpgrsAddress(c.address ?? "") || formatIpgrsAddress(c.location_text ?? "") || "Bengaluru";
      const filled: Record<string, string> = { description, address };
      await page.fill(S.description, description);
      await selectWhenLoaded(page, S.district, BENGALURU_URBAN_DISTRICT);
      filled.taluk = nearestTaluk(lat, lng);
      await selectWhenLoaded(page, S.taluk, filled.taluk);
      filled.pincode = pincodeOf(`${c.address ?? ""} ${c.location_text ?? ""}`);
      if (filled.pincode) await page.fill(S.pincode, filled.pincode);
      await page.fill(S.address, address);
      await page.click(S.next);
      await page.waitForLoadState("networkidle").catch(() => {});
      if ((await currentStep(page)) !== "2") return { ok: false, reason: "ipgrs_step1_rejected", screenshot: await page.screenshot({ fullPage: true }) };

      await selectWhenLoaded(page, S.department, path.department);
      await selectWhenLoaded(page, S.lineDepartment, path.lineDepartment);
      await selectWhenLoaded(page, S.service, path.service);
      await selectWhenLoaded(page, S.grievance, path.grievance);
      await selectWhenLoaded(page, S.grievanceCategory, path.grievanceCategory);
      // The officer list reloads after the level-3 change: wait until it has real options.
      await page.waitForFunction((s) => [...(document.querySelector(s) as HTMLSelectElement | null)?.options ?? []].some((o) => o.value), S.officer, { timeout: 15_000 });
      const officers: Option[] = await page.$$eval(`${S.officer} option`, (os) =>
        os.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent!.trim() })));
      const officer = pickOfficer(officers, path.officerRole, `${c.address ?? ""} ${c.location_text ?? ""}`,
        { no: polygonWard.no, name: c.ward ?? polygonWard.name });
      if (!officer) return { ok: false, reason: "ipgrs_ward_officer_not_found", screenshot: await page.screenshot({ fullPage: true }) };
      await page.selectOption(S.officer, officer.value);
      filled.officer = officer.text;
      Object.assign(filled, { department: path.department, lineDepartment: path.lineDepartment, grievance: path.grievanceCategory });

      await page.click(S.next);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForFunction(([cur, mob]) => {
        const step = document.querySelector(cur!)?.textContent?.replace(/\D/g, "").charAt(0);
        const m = document.querySelector(mob!) as HTMLElement | null;
        return step !== "2" && (step !== "3" || !!m?.offsetParent); // moved on, and step 3 shows the mobile field
      }, [S.currentStep, S.mobile] as const, { timeout: 5_000 }).catch(() => {});
      if ((await currentStep(page)) !== "3" || !(await page.isVisible(S.mobile))) {
        return { ok: false, reason: "ipgrs_step2_rejected", screenshot: await page.screenshot({ fullPage: true }) };
      }
      if (citizen) await fillCitizen(page, c, citizen, filled);
      // STOP: the next actions would be Send OTP and Submit, which a dry run never takes.
      return { ok: true, screenshot: await page.screenshot({ fullPage: true }), filled };
    } finally {
      signal?.removeEventListener("abort", onAbort);
      await context?.close().catch(() => {}); // a failing close must not hide the real error
    }
  }
}

const matches = (pattern: string, value: string | null | undefined): value is string => !!value && new RegExp(pattern).test(value.trim());

/** Step 3: anonymous, or the complainant's details. Asks the citizen once for everything missing. */
async function fillCitizen(page: Page, c: ClaimedComplaint, citizen: Citizen, filled: Record<string, string>) {
  if (c.anonymous_requested) {
    await page.check(S.anonymousYes);
    filled.anonymous = "yes";
    return;
  }
  const known = { ...citizen.answers };
  const profileName = citizen.profile.full_name?.trim() ?? "";
  const name = [known.full_name_english, profileName].find((v) => matches(P.name, v));
  const mobile = [citizen.profile.mobile, known.mobile].map(normalizeMobile).find((v) => matches(P.mobile, v));
  const genders = await page.$$eval(`${S.gender} option`, (os) =>
    os.map((o) => ({ value: (o as HTMLOptionElement).value, label: o.textContent!.split("/").pop()!.trim() })).filter((o) => o.value));
  const gender = genders.find((g) => g.value === known.gender)?.value;
  // A later answer wins over the optional detail from onboarding.
  const fatherSpouse = [known.father_spouse_name, citizen.profile.father_name?.trim()].find((v) => matches(P.fatherSpouse, v));

  const ask: InfoRequestSpec[] = [];
  if (!name) ask.push(profileName
    ? { field: "full_name_english", kind: "text", label: "Your name in English letters", pattern: P.name,
        reason: "The portal accepts the complainant's name only in English letters (A to Z), at most 50 characters." }
    : { field: "full_name", kind: "text", label: "Your full name", pattern: P.name,
        reason: "The portal files every complaint in the complainant's real name." });
  if (!mobile) ask.push({ field: "mobile", kind: "text", label: "Your mobile number", pattern: P.mobile,
    reason: "The portal sends the grievance number and an OTP to this mobile number." });
  if (!gender) ask.push({ field: "gender", kind: "choice", label: "Gender", options: genders,
    reason: "The portal requires the complainant's gender." });
  if (!fatherSpouse) ask.push({ field: "father_spouse_name", kind: "text", label: "Father's or spouse's name", pattern: P.fatherSpouse,
    reason: "The portal requires the name of the complainant's father or spouse. We do not keep it in your profile." });

  const got = ask.length ? await citizen.ask(ask) : {};
  const value = (field: string, fallback?: string) => (got[field] ?? fallback ?? "").trim();
  filled.name = value(profileName && !name ? "full_name_english" : "full_name", name);
  filled.mobile = normalizeMobile(value("mobile", mobile));
  filled.gender = value("gender", gender);
  filled.fatherSpouse = value("father_spouse_name", fatherSpouse);

  // The portal's inputs are read-only until focused (an anti-autofill guard), so click like a person first.
  const type = async (sel: string, text: string) => { await page.click(sel); await page.fill(sel, text); };
  await type(S.mobile, filled.mobile);
  await type(S.name, filled.name);
  await page.selectOption(S.gender, filled.gender, { force: true }); // select2 keeps the real select visually hidden
  await type(S.fatherSpouse, filled.fatherSpouse);

  // A dry run never presses Send OTP, so no SMS exists; a practice OTP exercises the path end to end
  // (notification, OTP screen, the broadcast to this worker) and is then dropped unused.
  if (citizen.practiceOtp) {
    await citizen.askOtp({ field: "otp_practice", kind: "otp", label: "Practice OTP",
      reason: "Practice run: the portal sent no SMS. Type any 5 digits to test the OTP step. Nothing is submitted." });
    filled.otp = "practice code received, not used";
  }
}

