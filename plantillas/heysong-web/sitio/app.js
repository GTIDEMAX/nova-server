'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches;
const raiz = document.documentElement;
const fotoDe = (p) => (/^(assets\/|https?:)/.test(p.foto) ? p.foto : 'assets/catalogo/' + p.foto);
const precioDe = (p) => (p.precio && NEGOCIO.mostrarPrecios ? '$' + Number(p.precio).toLocaleString('es-MX') + ' MXN' : 'Pregunta tu precio');
const conPrecio = (p) => Boolean(p.precio && NEGOCIO.mostrarPrecios);
const promoHTML = (p) => (p.promo && conPrecio(p) && NEGOCIO.promo ? `<span class="promo">${esc(NEGOCIO.promo)}</span>` : '');
const msjPedido = (p) => (conPrecio(p)
  ? `Hola, quiero la bocina ${marcaDe(p)} ${p.nombre} en ${precioDe(p)} con envío gratis. ¿Me ayudas con el pedido?`
  : `Hola, me interesa la bocina ${marcaDe(p)} ${p.nombre}. ¿Precio y disponibilidad?`);
const marcaDe = (p) => p.marca || 'HEYSONG';
// Foto de catálogo: recorte transparente (HEYSONG), foto completa o logo si aún no hay foto
function fotoTarjeta(p) {
  if (!p.foto) return '<span class="foto sin-foto"><img src="assets/marca/heysong-solo-letras-naranja.png" alt="" width="414" height="128"><em>Foto pronto</em></span>';
  const llena = /^https?:/.test(p.foto) ? ' llena' : '';
  // Con escena 3D: al pasar el cursor la bocina "aterriza" en su planeta
  const escena = p.escena && !p.destacado ? `<img class="foto-escena" src="${p.escena}" alt="" loading="lazy" decoding="async">` : '';
  return `<span class="foto${llena}${escena ? ' con-escena' : ''}">${escena}<img src="${fotoDe(p)}" alt="" loading="lazy" decoding="async" width="300" height="300" referrerpolicy="no-referrer"></span>`;
}
function tarjeta(p, i) {
  const sello = p.destacado ? '<span class="estrella">NUEVO</span>' : p.estrella ? '<span class="estrella azul">TOP</span>' : '';
  return `<button class="tarjeta" data-ficha="${esc(p.nombre)}" style="animation-delay:${Math.min(i, 12) * 40}ms">${sello}${fotoTarjeta(p)}<span class="fam">${esc(marcaDe(p))} · ${esc(p.serie || p.familia)}</span><strong>${esc(p.nombre)}</strong>${conPrecio(p) ? `<span class="tarjeta-precio">${esc(precioDe(p))}<em>Envío gratis</em></span>` : ''}</button>`;
}

// ---------- Datos del negocio en toda la página ----------
$$('[data-nombre]').forEach((e) => (e.textContent = NEGOCIO.nombre));
$$('[data-lema]').forEach((e) => (e.textContent = NEGOCIO.lema));
$$('[data-ciudad]').forEach((e) => (e.textContent = NEGOCIO.ciudad));

function enlaceWA(texto) {
  if (!NEGOCIO.whatsapp) return '#contacto';
  return 'https://wa.me/' + NEGOCIO.whatsapp.replace(/\D/g, '') + '?text=' + encodeURIComponent(texto);
}
function ponerWA(el, texto) {
  el.href = enlaceWA(texto);
  if (NEGOCIO.whatsapp) { el.target = '_blank'; el.rel = 'noopener'; }
}
$$('[data-wa]').forEach((e) => ponerWA(e, e.dataset.wa));
if (!NEGOCIO.whatsapp) console.warn('Falta tu número de WhatsApp en datos.js');

const redes = [['Instagram', NEGOCIO.instagram], ['TikTok', NEGOCIO.tiktok], ['Facebook', NEGOCIO.facebook]].filter((r) => r[1]);
$('#redes').innerHTML = redes.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join('');

