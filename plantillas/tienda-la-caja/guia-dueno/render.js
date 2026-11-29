// Convierte guia.html en imágenes para WhatsApp (1080 px de ancho, máximo 3 partes de ≤1920 px, cortadas entre pasos)
// y en un PDF de una sola página larga. Uso: node render.js   (necesita playwright y ffmpeg para comprimir los PNG)
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ANCHO = 1080, MAX_ALTO = 1920, MAX_PARTES = 3;
const AQUI = __dirname;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: ANCHO, height: 1200 }, deviceScaleFactor: 1 });
  await p.goto('file://' + path.join(AQUI, 'guia.html'));
  await p.waitForFunction(() => document.body.dataset.listo === '1', null, { timeout: 30000 });
  await p.waitForTimeout(300);
  const { alto, cortes } = await p.evaluate(() => {
    const g = document.getElementById('guia');
    return { alto: Math.ceil(g.getBoundingClientRect().height), cortes: [...document.querySelectorAll('.corte')].map((e) => Math.round(e.getBoundingClientRect().bottom + scrollY)) };
  });
  // Elige dónde cortar (solo entre pasos): la combinación con la parte más alta lo más chica posible
  const bordes = [0, ...cortes.slice(0, -1), alto];
  let mejor = null;
  const prueba = (idx) => {
    const partes = idx.slice(1).map((v, i) => bordes[v] - bordes[idx[i]]);
    if (partes.some((h) => h > MAX_ALTO)) return;
    const peor = Math.max(...partes);
    if (!mejor || idx.length < mejor.idx.length || (idx.length === mejor.idx.length && peor < mejor.peor)) mejor = { idx, peor };
  };
  const n = bordes.length - 1;
  prueba([0, n]);
  for (let i = 1; i < n; i++) prueba([0, i, n]);
  for (let i = 1; i < n; i++) for (let j = i + 1; j < n; j++) prueba([0, i, j, n]);
  if (!mejor) throw new Error(`No cabe en ${MAX_PARTES} partes de ${MAX_ALTO} px (alto total ${alto}). Achica algún paso.`);
  await p.setViewportSize({ width: ANCHO, height: alto });
  await p.waitForTimeout(200);
  fs.readdirSync(AQUI).filter((f) => /^guia-\d+\.png$/.test(f)).forEach((f) => fs.unlinkSync(path.join(AQUI, f)));
  for (let k = 0; k < mejor.idx.length - 1; k++) {
    const y0 = bordes[mejor.idx[k]], y1 = bordes[mejor.idx[k + 1]];
    const crudo = path.join(AQUI, `.guia-${k + 1}.png`), final = path.join(AQUI, `guia-${k + 1}.png`);
    await p.screenshot({ path: crudo, clip: { x: 0, y: y0, width: ANCHO, height: y1 - y0 } });
    // PNG con paleta (mucho más ligero); si no hay ffmpeg se queda el PNG normal
    try {
      execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', crudo, '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=sierra2_4a', final]);
      fs.unlinkSync(crudo);
    } catch (e) { fs.renameSync(crudo, final); }
    console.log(`guia-${k + 1}.png  ${ANCHO}×${y1 - y0}  ${(fs.statSync(final).size / 1024).toFixed(0)} KB`);
  }
  await p.emulateMedia({ media: 'screen' });
  await p.pdf({ path: path.join(AQUI, 'guia.pdf'), width: ANCHO + 'px', height: alto + 'px', printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 }, pageRanges: '1' });
  console.log(`guia.pdf  1 página de ${ANCHO}×${alto}  ${(fs.statSync(path.join(AQUI, 'guia.pdf')).size / 1024).toFixed(0)} KB`);
  await b.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
