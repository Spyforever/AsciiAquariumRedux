const CACHE_PREFIX = 'asciiquarium-cache-';
let cacheNamePromise = null;

async function resolveCacheName() {
  try {
    const resp = await fetch('./wheels/manifest.json', { cache: 'no-store' });
    if (resp.ok) {
      const m = await resp.json();
      const wheel = String(m.wheel || 'latest');
      const match = wheel.match(/asciiquarium[_-]redux-([^-/]+)-/i);
      return `${CACHE_PREFIX}${match ? match[1] : 'latest'}`;
    }
  } catch {}
  return `${CACHE_PREFIX}${new Date().toISOString().slice(0, 10)}`;
}

function getCacheNamePromise() {
  if (!cacheNamePromise) cacheNamePromise = resolveCacheName();
  return cacheNamePromise;
}

const APP_SHELL =[
  './', './index.html', './styles.css', './app.js', './manifest.webmanifest'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(await getCacheNamePromise());
      await cache.addAll(APP_SHELL);
    } catch (e) {}
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const current = await getCacheNamePromise();
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => (k.startsWith(CACHE_PREFIX) && k !== current ? caches.delete(k) : undefined)));
    await self.clients.claim();
  })());
});

// 1x1 transparent PNG (base64)
const PNG_1x1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5nF9kAAAAASUVORK5CYII=';

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. SAFETY GUARD: The Cache API only supports HTTP/HTTPS. 
  // This prevents 'blob:' or 'data:' Pyodide WebAssembly URLs from crashing the worker.
  if (!url.protocol.startsWith('http') || request.method !== 'GET') {
    return;
  }

  // 2. ICONS: Fallback to transparent PNG if missing
  if (url.origin === location.origin && url.pathname.includes('/icons/')) {
    event.respondWith((async () => {
      const cache = await caches.open(await getCacheNamePromise());
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const resp = await fetch(request);
        if (resp.ok) cache.put(request, resp.clone());
        return resp;
      } catch {
        return new Response(Uint8Array.from(atob(PNG_1x1), c => c.charCodeAt(0)), { 
          headers: { 'Content-Type': 'image/png' } 
        });
      }
    })());
    return;
  }

  // 3. HEAVY ASSETS (Pyodide & Wheels): Cache-First
  if (url.hostname.includes('cdn.jsdelivr.net') || url.pathname.includes('/wheels/')) {
    event.respondWith((async () => {
      const cache = await caches.open(await getCacheNamePromise());
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const resp = await fetch(request);
        if (resp.ok) cache.put(request, resp.clone());
        return resp;
      } catch (e) {
        throw e; // Offline and not cached
      }
    })());
    return;
  }

  // 4. APP FILES (HTML/JS/CSS): Network-First
  // This solves the "pissy" hard-reload issue. It always fetches fresh files first. 
  // If you are offline, it instantly falls back to the cache.
  event.respondWith((async () => {
    try {
      const resp = await fetch(request);
      if (resp.ok) {
        const cache = await caches.open(await getCacheNamePromise());
        cache.put(request, resp.clone());
      }
      return resp;
    } catch (e) {
      const cache = await caches.open(await getCacheNamePromise());
      const cached = await cache.match(request);
      if (cached) return cached;
      
      // Fallback for navigation if completely offline
      if (request.mode === 'navigate') {
         return cache.match('./index.html');
      }
      throw e;
    }
  })());
});