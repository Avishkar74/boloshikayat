import { LANGUAGES, type Language } from "@bolo/shared";
import { existsSync, readFileSync } from "node:fs";
import webpush from "web-push";
import type { Notifier, PushMessage, PushToken } from "./types.ts";

// Push notifications (TRD 8.1). One Notifier per channel, chosen by the token's platform:
// Expo's push service for the Android and iOS app, Web Push (VAPID) for the web app.
// A channel that learns a token is dead (Expo DeviceNotRegistered, web 404/410) reports it through onDead.

type Log = (m: string) => void;
export type OnDead = (tokens: string[]) => Promise<void>;
type FetchFn = typeof fetch;

const EXPO_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_BATCH = 100;
export const OTP_TTL_SECONDS = 120;

type ExpoTicket = { status?: string; id?: string; message?: string; details?: { error?: string } };

export class ExpoPushNotifier implements Notifier {
  private readonly accessToken?: string;
  private readonly fetchFn: FetchFn;
  private readonly onDead?: OnDead;
  private readonly log: Log;
  constructor(accessToken?: string, opts: { fetch?: FetchFn; onDead?: OnDead; log?: Log } = {}) {
    this.accessToken = accessToken;
    this.fetchFn = opts.fetch ?? fetch;
    this.onDead = opts.onDead;
    this.log = opts.log ?? console.log;
  }
  async send(tokens: PushToken[], m: PushMessage): Promise<void> {
    for (let i = 0; i < tokens.length; i += EXPO_BATCH) {
      await this.sendBatch(tokens.slice(i, i + EXPO_BATCH), m).catch((e) => this.log(`push (expo) batch failed: ${(e as Error).message}`));
    }
  }
  private async sendBatch(tokens: PushToken[], m: PushMessage): Promise<void> {
    const data: Record<string, unknown> = { url: m.url };
    if (m.tag) data.tag = m.tag; // the app / OS can replace an older notice with the same tag
    const res = await this.fetchFn(EXPO_URL, {
      method: "POST",
      headers: { "content-type": "application/json", ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}) },
      body: JSON.stringify(tokens.map((t) => ({
        to: t.token, title: m.title, body: m.body, data, sound: "default", priority: "high",
        channelId: m.channel ?? "status",
        ...(m.ttl ? { ttl: m.ttl } : {}),
      }))),
    });
    if (!res.ok) throw new Error(`expo push: HTTP ${res.status}`);
    const json = (await res.json().catch(() => null)) as { data?: ExpoTicket[] } | null;
    const tickets = Array.isArray(json?.data) ? json.data : [];
    const dead: string[] = [];
    tickets.forEach((ticket, i) => {
      if (ticket?.status !== "error") return;
      const token = tokens[i]?.token;
      if (ticket.details?.error === "DeviceNotRegistered" && token) dead.push(token);
      else this.log(`push (expo) ticket ${i} error: ${ticket.details?.error ?? ticket.message ?? "unknown"}`);
    });
    if (dead.length) {
      this.log(`push (expo): dropping ${dead.length} dead token(s)`);
      await this.onDead?.(dead).catch((e) => this.log(`push: could not drop dead tokens: ${(e as Error).message}`));
    }
  }
}

type WebSend = (subscription: webpush.PushSubscription, payload: string, options: webpush.RequestOptions) => Promise<unknown>;

export class WebPushNotifier implements Notifier {
  private readonly vapid: { subject: string; publicKey: string; privateKey: string };
  private readonly sendFn: WebSend;
  private readonly onDead?: OnDead;
  private readonly log: Log;
  constructor(vapid: { subject: string; publicKey: string; privateKey: string }, opts: { send?: WebSend; onDead?: OnDead; log?: Log } = {}) {
    this.vapid = vapid;
    this.sendFn = opts.send ?? ((s, p, o) => webpush.sendNotification(s, p, o));
    this.onDead = opts.onDead;
    this.log = opts.log ?? console.log;
  }
  async send(tokens: PushToken[], m: PushMessage): Promise<void> {
    const payload = JSON.stringify(m);
    const options = { vapidDetails: this.vapid, TTL: m.ttl ?? 3600, urgency: m.urgent ? "high" as const : "normal" as const };
    const dead: string[] = [];
    const results = await Promise.allSettled(tokens.map(async (t) => {
      let subscription: webpush.PushSubscription;
      try {
        subscription = JSON.parse(t.token);
      } catch {
        dead.push(t.token); // not a subscription at all: it can never work
        throw new Error("unparseable web push token");
      }
      try {
        await this.sendFn(subscription, payload, options);
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) dead.push(t.token);
        throw e;
      }
    }));
    results.forEach((r) => { if (r.status === "rejected") this.log(`push (web) failed: ${(r.reason as Error)?.message ?? r.reason}`); });
    if (dead.length) await this.onDead?.(dead).catch((e) => this.log(`push: could not drop dead tokens: ${(e as Error).message}`));
  }
}

