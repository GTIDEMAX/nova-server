#!/usr/bin/env python3
"""Campana heysong AURA x CEL MAXX v3: escenas reales de Higgsfield (Seedance 2.5) + tipografia, vidrio y QR.
Uso: build3.py <scratchpad> <version|todas> [tiempos de revision...]"""
import json, os, subprocess, sys

B = sys.argv[1]; QUE = sys.argv[2]
T = f"{B}/aura_tools"; A = f"{B}/aura_assets"; AU = f"{B}/aura_audio"; FS = f"{B}/fs2"; HF = f"{B}/hf_aura"; OUT = f"{B}/aura_videos_v3"
os.makedirs(OUT, exist_ok=True)
ROSA, NAR, CIAN, MOR, VERDE = "#ff3df2", "#ff8a1f", "#29e6ff", "#b04dff", "#25D366"
G_ROSA, G_CIAN, G_VERDE, G_NAR = ["#ffc4f4", "#ff4fe0"], ["#c8fbff", "#29d9ff"], ["#c4ff9a", "#3fd12a"], ["#ffe08a", "#ff8a1f"]
N = {"revelacion": 241, "potencia": 181, "fiesta": 241, "tws": 241, "final": 181}
LINEAS = ["Mayoreo y menudeo", "Envíos a toda la República"]

def run(a):
    r = subprocess.run(a, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2500:]); sys.exit(1)
def dur(f): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).decode())

def C(t0, t1, esc, ss=0.0, color=ROSA, **k): return dict(t0=t0, t1=t1, tipo="clip", dir=f"{HF}/fr_{esc}", n=N[esc], ss=ss, color=color, **k)
def K(t0, t1, txt, y, color=ROSA): return dict(tipo="kicker", t0=t0, t1=t1, txt=txt, y=y, color=color)
def TT(t0, t1, txt, y, size=0.06, **k): return dict(t0=t0, t1=t1, txt=txt, y=y, size=size, **k)
def MEGA(t0, t1, y=0.2): return dict(t0=t0, t1=t1, txt="40W", contar=40, suf="W", y=y, size=0.13, degradado=G_ROSA, fantasma=True, trackIn=40)
def CH(t0, t1, txt, icono, y, x=0.5, color=ROSA): return dict(tipo="chip", t0=t0, t1=t1, txt=txt, icono=icono, y=y, x=x, color=color)
def TJ(t0, y, h, lineas=LINEAS): return dict(tipo="tarjeta", t0=t0, y=y, h=h, lineas=lineas)
def PL(t0, y, w, img="logo_celmaxx", x=0.5): return dict(tipo="logo", t0=t0, img=img, y=y, w=w, x=x)
def CIERRE916(t0, l1, l2, g2=G_VERDE):
    return [PL(t0 + 0.1, 0.09, 0.5), TT(t0 + 0.3, 99, l1, 0.205, 0.045), TT(t0 + 0.45, 99, l2, 0.252, 0.05, degradado=g2), TJ(t0 + 0.6, 0.278, 0.2)]

V = {}
V["tiktok"] = dict(W=1080, H=1920, dur=20, musica="fiesta", vo="tt", vo_t=[0.25, 2.35, 7.25, 10.95, 15.0],
  shots=[C(0, 2.3, "revelacion", 1.2), C(2.3, 4.6, "revelacion", 5.4, z0=1.04, z1=1.12), C(4.6, 7.2, "potencia", 0.0, color=NAR),
         C(7.2, 9.6, "fiesta", 0.0), C(9.6, 11.0, "potencia", 3.6, color=CIAN), C(11.0, 15.0, "tws", 2.0, color=CIAN), C(15.0, 20, "final", 0.0, z0=1.0, z1=1.02)],
  textos=[K(0.2, 2.2, "CEL MAXX PRESENTA", 0.075), TT(0.35, 2.2, "¿LISTO PARA", 0.15, 0.048), TT(0.5, 2.2, "ENCENDER", 0.21, 0.066, degradado=G_ROSA), TT(0.65, 2.2, "LA FIESTA?", 0.27, 0.066),
          K(2.4, 4.5, "NUEVA heysong AURA", 0.085), MEGA(2.45, 4.5),
          TT(4.7, 7.1, "BASS", 0.16, 0.1, degradado=G_NAR, fantasma=True), TT(4.85, 7.1, "BOOST", 0.25, 0.1),
          TT(7.3, 9.5, "KARAOKE", 0.13, 0.075, subrayado=ROSA), CH(7.6, 9.5, "MICRÓFONO INALÁMBRICO", "mic", 0.185),
          TT(9.7, 10.9, "LUCES LED", 0.17, 0.08, degradado=G_CIAN),
          K(11.1, 14.9, "TRUE WIRELESS STEREO", 0.085, CIAN), TT(11.2, 14.9, "ENLAZA", 0.16, 0.075), TT(11.4, 14.9, "DOS", 0.25, 0.1, degradado=G_CIAN, fantasma=True),
          *CIERRE916(15.0, "PREGUNTA PRECIO", "Y DISPONIBILIDAD")],
  flashes=[[2.3, 0.1, 0.5], [7.2, 0.1, 0.4], [11.0, 0.1, 0.4], [15.0, 0.16, 0.6]], golpes=[0.05, 15.0],
  sfx=[("impacto", 0.0, -9), ("whoosh", 2.15, -14), ("whoosh2", 7.05, -15), ("whoosh", 9.45, -15), ("riser", 7.95, -17), ("whoosh2", 10.85, -15), ("subdrop", 15.0, -10)])

