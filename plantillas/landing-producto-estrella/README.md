# Plantilla: página «Producto estrella»

Página de **lanzamiento de un solo producto** (por ejemplo, un reloj inteligente nuevo). Se cuenta como historia: al bajar, el reloj se queda en pantalla y **su pantalla cambia** con cada beneficio. El cliente escoge color y cantidad y lo pide por WhatsApp o Mercado Libre.

Estilo propio de cine: fondo oscuro con brillo de color, letras grandes con cursiva elegante y un reloj dibujado que **muestra la hora real**. Al escoger color, toda la página cambia a ese tono.

**Versión guardada: 29 nov 2026.**

> **Ahora también vive en el motor de tiendas:** como tema del Agente Social, el dueño la edita solo desde «Editar todo» (sin tocar el `CONFIG`). Ver [tienda-motor](../tienda-motor/). Esta carpeta queda para publicarla suelta en otro hosting.

![Hoja de capturas](capturas/hoja.jpg)

## Qué ve el cliente
- **Portada** con el producto flotando, título con brillo, botón de WhatsApp, Mercado Libre (opcional), «Compartir» y precio (o «Pregunta por el precio»).
- **Cuenta regresiva** opcional para el día del estreno.
- **Historia al bajar:** 4 capítulos; la pantalla del reloj cambia (hora, ritmo, mensajes, actividad, batería).
- **Colores:** muestras redondas; al tocar una, el reloj gira y cambia de color, y el mensaje de WhatsApp ya dice el color y la cantidad.
- **Especificaciones** en tarjetas.
- **Galería** que se desliza con el dedo. Sin fotos, salen recuadros que dicen «Aquí va una foto real del producto».
- **Comparación** contra otro modelo.
- **Opiniones:** **vacía y bien rotulada** («Aún no hay opiniones publicadas») con un botón para que los clientes reales dejen la suya por WhatsApp. Nunca se inventan opiniones.
- **Preguntas frecuentes** (una abierta a la vez) y cierre grande «Hazlo tuyo».
- **Barra de compra** que aparece al bajar, con el color elegido.
- **Modo claro y oscuro,** se instala como app y abre sin internet.

## Tecnología nueva
Historia con animaciones que siguen el dedo (scroll-driven, con respaldo para navegadores viejos), cambio de color con View Transitions, `:has()` en las muestras, brillo giratorio con `@property`, tarjetas que se acomodan solas (container queries), preguntas con `<details name>`, reloj en SVG con la hora real, botón Compartir del teléfono, app instalable y respeto a «reducir movimiento».

## Cómo adaptarla a un producto
Todo se cambia en el bloque **`CONFIG`** al principio del `<script>` de `index.html`:
1. **Producto:** `negocio`, `producto`, `etiqueta`, `titulo` (lo que va entre `*asteriscos*` brilla), `subtitulo`.
2. **Precio:** `precio` y `precioAntes` **solo si el cliente los confirma**; si no, `null`.
3. **Contacto:** `whatsapp` (con 52), `mercadoLibre`, `redes`.
4. **Estreno:** `lanzamiento` con fecha y hora (por ejemplo `"2026-12-15T19:00"`), o vacío.
5. **Colores:** nombre y color de cada variante. Cada color puede llevar su `foto`.
6. **Si no es un reloj:** pon `fotoProducto` (foto PNG sin fondo) y sale esa foto en lugar del reloj dibujado.
7. **Textos:** `historia` (4 beneficios), `specs`, `comparacion`, `preguntas`, `final`.
8. **Galería:** ligas de fotos reales.
9. **Opiniones:** solo reales, con el nombre que el cliente autorice.

Opcional fuera del CONFIG: las líneas «CAMBIA AQUÍ» en `<head>`, el nombre en `manifest.webmanifest` y los íconos.

## Qué pedirle al cliente
- Nombre del producto y del negocio, WhatsApp (con 52) y liga de Mercado Libre.
- 4 beneficios con sus palabras y las especificaciones reales.
- Colores disponibles (y foto de cada uno, si tiene).
- Fotos reales para la galería.
- Precio, solo si lo quiere mostrar.
- Fecha de estreno, si habrá cuenta regresiva.

## Cómo publicarla gratis
Sube juntos `index.html`, `manifest.webmanifest`, `sw.js` y los íconos a **Cloudflare Pages**, **Netlify Drop** o **GitHub Pages** (dan https). También se puede meter en el Agente Social pidiéndolo en su chat.

## Precio (sugerencia)
Es una sola página: puede cobrarse menos que una tienda completa, o como extra para el lanzamiento de un producto.

## Archivos
- `index.html`: la página completa.
- `manifest.webmanifest`, `sw.js`, `icono.*`: app instalable y sin internet.
- `capturas/`: `hoja.jpg`, `celular.jpg`, `computadora.jpg` y `computadora-2.jpg` (historia en modo claro).
