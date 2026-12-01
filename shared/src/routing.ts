import type { Category } from "./complaint.ts";
import { CHANNELS } from "./data/channels.ts";
import { inBengaluru } from "./geo.ts";

// Chooses where a complaint belongs, from its place and what it is about (TRD decision 31). The channels come
// from the coverage sheet. Order: the city's channel, else the state's, else a national one. Only Karnataka
// iPGRS in Bengaluru has an automated filer; every other choice is handed to the user with the text prepared.

export type Channel = {
  id: string;
  level: string; // "national" | "state" | "ut" | "city"
  state: string;
  city: string;
  name: string;
  url: string;
  type: string;
  covers: string;
  login: string; // "yes" | "no" | "unknown"
  steps: string; // what only a person can do there, e.g. "Captcha + OTP"
  verdict: string;
};

export type RoutePlace = {
  lat?: number | null;
  lng?: number | null;
  state?: string | null;
  city?: string | null;
  county?: string | null;
  country?: string | null; // ISO code from the geocoder, e.g. "IN"
  text?: string | null; // the place in words, used when there are no usable coordinates
};

export type Route = { channel: Channel; assisted: boolean };

/** Categories the worker can fill on iPGRS; worker/test keeps this equal to its classification table. */
export const ASSISTED_CATEGORIES: readonly Category[] = ["pothole"];

const BY_ID = new Map(CHANNELS.map((c) => [c.id, c]));
export const channelById = (id: string | null | undefined): Channel | null => (id ? BY_ID.get(id) ?? null : null);

// shortcut: a city is its geocoder name or a circle around its centre; use boundary polygons (as Bengaluru
// does) for a city once it gets an automated filer. Bengaluru is decided by its ward polygons.
export const CITIES: readonly { name: string; state: string; aliases: string[]; lat: number; lng: number; km: number }[] = [
  { name: "Mumbai", state: "Maharashtra", aliases: ["mumbai", "bombay"], lat: 19.076, lng: 72.8777, km: 12 },
  { name: "Pune", state: "Maharashtra", aliases: ["pune", "poona"], lat: 18.5204, lng: 73.8567, km: 12 },
  { name: "Pimpri-Chinchwad", state: "Maharashtra", aliases: ["pimpri", "chinchwad"], lat: 18.6298, lng: 73.7997, km: 8 },
  { name: "Delhi", state: "Delhi", aliases: ["delhi"], lat: 28.6139, lng: 77.209, km: 20 },
  { name: "Bengaluru", state: "Karnataka", aliases: ["bengaluru", "bangalore"], lat: 12.9716, lng: 77.5946, km: 0 },
  { name: "Hyderabad", state: "Telangana", aliases: ["hyderabad", "secunderabad"], lat: 17.385, lng: 78.4867, km: 18 },
  { name: "Chennai", state: "Tamil Nadu", aliases: ["chennai", "madras"], lat: 13.0827, lng: 80.2707, km: 15 },
  { name: "Kolkata", state: "West Bengal", aliases: ["kolkata", "calcutta"], lat: 22.5726, lng: 88.3639, km: 12 },
  { name: "Ahmedabad", state: "Gujarat", aliases: ["ahmedabad", "ahmadabad"], lat: 23.0225, lng: 72.5714, km: 14 },
  { name: "Surat", state: "Gujarat", aliases: ["surat"], lat: 21.1702, lng: 72.8311, km: 12 },
  { name: "Jaipur", state: "Rajasthan", aliases: ["jaipur"], lat: 26.9124, lng: 75.7873, km: 14 },
  { name: "Lucknow", state: "Uttar Pradesh", aliases: ["lucknow"], lat: 26.8467, lng: 80.9462, km: 14 },
  { name: "Bhopal", state: "Madhya Pradesh", aliases: ["bhopal"], lat: 23.2599, lng: 77.4126, km: 12 },
  { name: "Indore", state: "Madhya Pradesh", aliases: ["indore"], lat: 22.7196, lng: 75.8577, km: 12 },
  { name: "Patna", state: "Bihar", aliases: ["patna"], lat: 25.5941, lng: 85.1376, km: 10 },
  { name: "Bhubaneswar", state: "Odisha", aliases: ["bhubaneswar"], lat: 20.2961, lng: 85.8245, km: 12 },
  { name: "Chandigarh", state: "Chandigarh", aliases: ["chandigarh"], lat: 30.7333, lng: 76.7794, km: 8 },
  { name: "Kochi", state: "Kerala", aliases: ["kochi", "cochin", "ernakulam"], lat: 9.9312, lng: 76.2673, km: 12 },
  { name: "Coimbatore", state: "Tamil Nadu", aliases: ["coimbatore"], lat: 11.0168, lng: 76.9558, km: 12 },
  { name: "Visakhapatnam", state: "Andhra Pradesh", aliases: ["visakhapatnam", "vizag"], lat: 17.6868, lng: 83.2185, km: 14 },
];

const STATES = [...new Set(CHANNELS.map((c) => c.state).filter(Boolean))];
const STATE_ALIASES: Record<string, string> = { "national capital territory of delhi": "delhi", orissa: "odisha", pondicherry: "puducherry", uttaranchal: "uttarakhand" };

