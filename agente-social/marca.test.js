// Portafolio de marca: una sola fuente de verdad para el revisor y "Dame ideas"
const { test } = require('node:test');
const assert = require('node:assert');
const marca = require('./marca');
const revisor = require('./revisor');

const pf = marca.limpiar({
  quienes: { descripcion: 'Distribuidor HeySong', dondeSeVende: 'Solo en tiendas Celmaxx', tiendas: 'Celmaxx 3 Norte — Puebla\n\n' },
  identidad: { color: '#f4a06b', logo: 'javascript:alert(1)' },
  tono: { si: 'La prendes y todos preguntan', prohibidas: 'calidad premium\nlo mejor del mundo', maxEmojis: '3' },
  catalogo: [
    { nombre: 'Aura', specs: ['40 W', '8″', 'Bass Boost'], precio: '1096', fuente: 'heysong.mx', verificado: '2026-11-28' },
    { nombre: 'Bubble', specs: ['5 W'], precio: 299, fuente: '', verificado: '' },
  ],
  aprendizajes: 'Nunca de madrugada',
});
const emp = { id: 'h', nombre: 'HeySong México', portafolio: pf, revisor: { whatsapp: '56 6722 6620', sucursales: 'Puebla' } };

test('limpia lo que manda el panel: color, links peligrosos, líneas vacías y números', () => {
  assert.equal(pf.identidad.color, '#F4A06B');
  assert.equal(pf.identidad.logo, '', 'no acepta javascript:');
  assert.deepEqual(pf.quienes.tiendas, ['Celmaxx 3 Norte — Puebla']);
  assert.equal(pf.tono.maxEmojis, 3);
  assert.equal(pf.catalogo[0].precio, 1096);
});

test('solo lo verificado cuenta como dato cierto', () => {
  const c = marca.catalogoRevisor(emp);
  assert.deepEqual(c.productos[0], { nombre: 'Aura', precio: 1096, watts: [40], verificado: true });
  assert.deepEqual(c.productos[1], { nombre: 'Bubble', precio: null, watts: [], verificado: false });
  const r = marca.resumenParaIA(emp);
  assert.match(r, /usa SOLO estos datos\): Aura: 40 W/);
  assert.match(r, /SIN verificar.*Bubble/);
  assert.doesNotMatch(r, /299/, 'el precio sin verificar no llega a la IA');
});

test('el revisor lee del portafolio: precio, datos sin verificar, frases prohibidas y máximo de emojis', async () => {
  const c = await revisor.catalogo(emp);
  const graves = (texto) => revisor.revisarTexto({ plataforma: 'instagram', texto, hashtags: [] }, emp, { cat: c, publicaciones: [], ahora: new Date('2026-11-28') }).filter((p) => p.grave).map((p) => p.que);
  assert.deepEqual(graves('La Aura de 40 W a $1,096'), []);
  assert.ok(graves('La Aura a $999').some((q) => /\$999/.test(q)));
  assert.ok(graves('La Bubble de 5 W, chiquita').some((q) => /no está verificado/.test(q)));
  assert.ok(graves('Es calidad premium, de verdad').some((q) => /calidad premium/.test(q)));
  assert.ok(graves('Ya llegó 🔊🎉🎶🔥').some((q) => /máximo 3/.test(q)));
});
