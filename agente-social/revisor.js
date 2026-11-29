// Revisor obligatorio: corre antes de programar y justo antes de publicar.
// Reglas fijas (medidas, video, WhatsApp, precios y datos del catálogo, marcas prohibidas, años,
// hashtags, afirmaciones, etiqueta de IA, repetidas) + ojo de editor con la IA del panel
// (ortografía y lo visual). Si algo grave falla o la nota es menor a 7, no se publica.
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { execFile } = require('child_process');
const store = require('./store');
const ia = require('./ia');
const adapters = require('./adapters');
const marca = require('./marca');
const gtideos = require('./gtideos');

const NOTA_MINIMA = 7;
const DIAS_REPETIDA = 7;
const FORMATOS = {
  publicacion: { ratios: [[0.8, '4:5'], [1, '1:1']] },
  carrusel: { ratios: [[0.8, '4:5'], [1, '1:1']] },
  historia: { ratios: [[0.5625, '9:16']] },
  reel: { ratios: [[0.5625, '9:16']] },
};
const formatoDe = (p) => (FORMATOS[p.formato] ? p.formato : p.video ? 'reel' : 'publicacion');
const digitos = (t) => String(t || '').replace(/\D/g, '');
const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function rutaFfmpeg() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { const p = require('ffmpeg-static'); if (p && fs.existsSync(p)) return p; } catch (e) {}
  return 'ffmpeg';
}
// Medidas, duración y audio leyendo lo que ffmpeg dice del archivo
function medir(buf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rev-'));
  const f = path.join(dir, 'm');
  fs.writeFileSync(f, buf);
  return new Promise((ok) => {
    execFile(rutaFfmpeg(), ['-hide_banner', '-i', f], { maxBuffer: 1 << 22 }, (_e, _o, err) => {
      fs.rmSync(dir, { recursive: true, force: true });
      const s = String(err || '');
      const v = s.match(/Video: [^\n]*?(\d{2,5})x(\d{2,5})/);
      const d = s.match(/Duration: (\d+):(\d+):([\d.]+)/);
      ok({
        ancho: v ? +v[1] : 0, alto: v ? +v[2] : 0,
        duracion: d && !/Duration: N\/A/.test(s) ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null,
        audio: /Stream #[^\n]*Audio:/.test(s),
      });
    });
  });
}
// Fotogramas o miniatura JPEG (máx. 1080 px) para que la IA los vea
function jpegs(buf, esVideo, duracion) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rev-'));
  const f = path.join(dir, 'in');
  fs.writeFileSync(f, buf);
  const tiempos = esVideo ? [0.5, Math.max(1, (duracion || 3) / 2), Math.max(1, (duracion || 3) - 1)] : [null];
  return Promise.all(tiempos.map((t, i) => new Promise((ok) => {
    const sal = path.join(dir, i + '.jpg');
    const args = ['-hide_banner', '-loglevel', 'error', '-y', ...(t != null ? ['-ss', String(t)] : []), '-i', f, '-frames:v', '1', '-vf', "scale='min(1080,iw)':-2", '-q:v', '4', sal];
    execFile(rutaFfmpeg(), args, () => ok(fs.existsSync(sal) ? fs.readFileSync(sal) : null));
  }))).then((r) => { fs.rmSync(dir, { recursive: true, force: true }); return r.filter(Boolean); });
}

async function leer(url, base) {
  if (!url) return null;
  if (url.startsWith('/')) {
    const b = await store.leerArchivo(url).catch(() => null);
    if (b) return b;
    if (!base) return null;
    url = base + url;
  }
  try { const r = await fetch(url, { signal: AbortSignal.timeout(20000) }); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; } catch (e) { return null; }
}

