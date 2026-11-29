// "EDITAR TODO" — datos de las tiendas con plantilla nueva (vitrina-tech, mayorista, producto-estrella).
//
// Aquí solo hay reglas (funciones puras, sin red ni archivos):
// - qué plantillas (temas) existen y cuál usa cada tienda (sin tema = la-caja, la de VTL, intacta)
// - el "sitio" que el dueño edita y publica: negocio, diseño, portada, precios, textos, páginas y apps
// - los datos extra de cada producto (precio, oferta, variantes, existencia, specs, código, cajas, liga de pago)
// - lo que ve el público (nunca el PIN, la existencia exacta ni datos que el dueño apagó)
//
// Todo se valida con listas blancas: cada llave, largo y formato. Nada de HTML/JS del dueño; las ligas solo
// https y, cuando importa, solo de los sitios permitidos (Mercado Pago, Stripe, Mercado Libre, redes, mapas).

const TEMAS = ['la-caja', 'vitrina-tech', 'mayorista', 'producto-estrella'];
const TEMAS_NUEVOS = TEMAS.slice(1);
const temaDe = (t) => (t && TEMAS_NUEVOS.includes(t.tema) ? t.tema : 'la-caja');
const esNuevo = (t) => temaDe(t) !== 'la-caja';

class Invalido extends Error {}
const mal = (msg) => { throw new Invalido(msg); };
const esObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

// Texto plano: sin caracteres de control ni marcas de dirección; el multilínea conserva sus renglones
function textoPlano(v, multilinea) {
  let s = String(v).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029]/g, '');
  if (multilinea) {
    s = s.replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, '');
    s = s.split('\n').map((l) => l.replace(/ +$/, '')).join('\n').replace(/\n{3,}/g, '\n\n');
  } else s = s.replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').replace(/ {2,}/g, ' ');
  return s.trim();
}
const largo = (s) => [...s].length;

// ---------- validadores sueltos (lanzan Invalido con un mensaje para el dueño) ----------
function txt(v, max, nombre, { multi = false, requerido = false } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') mal(`${nombre}: debe ser texto`);
  const s = textoPlano(v, multi);
  if (largo(s) > max) mal(`${nombre}: máximo ${max} letras`);
  if (requerido && !s) mal(`${nombre}: no puede ir vacío`);
  return s;
}
function bool(v, nombre) {
  if (v === undefined) return false;
  if (typeof v !== 'boolean') mal(`${nombre}: debe ser sí o no`);
  return v;
}
function lista(v, max, nombre) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) mal(`${nombre}: debe ser una lista`);
  if (v.length > max) mal(`${nombre}: máximo ${max}`);
  return v;
}
function soloLlaves(o, llaves, nombre) {
  if (o === undefined || o === null) return {};
  if (!esObjeto(o)) mal(`${nombre}: formato no válido`);
  for (const k of Object.keys(o)) if (!llaves.includes(k)) mal(`${nombre}: dato no permitido (${k.slice(0, 30)})`);
  return o;
}
function textos(v, max, largoMax, nombre) {
  return lista(v, max, nombre).map((x, i) => txt(x, largoMax, `${nombre} ${i + 1}`)).filter(Boolean);
}
const RE_HEX = /^#[0-9a-f]{6}$/i;
function hex(v, nombre) {
  if (typeof v !== 'string' || !RE_HEX.test(v)) mal(`${nombre}: color no válido (usa #RRGGBB)`);
  return v.toLowerCase();
}
function entero(v, min, max, nombre) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) mal(`${nombre}: número entero de ${min} a ${max}`);
  return v;
}
function dinero(v, nombre) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0 || v > 10000000) mal(`${nombre}: precio no válido`);
  if (Math.round(v * 100) !== Math.round(v * 100 * 1e6) / 1e6) mal(`${nombre}: máximo 2 decimales`);
  return Math.round(v * 100) / 100;
}
// WhatsApp de México: 10 dígitos (se le pone 52) o 52 + 10 (o 521 + 10, el formato viejo)
function whatsapp(v, nombre = 'WhatsApp') {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' && typeof v !== 'number') mal(`${nombre}: no válido`);
  const d = String(v).replace(/[\s()+.-]/g, '');
  if (!/^\d+$/.test(d)) mal(`${nombre}: solo números`);
  if (/^\d{10}$/.test(d)) return '52' + d;
  if (/^521?\d{10}$/.test(d)) return d;
  mal(`${nombre}: escribe 10 números (o 52 + 10)`);
}
function telefono(v, nombre) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string') mal(`${nombre}: no válido`);
  const s = v.trim();
  if (!/^[\d\s()+-]{7,20}$/.test(s) || s.replace(/\D/g, '').length < 7 || s.replace(/\D/g, '').length > 13) mal(`${nombre}: teléfono no válido`);
  return s.replace(/\s{2,}/g, ' ');
}
function correo(v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string') mal('Correo: no válido');
  const s = v.trim().toLowerCase();
  if (s.length > 80 || !/^[a-z0-9._%+-]{1,64}@[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/.test(s)) mal('Correo: no válido');
  return s;
}

// Ligas: solo https, sin usuario/contraseña ni puerto, y del sitio permitido (".dominio" = también sus subdominios)
const HOSTS = {
  facebook: ['facebook.com', '.facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com', '.instagram.com'],
  tiktok: ['tiktok.com', '.tiktok.com'],
  youtube: ['youtube.com', '.youtube.com', 'youtu.be'],
  mapa: ['google.com', '.google.com', 'google.com.mx', '.google.com.mx', 'goo.gl', 'maps.app.goo.gl'],
  mercadoLibre: ['mercadolibre.com.mx', '.mercadolibre.com.mx', 'meli.la'],
  mercadoPago: ['mercadopago.com.mx', '.mercadopago.com.mx', 'mpago.la', 'mpago.li'],
  stripe: ['buy.stripe.com', 'checkout.stripe.com'],
};
function hostPermitido(host, permitidos) {
  return permitidos.some((h) => (h.startsWith('.') ? host.endsWith(h) && host.length > h.length : host === h));
}
function liga(v, permitidos, nombre) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.length > 400) mal(`${nombre}: liga no válida`);
  let u;
  try { u = new URL(v.trim()); } catch (e) { mal(`${nombre}: liga no válida`); }
  if (u.protocol !== 'https:') mal(`${nombre}: la liga debe empezar con https://`);
  if (u.username || u.password || u.port) mal(`${nombre}: liga no válida`);
  const host = u.hostname.toLowerCase();
  if (permitidos && !hostPermitido(host, permitidos)) mal(`${nombre}: esa liga no es de ${permitidos.filter((h) => !h.startsWith('.')).slice(0, 3).join(', ')}`);
  if (u.href.length > 400) mal(`${nombre}: liga muy larga`);
  return u.href;
}
// De qué servicio de pago es una liga (o null)
function proveedorPago(url) {
  try { const h = new URL(url).hostname.toLowerCase(); return hostPermitido(h, HOSTS.mercadoPago) ? 'mercadoPago' : hostPermitido(h, HOSTS.stripe) ? 'stripe' : null; } catch (e) { return null; }
}