V["reels"] = dict(W=1080, H=1920, dur=25, musica="premium", vo="ig", vo_t=[0.6, 2.6, 9.3, 14.5, 18.8],
  shots=[C(0, 9.2, "revelacion", 0.0, z0=1.0, z1=1.08), C(9.2, 11.8, "potencia", 2.8, color=CIAN), C(11.8, 14.4, "fiesta", 0.0),
         C(14.4, 18.8, "tws", 1.2, color=CIAN), C(18.8, 20.9, "fiesta", 5.2), C(20.9, 25, "final", 0.0, z0=1.0, z1=1.02)],
  textos=[TT(0.7, 2.9, "ASÍ SUENA", 0.15, 0.06), TT(0.9, 2.9, "LA FIESTA", 0.22, 0.075, degradado=G_ROSA),
          K(3.1, 9.1, "NUEVA heysong AURA", 0.085), CH(4.0, 9.1, "40 W · BASS BOOST", "bolt", 0.14), CH(6.4, 9.1, "BLUETOOTH 5.3", "bt", 0.205, color="#3d7bff"),
          K(9.3, 11.7, "AL RITMO DE TU MÚSICA", 0.085, CIAN), TT(9.4, 11.7, "LUCES LED", 0.17, 0.08, degradado=G_CIAN),
          TT(11.9, 14.3, "KARAOKE", 0.13, 0.075, subrayado=ROSA), CH(12.2, 14.3, "MICRÓFONO INALÁMBRICO", "mic", 0.185),
          K(14.5, 18.7, "TRUE WIRELESS STEREO", 0.085, CIAN), TT(14.6, 18.7, "ENLAZA DOS", 0.16, 0.07), TT(14.8, 18.7, "Y LLENA TODO", 0.225, 0.06, degradado=G_CIAN),
          TT(18.9, 20.8, "ESTRENA EL SONIDO", 0.14, 0.05), TT(19.05, 20.8, "DE TUS FIESTAS", 0.195, 0.06, degradado=G_ROSA),
          *CIERRE916(20.9, "PIDE LA TUYA", "EN CEL MAXX")],
  flashes=[[9.2, 0.1, 0.35], [14.4, 0.1, 0.35], [20.9, 0.16, 0.5]], golpes=[20.9],
  sfx=[("impacto", 0.0, -11), ("whoosh2", 9.1, -16), ("riser", 11.4, -17), ("whoosh", 14.3, -16), ("whoosh2", 18.7, -16), ("subdrop", 20.9, -11)])