// Catálogo de la marca: datos.js de su página (NEGOCIO y PRODUCTOS). Es la página del propio usuario;
// se evalúa aislado y con tiempo límite, solo para leer los datos. Cache de 30 min.
const cacheCat = new Map();
// Las promos vigentes armadas en el panel también cuentan como precio válido de su producto
function conPromos(cat, empresa) {
  const vig = gtideos.vigentes(empresa && empresa.promosGtide);
  if (!cat || !cat.productos || !vig.length) return cat;
  const de = (p) => vig.filter((x) => (x.sku && x.sku === p.sku) || (x.nombre && norm(x.nombre) === norm(p.nombre))).map((x) => x.precioPromo);
  return { ...cat, productos: cat.productos.map((p) => ({ ...p, promos: de(p) })) };
}
async function catalogo(empresa) {
  return conPromos(await catalogoBase(empresa), empresa);
}
async function catalogoBase(empresa) {
  // 1) Catálogo verificado del portafolio con precios; 2) en g-TIDE, el del asistente (G-Tide AI OS); 3) datos.js de su página
  const delPortafolio = marca.catalogoRevisor(empresa);
  if (delPortafolio && delPortafolio.productos.some((p) => p.precio)) return delPortafolio;
  let aviso = '';
  if (gtideos.esGtide(empresa) && gtideos.activo()) {
    try { return await gtideos.catalogo(); } catch (e) { aviso = 'No pude leer el catálogo del asistente de g-TIDE (' + e.message + ')'; }
  }
  if (!aviso) return delPortafolio || catalogoUrl(empresa);
  const base = await catalogoUrl(empresa);
  if (base && !base.error) return { ...base, aviso };
  return delPortafolio ? { ...delPortafolio, aviso } : { error: aviso };
}
async function catalogoUrl(empresa) {
  const url = empresa && empresa.revisor && empresa.revisor.catalogoUrl;
  if (!url) return null;
  const c = cacheCat.get(url);
  if (c && Date.now() - c.t < 30 * 60 * 1000) return c.v;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    const js = await r.text();
    const v = vm.runInNewContext(js + '\n;({ NEGOCIO: typeof NEGOCIO !== "undefined" ? NEGOCIO : null, PRODUCTOS: typeof PRODUCTOS !== "undefined" ? PRODUCTOS : [] })', Object.create(null), { timeout: 200 });
    const productos = (v.PRODUCTOS || []).map((p) => ({
      nombre: String(p.nombre || ''), precio: Number(p.precio) || null,
      watts: (p.specs || []).map((s) => String(s[0])).filter((s) => /\bW$/.test(s)).map((s) => parseInt(s, 10)),
    })).filter((p) => p.nombre);
    const res = { productos, whatsapp: v.NEGOCIO && v.NEGOCIO.whatsapp, ciudad: v.NEGOCIO && v.NEGOCIO.ciudad };
    cacheCat.set(url, { t: Date.now(), v: res });
    return res;
  } catch (e) {
    return { error: 'No pude leer el catálogo (' + e.message + ')' };
  }
}

const CIUDADES = ['CDMX', 'Ciudad de Mexico', 'Puebla', 'Veracruz', 'Tlaxcala', 'Apizaco', 'Tlaxco', 'Xalapa', 'Boca del Rio', 'Monterrey', 'Guadalajara', 'Queretaro'];
const AFIRMACIONES = [
  [/el m[aá]s barato|la m[aá]s barata|los m[aá]s baratos/i, 'Dice que es "el más barato": no se puede comprobar.', 'Quítalo o cámbialo por el precio real.'],
  [/100\s*%\s*original/i, 'Dice "100% original": es una promesa que no se puede comprobar en el post.', 'Quítalo o di "Distribuidor directo" si es verdad.'],
  [/mejor precio (de|del|en) (m[eé]xico|mercado|todo)/i, 'Dice "mejor precio de México": no se puede comprobar.', 'Quítalo.'],
];
// Estilo humano premium: frases de robot, exceso de emojis/mayúsculas, y la IA solo para promos (máx. 1 de cada 4)
const FRASES_ROBOT = [/eleva tu/i, /\bdescubre\b/i, /sum[eé]rgete/i, /no te lo pierdas/i, /calidad premium/i, /revoluciona/i, /\bincre[ií]ble\b/i, /aliado perfecto/i,
  /al siguiente nivel/i, /experiencia (única|inigualable|sin igual)/i, /lleva tu \w+ a otro nivel/i, /dise[nñ]ado para ti/i];