// ---------- apps: solo IDs con el formato oficial; el código lo pone el servidor, nunca el dueño ----------
const APPS_ID = {
  metaPixel: { re: /^\d{15,16}$/, ejemplo: '15 o 16 números' },
  ga4: { re: /^G-[A-Z0-9]{6,12}$/, ejemplo: 'G-XXXXXXXXXX' },
  tiktokPixel: { re: /^[A-Z0-9]{20}$/, ejemplo: '20 letras y números en mayúsculas' },
};
const APPS = ['mercadoLibre', 'whatsappFlotante', 'metaPixel', 'ga4', 'tiktokPixel', 'mercadoPago', 'stripe'];
const NOMBRE_APP = { mercadoLibre: 'Mercado Libre', whatsappFlotante: 'Botón de WhatsApp', metaPixel: 'Meta Pixel', ga4: 'Google Analytics', tiktokPixel: 'TikTok Pixel', mercadoPago: 'Mercado Pago', stripe: 'Stripe' };

// ---------- diseño ----------
const PALETAS = {
  cobalto: ['#2f6bff', '#d4ff3a'], naranja: ['#ff5a1f', '#ffe14a'], violeta: ['#7c5cff', '#25d0c4'],
  jade: ['#0f9d74', '#ffd23f'], coral: ['#f0435f', '#ffc857'], grafito: ['#3a3f4b', '#e8ff5a'], navidad: ['#c8102e', '#f2c14e'],
};
const TIPOGRAFIAS = ['moderna', 'elegante', 'redonda'];
const MODOS = ['auto', 'claro', 'oscuro'];
const FONDO = { claro: '#f5f4f0', oscuro: '#0b0c0f' };
const SECCIONES = {
  'vitrina-tech': ['banners', 'categorias', 'catalogo', 'mayoreo', 'visitanos', 'preguntas'],
  mayorista: ['como', 'pedido', 'distribuidores', 'ubicacion', 'preguntas'],
  'producto-estrella': ['historia', 'colores', 'specs', 'galeria', 'comparar', 'opiniones', 'preguntas', 'final'],
};
const ICONOS = ['reloj', 'audifonos', 'bocina', 'bateria', 'cargador', 'cable', 'proyector', 'lentes', 'ventilador', 'hogar', 'caja', 'tablet', 'juguete', 'luz', 'celular'];
const PANTALLAS = ['hora', 'ritmo', 'mensaje', 'actividad', 'bateria'];
const ETIQUETAS = ['nuevo', 'destacado', 'masVendido'];

