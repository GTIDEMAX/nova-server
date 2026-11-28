#!/usr/bin/env python3
"""Envolvente de graves (1 valor por cuadro a 30 fps) y golpes de bajo de una pista de musica."""
import subprocess, re, sys, json
f = sys.argv[1]
out = subprocess.run(["ffmpeg", "-hide_banner", "-i", f, "-af", "lowpass=f=140,aresample=44100,asetnsamples=1470,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level",
                      "-f", "null", "-"], capture_output=True, text=True).stderr
db = [float(x) if x not in ("-inf", "inf") else -90.0 for x in re.findall(r"RMS_level=(-?[\d.]+|-?inf)", out)]
lin = [10 ** (d / 20) for d in db]
ref = sorted(lin)[int(len(lin) * 0.97)] or 1
env, v = [], 0.0
for x in lin:
    n = min(1.0, x / ref) ** 1.6
    v = n if n > v else v * 0.82 + n * 0.18   # ataque rapido, caida suave
    env.append(round(v, 3))
beats, ult = [], -1
for i in range(2, len(lin)):
    sube = (lin[i] - lin[i - 2]) / ref
    if sube > 0.22 and env[i] > 0.55 and (ult < 0 or i - ult >= 9):
        beats.append(round(i / 30, 3)); ult = i
print(json.dumps({"env": env, "beats": beats}))
