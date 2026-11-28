#!/usr/bin/env python3
"""Campanas VOLTUM y G-TiDE: escenas reales de Higgsfield (Seedance 2.5) + logo 3D, tipografia, vidrio y QR.
Solo datos confirmados (paquetes de produccion y catalogo oficial).
Uso: build_marcas.py <scratchpad> <voltum|gtide> <version|todas> [tiempos de revision...]"""
import json, os, subprocess, sys

B, MARCA, QUE = sys.argv[1], sys.argv[2], sys.argv[3]
T = f"{B}/aura_tools"; A = f"{B}/aura_assets"; AU = f"{B}/marcas_audio/{MARCA}"; FS = f"{B}/fs2"; RY = f"{B}/voltum/rayo"
HF = f"{B}/hf_{MARCA}"; OUT = f"{B}/videos_{MARCA}"
os.makedirs(OUT, exist_ok=True)

def run(a):
    r = subprocess.run(a, capture_output=True, text=True)
    if r.returncode: print(r.stderr[-2500:]); sys.exit(1)
def dur(f): return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).decode())

N = {n: len(os.listdir(f"{HF}/fr_{n}")) for n in os.listdir(HF) if n.startswith("fr_") for n in [n[3:]]}
def C(t0, t1, esc, ss=0.0, color=None, **k): return dict(t0=t0, t1=t1, tipo="clip", dir=f"{HF}/fr_{esc}", n=N[esc], ss=ss, color=color or AC, **k)
def K(t0, t1, txt, y, color=None): return dict(tipo="kicker", t0=t0, t1=t1, txt=txt, y=y, color=color or AC)
def TT(t0, t1, txt, y, size=0.06, **k): return dict(t0=t0, t1=t1, txt=txt, y=y, size=size, **k)
def CH(t0, t1, txt, icono, y, x=0.5, color=None): return dict(tipo="chip", t0=t0, t1=t1, txt=txt, icono=icono, y=y, x=x, color=color or AC)
def TJ(t0, y, h, lineas): return dict(tipo="tarjeta", t0=t0, y=y, h=h, lineas=lineas)

