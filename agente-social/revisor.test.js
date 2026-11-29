// Revisor obligatorio: qué deja pasar y qué frena (sin IA ni Meta reales)
const { test } = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const revisor = require('./revisor');

const ahora = new Date('2026-11-28T12:00:00-06:00');
const cat = { productos: [{ nombre: 'Aura', precio: 1096, watts: [40] }, { nombre: 'Cosmo', precio: 1099, watts: [50] }, { nombre: 'Solo', precio: null, watts: [12] }, { nombre: 'Solo Pro', precio: null, watts: [16] }] };
const hey = { id: 'h', nombre: 'HeySong México', noMencionar: 'gtide, celmaxx, +celmaxxgtide.com', revisor: { whatsapp: '56 6722 6620', sucursales: 'Puebla' } };
const graves = (pub, extra = {}) => revisor.revisarTexto({ plataforma: 'instagram', hashtags: [], ...pub }, hey, { ahora, cat, publicaciones: [], ...extra }).filter((p) => p.grave).map((p) => p.que);

test('texto correcto de HeySong pasa sin problemas graves', () => {
  const g = graves({ texto: 'Bocina Aura de 40 W, precio de lanzamiento $1,096. Tienda en Puebla, sucursal centro. WhatsApp 56 6722 6620', hashtags: ['#HEYSONG', '#BocinaAura'] });
  assert.deepEqual(g, []);
});

test('frena precio, watts y WhatsApp que no son los del catálogo', () => {
  assert.ok(graves({ texto: 'Aura a solo $999' }).some((q) => /\$999/.test(q)));
  assert.ok(graves({ texto: 'La Aura de 50 W' }).some((q) => /50 W/.test(q)));
  assert.ok(graves({ texto: 'Pide la tuya al 229 170 8602' }).some((q) => /2291708602/.test(q)));
  assert.ok(graves({ texto: 'Solo Pro a $500' }).some((q) => /no tiene precio confirmado/.test(q)), 'no confunde Solo Pro con Solo');
});

test('frena sucursales no registradas, años viejos, hashtags rotos y promesas', () => {
  assert.ok(graves({ texto: 'Sucursales: CDMX | Puebla | Veracruz' }).some((q) => /CDMX, Veracruz/.test(q)));
  assert.ok(graves({ texto: 'Feliz Navidad', hashtags: ['#Navidad2024'] }).some((q) => /2024/.test(q)));
  assert.ok(graves({ texto: 'Hola', hashtags: ['#Bocina Aura', 'sinGato'] }).some((q) => /Hashtags rotos/.test(q)));
  assert.ok(graves({ texto: 'Producto 100% original, el más barato' }).length >= 2);
  // urgencia: solo aviso (puede ser real)
  const p = revisor.revisarTexto({ plataforma: 'instagram', texto: 'Quedan 5 piezas', hashtags: [] }, hey, { ahora, cat, publicaciones: [] });
  assert.ok(p.some((x) => !x.grave && /urgencia/.test(x.que)));
});

test('marcas prohibidas con excepción "+", etiqueta de IA y publicación repetida', () => {
  assert.ok(graves({ texto: 'También en tiendas Celmaxx' }).some((q) => /No mencionar/.test(q)));
  assert.deepEqual(graves({ texto: 'Pídela en celmaxxgtide.com/aura' }), []);
  assert.ok(graves({ texto: 'Bocina nueva', imagenIA: true }).some((q) => /IA/.test(q)));
  assert.deepEqual(graves({ texto: 'Promo de lanzamiento $1,096 (Imagen creada con IA)', imagenIA: true }), []);
  const texto = 'Llegó la bocina más bonita para tus fiestas de diciembre, pídela ya';
  const otra = { id: 'o', empresaId: 'h', plataforma: 'instagram', estado: 'publicado', publicado: '2026-11-25T19:00:00-06:00', texto };
  assert.ok(graves({ id: 'n', empresaId: 'h', texto, fechaProgramada: '2026-11-28T19:00' }, { publicaciones: [otra] }).some((q) => /Repite/.test(q)));
  assert.deepEqual(graves({ id: 'n', empresaId: 'h', plataforma: 'facebook', texto, fechaProgramada: '2026-11-28T19:00' }, { publicaciones: [otra] }), [], 'otra red no cuenta');
});

test('medidas por tipo, carrusel parejo y reglas de video', () => {
  const m = (ancho, alto, x = {}) => ({ ancho, alto, ...x });
  const g = (f, piezas, pub = {}) => revisor.revisarMedidas(f, piezas, pub).filter((p) => p.grave).map((p) => p.que).join(' | ');
  assert.equal(g('publicacion', [m(1080, 1350)]), '');
  assert.equal(g('publicacion', [m(1080, 1080)]), '');
  assert.match(g('publicacion', [m(1080, 1920)]), /4:5 o 1:1/);
  assert.equal(g('historia', [m(1080, 1920)]), '');
  assert.match(g('historia', [m(1080, 1350)]), /9:16/);
  assert.match(g('publicacion', [m(720, 900)]), /mínimo 1080/);
  assert.match(g('carrusel', [m(1080, 1350), m(1080, 1080)]), /mismo tamaño/);
  const video = { video: { tipo: 'video/mp4' } };
  assert.match(g('reel', [m(1080, 1920, { duracion: 20, audio: false })], video), /no tiene audio/);
  assert.equal(g('reel', [m(1080, 1920, { duracion: 20, audio: true })], video), '');
  assert.match(g('historia', [m(1080, 1920, { duracion: 75, audio: true })], video), /60/);
});

