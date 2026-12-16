// Offline shell: network-first for navigations, cache-first for hashed assets and sprites.
// Bumped whenever a picture changes but keeps its name: the new worker drops every picture the old one stored.
const CACHE = 'abysmal-dominion-v26';
// Install: store the page and the script and style files it names, so the very next launch works offline.
const shell = async () => {
  const c = await caches.open(CACHE);
  const res = await fetch('/', { cache: 'no-cache' });
  if (!res.ok) throw new Error('shell unavailable');
  const html = await res.clone().text();
  await c.put('/', res);
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
  await Promise.all(assets.map((u) => c.add(u).catch(() => undefined)));
  // The fonts the stylesheet names (woff2 only: every browser that runs this worker reads it).
  const fonts = [];
  for (const u of assets.filter((a) => a.endsWith('.css'))) {
    const css = await (await c.match(u))?.text().catch(() => '') ?? '';
    for (const m of css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)) fonts.push(new URL(m[1], new URL(u, location.origin)).pathname);
  }
  // The build's list of pictures the first screens need (vite.config.ts writes precache.json): icons, dome art, subs, portraits, and the ambient theme.
  const listed = await fetch('/precache.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  const rest = [...new Set([...fonts, ...(Array.isArray(listed) ? listed : [])])].filter((u) => typeof u === 'string' && u.startsWith('/'));
  // A few at a time, and a missing file never fails the install.
  let i = 0;
  const worker = async () => { while (i < rest.length) { const u = rest[i++]; if (!(await c.match(u, { ignoreVary: true }))) await c.add(u).catch(() => undefined); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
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
  // The precache list is rebuilt on every deploy: always fetched fresh.
  if (new URL(req.url).pathname === '/precache.json') return;
  if (req.mode === 'navigate') {
    // Always ask the server whether the page has changed (a short "not modified" answer when it has not). Left to
    // itself the browser may reuse its stored copy for hours when the server sets no time limit on the page, and a
    // returning player would keep the old version after an update.
    e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'manual' }).then((r) => { if (r.ok && new URL(req.url).pathname === '/') { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('/', copy)); } return r; }).catch(() => caches.match('/')));
    return;
  }
  // The page asks for its script as a cross-origin-style request and the server varies on Origin: match by address alone.
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); } return r; })));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('/'))));
});
