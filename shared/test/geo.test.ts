import { test } from "node:test";
import assert from "node:assert/strict";
import { GeoLocation, inBengaluru, portalForCity, portalForCoordinates, portalForLocation, wardAt } from "../src/index.ts";
import { BENGALURU_WARDS } from "../src/data/bengaluruWards.ts";

const HOSUR = { lat: 12.7409, lng: 77.8253 };
const RAMANAGARA = { lat: 12.7209, lng: 77.2816 };
const ANEKAL = { lat: 12.7107, lng: 77.6963 };
const INSIDE: [string, number, number][] = [
  ["Indiranagar", 12.9784, 77.6408], ["MG Road", 12.9756, 77.6068], ["Majestic", 12.9767, 77.5713], ["Domlur", 12.9609, 77.6387],
  ["Koramangala", 12.9352, 77.6245], ["Jayanagar", 12.9308, 77.5838], ["Whitefield", 12.9698, 77.75], ["Yelahanka", 13.1007, 77.5963],
  ["Banashankari", 12.9255, 77.5468], ["Bellandur", 12.9304, 77.6784],
];

test("data: 198 wards with rings, bundle stays small", () => {
  assert.equal(BENGALURU_WARDS.length, 198);
  assert.ok(BENGALURU_WARDS.every(([no, name, rings]) => no > 0 && name && rings.length > 0 && rings.every((r) => r.length >= 6)));
});

test("inside the city routes to Karnataka iPGRS", () => {
  for (const [name, lat, lng] of INSIDE) {
    assert.equal(portalForCoordinates(lat, lng), "karnataka_ipgrs", name);
    assert.ok(wardAt(lat, lng), `${name} has a ward`);
  }
});

test("Hosur, Ramanagara and Anekal route to null", () => {
  for (const p of [HOSUR, RAMANAGARA, ANEKAL]) {
    assert.equal(inBengaluru(p.lat, p.lng), false);
    assert.equal(portalForCoordinates(p.lat, p.lng), null);
    assert.equal(wardAt(p.lat, p.lng), null);
  }
});

test("a city string never overrides coordinates; it is used only for text-only input", () => {
  assert.equal(portalForLocation({ city: "Bengaluru", ...HOSUR }), null);
  assert.equal(portalForLocation({ city: "Bangalore", lat: 0, lng: 0 }), null);
  assert.equal(portalForLocation({ city: "", lat: 12.9784, lng: 77.6408 }), "karnataka_ipgrs");
  assert.equal(portalForLocation({ city: "Bangalore" }), "karnataka_ipgrs"); // no coordinates
  assert.equal(portalForLocation({ city: "Bangalore", lat: null, lng: null }), "karnataka_ipgrs");
  assert.equal(portalForLocation({ city: "Hosur" }), null);
  assert.equal(portalForCity(" Bengaluru "), "karnataka_ipgrs"); // unchanged
});

test("wardAt names the ward Domlur lies in, with the number the iPGRS officer list uses", () => {
  const w = wardAt(12.9609, 77.6387);
  assert.equal(w?.no, 112);
  assert.match(w!.name, /domlu/i);
});

test("GeoLocation: new fields are optional and validated", () => {
  const base = { lat: 12.97, lng: 77.59, address: "x", city: "Bengaluru" };
  assert.ok(GeoLocation.safeParse(base).success);
  assert.ok(GeoLocation.safeParse({ ...base, pincode: "560001", ward: "Domlur", accuracyM: 12.5 }).success);
  assert.ok(GeoLocation.safeParse({ ...base, pincode: null, ward: null, accuracyM: null }).success);
  assert.equal(GeoLocation.safeParse({ ...base, pincode: "56001" }).success, false);
  assert.equal(GeoLocation.safeParse({ ...base, accuracyM: -1 }).success, false);
});
