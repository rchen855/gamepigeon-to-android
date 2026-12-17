// Network first, so a rules fix reaches both players; cached copy when offline.
const CACHE = 'volley-10';
const GAME_PAGES = 'cp c4 ch ck rv db mc gm p8 p9 ko pb sb gf tk ar dt bb bs fl c8 wh an wb tq'.split(' ').map(c => `${c}/`);
const FILES = [...GAME_PAGES, './', 'index.html', 'app.js', 'boards.js', 'games.js', 'modes.js', 'solver.js', 'hints.js', 'rules-action.js', 'rules-more.js', 'play-action.js', 'play-more.js', 'fx.js', 'link.js', 'text.js', 'style.css', 'manifest.webmanifest', 'icon-192.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('volley-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) {
      const copy = r.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
