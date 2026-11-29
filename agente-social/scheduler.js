// Programador automatico.
// Revisa cada cierto tiempo las publicaciones en estado "programado" y, cuando
// llega su fecha/hora, las publica automaticamente usando los adaptadores.
// Si una publicacion falla, reintenta en la siguiente vuelta hasta MAX_INTENTOS
// y luego la marca como "fallido" para que la revises en el panel.

const { estado, guardar } = require('./store');
const adapters = require('./adapters');
const recordatorios = require('./recordatorios');
const revisor = require('./revisor');
const usuarios = require('./usuarios');

const INTERVALO = parseInt(process.env.SCHEDULER_INTERVAL_MS, 10) || 60000; // 1 min por defecto
const MAX_INTENTOS = 3;

let timer = null;
let ultimaEjecucion = null;
let corriendo = false;

function buscarEmpresa(id) {
  return estado.empresas.find((e) => e.id === id);
}

// Si una vuelta tarda mas que el intervalo (un Reel puede tardar minutos), la siguiente publicaria lo mismo dos veces
async function tick() {
  if (corriendo) return;
  corriendo = true;
  try { await vuelta(); } finally { corriendo = false; }
}
async function vuelta() {
  ultimaEjecucion = new Date().toISOString();
  const ahora = Date.now();
  // Autopiloto en pausa (desde el panel): nada se publica solo hasta que lo vuelvan a encender
  const pausado = !!(estado.control && estado.control.autopilotoPausado);
  const vencidas = pausado ? [] : estado.publicaciones.filter(
    (p) => p.estado === 'programado' && p.fechaProgramada && new Date(p.fechaProgramada).getTime() <= ahora
  );

  let cambios = false;
  for (const p of vencidas) {
    if (p.estado !== 'programado') continue; // se publico a mano mientras se publicaban las anteriores
    cambios = true;
    try {
      const empresa = buscarEmpresa(p.empresaId);
      // Revisor obligatorio justo antes de publicar: si reprueba, se detiene y queda en "revision"
      const rev = await revisor.revisar(p, empresa, { publicaciones: estado.publicaciones, base: process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '' });
      p.revision = rev;
      if (!rev.aprobado) {
        p.estado = 'revision';
        p.ultimoError = revisor.resumen(rev);
        console.log(`[programador] 🔎 Detenido por el revisor ${p.id}: ${p.ultimoError}`);
        continue;
      }
      // Lo que programó marketing sale solo con 8+ y si el dueño no pidió aprobar todo
      if (p.programadoPor && p.programadoPor.rol === 'marketing' &&
          (estado.control.marketingSinAprobacion === false || rev.nota < usuarios.UMBRAL.marketing)) {
        p.estado = 'pendiente_dueno';
        p.ultimoError = `Pendiente del dueño: el revisor dio ${rev.nota}/10 al momento de publicar.`;
        usuarios.anotar(p, null, 'detuvo', p.ultimoError);
        continue;
      }
      // Absolutiza la imagen si es una ruta local (Meta exige URL publica completa)
      const base = process.env.PUBLIC_BASE_URL || process.env.RENDER_EXTERNAL_URL || '';
      const pEnvio = p.imagenUrl && p.imagenUrl.startsWith('/') && base ? { ...p, imagenUrl: base + p.imagenUrl } : p;
      const resultado = await adapters.publicar(p.plataforma, pEnvio, empresa);
      p.resultadoPublicacion = resultado;
      if (resultado.ok && !resultado.simulado) {
        p.estado = 'publicado';
        p.publicado = new Date().toISOString();
        p.publicadoPor = 'programador';
        usuarios.anotar(p, null, 'publicó', 'programador automático');
        console.log(`[programador] ✅ Publicado ${p.id} (${p.plataforma})`);
      } else {
        p.intentos = (p.intentos || 0) + 1;
        p.ultimoError = resultado.nota || resultado.error || 'Error desconocido';
        if (['marca_bloqueada', 'sin_conexion', 'sin_video', 'carrusel_corto'].includes(resultado.error)) p.intentos = MAX_INTENTOS; // no tiene caso reintentar
        if (p.intentos >= MAX_INTENTOS) {
          p.estado = 'fallido';
          console.log(`[programador] ❌ Fallido ${p.id} tras ${p.intentos} intentos: ${p.ultimoError}`);
        }
      }
    } catch (e) {
      p.intentos = (p.intentos || 0) + 1;
      p.ultimoError = e.message;
      if (p.intentos >= MAX_INTENTOS) p.estado = 'fallido';
    }
  }
  if (cambios) guardar();

  // Recordatorios postventa: solo se envian solos en modo automatico
  // (WhatsApp Cloud API + plantilla aprobada). En modo 1-toque los envia el dueno desde el panel.
  try {
    const n = await recordatorios.procesarAutomaticos(estado, guardar, adapters);
    if (n) console.log(`[programador] 🔋 ${n} recordatorio(s) de batería enviados`);
  } catch (e) {
    console.error('[programador] recordatorios:', e.message);
  }
}

function iniciar() {
  if (timer) return;
  timer = setInterval(() => tick().catch((e) => console.error('[programador]', e.message)), INTERVALO);
  if (timer.unref) timer.unref();
  console.log(`[programador] Activo, revisando cada ${INTERVALO / 1000}s`);
  // Una primera pasada al arrancar (por si hay programadas ya vencidas)
  tick().catch(() => {});
}

function estadoScheduler() {
  return {
    activo: !!timer,
    pausado: !!(estado.control && estado.control.autopilotoPausado),
    intervaloMs: INTERVALO,
    ultimaEjecucion,
    programadas: estado.publicaciones.filter((p) => p.estado === 'programado').length,
    fallidas: estado.publicaciones.filter((p) => p.estado === 'fallido').length,
  };
}

module.exports = { iniciar, tick, estadoScheduler };
