const PREFIX = `videoplayer-pwa:${encodeURIComponent(self.registration.scope)}:`;
const CACHE = `${PREFIX}1.0.0`;
const SHELL = ['./','./index.html','./style.css','./app.js','./core.js','./fullscreen.js','./gestures.js','./speed-overlay.js','./controls.js','./resume.js','./rate-control.js','./last-video.js','./manifest.webmanifest','./icon.svg','./icon-180.png','./icon-192.png','./icon-512.png'];
const SHELL_URLS = SHELL.map(path=>new URL(path,self.registration.scope).href);
self.addEventListener('install', event => {
  // A new app cache must not be populated from stale HTTP-cached app files.
  const requests = SHELL.map(path => new Request(new URL(path,self.registration.scope),{cache:'reload'}));
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(requests)));
});
// No forced activation while another tab is playing an older version.
self.addEventListener('activate', event => {
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
      else if(key.startsWith('videoplayer-pwa-probe-')){
        // Trial versions shared cache names across GitHub Pages repositories.
        // Remove only this app's entries; keep other apps' cached files intact.
        const cache=await caches.open(key);
        for(const request of await cache.keys())if(SHELL_URLS.includes(request.url))await cache.delete(request);
        if(!(await cache.keys()).length)await caches.delete(key);
      }
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !['http:','https:'].includes(url.protocol)) return;
  if(!url.pathname.startsWith(new URL(self.registration.scope).pathname))return;
  if (event.request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async cache => (await cache.match('./index.html')) || fetch(event.request)));
    return;
  }
  if (SHELL_URLS.includes(url.href)) event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
});
