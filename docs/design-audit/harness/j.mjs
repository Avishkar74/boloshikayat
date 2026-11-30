import { launch, setup, newWorld, shot, sleep, BASE } from "./lib.mjs";
const b = await launch(); let world = newWorld(); let { page } = await setup(b, world, { sessionOn: false, w: 1440, h: 900 });
await page.goto(BASE + "/"); await sleep(2500);
for (let i = 0; i < 4; i++) await page.keyboard.press("Tab");
await page.screenshot({ path: "shots/j-focus-landing-d.png", clip: { x: 0, y: 0, width: 1000, height: 400 } });
// contrast of default ring: sample pixels around focused element
await page.goto(BASE + "/signup"); await sleep(2000); for (let i = 0; i < 3; i++) await page.keyboard.press("Tab"); // home, language, google
await page.screenshot({ path: "shots/j-focus-signup.png", clip: { x: 400, y: 100, width: 640, height: 500 } });
await b.close();
