import { formatIpgrsAddress, formatIpgrsDescription, type InfoRequestSpec, type StepCode, type SubmitMode, wardAt } from "@bolo/shared";
import type { Browser, BrowserContext, Page, Response } from "playwright";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { NoAnswerError, PermanentError, type Citizen, type ClaimedComplaint, type FilingResult, type PortalFiler } from "../../types.ts";
import {
  BENGALURU_URBAN_DISTRICT, IPGRS_CLASSIFICATION, IPGRS_PATTERNS as P, IPGRS_SELECTORS as S, IPGRS_URL, nearestTaluk, pickOfficer,
  type Option,
} from "./form.ts";

// Files on Karnataka iPGRS (TRD decision 33): fill the form, show the user what was filled, and only after they
// approve send the OTP, verify it and press Submit.
//   rehearsal (default): every request is answered from worker/fixtures/ipgrs/flow.har and the stand-ins below;
//                        everything else is blocked, so nothing leaves this machine and no grievance exists.
//   live:                the real portal. A real government complaint is filed.

const HAR = fileURLToPath(new URL("../../../fixtures/ipgrs/flow.har", import.meta.url));
const PORTAL_HOST = /ipgrs\.karnataka\.gov\.in/;
const PAGE = { locale: "en-IN", viewport: { width: 1280, height: 1400 } };
export const REHEARSAL_REJECTED_OTP = "00000";
const REHEARSAL_OTP = "12345"; // used when the practice code is switched off
const OTP_TRIES = 3;
const REPLY_MS = 60_000;

// Until the user approves, these are never pressed. Enforced three ways: the filer's code does not click them
// first, the page object throws if asked to (guardUntilApproved), and the page itself swallows the click.
const GUARDED_IDS = [S.sendOtp, S.submit].map((s) => s.replace(/^#/, ""));
export class ApprovalBoundaryError extends PermanentError {
  constructor(selector: string) { super(`approval_boundary: refused to click ${selector}`); }
}

export function guardUntilApproved(page: Page, approved: () => boolean = () => false) {
  const refuse = (selector: unknown) => {
    if (!approved() && typeof selector === "string" && GUARDED_IDS.some((id) => selector.includes(id))) throw new ApprovalBoundaryError(selector);
  };
  for (const method of ["click", "dblclick", "tap", "dispatchEvent"] as const) {
    const original = page[method].bind(page) as (...a: unknown[]) => Promise<void>;
    (page as unknown as Record<string, unknown>)[method] = (selector: unknown, ...rest: unknown[]) => {
      try { refuse(selector); } catch (e) { return Promise.reject(e); }
      return original(selector, ...rest);
    };
  }
}

async function swallowUntilApproved(context: BrowserContext) {
  await context.addInitScript((ids: string[]) => {
    document.addEventListener("click", (e) => {
      if ((window as { boloApproved?: boolean }).boloApproved) return;
      const t = e.target as Element | null;
      if (t && ids.some((id) => t.closest?.(`#${id}`))) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }, GUARDED_IDS);
}

/** A browser context that only ever sees the recording: nothing it does reaches the portal. */
export async function rehearsalContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext(PAGE);
  try {
    await context.route("**/*", (route) => route.abort()); // nothing goes to the network
    await context.routeFromHAR(HAR, { url: PORTAL_HOST, notFound: "abort" });
    const answer = (url: string, body: (posted: string) => unknown) => context.route(url, (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body(route.request().postData() ?? "")) }));
    // The step-1 summary call is a POST keyed on the description, so it never matches the HAR exactly;
    // answer it with the recorded response minus the portal's own classification suggestion.
    const har = JSON.parse(await readFile(HAR, "utf8"));
    const summary = har.log.entries.find((e: { request: { url: string } }) => e.request.url.endsWith("/GrievanceFiling/Summary"));
    if (summary) await answer("**/GrievanceFiling/Summary", () => ({ ...JSON.parse(summary.response.content.text), recommendation: null }));
    // The recording stops before the OTP, so what follows approval is answered here, in the shapes the
    // portal's own scripts expect.
    await answer("**/Registration/OTPGenerationForQRcode", () => "sent");
    await answer("**/Registration/ValidateotpQRCode", (posted) =>
      JSON.stringify({ result: new URLSearchParams(posted).get("Verification") !== REHEARSAL_REJECTED_OTP, isavai: false }));
    await answer("**/Citizens/GetPendingFeedback", () => ({ success: true, items: [] }));
    await answer("**/Registration/SaveRegistration", () => 1);
    await answer("**/Citizens/SaveGrevience", () => ({ GrievanceId: "REHEARSAL" }));
    return context;
  } catch (e) {
    await context.close().catch(() => {}); // do not leak the context when setup fails
    throw e;
  }
}

async function liveContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext(PAGE);
  // The page applies the portal's department suggestion on its own (it sent a pothole to BDA); we choose the
  // department ourselves (PRD "Department choice").
  await context.route("**/GrievanceFiling/Summary", async (route) => {
    try {
      const response = await route.fetch();
      const json = await response.json().catch(() => null);
      await route.fulfill(json ? { response, json: { ...json, recommendation: null } } : { response });
    } catch { await route.abort().catch(() => {}); }
  });
  return context;
}

