# Plantilla: video-marca

Videos comerciales con escenas reales, logo 3D, tipografía grande, chips y tarjetas de vidrio, y cierre con QR de WhatsApp. Sale en 5 formatos: TikTok, Reels, Facebook, Shorts y Estado de WhatsApp.

Primer trabajo: **heysong AURA × CEL MAXX**. Con la misma base se hicieron después G-TiDE y VOLTUM.

![Hojas de muestra](muestras/hoja_tt.jpg)

## Piezas (`herramientas/`)
- `render3.html`: el lienzo que dibuja cada cuadro (escenas, logo 3D, textos, vidrio, QR). Las fuentes se cargan de `../node_modules/@fontsource/{anton,space-grotesk,unbounded}`.
- `grabar3.js`: abre el lienzo con Playwright, lo graba a 30 fps y lo pasa a ffmpeg. Cada escena acepta `vel` (velocidad del clip).
- `build_heysong.py`: guion y colores de la campaña heysong AURA (5 escenas, rosa/cian/naranja, "Mayoreo y menudeo · Envíos a toda la República").
- `build_marcas.py`: la misma idea para varias marcas (VOLTUM y G-TiDE), con logo 3D y QR por marca.
- `gen_marcas.py` y `gen_audio.py`: locución y música (ElevenLabs), mezcla a -14 LUFS.
- `qr_marca.js`, `qr_premium.*`, `leerqr.js`: genera el QR de WhatsApp y lo verifica leyéndolo (jsQR).
- `logo_pro2.py`, `recorte.py`, `envolvente.py`: logo limpio, recortes y envolvente de audio.

## Para una marca nueva
1. Escenas: 5 clips reales (Higgsfield o fotos/video del cliente), extraídos a cuadros `fr_<escena>/0001.jpg…`.
2. Copiar `build_heysong.py`, cambiar colores, textos confirmados, teléfono/WhatsApp y logo.
3. `npm i playwright @fontsource/anton @fontsource/space-grotesk @fontsource/unbounded jsqr pngjs qrcode` y tener ffmpeg.
4. `python3 build_<marca>.py <carpeta_de_trabajo> todas` → revisar hojas de contacto → entregar.

Reglas: solo datos confirmados por la marca; verificar el QR antes de entregar; nunca mezclar marcas que no van juntas (p. ej. heysong no va en G-TiDE).
