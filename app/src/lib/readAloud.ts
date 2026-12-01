import { filingPlan, type GeoLocation, type Route, type StructuredComplaint } from "@bolo/shared";
import type { TFunction } from "i18next";
import { portalName } from "./portalName.ts";

// What the app says out loud (TRD decision 37): the formatted complaint with the portal it goes to, and the call for
// an OTP. Pure; lib/voice.ts does the speaking.

/** The whole complaint and where it goes, ending with the question: labels in the user's language, the complaint itself in the English it is filed in. */
export function readBackText(t: TFunction, c: StructuredComplaint, location: GeoLocation | null, route: Route | null): string {
  const plan = filingPlan({ channelId: route?.channel.id ?? null, lat: location?.lat, lng: location?.lng, category: c.category });
  const goes = plan.who === "agent" ? "plan.agent.title" : plan.who === "you" ? "plan.you.title" : "plan.nobody.title";
  const place = location?.address || c.locationText;
  return [
    `${t("readback.description")}: ${t(`category.${c.category}`)}.`,
    c.description,
    place ? `${t("readback.location")}: ${place}.` : "",
    `${t(goes, { portal: route ? portalName(t, route.channel.id) : "" })}.`,
    t("readback.title"),
  ].filter(Boolean).join(" ");
}

type Asked = { id: number; kind: string; field: string };

/** The code request not yet said aloud, if any; each is said once. `said` remembers them. */
export function otpToAnnounce<T extends Asked>(requests: T[], said: Set<number>): T | undefined {
  const next = requests.find((r) => r.kind === "otp" && !said.has(r.id));
  if (next) said.add(next.id);
  return next;
}
