"""Git'in kaydedeceği ağaç ve göndereceği commit için yerel yayın kontrolleri."""
import argparse
import base64
from datetime import date, datetime, timedelta
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from zoneinfo import ZoneInfo

IST = ZoneInfo("Europe/Istanbul")
FIRST = date(2026, 12, 18)
MAIN = "refs/heads/main"
WORKFLOWS = {"apk": "build-android-apk.yml", "edge": "deploy-edge-functions.yml"}


def window(day):
    return FIRST if day <= FIRST else day + timedelta(days=(FIRST-day).days % 4)


def today():
    return datetime.now(IST).date()


def check_day(reason):
    day = today()
    if not reason and window(day) != day:
        sys.exit(f"Normal yayın günü {window(day):%d.%m.%Y}. Acil yayın için --urgent ile gerekçe girin.")


def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()


def version(ref):
    return int(re.search(r'CACHE_NAME = "vitalarc-shell-v(\d+)"', git("show", ref+":sw.js"))[1])


def verify_tree(ref):
    # Çalışma klasöründeki kısmi düzenlemeler test sonucunu değiştirmesin.
    with tempfile.TemporaryDirectory(prefix="vitalarc-check-") as folder:
        archive = Path(folder)/"tree.tar"
        subprocess.run(["git","archive","--format=tar","-o",archive,ref],check=True)
        subprocess.run(["tar","-xf",archive,"-C",folder],check=True)
        env = os.environ.copy()
        for key in git("rev-parse","--local-env-vars").splitlines():
            env.pop(key,None)
        print(f"VitalArc · {ref[:12]} test ediliyor",flush=True)
        subprocess.run(["npm","run","test:release"],cwd=folder,env=env,check=True)


def commit():
    tree = git("write-tree")
    paths = git("diff","--no-renames","--name-only","HEAD",tree).splitlines()
    if any(p == "index.html" or p.endswith((".js",".css")) for p in paths):
        if version(tree) != version("HEAD")+1:
            sys.exit("Ön yüz sürümünü sw.js ve app-updater.js içinde bir artırın.")
    verify_tree(tree)
    if git("write-tree") != tree:
        sys.exit("Test sırasında Git dizini değişti. Commit'i tekrar deneyin.")


def approve(sha, scope, reason):
    check_day(reason)
    mode = "ACİL · "+reason if reason else "Normal yayın"
    message = f"{mode}\n{today():%d.%m.%Y} · İstanbul\nWeb v{version(sha)} · {sha[:12]}\n\n{scope}\n\nTestler geçti. Bu kapsamı canlıya yayınlayayım mı?"
    result = subprocess.run(["/usr/bin/osascript","scripts/approve.applescript",message],
                            text=True,capture_output=True)
    if result.returncode or result.stdout.strip() != "Yayınla":
        sys.exit("Mac onayı alınamadı, yayın durdu.")
    check_day(reason)


def pre_push(lines):
    updates = [line.split() for line in lines if line.strip()]
    if not updates:
        return
    reason = os.environ.get("VITALARC_URGENT_REASON","").strip()
    live = any(row[2] == MAIN for row in updates)
    if live:
        if len(updates) != 1:
            sys.exit("main tek başına gönderilmeli.")
        _, sha, _, old = updates[0]
        if not old.strip("0") or not sha.strip("0"):
            sys.exit("main oluşturma veya silme bu akışta kapalı.")
        subprocess.run(["git","merge-base","--is-ancestor",old,sha],check=True)
        check_day(reason)
    for sha in dict.fromkeys(row[1] for row in updates):
        if sha.strip("0"):
            verify_tree(sha)
    if live:
        count = git("rev-list","--count",old+".."+sha)
        paths = git("diff","--name-only",old,sha).splitlines()
        scope = f"Web / Pages · main · {count} commit · {len(paths)} dosya\nAPK, Edge ve SQL yayımlanmaz."
        if len(paths) <= 10:
            scope += "\n"+"\n".join(paths)
        approve(sha,scope,reason)


def payload(kind, sha, inputs):
    return json.dumps([kind,sha,inputs],sort_keys=True,separators=(",",":")).encode()


