import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk, mkComplaint } from "./lib.mjs";
import fs from "fs";
const b = await launch(); const out = {};
const scrollEnd = (page) => page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = d.scrollHeight; }); });
// 1. small phone, garbage saved with banner
{ const world = newWorld(); const needs = mkComplaint("aaaaaaaa-0000-4000-8000-000000000001", { state: "needs_you" }); world.complaints.push(needs);
  world.requests.push({ id: 1, complaint_id: needs.id, field: "father_spouse_name", kind: "text", label: "x", reason: "r", pattern: null, options: null, preview: null, created_at: new Date().toISOString() });
  const { page, ctx } = await setup(b, world, { w: 360, h: 640 });
  await page.goto(BASE + "/report"); await sleep(3000);
  const i = page.locator("input").first(); await i.fill("kachra not collected"); await i.press("Enter"); await sleep(1500); await scrollEnd(page); await shot(page, "g-small-readback");
  await page.getByRole("button", { name: /Save complaint/ }).click(); await sleep(1500); await shot(page, "g-small-saved");
  out.small_overlap = await page.evaluate(() => { const els = [...document.querySelectorAll("*")]; const banner = els.find((e) => e.getAttribute("role") === "button" && e.textContent?.includes("We need something"))?.getBoundingClientRect();
    const h = els.find((e) => e.children.length === 0 && e.textContent?.trim().startsWith("Saved. This one"))?.getBoundingClientRect(); return { banner: banner && [banner.top, banner.bottom], heading: h && [h.top, h.bottom] }; });
  out.small_aria = await aria(page); await ctx.close(); }
// 2. errors on report
{ const world = newWorld(); const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/report"); await sleep(2500);
  await page.getByRole("button", { name: "Tap and tell us the problem" }).click(); await sleep(1200); await shot(page, "g-mic-denied");
  out.mic_aria = await aria(page);
  world.converseFail = 503; const i = page.locator("input").first(); await i.fill("pothole near metro"); await i.press("Enter"); await sleep(1500); await shot(page, "g-converse-503");
  world.converseFail = 0; await i.fill("something is broken"); await i.press("Enter"); await sleep(1200); await shot(page, "g-agent-followup");
  world.offlineRest = true; await i.fill("pothole near metro"); await i.press("Enter"); await sleep(1500); await shot(page, "g-offline-send");
  out.err_aria = await aria(page); out.errlog = world.log; await ctx.close(); }
// 3. offline save (confirm fails)
{ const world = newWorld(); const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/report"); await sleep(2500);
  const i = page.locator("input").first(); await i.fill("pothole near metro"); await i.press("Enter"); await sleep(1500);
  world.offlineRest = true; await page.getByRole("button", { name: /^Confirm$/ }).click(); await sleep(1500); await scrollEnd(page); await shot(page, "g-offline-confirm");
  await ctx.close(); }
// 4. location denied / outside India
{ const world = newWorld(); const { page, ctx } = await setup(b, world, { geo: false });
  await page.goto(BASE + "/report"); await sleep(3500); await shot(page, "g-loc-denied"); out.locdenied_aria = await aria(page); await ctx.close(); }
{ const world = newWorld(); world.photonCountry = "US"; const { page, ctx } = await setup(b, world, { geoAt: { latitude: 40.7, longitude: -74, accuracy: 20 } });
  await page.goto(BASE + "/report"); await sleep(3500); await shot(page, "g-loc-outside"); await ctx.close(); }
// 5. empty + loading + error list
{ const world = newWorld(); const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/complaints"); await sleep(2500); await shot(page, "g-list-empty");
  await ctx.close(); }
{ const world = newWorld(); world.restDelay = 4000; const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/complaints"); await sleep(1800); await shot(page, "g-list-loading"); await ctx.close(); }
{ const world = newWorld(); world.offlineRest = true; const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/complaints"); await sleep(3500); await shot(page, "g-list-offline"); out.offline_aria = await aria(page); await ctx.close(); }
fs.writeFileSync("g.json", JSON.stringify(out, null, 1));
await b.close();
