import { launch, setup, newWorld, sleep, BASE } from "./lib.mjs";
const b = await launch(); const w = newWorld(); const { page } = await setup(b, w);
page.on("pageerror", (e) => console.log(e.stack.split("\n").slice(0,5).join("\n")));
await page.goto(BASE + "/complaints"); await sleep(3000); await b.close();
