import { launch, setup, newWorld, shot, sleep, BASE, aria, audit, tabWalk, mkComplaint, pushRealtime } from "./lib.mjs";
import fs from "fs";
const b = await launch(); const out = {};
const ids = { drafted: "d0000000-0000-4000-8000-000000000001", queued: "d0000000-0000-4000-8000-000000000002", filling: "d0000000-0000-4000-8000-000000000003", info: "d0000000-0000-4000-8000-000000000004", otp: "d0000000-0000-4000-8000-000000000005", approval: "d0000000-0000-4000-8000-000000000006", filed: "d0000000-0000-4000-8000-000000000007", filedlive: "d0000000-0000-4000-8000-000000000008", failed: "d0000000-0000-4000-8000-000000000009", unknown: "d0000000-0000-4000-8000-00000000000a", draftedassist: "d0000000-0000-4000-8000-00000000000b" };
const mins = (n) => new Date(Date.now() - n * 60000).toISOString();
function fixture(world, only) {
  const C = (k, o) => mkComplaint(ids[k], o);
  world.complaints = [
    C("drafted", { state: "drafted", category: "garbage", summary: "Garbage not collected for 3 days on 5th Cross", description: "Garbage has not been collected on 5th Cross for three days.", created_at: mins(3) }),
    C("queued", { state: "filing", created_at: mins(5) }),
    C("filling", { state: "filing", created_at: mins(8) }),
    C("info", { state: "needs_you", created_at: mins(15) }),
    C("otp", { state: "needs_you", created_at: mins(20) }),
    C("approval", { state: "needs_you", created_at: mins(25) }),
    C("filed", { state: "filed", created_at: mins(60) }),
    C("filedlive", { state: "filed", ticket_number: "BBMP/2026/1234567", created_at: mins(120) }),
    C("failed", { state: "failed", failure_reason: "ipgrs_ward_officer_not_found", created_at: mins(200) }),
    C("unknown", { state: "failed", failure_reason: "submit_outcome_unknown", created_at: mins(300) }),
    C("draftedassist", { state: "drafted", created_at: mins(400) }),
  ];
  const st = (...codes) => codes.map((c, i) => ({ code: c, params: { portal: "karnataka_ipgrs" }, created_at: mins(10 - i) }));
  world.steps = {
    [ids.queued]: st("confirmed"), [ids.filling]: st("confirmed", "opening_portal", "filling_details"), [ids.info]: st("confirmed", "opening_portal", "filling_details", "needs_you"),
    [ids.otp]: st("confirmed", "opening_portal", "filling_details", "approved", "needs_you"), [ids.approval]: st("confirmed", "opening_portal", "filling_details", "needs_you"),
    [ids.filed]: st("confirmed", "opening_portal", "filling_details", "dry_run_complete", "approved", "submit_simulated", "filed"), [ids.filedlive]: st("confirmed", "opening_portal", "filling_details", "approved", "submitting", "submitted", "filed"),
    [ids.failed]: st("confirmed", "opening_portal", "failed"), [ids.unknown]: st("confirmed", "approved", "submitting", "failed"),
  };
  world.jobs = { [ids.approval]: "u/c/j.png", [ids.filed]: "u/c/j2.png", [ids.failed]: "u/c/j3.png" };
  const base = { complaint_id: null, kind: "text", label: "", reason: "", pattern: null, options: null, preview: null, created_at: mins(2) };
  world.requests = [
    { ...base, id: 1, complaint_id: ids.info, field: "father_spouse_name", label: "Father's or spouse's name", reason: "r" },
    { ...base, id: 2, complaint_id: ids.info, field: "gender", kind: "choice", label: "Gender", reason: "r", options: [{ value: "M", label: "Male" }, { value: "F", label: "Female" }, { value: "O", label: "Other" }] },
    { ...base, id: 3, complaint_id: ids.otp, field: "otp", kind: "otp", label: "OTP", reason: "r" },
    { ...base, id: 4, complaint_id: ids.approval, field: "submit_approval", kind: "approval", label: "x", reason: "x", preview: { mode: "rehearsal", screenshotPath: "u/c/j.png", fields: { name: "Asha Rao", mobile: "9876543210", gender: "Female", fatherSpouse: "Ramesh Rao", description: "There is a large pothole about two feet wide on 12th Main Road near Indiranagar metro. Two-wheelers are slipping.", address: "12th Main Road, Indiranagar, Bengaluru, Karnataka 560038", pincode: "560038", district: "Bengaluru Urban", taluk: "Bengaluru East", department: "Bruhat Bengaluru Mahanagara Palike", category: "Roads and Potholes", officer: "Assistant Executive Engineer, Domlur Ward" } } },
  ];
  if (only) world.requests = world.requests.filter((r) => only.includes(r.complaint_id));
}
async function run(tag, w, h, names) {
  const world = newWorld(); fixture(world);
  const { page, ctx } = await setup(b, world, { w, h });
  await page.goto(BASE + "/complaints"); await sleep(3000);
  await shot(page, `d-${tag}-list-top`); out[`${tag}-list-aria`] = await aria(page); out[`${tag}-list-audit`] = await audit(page); out[`${tag}-list-tab`] = await tabWalk(page, 14);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = 900; }); }); await shot(page, `d-${tag}-list-mid`);
  await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = 99999; }); }); await shot(page, `d-${tag}-list-bot`);
  for (const k of names) {
    await page.goto(BASE + "/complaint/" + ids[k]); await sleep(2500);
    await shot(page, `d-${tag}-detail-${k}-1`); out[`${tag}-${k}-aria`] = await aria(page); out[`${tag}-${k}-audit`] = await audit(page);
    if (tag === "m") { await page.evaluate(() => { document.querySelectorAll("div").forEach((d) => { if (d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY !== "visible") d.scrollTop = 700; }); }); await shot(page, `d-${tag}-detail-${k}-2`); }
    if (k === "approval" || k === "info") out[`${tag}-${k}-tab`] = await tabWalk(page, 25);
  }
  out[`${tag}-log`] = world.log; out[`${tag}-unhandled`] = world.unhandled;
  await ctx.close();
}
await run("m", 390, 844, Object.keys(ids)); await run("d", 1440, 900, ["approval", "info", "filed", "drafted"]);
fs.writeFileSync("d.json", JSON.stringify(out, null, 1));
await b.close();
