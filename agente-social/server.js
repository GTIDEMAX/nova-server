// AGENTE SOCIAL — Backend + panel web
// Gestiona varias empresas: crea contenido con IA, programa y publica en redes,
// y redacta respuestas de atencion al cliente (WhatsApp, Instagram, etc.).
// Las horas que se programan en el panel son de Mexico; Render corre en UTC
process.env.TZ = process.env.TZ || 'America/Mexico_City';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const store = require('./store');
const { estado, guardar, id } = store;
const ia = require('./ia');
const adapters = require('./adapters');
const scheduler = require('./scheduler');
const feed = require('./feed');
const imagen = require('./imagen');
const recordatorios = require('./recordatorios');
const spots = require('./spots');
const tienda = require('./tienda');
const resultados = require('./resultados');
const revisor = require('./revisor');
const usuarios = require('./usuarios');
const marca = require('./marca');
const portafolio = require('./portafolio');
const gtideos = require('./gtideos');

const PORT = process.env.PORT || 4000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

// Convierte una ruta de imagen relativa (/generated/x.png) en URL absoluta,
// necesaria para publicar en redes (Meta exige URL publica completa).
function absolutizar(url, base) {
  if (url && url.startsWith('/') && base) return base + url;
  return url;
}
function baseDeReq(req) {
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return proto + '://' + (req.headers.host || '');
}

// ---------- utilidades ----------
function enviarJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

const MAX_BODY = 15 * 1024 * 1024; // una foto de 10 MB en base64 ocupa ~13.4 MB

function leerCrudo(req) {
  return new Promise((resolve, reject) => {
    const trozos = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total <= MAX_BODY) return trozos.push(c);
      reject(new Error('Contenido demasiado grande'));
      req.destroy();
    });
    req.on('end', () => resolve(Buffer.concat(trozos)));
    req.on('error', reject);
  });
}

function parsearBody(crudo) {
  try { return JSON.parse(crudo.toString('utf8')) || {}; } catch (e) { return {}; }
}

async function leerBody(req) {
  return parsearBody(await leerCrudo(req));
}

// ---------- acceso ----------
const hash = (t) => crypto.createHash('sha256').update(t).digest();
const igual = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));

// Rutas que deben abrir sin contrasena: Meta descarga las fotos, las webs leen feed/widget,
// el webhook se valida con firma y el bot con su propio token.
// La tienda la abre cualquiera; las acciones del dueno se validan con su PIN (header X-Tienda-Pin).
function esPublica(ruta) {
  if (ruta.includes('..')) return false;
  return ruta === '/webhook/whatsapp' || ruta === '/portafolio' || /^\/(feed|widget|uploads|generated|tienda|tienda-foto|tienda-musica)\//.test(ruta) || /^\/api\/(bot|tienda)\//.test(ruta);
}

// Devuelve true si puede pasar; si no, ya respondio. Sin PANEL_PASSWORD el panel queda cerrado.
// shortcut: un solo usuario y sin limite de intentos, cambiar cuando entren clientes o empleados
function autorizar(req, res) {
  const clave = process.env.PANEL_PASSWORD || '';
  if (clave.length < 12) {
    enviarJSON(res, 503, { error: 'Panel cerrado: define PANEL_PASSWORD (12 caracteres o mas) en Render > Environment.' });
    return false;
  }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (usuarios.bloqueada(ip)) { enviarJSON(res, 429, { error: 'Demasiados intentos. Espera 15 minutos.' }); return false; }
  const basic = /^Basic (.+)$/i.exec(req.headers.authorization || '');
  const par = basic ? Buffer.from(basic[1], 'base64').toString('utf8') : '';
  const nombre = par.includes(':') ? par.slice(0, par.indexOf(':')) : '';
  const dado = par.includes(':') ? par.slice(par.indexOf(':') + 1) : '';
  // Cada persona entra con su usuario y clave; con PANEL_PASSWORD (cualquier usuario) entra el dueño
  req.usuario = dado ? usuarios.identificar(estado.usuarios, nombre, dado, (c) => igual(c, clave)) : null;
  if (!req.usuario) {
    if (basic) usuarios.fallo(ip);
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Agente Social", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Contraseña requerida');
    return false;
  }
  // El navegador manda la clave solo: exigir JSON impide que otra web dispare acciones (CSRF)
  // Excepcion: la subida de video (POST /api/videos) manda el archivo tal cual. video/mp4 o quicktime
  // tampoco es un tipo que un formulario de otra web pueda mandar sin permiso del navegador.
  const ct = req.headers['content-type'] || '';
  const esVideo = req.method === 'POST' && req.url.split('?')[0] === '/api/videos' && /^video\/(mp4|quicktime)\s*(;|$)/i.test(ct);
  if (req.method !== 'GET' && req.method !== 'HEAD' && !esVideo && !/^application\/json/i.test(ct)) {
    enviarJSON(res, 415, { error: 'Se requiere Content-Type application/json' });
    return false;
  }
  return true;
}

function servirEstatico(req, res) {
  let ruta = req.url === '/' ? '/index.html' : req.url.split('?')[0];
  const archivo = path.join(PUBLIC_DIR, path.normalize(ruta).replace(/^(\.\.[/\\])+/, ''));
  fs.readFile(archivo, (err, contenido) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(archivo)] || 'application/octet-stream' });
    res.end(contenido);
  });
}

// Las fotos viven en el almacen: el disco de Render se borra en cada reinicio
async function servirImagen(req, res, ruta) {
  const buf = await store.leerArchivo(ruta);
  if (!buf) return servirEstatico(req, res);
  res.writeHead(200, { 'Content-Type': MIME[path.extname(ruta)] || 'application/octet-stream' });
  res.end(buf);
}

// Bitácora general (usuarios, marcas, ajustes): las últimas 500 acciones
function bitacora(yo, accion, detalle) {
  estado.bitacora.push({ quien: yo ? yo.usuario : 'sistema', rol: yo ? yo.rol : 'sistema', accion, detalle: detalle || '', fecha: new Date().toISOString() });
  if (estado.bitacora.length > 500) estado.bitacora = estado.bitacora.slice(-500);
}
// Marketing: solo sale sin el dueño si el revisor da 8+ y el ajuste está encendido
function puedeSalirSinDueno(yo, r) {
  if (!yo || yo.rol === 'dueno') return true;
  return estado.control.marketingSinAprobacion !== false && r.aprobado && r.nota >= usuarios.UMBRAL.marketing;
}

function buscar(coleccion, idBuscado) {
  return estado[coleccion].find((x) => x.id === idBuscado);
}

// ---------- Videos (Reels / videos de Facebook) ----------
const MAX_VIDEO = 100 * 1024 * 1024;
function leerBinario(req, max) {
  return new Promise((resolve, reject) => {
    const trozos = []; let total = 0;
    req.on('data', (c) => { total += c.length; if (total > max) { reject(new Error('El video pesa más de 100 MB')); req.destroy(); } else trozos.push(c); });
    req.on('end', () => resolve(Buffer.concat(trozos)));
    req.on('error', reject);
  });
}
// Sube el video una sola vez; varias publicaciones (Facebook, Instagram...) lo comparten
async function subirVideo(req, res) {
  const tipo = String(req.headers['content-type'] || '').split(';')[0].trim();
  if (!/^video\/(mp4|quicktime)$/.test(tipo)) return enviarJSON(res, 400, { error: 'Sube un video MP4 o MOV' });
  let buf;
  try { buf = await leerBinario(req, MAX_VIDEO); } catch (e) { return enviarJSON(res, 400, { error: e.message }); }
  if (buf.length < 1000) return enviarJSON(res, 400, { error: 'El video llegó vacío' });
  const archivo = 'video-' + id();
  await store.guardarArchivo(archivo, buf, tipo);
  const nombre = decodeURIComponent(String(req.headers['x-nombre'] || 'video.mp4')).replace(/[^\w.\- ]/g, '_').slice(0, 80);
  return enviarJSON(res, 201, { video: { archivo, tipo, bytes: buf.length, nombre } });
}
// Para ver el video en el panel (con soporte de adelantar/atrasar)
async function servirVideo(req, res, archivo) {
  if (!/^video-[a-z0-9]+$/.test(archivo)) return enviarJSON(res, 404, { error: 'Video no encontrado' });
  const buf = await store.leerArchivo(archivo);
  if (!buf) return enviarJSON(res, 404, { error: 'Video no encontrado' });
  const pub = estado.publicaciones.find((p) => p.video && p.video.archivo === archivo);
  const tipo = (pub && pub.video.tipo) || 'video/mp4';
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const ini = m[1] ? +m[1] : 0, fin = m[2] ? Math.min(+m[2], buf.length - 1) : buf.length - 1;
    res.writeHead(206, { 'Content-Type': tipo, 'Content-Range': `bytes ${ini}-${fin}/${buf.length}`, 'Accept-Ranges': 'bytes', 'Content-Length': fin - ini + 1 });
    return res.end(buf.subarray(ini, fin + 1));
  }
  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': buf.length, 'Accept-Ranges': 'bytes' });
  res.end(buf);
}

