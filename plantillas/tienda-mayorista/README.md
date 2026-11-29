# Plantilla: tienda «Mayorista»

Tienda para negocios que **venden por mayoreo y por caja** (distribuidoras, bodegas, importadoras). El cliente arma su pedido por cajas, la página le avisa si le falta para el mínimo de cada categoría y el pedido llega por WhatsApp ya ordenado. Los precios pueden ir ocultos: el cliente pide su lista.

Estilo propio de bodega: letras altas, etiqueta de envío con código de barras, cinta de avisos y sombras de bloque. No se parece a «La Caja».

**Versión guardada: 29 nov 2026.**

> **Ahora también vive en el motor de tiendas:** como tema del Agente Social, el dueño la edita solo desde «Editar todo» (sin tocar el `CONFIG`). Ver [tienda-motor](../tienda-motor/). Esta carpeta queda para publicarla suelta en otro hosting.

![Hoja de capturas](capturas/hoja.jpg)

## Qué ve el cliente
- **Portada** con título grande y la **etiqueta de condiciones** (venta por caja, mínimo, pedidos, entrega).
- **Botón «Pide tu lista de precios»** que abre WhatsApp con el mensaje escrito.
- **Cómo comprar** en 4 pasos.
- **Armador de pedido:**
  - pestañas por categoría y buscador por nombre o código;
  - cada producto dice cuántas piezas trae la caja;
  - botones − / + por caja; la página cuenta las piezas sola;
  - aviso del **mínimo de cada categoría** («Te falta 1 caja de Relojes») y no deja enviar hasta cumplirlo, si así se quiere;
  - resumen al lado (computadora) o barra abajo (celular);
  - el pedido se guarda en el teléfono aunque cierre la página.
- **Envío por WhatsApp:** el cliente pone su nombre, negocio, ciudad, RFC (si quiere factura) y entrega, y ve **cómo llegará el mensaje** antes de mandarlo. El mensaje va separado por categoría, con cajas, piezas y códigos.
- **Hazte distribuidor:** formulario (nombre, teléfono, negocio, giro, ciudad, compra al mes, si tiene local) que llega por WhatsApp. No necesita servidor.
- **Ubicación:** mapa, horario de la semana con el día de hoy marcado, «Abierto ahora / Cerrado ahora», «Cómo llegar», «Llamar» y «Avisar que voy».
- **Preguntas frecuentes** (se abre una a la vez).
- **Modo claro y oscuro,** se instala como app y abre sin internet.

## Tecnología nueva
Animaciones que siguen el dedo al bajar (barra de avance, filas que entran, etiqueta que se inclina), transición al cambiar de categoría (View Transitions), filas que se acomodan solas según su ancho (container queries), ayuda «¿Qué es una caja?» con `popover`, preguntas con `<details name>`, ventana nativa `<dialog>`, `:has()`, app instalable (manifest + service worker) y respeto a «reducir movimiento».

## Cómo adaptarla a un cliente
Todo se cambia en el bloque **`CONFIG`** al principio del `<script>` de `index.html`:
1. **Negocio:** `negocio`, `logoTexto` o `logoImagen`, `titulo` (lo que va entre `*asteriscos*` sale resaltado) y `subtitulo`.
2. **Colores:** `colores.principal` y `colores.resaltado`.
3. **WhatsApp** con 52, y `correo`.
4. **Precios:** `mostrarPrecios: false` los oculta (el cliente pide su lista). Con `true` se ven los que tengan `precioPieza`. **Nunca inventes precios.**
5. **Mínimos:** `minimoCajas` en cada categoría, y `exigirMinimos` (`true` = no deja enviar sin cumplirlos).
6. **Productos:** `codigo`, `nombre`, `categoria`, `piezasPorCaja` y `foto`.
7. **Textos:** `avisos`, `condiciones` (solo datos confirmados), `pasos`, `distribuidores` (giros y volúmenes) y `preguntas`.
8. **Ubicación:** dirección, teléfono y horario de cada día (sin horas = cerrado). Si no hay dirección, la sección se quita sola.

Opcional fuera del CONFIG: las líneas «CAMBIA AQUÍ» en `<head>`, el nombre en `manifest.webmanifest` y los íconos.

## Qué pedirle al cliente
- Nombre, logo y WhatsApp (con 52).
- Categorías con su **mínimo de cajas**.
- Productos con código, nombre, foto y **piezas por caja**.
- Si quiere mostrar precios o mandarlos en lista.
- Dirección y horario de la bodega.
- Condiciones reales (entrega, formas de pago) con sus palabras.

## Cómo publicarla gratis
Igual que las otras: sube juntos `index.html`, `manifest.webmanifest`, `sw.js` y los íconos a **Cloudflare Pages**, **Netlify Drop** o **GitHub Pages** (dan https). También se puede meter en el Agente Social pidiéndolo en su chat.

El mapa de Google se ve al publicarla. En las capturas sale un dibujo de mapa porque el equipo de pruebas no tiene acceso a Google Maps.

## Precio (sugerencia)
En el mismo rango que una tienda como la de VTL: unos pocos miles de pesos.

## Archivos
- `index.html`: la tienda completa.
- `manifest.webmanifest`, `sw.js`, `icono.*`: app instalable y sin internet.
- `capturas/`: `hoja.jpg`, `celular.jpg`, `computadora.jpg` y `computadora-2.jpg` (armador en modo oscuro).
