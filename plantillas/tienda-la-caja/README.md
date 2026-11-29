# Plantilla: tienda "La Caja" ⭐ (la mejor)

Tienda premium con identidad propia. Aprobada y en vivo el 28 nov 2026 para **VTL · Ventas de Todo Leal (Misael)**:
https://agente-social-2q0l.onrender.com/tienda/vtl

![Celular](capturas/hoja-celular-1.png)
![Computadora](capturas/hoja-compu.png)

## Qué trae
- **Entrada:** una caja cerrada con cinta y el sello "CAJA CERRADA". Al tocar "ABRIR LA CAJA 🔊" la cinta se rompe con sonido, la caja se abre con luz y brasas, y salen volando los productos reales. También tiene "Abrir sin sonido" y "Saltar". Sale una vez por visita y nunca en modo dueño.
- **Portada:** logo en letrero de neón que se prende parpadeando, título con letras de fuego y la caja abierta con 3 fotos.
- **Aviso del negocio, palabra por palabra:** las reglas son etiquetas de paquete con código de barras. Al bajar por la página caen sellos rojos con golpe de sonido y vibración. Tiene un botón "📤 Mandar este aviso" que lo comparte por WhatsApp.
- **Menús:**
  - **Menú a pantalla completa:** 01–04, con fotos y las líneas de producto.
  - **Barra inferior tipo app en el celular:** Inicio · Catálogo · WhatsApp · Aviso · Pedido.
  - **Buscador instantáneo:** en computadora abre con Ctrl/⌘K.
- **Sonido con ritmo:** todo late con él, con botón en el menú para prenderlo o apagarlo.
- **Abajo de la portada:** carrusel "Échale un ojo", cuadrícula de líneas con fotos, catálogo, 3 pasos y "Ven a verla" con la dirección.
- **Pedido por WhatsApp:** respeta las reglas de mayoreo y de caja.
- **Modo dueño con PIN:** el dueño sube, edita y oculta productos desde su celular.
- **Letras:** Bricolage Grotesque + Manrope. **Colores:** negro, fuego (rojo → naranja → amarillo) y cartón.

## Para otro cliente
La página trae los datos de VTL escritos adentro. Hay que cambiar:
1. **Nombre y logo de neón:** "VTL", "Ventas de Todo Leal" y "Plaza Uruguay 17".
2. **El aviso del negocio:** busca "ATENCIÓN CLIENTES". Va palabra por palabra lo que mande el cliente.
3. **Reglas de venta:** `const CATS` (categorías, mínimos, caja y consulta).
4. **WhatsApp, dirección y el nombre de la persona** (aquí "Misael").

Los productos no se cambian aquí: salen del motor (ver `../tienda-motor`).

Archivo listo: `tienda.html`. Se pone en `agente-social/public/tienda.html`.