// Contraste WCAG entre dos colores #rrggbb
function luminancia(h) {
  const n = parseInt(h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; })
    .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
}
function contraste(a, b) { const x = luminancia(a), y = luminancia(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// El color principal se usa en botones y letras resaltadas: debe verse sobre el fondo del modo elegido.
// Claro u oscuro: 3:1 (WCAG para elementos de interfaz). Automático: al menos 2:1 en los dos.
function revisarContraste(principal, modo) {
  const pruebas = modo === 'auto' ? [['claro', 2], ['oscuro', 2]] : [[modo, 3]];
  for (const [m, min] of pruebas) {
    const c = contraste(principal, FONDO[m]);
    if (c < min) return `El color principal casi no se ve en modo ${m} (contraste ${c.toFixed(1)}:1, mínimo ${min}:1). Escoge uno más ${m === 'claro' ? 'oscuro' : 'claro'}.`;
  }
  return null;
}

// Aviso de privacidad que trae una tienda nueva (el dueño lo cambia en Páginas). Solo dice lo que de verdad hace el sistema.
const PRIVACIDAD_SUGERIDA = 'Cuando haces un pedido guardamos tu nombre, tu WhatsApp o teléfono, cómo quieres recibirlo, tu dirección (si pides envío), tu nota y lo que compraste. Los usamos solo para preparar y entregar tu pedido y para escribirte sobre él.\n'
  + 'Si pagas con tarjeta, el pago lo hace Mercado Pago o Stripe en su propia página segura: nosotros nunca vemos ni guardamos los datos de tu tarjeta.\n'
  + 'Los pedidos que no se pagan se borran solos a los 7 días. Si quieres ver, corregir o borrar tus datos, escríbenos por WhatsApp.';

// ---------- lo que trae una tienda nueva ----------
function sitioInicial(tema, t = {}) {
  const nombre = textoPlano(String(t.nombre || 'Mi tienda')).slice(0, 60) || 'Mi tienda';
  const paleta = tema === 'mayorista' ? 'naranja' : tema === 'producto-estrella' ? 'violeta' : 'cobalto';
  const s = {
    tema,
    negocio: { nombre, lema: '', logo: null, logoTexto: nombre.replace(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/g, '').slice(0, 2).toUpperCase(), whatsapp: t.whatsapp || '', correo: '',
      redes: { facebook: '', instagram: '', tiktok: '', youtube: '' }, sucursales: [], avisos: ['Pedidos por WhatsApp'], aviso: '' },
    diseno: { paleta, principal: PALETAS[paleta][0], acento: PALETAS[paleta][1], tipografia: 'moderna', modo: tema === 'producto-estrella' ? 'oscuro' : 'auto',
      secciones: SECCIONES[tema].map((k) => ({ k, visible: true })) },
    portada: { etiqueta: '', titulo: '', subtitulo: '', productoId: null, banners: [] },
    precios: { mostrar: false },
    venta: { exigirMinimos: true, datosPortada: [], confianza: ['Te atendemos directo por WhatsApp'], condiciones: [{ k: 'Pedidos', v: 'Por WhatsApp' }],
      pasos: [{ t: 'Escoge', d: 'Busca tus productos y elige cuántas cajas quieres.' }, { t: 'Envía', d: 'Tu pedido llega por WhatsApp, ya escrito y ordenado.' }, { t: 'Confirma', d: 'Te confirmamos precio, existencia y entrega antes de pagar.' }],
      mayoreo: { activo: false, titulo: '¿Tienes negocio? Surte con nosotros', texto: 'Pide tu precio de mayoreo por WhatsApp.', puntos: [] },
      distribuidores: { activo: false, titulo: 'Hazte distribuidor', texto: 'Llena tus datos y te contactamos por WhatsApp.', puntos: [], giros: ['Tienda física', 'Venta en línea', 'Otro'], volumenes: ['Menos de 5 cajas', '5 a 20 cajas', 'Más de 20 cajas'] } },
    estrella: { productoId: null, visual: 'foto', lanzamiento: '', historia: [], comparacion: { columnas: [], filas: [] }, opiniones: [], final: { etiqueta: '¿Listo?', titulo: 'Hazlo *tuyo*', texto: 'Escríbenos y te lo apartamos.' } },
    paginas: { preguntas: [], envio: '', devoluciones: '', privacidad: PRIVACIDAD_SUGERIDA },
    apps: { mercadoLibre: { activo: false, url: '' }, whatsappFlotante: { activo: false, mensaje: '' }, metaPixel: { activo: false, id: '' }, ga4: { activo: false, id: '' },
      tiktokPixel: { activo: false, id: '' }, mercadoPago: { activo: false }, stripe: { activo: false } },
  };
  return s;
}

// ---------- validación del sitio completo (lo que manda "Publicar") ----------
const MAX_SITIO = 96 * 1024;
// ctx = { imagenes: Set de archivoId de la tienda, productos: Set de ids, temaActual }
function validarSitio(b, ctx) {
  try { return { sitio: limpiarSitio(b, ctx) }; } catch (e) { if (e instanceof Invalido) return { error: e.message }; throw e; }
}
function imagenDe(v, ctx, nombre) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !ctx.imagenes.has(v)) mal(`${nombre}: esa imagen no es de tu tienda`);
  return v;
}
function productoDe(v, ctx, nombre) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !ctx.productos.has(v)) mal(`${nombre}: ese producto no es de tu tienda`);
  return v;
}
function hora(v, nombre) {
  if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) mal(`${nombre}: hora no válida (HH:MM)`);
  return v;
}
function limpiarSitio(b, ctx) {
  soloLlaves(b, ['tema', 'negocio', 'diseno', 'portada', 'precios', 'venta', 'estrella', 'paginas', 'apps'], 'Sitio');
  if (!esObjeto(b)) mal('Sitio: formato no válido');
  if (!TEMAS_NUEVOS.includes(b.tema)) mal('Plantilla no válida');
  const tema = b.tema;
  const s = {};
  s.tema = tema;

  const n = soloLlaves(b.negocio, ['nombre', 'lema', 'logo', 'logoTexto', 'whatsapp', 'correo', 'redes', 'sucursales', 'avisos', 'aviso'], 'Negocio');
  const redes = soloLlaves(n.redes, ['facebook', 'instagram', 'tiktok', 'youtube'], 'Redes');
  const logoTexto = txt(n.logoTexto, 3, 'Letras del logo');
  if (/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ&]/.test(logoTexto)) mal('Letras del logo: solo letras y números');
  s.negocio = {
    nombre: txt(n.nombre, 60, 'Nombre del negocio', { requerido: true }), lema: txt(n.lema, 80, 'Lema'), logo: imagenDe(n.logo, ctx, 'Logo'), logoTexto,
    whatsapp: whatsapp(n.whatsapp), correo: correo(n.correo),
    redes: { facebook: liga(redes.facebook, HOSTS.facebook, 'Facebook'), instagram: liga(redes.instagram, HOSTS.instagram, 'Instagram'), tiktok: liga(redes.tiktok, HOSTS.tiktok, 'TikTok'), youtube: liga(redes.youtube, HOSTS.youtube, 'YouTube') },
    sucursales: lista(n.sucursales, 6, 'Sucursales').map((x, i) => {
      const nom = `Sucursal ${i + 1}`;
      soloLlaves(x, ['nombre', 'direccion', 'telefono', 'mapa', 'horario'], nom);
      if (!esObjeto(x)) mal(`${nom}: formato no válido`);
      const h = lista(x.horario, 7, `${nom}, horario`);
      if (h.length && h.length !== 7) mal(`${nom}: el horario lleva los 7 días`);
      return {
        nombre: txt(x.nombre, 60, `${nom}, nombre`), direccion: txt(x.direccion, 160, `${nom}, dirección`, { requerido: true }),
        telefono: telefono(x.telefono, `${nom}, teléfono`), mapa: liga(x.mapa, HOSTS.mapa, `${nom}, mapa`),
        horario: h.map((d, j) => {
          if (d === null) return null;
          soloLlaves(d, ['abre', 'cierra'], `${nom}, día ${j}`);
          if (!esObjeto(d)) mal(`${nom}: horario no válido`);
          const abre = hora(d.abre, `${nom}, abre`), cierra = hora(d.cierra, `${nom}, cierra`);
          if (cierra <= abre) mal(`${nom}: la hora de cierre va después de la de apertura`);
          return { abre, cierra };
        }),
      };
    }),
    avisos: textos(n.avisos, 6, 60, 'Aviso de la cinta'), aviso: txt(n.aviso, 140, 'Franja de promoción'),
  };
  if (!s.negocio.logoTexto) s.negocio.logoTexto = s.negocio.nombre.replace(/[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ]/g, '').slice(0, 2).toUpperCase();

  const d = soloLlaves(b.diseno, ['paleta', 'principal', 'acento', 'tipografia', 'modo', 'secciones'], 'Diseño');
  const paleta = d.paleta === 'personalizada' || PALETAS[d.paleta] ? d.paleta : mal('Paleta no válida');
  const modo = MODOS.includes(d.modo) ? d.modo : mal('Modo claro/oscuro no válido');
  let principal, acento;
  if (paleta === 'personalizada') {
    principal = hex(d.principal, 'Color principal'); acento = hex(d.acento, 'Color de acento');
    const malC = revisarContraste(principal, modo);
    if (malC) mal(malC);
  } else [principal, acento] = PALETAS[paleta];
  const vistas = new Set();
  s.diseno = {
    paleta, principal, acento, modo,
    tipografia: TIPOGRAFIAS.includes(d.tipografia) ? d.tipografia : mal('Tipografía no válida'),
    secciones: lista(d.secciones, SECCIONES[tema].length, 'Secciones').map((x) => {
      if (!esObjeto(x) || Object.keys(x).some((c) => c !== 'k' && c !== 'visible')) mal('Secciones no válidas');
      if (!SECCIONES[tema].includes(x.k) || vistas.has(x.k) || typeof x.visible !== 'boolean') mal('Sección no válida');
      vistas.add(x.k); return { k: x.k, visible: x.visible };
    }),
  };

  const p = soloLlaves(b.portada, ['etiqueta', 'titulo', 'subtitulo', 'productoId', 'banners'], 'Portada');
  s.portada = {
    etiqueta: txt(p.etiqueta, 40, 'Etiqueta de portada'), titulo: txt(p.titulo, 70, 'Título de portada'), subtitulo: txt(p.subtitulo, 200, 'Subtítulo de portada'),
    productoId: productoDe(p.productoId, ctx, 'Producto de portada'),
    banners: lista(p.banners, 5, 'Banners').map((x, i) => {
      soloLlaves(x, ['imagen', 'titulo', 'texto', 'productoId'], `Banner ${i + 1}`);
      if (!esObjeto(x)) mal(`Banner ${i + 1}: formato no válido`);
      const img = imagenDe(x.imagen, ctx, `Banner ${i + 1}`);
      if (!img) mal(`Banner ${i + 1}: sube su imagen`);
      return { imagen: img, titulo: txt(x.titulo, 60, `Banner ${i + 1}, título`), texto: txt(x.texto, 120, `Banner ${i + 1}, texto`), productoId: productoDe(x.productoId, ctx, `Banner ${i + 1}, producto`) };
    }),
  };

  const pr = soloLlaves(b.precios, ['mostrar'], 'Precios');
  s.precios = { mostrar: bool(pr.mostrar, 'Mostrar precios') };

  const v = soloLlaves(b.venta, ['exigirMinimos', 'datosPortada', 'confianza', 'condiciones', 'pasos', 'mayoreo', 'distribuidores'], 'Venta');
  const may = soloLlaves(v.mayoreo, ['activo', 'titulo', 'texto', 'puntos'], 'Mayoreo');
  const dis = soloLlaves(v.distribuidores, ['activo', 'titulo', 'texto', 'puntos', 'giros', 'volumenes'], 'Distribuidores');
  s.venta = {
    exigirMinimos: bool(v.exigirMinimos, 'Exigir mínimos'),
    datosPortada: textos(v.datosPortada, 3, 50, 'Dato de portada'), confianza: textos(v.confianza, 4, 80, 'Frase de confianza'),
    condiciones: lista(v.condiciones, 6, 'Condiciones').map((x, i) => { soloLlaves(x, ['k', 'v'], `Condición ${i + 1}`); return { k: txt(x.k, 24, `Condición ${i + 1}`, { requerido: true }), v: txt(x.v, 40, `Condición ${i + 1}, valor`, { requerido: true }) }; }),
    pasos: lista(v.pasos, 4, 'Pasos').map((x, i) => { soloLlaves(x, ['t', 'd'], `Paso ${i + 1}`); return { t: txt(x.t, 30, `Paso ${i + 1}`, { requerido: true }), d: txt(x.d, 140, `Paso ${i + 1}, texto`) }; }),
    mayoreo: { activo: bool(may.activo, 'Mayoreo'), titulo: txt(may.titulo, 70, 'Mayoreo, título'), texto: txt(may.texto, 200, 'Mayoreo, texto'), puntos: textos(may.puntos, 5, 70, 'Mayoreo, punto') },
    distribuidores: { activo: bool(dis.activo, 'Distribuidores'), titulo: txt(dis.titulo, 70, 'Distribuidores, título'), texto: txt(dis.texto, 200, 'Distribuidores, texto'),
      puntos: textos(dis.puntos, 5, 70, 'Distribuidores, punto'), giros: textos(dis.giros, 8, 40, 'Giro'), volumenes: textos(dis.volumenes, 6, 40, 'Volumen') },
  };

  const e = soloLlaves(b.estrella, ['productoId', 'visual', 'lanzamiento', 'historia', 'comparacion', 'opiniones', 'final'], 'Producto estrella');
  const cmp = soloLlaves(e.comparacion, ['columnas', 'filas'], 'Comparación');
  const columnas = textos(cmp.columnas, 3, 30, 'Columna');
  const fin = soloLlaves(e.final, ['etiqueta', 'titulo', 'texto'], 'Cierre');
  let lanzamiento = txt(e.lanzamiento, 16, 'Fecha de estreno');
  if (lanzamiento && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(lanzamiento) || Number.isNaN(Date.parse(lanzamiento)))) mal('Fecha de estreno no válida');
  s.estrella = {
    productoId: productoDe(e.productoId, ctx, 'Producto estrella'), lanzamiento,
    visual: e.visual === undefined ? 'foto' : ['foto', 'reloj'].includes(e.visual) ? e.visual : mal('Visual de portada no válido'),
    historia: lista(e.historia, 4, 'Historia').map((x, i) => {
      soloLlaves(x, ['titulo', 'texto', 'pantalla'], `Capítulo ${i + 1}`);
      return { titulo: txt(x.titulo, 70, `Capítulo ${i + 1}, título`, { requerido: true }), texto: txt(x.texto, 240, `Capítulo ${i + 1}, texto`), pantalla: PANTALLAS.includes(x.pantalla) ? x.pantalla : mal(`Capítulo ${i + 1}: pantalla no válida`) };
    }),
    comparacion: {
      columnas,
      filas: lista(cmp.filas, 8, 'Filas de comparación').map((x, i) => {
        soloLlaves(x, ['k', 'v'], `Fila ${i + 1}`);
        const vals = lista(x.v, 3, `Fila ${i + 1}`).map((y, j) => txt(y, 40, `Fila ${i + 1}, dato ${j + 1}`));
        if (vals.length !== columnas.length) mal(`Fila ${i + 1}: lleva un dato por columna`);
        return { k: txt(x.k, 30, `Fila ${i + 1}`, { requerido: true }), v: vals };
      }),
    },
    opiniones: lista(e.opiniones, 12, 'Opiniones').map((x, i) => { soloLlaves(x, ['texto', 'nombre'], `Opinión ${i + 1}`); return { texto: txt(x.texto, 280, `Opinión ${i + 1}`, { requerido: true }), nombre: txt(x.nombre, 40, `Opinión ${i + 1}, nombre`, { requerido: true }) }; }),
    final: { etiqueta: txt(fin.etiqueta, 30, 'Cierre, etiqueta'), titulo: txt(fin.titulo, 60, 'Cierre, título'), texto: txt(fin.texto, 160, 'Cierre, texto') },
  };

  const pg = soloLlaves(b.paginas, ['preguntas', 'envio', 'devoluciones', 'privacidad'], 'Páginas');
  s.paginas = {
    preguntas: lista(pg.preguntas, 20, 'Preguntas').map((x, i) => { soloLlaves(x, ['p', 'r'], `Pregunta ${i + 1}`); return { p: txt(x.p, 120, `Pregunta ${i + 1}`, { requerido: true }), r: txt(x.r, 600, `Respuesta ${i + 1}`, { multi: true, requerido: true }) }; }),
    envio: txt(pg.envio, 3000, 'Política de envío', { multi: true }), devoluciones: txt(pg.devoluciones, 3000, 'Política de devoluciones', { multi: true }), privacidad: txt(pg.privacidad, 3000, 'Aviso de privacidad', { multi: true }),
  };

  const a = soloLlaves(b.apps, APPS, 'Apps');
  const app = (k, llaves) => soloLlaves(a[k], ['activo', ...llaves], NOMBRE_APP[k]);
  s.apps = {};
  const ml = app('mercadoLibre', ['url']);
  s.apps.mercadoLibre = { activo: bool(ml.activo, 'Mercado Libre'), url: liga(ml.url, HOSTS.mercadoLibre, 'Mercado Libre') };
  if (s.apps.mercadoLibre.activo && !s.apps.mercadoLibre.url) mal('Mercado Libre: pega la liga de tu tienda');
  const wf = app('whatsappFlotante', ['mensaje']);
  s.apps.whatsappFlotante = { activo: bool(wf.activo, 'Botón de WhatsApp'), mensaje: txt(wf.mensaje, 120, 'Botón de WhatsApp, mensaje') };
  if (s.apps.whatsappFlotante.activo && !s.negocio.whatsapp) mal('Botón de WhatsApp: primero escribe tu WhatsApp en Negocio');
  for (const k of Object.keys(APPS_ID)) {
    const x = app(k, ['id']);
    const idApp = x.id === undefined || x.id === null ? '' : typeof x.id === 'string' ? x.id.trim() : mal(`${NOMBRE_APP[k]}: ID no válido`);
    if (idApp && !APPS_ID[k].re.test(idApp)) mal(`${NOMBRE_APP[k]}: el ID debe ser ${APPS_ID[k].ejemplo}`);
    const activo = bool(x.activo, NOMBRE_APP[k]);
    if (activo && !idApp) mal(`${NOMBRE_APP[k]}: pega tu ID para activarlo`);
    s.apps[k] = { activo, id: idApp };
  }
  for (const k of ['mercadoPago', 'stripe']) s.apps[k] = { activo: bool(app(k, []).activo, NOMBRE_APP[k]) };
  return s;
}

