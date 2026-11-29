# Motor de tiendas (lo que hace funcionar cualquier tienda)

Todas las tiendas corren gratis dentro del Agente Social (Render), en `/tienda/<liga>`. Cada tienda escoge su **plantilla** y su dueño la maneja desde el celular con su PIN.

En vivo (primer cliente, con La Caja): https://agente-social-2q0l.onrender.com/tienda/vtl

![Panel «Editar todo» en el celular](capturas/panel-celular.jpg)

## Las plantillas que ya trae el motor
| Plantilla | Cómo se edita | Para quién |
|---|---|---|
| `la-caja` ⭐ (la de VTL) | Su propio «🎨 Personalizar» (menú, colores, textos, música…) | Tiendas de caja cerrada que quieren impresionar |
| `vitrina-tech` | **Editar todo** | Electrónica y accesorios (tipo G-TiDE) |
| `mayorista` | **Editar todo** | Bodegas y distribuidoras: pedido por cajas con mínimos |
| `producto-estrella` | **Editar todo** | Lanzamiento de un solo producto |

Una tienda sin plantilla es `la-caja`: VTL sigue exactamente igual.

## «Editar todo»: el dueño cambia todo solo (como WordPress, pero gratis y rápido)
Entra en `/tienda/<liga>/admin` con su PIN (el mismo PIN y el mismo bloqueo por intentos de siempre).

- **Negocio:** nombre, logo (sube imagen), letras del logo, WhatsApp (con 52 automático), correo, varias sucursales con horario («Abierto ahora» sale solo), redes, franja de promoción y cinta de avisos.
- **Precios:** un interruptor «Mostrar precios». Apagado = «Consultar precio» (los precios se guardan pero nunca salen al público).
- **Diseño:** plantilla, 7 paletas o «La mía» (con revisión de contraste: no deja publicar un color que no se ve), letra moderna / elegante / redonda, modo claro / oscuro / automático, secciones (prender, apagar y ordenar), portada y banners.
- **Textos:** los de cada plantilla (datos de confianza, mayoreo, condiciones, pasos, distribuidores, historia del producto, comparación, opiniones reales, cierre).
- **Productos** (se guardan al momento): varias fotos, nombre, categoría propia, código (SKU), descripción, precio y precio antes (sale la etiqueta −%), variantes con color, existencia opcional (solo sale «Agotado» en 0, nunca el número), etiquetas (nuevo, destacado, más vendido), datos técnicos, piezas por caja y mínimo, liga de pago y liga de Mercado Libre, ocultar y borrar. Categorías con ícono y mínimo de cajas.
- **Páginas:** preguntas frecuentes y políticas (envíos, cambios, privacidad) con sus palabras.
- **Apps** (todo apagado hasta que él lo prende): Mercado Libre, botón de WhatsApp flotante, Meta Pixel, Google Analytics 4, TikTok Pixel, y pagos con liga de **Mercado Pago** o **Stripe** («Pagar ahora» junto a WhatsApp). Solo se pegan IDs públicos y ligas: nunca claves secretas.
- **Vista previa en vivo** del borrador, **Publicar** y **Deshacer** (regresa a lo que estaba). Si se le cierra el celular, el borrador se recupera.
- **Números:** visitas, mensajes a WhatsApp, productos más vistos (sin datos personales).

![Panel en computadora](capturas/panel-computadora.jpg)

Cada tienda nueva también trae: liga propia por producto con vista previa para WhatsApp/Facebook (`/tienda/<liga>/p/<id>`), app instalable (su nombre y su ícono), dominio propio y estadísticas.

## Cómo dar de alta un cliente nuevo
1. Desde el panel del Agente Social (con contraseña), crear la tienda: `POST /api/tiendas` con `{ "slug": "mi-cliente", "nombre": "Mi Cliente", "tema": "mayorista", "whatsapp": "5512345678" }`. (Por ahora no hay botón en el panel para esto: se pide en el chat.)
2. El PIN sale en el panel → Más → Tiendas. Se le manda al dueño junto con su liga `/tienda/mi-cliente/admin`.
3. El dueño crea sus categorías, sube productos y publica. Listo.

Para cambiar la plantilla de una tienda: desde «Editar todo» → Diseño (entre las 3 nuevas), o desde el panel con `PATCH /api/tiendas/<liga>` y `{ "tema": "…" }` (volver a La Caja solo si todos sus productos usan las categorías fijas de VTL).

## Seguridad
- Cada dato se revisa con listas blancas (largo, formato, ligas solo https y del sitio correcto: Mercado Pago, Stripe, Mercado Libre, redes, Google Maps).
- El dueño nunca pega HTML ni código: los pixeles se arman en el servidor con un ID ya revisado.
- Las páginas nuevas llevan política de seguridad (CSP) con nonce: solo corren los scripts del servidor y los de las apps encendidas.
- Imágenes: solo JPG/PNG/WEBP de verdad (se revisan los primeros bytes), máximo 6 MB, 20 subidas cada 10 minutos.

## Dónde vive el código
- `agente-social/tienda.js`: rutas, PIN, fotos, páginas y API.
- `agente-social/tiendas/sitio.js`: las reglas de «Editar todo» (qué se puede guardar y qué ve el público).
- `agente-social/tiendas/temas/`: las plantillas (`vitrina-tech.html`, `mayorista.html`, `producto-estrella.html`), el panel (`admin.html`), lo común (`comun.js`) y la app sin internet (`sw.js`).
- `agente-social/public/tienda.html`: La Caja (VTL).
- Los diseños originales con su `CONFIG` siguen en `plantillas/tienda-vitrina-tech`, `tienda-mayorista` y `landing-producto-estrella` (para publicarlos sueltos en otro hosting).

## Lo que sigue (fase B)
Cobro con carrito completo (Mercado Pago Checkout Pro y Stripe Checkout) con las claves de cada tienda guardadas de forma segura en el servidor, pedidos marcados como pagados por aviso automático (webhook) y lista de pedidos en el panel.

Reglas: sin precios, existencias, opiniones ni datos inventados. Todo sale de lo que el cliente confirmó.
