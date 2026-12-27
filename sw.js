// Startet die App auch ohne Netz. Mit Netz kommt immer die neueste Version.
const C = 'trainingslog-1', FILES = ['./', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('trainingslog-') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if(e.request.method !== 'GET') return;
  if(u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com'){
    e.respondWith(caches.open(C).then(async c => { const h = await c.match(e.request); if(h) return h; const r = await fetch(e.request); if(r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; })); return;
  }
  if(u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return; // GitHub-Anfragen nie anfassen oder speichern
  e.respondWith(caches.open(C).then(async c => {
    const k = e.request.mode === 'navigate' ? './' : e.request, old = await c.match(k);
    const net = fetch(e.request, {cache:'no-cache'}).then(r => { if(r.ok) c.put(k, r.clone()); return r; });
    if(!old) return net;
    return Promise.race([net.catch(() => old), new Promise(z => setTimeout(() => z(old), 2500))]);
  }));
});
