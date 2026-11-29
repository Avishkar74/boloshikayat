// Records the live iPGRS self-service grievance flow into worker/fixtures/ipgrs/ (HAR + DOM + screenshots),
// so the worker is built and tested offline. It fills steps 1 and 2 with a sample complaint, walks every
// classification path the worker uses so their AJAX responses are in the HAR, then stops the moment
// step 3 (citizen details + mobile OTP) is shown: no mobile number, no OTP, no submit.
// Note: leaving step 1 sends the description to the portal's /GrievanceFiling/Summary endpoint (it returns a
// temporary draft id and a suggested classification); nothing is filed.
// Run from India: `npm run record:ipgrs --workspace worker`.

import { chromium, type Page } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { IPGRS_CLASSIFICATION, IPGRS_SELECTORS as S, pickOfficer } from "../src/portals/ipgrs/form.ts";

const FORM_URL = "https://ipgrs.karnataka.gov.in/Citizens/GrievanceSelfService";
const OUT = new URL("../fixtures/ipgrs/", import.meta.url);
const SAMPLE = {
  description:
    "There is a large pothole on 100 Feet Road near the Domluru flyover. Two wheelers are slipping and " +
    "traffic slows down every evening. Please repair the road surface before more people get hurt.",
  district: "5", // BENGALURU URBAN
  taluk: "11", // Bengaluru East
  pincode: "560038",
  address: "100 Feet Road, near Domluru flyover, Bengaluru",
};

type Option = { value: string; text: string };
const optionsOf = (page: Page, sel: string): Promise<Option[]> =>
  page.$$eval(`${sel} option`, (os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, text: o.textContent!.trim() })));

async function select(page: Page, sel: string, value: string): Promise<Option[]> {
  await page.waitForFunction(([s, v]) => [...(document.querySelector(s) as HTMLSelectElement).options].some((o) => o.value === v),
    [sel, value] as const, { timeout: 20_000 });
  const options = await optionsOf(page, sel);
  await page.selectOption(sel, value);
  await page.waitForLoadState("networkidle").catch(() => {});
  return options.filter((o) => o.value && o.value !== "0");
}

async function snapshot(page: Page, name: string) {
  await writeFile(new URL(`${name}.html`, OUT), await page.content());
  await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, OUT)), fullPage: true });
}

const currentStep = (page: Page) =>
  page.$eval(S.currentStep, (b) => b.textContent!.replace(/\s+/g, " ").trim()).catch(() => "?");

await mkdir(OUT, { recursive: true });
const harPath = fileURLToPath(new URL("flow.har", OUT));
const browser = await chromium.launch();
const context = await browser.newContext({
  locale: "en-IN",
  recordHar: { path: harPath, content: "embed", urlFilter: /ipgrs\.karnataka\.gov\.in/ },
});
const page = await context.newPage();
const log: Record<string, unknown> = { recordedAt: new Date().toISOString(), url: FORM_URL };

try {
  await page.goto(FORM_URL, { waitUntil: "networkidle", timeout: 60_000 });
  if ((await page.inputValue(S.languageToggle).catch(() => "")) === "English") await page.click(S.languageToggle);
  await page.waitForLoadState("networkidle").catch(() => {});
  await snapshot(page, "step1-empty");

  // Step 1: grievance and location (village is optional and skipped).
  await page.fill(S.description, SAMPLE.description);
  log.districts = await select(page, S.district, SAMPLE.district);
  log.taluks = await select(page, S.taluk, SAMPLE.taluk);
  await page.fill(S.pincode, SAMPLE.pincode);
  await page.fill(S.address, SAMPLE.address);
  await snapshot(page, "step1-filled");

  await page.click(S.next);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
  log.afterStep1 = await currentStep(page);
  await snapshot(page, "step2-empty");

  // Step 2: record the portal's own suggestion path, then each mapped path; the last one stays selected.
  if (await page.isVisible(S.aiApply)) {
    await page.click(S.aiApply);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1500);
    log.portalSuggestion = Object.fromEntries(await Promise.all(
      [S.department, S.lineDepartment, S.service, S.grievance, S.grievanceCategory].map(async (s) =>
        [s, await page.$eval(s, (e) => { const x = e as HTMLSelectElement; return x.selectedOptions[0]?.text ?? ""; }).catch(() => "")])));
  }
  const paths: Record<string, unknown> = {};
  const mapped = Object.entries(IPGRS_CLASSIFICATION).filter(([, c]) => c);
  // Distinct paths only, ending with pothole (GBA roads) so step 3 is reached on the main demo path.
  const distinct = [...new Map(mapped.map(([k, c]) => [JSON.stringify(c), [k, c!] as const])).values()]
    .sort(([a]) => (a === "pothole" ? 1 : -1));
  for (const [category, c] of distinct) {
    paths[category] = {
      lineDepartments: await select(page, S.department, c.department),
      services: await select(page, S.lineDepartment, c.lineDepartment),
      grievances: await select(page, S.service, c.service),
    };
    await select(page, S.grievance, c.grievance);
    await select(page, S.grievanceCategory, c.grievanceCategory);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(2000); // the officer list is reloaded after the level-3 change
    const officers = await optionsOf(page, S.officer);
    const officer = c.officerRole ? pickOfficer(officers, c.officerRole, SAMPLE.address) : null;
    if (officer) {
      await page.selectOption(S.officer, officer.value);
      await page.waitForTimeout(500);
      (paths[category] as Record<string, unknown>).officerStuck = (await page.inputValue(S.officer)) === officer.value;
    }
    Object.assign(paths[category] as object, { grievanceCategories: await optionsOf(page, S.grievanceCategory), officers, officer });
  }
  log.paths = paths;
  await snapshot(page, "step2-filled");

  await page.click(S.next);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(1500);
  log.afterStep2 = await currentStep(page);
  log.visibleErrors = await page.$$eval("body *", (els) => els
    .filter((e) => e.children.length === 0 && (e as HTMLElement).offsetParent !== null)
    .map((e) => e.textContent!.trim())
    .filter((t) => /required|please select|minimum|maximum|invalid/i.test(t) && t.length < 120));
  // STOP: step 3 asks for the mobile number and sends an OTP. Nothing is typed here.
  await snapshot(page, "step3-otp-gate");
  log.step3Visible = await page.isVisible(S.mobile);
} finally {
  await writeFile(new URL("recording.json", OUT), JSON.stringify(log, null, 2));
  await context.close(); // flushes the HAR
  await browser.close();
}

// Scrub session cookies from the HAR before it is committed.
const har = JSON.parse(await readFile(harPath, "utf8"));
for (const e of har.log.entries) {
  e.request.cookies = [];
  e.response.cookies = [];
  e.request.headers = e.request.headers.filter((h: { name: string }) => h.name.toLowerCase() !== "cookie");
  e.response.headers = e.response.headers.filter((h: { name: string }) => h.name.toLowerCase() !== "set-cookie");
}
await writeFile(harPath, JSON.stringify(har));
console.log(JSON.stringify({ afterStep1: log.afterStep1, afterStep2: log.afterStep2, step3Visible: log.step3Visible, visibleErrors: log.visibleErrors,
  portalSuggestion: log.portalSuggestion, entries: har.log.entries.length }, null, 2));
