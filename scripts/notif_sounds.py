"""VitalArc bildirim sesleri: kendi ürettiğimiz kısa tonlar (lisans gerekmez).

APK derlemesinde `res/raw` klasörüne WAV olarak yazılır; depoya ikili dosya girmez.
Kullanım: python3 scripts/notif_sounds.py <hedef_klasör>
"""
import math
import struct
import sys
import wave
from pathlib import Path

RATE = 22050


def tone(freq, dur, vol=0.6, attack=0.008, decay=6.0, glide=0.0):
    """Tek nota: kısa yükselme + üstel sönüm; glide > 0 ise frekans süre boyunca kayar."""
    n = int(RATE * dur)
    out, phase = [], 0.0
    for i in range(n):
        t = i / RATE
        f = freq + glide * (t / dur)
        phase += 2 * math.pi * f / RATE
        env = min(1.0, t / attack) * math.exp(-decay * t)
        # Hafif ikinci harmonik: telefon hoparlöründe daha net duyulur.
        out.append(vol * env * (math.sin(phase) + 0.25 * math.sin(2 * phase)) / 1.25)
    return out


def rest(dur):
    return [0.0] * int(RATE * dur)


SOUNDS = {
    # Kritik sağlık: iki tonlu, üç kez yükselen uyarı (~1,3 sn) — kaçırılmaz ama siren değil.
    "va_critical": sum(([*tone(880, 0.16, 0.75, decay=3), *tone(1175, 0.2, 0.75, decay=3), *rest(0.09)] for _ in range(3)), []),
    # İlaç: iki notalı yumuşak zil (Do–Mi), tanıdık bir hatırlatma.
    "va_meds": [*tone(1047, 0.32, 0.6, decay=5), *tone(1319, 0.5, 0.6, decay=4)],
    # Ölçüm: tek, kısa ve yumuşak ton.
    "va_measure": tone(784, 0.35, 0.5, decay=9),
    # Mücadele: yukarı kayan kısa "pop".
    "va_challenge": tone(660, 0.14, 0.55, decay=14, glide=520),
}


def write(path, samples):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, s)) * 32767)) for s in [*samples, *rest(0.05)]))


if __name__ == "__main__":
    target = Path(sys.argv[1])
    target.mkdir(parents=True, exist_ok=True)
    for name, samples in SOUNDS.items():
        write(target / f"{name}.wav", samples)
        print(f"{name}.wav {len(samples) / RATE:.2f} sn")
