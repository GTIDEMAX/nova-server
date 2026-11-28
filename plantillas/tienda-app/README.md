# Plantilla: tienda-app

Tienda en línea estilo app con identidad **"La Caja"** (aprobada el 28 nov 2026): fondo oscuro con brasas, entrada donde se abre una caja con sonido y salen los productos, logo en letrero de neón, reglas de venta como etiquetas de paquete con sellos, menú a pantalla completa, barra inferior tipo app, buscador instantáneo, catálogo y pedido por WhatsApp. Letras: Bricolage Grotesque + Manrope.

![Hoja de capturas](capturas/hoja-celular.png)

En vivo (primer cliente): `https://agente-social-2q0l.onrender.com/tienda/vtl`

![Celular](capturas/vivo_cel.png)

## Qué hace sola
1. **El dueño sube productos desde su celular**: `/tienda/<slug>/admin` → PIN → "＋ Subir producto" → foto, nombre y sección. Aparece al instante con etiqueta NUEVO. Puede ocultar (se acabó) o borrar.
2. **Pedido directo a WhatsApp**: el cliente arma su pedido respetando las reglas de venta (mínimos, cajas) y el mensaje le llega listo al dueño.
3. **Redes**: si la tienda está ligada a una empresa del Agente Social, cada producto nuevo crea un borrador con foto para aprobar. Nunca publica solo.

## Dónde vive el código
Está dentro del Agente Social (no es una copia aparte):
- `agente-social/public/tienda.html`: la página (una sola, sirve a todas las tiendas).
- `agente-social/tienda.js`: rutas, PIN, fotos y borrador para redes.
- `agente-social/tiendas/<slug>/seed.json` + `img/`: productos iniciales.

## Para un cliente nuevo
1. Crear `agente-social/tiendas/<slug>/seed.json` (lista de `{archivo, cat, nombre, orden}`) y su carpeta `img/` con las fotos (~1000 px).
2. Agregar su alta en la siembra de `tienda.js` (nombre, WhatsApp con 52, dirección, saludo), igual que `vtl`.
3. Si sus reglas de venta son distintas, ajustar `CATS` en `tienda.html` (categorías, mínimos y textos). Hoy las reglas son las de VTL: tablets/infantiles/arcade mayoreo desde 5 o caja de 20–40; juguetes y luces solo caja; G-TiDE por consulta.
4. Subir a la rama; Render la publica. El PIN aparece en el panel → Más → Tiendas.

Reglas: sin precios, existencias ni datos inventados; todo sale de lo que el cliente confirmó.
