import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePhotonReverse, photonReverseUrl, photonSearchUrl } from "../src/photon.ts";

test("reverse lookup reads address, city, pincode and locality", () => {
  const data = { features: [{ properties: { name: "7th Cross Road", locality: "Domlur 1st Stage", district: "Domluru", city: "Bengaluru", county: "Bangalore North", state: "Karnataka", postcode: "560 071", countrycode: "in" } }] };
  assert.deepEqual(parsePhotonReverse(data), {
    address: "7th Cross Road, Domluru, Bengaluru, Karnataka, 560 071", city: "Bengaluru", pincode: "560071", sublocality: "Domluru", state: "Karnataka", county: "Bangalore North", country: "IN",
  });
  assert.deepEqual(parsePhotonReverse({ features: [] }), { address: "", city: "", pincode: null, sublocality: null, state: "", county: "", country: "" });
});

test("lookup URLs carry the point and keep search inside Bengaluru", () => {
  assert.match(photonReverseUrl(12.96, 77.63), /reverse\?lat=12\.96&lon=77\.63/);
  assert.match(photonSearchUrl("mg road"), /q=mg\+road.*bbox=77\.35%2C12\.78/);
});
