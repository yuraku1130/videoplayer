const CACHE = 'videoplayer-pwa-probe-v5';
const SHELL = ['./','./index.html','./style.css','./app.js','./core.js','./fullscreen.js','./gestures.js','./speed-overlay.js','./controls.js','./audio-volume.js','./resume.js','./rate-control.js','./manifest.webmanifest','./icon.svg','./icon-180.png','./icon-192.png','./icon-512.png'];
self.addEventListener('install', event => {
  // A new app cache must not be populated from stale HTTP-cached app files.
  const requests = SHELL.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'}));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)));
});
// No forced activation while another tab is playing an older version.
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('videoplayer-pwa-probe-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !['http:','https:'].includes(url.protocol)) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match('./index.html')) || fetch(event.request)));
    return;
  }
  const shellUrls = SHELL.map(path => new URL(path,self.registration.scope).href);
  if (shellUrls.includes(url.href)) event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