async function selectWhenLoaded(page: Page, sel: string, value: string) {
  await page.waitForFunction(([s, v]) => [...(document.querySelector(s) as HTMLSelectElement).options].some((o) => o.value === v),
    [sel, value] as const, { timeout: 15_000 });
  await page.selectOption(sel, value);
  await page.waitForLoadState("networkidle").catch(() => {});
}

const currentStep = (page: Page) => page.$eval(S.currentStep, (b) => b.textContent!.replace(/\D/g, "").charAt(0)).catch(() => "");
/** The portal labels many options "ಕನ್ನಡ / English"; the user is shown the English half. */
export const englishLabel = (text: string) => text.replace(/^.*[\u0C80-\u0CFF][^/]*\/\s*/, "").trim();
const selectedText = async (page: Page, sel: string) =>
  englishLabel(await page.$eval(sel, (s) => (s as HTMLSelectElement).selectedOptions[0]?.textContent ?? "").catch(() => ""));
/** A picture of the page with the OTP box emptied first: a code is never stored, not even in a screenshot. */
async function picture(page: Page): Promise<Uint8Array | undefined> {
  await page.evaluate((s) => { const box = document.querySelector<HTMLInputElement>(s); if (box) box.value = ""; }, S.otp).catch(() => {});
  return page.screenshot({ fullPage: true }).catch(() => undefined);
}

/** The portal's reply: parsed (some replies are JSON inside a JSON string), undefined for an error status. */
async function bodyOf(res: Response): Promise<unknown> {
  if (!res.ok()) return undefined;
  let body: unknown = await res.text().catch(() => undefined);
  for (let i = 0; i < 2 && typeof body === "string"; i++) {
    try { body = JSON.parse(body); } catch { break; }
  }
  return body;
}

async function replyTo(page: Page, endpoint: string, act: () => Promise<unknown>): Promise<unknown> {
  const [res] = await Promise.all([page.waitForResponse((r) => r.url().includes(endpoint), { timeout: REPLY_MS }), act()]);
  return bodyOf(res);
}

/** The 10 digit mobile number from what people type: "+91 98765-43210", "09876543210". Anything else is returned as is. */
export function normalizeMobile(v: string | null | undefined): string {
  const digits = (v ?? "").replace(/[\s().-]/g, "");
  const m = /^(?:\+?91|0)?([0-9]{10})$/.exec(digits);
  return m ? m[1]! : (v ?? "").trim();
}
const pincodeOf = (text: string) => text.match(/\b(5[0-9]{5})\b/)?.[1] ?? "";

export type IpgrsOptions = {
  mode?: SubmitMode;
  /** Tests stand in for the portal here; by default the mode decides between the recording and the real site. */
  openContext?: (browser: Browser) => Promise<BrowserContext>;
};

export class IpgrsFiler implements PortalFiler {
  readonly portalId = "karnataka_ipgrs";
  private readonly browser: Browser | (() => Promise<Browser>);
  private readonly mode: SubmitMode;
  private readonly openContext: (browser: Browser) => Promise<BrowserContext>;

