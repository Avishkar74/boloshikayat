import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk, mkComplaint, UID } from "./lib.mjs";
import fs from "fs";
const b = await launch(); const out = {};
async function run(tag, w, h) {
  const world = newWorld();
  const { page, ctx } = await setup(b, world, { w, h });
  const t0 = Date.now();
  await page.goto(BASE + "/report"); await sleep(3000);
  await shot(page, `c-${tag}-1-empty`); out[`${tag}-empty-audit`] = await audit(page); out[`${tag}-empty-aria`] = await aria(page); out[`${tag}-empty-tab`] = await tabWalk(page, 20);
  // ---- supported: pothole
  const input = page.getByPlaceholder("Or type the problem here");
  await input.fill("There is a big pothole on 12th Main near Indiranagar metro"); await shot(page, `c-${tag}-2-typed`);
  await input.press("Enter"); await sleep(1500);
  await shot(page, `c-${tag}-3-readback-top`);
  out[`${tag}-readback-aria`] = await aria(page);
  out[`${tag}-readback-audit`] = await audit(page);
  // scroll to bottom of the scroller
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = d.scrollHeight; }); });
  await shot(page, `c-${tag}-4-readback-bottom`);
  out[`${tag}-confirm-label`] = await page.getByRole("button", { name: /Confirm|Save complaint/ }).first().innerText().catch(() => "?");
  await page.getByRole("button", { name: /^Confirm$/ }).click(); await sleep(1500);
  await shot(page, `c-${tag}-5-saved-supported`); out[`${tag}-saved-aria`] = await aria(page); out[`${tag}-saved-audit`] = await audit(page);
  out[`${tag}-saved-tab`] = await tabWalk(page, 10);
  out[`${tag}-rpcs`] = [...world.log];
  // ---- unsupported: garbage
  await page.getByRole("button", { name: "New complaint" }).click(); await sleep(800);
  await page.getByPlaceholder("Or type the problem here").fill("Kachra is not collected on 5th Cross for 3 days"); await page.getByPlaceholder("Or type the problem here").press("Enter"); await sleep(1500);
  await shot(page, `c-${tag}-6-garbage-readback-top`);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = d.scrollHeight; }); });
  await shot(page, `c-${tag}-7-garbage-readback-bottom`);
  await page.getByRole("button", { name: /Save complaint/ }).click(); await sleep(1500);
  await shot(page, `c-${tag}-8-garbage-saved`); out[`${tag}-garbage-saved-aria`] = await aria(page);
  // now simulate the owner's situation: another complaint needs the user -> banner
  const needs = mkComplaint("aaaaaaaa-0000-4000-8000-000000000001", { state: "needs_you", summary: "Pothole awaiting details" });
  world.complaints.push(needs);
  world.requests.push({ id: 1, complaint_id: needs.id, field: "father_spouse_name", kind: "text", label: "Father's or spouse's name", reason: "r", pattern: null, options: null, preview: null, created_at: new Date().toISOString() });
  await page.reload(); await sleep(2500);
  // after reload state is lost (SavedView is local state) - so re-do garbage quickly with banner present
  await page.getByPlaceholder("Or type the problem here").fill("Kachra is not collected on 5th Cross for 3 days"); await page.getByPlaceholder("Or type the problem here").press("Enter"); await sleep(1500);
  await shot(page, `c-${tag}-9-banner-readback`);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = d.scrollHeight; }); });
  await page.getByRole("button", { name: /Save complaint/ }).click(); await sleep(1500);
  await shot(page, `c-${tag}-10-banner-saved`);
  // measure overlap: banner rect vs heading rects
  out[`${tag}-overlap`] = await page.evaluate(() => {
    const els = [...document.querySelectorAll("*")]; const q = (txt) => els.filter((e) => e.children.length === 0 && e.textContent?.trim() === txt).map((e) => e.getBoundingClientRect());
    const banner = els.find((e) => e.getAttribute("role") === "button" && e.textContent?.includes("We need something"))?.getBoundingClientRect();
    return { banner: banner && { top: banner.top, bottom: banner.bottom, left: banner.left, right: banner.right }, saved: q("Saved. This one you file yourself.").map((r) => ({ top: r.top, bottom: r.bottom })), };
  });
  out[`${tag}-banner-saved-aria`] = await aria(page);
  out[`${tag}-banner-saved-audit`] = await audit(page);
  out[`${tag}-ms`] = Date.now() - t0; out[`${tag}-log`] = world.log; out[`${tag}-unhandled`] = world.unhandled;
  await ctx.close();
}
await run("m", 390, 844); await run("d", 1440, 900);
fs.writeFileSync("c.json", JSON.stringify(out, null, 1));
await b.close();