// ---------- API ----------
async function manejarAPI(req, res, ruta) {
  const partes = ruta.split('/').filter(Boolean); // ['api', ...]
  const recurso = partes[1];
  // Los videos llegan como archivo (no JSON): se atienden antes de leer el cuerpo
  if (recurso === 'videos' && !partes[2] && req.method === 'POST') return subirVideo(req, res);
  if (recurso === 'videos' && partes[2] && req.method === 'GET') return servirVideo(req, res, partes[2]);
  const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await leerBody(req) : {};
  const yo = req.usuario || { usuario: 'dueño', rol: 'dueno' };
  const negado = usuarios.negado(yo, recurso, req.method, partes);
  if (negado) return enviarJSON(res, 403, { error: negado });

  // Quién soy (para que el panel muestre solo lo que me toca)
  if (recurso === 'yo' && req.method === 'GET') return enviarJSON(res, 200, { ...yo, umbral: usuarios.UMBRAL[yo.rol] });

  // ----- Equipo (solo dueño): crear, cambiar clave, cambiar rol, desactivar -----
  if (recurso === 'usuarios') {
    if (req.method === 'GET') return enviarJSON(res, 200, { usuarios: estado.usuarios.map(usuarios.publico) });
    if (req.method === 'POST' && !partes[2]) {
      const err = usuarios.validarNuevo(estado.usuarios, body);
      if (err) return enviarJSON(res, 400, { error: err });
      const u = { id: id(), usuario: String(body.usuario).trim().toLowerCase(), nombre: String(body.nombre || '').trim().slice(0, 60), rol: body.rol, activo: true, creado: new Date().toISOString(), creadoPor: yo.usuario, ...usuarios.hashClave(body.clave) };
      estado.usuarios.push(u);
      bitacora(yo, 'creó usuario', u.usuario + ' (' + usuarios.NOMBRE_ROL[u.rol] + ')');
      guardar();
      return enviarJSON(res, 201, usuarios.publico(u));
    }
    if (req.method === 'PATCH' && partes[2]) {
      const u = buscar('usuarios', partes[2]);
      if (!u) return enviarJSON(res, 404, { error: 'Usuario no encontrado' });
      if (body.clave !== undefined) {
        const err = usuarios.validarClave(body.clave);
        if (err) return enviarJSON(res, 400, { error: err });
        Object.assign(u, usuarios.hashClave(body.clave));
        bitacora(yo, 'cambió la clave de', u.usuario);
      }
      if (typeof body.activo === 'boolean') { u.activo = body.activo; bitacora(yo, body.activo ? 'reactivó a' : 'desactivó a', u.usuario); }
      if (usuarios.ROLES.includes(body.rol) && body.rol !== u.rol) { u.rol = body.rol; bitacora(yo, 'cambió el rol de', u.usuario + ' a ' + usuarios.NOMBRE_ROL[u.rol]); }
      if (typeof body.nombre === 'string') u.nombre = body.nombre.trim().slice(0, 60);
      guardar();
      return enviarJSON(res, 200, usuarios.publico(u));
    }
  }
  // Ajustes del dueño
  if (recurso === 'ajustes' && req.method === 'PATCH') {
    if (typeof body.marketingSinAprobacion === 'boolean') {
      estado.control.marketingSinAprobacion = body.marketingSinAprobacion;
      bitacora(yo, body.marketingSinAprobacion ? 'permitió que marketing publique si el revisor aprueba' : 'pidió aprobar todo lo de marketing');
    }
    guardar();
    return enviarJSON(res, 200, { control: estado.control });
  }
  // Portafolio de marca (solo dueño lo cambia; todos lo ven en /api/estado)
  if (recurso === 'marcas' && partes[2] && req.method === 'PATCH') {
    const e = buscar('empresas', partes[2]);
    if (!e) return enviarJSON(res, 404, { error: 'Marca no encontrada' });
    e.portafolio = marca.limpiar(body.portafolio || {});
    bitacora(yo, 'actualizó el portafolio de', e.nombre);
    guardar();
    return enviarJSON(res, 200, e);
  }
  // Asistente de WhatsApp de g-TIDE (G-Tide AI OS): su catálogo y las promos que ofrece (solo el dueño)
  if (recurso === 'gtideos') {
    const eg = buscar('empresas', process.env.GTIDE_OS_EMPRESA || 'mwxoc1vdjj1z9y');
    if (!eg) return enviarJSON(res, 404, { error: 'No encuentro la marca g-TIDE' });
    if (req.method === 'GET' && !partes[2]) {
      const out = { activo: gtideos.activo(), promos: eg.promosGtide || [], promosEnviadas: eg.promosGtideEnviadas || '' };
      if (out.activo) { try { out.catalogo = (await gtideos.catalogo(new URL(req.url, 'http://x').searchParams.has('forzar'))).productos; } catch (e) { out.error = 'No pude leer el catálogo del asistente (' + e.message + ')'; } }
      return enviarJSON(res, 200, out);
    }
    if (partes[2] === 'promos' && (req.method === 'PATCH' || (req.method === 'POST' && partes[3] === 'enviar'))) {
      const v = gtideos.limpiarPromos(body.promos);
      if (v.error) return enviarJSON(res, 400, { error: v.error });
      eg.promosGtide = v.promos;
      if (req.method === 'PATCH') { bitacora(yo, 'guardó promos de g-TIDE', v.promos.length + ' promos'); guardar(); return enviarJSON(res, 200, { promos: eg.promosGtide }); }
      const r = await gtideos.enviarPromos(v.promos);
      if (r.ok) eg.promosGtideEnviadas = new Date().toISOString();
      bitacora(yo, r.ok ? 'envió promos al asistente de g-TIDE' : 'falló el envío de promos a g-TIDE', r.ok ? v.promos.length + ' promos' : r.error);
      guardar();
      if (!r.ok) return enviarJSON(res, r.status === 400 ? 400 : 502, { error: r.error, promos: eg.promosGtide });
      return enviarJSON(res, 200, { ok: true, promos: eg.promosGtide, promosEnviadas: eg.promosGtideEnviadas });
    }
  }
  // Portafolio público: el dueño elige qué se muestra; los números son una foto que él actualiza
  if (recurso === 'portafolio' && !partes[2] && req.method === 'PATCH') {
    estado.portafolio = portafolio.limpiar(body, estado.portafolio);
    bitacora(yo, estado.portafolio.activo ? 'actualizó el portafolio público' : 'apagó el portafolio público');
    guardar();
    return enviarJSON(res, 200, { portafolio: estado.portafolio });
  }
  if (recurso === 'portafolio' && partes[2] === 'resultados' && req.method === 'POST') {
    const r = await portafolio.actualizarResultados(estado, resultados);
    guardar();
    return enviarJSON(res, 200, { ...r, portafolio: estado.portafolio });
  }
  if (recurso === 'bitacora' && req.method === 'GET') return enviarJSON(res, 200, { bitacora: estado.bitacora.slice(-200).reverse() });

  // Nueva publicacion de video: una por cada red elegida, todas con el mismo video
  if (recurso === 'publicaciones' && !partes[2] && req.method === 'POST') {
    const empresa = buscar('empresas', body.empresaId);
    if (!empresa) return enviarJSON(res, 400, { error: 'Elige la empresa' });
    const redes = (Array.isArray(body.plataformas) ? body.plataformas : []).filter((p) => ['facebook', 'instagram', 'tiktok'].includes(p));
    if (!redes.length) return enviarJSON(res, 400, { error: 'Elige al menos una red' });
    const hashtags = Array.isArray(body.hashtags) ? body.hashtags : [];
    const v = body.video;
    let creadas;
    if (v) {
      if (!/^video-[a-z0-9]+$/.test(v.archivo || '')) return enviarJSON(res, 400, { error: 'Primero sube el video' });
      const formato = body.formato === 'historia' ? 'historia' : 'reel';
      creadas = redes.map((plataforma) => ({
        id: id(), empresaId: empresa.id, plataforma, formato, texto: String(body.texto || ''), hashtags,
        video: { archivo: v.archivo, tipo: v.tipo || 'video/mp4', bytes: +v.bytes || 0, nombre: v.nombre || 'video.mp4' },
        estado: 'borrador', creado: new Date().toISOString(),
      }));
    } else {
      // Borrador de foto (publicación, historia o carrusel): las fotos se suben después con /foto
      const formato = ['publicacion', 'historia', 'carrusel'].includes(body.formato) ? body.formato : 'publicacion';
      creadas = redes.filter((r) => r !== 'tiktok').map((plataforma) => ({
        id: id(), empresaId: empresa.id, plataforma, formato, texto: String(body.texto || ''), hashtags,
        imagenUrl: '', imagenes: [], imagenIA: false, estado: 'borrador', fechaProgramada: null, creado: new Date().toISOString(),
      }));
      if (!creadas.length) return enviarJSON(res, 400, { error: 'TikTok solo acepta video' });
    }
    creadas.forEach((p) => usuarios.anotar(p, yo, 'creó'));
    estado.publicaciones.push(...creadas);
    guardar();
    return enviarJSON(res, 201, { publicaciones: creadas });
  }

  // ----- Tiendas (catalogos publicos): links, PIN del dueno y empresa donde se anuncian -----
  if (recurso === 'tiendas') return tienda.manejarPanel(req, res, partes, body);

  // Estado general (todo lo que necesita el panel)
  if (recurso === 'estado' && req.method === 'GET') {
    const vista = { ...estado, usuarios: yo.rol === 'dueno' ? estado.usuarios.map(usuarios.publico) : [], bitacora: undefined, yo: { ...yo, umbral: usuarios.UMBRAL[yo.rol] } };
    return enviarJSON(res, 200, { ...vista, iaActiva: ia.hayClave, modelo: ia.MODELO, imagenActiva: imagen.hayImagen, datos: store.modo, datosMotivo: store.motivo });
  }

  // Resultados reales (Meta) de una marca: ranking de mejores y peores y por qué
  if (recurso === 'resultados' && partes[2] && req.method === 'GET') {
    const empresa = buscar('empresas', partes[2]);
    if (!empresa) return enviarJSON(res, 404, { error: 'Empresa no encontrada' });
    const forzar = new URL(req.url, 'http://x').searchParams.has('forzar');
    const pubs = estado.publicaciones.filter((p) => p.empresaId === empresa.id);
    return enviarJSON(res, 200, await resultados.resultadosEmpresa(empresa, pubs, forzar));
  }

  // Biblioteca de fotos reales por marca y producto (las sube el equipo desde el celular)
  if (recurso === 'biblioteca') {
    if (req.method === 'POST' && !partes[2]) {
      const empresa = buscar('empresas', body.empresaId);
      if (!empresa) return enviarJSON(res, 400, { error: 'Elige la marca' });
      const m = String(body.data || '').match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
      if (!m) return enviarJSON(res, 400, { error: 'Formato de imagen no valido (usa JPG, PNG o WEBP)' });
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
      const buffer = Buffer.from(m[2], 'base64');
      if (buffer.length > 10 * 1024 * 1024) return enviarJSON(res, 400, { error: 'La foto es muy grande (max 10 MB)' });
      const foto = { id: id(), empresaId: empresa.id, producto: String(body.producto || '').trim().slice(0, 80), nota: String(body.nota || '').trim().slice(0, 140), creado: new Date().toISOString() };
      foto.url = '/uploads/bib-' + foto.id + '.' + ext;
      await store.guardarArchivo(foto.url, buffer, MIME['.' + ext]);
      estado.biblioteca.push(foto);
      guardar();
      return enviarJSON(res, 201, foto);
    }
    if (req.method === 'DELETE' && partes[2]) {
      const foto = buscar('biblioteca', partes[2]);
      if (!foto) return enviarJSON(res, 404, { error: 'Foto no encontrada' });
      // Las publicaciones que ya la usan se quedan con ella: solo sale de la biblioteca
      estado.biblioteca = estado.biblioteca.filter((x) => x.id !== foto.id);
      guardar();
      return enviarJSON(res, 200, { ok: true });
    }
  }

  // Dame ideas: 5 a 10 borradores basados en resultados reales y fotos reales. Nunca se publican solos.
  if (recurso === 'ideas' && req.method === 'POST') {
    const empresa = buscar('empresas', body.empresaId);
    if (!empresa) return enviarJSON(res, 400, { error: 'Elige la marca' });
    let resumen = null;
    try { resumen = await resultados.resultadosEmpresa(empresa, estado.publicaciones.filter((p) => p.empresaId === empresa.id), false); } catch (e) { /* sin resultados: ideas de arranque */ }
    const fotos = estado.biblioteca.filter((f) => f.empresaId === empresa.id).slice(-40);
    try {
      const ideas = await ia.generarIdeas({ empresa, resumen, fotos, cantidad: body.cantidad });
      const creadas = ideas.map((idea) => {
        const foto = idea.foto != null ? fotos[idea.foto] : null;
        return {
          id: id(), empresaId: empresa.id, plataforma: idea.plataforma, texto: idea.texto, hashtags: idea.hashtags,
          formato: /historia|story/i.test(idea.formato) ? 'historia' : /reel|video/i.test(idea.formato) ? 'reel' : /carrusel|carousel/i.test(idea.formato) ? 'carrusel' : 'publicacion',
          imagenUrl: foto ? foto.url : '', imagenIA: false, estado: 'borrador', fechaProgramada: null,
          idea: { formato: idea.formato, porque: idea.porque, fotoId: foto ? foto.id : null }, creado: new Date().toISOString(),
        };
      });
      creadas.forEach((p) => usuarios.anotar(p, yo, 'creó', 'Dame ideas'));
      estado.publicaciones.push(...creadas);
      guardar();
      return enviarJSON(res, 201, { publicaciones: creadas, conResultados: !!(resumen && resumen.total) });
    } catch (e) {
      return enviarJSON(res, 500, { error: 'No se pudieron generar ideas: ' + e.message });
    }
  }

  // Estado de conexion con Meta (Instagram + Facebook)
  if (recurso === 'meta' && partes[2] === 'estado' && req.method === 'GET') {
    return enviarJSON(res, 200, await adapters.verificarMeta());
  }

  // Paginas de Facebook/Instagram disponibles (para conectar cada empresa)
  if (recurso === 'meta' && partes[2] === 'paginas' && req.method === 'GET') {
    return enviarJSON(res, 200, await adapters.listarPaginasMeta());
  }

  // Estado de conexion con WhatsApp
  if (recurso === 'whatsapp' && partes[2] === 'estado' && req.method === 'GET') {
    return enviarJSON(res, 200, await adapters.verificarWhatsApp());
  }

  // Estado del programador automatico
  if (recurso === 'programador' && partes[2] === 'estado' && req.method === 'GET') {
    return enviarJSON(res, 200, scheduler.estadoScheduler());
  }
  // Autopiloto: pausar o reanudar las publicaciones automaticas
  if (recurso === 'programador' && !partes[2] && req.method === 'PATCH') {
    if (typeof body.pausado !== 'boolean') return enviarJSON(res, 400, { error: 'Falta pausado (true o false)' });
    if (!estado.control) estado.control = {};
    estado.control.autopilotoPausado = body.pausado;
    guardar();
    return enviarJSON(res, 200, scheduler.estadoScheduler());
  }

  // ----- Clientes (ventas) y recordatorios de bateria -----
  if (recurso === 'clientes') {
    if (req.method === 'GET' && !partes[2]) {
      const lista = (estado.clientes || []).map((c) => ({
        ...c,
        proximo: recordatorios.proximo(c),
        enviados: (c.recordatorios || []).filter((r) => r.estado === 'enviado').length,
        total: (c.recordatorios || []).length,
      }));
      return enviarJSON(res, 200, { clientes: lista, modo: recordatorios.modo(estado) });
    }
    if (req.method === 'POST' && !partes[2]) {
      const empresa = buscar('empresas', body.empresaId);
      if (!empresa) return enviarJSON(res, 400, { error: 'Elige la empresa' });
      if (!body.consentimiento) return enviarJSON(res, 400, { error: 'El cliente debe aceptar recibir mensajes por WhatsApp' });
      const tel = recordatorios.normalizarTelefono(body.telefono);
      if (tel.length !== 12) return enviarJSON(res, 400, { error: 'WhatsApp no válido: escribe los 10 dígitos del celular' });
      const cliente = {
        id: id(),
        empresaId: empresa.id,
        nombre: (body.nombre || '').trim() || 'Cliente',
        telefono: tel,
        producto: (body.producto || '').trim() || 'tu vehículo',
        tipoBateria: body.tipoBateria === 'litio' ? 'litio' : 'plomo',
        fechaCompra: body.fechaCompra ? new Date(body.fechaCompra + 'T12:00:00').toISOString() : new Date().toISOString(),
        consentimiento: true,
        activo: true,
        creado: new Date().toISOString(),
      };
      cliente.recordatorios = recordatorios.crearPlan(cliente, id);
      // Registro de una venta pasada: no mandar varios mensajes de golpe.
      // Solo queda pendiente el recordatorio vencido mas reciente; los anteriores se omiten.
      const ahora = Date.now();
      const vencidos = cliente.recordatorios.filter((r) => new Date(r.fecha).getTime() <= ahora);
      vencidos.slice(0, -1).forEach((r) => { r.estado = 'omitido'; r.via = 'registro-tardio'; });
      estado.clientes.push(cliente);
      guardar();
      return enviarJSON(res, 201, cliente);
    }
    if (partes[2]) {
      const c = buscar('clientes', partes[2]);
      if (!c) return enviarJSON(res, 404, { error: 'Cliente no encontrado' });
      if (req.method === 'DELETE') {
        estado.clientes = estado.clientes.filter((x) => x.id !== c.id);
        guardar();
        return enviarJSON(res, 200, { ok: true });
      }
      if (req.method === 'PATCH') {
        if (typeof body.activo === 'boolean') c.activo = body.activo;
        guardar();
        return enviarJSON(res, 200, c);
      }
    }
  }

  if (recurso === 'recordatorios') {
    // Los de hoy (y atrasados), con el enlace de WhatsApp listo
    if (partes[2] === 'hoy' && req.method === 'GET') {
      return enviarJSON(res, 200, { pendientes: recordatorios.pendientes(estado), modo: recordatorios.modo(estado) });
    }
    // Marcar como enviado u omitido: /api/recordatorios/:clienteId/:recId/(enviado|omitir)
    if (partes[2] && partes[3] && ['enviado', 'omitir'].includes(partes[4]) && req.method === 'POST') {
      const c = buscar('clientes', partes[2]);
      const r = c && (c.recordatorios || []).find((x) => x.id === partes[3]);
      if (!r) return enviarJSON(res, 404, { error: 'Recordatorio no encontrado' });
      r.estado = partes[4] === 'enviado' ? 'enviado' : 'omitido';
      r.enviado = new Date().toISOString();
      r.via = '1-toque';
      guardar();
      return enviarJSON(res, 200, r);
    }
  }

  // ----- Bot de WhatsApp externo (manda los recordatorios, espaciados) -----
  // Protegido con BOT_TOKEN (header "x-bot-token"). Ver BOT.md.
  if (recurso === 'bot') {
    const esperado = process.env.BOT_TOKEN || '';
    if (!esperado) return enviarJSON(res, 503, { error: 'Falta configurar BOT_TOKEN en el servidor' });
    const dado = Buffer.from(String(req.headers['x-bot-token'] || ''));
    const ok = dado.length === Buffer.byteLength(esperado) && crypto.timingSafeEqual(dado, Buffer.from(esperado));
    if (!ok) return enviarJSON(res, 401, { error: 'Token del bot incorrecto' });

    // Siguiente mensaje a enviar (uno solo, y solo si ya toca turno)
    if (partes[2] === 'siguiente' && req.method === 'GET') {
      return enviarJSON(res, 200, recordatorios.siguienteParaBot(estado, guardar));
    }
    // Confirmar resultado: { clienteId, recordatorioId, ok, error }
    if (partes[2] === 'confirmar' && req.method === 'POST') {
      const r = recordatorios.confirmarBot(estado, guardar, body.clienteId, body.recordatorioId, body.ok !== false, body.error);
      if (!r) return enviarJSON(res, 404, { error: 'Recordatorio no encontrado' });
      return enviarJSON(res, 200, { ok: true, estado: r.estado });
    }
    // El cliente respondio BAJA al bot: { telefono }
    if (partes[2] === 'baja' && req.method === 'POST') {
      const n = recordatorios.bajaPorTelefono(estado, body.telefono, 'cliente');
      if (n) guardar();
      return enviarJSON(res, 200, { ok: true, pausados: n });
    }
    return enviarJSON(res, 404, { error: 'Ruta del bot no encontrada' });
  }

  // ----- Spots de audio (ElevenLabs) -----
  if (recurso === 'spots') {
    if (req.method === 'GET' && !partes[2]) {
      return enviarJSON(res, 200, { spots: estado.spots || [], eleven: spots.hayEleven(), vozDefault: spots.VOZ_DEFAULT });
    }
    if (req.method === 'GET' && partes[2] === 'voces') return enviarJSON(res, 200, await spots.listarVoces());

    // Nuevo guion: lo escribe la IA, o en blanco si 'manual'
    if (req.method === 'POST' && !partes[2]) {
      const empresa = buscar('empresas', body.empresaId);
      if (!empresa) return enviarJSON(res, 400, { error: 'Elige la empresa' });
      const formato = ['spot', 'dialogo', 'bocina'].includes(body.formato) ? body.formato : 'spot';
      const vozA = body.vozA || spots.VOZ_DEFAULT;
      const vozB = body.vozB || vozA;
      let guion;
      if (body.manual) {
        guion = { titulo: 'Spot ' + empresa.nombre, capsulas: [{ tipo: 'venta', personaje: 'A', texto: '' }], musicaPrompt: 'Upbeat modern Latin pop instrumental, energetic, radio-ready, no vocals.' };
      } else {
        if (!(body.idea || '').trim()) return enviarJSON(res, 400, { error: 'Escribe la idea del spot' });
        try { guion = await ia.escribirGuionSpot({ empresa, idea: body.idea, formato, estilo: body.estiloMusica }); }
        catch (e) { return enviarJSON(res, 502, { error: e.message }); }
      }
      const spot = {
        id: id(), empresaId: empresa.id, idea: body.idea || '', formato, estiloMusica: body.estiloMusica || '',
        titulo: guion.titulo, musicaPrompt: guion.musicaPrompt, conMusica: true,
        capsulas: guion.capsulas.map((c) => ({
          texto: c.texto, tipo: c.tipo, personaje: c.personaje,
          vozId: (c.personaje === 'B' || (formato === 'bocina' && c.tipo === 'tip')) ? vozB : vozA,
          estilo: c.tipo === 'tip' ? 'amigable' : 'emocionado',
        })),
        estado: 'borrador', creado: new Date().toISOString(),
      };
      estado.spots.unshift(spot);
      guardar();
      return enviarJSON(res, 201, spot);
    }

    const spot = partes[2] && (estado.spots || []).find((x) => x.id === partes[2]);
    if (partes[2] && !spot) return enviarJSON(res, 404, { error: 'Spot no encontrado' });

    // Editar guion (texto, voces, estilos, musica)
    if (req.method === 'PATCH' && spot) {
      if (spot.estado === 'produciendo') return enviarJSON(res, 409, { error: 'Espera a que termine de producirse' });
      if (typeof body.titulo === 'string') spot.titulo = body.titulo.slice(0, 80);
      if (typeof body.musicaPrompt === 'string') spot.musicaPrompt = body.musicaPrompt.slice(0, 600);
      if (typeof body.conMusica === 'boolean') spot.conMusica = body.conMusica;
      if (Array.isArray(body.capsulas)) {
        spot.capsulas = body.capsulas.slice(0, 20).map((c) => ({
          texto: String(c.texto || '').slice(0, 1500), tipo: c.tipo === 'tip' ? 'tip' : 'venta',
          personaje: c.personaje === 'B' ? 'B' : 'A', vozId: String(c.vozId || spots.VOZ_DEFAULT),
          estilo: Object.keys(spots.ESTILOS).includes(c.estilo) ? c.estilo : 'emocionado',
        }));
      }
      guardar();
      return enviarJSON(res, 200, spot);
    }

    // Producir audio (en segundo plano: tarda 1-3 minutos)
    if (req.method === 'POST' && spot && partes[3] === 'producir') {
      if (spot.estado === 'produciendo') return enviarJSON(res, 409, { error: 'Ya se está produciendo' });
      if (!spots.hayEleven()) return enviarJSON(res, 400, { error: 'Falta ELEVENLABS_API_KEY en Render (Environment).' });
      spot.estado = 'produciendo'; spot.progreso = 'Empezando…'; spot.error = '';
      guardar();
      spots.producir(spot, (txt) => { spot.progreso = txt; })
        .then(async ({ buffer, duracion }) => {
          const nombre = 'spot-' + spot.id + '.mp3';
          await store.guardarArchivo(nombre, buffer, 'audio/mpeg');
          spot.audio = nombre; spot.duracion = duracion; spot.version = (spot.version || 0) + 1;
          spot.estado = 'listo'; spot.progreso = ''; spot.producido = new Date().toISOString();
          guardar();
          console.log(`[spots] ✅ ${spot.titulo} (${duracion}s)`);
        })
        .catch((e) => {
          spot.estado = 'error'; spot.progreso = ''; spot.error = e.message;
          guardar();
          console.error('[spots] ❌', e.message);
        });
      return enviarJSON(res, 202, spot);
    }

    // Escuchar / descargar el MP3
    if (req.method === 'GET' && spot && partes[3] === 'audio') {
      const buf = spot.audio ? await store.leerArchivo(spot.audio) : null;
      if (!buf) return enviarJSON(res, 404, { error: 'Este spot aún no tiene audio' });
      const descargar = /(^|&)descargar=1/.test(req.url.split('?')[1] || '');
      const nombre = (spot.titulo || 'spot').normalize('NFD').replace(/[^a-zA-Z0-9 _-]/g, '').trim().replace(/\s+/g, '_') || 'spot';
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg', 'Content-Length': buf.length, 'Cache-Control': 'no-store',
        ...(descargar ? { 'Content-Disposition': `attachment; filename="${nombre}.mp3"` } : {}),
      });
      return res.end(buf);
    }

    if (req.method === 'DELETE' && spot) {
      if (spot.audio) await store.borrarArchivo(spot.audio).catch(() => {});
      estado.spots = estado.spots.filter((x) => x.id !== spot.id);
      guardar();
      return enviarJSON(res, 200, { ok: true });
    }
  }

  // Metricas y reportes
  if (recurso === 'metricas' && req.method === 'GET') {
    const q = new URLSearchParams((req.url.split('?')[1] || ''));
    return enviarJSON(res, 200, computarMetricas(q.get('empresaId') || ''));
  }

  // ----- Empresas -----
  if (recurso === 'empresas') {
    if (req.method === 'POST') {
      const empresa = {
        id: id(),
        nombre: body.nombre || 'Empresa sin nombre',
        rubro: body.rubro || '',
        tono: body.tono || 'cercano y profesional',
        publico: body.publico || '',
        plataformas: Array.isArray(body.plataformas) ? body.plataformas : [],
        whatsappPhoneId: body.whatsappPhoneId || '',
        autoResponder: !!body.autoResponder,
        creado: new Date().toISOString(),
      };
      estado.empresas.push(empresa);
      bitacora(yo, 'creó la marca', empresa.nombre);
      guardar();
      return enviarJSON(res, 201, empresa);
    }
    if (req.method === 'PATCH' && partes[2]) {
      const e = buscar('empresas', partes[2]);
      if (!e) return enviarJSON(res, 404, { error: 'Empresa no encontrada' });
      const campos = ['nombre', 'rubro', 'tono', 'publico', 'whatsappPhoneId', 'metaPageId', 'metaPageNombre', 'metaIgId', 'metaIgUsuario', 'noMencionar'];
      for (const k of campos) if (typeof body[k] === 'string') e[k] = body[k].trim();
      if (Array.isArray(body.plataformas)) e.plataformas = body.plataformas;
      if (typeof body.autoResponder === 'boolean') e.autoResponder = body.autoResponder;
      // Reglas del revisor: WhatsApp correcto, catálogo (datos.js de su página) y sucursales reales
      if (body.revisor && typeof body.revisor === 'object') {
        const r = body.revisor;
        e.revisor = {
          whatsapp: String(r.whatsapp || '').trim().slice(0, 30),
          catalogoUrl: /^https:\/\//.test(String(r.catalogoUrl || '').trim()) ? String(r.catalogoUrl).trim().slice(0, 300) : '',
          sucursales: String(r.sucursales || '').trim().slice(0, 300),
        };
      }
      bitacora(yo, 'cambió la marca', e.nombre + ': ' + Object.keys(body).join(', '));
      guardar();
      return enviarJSON(res, 200, e);
    }
    if (req.method === 'DELETE' && partes[2]) {
      bitacora(yo, 'borró la marca', (buscar('empresas', partes[2]) || {}).nombre || partes[2]);
      estado.empresas = estado.empresas.filter((e) => e.id !== partes[2]);
      estado.publicaciones = estado.publicaciones.filter((p) => p.empresaId !== partes[2]);
      estado.mensajes = estado.mensajes.filter((m) => m.empresaId !== partes[2]);
      guardar();
      return enviarJSON(res, 200, { ok: true });
    }
  }

  // ----- Contenido: generar con IA -----
  if (recurso === 'contenido' && partes[2] === 'generar' && req.method === 'POST') {
    const empresa = buscar('empresas', body.empresaId);
    if (!empresa) return enviarJSON(res, 400, { error: 'Empresa no encontrada' });
    try {
      const ideas = await ia.generarContenido({
        empresa,
        plataforma: body.plataforma || 'instagram',
        tema: body.tema,
        cantidad: body.cantidad,
      });
      const creadas = ideas.map((idea) => {
        const pub = {
          id: id(),
          empresaId: empresa.id,
          plataforma: body.plataforma || 'instagram',
          texto: idea.texto,
          hashtags: idea.hashtags || [],
          imagenUrl: '',
          imagenPrompt: idea.imagenPrompt || '',
          imagenIA: false,
          estado: 'borrador',
          fechaProgramada: null,
          creado: new Date().toISOString(),
        };
        usuarios.anotar(pub, yo, 'creó', 'con IA');
        estado.publicaciones.push(pub);
        return pub;
      });
      guardar();
      // Genera imagenes con IA si se pidio y hay clave de imagen
      if (body.conImagen && imagen.hayImagen) {
        for (const pub of creadas) {
          try {
            const prompt = imagen.construirPrompt({ empresa, plataforma: pub.plataforma, texto: pub.texto, imagenPrompt: pub.imagenPrompt });
            const url = await imagen.generarImagen(prompt, pub.id);
            if (url) { pub.imagenUrl = url; pub.imagenIA = true; }
          } catch (e) {
            pub.imagenError = e.message;
          }
        }
        guardar();
      }
      return enviarJSON(res, 201, { publicaciones: creadas, imagenActiva: imagen.hayImagen });
    } catch (e) {
      return enviarJSON(res, 500, { error: 'Error generando contenido: ' + e.message });
    }
  }

  // ----- Revisor: una publicación (guarda el resultado, no cambia su estado) o todas las programadas (solo lectura) -----
  if (recurso === 'revisar' && req.method === 'POST') {
    const ctx = { publicaciones: estado.publicaciones, base: baseDeReq(req) };
    if (partes[2]) {
      const pub = buscar('publicaciones', partes[2]);
      if (!pub) return enviarJSON(res, 404, { error: 'Publicacion no encontrada' });
      pub.revision = await revisor.revisar(pub, buscar('empresas', pub.empresaId), ctx);
      if (pub.estado === 'revision' && pub.revision.aprobado) pub.estado = 'aprobado';
      guardar();
      return enviarJSON(res, 200, { publicacion: pub, revision: pub.revision });
    }
    const lista = estado.publicaciones.filter((p) => p.estado === 'programado' && (!body.empresaId || p.empresaId === body.empresaId));
    const out = [];
    for (const p of lista) {
      const empresa = buscar('empresas', p.empresaId);
      const r = await revisor.revisar(p, empresa, { ...ctx, sinIA: !!body.sinIA });
      out.push({ ...r, id: p.id, empresa: empresa && empresa.nombre, plataforma: p.plataforma, fecha: p.fechaProgramada, revisada: r.fecha, texto: String(p.texto || '').slice(0, 60) });
    }
    return enviarJSON(res, 200, { revisadas: out.length, reprobadas: out.filter((x) => !x.aprobado).length, resultados: out });
  }

  // ----- Publicaciones -----
  if (recurso === 'publicaciones' && partes[2]) {
    const pub = buscar('publicaciones', partes[2]);
    if (!pub) return enviarJSON(res, 404, { error: 'Publicacion no encontrada' });

    if (req.method === 'DELETE') {
      if (pub.estado === 'publicado' && yo.rol !== 'dueno') return enviarJSON(res, 403, { error: 'Solo el dueño puede borrar publicaciones que ya salieron.' });
      estado.publicaciones = estado.publicaciones.filter((p) => p.id !== pub.id);
      guardar();
      // El video se borra solo cuando ya ninguna publicacion lo usa
      if (pub.video && !estado.publicaciones.some((p) => p.video && p.video.archivo === pub.video.archivo)) {
        store.borrarArchivo(pub.video.archivo).catch(() => {});
      }
      return enviarJSON(res, 200, { ok: true });
    }
    if (req.method === 'PATCH') {
      // Editar texto, aprobar o programar
      // Cambiar de empresa (ej. un post de heysong que quedo en G-TiDE): solo si aun no sale
      if (typeof body.empresaId === 'string' && body.empresaId !== pub.empresaId) {
        if (pub.estado === 'publicado') return enviarJSON(res, 409, { error: 'Ya se publicó: no se puede cambiar de empresa' });
        if (!buscar('empresas', body.empresaId)) return enviarJSON(res, 400, { error: 'Esa empresa no existe' });
        pub.empresaId = body.empresaId;
        pub.resultadoPublicacion = null; pub.ultimoError = null; pub.intentos = 0;
        if (pub.estado === 'fallido') pub.estado = 'borrador';
      }
      const antes = JSON.stringify([pub.texto, pub.hashtags, pub.imagenUrl, pub.formato, pub.imagenes]);
      if (typeof body.texto === 'string') pub.texto = body.texto;
      if (typeof body.imagenUrl === 'string' && body.imagenUrl !== pub.imagenUrl) { pub.imagenUrl = body.imagenUrl; pub.imagenIA = false; pub.diseno = null; }
      if (Array.isArray(body.hashtags)) pub.hashtags = body.hashtags.filter((h) => typeof h === 'string' && h.trim()).map((h) => h.trim()).slice(0, 30);
      if (adapters.FORMATOS.includes(body.formato)) pub.formato = body.formato;
      if (Array.isArray(body.imagenes)) pub.imagenes = body.imagenes.filter((u) => typeof u === 'string' && /^(\/uploads\/|\/generated\/|https?:\/\/)/.test(u)).slice(0, 10);
      if (antes !== JSON.stringify([pub.texto, pub.hashtags, pub.imagenUrl, pub.formato, pub.imagenes])) usuarios.anotar(pub, yo, 'editó');
      if (body.accion === 'aprobar') { pub.estado = 'aprobado'; usuarios.anotar(pub, yo, 'aprobó'); }
      if (body.accion === 'descartar') { if (pub.estado === 'publicado') return enviarJSON(res, 409, { error: 'Ya se publicó' }); pub.estado = 'descartado'; }
      if (body.accion === 'recuperar' && pub.estado === 'descartado') pub.estado = 'borrador';
      if (body.accion === 'programar') {
        // Revisor obligatorio: si reprueba, queda en "revision" y no se programa
        const empresa = buscar('empresas', pub.empresaId);
        const r = await revisor.revisar(pub, empresa, { publicaciones: estado.publicaciones, base: baseDeReq(req) });
        pub.revision = r;
        if (!r.aprobado) {
          pub.estado = 'revision';
          usuarios.anotar(pub, yo, 'intentó programar', 'el revisor la frenó (' + r.nota + '/10)');
          guardar();
          return enviarJSON(res, 422, { error: revisor.resumen(r), revision: r, publicacion: pub });
        }
        pub.fechaProgramada = body.fecha || null;
        pub.intentos = 0;
        pub.ultimoError = null;
        if (!puedeSalirSinDueno(yo, r)) {
          pub.estado = 'pendiente_dueno';
          usuarios.anotar(pub, yo, 'pidió aprobación', 'revisor ' + r.nota + '/10');
          guardar();
          return enviarJSON(res, 202, { aviso: estado.control.marketingSinAprobacion === false ? 'Quedó pendiente: el dueño aprueba todo lo de marketing.' : `Quedó pendiente del dueño: el revisor dio ${r.nota}/10 y marketing necesita 8 o más.`, publicacion: pub });
        }
        pub.estado = 'programado';
        pub.programadoPor = { usuario: yo.usuario, rol: yo.rol };
        usuarios.anotar(pub, yo, 'programó', String(pub.fechaProgramada || ''));
      }
      guardar();
      return enviarJSON(res, 200, pub);
    }
    // Subir una foto (desde camara/galeria del celular) para esta publicacion
    if (partes[3] === 'foto' && req.method === 'POST') {
      const data = body.data || '';
      const m = data.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
      if (!m) return enviarJSON(res, 400, { error: 'Formato de imagen no valido (usa JPG, PNG o WEBP)' });
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
      const buffer = Buffer.from(m[2], 'base64');
      if (buffer.length > 10 * 1024 * 1024) return enviarJSON(res, 400, { error: 'La foto es muy grande (max 10 MB)' });
      const url = '/uploads/' + pub.id + '-' + Date.now().toString(36) + '.' + ext;
      if (body.carrusel && (pub.imagenes || []).length >= 10) return enviarJSON(res, 400, { error: 'El carrusel ya tiene 10 fotos (el máximo)' });
      await store.guardarArchivo(url, buffer, MIME['.' + ext]);
      if (body.carrusel) {
        // Carrusel: la foto se agrega al final; la primera también queda como portada
        pub.imagenes = [...(pub.imagenes || []), url];
        if (!pub.imagenUrl) pub.imagenUrl = pub.imagenes[0];
      } else pub.imagenUrl = url;
      pub.imagenIA = false; pub.diseno = null;
      guardar();
      return enviarJSON(res, 200, { publicacion: pub });
    }
    // Traer una imagen desde un enlace (de su pagina o de internet)
    if (partes[3] === 'imagen-url' && req.method === 'POST') {
      const url = (body.url || '').trim();
      if (!/^https?:\/\//i.test(url)) return enviarJSON(res, 400, { error: 'Enlace no valido (debe empezar con http)' });
      try {
        const r = await fetch(url);
        if (!r.ok) throw new Error('No se pudo descargar (HTTP ' + r.status + ')');
        const ct = r.headers.get('content-type') || '';
        const m = ct.match(/image\/(png|jpe?g|webp|gif)/i);
        if (!m) throw new Error('El enlace no es una imagen directa (debe terminar en .jpg, .png, etc.)');
        const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
        const buffer = Buffer.from(await r.arrayBuffer());
        if (buffer.length > 10 * 1024 * 1024) throw new Error('La imagen es muy grande (max 10 MB)');
        const ruta = '/uploads/' + pub.id + '-' + Date.now().toString(36) + '.' + ext;
        await store.guardarArchivo(ruta, buffer, MIME['.' + ext]);
        pub.imagenUrl = ruta;
        pub.imagenIA = false; pub.diseno = null;
        guardar();
        return enviarJSON(res, 200, { publicacion: pub });
      } catch (e) {
        return enviarJSON(res, 400, { error: 'No se pudo traer la imagen: ' + e.message });
      }
    }
    // Diseno pro gratis: la foto del producto con fondo de marca, nombre y precio
    if (partes[3] === 'diseno' && req.method === 'POST') {
      if (!pub.diseno && !pub.imagenIA) pub.imagenOriginal = pub.imagenUrl || '';
      if (!pub.imagenOriginal) return enviarJSON(res, 400, { error: 'Primero pon la foto del producto' });
      const datos = {};
      for (const k of ['marca', 'titulo', 'detalle', 'precio', 'antes', 'web']) datos[k] = String(body[k] || '').trim().slice(0, 80);
      try {
        pub.imagenUrl = await imagen.disenoPro(absolutizar(pub.imagenOriginal, baseDeReq(req)), datos, pub.id + '-' + Date.now().toString(36));
        pub.diseno = datos;
        pub.imagenIA = false;
        guardar();
        return enviarJSON(res, 200, { publicacion: pub });
      } catch (e) {
        return enviarJSON(res, 500, { error: 'No se pudo hacer el diseño: ' + e.message });
      }
    }
    // (Re)generar imagen con IA para esta publicacion
    if (partes[3] === 'imagen' && req.method === 'POST') {
      if (!imagen.hayImagen) return enviarJSON(res, 400, { error: 'Falta IMAGE_API_KEY para generar imagenes con IA' });
      const empresa = buscar('empresas', pub.empresaId);
      try {
        // Con foto real del producto, la IA la mejora; sin foto, crea una imagen desde cero
        if (!pub.imagenIA && !pub.diseno) pub.imagenOriginal = pub.imagenUrl || '';
        if (pub.imagenOriginal) {
          pub.diseno = null;
          pub.imagenUrl = await imagen.fotoPro(absolutizar(pub.imagenOriginal, baseDeReq(req)), pub.imagenPrompt || body.imagenPrompt, pub.id + '-' + Date.now().toString(36));
          pub.imagenIA = true;
          pub.imagenError = null;
          guardar();
          return enviarJSON(res, 200, { publicacion: pub });
        }
        const prompt = imagen.construirPrompt({ empresa, plataforma: pub.plataforma, texto: pub.texto, imagenPrompt: pub.imagenPrompt || body.imagenPrompt });
        const url = await imagen.generarImagen(prompt, pub.id + '-' + Date.now().toString(36));
        pub.imagenUrl = url;
        pub.imagenIA = true;
        pub.imagenError = null;
        guardar();
        return enviarJSON(res, 200, { publicacion: pub });
      } catch (e) {
        return enviarJSON(res, 500, { error: 'Error generando imagen: ' + e.message });
      }
    }
    if (partes[3] === 'publicar' && req.method === 'POST') {
      if (pub.estado === 'publicado') return enviarJSON(res, 409, { error: 'Esta publicación ya salió' });
      const empresa = buscar('empresas', pub.empresaId);
      const base = baseDeReq(req);
      const rev = await revisor.revisar(pub, empresa, { publicaciones: estado.publicaciones, base });
      pub.revision = rev;
      if (!rev.aprobado) {
        pub.estado = 'revision';
        guardar();
        return enviarJSON(res, 422, { error: revisor.resumen(rev), revision: rev, publicacion: pub });
      }
      if (!puedeSalirSinDueno(yo, rev)) {
        pub.estado = 'pendiente_dueno';
        usuarios.anotar(pub, yo, 'pidió aprobación', 'revisor ' + rev.nota + '/10');
        guardar();
        return enviarJSON(res, 202, { aviso: 'Quedó pendiente de aprobación del dueño.', publicacion: pub });
      }
      const pubEnvio = { ...pub, imagenUrl: absolutizar(pub.imagenUrl, base) };
      const resultado = await adapters.publicar(pub.plataforma, pubEnvio, empresa);
      if (resultado.ok && !resultado.simulado) {
        pub.estado = 'publicado';
        pub.publicado = new Date().toISOString();
        usuarios.anotar(pub, yo, 'publicó');
      }
      pub.resultadoPublicacion = resultado;
      guardar();
      return enviarJSON(res, 200, { publicacion: pub, resultado });
    }
  }

  // ----- Mensajes de clientes -----
  if (recurso === 'mensajes') {
    // Nuevo mensaje entrante -> genera borrador de respuesta con IA
    if (req.method === 'POST' && !partes[2]) {
      const empresa = buscar('empresas', body.empresaId);
      if (!empresa) return enviarJSON(res, 400, { error: 'Empresa no encontrada' });
      const msg = await crearMensajeEntrante({
        empresa,
        canal: body.canal || 'whatsapp',
        cliente: body.cliente,
        texto: body.texto || '',
        telefono: body.telefono,
      });
      return enviarJSON(res, 201, msg);
    }

    if (partes[2]) {
      const msg = buscar('mensajes', partes[2]);
      if (!msg) return enviarJSON(res, 404, { error: 'Mensaje no encontrado' });

      // Regenerar borrador
      if (partes[3] === 'regenerar' && req.method === 'POST') {
        const empresa = buscar('empresas', msg.empresaId);
        msg.respuestaBorrador = await ia.redactarRespuesta({
          empresa,
          canal: msg.canal,
          cliente: msg.cliente,
          texto: msg.texto,
        });
        guardar();
        return enviarJSON(res, 200, msg);
      }
      // Aprobar y enviar la respuesta al cliente
      if (partes[3] === 'responder' && req.method === 'POST') {
        if (typeof body.respuesta === 'string') msg.respuestaBorrador = body.respuesta;
        let envio = { ok: true, simulado: true };
        if (msg.canal === 'whatsapp') {
          envio = await adapters.enviarWhatsApp(msg.telefono || msg.cliente, msg.respuestaBorrador, msg.whatsappPhoneId);
        }
        // En otros canales el dueno responde a mano; en WhatsApp solo cuenta si de verdad se envio
        if (envio.ok && !(msg.canal === 'whatsapp' && envio.simulado)) {
          msg.estado = 'respondido';
          msg.respondido = new Date().toISOString();
        }
        msg.envio = envio;
        guardar();
        return enviarJSON(res, 200, { mensaje: msg, envio });
      }
      if (req.method === 'DELETE') {
        estado.mensajes = estado.mensajes.filter((m) => m.id !== msg.id);
        guardar();
        return enviarJSON(res, 200, { ok: true });
      }
    }
  }

  return enviarJSON(res, 404, { error: 'Ruta no encontrada' });
}

