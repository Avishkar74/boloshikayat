import { forgetPushToken, savePushToken } from "./requests";

// Push on the web app (TRD 8.1): a service worker (public/sw.js) and a Web Push subscription signed with
// the VAPID public key; the worker sends with the private key. Needs HTTPS (or localhost).

const VAPID = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const bytes = (base64url: string) => {
  const raw = atob((base64url + "=".repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function pushPermission(): Promise<boolean> {
  return supported() && Notification.permission === "granted";
}

async function subscribe(): Promise<PushSubscription> {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  return (await reg.pushManager.getSubscription())
    ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(VAPID!) });
}

/** True only when this browser is subscribed and the server has the subscription. */
export async function enablePush(ask: boolean): Promise<boolean> {
  if (!supported()) return false;
  try {
    const permission = ask ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return false;
    if (!VAPID) {
      console.log("push: EXPO_PUBLIC_VAPID_PUBLIC_KEY is not set, so web push is off (in-app notices still work)");
      return false;
    }
    await savePushToken(JSON.stringify(await subscribe()), "web");
    return true;
  } catch (e) {
    console.log("push: not registered:", (e as Error).message);
    return false;
  }
}

/** Removes this browser's subscription from the server (call before signing out). Best effort. */
export async function forgetPush(): Promise<void> {
  try {
    if (!supported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration("/sw.js"))?.pushManager.getSubscription();
    if (sub) await forgetPushToken(JSON.stringify(sub));
  } catch (e) {
    console.log("push: could not forget this browser:", (e as Error).message);
  }
}

/** The service worker opens the notification's page itself (public/sw.js). It also tells the app when the
 * browser replaced the subscription, so the new one is saved. */
export function onNotificationOpen(_go: (url: string) => void): () => void {
  if (!supported()) return () => {};
  const onMessage = (e: MessageEvent) => { if (e.data?.type === "pushsubscriptionchange") void enablePush(false); };
  navigator.serviceWorker.addEventListener("message", onMessage);
  return () => navigator.serviceWorker.removeEventListener("message", onMessage);
}
