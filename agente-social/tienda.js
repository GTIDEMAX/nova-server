// TIENDA — catalogo publico de productos de un cliente (ej. VTL en Plaza Uruguay).
//
// - /tienda/:slug                pagina publica (sin contrasena)
// - /tienda/:slug/admin          la misma pagina; el dueno entra con su PIN y sube productos desde el celular
// - /api/tienda/:slug...         datos publicos y acciones del dueno (header X-Tienda-Pin)
// - /tienda-foto/:archivoId      fotos de los productos (solo las de la tienda, nunca otros archivos)
// - /tienda/:slug/p/:productoId  liga de un producto (abre su ficha; trae vista previa para WhatsApp/Facebook)
// - /tienda-musica/:archivo      la música de fondo (solo los .mp3 que estén en tiendas/musica/musica.json)
//
// - /tienda-musica/p/:archivoId  canciones que subió el dueño desde su celular (solo las de su tienda)
//
// PLANTILLAS ("temas") — cada tienda guarda cuál usa en t.tema. Sin tema = "la-caja" (public/tienda.html, la de VTL,
// sin ningún cambio). Las nuevas (vitrina-tech, mayorista, producto-estrella) viven en tiendas/temas/<tema>.html y su
// dueño edita TODO desde /tienda/:slug/admin ("Editar todo"): negocio, diseño, textos, productos, páginas y apps.
// Las reglas de esos datos están en tiendas/sitio.js. Rutas extra de esas tiendas:
// - /tienda/:slug/manifest.webmanifest, /tienda/:slug/sw.js, /tienda/:slug/icono.svg   se instala como app
// - /tienda/:slug?vista=previa[&tema=x]   la vista previa del panel (sin estadísticas ni apps, el borrador lo pone el panel)
// - /api/tienda/:slug/sitio (PATCH publicar/deshacer), /categorias (PUT), /imagen (POST, DELETE /imagen/:id),
//   /productos/:id/fotos (POST, DELETE /productos/:id/fotos/:archivoId)
// - el panel crea tiendas: POST /api/tiendas { slug, nombre, tema, whatsapp }
// - cobro con tarjeta del carrito (Mercado Pago / Stripe) y pedidos: tiendas/cobro.js
//   /api/tienda/:slug/pedido, /pedido/:id, /webhook/:proveedor (públicos) · /cobro, /pedidos (dueño)
//   /tienda/:slug/pedido/:id?k=…   página de regreso del pago (tiendas/temas/pedido.html)
//
// Música: para agregar una rola, copia el .mp3 (libre de regalías) a tiendas/musica/ y agrégala a
// tiendas/musica/musica.json: [{ "id": "cumbia-1", "nombre": "Cumbia del Centro", "archivo": "cumbia-1.mp3", "bpm": 98 }].
// Ya aparece en Personalizar → Música. Con la lista vacía la tienda queda sin música.
//
// Las tiendas viven en estado.tiendas (Mongo o data.json, como todo lo demas) y las fotos
// en el almacen de archivos (guardarArchivo/leerArchivo/borrarArchivo).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const os = require('os');
const { execFile } = require('child_process');
const store = require('./store');
const { estado, guardar, id } = store;
const sitio = require('./tiendas/sitio');

const PAGINA = path.join(__dirname, 'public', 'tienda.html');
const DIR_SEMILLAS = path.join(__dirname, 'tiendas');
const DIR_TEMAS = path.join(__dirname, 'tiendas', 'temas');
const CATEGORIAS = ['tablets', 'infantiles', 'arcade', 'juguetes', 'luces', 'gtide'];
const TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FOTO = 6 * 1024 * 1024;
const DIAS_NUEVO = 7;

// Tiendas que se crean solas al arrancar si todavia no existen
const SEMILLAS = {
  vtl: {
    nombre: 'VTL',
    completo: 'Ventas de Todo Leal',
    whatsapp: '525539986380',
    direccion: 'Plaza Uruguay 17, piso 2, local 215, Centro, CDMX',
    mapsQuery: 'Plaza Uruguay 17, Centro, Ciudad de México',
    saludo: 'Gracias por su comprensión y por comprar con nosotros.',
  },
};

// ---------- utilidades ----------
function enviar(res, code, obj, extra) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra });
  res.end(JSON.stringify(obj));
}

function lista() {
  if (!Array.isArray(estado.tiendas)) estado.tiendas = [];
  return estado.tiendas;
}
const porSlug = (slug) => lista().find((t) => t.slug === slug);

function productoPorArchivo(archivoId) {
  for (const t of lista()) {
    const p = (t.productos || []).find((x) => x.archivoId === archivoId);
    if (p) return p;
  }
  return null;
}
// Cualquier imagen pública de una tienda: foto de producto, foto extra, logo o banner. Devuelve { tipo, tienda } o null.
function archivoPublico(archivoId) {
  for (const t of lista()) {
    for (const p of t.productos || []) {
      if (p.archivoId === archivoId) return { tipo: p.tipo, tienda: t };
      const f = (p.fotos || []).find((x) => x.archivoId === archivoId);
      if (f) return { tipo: f.tipo, tienda: t };
    }
    const im = (t.imagenes || []).find((x) => x.archivoId === archivoId);
    if (im) return { tipo: im.tipo, tienda: t };
  }
  return null;
}

// Lo que ve cualquiera: nunca el PIN ni la empresa
function vistaTienda(t) {
  return { slug: t.slug, nombre: t.nombre, completo: t.completo, whatsapp: t.whatsapp, direccion: t.direccion, mapsQuery: t.mapsQuery, saludo: t.saludo };
}
function vistaProducto(p, conActivo) {
  const edad = Date.now() - new Date(p.creado).getTime();
  const v = { id: p.id, nombre: p.nombre, cat: p.cat, foto: '/tienda-foto/' + p.archivoId, orden: p.orden, nuevo: !p.semilla && edad >= 0 && edad < DIAS_NUEVO * 864e5 };
  if (conActivo) v.activo = p.activo !== false;
  return v;
}
// En las plantillas nuevas el producto trae además precio (si se muestran), variantes, specs, etc.
const vistaProd = (p, t, todo) => (sitio.esNuevo(t) ? sitio.vistaProductoTema(vistaProducto(p, todo), p, t, todo) : vistaProducto(p, todo));
function catalogo(t, todo) {
  const prods = (t.productos || []).filter((p) => todo || p.activo !== false).sort((a, b) => a.orden - b.orden);
  const r = { tienda: vistaTienda(t), productos: prods.map((p) => vistaProd(p, t, todo)), diseno: t.diseno || {} };
  if (todo) { r.disenoAnterior = t.disenoAnterior || null; r.rolasPropias = propias(t).map(vistaPropia); }
  if (sitio.esNuevo(t)) {
    r.tema = sitio.temaDe(t);
    r.categorias = t.categorias || [];
    r.sitio = todo ? sitioDe(t) : sitio.vistaSitio(sitioDe(t));
    if (todo) {
      r.sitioAnterior = t.sitioAnterior || null;
      r.imagenes = (t.imagenes || []).map((x) => ({ id: x.archivoId, src: '/tienda-foto/' + x.archivoId, uso: x.uso }));
      r.opciones = opcionesPanel();
      r.pedidosNuevos = cobro.nuevos(t);
    }
  }
  return r;
}
// El sitio de una tienda con plantilla nueva (completo aunque venga de datos viejos)
const sitioDe = (t) => sitio.completarSitio(t.sitio, sitio.temaDe(t), t);
// Listas que el panel "Editar todo" necesita para validar igual que el servidor
function opcionesPanel() {
  return { temas: sitio.TEMAS_NUEVOS, paletas: sitio.PALETAS, tipografias: sitio.TIPOGRAFIAS, modos: sitio.MODOS, secciones: sitio.SECCIONES, iconos: sitio.ICONOS,
    pantallas: sitio.PANTALLAS, etiquetas: sitio.ETIQUETAS, apps: sitio.APPS, appsId: Object.fromEntries(Object.entries(sitio.APPS_ID).map(([k, v]) => [k, { re: v.re.source, ejemplo: v.ejemplo }])), hosts: sitio.HOSTS,
    privacidadSugerida: sitio.PRIVACIDAD_SUGERIDA };
}

