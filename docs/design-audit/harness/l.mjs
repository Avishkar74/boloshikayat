import { launch, setup, newWorld, sleep, BASE, mkComplaint, shot } from "./lib.mjs";
const b = await launch(); const world = newWorld(); world.complaints = [mkComplaint("d0000000-0000-4000-8000-000000000004", { state: "needs_you" })];
const { page } = await setup(b, world);
await page.goto(BASE + "/complaint/d0000000-0000-4000-8000-000000000004"); await sleep(2500);
console.log("before", page.url()); await page.getByRole("button", { name: "Back" }).click(); await sleep(1500); console.log("after back", page.url());
await shot(page, "l-after-back");
// unknown route
await page.goto(BASE + "/nonexistent"); await sleep(2000); await shot(page, "l-404"); console.log((await page.locator("body").innerText()).slice(0, 200));
// admin route open to guests?
await page.goto(BASE + "/admin"); await sleep(2000); await shot(page, "l-admin"); console.log((await page.locator("body").innerText()).slice(0, 200));
await b.close();