V["facebook"] = dict(W=1080, H=1350, dur=30, musica="premium", vo="fb", vo_t=[0.6, 4.2, 11.2, 15.3, 20.6],
  shots=[C(0, 8.0, "revelacion", 0.0, fy=0.62, z0=1.0, z1=1.05), C(8.0, 11.0, "potencia", 2.6, fy=0.6, color=CIAN), C(11.0, 15.2, "tws", 1.0, fy=0.62, color=CIAN),
         C(15.2, 20.6, "fiesta", 0.0, fy=0.55), C(20.6, 30, "final", 0.0, fy=0.6, z0=1.0, z1=1.0)],
  textos=[K(0.5, 3.9, "NUEVA EN CEL MAXX", 0.075), TT(0.6, 3.9, "heysong AURA", 0.17, 0.075, degradado=G_ROSA),
          CH(4.3, 10.9, "40 W · BASS BOOST", "bolt", 0.085), CH(5.6, 10.9, "BLUETOOTH 5.3", "bt", 0.165, color="#3d7bff"),
          CH(7.0, 10.9, "LUCES LED", "led", 0.245, color=CIAN), CH(8.4, 10.9, "KARAOKE · MICRÓFONO INALÁMBRICO", "mic", 0.325),
          K(11.1, 15.1, "TRUE WIRELESS STEREO", 0.075, CIAN), TT(11.2, 15.1, "ENLAZA DOS BOCINAS", 0.16, 0.05, degradado=G_CIAN),
          CH(15.4, 20.5, "MAYOREO Y MENUDEO", "box", 0.09, color=VERDE), CH(16.7, 20.5, "CON GARANTÍA", "shield", 0.17, color=VERDE),
          CH(18.0, 20.5, "ENVÍOS A TODA LA REPÚBLICA", "truck", 0.25, color=VERDE),
          PL(20.7, 0.075, 0.34), TT(20.9, 99, "PREGUNTA POR EL PRECIO", 0.17, 0.04, degradado=G_VERDE), TJ(21.1, 0.195, 0.225, LINEAS + ["Con garantía"])],
  flashes=[[8.0, 0.1, 0.35], [15.2, 0.1, 0.35], [20.6, 0.16, 0.5]], golpes=[20.6],
  sfx=[("impacto", 0.0, -11), ("whoosh2", 7.9, -16), ("riser", 8.6, -17), ("whoosh", 11.0, -16), ("whoosh2", 15.1, -16), ("subdrop", 20.6, -11)])

V["shorts"] = dict(W=1080, H=1920, dur=24, musica="fiesta", vo="yt", vo_t=[0.95, 4.4, 8.5, 19.6], negroInicio=0.75,
  shots=[C(0, 4.3, "revelacion", 0.4), C(4.3, 5.5, "potencia", 0.0, z0=1.08, z1=1.14), C(5.5, 6.8, "potencia", 1.6, color=NAR), C(6.8, 8.4, "potencia", 3.6, color=CIAN),
         C(8.4, 11.0, "fiesta", 0.0), C(11.0, 15.0, "tws", 2.0, color=CIAN), C(15.0, 17.3, "fiesta", 3.4), C(17.3, 19.4, "revelacion", 5.4, z0=1.0, z1=1.08),
         C(19.4, 24, "final", 0.0, z0=1.0, z1=1.02)],
  textos=[K(1.0, 4.2, "ESTO ES", 0.075), TT(1.1, 4.2, "heysong", 0.16, 0.075), TT(1.3, 4.2, "AURA", 0.255, 0.11, degradado=G_ROSA),
          MEGA(4.4, 5.4), TT(5.6, 6.7, "BASS", 0.16, 0.1, degradado=G_NAR, fantasma=True), TT(5.7, 6.7, "BOOST", 0.25, 0.1),
          TT(6.9, 8.3, "LUCES LED", 0.17, 0.08, degradado=G_CIAN),
          TT(8.5, 10.9, "KARAOKE", 0.13, 0.075, subrayado=ROSA), CH(8.7, 10.9, "MICRÓFONO INALÁMBRICO", "mic", 0.185),
          K(11.1, 14.9, "ENLAZA DOS", 0.085, CIAN), TT(11.2, 14.9, "TWS", 0.21, 0.13, degradado=G_CIAN, fantasma=True, trackIn=60),
          CH(15.2, 17.2, "BLUETOOTH 5.3", "bt", 0.14, color="#3d7bff"), CH(17.4, 19.3, "40 W · BASS BOOST", "bolt", 0.14),
          *CIERRE916(19.4, "LA FIESTA EMPIEZA", "EN CEL MAXX")],
  flashes=[[0.75, 0.3, 1.0], [4.3, 0.1, 0.45], [6.8, 0.1, 0.45], [11.0, 0.1, 0.45], [15.0, 0.1, 0.35], [19.4, 0.16, 0.6]], golpes=[0.75, 19.4],
  sfx=[("impacto", 0.7, -8), ("whoosh", 4.15, -15), ("whoosh2", 6.65, -15), ("riser", 8.45, -17), ("whoosh", 14.9, -16), ("subdrop", 19.4, -10)])

