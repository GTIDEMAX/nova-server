// =====================================================================
//  TUS DATOS — cambia solo lo que está entre comillas y guarda.
//  Todo lo demás de la página se actualiza solo.
// =====================================================================
const NEGOCIO = {
  nombre: 'HEYSONG México',
  lema: 'Distribuidor directo HEYSONG',
  ciudad: 'Puebla',
  // Tu WhatsApp con 52 + 10 dígitos, sin espacios ni signos. Ej: '522221234567'
  whatsapp: '525667226620',
  // Enlaces completos a tus redes. Déjalos vacíos si aún no existen.
  instagram: '',
  tiktok: '',
  facebook: '',
  // Enlaces a tus tiendas en marketplaces (pégalos cuando los tengas; vacíos solo se muestran como texto)
  mercadolibre: 'https://www.mercadolibre.com.mx/pagina/lmgwqd5j',
  mercadolibreTexto: 'Cómpralo en Mercado Libre (Celmaxx)',
  // Dato real de tu tienda (revisado el 26-nov-2026); actualízalo cuando crezca
  mercadolibreNota: '+400 seguidores',
  amazon: '',
  amazonTexto: 'Cómpralo en Amazon',
  // Formas de pago que se muestran en la página
  pagos: ['Mercado Pago', 'Tarjeta de crédito o débito', 'Transferencia bancaria', 'Mercado Libre', 'Amazon'],
  // Ponlo en true cuando confirmes los precios de abajo: se mostrarán en la página
  mostrarPrecios: true,
  promo: 'Precio de lanzamiento · Envío gratis · Primer lote, hasta agotar existencias',
  // Correo que se muestra en la página (llega a tu Gmail)
  correo: 'ventas@heysongmexico.com',
};