// ---------- Sonido: un beat sintetizado (sin música con derechos) ----------
let ctx, analizador, datos, sonando = false, temporizador;
function crearAudio() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  analizador = ctx.createAnalyser();
  analizador.fftSize = 256;
  datos = new Uint8Array(analizador.frequencyBinCount);
  const maestro = ctx.createGain();
  maestro.gain.value = 0.55;
  maestro.connect(analizador).connect(ctx.destination);
  ctx.maestro = maestro;
}
function golpe(t) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.35);
  g.gain.setValueAtTime(1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  o.connect(g).connect(ctx.maestro);
  o.start(t); o.stop(t + 0.5);
}
function bajo(t, f) {
  const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
  o.type = 'sawtooth'; o.frequency.value = f;
  fl.type = 'lowpass'; fl.frequency.value = 260;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(fl).connect(g).connect(ctx.maestro);
  o.start(t); o.stop(t + 0.25);
}
function platillo(t) {
  const n = ctx.createBufferSource(), b = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const g = ctx.createGain(), fl = ctx.createBiquadFilter();
  fl.type = 'highpass'; fl.frequency.value = 7000;
  g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  n.buffer = b; n.connect(fl).connect(g).connect(ctx.maestro); n.start(t);
}
const NOTAS = [55, 55, 65.4, 49];
let siguiente = 0, paso = 0;
function programar() {
  const tempo = 60 / 118 / 2;
  while (siguiente < ctx.currentTime + 0.2) {
    if (paso % 2 === 0) golpe(siguiente);
    else platillo(siguiente);
    if (paso % 4 === 3 || paso % 8 === 6) bajo(siguiente, NOTAS[Math.floor(paso / 8) % 4]);
    siguiente += tempo; paso++;
  }
}
function encenderSonido(si) {
  if (si && !ctx) crearAudio();
  if (!ctx) return;
  sonando = si;
  $('#sonido').setAttribute('aria-pressed', si);
  if (si) {
    ctx.resume();
    siguiente = ctx.currentTime + 0.05;
    temporizador = setInterval(programar, 50);
  } else {
    clearInterval(temporizador);
    ctx.suspend();
  }
}
$('#sonido').addEventListener('click', () => encenderSonido(!sonando));
document.addEventListener('visibilitychange', () => { if (document.hidden && sonando) encenderSonido(false); });

// Pulso visual: sigue al audio si suena; si no, respira suave
let beat = 0;
function latir(t) {
  let v;
  if (sonando && analizador) {
    analizador.getByteFrequencyData(datos);
    v = (datos[1] + datos[2] + datos[3]) / 765;
  } else {
    v = sinMovimiento ? 0 : (Math.sin(t / 700) + 1) * 0.12;
  }
  beat += (v - beat) * 0.35;
  raiz.style.setProperty('--beat', beat.toFixed(3));
  requestAnimationFrame(latir);
}
requestAnimationFrame(latir);

// ---------- Portal de entrada (estrellas en hiperespacio) ----------
const lienzo = $('#estrellas'), c2 = lienzo.getContext('2d');
let estrellas = [], velocidad = 0.12, portalVivo = true;
function medir() {
  lienzo.width = innerWidth * devicePixelRatio;
  lienzo.height = innerHeight * devicePixelRatio;
}
function nuevaEstrella() {
  return { x: (Math.random() - 0.5) * 2, y: (Math.random() - 0.5) * 2, z: Math.random(), color: Math.random() < 0.15 ? '#ffb066' : '#ffffff' };
}
function iniciarEstrellas() {
  medir();
  estrellas = Array.from({ length: innerWidth < 700 ? 260 : 520 }, nuevaEstrella);
  addEventListener('resize', medir);
  dibujarEstrellas();
}
function dibujarEstrellas() {
  if (!portalVivo) return;
  const w = lienzo.width, h = lienzo.height, cx = w / 2, cy = h / 2;
  c2.fillStyle = 'rgba(5,3,10,0.28)';
  c2.fillRect(0, 0, w, h);
  for (const s of estrellas) {
    const pz = s.z;
    s.z -= 0.004 * velocidad;
    if (s.z <= 0.01) { Object.assign(s, nuevaEstrella(), { z: 1 }); continue; }
    const x = cx + (s.x / s.z) * cx, y = cy + (s.y / s.z) * cy;
    const px = cx + (s.x / pz) * cx, py = cy + (s.y / pz) * cy;
    c2.strokeStyle = s.color;
    c2.globalAlpha = Math.min(1, (1 - s.z) * 1.4);
    c2.lineWidth = (1 - s.z) * 3 * devicePixelRatio;
    c2.beginPath(); c2.moveTo(px, py); c2.lineTo(x, y); c2.stroke();
  }
  c2.globalAlpha = 1;
  requestAnimationFrame(dibujarEstrellas);
}
function abrirPagina() {
  document.body.classList.remove('en-portal');
  document.body.classList.add('listo');
  setTimeout(() => { portalVivo = false; $('#portal').classList.add('oculto'); }, 1500);
}
function entrar(conSonido) {
  try { sessionStorage.setItem('gtide-entro', '1'); } catch (e) {}
  if (conSonido) encenderSonido(true);
  // El eclipse se abre y aparece la página (sin efecto de velocidad que maree)
  $('#portal').classList.add('sale');
  abrirPagina();
}
$('#entrar').addEventListener('click', () => entrar(true));
$('#entrar-mudo').addEventListener('click', () => entrar(false));
let yaEntro = false;
try { yaEntro = sessionStorage.getItem('gtide-entro') === '1'; } catch (e) {}
if (yaEntro || location.hash) { $('#portal').classList.add('oculto'); portalVivo = false; abrirPagina(); }
else iniciarEstrellas();

