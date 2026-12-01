import { filingPlan, type GeoLocation, type Language, type Route, type StructuredComplaint } from "@bolo/shared";
import type { TFunction } from "i18next";
import { portalName } from "./portalName.ts";

// What the app says out loud (TRD decision 37): the formatted complaint with the portal it goes to, and the call for
// an OTP. Pure; lib/voice.ts does the speaking.

/** One piece to say: the words and the language they are in. */
export type Line = { text: string; lang: Language };

/** The whole complaint and where it goes: labels in the user's language, the complaint itself in the English it is filed in. */
export function readBackLines(t: TFunction, lang: Language, c: StructuredComplaint, location: GeoLocation | null, route: Route | null): Line[] {
  const plan = filingPlan({ channelId: route?.channel.id ?? null, lat: location?.lat, lng: location?.lng, category: c.category });
  const goes = plan.who === "agent" ? "plan.agent.title" : plan.who === "you" ? "plan.you.title" : "plan.nobody.title";
  const place = location?.address || c.locationText;
  const say = (text: string): Line => ({ text, lang });
  return [
    say(`${t("readback.description")}: ${t(`category.${c.category}`)}.`),
    { text: c.description, lang: "en" },
    ...(place ? [say(t("readback.location")), { text: place, lang: "en" } as Line] : []),
    say(t(goes, { portal: route ? portalName(t, route.channel.id) : "" })),
    say(t("readback.title")),
  ];
}

type Asked = { id: number; kind: string; field: string };

/** The code request not yet said aloud, if any; each is said once. `said` remembers them. */
export function otpToAnnounce<T extends Asked>(requests: T[], said: Set<number>): T | undefined {
  const next = requests.find((r) => r.kind === "otp" && !said.has(r.id));
  if (next) said.add(next.id);
  return next;
}