// ---------- mensajes entrantes (usado por API y por el webhook de WhatsApp) ----------
async function crearMensajeEntrante({ empresa, canal, cliente, texto, telefono, whatsappPhoneId }) {
  let borrador = '';
  try {
    borrador = await ia.redactarRespuesta({ empresa, canal, cliente: cliente || 'Cliente', texto: texto || '' });
  } catch (e) {
    borrador = 'No se pudo generar la respuesta automatica: ' + e.message;
  }
  const msg = {
    id: id(),
    empresaId: empresa.id,
    canal: canal || 'whatsapp',
    cliente: cliente || 'Cliente',
    telefono: telefono || '',
    whatsappPhoneId: whatsappPhoneId || '',
    texto: texto || '',
    respuestaBorrador: borrador,
    estado: 'pendiente',
    creado: new Date().toISOString(),
  };
  // Auto-respuesta por empresa (solo WhatsApp): responde solo, sin aprobacion
  if (empresa.autoResponder && (canal || 'whatsapp') === 'whatsapp') {
    const envio = await adapters.enviarWhatsApp(telefono || cliente, borrador, whatsappPhoneId);
    if (envio.ok && !envio.simulado) {
      msg.estado = 'respondido';
      msg.respondido = new Date().toISOString();
      msg.envio = envio;
      msg.auto = true;
    }
  }
  estado.mensajes.push(msg);
  guardar();
  return msg;
}

