// Motor del anuncio de 20 s (9:16). Lo usan anuncio.html (para grabar) y la página (sección video).
// Uso: const a = motorAnuncio(canvas); a.cuadro(segundo)
function motorAnuncio(cv) {
  const W = 1080, H = 1920, DUR = 20, PULSO = 0.5; // 120 BPM
  const x = cv.getContext('2d');
  const cargar = (src) => { const i = new Image(); i.src = src; return i; };
  const I = {
    aura: cargar('assets/aura.png'), cosmo: cargar('assets/cosmo.png'),
    logo: cargar('assets/marca/heysong-solo-letras-naranja.png'),
    escA: cargar('assets/premiere-aura.jpg'), escC: cargar('assets/premiere-cosmo.jpg'),
  };
  // Solo bocinas para la rejilla (Ritmo, Mambo y Althea son audífonos)
  const rejilla = PRODUCTOS.filter((p) => !p.destacado && p.familia !== 'Althea' && !['Ritmo', 'Mambo'].includes(p.nombre)).slice(0, 12).map((p) => cargar('assets/catalogo/' + p.foto));
  // CDMX, Guadalajara y Monterrey usan lada de 2 dígitos (55 1234 5678); el resto, de 3 (222 123 4567)
  const wa = NEGOCIO.whatsapp ? '+52 ' + NEGOCIO.whatsapp.slice(2).replace(/^(55|56|33|81)?(\d+)$/, (_, l, r) => l ? l + ' ' + r.replace(/(\d{4})(\d{4})/, '$1 $2') : r.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')) : '';

  const lim = (v) => Math.max(0, Math.min(1, v));
  const k = (t, a, b) => lim((t - a) / (b - a));
  const sale = (v) => 1 - Math.pow(1 - v, 3);
  const rebota = (v) => { const c = 1.9; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); };
  const golpe = (t) => Math.exp(-((t % PULSO) / 0.09)); // 1 en cada beat, cae rápido

  const estrellas = Array.from({ length: 420 }, () => ({ a: Math.random() * 6.283, r: Math.random(), z: Math.random() }));
  function fondo(t, vel, tono) {
    const g = x.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, H * 0.8);
    g.addColorStop(0, tono); g.addColorStop(1, '#030108');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.save(); x.translate(W / 2, H * 0.45);
    for (const s of estrellas) {
      s.z -= vel * 0.004; if (s.z <= 0.02) { s.z = 1; s.a = Math.random() * 6.283; }
      const d = (s.r * 0.9 + 0.1) / s.z * 120, l = vel * 6 / s.z;
      const cx = Math.cos(s.a), cy = Math.sin(s.a);
      x.strokeStyle = `rgba(255,${200 + 55 * s.r | 0},255,${lim(1.2 - s.z)})`;
      x.lineWidth = 2.4 * (1 - s.z) + 0.6;
      x.beginPath(); x.moveTo(cx * d, cy * d); x.lineTo(cx * (d + l), cy * (d + l)); x.stroke();
    }
    x.restore();
  }
  function texto(s, X, Y, tam, o = {}) {
    x.save(); x.globalAlpha = o.alfa ?? 1; x.translate(X, Y); x.scale(o.esc ?? 1, o.esc ?? 1);
    x.fontStretch = o.letra ? 'normal' : 'ultra-expanded'; x.font = `${o.peso || 900} ${tam}px ${o.letra || 'Archivo'}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    if (o.grad) { const g = x.createLinearGradient(-W / 2, 0, W / 2, 0); g.addColorStop(0, '#ffb347'); g.addColorStop(0.5, '#f5850a'); g.addColorStop(1, '#c13cff'); x.fillStyle = g; }
    else x.fillStyle = o.color || '#fff';
    if (o.brillo) { x.shadowColor = o.brillo; x.shadowBlur = 40; }
    x.fillText(s, 0, 0); x.restore();
  }
  function anillos(t, color) {
    x.save(); x.translate(W / 2, H * 0.5);
    for (let i = 0; i < 4; i++) {
      const f = ((t / PULSO + i / 4) % 1);
      x.strokeStyle = color; x.globalAlpha = (1 - f) * 0.7; x.lineWidth = 10 * (1 - f) + 2;
      x.beginPath(); x.ellipse(0, 0, 200 + f * 520, (200 + f * 520) * 0.32, 0, 0, 6.283); x.stroke();
    }
    x.restore();
  }
  function dibujaImg(img, X, Y, ancho, o = {}) {
    if (!img.complete || !img.naturalWidth) return;
    const alto = ancho * img.naturalHeight / img.naturalWidth;
    x.save(); x.globalAlpha = o.alfa ?? 1; x.translate(X, Y); x.rotate(o.giro || 0);
    if (o.brillo) { x.shadowColor = o.brillo; x.shadowBlur = 90; }
    x.drawImage(img, -ancho / 2, -alto / 2, ancho, alto); x.restore();
  }
  function escena(img, alfa) {
    if (!img.complete || !img.naturalWidth) return;
    const e = Math.max(W / img.naturalWidth, H / img.naturalHeight) * 1.1;
    x.save(); x.globalAlpha = alfa; x.filter = 'blur(6px) brightness(.45)';
    x.drawImage(img, (W - img.naturalWidth * e) / 2, (H - img.naturalHeight * e) / 2, img.naturalWidth * e, img.naturalHeight * e);
    x.restore();
  }
  function heroe(t, a, img, esc, nombre, specs, color, frase, lado) {
    const v = t - a, entra = rebota(k(v, 0, 0.7)), sal = k(v, 3.6, 4);
    escena(esc, 0.9 * k(v, 0, 0.5) * (1 - sal));
    anillos(t, color);
    const bum = 1 + golpe(t) * 0.04;
    dibujaImg(img, W / 2 + lado * (1 - entra) * 900 + lado * sal * -900, H * 0.5 + Math.sin(t * 2) * 18, 860 * entra * bum, { giro: Math.sin(t * 1.5) * 0.05, brillo: color });
    texto(nombre, W / 2, 330, 190, { grad: true, esc: sale(k(v, 0.2, 0.6)) * bum, alfa: 1 - sal, brillo: color });
    texto(frase, W / 2, 470, 44, { peso: 700, letra: 'Space Grotesk', alfa: k(v, 0.6, 1) * (1 - sal) });
    specs.forEach((s, i) => texto(s, W / 2, 1420 + i * 90, 64, { alfa: k(v, 1 + i * 0.5, 1.3 + i * 0.5) * (1 - sal), esc: 0.8 + 0.2 * sale(k(v, 1 + i * 0.5, 1.3 + i * 0.5)) }));
  }

  function cuadro(t) {
    x.clearRect(0, 0, W, H);
    const warp = t > 13 && t < 16 ? 4 + 10 * k(t, 13, 14) : 1 + golpe(t) * 1.5;
    fondo(t, warp, t < 6 ? '#2a1204' : t < 10 ? '#1e0633' : '#14082a');

    if (t < 2) {
      texto('¿LISTO', W / 2, H * 0.42, 150, { esc: rebota(k(t, 0, 0.4)), brillo: '#f5850a' });
      texto('PARA SUBIRLE?', W / 2, H * 0.52, 96, { grad: true, esc: rebota(k(t, 1, 1.4)), alfa: k(t, 1, 1.1) });
    } else if (t < 6) {
      heroe(t, 2, I.aura, I.escA, 'AURA', ['40 W de potencia', 'Luces RGB', 'Carga USB-C'], '#f5850a', 'Haz espacio para tu música.', -1);
    } else if (t < 10) {
      heroe(t, 6, I.cosmo, I.escC, 'COSMO', ['50 W de potencia', 'Bocina de 8″', 'Carga USB-C'], '#c13cff', 'Tu plan tiene soundtrack.', 1);
    } else if (t < 13) {
      texto('TODA LA LÍNEA', W / 2, 330, 96, { grad: true, esc: rebota(k(t, 10, 10.4)) });
      rejilla.forEach((img, i) => {
        const v = k(t, 10.2 + i * 0.18, 10.5 + i * 0.18), col = i % 3, fila = (i / 3) | 0;
        dibujaImg(img, 220 + col * 320, 560 + fila * 285, 260 * rebota(v) * (1 + golpe(t) * 0.05), { alfa: v });
      });
      texto('HEYSONG ORIGINAL', W / 2, 1660, 52, { peso: 700, letra: 'Space Grotesk', alfa: k(t, 11.5, 12) });
    } else if (t < 16) {
      ['SONIDO', 'DE OTRO', 'PLANETA'].forEach((l, i) => {
        const v = k(t, 13.3 + i * 0.5, 13.6 + i * 0.5);
        texto(l, W / 2, H * 0.36 + i * 190, 150, { grad: i === 2, esc: rebota(v) * (1 + golpe(t) * 0.05), alfa: v, brillo: i === 2 ? '#c13cff' : '' });
      });
    } else {
      const v = t - 16;
      dibujaImg(I.logo, W / 2, 400, 640 * rebota(k(v, 0, 0.5)), { brillo: '#f5850a' });
      texto('DISTRIBUIDOR DIRECTO', W / 2, 620, 58, { alfa: k(v, 0.4, 0.7) });
      texto(NEGOCIO.ciudad.toUpperCase() + ' · ENVÍOS A TODO MÉXICO', W / 2, 700, 40, { peso: 700, letra: 'Space Grotesk', color: '#d8cff0', alfa: k(v, 0.6, 0.9) });
      dibujaImg(I.aura, W / 2 - 230, 1010, 480, { alfa: k(v, 0.3, 0.8), brillo: '#f5850a' });
      dibujaImg(I.cosmo, W / 2 + 230, 1030, 460, { alfa: k(v, 0.5, 1), brillo: '#c13cff' });
      const p = 1 + golpe(t) * 0.06, al = k(v, 1, 1.3);
      x.save(); x.globalAlpha = al; x.translate(W / 2, 1400); x.scale(p, p);
      x.fillStyle = '#25d366'; x.shadowColor = '#25d366'; x.shadowBlur = 60;
      x.beginPath(); x.roundRect(-400, -80, 800, 160, 80); x.fill(); x.restore();
      texto('PIDE POR WHATSAPP', W / 2, 1400, 54, { color: '#04210f', esc: p, alfa: al });
      if (wa) texto(wa, W / 2, 1550, 60, { peso: 700, letra: 'Space Grotesk', alfa: k(v, 1.4, 1.7) });
    }
    // destello en cada cambio de escena
    for (const c of [2, 6, 10, 13, 16]) { const f = 1 - k(t, c, c + 0.25); if (t >= c && f > 0) { x.fillStyle = `rgba(255,255,255,${f * 0.8})`; x.fillRect(0, 0, W, H); } }
  }
  return { cuadro, DUR, PULSO, wa, imagenes: I };
}
