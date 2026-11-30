import { test } from "node:test";
import assert from "node:assert/strict";
import { clock, meterLevel } from "../src/lib/recorderMath.ts";
import { otpErrorKey } from "../src/lib/errors.ts";
import { parseMove, safeJson } from "../src/components/mapMessage.ts";
import { isRtl } from "../src/i18n/direction.ts";

test("clock formats milliseconds as m:ss", () => {
  assert.equal(clock(12000), "0:12");
  assert.equal(clock(28000), "0:28");
  assert.equal(clock(61000), "1:01");
  assert.equal(clock(-5), "0:00");
});

test("meterLevel maps dB to 0..1 and is null without a reading", () => {
  assert.equal(meterLevel(-60), 0);
  assert.equal(meterLevel(0), 1);
  assert.equal(meterLevel(-30), 0.5);
  assert.equal(meterLevel(-120), 0);
  assert.equal(meterLevel(undefined), null);
  assert.equal(meterLevel(NaN), null);
});

test("parseMove accepts only finite in-range coordinates", () => {
  assert.deepEqual(parseMove('{"lat":12.9,"lng":77.6}'), { lat: 12.9, lng: 77.6 });
  assert.equal(parseMove('{"lat":91,"lng":0}'), null);
  assert.equal(parseMove('{"lat":"1","lng":0}'), null);
  assert.equal(parseMove("not json"), null);
  assert.equal(parseMove(null), null);
});

test("safeJson cannot close a script block", () => {
  assert.ok(!safeJson("</script><b>").includes("<"));
  assert.equal(JSON.parse(safeJson("a</b>")), "a</b>");
});

test("otpErrorKey gives a friendly message for every send-otp failure", () => {
  assert.equal(otpErrorKey(409, "request_closed"), "otp.requestClosed");
  assert.equal(otpErrorKey(502, "worker_unreachable"), "otp.workerUnreachable");
  assert.equal(otpErrorKey(503, "auth_unavailable"), "otp.workerUnreachable");
  assert.equal(otpErrorKey(413, "payload_too_large"), "home.error");
  assert.equal(otpErrorKey(undefined, undefined), "home.error");
});

test("Urdu, Kashmiri and Sindhi are right-to-left", () => {
  for (const l of ["ur", "ks", "sd"]) assert.ok(isRtl(l), l);
  for (const l of ["en", "hi", "ta"]) assert.ok(!isRtl(l), l);
});

import { describeError } from "../src/lib/errors.ts";
const t = ((k: string) => k) as never;
test("describeError maps converse failures to friendly messages", () => {
  const err = (status: number, code?: string) => Object.assign(new Error("x"), { name: "ConverseError", status, code });
  assert.equal(describeError(err(429, "rate_limited"), t), "errors.dailyLimit");
  assert.equal(describeError(err(503, "provider_busy"), t), "errors.busy");
  assert.equal(describeError(err(503, "auth_unavailable"), t), "errors.busy");
  assert.equal(describeError(err(500), t), "home.error");
});

test("otpErrorKey maps Postgres answer errors", () => {
  assert.equal(otpErrorKey(undefined, "invalid_answer"), "needsYou.invalid");
  assert.equal(otpErrorKey(undefined, "request_closed"), "otp.requestClosed");
});