if MARCA == "voltum":
    AC, AZ = "#ffd23b", "#29b6ff"
    G1, G2 = ["#fff6c4", "#ffd23b"], ["#d6f1ff", "#3fb8ff"]
    LOGO = dict(img="logo", lado="#2b2306", glow="#ffd23b", prof=0.1)
    MARCA_CFG = dict(tel="241 339 1574", red="@voltum_tlx", acento=AC, grad=G1, kicker="ESCANEA Y ESCRÍBENOS")
    ASSETS = {"logo": f"{A}/logo_voltum_pro.png", "qr": f"{A}/qr_voltum.png"}
    LINEAS = ["Apartado hasta 3 meses", "Meses con tarjeta de crédito"]
    PREF = "VOLTUM"
    def L3(t0, y, w, t1=None, **k): return dict(tipo="logo3d", t0=t0, y=y, w=w, **({"t1": t1} if t1 else {}), **LOGO, **k)
    def CIERRE(t0, l1, l2):
        return [L3(t0 + 0.05, 0.095, 0.66, refl=False), TT(t0 + 0.5, 99, l1, 0.215, 0.042), TT(t0 + 0.65, 99, l2, 0.265, 0.052, degradado=G1), TJ(t0 + 0.8, 0.292, 0.2, LINEAS)]
    ZAP = [("zap_intro", f"{RY}/zap_intro.mp3"), ("zap_hit", f"{RY}/zap_hit.mp3"), ("powerup", f"{RY}/powerup.mp3")]
    V = {}
    V["tiktok"] = dict(W=1080, H=1920, dur=20, musica="energia", vo="tt", vo_t=[0.3, 3.1, 7.8, 11.0, 15.2],
      shots=[C(0, 3.0, "rayo", 3.0), C(3.0, 5.0, "rayo", 6.0, color=AZ, z0=1.04, z1=1.12), C(5.0, 7.6, "ruta", 1.0), C(7.6, 10.4, "triciclo", 2.5),
             C(10.4, 12.6, "ruta", 4.5), C(12.6, 15.0, "carga", 3.5, color=AZ), C(15.0, 20, "final", 0.0, z0=1.0, z1=1.03, vel=1.15)],
      textos=[TT(0.25, 2.9, "SIENTE", 0.15, 0.06), TT(0.45, 2.9, "LA ENERGÍA", 0.225, 0.085, degradado=G1, fantasma=True),
              K(3.1, 4.9, "VOLTUM", 0.085, AZ), TT(3.2, 4.9, "ELÉCTRICO", 0.17, 0.085, degradado=G2),
              CH(5.1, 7.5, "SCOOTERS", "bolt", 0.14), CH(5.6, 7.5, "BICIS ELÉCTRICAS", "leaf", 0.205), CH(6.1, 7.5, "MINI MOTOS · CUATRIMOTOS", "bolt", 0.27),
              TT(7.8, 10.3, "SIN", 0.15, 0.06), TT(7.95, 10.3, "GASOLINA", 0.225, 0.09, degradado=G1, fantasma=True),
              TT(10.6, 14.9, "APÁRTALA", 0.15, 0.08, degradado=G1), CH(11.2, 14.9, "PÁGALA HASTA EN 3 MESES", "cal", 0.215),
              *CIERRE(15.0, "VISÍTANOS EN", "APIZACO Y TLAXCO")],
      flashes=[[0.6, 0.12, 0.7], [3.0, 0.1, 0.5], [7.6, 0.1, 0.4], [12.6, 0.1, 0.35], [15.0, 0.16, 0.6]], golpes=[0.6, 15.0],
      sfx=[("zap_intro", 0.0, -12), ("zap_hit", 0.55, -9), ("whoosh", 2.85, -14), ("whoosh2", 7.45, -15), ("riser", 13.2, -17), ("whoosh", 12.45, -16), ("subdrop", 15.0, -10), ("powerup", 14.6, -15)])
    V["reels"] = dict(W=1080, H=1920, dur=25, musica="premium", vo="ig", vo_t=[0.5, 3.8, 10.6, 16.6, 20.6],
      shots=[C(0, 4.0, "ruta", 0.0, z0=1.0, z1=1.06), C(4.0, 7.0, "rayo", 4.5, color=AZ), C(7.0, 10.4, "triciclo", 1.0), C(10.4, 13.6, "ruta", 4.0),
             C(13.6, 16.4, "triciclo", 4.5), C(16.4, 20.0, "carga", 2.4, color=AZ), C(20.0, 25, "final", 0.0, z0=1.0, z1=1.03)],
      textos=[TT(0.6, 3.9, "TU CIUDAD", 0.15, 0.06), TT(0.8, 3.9, "EN ELÉCTRICO", 0.22, 0.07, degradado=G1),
              K(4.1, 10.3, "EN VOLTUM TENEMOS", 0.085), CH(4.6, 10.3, "SCOOTERS", "bolt", 0.14), CH(5.4, 10.3, "BICIS ELÉCTRICAS", "leaf", 0.205, color=AZ),
              CH(6.4, 10.3, "MINI MOTOS · CUATRIMOTOS", "bolt", 0.27), CH(7.6, 10.3, "DRIFT CON LUCES LED", "led", 0.335, color=AZ),
              TT(10.6, 16.3, "PARA EL TRABAJO", 0.14, 0.05), TT(11.6, 16.3, "EL MERCADO", 0.2, 0.065, degradado=G1), TT(12.8, 16.3, "O PARA PASEAR", 0.26, 0.05),
              TT(16.5, 19.9, "CÁRGALA EN CASA", 0.14, 0.058, degradado=G2), CH(16.9, 19.9, "EN UN ENCHUFE NORMAL", "plug", 0.205, color=AZ),
              *CIERRE(20.0, "VISÍTANOS EN", "APIZACO Y TLAXCO")],
      flashes=[[4.0, 0.1, 0.4], [16.4, 0.1, 0.3], [20.0, 0.16, 0.5]], golpes=[20.0],
      sfx=[("impacto", 0.0, -12), ("zap_hit", 4.0, -11), ("whoosh2", 6.85, -16), ("whoosh", 10.25, -16), ("riser", 18.0, -17), ("subdrop", 20.0, -11)])
    V["facebook"] = dict(W=1080, H=1350, dur=30, musica="premium", vo="fb", vo_t=[0.6, 2.2, 8.2, 13.8, 19.4],
      shots=[C(0, 5.0, "rayo", 2.6, fy=0.55), C(5.0, 9.0, "ruta", 0.5, fy=0.55), C(9.0, 12.5, "triciclo", 2.0, fy=0.58), C(12.5, 15.5, "carga", 3.0, fy=0.62, color=AZ),
             C(15.5, 19.0, "ruta", 4.5, fy=0.55), C(19.0, 30, "final", 0.0, fy=0.62, z0=1.0, z1=1.03, vel=0.55)],
      textos=[TT(0.5, 4.9, "¿YA CONOCES", 0.12, 0.045), TT(0.7, 4.9, "VOLTUM?", 0.2, 0.085, degradado=G1, fantasma=True),
              CH(5.1, 8.9, "BICIS ELÉCTRICAS", "leaf", 0.085, color=AZ), CH(5.8, 8.9, "SCOOTERS", "bolt", 0.165), CH(6.5, 8.9, "MINI MOTOS · CUATRIMOTOS", "bolt", 0.245),
              CH(7.2, 8.9, "DRIFT CON LUCES LED", "led", 0.325, color=AZ),
              CH(9.1, 13.6, "APARTADO HASTA 3 MESES", "cal", 0.09), CH(10.9, 13.6, "MESES CON TARJETA DE CRÉDITO", "card", 0.17, color=AZ),
              K(13.8, 18.9, "TIENDAS EN", 0.075), TT(13.9, 18.9, "APIZACO", 0.16, 0.075, degradado=G1), TT(14.4, 18.9, "Y TLAXCO", 0.24, 0.075),
              L3(19.05, 0.085, 0.52, refl=False), TT(19.6, 99, "ESCRÍBENOS POR WHATSAPP", 0.18, 0.036, degradado=G1),
              TJ(19.8, 0.205, 0.24, ["Tiendas en Apizaco y Tlaxco"] + LINEAS)],
      flashes=[[0.9, 0.12, 0.5], [9.0, 0.1, 0.3], [15.5, 0.1, 0.3], [19.0, 0.16, 0.5]], golpes=[19.0],
      sfx=[("zap_intro", 0.0, -14), ("zap_hit", 0.85, -11), ("whoosh2", 4.85, -16), ("whoosh", 8.85, -16), ("whoosh2", 15.35, -16), ("powerup", 18.6, -15), ("subdrop", 19.0, -11)])
    V["shorts"] = dict(W=1080, H=1920, dur=24, musica="energia", vo="yt", vo_t=[1.0, 4.4, 10.0, 18.8], negroInicio=0.75,
      shots=[C(0, 4.3, "rayo", 2.8), C(4.3, 5.6, "ruta", 1.0, z0=1.06, z1=1.12), C(5.6, 6.9, "triciclo", 2.0), C(6.9, 8.2, "ruta", 5.0), C(8.2, 9.6, "rayo", 6.4, color=AZ),
             C(9.6, 12.6, "triciclo", 4.8), C(12.6, 15.6, "carga", 3.0, color=AZ), C(15.6, 18.4, "ruta", 3.0), C(18.4, 24, "final", 0.0, z0=1.0, z1=1.03)],
      textos=[K(1.0, 4.2, "ESTO ES", 0.075), L3(1.1, 0.17, 0.74, t1=4.25),
              TT(4.4, 5.5, "SCOOTERS", 0.17, 0.08, degradado=G1), TT(5.7, 6.8, "MINI MOTOS", 0.17, 0.075), TT(7.0, 8.1, "CUATRIMOTOS", 0.17, 0.065, degradado=G2),
              TT(8.3, 9.5, "DRIFT", 0.15, 0.11, degradado=G1, fantasma=True), CH(8.5, 9.5, "CON LUCES LED", "led", 0.235, color=AZ),
              TT(10.0, 12.5, "APÁRTALA", 0.14, 0.075, degradado=G1), CH(10.4, 12.5, "HASTA 3 MESES", "cal", 0.205),
              CH(12.7, 15.5, "O A MESES CON TARJETA", "card", 0.14, color=AZ),
              TT(15.7, 18.3, "AHORRA", 0.15, 0.085, degradado=G1, fantasma=True), TT(15.9, 18.3, "Y MUÉVETE", 0.235, 0.07),
              *CIERRE(18.4, "VISÍTANOS EN", "APIZACO Y TLAXCO")],
      flashes=[[0.75, 0.3, 1.0], [4.3, 0.1, 0.45], [8.2, 0.1, 0.45], [12.6, 0.1, 0.35], [18.4, 0.16, 0.6]], golpes=[0.75, 18.4],
      sfx=[("zap_hit", 0.7, -8), ("whoosh", 4.15, -15), ("whoosh2", 6.75, -15), ("zap_intro", 8.1, -14), ("riser", 16.5, -17), ("whoosh", 15.45, -16), ("subdrop", 18.4, -10)])
    V["estado"] = dict(W=1080, H=1920, dur=12, musica="energia", vo="wa", vo_t=[0.4, 7.8],
      shots=[C(0, 4.0, "rayo", 3.4, z0=1.0, z1=1.06), C(4.0, 7.4, "ruta", 1.5), C(7.4, 12, "final", 0.0, z0=1.0, z1=1.03)],
      textos=[L3(0.3, 0.13, 0.72, t1=3.9), CH(1.3, 3.9, "VEHÍCULOS ELÉCTRICOS", "bolt", 0.24),
              TT(4.1, 7.3, "APIZACO", 0.13, 0.075, degradado=G1), TT(4.3, 7.3, "Y TLAXCO", 0.205, 0.075),
              *CIERRE(7.4, "RESPONDE ESTE ESTADO", "Y APARTA EL TUYO")],
      flashes=[[0.3, 0.12, 0.6], [4.0, 0.1, 0.4], [7.4, 0.16, 0.6]], golpes=[7.4],
      sfx=[("zap_hit", 0.25, -10), ("whoosh2", 3.9, -15), ("subdrop", 7.4, -10)])
