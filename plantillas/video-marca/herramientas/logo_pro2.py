#!/usr/bin/env python3
"""Recorte profesional de logo sobre fondo claro: quita el fondo exterior y los huecos interiores del mismo
gris, suaviza el borde con alfa real (des-mezclando el color del fondo) y recorta al contenido."""
import subprocess, sys
from collections import deque
src, dst = sys.argv[1], sys.argv[2]
W, H = map(int, subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", src]).decode().strip().split(","))
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
bg = tuple(sorted(raw[3*i+k] for i in range(0, W * 8, 7))[len(range(0, W * 8, 7)) // 2] for k in range(3))
def d(i): return max(abs(raw[3*i+k] - bg[k]) for k in range(3))
def esfondo(i): return d(i) < 12
fondo = bytearray(W * H); q = deque([x for x in range(W)] + [(H-1)*W + x for x in range(W)] + [y*W for y in range(H)] + [y*W + W-1 for y in range(H)])
while q:
    i = q.popleft()
    if fondo[i] or not esfondo(i): continue
    fondo[i] = 1; x, y = i % W, i // W
    if x > 0: q.append(i-1)
    if x < W-1: q.append(i+1)
    if y > 0: q.append(i-W)
    if y < H-1: q.append(i+W)
visto = bytearray(W * H)
for s0 in range(W * H):
    if fondo[s0] or visto[s0] or not esfondo(s0): continue
    comp = []; q2 = deque([s0]); visto[s0] = 1
    while q2:
        i = q2.popleft(); comp.append(i); x, y = i % W, i // W
        for j, ok in ((i-1, x > 0), (i+1, x < W-1), (i-W, y > 0), (i+W, y < H-1)):
            if ok and not visto[j] and not fondo[j] and esfondo(j): visto[j] = 1; q2.append(j)
    if len(comp) > 300 and sum(1 for i in comp if d(i) < 5) > 0.85 * len(comp):
        for i in comp: fondo[i] = 1
dist = bytearray([255]) * (W * H); q = deque()
for i in range(W * H):
    if fondo[i]: dist[i] = 0; q.append(i)
while q:
    i = q.popleft(); dd = dist[i]
    if dd >= 3: continue
    x, y = i % W, i // W
    for j, ok in ((i-1, x > 0), (i+1, x < W-1), (i-W, y > 0), (i+W, y < H-1)):
        if ok and dist[j] > dd + 1: dist[j] = dd + 1; q.append(j)
out = bytearray(W * H * 4); x0, y0, x1, y1 = W, H, 0, 0
for i in range(W * H):
    if fondo[i]: continue
    c = raw[3*i:3*i+3]; a = 1.0
    if dist[i] <= 2:
        # alfa por distancia al fondo, respecto al color interior vecino mas lejano del fondo
        a = max(0.0, min(1.0, d(i) / 120.0))
        if a <= 0.02: continue
        c = bytes(max(0, min(255, int((c[k] - (1 - a) * bg[k]) / a))) for k in range(3))
    out[4*i:4*i+3] = c; out[4*i+3] = int(a * 255 + 0.5)
    x, y = i % W, i // W; x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
pad = 8; x0, y0 = max(0, x0 - pad), max(0, y0 - pad); x1, y1 = min(W - 1, x1 + pad), min(H - 1, y1 + pad)
w2, h2 = (x1 - x0 + 1) // 2 * 2, (y1 - y0 + 1) // 2 * 2
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-i", "-", "-vf", f"crop={w2}:{h2}:{x0}:{y0}", "-pix_fmt", "rgba", dst], input=bytes(out), check=True)
print("ok", dst, "fondo", bg, f"{w2}x{h2}")
