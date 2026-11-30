import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk } from "./lib.mjs";
import fs from "fs";
// reuse fixtures from d.mjs by importing text
const src = fs.readFileSync("d.mjs", "utf8"); const a = src.indexOf("const ids"); const bb = src.indexOf("async function run");
const mod = src.slice(a, bb); const lib = await import("./lib.mjs");
const { mkComplaint } = lib; const fx = new Function("mkComplaint", mod + "; return { ids, fixture };")(mkComplaint);
const b = await launch();
for (const [tag, w, h] of [["m", 390, 844], ["s", 360, 640]]) {
  const world = newWorld(); fx.fixture(world); const { page } = await setup(b, world, { w, h });
  await page.goto(BASE + "/complaint/" + fx.ids.approval); await sleep(2500);
  const total = await page.evaluate(() => { let m = 0; document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") m = Math.max(m, d.scrollHeight); }); return m; });
  console.log(tag, "scrollHeight", total);
  for (let i = 0; i < 6; i++) { await page.evaluate((y) => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = y; }); }, i * (h - 100)); await shot(page, `d2-${tag}-approval-${i}`); }
  const btn = await page.getByRole("button", { name: "Submit complaint" }).boundingBox(); console.log("submit btn y(abs in content)", btn);
}
await b.close();
