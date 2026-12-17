#!/usr/bin/env python3
"""Yerel cihaz testi APK'sı: build-android-apk.yml adımlarını (imza/Firebase/yayın hariç) ayrı klasörde çalıştırır,
paket adına .devicetest ekler ve web yerine hatırlatma test sayfasını gömer. Canlıya hiçbir şey göndermez.
Kullanım: python3 scripts/local/devicetest/build.py → ~/.local/vitalarc/devicetest/.../app-debug.apk
Emülatör: ~/Library/Android/sdk/emulator/emulator -avd VitalArc_Pixel7_API34; kurulum: adb install -r <apk>"""
import json, os, re, shutil, subprocess, sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
HOME = Path.home() / ".local/vitalarc"
OUT = HOME / "devicetest"
HARNESS = Path(__file__).parent / "www"
WF = (REPO / ".github/workflows/build-android-apk.yml").read_text()

RUN_STEPS = [
    "Prepare web bundle (www)",
    "Add Android Capacitor platform",
    "Generate notification sounds",
    "Configure Firebase and Gradle dependencies",
    "Update AndroidManifest.xml with permissions, share intents, FCM and receivers",
    "Write native Android notification, FCM, alarm and share classes",
    "Write home screen widget (Kısayollarım — son görüntü)",
    "Write silent update installer (PackageInstaller session)",
]


def step_script(name):
    lines = WF.splitlines()
    start = next(i for i, l in enumerate(lines) if l.strip() == f"- name: {name}")
    i = start + 1
    while not lines[i].strip().startswith("run:"):
        i += 1
    run = lines[i]
    indent = len(run) - len(run.lstrip())
    if run.strip() != "run: |":
        return run.strip()[4:].strip()
    body = []
    for l in lines[i + 1:]:
        if l.strip() and len(l) - len(l.lstrip()) <= indent:
            break
        body.append(l)
    pad = min(len(l) - len(l.lstrip()) for l in body if l.strip())
    return "\n".join(l[pad:] for l in body)


def sh(cmd, **kw):
    print("$", cmd.splitlines()[0][:100], flush=True)
    env = {**os.environ, "GOOGLE_SERVICES_JSON_B64": "", "CI": "1"}
    subprocess.run(["bash", "-e", "-c", cmd], cwd=OUT, check=True, env=env, **kw)


if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)
subprocess.run(f"git -C {REPO} archive HEAD | tar -x -C {OUT}", shell=True, check=True)
shutil.copytree(HOME / "android-check/node_modules", OUT / "node_modules", symlinks=True)

for name in RUN_STEPS:
    if name == "Add Android Capacitor platform":
        # Test uygulaması: canlı siteyi değil gömülü test sayfasını açar.
        cfg = json.loads((OUT / "capacitor.config.json").read_text())
        cfg.pop("server", None)
        cfg["appName"] = "VitalArc Cihaz Testi"
        (OUT / "capacitor.config.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=2))
        shutil.rmtree(OUT / "www")
        shutil.copytree(HARNESS, OUT / "www")
    sh(step_script(name))
    if name == "Generate notification sounds":
        # Simge adımı Linux sudo/rsvg ister: önceki yerel doğrulama ortamının kaynakları kullanılır.
        src = HOME / "android-check/android/app/src/main/res"
        dst = OUT / "android/app/src/main/res"
        for d in src.iterdir():
            if d.name.startswith(("mipmap", "drawable", "values")):
                shutil.copytree(d, dst / d.name, dirs_exist_ok=True)

gradle = OUT / "android/app/build.gradle"
g = gradle.read_text()
g = re.sub(r"versionCode\s+\d+", "versionCode 173", g, count=1)
g = re.sub(r'versionName\s+"[^"]*"', 'versionName "1.0.73"', g, count=1)
g = g.replace("buildTypes {", 'buildTypes {\n        debug {\n            applicationIdSuffix ".devicetest"\n            versionNameSuffix "-devicetest"\n        }', 1)
gradle.write_text(g)
sh("npx cap sync android")
strings = OUT / "android/app/src/main/res/values/strings.xml"
strings.write_text(re.sub(r'(name="(?:app_name|title_activity_main)">)[^<]*', r"\1VitalArc Test", strings.read_text()))
sh("cd android && chmod +x gradlew && ./gradlew --no-daemon -q assembleDebug")
apk = OUT / "android/app/build/outputs/apk/debug/app-debug.apk"
print("APK:", apk, apk.stat().st_size)
