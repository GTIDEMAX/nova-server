/* Motor común de las plantillas nuevas (vitrina-tech, mayorista, producto-estrella).
   El servidor lo mete en la página junto con los datos de la tienda (#tienda-cfg): aquí no hay datos fijos.
   - Lee la tienda publicada; en la vista previa del panel lee el borrador que dejó "Editar todo".
   - Da a cada plantilla: productos ya listos, WhatsApp, precios, colores, letras, secciones, apps,
     "Pagar ahora", "Pagar con tarjeta" (carrito completo), políticas, estadísticas y la app instalable.
   Todo lo que viene del dueño se escapa antes de pintarse (T.esc). */
(() => {
"use strict";
const leerCfg = () => { try { return JSON.parse(document.getElementById("tienda-cfg").textContent) || {}; } catch { return {}; } };
const cfg = leerCfg();
const previa = cfg.previa === true;
const raiz = typeof cfg.raiz === "string" ? cfg.raiz : "/tienda/" + cfg.slug;
const esObj = x => x !== null && typeof x === "object" && !Array.isArray(x);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const foto = id => "/tienda-foto/" + id;
const RE_FOTO = /^\/tienda-foto\/t[fi]-[a-z0-9-]+$/;
const fotoSegura = u => (typeof u === "string" && RE_FOTO.test(u) ? u : "");
const ligaSegura = u => { try { const x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch { return ""; } };
const pagoProveedor = u => { try { const h = new URL(u).hostname; return /(^|\.)mercadopago\.com\.mx$|^mpago\.(la|li)$/.test(h) ? "mercadoPago" : /^(buy|checkout)\.stripe\.com$/.test(h) ? "stripe" : null; } catch { return null; } };

/* ---- vista pública (igual que el servidor) para el borrador de la vista previa ---- */
function sitioPublico(s) {
  const r = JSON.parse(JSON.stringify(s || {}));
  r.negocio = r.negocio || {}; r.portada = r.portada || {};
  r.negocio.logo = r.negocio.logo ? foto(r.negocio.logo) : "";
  r.portada.banners = (r.portada.banners || []).map(b => ({ ...b, imagen: b.imagen ? foto(b.imagen) : "" }));
  const apps = {}; for (const [k, a] of Object.entries(r.apps || {})) if (a && a.activo) apps[k] = a; r.apps = apps;
  return r;
}
function productoPublico(p, s) {
  const v = { ...p };
  const apps = (s && s.apps) || {}, mostrar = !!(s && s.precios && s.precios.mostrar);
  if (!mostrar) { delete v.precio; delete v.precioAntes; }
  if (p.existencia === 0) v.agotado = true; delete v.existencia;
  v.fotos = (p.fotos || []).map(f => (typeof f === "string" ? f : f.src));
  if (p.pagoLiga) { const pr = pagoProveedor(p.pagoLiga); if (!(pr && apps[pr] && apps[pr].activo)) delete v.pagoLiga; }
  if (p.mercadoLibre && !(apps.mercadoLibre && apps.mercadoLibre.activo)) delete v.mercadoLibre;
  return v;
}

let sitio = cfg.sitio || {}, categorias = cfg.categorias || [], crudos = cfg.productos || [];
if (previa) {
  try {
    const b = JSON.parse(sessionStorage.getItem("editar-todo:" + cfg.slug) || "null");
    if (b && esObj(b.sitio)) {
      sitio = sitioPublico(b.sitio);
      if (Array.isArray(b.categorias)) categorias = b.categorias;
      if (Array.isArray(b.productos)) crudos = b.productos.filter(p => p.activo !== false).map(p => productoPublico(p, b.sitio));
    }
  } catch {}
}
const N = sitio.negocio || {}, D = sitio.diseno || {}, apps = sitio.apps || {};

/* ---- productos listos para las plantillas ---- */
const num = v => (typeof v === "number" && v > 0 ? v : null);
const productos = crudos.map(p => {
  const specsLista = (p.specs || []).map(x => [x.k, x.v]);
  const etiquetas = [...new Set([...(p.etiquetas || []), ...(p.nuevo ? ["nuevo"] : [])])];
  return {
    id: p.id, nombre: p.nombre, categoria: p.cat, orden: p.orden, foto: fotoSegura(p.foto), fotos: (p.fotos || []).map(fotoSegura).filter(Boolean),
    descripcion: p.descripcion || "", precio: num(p.precio), precioAntes: num(p.precioAntes), variantes: p.variantes || [], colores: (p.variantes || []).map(v => v.nombre),
    etiquetas, specs: Object.fromEntries(specsLista), specsLista, modelo: p.sku || "", codigo: p.sku || "", piezasPorCaja: p.piezasCaja || 0, minimo: p.minimo || 0,
    agotado: !!p.agotado, pagoLiga: p.pagoLiga ? ligaSegura(p.pagoLiga) : "", mercadoLibre: p.mercadoLibre ? ligaSegura(p.mercadoLibre) : ""
  };
});
const prod = id => productos.find(p => p.id === id);

/* ---- utilidades ---- */
const tel = String(N.whatsapp || "").replace(/\D/g, "");
const wa = msg => `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
const fmt = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dinero = n => fmt.format(n);
const telBonito = () => { const d = tel.replace(/^521?(?=\d{10}$)/, ""); return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : d; };
const lum = hex => { const n = parseInt(String(hex).slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255].map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0); };
const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const ink = hex => (contraste(hex, "#ffffff") >= contraste(hex, "#0b0c0e") ? "#ffffff" : "#0b0c0e");
const resalta = (s, cls) => esc(s).replace(/\*(.+?)\*/g, cls ? `<span class="${cls}">$1</span>` : "<em>$1</em>");
const ligaProducto = id => `${location.origin}${raiz}/p/${encodeURIComponent(id)}`;

/* ---- letras: la de la plantilla, elegante o redonda ---- */
const FUENTES = {
  elegante: { url: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500..900&family=Manrope:wght@400..800&display=swap", titulo: '"Fraunces",Georgia,serif', cuerpo: '"Manrope",system-ui,sans-serif' },
  redonda: { url: "https://fonts.googleapis.com/css2?family=Nunito:wght@400..900&display=swap", titulo: '"Nunito",system-ui,sans-serif', cuerpo: '"Nunito",system-ui,sans-serif' }
};
function fuentes() {
  const f = FUENTES[D.tipografia];
  if (!f) return;
  const l = document.createElement("link"); l.rel = "stylesheet"; l.href = f.url; document.head.appendChild(l);
  const st = document.documentElement.style; st.setProperty("--titulo", f.titulo); st.setProperty("--cuerpo", f.cuerpo);
  document.documentElement.dataset.letra = D.tipografia;
}

/* ---- secciones: orden y apagadas. mapa = { clave: elemento } (todas en el mismo contenedor) ---- */
function secciones(mapa) {
  const orden = (D.secciones || []).filter(x => mapa[x.k]);
  const todas = Object.keys(mapa).filter(k => mapa[k]);
  const lista = [...orden, ...todas.filter(k => !orden.some(x => x.k === k)).map(k => ({ k, visible: true }))];
  const els = lista.map(x => mapa[x.k]);
  if (!els.length) return;
  const padre = els[0].parentNode;
  const marca = document.createComment("secciones");
  const primero = [...padre.children].find(c => els.includes(c));
  padre.insertBefore(marca, primero);
  for (const x of lista) { const el = mapa[x.k]; if (!x.visible) el.hidden = true; padre.insertBefore(el, marca); }
  marca.remove();
}
const visible = k => { const x = (D.secciones || []).find(s => s.k === k); return !x || x.visible; };

/* ---- estadísticas (solo contadores; nada en la vista previa) ---- */
function evento(tipo, productoId) {
  if (previa || !cfg.slug) return;
  try { fetch(`/api/tienda/${encodeURIComponent(cfg.slug)}/evento`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(productoId ? { tipo, productoId } : { tipo }) }).catch(() => {}); } catch {}
}
function avisarApps(nombre) {
  try { if (window.fbq) window.fbq("track", nombre); } catch {}
  try { if (window.gtag) window.gtag("event", nombre === "Contact" ? "generate_lead" : "begin_checkout"); } catch {}
  try { if (window.ttq) window.ttq.track(nombre === "Contact" ? "Contact" : "InitiateCheckout"); } catch {}
}

/* ---- "Pagar ahora" (liga de Mercado Pago o Stripe que pegó el dueño) ---- */
function pagar(p, clase = "btn") {
  if (!p || !p.pagoLiga) return "";
  const pr = pagoProveedor(p.pagoLiga);
  return `<a class="${esc(clase)} t-pagar" href="${esc(p.pagoLiga)}" target="_blank" rel="noopener" data-pagar="${esc(p.id)}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>Pagar ahora${pr === "mercadoPago" ? " · Mercado Pago" : pr === "stripe" ? " · tarjeta" : ""}</a>`;
}
const mercadoLibre = p => (p && p.mercadoLibre) || (apps.mercadoLibre && ligaSegura(apps.mercadoLibre.url)) || "";

/* ---- franja de promoción, botón de WhatsApp flotante, políticas ---- */
const ICO_WA = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.3-.3.6-.3.8-.3h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>';
const POLITICAS = [["envio", "Envíos"], ["devoluciones", "Cambios y devoluciones"], ["privacidad", "Aviso de privacidad"]];
const pag = sitio.paginas || {};
const hayPoliticas = () => POLITICAS.some(([k]) => pag[k]);
function estilos() {
  const st = document.createElement("style");
  st.textContent = `
.t-franja{position:relative;z-index:41;display:flex;align-items:center;justify-content:center;gap:10px;min-height:36px;padding:7px 44px 7px 16px;background:var(--franja-bg,#0b0c0e);color:var(--franja-ink,#fff);font:600 13px/1.3 var(--cuerpo,system-ui,sans-serif);text-align:center}
.t-franja button{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:32px;height:32px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:16px;cursor:pointer}
.t-wa{position:fixed;right:16px;bottom:calc(var(--wa-abajo,18px) + env(safe-area-inset-bottom));z-index:46;display:grid;place-items:center;width:58px;height:58px;border-radius:50%;background:#1fa855;color:#fff;box-shadow:0 14px 30px -10px rgb(0 0 0/.55),0 0 0 4px rgb(31 168 85/.18);transition:transform .2s}
.t-wa:hover{transform:scale(1.06)}.t-wa svg{width:30px;height:30px}
.t-pol{border:0;padding:0;border-radius:24px;width:min(640px,calc(100% - 24px));max-height:86dvh;background:var(--pol-bg,#fff);color:var(--pol-ink,#111);box-shadow:0 30px 80px -20px rgb(0 0 0/.5)}
.t-pol::backdrop{background:rgb(5 6 8/.55);backdrop-filter:blur(4px)}
.t-pol .c{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px;border-bottom:1px solid var(--pol-line,#e5e5e5)}
.t-pol h2{margin:0;font:800 22px/1.1 var(--titulo,system-ui,sans-serif);letter-spacing:-.02em}
.t-pol .x{width:40px;height:40px;border-radius:50%;border:1px solid var(--pol-line,#e5e5e5);background:transparent;color:inherit;font-size:16px;cursor:pointer}
.t-pol .b{padding:18px 20px 26px;overflow:auto;max-height:calc(86dvh - 80px);white-space:pre-line;line-height:1.6;color:var(--pol-mute,#444)}
.t-pol-links{display:flex;flex-wrap:wrap;gap:6px 16px}
.t-pol-links button{border:0;background:none;padding:0;color:inherit;font:inherit;text-decoration:underline;text-underline-offset:3px;cursor:pointer;opacity:.85}
.t-agotado{opacity:.55;filter:grayscale(.6)}
.t-cobro-btn svg{width:20px;height:20px;flex:none}
.t-cobro-btn[disabled]{opacity:.45;cursor:not-allowed;transform:none!important;box-shadow:none!important}
.t-cobro-ayuda{margin:0;font-size:12.5px;line-height:1.35;color:var(--pol-mute,#555);text-align:center}
dialog.t-cobro{--c-p:var(--cobro-p,#2f6bff);--c-pi:var(--cobro-p-ink,#fff);--c-r:var(--cobro-r,24px);--c-r2:var(--cobro-r2,14px);--c-b:var(--cobro-borde,1px solid var(--pol-line,#e5e5e5));
  border:var(--c-b);padding:0;margin:auto 0 0;width:100%;max-width:none;max-height:94dvh;border-radius:var(--c-r) var(--c-r) 0 0;background:var(--pol-bg,#fff);color:var(--pol-ink,#111);
  box-shadow:var(--cobro-sombra,0 -20px 60px -20px rgb(0 0 0/.45));overflow:hidden;opacity:1;transform:none;font:16px/1.45 var(--cuerpo,inherit)}
dialog.t-cobro[open]{display:flex;flex-direction:column;animation:tc-sube .32s cubic-bezier(.2,.8,.2,1)}
dialog.t-cobro::backdrop{background:rgb(5 6 8/.55);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
@keyframes tc-sube{from{transform:translateY(40px);opacity:0}}
@media (min-width:700px){dialog.t-cobro{margin:auto;width:min(520px,calc(100% - 32px));max-height:90dvh;border-radius:var(--c-r);box-shadow:var(--cobro-sombra,0 40px 90px -30px rgb(0 0 0/.55))}}
.tc-cab{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 18px 14px;border-bottom:1px solid var(--pol-line,#e5e5e5)}
.tc-kick{display:inline-flex;align-items:center;gap:6px;font:700 11.5px/1 var(--cuerpo,inherit);letter-spacing:.14em;text-transform:uppercase;color:var(--pol-mute,#555)}
.tc-kick svg{width:14px;height:14px}
.tc-cab h2{margin:8px 0 0;font:800 26px/1.05 var(--titulo,inherit);letter-spacing:-.03em}
.tc-x{flex:none;width:42px;height:42px;border-radius:50%;border:1px solid var(--pol-line,#e5e5e5);background:transparent;color:inherit;font-size:16px;cursor:pointer}
.tc-cuerpo{overflow:auto;padding:14px 18px 6px;display:grid;gap:14px;overscroll-behavior:contain;flex:1}
.tc-prueba{margin:0;padding:10px 12px;border-radius:var(--c-r2);background:#fff4cc;color:#5c4300;font-size:13.5px;font-weight:600;border:1px dashed #d9b84a}
.tc-res{border-radius:var(--c-r2);background:color-mix(in srgb,var(--pol-ink,#111) 5%,transparent);padding:4px 14px}
.tc-ln{display:grid;grid-template-columns:1fr auto;gap:2px 12px;padding:10px 0;border-bottom:1px solid color-mix(in srgb,var(--pol-line,#ddd) 80%,transparent);font-size:14.5px}
.tc-ln b{font-weight:600;min-width:0;overflow-wrap:anywhere}.tc-ln small{grid-column:1;color:var(--pol-mute,#555);font-size:12.5px}
.tc-ln span{grid-row:1/3;grid-column:2;align-self:center;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.tc-tot{display:flex;justify-content:space-between;align-items:baseline;padding:12px 0 10px}
.tc-tot span{font-size:13px;color:var(--pol-mute,#555);font-weight:600}.tc-tot b{font:800 26px/1 var(--titulo,inherit);letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.tc-f{display:grid;gap:12px}
.tc-f label{display:grid;gap:6px;font-size:13px;font-weight:600}
.tc-f label small{font-weight:400;color:var(--pol-mute,#555)}
.tc-f input,.tc-f textarea{width:100%;min-height:48px;border-radius:var(--c-r2);border:1px solid var(--pol-line,#ddd);background:var(--pol-bg,#fff);color:inherit;padding:11px 14px;font:400 16px/1.35 var(--cuerpo,inherit)}
.tc-f textarea{min-height:76px;resize:vertical}
.tc-f input:focus,.tc-f textarea:focus{outline:none;border-color:var(--c-p);box-shadow:0 0 0 3px color-mix(in srgb,var(--c-p) 22%,transparent)}
.tc-f [aria-invalid=true]{border-color:#d33a2c}
.tc-seg{display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:4px;border-radius:calc(var(--c-r2) + 2px);background:color-mix(in srgb,var(--pol-ink,#111) 7%,transparent)}
.tc-seg label{position:relative;display:block}
.tc-seg input{position:absolute;opacity:0;width:1px;height:1px}
.tc-seg span{display:grid;place-items:center;min-height:42px;border-radius:var(--c-r2);font-size:14px;font-weight:600;text-align:center;padding:4px 6px;cursor:pointer}
.tc-seg input:checked+span{background:var(--pol-bg,#fff);box-shadow:0 1px 0 rgb(0 0 0/.04),0 6px 16px -8px rgb(0 0 0/.35)}
.tc-seg input:focus-visible+span{outline:3px solid var(--c-p)}
.tc-err{margin:0;min-height:0;color:#d33a2c;font-weight:600;font-size:14px}
.tc-err:empty{display:none}
.tc-pie{display:grid;gap:10px;padding:12px 18px calc(16px + env(safe-area-inset-bottom));border-top:1px solid var(--pol-line,#e5e5e5)}
.tc-pagar{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:12px;min-height:58px;padding:7px 16px 7px 8px;border-radius:var(--c-r2);border:1.5px solid var(--c-p);background:transparent;color:inherit;text-align:left;cursor:pointer;transition:transform .15s,box-shadow .2s}
.tc-pagar:first-child{background:var(--c-p);color:var(--c-pi);box-shadow:0 14px 30px -16px var(--c-p)}
.tc-pagar:active{transform:translateY(1px)}
.tc-pagar[disabled]{opacity:.5;cursor:progress}
.tc-pagar .m{display:grid;place-items:center;width:42px;height:42px;border-radius:calc(var(--c-r2) - 2px);font:800 14px/1 var(--cuerpo,inherit);flex:none}
.tc-pagar.mercadopago .m{background:#009ee3;color:#fff}.tc-pagar.stripe .m{background:#635bff;color:#fff}
.tc-pagar .m svg{width:24px;height:24px}
.tc-pagar b{display:block;font-size:15.5px;line-height:1.2}.tc-pagar small{display:block;font-size:12.5px;opacity:.78;line-height:1.25;margin-top:2px}
.tc-pagar .monto{font:800 17px/1 var(--titulo,inherit);font-variant-numeric:tabular-nums;white-space:nowrap}
.tc-seguro{display:flex;gap:8px;align-items:flex-start;margin:2px 0 0;font-size:12.5px;line-height:1.4;color:var(--pol-mute,#555)}
.tc-seguro svg{width:16px;height:16px;flex:none;margin-top:1px}
@media (max-width:460px){.tc-pie{gap:8px;padding-top:10px}.tc-pagar small{font-size:12px}.tc-seguro{font-size:12px}}
@media (prefers-reduced-motion:reduce){.t-wa,dialog.t-cobro[open]{transition:none;animation:none}}`;
  document.head.appendChild(st);
}
function franja(antesDe) {
  if (!N.aviso) return;
  const k = "franja:" + cfg.slug + ":" + N.aviso;
  try { if (!previa && sessionStorage.getItem(k)) return; } catch {}
  const d = document.createElement("div");
  d.className = "t-franja"; d.setAttribute("role", "note");
  d.innerHTML = `<span>${esc(N.aviso)}</span><button type="button" aria-label="Cerrar aviso">✕</button>`;
  d.querySelector("button").onclick = () => { d.remove(); try { sessionStorage.setItem(k, "1"); } catch {} };
  (antesDe || document.body.firstElementChild).before(d);
}
function botonWhatsApp(abajo) {
  if (!(apps.whatsappFlotante && apps.whatsappFlotante.activo) || !tel) return;
  const a = document.createElement("a");
  a.className = "t-wa"; a.target = "_blank"; a.rel = "noopener";
  a.href = wa(apps.whatsappFlotante.mensaje || `Hola ${N.nombre || ""}, vi su tienda en línea y quiero información.`);
  a.setAttribute("aria-label", "Escríbenos por WhatsApp"); a.innerHTML = ICO_WA;
  if (abajo) a.style.setProperty("--wa-abajo", abajo);
  document.body.appendChild(a);
}
function politicasHTML() {
  return hayPoliticas() ? `<div class="t-pol-links">${POLITICAS.filter(([k]) => pag[k]).map(([k, t]) => `<button type="button" data-politica="${k}">${t}</button>`).join("")}</div>` : "";
}
function abrirPolitica(k) {
  const t = POLITICAS.find(x => x[0] === k); if (!t || !pag[k]) return;
  let d = document.getElementById("t-pol");
  if (!d) { d = document.createElement("dialog"); d.id = "t-pol"; d.className = "t-pol"; document.body.appendChild(d); d.addEventListener("click", e => { if (e.target === d || e.target.closest(".x")) d.close(); }); }
  d.innerHTML = `<div class="c"><h2>${esc(t[1])}</h2><button class="x" type="button" aria-label="Cerrar">✕</button></div><div class="b">${esc(pag[k])}</div>`;
  d.showModal();
}

/* ---- "Pagar con tarjeta": todo el carrito con Mercado Pago o Stripe ----
   Aquí solo se manda qué productos y cuántos: el servidor recalcula precios, existencia y mínimos.
   El total que se ve es solo para el cliente; el que se cobra lo pone el servidor. */
const METODOS = (cfg.cobro && Array.isArray(cfg.cobro.metodos) ? cfg.cobro.metodos : []).filter(m => m && (m.id === "mercadopago" || m.id === "stripe"));
const cobroActivo = METODOS.length > 0 && !!(sitio.precios && sitio.precios.mostrar);
const ICO_TARJETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/></svg>';
const ICO_CANDADO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
const INFO_METODO = {
  mercadopago: { m: "MP", t: "Mercado Pago", d: "Tarjeta, débito o tu saldo" },
  stripe: { m: ICO_TARJETA, t: "Tarjeta de crédito o débito", d: "Visa · Mastercard · Amex" }
};
const LLAVE_DATOS = "cobro-datos:" + cfg.slug;
const hostPago = u => { try { const x = new URL(u); return x.protocol === "https:" && (/(^|\.)mercadopago\.com(\.mx)?$/.test(x.hostname) || x.hostname === "checkout.stripe.com"); } catch { return false; } };
function botonCobro(clase = "btn", texto = "Pagar con tarjeta") {
  return cobroActivo ? `<button type="button" class="${esc(clase)} t-cobro-btn" data-cobro>${ICO_TARJETA}<span>${esc(texto)}</span></button>` : "";
}
let dlgCobro = null, opCobro = null;
// op = { items: [{ id, variante?, cantidad }], lineas: [{ t, d, s }], total, cliente: { nombre, entrega, direccion, nota }, desde: <dialog>, avisar }
function abrirCobro(op) {
  if (!cobroActivo || !op || !Array.isArray(op.items) || !op.items.length) return;
  opCobro = op;
  if (op.desde && op.desde.open) op.desde.close();
  if (!dlgCobro) {
    dlgCobro = document.createElement("dialog"); dlgCobro.className = "t-cobro"; dlgCobro.setAttribute("aria-labelledby", "tc-titulo");
    document.body.appendChild(dlgCobro);
    dlgCobro.addEventListener("click", e => { if (e.target === dlgCobro || e.target.closest(".tc-x")) dlgCobro.close(); const b = e.target.closest("[data-metodo]"); if (b) pagarCon(b.dataset.metodo); });
    dlgCobro.addEventListener("change", e => { if (e.target.name === "entrega") dlgCobro.querySelector(".tc-dir").hidden = e.target.value !== "envio"; });
  }
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(LLAVE_DATOS) || "{}") || {}; } catch {}
  const c = { ...guardado, ...Object.fromEntries(Object.entries(op.cliente || {}).filter(([, v]) => v)) };
  const entrega = c.entrega === "recoger" ? "recoger" : "envio";
  const total = typeof op.total === "number" ? op.total : 0, prueba = METODOS.some(m => m.prueba);
  const nombres = METODOS.map(m => (m.id === "mercadopago" ? "Mercado Pago" : "Stripe")).join(" o ");
  dlgCobro.innerHTML = `<div class="tc-cab"><div><span class="tc-kick">${ICO_CANDADO}Pago seguro</span><h2 id="tc-titulo">Pagar con tarjeta</h2></div><button type="button" class="tc-x" aria-label="Cerrar">✕</button></div>
  <div class="tc-cuerpo">
    ${prueba ? `<p class="tc-prueba">Modo prueba: esta tienda está probando sus pagos. No se cobra dinero real.</p>` : ""}
    <div class="tc-res">${(op.lineas || []).map(l => `<div class="tc-ln"><b>${esc(l.t)}</b>${l.d ? `<small>${esc(l.d)}</small>` : ""}<span>${typeof l.s === "number" ? dinero(l.s) : ""}</span></div>`).join("")}<div class="tc-tot"><span>Total a pagar</span><b>${dinero(total)}</b></div></div>
    <form class="tc-f" novalidate autocomplete="on">
      <label>Tu nombre<input name="nombre" autocomplete="name" maxlength="60" required value="${esc(c.nombre || "")}" placeholder="Nombre y apellido"></label>
      <label>WhatsApp o teléfono<input name="telefono" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required value="${esc(c.telefono || "")}" placeholder="10 números"></label>
      <div class="tc-seg" role="radiogroup" aria-label="Entrega"><label><input type="radio" name="entrega" value="envio" ${entrega === "envio" ? "checked" : ""}><span>Envío a domicilio</span></label><label><input type="radio" name="entrega" value="recoger" ${entrega === "recoger" ? "checked" : ""}><span>Recoger en tienda</span></label></div>
      <label class="tc-dir" ${entrega === "envio" ? "" : "hidden"}>Dirección de entrega<textarea name="direccion" rows="2" maxlength="200" autocomplete="street-address" placeholder="Calle y número, colonia, ciudad y código postal">${esc(c.direccion || "")}</textarea></label>
      <label>Nota <small>(opcional)</small><input name="nota" maxlength="300" value="${esc(c.nota || "")}" placeholder="Horario, referencias, factura…"></label>
    </form>
    <p class="tc-err" role="alert"></p>
  </div>
  <div class="tc-pie">${METODOS.map(m => { const i = INFO_METODO[m.id], bajo = m.id === "stripe" && total < 10; return `<button type="button" class="tc-pagar ${m.id}" data-metodo="${m.id}" ${bajo ? "disabled" : ""}><span class="m">${i.m}</span><span><b>${i.t}</b><small>${bajo ? "Con tarjeta (Stripe) es desde $10" : i.d}</small></span><span class="monto">${dinero(total)}</span></button>`; }).join("")}
    <p class="tc-seguro">${ICO_CANDADO}<span>Pagas en la página segura de ${nombres}: la tienda nunca ve tu tarjeta.</span></p></div>`;
  dlgCobro.showModal();
  avisarApps("Pagar");
}
async function pagarCon(metodo) {
  const f = dlgCobro.querySelector(".tc-f"), err = dlgCobro.querySelector(".tc-err"), d = Object.fromEntries(new FormData(f));
  const marca = (n, malo) => { const el = f.elements[n]; if (el) el.setAttribute("aria-invalid", malo ? "true" : "false"); return malo; };
  const tel = String(d.telefono || "").replace(/[\s()+.-]/g, "");
  const fallas = [marca("nombre", String(d.nombre || "").trim().length < 2) && "tu nombre", marca("telefono", !/^\d{10,13}$/.test(tel)) && "tu WhatsApp (10 números)",
    d.entrega === "envio" && marca("direccion", String(d.direccion || "").trim().length < 5) && "la dirección de entrega"].filter(Boolean);
  if (fallas.length) { err.textContent = "Falta " + fallas.join(", ") + "."; f.querySelector("[aria-invalid=true]")?.focus(); return; }
  if (previa) { err.textContent = "En la vista previa no se cobra. Así lo verán tus clientes."; return; }
  const cliente = { nombre: d.nombre.trim(), telefono: d.telefono.trim(), entrega: d.entrega === "recoger" ? "recoger" : "envio", direccion: d.entrega === "envio" ? String(d.direccion || "").trim() : "", nota: String(d.nota || "").trim() };
  try { localStorage.setItem(LLAVE_DATOS, JSON.stringify({ nombre: cliente.nombre, telefono: cliente.telefono, direccion: cliente.direccion })); } catch {}
  const botones = [...dlgCobro.querySelectorAll("[data-metodo]")], b = botones.find(x => x.dataset.metodo === metodo), antes = b.innerHTML;
  botones.forEach(x => x.disabled = true); err.textContent = "";
  b.querySelector("b").textContent = "Abriendo el pago seguro…";
  try {
    const r = await fetch(`/api/tienda/${encodeURIComponent(cfg.slug)}/pedido`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: opCobro.items, cliente, metodo }) });
    let j = {}; try { j = await r.json(); } catch {}
    if (r.ok && j.url && hostPago(j.url)) { location.assign(j.url); return; }
    err.textContent = r.status === 429 ? "Muchos intentos seguidos. Espera unos minutos o manda tu pedido por WhatsApp." : (j.error || "No pudimos abrir el pago. Intenta otra vez o pide por WhatsApp.");
  } catch { err.textContent = "Sin conexión. Revisa tu internet e intenta otra vez."; }
  b.innerHTML = antes; botones.forEach(x => { x.disabled = x.dataset.metodo === "stripe" && (opCobro.total || 0) < 10; });
}