def dispatch(kind, options, reason):
    check_day(reason)
    sha = git("ls-remote","origin",MAIN).split()[0]
    if sha != git("rev-parse","origin/main"):
        sys.exit("Uzak main değişti. Önce güncel farkları inceleyin.")
    workflow = git("show",sha+":.github/workflows/"+WORKFLOWS[kind])
    if "scripts/release.py verify "+kind not in workflow:
        sys.exit("Uzak main henüz yeni onay akışını içermiyor.")
    verify_tree(sha)
    if kind == "apk":
        scope = "APK · "+(options["version_name"] or "1.0.<Actions çalışma numarası>")+" · "+options["notify_level"]
        if options["release_notes"]:
            scope += "\n"+options["release_notes"][:300]
    else:
        scope = "Edge · "+options["function_name"]
    approve(sha,scope+"\nKaynak: GitHub main",reason)
    inputs = dict(options, approved_at=str(int(time.time())), mode="urgent" if reason else "normal")
    signature = subprocess.check_output(["openssl","dgst","-sha256","-sign",
        Path.home()/".local/vitalarc/release.pem"],input=payload(kind,sha,inputs))
    inputs["approval"] = base64.b64encode(signature).decode()
    subprocess.run(["gh","workflow","run",WORKFLOWS[kind],"--ref","main","--json"],
                   input=json.dumps(inputs),text=True,check=True)


def verify_dispatch(kind):
    inputs = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())["inputs"]
    signature = base64.b64decode(inputs.pop("approval"),validate=True)
    if kind == "apk":
        inputs.setdefault("version_name","")
        inputs.setdefault("release_notes","")
    issued = int(inputs["approved_at"])
    if os.environ["GITHUB_REF"] != MAIN or os.environ["GITHUB_RUN_ATTEMPT"] != "1" or not 0 <= time.time()-issued <= 1800:
        sys.exit("Geçerli bir main yayın onayı gerekli.")
    day = datetime.fromtimestamp(issued,IST).date()
    if inputs["mode"] != "urgent" and (window(day) != day or today() != day):
        sys.exit("Yayın penceresi kapalı.")
    with tempfile.NamedTemporaryFile() as f:
        f.write(signature)
        f.flush()
        subprocess.run(["openssl","dgst","-sha256","-verify",".github/release-public.pem",
                        "-signature",f.name],input=payload(kind,os.environ["GITHUB_SHA"],inputs),check=True)


def main():
    command = sys.argv[1]
    if command == "pre-commit":
        return commit()
    if command == "pre-push":
        return pre_push(sys.stdin)
    if command == "verify":
        return verify_dispatch(sys.argv[2])
    if command == "status":
        day = window(today())
        print("İstanbul ·", today(), "· Normal yayın günleri", *(day+timedelta(days=i*4) for i in range(4)))
        print(git("log","--oneline","origin/main..HEAD") or "Bekleyen commit yok.")
        return
    parser = argparse.ArgumentParser()
    parser.add_argument("--urgent",default="",help="Acil yayın gerekçesi")
    if command == "apk":
        parser.add_argument("--version",default="")
        parser.add_argument("--notes",default="")
        parser.add_argument("--notify",choices=["routine","important"],default="routine")
    if command == "edge":
        parser.add_argument("--function",choices=["all"]+[p.parent.name for p in Path("supabase/functions").glob("*/index.ts")],required=True)
    args = parser.parse_args(sys.argv[2:])
    reason = args.urgent.strip()
    if "--urgent" in sys.argv and not reason:
        sys.exit("Acil yayın için gerekçe gerekli.")
    if command == "web":
        if git("config","--get","core.hooksPath") != ".githooks" or not os.access(".githooks/pre-push",os.X_OK):
            sys.exit("Git kancaları etkin değil.")
        check_day(reason)
        subprocess.run(["git","push","origin","HEAD:"+MAIN],check=True,
                       env=dict(os.environ,VITALARC_URGENT_REASON=reason))
    elif command == "apk":
        if args.version and not re.fullmatch(r"v?\d+\.\d+\.\d+",args.version):
            sys.exit("APK sürümü için x.y.z kullanın.")
        dispatch(command,dict(notify_level=args.notify,version_name=args.version,release_notes=args.notes),reason)
    elif command == "edge":
        dispatch(command,dict(function_name=args.function),reason)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
