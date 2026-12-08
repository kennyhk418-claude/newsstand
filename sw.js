// Shell: stale-while-revalidate, so the app paints instantly and picks up a new deploy
// in the background. Feed/API GETs are network-first with a cached fallback, so a reload
// shows fresh stories and the app still works offline.
const CACHE = 'newsstand-v4';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/favicon-32.png',
  'vendor/readability.js', 'vendor/marked.js'
];
const FEED_HOSTS = new Set([
  'hn.algolia.com',
  'api.spaceflightnewsapi.net',
  'dev.to',
  'api.rss2json.com',
  'api.codetabs.com'
]);

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function fetchAndStore(req, ms) {
  const res = await fetch(req, ms ? { signal: AbortSignal.timeout(ms) } : undefined);
  if (res.ok) {
    const c = await caches.open(CACHE);
    await c.put(req, res.clone());
  }
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  if (u.origin === location.origin) {
    // App shell and local assets: cached copy first, refreshed in the background.
    const cached = caches.match(req, { ignoreSearch: true });
    const fresh = fetchAndStore(req).catch(() => null);
    e.waitUntil(fresh.then(() => {}));
    e.respondWith((async () => (await cached) || (await fresh) || Response.error())());
    return;
  }

  if (FEED_HOSTS.has(u.hostname)) {
    // Feeds: network-first, so a reload shows fresh stories; fall back to the last copy
    // when offline or when a source is slow/down.
    e.respondWith((async () => {
      try { return await fetchAndStore(req, 8000); }
      catch { return (await caches.match(req)) || Response.error(); }
    })());
  }
});
