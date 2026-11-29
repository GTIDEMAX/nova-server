#!/usr/bin/env python3
"""Arma plantillas/catalogo.html: la galería visual de todas las plantillas.

Uso: python3 plantillas/hacer_catalogo.py
Toma una captura de cada plantilla, la achica con ffmpeg y la mete dentro del
HTML, así el catálogo se abre solo en cualquier celular o computadora.
Para agregar una plantilla nueva: añade su ficha en PLANTILLAS y vuelve a correrlo.
"""
import base64, html, os, subprocess, tempfile

AQUI = os.path.dirname(os.path.abspath(__file__))

PLANTILLAS = [
    dict(
        carpeta="tienda-la-caja", nombre="Tienda «La Caja»", tipo="Tienda en línea",
        estrella=True, estado="En vivo · VTL (Misael)",
        foto="capturas/1-entrada-y-rolas.jpg",
        estilo="Premium con identidad propia: caja que se abre y saca los productos, logo en letrero de neón, sellos que caen, fuego y casete de música.",
        ideal="Negocios de mayoreo o de caja cerrada que quieren impresionar a sus clientes.",
        trae=["Entrada «Abrir la caja» con música opcional", "🎨 Personalizar: 5 menús, 4 colores, textos, portada y secciones",
              "8 rolas libres + el dueño sube sus canciones", "Aviso del negocio palabra por palabra",
              "Pedido por WhatsApp con reglas de venta", "El dueño sube productos con su PIN", "Guía para el dueño lista para WhatsApp"],
        pedir="Usa la plantilla tienda-la-caja para <cliente>",
    ),
    dict(
        carpeta="tienda-vitrina-tech", nombre="Tienda «Vitrina Tech»", tipo="Tienda en línea",
        estado="Editable desde «Editar todo» · demo con datos de G-TiDE",
        foto="capturas/computadora.jpg",
        estilo="Producto estrella en un plato que gira, letras de puntitos tipo pantalla, modo claro y oscuro. Rápida y moderna, al nivel de celmaxxgtide.com pero mejor.",
        ideal="Negocios de electrónica, relojes, audio y accesorios (como G-TiDE).",
        trae=["Buscador al instante y filtros (Nuevos, Destacados, Más vendidos, Ofertas)", "Comparar 2 o 3 productos",
              "Página de producto con transición y liga para compartir", "Carrito guardado que manda el pedido por WhatsApp",
              "Botón de Mercado Libre y sección de Mayoreo", "Sucursales con «Abierto ahora»", "Se instala como app y abre sin internet"],
        pedir="Usa la plantilla tienda-vitrina-tech para <cliente>",
    ),
    dict(
        carpeta="tienda-mayorista", nombre="Tienda «Mayorista»", tipo="Tienda en línea",
        estado="Editable desde «Editar todo»",
        foto="capturas/computadora.jpg",
        estilo="Estilo bodega: letras altas, etiqueta de envío con código de barras, cinta de avisos y sombras de bloque.",
        ideal="Distribuidoras y bodegas que venden por caja y con mínimos.",
        trae=["Precios ocultos: «Pide tu lista de precios»", "Pedido por cajas con mínimo por categoría",
              "Mensaje de WhatsApp ordenado por categoría", "Formulario «Hazte distribuidor»",
              "Mapa, horario y «Abierto ahora»", "Se instala como app"],
        pedir="Usa la plantilla tienda-mayorista para <cliente>",
    ),
    dict(
        carpeta="landing-producto-estrella", nombre="Página «Producto estrella»", tipo="Página web",
        estado="Editable desde «Editar todo»",
        foto="capturas/computadora.jpg",
        estilo="Oscura de cine con brillo de color; el reloj muestra la hora real y su pantalla cambia al bajar. Al escoger color, toda la página cambia de tono.",
        ideal="Lanzamiento de un solo producto (reloj, audífonos, bocina).",
        trae=["Historia que se cuenta al bajar", "Selector de colores con cantidad", "Cuenta regresiva opcional",
              "Especificaciones, galería y comparación", "Opiniones vacías y rotuladas (nunca inventadas)", "Pedido por WhatsApp o Mercado Libre"],
        pedir="Usa la plantilla landing-producto-estrella para <producto>",
    ),
    dict(
        carpeta="tienda-motor", nombre="Motor «Editar todo»", tipo="Panel del dueño",
        estado="Para Vitrina Tech, Mayorista y Producto estrella",
        foto="capturas/panel-computadora.jpg",
        estilo="Como WordPress pero gratis y rápido: el dueño cambia todo desde el celular con su PIN, ve la vista previa y publica.",
        ideal="Cualquier cliente que quiera editar su tienda solo, sin pedirnos cada cambio.",
        trae=["Negocio, logo, WhatsApp, sucursales con horario y redes", "Diseño: plantilla, colores con revisión de contraste, letra, modo y secciones",
              "Productos con precio, oferta, variantes, existencia, datos técnicos y varias fotos", "Precios visibles u ocultos con un interruptor",
              "Preguntas frecuentes y políticas", "Apps: Mercado Libre, WhatsApp flotante, Meta Pixel, GA4, TikTok, pago con liga (Mercado Pago o Stripe)",
              "Vista previa, Publicar y Deshacer"],
        pedir="Crea la tienda <liga> con la plantilla <vitrina-tech|mayorista|producto-estrella>",
    ),
    dict(
        carpeta="tienda-noche-sonido", nombre="Tienda «Noche con sonido»", tipo="Tienda en línea",
        estado="Alternativa lista",
        foto="capturas/hoja-celular-1.png",
        estilo="Oscura con estrellas, eclipse naranja y entrada «Entrar con sonido»; todo late con el ritmo.",
        ideal="Quien quiere algo al nivel de heysong, con mucho brillo y sonido.",
        trae=["Entrada con sonido y ritmo", "Producto flotando frente al eclipse", "Aviso con tarjetas que filtran productos",
              "Pedido por WhatsApp", "Modo dueño con PIN"],
        pedir="Usa la plantilla tienda-noche-sonido para <cliente>",
    ),
    dict(
        carpeta="tienda-clara-app", nombre="Tienda «Clara tipo app»", tipo="Tienda en línea",
        estado="Alternativa lista",
        foto="capturas/vivo-celular.png",
        estilo="Fondo claro, limpia y rápida, como una app de compras. Sin efectos ni sonido.",
        ideal="Quien quiere algo sencillo, que cargue rapidísimo.",
        trae=["Categorías tipo historias", "Cuadrícula de fotos con botón +", "Pedido por WhatsApp", "Modo dueño con PIN"],
        pedir="Usa la plantilla tienda-clara-app para <cliente>",
    ),
    dict(
        carpeta="heysong-web", nombre="Página de producto «heysong»", tipo="Página web",
        estado="Copia de heysongmexico.com",
        foto="capturas/computadora.png",
        estilo="Negro con resplandor naranja, letras gruesas, producto estrella brillando y entrada con sonido.",
        ideal="Marcas con 1 o 2 productos estrella (bocinas, gadgets) que quieren lucirlos.",
        trae=["Entrada con sonido", "Selector de productos estrella", "Comparativa", "Catálogo", "Pedido por WhatsApp y Mercado Libre"],
        pedir="Usa la plantilla heysong-web para <marca>",
    ),
    dict(
        carpeta="video-marca", nombre="Video comercial de marca", tipo="Video",
        estado="Usada en heysong AURA, G-TiDE y VOLTUM",
        foto="muestras/hoja_tt.jpg",
        estilo="Escenas reales, logo 3D, tipografía grande, tarjetas de vidrio y cierre con QR de WhatsApp.",
        ideal="Campañas para TikTok, Reels, Facebook, Shorts y Estado de WhatsApp.",
        trae=["5 formatos del mismo video", "Voz y música", "QR de WhatsApp verificado", "Solo datos confirmados de la marca"],
        pedir="Usa la plantilla video-marca para <marca>",
    ),
]

