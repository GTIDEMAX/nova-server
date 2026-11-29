# Plantilla: tienda «Vitrina Tech»

Tienda en línea para negocios de **electrónica, gadgets y accesorios** (relojes inteligentes, audífonos, bocinas, power banks, cargadores). Es del mismo tipo que celmaxxgtide.com, pero más moderna y mucho más rápida: el cliente busca, compara y manda su pedido por WhatsApp en dos toques.

**Versión guardada: 29 nov 2026.**

> **Ahora también vive en el motor de tiendas:** como tema del Agente Social, el dueño la edita solo desde «Editar todo» (sin tocar el `CONFIG`). Ver [tienda-motor](../tienda-motor/). Esta carpeta queda para publicarla suelta en otro hosting.

![Hoja de capturas](capturas/hoja.jpg)

**Ejemplo con datos de G-TiDE** (fotos cargadas desde celmaxxgtide.com, solo para enseñarla):

![Demo G-TiDE](capturas/demo-gtide-hoja.jpg)

## Qué ve el cliente
- **Portada con producto estrella** en un plato que gira, con 3 datos del producto alrededor y el globo de descuento.
- **Cinta de avisos** arriba (por ejemplo «Envíos a todo México»).
- **Categorías** en tarjetas que se deslizan con el dedo.
- **Buscador al instante:** encuentra mientras escribes, con o sin acentos.
- **Filtros de un toque:** Nuevos, Destacados, Más vendidos y Ofertas. Solo salen los que tienen productos.
- **Tarjetas con descuento** (−21 %), precio tachado, botón **+** y «Vista rápida».
- **Página de cada producto** con fotos, colores, cantidad, datos técnicos y productos parecidos. La foto «vuela» de la tarjeta a la página.
- **Comparar 2 o 3 productos** lado a lado (ideal para relojes que se parecen).
- **Carrito que no se borra:** se guarda en el teléfono. Al final manda el pedido por WhatsApp ya escrito, con productos, colores, cantidades, total, nombre y forma de entrega.
- **Botón de Mercado Libre** (si el negocio tiene tienda ahí).
- **Sección de Mayoreo** con formulario que llega por WhatsApp (nombre, negocio, ciudad, cantidad y productos).
- **Sucursales** con «Cómo llegar», «Llamar» y aviso de «Abierto ahora».
- **Compartir producto:** cada producto tiene su propia liga (por ejemplo `…/#producto/r8-pro`).
- **Modo claro y oscuro,** y barra de abajo tipo app en el celular.
- **Se instala como app** y el catálogo abre aunque falle el internet.

## Tecnología nueva (de verdad)
Transiciones entre catálogo y producto (View Transitions), animaciones que siguen el dedo al bajar (scroll-driven), tarjetas que se acomodan solas según su tamaño (container queries), `:has()`, ventanas nativas `<dialog>` con `@starting-style`, app instalable (manifest + service worker), fotos que cargan al verse con efecto difuminado, y respeta «reducir movimiento» del teléfono. Es un solo archivo, sin programas extra: carga en menos de 1 segundo.

## Cómo adaptarla a un cliente
Todo se cambia en el bloque **`CONFIG`**, al principio del `<script>` de `index.html`:
1. **Negocio:** `negocio`, `logoTexto` o `logoImagen`, `titulo` (lo que va entre `*asteriscos*` sale de color), `subtitulo`, `lema`.
2. **Colores:** `colores.principal` y `colores.acento`.
3. **Contacto:** `whatsapp` (con 52, sin espacios), `mercadoLibre`, `redes`, `correo`.
4. **Avisos y confianza:** `avisos`, `datosPortada`, `confianza`. Solo frases que el cliente confirme.
5. **Mayoreo y sucursales:** `mayoreo` (o `activo: false` para quitarla) y `sucursales` (horario opcional).
6. **Categorías y productos:** cada producto lleva `nombre`, `categoria`, `foto`, `colores`, `specs` y `etiquetas` (`nuevo`, `destacado`, `masVendido`, solo si es cierto). `precio` y `precioAntes` **solo si el cliente los confirma**; si no, sale «Consultar precio».
7. **Producto de portada:** `destacado` con el id del producto.

Fuera del CONFIG solo hay 3 cosas opcionales: las líneas marcadas «CAMBIA AQUÍ» en `<head>` (vista previa al compartir), el nombre en `manifest.webmanifest` y los íconos `icono-192.png` / `icono-512.png` (el logo del cliente).

## Qué pedirle al cliente
- Nombre del negocio y logo.
- WhatsApp (con 52) y, si tiene, liga de Mercado Libre y redes.
- Lista de productos con foto, nombre, categoría, colores y datos técnicos.
- Precios **solo si quiere mostrarlos** (si no, «Consultar precio»).
- Sucursales: dirección, teléfono y horario.
- Las frases exactas de sus avisos (envíos, garantía, factura).

## Cómo publicarla gratis
Son 6 archivos: `index.html`, `manifest.webmanifest`, `sw.js`, `icono.svg`, `icono-192.png`, `icono-512.png`. Súbelos juntos a cualquiera de estos:
- **Cloudflare Pages** o **Netlify Drop:** arrastras la carpeta y te da una liga con candado (https).
- **GitHub Pages:** se sube la carpeta a un repositorio y se activa «Pages».
- **Dentro del Agente Social:** se puede agregar como página nueva, pidiéndolo en el chat del Agente Social (eso sí cambia archivos del Agente).

Para que se instale como app y abra sin internet necesita https (los 3 lo dan).

## Precio (sugerencia)
Al mismo nivel que una tienda como la de VTL: unos pocos miles de pesos, más si el cliente pide subir muchos productos o fotos.

## Archivos
- `index.html`: la tienda completa.
- `manifest.webmanifest`, `sw.js`, `icono.*`: para instalarla como app y abrirla sin internet.
- `capturas/`: `hoja.jpg` (todo junto), `celular.jpg`, `computadora.jpg`, `computadora-2.jpg` (modo oscuro y comparar) y las mismas con datos de G-TiDE (`demo-gtide-*.jpg`).

La demo de G-TiDE no se guarda en este repositorio (es público). Solo se usaron datos y precios que se ven en celmaxxgtide.com, y las fotos se cargan desde su sitio.
