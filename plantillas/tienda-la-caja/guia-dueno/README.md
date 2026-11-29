# Guía rápida para el dueño de la tienda

Una guía de una sola página para que el dueño use su tienda desde el celular. Se manda por WhatsApp.

## Qué hay aquí

| Archivo | Para qué |
|---|---|
| `guia-1.png`, `guia-2.png`, `guia-3.png` | La guía en 3 imágenes de 1080 px de ancho. Se cortan entre pasos. Son las que se mandan por WhatsApp. |
| `guia.pdf` | La misma guía en un solo PDF largo. |
| `guia.html` | El diseño y los textos de la guía. |
| `capturar.js` | Toma las capturas de la tienda con un servidor local nuevo. |
| `render.js` | Convierte `guia.html` en las imágenes y el PDF. |
| `capturas/` | Las capturas recortadas (JPG) y `marcas.js`, que dice dónde va el aro amarillo de cada una. |

## Hacerla para otro cliente

1. **Datos:** en `guia.html`, busca `const DATOS` y cambia el nombre de la tienda y las dos ligas: la de dueño (`/tienda/<slug>/admin`) y la de clientes (`/tienda/<slug>`).
2. **Textos:** cambia los pasos en `guia.html` si la tienda es distinta. El paso 7 menciona mayoreo y caja cerrada, que son reglas de VTL. No pongas precios ni datos que el cliente no haya confirmado.
3. **Capturas:** corre `node capturar.js` desde esta carpeta. Para otra tienda usa `SLUG=<slug> node capturar.js`.
   - Levanta un servidor local con datos temporales y el catálogo de semillas. Nunca entra a la tienda en vivo.
   - Usa la música real de `agente-social/tiendas/musica`.
   - El PIN siempre sale como puntitos.
4. **Imágenes y PDF:** corre `node render.js`. Si no cabe en 3 imágenes de 1920 px, te avisa: achica el paso más largo (menos texto o una captura más chica, con el `width` y `height` de su `.pila`).
5. **Revisa** las imágenes en el celular antes de mandarlas.

**Necesita:** Node con `playwright` y su Chromium, y `ffmpeg` para comprimir los PNG. Si `playwright` está instalado de forma global, corre los scripts así: `NODE_PATH=$(npm root -g) node capturar.js`.
