// Web Push for Bolo Shikayat (TRD 8.1). The worker sends {title, body, url}; a tap opens that page.
self.addEventListener("push", (event) => {
  const m = event.data ? event.data.json() : {};
  event.waitUntil(self.registration.showNotification(m.title || "Bolo Shikayat", {
    body: m.body || "",
    data: { url: m.url || "/report" },
    icon: "/favicon.ico",
    tag: m.url, // one notification per complaint, replaced by the latest
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((w) => w.url.startsWith(self.location.origin));
    return open ? open.navigate(url).then((w) => w && w.focus()) : self.clients.openWindow(url);
  }));
});