// ---------- Hero: cambio de modelo + 3D con el cursor ----------
const destacados = PRODUCTOS.filter((p) => p.destacado);
function mostrarModelo(nombre) {
  const p = destacados.find((x) => x.nombre === nombre);
  if (!p) return;
  raiz.style.setProperty('--acento', p.color);
  $$('.sel').forEach((b) => { const si = b.dataset.modelo === nombre; b.classList.toggle('activo', si); b.setAttribute('aria-selected', si); });
  const img = $('#hero-img');
  img.classList.add('cambia');
  setTimeout(() => { img.src = p.foto; img.alt = 'Bocina HEYSONG ' + p.nombre; img.classList.remove('cambia'); }, 300);
  $('#hero-frase').textContent = p.frase;
  $('#hero-specs').innerHTML = p.specs.map(([v, e]) => `<li><b>${esc(v)}</b><span>${esc(e)}</span></li>`).join('');
  $('#hero-precio').innerHTML = conPrecio(p) ? `<b>${esc(precioDe(p))}</b>${promoHTML(p)}` : '';
  ponerWA($('#hero-wa'), msjPedido(p));
}
$$('.sel').forEach((b) => b.addEventListener('click', () => { mostrarModelo(b.dataset.modelo); clearInterval(rotacion); }));
mostrarModelo('Aura');
let rotacion = sinMovimiento ? 0 : setInterval(() => mostrarModelo($('.sel.activo').dataset.modelo === 'Aura' ? 'Cosmo' : 'Aura'), 7000);

const escena = $('#escena'), bocina = $('#hero-img');
let objetivo = { x: 0, y: 0 }, actual = { x: 0, y: 0 };
addEventListener('pointermove', (e) => {
  objetivo.x = (e.clientX / innerWidth - 0.5) * 2;
  objetivo.y = (e.clientY / innerHeight - 0.5) * 2;
});
(function moverBocina(t) {
  if (!sinMovimiento) {
    actual.x += (objetivo.x - actual.x) * 0.06;
    actual.y += (objetivo.y - actual.y) * 0.06;
    // Al bajar la página la bocina gira y sube, como si despegara
    const p = Math.min(1, Math.max(0, scrollY / innerHeight));
    bocina.style.setProperty('--ry', (actual.x * 16 + Math.sin(t / 2400) * 5 + p * 18).toFixed(2) + 'deg');
    bocina.style.setProperty('--rx', (-actual.y * 8 + p * 6).toFixed(2) + 'deg');
    bocina.style.setProperty('--flota', (Math.sin(t / 1100) * 8 - p * 60).toFixed(1) + 'px');
  }
  requestAnimationFrame(moverBocina);
})(0);

// ---------- Mundos (Aura y Cosmo) ----------
$('#mundos').innerHTML = destacados.map((p) => `
  <article class="mundo revela" style="--c:${p.color}">
    <div class="mundo-marco">
      <div class="mundo-foto"><img src="${p.escena}" alt="HEYSONG ${esc(p.nombre)} en escena" loading="lazy"><span class="sello">HEYSONG · ${esc(p.familia)} series</span></div>
      <span class="mundo-chip c1" aria-hidden="true">${esc(p.specs[0][0])}<small>${esc(p.specs[0][1])}</small></span>
      <span class="mundo-chip c2" aria-hidden="true">RGB<small>luces al ritmo</small></span>
    </div>
    <div>
      <h3 class="mundo-nombre">${esc(p.nombre)}</h3>
      <p class="mundo-frase">${esc(p.frase)}</p>
      <div class="cifras">${p.specs.map(([v, e]) => `<div class="cifra"><b data-cuenta="${esc(v)}">${esc(v)}</b><span>${esc(e)}</span></div>`).join('')}</div>
      <a class="btn btn-wa" data-modelo-wa="${esc(p.nombre)}" href="#contacto">Quiero mi ${esc(p.nombre)}</a>
      <button class="btn btn-fantasma" data-ficha="${esc(p.nombre)}">Ver ficha</button>
    </div>
  </article>`).join('');