const plain = (s: string) => ` ${s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()} `
  .replace(" navi mumbai ", " navimumbai "); // a different city, with its own corporation
const stateKey = (s: string) => { const k = plain(s).trim(); return STATE_ALIASES[k] ?? k; };
const stateNamed = (s: string | null | undefined): string => (s ? STATES.find((x) => stateKey(x) === stateKey(s)) ?? "" : "");

/** Where a name is mentioned last: addresses end with the city and state, so "Delhi Public School, Pune" is Pune. */
function lastMentioned<T>(text: string, items: readonly T[], names: (item: T) => string[]): T | undefined {
  const t = plain(text);
  let best: T | undefined, at = -1;
  for (const item of items) {
    for (const n of names(item)) {
      const i = t.lastIndexOf(plain(n));
      if (i > at) { best = item; at = i; }
    }
  }
  return best;
}

const hasPoint = (p: RoutePlace): p is RoutePlace & { lat: number; lng: number } =>
  typeof p.lat === "number" && typeof p.lng === "number" && Number.isFinite(p.lat) && Number.isFinite(p.lng);

function km(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * rad) / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(((bLng - aLng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** The state and, when it is one of the listed cities, the city. Empty strings when unknown. */
export function locate(p: RoutePlace): { state: string; city: string } {
  if (hasPoint(p) && inBengaluru(p.lat, p.lng)) return { state: "Karnataka", city: "Bengaluru" };
  let state = stateNamed(p.state);
  const inState = CITIES.filter((c) => !state || c.state === state);
  let city = [p.city, p.county].map((f) => (f ? lastMentioned(f, inState, (c) => c.aliases) : undefined)).find(Boolean);
  if (!city && hasPoint(p)) {
    city = inState.map((c) => ({ c, d: km(p.lat, p.lng, c.lat, c.lng) }))
      .filter((x) => x.d <= x.c.km).sort((a, b) => a.d / a.c.km - b.d / b.c.km)[0]?.c;
  }
  // The words are only trusted when the geocoder gave no state (no coordinates, or the lookup failed).
  if (!state && !city && p.text) {
    city = lastMentioned(p.text, CITIES, (c) => c.aliases);
    if (!city) state = lastMentioned(p.text, STATES, (s) => [s]) ?? "";
  }
  return { state: city?.state ?? state, city: city?.name ?? "" };
}

type About = { category: Category; summary?: string | null; description?: string | null };

// Channels that take only some complaints.
const NARROW: Record<string, (a: About, words: string) => boolean> = {
  pune_pmc_flex_hoarding: (_a, words) => /\b(flex|hoardings?|banners?)\b/i.test(words),
  patna_patna_municipal_corporation: (a) => a.category === "garbage" || a.category === "illegal_dumping",
};
const SANITATION: readonly Category[] = ["garbage", "drainage", "sewage", "illegal_dumping"];
const CENTRAL = /\b(passport|railways?|income tax|pension|provident fund|epfo|post office|central government|telecom)\b/i;
const CIVIC = /civic|local bod|roads|sanitation|garbage|streetlight|sewage|drain|pothole|urban/i;
const typeRank = (type: string) => (type.startsWith("WhatsApp") ? 2 : type.includes("Helpline") ? 1 : 0);

/** Whether the agent files on this channel itself (and submits once the user allows it): every web portal in the
 * coverage sheet (TRD decision 36). iPGRS potholes in Bengaluru use the tested script, the rest the AI browser agent;
 * chat-only channels are filed by the user. */
export const isAssisted = (channelId: string | null): boolean =>
  !!channelId && /portal/i.test(BY_ID.get(channelId)?.type ?? "");

export function routeComplaint(place: RoutePlace, about: About): Route | null {
  if (place.country && place.country.toUpperCase() !== "IN") return null;
  const words = `${about.summary ?? ""} ${about.description ?? ""}`;
  const route = (channel: Channel): Route => ({
    channel,
    assisted: isAssisted(channel.id),
  });
  if (about.category === "other" && CENTRAL.test(words)) return route(BY_ID.get("in_cpgrams")!);

  const { state, city } = locate(place);
  if (!state) return null; // we would only be guessing

  const open = (c: Channel) => "ABC".includes(c.verdict) && (NARROW[c.id]?.(about, words) ?? true);
  const score = (c: Channel) => (NARROW[c.id] ? 2 : CIVIC.test(c.covers) ? 1 : 0);
  const best = (list: Channel[]) => list.filter(open)
    .sort((a, b) => score(b) - score(a) || a.verdict.localeCompare(b.verdict) || typeRank(a.type) - typeRank(b.type))[0];

  const found = (city ? best(CHANNELS.filter((c) => c.level === "city" && c.city === city)) : undefined)
    ?? best(CHANNELS.filter((c) => (c.level === "state" || c.level === "ut") && c.state === state));
  return route(found ?? BY_ID.get(SANITATION.includes(about.category) ? "in_swachhata" : "in_cpgrams")!);
}