/* ---- app instalable ---- */
function registrarSW() {
  if (previa || !("serviceWorker" in navigator) || !/^https?:/.test(location.protocol)) return;
  navigator.serviceWorker.register(raiz + "/sw.js", { scope: raiz + "/" }).catch(() => {});
}
function instalar(boton) {
  if (!boton || previa) return;
  let pi; addEventListener("beforeinstallprompt", e => { e.preventDefault(); pi = e; boton.hidden = false; });
  boton.addEventListener("click", async () => { if (!pi) return; pi.prompt(); await pi.userChoice; pi = null; boton.hidden = true; });
}

/* ---- compartir un producto (con su liga que trae vista previa) ---- */
async function compartir(p, avisar) {
  const url = p ? ligaProducto(p.id) : location.origin + raiz + "/";
  const data = { title: p ? `${p.nombre} · ${N.nombre}` : N.nombre, text: p ? `${p.nombre} en ${N.nombre}` : (N.lema || N.nombre), url };
  try {
    if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(url); avisar && avisar("Liga copiada"); }
    evento("compartir", p && p.id);
  } catch {}
}

/* ---- arranque común: lo llama cada plantilla al final ---- */
function montar(op = {}) {
  estilos(); fuentes();
  franja(op.franjaAntesDe);
  botonWhatsApp(op.waAbajo);
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href]");
    if (a && /^https:\/\/wa\.me\//.test(a.href)) { evento("whatsapp"); avisarApps("Contact"); }
    if (a && a.dataset.pagar) avisarApps("Pagar");
    const pol = e.target.closest("[data-politica]"); if (pol) abrirPolitica(pol.dataset.politica);
  });
  if (previa) {
    // en la vista previa las ligas no salen de la página
    document.addEventListener("click", e => { const a = e.target.closest("a[target=_blank]"); if (a) { e.preventDefault(); op.avisar && op.avisar("En la vista previa las ligas no se abren"); } }, true);
  }
  evento("visita");
  registrarSW();
  if (op.instalar) instalar(op.instalar);
  if (cfg.productoNoDisponible && op.avisar) setTimeout(() => op.avisar("Ese producto ya no está disponible"), 400);
}

window.Tienda = {
  cfg, previa, raiz, sitio, negocio: N, diseno: D, apps, categorias, productos, prod, esc, wa, tel, telBonito, dinero, ink, contraste, lum, resalta,
  secciones, visible, evento, pagar, mercadoLibre, politicasHTML, abrirPolitica, hayPoliticas, compartir, ligaProducto, montar, ICO_WA,
  cobro: { activo: cobroActivo, metodos: METODOS, boton: botonCobro, abrir: abrirCobro },
  modo: D.modo || "auto", colores: { principal: D.principal || "#2f6bff", acento: D.acento || "#d4ff3a" }
};
})();
