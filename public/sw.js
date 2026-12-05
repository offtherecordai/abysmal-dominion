// Offline shell: network-first for navigations, cache-first for hashed assets and sprites.
const CACHE = 'abysmal-dominion-v6';
// Install: store the page and the script and style files it names, so the very next launch works offline.
const shell = async () => {
  const c = await caches.open(CACHE);
  const res = await fetch('/', { cache: 'no-cache' });
  if (!res.ok) throw new Error('shell unavailable');
  const html = await res.clone().text();
  await c.put('/', res);
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
  await Promise.all(assets.map((u) => c.add(u).catch(() => undefined)));
};
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(shell()); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // The legal pages are plain documents: always fetched fresh, and never stored as the game shell.
  if (new URL(req.url).pathname.startsWith('/legal/')) return;
  // The manifest and app icons are never served from cache, so a new deploy reaches Android and the browser straight away.
  if (/^\/(manifest\.webmanifest|favicon\.(ico|png)|icons\/)/.test(new URL(req.url).pathname)) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => { if (r.ok && new URL(req.url).pathname === '/') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); } return r; }).catch(() => caches.match('/')));
    return;
  }
  // The page asks for its script as a cross-origin-style request and the server varies on Origin: match by address alone.
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; })));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('/'))));
});
