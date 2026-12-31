"""Depo kökünden npm run check, doctor ve test:edge."""
from collections import Counter
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile


def run(*args, **kwargs):
    subprocess.run(args, check=True, **kwargs)


def doctor():
    missing = []
    for tool in "node npm npx python3 deno supabase docker colima java adb".split():
        location = shutil.which(tool)
        print(tool, location or "bulunamadı")
        if not location:
            missing.append(tool)
    if not Path("/Applications/Google Chrome.app").exists():
        missing.append("Chrome (/Applications)")
    if missing:
        sys.exit("Eksik araçlar: " + ", ".join(missing))
    run("node", "-e", """
        for (const name of ['playwright', process.env.PGLITE_PATH || '@electric-sql/pglite', '@capacitor/cli/package.json'])
          console.log(require.resolve(name));
        if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Node 24+ gerekli');
    """)


def check():
    files = sorted(Path(".").glob("*.js"))
    jsc = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")
    if jsc.exists():
        run(jsc, "-e", "for (const file of arguments) checkSyntax(file)", "--", *files)
    else:
        for file in files:
            run("node", "--check", file)
    html = Path("index.html").read_text()
    js = "\n".join(file.read_text() for file in files)
    ids = Counter(re.findall(r"""\sid=["']([^"']+)["']""", html))
    dynamic = set(re.findall(r"""(?:\s|\.)id\s*=\s*["']([\w:-]+)["']""", js))
    refs = set(re.findall(r"""getElementById\(\s*["']([\w:-]+)["']\s*\)""", js))
    duplicates = sorted(key for key, count in ids.items() if count > 1)
    missing = sorted(refs - ids.keys() - dynamic)
    if duplicates or missing:
        sys.exit(f"Tekrarlanan id: {duplicates}, bulunamayan id: {missing}")
    print(f"{len(files)} JS, {len(ids)} HTML id, {len(refs)} sabit JS başvurusu geçti.")
    with tempfile.TemporaryDirectory() as folder:
        run(sys.executable, Path("scripts/prepare_android_web.py").resolve(), cwd=folder)


def edge():
    for file in sorted(Path("supabase/functions").rglob("*.ts")):
        run("node", "--disable-warning=ExperimentalWarning", "-e", """
            const source = require('node:fs').readFileSync(process.argv[1], 'utf8');
            const input = require('node:module').stripTypeScriptTypes(source);
            require('node:child_process').execFileSync(process.execPath,
              ['--check', '--input-type=module'], {input, stdio: ['pipe','inherit','inherit']});
        """, file)
    for test in ("account-engine", "ai-consent", "daily-insight", "fresh-challenge-rounds", "fresh-push", "feedback-triage",
                 "fresh-sport-engine", "heart-rate-engine", "hq-admin", "hq-summary", "manual-biometrics", "measurement-engine", "morning-report-engine", "notif-rules", "sleep-nap-engine", "speed-power-engine"):
        run("node", f"tests/{test}.cjs")


if __name__ == "__main__":
    {"doctor": doctor, "check": check, "edge": edge}[sys.argv[1] if len(sys.argv) > 1 else "check"]()
