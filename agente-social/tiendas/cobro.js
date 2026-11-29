// COBRO CON TARJETA (fase B): el cliente paga todo su carrito con Mercado Pago (Checkout Pro) o Stripe (Checkout).
// Solo en las plantillas nuevas (vitrina-tech, mayorista, producto-estrella). La Caja (VTL) no cobra.
//
// Reglas que no se rompen:
// - Las claves secretas de cada tienda se guardan CIFRADAS (AES-256-GCM) con una llave que sale de la variable
//   TIENDAS_SECRETO (Render → Environment → Generate). Sin ella (o con menos de 32 letras) no se guarda ninguna clave.
// - Las claves nunca salen: ni en el panel, ni en la página, ni en los registros. Solo «guardada · termina en 1234».
// - El servidor arma el total con lo que hay guardado (precio, variantes, existencia, cajas y mínimos):
//   el navegador solo dice qué productos y cuántos. Con precios ocultos no hay cobro con tarjeta.
// - Un pedido se marca pagado solo cuando el proveedor lo confirma al PREGUNTARLE (aviso automático o página de
//   regreso): nunca se cree lo que diga el aviso ni el navegador. Ya pagado no se repite (la existencia baja una vez).
//
// Rutas (las conecta tienda.js):
//   POST /api/tienda/:slug/pedido                       el cliente crea su pedido y recibe la liga de pago
//   GET  /api/tienda/:slug/pedido/:id?k=…               estado de su pedido (vuelve a preguntar al proveedor)
//   POST /api/tienda/:slug/webhook/mercadopago|stripe   avisos automáticos de los proveedores
//   GET  /tienda/:slug/pedido/:id?k=…                   página de regreso (tiendas/temas/pedido.html)
//   Dueño (con PIN): GET /cobro · PUT|DELETE /cobro/:proveedor · POST /cobro/:proveedor/probar
//                    GET /pedidos · PATCH /pedidos/:id · POST /pedidos/:id/revisar
const crypto = require('crypto');
const sitioJS = require('./sitio');

const PROVEEDORES = ['mercadopago', 'stripe'];
const NOMBRE = { mercadopago: 'Mercado Pago', stripe: 'Stripe' };
const MIN_SECRETO = 32;
const FALTA_SECRETO = 'Falta activar el cobro en Render: agrega la variable TIENDAS_SECRETO (usa el botón Generate)';
const RE_CLAVE = { mercadopago: /^(APP_USR|TEST)-[A-Za-z0-9_-]{20,250}$/, stripe: /^(sk|rk)_(live|test)_[A-Za-z0-9]{10,250}$/ };
const AYUDA_CLAVE = { mercadopago: 'Esa no parece un Access Token de Mercado Pago (empieza con APP_USR- o TEST-)', stripe: 'Esa no parece una clave secreta de Stripe (empieza con sk_live_, sk_test_, rk_live_ o rk_test_)' };
const RE_FIRMA_MP = /^[A-Za-z0-9]{16,128}$/;
const esPrueba = (prov, k) => (prov === 'mercadopago' ? k.startsWith('TEST-') : /^(sk|rk)_test_/.test(k));

const ESTADOS = ['pendiente', 'pagado', 'enviado', 'entregado', 'cancelado'];
const AVANCE = { pagado: ['enviado', 'entregado'], enviado: ['entregado'], pendiente: ['cancelado'] };
const RE_PEDIDO = /^P-[2-9A-HJKMNP-Z]{5}$/;
const ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const MAX_PEDIDOS = 1000, DIAS_PENDIENTE = 7, DIAS_CANCELADO = 30, MAX_LINEAS = 50;
const MAX_TOTAL = 99999999; // centavos (≈ $1 millón): el máximo que acepta Stripe por pago
const MIN_STRIPE = 1000;    // Stripe cobra en MXN desde $10

// Dirección de los proveedores. Las variables TIENDAS_MP_API / TIENDAS_STRIPE_API existen SOLO para pruebas
// locales (un servidor falso en esta misma máquina): cualquier otra cosa se ignora y se usa el real.
function apiBase(prov) {
  const real = prov === 'stripe' ? 'https://api.stripe.com' : 'https://api.mercadopago.com';
  const v = String(process.env[prov === 'stripe' ? 'TIENDAS_STRIPE_API' : 'TIENDAS_MP_API'] || '').replace(/\/+$/, '');
  return v && /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/.test(v) ? v : real;
}

// ---------- cifrado de las claves ----------
let llaveCache = null;
function llave() {
  const s = String(process.env.TIENDAS_SECRETO || '');
  if (s.length < MIN_SECRETO) return null;
  if (!llaveCache || llaveCache.s !== s) llaveCache = { s, k: crypto.scryptSync(s, 'tiendas-cobro:v1', 32) };
  return llaveCache.k;
}
const secretoListo = () => !!llave();
// aad = la tienda y el proveedor: una clave cifrada no sirve si alguien la copia a otra tienda
function cifrar(texto, aad) {
  const k = llave();
  if (!k) throw new Error('sin TIENDAS_SECRETO');
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  c.setAAD(Buffer.from(aad));
  const enc = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
  return { c: enc.toString('base64'), iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64') };
}
function descifrar(x, aad) {
  const k = llave();
  if (!k || !x || typeof x.c !== 'string') return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(x.iv, 'base64'));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(x.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(x.c, 'base64')), d.final()]).toString('utf8');
  } catch (e) { return null; }
}
const aadDe = (t, prov, que = 'clave') => `${t.slug}:${prov}:${que}`;
const cobroDe = (t) => (t.cobro && typeof t.cobro === 'object' && !Array.isArray(t.cobro) ? t.cobro : null);
const claveDe = (t, prov) => { const x = cobroDe(t) && t.cobro[prov]; return x ? descifrar(x, aadDe(t, prov)) : null; };