  /** A function lets the caller hand out a fresh browser after Chromium crashed. */
  constructor(browser: Browser | (() => Promise<Browser>), options: IpgrsOptions = {}) {
    this.browser = browser;
    this.mode = options.mode ?? "rehearsal";
    this.openContext = options.openContext ?? (this.mode === "live" ? liveContext : rehearsalContext);
  }

  async file(c: ClaimedComplaint, progress: (code: StepCode) => Promise<void>, citizen?: Citizen, signal?: AbortSignal): Promise<FilingResult> {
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
    let onAbortStop = () => {};
    // On abort (job timeout, shutdown) close the browser context at once, which also unblocks every pending
    // Playwright call, so nothing keeps running in Chromium after the runner gave up on this job.
    const onAbort = () => { void context?.close().catch(() => {}); };
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      context = await this.openContext(browser);
      await swallowUntilApproved(context);
      if (signal?.aborted) throw signal.reason;
      const page = await context.newPage();
      // A picture every 2 s for the app, the OTP box masked; it never fails the filing.
      let watching = !!citizen?.showLive;
      void (async () => {
        while (watching && !page.isClosed()) {
          const png = await page.screenshot({ mask: [page.locator(S.otp)] }).catch(() => null);
          if (png && watching) await citizen!.showLive!(png).catch(() => {});
          await new Promise((r) => setTimeout(r, 2000));
        }
      })();
      onAbortStop = () => { watching = false; };
      let approved = false;
      guardUntilApproved(page, () => approved);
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
      if ((await currentStep(page)) !== "2") return { ok: false, reason: "ipgrs_step1_rejected", screenshot: await picture(page) };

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
      if (!officer) return { ok: false, reason: "ipgrs_ward_officer_not_found", screenshot: await picture(page) };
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
        return { ok: false, reason: "ipgrs_step2_rejected", screenshot: await picture(page) };
      }
      // Nobody to ask means nobody to approve: stop with the form filled.
      if (!citizen) return { ok: true, submitted: "none", screenshot: await picture(page), filled };
      await fillCitizen(page, c, citizen, filled);

