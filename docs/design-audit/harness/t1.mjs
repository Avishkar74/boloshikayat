import { launch, setup, newWorld, shot, sleep, BASE, aria, audit } from "./lib.mjs";
const b = await launch(); const w = newWorld();
const { page } = await setup(b, w, { sessionOn: false });
await page.goto(BASE + "/"); await sleep(2500);
await shot(page, "t1-landing");
console.log(w.log, w.unhandled, await page.title());
await b.close();
