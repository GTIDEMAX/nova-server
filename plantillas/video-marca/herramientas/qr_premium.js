const QR = require('qrcode'); const fs = require('fs'); const { chromium } = require('playwright'); const { PNG } = require('pngjs'); const jsQR = require('jsqr');
(async () => { const url = 'https://wa.me/522207774885?text=' + encodeURIComponent('Hola CEL MAXX, quiero informes de la bocina heysong AURA');
  const qr = QR.create(url, { errorCorrectionLevel: 'H' }); const n = qr.modules.size, m = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(qr.modules.get(r, c) ? 1 : 0); m.push(row); }
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }); const p = await b.newPage();
  await p.goto('file://' + process.argv[2]); const d = await p.evaluate(([m]) => dibujar(m, 900), [m]); await b.close();
  fs.writeFileSync(process.argv[3], Buffer.from(d.split(',')[1], 'base64'));
  const png = PNG.sync.read(fs.readFileSync(process.argv[3])); const r = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  console.log('lectura:', r ? r.data : 'NO SE LEE'); })();
