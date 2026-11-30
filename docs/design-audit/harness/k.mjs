import { launch, setup, newWorld, sleep, BASE } from "./lib.mjs";
const b = await launch(); const world = newWorld(); const { page } = await setup(b, world, { lang: "hi" });
await page.goto(BASE + "/report"); await sleep(2500);
console.log(await page.evaluate(() => { const t = [...document.querySelectorAll('[role=tab]')].map(e => { const s = [...e.querySelectorAll('div,span')].filter(x => x.children.length === 0 && x.textContent.trim()).map(x => [x.textContent.trim().slice(0,12), getComputedStyle(x).fontSize, getComputedStyle(x).color]); return s; }); 
 const small = new Map(); document.querySelectorAll('*').forEach(e => { if (e.children.length===0 && e.textContent.trim()) { const fs = parseFloat(getComputedStyle(e).fontSize); small.set(fs, (small.get(fs)||0)+1); } }); return JSON.stringify({ tabs: t, sizes: [...small.entries()].sort((a,b)=>a[0]-b[0]) }); }));
console.log(await page.evaluate(() => document.querySelector('meta[name=viewport]').content));
await b.close();
