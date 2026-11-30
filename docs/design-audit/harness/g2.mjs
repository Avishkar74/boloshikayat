import { launch, setup, newWorld, shot, sleep, BASE, aria } from "./lib.mjs";
const b = await launch(); const world = newWorld(); world.offlineRest = true; const { page } = await setup(b, world);
await page.goto(BASE + "/complaints"); for (const s of [3, 8, 15]) { await sleep(s === 3 ? 3000 : s === 8 ? 5000 : 7000); console.log(s, (await aria(page)).slice(0, 250).replace(/\n/g, " | ")); }
await shot(page, "g-list-offline-15s"); console.log(world.log);
await b.close();
