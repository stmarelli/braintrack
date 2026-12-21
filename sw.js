/* Service worker di BrainTrack: tiene una copia dei file dell'app per usarla offline.
   Con la rete scarica sempre la versione più recente; senza rete usa la copia salvata.
   Non tocca i dati dei pazienti (stanno nell'archivio locale del browser, non qui). */
const CACHE = 'braintrack-v0.24';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './assets/styles.css', './assets/fonts.css', './assets/data.js', './assets/evidence.js', './assets/app.js', './assets/store.js', './assets/charts.js',
  './assets/trend.js', './assets/admission.js', './assets/scores.js', './assets/sync.js', './assets/main.js', './assets/logo.png', './assets/favicon.png', './assets/flow.js', './assets/hd.js', './assets/pv.js', './assets/til.js', './assets/cartella.js', './assets/wave.js', './assets/eeg.js', './assets/sintesi.js', './assets/ward.js',
  './assets/fonts/BricolageGrotesque-500.woff2', './assets/fonts/BricolageGrotesque-700.woff2', './assets/fonts/IBMPlexSans-400.woff2',
  './assets/fonts/IBMPlexSans-500.woff2', './assets/fonts/IBMPlexSans-600.woff2', './assets/fonts/IBMPlexMono-400.woff2', './assets/fonts/IBMPlexMono-500.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Prima la rete (aggiorna la copia), se non c'è rete la copia salvata. Le chiamate verso GitHub non passano da qui.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request))
  );
});
