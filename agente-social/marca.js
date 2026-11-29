// Portafolio de marca ("cerebro de marca"): una sola fuente de verdad por marca para el revisor,
// "Dame ideas" y el portafolio público. Solo guarda lo que el dueño confirmó: nada se inventa.
const lineas = (v, max = 40, largo = 200) => (Array.isArray(v) ? v : String(v || '').split('\n'))
  .map((x) => String(x).trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, largo));
const color = (c) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c).toUpperCase() : '');
const url = (u) => (/^(https:\/\/|\/uploads\/|\/generated\/)/.test(String(u || '')) ? String(u).slice(0, 400) : '');
const fecha = (f) => (/^\d{4}-\d{2}-\d{2}$/.test(String(f || '')) ? String(f) : '');

// Watts de una lista de specs ("40 W", "50W")
const wattsDe = (specs) => (specs || []).map((s) => String(s).match(/^(\d{1,4})\s*W\b/i)).filter(Boolean).map((m) => +m[1]);

function limpiarProducto(p) {
  const specs = lineas(p.specs, 20, 60);
  return {
    nombre: String(p.nombre || '').trim().slice(0, 60),
    specs,
    precio: Number(p.precio) > 0 ? Math.round(Number(p.precio)) : null,
    fuente: String(p.fuente || '').trim().slice(0, 200),
    verificado: fecha(p.verificado),
    fotos: lineas(p.fotos, 10, 400).map(url).filter(Boolean),
  };
}

// Valida y normaliza lo que manda el panel
function limpiar(b) {
  const q = b.quienes || {}, id = b.identidad || {}, t = b.tono || {};
  return {
    quienes: { descripcion: String(q.descripcion || '').trim().slice(0, 600), dondeSeVende: String(q.dondeSeVende || '').trim().slice(0, 300), web: String(q.web || '').trim().slice(0, 120), tiendas: lineas(q.tiendas, 40, 200) },
    identidad: { color: color(id.color), logo: url(id.logo), plantillas: lineas(id.plantillas, 10, 120) },
    tono: { si: lineas(t.si, 20, 160), prohibidas: lineas(t.prohibidas, 40, 80), maxEmojis: Number.isInteger(+t.maxEmojis) && +t.maxEmojis >= 0 && +t.maxEmojis <= 10 && String(t.maxEmojis).trim() !== '' ? +t.maxEmojis : null },
    catalogo: (Array.isArray(b.catalogo) ? b.catalogo : []).map(limpiarProducto).filter((p) => p.nombre).slice(0, 80),
    aprendizajes: lineas(b.aprendizajes, 30, 240),
    actualizado: new Date().toISOString(),
  };
}

// Catálogo en el formato que usa el revisor; solo los verificados cuentan como datos ciertos
function catalogoRevisor(empresa) {
  const c = empresa && empresa.portafolio && empresa.portafolio.catalogo;
  if (!c || !c.length) return null;
  return { productos: c.map((p) => ({ nombre: p.nombre, precio: p.verificado ? p.precio : null, watts: p.verificado ? wattsDe(p.specs) : [], verificado: !!p.verificado })), fuente: 'portafolio' };
}

// Resumen corto para la IA de "Dame ideas"
function resumenParaIA(empresa) {
  const pf = empresa && empresa.portafolio;
  if (!pf) return '';
  const ver = (pf.catalogo || []).filter((p) => p.verificado);
  return [
    pf.quienes && pf.quienes.descripcion && 'Quiénes somos: ' + pf.quienes.descripcion,
    pf.quienes && pf.quienes.dondeSeVende && 'Dónde se vende: ' + pf.quienes.dondeSeVende,
    ver.length && 'Catálogo verificado (usa SOLO estos datos): ' + ver.map((p) => `${p.nombre}: ${p.specs.join(', ')}${p.precio ? ', $' + p.precio.toLocaleString('en-US') : ''}`).join(' | '),
    (pf.catalogo || []).some((p) => !p.verificado) && 'Productos SIN verificar (no uses sus datos técnicos ni precio): ' + pf.catalogo.filter((p) => !p.verificado).map((p) => p.nombre).join(', '),
    pf.tono && pf.tono.si && pf.tono.si.length && 'Así sí suena la marca: ' + pf.tono.si.join(' / '),
    pf.tono && pf.tono.prohibidas && pf.tono.prohibidas.length && 'Frases prohibidas: ' + pf.tono.prohibidas.join(', '),
    pf.tono && pf.tono.maxEmojis != null && `Máximo ${pf.tono.maxEmojis} emojis.`,
    pf.aprendizajes && pf.aprendizajes.length && 'Aprendizajes reales: ' + pf.aprendizajes.join(' | '),
  ].filter(Boolean).join('\n');
}

module.exports = { limpiar, catalogoRevisor, resumenParaIA, wattsDe };