def miniatura(ruta):
    with tempfile.TemporaryDirectory() as t:
        out = os.path.join(t, "m.jpg")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", ruta,
                        "-vf", "scale='min(1000,iw)':-2", "-q:v", "6", out], check=True)
        return base64.b64encode(open(out, "rb").read()).decode()

def ficha(p):
    e = html.escape
    img = miniatura(os.path.join(AQUI, p["carpeta"], p["foto"]))
    trae = "".join(f"<li>{e(x)}</li>" for x in p["trae"])
    return f"""
<article class="card{' star' if p.get('estrella') else ''}">
  <div class="shot"><img src="data:image/jpeg;base64,{img}" alt="Captura de {e(p['nombre'])}" loading="lazy"></div>
  <div class="body">
    <div class="meta"><span class="tipo">{e(p['tipo'])}</span><span class="estado">{e(p['estado'])}</span></div>
    <h2>{'⭐ ' if p.get('estrella') else ''}{e(p['nombre'])}</h2>
    <p class="estilo">{e(p['estilo'])}</p>
    <p class="ideal"><b>Ideal para:</b> {e(p['ideal'])}</p>
    <ul>{trae}</ul>
    <div class="pedir"><span>Para pedirla di:</span><code>{e(p['pedir'])}</code></div>
    <p class="carpeta">Carpeta: plantillas/{e(p['carpeta'])}</p>
  </div>
</article>"""

