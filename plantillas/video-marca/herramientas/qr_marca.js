const QR = require('qrcode'); const fs = require('fs'); const { chromium } = require('playwright');
(async () => { const [html, out, url, c1, c2, osc] = process.argv.slice(2);
  const qr = QR.create(url, { errorCorrectionLevel: 'H' }); const n = qr.modules.size, m = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(qr.modules.get(r, c) ? 1 : 0); m.push(row); }
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' }); const p = await b.newPage(); await p.goto('file://' + html);
  const d = await p.evaluate(([m, c1, c2, osc]) => dibujar(m, 900, c1, c2, osc), [m, c1, c2, osc]); await b.close();
  fs.writeFileSync(out, Buffer.from(d.split(',')[1], 'base64')); console.log('ok', out); })();
