import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanNumberInput, cooldownLeft, errorKey, mapFirebaseError, mapLinkError, PhoneAuthError, toE164India } from "../src/lib/phoneShared.ts";

test("toE164India accepts common Indian formats and rejects the rest", () => {
  for (const ok of ["9876543210", "+91 98765 43210", "09876543210", "91-9876543210", "+919876543210"]) assert.equal(toE164India(ok), "+919876543210", ok);
  for (const bad of ["", "12345", "5876543210", "+14155550100", "98765432101"]) assert.equal(toE164India(bad), null, bad);
});

test("cleanNumberInput keeps at most 10 digits and drops a pasted country prefix", () => {
  assert.equal(cleanNumberInput("+91 98765 43210"), "9876543210");
  assert.equal(cleanNumberInput("09876543210"), "9876543210");
  assert.equal(cleanNumberInput("98a76"), "9876");
  assert.equal(cleanNumberInput("987654321012345"), "9876543210");
});

test("cooldownLeft counts down from 30 seconds", () => {
  assert.equal(cooldownLeft(null, 1000), 0);
  assert.equal(cooldownLeft(0, 0), 30);
  assert.equal(cooldownLeft(0, 12_500), 18);
  assert.equal(cooldownLeft(0, 30_000), 0);
  assert.equal(cooldownLeft(0, 99_000), 0);
});

test("Firebase and link-phone errors map to translatable codes", () => {
  assert.equal(mapFirebaseError({ code: "auth/invalid-verification-code" }).code, "invalid_code");
  assert.equal(mapFirebaseError({ code: "auth/too-many-requests" }).code, "too_many_requests");
  assert.equal(mapFirebaseError({ code: "auth/invalid-phone-number" }).code, "invalid_number");
  assert.equal(mapFirebaseError({ code: "auth/network-request-failed" }).code, "network");
  assert.equal(mapFirebaseError({ code: "auth/whatever" }).code, "failed");
  assert.equal(mapFirebaseError(new PhoneAuthError("code_expired")).code, "code_expired");
  assert.equal(mapLinkError({ error: "rate_limited" }).code, "rate_limited");
  assert.equal(mapLinkError(null).code, "failed");
  assert.equal(errorKey(new Error("x")), "phone.error.failed");
});