      const screenshot = await picture(page);
      if (!screenshot) throw new Error("no picture of the filled form to approve");
      await citizen.approve({ mode: this.mode, screenshot, fields: await review(page, filled) });
      signal?.throwIfAborted();
      approved = true;
      await page.evaluate(() => { (window as { boloApproved?: boolean }).boloApproved = true; });
      return await this.submit(page, citizen, progress, filled);
    } finally {
      onAbortStop();
      signal?.removeEventListener("abort", onAbort);
      await context?.close().catch(() => {}); // a failing close must not hide the real error
    }
  }

  /** Only reached after the user approved. */
  private async submit(page: Page, citizen: Citizen, progress: (code: StepCode) => Promise<void>, filled: Record<string, string>): Promise<FilingResult> {
    const stop = async (reason: string): Promise<FilingResult> => ({ ok: false, reason, screenshot: await picture(page) });

    await page.check(S.verifyByOtp, { force: true });
    const sent = await replyTo(page, "/Registration/OTPGenerationForQRcode", () => page.click(S.sendOtp));
    if (sent === undefined || sent === 404) return stop("portal_refused");
    for (let attempt = 1; ; attempt++) {
      const code = await this.otp(citizen, attempt);
      // Playwright's own error would quote the code, and errors are stored with the job.
      await page.fill(S.otp, code).catch(() => { throw new Error("could not type the OTP"); });
      const verdict = await replyTo(page, "/Registration/ValidateotpQRCode", () => page.click(S.verifyOtp)) as { result?: boolean } | undefined;
      if (verdict === undefined) return stop("portal_refused");
      if (verdict.result) break;
      if (attempt >= OTP_TRIES) throw new NoAnswerError("rejected");
      await page.click(S.alertClose); // the page's "enter a valid OTP" box
    }
    await page.waitForFunction(() => (window as { pgrsMobileVerified?: boolean }).pgrsMobileVerified === true, undefined, { timeout: 15_000 });
    await page.waitForLoadState("networkidle").catch(() => {});

    await progress("submitting"); // recorded before the click: from here on this job is never run again
    await page.click(S.submit);
    const asked = await page.locator(`${S.feedbackSkip}, ${S.confirmSubmit}`).first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
    if (!asked) return stop("portal_refused"); // the page's own checks stopped it: nothing was sent
    // Earlier grievances awaiting feedback are offered first; that is the citizen's to give, so skip it.
    if (await page.isVisible(S.feedbackSkip)) await page.click(S.feedbackSkip);
    const saved = page.waitForResponse((r) => r.url().includes("/Citizens/SaveGrevience"), { timeout: 2 * REPLY_MS }).catch(() => null);
    const registered = await replyTo(page, "/Registration/SaveRegistration", () => page.click(S.confirmSubmit));
    if (!registered) return stop("portal_refused"); // the page sends the grievance only after this succeeds
    const response = await saved;
    const answer = (response ? await bodyOf(response) : undefined) as { success?: boolean; GrievanceId?: string | number } | undefined;
    if (answer?.success === false) return stop("portal_refused");
    if (!answer?.GrievanceId) return stop("submit_outcome_unknown");
    // wait for the portal's own "created" message to be the thing on screen
    await page.locator(S.confirmSubmit).waitFor({ state: "hidden", timeout: 5_000 }).catch(() => {});
    await page.locator(S.alertClose).waitFor({ timeout: 5_000 }).catch(() => {});
    const live = this.mode === "live";
    return {
      ok: true, submitted: live ? "live" : "simulated", ...(live ? { ticket: String(answer.GrievanceId) } : {}),
      screenshot: await picture(page), filled,
    };
  }

  private async otp(citizen: Citizen, attempt: number): Promise<string> {
    const live = this.mode === "live";
    if (!live && !citizen.practiceOtp) return REHEARSAL_OTP;
    const reason = live ? "The portal sent this code to your mobile to confirm it is you."
      : "Rehearsal: the portal sent no SMS. Type any 5 digits. Nothing is sent to the government.";
    return citizen.askOtp({
      field: live ? "otp" : "otp_practice", kind: "otp", label: live ? "OTP" : "Practice OTP",
      reason: attempt > 1 ? "That code was not accepted. Enter the newest code." : reason,
    });
  }
}

const matches = (pattern: string, value: string | null | undefined): value is string => !!value && new RegExp(pattern).test(value.trim());

/** What the user is shown before they approve: the form's values in the portal's own words. */
async function review(page: Page, filled: Record<string, string>): Promise<Record<string, string>> {
  const fields: Record<string, string | undefined> = {
    name: filled.name,
    mobile: filled.mobile,
    gender: await selectedText(page, S.gender),
    fatherSpouse: filled.fatherSpouse,
    anonymous: filled.anonymous,
    description: filled.description,
    address: filled.address,
    pincode: filled.pincode,
    district: await selectedText(page, S.district),
    taluk: await selectedText(page, S.taluk),
    department: await selectedText(page, S.department),
    category: await selectedText(page, S.grievanceCategory),
    officer: filled.officer,
  };
  return Object.fromEntries(Object.entries(fields).filter((e): e is [string, string] => !!e[1]));
}

/** Step 3: the complainant's details, which the portal requires even for an anonymous grievance. Asks once for
 *  everything missing. */
async function fillCitizen(page: Page, c: ClaimedComplaint, citizen: Citizen, filled: Record<string, string>) {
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

  if (c.anonymous_requested) {
    await page.check(S.anonymousYes);
    filled.anonymous = "yes";
  }
  filled.mobile = normalizeMobile(value("mobile", mobile));
  filled.name = value(profileName && !name ? "full_name_english" : "full_name", name);
  filled.gender = value("gender", gender);
  filled.fatherSpouse = value("father_spouse_name", fatherSpouse);

  // The portal's inputs are read-only until focused (an anti-autofill guard), so click like a person first.
  const type = async (sel: string, text: string) => { await page.click(sel); await page.fill(sel, text); };
  await type(S.mobile, filled.mobile);
  await type(S.name, filled.name);
  await page.selectOption(S.gender, filled.gender, { force: true }); // select2 keeps the real select visually hidden
  await type(S.fatherSpouse, filled.fatherSpouse);
}
