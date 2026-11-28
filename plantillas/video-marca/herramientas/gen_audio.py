#!/usr/bin/env python3
"""Audio campaña heysong AURA para CEL MAXX: musica original, locuciones y efectos. Key via proxy."""
import json, subprocess, os, sys
OUT = sys.argv[1]
def post(url, body, dest):
    r = subprocess.run(["curl", "-s", "-o", dest, "-w", "%{http_code}", "-X", "POST", url, "-H", "Content-Type: application/json",
                        "--data-binary", json.dumps(body)], capture_output=True, text=True)
    ok = r.stdout.strip() == "200"; print(("OK    " if ok else "FALLO ") + os.path.basename(dest), "" if ok else open(dest, "rb").read()[:200], flush=True)
VOCES = {"xaisus": "n6alIoZSlCqcsDWqROnW", "ale": "yUdDEHhLHqO1mgoIOV5o", "chris": "dI0RrgrxoUdAtlJhJuTZ", "zabra": "9XaoraKgpXhItOQktYsV"}
def tts(voz, texto, dest, estab=0.5):
    post(f"https://api.elevenlabs.io/v1/text-to-speech/{VOCES[voz]}?output_format=mp3_44100_192",
         {"text": texto, "model_id": "eleven_v4", "voice_settings": {"stability": estab, "similarity_boost": 0.8}}, dest)
G = {
 "tt": ("xaisus", ["¿Listo para encender la fiesta?", "Bocina Jéisong AURA: cuarenta watts con Bass Boost.", "Karaoke con micrófono inalámbrico... y luces LED.",
                   "¿Más sonido? Enlaza dos con TWS.", "Pregunta precio y disponibilidad. Pide la tuya en Cel Max."]),
 "ig": ("ale", ["Así suena la fiesta.", "Nueva Jéisong AURA. Cuarenta watts, Bass Boost y Bluetooth cinco punto tres.",
                "Luces LED que se mueven con tu música... y karaoke con micrófono inalámbrico.", "Enlaza dos con TWS y llena todo el lugar.",
                "Estrena el sonido de tus fiestas. Pide la tuya en Cel Max."]),
 "fb": ("chris", ["Llegaron a Cel Max las bocinas Jéisong AURA.", "Cuarenta watts con Bass Boost, Bluetooth cinco punto tres, luces LED y karaoke con micrófono inalámbrico.",
                  "Y con TWS, enlazas dos bocinas para más sonido.", "Vendemos por mayoreo y menudeo, con garantía y envíos a toda la República.",
                  "Pregunta por el precio en WhatsApp: dos, dos, cero... siete, siete, siete... cuatro, ocho, ocho, cinco."]),
 "yt": ("zabra", ["Esto... es Jéisong AURA.", "Cuarenta watts. Bass Boost. Luces LED.", "Karaoke con micrófono inalámbrico... y TWS para enlazar dos.", "La fiesta empieza en Cel Max."]),
 "wa": ("ale", ["Jéisong AURA: cuarenta watts, karaoke y luces LED.", "Responde este estado y pide la tuya."]),
}
for k, (voz, lineas) in G.items():
    for i, t in enumerate(lineas): tts(voz, t, os.path.join(OUT, f"{k}{i+1}.mp3"))
post("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192", {"prompt": "Festive modern Latin house with cumbia percussion, 124 BPM, four-on-the-floor kick, deep punchy sub bass, bright synth stabs, claps and shakers, end-of-year party energy, catchy and confident, starts with a big bass hit, instrumental only, no vocals, clean loud mix that sounds great on phone speakers.", "music_length_ms": 40000, "force_instrumental": True}, os.path.join(OUT, "musica_fiesta.mp3"))
post("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_192", {"prompt": "Sleek premium electronic pop for a tech product commercial, 118 BPM, deep warm sub bass drops, crisp claps, shimmering synth arpeggios, subtle festive bells, modern and elegant like a flagship launch film, builds and drops, instrumental only, no vocals.", "music_length_ms": 40000, "force_instrumental": True}, os.path.join(OUT, "musica_premium.mp3"))