// ---------- webhook de WhatsApp Cloud API ----------
function verificarWebhookWhatsApp(req, res) {
  const q = new URLSearchParams(req.url.split('?')[1] || '');
  const mode = q.get('hub.mode');
  const token = q.get('hub.verify_token');
  const challenge = q.get('hub.challenge');
  const esperado = process.env.WHATSAPP_VERIFY_TOKEN || 'agente-social';
  if (mode === 'subscribe' && token === esperado) {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end(challenge || '');
  }
  res.writeHead(403, { 'Content-Type': 'text/plain' });
  res.end('Forbidden');
}

async function recibirWebhookWhatsApp(req, res) {
  const crudo = await leerCrudo(req);
  // Solo Meta conoce el App Secret: sin firma valida cualquiera podria inventar mensajes
  const secreto = process.env.META_APP_SECRET || '';
  const firma = 'sha256=' + crypto.createHmac('sha256', secreto).update(crudo).digest('hex');
  if (!secreto || !igual(String(req.headers['x-hub-signature-256'] || ''), firma)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }
  // WhatsApp exige un 200 rapido; respondemos y procesamos despues.
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('EVENT_RECEIVED');
  try {
    await procesarWhatsApp(parsearBody(crudo));
  } catch (e) {
    console.error('[whatsapp] error procesando webhook:', e.message);
  }
}