/** Sends to every device of the user; a failing channel is logged, never fails the filing. */
export class PushNotifier implements Notifier {
  private readonly byPlatform: Record<string, Notifier | undefined>;
  private readonly log: Log;
  constructor(byPlatform: Record<string, Notifier | undefined>, log: Log = console.log) {
    this.byPlatform = byPlatform;
    this.log = log;
  }
  async send(tokens: PushToken[], m: PushMessage): Promise<void> {
    const groups = [["web", tokens.filter((t) => t.platform === "web")], ["native", tokens.filter((t) => t.platform !== "web")]] as const;
    await Promise.allSettled(groups.filter(([, list]) => list.length).map(async ([platform, list]) => {
      const n = this.byPlatform[platform];
      if (!n) return this.log(`push: ${platform} not configured, ${list.length} device(s) skipped`);
      await n.send(list, m).catch((e) => this.log(`push (${platform}) failed: ${(e as Error).message}`));
    }));
  }
}

export function createNotifier(env: (name: string) => string, log: Log = console.log, onDead?: OnDead): Notifier {
  const [publicKey, privateKey] = [env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY")];
  const production = env("NODE_ENV") === "production";
  let subject = env("VAPID_SUBJECT");
  if (publicKey && privateKey && !subject) {
    if (production) log("push: VAPID_SUBJECT is not set (mailto: or https: contact), so web push is off in production");
    else subject = "https://localhost"; // development only; push services may reject it
  }
  return new PushNotifier({
    native: new ExpoPushNotifier(env("EXPO_ACCESS_TOKEN") || undefined, { onDead, log }),
    web: publicKey && privateKey && subject ? new WebPushNotifier({ subject, publicKey, privateKey }, { onDead, log }) : undefined,
  }, log);
}

// Notification text comes from the app's translations (the "push" namespace), so it is in the user's language.
const I18N = new URL("../../app/src/i18n/", import.meta.url);
type PushKey = "needsInfo" | "approval" | "otp" | "otpPractice" | "done" | "submitted" | "failed" | "noAnswer";

export function pushMessage(language: Language | string, key: PushKey, url: string, opts: { reason?: string } = {}): PushMessage {
  const load = (l: string) => {
    const file = new URL(`${l}.json`, I18N);
    type Pack = { push?: Record<string, string>; reasons?: Record<string, string> };
    try { return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) as Pack : {}; } catch { return {}; } // a broken pack must not stop a notification
  };
  const en = load("en");
  const own = (LANGUAGES as readonly string[]).includes(language) && language !== "en" ? load(language) : {};
  const text = { ...en.push, ...own.push };
  const reasons = { ...en.reasons, ...own.reasons };
  const isOtp = key === "otp" || key === "otpPractice";
  const complaintId = url.split("/").filter(Boolean).pop() ?? url;
  let body = text[`${key}Body`] ?? "";
  // "We could not file it" would be a guess when nobody knows whether the portal accepted it.
  const unknown = key === "failed" && opts.reason === "submit_outcome_unknown";
  if (key === "failed" && opts.reason) {
    // A short, localized reason (the same sentences the complaint screen shows), when we have one.
    const reason = reasons[opts.reason.split(":")[0]];
    if (reason) body = reason.charAt(0).toUpperCase() + reason.slice(1);
  }
  return {
    title: text[unknown ? "unknownTitle" : `${key}Title`] ?? key, body, url,
    event: key, tag: `${complaintId}:${key}`,
    channel: isOtp ? "otp" : "status",
    ...(isOtp ? { ttl: OTP_TTL_SECONDS, urgent: true } : {}),
  };
}
