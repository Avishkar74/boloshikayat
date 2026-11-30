import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk, mkComplaint } from "./lib.mjs";
import fs from "fs";
const b = await launch(); const out = {};
// 1. Settings + language picker + title/lang attrs
{ const world = newWorld(); const { page, ctx } = await setup(b, world);
  await page.goto(BASE + "/settings"); await sleep(2500); await shot(page, "f-settings-1");
  out.settings_aria = await aria(page); out.settings_audit = await audit(page); out.settings_tab = await tabWalk(page, 40);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = 99999; }); }); await shot(page, "f-settings-2");
  // language modal on report
  await page.goto(BASE + "/report"); await sleep(2500);
  await page.getByRole("button", { name: "Language" }).click(); await sleep(600); await shot(page, "f-langmodal");
  out.langmodal_aria = await aria(page); out.langmodal_audit = (await audit(page)).filter(e=>e.h<44);
  out.langmodal_tab = await tabWalk(page, 8);
  await page.keyboard.press("Escape"); await sleep(400); out.esc_closes = await page.getByText("Choose language").count().catch(()=>-1);
  out.title = await page.title(); out.docLang = await page.evaluate(() => document.documentElement.lang + "/" + document.documentElement.dir);
  out.log1 = world.log; await ctx.close(); }
// 2. Languages: hi, ta, ur, kn on report + readback + detail
for (const lang of ["hi", "ta", "ur"]) {
  const world = newWorld(); const { page, ctx } = await setup(b, world, { lang, locale: lang === "ur" ? "ur-IN" : lang + "-IN" });
  await page.goto(BASE + "/report"); await sleep(3000); await shot(page, `f-${lang}-1-report`);
  out[`${lang}_attrs`] = await page.evaluate(() => document.documentElement.lang + "/" + document.documentElement.dir);
  const inp = page.locator("input").first(); await inp.fill("pothole near metro"); await inp.press("Enter"); await sleep(1500);
  await shot(page, `f-${lang}-2-readback`);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = 99999; }); }); await shot(page, `f-${lang}-3-readback-bottom`);
  // text clipping detection: elements whose scrollWidth > clientWidth or children overflow parent
  out[`${lang}_clipped`] = await page.evaluate(() => { const r = []; document.querySelectorAll("*").forEach((e) => { const cs = getComputedStyle(e); if (e.children.length === 0 && e.textContent?.trim() && (e.scrollWidth > e.clientWidth + 2 && cs.overflow !== "visible")) r.push(e.textContent.trim().slice(0, 30)); const rc = e.getBoundingClientRect(); if (rc.right > innerWidth + 1 && rc.width > 0 && e.children.length === 0 && e.textContent?.trim()) r.push("OFFSCREEN:" + e.textContent.trim().slice(0, 30)); }); return r; });
  out[`${lang}_small`] = (await audit(page)).filter((e) => e.h < 44 || e.w < 44).map(e => [e.name.slice(0,20), e.w, e.h]);
  out[`${lang}_fonts`] = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  await page.goto(BASE + "/settings"); await sleep(2000); await shot(page, `f-${lang}-4-settings`);
  out[`${lang}_log`] = world.log; await ctx.close();
}
fs.writeFileSync("f.json", JSON.stringify(out, null, 1));
await b.close();