async function procesarWhatsApp(body) {
  const entradas = (body && body.entry) || [];
  for (const entry of entradas) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      const phoneId = value.metadata && value.metadata.phone_number_id;
      const contactos = value.contacts || [];
      for (const m of value.messages || []) {
        if (m.type !== 'text') continue; // por ahora solo texto
        const from = m.from;
        const contacto = contactos.find((c) => c.wa_id === from);
        const nombre = (contacto && contacto.profile && contacto.profile.name) || from;
        // Si responde BAJA, se pausan sus recordatorios postventa
        if (/^\s*(baja|stop)\s*\.?\s*$/i.test(m.text.body || '')) {
          if (recordatorios.bajaPorTelefono(estado, from, 'cliente')) console.log(`[whatsapp] ${from} pidió BAJA: recordatorios pausados`);
          guardar();
        }
        // Enruta al negocio dueño de ese numero, o al primero registrado
        const empresa = estado.empresas.find((e) => e.whatsappPhoneId && e.whatsappPhoneId === phoneId) || estado.empresas[0];
        if (!empresa) {
          console.log('[whatsapp] mensaje recibido pero no hay empresas registradas');
          continue;
        }
        await crearMensajeEntrante({ empresa, canal: 'whatsapp', cliente: nombre, texto: m.text.body, telefono: from, whatsappPhoneId: phoneId });
        console.log(`[whatsapp] mensaje de ${from} -> ${empresa.nombre}${empresa.autoResponder ? ' (respondido auto)' : ''}`);
      }
    }
  }
}

