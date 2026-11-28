#!/usr/bin/env python3
"""Voces y musica para VOLTUM y G-TiDE (solo datos confirmados). Key via proxy."""
import json, subprocess, os, sys
from concurrent.futures import ThreadPoolExecutor
OUT = sys.argv[1]
def post(url, body, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 5000: return
    r = subprocess.run(["curl", "-s", "-o", dest, "-w", "%{http_code}", "-X", "POST", url, "-H", "Content-Type: application/json",
                        "--data-binary", json.dumps(body)], capture_output=True, text=True)
    ok = r.stdout.strip() == "200"; print(("OK    " if ok else "FALLO ") + dest[len(OUT):], "" if ok else open(dest, "rb").read()[:200], flush=True)
VOCES = {"xaisus": "n6alIoZSlCqcsDWqROnW", "ale": "yUdDEHhLHqO1mgoIOV5o", "chris": "dI0RrgrxoUdAtlJhJuTZ", "zabra": "9XaoraKgpXhItOQktYsV", "eduardo": "JjHBC66wF58p4ogebCNA"}
def tts(voz, texto, dest):
    post(f"https://api.elevenlabs.io/v1/text-to-speech/{VOCES[voz]}?output_format=mp3_44100_192",
         {"text": texto, "model_id": "eleven_v4", "voice_settings": {"stability": 0.5, "similarity_boost": 0.8}}, dest)
G = {"voltum": {
 "tt": ("xaisus", ["¡Siente la energía!", "Scooters, bicis eléctricas, mini motos y cuatrimotos.", "Muévete por tu ciudad... sin gasolina.",
                   "Apártala y págala hasta en tres meses.", "Voltum, en Apizaco y Tlaxco. ¡Ahorra y muévete!"]),
 "ig": ("ale", ["Tu ciudad se ve distinta... en eléctrico.", "En Voltum tenemos scooters, bicis eléctricas, mini motos, cuatrimotos y drift con luces LED.",
                "Para el trabajo, el mercado... o para pasear.", "Y la cargas en casa, en un enchufe normal.", "Visítanos en Apizaco y Tlaxco. ¡Ahorra y muévete!"]),
 "fb": ("chris", ["¿Ya conoces Voltum?", "Bicis eléctricas, scooters, mini motos, cuatrimotos y drift con luces LED.",
                  "Apártala y págala hasta en tres meses, o llévatela a meses con tarjeta de crédito.", "Tenemos tiendas en Apizaco y en Tlaxco.",
                  "Escríbenos al WhatsApp: dos, cuatro, uno... tres, tres, nueve... uno, cinco, siete, cuatro."]),
 "yt": ("zabra", ["Esto... es Voltum.", "Scooters. Mini motos. Cuatrimotos. Drift con luces LED.", "Apártala hasta en tres meses... o a meses con tarjeta.", "¡Voltum! Ahorra y muévete."]),
 "wa": ("eduardo", ["Voltum: vehículos eléctricos en Apizaco y Tlaxco.", "Responde este estado y aparta el tuyo."]),
}, "gtide": {
 "tt": ("xaisus", ["Tu estilo... tu música.", "Reloj R8 PRO: pantalla AMOLED y sumergible.", "Audífonos Fiúcher Pod, con cancelación de ruido.",
                   "Batería Multi Equis Uno, con carga inalámbrica.", "Y bocina Tánder Bass Max, con luces LED. ¡Yi Taid!"]),
 "ig": ("ale", ["Así se vive... con Yi Taid.", "El R8 PRO: pantalla AMOLED, sumergible y con traductor.", "Los Fiúcher Pod: cancelación de ruido y un estuche con pantalla táctil.",
                "La Multi Equis Uno: diez mil miliamperios y carga inalámbrica.", "Y la Tánder Bass Max enlaza dos bocinas. Yi Taid: tu estilo, tu música."]),
 "fb": ("chris", ["Conoce lo nuevo de Yi Taid.", "Smartwatch R8 PRO: pantalla AMOLED, sumergible IP sesenta y ocho, y NFC.",
                  "Audífonos Fiúcher Pod, con cancelación de ruido y estuche con pantalla táctil.",
                  "Batería Multi Equis Uno de diez mil miliamperios, con carga inalámbrica. Y bocina Tánder Bass Max, resistente a salpicaduras.",
                  "Pregunta por ellos al WhatsApp: dos, dos, nueve... uno, siete, cero... ocho, seis, cero, dos."]),
 "yt": ("zabra", ["Esto... es Yi Taid.", "Reloj sumergible. Audífonos con cancelación de ruido.", "Carga inalámbrica. Bocinas con luces LED.", "Yi Taid: tu estilo, tu música."]),
 "wa": ("eduardo", ["Yi Taid: relojes, audífonos, baterías y bocinas.", "Responde este estado y pregunta por el tuyo."]),
}}
MUS = {
 ("voltum", "energia"): "High-energy electro house with electric zaps and crackling synth bass, 126 BPM, punchy four-on-the-floor kick, buzzing saw leads, risers and big drops, feels like lightning and speed, modern and bold, starts with a big hit, instrumental only, no vocals, loud clean mix for phone speakers.",
 ("voltum", "premium"): "Cinematic modern electronic for an electric vehicle commercial, 112 BPM, warm pulsing synth bass, airy pads, crisp drums, golden-hour optimistic mood, smooth and premium, builds to an uplifting drop, instrumental only, no vocals.",
 ("gtide", "energia"): "Trendy upbeat electronic pop for a tech gadgets ad, 122 BPM, bouncy sub bass, crisp claps, glossy synth plucks, catchy confident energy, starts with a bass hit, instrumental only, no vocals, loud clean mix for phone speakers.",
 ("gtide", "premium"): "Sleek minimal premium electronic for a flagship tech launch film, 104 BPM, deep soft sub bass, shimmering arpeggios, elegant and modern like a luxury watch commercial, subtle builds, instrumental only, no vocals.",
}
jobs = []
for marca, gs in G.items():
    for k, (voz, lineas) in gs.items():
        for i, t in enumerate(lineas): jobs.append((tts, voz, t, f"{OUT}/{marca}/{k}{i+1}.mp3"))
for (marca, nom), p in MUS.items():
    jobs.append((post, "https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192", {"prompt": p, "music_length_ms": 40000, "force_instrumental": True}, f"{OUT}/{marca}/musica_{nom}.mp3"))
with ThreadPoolExecutor(4) as ex: list(ex.map(lambda j: j[0](*j[1:]), jobs))
print("fin")
