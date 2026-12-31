"""Sadece bu Mac'teki Colima ve Supabase. Uzak URL, proje veya anahtar kabul etmez."""
import http.client
import json
import os
from pathlib import Path
import secrets
import subprocess
import sys
from schema import schema

home = Path.home()
local = home / ".local/vitalarc/local"
accounts = local / "accounts.json"
api = "http://127.0.0.1:54321"
brands = ["garmin", "samsung", "fitbit"]
os.environ.pop("DOCKER_CONTEXT", None)
os.environ["DOCKER_HOST"] = f"unix://{home}/.colima/default/docker.sock"
os.umask(0o077)


def sql(source):
    cmd = ["docker", "exec", "-i", "supabase_db_vitalarc-local", "psql", "-XqAt",
           "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"]
    return subprocess.run(cmd, input="set client_min_messages=warning;\n"+source, text=True,
                          stdout=subprocess.PIPE, check=True).stdout.strip()


def keys():
    output = subprocess.check_output(["supabase", "status", "-o", "env"], cwd=local, text=True)
    values = {k: v.strip('"') for k, v in (line.split("=", 1) for line in output.splitlines() if "=" in line)}
    if values.get("API_URL") != api or '"project_id": "vitalarc-local"' not in (local/"supabase/config.jsonc").read_text():
        sys.exit("Yerel Supabase doğrulanamadı.")
    return {f"SUPABASE_{k}": values[k] for k in ("ANON_KEY", "SERVICE_ROLE_KEY")} | {"SUPABASE_URL": api}


def setup():
    env = keys()
    ddl = "".join(schema())
    daily = Path("scripts/local/daily.sql").read_text()
    if sql("select to_regclass('public.athlete_settings') is not null") == "t":
        if not accounts.exists() or sql("select count(*) from public.athlete_settings") != "3":
            sys.exit("Yerel tablolar mevcut. Otomatik silme veya üzerine yazma yapılmadı.")
        for table, file in (("ai_context_without_hc", "20261226000006_ai_context_without_hc"), ("signup_attempts", "20261226000007_signup_limits")):
            if sql(f"select to_regclass('public.{table}') is null") == "t":
                sql("begin;\n" + Path(f"supabase/migrations/{file}.sql").read_text() + "\ncommit;")
                sql("notify pgrst, 'reload schema'")
        if sql("select count(*) from information_schema.columns where table_name='app_feedback' and column_name='hq_status'") == "0":
            sql(Path("supabase/migrations/20261230000001_feedback_hq_status.sql").read_text())
            sql("notify pgrst, 'reload schema'")
        sql(daily)
        print("Yerel şema kurulu. Eksik demo günleri tamamlandı.")
        return
    sql("begin;\n"+ddl+"rollback;")
    if not accounts.exists():
        with accounts.open("x") as f:
            json.dump({b+"@vitalarc.test": secrets.token_urlsafe(22) for b in brands}, f)
    token = env["SUPABASE_SERVICE_ROLE_KEY"]
    users = json.loads(accounts.read_text())
    if set(users) != {b+"@vitalarc.test" for b in brands}:
        sys.exit("Beklenmeyen test hesabı")
    for email, password in users.items():
        if sql(f"select count(*) from auth.users where email='{email}'") == "1":
            continue
        client = http.client.HTTPConnection("127.0.0.1", 54321, timeout=10)
        client.request("POST", "/auth/v1/admin/users",
                       json.dumps(dict(email=email, password=password, email_confirm=True)),
                       {"apikey": token, "Authorization": "Bearer "+token, "Content-Type": "application/json"})
        response = client.getresponse()
        if response.status not in (200, 201):
            sys.exit(f"Yerel Auth: HTTP {response.status}")
        client.close()
    sql("begin;\n"+ddl+Path("scripts/local/seed.sql").read_text()+daily+"commit;")
    print("Yerel şema ve üç sentetik profil hazır.")


