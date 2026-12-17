// Najpierw sieć (żeby zawsze była świeża wersja), a bez internetu to, co zapisane.
const CACHE = 'impostor-20';
const FILES = ['./', 'css/style.css', 'js/app.js', 'js/dom.js', 'js/game.js', 'js/words.js', 'js/words.en.js', 'js/i18n.js', 'js/room.js', 'js/net.js', 'js/canvas.js', 'js/sound.js', 'js/stats.js', 'vendor/qr.js', 'fonts/rubik.woff2', 'fonts/rubik-ext.woff2', 'img/tlo.webp', 'img/tlo-szerokie.webp', 'img/kula.webp', 'icons/icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const key = e.request.mode === 'navigate' && !/\.html$/.test(new URL(e.request.url).pathname) ? './' : e.request;
    try {
      const r = await fetch(e.request, { cache: 'no-cache', signal: AbortSignal.timeout(6000) });
      if (r.ok) c.put(key, r.clone());
      return r;
    } catch (err) { const hit = await c.match(key, { ignoreSearch: true }); if (hit) return hit; throw err; }
  })());
});
