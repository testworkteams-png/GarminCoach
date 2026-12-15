"""APK içine girecek web dosyalarını PWA ile aynı listeden hazırla."""
import re
from pathlib import Path
from shutil import copy2, copytree

root = Path(__file__).resolve().parents[1]
target = Path("www")
sw = (root / "sw.js").read_text()
shell = sw.split("const SHELL_ASSETS = [", 1)[1].split("];", 1)[0]
assets = set(re.findall(r'"\./([^"]+)"', shell))
html = (root / "index.html").read_text()
refs = set(re.findall(r'(?:src|href)="(?:\./)?([\w./-]+\.(?:js|css|svg|json))"', html))
missing = (refs | {"index.html", "fresh.js", "fresh.css", "manifest.json"}) - assets
if missing:
    raise SystemExit(f"PWA listesinde eksik dosyalar: {sorted(missing)}")
version = re.search(r'CACHE_NAME = "vitalarc-shell-(v\d+)"', sw)[1]
if f'WEB_BUILD_VERSION = "{version}"' not in (root / "app-updater.js").read_text():
    raise SystemExit("Web ve kabuk sürümleri farklı.")
target.mkdir(exist_ok=True)
for name in sorted(assets | {"sw.js"}):
    if name.startswith("vendor/"):
        continue
    if not re.fullmatch(r"[\w.-]+\.(?:js|html|css|json|svg)", name):
        raise SystemExit(f"Beklenmeyen dosya: {name}")
    copy2(root / name, target / name)
copytree(root / "vendor", target / "vendor", dirs_exist_ok=True)
for name in assets | {"sw.js", "vendor/pdfjs/pdf.min.mjs", "vendor/pdfjs/pdf.worker.min.mjs"}:
    if (root / name).read_bytes() != (target / name).read_bytes():
        raise SystemExit(f"Paket uyuşmazlığı: {name}")
print(f"Android web paketi {version} · {len(assets)} kabuk dosyası, sw.js ve vendor doğrulandı.")
