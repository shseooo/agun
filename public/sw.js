// Offline support: pages are network-first, hashed build assets are cache-first.
const CACHE = "hex-siege-v1";

async function precache() {
  const cache = await caches.open(CACHE);
  const response = await fetch("/", { cache: "reload" });
  if (!response.ok) throw new Error(`precache failed: ${response.status}`);
  const html = await response.clone().text();
  await cache.put("/", response);
  // The first visit loads these before the worker controls the page, so fetch them here.
  const assets = new Set(html.match(/\/_next\/static\/[^"'\\\s<>)]+/g) ?? []);
  await Promise.all(
    [...assets, "/manifest.webmanifest", "/icons/icon-192.png"].map((url) =>
      cache.add(url).catch(() => undefined),
    ),
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put("/", response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match("/");
    if (cached) return cached;
    throw error;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(networkFirst(request));
  } else if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
  }
});