// ---------- utilidades ----------
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const cent = (n) => Math.round(Number(n) * 100);
const pesos = (c) => Math.round(c) / 100;
function igualSeguro(a, b) { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); }
const ahoraISO = () => new Date().toISOString();
function nuevoId(t) {
  for (let i = 0; i < 50; i++) {
    let s = 'P-';
    for (let j = 0; j < 5; j++) s += ALFA[crypto.randomInt(0, ALFA.length)];
    if (!(t.pedidos || []).some((o) => o.id === s)) return s;
  }
  throw new Error('sin id de pedido libre');
}
// Límite de peticiones (en memoria, por huella de IP o por tienda)
function limitador(max, ventana) {
  const m = new Map();
  return (k) => {
    const ahora = Date.now(), l = (m.get(k) || []).filter((x) => ahora - x < ventana);
    if (l.length >= max) { m.set(k, l); return false; }
    l.push(ahora); m.set(k, l);
    if (m.size > 20000) m.clear();
    return true;
  };
}
const limCrear = limitador(8, 10 * 60 * 1000), limEstado = limitador(60, 10 * 60 * 1000), limProbar = limitador(10, 10 * 60 * 1000), limAvisos = limitador(240, 10 * 60 * 1000);

// ---------- llamar al proveedor (con su clave; nunca se registra) ----------
async function llamar(prov, metodo, ruta, { token, json, form, idem, timeout = 12000 } = {}) {
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json', 'User-Agent': 'tiendas-cobro/1' };
  let body;
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) { headers['Content-Type'] = 'application/x-www-form-urlencoded'; body = form.toString(); }
  if (idem) headers[prov === 'stripe' ? 'Idempotency-Key' : 'X-Idempotency-Key'] = idem;
  let r;
  try { r = await fetch(apiBase(prov) + ruta, { method: metodo, headers, body, redirect: 'error', signal: AbortSignal.timeout(timeout) }); }
  catch (e) { return { ok: false, status: 0, j: null }; }
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  return { ok: r.ok, status: r.status, j };
}
// Para los registros: solo el motivo que da el proveedor (nunca la clave ni los datos del cliente)
const motivo = (j) => String((j && ((j.error && j.error.message) || j.message || j.error)) || '').replace(/(APP_USR|TEST)-[\w-]+|(sk|rk|pk)_(live|test)_\w+/g, '***').slice(0, 160);

// ---------- el pedido: todo se calcula con lo guardado ----------
// Devuelve { items, totalCent } o { error, codigo }
function armarPedido(t, si, items) {
  const mal = (codigo, error) => ({ codigo, error });
  if (!si || !si.precios || !si.precios.mostrar) return mal(400, 'Esta tienda no muestra precios en línea: manda tu pedido por WhatsApp');
  if (!Array.isArray(items) || !items.length) return mal(400, 'Tu carrito está vacío');
  if (items.length > MAX_LINEAS) return mal(400, `Tu carrito lleva más de ${MAX_LINEAS} productos distintos: pide por WhatsApp`);
  const caja = si.tema === 'mayorista';
  const maxCant = caja ? 9999 : 999;
  const lineas = new Map();
  for (const x of items) {
    if (!esObjeto(x) || Object.keys(x).some((k) => !['id', 'variante', 'cantidad'].includes(k))) return mal(400, 'Pedido no válido');
    if (typeof x.id !== 'string' || !/^[a-z0-9]{1,40}$/.test(x.id)) return mal(400, 'Pedido no válido');
    if (!Number.isInteger(x.cantidad) || x.cantidad < 1 || x.cantidad > maxCant) return mal(400, 'Cantidad no válida');
    const p = (t.productos || []).find((q) => q.id === x.id && q.activo !== false);
    if (!p) return mal(409, 'Un producto de tu carrito ya no está disponible. Revisa tu carrito.');
    const vs = Array.isArray(p.variantes) ? p.variantes : [];
    let variante = '';
    if (x.variante !== undefined && x.variante !== null && x.variante !== '') {
      if (typeof x.variante !== 'string' || !vs.some((v) => v.nombre === x.variante)) return mal(409, `La opción que elegiste de ${p.nombre} ya no está disponible`);
      variante = x.variante;
    } else if (vs.length) variante = vs[0].nombre;
    const k = p.id + '\u0000' + variante, l = lineas.get(k);
    if (l) l.cantidad += x.cantidad; else lineas.set(k, { p, variante, cantidad: x.cantidad });
  }
  const porProducto = new Map();
  for (const l of lineas.values()) {
    if (l.cantidad > maxCant) return mal(400, 'Cantidad no válida');
    if (l.p.existencia === 0) return mal(409, `${l.p.nombre} está agotado. Quítalo de tu carrito.`);
    if (!(typeof l.p.precio === 'number' && l.p.precio > 0)) return mal(400, `${l.p.nombre} no tiene precio en línea: pídelo por WhatsApp`);
    porProducto.set(l.p.id, (porProducto.get(l.p.id) || 0) + l.cantidad);
  }
  // existencia: nunca se dice el número, solo que no alcanza
  for (const [idp, n] of porProducto) {
    const p = t.productos.find((q) => q.id === idp);
    if (Number.isInteger(p.existencia) && n > p.existencia) return mal(409, `No tenemos suficientes de ${p.nombre}. Pide menos o escríbenos por WhatsApp.`);
  }
  // mayorista: por caja cerrada, con los mínimos de cada categoría y de cada producto (si el dueño los exige)
  if (caja && !(si.venta && si.venta.exigirMinimos === false)) {
    for (const c of t.categorias || []) {
      if (!(c.minimoCajas > 0)) continue;
      const n = [...porProducto].filter(([idp]) => t.productos.find((q) => q.id === idp).cat === c.id).reduce((a, [, v]) => a + v, 0);
      if (n > 0 && n < c.minimoCajas) return mal(400, `Te falta${c.minimoCajas - n === 1 ? '' : 'n'} ${c.minimoCajas - n} caja${c.minimoCajas - n === 1 ? '' : 's'} de ${c.nombre} para el mínimo`);
    }
    for (const [idp, n] of porProducto) {
      const p = t.productos.find((q) => q.id === idp);
      if (p.minimo > 1 && n < p.minimo) return mal(400, `${p.nombre} se pide desde ${p.minimo} cajas`);
    }
  }
  const out = [];
  let total = 0;
  for (const l of lineas.values()) {
    const piezas = caja ? (Number.isInteger(l.p.piezasCaja) && l.p.piezasCaja > 0 ? l.p.piezasCaja : 1) : 1;
    const unit = cent(l.p.precio) * piezas, sub = unit * l.cantidad;
    total += sub;
    out.push({ id: l.p.id, nombre: String(l.p.nombre).slice(0, 80), variante: l.variante, cantidad: l.cantidad, unidad: caja ? 'caja' : 'pieza', ...(caja ? { piezas } : {}), precioCent: unit, subtotalCent: sub });
  }
  if (total > MAX_TOTAL) return mal(400, 'El total pasa del máximo para pagar en línea: pide por WhatsApp');
  return { items: out, totalCent: total };
}