// ---------- metricas ----------
function computarMetricas(empresaId) {
  const pubs = empresaId ? estado.publicaciones.filter((p) => p.empresaId === empresaId) : estado.publicaciones;
  const msgs = empresaId ? estado.mensajes.filter((m) => m.empresaId === empresaId) : estado.mensajes;

  const contar = (arr, campo) => arr.reduce((acc, x) => { const k = x[campo] || 'otro'; acc[k] = (acc[k] || 0) + 1; return acc; }, {});

  const porEstado = contar(pubs, 'estado');
  const publicadas = pubs.filter((p) => p.estado === 'publicado');
  const porPlataforma = contar(publicadas, 'plataforma');
  const respondidos = msgs.filter((m) => m.estado === 'respondido').length;

  // Actividad de los ultimos 7 dias (publicaciones publicadas por dia)
  const dias = [];
  const hoy = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(hoy);
    d.setDate(hoy.getDate() - i);
    const clave = d.toISOString().slice(0, 10);
    const etiqueta = d.toLocaleDateString('es', { weekday: 'short', day: 'numeric' });
    const cuenta = publicadas.filter((p) => (p.publicado || p.creado || '').slice(0, 10) === clave).length;
    dias.push({ fecha: etiqueta, publicadas: cuenta });
  }

  // Resumen por empresa (solo en vista general)
  const porEmpresa = empresaId
    ? []
    : estado.empresas.map((e) => ({
        nombre: e.nombre,
        publicadas: estado.publicaciones.filter((p) => p.empresaId === e.id && p.estado === 'publicado').length,
        mensajes: estado.mensajes.filter((m) => m.empresaId === e.id).length,
      }));

  return {
    empresas: empresaId ? 1 : estado.empresas.length,
    publicaciones: {
      total: pubs.length,
      borrador: porEstado.borrador || 0,
      aprobado: porEstado.aprobado || 0,
      programado: porEstado.programado || 0,
      publicado: porEstado.publicado || 0,
      fallido: porEstado.fallido || 0,
    },
    porPlataforma,
    mensajes: {
      total: msgs.length,
      pendientes: msgs.filter((m) => m.estado === 'pendiente').length,
      respondidos,
      porcentajeRespuesta: msgs.length ? Math.round((respondidos / msgs.length) * 100) : 0,
    },
    porCanal: contar(msgs, 'canal'),
    actividad7dias: dias,
    porEmpresa,
  };
}

