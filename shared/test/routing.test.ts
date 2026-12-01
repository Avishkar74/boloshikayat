import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { CHANNELS, CITIES, channelById, routeComplaint, type RoutePlace } from "../src/index.ts";

const pothole = { category: "pothole" as const, summary: "Pothole", description: "A large pothole on the road" };
const to = (place: RoutePlace, about: Parameters<typeof routeComplaint>[1] = pothole) => routeComplaint(place, about)?.channel.id ?? null;

// Places as Photon reports them (checked 30 Nov 2026): several cities come without a city name.
const indiranagar: RoutePlace = { lat: 12.9784, lng: 77.6408, state: "Karnataka", city: "Bengaluru", country: "IN" };

test("the agent fills any web portal; a chat-only channel is handed over", () => {
  assert.deepEqual([to(indiranagar), routeComplaint(indiranagar, pothole)!.assisted], ["karnataka_ipgrs", true]);
  assert.equal(routeComplaint(indiranagar, { ...pothole, category: "garbage" })!.assisted, true);
  const mysuru = routeComplaint({ lat: 12.2958, lng: 76.6394, state: "Karnataka", city: "Mysuru", country: "IN" }, pothole)!;
  assert.deepEqual([mysuru.channel.id, mysuru.assisted], ["karnataka_ipgrs", true]);
  const pcmc = routeComplaint({ lat: 18.6279, lng: 73.8009, state: "Maharashtra", county: "Haveli Subdistrict", country: "IN" }, pothole)!;
  assert.deepEqual([pcmc.channel.id, pcmc.assisted], ["pimpri_chinchwad_pcmc_whatsapp", false]);
});

test("a listed city gets its own channel, found by name or by position", () => {
  assert.equal(to({ lat: 19.076, lng: 72.8777, state: "Maharashtra", city: "Mumbai", country: "IN" }), "mumbai_bmc_mybmc_portal");
  assert.equal(to({ lat: 28.6139, lng: 77.209, state: "Delhi", county: "New Delhi", country: "IN" }), "delhi_mcd_online");
  assert.equal(to({ lat: 18.6279, lng: 73.8009, state: "Maharashtra", county: "Haveli Subdistrict", country: "IN" }), "pimpri_chinchwad_pcmc_whatsapp");
  assert.equal(to({ lat: 17.385, lng: 78.4867, state: "Telangana", county: "Nampally mandal", country: "IN" }), "hyderabad_ghmc");
  assert.equal(to({ lat: 23.0225, lng: 72.5714, state: "Gujarat", city: "Navrangpura", country: "IN" }), "ahmedabad_amc");
  assert.equal(to({ lat: 9.967, lng: 76.285, state: "Kerala", city: "Ernakulam", country: "IN" }), "kochi_k_smart");
});

test("a neighbouring town is not swallowed by a big city", () => {
  assert.equal(to({ lat: 28.5355, lng: 77.391, state: "Uttar Pradesh", city: "Noida", country: "IN" }), "uttar_pradesh_igrs_jansunwai_samadhan");
  assert.equal(to({ lat: 19.2183, lng: 72.9781, state: "Maharashtra", city: "Thane", country: "IN" }), "maharashtra_aaple_sarkar");
  assert.equal(to({ lat: 19.033, lng: 73.0297, state: "Maharashtra", city: "Navi Mumbai", country: "IN" }), "maharashtra_aaple_sarkar");
});

test("what the complaint is about can change the channel", () => {
  const pune: RoutePlace = { lat: 18.5204, lng: 73.8567, state: "Maharashtra", city: "Pune", country: "IN" };
  assert.equal(to(pune), "pune_pmc");
  assert.equal(to(pune, { category: "other", summary: "Illegal hoarding", description: "A flex banner blocks the footpath" }), "pune_pmc_flex_hoarding");
  const patna: RoutePlace = { lat: 25.5941, lng: 85.1376, state: "Bihar", city: "Patna", country: "IN" };
  assert.equal(to(patna), "bihar_lok_shikayat"); // the city page takes only tax and solid waste
  assert.equal(to(patna, { category: "garbage" }), "patna_patna_municipal_corporation");
  assert.equal(to(pune, { category: "other", description: "My passport application is stuck" }), "in_cpgrams");
});

test("a state without a filing portal falls back to a national channel", () => {
  const panaji: RoutePlace = { lat: 15.4909, lng: 73.8278, state: "Goa", country: "IN" };
  assert.equal(to(panaji), "in_cpgrams");
  assert.equal(to(panaji, { category: "garbage" }), "in_swachhata");
  assert.equal(to({ state: "Jammu and Kashmir", country: "IN" }), "in_cpgrams");
  assert.equal(to({ state: "Andaman and Nicobar Islands", country: "IN" }), "in_cpgrams");
});

test("without a geocoded place the words are used, and nothing is guessed", () => {
  assert.equal(to({ text: "Near Delhi Public School, Kothrud, Pune" }), "pune_pmc");
  assert.equal(to({ text: "main road, Odisha" }), "odisha_jana_sunani");
  assert.equal(to({ text: "near the big temple" }), null);
  assert.equal(to({ lat: 51.5, lng: -0.12, state: "England", country: "GB", text: "Pune Road" }), null);
});

test("channel data is consistent with the router and the database", () => {
  assert.equal(CHANNELS.length, 66);
  for (const c of CHANNELS) if (c.level === "city") assert.ok(CITIES.some((x) => x.name === c.city && x.state === c.state), c.city);
  for (const id of ["in_cpgrams", "in_swachhata", "karnataka_ipgrs", "pune_pmc", "pune_pmc_flex_hoarding", "patna_patna_municipal_corporation"]) assert.ok(channelById(id), id);
  const dir = new URL("../../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
  for (const c of CHANNELS) assert.ok(sql.includes(`('${c.id}',`), `${c.id} is not registered as a portal`);
});
