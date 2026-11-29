# Motor de tiendas (lo que hace funcionar cualquier tienda)

Estas tres plantillas son diseños distintos: `tienda-la-caja` ⭐, `tienda-noche-sonido` y `tienda-clara-app`. Por dentro, todas usan el mismo motor, que vive en el Agente Social. Así no se paga otro servidor.

En vivo (primer cliente, con el diseño La Caja): https://agente-social-2q0l.onrender.com/tienda/vtl

## Qué hace solo
1. **El dueño sube productos desde su celular:** `/tienda/<slug>/admin` → PIN → "＋ Subir producto" → foto, nombre y sección. El producto aparece al instante con la etiqueta NUEVO. Puede ocultarlo (se acabó) o borrarlo.
2. **Pedido directo a WhatsApp:** el cliente arma su pedido respetando las reglas de venta (mínimos y cajas), y el mensaje le llega listo al dueño.
3. **Redes:** si la tienda está ligada a una empresa del Agente Social, cada producto nuevo crea un borrador con foto para aprobar. Nunca publica solo.

## Dónde vive el código
- `agente-social/public/tienda.html`: el diseño. Aquí se pone el `tienda.html` de la plantilla elegida.
- `agente-social/tienda.js`: rutas, PIN, fotos y borrador para redes.
- `agente-social/tiendas/<slug>/seed.json` + `img/`: productos iniciales.

## Para un cliente nuevo
1. Elegir el diseño (carpeta `tienda-…`) y adaptar sus textos según su README.
2. Crear `agente-social/tiendas/<slug>/seed.json` (lista de `{archivo, cat, nombre, orden}`) y su carpeta `img/` con las fotos (~1000 px).
3. Agregar su alta en la siembra de `tienda.js` (nombre, WhatsApp con 52, dirección, saludo), igual que `vtl`.
4. Subir a la rama: Render la publica. El PIN aparece en el panel → Más → Tiendas.

Ojo: hoy el servidor tiene un solo diseño para todas las tiendas. Para que dos clientes tengan diseños distintos al mismo tiempo, falta que cada tienda guarde cuál diseño usa.

Reglas: sin precios, existencias ni datos inventados. Todo sale de lo que el cliente confirmó.
