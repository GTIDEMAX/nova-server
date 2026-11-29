const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const CLAVE = 'clave-de-prueba-123';
const SECRETO = 'secreto-de-prueba';
const procesos = [];
const dirs = [];
let base, sinClave;

async function arrancar(puerto, extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agente-'));
  dirs.push(dir);
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: puerto, DATA_FILE: path.join(dir, 'data.json'), SCHEDULER_INTERVAL_MS: '200', ...extra };
  const p = spawn(process.execPath, ['server.js'], { cwd: __dirname, env });
  procesos.push(p);
  let err = '';
  p.stderr.on('data', (d) => (err += d));
  await new Promise((ok, mal) => {
    p.stdout.on('data', (d) => /AGENTE SOCIAL en/.test(d) && ok());
    p.on('exit', () => mal(new Error(err)));
  });
  return 'http://localhost:' + puerto;
}

before(async () => {
  base = await arrancar(4801, { PANEL_PASSWORD: CLAVE, META_APP_SECRET: SECRETO, BOT_TOKEN: 'bot' });
  sinClave = await arrancar(4802, {});
});
after(() => {
  procesos.forEach((p) => p.kill());
  dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});

const auth = (clave) => ({ authorization: 'Basic ' + Buffer.from('x:' + clave).toString('base64') });
const api = async (ruta, method = 'GET', body) => {
  const r = await fetch(base + ruta, { method, headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  return r.json();
};

test('el panel exige la contraseña correcta', async () => {
  for (const r of ['/', '/api/estado', '/api/clientes', '/api//estado', '/api/bot/../estado']) {
    assert.equal((await fetch(base + r)).status, 401, r);
  }
  assert.equal((await fetch(base + '/api/estado', { headers: auth('otra') })).status, 401);
  assert.equal((await fetch(base + '/api/empresas', { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await fetch(base + '/api/estado', { headers: auth(CLAVE) })).status, 200);
});

test('sin PANEL_PASSWORD queda cerrado', async () => {
  assert.equal((await fetch(sinClave + '/api/estado')).status, 503);
  assert.equal((await fetch(sinClave + '/api/estado', { headers: auth('') })).status, 503);
});

test('otra web no puede disparar acciones (CSRF)', async () => {
  const r = await fetch(base + '/api/empresas', { method: 'POST', headers: { ...auth(CLAVE), 'content-type': 'text/plain' }, body: '{"nombre":"x"}' });
  assert.equal(r.status, 415);
});

test('rutas publicas siguen abiertas y el bot usa su token', async () => {
  assert.equal((await fetch(base + '/widget/nada')).status, 404);
  assert.equal((await fetch(base + '/feed/nada')).status, 404);
  assert.equal((await fetch(base + '/api/bot/siguiente')).status, 401);
  assert.equal((await fetch(base + '/api/bot/siguiente', { headers: { 'x-bot-token': 'bot' } })).status, 200);
});

test('el webhook solo acepta mensajes firmados por Meta', async () => {
  const body = JSON.stringify({ entry: [] });
  const enviar = (url, firma) => fetch(url + '/webhook/whatsapp', { method: 'POST', body, headers: firma ? { 'x-hub-signature-256': firma } : {} });
  const firmar = (s) => 'sha256=' + crypto.createHmac('sha256', s).update(body).digest('hex');
  assert.equal((await enviar(base)).status, 403);
  assert.equal((await enviar(base, firmar('falso'))).status, 403);
  assert.equal((await enviar(sinClave, firmar(''))).status, 403);
  assert.equal((await enviar(base, firmar(SECRETO))).status, 200);
});

test('lo simulado no se marca como publicado ni respondido, y las fotos se guardan', async () => {
  const e = await api('/api/empresas', 'POST', { nombre: 'Prueba' });
  const { publicaciones: [p] } = await api('/api/contenido/generar', 'POST', { empresaId: e.id, plataforma: 'facebook', cantidad: 1 });
  const { publicacion } = await api(`/api/publicaciones/${p.id}/foto`, 'POST', { data: 'data:image/png;base64,aG9sYQ==' });
  const foto = await fetch(base + publicacion.imagenUrl);
  assert.equal(foto.status, 200);
  assert.equal(foto.headers.get('content-type'), 'image/png');
  assert.equal(await foto.text(), 'hola');

  // una "foto" que no es imagen: el revisor la frena antes de intentar publicar o programar
  const r = await api(`/api/publicaciones/${p.id}/publicar`, 'POST', {});
  assert.equal(r.resultado, undefined);
  assert.equal(r.publicacion.estado, 'revision');
  assert.ok(r.revision.problemas.some((x) => x.grave && /no se pudo leer/.test(x.que)));
  const prog = await api(`/api/publicaciones/${p.id}`, 'PATCH', { accion: 'programar', fecha: new Date(0).toISOString() });
  assert.match(prog.error, /Revisor/);
  assert.equal((await api('/api/estado')).publicaciones.find((x) => x.id === p.id).estado, 'revision');

  const m = await api('/api/mensajes', 'POST', { empresaId: e.id, canal: 'whatsapp', cliente: 'Ana', texto: 'hola' });
  const resp = await api(`/api/mensajes/${m.id}/responder`, 'POST', { respuesta: 'hola' });
  assert.equal(resp.mensaje.estado, 'pendiente');
});

test('el programador no publica dos veces si una vuelta tarda', async () => {
  const { estado } = require('./store');
  const adapters = require('./adapters');
  const scheduler = require('./scheduler');
  let veces = 0;
  const revisor = require('./revisor');
  const original = adapters.publicar;
  const revisarReal = revisor.revisar;
  revisor.revisar = async () => ({ aprobado: true, nota: 9, problemas: [] });
  adapters.publicar = async () => { veces++; await new Promise((ok) => setTimeout(ok, 50)); return { ok: true, simulado: false }; };
  const guardarArchivoReal = fs.writeFileSync;
  fs.writeFileSync = () => {};
  try {
    estado.publicaciones.push({ id: 'a', estado: 'programado', plataforma: 'facebook', fechaProgramada: new Date(0).toISOString() });
    await Promise.all([scheduler.tick(), scheduler.tick()]);
    assert.equal(veces, 1);
    assert.equal(estado.publicaciones[0].estado, 'publicado');
  } finally {
    adapters.publicar = original;
    revisor.revisar = revisarReal;
    fs.writeFileSync = guardarArchivoReal;
  }
});

test('Instagram: prepara la foto, espera a Meta, publica una sola vez y borra la copia', async () => {
  const adapters = require('./adapters');
  const imagen = require('./imagen');
  const store = require('./store');
  const originales = [globalThis.fetch, imagen.prepararInstagram, store.borrarArchivo];
  const env = { META_ACCESS_TOKEN: 't', META_ESPERA_MS: '1', PUBLIC_BASE_URL: 'https://panel.test/' };
  Object.assign(process.env, env);
  let estados, llamadas, borradas;
  const preparar = (lista) => { estados = lista; llamadas = []; borradas = []; };
  imagen.prepararInstagram = async () => '/generated/ig-1.jpg';
  store.borrarArchivo = async (r) => { borradas.push(r); };
  globalThis.fetch = async (url, op = {}) => {
    const u = new URL(url);
    llamadas.push([op.method || 'GET', u.pathname.split('/').pop(), op.body && op.body.get('image_url')]);
    const datos = op.method === 'POST' ? { id: u.pathname.endsWith('/media') ? 'cont' : 'final' } : { status_code: estados.length > 1 ? estados.shift() : estados[0] };
    return new Response(JSON.stringify(datos));
  };
  const pub = { id: 'ig', texto: 'hola', imagenUrl: 'https://panel.test/generated/x.png' };
  const publicar = () => adapters.publicar('instagram', pub, { metaIgId: '9' });
  const seIntento = () => llamadas.some((l) => l[1] === 'media_publish');
  try {
    preparar(['IN_PROGRESS', 'FINISHED']);
    const [uno, dos] = await Promise.all([publicar(), publicar()]);
    assert.equal(uno.ok, true, uno.nota);
    assert.equal(dos.error, 'en_curso');
    assert.deepEqual(llamadas.map((l) => l[1]), ['media', 'cont', 'cont', 'media_publish']);
    assert.equal(llamadas[0][2], 'https://panel.test/generated/ig-1.jpg');
    assert.deepEqual(borradas, ['/generated/ig-1.jpg']);

    for (const malo of ['ERROR', 'EXPIRED', 'IN_PROGRESS']) {
      preparar([malo]);
      assert.equal((await publicar()).ok, false, malo);
      assert.equal(seIntento(), false, malo);
      assert.equal(borradas.length, 1, malo);
    }

    delete process.env.PUBLIC_BASE_URL;
    preparar(['FINISHED']);
    assert.equal((await publicar()).error, 'sin_base');
    assert.equal(llamadas.length, 0);
  } finally {
    [globalThis.fetch, imagen.prepararInstagram, store.borrarArchivo] = originales;
    Object.keys(env).forEach((k) => delete process.env[k]);
  }
});

const { ffmpeg } = require('./spots');
const hayFfmpeg = ffmpeg(['-version']).then(() => true, () => false);

test('Instagram: convierte cualquier foto a JPEG dentro de 4:5 y 1.91:1', async (t) => {
  if (!(await hayFfmpeg)) return t.skip('no hay ffmpeg en este equipo');
  const imagen = require('./imagen');
  const store = require('./store');
  const originales = [globalThis.fetch, store.guardarArchivo];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fotos-'));
  dirs.push(dir);
  let copia, cuerpo;
  globalThis.fetch = async () => new Response(cuerpo);
  store.guardarArchivo = async (ruta, buf) => { assert.match(ruta, /^\/generated\/ig-.+\.jpg$/); copia = buf; };
  try {
    for (const [w, h, ext] of [[1024, 1536, 'png'], [1025, 1535, 'png'], [3000, 800, 'jpg'], [1000, 1000, 'webp'], [4000, 3000, 'jpg'], [101, 777, 'gif']]) {
      const f = path.join(dir, 'f.' + ext);
      await ffmpeg(['-f', 'lavfi', '-i', `testsrc=s=${w}x${h}`, '-frames:v', '1', f]);
      cuerpo = fs.readFileSync(f);
      await imagen.prepararInstagram('https://x.test/f');
      const sof = copia.indexOf(Buffer.from('ffc0', 'hex'));
      const [alto, ancho] = [copia.readUInt16BE(sof + 5), copia.readUInt16BE(sof + 7)];
      const caso = `${w}x${h} ${ext} -> ${ancho}x${alto}`;
      assert.equal(copia.readUInt16BE(0), 0xffd8, caso);
      assert.ok(ancho / alto >= 0.8 && ancho / alto <= 1.91 && ancho <= 1440, caso);
      assert.ok(copia.length < 8e6, caso);
    }
    cuerpo = '#EXTM3U\nfile:///etc/passwd';
    await assert.rejects(imagen.prepararInstagram('https://x.test/f'), /debe ser JPG/);
  } finally {
    [globalThis.fetch, store.guardarArchivo] = originales;
  }
});

test('videos: se suben con contraseña, se comparten entre redes y se borran al final', async () => {
  const video = Buffer.concat([Buffer.from('....ftypisom'), crypto.randomBytes(300000)]);
  const subir = (headers) => fetch(base + '/api/videos', { method: 'POST', headers, body: video });
  assert.equal((await subir({ 'content-type': 'video/mp4' })).status, 401);
  assert.equal((await subir({ ...auth(CLAVE), 'content-type': 'text/plain' })).status, 415);
  // un formulario de otra web solo puede mandar text/plain, urlencoded o multipart: nunca video/mp4
  assert.equal((await fetch(base + '/api/empresas', { method: 'POST', headers: { ...auth(CLAVE), 'content-type': 'video/mp4' }, body: '{}' })).status, 415);
  const r = await subir({ ...auth(CLAVE), 'content-type': 'video/mp4', 'x-nombre': 'prueba.mp4' });
  assert.equal(r.status, 201);
  const { video: v } = await r.json();
  assert.equal(v.bytes, video.length);
  const emp = await api('/api/empresas', 'POST', { nombre: 'VOLTUM' });
  const { publicaciones } = await api('/api/publicaciones', 'POST', { empresaId: emp.id, plataformas: ['instagram', 'facebook', 'linkedin'], texto: 'hola', video: v });
  assert.deepEqual(publicaciones.map((p) => p.plataforma), ['instagram', 'facebook']);
  const bajar = (h = {}) => fetch(base + '/api/videos/' + v.archivo, { headers: { ...auth(CLAVE), ...h } });
  assert.ok(Buffer.from(await (await bajar()).arrayBuffer()).equals(video));
  const parcial = await bajar({ range: 'bytes=10-19' });
  assert.equal(parcial.status, 206);
  assert.ok(Buffer.from(await parcial.arrayBuffer()).equals(video.subarray(10, 20)));
  // un "video" que no es video: el revisor lo frena y nunca se da por publicado
  const pub = await api('/api/publicaciones/' + publicaciones[0].id + '/publicar', 'POST');
  assert.equal(pub.publicacion.estado, 'revision');
  await api('/api/publicaciones/' + publicaciones[0].id, 'DELETE');
  assert.equal((await bajar()).status, 200, 'la otra red todavía lo usa');
  await api('/api/publicaciones/' + publicaciones[1].id, 'DELETE');
  await new Promise((ok) => setTimeout(ok, 100));
  assert.equal((await bajar()).status, 404);
});

test('foto pro: manda la foto real del producto a la IA y guarda el resultado', async () => {
  const imagen = require('./imagen');
  const store = require('./store');
  const originales = [globalThis.fetch, store.guardarArchivo];
  process.env.IMAGE_API_KEY = 'k';
  const jpg = Buffer.from('ffd8ffe000104a464946', 'hex');
  let enviado, guardado;
  globalThis.fetch = async (url, op = {}) => {
    if (url === 'https://tienda.test/sh80.jpg') return new Response(jpg);
    enviado = { url, form: op.body };
    return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('png').toString('base64') }] }));
  };
  store.guardarArchivo = async (ruta, b) => { guardado = [ruta, b.toString()]; };
  try {
    const ruta = await imagen.fotoPro('https://tienda.test/sh80.jpg', 'beach party', 'x1');
    assert.equal(enviado.url, 'https://api.openai.com/v1/images/edits');
    const foto = enviado.form.get('image[]');
    assert.equal(foto.type, 'image/jpeg');
    assert.deepEqual(Buffer.from(await foto.arrayBuffer()), jpg);
    assert.match(enviado.form.get('prompt'), /EXACTLY.*beach party/s);
    assert.deepEqual(guardado, ['/generated/pro-x1.png', 'png']);
    assert.equal(ruta, '/generated/pro-x1.png');
  } finally {
    [globalThis.fetch, store.guardarArchivo] = originales;
    delete process.env.IMAGE_API_KEY;
  }
});

