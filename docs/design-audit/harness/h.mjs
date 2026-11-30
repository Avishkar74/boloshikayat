import { chromium } from "/home/claude/bsrev/node_modules/playwright/index.mjs";
import { setup, newWorld, shot, sleep, BASE, aria, audit } from "./lib.mjs";
import fs from "fs";
const b = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] }); const out = {};
for (const reduced of [false, true]) {
  const world = newWorld(); world.allowMic = true; const { page, ctx } = await setup(b, world, { reduced });
  await page.goto(BASE + "/report"); await sleep(2500);
  await page.getByRole("button", { name: "Tap and tell us the problem" }).click(); await sleep(1800);
  await shot(page, `h-recording-${reduced ? "reduced" : "normal"}`);
  out[`rec_aria_${reduced}`] = await aria(page);
  out[`rec_audit_${reduced}`] = (await audit(page)).map(e => [e.role||e.tag, e.name.slice(0,30), e.w, e.h]);
  // animation sampling: transform of the mic button wrapper over time
  const samples = []; for (let i = 0; i < 6; i++) { samples.push(await page.evaluate(() => { const m = [...document.querySelectorAll('[role=button]')].find(e => /Listening|Tap and tell/.test(e.getAttribute('aria-label') || '')); return m ? getComputedStyle(m.parentElement).transform : null; })); await sleep(250); }
  out[`mic_transform_${reduced}`] = samples;
  out[`rec_label_${reduced}`] = await page.evaluate(() => [...document.querySelectorAll('[role=button]')].map(e=>e.getAttribute('aria-label')));
  // stop -> sends voice
  await page.getByRole("button", { name: /Listening/ }).click().catch(e => out.stopfail = String(e).slice(0, 80)); await sleep(1500); await shot(page, `h-voice-sent-${reduced ? "reduced" : "normal"}`);
  out[`log_${reduced}`] = world.log; await ctx.close();
}
fs.writeFileSync("h.json", JSON.stringify(out, null, 1)); await b.close();