// Datos del cliente: solo lo necesario para entregar, con largo máximo
function validarCliente(c) {
  const mal = (error) => ({ error });
  if (!esObjeto(c) || Object.keys(c).some((k) => !['nombre', 'telefono', 'entrega', 'direccion', 'nota'].includes(k))) return mal('Datos no válidos');
  const tx = (v, max, multi) => (typeof v === 'string' ? sitioJS.textoPlano(v, multi) : v === undefined || v === null ? '' : null);
  const nombre = tx(c.nombre, 60), dir = tx(c.direccion), nota = tx(c.nota, 300, true);
  if (nombre === null || dir === null || nota === null || (c.telefono !== undefined && typeof c.telefono !== 'string')) return mal('Datos no válidos');
  if ([...nombre].length < 2 || [...nombre].length > 60) return mal('Escribe tu nombre');
  const tel = String(c.telefono || '').replace(/[\s()+.-]/g, '');
  if (!/^\d{10,13}$/.test(tel)) return mal('Escribe tu WhatsApp o teléfono (10 números)');
  if (!['envio', 'recoger'].includes(c.entrega)) return mal('Elige cómo quieres recibir tu pedido');
  if (c.entrega === 'envio' && [...dir].length < 5) return mal('Escribe la dirección de entrega');
  if ([...dir].length > 200) return mal('La dirección pasa de 200 letras');
  if ([...nota].length > 300) return mal('La nota pasa de 300 letras');
  return { cliente: { nombre, telefono: tel, entrega: c.entrega, direccion: c.entrega === 'envio' ? dir : '', nota } };
}

// ---------- lo que se muestra ----------
const itemVista = (i) => ({ id: i.id, nombre: i.nombre, variante: i.variante || '', cantidad: i.cantidad, unidad: i.unidad, ...(i.piezas ? { piezas: i.piezas } : {}), precio: pesos(i.precioCent), subtotal: pesos(i.subtotalCent) });
// Para el cliente (con su liga secreta): sin teléfono ni dirección
function vistaCliente(o) {
  const v = { id: o.id, fecha: o.fecha, estado: o.estado, pagoEstado: o.pagoEstado || '', metodo: o.metodo, prueba: !!o.prueba, items: o.items.map(itemVista), total: pesos(o.totalCent), moneda: 'MXN',
    entrega: o.cliente.entrega, nombre: o.cliente.nombre };
  if (o.pago) v.fechaPago = o.pago.fecha;
  if (o.estado === 'pendiente' && o.proveedor && o.proveedor.url && !['expirado'].includes(o.pagoEstado)) v.pagarUrl = o.proveedor.url;
  return v;
}
// Para el dueño (con PIN): todo menos la liga secreta del cliente
function vistaDueno(o) {
  return { id: o.id, fecha: o.fecha, estado: o.estado, pagoEstado: o.pagoEstado || '', metodo: o.metodo, prueba: !!o.prueba, items: o.items.map(itemVista), total: pesos(o.totalCent), moneda: 'MXN',
    cliente: { ...o.cliente }, pago: o.pago ? { id: o.pago.id, fecha: o.pago.fecha } : null, historial: o.historial || [], visto: o.visto !== false, pagoTardio: !!o.pagoTardio };
}

