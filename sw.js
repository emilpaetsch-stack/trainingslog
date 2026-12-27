// Startet die App sofort vom Gerät, auch ohne Netz. Neue Versionen kommen im Hintergrund, immer als ganzer Satz.
// Bei jeder Änderung an der App V erhöhen, hier und bei app.js?v= in index.html.
const V = 2, C = 'trainingslog-'+V, SCHRIFT = 'tl-schrift', FILES = ['./', 'app.js?v='+V, 'manifest.webmanifest', 'icon-180.png', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(C);
  await Promise.all(FILES.map(async f => { const r = await fetch(f === './' ? './?v='+V : f, {cache:'reload'}); if(!r.ok) throw new Error(f+' '+r.status); await c.put(f, r); }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('trainingslog-') && n !== C).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if(e.request.method !== 'GET') return;
  if(u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com'){
    e.respondWith(caches.open(SCHRIFT).then(async c => { const h = await c.match(e.request); if(h) return h; const r = await fetch(e.request); if(r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; })); return;
  }
  if(u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return; // GitHub-Anfragen nie anfassen oder speichern
  e.respondWith(caches.open(C).then(async c => await c.match(e.request.mode === 'navigate' ? './' : e.request) || fetch(e.request)));
});
