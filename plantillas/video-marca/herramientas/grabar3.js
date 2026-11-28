// Graba render2.html: una sola pasada. Para tomas 'clip' manda el cuadro real del video de Canva.
const { chromium } = require('playwright'); const fs = require('fs'); const { spawn } = require('child_process');
(async () => {
  const [html, cfgFile, out, ...soloT] = process.argv.slice(2);
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  for (const k of Object.keys(cfg.assets)) cfg.assets[k] = 'data:image/png;base64,' + fs.readFileSync(cfg.assets[k]).toString('base64');
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: cfg.W, height: cfg.H } }); p.on('pageerror', (e) => console.error('pageerror', e.message));
  await p.goto('file://' + html); await p.evaluate((c) => init(c), cfg);
  const cuadroClip = (t) => { for (const s of cfg.shots) if (s.tipo === 'clip' && t >= s.t0 && t < s.t1) {
      const i = Math.min(s.n, Math.floor(((t - s.t0) * (s.vel || 1) + (s.ss || 0)) * 30) + 1); return 'data:image/jpeg;base64,' + fs.readFileSync(`${s.dir}/${String(i).padStart(4, '0')}.jpg`).toString('base64'); } return null; };
  const frame = async (t) => { await p.evaluate((src) => setFrame(src), cuadroClip(t)); return p.evaluate(() => { return C.toDataURL('image/jpeg', 0.93); }); };
  if (soloT.length) { for (const t of soloT) { await p.evaluate((src) => setFrame(src), cuadroClip(+t)); const d = await p.evaluate((t) => { render(t); return C.toDataURL('image/jpeg', 0.9); }, +t); fs.writeFileSync(`${out}_${t}.jpg`, Buffer.from(d.split(',')[1], 'base64')); } await b.close(); return; }
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const N = Math.round(cfg.dur * 30);
  for (let i = 0; i < N; i++) { const t = i / 30; await p.evaluate((src) => setFrame(src), cuadroClip(t));
    const d = await p.evaluate((t) => { render(t); return C.toDataURL('image/jpeg', 0.93); }, t);
    if (!ff.stdin.write(Buffer.from(d.split(',')[1], 'base64'))) await new Promise((r) => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r)); await b.close(); console.log('ok', out, N);
})();
