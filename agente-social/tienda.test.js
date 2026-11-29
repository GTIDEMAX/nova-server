// Pruebas de la tienda: canciones propias del dueño (Personalizar → Música → Subir canción)
const { test, after } = require('node:test');
const assert = require('node:assert');
const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const CLAVE = 'clave-de-prueba-tienda';
const procesos = [];
const dirs = [];
async function arrancar(puerto, extra) {
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: puerto, SCHEDULER_INTERVAL_MS: '200', ...extra };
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
after(() => {
  procesos.forEach((p) => p.kill());
  dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true }));
});
const auth = (clave) => ({ authorization: 'Basic ' + Buffer.from('x:' + clave).toString('base64') });

test('tienda: el dueño sube sus mp3 (PIN, límites, solo MP3), se sirven solo en su tienda y la música elegida se limpia al borrar', async (t) => {
  // otra tienda ya guardada, con una canción suya: nunca se debe servir desde el dominio de VTL
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'propias-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'archivos'));
  fs.writeFileSync(path.join(dir, 'archivos', 'tm-otra000001'), Buffer.concat([Buffer.from('ID3'), crypto.randomBytes(500)]));
  fs.writeFileSync(path.join(dir, 'data.json'), JSON.stringify({ tiendas: [{ slug: 'otra', nombre: 'Otra', pin: '4321', productos: [], rolasPropias: [{ id: 'tuya-otra1', nombre: 'De otra', archivoId: 'tm-otra000001', bytes: 503, creado: new Date().toISOString() }] }] }));
  const m = await arrancar(4806, { PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data.json') });
  const pin = (await (await fetch(m + '/api/tiendas', { headers: auth(CLAVE) })).json()).find((x) => x.slug === 'vtl').pin;
  const ip = '203.0.113.' + (10 + Math.floor(Math.random() * 200));
  const sube = (cuerpo, nombre = 'Mi rola', p = pin, extra = {}) => fetch(m + '/api/tienda/vtl/musica?nombre=' + encodeURIComponent(nombre), { method: 'POST', body: cuerpo, headers: { 'content-type': 'audio/mpeg', 'x-forwarded-for': extra.ip || ip, ...(p !== null ? { 'x-tienda-pin': p } : {}) } });
  const falsoMp3 = () => Buffer.concat([Buffer.from('ID3'), crypto.randomBytes(3000)]); // ffmpeg no lo entiende: se guarda tal cual
  const pagina = async () => JSON.parse(/<script id="tienda-cfg" type="application\/json">(.*?)<\/script>/.exec(await (await fetch(m + '/tienda/vtl')).text())[1]);

  // PIN: sin PIN 401, equivocado 401 y al octavo intento 429 (aunque luego sea el correcto)
  assert.equal((await sube(falsoMp3(), 'x', null)).status, 401);
  const ipMala = '203.0.113.250';
  for (let i = 0; i < 8; i++) assert.equal((await sube(falsoMp3(), 'x', '000000', { ip: ipMala })).status, 401);
  assert.equal((await sube(falsoMp3(), 'x', pin, { ip: ipMala })).status, 429);
  assert.equal((await fetch(m + '/api/tienda/vtl/musica/tuya-x', { method: 'DELETE', headers: { 'x-forwarded-for': ipMala, 'x-tienda-pin': pin } })).status, 429);

  // solo MP3 de verdad, con nombre y de máximo 12 MB
  assert.equal((await sube(Buffer.from('esto no es audio, es texto'))).status, 415);
  assert.equal((await sube(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'))).status, 415, 'un PNG con content-type de audio');
  assert.equal((await sube(falsoMp3(), '')).status, 400);
  assert.equal((await sube(falsoMp3(), 'x'.repeat(61))).status, 400);
  const enorme = await sube(Buffer.concat([Buffer.from('ID3'), Buffer.alloc(12 * 1024 * 1024)])).catch((e) => e);
  if (!(enorme instanceof Error)) { assert.equal(enorme.status, 413); assert.match((await enorme.json()).error, /12 MB/); }

  // con ffmpeg: la canción queda normalizada (MP3 44.1 kHz estéreo, sin etiquetas)
  const { ffmpeg } = require('./spots');
  const conFfmpeg = await ffmpeg(['-version']).then(() => true, () => false);
  let primera;
  if (conFfmpeg) {
    const f = path.join(dir, 'seno.mp3');
    await ffmpeg(['-f', 'lavfi', '-i', 'sine=f=220:d=3', '-ar', '22050', '-ac', '1', '-metadata', 'title=Cancion Famosa', '-c:a', 'libmp3lame', '-b:a', '64k', f]);
    const r = await sube(fs.readFileSync(f), '  Mi  cumbia\u0000 ');
    assert.equal(r.status, 201);
    primera = await r.json();
    assert.equal(primera.nombre, 'Mi cumbia'); assert.equal(primera.propia, true); assert.equal(primera.normalizada, true);
    const audio = Buffer.from(await (await fetch(m + primera.src)).arrayBuffer());
    const g = path.join(dir, 'salida.mp3'); fs.writeFileSync(g, audio);
    const info = await new Promise((ok) => execFile(process.env.FFMPEG_PATH || (() => { try { return require('ffmpeg-static'); } catch { return 'ffmpeg'; } })(), ['-hide_banner', '-i', g, '-f', 'null', '-'], (e, o, se) => ok(String(se))));
    assert.match(info, /Audio: mp3.*44100 Hz, stereo/, 'MP3 44.1 kHz estéreo');
    assert.ok(!/Cancion Famosa/.test(info), 'sin las etiquetas del archivo original');
    assert.match(info, /Duration: 00:00:0[23]/, 'dura lo mismo (3 s)');
  } else {
    t.diagnostic('no hay ffmpeg: se prueba solo guardar la original');
    const r = await sube(falsoMp3(), 'Mi cumbia'); assert.equal(r.status, 201); primera = await r.json();
  }

  // se sirve con rangos, en la página aparece primero y marcada como propia
  const parcial = await fetch(m + primera.src, { headers: { range: 'bytes=0-99' } });
  assert.equal(parcial.status, 206); assert.equal(parcial.headers.get('content-type'), 'audio/mpeg');
  assert.match(parcial.headers.get('cache-control'), /immutable/);
  assert.equal((await fetch(m + primera.src, { method: 'HEAD' })).status, 200);
  const cfg = await pagina();
  assert.deepEqual(cfg.musica[0], { id: primera.id, nombre: 'Mi cumbia', src: primera.src, propia: true, bytes: primera.bytes });
  assert.ok(!JSON.stringify(cfg).includes('tm-otra000001'), 'la página de VTL no trae canciones de otra tienda');
  assert.equal((await (await fetch(m + '/api/tienda/vtl/todo', { headers: { 'x-tienda-pin': pin, 'x-forwarded-for': ip } })).json()).rolasPropias.length, 1);

  // renombrar
  const ren = (id, nombre) => fetch(m + '/api/tienda/vtl/musica/' + id, { method: 'PATCH', body: JSON.stringify({ nombre }), headers: { 'x-tienda-pin': pin, 'x-forwarded-for': ip, 'content-type': 'application/json' } });
  assert.equal((await ren(primera.id, '')).status, 400);
  assert.equal((await (await ren(primera.id, 'Cumbia de Misael')).json()).nombre, 'Cumbia de Misael');
  assert.equal((await ren('tuya-otra1', 'robada')).status, 404, 'no se toca la canción de otra tienda');

  // el diseño acepta su canción, no la de otra tienda
  const dis = (b) => fetch(m + '/api/tienda/vtl/diseno', { method: 'PATCH', body: JSON.stringify(b), headers: { 'x-tienda-pin': pin, 'x-forwarded-for': ip, 'content-type': 'application/json' } });
  assert.equal((await dis({ musica: 'tuya-otra1' })).status, 400);
  assert.equal((await dis({ musica: primera.id, entrada: 'sonido' })).status, 200);
  assert.equal((await dis({ musica: primera.id, entrada: 'caja' })).status, 200); // el anterior también la tiene

  // hasta 10 canciones
  for (let i = 2; i <= 10; i++) assert.equal((await sube(falsoMp3(), 'Rola ' + i)).status, 201, 'subida ' + i);
  const once = await sube(falsoMp3(), 'Rola 11');
  assert.equal(once.status, 409); assert.match((await once.json()).error, /10 canciones/);

  // dominio propio: solo sus canciones
  assert.equal((await fetch(m + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify({ dominio: 'propias-prueba.mx' }) })).status, 200);
  const u = new URL(m);
  const enDom = (ruta) => new Promise((ok, mal) => { const q = http.request({ hostname: u.hostname, port: u.port, path: ruta, headers: { host: 'propias-prueba.mx' } }, (res) => { res.resume(); res.on('end', () => ok(res.statusCode)); }); q.on('error', mal); q.end(); });
  assert.equal(await enDom(primera.src), 200);
  assert.equal(await enDom('/tienda-musica/p/tm-otra000001'), 404, 'la de otra tienda no existe en este dominio');
  assert.equal((await fetch(m + '/tienda-musica/p/tm-otra000001')).status, 200, 'pero sí en la liga normal de su tienda');
  for (const malo of ['tm-noexiste123', 'tf-abc123', '../data.json', 'tm-OTRA000001', '']) assert.equal((await fetch(m + '/tienda-musica/p/' + malo)).status === 200, false, malo);

  // borrar la elegida: el diseño vuelve a la música de siempre y el archivo ya no se sirve
  const borra = await fetch(m + '/api/tienda/vtl/musica/' + primera.id, { method: 'DELETE', headers: { 'x-tienda-pin': pin, 'x-forwarded-for': ip } });
  assert.equal(borra.status, 200);
  const jb = await borra.json();
  assert.equal(jb.diseno.musica, undefined); assert.equal(jb.diseno.entrada, 'caja'); assert.equal(jb.anterior.musica, undefined);
  assert.equal((await (await fetch(m + '/api/tienda/vtl')).json()).diseno.musica, undefined);
  assert.equal((await fetch(m + primera.src)).status, 404);
  assert.equal((await pagina()).musica.filter((r) => r.propia).length, 9);
  assert.equal((await sube(falsoMp3(), 'Ya cabe otra')).status, 201, 'al borrar una, cabe otra');
});

// ---------- Liga de cada producto con vista previa (Open Graph) ----------
const sinHost = (base, ruta, headers = {}) => new Promise((ok, mal) => {
  const u = new URL(base + ruta);
  const q = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, headers }, (res) => {
    const t = []; res.on('data', (c) => t.push(c)); res.on('end', () => ok({ status: res.statusCode, body: Buffer.concat(t).toString('utf8') }));
  });
  q.on('error', mal); q.end();
});
const meta = (html, k) => { const m = new RegExp(`<meta (?:property|name)="${k.replace(/:/g, ':')}" content="([^"]*)">`).exec(html); return m ? m[1] : null; };
const cfgDe = (html) => JSON.parse(/<script id="tienda-cfg" type="application\/json">(.*?)<\/script>/.exec(html)[1]);

test('tienda: cada producto tiene su liga con vista previa (OG escapado, foto con URL completa) y si ya no está abre la tienda', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
  dirs.push(dir);
  const m = await arrancar(4807, { PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data.json') });
  const pin = (await (await fetch(m + '/api/tiendas', { headers: auth(CLAVE) })).json()).find((x) => x.slug === 'vtl').pin;
  const foto = fs.readFileSync(path.join(__dirname, 'tiendas', 'vtl', 'img', 'tablet-01.jpg'));
  const { dimensiones } = require('./tienda');
  const dim = dimensiones(foto);
  assert.ok(dim && dim.w > 0 && dim.h > 0, 'se leen las medidas del JPG');
  const nombre = 'Serie "Navidad" <script>alert(1)</script> & más';
  const h = { 'x-tienda-pin': pin, 'x-forwarded-for': '198.51.100.40' };
  const subido = await fetch(m + '/api/tienda/vtl/productos?nombre=' + encodeURIComponent(nombre) + '&cat=luces', { method: 'POST', body: foto, headers: { ...h, 'content-type': 'image/jpeg' } });
  assert.equal(subido.status, 201);
  const p = await subido.json();

  const r = await sinHost(m, '/tienda/vtl/p/' + p.id, { host: 'tienda.prueba.mx', 'x-forwarded-proto': 'https' });
  assert.equal(r.status, 200);
  assert.ok(!r.body.includes('<script>alert(1)'), 'el nombre nunca entra como etiqueta');
  assert.equal(meta(r.body, 'og:title'), 'Serie &quot;Navidad&quot; &lt;script&gt;alert(1)&lt;/script&gt; &amp; más · VTL');
  assert.equal(meta(r.body, 'og:type'), 'product');
  assert.equal(meta(r.body, 'og:image'), 'https://tienda.prueba.mx/tienda-foto/' + p.foto.split('/').pop(), 'foto con URL completa (https del proxy)');
  assert.equal(meta(r.body, 'og:image:width'), String(dim.w));
  assert.equal(meta(r.body, 'og:image:height'), String(dim.h));
  assert.equal(meta(r.body, 'og:url'), 'https://tienda.prueba.mx/tienda/vtl/p/' + p.id);
  assert.match(meta(r.body, 'og:description'), /^Luces · Solo por caja cerrada/);
  assert.ok(!/\$|precio:/i.test(meta(r.body, 'og:description')), 'sin precios');
  assert.equal(meta(r.body, 'twitter:card'), 'summary_large_image');
  assert.equal(cfgDe(r.body).producto, p.id, 'la página abre la ficha de ese producto');
  assert.equal((await sinHost(m, '/tienda/vtl/p/' + p.id, { host: 'tienda.prueba.mx' })).body.includes('content="http://tienda.prueba.mx/tienda-foto/'), true, 'sin proxy: http');
  assert.equal(meta((await sinHost(m, '/tienda/vtl/p/' + p.id, { host: 'evil.com/"><script>' })).body, 'og:title') !== null, true, 'host raro: igual responde sin romper');

  // la tienda también trae su vista previa
  const t = await sinHost(m, '/tienda/vtl', { host: 'tienda.prueba.mx', 'x-forwarded-proto': 'https' });
  assert.equal(meta(t.body, 'og:title'), 'VTL · Ventas de Todo Leal');
  assert.match(meta(t.body, 'og:image'), /^https:\/\/tienda\.prueba\.mx\/tienda-foto\/tf-/);
  assert.equal(meta(t.body, 'og:type'), 'website');
  assert.equal(meta((await sinHost(m, '/tienda/vtl/admin', { host: 'x.mx' })).body, 'og:title'), null, 'el modo dueño no lleva vista previa');

  // oculto o de otro lado: abre la tienda (404 para que no se anuncie) con un aviso
  await fetch(m + '/api/tienda/vtl/productos/' + p.id, { method: 'PATCH', body: JSON.stringify({ activo: false }), headers: { ...h, 'content-type': 'application/json' } });
  for (const id of [p.id, 'zz99noexiste']) {
    const x = await sinHost(m, '/tienda/vtl/p/' + id, { host: 'tienda.prueba.mx' });
    assert.equal(x.status, 404, id);
    assert.equal(cfgDe(x.body).productoNoDisponible, true);
    assert.equal(cfgDe(x.body).producto, undefined);
    assert.equal(meta(x.body, 'og:type'), 'website', 'la vista previa es la de la tienda');
    assert.ok(!x.body.includes('Serie &quot;Navidad'), 'no se anuncia el producto oculto');
  }
  assert.equal((await sinHost(m, '/tienda/vtl/p/../../server.js', { host: 'x.mx' })).status === 200, false);
  assert.equal((await sinHost(m, '/tienda/otra/p/' + p.id, { host: 'x.mx' })).status, 404);

  // dominio propio: /p/:id
  await fetch(m + '/api/tienda/vtl/productos/' + p.id, { method: 'PATCH', body: JSON.stringify({ activo: true }), headers: { ...h, 'content-type': 'application/json' } });
  assert.equal((await fetch(m + '/api/tiendas/vtl', { method: 'PATCH', headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: JSON.stringify({ dominio: 'regalos-prueba.mx' }) })).status, 200);
  const d = await sinHost(m, '/p/' + p.id, { host: 'regalos-prueba.mx', 'x-forwarded-proto': 'https' });
  assert.equal(d.status, 200);
  assert.equal(meta(d.body, 'og:url'), 'https://regalos-prueba.mx/p/' + p.id);
  assert.equal(cfgDe(d.body).producto, p.id);
  assert.equal((await sinHost(m, '/p/zz99noexiste', { host: 'regalos-prueba.mx' })).status, 404);
});

// ---------- Estadísticas: contadores por día, sin datos personales ----------
test('tienda: las estadísticas solo suman contadores (límite por IP, sin robots, sin datos personales) y solo el dueño las ve', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stats-'));
  dirs.push(dir);
  const archivo = path.join(dir, 'data.json');
  const m = await arrancar(4808, { PANEL_PASSWORD: CLAVE, DATA_FILE: archivo });
  const proceso = procesos[procesos.length - 1];
  const pin = (await (await fetch(m + '/api/tiendas', { headers: auth(CLAVE) })).json()).find((x) => x.slug === 'vtl').pin;
  const prods = (await (await fetch(m + '/api/tienda/vtl')).json()).productos;
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1';
  const ev = (body, ip, ua = UA) => fetch(m + '/api/tienda/vtl/evento', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, ...(ua ? { 'user-agent': ua } : {}) } });
  const A = '203.0.113.71', B2 = '203.0.113.72';
  assert.equal((await ev({ tipo: 'visita' }, A)).status, 204);
  assert.equal((await ev({ tipo: 'visita' }, A)).status, 204); // misma persona en menos de 30 min: no suma
  await ev({ tipo: 'visita' }, B2);
  await ev({ tipo: 'visita' }, '203.0.113.73', 'facebookexternalhit/1.1'); // vista previa de Facebook: no cuenta
  await ev({ tipo: 'visita' }, '203.0.113.74', 'Mozilla/5.0 HeadlessChrome/120');
  for (let i = 0; i < 3; i++) await ev({ tipo: 'producto', productoId: prods[0].id }, A);
  await ev({ tipo: 'producto', productoId: prods[1].id }, B2);
  await ev({ tipo: 'producto', productoId: 'noexiste1' }, B2);
  await ev({ tipo: 'whatsapp' }, A); await ev({ tipo: 'whatsapp' }, B2);
  await ev({ tipo: 'compartir', productoId: prods[0].id }, A);
  await ev({ tipo: 'rola' }, B2);
  assert.equal((await ev({ tipo: 'hackeo' }, A)).status, 400);
  assert.equal((await ev('no es json', A)).status, 400);
  assert.equal((await ev({ tipo: 'visita', ip: '1.2.3.4', nombre: 'Juan' }, '203.0.113.75')).status, 204, 'campos de más se ignoran');
  // límite: 60 eventos por IP cada 10 minutos
  const D = '203.0.113.80';
  for (let i = 0; i < 60; i++) assert.equal((await ev({ tipo: 'visita' }, D)).status, 204);
  assert.equal((await ev({ tipo: 'visita' }, D)).status, 429);

  // solo el dueño, con su PIN y el mismo bloqueo por intentos
  const est = (p, ip = '198.51.100.90') => fetch(m + '/api/tienda/vtl/estadisticas', { headers: { 'x-forwarded-for': ip, ...(p ? { 'x-tienda-pin': p } : {}) } });
  assert.equal((await est()).status, 401);
  for (let i = 0; i < 8; i++) assert.equal((await est('000000', '198.51.100.91')).status, 401);
  assert.equal((await est(pin, '198.51.100.91')).status, 429);
  const r = await (await est(pin)).json();
  assert.deepEqual(r.dias7, { visitas: 4, whatsapp: 2, compartir: 1, rola: 1, productos: 4 });
  assert.deepEqual(r.dias30, r.dias7);
  assert.equal(r.serie.length, 30); assert.equal(r.serie.at(-1).fecha, r.hoy); assert.equal(r.serie.at(-1).visitas, 4);
  assert.deepEqual(r.top7.map((x) => [x.id, x.vistas]), [[prods[0].id, 3], [prods[1].id, 1]]);
  assert.equal(r.top7[0].nombre, prods[0].nombre); assert.equal(r.top7[0].foto, prods[0].foto);

  // lo guardado: solo días y contadores
  const datos = fs.readFileSync(archivo, 'utf8');
  const t = JSON.parse(datos).tiendas.find((x) => x.slug === 'vtl');
  for (const [f, d] of Object.entries(t.stats)) {
    assert.match(f, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(Object.keys(d).sort(), ['compartir', 'productos', 'rola', 'visitas', 'whatsapp']);
  }
  for (const pii of ['203.0.113', 'iPhone', 'Juan', '1.2.3.4', 'facebookexternalhit']) assert.ok(!datos.includes(pii), 'no se guarda ' + pii);
  assert.ok(!('stats' in (await (await fetch(m + '/api/tienda/vtl')).json())), 'el catálogo público no trae estadísticas');
  assert.ok(!(await (await fetch(m + '/tienda/vtl')).text()).includes('"stats"'), 'la página tampoco');

  // al apagarse (SIGTERM) guarda lo pendiente
  await ev({ tipo: 'whatsapp' }, '203.0.113.99');
  const salio = new Promise((ok) => proceso.on('exit', ok));
  proceso.kill('SIGTERM'); await salio;
  const t2 = JSON.parse(fs.readFileSync(archivo, 'utf8')).tiendas.find((x) => x.slug === 'vtl');
  assert.equal(Object.values(t2.stats).reduce((a, d) => a + d.whatsapp, 0), 3, 'el último evento se guardó al apagar');
});