// ---------- diseño: lo que el dueño elige en "Personalizar" (solo opciones de la lista) ----------
const DISENO = {
  menu: ['pantalla', 'barra', 'lateral', 'desplegable', 'flotante'],
  paleta: ['fuego', 'neon', 'oro', 'lima', 'navidad'],
  entrada: ['caja', 'sonido', 'ninguna'],
  secciones: ['aviso', 'carrusel', 'lineas', 'catalogo', 'pasos', 'visitanos', 'banner'],
  textos: { titulo: 60, subtitulo: 120, aviso: 3000, promo: 140 },
};
const MAX_DISENO = 32 * 1024;
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
// Texto plano: sin caracteres de control ni marcas de dirección; el aviso conserva sus renglones (vive en tiendas/sitio.js)
const { textoPlano } = sitio;
// Devuelve { diseno } limpio o { error }. Cualquier llave o valor fuera de la lista se rechaza.
function validarDiseno(b, t) {
  if (!esObjeto(b)) return { error: 'El diseño debe ser un objeto' };
  const d = {};
  for (const k of Object.keys(b)) {
    const v = b[k];
    if (k === 'musica') {
      if (v !== 'ninguna' && !(typeof v === 'string' && (rolas().some((r) => r.id === v) || propias(t).some((r) => r.id === v)))) return { error: 'Esa música no está en la lista' };
      d[k] = v;
    } else if (k === 'menu' || k === 'paleta' || k === 'entrada') {
      if (!DISENO[k].includes(v)) return { error: `Opción no válida en ${k}` };
      d[k] = v;
    } else if (k === 'promo') {
      if (typeof v !== 'boolean') return { error: 'promo debe ser true o false' };
      d.promo = v;
    } else if (k === 'textos') {
      if (!esObjeto(v)) return { error: 'textos debe ser un objeto' };
      const tx = {};
      for (const [c, val] of Object.entries(v)) {
        if (!(c in DISENO.textos)) return { error: `Texto no permitido: ${c}` };
        if (typeof val !== 'string') return { error: `El texto ${c} debe ser texto` };
        const limpio = textoPlano(val, c === 'aviso');
        if ([...limpio].length > DISENO.textos[c]) return { error: `El texto ${c} pasa de ${DISENO.textos[c]} caracteres` };
        if (limpio) tx[c] = limpio;
      }
      if (Object.keys(tx).length) d.textos = tx;
    } else if (k === 'portada') {
      if (!Array.isArray(v) || v.length > 3) return { error: 'La portada lleva hasta 3 productos' };
      const ids = new Set((t.productos || []).map((p) => p.id));
      if (!v.every((x) => typeof x === 'string' && ids.has(x)) || new Set(v).size !== v.length) return { error: 'La portada solo puede usar productos de tu tienda' };
      d.portada = [...v];
    } else if (k === 'secciones') {
      if (!Array.isArray(v) || v.length > DISENO.secciones.length) return { error: 'Secciones no válidas' };
      const vistas = new Set(), out = [];
      for (const x of v) {
        if (!esObjeto(x) || Object.keys(x).some((c) => c !== 'k' && c !== 'visible')) return { error: 'Secciones no válidas' };
        if (!DISENO.secciones.includes(x.k) || vistas.has(x.k) || typeof x.visible !== 'boolean') return { error: 'Sección no válida' };
        vistas.add(x.k); out.push({ k: x.k, visible: x.visible });
      }
      d.secciones = out;
    } else return { error: `Opción no permitida: ${k}` };
  }
  return { diseno: d };
}
// La página llega con su tienda y su diseño ya puestos (sin parpadeo). El JSON va inerte y con < > & escapados.
// En la liga de Render se pide a los buscadores no indexarla; en el dominio propio no.
function conConfig(html, t, enDominio, extra = {}, meta = '') {
  const cfg = { slug: t.slug, dominio: !!enDominio, diseno: t.diseno || {}, musica: [...propias(t).map(vistaPropia), ...rolas().map((r) => ({ id: r.id, nombre: r.nombre, src: '/tienda-musica/' + r.archivo, bpm: r.bpm }))], ...extra };
  const json = JSON.stringify(cfg).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const extraHead = (enDominio ? '' : '<meta name="robots" content="noindex">\n') + meta + `<script id="tienda-cfg" type="application/json">${json}</script>\n`;
  return html.replace('</head>', () => extraHead + '</head>');
}

// ---------- vista previa al compartir (Open Graph / Twitter): se arma en el servidor ----------
const NOMBRE_CAT = { tablets: 'Tablets', infantiles: 'Infantiles', arcade: 'Arcade', juguetes: 'Juguetes', luces: 'Luces', gtide: 'G-TiDE' };
const REGLAS = {
  tablets: 'Por caja cerrada: de 20 a 40 pzas · Mayoreo desde 5 pzas · No vendemos por 1 pza suelta',
  infantiles: 'Por caja cerrada: de 20 a 40 pzas · Mayoreo desde 5 pzas · No vendemos por 1 pza suelta',
  arcade: 'Por caja cerrada: de 20 a 40 pzas · Mayoreo desde 5 pzas · No vendemos por 1 pza suelta',
  juguetes: 'Solo por caja cerrada · No hay mayoreo por pieza en estos productos',
  luces: 'Solo por caja cerrada · No hay mayoreo por pieza en estos productos',
  gtide: 'Tenemos en mayoreo y por caja · Pregunta por tu modelo y te pasamos precio',
};
const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// https://host de la petición (respeta x-forwarded-proto del proxy de Render); si el host viene raro, la URL pública configurada
function baseDe(req) {
  const env = String(process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  const host = String(req.headers.host || '').toLowerCase();
  if (!/^[a-z0-9.-]{1,253}(:\d{1,5})?$/.test(host)) return env;
  let proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto !== 'https' && proto !== 'http') proto = req.socket && req.socket.encrypted ? 'https' : 'http';
  return proto + '://' + host;
}
// Medidas de una foto (JPG/PNG/WEBP) sin decodificarla; se guardan en memoria
function dimensiones(b) {
  if (!b || b.length < 30) return null;
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
    return null;
  }
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const t = b.toString('latin1', 12, 16);
    if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  }
  return null;
}
const medidas = new Map();
async function medidaFoto(archivoId) {
  if (medidas.has(archivoId)) return medidas.get(archivoId);
  let m = null;
  try { m = dimensiones(await store.leerArchivo(archivoId)); } catch (e) { m = null; }
  if (medidas.size > 2000) medidas.clear();
  medidas.set(archivoId, m);
  return m;
}
async function metaOG(req, t, p, enDominio) {
  const base = baseDe(req), abs = (r) => (base ? base + r : r), raiz = enDominio ? '' : '/tienda/' + t.slug;
  let tipo = 'website', titulo, desc, url, foto = null, alt = '';
  const nuevo = sitio.esNuevo(t), si = nuevo ? sitioDe(t) : null, nombreT = nuevo ? si.negocio.nombre : t.nombre;
  const extraOG = [];
  if (p && nuevo) {
    tipo = 'product'; titulo = p.nombre + ' · ' + nombreT;
    const cat = (t.categorias || []).find((c) => c.id === p.cat);
    const precio = si.precios.mostrar && p.precio ? `$${p.precio.toLocaleString('es-MX', { maximumFractionDigits: 2 })} MXN · ` : '';
    desc = `${precio}${p.descripcion ? String(p.descripcion).split('\n')[0].slice(0, 150) : (cat ? cat.nombre : 'Producto')}. Pide por WhatsApp.`;
    url = abs(raiz + '/p/' + p.id); foto = p; alt = p.nombre;
    if (precio) extraOG.push(['product:price:amount', String(p.precio)], ['product:price:currency', 'MXN']);
    if (p.existencia === 0) extraOG.push(['product:availability', 'out of stock']);
  } else if (nuevo) {
    const activos = (t.productos || []).filter((x) => x.activo !== false).sort((a, b) => a.orden - b.orden);
    const pid = si.tema === 'producto-estrella' ? si.estrella.productoId || si.portada.productoId : si.portada.productoId;
    foto = activos.find((x) => x.id === pid) || activos[0] || null; alt = foto ? foto.nombre : '';
    titulo = nombreT + (si.negocio.lema ? ' · ' + si.negocio.lema : '');
    desc = si.portada.subtitulo || (si.negocio.aviso ? si.negocio.aviso : `Catálogo de ${nombreT}. Pide por WhatsApp.`);
    url = abs(raiz || '/');
  } else if (p) {
    tipo = 'product'; titulo = p.nombre + ' · ' + t.nombre;
    desc = `${NOMBRE_CAT[p.cat] || 'Producto'} · ${REGLAS[p.cat] || 'Pregunta por precio'}. Pide por WhatsApp.`;
    url = abs(raiz + '/p/' + p.id); foto = p; alt = p.nombre;
  } else {
    const activos = (t.productos || []).filter((x) => x.activo !== false).sort((a, b) => a.orden - b.orden);
    const portada = ((t.diseno && t.diseno.portada) || []).map((id) => activos.find((x) => x.id === id)).find(Boolean);
    foto = portada || activos[0] || null; alt = foto ? foto.nombre : '';
    titulo = t.nombre + (t.completo ? ' · ' + t.completo : '');
    const aviso = t.diseno && t.diseno.textos && t.diseno.textos.aviso;
    const cabeza = aviso ? String(aviso).split('\n').map((l) => l.trim()).find(Boolean) : '';
    const dir = direccionCorta(t.direccion);
    desc = cabeza || `Catálogo de ${t.completo || t.nombre}${dir ? ' en ' + dir : ''}. Pide por WhatsApp.`;
    url = abs(raiz || '/');
  }
  const md = foto ? await medidaFoto(foto.archivoId) : null;
  const img = foto ? abs('/tienda-foto/' + foto.archivoId) : '';
  const og = [['og:type', tipo], ['og:site_name', nombreT], ['og:locale', 'es_MX'], ['og:title', titulo], ['og:description', desc], ['og:url', url]];
  if (img) og.push(['og:image', img], ['og:image:alt', alt]);
  if (img && md) og.push(['og:image:width', md.w], ['og:image:height', md.h]);
  og.push(...extraOG);
  const tw = [['twitter:card', img ? 'summary_large_image' : 'summary'], ['twitter:title', titulo], ['twitter:description', desc]];
  if (img) tw.push(['twitter:image', img]);
  return og.map(([k, v]) => `<meta property="${k}" content="${escAttr(v)}">\n`).join('') + tw.map(([k, v]) => `<meta name="${k}" content="${escAttr(v)}">\n`).join('');
}