$$('[data-modelo-wa]').forEach((a) => ponerWA(a, `Hola, quiero la bocina HEYSONG ${a.dataset.modeloWa}. ¿Precio y disponibilidad?`));

// Inclinación 3D de las fotos con el cursor (los chips flotan por delante)
$$('.mundo-marco').forEach((f) => {
  f.addEventListener('pointermove', (e) => {
    const r = f.getBoundingClientRect();
    f.style.setProperty('--gy', ((e.clientX - r.left) / r.width - 0.5) * 6 + 'deg');
    f.style.setProperty('--gx', -((e.clientY - r.top) / r.height - 0.5) * 4 + 'deg');
  });
  f.addEventListener('pointerleave', () => { f.style.setProperty('--gy', '0deg'); f.style.setProperty('--gx', '0deg'); });
});

// ---------- Catálogo ----------
let familia = 'Todas';
function pintarCatalogo() {
  const q = $('#buscar').value.trim().toLocaleLowerCase('es');
  const lista = PRODUCTOS.filter((p) => (familia === 'Todas' || p.familia === familia) && (marcaDe(p) + ' ' + p.nombre).toLocaleLowerCase('es').includes(q));
  $('#rejilla').innerHTML = lista.map(tarjeta).join('') || '<p class="vacio">No encontramos ese modelo. Prueba otro nombre.</p>';
  $('#contador').textContent = `${lista.length} de ${PRODUCTOS.length} modelos`;
}
// Menú de familias: cuántos modelos tiene cada una y una luz naranja que se desliza a la elegida
$$('.chip').forEach((c) => {
  const n = c.dataset.familia === 'Todas' ? PRODUCTOS.length : PRODUCTOS.filter((p) => p.familia === c.dataset.familia).length;
  c.insertAdjacentHTML('beforeend', ` <sup>${n}</sup>`);
});
const luz = $('.chip-luz');
const moverLuz = () => { const a = $('.chip.activo'); luz.style.width = a.offsetWidth + 'px'; luz.style.transform = `translateX(${a.offsetLeft}px)`; };
$$('.chip').forEach((c) => c.addEventListener('click', () => {
  familia = c.dataset.familia;
  $$('.chip').forEach((x) => x.classList.toggle('activo', x === c));
  moverLuz();
  pintarCatalogo();
}));
addEventListener('resize', moverLuz);
document.fonts.ready.then(moverLuz);
$('#buscar').addEventListener('input', pintarCatalogo);
pintarCatalogo();
$$('[data-total]').forEach((e) => (e.textContent = PRODUCTOS.length));

$('#rejilla').addEventListener('pointermove', (e) => {
  const t = e.target.closest('.tarjeta');
  if (!t || sinMovimiento) return;
  const r = t.getBoundingClientRect();
  t.style.setProperty('--ty', ((e.clientX - r.left) / r.width - 0.5) * 8 + 'deg');
  t.style.setProperty('--tx', -((e.clientY - r.top) / r.height - 0.5) * 8 + 'deg');
  t.style.setProperty('--px', ((e.clientX - r.left) / r.width) * 100 + '%');
  t.style.setProperty('--py', ((e.clientY - r.top) / r.height) * 100 + '%');
});
$('#rejilla').addEventListener('pointerout', (e) => {
  const t = e.target.closest('.tarjeta');
  if (t && !t.contains(e.relatedTarget)) { t.style.setProperty('--ty', '0deg'); t.style.setProperty('--tx', '0deg'); }
});

