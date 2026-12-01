import { test } from "node:test";
import assert from "node:assert/strict";
import { routeComplaint } from "@bolo/shared";
import { otpToAnnounce, readBackText } from "../src/lib/readAloud.ts";

const t = ((key: string, p?: { portal?: string; defaultValue?: string }) => p?.defaultValue ?? (p?.portal ? `${key} ${p.portal}` : key)) as never;
const complaint = { category: "garbage" as const, summary: "s", description: "Garbage is not collected. It smells.", severity: "medium" as const,
  locationText: "near the bus stand", anonymousRequested: false, userWords: "w" };

test("the read-back says the whole complaint, the place and the portal, then asks", () => {
  const location = { lat: 11.0183, lng: 76.9725, address: "Cross Cut Road, Coimbatore", city: "Coimbatore", state: "Tamil Nadu", country: "IN" };
  const route = routeComplaint(location, complaint);
  assert.ok(route, "Coimbatore has a portal");
  const said = readBackText(t, complaint, location, route);
  const parts = [complaint.description, location.address, `plan.agent.title ${route.channel.name}`, "readback.title"].map((p) => said.indexOf(p));
  assert.ok(parts.every((at, i) => at >= 0 && at > (parts[i - 1] ?? -1)), said);
});

test("without a portal it says so, and uses the place the user named", () => {
  const said = readBackText(t, complaint, null, null);
  assert.match(said, /near the bus stand\. plan\.nobody\.title\. readback\.title$/);
});

test("each code request is called out once, and only code requests", () => {
  const said = new Set<number>();
  const requests = [{ id: 1, kind: "text", field: "name" }, { id: 2, kind: "otp", field: "otp" }];
  assert.equal(otpToAnnounce(requests, said)?.id, 2);
  assert.equal(otpToAnnounce(requests, said), undefined);
  assert.equal(otpToAnnounce([...requests, { id: 3, kind: "otp", field: "otp" }], said)?.id, 3);
});
