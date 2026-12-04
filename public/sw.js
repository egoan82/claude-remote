// Service worker: hace instalable la PWA y muestra los avisos push.
// Solo se guarda la página de «sin conexión»: el resto siempre va a la laptop.
const CACHE = 'offline-v2';
const OFFLINE = '/offline.html';

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.add(new Request(OFFLINE, { cache: 'reload' }))).then(() => self.skipWaiting()),
));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// Al abrir la app: si la laptop no responde (sin red, o Tailscale da 502/503/504 porque el servicio está caído),
// muestra la página de ayuda en vez del error del navegador.
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request);
      if (res.status < 502 || res.status > 504) return res;
      return (await caches.match(OFFLINE)) || res;
    } catch (err) {
      const page = await caches.match(OFFLINE);
      if (page) return page;
      throw err;
    }
  })());
});

self.addEventListener('push', (e) => {
  const data = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(data.title || 'Claude', {
    body: data.body || '',
    tag: data.tag,
    renotify: true,
    icon: '/icon-192.png',
    // Ícono chico de la barra de estado en Android: solo cuenta la transparencia, así que va >_ blanco sobre
    // fondo transparente (con el ícono opaco salía un cuadro en blanco o el de Chrome).
    badge: '/badge-96.png',
    data: { pane: data.pane || null, url: data.pane ? `/?pane=${encodeURIComponent(data.pane)}` : '/' },
  }));
});

// Al tocar el aviso: enfoca la app ya abierta y le pide abrir la sesión (sin recargar).
// focus() va primero: el navegador solo lo permite justo después del toque, y esperar a una
// navegación o recarga hacía que fallara y el toque no hiciera nada.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { pane, url = '/' } = e.notification.data || {};
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find((c) => c.focused) || wins.find((c) => c.visibilityState === 'visible') || wins[0];
    if (w) {
      let win;
      try { win = await w.focus(); } catch { /* no se dejó enfocar: abre una ventana nueva */ }
      if (win) {
        // Si la página no confirma que abrió la sesión (p. ej. es una versión vieja sin este aviso), se recarga en ella.
        if (pane && !(await askOpen(win, pane))) await win.navigate(url).catch(() => {});
        return;
      }
    }
    return self.clients.openWindow(url);
  })());
});

// Pide a la página abrir un panel y espera su confirmación (hasta 1,5 s).
const waiting = new Map();
function askOpen(client, pane) {
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve) => {
    const t = setTimeout(() => { waiting.delete(id); resolve(false); }, 1500);
    waiting.set(id, () => { clearTimeout(t); waiting.delete(id); resolve(true); });
    client.postMessage({ type: 'open-pane', pane, id });
  });
}
self.addEventListener('message', (e) => { if (e.data?.type === 'opened-pane') waiting.get(e.data.id)?.(); });
