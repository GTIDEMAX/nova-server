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

// ---------- Plantillas nuevas ("Editar todo"): temas, sitio, productos con precio, apps y seguridad ----------
const sitioJS = require('./tiendas/sitio');
const JPG_MIN = Buffer.from('/9j/4AAQSkZJRgABAgAAAQABAAD/2wBDAAg+Pkk+SVVVVVVVVWRdZGhoaGRkZGRoaGhwcHCDg4NwcHBoaHBwfHyDg4+Tj4eHg4eTk5ubm7q6srLZ2eD/////xABMAAEBAAAAAAAAAAAAAAAAAAAABgEBAQAAAAAAAAAAAAAAAAAABgcQAQAAAAAAAAAAAAAAAAAAAAARAQAAAAAAAAAAAAAAAAAAAAD/wAARCAAIAAgDASIAAhEAAxEA/9oADAMBAAIRAxEAPwCLAFF/f//Z', 'base64');

test('sitio: valida cada campo con listas blancas (buenos y malos)', () => {
  const ctx = { imagenes: new Set(['ti-logo1']), productos: new Set(['p1']) };
  const base = () => sitioJS.sitioInicial('vitrina-tech', { nombre: 'Mi Tienda', whatsapp: '525500000000' });
  const ok = (cambia) => { const s = base(); cambia(s); return sitioJS.validarSitio(s, ctx); };
  assert.ok(ok(() => {}).sitio, 'el sitio inicial es válido');
  // buenos
  const r = ok((s) => {
    s.negocio.whatsapp = '55 1234 5678'; s.negocio.logo = 'ti-logo1'; s.negocio.correo = 'Ventas@Tienda.MX';
    s.negocio.redes.instagram = 'https://www.instagram.com/mitienda'; s.negocio.redes.facebook = 'https://facebook.com/mitienda';
    s.negocio.sucursales = [{ nombre: 'Centro', direccion: 'Calle 1, CDMX', telefono: '55 1234 5678', mapa: 'https://maps.app.goo.gl/abc', horario: [null, { abre: '10:00', cierra: '19:00' }, null, null, null, null, null] }];
    s.diseno.paleta = 'personalizada'; s.diseno.principal = '#2F6BFF'; s.diseno.acento = '#d4ff3a'; s.diseno.tipografia = 'elegante'; s.diseno.modo = 'claro';
    s.portada.productoId = 'p1'; s.portada.banners = [{ imagen: 'ti-logo1', titulo: 'Buen Fin', texto: '', productoId: 'p1' }];
    s.apps.metaPixel = { activo: true, id: '123456789012345' }; s.apps.ga4 = { activo: true, id: 'G-ABC123XYZ9' }; s.apps.tiktokPixel = { activo: true, id: 'C4ABCDEFGHIJ12345678' };
    s.apps.mercadoLibre = { activo: true, url: 'https://www.mercadolibre.com.mx/tienda/mitienda' }; s.apps.whatsappFlotante = { activo: true, mensaje: 'Hola' };
    s.paginas.preguntas = [{ p: '¿Envían?', r: 'Sí,\r\n\r\n\r\na todo México' }];
  });
  assert.ok(r.sitio, r.error);
  assert.equal(r.sitio.negocio.whatsapp, '525512345678', '10 números → con 52');
  assert.equal(r.sitio.negocio.correo, 'ventas@tienda.mx');
  assert.equal(r.sitio.diseno.principal, '#2f6bff');
  assert.equal(r.sitio.paginas.preguntas[0].r, 'Sí,\n\na todo México', 'texto plano, renglones limpios');
  // paleta de la lista: los colores salen de la paleta, no de lo que mande el cliente
  assert.equal(ok((s) => { s.diseno.paleta = 'navidad'; s.diseno.principal = '#000000'; }).sitio.diseno.principal, sitioJS.PALETAS.navidad[0]);
  // malos
  const malos = {
    'tema': (s) => { s.tema = 'la-caja'; }, 'tema raro': (s) => { s.tema = '../../x'; },
    'llave extra': (s) => { s.html = '<b>x</b>'; }, 'llave extra en negocio': (s) => { s.negocio.script = 'x'; },
    'nombre vacío': (s) => { s.negocio.nombre = '  '; }, 'nombre largo': (s) => { s.negocio.nombre = 'x'.repeat(61); },
    'whatsapp letras': (s) => { s.negocio.whatsapp = '55abc12345'; }, 'whatsapp corto': (s) => { s.negocio.whatsapp = '12345'; },
    'logo ajeno': (s) => { s.negocio.logo = 'ti-otra'; }, 'logo ruta': (s) => { s.negocio.logo = '../data.json'; },
    'correo': (s) => { s.negocio.correo = 'no-es-correo'; },
    'red http': (s) => { s.negocio.redes.instagram = 'http://instagram.com/x'; }, 'red javascript': (s) => { s.negocio.redes.facebook = 'javascript:alert(1)'; },
    'red otro host': (s) => { s.negocio.redes.facebook = 'https://facebook.com.evil.mx/x'; }, 'red con usuario': (s) => { s.negocio.redes.tiktok = 'https://a:b@tiktok.com/x'; },
    'red de otra red': (s) => { s.negocio.redes.youtube = 'https://instagram.com/x'; },
    'mapa ajeno': (s) => { s.negocio.sucursales = [{ direccion: 'x', mapa: 'https://evil.com/maps' }]; },
    'sucursal sin dirección': (s) => { s.negocio.sucursales = [{ nombre: 'x', direccion: '' }]; },
    'horario 3 días': (s) => { s.negocio.sucursales = [{ direccion: 'x', horario: [null, null, null] }]; },
    'horario al revés': (s) => { s.negocio.sucursales = [{ direccion: 'x', horario: [null, { abre: '19:00', cierra: '10:00' }, null, null, null, null, null] }]; },
    'hora mala': (s) => { s.negocio.sucursales = [{ direccion: 'x', horario: [null, { abre: '25:00', cierra: '26:00' }, null, null, null, null, null] }]; },
    '7 sucursales': (s) => { s.negocio.sucursales = Array.from({ length: 7 }, () => ({ direccion: 'x' })); },
    'paleta': (s) => { s.diseno.paleta = 'rosa'; }, 'hex malo': (s) => { s.diseno.paleta = 'personalizada'; s.diseno.principal = 'red'; s.diseno.acento = '#ffffff'; },
    'hex con css': (s) => { s.diseno.paleta = 'personalizada'; s.diseno.principal = '#fff;background:url(x)'; s.diseno.acento = '#ffffff'; },
    'contraste claro': (s) => { s.diseno.paleta = 'personalizada'; s.diseno.principal = '#fff59d'; s.diseno.acento = '#000000'; s.diseno.modo = 'claro'; },
    'contraste oscuro': (s) => { s.diseno.paleta = 'personalizada'; s.diseno.principal = '#101010'; s.diseno.acento = '#ffffff'; s.diseno.modo = 'oscuro'; },
    'tipografía': (s) => { s.diseno.tipografia = 'comic'; }, 'modo': (s) => { s.diseno.modo = 'neon'; },
    'sección de otra plantilla': (s) => { s.diseno.secciones = [{ k: 'distribuidores', visible: true }]; }, 'sección repetida': (s) => { s.diseno.secciones = [{ k: 'catalogo', visible: true }, { k: 'catalogo', visible: false }]; },
    'producto ajeno': (s) => { s.portada.productoId = 'p999'; }, 'banner sin imagen': (s) => { s.portada.banners = [{ titulo: 'x' }]; },
    '6 banners': (s) => { s.portada.banners = Array.from({ length: 6 }, () => ({ imagen: 'ti-logo1' })); },
    'precios no booleano': (s) => { s.precios.mostrar = 'si'; },
    'pixel corto': (s) => { s.apps.metaPixel = { activo: true, id: '1234' }; }, 'pixel con código': (s) => { s.apps.metaPixel = { activo: true, id: "1');alert(1);//" }; },
    'pixel activo sin id': (s) => { s.apps.metaPixel = { activo: true, id: '' }; }, 'pixel apagado con id malo': (s) => { s.apps.metaPixel = { activo: false, id: 'abc' }; },
    'ga4 malo': (s) => { s.apps.ga4 = { activo: true, id: 'UA-1234-1' }; }, 'tiktok minúsculas': (s) => { s.apps.tiktokPixel = { activo: true, id: 'c4abcdefghij12345678' }; },
    'app extra': (s) => { s.apps.codigoLibre = { activo: true, html: '<script>' }; }, 'app con html': (s) => { s.apps.ga4 = { activo: false, id: '', html: '<script>' }; },
    'mercado libre ajeno': (s) => { s.apps.mercadoLibre = { activo: true, url: 'https://evil.com/mercadolibre' }; }, 'ml activo sin liga': (s) => { s.apps.mercadoLibre = { activo: true, url: '' }; },
    'whatsapp flotante sin número': (s) => { s.negocio.whatsapp = ''; s.apps.whatsappFlotante = { activo: true }; },
    'fecha estreno': (s) => { s.estrella.lanzamiento = 'mañana'; }, 'pantalla': (s) => { s.estrella.historia = [{ titulo: 'x', texto: '', pantalla: 'video' }]; },
    'fila sin columnas': (s) => { s.estrella.comparacion = { columnas: ['A', 'B'], filas: [{ k: 'x', v: ['1'] }] }; },
    'opinión sin nombre': (s) => { s.estrella.opiniones = [{ texto: 'Bueno', nombre: '' }]; },
    'política larga': (s) => { s.paginas.envio = 'x'.repeat(3001); }, '21 preguntas': (s) => { s.paginas.preguntas = Array.from({ length: 21 }, () => ({ p: 'a', r: 'b' })); },
    'visual': (s) => { s.estrella.visual = 'video'; },
  };
  for (const [nombre, f] of Object.entries(malos)) assert.ok(ok(f).error, 'debió rechazar: ' + nombre);
  assert.ok(sitioJS.validarSitio('texto', ctx).error); assert.ok(sitioJS.validarSitio([], ctx).error); assert.ok(sitioJS.validarSitio(null, ctx).error);
});

