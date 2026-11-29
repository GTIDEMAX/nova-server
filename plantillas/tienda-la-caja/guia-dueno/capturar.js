// Toma las capturas de la guía con un servidor LOCAL nuevo (datos en una carpeta temporal, catálogo de semillas).
// Nunca usa la tienda en vivo. Uso:  node capturar.js   (desde esta carpeta; necesita playwright)
// Variables opcionales: SLUG=vtl  PUERTO=4091  AGENTE=../../../agente-social
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SLUG = process.env.SLUG || 'vtl';
const PUERTO = process.env.PUERTO || '4091';
const AGENTE = path.resolve(__dirname, process.env.AGENTE || '../../../agente-social');
const SAL = path.join(__dirname, 'capturas');
const B = 'http://localhost:' + PUERTO;
const CLAVE = 'guia-' + Math.random().toString(36).slice(2);
const marcas = {}; // dónde va el aro de cada captura (en fracciones de la imagen)

async function arrancar(dir) {
  const p = spawn(process.execPath, ['server.js'], { cwd: AGENTE, env: { PATH: process.env.PATH, PORT: PUERTO, PANEL_PASSWORD: CLAVE, DATA_FILE: path.join(dir, 'data.json') } });
  let err = '';
  p.stderr.on('data', (d) => (err += d));
  await new Promise((ok, mal) => { p.stdout.on('data', (d) => /AGENTE SOCIAL en/.test(d) && ok()); p.on('exit', () => mal(new Error(err))); });
  return p;
}
// Recorte alrededor de un elemento (CSS px) + aro sobre el botón a tocar
async function foto(p, nombre, { caja, aro, aro2, margen = 0, alto, arriba } = {}) {
  const r = await p.evaluate(([c, a, a2, m, al, ar]) => {
    const rc = (s) => { const e = typeof s === 'string' ? document.querySelector(s) : null; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    let k = c ? rc(c) : { x: 0, y: 0, w: innerWidth, h: innerHeight };
    if (al) k = { x: k.x, y: ar != null ? ar : k.y, w: k.w, h: al };
    k = { x: Math.max(0, k.x - m), y: Math.max(0, k.y - m), w: Math.min(innerWidth, k.w + m * 2), h: k.h + m * 2 };
    k.h = Math.min(k.h, innerHeight - k.y);
    const rel = (b) => b && { x: (b.x - k.x) / k.w, y: (b.y - k.y) / k.h, w: b.w / k.w, h: b.h / k.h };
    return { k, aro: rel(rc(a)), aro2: rel(rc(a2)) };
  }, [caja, aro, aro2, margen, alto, arriba]);
  await p.screenshot({ path: path.join(SAL, nombre + '.jpg'), type: 'jpeg', quality: 82, clip: { x: r.k.x, y: r.k.y, width: r.k.w, height: r.k.h } });
  marcas[nombre] = { aro: r.aro, aro2: r.aro2, ancho: r.k.w, alto: r.k.h };
  console.log('  ✓', nombre, Math.round(r.k.w) + '×' + Math.round(r.k.h));
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guia-'));
  const srv = await arrancar(dir);
  try {
    const t = (await (await fetch(B + '/api/tiendas', { headers: { authorization: 'Basic ' + Buffer.from('x:' + CLAVE).toString('base64') } })).json()).find((x) => x.slug === SLUG);
    const semilla = JSON.parse(fs.readFileSync(path.join(AGENTE, 'tiendas', SLUG, 'seed.json'), 'utf8'))[0];
    const b = await chromium.launch();
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const p = await ctx.newPage();
    const espera = (ms) => p.waitForTimeout(ms);
    // 1. PIN (con puntitos: nunca un PIN real)
    await p.goto(B + '/tienda/' + SLUG + '/admin'); await espera(1500);
    await p.evaluate(() => { const i = document.getElementById('pin'); i.value = '••••••'; i.blur(); });
    await foto(p, '1-pin', { caja: '#sheet', aro: '#entrarPin', aro2: '#pin' });
    // 2. Modo dueño: catálogo con los botones
    await p.fill('#pin', t.pin); await p.click('#entrarPin'); await espera(3200);
    await p.evaluate(() => { const c = document.getElementById('catalogo'); scrollTo({ top: c.getBoundingClientRect().top + scrollY - 40, behavior: 'instant' }); }); await espera(1400);
    await foto(p, '2-dueno', { aro: '#fab', aro2: '#persoBtn', alto: 500, arriba: 344 });
    // tarjeta con ✎ Editar
    const tarjeta = '#rejilla .c:not(.ask)';
    await foto(p, '3-tarjeta', { caja: tarjeta, aro: tarjeta + ' .edit', margen: 8 });
    // 3. Nuevo producto con una foto real de las semillas
    await p.setInputFiles('#file', path.join(AGENTE, 'tiendas', SLUG, 'img', semilla.archivo)); await espera(1400);
    await p.fill('#pn', semilla.nombre);
    await p.click(`#pc button[data-k="${semilla.cat}"]`); await espera(500);
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await foto(p, '2-nuevo', { caja: '#sheet', aro: '#pub' });
    await p.click('#sheet .x'); await espera(700);
    // Editar abierto (Ocultar / Borrar)
    await p.click(tarjeta + ' .edit'); await espera(1000);
    await foto(p, '3-editar', { caja: '#sheet .in', aro: '#eo', aro2: '#ed', margen: 4 });
    await p.click('#sheet .x'); await espera(700);
    // 4. Personalizar: Menú y Colores
    await p.click('#persoBtn'); await espera(900);
    const arribaPerso = await p.$eval('#perso', (e) => e.getBoundingClientRect().top);
    await foto(p, '4-menu', { caja: '#perso', aro: '#pt-menu', alto: 420, arriba: arribaPerso });
    await p.click('#pt-colores'); await espera(500);
    await foto(p, '4-colores', { caja: '#perso', aro: '#pt-colores', alto: 420, arriba: arribaPerso });
    // con un cambio hecho se ve "Publicar cambios" listo
    await p.click('#pt-menu'); await p.click('.op[data-grupo=menu][data-v=barra]'); await espera(500);
    await foto(p, '4-publicar', { caja: '.perso-pie', aro: '#persoPub', aro2: '#persoDeshacer' });
    // 5. Música (las rolas de verdad + subir canción + aviso)
    await p.click('#pt-musica'); await espera(600);
    await foto(p, '5-musica', { caja: '#perso', aro: '#subirRola', aro2: '#pt-musica', alto: 590, arriba: arribaPerso });
    await p.click('#persoCancel'); await espera(700);
    await ctx.close();
    // 6 y 7. Vista de cliente: Mandar este aviso y el pedido por WhatsApp
    const cc = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    const pc = await cc.newPage();
    await pc.goto(B + '/tienda/' + SLUG + '#inicio'); await pc.waitForTimeout(1800);
    await pc.evaluate(() => { const c = document.getElementById('mandarAviso'); scrollTo({ top: c.getBoundingClientRect().top + scrollY - 520, behavior: 'instant' }); }); await pc.waitForTimeout(1600);
    await foto(pc, '6-aviso', { aro: '#mandarAviso', alto: 330, arriba: 340 });
    // pedido: una tablet por mayoreo y un arcade por caja, como lo haría un cliente
    for (const c of ['tablets', 'arcade']) {
      await pc.evaluate((c) => { const el = [...document.querySelectorAll('#rejilla .c:not(.ask)')].find((x) => x.querySelector('.fam') && x.querySelector('.fam').textContent.toLowerCase().includes(c === 'tablets' ? 'tablet' : 'arcade')); el.scrollIntoView({ block: 'center' }); el.click(); }, c);
      await pc.waitForTimeout(900); await pc.click('#ok'); await pc.waitForTimeout(900);
    }
    await pc.evaluate(() => document.getElementById('barCart').click()); await pc.waitForTimeout(1100);
    await pc.click('.seg button[data-w="cdmx"]'); await pc.waitForTimeout(300);
    await foto(pc, '7-pedido', { caja: '#sheet', aro: '#send' });
    await b.close();
    fs.writeFileSync(path.join(SAL, 'marcas.js'), '// Lo genera capturar.js: dónde va el aro sobre cada captura\nwindow.MARCAS = ' + JSON.stringify(marcas, null, 1) + ';\n');
  } finally {
    srv.kill(); fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exit(1); });