V["estado"] = dict(W=1080, H=1920, dur=12, musica="fiesta", vo="wa", vo_t=[0.5, 7.7],
  shots=[C(0, 4.0, "revelacion", 3.4, z0=1.0, z1=1.06), C(4.0, 7.4, "fiesta", 1.0), C(7.4, 12, "final", 0.0, z0=1.0, z1=1.02)],
  textos=[K(0.3, 3.9, "NUEVA EN CEL MAXX", 0.075), TT(0.4, 3.9, "heysong AURA", 0.16, 0.07, degradado=G_ROSA),
          CH(1.2, 3.9, "40 W · KARAOKE · LUCES LED", "bolt", 0.215),
          TT(4.2, 7.3, "KARAOKE", 0.13, 0.075, subrayado=ROSA), CH(4.5, 7.3, "MICRÓFONO INALÁMBRICO", "mic", 0.185),
          *CIERRE916(7.4, "RESPONDE ESTE ESTADO", "Y PIDE LA TUYA")],
  flashes=[[4.0, 0.1, 0.4], [7.4, 0.16, 0.6]], golpes=[7.4],
  sfx=[("impacto", 0.0, -10), ("whoosh2", 3.9, -15), ("subdrop", 7.4, -10)])

META = {}
ASSETS = {"logo_celmaxx": f"{A}/logo_celmaxx_verde.png", "placa_celmaxx": f"{A}/placa_celmaxx.png", "placa_heysong": f"{A}/placa_heysong.png", "qr": f"{A}/qr_premium.png"}

def construir(nombre, v, solo=None):
    print(f"== {nombre} ==", flush=True)
    W, H, D = v["W"], v["H"], v["dur"]; d = f"{OUT}/{nombre}"; os.makedirs(d, exist_ok=True)
    env = json.load(open(f"{AU}/env_{v['musica']}.json"))
    cfg = dict(W=W, H=H, dur=D, env=env["env"], beats=env["beats"], assets=ASSETS, meta=META, shots=v["shots"], textos=v["textos"],
               flashes=v["flashes"], golpes=v.get("golpes", []), negroInicio=v.get("negroInicio"))
    json.dump(cfg, open(f"{d}/cfg.json", "w"))
    if solo:
        run(["node", f"{T}/grabar2.js", f"{T}/render2.html", f"{d}/cfg.json", f"{d}/chk", *solo]); return
    run(["node", f"{T}/grabar2.js", f"{T}/render2.html", f"{d}/cfg.json", f"{d}/video_mudo.mp4"])
    ai = ["-i", f"{AU}/musica_{v['musica']}.mp3"]; af = [f"[0:a]atrim=0:{D},asetpts=N/SR/TB,afade=t=out:st={D - 1.6}:d=1.6,highpass=f=35,loudnorm=I=-16:TP=-2[mus]"]
    voz, efx, k = [], [], 1
    for i, t0 in enumerate(v["vo_t"]):
        ai += ["-i", f"{AU}/vo/{v['vo']}{i + 1}.wav"]; ms = int(t0 * 1000); af.append(f"[{k}:a]adelay={ms}|{ms}[v{k}]"); voz.append(f"[v{k}]"); k += 1
    for nombre_s, t0, gain in v["sfx"]:
        ai += ["-i", f"{FS}/{nombre_s}.mp3"]; ms = int(t0 * 1000); af.append(f"[{k}:a]loudnorm=I={gain - 6}:TP=-2,adelay={ms}|{ms}[s{k}]"); efx.append(f"[s{k}]"); k += 1
    af.append("".join(voz) + f"amix=inputs={len(voz)}:normalize=0,apad=whole_dur={D},atrim=0:{D}[voz]")
    af.append("".join(efx) + f"amix=inputs={len(efx)}:normalize=0,apad=whole_dur={D},atrim=0:{D}[efx]")
    af.append("[voz]asplit=2[vk][vm];[mus][vk]sidechaincompress=threshold=0.03:ratio=5:attack=8:release=350:makeup=1[md];"
              "[md][vm][efx]amix=inputs=3:normalize=0,highpass=f=30,loudnorm=I=-14:TP=-1:LRA=9[a]")
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *ai, "-filter_complex", ";".join(af), "-map", "[a]", "-ar", "44100", "-ac", "2", f"{d}/audio.wav"])
    final = f"{OUT}/CELMAXX_heysong_AURA_{nombre}.mp4"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", f"{d}/video_mudo.mp4", "-i", f"{d}/audio.wav", "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", final])
    print("listo", final, round(dur(final), 2), flush=True)

solo = sys.argv[3:] or None
for nombre, v in V.items():
    if QUE in ("todas", nombre): construir(nombre, v, solo)