def prepare(folder, env):
    import re
    import shutil
    subprocess.run([sys.executable, Path("scripts/prepare_android_web.py").resolve()], cwd=folder, check=True)
    web = folder/"www"
    index = web/"index.html"
    html = re.sub(r'  <(?:meta http-equiv="Content-Security-Policy"|link [^>]*https://)[^>]*>', '', index.read_text())
    html = html.replace('<title>', '<title>[YEREL] ').replace('Tekrar hoş geldin', 'Yerel test · Sentetik veriler')
    html = html.replace('<script>', '<script type="text/plain">').replace('id="auth-google-btn"', 'disabled id="auth-google-btn"')
    buttons = "".join(f'<button type="button" class="btn" data-demo="{b}">{b.title()}</button>' for b in brands)
    html = html.replace('<div id="auth-error-msg"', f'<div class="auth-tabs" id="demo-login" style="grid-template-columns:repeat(3,1fr);gap:4px">{buttons}</div><div id="auth-error-msg"')
    index.write_text(html)
    for file in web.glob("*.js"):
        text = re.sub(r'https://[a-z0-9]+\.supabase\.co\b', api, file.read_text())
        text = re.sub(r'sb_publishable_[\w-]+', env["SUPABASE_ANON_KEY"], text)
        text = text.replace('${SUPABASE_URL}/functions/v1/', '/functions/v1/')
        text = text.replace('if ("serviceWorker" in navigator)', 'if (false)')
        text = text.replace('auth: { storage: authStorageAdapter },', '''auth: { storage: authStorageAdapter },
  global: { fetch: (url, opts) => fetch(String(url).replace(SUPABASE_URL + "/functions/v1/", "/functions/v1/"), opts) },''')
        file.write_text(text)
    # Yalnız geçici web kopyasında. Oturumu uygulamanın kendi giriş akışı tamamlar.
    with (web/"app.js").open("a") as app:
        app.write("""
document.getElementById("demo-login").addEventListener("click", async event => {
  const brand = event.target.closest("[data-demo]")?.dataset.demo;
  if (!brand) return;
  const buttons = document.querySelectorAll("#demo-login button");
  buttons.forEach(b => b.disabled = true);
  setAuthError("");
  try {
    const response = await fetch("/demo-login/" + brand, {
      method: "POST", headers: {apikey: SUPABASE_PUBLISHABLE_KEY}
    });
    if (!response.ok) throw Error();
    await completeAuthSuccess(await response.json(), false);
  } catch {
    setAuthError("Yerel demo girişi başarısız. Yerel Supabase ve test hesaplarını kontrol et.");
  } finally {
    buttons.forEach(b => b.disabled = false);
  }
});
""")
    shutil.copy("scripts/local/server.ts", folder)
    shutil.copytree("supabase/functions/_shared", folder/"_shared")
    imports, routes = [], []
    for i, source in enumerate(sorted(Path("supabase/functions").glob("*/index.ts"))):
        name = source.parent.name
        text = source.read_text().replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";', '')
        if text.count("Deno.serve(") != 1:
            sys.exit(f"İşlev giriş noktası değişti: {name}")
        (folder/name).mkdir()
        (folder/name/"index.ts").write_text(text.replace("Deno.serve(", "export default ("))
        imports.append(f'import handler{i} from "./{name}/index.ts";')
        routes.append(f'["/functions/v1/{name}", handler{i}]')
    (folder/"handlers.ts").write_text("\n".join(imports)+"\nexport default new Map(["+",".join(routes)+"]);")
    (folder/"deno.json").write_text(json.dumps({"imports":{"@supabase/supabase-js":"npm:@supabase/supabase-js@2.120.0"}}))


def serve(mode):
    import tempfile
    import time
    env = keys()
    if not accounts.exists():
        sys.exit("Önce npm run local:setup çalıştırın.")
    port = {"app": 4173, "test": 4174, "bots": 4175}[mode]
    with tempfile.TemporaryDirectory() as tmp:
        prepare(Path(tmp), env)
        cmd = ["deno","run","--cached-only","--no-lock","--no-prompt","--node-modules-dir=none",
               f"--allow-read=www,{accounts}", "--allow-env",
               f"--allow-net=127.0.0.1:{port},127.0.0.1:54321", "server.ts", str(port), str(accounts)]
        server = subprocess.Popen(cmd, cwd=tmp, env={**env, "HOME":str(home), "PATH":os.environ["PATH"],
                                                     "DENO_NO_UPDATE_CHECK":"1"})
        try:
            if mode == "app":
                sys.exit(server.wait())
            for _ in range(100):
                if server.poll() is not None:
                    sys.exit("Yerel sunucu başlatılamadı.")
                try:
                    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
                    conn.request("GET", "/")
                    if conn.getresponse().status == 200:
                        break
                except ConnectionRefusedError:
                    time.sleep(.1)
            else:
                sys.exit("Yerel sunucu yanıt vermedi.")
            if mode == "bots":
                subprocess.run(["node","scripts/bots/run.cjs"],check=True,
                               env={**os.environ, **env, "BOT_SITE":f"http://127.0.0.1:{port}"})
            else:
                subprocess.run(["node","tests/local.cjs"],check=True)
                subprocess.run(["node","tests/signup-compat.cjs"],check=True,env={**os.environ, **env})
        finally:
            if server.poll() is None:
                server.terminate()
            server.wait()


if __name__ == "__main__":
    if sys.argv[1] == "setup":
        setup()
    elif sys.argv[1] == "accounts":
        for email, password in json.loads(accounts.read_text()).items():
            print(email, password)
    elif sys.argv[1] in ("app", "test", "bots"):
        serve(sys.argv[1])
