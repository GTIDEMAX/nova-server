# Memoria del proyecto (léela al empezar cualquier chat)

## Quién es el dueño y cómo trabajar con él
- Es dueño de **CELMAXX, G-TiDE y VOLTUM** y hace páginas y videos para clientes (p. ej. VTL · Misael). Habla español, no es técnico y trabaja desde el celular.
- Contéstale en español sencillo, sin jerga ni rutas largas. Piensa como ingeniero, dueño y cliente a la vez.
- Quiere automatización donde él solo aprueba, y diseño premium de verdad, con identidad propia: nada "de antaño" ni básico. "Similar a X" significa al nivel de X, no una copia literal.
- **Sin inventar:** ni precios, ni existencias, ni datos que la marca o el cliente no hayan confirmado.

## Regla de trabajo en nova-server (rama claude/hola-ngr9y5)
- **Este chat de la Tienda VTL solo toca:** `agente-social/tienda.js`, `agente-social/tiendas/`, `agente-social/public/tienda.html`, `agente-social/tienda.test.js` y `plantillas/` (más esta memoria).
- **No se modifican los archivos del Agente Social** sin pedido directo del dueño: `server.js`, `adapters.js`, `revisor.js`, `usuarios.js`, `marca.js`, `portafolio.js`, `scheduler.js`, `public/index.html`. También se evitan `store.js` y `server.test.js`, porque los comparte otro chat.
- **Antes de cada push:**
  1. `git pull --rebase`.
  2. `npm test` dentro de `agente-social`.
  3. Si algo falla, **no se sube** y se avisa al dueño.

## Reglas que no se rompen
- **Diseños:** primero se mandan capturas para aprobar. Subir a la rama `claude/hola-ngr9y5` publica en Render (producción), así que solo se sube cuando él dice **"súbela"**.
- **Claves y tarjetas:** nunca se piden por chat (tokens, claves, tarjetas). Van directo en Render o en el formulario seguro.
- **Higgsfield:** no generar desde Claude Code, porque gasta créditos.
- **Otros proyectos:** no modificar gtide-ai-os sin su aprobación. No revocar tokens de Meta.
- **Marcas:** nunca mezclar marcas que no van juntas (heysong no va en G-TiDE).

## Índice de todos sus proyectos
- El documento **"Mis Proyectos"** reúne cada proyecto, cuenta y pendiente: https://claude.ai/artifact/96pzPh1R2ydNKBxN3x7Q7U
- **Al terminar algo, actualízalo:** proyecto nuevo, liga nueva, pendiente resuelto. Ahí van "dónde está el acceso", nunca contraseñas.

## Plantillas (catálogo para reutilizar)
Todo vive en `plantillas/`. Su catálogo visual está en `plantillas/catalogo.html`, y el índice en `plantillas/README.md`.

| Carpeta | Qué es |
|---|---|
| `tienda-la-caja` ⭐ | Tienda premium "La Caja": caja que se abre, neón, sellos, fuego, casete de música. El dueño la personaliza (5 menús, 4 colores, textos, portada, secciones, música y canciones propias). Incluye una guía para el dueño. En vivo para VTL |
| `tienda-vitrina-tech` | Tienda moderna para electrónica (tipo G-TiDE): buscador al instante, filtros, comparar, carrito → WhatsApp, Mercado Libre, Mayoreo, sucursales, se instala como app. Tiene demo con datos de G-TiDE (solo en capturas). **Ya es tema del motor** (`vitrina-tech`): el dueño la edita en «Editar todo» |
| `tienda-mayorista` | Tienda de mayoreo estilo bodega: pedido por cajas con mínimos por categoría, precios ocultos («Pide tu lista»), formulario de distribuidor, mapa y horario. **Ya es tema del motor** (`mayorista`) |
| `landing-producto-estrella` | Página de lanzamiento de un producto: historia al bajar, reloj con la hora real, colores, cuenta regresiva, opiniones vacías (nunca inventadas). **Ya es tema del motor** (`producto-estrella`) |
| `tienda-noche-sonido` | Tienda oscura al nivel de heysong, con entrada con sonido |
| `tienda-clara-app` | Tienda clara y sencilla tipo app |
| `tienda-motor` | Cómo funcionan las tiendas por dentro. Cada tienda escoge tema (`la-caja` = VTL, o `vitrina-tech`, `mayorista`, `producto-estrella`) y en los nuevos el dueño edita TODO en «Editar todo» (`/tienda/<slug>/admin`): negocio, diseño, productos con precio/oferta/variantes/existencia, páginas y apps (pixeles, Mercado Libre, pago con liga de Mercado Pago o Stripe). Código: `tienda.js`, `tiendas/sitio.js`, `tiendas/temas/` |
| `heysong-web` | Copia de heysongmexico.com (página de producto con sonido) |
| `video-marca` | Videos comerciales en 5 formatos con logo 3D y QR |

- **Cuando pida una:** "usa la plantilla X para <cliente>". Lee el README de esa carpeta y pide solo los datos que falten (nombre, logo, WhatsApp con 52, dirección, fotos, texto exacto).
- **Cuando algo salga bien:** si dice "guárdala como plantilla", crea su carpeta con archivos, `capturas/` y README. Agrega su ficha en `plantillas/hacer_catalogo.py`, corre `python3 plantillas/hacer_catalogo.py` y actualiza `plantillas/README.md` y esta tabla.

## Dónde vive cada cosa
- **Agente Social:** `agente-social/` (Node, Render). En vivo: https://agente-social-2q0l.onrender.com. El panel está protegido con contraseña.
- **Tiendas:** corren gratis dentro del Agente Social, en `/tienda/<slug>`. El dueño entra en `/tienda/<slug>/admin` con el PIN que aparece en el panel → Más → Tiendas.
  - VTL: https://agente-social-2q0l.onrender.com/tienda/vtl
  - Por ahora no hay dominio propio porque no hay presupuesto. El código para dominio propio está preparado.
  - Tiendas nuevas con tema: el panel las crea con `POST /api/tiendas` `{slug, nombre, tema, whatsapp}` con el botón «+ Nueva tienda» en Más → Tiendas (pedido directo del dueño, 29 nov 2026). Sin `tema` = La Caja (VTL intacta).
  - Fase B hecha (en la rama, falta subir): «Pagar con tarjeta» del carrito completo en las 3 plantillas nuevas (Mercado Pago Checkout Pro + Stripe Checkout). El dueño pega su clave en «Editar todo» → Apps → Cobro con tarjeta (cifrada, nunca se muestra), el servidor calcula el total, el pago se confirma preguntándole al proveedor (aviso automático o página de regreso `/tienda/<slug>/pedido/<id>?k=…`) y llega a la pestaña «Pedidos». Código: `tiendas/cobro.js`, `tiendas/temas/pedido.html`. **Para activarlo en Render:** agregar la variable `TIENDAS_SECRETO` con el botón Generate (sin ella no se guardan claves). VTL sigue sin cobro.
