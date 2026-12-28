// AcadHub service worker (Next.js App Router).
// STRICT SECURITY INVARIANT: NEVER cache /api/*, signed R2 media, or authenticated data.
// scripts/write-precache.mjs fills in the two values below after each build, so the
// app shell opens offline and saved materials stay readable.
const VERSION = 'dev';
const PRECACHE = [];

const CACHE_NAME = `acadhub-static-${VERSION}`;
const SHELL_TIMEOUT_MS = 5000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first. Offline, or on a very slow connection, open the saved app shell instead.
async function openPage(request) {
  const shell = await caches.open(CACHE_NAME).then((cache) => cache.match('/'));
  const network = fetch(request);
  if (!shell) return network;
  const slow = new Promise((resolve) => setTimeout(() => resolve(shell), SHELL_TIMEOUT_MS));
  return Promise.race([network.catch(() => shell), slow]);
}

async function openStatic(request) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // A missing file comes back as index.html with status 200, so never save HTML here.
  const type = response.headers.get('content-type') ?? '';
  if (response.ok && !type.includes('text/html')) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/auth/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(openPage(request));
  } else if (url.pathname.startsWith('/_next/static/') || PRECACHE.includes(url.pathname)) {
    event.respondWith(openStatic(request));
  }
});
