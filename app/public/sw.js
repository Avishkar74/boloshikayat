// Web Push for Bolo Shikayat (TRD 8.1). The worker sends {title, body, url, tag}; a tap opens that page.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Only in-app paths: one leading "/", never "//host".
const safePath = (u) => (typeof u === "string" && /^\/(?!\/)/.test(u) ? u : "/report");

self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = {};
  }
  event.waitUntil(self.registration.showNotification(m.title || "Bolo Shikayat", {
    body: m.body || "",
    data: { url: safePath(m.url) },
    icon: "/favicon.ico",
    tag: m.tag || m.url, // one notification per complaint and event, replaced by the latest of the same kind
    renotify: true,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(safePath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => w.url.startsWith(self.location.origin));
    return open ? open.navigate(url).then((w) => w && w.focus()) : self.clients.openWindow(url);
  }));
});

// The browser rotated the subscription: subscribe again with the same key and tell the app, which saves it
// (the worker cannot: only the signed-in app may register a token).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    const old = event.oldSubscription;
    const key = (old && old.options && old.options.applicationServerKey) || (event.newSubscription && event.newSubscription.options.applicationServerKey);
    const sub = event.newSubscription || (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
    if (!sub) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    windows.forEach((w) => w.postMessage({ type: "pushsubscriptionchange", subscription: sub.toJSON() }));
  })().catch(() => {}));
});
