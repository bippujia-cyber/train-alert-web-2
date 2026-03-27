const CACHE_NAME = "train-alert-static-v1";
const STATIC_ASSETS = ["./", "./index.html", "./style.css", "./app.js", "./manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(caches.match(event.request).then((res) => res || fetch(event.request)));
});

self.addEventListener("push", (event) => {
  const defaultPayload = {
    title: "乗り過ごし防止アラート",
    body: "目的地が近い可能性があります。確認してください。",
  };
  let payload = defaultPayload;
  if (event.data) {
    try {
      payload = { ...defaultPayload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || defaultPayload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: "train-stop-alert-push",
      renotify: true,
      data: payload.url || "./",
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data || "./";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) return client.focus();
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
