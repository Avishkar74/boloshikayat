import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk, mkComplaint, pushRealtime } from "./lib.mjs";
import fs from "fs";
const src = fs.readFileSync("d.mjs", "utf8"); const a = src.indexOf("const ids"); const bb = src.indexOf("async function run");
const fx = new Function("mkComplaint", src.slice(a, bb) + "; return { ids, fixture };")(mkComplaint);
const b = await launch(); const out = {};
const world = newWorld(); fx.fixture(world);
const { page } = await setup(b, world, { w: 390, h: 844 });
// approval -> submit
await page.goto(BASE + "/complaint/" + fx.ids.approval); await sleep(2500);
world.onRpc = (fn) => { if (fn === "answer_info_request") { world.requests = world.requests.filter((r) => r.complaint_id !== fx.ids.approval); } };
await page.getByRole("button", { name: "Submit complaint" }).click(); await sleep(300); await shot(page, "i-after-submit-immediate");
await pushRealtime(page); await sleep(1500); await shot(page, "i-after-submit");
out.after_aria = (await aria(page)).slice(0, 700);
// info: empty send -> validation
await page.goto(BASE + "/complaint/" + fx.ids.info); await sleep(2500);
await page.getByRole("button", { name: "Send" }).click(); await sleep(400); await shot(page, "i-info-empty");
out.info_empty_aria = (await aria(page)).slice(0, 1200);
// otp invalid
await page.goto(BASE + "/complaint/" + fx.ids.otp); await sleep(2500);
await page.getByRole("textbox").fill("12"); await page.getByRole("button", { name: "Send" }).click(); await sleep(400); await shot(page, "i-otp-bad");
// decline
await page.goto(BASE + "/complaint/" + fx.ids.approval); await sleep(2500);
// 320 reflow
const ctx2 = await setup(b, (() => { const w = newWorld(); fx.fixture(w); return w; })(), { w: 320, h: 568 });
const p2 = ctx2.page;
for (const [n, url] of [["report", "/report"], ["approval", "/complaint/" + fx.ids.approval], ["list", "/complaints"], ["settings", "/settings"]]) {
  await p2.goto(BASE + url); await sleep(2500); await shot(p2, `i-320-${n}`);
  out[`reflow_${n}`] = await p2.evaluate(() => { const r = []; document.querySelectorAll("*").forEach((e) => { const rc = e.getBoundingClientRect(); if (rc.width > 0 && (rc.right > innerWidth + 1 || rc.left < -1) && e.children.length === 0 && e.textContent?.trim()) r.push(e.textContent.trim().slice(0, 25) + " " + Math.round(rc.left) + ".." + Math.round(rc.right)); }); return r; });
}
const i2 = p2.locator("input").first(); await p2.goto(BASE + "/report"); await sleep(2000);
out.log = world.log;
fs.writeFileSync("i.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify(out.reflow_report), JSON.stringify(out.reflow_approval), JSON.stringify(out.reflow_list), JSON.stringify(out.reflow_settings));
await b.close();
