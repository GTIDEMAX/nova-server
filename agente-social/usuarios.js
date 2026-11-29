// Usuarios del panel con roles. La clave se guarda con scrypt (sal propia por usuario).
// PANEL_PASSWORD sigue entrando como dueño, para no dejar a nadie fuera.
//   dueño:     todo (usuarios, marcas, tiendas, ajustes, borrar).
//   marketing: fotos, videos, borradores, ideas, revisor y programar. Lo que programa solo sale
//              solo si el revisor da 8 o más y el dueño tiene encendido "Marketing publica sin mi aprobación".
const crypto = require('crypto');

const ROLES = ['dueno', 'marketing'];
const NOMBRE_ROL = { dueno: 'Dueño', marketing: 'Marketing' };
const UMBRAL = { dueno: 7, marketing: 8 };

function hashClave(clave, sal = crypto.randomBytes(16).toString('hex')) {
  return { sal, hash: crypto.scryptSync(String(clave), sal, 32).toString('hex') };
}
function claveCorrecta(u, clave) {
  if (!u || !u.hash || !u.sal) return false;
  const h = crypto.scryptSync(String(clave), u.sal, 32);
  const g = Buffer.from(u.hash, 'hex');
  return g.length === h.length && crypto.timingSafeEqual(g, h);
}

// Intentos fallidos por IP: 10 en 15 minutos bloquean esa IP 15 minutos
const fallos = new Map();
const VENTANA = 15 * 60 * 1000;
function bloqueada(ip) {
  const f = fallos.get(ip);
  return !!(f && f.n >= 10 && Date.now() - f.t < VENTANA);
}
function fallo(ip) {
  const f = fallos.get(ip);
  if (!f || Date.now() - f.t > VENTANA) fallos.set(ip, { n: 1, t: Date.now() });
  else f.n++;
}

// Quién entra: { usuario, nombre, rol } o null
function identificar(lista, nombre, clave, igualDueno) {
  if (igualDueno(clave)) return { id: 'dueno', usuario: 'dueño', nombre: 'Dueño', rol: 'dueno' };
  const u = (lista || []).find((x) => x.activo !== false && x.usuario === String(nombre || '').trim().toLowerCase());
  if (u && claveCorrecta(u, clave)) return { id: u.id, usuario: u.usuario, nombre: u.nombre || u.usuario, rol: u.rol };
  return null;
}

// Lo que marketing NO puede hacer. Devuelve el motivo o '' si puede.
function negado(yo, recurso, metodo, partes) {
  if (!yo || yo.rol === 'dueno') return '';
  const soloDueno = 'Solo el dueño puede hacer esto.';
  if (recurso === 'usuarios' || recurso === 'ajustes' || recurso === 'bitacora') return soloDueno;
  if (recurso === 'empresas' && metodo !== 'GET') return 'Solo el dueño cambia marcas, páginas y reglas.';
  if (recurso === 'marcas' && metodo !== 'GET') return 'Solo el dueño cambia el portafolio de marca.';
  if (recurso === 'portafolio' && metodo !== 'GET') return 'Solo el dueño decide qué sale en el portafolio público.';
  if (recurso === 'tiendas' || recurso === 'gtideos') return soloDueno;
  if (recurso === 'programador' && metodo !== 'GET') return 'Solo el dueño pausa o enciende el autopiloto.';
  return '';
}

// Datos que se pueden mandar al panel (nunca el hash)
const publico = (u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol, activo: u.activo !== false, creado: u.creado, creadoPor: u.creadoPor });

// Validación al crear o cambiar
function validarNuevo(lista, b) {
  const usuario = String(b.usuario || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return 'Usuario de 3 a 30 letras o números, sin espacios.';
  if (usuario === 'dueño' || usuario === 'dueno') return 'Ese nombre está reservado.';
  if ((lista || []).some((x) => x.usuario === usuario)) return 'Ese usuario ya existe.';
  if (!ROLES.includes(b.rol)) return 'Rol no válido.';
  return validarClave(b.clave);
}
function validarClave(clave) {
  return String(clave || '').length >= 10 ? '' : 'La clave debe tener al menos 10 caracteres.';
}

// Historial de cada publicación: quién creó, editó, aprobó, programó y publicó
function anotar(obj, yo, accion, detalle) {
  if (!obj) return;
  obj.historial = obj.historial || [];
  obj.historial.push({ quien: yo ? yo.usuario : 'sistema', rol: yo ? yo.rol : 'sistema', accion, detalle: detalle || undefined, fecha: new Date().toISOString() });
  if (obj.historial.length > 40) obj.historial = obj.historial.slice(-40);
}

module.exports = { ROLES, NOMBRE_ROL, UMBRAL, hashClave, claveCorrecta, identificar, negado, publico, validarNuevo, validarClave, anotar, bloqueada, fallo };
