// Aynı motor iki kaydı da karşılar: VitalArc web ve eski APK davet koduyla, Pulvenia e-posta koduyla.
// Gerçek yerel Auth, Edge ve Mailpit. Yalnız lab.py çalıştırır, açılan hesapları ve davetleri siler.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const site = "http://127.0.0.1:4174", api = "http://127.0.0.1:54321", mail = "http://127.0.0.1:54324";
const admin = { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY, "content-type": "application/json" };
const run = crypto.randomUUID().slice(0, 8).toUpperCase();
const address = (name) => `${name}-${run.toLowerCase()}@pulvenia.test`;
const password = crypto.randomUUID();

async function engine(body, token) {
  const res = await fetch(site + "/functions/v1/garmin-coach-engine", { method: "POST", body: JSON.stringify(body),
    headers: { "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) } });
  return { status: res.status, ...(await res.json()) };
}

async function rest(path, opts = {}) {
  const res = await fetch(api + path, { ...opts, headers: { ...admin, prefer: "return=representation" } });
  const text = await res.text();
  assert.ok(res.ok, `${path}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const invite = async (name) => {
  const code = `T-${run}-${name}`;
  const [{ user_id: created_by }] = await rest("/rest/v1/athlete_settings?select=user_id&limit=1");
  await rest("/rest/v1/invite_codes", { method: "POST", body: JSON.stringify({ code, max_uses: 1, is_active: true, created_by }) });
  return code;
};
const used = async (code) => (await rest("/rest/v1/invite_codes?select=used_count&code=eq." + code))[0].used_count;
const profile = async (id) => (await rest("/rest/v1/athlete_settings?select=adult_confirmed,ai_consent,device_brand,plan_tier&user_id=eq." + id))[0];
const marked = async (id) => (await rest("/rest/v1/ai_context_without_hc?select=user_id&user_id=eq." + id)).length;
const provider = async (id) => (await rest("/rest/v1/user_integrations?select=provider&user_id=eq." + id))[0].provider;

// Yerel şablonda yalnız bağlantı var. Bağlantıdaki özet, e-posta ve 6 haneli koddan üretilir.
async function codeFor(email) {
  let found = [];
  for (let i = 0; i < 50 && !found.length; i++) {
    found = (await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent("to:" + email)}`)).json()).messages;
    if (!found.length) await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(found.length, 1, "Doğrulama e-postası gelmedi");
  const hash = /token=([0-9a-f]{56})/.exec((await (await fetch(`${mail}/api/v1/message/${found[0].ID}`)).json()).Text)[1];
  for (let i = 0; i < 1e6; i++) {
    const code = String(i).padStart(6, "0");
    if (crypto.createHash("sha224").update(email + code).digest("hex") === hash) return code;
  }
  throw Error("Kod bulunamadı");
}

// Google hesabının yerine doğrulanmış, profili olmayan oturum.
async function bareSession(name) {
  const email = address(name);
  await rest("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email, password, email_confirm: true }) });
  return (await rest("/auth/v1/token?grant_type=password", { method: "POST", body: JSON.stringify({ email, password }) })).access_token;
}

async function cleanup() {
  const { users } = await rest("/auth/v1/admin/users?per_page=200");
  for (const u of users.filter((u) => u.email?.endsWith(`-${run.toLowerCase()}@pulvenia.test`))) await rest("/auth/v1/admin/users/" + u.id, { method: "DELETE" });
  await rest(`/rest/v1/invite_codes?code=like.T-${run}-*`, { method: "DELETE" });
  await rest("/rest/v1/signup_attempts?key_hash=neq.x", { method: "DELETE" });
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const old = { display_name: "Deneme", focus_mode: "health", device_brand: "samsung", password };

    // Eski uygulama: gerçek kayıt formu, tek kullanımlık davet.
    const web = await invite("WEB"), page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 360, height: 800 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (r) => [site, api].includes(new URL(r.request().url()).origin) ? r.continue() : r.abort());
    await page.goto(site);
    await page.click("#auth-tab-register");
    await page.fill("#reg-invite-code", web);
    await page.click(".reg-check-btn");
    await page.waitForSelector("#reg-name", { state: "visible", timeout: 5000 });
    await page.fill("#reg-name", "Deneme");
    await page.fill("#reg-email", address("web"));
    await page.fill("#reg-password", password);
    await page.click('[data-reg-brand="samsung"]');
    await page.click("#auth-reg-btn");
    await page.waitForFunction(() => document.getElementById("auth-gate-overlay").classList.contains("hidden"));
    const id = await page.evaluate(async () => (await sb.auth.getUser()).data.user.id);
    assert.deepEqual(errors, []);
    await page.close();
    assert.deepEqual(await profile(id), { adult_confirmed: false, ai_consent: null, device_brand: "samsung", plan_tier: "free" });
    assert.equal(await provider(id), "health_connect");
    assert.equal(await used(web), 1);
    assert.equal((await engine({ action: "loginUser", identifier: address("web"), password })).status, 200);

    // Davetsiz eski istek kapalı kalır, hatalı istek daveti tüketmez.
    assert.equal((await engine({ action: "registerUser", ...old, email: address("a") })).status, 403);
    assert.equal((await engine({ action: "registerUser", ...old, email: address("a"), invite_code: web })).status, 403);
    const spare = await invite("YEDEK");
    assert.equal((await engine({ action: "registerUser", ...old, email: address("web"), invite_code: spare })).status, 400);
    assert.equal(await used(spare), 0);

    // Yarım yeni istek ne davet yoluna ne kodsuz kayda düşer.
    assert.equal((await engine({ action: "registerUser", ...old, email: address("a"), adult_confirmed: true, invite_code: spare })).status, 400);
    assert.equal((await engine({ action: "registerUser", ...old, email: address("a"), adult_confirmed: true })).status, 400);
    for (const extra of [{ email_code: "111111" }, { adult_confirmed: false }, { adult_confirmed: true, birth_date: "2020-01-01" }]) {
      assert.equal((await engine({ action: "registerUser", ...old, email: address("a"), invite_code: spare, ...extra })).status, 403);
    }
    assert.equal(await used(spare), 0);

    // Google: eski uygulama davet ister, yenisi yaş beyanıyla açar.
    const google = { action: "completeOAuthSignup", display_name: "Deneme", device_brand: "garmin" };
    const before = await bareSession("google-eski"), after = await bareSession("google-yeni");
    assert.equal((await engine(google, before)).status, 403);
    const joinedOld = await engine({ ...google, invite_code: spare }, before);
    assert.equal(joinedOld.status, 200);
    assert.equal(await provider(joinedOld.user.id), "garmin");
    const joinedNew = await engine({ ...google, adult_confirmed: true }, after);
    assert.equal(joinedNew.status, 200);
    assert.deepEqual(await profile(joinedNew.user.id), { adult_confirmed: true, ai_consent: false, device_brand: "garmin", plan_tier: "free" });

    // Yeni uygulama: e-posta kodu, davet yok, yapay zekâ kapalı başlar.
    const email = address("yeni");
    assert.equal((await engine({ action: "requestSignupCode", email, adult_confirmed: true })).status, 200);
    const joined = await engine({ action: "registerUser", ...old, device_brand: "other", email, adult_confirmed: true, email_code: await codeFor(email) });
    assert.equal(joined.status, 200);
    assert.equal(Math.round((Date.parse(joined.trial_ends_at) - Date.now()) / 86400000), 30, "Pro deneme 30 gün değil");
    assert.deepEqual(await profile(joined.session.user.id), { adult_confirmed: true, ai_consent: false, device_brand: "other", plan_tier: "free" });
    assert.equal(await provider(joined.session.user.id), "health_connect");

    // Kaynak koruması: her yeni hesap Health Connect'siz başlar, ilk aktarım işareti kalıcı siler.
    const uid = joined.session.user.id, token = joined.session.access_token;
    assert.equal(await marked(id), 1);
    assert.equal(await marked(uid), 1);
    // Aynı pakette eski üyenin boş izni açık sayılır, Pulvenia üyesi açıkça izin verene kadar kapalıdır.
    const allowed = async (key) => { const res = await engine({ action: "getIntegrationStatus" }, key); return (res.integration || res).ai_allowed; };
    const patch = (user, body) => rest("/rest/v1/athlete_settings?user_id=eq." + user, { method: "PATCH", body: JSON.stringify(body) });
    const webToken = (await engine({ action: "loginUser", identifier: address("web"), password })).session.access_token;
    for (const user of [id, uid]) await patch(user, { plan_tier: "pro", plan_expires_at: null });
    assert.equal(await allowed(webToken), true);
    assert.equal(await allowed(token), false);
    await patch(uid, { ai_consent: true });
    assert.equal(await allowed(token), true);
    const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const synced = await engine({ action: "ingestHealthConnect", days: [{ date: day, steps: 1000 }] }, token);
    assert.equal(synced.status, 200, JSON.stringify(synced));
    assert.equal(await marked(uid), 0);
    assert.equal(await marked(id), 1);
    console.log("signup-compat: davetli eski kayıt ve e-posta kodlu yeni kayıt aynı motorda geçti.");
  } finally {
    await browser.close();
    await cleanup();
  }
})().catch((e) => { console.error(e); process.exit(1); });