// ---------- limpieza: el registro de la tienda se queda chico ----------
function podar(t) {
  if (!Array.isArray(t.pedidos)) { t.pedidos = []; return; }
  const ahora = Date.now(), edad = (o) => ahora - Date.parse(o.fecha);
  t.pedidos = t.pedidos.filter((o) => !(o.estado === 'pendiente' && edad(o) > DIAS_PENDIENTE * 864e5) && !(o.estado === 'cancelado' && !o.pago && edad(o) > DIAS_CANCELADO * 864e5));
  if (t.pedidos.length > MAX_PEDIDOS) t.pedidos = t.pedidos.sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MAX_PEDIDOS);
}

// ---------- marcar pagado (una sola vez; la existencia baja una sola vez) ----------
function marcarPagado(t, o, pagoId) {
  if (o.estado !== 'pendiente' && o.estado !== 'cancelado') return false; // ya pagado (o enviado/entregado): nada cambia
  if (o.estado === 'cancelado') o.pagoTardio = true;
  o.estado = 'pagado'; o.pagoEstado = 'aprobado'; o.visto = false;
  o.pago = { id: String(pagoId).slice(0, 80), fecha: ahoraISO() };
  (o.historial = o.historial || []).push({ estado: 'pagado', fecha: o.pago.fecha });
  for (const i of o.items) {
    const p = (t.productos || []).find((q) => q.id === i.id);
    if (p && Number.isInteger(p.existencia)) p.existencia = Math.max(0, p.existencia - i.cantidad);
  }
  return true;
}

// Pagos de Mercado Pago y sesiones de Stripe: solo se aceptan si cuadran con el pedido guardado
const mpAcepta = (p, o) => esObjeto(p) && p.status === 'approved' && p.currency_id === 'MXN' && String(p.external_reference) === o.id && cent(p.transaction_amount) === o.totalCent;
const stAcepta = (s, o) => esObjeto(s) && s.object === 'checkout.session' && s.id === (o.proveedor && o.proveedor.sesion) && s.payment_status === 'paid' && s.currency === 'mxn'
  && s.amount_total === o.totalCent && esObjeto(s.metadata) && s.metadata.pedido === o.id;
const estadoMP = (st) => (st === 'approved' ? 'aprobado' : ['pending', 'in_process', 'authorized', 'in_mediation'].includes(st) ? 'en_proceso' : ['rejected', 'cancelled', 'refunded', 'charged_back'].includes(st) ? 'rechazado' : '');

// Pregunta al proveedor por el pedido. pista = id de pago de Mercado Pago que trae la liga de regreso.
// Devuelve true si el pedido cambió (para guardar).
async function verificar(t, o, pista) {
  if (o.estado !== 'pendiente' && o.estado !== 'cancelado') return false;
  const token = claveDe(t, o.metodo);
  if (!token) return false;
  if (o.metodo === 'stripe') {
    if (!o.proveedor || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(o.proveedor.sesion || '')) return false;
    const r = await llamar('stripe', 'GET', '/v1/checkout/sessions/' + o.proveedor.sesion, { token });
    if (!r.ok) return false;
    if (stAcepta(r.j, o)) return marcarPagado(t, o, r.j.payment_intent || r.j.id);
    const pe = r.j && r.j.status === 'expired' ? 'expirado' : r.j && r.j.status === 'complete' ? 'en_proceso' : '';
    if (pe && pe !== o.pagoEstado) { o.pagoEstado = pe; return true; }
    return false;
  }
  const pagos = [];
  if (/^\d{1,20}$/.test(String(pista || ''))) {
    const r = await llamar('mercadopago', 'GET', '/v1/payments/' + pista, { token });
    if (r.ok && r.j) pagos.push(r.j);
  }
  if (!pagos.some((p) => mpAcepta(p, o))) {
    const r = await llamar('mercadopago', 'GET', '/v1/payments/search?sort=date_created&criteria=desc&limit=20&external_reference=' + encodeURIComponent(o.id), { token });
    if (r.ok && r.j && Array.isArray(r.j.results)) pagos.push(...r.j.results);
  }
  const bueno = pagos.find((p) => mpAcepta(p, o));
  if (bueno) return marcarPagado(t, o, bueno.id);
  const nuestros = pagos.filter((p) => esObjeto(p) && String(p.external_reference) === o.id);
  const pe = nuestros.some((p) => estadoMP(p.status) === 'en_proceso') ? 'en_proceso' : nuestros.length && nuestros.every((p) => estadoMP(p.status) === 'rechazado') ? 'rechazado' : '';
  if (pe && pe !== o.pagoEstado) { o.pagoEstado = pe; return true; }
  return false;
}

// ---------- crear el pago en el proveedor ----------
const titulo = (i) => `${i.nombre}${i.variante ? ' · ' + i.variante : ''}${i.unidad === 'caja' ? ` (caja de ${i.piezas} pza${i.piezas === 1 ? '' : 's'})` : ''}`.slice(0, 120);
const hostOk = (u, hosts) => { try { const x = new URL(u); return x.protocol === 'https:' && !x.username && !x.password && !x.port && hosts.some((h) => (h.startsWith('.') ? x.hostname.endsWith(h) : x.hostname === h)); } catch (e) { return false; } };
const HOSTS_PAGO = { mercadopago: ['mercadopago.com.mx', '.mercadopago.com.mx', 'mercadopago.com', '.mercadopago.com'], stripe: ['checkout.stripe.com'] };
// Mercado Pago pide la fecha con su zona: hora del centro de México (sin horario de verano desde 2022)
const fechaMP = (ms) => new Date(ms - 6 * 3600e3).toISOString().replace('Z', '-06:00');