const EMOJI = /\p{Extended_Pictographic}/gu;
const SIGLAS = new Set(['RGB', 'USB', 'LED', 'CDMX', 'MXN', 'IPX4', 'IP66', 'IP67', 'HEYSONG', 'GTIDE', 'G-TIDE', 'CELMAXX', 'TWS', 'ANC', 'WATTS']);
const esIA = (p) => !!p.imagenIA || /(imagen|escena|fondo|foto)[^.\n]{0,30}(creada|hecha|generada) con IA/i.test(p.texto || '');
const esPromo = (p) => /\$\s?\d|promo|oferta|lanzamiento|descuento|precio especial|mayoreo/i.test(p.texto || '');
const ESCASEZ =/[uú]ltimas? \d+ (horas|piezas|unidades)|quedan (solo )?\d+|solo (por )?hoy|termina (hoy|en \d+)/i;

// Reglas fijas sobre el texto. Devuelve problemas { grave, que, como }.
function revisarTexto(pub, empresa, ctx) {
  const P = [];
  const texto = String(pub.texto || '');
  const tags = pub.hashtags || [];
  const todo = texto + ' ' + tags.join(' ');
  const cfg = (empresa && empresa.revisor) || {};
  const formato = formatoDe(pub);

  if (!texto.trim() && formato !== 'historia') P.push({ grave: true, que: 'No tiene texto.', como: 'Escribe el texto de la publicación.' });

  const vetada = adapters.marcaVetada(pub, empresa);
  if (vetada) P.push({ grave: true, que: `Menciona "${vetada}", que está en "No mencionar" de ${empresa.nombre}.`, como: 'Quita esa marca del texto y los hashtags (o agrega una excepción con "+").' });

  const anio = (ctx.ahora || new Date()).getFullYear();
  const viejos = [...new Set((todo.match(/(?<!\d)20\d\d(?!\d)/g) || []).filter((y) => +y < anio))];
  if (viejos.length) P.push({ grave: true, que: `Menciona años pasados: ${viejos.join(', ')}.`, como: `Cámbialos por ${anio} o quítalos.` });

  const rotos = tags.filter((h) => !/^#[\p{L}\p{N}_]+$/u.test(h));
  if (rotos.length) P.push({ grave: true, que: `Hashtags rotos: ${rotos.join(' ')}.`, como: 'Cada hashtag empieza con # y va sin espacios, guiones ni signos.' });
  if (tags.length > 30) P.push({ grave: true, que: `Tiene ${tags.length} hashtags (Instagram acepta 30).`, como: 'Deja los 8 a 15 más relevantes.' });

  // WhatsApp: cualquier teléfono del texto debe ser el de la marca
  const wa = digitos(cfg.whatsapp || (ctx.cat && ctx.cat.whatsapp)).slice(-10);
  if (wa) {
    const tels = (texto.match(/(?:\+?52[\s.-]?)?\(?\d{2,3}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}/g) || []).map((t) => digitos(t).slice(-10)).filter((t) => t.length === 10);
    const malos = tels.filter((t) => t !== wa);
    if (malos.length) P.push({ grave: true, que: `El teléfono ${malos.join(', ')} no es el WhatsApp de ${empresa.nombre}.`, como: `Usa ${cfg.whatsapp || wa}.` });
  }

  // Precios y watts contra el catálogo (solo de los modelos que menciona)
  const cat = ctx.cat;
  if (cat && cat.productos && cat.productos.length) {
    const n = norm(todo);
    const mencion = [];
    for (const p of [...cat.productos].sort((a, b) => b.nombre.length - a.nombre.length)) {
      const k = norm(p.nombre);
      const re = new RegExp('(^|[^a-z0-9])' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z0-9])');
      if (re.test(n) && !mencion.some((m) => norm(m.nombre).includes(k))) mencion.push(p);
    }
    const precios = (texto.match(/\$\s?\d[\d,]*(\.\d+)?/g) || []).map((x) => Math.round(parseFloat(x.replace(/[$,\s]/g, ''))));
    if (precios.length && mencion.length) {
      const validos = mencion.flatMap((p) => [p.precio, ...(p.promos || [])]).filter(Boolean);
      const malos = precios.filter((x) => !validos.includes(x));
      if (!validos.length) P.push({ grave: true, que: `Pone precio a ${mencion.map((p) => p.nombre).join(', ')}, pero el catálogo no tiene precio confirmado.`, como: 'Quita el precio o ponlo primero en el catálogo de la página.' });
      else if (malos.length) P.push({ grave: true, que: `El precio $${malos.join(', $')} no coincide con el catálogo (${mencion.filter((p) => p.precio).map((p) => p.nombre + ' $' + p.precio.toLocaleString('en-US')).join(', ')}).`, como: 'Corrige el precio para que sea igual al de la página.' });
    }
    const watts = (texto.match(/(\d{1,4})\s*(w\b|watts?\b)/gi) || []).map((x) => parseInt(x, 10));
    const sinVerificar = mencion.filter((p) => p.verificado === false);
    if (watts.length && sinVerificar.length) P.push({ grave: true, que: `Usa datos técnicos de ${sinVerificar.map((p) => p.nombre).join(', ')}, que no está verificado en el portafolio de la marca.`, como: 'Verifica el producto en el portafolio (fuente oficial y fecha) o quita los datos.' });
    if (watts.length && mencion.length === 1 && mencion[0].watts.length) {
      const malos = watts.filter((w) => !mencion[0].watts.includes(w));
      if (malos.length) P.push({ grave: true, que: `Dice ${malos.join(', ')} W, pero la ${mencion[0].nombre} es de ${mencion[0].watts.join('/')} W según el catálogo.`, como: `Cámbialo a ${mencion[0].watts[0]} W.` });
    }
    if (cat.aviso) P.push({ grave: false, que: cat.aviso + ': se revisó con el catálogo de respaldo.', como: 'Revisa que el asistente de g-TIDE esté en línea.' });
  } else if (cat && cat.error) {
    P.push({ grave: false, que: cat.error + ': no se revisaron precios ni datos técnicos.', como: 'Revisa el link del catálogo en las reglas del revisor de la marca.' });
  }

  // Sucursales: solo las que la marca tiene registradas
  if (/sucursal/i.test(texto)) {
    const tiene = String(cfg.sucursales || '').split(/[,;|\n]/).map((s) => norm(s).trim()).filter(Boolean);
    const dichas = CIUDADES.filter((c) => norm(texto).includes(norm(c)));
    if (!tiene.length) P.push({ grave: true, que: `Habla de sucursales${dichas.length ? ' (' + dichas.join(', ') + ')' : ''}, pero ${empresa.nombre} no tiene sucursales registradas.`, como: 'Registra las sucursales reales en las reglas del revisor de la marca, o quita esa línea.' });
    else {
      const sobran = dichas.filter((c) => !tiene.some((t) => t.includes(norm(c)) || norm(c).includes(t)));
      if (sobran.length) P.push({ grave: true, que: `Menciona sucursal en ${sobran.join(', ')}, que no está registrada para ${empresa.nombre}.`, como: 'Quítala o agrégala si de verdad existe.' });
    }
  }

  for (const [re, que, como] of AFIRMACIONES) if (re.test(todo)) P.push({ grave: true, que, como });
  if (ESCASEZ.test(texto)) P.push({ grave: false, que: 'Tiene urgencia o cuenta regresiva ("quedan…", "solo hoy").', como: 'Déjala solo si el número y la fecha son reales.' });

  if (pub.imagenIA && !/\bIA\b|inteligencia artificial/i.test(texto)) P.push({ grave: true, que: 'La imagen es de IA y el texto no lo avisa.', como: 'Agrega al final "(Imagen creada con IA)".' });

  // Que suene a vendedor de tienda, no a robot
  const tono = (empresa && empresa.portafolio && empresa.portafolio.tono) || {};
  const prohibidasMarca = (tono.prohibidas || []).filter((f) => norm(texto).includes(norm(f)));
  const robot = [...FRASES_ROBOT.map((re) => (texto.match(re) || [])[0]).filter(Boolean), ...prohibidasMarca];
  if (robot.length) P.push({ grave: true, que: `Suena a robot: "${robot.join('", "')}".`, como: 'Dilo como lo diría el vendedor en la tienda: concreto y con una situación real.' });
  const emojis = (texto.match(EMOJI) || []).length;
  const maxEmo = tono.maxEmojis != null ? tono.maxEmojis : 6;
  if (emojis > maxEmo) P.push({ grave: true, que: `Tiene ${emojis} emojis (máximo ${maxEmo} para ${empresa.nombre}).`, como: 'Deja 2 o 3 que de verdad aporten.' });
  else if (emojis > 3) P.push({ grave: false, que: `Tiene ${emojis} emojis; con 3 se ve más cuidado.`, como: 'Quita los que solo decoran.' });
  const gritos = (texto.match(/(?<!\p{L})\p{Lu}{4,}(?!\p{L})/gu) || []).filter((w) => !SIGLAS.has(w));
  if (gritos.length >= 6) P.push({ grave: true, que: `Demasiadas MAYÚSCULAS (${gritos.slice(0, 4).join(', ')}…).`, como: 'Escribe normal; deja mayúsculas solo para el nombre del modelo.' });
  else if (gritos.length >= 3) P.push({ grave: false, que: `Varias palabras en MAYÚSCULAS (${gritos.join(', ')}).`, como: 'Bájalas a minúsculas: se lee como grito.' });
  if ((texto.match(/!/g) || []).length > 4) P.push({ grave: false, que: 'Muchos signos de exclamación.', como: 'Deja uno, al final.' });

  // IA: solo en promos o portadas, con etiqueta, y no más de 1 de cada 4 publicaciones de la cuenta
  if (esIA(pub)) {
    if (!esPromo(pub) || formato === 'carrusel' || formato === 'reel') P.push({ grave: true, que: 'Usa imagen de IA en una publicación normal.', como: 'Usa una foto o video real de la biblioteca (tienda, producto en uso, cliente con permiso). La IA solo va en promos o portadas.' });
    const fechaDe = (p) => new Date(p.publicado || p.fechaProgramada || p.creado || 0).getTime();
    const t0 = fechaDe(pub) || Date.now();
    const vecinas = (ctx.publicaciones || []).filter((o) => o.id !== pub.id && o.empresaId === pub.empresaId && o.plataforma === pub.plataforma && ['publicado', 'programado'].includes(o.estado))
      .sort((a, b) => Math.abs(fechaDe(a) - t0) - Math.abs(fechaDe(b) - t0)).slice(0, 3);
    const otrasIA = vecinas.filter(esIA).length;
    if (otrasIA) P.push({ grave: true, que: `Hay ${otrasIA + 1} imágenes de IA entre 4 publicaciones seguidas de esta cuenta (máximo 1 de cada 4).`, como: 'Cambia esta o las de al lado por fotos o videos reales.' });
  }

  // Repetida: mismo texto en la misma cuenta en los últimos días
  const clave = (p) => norm(p.texto).replace(/[^a-z0-9]/g, '').slice(0, 120);
  const fecha = (p) => new Date(p.publicado || p.fechaProgramada || p.creado || 0).getTime();
  const k = clave(pub);
  const t = fecha(pub) || Date.now();
  const rep = k.length > 30 && (ctx.publicaciones || []).find((o) => o.id !== pub.id && o.empresaId === pub.empresaId && o.plataforma === pub.plataforma &&
    ['publicado', 'programado'].includes(o.estado) && Math.abs(fecha(o) - t) < DIAS_REPETIDA * 864e5 && clave(o) === k);
  if (rep) P.push({ grave: true, que: `Repite una publicación de esta misma cuenta (${String(rep.publicado || rep.fechaProgramada || '').slice(0, 10)}).`, como: 'Cambia el texto o sepáralas más de una semana.' });
  return P;
}