// Al cambiar de plantilla (o por datos viejos): rellena lo que falte con lo de una tienda nueva, sin perder nada
function completarSitio(s, tema, t) {
  const base = sitioInicial(tema, t);
  if (!esObjeto(s)) return base;
  const r = { ...base, ...s, tema };
  for (const k of ['negocio', 'diseno', 'portada', 'precios', 'venta', 'estrella', 'paginas', 'apps']) r[k] = { ...base[k], ...(esObjeto(s[k]) ? s[k] : {}) };
  r.negocio.redes = { ...base.negocio.redes, ...(esObjeto(r.negocio.redes) ? r.negocio.redes : {}) };
  for (const k of APPS) r.apps[k] = { ...base.apps[k], ...(esObjeto(r.apps[k]) ? r.apps[k] : {}) };
  // las secciones son de cada plantilla
  const sec = Array.isArray(r.diseno.secciones) ? r.diseno.secciones.filter((x) => x && SECCIONES[tema].includes(x.k)) : [];
  r.diseno.secciones = [...sec, ...SECCIONES[tema].filter((k) => !sec.some((x) => x.k === k)).map((k) => ({ k, visible: true }))];
  return r;
}

// ---------- categorías propias (las de VTL siguen fijas) ----------
const RE_CAT = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;
function validarCategorias(v, t) {
  try {
    const out = [], vistos = new Set();
    for (const [i, x] of lista(v, 30, 'Categorías').entries()) {
      soloLlaves(x, ['id', 'nombre', 'icono', 'minimoCajas'], `Categoría ${i + 1}`);
      if (!esObjeto(x)) mal(`Categoría ${i + 1}: formato no válido`);
      const nombre = txt(x.nombre, 40, `Categoría ${i + 1}`, { requerido: true });
      let idc = x.id === undefined || x.id === '' ? nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) : x.id;
      if (typeof idc !== 'string' || !RE_CAT.test(idc)) mal(`Categoría ${i + 1}: clave no válida`);
      if (vistos.has(idc)) mal(`Categoría repetida: ${nombre}`);
      vistos.add(idc);
      out.push({ id: idc, nombre, icono: x.icono === undefined ? 'caja' : ICONOS.includes(x.icono) ? x.icono : mal(`Categoría ${i + 1}: ícono no válido`), minimoCajas: entero(x.minimoCajas, 0, 1000, `Categoría ${i + 1}, mínimo de cajas`) || 0 });
    }
    const usadas = new Set((t.productos || []).map((p) => p.cat));
    const quitada = [...usadas].find((c) => !vistos.has(c));
    if (quitada) {
      const cat = (t.categorias || []).find((c) => c.id === quitada);
      mal(`La categoría «${cat ? cat.nombre : quitada}» tiene productos: muévelos a otra antes de quitarla`);
    }
    return { categorias: out };
  } catch (e) { if (e instanceof Invalido) return { error: e.message }; throw e; }
}

