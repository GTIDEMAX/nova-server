// Portafolio público (/portafolio): muestra el trabajo para conseguir clientes.
// Solo sale lo que el dueño prende con su interruptor; los números son una foto que él actualiza
// (la página pública nunca llama a Meta). Sin datos de clientes.
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NOMBRE_FORMATO = { publicacion: 'Publicación', historia: 'Historia', reel: 'Reel', carrusel: 'Carrusel' };

function limpiar(b, actual = {}) {
  const ids = (v) => (Array.isArray(v) ? v.filter((x) => /^[a-z0-9]{6,30}$/.test(String(x))).slice(0, 60) : []);
  const wa = String(b.whatsapp ?? actual.whatsapp ?? '').replace(/\D/g, '').slice(0, 15);
  const correo = String(b.correo ?? actual.correo ?? '').trim().slice(0, 120);
  return {
    activo: typeof b.activo === 'boolean' ? b.activo : !!actual.activo,
    titulo: String(b.titulo ?? actual.titulo ?? '').trim().slice(0, 80),
    subtitulo: String(b.subtitulo ?? actual.subtitulo ?? '').trim().slice(0, 240),
    whatsapp: wa.length >= 10 ? wa : '',
    correo: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(correo) ? correo : '',
    marcas: b.marcas !== undefined ? ids(b.marcas) : actual.marcas || [],
    publicaciones: b.publicaciones !== undefined ? ids(b.publicaciones) : actual.publicaciones || [],
    mostrarResultados: typeof b.mostrarResultados === 'boolean' ? b.mostrarResultados : !!actual.mostrarResultados,
    resultados: actual.resultados || {},
    resultadosFecha: actual.resultadosFecha || '',
  };
}

// Foto de los números reales de Meta para las publicaciones elegidas (likes, comentarios, alcance si hay)
async function actualizarResultados(estado, resultados) {
  const pf = estado.portafolio || {};
  const elegidas = estado.publicaciones.filter((p) => (pf.publicaciones || []).includes(p.id) && p.resultadoPublicacion && p.resultadoPublicacion.idExterno);
  const porEmpresa = {};
  for (const p of elegidas) (porEmpresa[p.empresaId] = porEmpresa[p.empresaId] || []).push(p);
  const out = {}, avisos = [];
  for (const [eid, pubs] of Object.entries(porEmpresa)) {
    const empresa = estado.empresas.find((e) => e.id === eid);
    if (!empresa) continue;
    try {
      const r = await resultados.resultadosEmpresa(empresa, estado.publicaciones.filter((p) => p.empresaId === eid), true);
      avisos.push(...(r.avisos || []));
      const items = r.todos || [...(r.mejores || []), ...(r.peores || [])];
      for (const p of pubs) {
        const idx = String(p.resultadoPublicacion.idExterno);
        const m = items.find((it) => it.id === idx || it.id.endsWith('_' + idx));
        if (m) out[p.id] = { likes: m.likes || 0, comentarios: m.comentarios || 0, alcance: m.alcance, guardados: m.guardados, compartidos: m.compartidos };
      }
    } catch (e) { avisos.push(empresa.nombre + ': ' + e.message); }
  }
  pf.resultados = out;
  pf.resultadosFecha = new Date().toISOString();
  estado.portafolio = pf;
  return { conDatos: Object.keys(out).length, elegidas: elegidas.length, avisos: [...new Set(avisos)] };
}

function render(estado) {
  const pf = estado.portafolio || {};
  if (!pf.activo) return null;
  const marcas = estado.empresas.filter((e) => (pf.marcas || []).includes(e.id));
  const pubs = (pf.publicaciones || []).map((id) => estado.publicaciones.find((p) => p.id === id)).filter((p) => p && p.estado === 'publicado' && (p.imagenUrl || (p.imagenes || []).length));
  const colorDe = (e) => (e && e.portafolio && e.portafolio.identidad && e.portafolio.identidad.color) || '#C9A86A';
  const nombreDe = (id) => (estado.empresas.find((e) => e.id === id) || {}).nombre || '';
  const totales = pf.mostrarResultados ? Object.values(pf.resultados || {}).reduce((a, r) => ({ likes: a.likes + (r.likes || 0), comentarios: a.comentarios + (r.comentarios || 0), alcance: a.alcance + (r.alcance || 0) }), { likes: 0, comentarios: 0, alcance: 0 }) : null;
  const wa = pf.whatsapp ? `https://wa.me/${pf.whatsapp}?text=${encodeURIComponent('Hola, vi su portafolio y quiero información para mi negocio.')}` : '';
  const contacto = wa || pf.correo;
  const num = (n) => Number(n || 0).toLocaleString('es-MX');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(pf.titulo || 'Portafolio')}</title><meta name="description" content="${esc(pf.subtitulo || 'Redes sociales que venden')}">
