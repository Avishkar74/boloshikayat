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

test("wardAt rejects NaN, null, strings, Infinity, out-of-range and swapped coordinates", () => {
  const bad: [unknown, unknown][] = [[NaN, 77.6], [12.9, NaN], [null, null], [undefined, 77.6], ["12.97", "77.59"], [Infinity, 77.6],
    [12.97, -Infinity], [91, 77.6], [12.97, 181], [77.6408, 12.9784] /* lat/lng swapped */];
  for (const [lat, lng] of bad) {
    assert.equal(wardAt(lat as number, lng as number), null, `${lat},${lng}`);
    assert.equal(inBengaluru(lat as number, lng as number), false);
    assert.equal(portalForCoordinates(lat as number, lng as number), null);
  }
});

test("a point exactly on a ward vertex or edge is inside, and never throws", () => {
  const [, , rings] = BENGALURU_WARDS[0]!;
  const ring = rings[0]!;
  const [lng, lat] = [ring[0]!, ring[1]!]; // a vertex
  assert.ok(wardAt(lat, lng), "vertex");
  const mid = [(ring[0]! + ring[2]!) / 2, (ring[1]! + ring[3]!) / 2] as const; // the middle of an edge
  assert.ok(wardAt(mid[1], mid[0]), "edge midpoint");
});

test("every ward's first vertex is inside the city (the boundary is inclusive)", () => {
  for (const [no, , rings] of BENGALURU_WARDS) assert.ok(wardAt(rings[0]![1]!, rings[0]![0]!), `ward ${no}`);
});

test("a city called constructor or __proto__ is unsupported instead of throwing", () => {
  for (const city of ["constructor", "__proto__", "toString", "hasOwnProperty"]) assert.equal(portalForCity(city), null, city);
  assert.equal(portalForCity(undefined as unknown as string), null);
  assert.equal(portalForLocation({ city: "constructor" }), null);
});

test("the city's edge belongs to the nearest ward; farther away is still outside", () => {
  assert.equal(wardAt(12.8411, 77.6449)?.name, "Begur"); // Electronics City, 1.2 km out
  assert.equal(wardAt(12.8384, 77.6652)?.name, "Begur"); // 2.3 km out
  assert.equal(wardAt(12.86, 77.786), null); // Sarjapur, 7.7 km out
});

test("points just outside the city on all sides are not routed", () => {
  for (const [lat, lng] of [[13.4, 77.6], [12.5, 77.6], [12.97, 77.2], [12.97, 78.0], [0, 0]] as const) {
    assert.equal(portalForCoordinates(lat, lng), null, `${lat},${lng}`);
  }
});
