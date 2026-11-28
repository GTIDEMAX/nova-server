#!/usr/bin/env python3
"""Recorta una imagen y quita el fondo claro conectado a los bordes (flood fill). Uso:
recorte.py entrada salida.png x y w h [umbral] [escala_ancho]"""
import subprocess, sys
from collections import deque
src, dst, x, y, w, h = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:7])
w -= w % 2; h -= h % 2
umbral = int(sys.argv[7]) if len(sys.argv) > 7 else 200
ancho = sys.argv[8] if len(sys.argv) > 8 else None
HUECO = int(sys.argv[9]) if len(sys.argv) > 9 else 1500
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-vf", f"crop={w}:{h}:{x}:{y}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
def es_fondo(i):
    r, g, b = raw[3*i], raw[3*i+1], raw[3*i+2]
    return r > umbral and g > umbral and b > umbral and max(r, g, b) - min(r, g, b) < 22
fondo = bytearray(w*h); q = deque([i for i in range(w)] + [(h-1)*w+i for i in range(w)] + [j*w for j in range(h)] + [j*w+w-1 for j in range(h)])
while q:
    i = q.popleft()
    if fondo[i] or not es_fondo(i): continue
    fondo[i] = 1; cx, cy = i % w, i // w
    if cx > 0: q.append(i-1)
    if cx < w-1: q.append(i+1)
    if cy > 0: q.append(i-w)
    if cy < h-1: q.append(i+w)
# Huecos encerrados (ej. bajo el asa): componentes de color fondo grandes que no tocan el borde
visto = bytearray(w*h)
for s0 in range(w*h):
    if fondo[s0] or visto[s0] or not es_fondo(s0): continue
    comp = []; q2 = deque([s0]); visto[s0] = 1
    while q2:
        i = q2.popleft(); comp.append(i); cx, cy = i % w, i // w
        for d, ok in ((-1, cx > 0), (1, cx < w-1), (-w, cy > 0), (w, cy < h-1)):
            j = i + d
            if ok and not visto[j] and not fondo[j] and es_fondo(j):
                visto[j] = 1; q2.append(j)
    if len(comp) > HUECO:
        for i in comp: fondo[i] = 1
out = bytearray(w*h*4)
for i in range(w*h):
    out[4*i:4*i+3] = raw[3*i:3*i+3]
    if fondo[i]: out[4*i+3] = 0
    else:
        # borde suave: si toca fondo, semitransparente
        cx, cy = i % w, i // w
        vec = sum(1 for d in (-1, 1, -w, w) if 0 <= i+d < w*h and fondo[i+d])
        out[4*i+3] = 255 if vec == 0 else 150
vf = ["-vf", f"scale={ancho}:-1:flags=lanczos,unsharp=5:5:0.6"] if ancho else []
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{w}x{h}", "-i", "-", *vf, "-pix_fmt", "rgba", dst], input=bytes(out), check=True)
print(dst, "fondo%", round(100*sum(fondo)/(w*h), 1))
