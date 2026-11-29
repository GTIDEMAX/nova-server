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
- **Apps** (todo apagado hasta que él lo prende): Mercado Libre, botón de WhatsApp flotante, Meta Pixel, Google Analytics 4, TikTok Pixel, pagos con liga de **Mercado Pago** o **Stripe** («Pagar ahora» por producto) y **Cobro con tarjeta** (todo el carrito; ver abajo).
- **Pedidos:** los pedidos pagados con tarjeta, del más nuevo al más viejo, con su estado (sin pagar, en revisión, pagado, enviado, entregado, cancelado), filtro, detalle (productos, total, cliente, entrega, forma de pago y folio del pago), botón de WhatsApp al cliente y un contador de pagados nuevos. Solo avanzan; uno sin pagar solo se puede cancelar.
- **Vista previa en vivo** del borrador, **Publicar** y **Deshacer** (regresa a lo que estaba). Si se le cierra el celular, el borrador se recupera.
- **Números:** visitas, mensajes a WhatsApp, productos más vistos (sin datos personales).

![Panel en computadora](capturas/panel-computadora.jpg)

Cada tienda nueva también trae: liga propia por producto con vista previa para WhatsApp/Facebook (`/tienda/<liga>/p/<id>`), app instalable (su nombre y su ícono), dominio propio y estadísticas.

## Cómo dar de alta un cliente nuevo
1. Desde el panel del Agente Social (con contraseña): Más → Tiendas → «+ Nueva tienda» (por dentro: `POST /api/tiendas` con `{ "slug": "mi-cliente", "nombre": "Mi Cliente", "tema": "mayorista", "whatsapp": "5512345678" }`).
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

## Cobro con tarjeta (fase B): el cliente paga todo su carrito
En las 3 plantillas nuevas, junto a «Enviar pedido por WhatsApp» sale **«Pagar con tarjeta»** (en Producto estrella, junto a «Pedir este color»). El cliente pone nombre, WhatsApp, envío o recoger (y dirección) y paga en la página segura de **Mercado Pago** (Checkout Pro) o **Stripe** (Checkout). Regresa a una página con su pedido («¡Pago recibido!», número de pedido y botón «Avisar a la tienda por WhatsApp» con el pedido ya escrito). La Caja (VTL) no cambia: sin precios ni cobro.

### Cómo prenderlo (una sola vez por servidor, y luego cada dueño)
1. **En Render** (una vez): tu servicio → Environment → «Add Environment Variable» → nombre `TIENDAS_SECRETO` → botón **Generate** → Save. Sin esta variable (o con menos de 32 letras) no se guarda ninguna clave y el panel lo dice: «Falta activar el cobro en Render…». No la cambies después: si cambia, las claves guardadas ya no se pueden leer y cada dueño las vuelve a pegar.
2. **El dueño**, en «Editar todo» → Apps → **Cobro con tarjeta**, pega su clave (se guarda al momento, no hace falta publicar), toca «Probar conexión» y deja prendido «Mostrar a mis clientes». Debe tener **Mostrar precios** encendido (Negocio → Precios) y publicado: con precios ocultos no sale el cobro.
   - **Mercado Pago:** mercadopago.com.mx/developers → «Tus integraciones» → crear aplicación (Checkout Pro) → «Credenciales de producción» → **Access Token** (`APP_USR-…`). Las de prueba (`TEST-…`) sirven para probar sin cobrar: la tienda muestra «Modo prueba».
   - **Stripe:** dashboard.stripe.com → Desarrolladores → Claves de API → **Clave secreta** (`sk_live_…`). Mejor: clave restringida (`rk_live_…`) con escritura en «Checkout Sessions» y lectura en «Balance». Modo de prueba: `sk_test_…`. Stripe cobra en pesos desde $10.
3. **Avisos automáticos (webhooks):** no son obligatorios, porque la página de regreso le vuelve a preguntar al banco. Pero se recomiendan para que el pedido se marque pagado aunque el cliente cierre la página:
   - Mercado Pago: nada que hacer (cada pago trae su aviso a `https://<tu-servidor>/api/tienda/<liga>/webhook/mercadopago`). Opcional: en tu aplicación de Mercado Pago → Webhooks copia la «Clave secreta» y pégala en «Firma de las notificaciones» para revisar la firma de cada aviso.
   - Stripe: Desarrolladores → Webhooks → «Agregar destino» → `https://agente-social-2q0l.onrender.com/api/tienda/<liga>/webhook/stripe` con los eventos `checkout.session.completed` y `checkout.session.async_payment_succeeded`. (Con dominio propio también sirve `https://<dominio>/api/tienda/<liga>/webhook/stripe`.) El panel muestra la dirección exacta con botón «Copiar».

### Seguridad del cobro
- Las claves se guardan **cifradas** (AES-256-GCM, llave sacada de `TIENDAS_SECRETO` con scrypt, atada a cada tienda) y nunca salen: ni en el panel (solo «Guardada · termina en 1234»), ni en la página, ni en los registros.
- El navegador solo manda qué productos y cuántos: **el servidor calcula el total** con lo guardado (precio, opción/variante, existencia, cajas y mínimos de mayoreo). Agotado o sin precio se rechaza. Límite de intentos por IP.
- Un pedido se marca **pagado solo si el proveedor lo confirma al preguntarle** (pago aprobado, en MXN, de un pedido de ESA tienda y por el total exacto). Lo que diga el aviso o el navegador no cuenta. Se marca una sola vez y la existencia baja una sola vez (si el producto la lleva; en Mayorista se cuenta por caja).
- La página del pedido pide una **liga secreta** (`/tienda/<liga>/pedido/P-XXXXX?k=…`): sin ella no se ve nada, y no muestra teléfono ni dirección. Los datos del cliente solo los ve el dueño con su PIN.
- Se guardan hasta 1000 pedidos por tienda; los no pagados se borran solos a los 7 días. El aviso de privacidad que traen las tiendas nuevas ya explica qué datos se guardan (y en Páginas hay un botón para ponerlo en las que ya existían).
- Código: `agente-social/tiendas/cobro.js` (cobro y pedidos) y `tiendas/temas/pedido.html` (página de regreso). Para probar sin internet, `TIENDAS_MP_API` / `TIENDAS_STRIPE_API` apuntan a un servidor falso local (solo aceptan `http://127.0.0.1` o `localhost`; en producción siempre van a los reales).

Reglas: sin precios, existencias, opiniones ni datos inventados. Todo sale de lo que el cliente confirmó.
