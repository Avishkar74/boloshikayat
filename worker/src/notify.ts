import { LANGUAGES, type Language } from "@bolo/shared";
import { existsSync, readFileSync } from "node:fs";
import webpush from "web-push";
import type { Notifier, PushMessage, PushToken } from "./types.ts";

// Push notifications (TRD 8.1). One Notifier per channel, chosen by the token's platform:
// Expo's push service for the Android and iOS app, Web Push (VAPID) for the web app.

type Log = (m: string) => void;

export class ExpoPushNotifier implements Notifier {
  private readonly accessToken?: string;
  constructor(accessToken?: string) {
    this.accessToken = accessToken;
  }
  async send(tokens: PushToken[], m: PushMessage): Promise<void> {
    if (!tokens.length) return;
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json", ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}) },
      body: JSON.stringify(tokens.map((t) => ({ to: t.token, title: m.title, body: m.body, data: { url: m.url }, sound: "default", priority: "high" }))),
    });
    if (!res.ok) throw new Error(`expo push: HTTP ${res.status}`);
  }
}

export class WebPushNotifier implements Notifier {
  private readonly vapid: { subject: string; publicKey: string; privateKey: string };
  constructor(vapid: { subject: string; publicKey: string; privateKey: string }) {
    this.vapid = vapid;
  }
  async send(tokens: PushToken[], m: PushMessage): Promise<void> {
    await Promise.all(tokens.map((t) => webpush.sendNotification(JSON.parse(t.token), JSON.stringify(m), { vapidDetails: this.vapid, TTL: 3600 })));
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
    await Promise.all(groups.filter(([, list]) => list.length).map(async ([platform, list]) => {
      const n = this.byPlatform[platform];
      if (!n) return this.log(`push: ${platform} not configured, ${list.length} device(s) skipped`);
      await n.send(list, m).catch((e) => this.log(`push (${platform}) failed: ${(e as Error).message}`));
    }));
  }
}

export function createNotifier(env: (name: string) => string, log?: Log): Notifier {
  const [publicKey, privateKey] = [env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY")];
  return new PushNotifier({
    native: new ExpoPushNotifier(env("EXPO_ACCESS_TOKEN") || undefined),
    web: publicKey && privateKey ? new WebPushNotifier({ subject: env("VAPID_SUBJECT") || "mailto:admin@bolo.test", publicKey, privateKey }) : undefined,
  }, log);
}

// Notification text comes from the app's translations (the "push" namespace), so it is in the user's language.
const I18N = new URL("../../app/src/i18n/", import.meta.url);
type PushKey = "needsInfo" | "otp" | "otpPractice" | "done" | "failed";

export function pushMessage(language: Language | string, key: PushKey, url: string): PushMessage {
  const load = (l: string) => {
    const file = new URL(`${l}.json`, I18N);
    return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")).push ?? {}) as Record<string, string> : {};
  };
  const en = load("en");
  const text = (LANGUAGES as readonly string[]).includes(language) && language !== "en" ? { ...en, ...load(language) } : en;
  return { title: text[`${key}Title`] ?? key, body: text[`${key}Body`] ?? "", url };
}
