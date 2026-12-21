const CACHE='dreissiger-v5';
const ASSETS=['./','./index.html','./icon-192.png','./icon-512.png','./icon-maskable-192.png','./icon-maskable-512.png','./apple-touch-icon.png','./manifest.webmanifest'];
// Fremde Hosts, deren Antworten offline aus dem Cache kommen dürfen (Schriften).
// Firebase-SDK, Firestore, Google-Login und Profilbilder laufen dagegen immer
// direkt übers Netz und werden vom Service Worker nicht angefasst.
const FONT_HOSTS=['fonts.googleapis.com','fonts.gstatic.com'];

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
      .then(()=>self.clients.claim())
  );
});

// Nur vollständige, erfolgreiche Antworten cachen (keine 404/500 usw.).
// Schrift-CSS von Google wird ohne CORS geladen und ist daher "opaque"
// (Status 0) — das ist dort erwartbar und wird ebenfalls zugelassen.
function cacheable(resp, allowOpaque){
  if(!resp) return false;
  if(resp.ok && (resp.type==='basic' || resp.type==='cors')) return true;
  return !!allowOpaque && resp.type==='opaque';
}
function putInCache(req, resp){
  const copy = resp.clone();
  caches.open(CACHE).then(c=>c.put(req, copy)).catch(()=>{});
}

self.addEventListener('fetch',e=>{
  const req = e.request;
  if(req.method!=='GET') return;
  const url = new URL(req.url);

  if(url.origin!==self.location.origin){
    if(!FONT_HOSTS.includes(url.hostname)) return; // Browser regelt das selbst
    e.respondWith(caches.match(req).then(r=>r||fetch(req).then(resp=>{
      if(cacheable(resp, true)) putInCache(req, resp);
      return resp;
    })));
    return;
  }

  const isAppShell = req.mode==='navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html');
  if(isAppShell){
    // App-Shell (index.html): immer zuerst das Netz versuchen, damit Updates
    // sofort ankommen. Nur bei fehlendem Netz auf den Cache zurückfallen.
    e.respondWith(fetch(req).then(resp=>{
      if(cacheable(resp)) putInCache(req, resp);
      return resp;
    }).catch(()=>caches.match(req).then(r=>r||caches.match('./index.html'))));
    return;
  }

  // Übrige eigene Dateien (Icons, Manifest …): Cache zuerst, sonst Netz.
  // Kein Rückfall auf index.html — ein fehlendes Bild soll kein HTML liefern.
  e.respondWith(caches.match(req).then(r=>r||fetch(req).then(resp=>{
    if(cacheable(resp)) putInCache(req, resp);
    return resp;
  })));
});
