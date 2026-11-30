import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wardAt } from "@bolo/shared";
import { BENGALURU_WARDS } from "../../shared/src/data/bengaluruWards.ts";
import { pickOfficer } from "../src/portals/ipgrs/form.ts";

// No browser needed: pure officer matching, plus a check of the ward polygons against the recorded officer list.

test("pickOfficer prefers the ward number, then the stored ward name, then the address text", () => {
  const opts = [
    { value: "1", text: "Assistant Executive Engineer-BBMP -87-HAL Airport-Bengaluru Urban" },
    { value: "2", text: "Assistant Executive Engineer-BBMP -112-Domluru-Bengaluru Urban" },
    { value: "3", text: "Assistant Executive Engineer-BBMP -54-Hoodi-Bengaluru Urban" },
    { value: "4", text: "Senior Health Inspector-BBMP -112-Domluru-Bengaluru Urban" },
  ];
  const role = "Assistant Executive Engineer";
  // the number wins even when the address text names another ward
  assert.equal(pickOfficer(opts, role, "near HAL Airport", { no: 112 })?.value, "2");
  // stored name with a different spelling of the same ward ("Hudi" is not "Hoodi", "Domlur" is "Domluru")
  assert.equal(pickOfficer(opts, role, "somewhere", { name: "Domlur" })?.value, "2");
  assert.equal(pickOfficer(opts, role, "somewhere", { no: 999, name: "Hoodi" })?.value, "3");
  // a number or name that is unknown falls back to the address text, and then to nothing
  assert.equal(pickOfficer(opts, role, "HAL Airport road", { no: 999, name: "Nowhere" })?.value, "1");
  assert.equal(pickOfficer(opts, role, "somewhere", { no: 999, name: "Nowhere" }), null);
  assert.equal(pickOfficer(opts, role, "somewhere", { no: null, name: null }), null);
  // only officers of the requested role
  assert.equal(pickOfficer(opts, "Senior Health Inspector", "x", { no: 112 })?.value, "4");
});

test("every ward polygon has an officer in the recorded iPGRS list under the same number", () => {
  const html = readFileSync(new URL("../fixtures/ipgrs/step2-filled.html", import.meta.url), "utf8");
  const numbers = new Set([...html.matchAll(/Assistant Executive Engineer\s*-\s*BBMP\s*-\s*(\d+)\s*-/g)].map((m) => Number(m[1])));
  const missing = BENGALURU_WARDS.map(([no]) => no).filter((no) => !numbers.has(no));
  assert.deepEqual(missing, []);
});

test("Domlur coordinates pick the Domluru officer from the recorded list", () => {
  const html = readFileSync(new URL("../fixtures/ipgrs/step2-filled.html", import.meta.url), "utf8");
  const options = [...html.matchAll(/Assistant Executive Engineer-BBMP -\d+-[^<"\\]+?-Bengaluru Urban/g)].map((m, i) => ({ value: String(i + 1), text: m[0] }));
  const ward = wardAt(12.9609, 77.6387)!;
  assert.match(pickOfficer(options, "Assistant Executive Engineer", "", { no: ward.no })!.text, /-112-Domluru-/);
});