// ---------- datos extra de cada producto ----------
const CAMPOS_PRODUCTO = ['descripcion', 'precio', 'precioAntes', 'variantes', 'existencia', 'etiquetas', 'specs', 'sku', 'piezasCaja', 'minimo', 'pagoLiga', 'mercadoLibre'];
function validarProductoExtra(b, p) {
  try {
    const c = {};
    if (b.descripcion !== undefined) c.descripcion = txt(b.descripcion, 600, 'Descripción', { multi: true });
    if (b.precio !== undefined) c.precio = dinero(b.precio, 'Precio');
    if (b.precioAntes !== undefined) c.precioAntes = dinero(b.precioAntes, 'Precio antes');
    const precio = c.precio !== undefined ? c.precio : p.precio ?? null, antes = c.precioAntes !== undefined ? c.precioAntes : p.precioAntes ?? null;
    if (antes !== null && (precio === null || antes <= precio)) mal('Precio antes: debe ser mayor que el precio (es para mostrar la oferta)');
    if (b.variantes !== undefined) {
      const vistos = new Set();
      c.variantes = lista(b.variantes, 12, 'Variantes').map((x, i) => {
        soloLlaves(x, ['nombre', 'color'], `Variante ${i + 1}`);
        if (!esObjeto(x)) mal(`Variante ${i + 1}: formato no válido`);
        const nombre = txt(x.nombre, 30, `Variante ${i + 1}`, { requerido: true });
        if (vistos.has(nombre.toLowerCase())) mal(`Variante repetida: ${nombre}`);
        vistos.add(nombre.toLowerCase());
        return x.color === undefined || x.color === null || x.color === '' ? { nombre } : { nombre, color: hex(x.color, `Variante ${i + 1}, color`) };
      });
    }
    if (b.existencia !== undefined) c.existencia = entero(b.existencia, 0, 999999, 'Existencia');
    if (b.etiquetas !== undefined) {
      const e = lista(b.etiquetas, ETIQUETAS.length, 'Etiquetas');
      if (!e.every((x) => ETIQUETAS.includes(x)) || new Set(e).size !== e.length) mal('Etiquetas: solo nuevo, destacado o masVendido');
      c.etiquetas = ETIQUETAS.filter((x) => e.includes(x));
    }
    if (b.specs !== undefined) {
      c.specs = lista(b.specs, 16, 'Datos técnicos').map((x, i) => {
        soloLlaves(x, ['k', 'v'], `Dato técnico ${i + 1}`);
        if (!esObjeto(x)) mal(`Dato técnico ${i + 1}: formato no válido`);
        return { k: txt(x.k, 30, `Dato técnico ${i + 1}`, { requerido: true }), v: txt(x.v, 80, `Dato técnico ${i + 1}, valor`, { requerido: true }) };
      });
    }
    if (b.sku !== undefined) {
      const s = txt(b.sku, 30, 'Código');
      if (s && !/^[A-Za-z0-9][A-Za-z0-9 ._\/-]*$/.test(s)) mal('Código: solo letras, números, guion, punto o diagonal');
      c.sku = s;
    }
    if (b.piezasCaja !== undefined) c.piezasCaja = entero(b.piezasCaja, 1, 10000, 'Piezas por caja');
    if (b.minimo !== undefined) c.minimo = entero(b.minimo, 1, 1000, 'Mínimo de cajas');
    if (b.pagoLiga !== undefined) c.pagoLiga = liga(b.pagoLiga, [...HOSTS.mercadoPago, ...HOSTS.stripe], 'Pagar con liga') || null;
    if (b.mercadoLibre !== undefined) c.mercadoLibre = liga(b.mercadoLibre, HOSTS.mercadoLibre, 'Mercado Libre del producto') || null;
    return { cambios: c };
  } catch (e) { if (e instanceof Invalido) return { error: e.message }; throw e; }
}