test('revisión completa con imagen real: aprueba lo bueno y reprueba lo vertical en un post', async () => {
  const ff = require('ffmpeg-static');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'revt-'));
  const hacer = (w, h) => { const f = path.join(dir, `${w}x${h}.png`); execFileSync(ff, ['-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=orange:s=${w}x${h}`, '-frames:v', '1', f]); return fs.readFileSync(f); };
  const store = require('./store');
  const fotos = { '/uploads/bien.png': hacer(1080, 1350), '/uploads/alta.png': hacer(1080, 1920) };
  const leerReal = store.leerArchivo;
  store.leerArchivo = async (n) => fotos[n] || null;
  try {
    const emp = { ...hey, revisor: { ...hey.revisor } };
    const ok = await revisor.revisar({ id: 'p1', empresaId: 'h', plataforma: 'instagram', texto: 'Bocina Aura de 40 W a $1,096 (sin catálogo no se revisa)', hashtags: ['#HEYSONG'], imagenUrl: '/uploads/bien.png' }, emp, { publicaciones: [] });
    assert.equal(ok.aprobado, true, JSON.stringify(ok.problemas));
    assert.ok(ok.nota >= 7);
    const mal = await revisor.revisar({ id: 'p2', empresaId: 'h', plataforma: 'instagram', texto: 'Bocina Aura', hashtags: [], imagenUrl: '/uploads/alta.png' }, emp, { publicaciones: [] });
    assert.equal(mal.aprobado, false);
    assert.ok(mal.problemas.some((p) => p.grave && /1080×1920/.test(p.que)));
    const hist = await revisor.revisar({ id: 'p3', empresaId: 'h', plataforma: 'instagram', formato: 'historia', texto: '', imagenUrl: '/uploads/alta.png' }, emp, { publicaciones: [] });
    assert.equal(hist.aprobado, true, JSON.stringify(hist.problemas));
  } finally {
    store.leerArchivo = leerReal;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('lee precios y watts del datos.js de la página de la marca', async () => {
  const real = global.fetch;
  global.fetch = async () => ({ ok: true, text: async () => "const NEGOCIO = { whatsapp: '525667226620', ciudad: 'Puebla' };\nconst PRODUCTOS = [ { nombre: 'Aura', specs: [['40 W', 'potencia'], ['3 h', 'bat']], precio: 1096 }, { nombre: 'Bubble', specs: [['5 W', 'p']] } ];" });
  try {
    const c = await revisor.catalogo({ revisor: { catalogoUrl: 'https://heysong.test/datos.js' } });
    assert.deepEqual(c.productos[0], { nombre: 'Aura', precio: 1096, watts: [40] });
    assert.equal(c.productos[1].precio, null);
    assert.equal(c.whatsapp, '525667226620');
  } finally { global.fetch = real; }
});

test('estilo humano premium: robot, emojis, mayúsculas y la IA solo en promos, máximo 1 de cada 4', () => {
  assert.ok(graves({ texto: 'Descubre la bocina que eleva tu fiesta al siguiente nivel' }).some((q) => /robot/.test(q)));
  assert.ok(graves({ texto: '🔥🔥🎉🎶🔊💥⚡ Llegó' }).some((q) => /7 emojis/.test(q)));
  const avisos = revisor.revisarTexto({ plataforma: 'instagram', texto: 'Ya llegó 🔊🔥🎉🎶 la nueva', hashtags: [] }, hey, { ahora, cat, publicaciones: [] });
  assert.ok(avisos.some((x) => !x.grave && /4 emojis/.test(x.que)));
  assert.ok(graves({ texto: 'LLEGÓ EL SONIDO QUE TU FIESTA NECESITA AHORA MISMO' }).some((q) => /MAYÚSCULAS/.test(q)));
  assert.deepEqual(graves({ texto: 'La HEYSONG Aura trae luces RGB y carga USB' }), [], 'siglas y marcas no cuentan como grito');
  // IA en una publicación normal: no
  assert.ok(graves({ texto: 'Así suena en la tienda (Imagen creada con IA)', imagenIA: true }).some((q) => /publicación normal/.test(q)));
  // promo con IA: sí, pero no dos entre 4 seguidas de la misma cuenta
  const pub = { id: 'n', empresaId: 'h', texto: 'Precio de lanzamiento $1,096 (Escena de fondo creada con IA)', fechaProgramada: '2026-11-28T19:00' };
  const vecina = (id, f, ia) => ({ id, empresaId: 'h', plataforma: 'instagram', estado: 'programado', fechaProgramada: f, texto: ia ? 'Otra promo $1,099 (Imagen creada con IA)' : 'Foto real en tienda' });
  assert.deepEqual(graves(pub, { publicaciones: [vecina('a', '2026-11-27T19:00', false), vecina('b', '2026-11-29T19:00', false), vecina('c', '2026-11-30T19:00', false)] }), []);
  assert.ok(graves(pub, { publicaciones: [vecina('a', '2026-11-27T19:00', false), vecina('b', '2026-11-29T19:00', true)] }).some((q) => /1 de cada 4/.test(q)));
});
