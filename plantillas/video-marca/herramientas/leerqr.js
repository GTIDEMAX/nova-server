const fs = require('fs'); const { PNG } = require('pngjs'); const jsQR = require('jsqr');
for (const f of process.argv.slice(2)) { const p = PNG.sync.read(fs.readFileSync(f)); const r = jsQR(new Uint8ClampedArray(p.data), p.width, p.height); console.log(f.split('/').pop(), '->', r ? r.data : 'NO LEIDO'); }
