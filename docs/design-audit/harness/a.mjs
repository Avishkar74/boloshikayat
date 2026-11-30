import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk } from "./lib.mjs";
import fs from "fs";
const b = await launch(); const out = {};
// ---- guest: landing, signup, signin at both sizes
for (const [tag, w, h] of [["m", 390, 844], ["d", 1440, 900]]) {
  const world = newWorld();
  const { page, ctx } = await setup(b, world, { sessionOn: false, w, h: tag === "d" ? 900 : 844 });
  await page.goto(BASE + "/"); await sleep(2500);
  await shot(page, `a-landing-${tag}-1`);
  out[`landing-${tag}-audit`] = (await audit(page));
  out[`landing-${tag}-aria`] = await aria(page);
  out[`landing-${tag}-tab`] = await tabWalk(page, 25);
  // scroll inner scroller
  for (let i = 2; i <= 6; i++) { await page.mouse.move(w/2, h/2); await page.mouse.wheel(0, h*0.9); await sleep(500); await shot(page, `a-landing-${tag}-${i}`); }
  await page.goto(BASE + "/signup"); await sleep(2000); await shot(page, `a-signup-${tag}`);
  out[`signup-${tag}-audit`] = await audit(page); out[`signup-${tag}-aria`] = await aria(page); out[`signup-${tag}-tab`] = await tabWalk(page, 15);
  // empty / invalid submit
  await page.getByRole("button", { name: /Create account/i }).click({ force: true }).catch(()=>{}); await sleep(300);
  await page.locator('input[type=text],input[type=email]').first().fill("bad"); await page.locator('input[type=password]').fill("123"); await sleep(300); await shot(page, `a-signup-${tag}-invalid`);
  out[`signup-${tag}-submit-disabled-aria`] = await page.getByRole("button", { name: /Create account/i }).getAttribute("aria-disabled");
  world.authGoogle = false;
  await page.goto(BASE + "/signin"); await sleep(2000); await shot(page, `a-signin-${tag}`);
  out[`title-${tag}`] = await page.title();
  out[`log-${tag}`] = world.log; out[`unhandled-${tag}`] = world.unhandled;
  await ctx.close();
}
fs.writeFileSync("a.json", JSON.stringify(out, null, 1));
await b.close();