// ---------- lo que ve el público ----------
const fotoURL = (archivoId) => '/tienda-foto/' + archivoId;
// p = producto guardado; vp = la vista base que ya arma tienda.js (id, nombre, cat, foto, orden, nuevo[, activo])
function vistaProductoTema(vp, p, t, dueno) {
  const s = t.sitio || {};
  const precios = !!(s.precios && s.precios.mostrar);
  const apps = s.apps || {};
  const v = { ...vp, fotos: (p.fotos || []).map((f) => (dueno ? { id: f.archivoId, src: fotoURL(f.archivoId) } : fotoURL(f.archivoId))) };
  if (p.descripcion) v.descripcion = p.descripcion;
  if (dueno || precios) { if (p.precio != null) v.precio = p.precio; if (p.precioAntes != null) v.precioAntes = p.precioAntes; }
  if (p.variantes && p.variantes.length) v.variantes = p.variantes;
  if (dueno) { if (p.existencia != null) v.existencia = p.existencia; }
  if (p.existencia === 0) v.agotado = true;
  if (p.etiquetas && p.etiquetas.length) v.etiquetas = p.etiquetas;
  if (p.specs && p.specs.length) v.specs = p.specs;
  if (p.sku) v.sku = p.sku;
  if (p.piezasCaja != null) v.piezasCaja = p.piezasCaja;
  if (p.minimo != null) v.minimo = p.minimo;
  if (p.pagoLiga) {
    const prov = proveedorPago(p.pagoLiga);
    if (dueno || (prov && apps[prov] && apps[prov].activo)) v.pagoLiga = p.pagoLiga;
  }
  if (p.mercadoLibre && (dueno || (apps.mercadoLibre && apps.mercadoLibre.activo))) v.mercadoLibre = p.mercadoLibre;
  return v;
}
// El sitio publicado como lo ve el público: logo y banners con su ruta; apps apagadas fuera
function vistaSitio(s) {
  const r = JSON.parse(JSON.stringify(s));
  r.negocio.logo = s.negocio.logo ? fotoURL(s.negocio.logo) : '';
  r.portada.banners = s.portada.banners.map((b) => ({ ...b, imagen: fotoURL(b.imagen) }));
  const apps = {};
  for (const [k, a] of Object.entries(s.apps || {})) if (a && a.activo) apps[k] = a;
  r.apps = apps;
  return r;
}

