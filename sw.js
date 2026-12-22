// Service Worker für das Whiteboard-Notizbuch
// Bei jeder Änderung an index.html die Versionsnummer erhöhen, damit Geräte neu laden.
const VERSION = 'v32';
const CACHE = 'wb-notizbuch-' + VERSION;
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-48.png',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];
const CDN = /^https:\/\/cdnjs\.cloudflare\.com\//; // pdf.js und jsPDF, damit PDF auch offline geht

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c =>
      // einzeln laden: eine fehlende Datei soll die Installation nicht abbrechen
      Promise.allSettled(CORE.map(u => c.add(u)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('wb-notizbuch-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const store = (req, res) => {
  if (res && (res.ok || res.type === 'opaque')) {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
  }
  return res;
};

// Netzwerk zuerst (max. 4 s), sonst Cache -> neue Versionen kommen sofort an, offline klappt trotzdem
const networkFirst = req => {
  const net = fetch(req).then(res => store(req, res));
  const timeout = new Promise((_, no) => setTimeout(no, 4000));
  return Promise.race([net, timeout])
    .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || net.catch(() => null)))
    .then(r => r || caches.match('./index.html'));
};

// Cache zuerst, im Hintergrund aktualisieren
const staleWhileRevalidate = req =>
  caches.match(req).then(hit => {
    const net = fetch(req).then(res => store(req, res)).catch(() => hit);
    return hit || net;
  });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const isPage = req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
    e.respondWith(isPage ? networkFirst(req) : staleWhileRevalidate(req));
  } else if (CDN.test(req.url)) {
    e.respondWith(staleWhileRevalidate(req));
  }
});