else:
    AC = "#3fb8ff"; NAR, ROSA = "#ff8a1f", "#ff7eb6"
    G1, GN, GR = ["#e3f6ff", "#3fb8ff"], ["#ffe08a", "#ff8a1f"], ["#ffe1ee", "#ff7eb6"]
    LOGO = dict(img="logo", cara=["#eaf8ff", "#8fd8ff", "#1f9ff0", "#0a66b8"], lado="#04203d", glow="#3fb8ff", prof=0.12)
    MARCA_CFG = dict(tel="229 170 8602", red="celmaxxgtide.com", acento=AC, grad=G1, kicker="ESCANEA Y PREGUNTA")
    ASSETS = {"logo": f"{A}/logo_gtide_pro.png", "qr": f"{A}/qr_gtide.png"}
    LINEAS = ["Smartwatch · Audífonos", "Baterías · Bocinas"]
    PREF = "GTIDE"
    def L3(t0, y, w, t1=None, **k): return dict(tipo="logo3d", t0=t0, y=y, w=w, **({"t1": t1} if t1 else {}), **LOGO, **k)
    def CIERRE(t0, l1, l2):  # productos al centro: logo arriba, tarjeta abajo
        return [L3(t0 + 0.05, 0.072, 0.54, refl=False), TT(t0 + 0.5, 99, l1, 0.158, 0.038), TT(t0 + 0.65, 99, l2, 0.2, 0.046, degradado=G1), TJ(t0 + 0.8, 0.775, 0.19, LINEAS)]
    ZAP = []
    V = {}
    V["tiktok"] = dict(W=1080, H=1920, dur=20, musica="energia", vo="tt", vo_t=[0.3, 2.8, 7.2, 10.4, 13.6],
      shots=[C(0, 2.6, "final", 3.4, z0=1.0, z1=1.05), C(2.6, 5.0, "reloj", 1.8, z0=1.0, z1=1.06), C(5.0, 7.0, "reloj", 5.0), C(7.0, 10.2, "pod", 3.0),
             C(10.2, 13.4, "bateria", 0.5, color=ROSA), C(13.4, 16.6, "bocinas", 0.5, color=NAR), C(16.6, 20, "final", 2.6, z0=1.0, z1=1.02)],
      textos=[TT(0.25, 2.5, "TU ESTILO", 0.13, 0.06), TT(0.45, 2.5, "TU MÚSICA", 0.2, 0.075, degradado=G1),
              K(2.8, 6.9, "SMARTWATCH", 0.085), TT(2.9, 6.9, "R8 PRO", 0.185, 0.1, degradado=G1, fantasma=True), CH(3.4, 4.9, "PANTALLA AMOLED", "led", 0.265), CH(5.1, 6.9, "SUMERGIBLE IP68", "drop", 0.265),
              K(7.1, 10.1, "AUDÍFONOS", 0.085), TT(7.2, 10.1, "FUTUER POD", 0.17, 0.07, degradado=G1), CH(7.7, 10.1, "CANCELACIÓN DE RUIDO", "wave", 0.245),
              K(10.3, 13.3, "BATERÍA", 0.085, ROSA), TT(10.4, 13.3, "MULTI X1", 0.18, 0.085, degradado=GR), CH(10.9, 13.3, "CARGA INALÁMBRICA", "bolt", 0.26, color=ROSA),
              K(13.5, 16.5, "BOCINA", 0.085, NAR), TT(13.6, 16.5, "THUNDERBASS MAX", 0.16, 0.05, degradado=GN), CH(14.1, 16.5, "LUCES LED", "led", 0.23, color=NAR),
              *CIERRE(16.6, "TU ESTILO,", "TU MÚSICA")],
      flashes=[[2.6, 0.1, 0.5], [7.0, 0.1, 0.4], [13.4, 0.1, 0.4], [16.6, 0.16, 0.6]], golpes=[0.05, 16.6],
      sfx=[("impacto", 0.0, -10), ("whoosh", 2.45, -14), ("whoosh2", 6.85, -15), ("whoosh", 10.05, -15), ("riser", 14.4, -17), ("whoosh2", 13.25, -15), ("subdrop", 16.6, -10)])
    V["reels"] = dict(W=1080, H=1920, dur=25, musica="premium", vo="ig", vo_t=[0.5, 3.4, 8.2, 12.8, 17.2],
      shots=[C(0, 3.2, "bocinas", 3.6, color=NAR), C(3.2, 5.4, "reloj", 2.2), C(5.4, 8.0, "reloj", 5.0), C(8.0, 12.6, "pod", 1.5),
             C(12.6, 17.0, "bateria", 0.3, color=ROSA), C(17.0, 20.0, "bocinas", 0.0, color=NAR), C(20.0, 25, "final", 1.0, z0=1.0, z1=1.03)],
      textos=[TT(0.6, 3.1, "ASÍ SE VIVE", 0.15, 0.055), TT(0.8, 3.1, "CON G-TiDE", 0.22, 0.07, degradado=G1),
              K(3.4, 7.9, "SMARTWATCH R8 PRO", 0.085), CH(3.9, 7.9, "PANTALLA AMOLED", "led", 0.14), CH(4.9, 7.9, "SUMERGIBLE IP68", "drop", 0.205), CH(6.0, 7.9, "TRADUCTOR", "wave", 0.27),
              K(8.2, 12.5, "FUTUER POD", 0.085), CH(8.7, 12.5, "CANCELACIÓN DE RUIDO", "wave", 0.14), CH(10.2, 12.5, "ESTUCHE CON PANTALLA TÁCTIL", "led", 0.205),
              K(12.8, 16.9, "MULTI X1", 0.085, ROSA), TT(12.9, 16.9, "10000 mAh", 0.175, 0.075, degradado=GR), CH(13.6, 16.9, "CARGA INALÁMBRICA", "bolt", 0.255, color=ROSA),
              K(17.1, 19.9, "THUNDERBASS MAX", 0.085, NAR), TT(17.2, 19.9, "ENLAZA DOS", 0.17, 0.07, degradado=GN), CH(17.7, 19.9, "LUCES LED · IPX6", "led", 0.245, color=NAR),
              *CIERRE(20.0, "TU ESTILO,", "TU MÚSICA")],
      flashes=[[3.2, 0.1, 0.35], [12.6, 0.1, 0.3], [20.0, 0.16, 0.5]], golpes=[20.0],
      sfx=[("impacto", 0.0, -12), ("whoosh2", 3.05, -16), ("whoosh", 7.85, -16), ("whoosh2", 12.45, -16), ("riser", 18.4, -17), ("subdrop", 20.0, -11)])
    V["facebook"] = dict(W=1080, H=1350, dur=30, musica="premium", vo="fb", vo_t=[0.4, 2.5, 9.3, 14.3, 23.0],
      shots=[C(0, 2.4, "final", 3.4, fy=0.5), C(2.4, 9.0, "reloj", 1.0, fy=0.5), C(9.0, 14.0, "pod", 1.0, fy=0.5), C(14.0, 18.2, "bateria", 0.0, fy=0.55, color=ROSA),
             C(18.2, 22.2, "bocinas", 0.5, fy=0.5, color=NAR), C(22.2, 30, "final", 0.0, fy=0.42, z0=1.0, z1=1.02, vel=0.75)],
      textos=[K(0.4, 2.3, "CONOCE LO NUEVO", 0.075), TT(0.5, 2.3, "G-TiDE", 0.16, 0.085, degradado=G1),
              K(2.6, 8.9, "SMARTWATCH R8 PRO", 0.075), CH(3.4, 8.9, "PANTALLA AMOLED 1.43\"", "led", 0.135), CH(4.6, 8.9, "SUMERGIBLE IP68", "drop", 0.215), CH(5.8, 8.9, "NFC · BLUETOOTH 5.2", "bt", 0.295),
              K(9.3, 13.9, "AUDÍFONOS FUTUER POD", 0.075), CH(9.8, 13.9, "CANCELACIÓN DE RUIDO", "wave", 0.135), CH(11.2, 13.9, "ESTUCHE CON PANTALLA TÁCTIL", "led", 0.215),
              CH(12.4, 13.9, "BLUETOOTH 5.3", "bt", 0.295),
              K(14.2, 18.1, "BATERÍA MULTI X1", 0.075, ROSA), CH(14.6, 18.1, "10000 mAh", "bolt", 0.135, color=ROSA), CH(15.8, 18.1, "CARGA INALÁMBRICA", "bolt", 0.215, color=ROSA),
              K(18.3, 22.1, "BOCINA THUNDERBASS MAX", 0.075, NAR), CH(18.6, 22.1, "RESISTE SALPICADURAS · IPX6", "drop", 0.135, color=NAR), CH(19.8, 22.1, "LUCES LED · ENLAZA 2", "led", 0.215, color=NAR),
              L3(22.3, 0.105, 0.46, refl=False), TT(25.7, 99, "PREGUNTA POR ELLOS", 0.36, 0.04, degradado=G1), TJ(25.9, 0.4, 0.23, ["Smartwatch · Audífonos", "Baterías · Bocinas"])], velos=[[25.4, 0.62]],
      flashes=[[2.4, 0.1, 0.35], [14.0, 0.1, 0.3], [22.2, 0.16, 0.5]], golpes=[22.2],
      sfx=[("impacto", 0.0, -12), ("whoosh2", 2.25, -16), ("whoosh", 8.85, -16), ("whoosh2", 13.85, -16), ("whoosh", 18.05, -16), ("subdrop", 22.2, -11)])
    V["shorts"] = dict(W=1080, H=1920, dur=24, musica="energia", vo="yt", vo_t=[1.0, 4.5, 8.8, 19.2], negroInicio=0.75,
      shots=[C(0, 3.2, "reloj", 1.2), C(3.2, 5.5, "reloj", 4.6), C(5.5, 8.2, "pod", 3.0), C(8.2, 11.0, "bateria", 0.4, color=ROSA), C(11.0, 14.0, "bocinas", 0.8, color=NAR),
             C(14.0, 17.0, "bocinas", 5.0, color=NAR), C(17.0, 18.8, "pod", 5.5), C(18.8, 24, "final", 0.8, z0=1.0, z1=1.02)],
      textos=[K(1.0, 3.1, "ESTO ES", 0.075), L3(1.1, 0.17, 0.72, t1=3.2),
              TT(3.3, 5.4, "SUMERGIBLE", 0.16, 0.065, degradado=G1),
              TT(5.6, 8.1, "CANCELACIÓN", 0.15, 0.06), TT(5.8, 8.1, "DE RUIDO", 0.215, 0.07, degradado=G1),
              TT(8.3, 10.9, "CARGA", 0.15, 0.075, degradado=GR), TT(8.5, 10.9, "INALÁMBRICA", 0.225, 0.055),
              TT(11.1, 13.9, "LUCES", 0.15, 0.085, degradado=GN, fantasma=True), TT(11.3, 13.9, "LED", 0.24, 0.11),
              K(14.1, 16.9, "THUNDERBASS MAX", 0.085, NAR), TT(14.2, 16.9, "ENLAZA DOS", 0.17, 0.07, degradado=GN),
              CH(17.1, 18.7, "BLUETOOTH 5.3", "bt", 0.14),
              *CIERRE(18.8, "TU ESTILO,", "TU MÚSICA")],
      flashes=[[0.75, 0.3, 1.0], [3.2, 0.1, 0.45], [8.2, 0.1, 0.4], [11.0, 0.1, 0.45], [18.8, 0.16, 0.6]], golpes=[0.75, 18.8],
      sfx=[("impacto", 0.7, -8), ("whoosh", 3.05, -15), ("whoosh2", 8.05, -15), ("riser", 9.4, -17), ("whoosh", 13.85, -16), ("subdrop", 18.8, -10)])
    V["estado"] = dict(W=1080, H=1920, dur=12, musica="energia", vo="wa", vo_t=[0.3, 8.0],
      shots=[C(0, 1.6, "reloj", 2.6), C(1.6, 3.0, "pod", 3.8), C(3.0, 4.2, "bateria", 0.6, color=ROSA), C(4.2, 7.6, "bocinas", 0.4, color=NAR), C(7.6, 12, "final", 1.6, z0=1.0, z1=1.02)],
      textos=[TT(0.3, 1.5, "RELOJES", 0.16, 0.07, degradado=G1), TT(1.7, 2.9, "AUDÍFONOS", 0.16, 0.065, degradado=G1), TT(3.1, 4.1, "BATERÍAS", 0.16, 0.07, degradado=GR),
              TT(4.3, 7.5, "BOCINAS", 0.16, 0.075, degradado=GN), CH(4.6, 7.5, "LUCES LED", "led", 0.235, color=NAR),
              *CIERRE(7.6, "RESPONDE ESTE ESTADO", "Y PREGUNTA POR EL TUYO")],
      flashes=[[1.6, 0.08, 0.3], [4.2, 0.1, 0.4], [7.6, 0.16, 0.6]], golpes=[7.6],
      sfx=[("impacto", 0.0, -11), ("whoosh2", 4.05, -15), ("subdrop", 7.6, -10)])

