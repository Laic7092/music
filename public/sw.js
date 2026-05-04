const CACHE_NAME = "music-player-v1";
const APP_SHELL = ["/", "/index.html", "/manifest.json", "/icons.svg", "/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      ),
  );
  self.clients.claim();
});

// Cache-first for app shell, network-first for audio
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Don't intercept non-http or chrome-extension requests
  if (!url.protocol.startsWith("http")) return;

  const isAudio =
    url.pathname.match(/\.(mp3|ogg|wav|flac|m4a|aac|wma|webm)(\?|$)/i) ||
    event.request.destination === "audio";

  if (isAudio) {
    // Network-first for audio with cache fallback
    event.respondWith(
      fetch(event.request)
        .then((res) => {
          const clone = res.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          return res;
        })
        .catch(() => caches.match(event.request)),
    );
  } else {
    // Cache-first for everything else
    event.respondWith(caches.match(event.request).then((res) => res || fetch(event.request)));
  }
});
