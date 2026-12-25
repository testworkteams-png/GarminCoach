const { chromium } = require("playwright");
const fs = require("node:fs");
const { METRICS, DEVICES, CONTROLS } = require("./devices.cjs");
const B = require("./run.cjs");

const same = (a, b) => (typeof b === "number" ? Math.abs(Number(a) - b) < 0.06 : String(a) === String(b));
const TILES = { rhr: ["hr", "heart"], hrv: ["hrv"], spo2: ["resp_spo2", "resp"], sleep: ["sleep"], steps: ["today_live"], stress: ["stress"], energy: ["bb"], bp: ["bp"], weight: ["body"], skin_temp: ["temp"] };
const WHY = /saatin bu|sağlamıyor|yazmıyor|yazmayan|göndermiyor|desteklemi|ölçmüyor|paylaşmıyor|izni kapalı|izin ver/i;
const CONN = { hrv: "HRV", spo2: "SpO₂", resp: "Solunum", vo2: "VO₂ maks", skin_temp: "Cilt ısısı" };
const PKG = /(?:com|org)\.[a-zıİ0-9_]+\.[a-zıİ0-9_.]+|FitbitMobile|Health \/ Hea(?!lth)/i;

// Bir ölçümün bir üyelikteki sonucu. Kayıt (veritabanı), listedeki satır ve ayrıntı ayrı ayrı değerlendirilir.
function judge(dev, key, exp, db, scr) {
  const [value, ...texts] = exp[key], r = { ...scr[key] }, inText = (t) => texts.some((x) => (t || "").includes(x));
  // Solunum ve cilt ısısı SpO₂ satırını paylaşır. Satırın adı "Pulse Ox" ise solunum listede yoktur; cilt ısısı hiç yazmaz.
  if (key === "skin_temp" || (key === "resp" && /^Pulse Ox/.test(r.row || ""))) r.row = null;
  const listed = Boolean(B.LIST[key]) && key !== "skin_temp";
  if (r.nan) return ["bozuk", "Ekranda bozuk değer var (NaN / undefined)"];
  if (B.has(dev, key)) {
    if (db[key] == null) return ["kayip", "Saat gönderdi, kaydedilmedi"];
    if (!same(db[key], value)) return ["yanlis", `Kayıt ${db[key]}, gönderilen ${value}`];
    if (r.row && !inText(r.row)) return ["ekranyanlis", `Kayıtta ${value} var, listede "${r.value}" yazıyor`];
    const tile = scr.tiles.find(([, id, t]) => (TILES[key] || []).includes(id) && /\d/.test(t) && !texts.some((x) => t.includes(x.replace(" / 100", ""))));
    if (tile) return ["ekranyanlis", `Kayıtta ${value} var, ${tile[0] === "home" ? "Bugün" : "Sağlık"} kutucuğunda "${tile[2].slice(0, 60)}" yazıyor`];
    if (inText(r.detail)) return listed && !r.row ? ["yarim", "Ayrıntıda var, Bugün › Tümü listesinde yok"] : ["tamam", ""];
    if (r.locked) return r.row ? ["tamam", "Ayrıntı grafiği bu üyelikte kilitli"] : ["kilit", "Bu üyelikte kilitli"];
    return r.row ? ["yarim", "Listede var, ayrıntıda bu değer yazmıyor"] : ["gorunmuyor", `Kayıtta ${value} var, ekranda yok`];
  }
  if (db[key] != null) return ["yanlis", `Saat göndermedi ama kayıtta ${db[key]} var`];
  // Değer yokken "Normal / İyi / Dengeli" yazmak ölçülmüş gibi güven verir.
  if (scr.tiles.some(([, id, t]) => (TILES[key] || []).includes(id) && /(?:--|—) .*(?:Normal|İyi|Dengeli)/.test(t))) return ["guvence", "Ölçüm yok ama kutucukta \"Normal\" yazıyor"];
  if (dev.gives[key][1] === "izin kapalı" && (scr.connection || "").includes(CONN[key] + " Saatin bu veriyi sağlamıyor"))
    return ["yanlisneden", "İzin kapalı olduğu için gelmiyor ama Bağlantı kontrolü \"Saatin bu veriyi sağlamıyor\" diyor"];
  const digits = r.row && /\d/.test((r.value || "").replace(/\/ ?100/, "")) && !["spo2", "resp"].includes(key);
  if (digits && /≈|tahmin/i.test(r.row)) return ["tahmin", "Saat vermiyor, uygulama tahmin olduğunu yazarak gösteriyor"];
  if (digits) return ["uydurma", `Saat vermiyor ama ekranda "${r.value}" yazıyor`];
  // Hiç gelmeyecek veri için "bekleniyor" yazmak kullanıcıyı boşuna bekletir.
  const waiting = scr.tiles.filter(([, id, t]) => (TILES[key] || []).includes(id) && /bekleniyor/i.test(t)).map(([tab]) => (tab === "home" ? "Bugün" : "Sağlık"));
  const conn = (scr.connection || "").includes(CONN[key] + " Saatin bu veriyi sağlamıyor");
  const why = WHY.test(r.detail) ? "nedeni ayrıntıda yazıyor" : conn ? "nedeni yalnız Bağlantı kontrolü penceresinde yazıyor" : "nedeni hiçbir yerde yazmıyor";
  const known = dev.gives[key][0] === "no" ? "Gelmeyen veri" : "Gelip gelmediği doğrulanmayan veri";
  if (waiting.length) return ["bekletiyor", `${known} için ${[...new Set(waiting)].join(" ve ")} ekranında "Veri bekleniyor" yazıyor, ${why}`];
  if (WHY.test(r.detail)) return ["anlatiyor", "Gelmiyor, nedeni ayrıntıda yazıyor"];
  const said = scr.tiles.find(([, id, t]) => (TILES[key] || []).includes(id) && /göndermiyor|izin kapalı|ölçüm ekle/i.test(t));
  if (said) return ["anlatiyor", "Gelmiyor, nedeni ya da ne yapılacağı ekranda yazıyor"];
  // SpO₂ ile solunum aynı satırı paylaşır. Satırda ötekinin değeri yazıyorsa satır boş değildir.
  if (!r.row || (["spo2", "resp"].includes(key) && /\d/.test(r.value || ""))) return ["gizli", `Gelmiyor, satır gizli, ${why}`];
  return ["bos", `Gelmiyor, listede boş satır duruyor ("${r.value}"), ${why}`];
}