// ---------- estadísticas: solo contadores por día (sin IPs, sin cookies, sin datos personales) ----------
const TIPOS_EVENTO = { visita: 'visitas', producto: null, whatsapp: 'whatsapp', compartir: 'compartir', rola: 'rola' };
const RE_BOT = /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|telegram|preview|headless|lighthouse|python|curl|wget|httpclient|axios|node-fetch|undici|go-http|java\/|okhttp|scrapy|phantom|puppeteer|playwright/i;
const DIAS_STATS = 120;
const SAL_IP = crypto.randomBytes(16); // en memoria; la IP nunca se guarda, solo una huella pasajera para el límite
const huella = (ip) => crypto.createHash('sha256').update(SAL_IP).update(String(ip)).digest('base64').slice(0, 18);
const golpes = new Map(); // huella -> marcas de tiempo (máx. 60 eventos cada 10 min)
const vistas = new Map(); // tienda|huella -> última visita contada (una cada 30 min)
let pendiente = new Map(); // tienda -> { fecha -> contadores } (se vuelca al store cada minuto)
function fechaMx(d = new Date()) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return d.toISOString().slice(0, 10); }
}
const diaVacio = () => ({ visitas: 0, whatsapp: 0, compartir: 0, rola: 0, productos: {} });
function contar(slug, tipo, productoId) {
  const f = fechaMx();
  if (!pendiente.has(slug)) pendiente.set(slug, {});
  const dias = pendiente.get(slug), d = dias[f] || (dias[f] = diaVacio());
  if (tipo === 'producto') d.productos[productoId] = (d.productos[productoId] || 0) + 1;
  else d[TIPOS_EVENTO[tipo]]++;
}
function volcarStats() {
  if (!pendiente.size) return;
  const lote = pendiente; pendiente = new Map();
  const corte = fechaMx(new Date(Date.now() - DIAS_STATS * 864e5));
  for (const [slug, dias] of lote) {
    const t = porSlug(slug); if (!t) continue;
    const st = t.stats && typeof t.stats === 'object' && !Array.isArray(t.stats) ? t.stats : (t.stats = {});
    for (const [f, d] of Object.entries(dias)) {
      const x = st[f] || (st[f] = diaVacio());
      for (const k of ['visitas', 'whatsapp', 'compartir', 'rola']) x[k] = (x[k] || 0) + d[k];
      x.productos = x.productos || {};
      for (const [id, n] of Object.entries(d.productos)) x.productos[id] = (x.productos[id] || 0) + n;
    }
    for (const f of Object.keys(st)) if (f < corte) delete st[f];
  }
  guardar();
}
setInterval(() => { try { volcarStats(); } catch (e) { console.error('[tienda] no se guardaron las estadísticas:', e.message); } }, 60 * 1000).unref();
// Al apagar (Render manda SIGTERM) se guardan los contadores pendientes y se apaga como siempre
process.once('SIGTERM', () => {
  const habia = pendiente.size > 0;
  try { volcarStats(); } catch (e) {}
  if (process.listenerCount('SIGTERM') === 0) setTimeout(() => process.kill(process.pid, 'SIGTERM'), habia && store.modo === 'mongo' ? 1500 : 0);
});
function podarMapas() {
  if (golpes.size < 5000 && vistas.size < 20000) return;
  const ahora = Date.now();
  for (const [k, l] of golpes) if (!l.some((x) => ahora - x < 10 * 60 * 1000)) golpes.delete(k);
  for (const [k, v] of vistas) if (ahora - v > 30 * 60 * 1000) vistas.delete(k);
  if (golpes.size > 20000) golpes.clear();
  if (vistas.size > 50000) vistas.clear();
}
async function registrarEvento(req, res, t) {
  const crudo = await leerHasta(req, 1024);
  if (!crudo) return enviar(res, 413, { error: 'Demasiado contenido' });
  let b;
  try { b = JSON.parse(crudo.toString('utf8') || '{}'); } catch (e) { return enviar(res, 400, { error: 'JSON no válido' }); }
  if (!esObjeto(b) || !Object.prototype.hasOwnProperty.call(TIPOS_EVENTO, b.tipo)) return enviar(res, 400, { error: 'Evento no válido' });
  const listo = () => { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); };
  const ua = String(req.headers['user-agent'] || '');
  if (!ua || RE_BOT.test(ua)) return listo(); // robots y vistas previas: no cuentan
  const h = huella(ipDe(req)), ahora = Date.now();
  const l = (golpes.get(h) || []).filter((x) => ahora - x < 10 * 60 * 1000);
  if (l.length >= 60) { golpes.set(h, l); return enviar(res, 429, { error: 'Demasiados eventos' }); }
  l.push(ahora); golpes.set(h, l); podarMapas();
  if (b.tipo === 'visita') {
    const k = t.slug + '|' + h;
    if (ahora - (vistas.get(k) || 0) < 30 * 60 * 1000) return listo();
    vistas.set(k, ahora);
  }
  if (b.tipo === 'producto') {
    const id = typeof b.productoId === 'string' && /^[a-z0-9]{1,40}$/.test(b.productoId) ? b.productoId : '';
    if (!id || !(t.productos || []).some((p) => p.id === id)) return listo();
    contar(t.slug, 'producto', id);
  } else contar(t.slug, b.tipo);
  return listo();
}
function resumenStats(t) {
  const st = t.stats || {};
  const dias = [];
  for (let i = 29; i >= 0; i--) { const f = fechaMx(new Date(Date.now() - i * 864e5)); if (!dias.includes(f)) dias.push(f); }
  const fila = (f) => { const d = st[f] || {}; return { fecha: f, visitas: d.visitas || 0, whatsapp: d.whatsapp || 0, compartir: d.compartir || 0, rola: d.rola || 0, productos: Object.values(d.productos || {}).reduce((a, n) => a + n, 0) }; };
  const serie = dias.map(fila);
  const suma = (l) => l.reduce((a, x) => { for (const k of ['visitas', 'whatsapp', 'compartir', 'rola', 'productos']) a[k] += x[k]; return a; }, { visitas: 0, whatsapp: 0, compartir: 0, rola: 0, productos: 0 });
  const top = (n) => {
    const c = {};
    dias.slice(-n).forEach((f) => Object.entries((st[f] || {}).productos || {}).forEach(([id, v]) => { c[id] = (c[id] || 0) + v; }));
    return Object.entries(c).map(([id, v]) => { const p = (t.productos || []).find((x) => x.id === id); return p && { id, nombre: p.nombre, foto: '/tienda-foto/' + p.archivoId, vistas: v }; })
      .filter(Boolean).sort((a, b) => b.vistas - a.vistas || a.nombre.localeCompare(b.nombre)).slice(0, 5);
  };
  return { hoy: fechaMx(), desde: Object.keys(st).sort()[0] || null, dias7: suma(serie.slice(-7)), dias30: suma(serie), serie, top7: top(7), top30: top(30) };
}

// ---------- música de fondo: archivos .mp3 de tiendas/musica/ que estén en su lista (musica.json) ----------
const DIR_MUSICA = process.env.MUSICA_DIR ? path.resolve(process.env.MUSICA_DIR) : path.join(__dirname, 'tiendas', 'musica');
const RE_MUSICA_ARCHIVO = /^[a-z0-9][a-z0-9_-]{0,80}\.mp3$/;
const RE_MUSICA_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Se lee cada vez (es un JSON chiquito): basta con copiar el archivo y agregarlo a la lista, sin reiniciar
function rolas() {
  let crudo;
  try { crudo = JSON.parse(fs.readFileSync(path.join(DIR_MUSICA, 'musica.json'), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') console.error('[tienda] musica.json no se pudo leer:', e.message); return []; }
  const vistos = new Set(), lista = [];
  for (const x of Array.isArray(crudo) ? crudo : []) {
    if (!x || !RE_MUSICA_ID.test(x.id) || vistos.has(x.id) || !RE_MUSICA_ARCHIVO.test(x.archivo) || typeof x.nombre !== 'string' || !x.nombre.trim()) continue;
    if (!fs.existsSync(path.join(DIR_MUSICA, x.archivo))) { console.error(`[tienda] falta la música ${x.archivo}`); continue; }
    vistos.add(x.id);
    lista.push({ id: x.id, nombre: textoPlano(x.nombre).slice(0, 60), archivo: x.archivo, bpm: Number.isFinite(+x.bpm) && +x.bpm > 0 ? Math.round(+x.bpm) : null });
  }
  return lista;
}
// Manda un audio con rangos (para que el navegador pueda adelantar), HEAD y 304
function enviarAudio(req, res, { size, etag, mtime, cache, leer }) {
  const cab = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': cache, ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (mtime) cab['Last-Modified'] = mtime.toUTCString();
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, cab); return res.end(); }
  let ini = 0, fin = size - 1, codigo = 200;
  const rango = req.headers.range;
  if (rango) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(rango).trim());
    if (m && m[1]) { ini = +m[1]; if (m[2]) fin = Math.min(+m[2], size - 1); }
    else if (m && m[2]) ini = Math.max(0, size - +m[2]);
    if (!m || (!m[1] && !m[2]) || ini > fin || ini >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}`, 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end();
    }
    codigo = 206; cab['Content-Range'] = `bytes ${ini}-${fin}/${size}`;
  }
  cab['Content-Length'] = fin - ini + 1;
  res.writeHead(codigo, cab);
  if (req.method === 'HEAD' || !size) return res.end();
  leer(ini, fin);
}
// t = la tienda del dominio propio (ahí solo se sirven sus canciones)
async function servirMusica(req, res, ruta, t) {
  const archivo = ruta.slice('/tienda-musica/'.length);
  if (!['GET', 'HEAD'].includes(req.method)) return noEncontrado(res);
  if (archivo.startsWith('p/')) return servirPropia(req, res, archivo.slice(2), t);
  if (!RE_MUSICA_ARCHIVO.test(archivo) || !rolas().some((r) => r.archivo === archivo)) return noEncontrado(res);
  const fp = path.join(DIR_MUSICA, archivo);
  fs.stat(fp, (err, st) => {
    if (err || !st.isFile()) return noEncontrado(res);
    enviarAudio(req, res, {
      size: st.size, mtime: st.mtime, cache: 'public, max-age=604800', etag: `"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`,
      leer: (ini, fin) => { const f = fs.createReadStream(fp, { start: ini, end: fin }); f.on('error', () => res.destroy()); f.pipe(res); },
    });
  });
}