// Modelos HEYSONG. "specs" y "extras" vienen del catálogo oficial HEYSONG 2026: no inventes cifras.
// "ml": pega el link de la publicación de ese modelo en Mercado Libre (ej. ml: 'https://articulo.mercadolibre.com.mx/...').
//       Sin link, el botón de la ficha lleva a tu tienda.
// "precio": pon el número (ej. 1299) cuando lo tengas; vacío muestra "Pregunta tu precio".
const PRODUCTOS = [
  { nombre: 'Aura', familia: 'Special', destacado: true, color: '#ff8a1f', foto: 'assets/aura.png', escena: 'assets/ia/aura-3d.jpg',
    frase: 'Haz espacio para tu música.', specs: [['40 W', 'potencia'], ['3 h', 'de batería'], ['RGB', 'luces'], ['USB-C', 'carga']], extras: ['Bocina de 8″', 'Bass Boost', 'Pantalla digital', 'Control de micrófono', 'Tarjeta TF y USB', 'Radio FM', 'Asa', '3.8 kg'], precio: 1096, promo: true },
  { nombre: 'Cosmo', familia: 'Special', destacado: true, color: '#c13cff', foto: 'assets/cosmo.png', escena: 'assets/ia/cosmo-3d.jpg',
    frase: 'Tu siguiente plan tiene soundtrack.', specs: [['50 W', 'potencia'], ['6.5″', 'bocina'], ['3 h', 'de batería'], ['USB-C', 'carga']], extras: ['Luces RGB', 'Bass Boost', 'Tweeter', 'Pantalla digital', 'Micrófono', 'Tarjeta TF y USB', 'Radio FM', '3.5 kg'], precio: 1099, promo: true },
  { nombre: 'Bubble', familia: 'Special', foto: 'FotosCuadradas200px-03-hzeUuo4NuBw5sL2mapM0tw.png',
    frase: 'Chiquita, colorida y a prueba de agua: hasta flota.', specs: [['5 W', 'potencia'], ['10 h', 'de batería'], ['IP67', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Flota en el agua', 'Luces RGB', 'Enlaza 2 (TWS)', 'Micrófono', '200 g'] },
  { nombre: 'Ritmo', familia: 'Special', foto: 'FotosCuadradas200px-28-LHS_oCORFaAj_CZ9oM4Mvw.png',
    frase: 'Audífonos con cancelación de ruido para todo el día.', specs: [['25 h', 'de batería'], ['ANC', 'cancelación de ruido'], ['5.4', 'Bluetooth'], ['USB-C', 'carga']], extras: ['Audífonos over-ear', 'Plegables y ajustables', 'Asistente de voz', 'Entrada AUX', '251 g'] },
  { nombre: 'Mambo', familia: 'Special', foto: 'FotosCuadradas200px-32-zJoFGDyan-ETZGecOGA5zA.png',
    frase: 'Diseño atrevido, sonido potente y cancelación de ruido.', specs: [['25 h', 'de batería'], ['ANC', 'cancelación de ruido'], ['5.4', 'Bluetooth'], ['USB-C', 'carga']], extras: ['Audífonos over-ear', 'Plegables y ajustables', 'Asistente de voz', 'Entrada AUX', '223 g'] },
  { nombre: 'Freesound', familia: 'Classic / Pro', escena: 'assets/ia/freesound-3d.jpg', foto: 'FotosCuadradas200px-06-u2513n5A69dSLRjkhCkCwQ.png',
    frase: 'Tu compañera de diario: ligera, resistente y flota.', specs: [['5 W', 'potencia'], ['10 h', 'de batería'], ['IP67', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Flota en el agua', 'Enlaza 2 (TWS)', 'Manos libres', 'Luz LED', '162 g'] },
  { nombre: 'Solo', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-02--M5WO67xAJYlLNNmRUq-mg.png',
    frase: 'Sonido 360° en tamaño de bolsillo.', specs: [['12 W', 'potencia'], ['10 h', 'de batería'], ['IP67', 'agua y polvo'], ['360°', 'sonido']], extras: ['2 altavoces', 'Luces RGB', 'Micrófono', 'Entrada AUX', 'Flota', '320 g'] },
  { nombre: 'Solo Pro', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-01-af-wg5xP6RQT8awOm6rS2A.png',
    frase: 'Más graves y más batería que la Solo.', specs: [['16 W', 'potencia'], ['10 h', 'de batería'], ['IP67', 'agua y polvo'], ['360°', 'sonido']], extras: ['Subwoofer', 'Luces RGB', 'Reproduce USB', 'Entrada AUX', 'Conecta varias bocinas', '320 g'] },
  { nombre: 'Sonic Blast', familia: 'Classic / Pro', escena: 'assets/ia/sonic-blast-3d.jpg', foto: 'FotosCuadradas200px-14-_v4MeB_Ij72guN2ks5CK9Q.png',
    frase: 'Elegante y práctica, con carga rápida USB-C.', specs: [['25 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Estéreo con subwoofers', 'Enlaza 2 (TWS)', 'Luces RGB', 'Lee memorias USB', 'Incluye adaptador USB-A a USB-C', '686 g'] },
  { nombre: 'Extreme Pro', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-04-SeZFti0mONUmQsk-GYeBtA.png',
    frase: 'Todoterreno para la aventura, y carga tu celular.', specs: [['35 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Power bank integrado', 'Bass Boost', 'Luces RGB', 'Enlaza 2 (TWS)', 'Micrófono', 'Entrada AUX y USB', '680 g'] },
  { nombre: 'Fitness', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-22-NHUJRovAxZJWbb-ANashRA.png',
    frase: 'Fiesta compacta que se mueve contigo.', specs: [['40 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['2 subwoofers', 'Power bank integrado', 'Luces RGB', 'Enlaza 2 (TWS)', 'Entrada AUX', '1.8 kg'] },
  { nombre: 'Bang', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-11-HaX3WlImaIL_J84JT1qZOA.png',
    frase: 'Graves profundos para adueñarse del cuarto.', specs: [['80 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['2 subwoofers + 2 tweeters', 'Power bank integrado', 'Luces RGB', 'Enlaza 2 (TWS)', 'Micrófono', 'Entrada AUX y USB', '4 kg'] },
  { nombre: 'Bang Pro', familia: 'Classic / Pro', escena: 'assets/ia/bang-pro-3d.jpg', foto: 'bang1-mF9Py0I7j5F1q_IFaq-vbQ.png',
    frase: 'La Bang con más poder para eventos grandes.', specs: [['120 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['2 subwoofers + 2 tweeters', 'Power bank integrado', 'Radio FM', 'Luces RGB', 'Enlaza 2 (TWS)', 'Micrófono', '4.5 kg'] },
  { nombre: 'Heybox', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-07-S3OAf629N7JQ9N8Say8UaA.png',
    frase: 'La de la «O»: diseño único para fiestas.', specs: [['70 W', 'potencia'], ['4 h', 'de batería'], ['8″', 'subwoofer'], ['USB-C', 'carga']], extras: ['Entrada de micrófono', 'Tarjeta TF y USB', 'Radio FM', 'Luces RGB al ritmo', 'Entrada AUX', '6.3 kg'] },
  { nombre: 'Heybox 310', familia: 'Classic / Pro', escena: 'assets/ia/heybox-310-3d.jpg', foto: 'FotosCuadradas200px-19-x2fWxCID3vxE2JtqA4Z83g.png',
    frase: 'Más grande, más fuerte, más clara.', specs: [['110 W', 'potencia'], ['4 h', 'de batería'], ['2 × 8″', 'subwoofers'], ['2', 'micrófonos']], extras: ['2 tweeters', 'Tarjeta TF y USB', 'Radio FM', 'Luces RGB', 'Carga a corriente', '9.5 kg'] },
  { nombre: 'Fest', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-20-Gu6zqT5NRDNXeycFK2d04w.png',
    frase: 'Fiesta instantánea con luces en el techo.', specs: [['100 W', 'potencia'], ['3 h', 'de batería'], ['8″', 'subwoofer'], ['TWS', 'enlaza 2']], extras: ['Luz de proyección al techo', 'Micrófono y guitarra', 'Tarjeta TF y USB', 'Radio FM', 'Luces RGB', '7.2 kg'] },
  { nombre: 'Fest Max', familia: 'Classic / Pro', escena: 'assets/ia/fest-max-3d.jpg', foto: 'FotosCuadradas200px-21-9N2dctZ9YYMsxK6jaMeUOQ.png',
    frase: 'La fiesta en su mejor versión, sobre ruedas.', specs: [['100 W', 'potencia'], ['3 h', 'de batería'], ['2 × 8″', 'subwoofers'], ['TWS', 'enlaza 2']], extras: ['Luz de proyección al techo', 'Ruedas y asa', 'Micrófono y guitarra', 'Tarjeta TF y USB', 'Radio FM', '12 kg'] },
  { nombre: 'Urban', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-23--IKTCOHh-s3j8ga24XKMmg.png',
    frase: 'Sonido grande y luces atrevidas.', specs: [['55 W', 'potencia'], ['3 h', 'de batería'], ['6.5″', 'bocinas'], ['2', 'micrófonos']], extras: ['Pantalla digital', 'Control de graves y agudos', 'Efectos de micrófono', 'Luces RGB', 'Tarjeta TF, USB y FM', '8.2 kg'] },
  { nombre: 'Urban Pro', familia: 'Classic / Pro', escena: 'assets/ia/urban-pro-3d.jpg', foto: 'FotosCuadradas200px-12-qFPXCS69mSv243n-Pq0ibA.png',
    frase: 'Más poder y más luz que la Urban.', specs: [['120 W', 'potencia'], ['3 h', 'de batería'], ['6.5″', 'bocinas'], ['2', 'micrófonos']], extras: ['Entrada de guitarra', 'Luces RGB ampliadas', 'Tarjeta TF y USB', 'Radio FM', 'Asa superior', '9.5 kg'] },
  { nombre: 'Wave Surge', familia: 'Classic / Pro', foto: 'FotosCuadradas200px-24-YuJXC6jy_U6UFVZyP9-JIw.png',
    frase: 'Sonido por capas que llena cualquier espacio.', specs: [['500 W', 'potencia'], ['Sub', '+ columna'], ['TWS', 'enlaza 2'], ['AC', 'a corriente']], extras: ['Subwoofer + barra con tweeters', 'Micrófono alámbrico o inalámbrico', 'Entrada de guitarra', 'Pantalla LCD', 'DSP', '26 kg'] },
  { nombre: 'Althea Pods', familia: 'Althea', foto: 'FotosCuadradas200px-52-7mr11d_hPviQzi0jbaWrjA.png',
    frase: 'El inicio de la experiencia Althea.', specs: [['5 h', 'de batería'], ['IPX4', 'salpicaduras'], ['5.4', 'Bluetooth'], ['USB-C', 'carga']], extras: ['Audífonos in-ear', 'Cancelación de ruido', 'Asistente de voz', 'Estuche de carga', '2 colores'] },
  { nombre: 'Althea Pocket', familia: 'Althea', foto: 'FotosCuadradas200px-56-7_uhrfPFVIoJu4VvbFV8TQ.png',
    frase: 'Premium y del tamaño de tu día.', specs: [['6 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Magnética', 'Enlaza 2 (TWS)', 'Micrófono', 'Bluetooth 5.4', '2 colores', '227 g'] },
  { nombre: 'Althea', familia: 'Althea', foto: 'FotosCuadradas200px-63-TmNAFJ6zPY6TyVoYe4h4Lw.png',
    frase: 'La firma del estilo Althea.', specs: [['25 W', 'potencia'], ['10 h', 'de batería'], ['IP66', 'agua y polvo'], ['USB-C', 'carga']], extras: ['Alta fidelidad', 'Conecta varias bocinas', 'Micrófono', 'Bluetooth 5.4', '2 colores', '511 g'] },
  { nombre: 'Althea Max', familia: 'Althea', foto: 'FotosCuadradas200px-64-FcygyTU2SUwCLcVO02cbrg.png',
    frase: 'Lo más alto del viaje: la insignia Hi-Fi.', specs: [['60 W', 'potencia'], ['10 h', 'de batería'], ['IPX4', 'salpicaduras'], ['USB-C', 'carga']], extras: ['Power bank integrado', 'Micrófono con eco', 'Entrada de guitarra', 'Luces RGB', 'Tarjeta TF, USB y FM', '3.6 kg'] },

];

// Fotos oficiales de heysong.mx (ángulos y colores) para la galería de cada ficha.
const GALERIAS = {
 "Aura": [
  "assets/oficial/aura-1.webp"
 ],
 "Bang": [
  "assets/oficial/bang-1.webp",
  "assets/oficial/bang-2.webp",
  "assets/oficial/bang-3.webp"
 ],
 "Bubble": [
  "assets/oficial/bubble-1.webp",
  "assets/oficial/bubble-2.webp",
  "assets/oficial/bubble-3.webp",
  "assets/oficial/bubble-4.webp"
 ],
 "Cosmo": [
  "assets/oficial/cosmo-1.webp"
 ],
 "Extreme Pro": [
  "assets/oficial/extreme-pro-1.webp"
 ],
 "Fest": [
  "assets/oficial/fest-1.webp",
  "assets/oficial/fest-2.webp",
  "assets/oficial/fest-3.webp"
 ],
 "Fest Max": [
  "assets/oficial/fest-max-1.webp",
  "assets/oficial/fest-max-2.webp"
 ],
 "Fitness": [
  "assets/oficial/fitness-1.webp",
  "assets/oficial/fitness-2.webp",
  "assets/oficial/fitness-3.webp"
 ],
 "Freesound": [
  "assets/oficial/freesound-1.webp",
  "assets/oficial/freesound-2.webp",
  "assets/oficial/freesound-3.webp"
 ],
 "Heybox": [
  "assets/oficial/heybox-1.webp",
  "assets/oficial/heybox-2.webp"
 ],
 "Heybox 310": [
  "assets/oficial/heybox-310-1.webp",
  "assets/oficial/heybox-310-2.webp",
  "assets/oficial/heybox-310-3.webp"
 ],
 "Mambo": [
  "assets/oficial/mambo-1.webp",
  "assets/oficial/mambo-2.webp",
  "assets/oficial/mambo-3.webp",
  "assets/oficial/mambo-4.webp"
 ],
 "Ritmo": [
  "assets/oficial/ritmo-1.webp",
  "assets/oficial/ritmo-2.webp",
  "assets/oficial/ritmo-3.webp",
  "assets/oficial/ritmo-4.webp"
 ],
 "Solo": [
  "assets/oficial/solo-1.webp",
  "assets/oficial/solo-2.webp",
  "assets/oficial/solo-3.webp"
 ],
 "Sonic Blast": [
  "assets/oficial/sonic-blast-1.webp",
  "assets/oficial/sonic-blast-2.webp",
  "assets/oficial/sonic-blast-3.webp"
 ],
 "Urban Pro": [
  "assets/oficial/urban-pro-1.webp"
 ],
 "Bang Pro": [
  "assets/oficial/bang-1.webp",
  "assets/oficial/bang-2.webp",
  "assets/oficial/bang-3.webp"
 ]
};