// Kullanıcı gibi, uygulamanın kendi formlarından veri girer. Sonra kaydı ve ekranı denetler.
async function manual(page, uid) {
  const res = {};
  const step = async (key, fn) => { try { res[key] = await fn(); } catch (e) { res[key] = ["hata", String(e.message).split("\n")[0].slice(0, 160)]; }
    await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.closeMedModal?.(); window.closeQuickAddSheet?.(); }); };
  const until = async (fn) => { for (let i = 0; i < 25; i++) { const v = fn(); if (v) return v; await B.wait(200); } return null; };
  const text = (sel) => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, " ") || "", sel);
  await step("water", async () => {
    await page.evaluate(() => { openQuickAddSheet(); document.getElementById("fm-water").open = true; });
    await page.click('#fm-water [data-water="250"]', { timeout: 4000 });
    const row = await until(() => B.rows("hydration_logs", `user_id='${uid}'`)[0]);
    if (row?.amount_ml !== 250) return ["kayip", "250 ml eklendi, kaydedilmedi"];
    await page.waitForFunction(() => /250 ml/.test(document.getElementById("fm-water-total").innerText), null, { timeout: 4000 });
    return ["tamam", ""];
  });
  await step("med", async () => {
    await page.evaluate(() => { document.querySelector('.nav-btn[data-tab="health"]').click(); openHealthSection("meds"); openMedModal(); });
    await page.fill("#med-name", "Bot D3 Vitamini"); await page.fill("#med-times", "00:05");
    await page.click('#med-modal button[type="submit"]');
    const med = await until(() => B.rows("medications", `user_id='${uid}'`)[0]);
    if (!med) return ["kayip", "İlaç eklendi, kaydedilmedi"];
    await page.waitForFunction(() => document.getElementById("med-today-list").innerText.includes("Bot D3 Vitamini"), null, { timeout: 4000 });
    await page.click("#med-today-list .med-check", { timeout: 4000 });
    const log = await until(() => B.rows("medication_logs", `user_id='${uid}'`)[0]);
    return log ? ["tamam", ""] : ["kayip", "İlaç kaydedildi, \"alındı\" işareti kaydedilmedi"];
  });
  await step("bp_manual", async () => {
    await page.evaluate(() => { openMeasureDetail("bp"); VitalArcCardio.toggleBpForm(true); });
    await page.fill("#inp-bp-sys", "123"); await page.fill("#inp-bp-dia", "79"); await page.fill("#inp-bp-pulse", "66");
    await page.click('#bp-add-form button[type="submit"]');
    if (!(await until(() => B.rows("blood_pressure_logs", `user_id='${uid}' and source='manual'`)[0]))) return ["kayip", "Tansiyon girildi, kaydedilmedi"];
    await page.waitForFunction(() => document.querySelector("dialog[open]")?.innerText.includes("123/79"), null, { timeout: 4000 });
    return ["tamam", ""];
  });
  await step("ecg_manual", async () => {
    await page.evaluate(() => { openMeasureDetail("ecg"); VitalArcCardio.toggleEcgForm(true); });
    if (await page.evaluate(() => document.getElementById("ecg-add-form").classList.contains("hidden"))) return ["kilit", "EKG'yi elle ekleme bu üyelikte kapalı"];
    await page.fill("#inp-ecg-hr", "67"); await page.click('#ecg-add-form button[type="submit"]');
    if (!(await until(() => B.rows("ecg_records", `user_id='${uid}'`)[0]))) return ["kayip", "EKG girildi, kaydedilmedi"];
    await page.waitForFunction(() => /67 bpm/.test(document.querySelector("dialog[open]")?.innerText || ""), null, { timeout: 4000 });
    return ["tamam", ""];
  });
  return res;
}