// ---------- canciones del dueño: las sube desde Personalizar → Música ----------
const MAX_ROLA = 12 * 1024 * 1024;
const MAX_PROPIAS = 10;
const MAX_NOMBRE_ROLA = 60;
const RE_ARCHIVO_PROPIA = /^tm-[a-z0-9]{6,30}$/;
const propias = (t) => (t && Array.isArray(t.rolasPropias) ? t.rolasPropias : []);
const vistaPropia = (r) => ({ id: r.id, nombre: r.nombre, src: '/tienda-musica/p/' + r.archivoId, propia: true, bytes: r.bytes });
function tiendaDePropia(archivoId) { return lista().find((t) => propias(t).some((r) => r.archivoId === archivoId)) || null; }
// MP3 de verdad: etiqueta ID3 al inicio o un cuadro MPEG (sincronía 0xFFE)
function esMp3(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true; // "ID3"
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0 && ((buf[1] >> 1) & 3) !== 0; // capa válida
}
async function servirPropia(req, res, archivoId, t) {
  const dueno = RE_ARCHIVO_PROPIA.test(archivoId) && tiendaDePropia(archivoId);
  if (!dueno || (t && dueno !== t)) return noEncontrado(res);
  const buf = await store.leerArchivo(archivoId).catch(() => null);
  if (!buf) return noEncontrado(res);
  enviarAudio(req, res, {
    size: buf.length, cache: 'public, max-age=31536000, immutable', etag: `"${archivoId}-${buf.length.toString(16)}"`,
    leer: (ini, fin) => res.end(buf.subarray(ini, fin + 1)),
  });
}
// ffmpeg: FFMPEG_PATH, el paquete ffmpeg-static o el del sistema (igual que spots.js)
function rutaFfmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { const p = require('ffmpeg-static'); if (p && fs.existsSync(p)) return p; } catch (e) {}
  return 'ffmpeg';
}
// Deja la canción pareja para la tienda: MP3 160k, 44.1 kHz estéreo, volumen normalizado (~-16 LUFS),
// sin etiquetas y de máximo 6 minutos. Si no hay ffmpeg o falla, devuelve null y se guarda la original.
let colaFfmpeg = Promise.resolve();
function normalizarMp3(buf) {
  const trabajo = colaFfmpeg.then(() => new Promise((ok) => {
    let dir;
    try { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rola-')); } catch (e) { return ok(null); }
    const ent = path.join(dir, 'in.mp3'), sal = path.join(dir, 'out.mp3');
    const limpiar = () => fs.rm(dir, { recursive: true, force: true }, () => {});
    try { fs.writeFileSync(ent, buf); } catch (e) { limpiar(); return ok(null); }
    execFile(rutaFfmpeg(), ['-hide_banner', '-loglevel', 'error', '-y', '-i', ent, '-t', '360', '-vn', '-sn', '-dn', '-map_metadata', '-1',
      '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '44100', '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '160k', '-id3v2_version', '0', '-write_id3v1', '0', sal],
    { timeout: 120000, killSignal: 'SIGKILL', maxBuffer: 1 << 20 }, (err, _o, stderr) => {
      let r = null;
      if (err) console.error('[tienda] ffmpeg no pudo preparar la canción; se guarda la original:', (stderr || err.message || '').toString().slice(0, 200));
      else { try { r = fs.readFileSync(sal); if (!esMp3(r) || r.length < 1000) r = null; } catch (e) { r = null; } }
      limpiar(); ok(r);
    });
  }));
  colaFfmpeg = trabajo.catch(() => {}); // una a la vez: el servidor no se ahoga si suben varias
  return trabajo;
}
// No más de 20 subidas por tienda cada 10 minutos
const subidas = new Map();
function puedeSubir(t) {
  const ahora = Date.now(), l = (subidas.get(t.slug) || []).filter((x) => ahora - x < 10 * 60 * 1000);
  if (l.length >= 20) { subidas.set(t.slug, l); return false; }
  l.push(ahora); subidas.set(t.slug, l); return true;
}
function nombreRola(v) {
  const n = textoPlano(String(v ?? ''), false);
  if (!n) return { error: 'Ponle nombre a la canción' };
  if ([...n].length > MAX_NOMBRE_ROLA) return { error: `El nombre pasa de ${MAX_NOMBRE_ROLA} letras` };
  return { nombre: n };
}

// ---------- dominio propio (ej. ventasdetodoleal.com): la tienda se ve sola, sin nada más del servidor ----------
const RE_DOMINIO = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function porDominio(host) {
  if (!host) return null;
  return lista().find((t) => t.dominio && (t.dominio === host || (t.www !== false && 'www.' + t.dominio === host))) || null;
}
// Valida el dominio que se escribe en el panel; devuelve { dominio } o { error }
function validarDominio(v, t) {
  if (v === null || v === '') return { dominio: null };
  if (typeof v !== 'string') return { error: 'Dominio no válido' };
  let d = v.trim().toLowerCase().replace(/\.$/, '');
  if (d.startsWith('www.')) d = d.slice(4);
  if (!RE_DOMINIO.test(d)) return { error: 'Escribe solo el dominio, por ejemplo ventasdetodoleal.com' };
  const propio = String(process.env.RENDER_EXTERNAL_HOSTNAME || '').toLowerCase();
  if (d === 'localhost' || d.endsWith('.onrender.com') || (propio && (d === propio || 'www.' + d === propio))) return { error: 'Ese dominio no se puede usar para la tienda' };
  if (lista().some((x) => x !== t && x.dominio && (x.dominio === d))) return { error: 'Ese dominio ya lo usa otra tienda' };
  return { dominio: d };
}
function noEncontrado(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end('No encontrado');
}
// En el dominio propio solo existen: la tienda (/), el modo dueño (/admin), su API, sus fotos y su música. Todo lo demás: 404.
async function atenderDominio(req, res, ruta, t) {
  if (ruta === '/' || ruta === '/admin' || ruta === '/admin/') return servirPagina(req, res, '/tienda/' + t.slug + (ruta === '/' ? '' : '/admin'), true);
  const mp = /^\/p\/([a-z0-9]{1,40})\/?$/.exec(ruta);
  if (mp) return servirPagina(req, res, '/tienda/' + t.slug + '/p/' + mp[1], true);
  if (/^\/(manifest\.webmanifest|sw\.js|icono\.svg)$/.test(ruta)) return servirPagina(req, res, '/tienda/' + t.slug + ruta, true);
  const mpe = /^\/pedido\/([A-Z0-9-]{1,12})\/?$/.exec(ruta);
  if (mpe) return servirPagina(req, res, '/tienda/' + t.slug + '/pedido/' + mpe[1], true);
  const pre = '/api/tienda/' + t.slug;
  if (ruta === pre || ruta.startsWith(pre + '/')) return manejarAPI(req, res, ruta);
  if (ruta.startsWith('/tienda-foto/')) {
    const archivoId = ruta.slice('/tienda-foto/'.length);
    const a = archivoPublico(archivoId);
    if (a && a.tienda === t) return servirFoto(req, res, ruta);
  }
  if (ruta.startsWith('/tienda-musica/')) return servirMusica(req, res, ruta, t);
  return noEncontrado(res);
}
// Para el panel (detras de PANEL_PASSWORD)
function vistaPanel(t) {
  return { slug: t.slug, nombre: t.nombre, completo: t.completo, pin: t.pin, empresaId: t.empresaId || null, whatsapp: t.whatsapp, direccion: t.direccion,
    productos: (t.productos || []).length, url: '/tienda/' + t.slug, admin: '/tienda/' + t.slug + '/admin', dominio: t.dominio || null, www: t.www !== false,
    ...(sitio.esNuevo(t) ? { tema: sitio.temaDe(t) } : {}) };
}

const pinNuevo = () => String(crypto.randomInt(0, 1e6)).padStart(6, '0');

// Revisa los primeros bytes: que de verdad sea la imagen que dice ser
function esImagen(buf, tipo) {
  if (tipo === 'image/jpeg') return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (tipo === 'image/png') return buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (tipo === 'image/webp') return buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP';
  return false;
}

// Lee el cuerpo sin pasar de 'max'; devuelve null si se pasa
function leerHasta(req, max) {
  return new Promise((resolve, reject) => {
    const trozos = []; let total = 0, grande = false;
    req.on('data', (c) => { total += c.length; if (total > max) { grande = true; trozos.length = 0; } else if (!grande) trozos.push(c); });
    req.on('end', () => resolve(grande ? null : Buffer.concat(trozos)));
    req.on('error', reject);
  });
}
function muyGrande(req, res, msg = 'La foto pesa más de 6 MB') {
  res.on('finish', () => req.destroy());
  enviar(res, 413, { error: msg }, { Connection: 'close' });
}

// ---------- PIN del dueno, con limite de intentos por IP ----------
const VENTANA = 15 * 60 * 1000;
const MAX_FALLOS = 8;
const fallos = new Map(); // ip -> [marcas de tiempo de PIN equivocado]

// En Render hay un proxy delante: la ultima IP de X-Forwarded-For es la que vio el proxy
function ipDe(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  return xff.length ? xff[xff.length - 1] : (req.socket.remoteAddress || '');
}
function recientes(ip) {
  const ahora = Date.now();
  const l = (fallos.get(ip) || []).filter((t) => ahora - t < VENTANA);
  if (l.length) fallos.set(ip, l); else fallos.delete(ip);
  return l;
}
function pinCorrecto(dado, pin) {
  const a = Buffer.from(String(dado || '')), b = Buffer.from(String(pin || ''));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
// true si puede pasar; si no, ya respondio (401 o 429)
function verificarPin(req, res, t) {
  const ip = ipDe(req);
  if (recientes(ip).length >= MAX_FALLOS) {
    enviar(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' }, { 'Retry-After': String(VENTANA / 1000) });
    return false;
  }
  if (pinCorrecto(req.headers['x-tienda-pin'], t.pin)) return true;
  if (fallos.size > 10000) fallos.clear(); // nunca crece sin limite
  fallos.set(ip, [...recientes(ip), Date.now()]);
  enviar(res, 401, { error: 'PIN incorrecto' });
  return false;
}

// ---------- publicacion para redes al subir un producto ----------
function telefonoBonito(wa) {
  const d = String(wa || '').replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '');
  return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : d;
}
function direccionCorta(dir) {
  const partes = String(dir || '').split(',').map((s) => s.trim()).filter(Boolean);
  return [partes[0], ...partes.slice(1).filter((p) => !/^(piso|local|int|interior|depto)\b/i.test(p))].filter(Boolean).join(', ');
}
function textoProducto(t, p) {
  if (sitio.esNuevo(t)) {
    const si = sitioDe(t), partes = [`Nuevo en ${si.negocio.nombre}: ${p.nombre}.`];
    const dir = si.negocio.sucursales[0] ? direccionCorta(si.negocio.sucursales[0].direccion) : '';
    if (dir) partes.push(`Visítanos en ${dir}.`);
    if (si.negocio.whatsapp) partes.push(`Pedidos por WhatsApp ${telefonoBonito(si.negocio.whatsapp)}.`);
    const base = (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
    if (base) partes.push(`Catálogo: ${base}/tienda/${t.slug}`);
    return partes.join(' ');
  }
  const venta = p.cat === 'gtide' ? 'Pregunta por tu modelo' : ['juguetes', 'luces'].includes(p.cat) ? 'Solo por caja cerrada' : 'Mayoreo y por caja';
  const partes = [`Nuevo en ${t.nombre}: ${p.nombre}.`];
  const dir = direccionCorta(t.direccion);
  partes.push(dir ? `${venta} en ${dir}.` : `${venta}.`);
  if (t.whatsapp) partes.push(`Pedidos por WhatsApp ${telefonoBonito(t.whatsapp)}.`);
  const base = (process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
  if (base) partes.push(`Catálogo: ${base}/tienda/${t.slug}`);
  return partes.join(' ');
}
// Deja un borrador por red para que el dueno del panel lo apruebe: nunca se publica solo.
// La foto va como ruta local (/tienda-foto/...); al publicar se vuelve URL completa, igual que /uploads.
function borradoresProducto(t, p) {
  if (!t.empresaId) return [];
  const empresa = (estado.empresas || []).find((e) => e.id === t.empresaId);
  if (!empresa) return [];
  const redes = ['facebook'];
  if (empresa.metaIgId || (empresa.plataformas || []).includes('instagram')) redes.push('instagram');
  const texto = textoProducto(t, p);
  const creadas = redes.map((plataforma) => ({
    id: id(), empresaId: empresa.id, plataforma, texto, hashtags: [],
    imagenUrl: '/tienda-foto/' + p.archivoId, imagenPrompt: '', imagenIA: false,
    estado: 'borrador', fechaProgramada: null, creado: new Date().toISOString(),
    origen: 'tienda', tiendaSlug: t.slug, productoId: p.id,
  }));
  estado.publicaciones.push(...creadas);
  guardar();
  return creadas;
}

// ---------- rutas publicas: pagina y fotos ----------
function servirPagina(req, res, ruta, enDominio) {
  const m = /^\/tienda\/([a-z0-9-]+)(?:(\/admin)|\/p\/([a-z0-9]{1,40})|\/(manifest\.webmanifest|sw\.js|icono\.svg)|\/pedido\/([A-Z0-9-]{1,12}))?\/?$/.exec(ruta);
  const t = m && porSlug(m[1]);
  if (!t || !['GET', 'HEAD'].includes(req.method) || ((m[4] || m[5]) && !sitio.esNuevo(t))) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Tienda no encontrada');
  }
  if (m[5]) return servirPedido(req, res, t, m[5], enDominio);
  if (sitio.esNuevo(t)) return servirTema(req, res, t, m, enDominio);
  // liga de producto: abre su ficha; si ya no está (oculto o borrado), abre la tienda con un aviso
  let p = null, extra = {}, codigo = 200;
  if (m[3]) {
    p = (t.productos || []).find((x) => x.id === m[3] && x.activo !== false) || null;
    if (p) extra = { producto: p.id }; else { extra = { productoNoDisponible: true }; codigo = 404; }
  }
  fs.readFile(PAGINA, 'utf8', async (err, html) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('No encontrado');
    }
    let meta = '';
    if (!m[2]) { try { meta = await metaOG(req, t, p, enDominio); } catch (e) { console.error('[tienda] sin vista previa:', e.message); } }
    res.writeHead(codigo, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : conConfig(html, t, enDominio, extra, meta));
  });
}

// ---------- plantillas nuevas: página, panel "Editar todo", vista previa y archivos de app ----------
const jsonInerte = (o) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
const leerTema = (archivo) => new Promise((ok) => fs.readFile(path.join(DIR_TEMAS, archivo), 'utf8', (e, x) => ok(e ? null : x)));
async function servirTema(req, res, t, m, enDominio) {
  const si = sitioDe(t), raiz = enDominio ? '' : '/tienda/' + t.slug;
  if (m[4] === 'manifest.webmanifest') return servirManifiesto(req, res, t, si, raiz);
  if (m[4] === 'icono.svg') return enviarTexto(req, res, 200, 'image/svg+xml', iconoSVG(si), 'public, max-age=3600');
  if (m[4] === 'sw.js') {
    const plantilla = await leerTema('sw.js');
    if (!plantilla) return noEncontrado(res);
    // la versión cambia con cada publicación: los teléfonos bajan la tienda nueva solos
    const version = crypto.createHash('sha256').update(JSON.stringify([si, t.tema, (t.productos || []).length])).digest('hex').slice(0, 10);
    const js = plantilla.replace('__VERSION__', () => version).replace('__RAIZ__', () => JSON.stringify(raiz).slice(1, -1));
    return enviarTexto(req, res, 200, 'text/javascript; charset=utf-8', js, 'no-cache', { 'Service-Worker-Allowed': raiz + '/' });
  }
  const q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const admin = !!m[2], previa = !admin && q.get('vista') === 'previa';
  const tema = previa && sitio.TEMAS_NUEVOS.includes(q.get('tema')) ? q.get('tema') : si.tema;
  const html = await leerTema(admin ? 'admin.html' : tema + '.html');
  const comun = admin ? '' : await leerTema('comun.js');
  if (html === null || comun === null) return noEncontrado(res);
  let p = null, extra = {}, codigo = 200;
  if (m[3]) {
    p = (t.productos || []).find((x) => x.id === m[3] && x.activo !== false) || null;
    if (p) extra = { producto: p.id }; else { extra = { productoNoDisponible: true }; codigo = 404; }
  }
  const nonce = crypto.randomBytes(16).toString('base64');
  const esc = escAttr, nombre = si.negocio.nombre;
  let head = '';
  if (!enDominio || previa || admin) head += '<meta name="robots" content="noindex">\n';
  if (admin) {
    head += `<title>Editar todo · ${esc(nombre)}</title>\n<script id="tienda-cfg" type="application/json">${jsonInerte({ slug: t.slug, dominio: !!enDominio, raiz, tema: si.tema, nombre })}</script>\n`;
  } else {
    let meta = '';
    if (!previa) { try { meta = await metaOG(req, t, p, enDominio); } catch (e) { console.error('[tienda] sin vista previa:', e.message); } }
    const color = si.diseno.modo === 'claro' ? '#f5f4f0' : '#0b0c0f';
    head += `<title>${esc(p ? p.nombre + ' · ' + nombre : nombre + (si.negocio.lema ? ' · ' + si.negocio.lema : ''))}</title>\n`
      + `<meta name="description" content="${esc(si.portada.subtitulo || si.negocio.lema || 'Catálogo de ' + nombre + '. Pide por WhatsApp.')}">\n`
      + `<meta name="theme-color" content="${color}">\n<link rel="manifest" href="${raiz}/manifest.webmanifest">\n`
      + `<link rel="icon" href="${si.negocio.logo ? '/tienda-foto/' + si.negocio.logo : raiz + '/icono.svg'}">\n<link rel="apple-touch-icon" href="${si.negocio.logo ? '/tienda-foto/' + si.negocio.logo : raiz + '/icono.svg'}">\n`
      + meta;
    const prods = (t.productos || []).filter((x) => x.activo !== false).sort((a, b) => a.orden - b.orden).map((x) => vistaProd(x, t, false));
    const cfg = { slug: t.slug, dominio: !!enDominio, raiz, tema, previa, sitio: sitio.vistaSitio(si), categorias: t.categorias || [], productos: prods, cobro: cobro.publicoCfg(t, si), ...extra };
    head += `<script id="tienda-cfg" type="application/json">${jsonInerte(cfg)}</script>\n<script nonce="${nonce}">\n${comun}\n</script>\n`;
    if (!previa) head += sitio.codigoApps(si, nonce);
  }
  const cuerpo = html.replace(/<script>/g, () => `<script nonce="${nonce}">`).replace('</head>', () => head + '</head>');
  const cab = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': sitio.politicaCSP(previa || admin ? null : si, nonce),
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };
  if (previa || admin) cab['X-Robots-Tag'] = 'noindex';
  res.writeHead(codigo, cab);
  res.end(req.method === 'HEAD' ? undefined : cuerpo);
}
// Página de regreso del pago: solo con la liga secreta del cliente (?k=). No trae datos del pedido en el HTML:
// la página los pide a la API, que de paso vuelve a preguntar al proveedor (sirve aunque el aviso automático no llegue).
async function servirPedido(req, res, t, idPedido, enDominio) {
  const q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
  const cab = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  const o = cobro.buscarConLlave(t, idPedido, q.get('k'));
  const html = o && (await leerTema('pedido.html'));
  if (!html) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...cab });
    return res.end('Esta liga de pedido no es válida. Revisa que esté completa o escríbele a la tienda.');
  }
  const si = sitioDe(t), raiz = enDominio ? '' : '/tienda/' + t.slug, nonce = crypto.randomBytes(16).toString('base64');
  const cfg = { slug: t.slug, raiz, tema: si.tema, id: o.id,
    negocio: { nombre: si.negocio.nombre, logo: si.negocio.logo ? '/tienda-foto/' + si.negocio.logo : '', logoTexto: si.negocio.logoTexto, whatsapp: si.negocio.whatsapp },
    diseno: { principal: si.diseno.principal, acento: si.diseno.acento, modo: si.diseno.modo, tipografia: si.diseno.tipografia } };
  const head = `<meta name="robots" content="noindex">\n<title>Tu pedido ${escAttr(o.id)} · ${escAttr(si.negocio.nombre)}</title>\n<meta name="theme-color" content="${si.diseno.modo === 'claro' ? '#f5f4f0' : '#0b0c0f'}">\n`
    + `<script id="tienda-cfg" type="application/json">${jsonInerte(cfg)}</script>\n`;
  const cuerpo = html.replace(/<script>/g, () => `<script nonce="${nonce}">`).replace('</head>', () => head + '</head>');
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': sitio.politicaCSP(null, nonce), ...cab });
  res.end(req.method === 'HEAD' ? undefined : cuerpo);
}
function enviarTexto(req, res, codigo, tipo, cuerpo, cache, extra = {}) {
  res.writeHead(codigo, { 'Content-Type': tipo, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(req.method === 'HEAD' ? undefined : cuerpo);
}
// Ícono de la app: las letras del logo sobre el color de la tienda (sin depender de programas para achicar fotos)
function iconoSVG(si) {
  const p = si.diseno.principal, a = si.diseno.acento, letras = escAttr(si.negocio.logoTexto || si.negocio.nombre.slice(0, 2).toUpperCase());
  const lum = sitio.contraste(p, '#ffffff') >= 3 ? '#ffffff' : '#0b0c0e';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${p}"/><circle cx="404" cy="108" r="34" fill="${a}"/>`
    + `<text x="256" y="256" dy=".35em" text-anchor="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-weight="800" font-size="${letras.length > 2 ? 170 : 210}" fill="${lum}" letter-spacing="-8">${letras}</text></svg>`;
}
async function servirManifiesto(req, res, t, si, raiz) {
  const icons = [{ src: raiz + '/icono.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }];
  if (si.negocio.logo) {
    const im = (t.imagenes || []).find((x) => x.archivoId === si.negocio.logo);
    const md = await medidaFoto(si.negocio.logo);
    if (im && md && md.w >= 144 && Math.abs(md.w - md.h) <= md.w * 0.05) icons.unshift({ src: '/tienda-foto/' + si.negocio.logo, sizes: `${md.w}x${md.h}`, type: im.tipo, purpose: 'any' });
  }
  const color = si.diseno.modo === 'claro' ? '#f5f4f0' : '#0b0c0f';
  const man = { name: si.negocio.nombre + (si.negocio.lema ? ' · ' + si.negocio.lema : ''), short_name: si.negocio.nombre.slice(0, 24), description: si.portada.subtitulo || 'Catálogo en línea. Pide por WhatsApp.',
    lang: 'es-MX', start_url: raiz + '/', scope: raiz + '/', display: 'standalone', background_color: color, theme_color: color, icons };
  return enviarTexto(req, res, 200, 'application/manifest+json; charset=utf-8', JSON.stringify(man), 'no-cache');
}

async function servirFoto(req, res, ruta) {
  const archivoId = ruta.slice('/tienda-foto/'.length);
  const p = /^t[fi]-[a-z0-9-]+$/.test(archivoId) && archivoPublico(archivoId);
  const buf = p && (await store.leerArchivo(archivoId));
  if (!buf) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Foto no encontrada');
  }
  res.writeHead(200, { 'Content-Type': p.tipo || 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' });
  res.end(buf);
}

// ---------- API publica + dueno: /api/tienda/:slug/... ----------
async function manejarAPI(req, res, ruta) {
  const partes = ruta.split('/').filter(Boolean); // ['api', 'tienda', slug, ...]
  const t = porSlug(partes[2]);
  if (!t) return enviar(res, 404, { error: 'Tienda no encontrada' });
  const [, , , accion, pid, sub, subId] = partes;

  if (!accion && req.method === 'GET') return enviar(res, 200, catalogo(t, false));

  // De aqui en adelante, solo el dueno con su PIN
  // Estadísticas: cualquiera manda eventos (solo suman contadores); verlas es solo para el dueño
  if (accion === 'evento' && !pid && req.method === 'POST') return registrarEvento(req, res, t);
  // Cobro con tarjeta y pedidos (solo plantillas nuevas; en La Caja estas rutas no existen, como siempre)
  if (['pedido', 'webhook', 'cobro', 'pedidos'].includes(accion)) {
    if (!sitio.esNuevo(t)) return enviar(res, 404, { error: 'Ruta no encontrada' });
    if (accion === 'pedido' || accion === 'webhook') return cobro.publico(req, res, t, accion, pid, sub);
    if (!verificarPin(req, res, t)) return;
    return cobro.dueno(req, res, t, accion, pid, sub);
  }
  if (!['entrar', 'productos', 'todo', 'diseno', 'musica', 'estadisticas', 'sitio', 'categorias', 'imagen'].includes(accion)) return enviar(res, 404, { error: 'Ruta no encontrada' });
  if (!verificarPin(req, res, t)) return;
  if (['sitio', 'categorias', 'imagen'].includes(accion) || (accion === 'productos' && sub)) {
    if (!sitio.esNuevo(t)) return enviar(res, 409, { error: 'Esta tienda usa la plantilla La Caja: su diseño se cambia en Personalizar' });
    return manejarEditarTodo(req, res, t, accion, pid, sub, subId);
  }

  if (accion === 'entrar' && !pid && req.method === 'POST') return enviar(res, 200, { ok: true });
  if (accion === 'todo' && !pid && req.method === 'GET') return enviar(res, 200, catalogo(t, true));
  if (accion === 'estadisticas' && !pid && req.method === 'GET') { volcarStats(); return enviar(res, 200, resumenStats(t)); }

  // Publicar el diseño (o deshacer: vuelve al que estaba publicado antes)
  if (accion === 'diseno' && !pid && req.method === 'PATCH') {
    if (+req.headers['content-length'] > MAX_DISENO) return enviar(res, 413, { error: 'Demasiado contenido' });
    const crudo = await leerHasta(req, MAX_DISENO);
    if (!crudo) return enviar(res, 413, { error: 'Demasiado contenido' });
    let body;
    try { body = JSON.parse(crudo.toString('utf8') || '{}'); } catch (e) { return enviar(res, 400, { error: 'JSON no válido' }); }
    if (esObjeto(body) && Object.keys(body).length === 1 && body.deshacer === true) {
      if (!t.disenoAnterior) return enviar(res, 400, { error: 'No hay cambios para deshacer' });
      [t.diseno, t.disenoAnterior] = [t.disenoAnterior, t.diseno || {}];
    } else {
      const v = validarDiseno(body, t);
      if (v.error) return enviar(res, 400, { error: v.error });
      t.disenoAnterior = t.diseno || {};
      t.diseno = v.diseno;
    }
    guardar();
    return enviar(res, 200, { diseno: t.diseno, anterior: t.disenoAnterior });
  }

  // Canciones propias: subir (cuerpo = el mp3), renombrar y borrar
  if (accion === 'musica' && !pid && req.method === 'POST') {
    const q = new URLSearchParams(req.url.split('?')[1] || '');
    const n = nombreRola(q.get('nombre'));
    if (n.error) return enviar(res, 400, { error: n.error });
    if (propias(t).length >= MAX_PROPIAS) return enviar(res, 409, { error: `Ya tienes ${MAX_PROPIAS} canciones. Borra una para subir otra.`, limite: MAX_PROPIAS });
    const MSG = 'La canción pesa más de 12 MB';
    if (+req.headers['content-length'] > MAX_ROLA) return muyGrande(req, res, MSG);
    if (!puedeSubir(t)) return enviar(res, 429, { error: 'Muchas subidas seguidas. Espera unos minutos.' });
    const buf = await leerHasta(req, MAX_ROLA);
    if (!buf) return muyGrande(req, res, MSG);
    if (!esMp3(buf)) return enviar(res, 415, { error: 'Ese archivo no es MP3' });
    let final = null;
    try { final = await normalizarMp3(buf); } catch (e) { final = null; }
    if (propias(t).length >= MAX_PROPIAS) return enviar(res, 409, { error: `Ya tienes ${MAX_PROPIAS} canciones. Borra una para subir otra.`, limite: MAX_PROPIAS });
    const archivoId = 'tm-' + id();
    await store.guardarArchivo(archivoId, final || buf, 'audio/mpeg');
    const r = { id: 'tuya-' + id(), nombre: n.nombre, archivoId, bytes: (final || buf).length, creado: new Date().toISOString(), normalizada: !!final };
    if (!Array.isArray(t.rolasPropias)) t.rolasPropias = [];
    t.rolasPropias.push(r);
    guardar();
    return enviar(res, 201, { ...vistaPropia(r), normalizada: r.normalizada });
  }
  if (accion === 'musica' && pid) {
    const r = propias(t).find((x) => x.id === pid);
    if (!r) return enviar(res, 404, { error: 'Canción no encontrada' });
    if (req.method === 'PATCH') {
      const crudo = await leerHasta(req, 4096);
      if (!crudo) return enviar(res, 413, { error: 'Demasiado contenido' });
      let body;
      try { body = JSON.parse(crudo.toString('utf8') || '{}') || {}; } catch (e) { return enviar(res, 400, { error: 'JSON no válido' }); }
      const n = nombreRola(body.nombre);
      if (n.error) return enviar(res, 400, { error: n.error });
      r.nombre = n.nombre; guardar();
      return enviar(res, 200, vistaPropia(r));
    }
    if (req.method === 'DELETE') {
      t.rolasPropias = propias(t).filter((x) => x !== r);
      // si era la música elegida, la tienda vuelve a la de siempre
      if (t.diseno && t.diseno.musica === r.id) { t.diseno = { ...t.diseno }; delete t.diseno.musica; }
      if (t.disenoAnterior && t.disenoAnterior.musica === r.id) { t.disenoAnterior = { ...t.disenoAnterior }; delete t.disenoAnterior.musica; }
      guardar();
      await store.borrarArchivo(r.archivoId).catch((e) => console.error('[tienda] no se borró la canción:', e.message));
      return enviar(res, 200, { ok: true, diseno: t.diseno || {}, anterior: t.disenoAnterior || null });
    }
    return enviar(res, 405, { error: 'Método no permitido' });
  }

  if (accion === 'productos' && !pid && req.method === 'POST') {
    const q = new URLSearchParams(req.url.split('?')[1] || '');
    const nombre = String(q.get('nombre') || '').trim().slice(0, 80);
    const cat = String(q.get('cat') || '');
    if (!nombre) return enviar(res, 400, { error: 'Escribe el nombre del producto' });
    if (!categoriasDe(t).includes(cat)) return enviar(res, 400, { error: 'Categoría no válida' });
    const tipo = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!TIPOS.includes(tipo)) return enviar(res, 415, { error: 'Sube una foto JPG, PNG o WEBP' });
    if (+req.headers['content-length'] > MAX_FOTO) return muyGrande(req, res);
    const buf = await leerHasta(req, MAX_FOTO);
    if (!buf) return muyGrande(req, res);
    if (!esImagen(buf, tipo)) return enviar(res, 400, { error: 'La foto llegó dañada o no es una imagen' });
    const archivoId = 'tf-' + id();
    await store.guardarArchivo(archivoId, buf, tipo);
    const ordenes = (t.productos || []).map((p) => p.orden).filter(Number.isFinite);
    const p = { id: id(), nombre, cat, archivoId, tipo, activo: true, orden: ordenes.length ? Math.min(...ordenes) - 1 : 0, creado: new Date().toISOString() };
    if (!Array.isArray(t.productos)) t.productos = [];
    t.productos.push(p);
    guardar();
    // Que falle la publicacion para redes nunca tumba la subida del producto
    try { borradoresProducto(t, p); } catch (e) { console.error('[tienda] no se creó la publicación:', e.message); }
    return enviar(res, 201, vistaProd(p, t, true));
  }

  if (accion === 'productos' && pid) {
    const p = (t.productos || []).find((x) => x.id === pid);
    if (!p) return enviar(res, 404, { error: 'Producto no encontrado' });
    if (req.method === 'PATCH') {
      const crudo = await leerHasta(req, 64 * 1024);
      if (!crudo) return enviar(res, 413, { error: 'Demasiado contenido' });
      let body;
      try { body = JSON.parse(crudo.toString('utf8') || '{}') || {}; } catch (e) { return enviar(res, 400, { error: 'JSON no válido' }); }
      const cambios = {};
      if (body.nombre !== undefined) {
        const n = String(body.nombre).trim().slice(0, 80);
        if (!n) return enviar(res, 400, { error: 'Escribe el nombre del producto' });
        cambios.nombre = n;
      }
      if (!esObjeto(body)) return enviar(res, 400, { error: 'Formato no válido' });
      if (body.cat !== undefined) {
        if (!categoriasDe(t).includes(body.cat)) return enviar(res, 400, { error: 'Categoría no válida' });
        cambios.cat = body.cat;
      }
      const extras = sitio.CAMPOS_PRODUCTO.filter((k) => body[k] !== undefined);
      if (extras.length) {
        if (!sitio.esNuevo(t)) return enviar(res, 400, { error: 'Esta plantilla no usa esos datos' });
        const v = sitio.validarProductoExtra(body, p);
        if (v.error) return enviar(res, 400, { error: v.error });
        Object.assign(cambios, v.cambios);
      }
      if (body.activo !== undefined) {
        if (typeof body.activo !== 'boolean') return enviar(res, 400, { error: 'activo debe ser true o false' });
        cambios.activo = body.activo;
      }
      if (body.orden !== undefined) {
        if (typeof body.orden !== 'number' || !Number.isFinite(body.orden)) return enviar(res, 400, { error: 'orden debe ser un número' });
        cambios.orden = body.orden;
      }
      Object.assign(p, cambios);
      guardar();
      return enviar(res, 200, vistaProd(p, t, true));
    }
    if (req.method === 'DELETE') {
      t.productos = t.productos.filter((x) => x.id !== p.id);
      // Un producto que ya no se vende no se anuncia: sus borradores pendientes se descartan
      for (const pub of estado.publicaciones) {
        if (pub.productoId === p.id && pub.tiendaSlug === t.slug && pub.estado !== 'publicado') pub.estado = 'descartado';
      }
      // si era el de la portada o el producto estrella, se quita de ahí (el resto del sitio queda igual)
      for (const k of ['sitio', 'sitioAnterior']) {
        const x = t[k];
        if (!esObjeto(x)) continue;
        if (x.portada && x.portada.productoId === p.id) x.portada.productoId = null;
        if (x.portada && Array.isArray(x.portada.banners)) x.portada.banners.forEach((b) => { if (b.productoId === p.id) b.productoId = null; });
        if (x.estrella && x.estrella.productoId === p.id) x.estrella.productoId = null;
      }
      guardar();
      for (const a of [p.archivoId, ...(p.fotos || []).map((f) => f.archivoId)]) await store.borrarArchivo(a).catch((e) => console.error('[tienda] no se borró la foto:', e.message));
      return enviar(res, 200, { ok: true });
    }
  }
  return enviar(res, 404, { error: 'Ruta no encontrada' });
}

// Categorías válidas: las fijas de VTL (La Caja) o las que el dueño armó en su plantilla nueva
const categoriasDe = (t) => (sitio.esNuevo(t) ? (t.categorias || []).map((c) => c.id) : CATEGORIAS);
const MAX_IMAGENES = 40, MAX_FOTOS_PRODUCTO = 8;
async function leerJSON(req, res, max) {
  if (+req.headers['content-length'] > max) { enviar(res, 413, { error: 'Demasiado contenido' }); return undefined; }
  const crudo = await leerHasta(req, max);
  if (!crudo) { enviar(res, 413, { error: 'Demasiado contenido' }); return undefined; }
  try { return JSON.parse(crudo.toString('utf8') || '{}'); } catch (e) { enviar(res, 400, { error: 'JSON no válido' }); return undefined; }
}
// Cobro con tarjeta y pedidos (tiendas/cobro.js) con las utilidades de aquí
const cobro = require('./tiendas/cobro').crear({ enviar, leerJSON, guardar, ipDe, baseDe, sitioDe, huella });
// Una imagen subida tal cual (JPG/PNG/WEBP), con el mismo límite y revisión de bytes que las fotos de producto
async function recibirImagen(req, res, t) {
  const tipo = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (!TIPOS.includes(tipo)) { enviar(res, 415, { error: 'Sube una imagen JPG, PNG o WEBP' }); return null; }
  if (+req.headers['content-length'] > MAX_FOTO) { muyGrande(req, res); return null; }
  if (!puedeSubir(t)) { enviar(res, 429, { error: 'Muchas subidas seguidas. Espera unos minutos.' }); return null; }
  const buf = await leerHasta(req, MAX_FOTO);
  if (!buf) { muyGrande(req, res); return null; }
  if (!esImagen(buf, tipo)) { enviar(res, 400, { error: 'La imagen llegó dañada o no es una imagen' }); return null; }
  return { buf, tipo };
}
const usaImagen = (x, archivoId) => esObjeto(x) && ((x.negocio && x.negocio.logo === archivoId) || (x.portada && Array.isArray(x.portada.banners) && x.portada.banners.some((b) => b.imagen === archivoId)));
// "Editar todo": publicar el sitio, categorías, logo/banners y fotos extra (ya pasó el PIN)
async function manejarEditarTodo(req, res, t, accion, pid, sub, subId) {
  if (accion === 'sitio' && !pid && req.method === 'PATCH') {
    const body = await leerJSON(req, res, sitio.MAX_SITIO);
    if (body === undefined) return;
    if (esObjeto(body) && Object.keys(body).length === 1 && body.deshacer === true) {
      if (!t.sitioAnterior) return enviar(res, 400, { error: 'No hay cambios para deshacer' });
      [t.sitio, t.sitioAnterior] = [t.sitioAnterior, sitioDe(t)];
    } else {
      const ctx = { imagenes: new Set((t.imagenes || []).map((x) => x.archivoId)), productos: new Set((t.productos || []).map((x) => x.id)) };
      const v = sitio.validarSitio(body, ctx);
      if (v.error) return enviar(res, 400, { error: v.error });
      t.sitioAnterior = sitioDe(t);
      t.sitio = v.sitio;
    }
    // la plantilla y los datos que ve el panel siguen al sitio publicado
    t.tema = t.sitio.tema;
    t.nombre = t.sitio.negocio.nombre;
    if (t.sitio.negocio.whatsapp) t.whatsapp = t.sitio.negocio.whatsapp;
    if (t.sitio.negocio.sucursales && t.sitio.negocio.sucursales[0]) t.direccion = t.sitio.negocio.sucursales[0].direccion;
    guardar();
    return enviar(res, 200, { sitio: sitioDe(t), anterior: t.sitioAnterior, tema: t.tema });
  }
  if (accion === 'categorias' && !pid && req.method === 'PUT') {
    const body = await leerJSON(req, res, 16 * 1024);
    if (body === undefined) return;
    const v = sitio.validarCategorias(esObjeto(body) ? body.categorias : body, t);
    if (v.error) return enviar(res, 400, { error: v.error });
    t.categorias = v.categorias;
    guardar();
    return enviar(res, 200, { categorias: t.categorias });
  }
  if (accion === 'imagen' && !pid && req.method === 'POST') {
    const uso = new URLSearchParams(req.url.split('?')[1] || '').get('uso');
    if (!['logo', 'banner'].includes(uso)) return enviar(res, 400, { error: 'Uso de imagen no válido' });
    if ((t.imagenes || []).length >= MAX_IMAGENES) return enviar(res, 409, { error: `Ya tienes ${MAX_IMAGENES} imágenes. Borra una para subir otra.` });
    const im = await recibirImagen(req, res, t);
    if (!im) return;
    const archivoId = 'ti-' + id();
    await store.guardarArchivo(archivoId, im.buf, im.tipo);
    if (!Array.isArray(t.imagenes)) t.imagenes = [];
    t.imagenes.push({ archivoId, tipo: im.tipo, uso, bytes: im.buf.length, creado: new Date().toISOString() });
    guardar();
    return enviar(res, 201, { id: archivoId, src: '/tienda-foto/' + archivoId, uso });
  }
  if (accion === 'imagen' && pid && !sub && req.method === 'DELETE') {
    const im = (t.imagenes || []).find((x) => x.archivoId === pid);
    if (!im) return enviar(res, 404, { error: 'Imagen no encontrada' });
    if (usaImagen(t.sitio, pid) || usaImagen(t.sitioAnterior, pid)) return enviar(res, 409, { error: 'Esa imagen está en uso en tu tienda (o en el diseño anterior). Quítala y publica primero.' });
    t.imagenes = t.imagenes.filter((x) => x !== im);
    guardar();
    await store.borrarArchivo(pid).catch((e) => console.error('[tienda] no se borró la imagen:', e.message));
    return enviar(res, 200, { ok: true });
  }
  if (accion === 'productos' && pid && sub === 'fotos') {
    const p = (t.productos || []).find((x) => x.id === pid);
    if (!p) return enviar(res, 404, { error: 'Producto no encontrado' });
    if (!subId && req.method === 'POST') {
      if ((p.fotos || []).length >= MAX_FOTOS_PRODUCTO) return enviar(res, 409, { error: `Cada producto lleva hasta ${MAX_FOTOS_PRODUCTO + 1} fotos` });
      const im = await recibirImagen(req, res, t);
      if (!im) return;
      const archivoId = 'tf-' + id();
      await store.guardarArchivo(archivoId, im.buf, im.tipo);
      if (!Array.isArray(p.fotos)) p.fotos = [];
      p.fotos.push({ archivoId, tipo: im.tipo });
      guardar();
      return enviar(res, 201, vistaProd(p, t, true));
    }
    if (subId && req.method === 'DELETE') {
      const f = (p.fotos || []).find((x) => x.archivoId === subId);
      if (!f) return enviar(res, 404, { error: 'Foto no encontrada' });
      p.fotos = p.fotos.filter((x) => x !== f);
      guardar();
      await store.borrarArchivo(subId).catch((e) => console.error('[tienda] no se borró la foto:', e.message));
      return enviar(res, 200, vistaProd(p, t, true));
    }
    // poner una foto extra como principal (la principal pasa a extra)
    if (subId && req.method === 'PATCH') {
      const f = (p.fotos || []).find((x) => x.archivoId === subId);
      if (!f) return enviar(res, 404, { error: 'Foto no encontrada' });
      const antes = { archivoId: p.archivoId, tipo: p.tipo };
      p.archivoId = f.archivoId; p.tipo = f.tipo;
      p.fotos = p.fotos.map((x) => (x === f ? antes : x));
      guardar();
      return enviar(res, 200, vistaProd(p, t, true));
    }
  }
  return enviar(res, 404, { error: 'Ruta no encontrada' });
}

// ---------- panel: /api/tiendas (ya paso por PANEL_PASSWORD) ----------
const RE_SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
function manejarPanel(req, res, partes, body) {
  if (req.method === 'GET' && !partes[2]) return enviar(res, 200, lista().map(vistaPanel));
  // Tienda nueva con plantilla nueva: el dueño la llena desde su "Editar todo"
  if (req.method === 'POST' && !partes[2]) {
    if (!esObjeto(body)) return enviar(res, 400, { error: 'Formato no válido' });
    const slug = String(body.slug || '');
    if (!RE_SLUG.test(slug) || ['admin', 'api', 'nueva'].includes(slug)) return enviar(res, 400, { error: 'La liga (slug) va en minúsculas, números y guiones, de 3 a 40 letras' });
    if (porSlug(slug)) return enviar(res, 409, { error: 'Ya existe una tienda con esa liga' });
    if (!sitio.TEMAS_NUEVOS.includes(body.tema)) return enviar(res, 400, { error: 'Plantilla no válida' });
    const nombre = textoPlano(String(body.nombre || ''));
    if (!nombre || [...nombre].length > 60) return enviar(res, 400, { error: 'Escribe el nombre (máximo 60 letras)' });
    let wa = '';
    if (body.whatsapp !== undefined && body.whatsapp !== '') { wa = sitio.whatsappValido(body.whatsapp); if (!wa) return enviar(res, 400, { error: 'WhatsApp no válido' }); }
    const t = { slug, nombre, whatsapp: wa, direccion: '', pin: pinNuevo(), empresaId: null, tema: body.tema, categorias: [], imagenes: [], productos: [], creado: new Date().toISOString() };
    t.sitio = sitio.sitioInicial(body.tema, t);
    lista().push(t);
    guardar();
    return enviar(res, 201, vistaPanel(t));
  }
  if (req.method === 'PATCH' && partes[2]) {
    const t = porSlug(partes[2]);
    if (!t) return enviar(res, 404, { error: 'Tienda no encontrada' });
    const cambios = {};
    if (body.pin !== undefined) {
      if (!/^\d{4,8}$/.test(String(body.pin))) return enviar(res, 400, { error: 'El PIN debe tener de 4 a 8 números' });
      cambios.pin = String(body.pin);
    }
    if (body.empresaId !== undefined) {
      if (body.empresaId === null || body.empresaId === '') cambios.empresaId = null;
      else if ((estado.empresas || []).some((e) => e.id === body.empresaId)) cambios.empresaId = body.empresaId;
      else return enviar(res, 400, { error: 'Esa empresa no existe' });
    }
    if (body.whatsapp !== undefined) {
      const w = String(body.whatsapp).replace(/\D/g, '');
      if (w.length < 10 || w.length > 13) return enviar(res, 400, { error: 'WhatsApp no válido' });
      cambios.whatsapp = w.length === 10 ? '52' + w : w;
    }
    if (body.dominio !== undefined) {
      const v = validarDominio(body.dominio, t);
      if (v.error) return enviar(res, 400, { error: v.error });
      cambios.dominio = v.dominio;
    }
    if (body.www !== undefined) {
      if (typeof body.www !== 'boolean') return enviar(res, 400, { error: 'www debe ser true o false' });
      cambios.www = body.www;
    }
    if (body.diseno !== undefined) {
      if (body.diseno !== null && !(esObjeto(body.diseno) && !Object.keys(body.diseno).length)) return enviar(res, 400, { error: 'Desde el panel solo se puede reiniciar el diseño' });
      cambios.disenoAnterior = t.diseno || {};
      cambios.diseno = {};
    }
    if (body.direccion !== undefined) {
      const d = String(body.direccion).trim().slice(0, 200);
      if (!d) return enviar(res, 400, { error: 'Escribe la dirección' });
      cambios.direccion = d;
    }
    // Cambiar de plantilla. A La Caja solo si todos sus productos usan las categorías fijas de VTL.
    if (body.tema !== undefined) {
      if (!sitio.TEMAS.includes(body.tema)) return enviar(res, 400, { error: 'Plantilla no válida' });
      if (body.tema === 'la-caja') {
        if ((t.productos || []).some((p) => !CATEGORIAS.includes(p.cat))) return enviar(res, 400, { error: 'Para usar La Caja, todos los productos deben estar en sus categorías fijas' });
        cambios.tema = undefined;
      } else {
        if (!sitio.esNuevo(t)) {
          // viene de La Caja: sus categorías fijas pasan a ser categorías propias
          const usadas = CATEGORIAS.filter((c) => (t.productos || []).some((p) => p.cat === c));
          cambios.categorias = t.categorias && t.categorias.length ? t.categorias : usadas.map((c) => ({ id: c, nombre: NOMBRE_CAT[c], icono: 'caja', minimoCajas: 0 }));
        }
        cambios.tema = body.tema;
        cambios.sitio = { ...sitio.completarSitio(t.sitio, body.tema, t), tema: body.tema };
        if (!t.sitio) { cambios.sitio.negocio.whatsapp = t.whatsapp || ''; if (t.direccion) cambios.sitio.negocio.sucursales = [{ nombre: t.nombre, direccion: t.direccion, telefono: '', mapa: '', horario: [] }]; }
      }
    }
    Object.assign(t, cambios);
    if ('tema' in cambios && cambios.tema === undefined) delete t.tema;
    // en las plantillas nuevas el WhatsApp vive en el sitio publicado
    if (cambios.whatsapp && sitio.esNuevo(t) && esObjeto(t.sitio) && esObjeto(t.sitio.negocio)) t.sitio.negocio.whatsapp = cambios.whatsapp;
    guardar();
    return enviar(res, 200, vistaPanel(t));
  }
  return enviar(res, 404, { error: 'Ruta no encontrada' });
}

// ---------- semillas: crea las tiendas que falten (una sola vez, nunca dos a la vez) ----------
let sembrando = null;
function sembrar() {
  if (!sembrando) sembrando = sembrarTodas().finally(() => { sembrando = null; });
  return sembrando;
}
async function sembrarTodas() {
  for (const [slug, datos] of Object.entries(SEMILLAS)) {
    if (porSlug(slug)) continue;
    const dir = path.join(DIR_SEMILLAS, slug);
    let entradas = [];
    try { entradas = JSON.parse(fs.readFileSync(path.join(dir, 'seed.json'), 'utf8')); } catch (e) { console.error(`[tienda] sin seed.json para ${slug}:`, e.message); }
    const productos = [];
    for (const [i, s] of entradas.entries()) {
      if (!CATEGORIAS.includes(s.cat) || !/^[\w.-]+\.(jpe?g|png|webp)$/i.test(s.archivo || '')) continue;
      let buf;
      try { buf = fs.readFileSync(path.join(dir, 'img', s.archivo)); } catch (e) { console.error(`[tienda] falta la foto ${s.archivo}`); continue; }
      const tipo = /\.png$/i.test(s.archivo) ? 'image/png' : /\.webp$/i.test(s.archivo) ? 'image/webp' : 'image/jpeg';
      // Nombre fijo por semilla: si se corta a la mitad, la siguiente vez reescribe los mismos archivos
      const archivoId = `tf-${slug}-s${i}`;
      await store.guardarArchivo(archivoId, buf, tipo);
      productos.push({ id: id(), nombre: String(s.nombre || '').trim().slice(0, 80) || 'Producto', cat: s.cat, archivoId, tipo, activo: true,
        orden: Number.isFinite(s.orden) ? s.orden : i, creado: new Date().toISOString(), semilla: true });
    }
    if (porSlug(slug)) continue; // por si se creo mientras se subian las fotos
    // Las semillas nunca generan publicaciones para redes
    lista().push({ slug, ...datos, pin: pinNuevo(), empresaId: null, productos, creado: new Date().toISOString() });
    guardar();
    console.log(`[tienda] Creada la tienda ${slug} con ${productos.length} productos`);
  }
}

module.exports = { sitio, volcarStats, dimensiones, servirPagina, servirFoto, servirMusica, rolas, manejarAPI, manejarPanel, sembrar, textoProducto, validarDiseno, validarDominio, porDominio, atenderDominio, CATEGORIAS };