// ---------- apps: el código oficial, armado en el servidor con el ID ya validado ----------
// Se vuelve a revisar el formato aquí (por si un dato viejo quedó mal): si no cuadra, no se pone nada.
function codigoApps(s, nonce) {
  const a = (s && s.apps) || {};
  const n = ` nonce="${nonce}"`;
  let h = '';
  const ok = (k) => a[k] && a[k].activo && typeof a[k].id === 'string' && APPS_ID[k].re.test(a[k].id);
  if (ok('metaPixel')) {
    const id = a.metaPixel.id;
    h += `<script${n}>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${id}');fbq('track','PageView');</script>\n`;
  }
  if (ok('ga4')) {
    const id = a.ga4.id;
    h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"${n}></script>\n<script${n}>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');</script>\n`;
  }
  if (ok('tiktokPixel')) {
    const id = a.tiktokPixel.id;
    h += `<script${n}>!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie","holdConsent","revokeConsent","grantConsent"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var s=d.createElement("script");s.type="text/javascript",s.async=!0,s.src=r+"?sdkid="+e+"&lib="+t;var a=d.getElementsByTagName("script")[0];a.parentNode.insertBefore(s,a)};ttq.load('${id}');ttq.page();}(window,document,'ttq');</script>\n`;
  }
  return h;
}
// Política de contenido: solo scripts con el nonce de esta respuesta (y los de las apps encendidas)
function politicaCSP(s, nonce) {
  const a = (s && s.apps) || {};
  const on = (k) => a[k] && a[k].activo;
  const script = ["'self'", `'nonce-${nonce}'`], connect = ["'self'"], img = ["'self'", 'data:', 'blob:', 'https:'], frame = ["'self'", 'https://www.google.com', 'https://maps.google.com'];
  if (on('metaPixel')) { script.push('https://connect.facebook.net'); connect.push('https://www.facebook.com', 'https://connect.facebook.net'); frame.push('https://www.facebook.com'); }
  if (on('ga4')) { script.push('https://www.googletagmanager.com'); connect.push('https://www.google-analytics.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://www.googletagmanager.com'); }
  if (on('tiktokPixel')) { script.push('https://analytics.tiktok.com'); connect.push('https://analytics.tiktok.com', 'https://*.tiktok.com'); }
  return [`default-src 'self'`, `script-src ${script.join(' ')}`, `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`, `font-src 'self' https://fonts.gstatic.com data:`,
    `img-src ${img.join(' ')}`, `media-src 'self'`, `connect-src ${connect.join(' ')}`, `frame-src ${frame.join(' ')}`, `worker-src 'self'`, `manifest-src 'self'`,
    `base-uri 'none'`, `form-action 'self'`, `object-src 'none'`, `frame-ancestors 'self'`].join('; ');
}

module.exports = {
  TEMAS, TEMAS_NUEVOS, temaDe, esNuevo, PALETAS, PRIVACIDAD_SUGERIDA, TIPOGRAFIAS, MODOS, SECCIONES, ICONOS, PANTALLAS, ETIQUETAS, APPS, APPS_ID, HOSTS, CAMPOS_PRODUCTO, MAX_SITIO,
  textoPlano, contraste, revisarContraste, sitioInicial, completarSitio, validarSitio, validarCategorias, validarProductoExtra, proveedorPago,
  vistaProductoTema, vistaSitio, codigoApps, politicaCSP, whatsappValido: (v) => { try { return whatsapp(v); } catch (e) { return null; } },
};
