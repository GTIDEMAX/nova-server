// Conexión con el asistente de WhatsApp de g-TIDE (G-Tide AI OS): su catálogo es la fuente de precios
// de g-TIDE y aquí se arman las promos que el asistente ofrece. Sin GTIDE_OS_URL o GTIDE_OS_TOKEN queda apagado.
const EMPRESA = () => process.env.GTIDE_OS_EMPRESA || 'mwxoc1vdjj1z9y';
const activo = () => !!(process.env.GTIDE_OS_URL && process.env.GTIDE_OS_TOKEN);
const esGtide = (empresa) => !!empresa && empresa.id === EMPRESA();
const base = () => String(process.env.GTIDE_OS_URL || '').replace(/\/+$/, '');
const cabeceras = () => ({ 'X-Integracion-Token': process.env.GTIDE_OS_TOKEN, 'Content-Type': 'application/json' });

let cache = null;
// Catálogo en la forma del revisor: { productos: [{ sku, nombre, precio }] }. Cache 30 min.
async function catalogo(forzar) {
  if (!activo()) return null;
  if (!forzar && cache && Date.now() - cache.t < 30 * 60 * 1000) return cache.v;
  const r = await fetch(base() + '/api/integracion/catalogo', { headers: cabeceras(), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('el asistente respondió ' + r.status);
  const d = await r.json();
  const productos = (Array.isArray(d.productos) ? d.productos : []).map((p) => ({
    sku: String(p.sku || '').slice(0, 60), nombre: String(p.nombre || '').trim().slice(0, 80), precio: Number(p.precio) > 0 ? Math.round(Number(p.precio)) : null, watts: [],
  })).filter((p) => p.sku && p.nombre);
  const v = { productos, fuente: 'gtide-os' };
  cache = { t: Date.now(), v };
  return v;
}
const limpiarCache = () => { cache = null; };

// Valida la lista que arma el dueño en el panel
function limpiarPromos(lista) {
  if (!Array.isArray(lista)) return { error: 'Manda la lista de promos.' };
  const out = [];
  for (const [i, p] of lista.slice(0, 50).entries()) {
    const n = i + 1;
    const sku = String(p.sku || '').trim().slice(0, 60);
    const precioPromo = Math.round(Number(p.precioPromo));
    const hasta = new Date(p.vigenteHasta);
    if (!sku) return { error: `Promo ${n}: elige el producto.` };
    if (!(precioPromo > 0)) return { error: `Promo ${n}: pon el precio promo.` };
    if (isNaN(hasta)) return { error: `Promo ${n}: pon hasta cuándo vale.` };
    out.push({ sku, nombre: String(p.nombre || '').trim().slice(0, 80), precioPromo, envioGratis: p.envioGratis === true, vigenteHasta: hasta.toISOString(), texto: String(p.texto || '').trim().slice(0, 200) });
  }
  return { promos: out };
}

const vigentes = (promos, ahora = new Date()) => (promos || []).filter((p) => new Date(p.vigenteHasta) > ahora);

// Reemplaza la lista completa en el asistente. Devuelve { ok } o { ok:false, status, error } (el 400 tal cual)
async function enviarPromos(promos) {
  if (!activo()) return { ok: false, status: 0, error: 'Falta GTIDE_OS_URL o GTIDE_OS_TOKEN en Render.' };
  const cuerpo = { promos: promos.map(({ sku, precioPromo, envioGratis, vigenteHasta, texto }) => ({ sku, precioPromo, envioGratis, vigenteHasta, texto })) };
  try {
    const r = await fetch(base() + '/api/integracion/promos', { method: 'PUT', headers: cabeceras(), body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(15000) });
    const txt = await r.text();
    if (r.ok) return { ok: true, status: r.status };
    let error = txt;
    try { const j = JSON.parse(txt); error = j.error || j.razon || j.message || txt; } catch (e) { /* texto plano */ }
    return { ok: false, status: r.status, error: String(error).slice(0, 500) };
  } catch (e) {
    return { ok: false, status: 0, error: 'No pude hablar con el asistente (' + e.message + ')' };
  }
}

module.exports = { activo, esGtide, catalogo, limpiarCache, limpiarPromos, vigentes, enviarPromos };