SFX = {n: f"{FS}/{n}.mp3" for n in ["impacto", "subdrop", "subdrop2", "riser", "whoosh", "whoosh2"]}
SFX.update(dict(ZAP))

def construir(nombre, v, solo=None):
    print(f"== {MARCA} {nombre} ==", flush=True)
    W, H, D = v["W"], v["H"], v["dur"]; d = f"{OUT}/{nombre}"; os.makedirs(d, exist_ok=True)
    env = json.load(open(f"{AU}/env_{v['musica']}.json"))
    cfg = dict(W=W, H=H, dur=D, env=env["env"], beats=env["beats"], assets=ASSETS, meta={}, marca=MARCA_CFG, shots=v["shots"], textos=v["textos"],
               flashes=v["flashes"], golpes=v.get("golpes", []), velos=v.get("velos", []), negroInicio=v.get("negroInicio"))
    json.dump(cfg, open(f"{d}/cfg.json", "w"))
    if solo:
        run(["node", f"{T}/grabar3.js", f"{T}/render3.html", f"{d}/cfg.json", f"{d}/chk", *solo]); return
    run(["node", f"{T}/grabar3.js", f"{T}/render3.html", f"{d}/cfg.json", f"{d}/video_mudo.mp4"])
    ai = ["-i", f"{AU}/musica_{v['musica']}.mp3"]; af = [f"[0:a]atrim=0:{D},asetpts=N/SR/TB,afade=t=out:st={D - 1.6}:d=1.6,highpass=f=35,loudnorm=I=-16:TP=-2[mus]"]
    voz, efx, k = [], [], 1
    for i, t0 in enumerate(v["vo_t"]):
        ai += ["-i", f"{AU}/vo/{v['vo']}{i + 1}.wav"]; ms = int(t0 * 1000); af.append(f"[{k}:a]adelay={ms}|{ms}[v{k}]"); voz.append(f"[v{k}]"); k += 1
    for nombre_s, t0, gain in v["sfx"]:
        ai += ["-i", SFX[nombre_s]]; ms = int(t0 * 1000); af.append(f"[{k}:a]loudnorm=I={gain - 6}:TP=-2,adelay={ms}|{ms}[s{k}]"); efx.append(f"[s{k}]"); k += 1
    af.append("".join(voz) + f"amix=inputs={len(voz)}:normalize=0,apad=whole_dur={D},atrim=0:{D}[voz]")
    af.append("".join(efx) + f"amix=inputs={len(efx)}:normalize=0,apad=whole_dur={D},atrim=0:{D}[efx]")
    af.append("[voz]asplit=2[vk][vm];[mus][vk]sidechaincompress=threshold=0.03:ratio=5:attack=8:release=350:makeup=1[md];"
              "[md][vm][efx]amix=inputs=3:normalize=0,highpass=f=30,loudnorm=I=-14:TP=-1:LRA=9[a]")
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *ai, "-filter_complex", ";".join(af), "-map", "[a]", "-ar", "44100", "-ac", "2", f"{d}/audio.wav"])
    final = f"{OUT}/{PREF}_{nombre}.mp4"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", f"{d}/video_mudo.mp4", "-i", f"{d}/audio.wav", "-map", "0:v", "-map", "1:a",
         "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", final])
    print("listo", final, round(dur(final), 2), flush=True)

solo = sys.argv[4:] or None
for nombre, v in V.items():
    if QUE in ("todas", nombre): construir(nombre, v, solo)