// ---------- feed publico + widget para la web del cliente ----------
function manejarFeed(req, res, ruta) {
  // /feed/:empresaId  o  /feed/:empresaId/rss
  const partes = ruta.split('/').filter(Boolean); // ['feed', empresaId, ('rss')?]
  const empresa = feed.empresaPorId(partes[1]);
  if (!empresa) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Empresa no encontrada');
  }
  if (partes[2] === 'rss') {
    const origin = 'http://' + (req.headers.host || 'localhost');
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
    return res.end(feed.feedRSS(empresa, origin));
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(feed.feedJSON(empresa)));
}

function manejarWidget(req, res, ruta) {
  const partes = ruta.split('/').filter(Boolean); // ['widget', empresaId]
  const empresa = feed.empresaPorId(partes[1]);
  if (!empresa) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<p>Empresa no encontrada</p>');
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(feed.widgetHTML(empresa));
}

// ---------- servidor ----------
async function atender(req, res) {
  const ruta = req.url.split('?')[0];
  // Dominio propio de una tienda (ej. ventasdetodoleal.com): ahí solo existe esa tienda, nada del panel
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const deTienda = tienda.porDominio(host);
  if (deTienda) {
    try {
      await tienda.atenderDominio(req, res, ruta, deTienda);
    } catch (e) {
      console.error('[tienda]', e.message);
      if (!res.headersSent) { res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Error'); }
    }
    return;
  }
  if (!esPublica(ruta) && !autorizar(req, res)) return;
  // La tienda lee el cuerpo a su manera (la foto llega tal cual, no en JSON)
  if (ruta.startsWith('/api/tienda/')) {
    try {
      await tienda.manejarAPI(req, res, ruta);
    } catch (e) {
      console.error('[tienda]', e.message);
      if (!res.headersSent) enviarJSON(res, 500, { error: 'Error interno' });
    }
    return;
  }
  if (ruta.startsWith('/tienda/')) return tienda.servirPagina(req, res, ruta);
  if (ruta.startsWith('/tienda-foto/')) return tienda.servirFoto(req, res, ruta);
  if (ruta.startsWith('/tienda-musica/')) return tienda.servirMusica(req, res, ruta);
  if (ruta.startsWith('/api/')) {
    try {
      await manejarAPI(req, res, ruta);
    } catch (e) {
      enviarJSON(res, 500, { error: 'Error interno: ' + e.message });
    }
    return;
  }
  if (ruta === '/webhook/whatsapp' && req.method === 'GET') return verificarWebhookWhatsApp(req, res);
  if (ruta === '/webhook/whatsapp' && req.method === 'POST') return recibirWebhookWhatsApp(req, res);
  if (ruta === '/portafolio') {
    const html = portafolio.render(estado);
    res.writeHead(html ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(html || '<!doctype html><meta charset="utf-8"><title>Portafolio</title><p style="font-family:sans-serif;padding:40px">Portafolio no disponible por ahora.</p>');
  }
  if (ruta.startsWith('/feed/')) return manejarFeed(req, res, ruta);
  if (ruta.startsWith('/widget/')) return manejarWidget(req, res, ruta);
  if (/^\/(uploads|generated)\//.test(ruta)) return servirImagen(req, res, ruta);
  servirEstatico(req, res);
}

const server = http.createServer((req, res) => {
  atender(req, res).catch((e) => {
    console.error('[servidor]', e.message);
    if (!res.headersSent && !res.destroyed) enviarJSON(res, 500, { error: 'Error interno' });
  });
});

store.iniciar().then(async () => {
  // Crea la tienda de VTL (y sus productos) si aun no existe; si falla, el panel arranca igual
  await tienda.sembrar().catch((e) => console.error('[tienda] no se pudo crear la tienda:', e.message));
  // Un spot que se estaba produciendo cuando el servidor se reinicio ya no va a terminar
  for (const sp of estado.spots || []) {
    if (sp.estado === 'produciendo') { sp.estado = 'error'; sp.error = 'Se reinició el servidor a media producción. Dale "Producir" otra vez.'; }
  }
  server.listen(PORT, () => {
    console.log('====================================================');
    console.log('  AGENTE SOCIAL en http://localhost:' + PORT);
    console.log('  IA con Claude: ' + (ia.hayClave ? 'ACTIVA (' + ia.MODELO + ')' : 'MODO DEMO (define ANTHROPIC_API_KEY)'));
    console.log('  Datos: ' + store.modo);
    console.log('====================================================');
    scheduler.iniciar();
  });
});
