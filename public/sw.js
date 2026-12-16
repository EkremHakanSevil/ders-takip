// Uygulama dosyalarini saklar (internetsiz acilis) ve bildirimleri gosterir.
importScripts("/shell.js"); // self.SHELL = { version, files }; scripts/stamp.mjs uretir

const CACHE = `ders-takip-${self.SHELL.version}`;

async function fill() {
  const cache = await caches.open(CACHE);
  await cache.addAll(self.SHELL.files.map((url) => new Request(url, { cache: "reload" })));
  await self.skipWaiting();
}

async function dropOld() {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
  await self.clients.claim();
}

async function fromCache(request) {
  const key = request.mode === "navigate" ? "/" : new URL(request.url).pathname;
  const cache = await caches.open(CACHE);
  return (await cache.match(key)) ?? fetch(request);
}

self.addEventListener("install", (e) => e.waitUntil(fill()));
self.addEventListener("activate", (e) => e.waitUntil(dropOld()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  e.respondWith(fromCache(e.request));
});

self.addEventListener("push", (e) => {
  // iOS her push icin gorunur bildirim ister; icerik okunamasa da bir sey gosterilir.
  let data = {};
  try {
    data = e.data?.json() ?? {};
  } catch {}
  e.waitUntil(
    self.registration.showNotification(data.title ?? "Ders Takip", {
      body: data.body ?? "Uygulamayı aç",
      icon: "/icon-180.png",
      data: { url: data.url ?? "/" },
    }),
  );
});

async function openApp(url) {
  const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (!open) return self.clients.openWindow(url);
  open.postMessage({ url });
  return open.focus();
}

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(openApp(e.notification.data.url));
});