PAGINA = """<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>Catálogo de plantillas</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet">
<style>
:root{--bg:#0b0907;--card:#16120e;--line:#2a221a;--ink:#f6efe6;--mute:#b5a898;--fire1:#ff3d1f;--fire2:#ff8a00;--fire3:#ffd23f}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:radial-gradient(1200px 600px at 50% -200px,#3a1a06 0%,var(--bg) 60%) var(--bg);color:var(--ink);font:16px/1.55 Manrope,system-ui,sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:40px 16px 80px}
header{text-align:center;margin-bottom:36px}
.kick{letter-spacing:.3em;font-size:12px;color:var(--mute);text-transform:uppercase}
h1{font:800 clamp(38px,8vw,76px)/1 'Bricolage Grotesque',sans-serif;margin:.25em 0 .2em;letter-spacing:-.02em}
h1 em{font-style:normal;background:linear-gradient(90deg,var(--fire1),var(--fire2),var(--fire3));-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{color:var(--mute);max-width:640px;margin:0 auto}
.grid{display:grid;gap:22px;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))}
.card{background:var(--card);border:1px solid var(--line);border-radius:22px;overflow:hidden;display:flex;flex-direction:column}
.card.star{border-color:#ff8a0066;box-shadow:0 0 0 1px #ff8a0033,0 20px 60px -20px #ff5a0055}
.shot{aspect-ratio:16/10;overflow:hidden;background:#000}
.shot img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}
.body{padding:20px 20px 22px;display:flex;flex-direction:column;gap:10px;flex:1}
.meta{display:flex;gap:8px;flex-wrap:wrap}
.meta span{font-size:12px;font-weight:700;padding:4px 10px;border-radius:99px;border:1px solid var(--line)}
.tipo{color:var(--fire3)}.estado{color:var(--mute)}
h2{font:800 26px/1.1 'Bricolage Grotesque',sans-serif;margin:4px 0 0}
p{margin:0}.estilo{color:var(--ink)}.ideal{color:var(--mute);font-size:15px}
ul{margin:2px 0 0;padding-left:18px;color:var(--mute);font-size:14px}li{margin:2px 0}
.pedir{margin-top:auto;background:#0e0b08;border:1px dashed #ff8a0055;border-radius:14px;padding:12px}
.pedir span{display:block;font-size:12px;color:var(--mute);margin-bottom:4px}
code{font:600 14px/1.4 ui-monospace,Menlo,monospace;color:var(--fire3);word-break:break-word}
.carpeta{font-size:12px;color:#7d7266}
section.como{margin-top:48px;display:grid;gap:22px;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
.box{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:22px}
.box h3{font:800 22px/1.15 'Bricolage Grotesque',sans-serif;margin:0 0 10px}
.box ol,.box ul{color:var(--mute);padding-left:20px;margin:0}.box li{margin:6px 0}
footer{margin-top:40px;text-align:center;color:#7d7266;font-size:13px}
</style></head><body><div class="wrap">
<header>
  <div class="kick">Lo que ya sabemos hacer</div>
  <h1>Catálogo de <em>plantillas</em></h1>
  <p class="lead">Páginas, tiendas y videos que ya salieron bien. Escoge una, dila en el chat y se arma para tu cliente o tu marca. Las tiendas corren gratis dentro de tu Agente Social.</p>
</header>
<main class="grid">__FICHAS__</main>
<section class="como">
  <div class="box"><h3>Cómo pedir una página nueva</h3><ol>
    <li>Escoge la plantilla de arriba.</li>
    <li>Escribe en el chat: <code>Usa la plantilla tienda-la-caja para &lt;cliente&gt;</code></li>
    <li>Recibes capturas para aprobar. No se sube nada sin tu «súbela».</li></ol></div>
  <div class="box"><h3>Qué tener a la mano</h3><ul>
    <li>Nombre del negocio y logo</li><li>WhatsApp (con 52) y dirección</li>
    <li>Fotos de sus productos</li><li>Su texto exacto (aviso, reglas de venta)</li>
    <li>Nada de precios ni datos inventados: solo lo que el cliente confirme</li></ul></div>
  <div class="box"><h3>Agregar una plantilla nueva</h3><ul>
    <li>Cuando algo salga bien, di: <code>guárdala como plantilla</code></li>
    <li>Se guarda en su carpeta con archivos, capturas y guía, y se agrega a este catálogo.</li></ul></div>
</section>
<footer>Carpeta: plantillas/ · Para actualizar este catálogo: python3 plantillas/hacer_catalogo.py</footer>
</div></body></html>"""

if __name__ == "__main__":
    out = os.path.join(AQUI, "catalogo.html")
    open(out, "w", encoding="utf-8").write(PAGINA.replace("__FICHAS__", "".join(ficha(p) for p in PLANTILLAS)))
    print(out, os.path.getsize(out) // 1024, "KB")
