// Historias, carruseles y reels: qué le pide el panel a Meta en cada formato (Meta simulado, nada sale de verdad)
const { test } = require('node:test');
const assert = require('node:assert');

process.env.META_ACCESS_TOKEN = 'token';
process.env.PUBLIC_BASE_URL = 'https://panel.test';
process.env.META_ESPERA_MS = '1';
const store = require('./store');
const imagen = require('./imagen');
const adapters = require('./adapters');

const preparadas = [];
imagen.prepararInstagram = async (url, modo) => { preparadas.push({ url, modo }); return '/generated/ig-' + preparadas.length + '.jpg'; };
store.leerArchivo = async () => Buffer.alloc(2000);
store.borrarArchivo = async () => {};

let llamadas = [];
global.fetch = async (url, opts = {}) => {
  const u = String(url);
  const body = opts.body instanceof URLSearchParams ? Object.fromEntries(opts.body) : {};
  llamadas.push({ url: u, body });
  let d = { id: 'X' + llamadas.length, access_token: 'tp' };
  if (u.includes('fields=status_code')) d = { status_code: 'FINISHED' };
  if (u.endsWith('/video_stories') && body.upload_phase === 'start') d = { video_id: 'V1', upload_url: 'https://rupload.test/V1' };
  if (u.endsWith('/video_stories') && body.upload_phase === 'finish') d = { success: true, post_id: 'PV1' };
  if (u.startsWith('https://rupload.test')) d = { success: true };
  if (u.endsWith('/photo_stories')) d = { success: true, post_id: 'PS1' };
  return { ok: true, status: 200, json: async () => d };
};
const emp = { id: 'h', nombre: 'HeySong México', metaPageId: 'PAG', metaIgId: 'IG' };
const posts = () => llamadas.filter((l) => Object.keys(l.body).length);

test('historia de Instagram con foto: 9:16, media_type STORIES y sin texto', async () => {
  llamadas = []; preparadas.length = 0;
  const r = await adapters.publicar('instagram', { id: 'a1', formato: 'historia', texto: 'Hola', imagenUrl: 'https://panel.test/uploads/h.jpg' }, emp);
  assert.equal(r.ok, true, r.nota);
  assert.equal(preparadas[0].modo, 'historia');
  const cont = posts().find((l) => l.url.endsWith('/IG/media'));
  assert.equal(cont.body.media_type, 'STORIES');
  assert.equal(cont.body.caption, undefined);
  assert.ok(posts().some((l) => l.url.endsWith('/IG/media_publish')));
});

test('carrusel de Instagram: un hijo por foto y luego el CAROUSEL; con 1 foto no se intenta', async () => {
  llamadas = [];
  const r = await adapters.publicar('instagram', { id: 'a2', formato: 'carrusel', texto: 'Tres colores', imagenes: ['/uploads/1.jpg', '/uploads/2.jpg', '/uploads/3.jpg'] }, emp);
  assert.equal(r.ok, true, r.nota);
  const media = posts().filter((l) => l.url.endsWith('/IG/media'));
  assert.equal(media.filter((l) => l.body.is_carousel_item === 'true').length, 3);
  const carr = media.find((l) => l.body.media_type === 'CAROUSEL');
  assert.equal(carr.body.children.split(',').length, 3);
  assert.match(carr.body.caption, /Tres colores/);
  llamadas = [];
  const corto = await adapters.publicar('instagram', { id: 'a3', formato: 'carrusel', imagenes: ['/uploads/1.jpg'] }, emp);
  assert.equal(corto.ok, false); assert.equal(corto.error, 'carrusel_corto');
  assert.equal(posts().length, 0);
});

test('historia de Facebook: foto sin publicar y luego photo_stories; video en 3 pasos', async () => {
  llamadas = [];
  const r = await adapters.publicar('facebook', { id: 'b1', formato: 'historia', imagenUrl: 'https://panel.test/uploads/h.jpg' }, emp);
  assert.equal(r.ok, true, r.nota);
  const foto = posts().find((l) => l.url.endsWith('/PAG/photos'));
  assert.equal(foto.body.published, 'false');
  assert.ok(posts().find((l) => l.url.endsWith('/PAG/photo_stories')).body.photo_id);
  assert.equal(r.idExterno, 'PS1');

  llamadas = [];
  const v = await adapters.publicar('facebook', { id: 'b2', formato: 'historia', video: { archivo: 'video-x', tipo: 'video/mp4' } }, emp);
  assert.equal(v.ok, true, v.nota);
  assert.ok(llamadas.some((l) => l.url === 'https://rupload.test/V1'));
  assert.equal(posts().filter((l) => l.url.endsWith('/video_stories')).map((l) => l.body.upload_phase).join(','), 'start,finish');
});

test('carrusel de Facebook: fotos sin publicar unidas en un solo post del muro', async () => {
  llamadas = [];
  const r = await adapters.publicar('facebook', { id: 'b3', formato: 'carrusel', texto: 'Galería', imagenes: ['/uploads/1.jpg', '/uploads/2.jpg'] }, emp);
  assert.equal(r.ok, true, r.nota);
  const feed = posts().find((l) => l.url.endsWith('/PAG/feed'));
  assert.ok(feed.body['attached_media[0]'] && feed.body['attached_media[1]']);
  assert.ok(posts().filter((l) => l.url.endsWith('/PAG/photos')).every((l) => l.body.published === 'false' && l.body.url.startsWith('https://panel.test/')));
});

test('historia de video en Instagram usa STORIES; reel sin video y TikTok no se simulan', async () => {
  llamadas = [];
  const h = await adapters.publicar('instagram', { id: 'c1', formato: 'historia', texto: 'x', video: { archivo: 'video-x' } }, emp);
  assert.equal(h.ok, true, h.nota);
  const cont = posts().find((l) => l.url.endsWith('/IG/media'));
  assert.equal(cont.body.media_type, 'STORIES'); assert.equal(cont.body.caption, undefined);

  const reel = await adapters.publicar('instagram', { id: 'c2', formato: 'reel', imagenUrl: 'https://x/y.jpg' }, emp);
  assert.equal(reel.ok, false); assert.equal(reel.error, 'sin_video');
  const tt = await adapters.publicar('tiktok', { id: 'c3', video: { archivo: 'video-x' } }, emp);
  assert.equal(tt.ok, false); assert.equal(tt.simulado, false); assert.match(tt.nota, /app aprobada/);
});