test('sitio: productos (precio, oferta, variantes, existencia, specs, código, cajas, liga de pago) y categorías', () => {
  const v = (b, p = {}) => sitioJS.validarProductoExtra(b, p);
  const bueno = v({ descripcion: 'Linea 1\r\nLinea 2', precio: 589.5, precioAntes: 745, variantes: [{ nombre: 'Negro', color: '#111111' }, { nombre: 'Plata' }], existencia: 0,
    etiquetas: ['masVendido', 'nuevo'], specs: [{ k: 'Batería', v: '7 días' }], sku: 'R8-PRO/2', piezasCaja: 20, minimo: 2, pagoLiga: 'https://mpago.la/1AbCdE', mercadoLibre: 'https://articulo.mercadolibre.com.mx/MLM-1' });
  assert.ok(bueno.cambios, bueno.error);
  assert.deepEqual(bueno.cambios.etiquetas, ['nuevo', 'masVendido']);
  assert.equal(bueno.cambios.descripcion, 'Linea 1\nLinea 2');
  for (const liga of ['https://link.mercadopago.com.mx/mitienda', 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=1', 'https://mpago.li/2x', 'https://buy.stripe.com/test_123', 'https://checkout.stripe.com/c/pay/cs_1'])
    assert.ok(v({ pagoLiga: liga }).cambios, liga);
  assert.equal(v({ pagoLiga: '' }).cambios.pagoLiga, null, 'vacía = sin liga');
  for (const liga of ['http://mpago.la/x', 'https://mpago.la.evil.com/x', 'https://evilmercadopago.com.mx/x', 'https://stripe.com/x', 'https://paypal.me/x', 'javascript:alert(1)', 'https://buy.stripe.com:8443/x', 'https://user@buy.stripe.com/x', 'mpago.la/x'])
    assert.ok(v({ pagoLiga: liga }).error, 'liga de pago no permitida: ' + liga);
  const malos = [{ precio: -1 }, { precio: 0 }, { precio: '100' }, { precio: 1.234 }, { precio: 1e9 }, { precio: 100, precioAntes: 90 }, { precioAntes: 50 }, { precio: 100, precioAntes: 100 },
    { variantes: [{ nombre: '' }] }, { variantes: [{ nombre: 'A' }, { nombre: 'a' }] }, { variantes: [{ nombre: 'A', color: 'red' }] }, { variantes: Array.from({ length: 13 }, (_, i) => ({ nombre: 'v' + i })) },
    { existencia: -1 }, { existencia: 1.5 }, { existencia: '3' }, { etiquetas: ['oferta'] }, { etiquetas: ['nuevo', 'nuevo'] }, { specs: [{ k: '', v: 'x' }] }, { specs: [{ k: 'a', v: 'b', html: 'x' }] },
    { sku: '<b>' }, { sku: 'x'.repeat(31) }, { piezasCaja: 0 }, { minimo: 1001 }, { mercadoLibre: 'https://amazon.com.mx/x' }, { descripcion: 'x'.repeat(601) }];
  for (const b of malos) assert.ok(v(b).error, 'debió rechazar ' + JSON.stringify(b));
  assert.ok(v({ precioAntes: 120 }, { precio: 100 }).cambios, 'precio antes contra el precio ya guardado');
  // categorías
  const t = { productos: [{ cat: 'relojes' }], categorias: [{ id: 'relojes', nombre: 'Relojes' }] };
  assert.deepEqual(sitioJS.validarCategorias([{ id: 'relojes', nombre: 'Relojes', icono: 'reloj', minimoCajas: 2 }, { nombre: 'Audífonos Bluetooth' }], t).categorias.map((c) => c.id), ['relojes', 'audifonos-bluetooth']);
  assert.match(sitioJS.validarCategorias([{ nombre: 'Audio' }], t).error, /Relojes.*tiene productos/);
  for (const malo of [[{ nombre: '' }], [{ id: 'A B', nombre: 'x' }], [{ id: 'relojes', nombre: 'R' }, { id: 'relojes', nombre: 'R2' }], [{ nombre: 'x', icono: 'bomba' }], [{ nombre: 'x', minimoCajas: -1 }], 'x'])
    assert.ok(sitioJS.validarCategorias(malo, { productos: [] }).error, JSON.stringify(malo));
});

test('sitio: el código de las apps solo sale con ID válido y app encendida; la política de seguridad va con nonce', () => {
  const s = sitioJS.sitioInicial('mayorista', { nombre: 'X' });
  assert.equal(sitioJS.codigoApps(s, 'n1'), '', 'todo apagado: nada');
  s.apps.metaPixel = { activo: true, id: '123456789012345' }; s.apps.ga4 = { activo: false, id: 'G-ABC123XYZ9' };
  let h = sitioJS.codigoApps(s, 'n1');
  assert.match(h, /fbq\('init','123456789012345'\)/); assert.ok(!/googletagmanager/.test(h), 'GA apagado no se pone');
  assert.ok(h.split('<script').slice(1).every((x) => x.startsWith(' nonce="n1"')), 'cada script con su nonce');
  s.apps.metaPixel.id = "1');alert(1);//"; s.apps.tiktokPixel = { activo: true, id: 'abc' };
  assert.equal(sitioJS.codigoApps(s, 'n1'), '', 'un ID que no cuadra (dato viejo o alterado) no se pone');
  const csp = sitioJS.politicaCSP(s, 'n1');
  assert.match(csp, /script-src 'self' 'nonce-n1'/); assert.match(csp, /object-src 'none'/); assert.match(csp, /frame-ancestors 'self'/);
  assert.ok(!/unsafe-inline[^;]*script|script-src[^;]*unsafe/.test(csp), 'nunca unsafe-inline en scripts');
});

test('plantillas nuevas: crear tienda, temas, editar todo, precios ocultos, apps, pago con liga, seguridad y VTL intacta', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'temas-'));
  dirs.push(dir);
  const m = await arrancar(4809, { PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data.json') });
  const panel = (ruta, method = 'GET', body) => fetch(m + ruta, { method, headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const vtlAntes = await (await fetch(m + '/tienda/vtl')).text();

  // el panel crea tiendas (solo con contraseña) y valida todo
  assert.equal((await fetch(m + '/api/tiendas', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
  for (const malo of [{ slug: 'Mala Liga', nombre: 'x', tema: 'mayorista' }, { slug: 'ok-1', nombre: 'x', tema: 'la-caja' }, { slug: 'ok-1', nombre: '', tema: 'mayorista' },
    { slug: 'ok-1', nombre: 'x', tema: 'mayorista', whatsapp: '12' }, { slug: 'admin', nombre: 'x', tema: 'mayorista' }, { slug: 'vtl', nombre: 'x', tema: 'mayorista' }])
    assert.ok([400, 409].includes((await panel('/api/tiendas', 'POST', malo)).status), JSON.stringify(malo));
  const creada = await (await panel('/api/tiendas', 'POST', { slug: 'mi-vitrina', nombre: 'Mi Vitrina', tema: 'vitrina-tech', whatsapp: '5512345678' })).json();
  assert.equal(creada.tema, 'vitrina-tech'); assert.match(creada.pin, /^\d{6}$/); assert.equal(creada.whatsapp, '525512345678');
  const lista = await (await panel('/api/tiendas')).json();
  assert.ok(!('tema' in lista.find((t) => t.slug === 'vtl')), 'VTL (la-caja) se ve igual en el panel');
  const pin = creada.pin, ip = '198.51.100.' + (20 + Math.floor(Math.random() * 200));
  const api = (ruta, { method = 'GET', body, ct, p = pin, ipx = ip } = {}) => fetch(m + '/api/tienda/mi-vitrina' + ruta, { method, body: body && !Buffer.isBuffer(body) && typeof body !== 'string' ? JSON.stringify(body) : body,
    headers: { ...(p ? { 'x-tienda-pin': p } : {}), 'x-forwarded-for': ipx, 'content-type': ct || 'application/json' } });

  // toda escritura pide el PIN (y respeta el bloqueo por intentos)
  for (const [ruta, method, body, ct] of [['/sitio', 'PATCH', {}], ['/categorias', 'PUT', { categorias: [] }], ['/imagen?uso=logo', 'POST', JPG_MIN, 'image/jpeg'], ['/productos/x/fotos', 'POST', JPG_MIN, 'image/jpeg'], ['/productos/x/fotos/tf-x', 'DELETE'], ['/productos/x/fotos/tf-x', 'PATCH'], ['/imagen/ti-x', 'DELETE'], ['/todo', 'GET']]) {
    const otraIp = () => '192.0.2.' + (1 + Math.floor(Math.random() * 250)); // cada intento desde su IP: aquí no se prueba el bloqueo
    assert.equal((await api(ruta, { method, body, ct, p: null, ipx: otraIp() })).status, 401, 'sin PIN ' + method + ' ' + ruta);
    assert.equal((await api(ruta, { method, body, ct, p: '000000' === pin ? '111111' : '000000', ipx: otraIp() })).status, 401, 'PIN malo ' + method + ' ' + ruta);
  }
  const ipMala = '198.51.100.251';
  for (let i = 0; i < 8; i++) await api('/sitio', { method: 'PATCH', body: {}, p: 'x' + i, ipx: ipMala });
  assert.equal((await api('/sitio', { method: 'PATCH', body: {}, ipx: ipMala })).status, 429, 'bloqueo también en Editar todo');
  // La Caja no acepta "Editar todo"
  const pinVtl = lista.find((t) => t.slug === 'vtl').pin;
  assert.equal((await fetch(m + '/api/tienda/vtl/sitio', { method: 'PATCH', headers: { 'x-tienda-pin': pinVtl, 'x-forwarded-for': ip, 'content-type': 'application/json' }, body: '{}' })).status, 409);
  const prodVtl = (await (await fetch(m + '/api/tienda/vtl')).json()).productos[0];
  assert.equal((await fetch(m + '/api/tienda/vtl/productos/' + prodVtl.id, { method: 'PATCH', headers: { 'x-tienda-pin': pinVtl, 'x-forwarded-for': ip, 'content-type': 'application/json' }, body: JSON.stringify({ precio: 100 }) })).status, 400, 'VTL nunca guarda precios');

  // categorías y productos con todos sus datos
  assert.equal((await api('/productos?nombre=Reloj&cat=tablets', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).status, 400, 'las categorías de VTL no aplican aquí');
  assert.equal((await api('/categorias', { method: 'PUT', body: { categorias: [{ id: 'relojes', nombre: 'Relojes', icono: 'reloj', minimoCajas: 2 }, { nombre: 'Audio' }] } })).status, 200);
  const xssNombre = '<img src=x onerror=alert(1)>"\'';
  const p = await (await api('/productos?nombre=' + encodeURIComponent(xssNombre) + '&cat=relojes', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).json();
  assert.equal(p.nombre, xssNombre.slice(0, 80));
  const ed = await api('/productos/' + p.id, { method: 'PATCH', body: { precio: 589, precioAntes: 745, variantes: [{ nombre: 'Negro', color: '#111111' }], existencia: 3, etiquetas: ['nuevo'], specs: [{ k: 'Batería', v: '7 días' }], sku: 'R8', piezasCaja: 10, pagoLiga: 'https://mpago.la/abc', descripcion: '</script><script>alert(2)</script>' } });
  assert.equal(ed.status, 200);
  const pe = await ed.json();
  assert.equal(pe.precio, 589); assert.equal(pe.existencia, 3); assert.equal(pe.pagoLiga, 'https://mpago.la/abc');
  assert.equal((await api('/productos/' + p.id, { method: 'PATCH', body: { pagoLiga: 'https://evil.com/pay' } })).status, 400, 'liga de pago fuera de la lista');
  assert.equal((await api('/productos/' + p.id, { method: 'PATCH', body: { precioAntes: 500 } })).status, 400, 'precio antes menor que el precio');
  // fotos extra: solo imágenes de verdad; hacer principal y borrar
  assert.equal((await api('/productos/' + p.id + '/fotos', { method: 'POST', body: Buffer.from('<svg onload=alert(1)>'), ct: 'image/png' })).status, 400);
  assert.equal((await api('/productos/' + p.id + '/fotos', { method: 'POST', body: JPG_MIN, ct: 'image/svg+xml' })).status, 415);
  const conFoto = await (await api('/productos/' + p.id + '/fotos', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).json();
  assert.equal(conFoto.fotos.length, 1);
  assert.equal((await fetch(m + conFoto.fotos[0].src)).status, 200, 'la foto extra se sirve');
  const extraId = conFoto.fotos[0].id, principalAntes = conFoto.foto;
  const cambiada = await (await api('/productos/' + p.id + '/fotos/' + extraId, { method: 'PATCH' })).json();
  assert.equal(cambiada.foto, '/tienda-foto/' + extraId); assert.equal(cambiada.fotos[0].src, principalAntes);
  // logo
  const logo = await (await api('/imagen?uso=logo', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).json();
  assert.match(logo.id, /^ti-/);
  assert.equal((await api('/imagen?uso=fondo', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).status, 400);

  // publicar el sitio (con XSS en los textos) y deshacer
  const todo = await (await api('/todo')).json();
  assert.equal(todo.tema, 'vitrina-tech'); assert.ok(todo.opciones && todo.opciones.paletas.cobalto);
  assert.ok(!JSON.stringify(todo).includes('"pin"'), 'nunca el PIN');
  const s = todo.sitio;
  s.negocio.logo = logo.id; s.negocio.lema = '</script><script>alert(3)</script>';
  s.portada.titulo = 'Hola *<b>mundo</b>*'; s.portada.productoId = p.id;
  s.apps.ga4 = { activo: true, id: 'G-ABC123XYZ9' }; s.apps.metaPixel = { activo: false, id: '123456789012345' };
  s.precios.mostrar = false;
  assert.equal((await api('/sitio', { method: 'PATCH', body: { ...s, apps: { ...s.apps, tiktokPixel: { activo: true, id: '<script>' } } } })).status, 400);
  assert.equal((await api('/sitio', { method: 'PATCH', body: '{roto' })).status, 400);
  const pub = await api('/sitio', { method: 'PATCH', body: s });
  assert.equal(pub.status, 200, JSON.stringify(await pub.clone().json()));
  assert.equal((await api('/imagen/' + logo.id, { method: 'DELETE' })).status, 409, 'el logo en uso no se borra');

  // la página pública: tema correcto, datos inyectados inertes, precios ocultos, apps y CSP
  const pag = await fetch(m + '/tienda/mi-vitrina');
  const html = await pag.text();
  assert.equal(pag.status, 200);
  assert.match(html, /Vitrina Tech — todo sale de la tienda/, 'sirve el tema vitrina-tech');
  assert.ok(!/const CONFIG = \{\s*negocio: "Tu Marca"/.test(html), 'sin CONFIG fijo de la plantilla');
  const csp = pag.headers.get('content-security-policy');
  const nonce = /'nonce-([^']+)'/.exec(csp)[1];
  assert.ok([...html.matchAll(/<script(?![^>]*type="application\/json")([^>]*)>/g)].every((x) => x[1].includes(`nonce="${nonce}"`)), 'todo script lleva el nonce de esta respuesta');
  assert.match(csp, /https:\/\/www\.googletagmanager\.com/); assert.ok(!/connect\.facebook\.net/.test(csp), 'Meta apagado: fuera de la política');
  assert.match(html, /gtag\('config','G-ABC123XYZ9'\)/, 'GA4 encendido: su código oficial');
  assert.ok(!/fbq\('init'/.test(html), 'Meta Pixel apagado: no se pone');
  assert.ok(!html.includes('<script>alert') && !html.includes('</script><script>alert') && !html.includes('<img src=x onerror'), 'los textos del dueño nunca entran como etiquetas');
  const cfg = cfgDe(html);
  assert.equal(cfg.tema, 'vitrina-tech');
  assert.equal(cfg.sitio.negocio.lema, '</script><script>alert(3)</script>', 'va como dato dentro del JSON escapado');
  assert.equal(cfg.sitio.negocio.logo, '/tienda-foto/' + logo.id);
  assert.ok(!('metaPixel' in cfg.sitio.apps), 'las apps apagadas no salen');
  const pp = cfg.productos.find((x) => x.id === p.id);
  assert.equal(pp.precio, undefined, 'precios ocultos: no salen'); assert.equal(pp.precioAntes, undefined);
  assert.equal(pp.existencia, undefined, 'la existencia exacta nunca sale'); assert.equal(pp.agotado, undefined);
  assert.equal(pp.pagoLiga, undefined, 'sin Mercado Pago encendido no sale la liga');
  assert.equal((await (await fetch(m + '/api/tienda/mi-vitrina')).json()).productos[0].precio, undefined, 'la API pública tampoco');
  // OG de la tienda nueva
  assert.equal(meta(html, 'og:site_name'), 'Mi Vitrina'); assert.match(meta(html, 'og:image'), /\/tienda-foto\/tf-/);
  assert.ok(!/product:price/.test(html));

  // encender precios + Mercado Pago, agotado
  s.precios.mostrar = true; s.apps.mercadoPago = { activo: true };
  assert.equal((await api('/sitio', { method: 'PATCH', body: s })).status, 200);
  await api('/productos/' + p.id, { method: 'PATCH', body: { existencia: 0 } });
  const cfg2 = cfgDe(await (await fetch(m + '/tienda/mi-vitrina')).text());
  const pp2 = cfg2.productos.find((x) => x.id === p.id);
  assert.equal(pp2.precio, 589); assert.equal(pp2.precioAntes, 745); assert.equal(pp2.agotado, true); assert.equal(pp2.pagoLiga, 'https://mpago.la/abc');
  const og = await (await fetch(m + '/tienda/mi-vitrina/p/' + p.id)).text();
  assert.equal(cfgDe(og).producto, p.id); assert.equal(meta(og, 'og:type'), 'product');
  assert.equal(meta(og, 'product:price:amount'), '589'); assert.equal(meta(og, 'product:availability'), 'out of stock');
  assert.ok(!og.includes('<img src=x onerror'), 'el nombre va escapado en OG');
  // Stripe apagado: una liga de Stripe no sale aunque Mercado Pago esté encendido
  await api('/productos/' + p.id, { method: 'PATCH', body: { pagoLiga: 'https://buy.stripe.com/test_1' } });
  assert.equal(cfgDe(await (await fetch(m + '/tienda/mi-vitrina')).text()).productos[0].pagoLiga, undefined);

  // deshacer: regresa el sitio anterior (precios ocultos)
  const des = await (await api('/sitio', { method: 'PATCH', body: { deshacer: true } })).json();
  assert.equal(des.sitio.precios.mostrar, false);
  assert.equal((await api('/sitio', { method: 'PATCH', body: { deshacer: true, precios: {} } })).status, 400, 'deshacer no se mezcla');

  // cambiar de plantilla al publicar: se sirve la otra
  const otro = (await (await api('/todo')).json()).sitio;
  otro.tema = 'mayorista'; otro.diseno.secciones = [{ k: 'pedido', visible: true }];
  assert.equal((await api('/sitio', { method: 'PATCH', body: otro })).status, 200);
  assert.match(await (await fetch(m + '/tienda/mi-vitrina')).text(), /Mayorista — todo sale de la tienda/);
  // vista previa: cualquier plantilla nueva, sin apps, sin indexar
  const prev = await fetch(m + '/tienda/mi-vitrina?vista=previa&tema=producto-estrella');
  const prevHtml = await prev.text();
  assert.match(prevHtml, /Producto estrella — todo sale/); assert.equal(cfgDe(prevHtml).previa, true);
  assert.equal(prev.headers.get('x-robots-tag'), 'noindex'); assert.ok(!/gtag\('config'/.test(prevHtml) && !/googletagmanager\.com\/gtag/.test(prevHtml), 'la vista previa no mide');
  assert.match(await (await fetch(m + '/tienda/mi-vitrina?vista=previa&tema=../../server')).text(), /Mayorista — todo sale/, 'tema raro: el publicado');
  // panel del dueño
  const adm = await fetch(m + '/tienda/mi-vitrina/admin');
  const admHtml = await adm.text();
  assert.match(admHtml, /Editar todo/); assert.ok(!admHtml.includes(pin), 'el panel no trae el PIN');
  assert.equal(meta(admHtml, 'og:title'), null);

  // app instalable: manifest, sw e ícono con los datos de la tienda
  const man = await (await fetch(m + '/tienda/mi-vitrina/manifest.webmanifest')).json();
  assert.equal(man.short_name, 'Mi Vitrina'); assert.equal(man.start_url, '/tienda/mi-vitrina/'); assert.equal(man.scope, '/tienda/mi-vitrina/');
  const sw = await fetch(m + '/tienda/mi-vitrina/sw.js');
  assert.equal(sw.status, 200); assert.match(sw.headers.get('content-type'), /javascript/);
  const swTxt = await sw.text(); assert.match(swTxt, /const RAIZ = "\/tienda\/mi-vitrina"/); assert.ok(!swTxt.includes('__VERSION__'));
  const ico = await fetch(m + '/tienda/mi-vitrina/icono.svg');
  assert.match(ico.headers.get('content-type'), /svg/); assert.ok(!(await ico.text()).includes('<script'));
  for (const r of ['/tienda/vtl/manifest.webmanifest', '/tienda/vtl/sw.js', '/tienda/vtl/icono.svg']) assert.equal((await fetch(m + r)).status, 404, 'La Caja sigue sin esas rutas: ' + r);

  // estadísticas en la tienda nueva
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';
  assert.equal((await fetch(m + '/api/tienda/mi-vitrina/evento', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA, 'x-forwarded-for': '203.0.113.150' }, body: JSON.stringify({ tipo: 'producto', productoId: p.id }) })).status, 204);
  const est = await (await api('/estadisticas')).json();
  assert.equal(est.dias7.productos, 1);

  // dominio propio con plantilla nueva
  assert.equal((await panel('/api/tiendas/mi-vitrina', 'PATCH', { dominio: 'vitrina-prueba.mx' })).status, 200);
  const enDom = (ruta) => sinHost(m, ruta, { host: 'vitrina-prueba.mx', 'x-forwarded-proto': 'https' });
  const d1 = await enDom('/');
  assert.equal(d1.status, 200); assert.equal(cfgDe(d1.body).raiz, ''); assert.ok(!d1.body.includes('noindex'), 'en su dominio sí se indexa');
  assert.equal(JSON.parse((await enDom('/manifest.webmanifest')).body).start_url, '/');
  assert.equal((await enDom('/sw.js')).status, 200);
  assert.equal((await enDom(conFoto.fotos[0].src)).status, 200, 'sus fotos extra en su dominio');
  assert.equal((await enDom('/tienda-foto/' + prodVtl.foto.split('/').pop())).status, 404, 'las fotos de VTL no salen en este dominio');
  assert.equal((await enDom('/p/' + p.id)).status, 200);

  // borrar producto: limpia portada y sus fotos
  const borrado = await api('/productos/' + p.id, { method: 'DELETE' });
  assert.equal(borrado.status, 200);
  assert.equal((await (await api('/todo')).json()).sitio.portada.productoId, null);
  assert.equal((await fetch(m + cambiada.fotos[0].src)).status, 404);

  // cambiar de plantilla desde el panel; volver a La Caja solo con categorías de VTL
  assert.equal((await panel('/api/tiendas/mi-vitrina', 'PATCH', { tema: 'nada' })).status, 400);
  assert.equal((await panel('/api/tiendas/mi-vitrina', 'PATCH', { tema: 'producto-estrella' })).status, 200);
  assert.match(await (await fetch(m + '/tienda/mi-vitrina')).text(), /Producto estrella — todo sale/);

  // VTL: la misma página de siempre (byte por byte salvo nada: mismo diseño, mismos datos)
  assert.equal(await (await fetch(m + '/tienda/vtl')).text(), vtlAntes, 'VTL no cambió');
  assert.deepEqual(Object.keys(await (await fetch(m + '/api/tienda/vtl')).json()).sort(), ['diseno', 'productos', 'tienda']);
});

// ---------- Fase B: cobro con tarjeta del carrito (Mercado Pago / Stripe) y pedidos ----------
// Los proveedores se imitan con un servidor falso en esta máquina (TIENDAS_MP_API / TIENDAS_STRIPE_API): nunca hay red real.
const cobroJS = require('./tiendas/cobro');
function proveedorFalso() {
  const st = { tokens: { mp: new Set(), stripe: new Set() }, pagos: {}, sesiones: {}, preferencias: [], sesionesCreadas: [], llamadas: [] };
  const srv = http.createServer((req, res) => {
    const trozos = []; req.on('data', (c) => trozos.push(c));
    req.on('end', () => {
      const cuerpo = Buffer.concat(trozos).toString('utf8'), u = new URL(req.url, 'http://x');
      const tok = String(req.headers.authorization || '').replace(/^Bearer /, '');
      st.llamadas.push({ metodo: req.method, ruta: u.pathname, tok, headers: req.headers });
      const json = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      const esStripe = u.pathname.startsWith('/v1/') && !u.pathname.startsWith('/v1/payments');
      if (!(esStripe ? st.tokens.stripe : st.tokens.mp).has(tok)) return json(401, { message: 'invalid access token' });
      if (u.pathname === '/users/me') return json(200, { id: 1, nickname: 'TIENDAPRUEBA', site_id: 'MLM' });
      if (u.pathname === '/checkout/preferences' && req.method === 'POST') {
        const b = JSON.parse(cuerpo); const id = 'pref-' + st.preferencias.length;
        st.preferencias.push({ b, headers: req.headers, tok });
        return json(201, { id, init_point: 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=' + id, sandbox_init_point: 'https://sandbox.mercadopago.com.mx/checkout/v1/redirect?pref_id=' + id });
      }
      if (u.pathname === '/v1/payments/search') return json(200, { results: Object.values(st.pagos).filter((p) => p.tok === tok && p.external_reference === u.searchParams.get('external_reference')).map(({ tok: _t, ...p }) => p) });
      const mp = /^\/v1\/payments\/(\d+)$/.exec(u.pathname);
      if (mp) { const p = st.pagos[mp[1]]; if (!p || p.tok !== tok) return json(404, { message: 'not found' }); const { tok: _t, ...x } = p; return json(200, x); }
      if (u.pathname === '/v1/balance') return json(200, { object: 'balance', livemode: false });
      if (u.pathname === '/v1/checkout/sessions' && req.method === 'POST') {
        const f = new URLSearchParams(cuerpo); const id = 'cs_test_' + crypto.randomBytes(10).toString('hex');
        let total = 0; for (let i = 0; f.has(`line_items[${i}][quantity]`); i++) total += +f.get(`line_items[${i}][quantity]`) * +f.get(`line_items[${i}][price_data][unit_amount]`);
        const s = { id, object: 'checkout.session', status: 'open', payment_status: 'unpaid', currency: 'mxn', amount_total: total, metadata: { pedido: f.get('metadata[pedido]'), tienda: f.get('metadata[tienda]') }, payment_intent: 'pi_' + id.slice(8), url: 'https://checkout.stripe.com/c/pay/' + id, tok };
        st.sesiones[id] = s; st.sesionesCreadas.push({ f, headers: req.headers });
        const { tok: _t, ...x } = s; return json(200, x);
      }
      const ms = /^\/v1\/checkout\/sessions\/(cs_\w+)$/.exec(u.pathname);
      if (ms) { const s = st.sesiones[ms[1]]; if (!s || s.tok !== tok) return json(404, { error: { message: 'No such checkout.session' } }); const { tok: _t, ...x } = s; return json(200, x); }
      json(404, { message: 'ruta falsa desconocida' });
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => { procesos.push({ kill: () => srv.close() }); ok({ st, url: 'http://127.0.0.1:' + srv.address().port }); }));
}

test('cobro: claves cifradas (AES-256-GCM, atadas a su tienda) y sin TIENDAS_SECRETO no hay cifrado', () => {
  const antes = process.env.TIENDAS_SECRETO;
  try {
    delete process.env.TIENDAS_SECRETO;
    assert.equal(cobroJS.secretoListo(), false);
    assert.throws(() => cobroJS.cifrar('x', 'a'));
    process.env.TIENDAS_SECRETO = 'corto';
    assert.equal(cobroJS.secretoListo(), false, 'menos de 32 letras no sirve');
    process.env.TIENDAS_SECRETO = crypto.randomBytes(36).toString('base64');
    const c = cobroJS.cifrar('APP_USR-123456789-secreta-0000-1234', 'tienda-a:mercadopago:clave');
    assert.ok(!JSON.stringify(c).includes('secreta'));
    assert.equal(cobroJS.descifrar(c, 'tienda-a:mercadopago:clave'), 'APP_USR-123456789-secreta-0000-1234');
    assert.equal(cobroJS.descifrar(c, 'tienda-b:mercadopago:clave'), null, 'copiada a otra tienda no se lee');
    assert.equal(cobroJS.descifrar({ ...c, tag: Buffer.alloc(16).toString('base64') }, 'tienda-a:mercadopago:clave'), null, 'alterada no se lee');
    process.env.TIENDAS_SECRETO = crypto.randomBytes(36).toString('base64');
    assert.equal(cobroJS.descifrar(c, 'tienda-a:mercadopago:clave'), null, 'con otro TIENDAS_SECRETO no se lee');
  } finally { if (antes === undefined) delete process.env.TIENDAS_SECRETO; else process.env.TIENDAS_SECRETO = antes; }
});

test('cobro: el total sale de lo guardado (precio, variantes, existencia, cajas y mínimos), nunca del navegador', () => {
  const t = { categorias: [{ id: 'relojes', nombre: 'Relojes', minimoCajas: 3 }, { id: 'audio', nombre: 'Audio', minimoCajas: 0 }], productos: [
    { id: 'a1', nombre: 'Reloj', cat: 'relojes', precio: 500, precioAntes: 600, variantes: [{ nombre: 'Negro' }, { nombre: 'Azul' }], existencia: 5, piezasCaja: 10 },
    { id: 'b2', nombre: 'Bocina', cat: 'audio', precio: 120.5 },
    { id: 'c3', nombre: 'Agotado', cat: 'audio', precio: 99, existencia: 0 },
    { id: 'd4', nombre: 'Sin precio', cat: 'audio' },
    { id: 'e5', nombre: 'Oculto', cat: 'audio', precio: 10, activo: false },
    { id: 'f6', nombre: 'Mínimo', cat: 'audio', precio: 10, minimo: 4, piezasCaja: 2 }] };
  const vt = { tema: 'vitrina-tech', precios: { mostrar: true }, venta: {} }, may = { tema: 'mayorista', precios: { mostrar: true }, venta: { exigirMinimos: true } };
  const r = cobroJS.armarPedido(t, vt, [{ id: 'a1', cantidad: 2, variante: 'Azul' }, { id: 'b2', cantidad: 1 }, { id: 'a1', cantidad: 1, variante: 'Azul' }]);
  assert.equal(r.totalCent, 3 * 50000 + 12050, 'precio de oferta (no el de antes), líneas iguales se juntan');
  assert.deepEqual(r.items.map((i) => [i.id, i.variante, i.cantidad, i.precioCent]), [['a1', 'Azul', 3, 50000], ['b2', '', 1, 12050]]);
  assert.equal(cobroJS.armarPedido(t, vt, [{ id: 'a1', cantidad: 1 }]).items[0].variante, 'Negro', 'sin opción: la primera');
  for (const [items, cod] of [[[{ id: 'a1', cantidad: 1, precio: 1 }], 400], [[{ id: 'a1', cantidad: 0 }], 400], [[{ id: 'a1', cantidad: 1.5 }], 400], [[{ id: 'a1', cantidad: 1, variante: 'Rojo' }], 409],
    [[{ id: 'c3', cantidad: 1 }], 409], [[{ id: 'd4', cantidad: 1 }], 400], [[{ id: 'e5', cantidad: 1 }], 409], [[{ id: 'zz', cantidad: 1 }], 409], [[{ id: 'a1', cantidad: 6 }], 409],
    [[{ id: 'a1', cantidad: 3, variante: 'Negro' }, { id: 'a1', cantidad: 3, variante: 'Azul' }], 409], [[], 400], ['x', 400], [Array(51).fill({ id: 'b2', cantidad: 1 }), 400]])
    assert.equal(cobroJS.armarPedido(t, vt, items).codigo, cod, JSON.stringify(items).slice(0, 80));
  assert.match(cobroJS.armarPedido(t, vt, [{ id: 'a1', cantidad: 6 }]).error, /suficientes/); assert.ok(!/5/.test(cobroJS.armarPedido(t, vt, [{ id: 'a1', cantidad: 6 }]).error), 'nunca dice cuántos quedan');
  assert.equal(cobroJS.armarPedido(t, { ...vt, precios: { mostrar: false } }, [{ id: 'b2', cantidad: 1 }]).codigo, 400, 'precios ocultos: sin cobro');
  // mayorista: el precio es por pieza y se vende por caja; mínimos por categoría y por producto
  assert.match(cobroJS.armarPedido(t, may, [{ id: 'a1', cantidad: 2 }]).error, /1 caja de Relojes/);
  const m3 = cobroJS.armarPedido(t, may, [{ id: 'a1', cantidad: 3 }]);
  assert.equal(m3.totalCent, 3 * 10 * 50000); assert.equal(m3.items[0].unidad, 'caja'); assert.equal(m3.items[0].piezas, 10);
  assert.match(cobroJS.armarPedido(t, may, [{ id: 'f6', cantidad: 2 }]).error, /desde 4 cajas/);
  assert.equal(cobroJS.armarPedido(t, { ...may, venta: { exigirMinimos: false } }, [{ id: 'f6', cantidad: 2 }]).totalCent, 2 * 2 * 1000, 'sin exigir mínimos');
  // datos del cliente
  const c = (x) => cobroJS.validarCliente(x);
  assert.deepEqual(c({ nombre: ' Ana  López ', telefono: '55 1234 5678', entrega: 'recoger', direccion: 'no se guarda' }).cliente, { nombre: 'Ana López', telefono: '5512345678', entrega: 'recoger', direccion: '', nota: '' });
  for (const malo of [{ nombre: 'A', telefono: '5512345678', entrega: 'recoger' }, { nombre: 'Ana', telefono: '123', entrega: 'recoger' }, { nombre: 'Ana', telefono: '5512345678', entrega: 'envio' },
    { nombre: 'Ana', telefono: '5512345678', entrega: 'dron' }, { nombre: 'Ana', telefono: '5512345678', entrega: 'recoger', extra: 1 }, { nombre: 'Ana', telefono: '5512345678', entrega: 'recoger', nota: 'x'.repeat(301) }, null])
    assert.ok(c(malo).error, JSON.stringify(malo));
});

test('cobro: carrito con Mercado Pago y Stripe, avisos verificados con el proveedor, pedidos del dueño y VTL intacta', async () => {
  const falso = await proveedorFalso();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cobro-'));
  dirs.push(dir);
  const SECRETO = crypto.randomBytes(36).toString('base64');
  const m = await arrancar(4810, { PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data.json'), TIENDAS_SECRETO: SECRETO, TIENDAS_MP_API: falso.url, TIENDAS_STRIPE_API: falso.url, PUBLIC_BASE_URL: 'https://tienda.prueba' });
  const panel = (ruta, method = 'GET', body) => fetch(m + ruta, { method, headers: { ...auth(CLAVE), 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const vtlAntes = await (await fetch(m + '/tienda/vtl')).text();
  let nIp = 0; const ipNueva = () => '203.0.113.' + (1 + (nIp++ % 250));
  const tienda = async (slug) => {
    const t = await (await panel('/api/tiendas', 'POST', { slug, nombre: 'Tienda ' + slug, tema: 'vitrina-tech', whatsapp: '5512345678' })).json();
    const ip = '198.51.100.' + (30 + Math.floor(Math.random() * 200));
    const api = (ruta, { method = 'GET', body, ct, p = t.pin } = {}) => fetch(m + '/api/tienda/' + slug + ruta, { method, body: body && !Buffer.isBuffer(body) && typeof body !== 'string' ? JSON.stringify(body) : body,
      headers: { ...(p ? { 'x-tienda-pin': p } : {}), 'x-forwarded-for': ip, 'content-type': ct || 'application/json' } });
    await api('/categorias', { method: 'PUT', body: { categorias: [{ id: 'relojes', nombre: 'Relojes' }] } });
    const prod = async (nombre, datos) => { const p = await (await api('/productos?nombre=' + encodeURIComponent(nombre) + '&cat=relojes', { method: 'POST', body: JPG_MIN, ct: 'image/jpeg' })).json(); assert.equal((await api('/productos/' + p.id, { method: 'PATCH', body: datos })).status, 200); return p.id; };
    const publicar = async (cambia) => { const s = (await (await api('/todo')).json()).sitio; cambia(s); const r = await api('/sitio', { method: 'PATCH', body: s }); assert.equal(r.status, 200); };
    return { ...t, api, prod, publicar };
  };
  const pedir = (slug, body, ip = ipNueva()) => fetch(m + '/api/tienda/' + slug + '/pedido', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const aviso = (slug, prov, body, q = '') => fetch(m + '/api/tienda/' + slug + '/webhook/' + prov + q, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const estadoDe = (slug, id, k, extra = '') => fetch(m + `/api/tienda/${slug}/pedido/${id}?k=${encodeURIComponent(k)}${extra}`, { headers: { 'x-forwarded-for': ipNueva() } });
  const kDe = (url) => new URL(url).searchParams.get('k');
  const cliente = { nombre: 'Ana López', telefono: '55 8765 4321', entrega: 'envio', direccion: 'Av. Siempre Viva 742, CDMX', nota: 'Tocar fuerte' };

  const A = await tienda('mi-cobro');
  const reloj = await A.prod('Reloj R8', { precio: 500, precioAntes: 600, variantes: [{ nombre: 'Negro' }, { nombre: 'Azul' }], existencia: 5 });
  const bocina = await A.prod('Bocina', { precio: 120 });
  const agotado = await A.prod('Agotado', { precio: 99, existencia: 0 });
  const barato = await A.prod('Llavero', { precio: 5 });
  const MP = 'TEST-1234567890123456-112233-abcdef0123456789abcdef0123456789-424242', ST = 'sk_test_51AbCdEfGhIjKlMnOpQrStUvWxYz0123456789zzzz9876';
  falso.st.tokens.mp.add(MP); falso.st.tokens.stripe.add(ST);

  // configuración del dueño: con PIN, formato revisado, se guarda cifrada y nunca vuelve completa
  assert.equal((await A.api('/cobro', { p: null })).status, 401);
  assert.equal((await A.api('/pedidos', { p: null })).status, 401);
  const c0 = await (await A.api('/cobro')).json();
  assert.equal(c0.listo, true); assert.equal(c0.preciosVisibles, false); assert.equal(c0.mercadopago.guardada, false);
  assert.equal(c0.avisos.stripe, 'https://tienda.prueba/api/tienda/mi-cobro/webhook/stripe');
  assert.equal((await A.api('/cobro/mercadopago', { method: 'PUT', body: { clave: 'sk_test_noesdemp' } })).status, 400);
  assert.equal((await A.api('/cobro/stripe', { method: 'PUT', body: { clave: 'pk_test_publica123456' } })).status, 400, 'la clave pública no sirve');
  assert.equal((await A.api('/cobro/paypal', { method: 'PUT', body: { clave: 'x' } })).status, 404);
  assert.equal((await A.api('/cobro/mercadopago', { method: 'PUT', body: { clave: MP, raro: 1 } })).status, 400);
  const c1 = await (await A.api('/cobro/mercadopago', { method: 'PUT', body: { clave: MP } })).json();
  assert.deepEqual([c1.mercadopago.guardada, c1.mercadopago.termina, c1.mercadopago.prueba, c1.mercadopago.mostrar], [true, '4242', true, true]);
  assert.deepEqual(await (await A.api('/cobro/mercadopago/probar', { method: 'POST' })).json(), { ok: true, mensaje: 'Conectado a Mercado Pago · TIENDAPRUEBA', prueba: true });
  assert.equal(falso.st.llamadas.at(-1).tok, MP, 'la prueba usa la clave guardada');
  // precios ocultos: no sale ningún pago con tarjeta
  let cfg = cfgDe(await (await fetch(m + '/tienda/mi-cobro')).text());
  assert.deepEqual(cfg.cobro.metodos, []);
  const pr0 = await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente, metodo: 'mercadopago' });
  assert.equal(pr0.status, 400); assert.match((await pr0.json()).error, /no muestra precios/);
  await A.publicar((s) => { s.precios.mostrar = true; });
  cfg = cfgDe(await (await fetch(m + '/tienda/mi-cobro')).text());
  assert.deepEqual(cfg.cobro.metodos, [{ id: 'mercadopago', prueba: true }]);

  // la clave nunca sale: ni en las API, ni en la página, ni en el panel; en el archivo de datos va cifrada
  const vistas = [await (await A.api('/cobro')).text(), await (await A.api('/todo')).text(), await (await fetch(m + '/tienda/mi-cobro')).text(), await (await fetch(m + '/tienda/mi-cobro/admin')).text(),
    await (await fetch(m + '/api/tienda/mi-cobro')).text(), await (await panel('/api/tiendas')).text(), await (await A.api('/pedidos')).text()];
  const datos = fs.readFileSync(path.join(dir, 'data.json'), 'utf8');
  const cifrada = JSON.parse(datos).tiendas.find((t) => t.slug === 'mi-cobro').cobro.mercadopago;
  for (const v of vistas) { assert.ok(!v.includes(MP) && !v.includes(MP.slice(5, 30)), 'sin la clave'); assert.ok(!v.includes(cifrada.c) && !v.includes(cifrada.tag), 'ni cifrada'); }
  assert.ok(!datos.includes(MP) && !datos.includes(MP.slice(5, 30)), 'en el archivo no va en claro'); assert.ok(cifrada.c && cifrada.iv && cifrada.tag);

  // crear pedido: el navegador no pone precios; todo se revisa con lo guardado
  for (const [items, cod] of [[[{ id: reloj, cantidad: 1, precio: 1 }], 400], [[{ id: agotado, cantidad: 1 }], 409], [[{ id: reloj, cantidad: 6 }], 409], [[{ id: reloj, cantidad: 1, variante: 'Morado' }], 409]]) {
    const r = await pedir('mi-cobro', { items, cliente, metodo: 'mercadopago' }); assert.equal(r.status, cod, JSON.stringify(items));
  }
  assert.equal((await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente, metodo: 'stripe' })).status, 400, 'Stripe sin clave: no está activo');
  assert.equal((await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente: { ...cliente, telefono: '12' }, metodo: 'mercadopago' })).status, 400);
  assert.equal((await pedir('mi-cobro', '{roto')).status, 400);
  const ipLimite = '192.0.2.77';
  for (let i = 0; i < 8; i++) await pedir('mi-cobro', { items: [], cliente, metodo: 'mercadopago' }, ipLimite);
  assert.equal((await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente, metodo: 'mercadopago' }, ipLimite)).status, 429, 'límite por IP');
  const r1 = await pedir('mi-cobro', { items: [{ id: reloj, cantidad: 2, variante: 'Azul' }, { id: bocina, cantidad: 1 }], cliente, metodo: 'mercadopago' });
  assert.equal(r1.status, 201);
  const p1 = await r1.json();
  assert.match(p1.id, cobroJS.RE_PEDIDO); assert.equal(p1.total, 1120);
  assert.match(p1.url, /^https:\/\/sandbox\.mercadopago\.com\.mx\//, 'clave de prueba: la liga de prueba');
  const pref = falso.st.preferencias.at(-1);
  assert.deepEqual(pref.b.items.map((i) => [i.unit_price, i.quantity, i.currency_id]), [[500, 2, 'MXN'], [120, 1, 'MXN']]);
  assert.match(pref.b.items[0].title, /Reloj R8 · Azul/);
  assert.equal(pref.b.external_reference, p1.id); assert.equal(pref.b.auto_return, 'approved'); assert.equal(pref.tok, MP);
  assert.equal(pref.b.notification_url, 'https://tienda.prueba/api/tienda/mi-cobro/webhook/mercadopago');
  assert.ok(pref.b.back_urls.success.startsWith(`https://tienda.prueba/tienda/mi-cobro/pedido/${p1.id}?k=`));
  assert.match(pref.b.expiration_date_to, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}-06:00$/);
  assert.ok(pref.headers['x-idempotency-key']);
  assert.ok(!JSON.stringify(pref.b).includes('5587654321'), 'el teléfono del cliente no va al proveedor');
  const k1 = kDe(pref.b.back_urls.success);
  assert.ok(k1.length >= 22);

  // página de regreso y estado: solo con la liga secreta; sin datos de entrega
  assert.equal((await fetch(m + '/tienda/mi-cobro/pedido/' + p1.id)).status, 404);
  assert.equal((await fetch(m + '/tienda/mi-cobro/pedido/' + p1.id + '?k=' + 'A'.repeat(24))).status, 404);
  const pag = await fetch(m + '/tienda/mi-cobro/pedido/' + p1.id + '?k=' + k1);
  const pagHtml = await pag.text();
  assert.equal(pag.status, 200); assert.equal(pag.headers.get('referrer-policy'), 'no-referrer'); assert.match(pag.headers.get('cache-control'), /no-store/);
  const nonce = /'nonce-([^']+)'/.exec(pag.headers.get('content-security-policy'))[1];
  assert.ok([...pagHtml.matchAll(/<script(?![^>]*type="application\/json")([^>]*)>/g)].every((x) => x[1].includes(`nonce="${nonce}"`)));
  assert.ok(!pagHtml.includes('Siempre Viva') && !pagHtml.includes('5587654321') && !pagHtml.includes(k1), 'la página no trae datos del cliente');
  assert.equal((await estadoDe('mi-cobro', p1.id, 'B'.repeat(24))).status, 404);
  let e1 = await (await estadoDe('mi-cobro', p1.id, k1)).json();
  assert.equal(e1.estado, 'pendiente'); assert.equal(e1.total, 1120); assert.ok(!JSON.stringify(e1).includes('Siempre Viva') && !JSON.stringify(e1).includes('5587654321'));

  // avisos de Mercado Pago: solo cuenta lo que confirma la API (aprobado, MXN, su pedido y el total exacto)
  const pago = (id, x) => { falso.st.pagos[id] = { id: +id, status: 'approved', currency_id: 'MXN', external_reference: p1.id, transaction_amount: 1120, tok: MP, ...x }; };
  pago('9001', { status: 'in_process' }); pago('9002', { transaction_amount: 1 }); pago('9003', { currency_id: 'USD' }); pago('9006', { external_reference: 'P-ZZZZZ' });
  for (const id of ['9001', '9002', '9003', '9006', '9999']) assert.equal((await aviso('mi-cobro', 'mercadopago', { type: 'payment', data: { id } })).status, 200);
  assert.equal((await aviso('mi-cobro', 'mercadopago', { type: 'payment', data: { id: '9004' }, status: 'approved', transaction_amount: 1120 })).status, 200, 'lo que dice el aviso no cuenta');
  e1 = await (await estadoDe('mi-cobro', p1.id, k1)).json();
  assert.equal(e1.estado, 'pendiente'); assert.equal(e1.pagoEstado, 'en_proceso');
  assert.equal((await aviso('no-existe', 'mercadopago', { type: 'payment', data: { id: '1' } })).status, 404);
  assert.equal((await aviso('mi-cobro', 'paypal', {})).status, 404);
  assert.equal((await aviso('mi-cobro', 'mercadopago', '{roto')).status, 400);
  assert.equal((await aviso('mi-cobro', 'mercadopago', { type: 'merchant_order', data: { id: '5' } })).status, 200);
  const precioReloj = async () => (await (await A.api('/todo')).json()).productos.find((p) => p.id === reloj).existencia;
  assert.equal(await precioReloj(), 5);
  pago('9004');
  assert.equal((await aviso('mi-cobro', 'mercadopago', {}, '?id=9004&topic=payment')).status, 200);
  e1 = await (await estadoDe('mi-cobro', p1.id, k1)).json();
  assert.equal(e1.estado, 'pagado'); assert.ok(e1.fechaPago);
  assert.equal(await precioReloj(), 3, 'la existencia baja al pagar');
  pago('9005');
  for (const id of ['9004', '9004', '9005']) await aviso('mi-cobro', 'mercadopago', { type: 'payment', data: { id } });
  assert.equal(await precioReloj(), 3, 'repetir el aviso no vuelve a bajar la existencia');

  // otra tienda: no ve ni marca pedidos ajenos
  const B = await tienda('otra-cobro');
  await B.prod('Taza', { precio: 80 });
  const MP2 = 'APP_USR-9999999999999999-112233-ffffffffffffffffffffffffffffffff-777777';
  falso.st.tokens.mp.add(MP2);
  await B.api('/cobro/mercadopago', { method: 'PUT', body: { clave: MP2 } });
  await B.publicar((s) => { s.precios.mostrar = true; });
  assert.equal((await estadoDe('otra-cobro', p1.id, k1)).status, 404, 'el pedido de otra tienda no existe aquí');
  const r2 = await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 2 }], cliente, metodo: 'mercadopago' });
  const p2 = await r2.json(), k2 = kDe(falso.st.preferencias.at(-1).b.back_urls.success);
  falso.st.pagos['9100'] = { id: 9100, status: 'approved', currency_id: 'MXN', external_reference: p2.id, transaction_amount: 240, tok: MP2 };
  assert.equal((await aviso('otra-cobro', 'mercadopago', { type: 'payment', data: { id: '9100' } })).status, 200);
  assert.equal((await aviso('mi-cobro', 'mercadopago', { type: 'payment', data: { id: '9100' } })).status, 200, 'el pago es de otra cuenta: con la clave de esta tienda no existe');
  assert.equal((await (await estadoDe('mi-cobro', p2.id, k2)).json()).estado, 'pendiente');
  // la página de regreso revisa sola aunque nunca llegue el aviso
  falso.st.pagos['9101'] = { id: 9101, status: 'approved', currency_id: 'MXN', external_reference: p2.id, transaction_amount: 240, tok: MP };
  assert.equal((await (await estadoDe('mi-cobro', p2.id, k2, '&pago=9101')).json()).estado, 'pagado');

  // Stripe: sesión en centavos, aviso verificado, mínimo de $10
  assert.equal((await A.api('/cobro/stripe', { method: 'PUT', body: { clave: ST, mostrar: false } })).status, 200);
  assert.deepEqual(cfgDe(await (await fetch(m + '/tienda/mi-cobro')).text()).cobro.metodos.map((x) => x.id), ['mercadopago'], 'apagado: no se muestra');
  const c2 = await (await A.api('/cobro/stripe', { method: 'PUT', body: { mostrar: true } })).json();
  assert.deepEqual(c2.publicos, ['mercadopago', 'stripe']); assert.equal(c2.stripe.termina, '9876');
  assert.equal((await A.api('/cobro/stripe/probar', { method: 'POST' })).status, 200);
  assert.equal((await pedir('mi-cobro', { items: [{ id: barato, cantidad: 1 }], cliente, metodo: 'stripe' })).status, 400, 'Stripe desde $10');
  const r3 = await pedir('mi-cobro', { items: [{ id: reloj, cantidad: 1, variante: 'Negro' }], cliente: { ...cliente, entrega: 'recoger' }, metodo: 'stripe' });
  assert.equal(r3.status, 201);
  const p3 = await r3.json(), ses = falso.st.sesionesCreadas.at(-1);
  assert.match(p3.url, /^https:\/\/checkout\.stripe\.com\//);
  assert.equal(ses.f.get('line_items[0][price_data][unit_amount]'), '50000'); assert.equal(ses.f.get('line_items[0][price_data][currency]'), 'mxn');
  assert.equal(ses.f.get('metadata[pedido]'), p3.id); assert.equal(ses.f.get('mode'), 'payment'); assert.ok(ses.headers['idempotency-key']);
  assert.ok(ses.f.get('success_url').includes('{CHECKOUT_SESSION_ID}')); assert.ok(ses.f.get('success_url').startsWith(`https://tienda.prueba/tienda/mi-cobro/pedido/${p3.id}?k=`));
  const k3 = kDe(ses.f.get('success_url').replace('{CHECKOUT_SESSION_ID}', 'x'));
  const sesion = Object.values(falso.st.sesiones).find((s) => s.metadata.pedido === p3.id);
  const avisoSt = (id, type = 'checkout.session.completed') => aviso('mi-cobro', 'stripe', { type, data: { object: { id, payment_status: 'paid', amount_total: 50000 } } });
  assert.equal((await avisoSt('cs_test_' + 'f'.repeat(20))).status, 200);
  await avisoSt(sesion.id);
  assert.equal((await (await estadoDe('mi-cobro', p3.id, k3)).json()).estado, 'pendiente', 'sin pagar en Stripe no cuenta lo que diga el aviso');
  Object.assign(sesion, { payment_status: 'paid', status: 'complete', amount_total: 100 });
  await avisoSt(sesion.id);
  assert.equal((await (await estadoDe('mi-cobro', p3.id, k3)).json()).estado, 'pendiente', 'total distinto: no cuenta');
  sesion.amount_total = 50000;
  await avisoSt(sesion.id, 'payment_intent.created');
  assert.equal((await (await A.api('/pedidos')).json()).pedidos.find((o) => o.id === p3.id).estado, 'pendiente', 'otro tipo de aviso: se ignora');
  await avisoSt(sesion.id); await avisoSt(sesion.id, 'checkout.session.async_payment_succeeded');
  assert.equal((await (await estadoDe('mi-cobro', p3.id, k3)).json()).estado, 'pagado');
  assert.equal(await precioReloj(), 2, 'Stripe: la existencia baja una sola vez');

  // pedidos del dueño: los más nuevos primero, con datos de entrega (solo con PIN), solo avanzan
  const lp = await (await A.api('/pedidos')).json();
  assert.deepEqual(lp.pedidos.slice(0, 3).map((o) => o.id), [p3.id, p2.id, p1.id]);
  assert.equal(lp.nuevos, 3); assert.equal(lp.cuenta.pagado, 3);
  const d1 = lp.pedidos.find((o) => o.id === p1.id);
  assert.equal(d1.cliente.telefono, '5587654321'); assert.equal(d1.cliente.direccion, 'Av. Siempre Viva 742, CDMX'); assert.equal(d1.pago.id, '9004'); assert.equal(d1.metodo, 'mercadopago');
  assert.ok(!JSON.stringify(lp).includes(k1) && !JSON.stringify(lp).includes('"k"'), 'ni el dueño ve la liga secreta');
  assert.equal((await A.api('/todo').then((r) => r.json())).pedidosNuevos, 3);
  const cambia = (id, body) => A.api('/pedidos/' + id, { method: 'PATCH', body });
  assert.equal((await cambia(p1.id, { estado: 'pendiente' })).status, 400);
  assert.equal((await cambia(p1.id, { estado: 'cancelado' })).status, 400, 'un pedido pagado no se cancela aquí');
  assert.equal((await cambia(p1.id, { estado: 'enviado' })).status, 200);
  assert.equal((await cambia(p1.id, { estado: 'pagado' })).status, 400, 'no se regresa');
  assert.equal((await (await cambia(p1.id, { estado: 'entregado' })).json()).pedido.historial.map((h) => h.estado).join(), 'pendiente,pagado,enviado,entregado');
  assert.equal((await (await cambia(p2.id, { visto: true })).json()).nuevos, 1);
  const r4 = await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente, metodo: 'mercadopago' });
  const p4 = await r4.json();
  assert.equal((await cambia(p4.id, { estado: 'pagado' })).status, 400, 'pagado solo lo marca el banco');
  assert.equal((await cambia(p4.id, { estado: 'cancelado' })).status, 200);
  assert.equal((await A.api('/pedidos/P-ZZZZZ', { method: 'PATCH', body: { estado: 'enviado' } })).status, 404);
  assert.equal((await A.api('/pedidos?estado=cancelado').then((r) => r.json())).pedidos.length, 1);
  assert.equal((await A.api('/pedidos/' + p4.id + '/revisar', { method: 'POST' })).status, 200);

  // precios ocultos otra vez: se apaga el cobro; quitar la clave
  await A.publicar((s) => { s.precios.mostrar = false; });
  assert.deepEqual(cfgDe(await (await fetch(m + '/tienda/mi-cobro')).text()).cobro.metodos, []);
  assert.equal((await pedir('mi-cobro', { items: [{ id: bocina, cantidad: 1 }], cliente, metodo: 'mercadopago' })).status, 400);
  assert.equal((await (await A.api('/cobro/mercadopago', { method: 'DELETE' })).json()).mercadopago.guardada, false);

  // VTL: sin cobro ni pedidos, la misma página
  const pinVtl = (await (await panel('/api/tiendas')).json()).find((t) => t.slug === 'vtl').pin;
  for (const [ruta, method] of [['/pedido', 'POST'], ['/pedido/' + p1.id + '?k=' + k1, 'GET'], ['/webhook/mercadopago', 'POST'], ['/cobro', 'GET'], ['/pedidos', 'GET']])
    assert.equal((await fetch(m + '/api/tienda/vtl' + ruta, { method, headers: { 'x-tienda-pin': pinVtl, 'content-type': 'application/json' }, body: method === 'POST' ? '{}' : undefined })).status, 404, 'VTL ' + ruta);
  assert.equal((await fetch(m + '/tienda/vtl/pedido/' + p1.id + '?k=' + k1)).status, 404);
  assert.equal(await (await fetch(m + '/tienda/vtl')).text(), vtlAntes, 'VTL no cambió');
  assert.deepEqual(Object.keys(await (await fetch(m + '/api/tienda/vtl')).json()).sort(), ['diseno', 'productos', 'tienda']);
  assert.ok(!('cobro' in JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).tiendas.find((t) => t.slug === 'vtl')));

  // sin TIENDAS_SECRETO (o corto): no se guardan claves y el panel lo dice claro; las que había ya no se usan
  fs.copyFileSync(path.join(dir, 'data.json'), path.join(dir, 'data2.json'));
  const m2 = await arrancar(4811, { PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data2.json'), TIENDAS_SECRETO: 'corto', TIENDAS_MP_API: falso.url, TIENDAS_STRIPE_API: falso.url });
  const h2 = { 'x-tienda-pin': A.pin, 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' };
  const g2 = await (await fetch(m2 + '/api/tienda/mi-cobro/cobro', { headers: h2 })).json();
  assert.equal(g2.listo, false); assert.equal(g2.aviso, cobroJS.FALTA_SECRETO); assert.match(g2.aviso, /TIENDAS_SECRETO.*Generate/);
  const s2 = await fetch(m2 + '/api/tienda/mi-cobro/cobro/mercadopago', { method: 'PUT', headers: h2, body: JSON.stringify({ clave: MP }) });
  assert.equal(s2.status, 409); assert.equal((await s2.json()).error, cobroJS.FALTA_SECRETO);
  assert.equal(g2.stripe.guardada, true); assert.equal(g2.stripe.legible, false);
  assert.deepEqual(cfgDe(await (await fetch(m2 + '/tienda/otra-cobro')).text()).cobro.metodos, [], 'sin llave no hay cobro');
});