<meta property="og:title" content="${esc(pf.titulo || 'Portafolio')}"><meta property="og:description" content="${esc(pf.subtitulo || '')}">
<style>
:root{--bg:#0b0b0d;--card:#141418;--line:#26262c;--txt:#f4f2ee;--mut:#9c9aa3;--oro:#d8b878}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.wrap{max-width:1120px;margin:0 auto;padding:0 20px}
header{padding:88px 0 56px;position:relative;overflow:hidden}
header:before{content:"";position:absolute;inset:-40% -10% auto auto;width:620px;height:620px;background:radial-gradient(circle,rgba(216,184,120,.18),transparent 62%);pointer-events:none}
.kick{letter-spacing:.32em;text-transform:uppercase;font-size:12px;color:var(--oro)}
h1{font-size:clamp(40px,7vw,84px);line-height:.98;margin:14px 0 18px;font-weight:800;letter-spacing:-.03em;max-width:12ch}
.sub{font-size:clamp(17px,2.2vw,21px);color:var(--mut);max-width:56ch;line-height:1.5}
.cta{display:inline-flex;align-items:center;gap:10px;margin-top:28px;padding:16px 26px;border-radius:999px;background:var(--txt);color:#111;font-weight:700;text-decoration:none;transition:transform .2s}
.cta:hover{transform:translateY(-2px)}
.marcas{display:flex;flex-wrap:wrap;gap:12px;margin:8px 0 48px}
.marca{display:flex;align-items:center;gap:12px;padding:12px 18px 12px 12px;border:1px solid var(--line);border-radius:16px;background:var(--card)}
.marca i{width:34px;height:34px;border-radius:10px;display:block}.marca img{width:34px;height:34px;object-fit:contain;border-radius:8px}
.marca b{display:block}.marca span{font-size:13px;color:var(--mut)}
h2{font-size:clamp(26px,3.5vw,38px);letter-spacing:-.02em;margin:0 0 20px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:0 0 56px}
.stat{padding:24px;border:1px solid var(--line);border-radius:18px;background:var(--card)}.stat b{font-size:40px;letter-spacing:-.02em;display:block}.stat span{color:var(--mut);font-size:14px}
.grid{columns:3 280px;column-gap:16px}
.pieza{break-inside:avoid;margin:0 0 16px;border-radius:18px;overflow:hidden;background:var(--card);border:1px solid var(--line)}
.pieza img{width:100%;display:block}
.meta{padding:12px 14px;display:flex;justify-content:space-between;gap:8px;font-size:13px;color:var(--mut)}
.meta b{color:var(--txt);font-weight:600}
.tag{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;color:#111;margin-right:6px}
footer{padding:64px 0 80px;border-top:1px solid var(--line);margin-top:56px;text-align:center;color:var(--mut)}
@media (prefers-reduced-motion:reduce){.cta{transition:none}}
</style></head><body>
<header><div class="wrap">
  <div class="kick">Portafolio · Redes sociales</div>
  <h1>${esc(pf.titulo || 'Contenido que vende')}</h1>
  ${pf.subtitulo ? `<p class="sub">${esc(pf.subtitulo)}</p>` : ''}
  ${contacto ? `<a class="cta" href="${esc(wa || 'mailto:' + pf.correo)}" ${wa ? 'target="_blank" rel="noopener"' : ''}>Quiero esto para mi negocio →</a>` : ''}
</div></header>
<main class="wrap">
  ${marcas.length ? `<div class="marcas">${marcas.map((e) => { const p = e.portafolio || {}; const logo = p.identidad && p.identidad.logo; return `<div class="marca">${logo ? `<img src="${esc(logo)}" alt="">` : `<i style="background:${esc(colorDe(e))}"></i>`}<div><b>${esc(e.nombre)}</b><span>${esc((p.quienes && p.quienes.descripcion) || e.rubro || '')}</span></div></div>`; }).join('')}</div>` : ''}
  ${totales && (totales.likes || totales.comentarios) ? `<h2>Resultados reales</h2><div class="stats">
    <div class="stat"><b>${num(totales.likes)}</b><span>me gusta en las piezas mostradas</span></div>
    <div class="stat"><b>${num(totales.comentarios)}</b><span>comentarios</span></div>
    ${totales.alcance ? `<div class="stat"><b>${num(totales.alcance)}</b><span>personas alcanzadas</span></div>` : ''}
  </div>` : ''}
  ${pubs.length ? `<h2>Trabajo publicado</h2><div class="grid">${pubs.map((p) => { const e = estado.empresas.find((x) => x.id === p.empresaId); const r = pf.mostrarResultados && (pf.resultados || {})[p.id]; const img = (p.formato === 'carrusel' && (p.imagenes || [])[0]) || p.imagenUrl; return `<figure class="pieza"><img src="${esc(img)}" alt="${esc(nombreDe(p.empresaId))} · ${esc(NOMBRE_FORMATO[p.formato] || 'Publicación')}" loading="lazy">
      <figcaption class="meta"><span><span class="tag" style="background:${esc(colorDe(e))}">${esc(NOMBRE_FORMATO[p.formato] || 'Publicación')}</span><b>${esc(nombreDe(p.empresaId))}</b> · ${p.plataforma === 'instagram' ? 'Instagram' : 'Facebook'}</span>${r ? `<span>❤ ${num(r.likes)} · 💬 ${num(r.comentarios)}</span>` : ''}</figcaption></figure>`; }).join('')}</div>` : '<p class="sub">Muy pronto: ejemplos de trabajo publicado.</p>'}
</main>
<footer><div class="wrap">${contacto ? `<a class="cta" href="${esc(wa || 'mailto:' + pf.correo)}" ${wa ? 'target="_blank" rel="noopener"' : ''}>Hablemos de tu marca →</a>` : ''}
${pf.mostrarResultados && pf.resultadosFecha ? `<p style="margin-top:22px;font-size:13px">Números tomados de Meta el ${esc(new Date(pf.resultadosFecha).toLocaleDateString('es-MX', { dateStyle: 'long' }))}.</p>` : ''}</div></footer>
</body></html>`;
}

module.exports = { limpiar, render, actualizarResultados };
