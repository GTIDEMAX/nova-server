/* Guarda la tienda en el teléfono para que abra rápido y aunque falle el internet.
   No necesitas cambiar nada aquí. Si cambias la tienda y quieres forzar la nueva
   versión en todos los teléfonos, sube el número de VERSION. */
const VERSION = "1";
const CACHE = "tienda-" + VERSION;
const BASE = ["./", "index.html", "manifest.webmanifest", "icono.svg", "icono-192.png", "icono-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(BASE.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  // Páginas: primero internet (para ver cambios), si no hay, la copia guardada.
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(res => {
      const copia = res.clone(); caches.open(CACHE).then(c => c.put("index.html", copia)); return res;
    }).catch(() => caches.match("index.html").then(x => x || caches.match("./"))));
    return;
  }
  // Archivos propios, letras de Google y fotos con permiso: copia guardada y se actualiza por detrás.
  const propio = url.origin === location.origin, letras = /(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname);
  if (!propio && !letras) return;
  e.respondWith(caches.match(r).then(hit => {
    const red = fetch(r).then(res => {
      if (res.ok || (letras && res.type === "opaque")) { const copia = res.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
      return res;
    }).catch(() => hit);
    return hit || red;
  }));
});
