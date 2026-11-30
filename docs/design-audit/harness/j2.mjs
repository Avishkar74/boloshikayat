import { launch, setup, newWorld, sleep, BASE } from "./lib.mjs";
const b = await launch(); let world = newWorld(); let { page } = await setup(b, world, { sessionOn: false, w: 390, h: 844 });
await page.goto(BASE + "/"); await sleep(2500);
for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
await page.screenshot({ path: "shots/j-focus-landing-m.png", clip: { x: 0, y: 440, width: 390, height: 200 } });
await b.close();