// Medidas de foto/video según el tipo
function revisarMedidas(formato, piezas, pub) {
  const P = [];
  const reglas = FORMATOS[formato];
  piezas.forEach((m, i) => {
    const cual = piezas.length > 1 ? `La foto ${i + 1}` : pub.video ? 'El video' : 'La imagen';
    if (!m.ancho) { P.push({ grave: true, que: `${cual} no se pudo leer.`, como: 'Vuelve a subirla (JPG, PNG o MP4).' }); return; }
    const r = m.ancho / m.alto;
    const ok = reglas.ratios.find(([x]) => Math.abs(r - x) <= 0.02);
    if (!ok) P.push({ grave: true, que: `${cual} mide ${m.ancho}×${m.alto}; para ${formato} debe ser ${reglas.ratios.map((x) => x[1]).join(' o ')}.`, como: formato === 'historia' || formato === 'reel' ? 'Usa el diseño vertical 1080×1920.' : 'Usa 1080×1350 (4:5) o 1080×1080 (1:1).' });
    if (m.ancho < 1080) P.push({ grave: true, que: `${cual} tiene ${m.ancho} px de ancho (mínimo 1080).`, como: 'Expórtala a 1080 px de ancho o más.' });
  });
  if (formato === 'carrusel' && piezas.length > 1 && piezas.some((m) => m.ancho !== piezas[0].ancho || m.alto !== piezas[0].alto)) {
    P.push({ grave: true, que: 'Las fotos del carrusel no son todas del mismo tamaño.', como: 'Exporta todas a la misma medida (ej. 1080×1350).' });
  }
  if (pub.video && piezas[0] && piezas[0].ancho) {
    const v = piezas[0];
    if (!/^video\/(mp4|quicktime)$/.test(pub.video.tipo || 'video/mp4')) P.push({ grave: true, que: 'El video no es MP4 ni MOV.', como: 'Expórtalo en MP4.' });
    if (v.duracion != null) {
      if (formato === 'historia' && v.duracion > 60) P.push({ grave: true, que: `La historia dura ${Math.round(v.duracion)} s (máximo 60).`, como: 'Recórtala a 60 s o menos.' });
      if (formato === 'reel' && v.duracion < 3) P.push({ grave: true, que: `El reel dura ${v.duracion.toFixed(1)} s (mínimo 3).`, como: 'Usa un video de 3 s o más.' });
      if (formato === 'reel' && v.duracion > 900) P.push({ grave: true, que: `El reel dura ${Math.round(v.duracion / 60)} min (máximo 15).`, como: 'Recórtalo.' });
      else if (formato === 'reel' && v.duracion > 90) P.push({ grave: false, que: `El reel dura ${Math.round(v.duracion)} s; los de 15 a 60 s suelen rendir más.`, como: 'Considera una versión corta.' });
    }
    if (formato === 'reel' && !v.audio) P.push({ grave: true, que: 'El reel no tiene audio.', como: 'Agrégale música o voz antes de subirlo.' });
  }
  return P;
}