async function runBot(browser, dev) {
  const bot = await B.createBot(dev), errors = [], ctl = dev.control || {};
  const context = await browser.newContext({ serviceWorkers: "block", timezoneId: "Europe/Istanbul", locale: "tr-TR", viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (![B.site, B.api].includes(url.origin)) return route.abort();
      if (!ctl.js || url.pathname !== "/app.js") return route.continue();
      const res = await route.fetch(), body = await res.text();
      if (!body.includes(ctl.js[0])) throw Error("Kontrol botunun bozacağı satır app.js içinde yok");
      return route.fulfill({ response: res, body: body.replaceAll(ctl.js[0], ctl.js[1]) });
    });
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 160)));
    page.on("response", (r) => { if (r.status() >= 400) errors.push(r.status() + " " + new URL(r.url()).pathname); });
    if (dev.path === "hc") await page.addInitScript((d) => {
      window.VitalArcHealthConnect = {
        getStatusJson: () => JSON.stringify({ sdk_code: 3, granted_count: d.granted_count, total_permissions: d.total_permissions, has_core_permissions: d.granted_count > 1 }),
        diagnoseAsync: (id) => setTimeout(() => window.VitalArcHcDiag.onNativeDiagResult(id, { at: Date.now(), ...d })),
      };
    }, B.phone(dev));
    await page.goto(B.site);
    await page.fill("#login-username", bot.email); await page.fill("#login-password", bot.password);
    const [login] = await Promise.all([page.waitForResponse((r) => r.url() === B.engine && r.request().postDataJSON()?.action === "loginUser"), page.click("#auth-login-btn")]);
    if (login.status() !== 200) throw Error("giriş HTTP " + login.status());
    const token = (await login.json()).session.access_token;
    await page.waitForSelector("#auth-gate-overlay", { state: "hidden" }); // oturum saklanmadan yenilenirse giriş kaybolur
    if (dev.path === "garmin") B.seedGarmin(dev, bot.uid);
    else {
      const sent = await page.request.post(B.engine, { headers: { Authorization: "Bearer " + token, apikey: B.anon }, data: B.hcPayload(dev) }), body = await sent.json();
      if (!body.ok || body.synced_days !== 14) throw Error("veri gönderimi: " + JSON.stringify(body).slice(0, 200));
    }
    await B.wait(300);
    if (ctl.db) B.sql(`${ctl.db} where user_id='${bot.uid}'`);
    const entry = { id: dev.id, name: dev.name, brand: dev.brand, path: dev.path, assumed: Boolean(dev.assumed), denied: Boolean(dev.denied), gives: dev.gives, plans: {}, manual: {} };
    const plans = ctl.cell ? [["pro"]] : [...B.PLANS, ...(dev.id === "samsung-ultra" ? B.EXTRA_PLANS : [])];
    for (const [plan] of plans) {
      await page.goto("about:blank"); // açık sayfa eski üyelikle istek göndermesin
      B.setPlan(bot.uid, plan);
      await page.goto(B.site);
      await page.waitForSelector("#auth-gate-overlay", { state: "hidden" });
      await page.waitForFunction(() => window.VitalArcFresh?.active() && state.settings?.user_id && state.waterLoaded);
      await B.wait(900);
      if (ctl.css) await page.addStyleTag({ content: ctl.css });
      await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); window.VitalArcPlan.closeUpgradeModal?.(); });
      const tier = await page.evaluate(() => VitalArcPlan.getTier());
      const connection = dev.path !== "hc" ? "" : await page.evaluate(async () => {
        await VitalArcHcDiag.run(); await VitalArcHcDiag.open();
        await new Promise((r) => setTimeout(r, 150));
        const text = document.getElementById("ecg-sheet").innerText.replace(/\s+/g, " ").trim();
        VitalArcCardio.closeSheet();
        return text;
      });
      const scr = await B.readScreen(page);
      scr.connection = connection;
      const db = B.stored(bot.uid), exp = B.expected(dev), cells = {};
      for (const [m] of METRICS) {
        const [state, note] = judge(dev, m, exp, db, scr);
        cells[m] = { state, note, row: scr[m].row, locked: scr[m].locked, detail: scr[m].detail.slice(0, 700) };
      }
      const leaks = [...new Set([...Object.entries(scr).filter(([k]) => k !== "tiles" && k !== "connection").flatMap(([k, r]) => ((r.row || "") + " " + r.detail).match(new RegExp(PKG, "gi"))?.map((x) => k + ": " + x) || []), ...scr.tiles.filter(([, , t]) => PKG.test(t)).map(([tab, id]) => tab + ": " + id)])];
      entry.plans[plan] = { tier, cells, tiles: scr.tiles, connection, leaks };
      await page.evaluate(() => { document.querySelector('.nav-btn[data-tab="dashboard"]').click(); scrollTo(0, 0); });
      await B.wait(400);
      if (!ctl.cell) await page.screenshot({ path: `${B.out}/${dev.id}-${plan}.png`, animations: "disabled" });
      if (!ctl.cell && plan === "free") {
        await page.evaluate(() => { document.querySelector('.nav-btn[data-tab="health"]').click(); scrollTo(0, 0); });
        await B.wait(400);
        await page.screenshot({ path: `${B.out}/${dev.id}-saglik.png`, animations: "disabled", fullPage: true });
      }
      if (!ctl.cell && ["free", "plus"].includes(plan)) {
        entry.manual[plan] = await manual(page, bot.uid);
        B.sql(["hydration_logs", "medications", "ecg_records", "blood_pressure_logs"].map((t) => `delete from public.${t} where user_id='${bot.uid}'${t === "blood_pressure_logs" ? " and source='manual'" : ""};`).join(""));
      }
    }
    entry.errors = [...new Set(errors)];
    return entry;
  } catch (e) {
    throw Error(dev.name + " · " + e.message);
  } finally { await context.close(); }
}

