import { test } from "node:test";
import assert from "node:assert/strict";
import { routeComplaint } from "@bolo/shared";
import { otpToAnnounce, readBackLines } from "../src/lib/readAloud.ts";

const t = ((key: string, p?: { portal?: string; defaultValue?: string }) => p?.defaultValue ?? (p?.portal ? `${key} ${p.portal}` : key)) as never;
const complaint = { category: "garbage" as const, summary: "s", description: "Garbage is not collected. It smells.", severity: "medium" as const,
  locationText: "near the bus stand", anonymousRequested: false, userWords: "w" };

test("the read-back says the whole complaint, the place and the portal, then asks", () => {
  const location = { lat: 11.0183, lng: 76.9725, address: "Cross Cut Road, Coimbatore", city: "Coimbatore", state: "Tamil Nadu", country: "IN" };
  const route = routeComplaint(location, complaint);
  assert.ok(route, "Coimbatore has a portal");
  const lines = readBackLines(t, "hi", complaint, location, route);
  assert.deepEqual(lines.map((l) => l.lang), ["hi", "en", "hi", "en", "hi", "hi"]);
  assert.equal(lines[1]!.text, complaint.description);
  assert.equal(lines[3]!.text, location.address);
  assert.match(lines[4]!.text, /^plan\./);
  assert.equal(lines[5]!.text, "readback.title");
});

test("without a portal it says so, and uses the place the user named", () => {
  const lines = readBackLines(t, "en", complaint, null, null);
  assert.equal(lines[3]!.text, "near the bus stand");
  assert.equal(lines[4]!.text, "plan.nobody.title");
});

test("each code request is called out once, and only code requests", () => {
  const said = new Set<number>();
  const requests = [{ id: 1, kind: "text", field: "name" }, { id: 2, kind: "otp", field: "otp" }];
  assert.equal(otpToAnnounce(requests, said)?.id, 2);
  assert.equal(otpToAnnounce(requests, said), undefined);
  assert.equal(otpToAnnounce([...requests, { id: 3, kind: "otp", field: "otp" }], said)?.id, 3);
});
