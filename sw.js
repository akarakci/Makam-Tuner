// Offline support. Network first, so edits pushed to GitHub (e.g. makam_data.json)
// show up on the next visit; the cached copy is used only when offline.
const CACHE = 'makam-tuner-v3';
const FILES = ['./', 'index.html', 'app.js', 'theory.js', 'pitch.js', 'makam_data.json',
               'nota.html', 'nota.js', 'transcribe.js', 'glyphs.js',
               'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