// ---------- Ficha de producto ----------
const ficha = $('#ficha');
function abrirFicha(nombre) {
  const p = PRODUCTOS.find((x) => x.nombre === nombre);
  if (!p) return;
  const principal = p.escena || (p.foto ? fotoDe(p) : '');
  const vistas = principal ? [principal, ...((typeof GALERIAS !== 'undefined' && GALERIAS[p.nombre]) || [])] : [];
  const specs = p.specs ?`<div class="cifras">${p.specs.map(([v, e]) => `<div class="cifra"><b>${esc(v)}</b><span>${esc(e)}</span></div>`).join('')}</div>` : '<p>Pídenos la ficha técnica completa de este modelo por WhatsApp.</p>';
  $('#ficha-cuerpo').innerHTML = `
    <div class="ficha" style="--c:${p.color || '#c13cff'}">
      <div><div class="ficha-foto${p.escena ? ' es-escena' : ''}">${p.escena ? `<img src="${p.escena}" alt="${esc(marcaDe(p))} ${esc(p.nombre)} en escena 3D">` : p.foto ? `<img src="${fotoDe(p)}" alt="${esc(marcaDe(p))} ${esc(p.nombre)}" referrerpolicy="no-referrer">` : fotoTarjeta(p)}</div>
      ${vistas.length > 1 ? `<div class="ficha-vistas">${vistas.map((v, i) => `<button type="button" data-vista="${esc(v)}" aria-label="Vista ${i + 1} de ${esc(p.nombre)}"${i ? '' : ' aria-current="true"'}><img src="${esc(v)}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}</div>
      <div>
        <p class="kicker">${esc(marcaDe(p))} · ${esc(p.serie || p.familia)}</p>
        <h3 id="ficha-titulo">${esc(p.nombre)}</h3>
        ${p.frase ? `<p>${esc(p.frase)}</p>` : ''}
        ${specs}
        ${p.extras && p.extras.length ? `<ul class="extras">${p.extras.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
        ${p.colores ? `<p>Colores: ${esc(p.colores)}</p>` : ''}
        <p class="precio">${esc(precioDe(p))}</p>${promoHTML(p)}
        <a class="btn btn-wa" id="ficha-wa" href="#contacto">Pedir ${esc(p.nombre)} por WhatsApp</a>
        ${(p.ml || NEGOCIO.mercadolibre) ? `<a class="btn btn-ml" href="${esc(p.ml || NEGOCIO.mercadolibre)}" target="_blank" rel="noopener">${p.ml ? 'Cómpralo en Mercado Libre' : 'Ver tienda en Mercado Libre'} ↗</a>` : ''}
        ${NEGOCIO.pagos ? `<p class="ficha-pagos">Paga con ${NEGOCIO.pagos.map(esc).join(' · ')}</p>` : ''}
      </div>
    </div>`;
  ponerWA($('#ficha-wa'), msjPedido(p));
  ficha.showModal();
}
ficha.addEventListener('click', (e) => {
  const v = e.target.closest('[data-vista]');
  if (!v) return;
  const caja = $('.ficha-foto', ficha), img = $('img', caja);
  caja.classList.toggle('es-escena', v.dataset.vista.includes('/ia/'));
  img.src = v.dataset.vista;
  ficha.querySelectorAll('[data-vista]').forEach((b) => b.toggleAttribute('aria-current', b === v));
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-ficha]');
  if (b) abrirFicha(b.dataset.ficha);
});
$('.cerrar', ficha).addEventListener('click', () => ficha.close());
ficha.addEventListener('click', (e) => { if (e.target === ficha) ficha.close(); });
ficha.addEventListener('click', (e) => { if (e.target.closest('a[href^="#"]')) ficha.close(); });

// ---------- Mayoreo → WhatsApp ----------
$('#form-mayoreo').addEventListener('submit', (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const texto = `Hola, quiero precios de mayoreo HEYSONG.\nNombre: ${d.nombre}\nNegocio: ${d.negocio}\nCiudad: ${d.ciudad}\nModelos: ${d.modelos || 'Toda la línea'}`;
  if (!NEGOCIO.whatsapp) return alert('Falta configurar el WhatsApp del negocio en datos.js');
  window.open(enlaceWA(texto), '_blank', 'noopener');
});

// ---------- Aparición al hacer scroll + nav ----------
const vigia = new IntersectionObserver((es) => es.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('visto'); vigia.unobserve(en.target); } }), { threshold: 0, rootMargin: '0px 0px 15% 0px' });
$$('.revela').forEach((el) => vigia.observe(el));
const nav = $('.nav');
addEventListener('scroll', () => {
  nav.classList.toggle('solida', scrollY > 40);
  if (sinMovimiento) return;
  $$('.mundo-foto img').forEach((img) => {
    const r = img.parentElement.getBoundingClientRect();
    img.style.setProperty('--par', ((r.top + r.height / 2 - innerHeight / 2) * -0.08).toFixed(1) + 'px');
  });
}, { passive: true });

// ---------- Video: el anuncio de TikTok animado en vivo dentro del celular; solo corre cuando se ve ----------
(function video() {
  const cv = $('#lienzo');
  if (!cv || !window.motorAnuncio) return;
  const anuncio = motorAnuncio(cv);
  const escala = cv.width / 1080; // el motor dibuja a 1080×1920; el lienzo es más chico para no cansar al celular
  cv.getContext('2d').setTransform(escala, 0, 0, escala, 0, 0);
  let t0 = 0, pausa = 0, id = 0;
  const vuelta = (ahora) => { anuncio.cuadro(((ahora - t0) / 1000) % anuncio.DUR); id = requestAnimationFrame(vuelta); };
  new IntersectionObserver(([e]) => {
    if (sinMovimiento) return anuncio.cuadro(3.5);
    if (e.isIntersecting && !id) { t0 = performance.now() - pausa; id = requestAnimationFrame(vuelta); }
    else if (!e.isIntersecting && id) { cancelAnimationFrame(id); id = 0; pausa = performance.now() - t0; }
  }, { threshold: 0.15 }).observe(cv);
  const tel = $('#telefono');
  tel.addEventListener('pointermove', (e) => {
    const r = tel.getBoundingClientRect();
    tel.style.setProperty('--gy', ((e.clientX - r.left) / r.width - 0.5) * 16 + 'deg');
    tel.style.setProperty('--gx', -((e.clientY - r.top) / r.height - 0.5) * 10 + 'deg');
  });
  tel.addEventListener('pointerleave', () => { tel.style.setProperty('--gy', '0deg'); tel.style.setProperty('--gx', '0deg'); });
  if (NEGOCIO.tiktok) Object.assign($('#btn-tiktok'), { href: NEGOCIO.tiktok, target: '_blank', rel: 'noopener', hidden: false });
})();

// ---------- Universo: carrusel de escenas 3D ----------
(function universo() {
  const g = $('#galeria');
  if (!g) return;
  g.innerHTML = PRODUCTOS.filter((p) => p.escena).map((p) => `
    <button class="escena-card" data-ficha="${esc(p.nombre)}" style="--c:${p.color || '#f5850a'}">
      <img src="${p.escena}" alt="HEYSONG ${esc(p.nombre)} en escena 3D" loading="lazy" decoding="async" width="1600" height="1195">
      <span class="escena-info"><small>HEYSONG · ${esc(p.familia)}</small><strong>${esc(p.nombre)}</strong><em>Ver ficha →</em></span>
    </button>`).join('');
  $$('.flecha').forEach((b) => b.addEventListener('click', () => {
    const paso = (g.querySelector('.escena-card')?.offsetWidth || 400) + 18;
    g.scrollBy({ left: paso * Number(b.dataset.dir), behavior: sinMovimiento ? 'auto' : 'smooth' });
  }));
})();

// ---------- Barra fija de WhatsApp en celular (aparece al salir de la portada) ----------
addEventListener('scroll', () => document.body.classList.toggle('barra-on', scrollY > innerHeight * 0.8), { passive: true });

// ---------- Correo ----------
$$('[data-correo]').forEach((a) => { if (NEGOCIO.correo) { a.href = 'mailto:' + NEGOCIO.correo; a.textContent = NEGOCIO.correo; } else a.remove(); });

// ---------- Formas de pago (Mercado Libre y Amazon enlazan a tu tienda si pusiste el link en datos.js) ----------
(function pagos() {
  const ul = $('#pagos');
  if (!ul || !NEGOCIO.pagos) return;
  const ligas = { 'Mercado Libre': [NEGOCIO.mercadolibre, NEGOCIO.mercadolibreTexto], Amazon: [NEGOCIO.amazon, NEGOCIO.amazonTexto] };
  ul.innerHTML = NEGOCIO.pagos.map((n) => ligas[n] && ligas[n][0]
    ? `<li><a href="${esc(ligas[n][0])}" target="_blank" rel="noopener">${esc(ligas[n][1] || n)} ↗</a></li>`
    : `<li>${esc(n)}</li>`).join('');
})();

// ---------- Mercado Libre: liga a la tienda en portada y barra del celular ----------
if (NEGOCIO.mercadolibre) $$('[data-ml-tienda]').forEach((a) => { a.href = NEGOCIO.mercadolibre; a.hidden = false; });
$$('[data-ml-nota]').forEach((e) => (e.textContent = NEGOCIO.mercadolibreNota ? '· ' + NEGOCIO.mercadolibreNota : ''));
