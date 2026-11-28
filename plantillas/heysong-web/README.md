# Plantilla: heysong-web

Copia completa de **https://www.heysongmexico.com/** (descargada el 28 nov 2026). Es la página que le encantó a Misael (VTL).

![Celular](capturas/celular.png)

## El estilo
- Fondo negro con resplandor naranja; letras gruesas en mayúsculas ("SONIDO DE OTRO PLANETA.") con la segunda línea en color.
- Portada con entrada **"Entrar con sonido / Entrar sin sonido"** y el producto estrella brillando dentro de un círculo de luz.
- Selector entre productos estrella (AURA | COSMO) con datos grandes: 40 W, 3 h de batería.
- Bloque "Míralas en acción" con video dentro de un celular.
- Comparativa "AURA vs COSMO" en tabla.
- Catálogo en cuadrícula: productos recortados sobre fondo oscuro, etiquetas NUEVO y 3D, familia en letras pequeñas.
- "Paga como prefieras", barra fija **Pedir por WhatsApp** + botón de Mercado Libre, cinta animada de avisos.

## Archivos (`sitio/`)
- `index.html` + `estilos.css`: estructura y diseño.
- `datos.js`: **los productos** (nombre, familia, foto, precio, specs). Para otro cliente se cambia casi todo aquí.
- `app.js`: catálogo, fichas, carrusel, WhatsApp.
- `anuncio-motor.js`: genera las imágenes de anuncio con las fotos del catálogo.
- `assets/`: logo, fotos oficiales (`oficial/`), renders 3D (`ia/`) y catálogo (`catalogo/`).

Para verla: abrir `sitio/index.html` con un servidor local (`npx serve sitio`).
Nota: el correo en `privacidad.html` lo ocultaba Cloudflare; en la copia aparece protegido y hay que volver a escribirlo.
