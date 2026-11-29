# Plantilla: tienda "La Caja" ⭐ (la mejor)

Tienda premium con identidad propia, en vivo para **VTL · Ventas de Todo Leal (Misael)**:
https://agente-social-2q0l.onrender.com/tienda/vtl

**Versión guardada: 29 nov 2026.** Incluye Personalizar, música y canciones propias del dueño.

![Entrada y rolas](capturas/1-entrada-y-rolas.jpg)
![Aviso y catálogo](capturas/2-aviso-y-catalogo.jpg)
![Personalizar](capturas/4-personalizar.jpg)

## Qué ve el cliente
- **Entrada:** una caja cerrada con cinta y el sello "CAJA CERRADA". Al tocar "ABRIR LA CAJA 🔊" la cinta se rompe, la caja se abre con luz y brasas, y salen volando los productos reales. También tiene "Abrir sin sonido" y "Saltar". Sale una vez por visita.
- **Portada:** el logo en letrero de neón, un título con letras de fuego y la caja abierta con 3 fotos.
- **Aviso del negocio, palabra por palabra:** etiquetas de paquete con sellos que caen, más "📤 Mandar este aviso" para compartirlo por WhatsApp.
- **Música:**
  - Un casete de neón arriba: con un toque se prende o se calla, y en ▾ se escoge la rola.
  - Nunca suena sola, suena bajito, recuerda si el cliente la calló y solo se descarga cuando la piden.
- **Abajo:** carrusel de fotos, líneas con fotos, catálogo con buscador, 3 pasos y "Ven a verla".
- **Pedido por WhatsApp:** respeta las reglas de mayoreo y de caja.

## Qué puede hacer el dueño (con su PIN)
- **Productos:** subir, editar, ocultar o borrar productos desde su celular.
- **🎨 Personalizar,** con vista previa en vivo, "Deshacer" y "Volver a como estaba":
  - **Menú:** pantalla completa, barra de app, lateral, "CATÁLOGO" desplegable o flotante.
  - **Colores:** Fuego, Neón azul, Oro o Lima.
  - **Entrada:** caja que se abre, "Prende la rola" o directo a la tienda.
  - **Textos:** título, subtítulo, franja de promoción y su aviso.
  - **Portada:** escoge sus 3 fotos.
  - **Secciones:** las prende, las apaga o las ordena.
  - **Música:** escoge entre las rolas o sube hasta 10 canciones MP3 suyas. Se emparejan de volumen y sale un aviso de derechos de autor.
- **Guía para el dueño:** en `guia-dueno/` hay una guía con capturas para mandarle por WhatsApp.

## Para otro cliente
La página trae los datos de VTL escritos adentro. Hay que cambiar:
1. **Nombre y logo de neón:** "VTL", "Ventas de Todo Leal" y "Plaza Uruguay 17".
2. **El aviso del negocio:** busca "ATENCIÓN CLIENTES". Va palabra por palabra lo que mande el cliente.
3. **Reglas de venta:** `const CATS` (categorías, mínimos, caja y consulta).
4. **WhatsApp, dirección y el nombre de la persona** (aquí "Misael").

Los productos, el PIN, el diseño elegido y las canciones del dueño no se cambian aquí: los maneja el motor (ver `../tienda-motor`).

## Archivos
- **`tienda.html`:** la página, que se pone en `agente-social/public/tienda.html`. Necesita el motor de la misma fecha (`agente-social/tienda.js`), porque ahí viven Personalizar, la música y las canciones del dueño.
- **Música incluida:** `agente-social/tiendas/musica/`: 8 rolas CC0, más `musica.json` y `CREDITOS.md`.
- **`capturas/`:** cómo se ve:
  1. entrada y rolas
  2. aviso y catálogo
  3. computadora
  4. Personalizar
  5. los 5 menús
  6. los 4 colores
  7. subir canciones

Algunos textos de las capturas de Personalizar ("AVISO NUEVO DE PRUEBA", "Rola de Prueba") son de prueba y no salen en la tienda real.
