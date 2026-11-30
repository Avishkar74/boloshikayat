import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeProfile, validateProfile } from "../src/lib/validation.ts";

const ok = { full_name: "Priya Sharma", mobile: "98765 43210", email: "", city: "Bengaluru", father_name: "", address: "" };

test("a real name and an Indian mobile number pass; email and city are optional", () => {
  assert.deepEqual(validateProfile(ok), {});
  assert.deepEqual(validateProfile({ ...ok, mobile: "+91 9876543210" }), {});
  assert.deepEqual(validateProfile({ ...ok, full_name: "प्रिया शर्मा" }), {});
});

test("name and mobile are required; bad values are invalid", () => {
  assert.deepEqual(validateProfile({ ...ok, full_name: "", mobile: "" }), { full_name: "required", mobile: "required" });
  assert.equal(validateProfile({ ...ok, father_name: "R2-D2" }).father_name, "invalid"); // optional, but checked when given
  assert.equal(validateProfile({ ...ok, mobile: "12345" }).mobile, "invalid");
  assert.equal(validateProfile({ ...ok, mobile: "5876543210" }).mobile, "invalid"); // Indian mobiles start with 6-9
  assert.equal(validateProfile({ ...ok, full_name: "R2-D2" }).full_name, "invalid");
  assert.equal(validateProfile({ ...ok, email: "not-an-email" }).email, "invalid");
});

test("values are saved trimmed, mobile without +91 and spaces, empty optionals as null", () => {
  assert.deepEqual(normalizeProfile({ full_name: " Priya ", mobile: "+91 98765-43210", email: " ", city: "", father_name: " Ravi ", address: " " }),
    { full_name: "Priya", mobile: "9876543210", email: null, city: null, father_name: "Ravi", address: null });
});
