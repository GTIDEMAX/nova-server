/* App instalable de una tienda (plantillas nuevas). El servidor pone la versión y la ruta de la tienda.
   - Páginas: primero internet (para ver lo último que publicó el dueño); sin internet, la copia guardada.
   - Fotos de productos: se guardan y se usan directo (nunca cambian de contenido).
   - Letras de Google y archivos de la tienda: copia guardada que se actualiza por detrás.
   - Nunca guarda la API, el panel del dueño, la vista previa ni las páginas de pedido (llevan la liga secreta del cliente). */
const VERSION = "__VERSION__";
const RAIZ = "__RAIZ__";
const PREFIJO = "tienda:" + RAIZ + ":";
const CACHE = PREFIJO + VERSION;
const BASE = [RAIZ + "/", RAIZ + "/manifest.webmanifest", RAIZ + "/icono.svg"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIJO) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  const propio = url.origin === location.origin;
  if (propio && (url.pathname.startsWith("/api/") || url.pathname.endsWith("/admin") || url.pathname.endsWith("/admin/") || url.searchParams.has("vista") || url.pathname.includes("/pedido/"))) return;
  if (r.mode === "navigate") {
    if (!propio) return;
    e.respondWith(fetch(r).then(res => {
      if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
      return res;
    }).catch(() => caches.match(r).then(x => x || caches.match(RAIZ + "/"))));
    return;
  }
  if (propio && url.pathname.startsWith("/tienda-foto/")) {
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); } return res; })));
    return;
  }
  const letras = /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!propio && !letras) return;
  e.respondWith(caches.match(r).then(hit => {
    const red = fetch(r).then(res => {
      if (res.ok || (letras && res.type === "opaque")) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
      return res;
    }).catch(() => hit);
    return hit || red;
  }));
});
