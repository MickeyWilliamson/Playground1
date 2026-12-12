/**
 * Primal Color — Offline-Ready Progressive Web App Service Worker
 * Uses network-first for fresh GitHub Pages updates with seamless cache fallback
 * so the game installs cleanly on mobile and plays offline.
 */

const CACHE_NAME = 'primal-color-v3-4';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './src/config.js',
  './src/main.js',
  './src/audio/synthAudio.js',
  './src/input/pointerController.js',
  './src/net/transport.js',
  './src/net/peerTransport.js',
  './src/net/localTransport.js',
  './src/net/mpSession.js',
  './src/render/canvasRenderer.js',
  './src/render/particles.js',
  './src/sim/ai.js',
  './src/sim/combat.js',
  './src/sim/gameSim.js',
  './src/sim/maps.js',
  './src/sim/progress.js',
  './src/sim/steering.js',
  './src/sim/tutorial.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('primal-color-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // Never cache live WebRTC signaling traffic (PeerJS cloud / STUN / TURN)
    if (url.hostname.includes('peerjs.com') || url.pathname.includes('/peerjs')) {
      return;
    }
    // Allow Google Fonts or CDN library assets to pass through with cache fallback
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Never cache live Worker API requests
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Same-origin app shell & JS modules: network-first, fallback to cache for offline play
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
