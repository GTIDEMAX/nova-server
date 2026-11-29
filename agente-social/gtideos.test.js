// Conexión con el asistente de g-TIDE (G-Tide AI OS), con fetch simulado
const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert');
const gtideos = require('./gtideos');
const revisor = require('./revisor');

const ID = 'mwxoc1vdjj1z9y';
const fetchReal = global.fetch;
let llamadas;
const responde = (fn) => { global.fetch = async (url, opts = {}) => { llamadas.push({ url, opts }); return fn(url, opts); }; };
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const gtide = (extra = {}) => ({ id: ID, nombre: 'g-TIDE MEXICO', revisor: { whatsapp: '229 170 8602' }, ...extra });
const graves = async (texto, empresa) => (await revisor.revisarTexto({ plataforma: 'facebook', texto, hashtags: [] }, empresa, { cat: await revisor.catalogo(empresa), publicaciones: [] })).filter((p) => p.grave).map((p) => p.que);

beforeEach(() => { llamadas = []; process.env.GTIDE_OS_URL = 'https://os.test/'; process.env.GTIDE_OS_TOKEN = 'tok'; gtideos.limpiarCache(); });
afterEach(() => { global.fetch = fetchReal; delete process.env.GTIDE_OS_URL; delete process.env.GTIDE_OS_TOKEN; });

test('mapea el catálogo del asistente y manda el token', async () => {
  responde(() => json(200, { marca: 'GTIDE', productos: [{ sku: 'TB1', nombre: 'ThunderBass', precio: 899.6 }, { sku: '', nombre: 'Sin sku' }] }));
  const c = await gtideos.catalogo();
  assert.deepEqual(c.productos, [{ sku: 'TB1', nombre: 'ThunderBass', precio: 900, watts: [] }]);
  assert.equal(llamadas[0].url, 'https://os.test/api/integracion/catalogo');
  assert.equal(llamadas[0].opts.headers['X-Integracion-Token'], 'tok');
  await gtideos.catalogo();
  assert.equal(llamadas.length, 1, 'usa el cache de 30 min');
});

test('sin envs queda apagado y no llama a nadie', async () => {
  delete process.env.GTIDE_OS_URL;
  responde(() => { throw new Error('no debe llamar'); });
  assert.equal(await gtideos.catalogo(), null);
  assert.equal(await revisor.catalogo(gtide()), null);
  assert.equal(llamadas.length, 0);
});

test('el revisor usa el catálogo del asistente en g-TIDE y frena un precio distinto', async () => {
  responde(() => json(200, { productos: [{ sku: 'TB1', nombre: 'ThunderBass', precio: 900 }] }));
  assert.deepEqual(await graves('ThunderBass a $900', gtide()), []);
  assert.ok((await graves('ThunderBass a $700', gtide())).some((q) => /\$700/.test(q)));
});

test('el portafolio verificado con precios manda sobre el asistente; sin precios, manda el asistente', async () => {
  responde(() => json(200, { productos: [{ sku: 'TB1', nombre: 'ThunderBass', precio: 900 }] }));
  const conPrecio = gtide({ portafolio: { catalogo: [{ nombre: 'ThunderBass', precio: 950, specs: [], verificado: '2026-11-28' }] } });
  assert.equal((await revisor.catalogo(conPrecio)).fuente, 'portafolio');
  const sinPrecio = gtide({ portafolio: { catalogo: [{ nombre: 'ThunderBass', precio: null, specs: [], verificado: '' }] } });
  assert.equal((await revisor.catalogo(sinPrecio)).fuente, 'gtide-os');
});

test('si el asistente falla, se revisa como hoy y queda un aviso no grave', async () => {
  responde(() => json(500, {}));
  const e = gtide({ portafolio: { catalogo: [{ nombre: 'ThunderBass', precio: null, specs: [], verificado: '' }] } });
  const cat = await revisor.catalogo(e);
  assert.equal(cat.fuente, 'portafolio');
  const P = revisor.revisarTexto({ plataforma: 'facebook', texto: 'ThunderBass nueva', hashtags: [] }, e, { cat, publicaciones: [] });
  assert.ok(P.some((p) => !p.grave && /asistente de g-TIDE/.test(p.que)));
  assert.ok(!P.some((p) => p.grave));
});

test('acepta el precio de una promo vigente y rechaza el de una vencida', async () => {
  responde(() => json(200, { productos: [{ sku: 'TB1', nombre: 'ThunderBass', precio: 900 }] }));
  const prom = (hasta) => gtide({ promosGtide: [{ sku: 'TB1', nombre: 'ThunderBass', precioPromo: 799, envioGratis: true, vigenteHasta: hasta, texto: 'Esta semana' }] });
  assert.deepEqual(await graves('ThunderBass en promo a $799', prom(new Date(Date.now() + 864e5).toISOString())), []);
  assert.ok((await graves('ThunderBass en promo a $799', prom(new Date(Date.now() - 864e5).toISOString()))).some((q) => /\$799/.test(q)));
});

test('valida promos y pasa el 400 del asistente tal cual', async () => {
  assert.match(gtideos.limpiarPromos([{ sku: 'TB1', precioPromo: 0, vigenteHasta: '2026-12-01' }]).error, /precio promo/);
  const { promos } = gtideos.limpiarPromos([{ sku: 'TB1', nombre: 'ThunderBass', precioPromo: '799', envioGratis: true, vigenteHasta: '2026-12-01T23:59:59-06:00', texto: 'Hoy' }]);
  responde(() => json(400, { error: 'sku TB1 no existe' }));
  const r = await gtideos.enviarPromos(promos);
  assert.deepEqual(r, { ok: false, status: 400, error: 'sku TB1 no existe' });
  const body = JSON.parse(llamadas[0].opts.body);
  assert.equal(llamadas[0].opts.method, 'PUT');
  assert.deepEqual(body, { promos: [{ sku: 'TB1', precioPromo: 799, envioGratis: true, vigenteHasta: '2026-12-02T05:59:59.000Z', texto: 'Hoy' }] });
});
