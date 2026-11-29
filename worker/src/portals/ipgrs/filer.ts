import { formatIpgrsAddress, formatIpgrsDescription, type StepCode } from "@bolo/shared";
import type { Browser, BrowserContext, Page } from "playwright";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ClaimedComplaint, DryRunResult, PortalFiler } from "../../types.ts";
import {
  BENGALURU_URBAN_DISTRICT, IPGRS_CLASSIFICATION, IPGRS_SELECTORS as S, IPGRS_URL, nearestTaluk, pickOfficer,
  type Option,
} from "./form.ts";

// Dry run on Karnataka iPGRS against the recorded fixtures (TRD decision 2: never the live site).
// Every request to the portal is answered from worker/fixtures/ipgrs/flow.har and anything else is
// blocked, so nothing leaves this machine. Stops when step 3 (citizen details + mobile OTP) appears.

const HAR = fileURLToPath(new URL("../../../fixtures/ipgrs/flow.har", import.meta.url));
const PORTAL_HOST = /ipgrs\.karnataka\.gov\.in/;

async function offlineContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ locale: "en-IN", viewport: { width: 1280, height: 1400 } });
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
  return context;
}

async function selectWhenLoaded(page: Page, sel: string, value: string) {
  await page.waitForFunction(([s, v]) => [...(document.querySelector(s) as HTMLSelectElement).options].some((o) => o.value === v),
    [sel, value] as const, { timeout: 15_000 });
  await page.selectOption(sel, value);
  await page.waitForLoadState("networkidle").catch(() => {});
}

const currentStep = (page: Page) => page.$eval(S.currentStep, (b) => b.textContent!.replace(/\D/g, "").charAt(0)).catch(() => "");
const pincodeOf = (text: string) => text.match(/\b(5[0-9]{5})\b/)?.[1] ?? "";

export class IpgrsFiler implements PortalFiler {
  readonly portalId = "karnataka_ipgrs";
  private readonly browser: Browser;

  constructor(browser: Browser) {
    this.browser = browser;
  }

  async dryRun(c: ClaimedComplaint, progress: (code: StepCode) => Promise<void>): Promise<DryRunResult> {
    const path = IPGRS_CLASSIFICATION[c.category];
    if (!path) return { ok: false, reason: `ipgrs_category_not_mapped:${c.category}` };
    if (c.lat == null || c.lng == null) return { ok: false, reason: "location_missing" };

    const context = await offlineContext(this.browser);
    const page = await context.newPage();
    try {
      await progress("opening_portal");
      await page.goto(IPGRS_URL, { waitUntil: "networkidle", timeout: 60_000 });
      if ((await page.inputValue(S.languageToggle).catch(() => "")) === "English") await page.click(S.languageToggle);

      await progress("filling_details");
      const description = formatIpgrsDescription({ ...c, locationText: c.location_text ?? "" });
      const address = formatIpgrsAddress(c.address ?? "") || formatIpgrsAddress(c.location_text ?? "") || "Bengaluru";
      const filled: Record<string, string> = { description, address };
      await page.fill(S.description, description);
      await selectWhenLoaded(page, S.district, BENGALURU_URBAN_DISTRICT);
      filled.taluk = nearestTaluk(c.lat, c.lng);
      await selectWhenLoaded(page, S.taluk, filled.taluk);
      filled.pincode = pincodeOf(`${c.address} ${c.location_text}`);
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
      await page.waitForTimeout(1500); // the officer list reloads after the level-3 change
      const officers: Option[] = await page.$$eval(`${S.officer} option`, (os) =>
        os.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent!.trim() })));
      const officer = pickOfficer(officers, path.officerRole, `${c.address ?? ""} ${c.location_text ?? ""}`);
      if (!officer) return { ok: false, reason: "ipgrs_ward_officer_not_found", screenshot: await page.screenshot({ fullPage: true }) };
      await page.selectOption(S.officer, officer.value);
      filled.officer = officer.text;
      Object.assign(filled, { department: path.department, lineDepartment: path.lineDepartment, grievance: path.grievanceCategory });

      await page.click(S.next);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(1000);
      // STOP here: step 3 asks for the mobile number and sends an OTP. Nothing on it is touched.
      const screenshot = await page.screenshot({ fullPage: true });
      if ((await currentStep(page)) !== "3" || !(await page.isVisible(S.mobile))) {
        return { ok: false, reason: "ipgrs_step2_rejected", screenshot };
      }
      return { ok: true, screenshot, filled };
    } finally {
      await context.close();
    }
  }
}