test('diseño pro: quita el fondo blanco y deja la imagen en 1080x1350 con textos', async (t) => {
  if (!(await hayFfmpeg)) return t.skip('no hay ffmpeg en este equipo');
  const imagen = require('./imagen');
  const store = require('./store');
  const originales = [globalThis.fetch, store.guardarArchivo];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diseno-'));
  dirs.push(dir);
  // "producto": cuadro rojo sobre fondo blanco
  const f = path.join(dir, 'p.jpg');
  await ffmpeg(['-f', 'lavfi', '-i', 'color=white:s=800x800', '-vf', 'drawbox=x=300:y=300:w=200:h=200:color=red:t=fill', '-frames:v', '1', f]);
  let salida;
  globalThis.fetch = async () => new Response(fs.readFileSync(f));
  store.guardarArchivo = async (ruta, b) => { assert.match(ruta, /^\/generated\/diseno-.+\.jpg$/); salida = b; };
  try {
    await imagen.disenoPro('https://x.test/p', { marca: 'G-TIDE', titulo: 'Bocina 100% "pro" \ ñ', detalle: '40W · RGB', precio: '$759', antes: '$969', web: 'celmaxxgtide.com' });
    const out = path.join(dir, 'o.jpg');
    fs.writeFileSync(out, salida);
    const pixel = async (x, y) => { const p = path.join(dir, 'px'); await ffmpeg(['-i', out, '-vf', `format=rgb24,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', p]); return [...fs.readFileSync(p)]; };
    const sof = salida.indexOf(Buffer.from('ffc0', 'hex'));
    assert.deepEqual([salida.readUInt16BE(sof + 7), salida.readUInt16BE(sof + 5)], [1080, 1350]);
    const [r, g, b] = await pixel(540, 670); // centro: el producto rojo
    assert.ok(r > 180 && g < 90 && b < 90, 'producto ' + [r, g, b]);
    const fondo = await pixel(250, 400); // donde estaba el blanco de la foto: ahora fondo oscuro
    assert.ok(fondo.every((v, i) => v < (i === 2 ? 240 : 120)), 'fondo ' + fondo);
  } finally {
    [globalThis.fetch, store.guardarArchivo] = originales;
  }
});

test('una publicación se puede cambiar de empresa mientras no haya salido', async () => {
  const g = await api('/api/empresas', 'POST', { nombre: 'g-TIDE MEXICO' });
  const h = await api('/api/empresas', 'POST', { nombre: 'heysong' });
  const v = await (await fetch(base + '/api/videos', { method: 'POST', headers: { ...auth(CLAVE), 'content-type': 'video/mp4' }, body: crypto.randomBytes(5000) })).json();
  const { publicaciones: [p] } = await api('/api/publicaciones', 'POST', { empresaId: g.id, plataformas: ['facebook'], texto: 'bocina heysong', video: v.video });
  const movida = await api('/api/publicaciones/' + p.id, 'PATCH', { empresaId: h.id });
  assert.equal(movida.empresaId, h.id);
  const mal = await fetch(base + '/api/publicaciones/' + p.id, { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify({ empresaId: 'no-existe' }) });
  assert.equal(mal.status, 400);
});

// ---------- Tienda (catálogo público de VTL) ----------
const JPG = Buffer.from('/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAg+Pkk+SVVVVVVVVWRdZGhoaGRkZGRoaGhwcHCDg4NwcHBoaHBwfHyDg4+Tj4eHg4eTk5ubm7q6srLZ2eD/////xABMAAEBAAAAAAAAAAAAAAAAAAAABgEBAQAAAAAAAAAAAAAAAAAABgcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAIAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCLAFF/f//Z', 'base64');
const pinVTL = async () => (await api('/api/tiendas')).find((t) => t.slug === 'vtl').pin;
const dueno = (ruta, { method = 'GET', pin, body, ct, ip } = {}) => fetch(base + '/api/tienda/vtl' + ruta, {
  method, body,
  headers: { ...(pin !== undefined ? { 'x-tienda-pin': pin } : {}), ...(ct ? { 'content-type': ct } : {}), ...(ip ? { 'x-forwarded-for': ip } : {}) },
});
const subirProducto = (pin, nombre, cat, cuerpo = JPG, ct = 'image/jpeg') =>
  dueno(`/productos?nombre=${encodeURIComponent(nombre)}&cat=${cat}`, { method: 'POST', pin, body: cuerpo, ct });

test('tienda: el catálogo abre sin contraseña, trae las semillas y nunca muestra el PIN', async () => {
  for (const url of [base, sinClave]) {
    const r = await fetch(url + '/api/tienda/vtl');
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const txt = await r.text();
    assert.ok(!/"pin"|empresaId/.test(txt), 'no debe exponer pin ni empresaId');
    const { tienda: t, productos } = JSON.parse(txt);
    assert.deepEqual(Object.keys(t).sort(), ['completo', 'direccion', 'mapsQuery', 'nombre', 'saludo', 'slug', 'whatsapp']);
    assert.equal(t.nombre, 'VTL');
    assert.equal(t.whatsapp, '525539986380');
    assert.equal(productos.length, 30);
    assert.deepEqual(productos.map((p) => p.orden), [...productos.map((p) => p.orden)].sort((a, b) => a - b));
    assert.ok(productos.every((p) => p.nuevo === false && /^\/tienda-foto\/tf-/.test(p.foto) && !('activo' in p)));
    const foto = await fetch(url + productos[0].foto);
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get('content-type'), 'image/jpeg');
    assert.equal(foto.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.ok(Buffer.from(await foto.arrayBuffer()).equals(fs.readFileSync(path.join(__dirname, 'tiendas/vtl/img/tablet-01.jpg'))));
  }
  assert.equal((await fetch(base + '/api/tienda/nada')).status, 404);
  assert.equal((await fetch(base + '/tienda/nada')).status, 404);
  assert.equal((await fetch(base + '/tienda-foto/tf-nada')).status, 404);
  // la página: la sirve igual en modo público y en modo dueño
  if (fs.existsSync(path.join(__dirname, 'public/tienda.html'))) {
    for (const r of ['/tienda/vtl', '/tienda/vtl/admin']) {
      const p = await fetch(base + r);
      assert.equal(p.status, 200, r);
      assert.equal(p.headers.get('content-type'), 'text/html; charset=utf-8');
    }
  }
  // la ruta de fotos no sirve otros archivos guardados (videos, etc.)
  const v = await (await fetch(base + '/api/videos', { method: 'POST', headers: { ...auth(CLAVE), 'content-type': 'video/mp4' }, body: crypto.randomBytes(5000) })).json();
  assert.equal((await fetch(base + '/tienda-foto/' + v.video.archivo)).status, 404);
  assert.equal((await fetch(base + '/tienda.html')).status, 401, 'el archivo suelto sigue detrás del panel');
});

test('tienda: /api/tiendas es solo para el panel', async () => {
  assert.equal((await fetch(base + '/api/tiendas')).status, 401);
  assert.equal((await fetch(sinClave + '/api/tiendas')).status, 503);
  const [t] = await api('/api/tiendas');
  assert.deepEqual(t, { slug: 'vtl', nombre: 'VTL', completo: 'Ventas de Todo Leal', pin: t.pin, empresaId: null, whatsapp: '525539986380',
    direccion: 'Plaza Uruguay 17, piso 2, local 215, Centro, CDMX', productos: 30, url: '/tienda/vtl', admin: '/tienda/vtl/admin', dominio: null, www: true });
  assert.match(t.pin, /^\d{6}$/);
  const patch = (body, ct = 'application/json') => fetch(base + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': ct }, body: JSON.stringify(body) });
  assert.equal((await patch({ pin: '12a4' })).status, 400);
  assert.equal((await patch({ pin: '123' })).status, 400);
  assert.equal((await patch({ empresaId: 'no-existe' })).status, 400);
  assert.equal((await patch({ pin: '4321' }, 'text/plain')).status, 415);
  assert.equal((await patch({ pin: '4321' })).status, 200);
  assert.equal(await pinVTL(), '4321');
  assert.equal((await patch({ pin: t.pin })).status, 200);
});

test('tienda: el dueño entra con su PIN y sube, edita y borra productos', async () => {
  const pin = await pinVTL();
  assert.equal((await dueno('/entrar', { method: 'POST', pin: '000000' === pin ? '111111' : '000000' })).status, 401);
  assert.equal((await dueno('/entrar', { method: 'POST' })).status, 401);
  const entrar = await dueno('/entrar', { method: 'POST', pin });
  assert.equal(entrar.status, 200);
  assert.deepEqual(await entrar.json(), { ok: true });
  assert.equal((await dueno('/todo')).status, 401);

  assert.equal((await subirProducto('mal', 'Tablet X', 'tablets')).status, 401);
  assert.equal((await subirProducto(pin, 'Tablet X', 'celulares')).status, 400);
  assert.equal((await subirProducto(pin, '   ', 'tablets')).status, 400);
  assert.equal((await subirProducto(pin, 'Tablet X', 'tablets', JPG, 'text/plain')).status, 415);
  assert.equal((await subirProducto(pin, 'Tablet X', 'tablets', Buffer.from('<html>no soy foto</html>'))).status, 400);
  const grande = await subirProducto(pin, 'Tablet X', 'tablets', Buffer.alloc(6 * 1024 * 1024 + 1, 0xff)).catch((e) => e);
  if (!(grande instanceof Error)) assert.equal(grande.status, 413); // a veces el servidor corta la conexión antes de que fetch lea el 413

  const r = await subirProducto(pin, '  Tablet Umiio X20 Ultra  ' + 'x'.repeat(100), 'tablets');
  assert.equal(r.status, 201);
  const p = await r.json();
  assert.deepEqual(Object.keys(p).sort(), ['activo', 'cat', 'foto', 'id', 'nombre', 'nuevo', 'orden']);
  assert.equal(p.nombre.length, 80);
  assert.ok(p.nombre.startsWith('Tablet Umiio X20 Ultra'));
  assert.equal(p.nuevo, true);
  const publico = async () => (await (await fetch(base + '/api/tienda/vtl')).json()).productos;
  assert.equal((await publico())[0].id, p.id, 'el nuevo sale primero');
  const foto = await fetch(base + p.foto);
  assert.equal(foto.headers.get('content-type'), 'image/jpeg');
  assert.ok(Buffer.from(await foto.arrayBuffer()).equals(JPG));

  const patch = (body) => dueno('/productos/' + p.id, { method: 'PATCH', pin, body: JSON.stringify(body), ct: 'application/json' });
  assert.equal((await patch({ cat: 'otra' })).status, 400);
  assert.equal((await patch({ nombre: '' })).status, 400);
  assert.equal((await dueno('/productos/' + p.id, { method: 'PATCH', pin: 'mal', body: '{}' })).status, 401);
  const editado = await (await patch({ nombre: 'Tablet X20', cat: 'infantiles', activo: false, orden: 99 })).json();
  assert.deepEqual([editado.nombre, editado.cat, editado.activo, editado.orden], ['Tablet X20', 'infantiles', false, 99]);
  assert.ok(!(await publico()).some((x) => x.id === p.id), 'oculto no sale al público');
  const todo = await (await dueno('/todo', { pin })).json();
  assert.equal(todo.productos.find((x) => x.id === p.id).activo, false);
  assert.ok(todo.productos.every((x) => typeof x.activo === 'boolean'));
  assert.ok(!JSON.stringify(todo).includes(pin));

  assert.equal((await dueno('/productos/' + p.id, { method: 'DELETE', pin: 'mal' })).status, 401);
  const borrar = await dueno('/productos/' + p.id, { method: 'DELETE', pin });
  assert.deepEqual(await borrar.json(), { ok: true });
  assert.equal((await fetch(base + p.foto)).status, 404);
  assert.equal((await dueno('/productos/' + p.id, { method: 'DELETE', pin })).status, 404);
});

test('tienda: un producto nuevo deja borradores para aprobar en la marca ligada (nunca se publica solo)', async () => {
  const pin = await pinVTL();
  const pubsDe = async (productoId) => (await api('/api/estado')).publicaciones.filter((x) => x.productoId === productoId);
  assert.ok(!(await api('/api/estado')).publicaciones.some((x) => x.origen === 'tienda'), 'las semillas no generan publicaciones');

  // sin empresa ligada: no se crea nada
  const sin = await (await subirProducto(pin, 'Tira LED 5 m', 'luces')).json();
  assert.equal((await pubsDe(sin.id)).length, 0);

  const e = await api('/api/empresas', 'POST', { nombre: 'VTL Mayoreo', plataformas: ['instagram', 'facebook'] });
  await api('/api/tiendas/vtl', 'PATCH', { empresaId: e.id });
  const p = await (await subirProducto(pin, 'Carrito control remoto', 'juguetes')).json();
  await new Promise((ok) => setTimeout(ok, 500)); // varias vueltas del programador
  const pubs = await pubsDe(p.id);
  assert.deepEqual(pubs.map((x) => x.plataforma).sort(), ['facebook', 'instagram']);
  for (const x of pubs) {
    assert.equal(x.estado, 'borrador');
    assert.equal(x.empresaId, e.id);
    assert.equal(x.imagenUrl, p.foto);
    assert.equal(x.texto, 'Nuevo en VTL: Carrito control remoto. Solo por caja cerrada en Plaza Uruguay 17, Centro, CDMX. Pedidos por WhatsApp 55 3998 6380.');
  }
  const t2 = await (await subirProducto(pin, 'Tablet A18', 'tablets')).json();
  assert.match((await pubsDe(t2.id))[0].texto, /VTL: Tablet A18\. Mayoreo y por caja en/);
  const g = await (await subirProducto(pin, 'Reloj R8', 'gtide')).json();
  assert.match((await pubsDe(g.id))[0].texto, /Pregunta por tu modelo/);

  // si el dueño borra el producto, sus borradores ya no salen
  await dueno('/productos/' + p.id, { method: 'DELETE', pin });
  assert.ok((await pubsDe(p.id)).every((x) => x.estado === 'descartado'));

  await api('/api/tiendas/vtl', 'PATCH', { empresaId: null });
  const otro = await (await subirProducto(pin, 'Arcade 2 jugadores', 'arcade')).json();
  assert.equal((await pubsDe(otro.id)).length, 0);
});

test('tienda: demasiados PIN equivocados desde una IP responden 429', async () => {
  const pin = await pinVTL();
  const ip = '203.0.113.' + Math.floor(Math.random() * 250);
  for (let i = 0; i < 8; i++) assert.equal((await dueno('/entrar', { method: 'POST', pin: 'x' + i, ip })).status, 401, 'intento ' + i);
  assert.equal((await dueno('/entrar', { method: 'POST', pin: 'x', ip })).status, 429);
  assert.equal((await dueno('/entrar', { method: 'POST', pin, ip })).status, 429, 'ni con el PIN correcto mientras dure el bloqueo');
  assert.equal((await dueno('/productos?nombre=a&cat=arcade', { method: 'POST', pin, ip, body: JPG, ct: 'image/jpeg' })).status, 429);
  assert.equal((await dueno('/diseno', { method: 'PATCH', pin, ip, body: '{"menu":"barra"}', ct: 'application/json' })).status, 429, 'el diseño también respeta el bloqueo');
  assert.equal((await dueno('/entrar', { method: 'POST', pin, ip: '198.51.100.7' })).status, 200, 'otra IP sigue entrando');
  assert.equal((await fetch(base + '/api/tienda/vtl', { headers: { 'x-forwarded-for': ip } })).status, 200, 'el catálogo público no se bloquea');
});

test('resultados: ranking por % de interacción y conclusiones con datos reales', () => {
  const { analizar } = require('./resultados');
  const it = (tipo, franja, origen, alcance, inter) => ({ red: 'instagram', tipo, franja, origen, alcance, interacciones: inter, texto: tipo, likes: 0, comentarios: 0 });
  const r = analizar([it('Reel', 'Noche (5 a 9 pm)', 'Real', 1000, 90), it('Reel', 'Noche (5 a 9 pm)', 'Real', 800, 64), it('Foto', 'Tarde (12 a 5 pm)', 'IA', 1000, 20), it('Foto', 'Tarde (12 a 5 pm)', 'IA', 500, 10)]);
  assert.equal(r.base, 'tasa');
  assert.equal(r.mejores[0].tasa, 0.09);
  assert.equal(r.porTipo[0].clave, 'Reel');
  assert.ok(r.conclusiones.some((c) => c.includes('"Reel"') && c.includes('"Foto"')));
  assert.ok(r.conclusiones.some((c) => c.includes('"Real"')));
  // Sin alcance (falta permiso) se ordena por interacciones
  assert.equal(analizar([{ likes: 5, comentarios: 1 }, { likes: 9, comentarios: 0 }]).base, 'interacciones');
});

test('resultados: si Meta no da insights avisa el permiso y usa likes/comentarios', async () => {
  const resultados = require('./resultados');
  const fetchReal = global.fetch, tokenReal = process.env.META_ACCESS_TOKEN;
  process.env.META_ACCESS_TOKEN = 'tok';
  global.fetch = async (url) => {
    const u = String(url);
    const json = (d) => ({ ok: true, json: async () => d });
    if (u.includes('fields=access_token')) return json({ access_token: 'tok-pagina' });
    if (u.includes('/media?')) return json({ data: [{ id: 'm1', caption: 'Prueba de sonido', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: '2026-11-20T02:00:00+0000', like_count: 40, comments_count: 5 }] });
    if (u.includes('/insights')) return json({ error: { message: '(#10) Application does not have permission for this action' } });
    if (u.includes('/posts?')) return json({ data: [{ id: 'p_1', message: 'Hola', created_time: '2026-11-20T20:00:00+0000', shares: { count: 2 }, reactions: { summary: { total_count: 7 } }, comments: { summary: { total_count: 1 } }, attachments: { data: [{ media_type: 'photo' }] } }] });
    return json({});
  };
  try {
    const r = await resultados.resultadosEmpresa({ id: 'e-test', metaPageId: 'pg', metaIgId: 'ig' }, [{ texto: 'Prueba de sonido', imagenIA: false }], true);
    assert.equal(r.total, 2);
    assert.equal(r.base, 'interacciones');
    assert.equal(r.mejores[0].tipo, 'Reel');
    assert.equal(r.mejores[0].interacciones, 45);
    assert.equal(r.mejores[0].origen, 'Real');
    assert.equal(r.mejores[1].interacciones, 10);
    assert.ok(r.avisos.some((a) => a.includes('instagram_manage_insights')));
    assert.ok(r.avisos.some((a) => a.includes('read_insights')));
  } finally {
    global.fetch = fetchReal;
    if (tokenReal === undefined) delete process.env.META_ACCESS_TOKEN; else process.env.META_ACCESS_TOKEN = tokenReal;
  }
});

test('fotos reales y Dame ideas: crea borradores con la foto real, nada se publica', async () => {
  const emp = await api('/api/empresas', 'POST', { nombre: 'Tienda Ideas' });
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex').toString('base64');
  const foto = await api('/api/biblioteca', 'POST', { empresaId: emp.id, producto: 'Bocina X', nota: 'cliente en tienda', data: png });
  assert.match(foto.url, /^\/uploads\/bib-/);
  assert.equal((await fetch(base + foto.url)).status, 200);
  assert.equal((await api('/api/biblioteca', 'POST', { empresaId: emp.id, data: 'data:text/plain;base64,aG9sYQ==' })).error.includes('Formato'), true);

  const res = await api('/api/resultados/' + emp.id);
  assert.equal(res.total, 0);
  assert.ok(res.avisos.length);

  const r = await api('/api/ideas', 'POST', { empresaId: emp.id, cantidad: 6 });
  assert.equal(r.publicaciones.length, 6);
  assert.ok(r.publicaciones.every((p) => p.estado === 'borrador' && !p.fechaProgramada));
  assert.ok(r.publicaciones.some((p) => p.imagenUrl === foto.url && p.idea.fotoId === foto.id));

  await api('/api/biblioteca/' + foto.id, 'DELETE');
  const est = await api('/api/estado');
  assert.equal(est.biblioteca.filter((f) => f.id === foto.id).length, 0);
  assert.equal(est.publicaciones.filter((p) => p.empresaId === emp.id && p.estado === 'borrador').length, 6);
});

test('nueva con fotos: borrador de carrusel, fotos en orden, tipo editable; TikTok sin video no se crea', async () => {
  const emp = await api('/api/empresas', 'POST', { nombre: 'Marca Carrusel' });
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex').toString('base64');
  const r = await api('/api/publicaciones', 'POST', { empresaId: emp.id, plataformas: ['instagram', 'facebook', 'tiktok'], texto: 'Galería', formato: 'carrusel' });
  assert.equal(r.publicaciones.length, 2);
  assert.ok(r.publicaciones.every((p) => p.formato === 'carrusel' && p.estado === 'borrador'));
  const id = r.publicaciones[0].id;
  await api('/api/publicaciones/' + id + '/foto', 'POST', { data: png, carrusel: true });
  const p = (await api('/api/publicaciones/' + id + '/foto', 'POST', { data: png, carrusel: true })).publicacion;
  assert.equal(p.imagenes.length, 2);
  assert.equal(p.imagenUrl, p.imagenes[0]);
  const h = await api('/api/publicaciones/' + id, 'PATCH', { formato: 'historia', imagenes: [p.imagenes[1], 'javascript:alert(1)'] });
  assert.equal(h.formato, 'historia');
  assert.deepEqual(h.imagenes, [p.imagenes[1]]);
  assert.equal((await api('/api/publicaciones/' + id, 'PATCH', { formato: 'otro' })).formato, 'historia');
  assert.ok((await api('/api/publicaciones', 'POST', { empresaId: emp.id, plataformas: ['tiktok'], formato: 'historia' })).error);
});

// ---------- Tienda: diseño que elige el dueño ("Personalizar") ----------
test('tienda: el diseño solo acepta opciones de la lista y queda listo para deshacer', async () => {
  const pin = await pinVTL();
  const publico = async () => (await fetch(base + '/api/tienda/vtl')).json();
  const inicio = await publico();
  assert.deepEqual(inicio.diseno, {}, 'sin diseño la tienda se ve como siempre');
  assert.deepEqual(Object.keys(inicio).sort(), ['diseno', 'productos', 'tienda']);
  const ids = inicio.productos.map((p) => p.id);
  const ip = '192.0.2.' + (10 + Math.floor(Math.random() * 200)); // su propia IP: no choca con los PIN malos de otras pruebas
  const guardarD = (body, p = pin) => dueno('/diseno', { method: 'PATCH', pin: p, ip, body: typeof body === 'string' ? body : JSON.stringify(body), ct: 'application/json' });

  assert.equal((await guardarD({ menu: 'barra' }, 'mal')).status, 401);
  assert.equal((await dueno('/diseno', { method: 'PATCH', ip, body: '{}' })).status, 401);
  for (const malo of [
    { menu: 'hamburguesa' }, { paleta: 'rosa' }, { entrada: 'video' }, { musica: 'rock' }, { musica: '' }, { musica: ['ninguna'] }, { musica: 'Ninguna' }, { musica: 'cumbia' }, { fuentes: 'comic' }, { color: '#f00' },
    { promo: 'si' }, { textos: 'hola' }, { textos: { titulo: 'x'.repeat(61) } }, { textos: { subtitulo: 'x'.repeat(121) } },
    { textos: { promo: 'x'.repeat(141) } }, { textos: { aviso: 'x'.repeat(3001) } }, { textos: { pie: 'hola' } }, { textos: { titulo: 5 } },
    { portada: ['no-existe'] }, { portada: ids.slice(0, 4) }, { portada: [ids[0], ids[0]] }, { portada: ids[0] },
    { secciones: [{ k: 'tienda', visible: true }] }, { secciones: [{ k: 'aviso', visible: 'si' }] }, { secciones: [{ k: 'aviso', visible: true }, { k: 'aviso', visible: false }] },
    { secciones: [{ k: 'aviso', visible: true, color: 'rojo' }] }, { secciones: 'aviso' }, [], 'texto', null,
  ]) assert.equal((await guardarD(malo)).status, 400, JSON.stringify(malo).slice(0, 80));
  assert.equal((await guardarD('{no es json')).status, 400);
  const enorme = await guardarD({ textos: { aviso: 'x'.repeat(40 * 1024) } }).catch((e) => e);
  if (!(enorme instanceof Error)) assert.equal(enorme.status, 413);

  const d1 = { menu: 'desplegable', paleta: 'neon', entrada: 'sonido', promo: true, portada: ids.slice(0, 3),
    secciones: [{ k: 'catalogo', visible: true }, { k: 'aviso', visible: true }, { k: 'pasos', visible: false }],
    textos: { titulo: '  Hola\u0000\u0007 Centro‮  ', subtitulo: 'Mayoreo\nfino', aviso: '📢 AVISO\r\n\r\n\r\n\r\nLínea 2\u0001\t', promo: '' } };
  const r1 = await guardarD(d1);
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.deepEqual(j1.diseno.textos, { titulo: 'Hola Centro', subtitulo: 'Mayoreo fino', aviso: '📢 AVISO\n\nLínea 2' }, 'texto plano sin caracteres de control; el aviso conserva renglones');
  assert.deepEqual(j1.anterior, {});
  assert.equal((await publico()).diseno.menu, 'desplegable', 'los clientes ven el diseño publicado');
  assert.deepEqual((await (await dueno('/todo', { pin, ip })).json()).disenoAnterior, {});

  // un texto con <script> se guarda tal cual como texto y la página lo trae inerte
  const xss = '<script>alert(1)</script>&" ';
  assert.equal((await guardarD({ ...d1, textos: { titulo: xss.slice(0, 60) } })).status, 200);
  assert.equal((await publico()).diseno.textos.titulo, xss.replace(' ', '').slice(0, 60));
  const html = await (await fetch(base + '/tienda/vtl')).text();
  assert.ok(!html.includes('<script>alert'), 'la página no inyecta la etiqueta');
  assert.ok(html.includes('\\u003cscript\\u003ealert(1)\\u003c/script\\u003e\\u0026'), 'va escapado dentro del JSON');
  assert.match(html, /<script id="tienda-cfg" type="application\/json">\{"slug":"vtl","dominio":false,/);

  // deshacer: vuelve al publicado antes (y deshacer otra vez lo regresa)
  const r3 = await (await guardarD({ deshacer: true })).json();
  assert.equal(r3.diseno.textos.titulo, 'Hola Centro');
  assert.equal(r3.anterior.textos.titulo, xss.replace(' ', '').slice(0, 60));
  assert.equal((await guardarD({ deshacer: true, menu: 'barra' })).status, 400, 'deshacer no se mezcla con cambios');
  // volver a como estaba: publicar {} y el anterior queda para deshacer
  const r4 = await (await guardarD({})).json();
  assert.deepEqual(r4.diseno, {});
  assert.equal(r4.anterior.menu, 'desplegable');

  // música: "ninguna" siempre se puede; la página recibe la lista que hay en tiendas/musica/musica.json
  const r5 = await guardarD({ musica: 'ninguna', entrada: 'sonido' });
  assert.equal(r5.status, 200);
  assert.equal((await publico()).diseno.musica, 'ninguna');
  const lista = JSON.parse(fs.readFileSync(path.join(__dirname, 'tiendas', 'musica', 'musica.json'), 'utf8')).filter((r) => fs.existsSync(path.join(__dirname, 'tiendas', 'musica', r.archivo)));
  const paginaMusica = await (await fetch(base + '/tienda/vtl')).text();
  assert.match(paginaMusica, lista.length ? new RegExp('"src":"/tienda-musica/' + lista[0].archivo.replace('.', '\\.')) : /"musica":\[\]/, 'la página recibe la lista de música del manifiesto');
  assert.equal((await guardarD({ musica: 'no-existe' })).status, 400, 'una rola que no está en la lista se rechaza');
  await guardarD({});

  // desde el panel solo se puede reiniciar
  const panel = (body) => fetch(base + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  await guardarD({ paleta: 'oro' });
  assert.equal((await panel({ diseno: { paleta: 'lima' } })).status, 400);
  assert.equal((await panel({ diseno: {} })).status, 200);
  assert.deepEqual((await publico()).diseno, {});
  assert.equal((await (await dueno('/todo', { pin, ip })).json()).disenoAnterior.paleta, 'oro');
});

// ---------- Tienda: dominio propio (la tienda sola, sin nada del panel) ----------
const http = require('node:http');
function conHost(ruta, host, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((ok, mal) => {
    const u = new URL(base + ruta);
    const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { host, ...headers } }, (res) => {
      const trozos = []; res.on('data', (c) => trozos.push(c)); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, body: Buffer.concat(trozos) }));
    });
    r.on('error', mal); if (body) r.write(body); r.end();
  });
}

test('tienda: el dominio se valida y no se repite entre tiendas', async () => {
  const panel = (body) => fetch(base + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  for (const malo of ['https://ventasdetodoleal.com', 'ventas de todo leal.com', 'ab', '-vtl.com', 'vtl-.com', 'vtl..com', 'vtl.com/admin', 'mi-app.onrender.com', 'localhost', '127.0.0.1', 'vtl.c0m.1', 123, true])
    assert.equal((await panel({ dominio: malo })).status, 400, String(malo));
  assert.equal((await panel({ www: 'si' })).status, 400);
  const r = await (await panel({ dominio: '  WWW.VentasDeTodoLeal.com. ', www: true })).json();
  assert.equal(r.dominio, 'ventasdetodoleal.com', 'se guarda en minúsculas y sin www');
  assert.equal(r.www, true);
  assert.equal((await panel({ dominio: null })).status, 200);
  assert.equal((await api('/api/tiendas'))[0].dominio, null);

  // único entre tiendas (se revisa directo, con dos tiendas en memoria)
  const tienda = require('./tienda');
  const store = require('./store');
  const a = { slug: 'a', dominio: 'tiendaa.mx', productos: [] }, b = { slug: 'b', productos: [] };
  store.estado.tiendas.push(a, b);
  assert.match(tienda.validarDominio('tiendaa.mx', b).error, /otra tienda/);
  assert.match(tienda.validarDominio('www.TiendaA.mx', b).error, /otra tienda/);
  assert.equal(tienda.validarDominio('tiendaa.mx', a).dominio, 'tiendaa.mx', 'la misma tienda puede volver a guardarlo');
  assert.equal(tienda.porDominio('www.tiendaa.mx'), a);
  a.www = false;
  assert.equal(tienda.porDominio('www.tiendaa.mx'), null, 'sin la variante www');
  store.estado.tiendas.length = 0;
});

test('tienda: en su dominio solo existe la tienda; todo lo demás es 404', async () => {
  const pin = await pinVTL();
  const panel = (body) => fetch(base + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal((await panel({ dominio: 'ventasdetodoleal.com' })).status, 200);
  const H = 'ventasdetodoleal.com', xff = { 'x-forwarded-for': '192.0.2.250' };
  try {
    for (const [ruta, host] of [['/', H], ['/admin', H], ['/', 'www.' + H + ':443'], ['/admin/', 'VentasDeTodoLeal.com']]) {
      const r = await conHost(ruta, host);
      assert.equal(r.status, 200, ruta + ' ' + host);
      const html = r.body.toString();
      assert.match(html, /<script id="tienda-cfg" type="application\/json">\{"slug":"vtl","dominio":true,/);
      assert.ok(!/noindex/.test(html), 'el dominio propio sí se puede indexar');
      assert.ok(!/onrender\.com/.test(html), 'la página no menciona el host de Render');
    }
    const cat = await conHost('/api/tienda/vtl', H);
    assert.equal(cat.status, 200);
    const { productos } = JSON.parse(cat.body);
    assert.equal((await conHost(productos[0].foto, H)).status, 200, 'sus fotos sí');
    assert.equal((await conHost('/api/tienda/vtl/entrar', H, { method: 'POST', headers: { 'x-tienda-pin': pin, ...xff } })).status, 200, 'el modo dueño funciona');
    assert.equal((await conHost('/api/tienda/vtl/diseno', H, { method: 'PATCH', headers: { 'x-tienda-pin': pin, 'content-type': 'application/json', ...xff }, body: '{}' })).status, 200);
    const v = await (await fetch(base + '/api/videos', { method: 'POST', headers: { ...auth(CLAVE), 'content-type': 'video/mp4' }, body: crypto.randomBytes(2000) })).json();
    for (const ruta of ['/api/tienda/otra', '/api/tienda/vtlx', '/api/tienda/vtl%2F..', '/api/estado', '/api/tiendas', '/index.html', '/app.js', '/tienda/vtl', '/tienda/vtl/admin',
      '/webhook/whatsapp', '/feed/x', '/widget/x', '/uploads/x.png', '/tienda-foto/tf-nada', '/tienda-foto/' + v.video.archivo, '/api/bot/estado', '/x']) {
      const r = await conHost(ruta, H, { headers: auth(CLAVE) });
      assert.equal(r.status, 404, ruta);
      assert.equal(r.body.toString(), 'No encontrado', 'el error no revela nada: ' + ruta);
    }
    // el host de Render sigue igual
    const enRender = await (await fetch(base + '/tienda/vtl')).text();
    assert.match(enRender, /<meta name="robots" content="noindex">/);
    assert.equal((await fetch(base + '/api/estado')).status, 401);
    assert.equal((await fetch(base + '/api/estado', { headers: auth(CLAVE) })).status, 200);
  } finally {
    assert.equal((await panel({ dominio: null })).status, 200);
  }
  assert.equal((await conHost('/', H)).status, 401, 'sin dominio ese host vuelve a ser el servidor normal');
});

// ---------- Tienda: música de fondo con archivos mp3 de una lista ----------
test('tienda: la música solo sirve los mp3 de su lista (con rangos) y el diseño solo acepta esas rolas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'musica-'));
  dirs.push(dir);
  // un "mp3" de prueba: basta con bytes; la ruta no decodifica audio
  const audio = Buffer.concat([Buffer.from('ID3'), crypto.randomBytes(4000)]);
  fs.writeFileSync(path.join(dir, 'prueba-1.mp3'), audio);
  fs.writeFileSync(path.join(dir, 'fuera-de-lista.mp3'), audio);
  fs.writeFileSync(path.join(dir, 'secreto.txt'), 'no');
  fs.writeFileSync(path.join(dir, 'musica.json'), JSON.stringify([
    { id: 'prueba-1', nombre: 'Rola de prueba', archivo: 'prueba-1.mp3', bpm: 100 },
    { id: 'falta', nombre: 'No existe', archivo: 'no-existe.mp3' },
    { id: 'mala', nombre: 'Ruta rara', archivo: '../server.js' },
    { id: 'Mayus', nombre: 'Id mal', archivo: 'prueba-1.mp3' },
  ]));
  const m = await arrancar(4805, { PANEL_PASSWORD: CLAVE, MUSICA_DIR: dir });
  const r = await fetch(m + '/tienda-musica/prueba-1.mp3');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  assert.equal(r.headers.get('accept-ranges'), 'bytes');
  assert.match(r.headers.get('cache-control'), /public, max-age=\d+/);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(audio), 'el archivo llega completo');
  const parcial = await fetch(m + '/tienda-musica/prueba-1.mp3', { headers: { range: 'bytes=100-199' } });
  assert.equal(parcial.status, 206);
  assert.equal(parcial.headers.get('content-range'), `bytes 100-199/${audio.length}`);
  assert.ok(Buffer.from(await parcial.arrayBuffer()).equals(audio.subarray(100, 200)));
  const cola = await fetch(m + '/tienda-musica/prueba-1.mp3', { headers: { range: 'bytes=-10' } });
  assert.equal(cola.status, 206);
  assert.ok(Buffer.from(await cola.arrayBuffer()).equals(audio.subarray(-10)));
  assert.equal((await fetch(m + '/tienda-musica/prueba-1.mp3', { headers: { range: 'bytes=99999-' } })).status, 416);
  assert.equal((await fetch(m + '/tienda-musica/prueba-1.mp3', { headers: { 'if-none-match': r.headers.get('etag') } })).status, 304);
  const cabeza = await fetch(m + '/tienda-musica/prueba-1.mp3', { method: 'HEAD' });
  assert.equal(cabeza.status, 200); assert.equal(+cabeza.headers.get('content-length'), audio.length);
  for (const malo of ['fuera-de-lista.mp3', 'secreto.txt', 'musica.json', 'no-existe.mp3', 'PRUEBA-1.mp3', 'prueba-1.mp3%00', 'prueba-1.MP3', 'prueba-1.mp3%2F', '%70rueba-1.mp3', '']) {
    const x = await fetch(m + '/tienda-musica/' + malo);
    assert.equal(x.status, 404, malo);
  }
  // con ".." el servidor ni siquiera llega a la ruta (401 del panel); nunca entrega el archivo
  for (const malo of ['..%2Fserver.js', '%2e%2e/server.js', '..%5Cserver.js', '../musica.json']) {
    const x = await fetch(m + '/tienda-musica/' + malo);
    assert.ok([401, 404].includes(x.status), malo + ' → ' + x.status);
    assert.ok(!(await x.text()).includes('require('), 'no se filtra código');
  }
  assert.equal((await fetch(m + '/tienda-musica/prueba-1.mp3', { method: 'POST' })).status, 404);
  // la página trae solo las rolas válidas de la lista
  const html = await (await fetch(m + '/tienda/vtl')).text();
  assert.match(html, /"musica":\[\{"id":"prueba-1","nombre":"Rola de prueba","src":"\/tienda-musica\/prueba-1.mp3","bpm":100\}\]/);
  // el diseño solo acepta las rolas de la lista o "ninguna"
  const pin = (await (await fetch(m + '/api/tiendas', { headers: auth(CLAVE) })).json()).find((t) => t.slug === 'vtl').pin;
  const dis = (b) => fetch(m + '/api/tienda/vtl/diseno', { method: 'PATCH', headers: { 'x-tienda-pin': pin, 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.7' }, body: JSON.stringify(b) });
  assert.equal((await dis({ musica: 'prueba-1' })).status, 200);
  assert.equal((await (await fetch(m + '/api/tienda/vtl')).json()).diseno.musica, 'prueba-1');
  for (const v of ['falta', 'mala', 'Mayus', 'cumbia']) assert.equal((await dis({ musica: v })).status, 400, v);
  assert.equal((await dis({ musica: 'ninguna' })).status, 200);
  // también en el dominio propio, y ahí nada más que lo de la tienda
  const panel = await fetch(m + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify({ dominio: 'musica-prueba.mx' }) });
  assert.equal(panel.status, 200);
  const u = new URL(m);
  const enDom = (ruta) => new Promise((ok, mal) => { const q = http.request({ hostname: u.hostname, port: u.port, path: ruta, headers: { host: 'musica-prueba.mx' } }, (res) => { res.resume(); res.on('end', () => ok({ status: res.statusCode, tipo: res.headers['content-type'] })); }); q.on('error', mal); q.end(); });
  assert.deepEqual(await enDom('/tienda-musica/prueba-1.mp3'), { status: 200, tipo: 'audio/mpeg' });
  assert.equal((await enDom('/tienda-musica/fuera-de-lista.mp3')).status, 404);
});

test('equipo: marketing entra con su clave, no toca marcas ni usuarios, y lo que programa sale solo con 8+', async () => {
  const como = (u, c) => async (ruta, method = 'GET', body) => {
    const r = await fetch(base + ruta, { method, headers: { authorization: 'Basic ' + Buffer.from(u + ':' + c).toString('base64'), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  // el dueño (PANEL_PASSWORD) crea a marketing; la clave corta se rechaza
  assert.match((await api('/api/usuarios', 'POST', { usuario: 'ana', rol: 'marketing', clave: 'corta' })).error, /10 caracteres/);
  const ana = await api('/api/usuarios', 'POST', { usuario: 'Ana', nombre: 'Ana López', rol: 'marketing', clave: 'clave-de-ana-123' });
  assert.equal(ana.usuario, 'ana'); assert.equal(ana.hash, undefined);
  const mk = como('ana', 'clave-de-ana-123');
  assert.equal((await mk('/api/yo')).rol, 'marketing');
  assert.equal((await como('ana', 'otra-clave-mala')('/api/yo')).status, 401);
  const est = await mk('/api/estado');
  assert.deepEqual(est.usuarios, []); assert.equal(est.bitacora, undefined);
  assert.ok(!JSON.stringify(await api('/api/estado')).includes('"hash"'), 'el dueño tampoco recibe hashes');

  // lo que marketing no puede hacer
  const emp = await api('/api/empresas', 'POST', { nombre: 'Marca Equipo' });
  assert.equal((await mk('/api/empresas/' + emp.id, 'PATCH', { noMencionar: 'x' })).status, 403);
  assert.equal((await mk('/api/empresas', 'POST', { nombre: 'Otra' })).status, 403);
  assert.equal((await mk('/api/usuarios', 'POST', { usuario: 'beto', rol: 'dueno', clave: 'clave-de-beto-123' })).status, 403);
  assert.equal((await mk('/api/ajustes', 'PATCH', { marketingSinAprobacion: true })).status, 403);

  // marketing crea y programa: texto limpio sin IA conectada da 9/10 -> sale
  const nueva = async (texto) => {
    const { publicaciones: [p] } = await mk('/api/publicaciones', 'POST', { empresaId: emp.id, plataformas: ['facebook'], formato: 'publicacion', texto });
    return p;
  };
  const p1 = await nueva('Ya llegó la bocina nueva a la tienda, pásate a escucharla este fin de semana.');
  const r1 = await mk('/api/publicaciones/' + p1.id, 'PATCH', { accion: 'programar', fecha: '2099-01-01T19:00' });
  assert.equal(r1.estado, 'programado', JSON.stringify(r1.revision || r1));
  assert.deepEqual(r1.historial.map((h) => h.quien + ':' + h.accion), ['ana:creó', 'ana:programó']);
  // con 2 avisos (emojis y mayúsculas) la nota baja a 7: el revisor aprueba pero marketing necesita 8 -> pendiente del dueño
  const p2 = await nueva('Ya llegó 🔊🎉🎶🔥 la bocina NUEVA PARA TODA la FIESTA de diciembre.');
  const r2 = await mk('/api/publicaciones/' + p2.id, 'PATCH', { accion: 'programar', fecha: '2099-01-01T19:00' });
  assert.equal(r2.status, 202); assert.equal(r2.publicacion.estado, 'pendiente_dueno');
  // el dueño sí la puede programar (umbral 7)
  assert.equal((await api('/api/publicaciones/' + p2.id, 'PATCH', { accion: 'programar', fecha: '2099-01-01T19:00' })).estado, 'programado');
  // si el dueño apaga el ajuste, todo lo de marketing pasa por él
  await api('/api/ajustes', 'PATCH', { marketingSinAprobacion: false });
  const p3 = await nueva('La bocina que pidieron ya está en tienda, aparta la tuya por mensaje.');
  assert.equal((await mk('/api/publicaciones/' + p3.id, 'PATCH', { accion: 'programar', fecha: '2099-01-01T19:00' })).publicacion.estado, 'pendiente_dueno');
  await api('/api/ajustes', 'PATCH', { marketingSinAprobacion: true });

  // desactivada no entra; la bitácora registra quién hizo qué
  await api('/api/usuarios/' + ana.id, 'PATCH', { activo: false });
  assert.equal((await mk('/api/yo')).status, 401);
  const bit = (await api('/api/bitacora')).bitacora.map((b) => b.accion);
  assert.ok(bit.includes('creó usuario') && bit.includes('desactivó a') && bit.includes('pidió aprobar todo lo de marketing'));
});

test('usuarios: hash con sal, permisos y bloqueo por intentos', () => {
  const u = require('./usuarios');
  const a = { usuario: 'x', ...u.hashClave('una-clave-larga') }, b = u.hashClave('una-clave-larga');
  assert.notEqual(a.hash, b.hash, 'misma clave, distinto hash por la sal');
  assert.ok(u.claveCorrecta(a, 'una-clave-larga')); assert.ok(!u.claveCorrecta(a, 'otra'));
  const mk = { rol: 'marketing' };
  assert.ok(u.negado(mk, 'tiendas', 'GET', [])); assert.ok(u.negado(mk, 'programador', 'PATCH', []));
  assert.equal(u.negado(mk, 'publicaciones', 'PATCH', []), ''); assert.equal(u.negado(mk, 'biblioteca', 'POST', []), '');
  assert.equal(u.negado({ rol: 'dueno' }, 'usuarios', 'POST', []), '');
  for (let i = 0; i < 10; i++) u.fallo('10.9.9.9');
  assert.ok(u.bloqueada('10.9.9.9')); assert.ok(!u.bloqueada('10.9.9.8'));
});

test('portafolio público: apagado no se ve; solo sale lo que el dueño marca y ya se publicó; marketing no lo cambia', async () => {
  assert.equal((await fetch(base + '/portafolio')).status, 404);
  const emp = await api('/api/empresas', 'POST', { nombre: 'Marca Vitrina' });
  const { publicaciones: [p] } = await api('/api/publicaciones', 'POST', { empresaId: emp.id, plataformas: ['facebook'], formato: 'publicacion', texto: 'Borrador' });
  await api('/api/portafolio', 'PATCH', { activo: true, titulo: 'Contenido que vende', marcas: [emp.id], publicaciones: [p.id, 'javascript:x'], whatsapp: '52 222 123 4567', correo: 'no-es-correo' });
  const pf = (await api('/api/estado')).portafolio;
  assert.deepEqual(pf.publicaciones, [p.id]); assert.equal(pf.whatsapp, '522221234567'); assert.equal(pf.correo, '');
  const html = await (await fetch(base + '/portafolio')).text();
  assert.match(html, /Contenido que vende/); assert.match(html, /Marca Vitrina/);
  assert.doesNotMatch(html, /Borrador/, 'un borrador nunca sale en el portafolio');
  assert.match(html, /wa\.me\/522221234567/);
  // marketing no puede cambiarlo
  const err = await api('/api/usuarios', 'POST', { usuario: 'mkt2', rol: 'marketing', clave: 'clave-de-mkt-123' });
  const r = await fetch(base + '/api/portafolio', { method: 'PATCH', headers: { authorization: 'Basic ' + Buffer.from('mkt2:clave-de-mkt-123').toString('base64'), 'content-type': 'application/json' }, body: '{"activo":false}' });
  assert.equal(r.status, 403); assert.ok(err.id);
  await api('/api/portafolio', 'PATCH', { activo: false });
  assert.equal((await fetch(base + '/portafolio')).status, 404);
});