async function revisar(pub, empresa, ctx = {}) {
  const formato = formatoDe(pub);
  const problemas = [];
  const cat = await catalogo(empresa);
  problemas.push(...revisarTexto(pub, empresa, { ...ctx, cat }));

  // Medios
  const urls = formato === 'carrusel' ? (pub.imagenes || []) : pub.imagenUrl ? [pub.imagenUrl] : [];
  const necesita = pub.plataforma === 'instagram' || formato !== 'publicacion';
  let bufs = [];
  if (pub.video) bufs = [await store.leerArchivo(pub.video.archivo).catch(() => null)];
  else bufs = await Promise.all(urls.map((u) => leer(u, ctx.base)));
  if (formato === 'carrusel' && urls.length < 2) problemas.push({ grave: true, que: `El carrusel tiene ${urls.length} foto(s).`, como: 'Agrega de 2 a 10 fotos.' });
  if (formato === 'reel' && !pub.video) problemas.push({ grave: true, que: 'El reel no tiene video.', como: 'Súbelo en "Nuevo video".' });
  if (!pub.video && !urls.length && necesita && formato !== 'carrusel') problemas.push({ grave: true, que: 'No tiene imagen.', como: 'Sube la foto o el diseño.' });
  const piezas = await Promise.all(bufs.map((b) => (b ? medir(b) : { ancho: 0, alto: 0 })));
  if (bufs.length) problemas.push(...revisarMedidas(formato, piezas, pub));

  // Ojo de editor (ortografía y visual) con la IA del panel
  let editor = null;
  if (ia.hayClave && ia.revisarComoEditor && !ctx.sinIA) {
    try {
      const fotos = [];
      for (let i = 0; i < bufs.length && fotos.length < 10; i++) if (bufs[i]) fotos.push(...await jpegs(bufs[i], !!pub.video, piezas[i] && piezas[i].duracion));
      editor = await ia.revisarComoEditor({ empresa, pub, formato, fotos, medidas: piezas });
      for (const x of editor.problemas || []) problemas.push({ grave: !!x.grave, que: x.que, como: x.como, ia: true });
      // Si "se ve a IA" baja 2 puntos; si además no está etiquetada como IA, no sale
      if (editor.pareceIA) {
        editor.nota = Math.max(1, editor.nota - 2);
        problemas.push({ grave: !esIA(pub), que: 'La imagen se ve hecha con IA' + (editor.porQueIA ? ': ' + editor.porQueIA : '') + '.', como: 'Usa una foto real del producto o la tienda.', ia: true });
      }
    } catch (e) {
      problemas.push({ grave: false, que: 'El editor con IA no pudo revisar: ' + e.message, como: 'Revisa tú la ortografía y la imagen antes de publicar.' });
    }
  } else {
    problemas.push({ grave: false, que: 'Sin IA conectada: no se revisó ortografía ni calidad visual.', como: 'Revísalas tú antes de publicar.' });
  }

  const graves = problemas.filter((p) => p.grave).length;
  const avisos = problemas.length - graves;
  const notaReglas = Math.max(1, 10 - graves * 3 - avisos);
  const nota = Math.max(1, Math.min(10, Math.round(editor && editor.nota ? Math.min(editor.nota, notaReglas) : notaReglas)));
  return {
    fecha: new Date().toISOString(), formato, nota,
    aprobado: graves === 0 && nota >= NOTA_MINIMA,
    problemas, cambiaria: (editor && editor.cambiaria) || problemas.map((p) => p.como).filter(Boolean).slice(0, 5),
    conIA: !!editor,
  };
}

// Texto corto para el error de "no se publicó"
const resumen = (r) => `Revisor: ${r.nota}/10. ` + r.problemas.filter((p) => p.grave).map((p) => p.que).slice(0, 3).join(' ') + (r.nota < NOTA_MINIMA ? ' Nota menor a 7.' : '');

module.exports = { revisar, revisarTexto, revisarMedidas, medir, catalogo, resumen, NOTA_MINIMA };