async function abrirPago(t, o, token, urls) {
  if (o.metodo === 'mercadopago') {
    const pref = {
      items: o.items.map((i) => ({ id: i.id, title: titulo(i), quantity: i.cantidad, unit_price: pesos(i.precioCent), currency_id: 'MXN' })),
      external_reference: o.id, metadata: { pedido: o.id, tienda: t.slug }, payer: { name: o.cliente.nombre },
      back_urls: { success: urls.regreso, failure: urls.regreso, pending: urls.regreso }, auto_return: 'approved',
      expires: true, expiration_date_from: fechaMP(Date.now() - 60e3), expiration_date_to: fechaMP(Date.now() + 3 * 864e5),
    };
    if (/^https:\/\//.test(urls.aviso)) pref.notification_url = urls.aviso; // Mercado Pago solo avisa a direcciones https
    const r = await llamar('mercadopago', 'POST', '/checkout/preferences', { token, json: pref, idem: `${t.slug}:${o.id}` });
    const url = r.ok && r.j && (o.prueba ? r.j.sandbox_init_point || r.j.init_point : r.j.init_point);
    if (!url || !hostOk(url, HOSTS_PAGO.mercadopago) || typeof r.j.id !== 'string') { console.error(`[cobro] ${t.slug} ${o.id}: Mercado Pago respondió ${r.status} al crear el pago ${motivo(r.j)}`); return null; }
    return { url, ref: { preferencia: r.j.id.slice(0, 120), url } };
  }
  const f = new URLSearchParams();
  f.set('mode', 'payment'); f.set('locale', 'es-419');
  f.set('success_url', urls.regreso + '&s={CHECKOUT_SESSION_ID}'); f.set('cancel_url', urls.regreso + '&cancelado=1');
  f.set('client_reference_id', o.id); f.set('metadata[pedido]', o.id); f.set('metadata[tienda]', t.slug); f.set('payment_intent_data[metadata][pedido]', o.id);
  o.items.forEach((i, n) => {
    f.set(`line_items[${n}][quantity]`, String(i.cantidad));
    f.set(`line_items[${n}][price_data][currency]`, 'mxn');
    f.set(`line_items[${n}][price_data][unit_amount]`, String(i.precioCent));
    f.set(`line_items[${n}][price_data][product_data][name]`, titulo(i));
  });
  const r = await llamar('stripe', 'POST', '/v1/checkout/sessions', { token, form: f, idem: `${t.slug}:${o.id}` });
  if (!r.ok || !r.j || !hostOk(r.j.url, HOSTS_PAGO.stripe) || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(r.j.id || '')) { console.error(`[cobro] ${t.slug} ${o.id}: Stripe respondió ${r.status} al crear el pago ${motivo(r.j)}`); return null; }
  return { url: r.j.url, ref: { sesion: r.j.id, url: r.j.url } };
}

// ---------- el módulo (tienda.js le pasa sus utilidades) ----------
function crear(d) {
  const { enviar, leerJSON, guardar, ipDe, baseDe, sitioDe, huella } = d;
  // https://host para las ligas absolutas: el dominio propio de la tienda, o la URL pública de Render (configurada)
  function bases(req, t) {
    const host = String(req.headers.host || '').toLowerCase().replace(/\.$/, ''), h = host.replace(/:\d+$/, '');
    const env = String(process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, '');
    if (t.dominio && /^[a-z0-9.-]{1,253}(:\d{1,5})?$/.test(host) && (h === t.dominio || (t.www !== false && h === 'www.' + t.dominio))) return { base: 'https://' + host, raiz: '', api: env || 'https://' + host };
    const base = env || baseDe(req);
    return { base, raiz: '/tienda/' + t.slug, api: base };
  }
  const urlsDe = (req, t, o, k) => { const b = bases(req, t); return { regreso: `${b.base}${b.raiz}/pedido/${o.id}?k=${k}`, aviso: `${b.api}/api/tienda/${t.slug}/webhook/${o.metodo}` }; };

  // Métodos que ve el cliente: clave guardada y legible, encendida, precios visibles y TIENDAS_SECRETO puesto
  function metodosPublicos(t, si) {
    if (!secretoListo() || !si || !si.precios || !si.precios.mostrar || !cobroDe(t)) return [];
    return PROVEEDORES.filter((p) => t.cobro[p] && t.cobro[p].mostrar !== false && claveDe(t, p)).map((p) => ({ id: p, prueba: !!t.cobro[p].prueba }));
  }
  const publicoCfg = (t, si) => ({ metodos: metodosPublicos(t, si) });
  const nuevos = (t) => (t.pedidos || []).filter((o) => o.estado === 'pagado' && o.visto === false).length;

  function vistaCobro(req, t) {
    const si = sitioDe(t), b = bases(req, t);
    const r = { listo: secretoListo(), aviso: secretoListo() ? '' : FALTA_SECRETO, preciosVisibles: !!si.precios.mostrar, publicos: metodosPublicos(t, si).map((x) => x.id),
      avisos: { mercadopago: `${b.api}/api/tienda/${t.slug}/webhook/mercadopago`, stripe: `${b.api}/api/tienda/${t.slug}/webhook/stripe` } };
    for (const p of PROVEEDORES) {
      const x = cobroDe(t) && t.cobro[p];
      r[p] = x ? { guardada: true, termina: x.ult4, prueba: !!x.prueba, mostrar: x.mostrar !== false, fecha: x.fecha, legible: !!claveDe(t, p), ...(p === 'mercadopago' ? { firma: !!x.firma } : {}) } : { guardada: false };
    }
    return r;
  }

  // ----- dueño (ya pasó el PIN) -----
  async function dueno(req, res, t, accion, pid, sub) {
    if (accion === 'cobro') {
      if (!pid && req.method === 'GET') return enviar(res, 200, vistaCobro(req, t));
      if (!PROVEEDORES.includes(pid)) return enviar(res, 404, { error: 'Ruta no encontrada' });
      const prov = pid;
      if (!sub && req.method === 'PUT') {
        const b = await leerJSON(req, res, 4096);
        if (b === undefined) return;
        if (!esObjeto(b) || Object.keys(b).some((k) => !['clave', 'mostrar', 'firma'].includes(k)) || (prov !== 'mercadopago' && b.firma !== undefined)) return enviar(res, 400, { error: 'Datos no válidos' });
        if (!secretoListo()) return enviar(res, 409, { error: FALTA_SECRETO });
        const actual = cobroDe(t) && t.cobro[prov];
        let nuevo = actual ? { ...actual } : null;
        if (b.clave !== undefined) {
          const k = typeof b.clave === 'string' ? b.clave.trim() : '';
          if (!RE_CLAVE[prov].test(k)) return enviar(res, 400, { error: AYUDA_CLAVE[prov] });
          nuevo = { ...cifrar(k, aadDe(t, prov)), ult4: k.slice(-4), prueba: esPrueba(prov, k), fecha: ahoraISO(), mostrar: actual ? actual.mostrar !== false : true, ...(actual && actual.firma ? { firma: actual.firma } : {}) };
        }
        if (!nuevo) return enviar(res, 400, { error: 'Primero pega tu clave' });
        if (b.mostrar !== undefined) { if (typeof b.mostrar !== 'boolean') return enviar(res, 400, { error: 'Datos no válidos' }); nuevo.mostrar = b.mostrar; }
        if (b.firma !== undefined) {
          const f = typeof b.firma === 'string' ? b.firma.trim() : null;
          if (f === null || (f && !RE_FIRMA_MP.test(f))) return enviar(res, 400, { error: 'Esa no parece la clave secreta de las notificaciones de Mercado Pago' });
          if (f) nuevo.firma = cifrar(f, aadDe(t, prov, 'firma')); else delete nuevo.firma;
        }
        if (!cobroDe(t)) t.cobro = {};
        t.cobro[prov] = nuevo;
        guardar();
        return enviar(res, 200, vistaCobro(req, t));
      }
      if (!sub && req.method === 'DELETE') {
        if (cobroDe(t)) { delete t.cobro[prov]; guardar(); }
        return enviar(res, 200, vistaCobro(req, t));
      }
      if (sub === 'probar' && req.method === 'POST') {
        if (!secretoListo()) return enviar(res, 409, { error: FALTA_SECRETO });
        const token = claveDe(t, prov);
        if (!token) return enviar(res, 400, { error: cobroDe(t) && t.cobro[prov] ? 'No pudimos leer tu clave (¿cambió TIENDAS_SECRETO?). Vuelve a pegarla.' : 'Primero pega tu clave' });
        if (!limProbar(t.slug)) return enviar(res, 429, { error: 'Muchas pruebas seguidas. Espera unos minutos.' });
        const r = prov === 'stripe' ? await llamar('stripe', 'GET', '/v1/balance', { token }) : await llamar('mercadopago', 'GET', '/users/me', { token });
        if (r.ok && r.j) {
          if (prov === 'mercadopago') {
            const fuera = r.j.site_id && r.j.site_id !== 'MLM';
            return enviar(res, 200, { ok: true, mensaje: fuera ? 'Conectado, pero tu cuenta no es de México: aquí se cobra en pesos (MXN).' : `Conectado a Mercado Pago${r.j.nickname ? ' · ' + String(r.j.nickname).slice(0, 40) : ''}`, prueba: !!t.cobro[prov].prueba });
          }
          return enviar(res, 200, { ok: true, mensaje: `Conectado a Stripe${r.j.livemode === false ? ' (modo prueba)' : ''}`, prueba: !!t.cobro[prov].prueba });
        }
        const msg = r.status === 0 ? `No pudimos conectar con ${NOMBRE[prov]}. Intenta en un rato.` : r.status === 401 || r.status === 403 ? `${NOMBRE[prov]} no aceptó la clave: revisa que sea la correcta y que siga activa.` : `${NOMBRE[prov]} respondió con un error (${r.status}). Intenta en un rato.`;
        return enviar(res, 200, { ok: false, mensaje: msg });
      }
      return enviar(res, 405, { error: 'Método no permitido' });
    }
    // accion === 'pedidos'
    podar(t);
    if (!pid && req.method === 'GET') {
      const q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
      const est = q.get('estado');
      const todos = [...(t.pedidos || [])].sort((a, b) => b.fecha.localeCompare(a.fecha));
      const cuenta = Object.fromEntries(ESTADOS.map((e) => [e, todos.filter((o) => o.estado === e).length]));
      const lista = (ESTADOS.includes(est) ? todos.filter((o) => o.estado === est) : todos).slice(0, 300);
      return enviar(res, 200, { pedidos: lista.map(vistaDueno), cuenta, total: todos.length, nuevos: nuevos(t) });
    }
    const o = RE_PEDIDO.test(pid || '') && (t.pedidos || []).find((x) => x.id === pid);
    if (!o) return enviar(res, 404, { error: 'Pedido no encontrado' });
    if (!sub && req.method === 'PATCH') {
      const b = await leerJSON(req, res, 1024);
      if (b === undefined) return;
      if (!esObjeto(b) || !Object.keys(b).length || Object.keys(b).some((k) => !['estado', 'visto'].includes(k))) return enviar(res, 400, { error: 'Datos no válidos' });
      if (b.visto !== undefined) { if (b.visto !== true) return enviar(res, 400, { error: 'Datos no válidos' }); o.visto = true; }
      if (b.estado !== undefined && b.estado !== o.estado) {
        if (!(AVANCE[o.estado] || []).includes(b.estado)) return enviar(res, 400, { error: o.estado === 'pendiente' ? 'Un pedido sin pagar solo se puede cancelar: se marca pagado solo cuando el banco lo confirma' : 'Ese cambio no se puede hacer (los pedidos solo avanzan)' });
        o.estado = b.estado; o.visto = true;
        (o.historial = o.historial || []).push({ estado: b.estado, fecha: ahoraISO() });
      }
      guardar();
      return enviar(res, 200, { pedido: vistaDueno(o), nuevos: nuevos(t) });
    }
    if (sub === 'revisar' && req.method === 'POST') {
      if (!limEstado('dueno:' + t.slug)) return enviar(res, 429, { error: 'Muchas revisiones seguidas. Espera unos minutos.' });
      if (await verificar(t, o)) guardar();
      return enviar(res, 200, { pedido: vistaDueno(o), nuevos: nuevos(t) });
    }
    return enviar(res, 405, { error: 'Método no permitido' });
  }

  // ----- público: crear pedido, ver su estado, avisos de los proveedores -----
  const ultimaRevision = new Map();
  async function publico(req, res, t, accion, pid, sub) {
    if (accion === 'pedido' && !pid && req.method === 'POST') return crearPedido(req, res, t);
    if (accion === 'pedido' && pid && !sub && req.method === 'GET') {
      const q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
      const o = buscarConLlave(t, pid, q.get('k'));
      if (!o) return enviar(res, 404, { error: 'Pedido no encontrado' });
      if (!limEstado(huella(ipDe(req)))) return enviar(res, 429, { error: 'Espera un momento y vuelve a intentar' });
      // a lo mucho una pregunta al proveedor cada 2 s por pedido (una pista de pago nueva sí pregunta)
      const pista = /^\d{1,20}$/.test(q.get('pago') || '') ? q.get('pago') : '';
      const k = t.slug + '|' + o.id + '|' + pista, ahora = Date.now();
      if ((o.estado === 'pendiente' || o.estado === 'cancelado') && ahora - (ultimaRevision.get(k) || 0) > 2000) {
        ultimaRevision.set(k, ahora);
        if (ultimaRevision.size > 5000) ultimaRevision.clear();
        try { if (await verificar(t, o, pista)) guardar(); } catch (e) { console.error('[cobro] no se pudo revisar el pago:', e.message); }
      }
      return enviar(res, 200, vistaCliente(o));
    }
    if (accion === 'webhook' && PROVEEDORES.includes(pid) && !sub && req.method === 'POST') return aviso(req, res, t, pid);
    return enviar(res, 404, { error: 'Ruta no encontrada' });
  }
  function buscarConLlave(t, id, k) {
    if (!RE_PEDIDO.test(id || '') || typeof k !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(k)) return null;
    const o = (t.pedidos || []).find((x) => x.id === id);
    return o && igualSeguro(o.k, sha(k)) ? o : null;
  }

  async function crearPedido(req, res, t) {
    const b = await leerJSON(req, res, 32 * 1024);
    if (b === undefined) return;
    if (!limCrear(huella(ipDe(req)))) return enviar(res, 429, { error: 'Muchos intentos seguidos. Espera unos minutos o pide por WhatsApp.' });
    if (!esObjeto(b) || Object.keys(b).some((k) => !['items', 'cliente', 'metodo'].includes(k))) return enviar(res, 400, { error: 'Pedido no válido' });
    const si = sitioDe(t);
    if (!si.precios.mostrar) return enviar(res, 400, { error: 'Esta tienda no muestra precios en línea: manda tu pedido por WhatsApp' });
    if (!metodosPublicos(t, si).some((m) => m.id === b.metodo)) return enviar(res, 400, { error: 'Ese pago con tarjeta no está activo en esta tienda' });
    const a = armarPedido(t, si, b.items);
    if (a.error) return enviar(res, a.codigo, { error: a.error });
    const c = validarCliente(b.cliente);
    if (c.error) return enviar(res, 400, { error: c.error });
    if (b.metodo === 'stripe' && a.totalCent < MIN_STRIPE) return enviar(res, 400, { error: 'El pago con tarjeta (Stripe) es desde $10' });
    const token = claveDe(t, b.metodo);
    if (!token) return enviar(res, 400, { error: 'Ese pago con tarjeta no está activo en esta tienda' });
    const k = crypto.randomBytes(18).toString('base64url');
    const o = { id: nuevoId(t), k: sha(k), fecha: ahoraISO(), tema: si.tema, items: a.items, totalCent: a.totalCent, moneda: 'MXN', cliente: c.cliente, metodo: b.metodo,
      prueba: !!t.cobro[b.metodo].prueba, estado: 'pendiente', pagoEstado: '', proveedor: null, pago: null, historial: [{ estado: 'pendiente', fecha: ahoraISO() }], visto: true };
    const pago = await abrirPago(t, o, token, urlsDe(req, t, o, k));
    if (!pago) return enviar(res, 502, { error: `No pudimos abrir el pago con ${NOMBRE[b.metodo]}. Intenta otra vez o manda tu pedido por WhatsApp.` });
    o.proveedor = pago.ref;
    if ((t.pedidos || []).some((x) => x.id === o.id)) return enviar(res, 409, { error: 'Intenta otra vez' });
    podar(t);
    t.pedidos.unshift(o);
    guardar();
    return enviar(res, 201, { id: o.id, url: pago.url, total: pesos(o.totalCent) });
  }

  // Avisos automáticos: se contesta 200 rápido a todo lo que no sirve; solo cuenta lo que el proveedor confirma
  async function aviso(req, res, t, prov) {
    const b = await leerJSON(req, res, 64 * 1024);
    if (b === undefined) return;
    const listo = (extra = {}) => enviar(res, 200, { ok: true, ...extra });
    if (!secretoListo() || !cobroDe(t) || !t.cobro[prov]) return listo({ ignorado: true });
    if (!limAvisos(t.slug + ':' + prov)) return enviar(res, 429, { error: 'Demasiados avisos' });
    if (prov === 'stripe') {
      const tipo = esObjeto(b) ? b.type : '';
      const ses = esObjeto(b) && esObjeto(b.data) && esObjeto(b.data.object) ? b.data.object.id : '';
      if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(tipo) || typeof ses !== 'string' || !/^cs_(test|live)_[A-Za-z0-9]{10,200}$/.test(ses)) return listo({ ignorado: true });
      const o = (t.pedidos || []).find((x) => x.metodo === 'stripe' && x.proveedor && x.proveedor.sesion === ses);
      if (!o) return listo({ ignorado: true });
      if (await verificar(t, o)) guardar();
      return listo();
    }
    // Mercado Pago: el id del pago viene en el cuerpo (data.id) o en la liga (?data.id= / ?id=&topic=payment)
    const q = new URLSearchParams(String(req.url || '').split('?')[1] || '');
    const tipo = (esObjeto(b) && (b.type || (typeof b.action === 'string' && b.action.split('.')[0]))) || q.get('type') || q.get('topic') || '';
    const pagoId = String((esObjeto(b) && esObjeto(b.data) && b.data.id) || q.get('data.id') || q.get('id') || '');
    if (tipo !== 'payment' || !/^\d{1,20}$/.test(pagoId)) return listo({ ignorado: true });
    // firma (opcional): si el dueño guardó la clave de notificaciones y el aviso trae x-signature, debe cuadrar
    const firma = t.cobro.mercadopago.firma && descifrar(t.cobro.mercadopago.firma, aadDe(t, 'mercadopago', 'firma'));
    const xs = String(req.headers['x-signature'] || '');
    if (firma && xs) {
      const partes = Object.fromEntries(xs.split(',').map((x) => x.trim().split('=')).filter((x) => x.length === 2));
      const id = q.get('data.id') || pagoId;
      const manifiesto = `id:${/^[a-z0-9]+$/i.test(id) ? id.toLowerCase() : id};request-id:${String(req.headers['x-request-id'] || '')};ts:${partes.ts || ''};`;
      const esperada = crypto.createHmac('sha256', firma).update(manifiesto).digest('hex');
      if (!partes.v1 || !igualSeguro(partes.v1, esperada)) return enviar(res, 401, { error: 'Firma no válida' });
    }
    if ((t.pedidos || []).some((o) => o.pago && o.pago.id === pagoId)) return listo(); // ya contado
    const token = claveDe(t, 'mercadopago');
    if (!token) return listo({ ignorado: true });
    const r = await llamar('mercadopago', 'GET', '/v1/payments/' + pagoId, { token });
    if (!r.ok || !esObjeto(r.j)) return listo({ ignorado: true });
    const ref = String(r.j.external_reference || '');
    const o = RE_PEDIDO.test(ref) && (t.pedidos || []).find((x) => x.id === ref && x.metodo === 'mercadopago');
    if (!o) return listo({ ignorado: true }); // no es un pedido de ESTA tienda
    let cambio = false;
    if (mpAcepta(r.j, o)) cambio = marcarPagado(t, o, r.j.id);
    else { const pe = estadoMP(r.j.status); if (pe && pe !== 'aprobado' && o.estado === 'pendiente' && pe !== o.pagoEstado) { o.pagoEstado = pe; cambio = true; } }
    if (cambio) guardar();
    return listo();
  }

  return { publico, dueno, publicoCfg, nuevos, buscarConLlave, metodosPublicos };
}

module.exports = { crear, armarPedido, validarCliente, cifrar, descifrar, secretoListo, marcarPagado, vistaCliente, vistaDueno, podar, apiBase, RE_PEDIDO, FALTA_SECRETO, PROVEEDORES };