module.exports = async function () {
  fs.mkdirSync(B.out, { recursive: true });
  B.clean();
  const browser = await chromium.launch({ channel: "chrome" }), done = new Map();
  const queue = [...DEVICES.filter((d) => !B.only || B.only.includes(d.id)), ...CONTROLS], order = queue.map((d) => d.id), controls = Object.fromEntries(CONTROLS.map((d) => [d.id, d.control]));
  try {
    await Promise.all(Array.from({ length: 5 }, async () => {
      for (let dev; (dev = queue.shift()); ) done.set(dev.id, await runBot(browser, dev));
    }));
  } finally {
    await browser.close();
    B.clean();
  }
  const list = order.map((id) => done.get(id));
  for (const b of list) {
    const count = {};
    for (const p of Object.values(b.plans)) for (const c of Object.values(p.cells)) count[c.state] = (count[c.state] || 0) + 1;
    if (!controls[b.id]) console.log(b.name + " · " + Object.entries(count).map(([k, v]) => k + " " + v).join(", ") + (b.errors.length ? " · sayfa hatası " + b.errors.length : ""));
  }
  const missed = list.filter((b) => controls[b.id] && b.plans.pro.cells[controls[b.id].cell].state !== controls[b.id].state);
  if (missed.length) throw Error("Kontrol yakalanamadı, sonuçlara güvenme: " + missed.map((b) => b.name + " → " + b.plans.pro.cells[controls[b.id].cell].state).join("; "));
  console.log(`Kontrol: bilerek bozulan ${CONTROLS.length} durumun hepsi yakalandı.`);
  const result = { at: new Date().toISOString(), bots: list.filter((b) => !controls[b.id]) };
  fs.writeFileSync(`${B.out}/sonuc.json`, JSON.stringify(result, null, 1));
  return result;
};
