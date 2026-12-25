// Service worker for the installed Android/tablet app (PWA).
//
// The game itself is always online: everyone — installed app, phone
// browser, or desktop — connects to the same lobby server and plays in
// the same two rooms. This worker only caches the static app shell (HTML,
// hashed JS/CSS, icons) so the app opens instantly and full-screen;
// it never touches the lobby WebSocket or any game traffic, and the
// page itself is network-first so a new version is picked up at once
// whenever there is a connection.
const CACHE = "mshkhq-mrvtsym-v1";
const SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // lobby/fonts: untouched

  // Page loads: network first (fresh version + online room), cache only
  // as a fallback so the installed app still opens without a connection.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          return res;
        })
        .catch(() =>
          caches
            .match("./index.html", { ignoreSearch: true })
            .then((hit) => hit || caches.match("./", { ignoreSearch: true })),
        ),
    );
    return;
  }

  // Hashed build assets and icons: cache first, they never change in place.
  const isAsset =
    url.pathname.includes("/assets/") ||
    url.pathname.includes("/icons/") ||
    url.pathname.endsWith(".webmanifest");
  if (!isAsset) return; // anything else (API calls etc.): straight to network

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(request).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return res;
        }),
    ),
  );
});
