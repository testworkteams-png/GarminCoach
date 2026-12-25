// VitalArc test botları. Yalnız `npm run bots` ile (scripts/local/lab.py) yerel Supabase'e karşı çalışır; canlıya bağlanamaz.
// Her bot bir saat profilidir: saatin verisini uygulamanın kendi yolundan gönderir, uygulamayı üyelik üyelik açar,
// kayıttaki değerle ekranda yazanı karşılaştırır. Sonuç .local-reports/bots/ altına yazılır.
const { execFileSync } = require("node:child_process");
const crypto = require("node:crypto");
const { METRICS, DEVICES, DAY, sample, pad, SH, FB } = require("./devices.cjs");

const site = process.env.BOT_SITE, api = process.env.SUPABASE_URL, service = process.env.SUPABASE_SERVICE_ROLE_KEY, anon = process.env.SUPABASE_ANON_KEY;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(site || "") || api !== "http://127.0.0.1:54321") throw Error("Botlar yalnız yerel ortamda çalışır: npm run bots");
const engine = site + "/functions/v1/garmin-coach-engine";
const out = process.env.BOT_OUT || ".local-reports/bots";
const only = process.env.BOT_ONLY ? process.env.BOT_ONLY.split(",") : null;
const DAYS = 14;
const MAIL = "bot-%@vitalarc.test";

const sql = (text) => execFileSync("docker", ["exec", "-i", "supabase_db_vitalarc-local", "psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"],
  { input: "set client_min_messages=warning;\n" + text, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] }).trim();
const lit = (v) => (v == null ? "null" : "$bot$" + (typeof v === "object" ? JSON.stringify(v) : v) + "$bot$");
const rows = (table, where) => JSON.parse(sql(`select coalesce(jsonb_agg(t),'[]') from public.${table} t where ${where}`));
const insertSql = (table, row) => `insert into public.${table}(${Object.keys(row).join()}) values(${Object.values(row).map(lit).join()});`;
const insert = (table, row) => sql(insertSql(table, row));
const clean = () => sql(`delete from auth.users where email like '${MAIL}'`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const PLANS = [["free", "Temel"], ["plus", "Plus"], ["pro", "Pro"]];
// Deneme ve süresi dolmuş üyelik tek botta sınanır; hak hesabı cihaza bağlı değildir.
const EXTRA_PLANS = [["trial", "Pro deneme"], ["expired", "Süresi dolmuş Pro"]];
function setPlan(uid, plan) {
  const at = (d) => new Date(Date.now() + d * DAY).toISOString();
  const v = { plan_tier: plan === "expired" ? "pro" : plan === "trial" ? "free" : plan, plan_expires_at: plan === "expired" ? at(-2) : null,
    trial_started_at: plan === "trial" ? at(-1) : null, trial_ends_at: plan === "trial" ? at(5) : null };
  sql(`update public.athlete_settings set ${Object.entries(v).map(([k, x]) => k + "=" + lit(x)).join()} where user_id='${uid}'`);
  if (rows("athlete_settings", `user_id='${uid}'`)[0].plan_tier !== v.plan_tier) throw Error("Üyelik değiştirilemedi: " + plan);
}

async function createBot(dev) {
  const email = `bot-${dev.id}@vitalarc.test`, password = crypto.randomBytes(18).toString("base64url");
  const res = await fetch(api + "/auth/v1/admin/users", { method: "POST", headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, email_confirm: true }) });
  if (!res.ok) throw Error("Bot hesabı açılamadı: HTTP " + res.status);
  const uid = (await res.json()).id;
  insert("athlete_settings", { user_id: uid, display_name: "Bot " + dev.name.slice(0, 30), device_brand: dev.brand, device_model: dev.model,
    onboarding_completed: true, onboarding_survey_due: false, plan_tier: "free", feature_flags: { fresh_beta: true }, birth_year: 1988, height_cm: 176 });
  insert("user_integrations", { user_id: uid, provider: dev.path === "hc" ? "health_connect" : "garmin", allow_system_gemini: false });
  return { email, password, uid };
}

const has = (dev, k) => dev.gives[k]?.[0] === "yes";
const workout = (dev, i) => ({ start: new Date(Date.parse(sample(i).date + "T00:00:00+03:00") + 18 * 36e5).toISOString(), min: 42 + i, km: 6.2 + i / 10, kcal: 388 + i, hr: 134 + i });

// Android uygulamasının gönderdiği paketin aynısı (build-android-apk.yml, readHealthPayload).
function hcPayload(dev) {
  const days = [], activities = [], bp = [];
  for (let i = 0; i < DAYS; i++) {
    const s = sample(i), d = { log_date: s.date };
    if (has(dev, "steps")) Object.assign(d, { steps: s.steps, steps_origin: dev.app, steps_by_origin: { [dev.app]: s.steps }, active_kilocalories: s.kcal, total_kilocalories: s.totalKcal });
    if (has(dev, "sleep")) Object.assign(d, { sleep_seconds: s.sleep, deep_sleep_seconds: s.deep, light_sleep_seconds: s.light, rem_sleep_seconds: s.rem, awake_seconds: s.awake,
      sleep_start_gmt: s.sleepStart, sleep_end_gmt: s.sleepEnd, sleep_stages: s.stages });
    if (has(dev, "rhr")) Object.assign(d, { rhr: s.rhr }, dev.brand === "samsung" ? { rhr_estimated: true } : {});
    if (has(dev, "hr_range")) Object.assign(d, { min_hr: s.minHr, max_hr: s.maxHr });
    if (has(dev, "hrv")) d.hrv_nightly_avg = s.hrv;
    if (has(dev, "spo2")) Object.assign(d, { spo2_avg: s.spo2, spo2_min: s.spo2Min });
    if (has(dev, "resp")) d.sleep_respiration_avg = Number(s.resp.toFixed(1));
    if (has(dev, "skin_temp")) d.skin_temp_deviation = Number(s.skin.toFixed(2));
    // Samsung VO₂ değerini her gün yazmaz (sahada 14 günün 6'sı).
    if (has(dev, "vo2") && i % 2 === 1) d.vo2_max = s.vo2;
    if (dev.second) d.by_source = {
      [FB]: { steps: s.steps, sleep_seconds: s.sleep, deep_sleep_seconds: s.deep, light_sleep_seconds: s.light, rem_sleep_seconds: s.rem, sleep_start_gmt: s.sleepStart, sleep_end_gmt: s.sleepEnd,
        rhr: s.rhr, hrv_nightly_avg: s.hrv, sleep_respiration_avg: Number(s.resp.toFixed(1)) },
      [SH]: { steps: s.steps - 900, sleep_seconds: s.sleep - 1200, rhr: s.rhr + 2, spo2_avg: s.spo2 },
    };
    days.push(d);
    if (has(dev, "bp")) bp.push({ measured_at: s.bpAt, systolic: s.bp[0], diastolic: s.bp[1], pulse_bpm: s.bp[2], origin_app: dev.bpApp, measurement_location: "left_upper_arm" });
  }
  if (has(dev, "workout")) for (const i of [1, 3, 5]) {
    const w = workout(dev, i);
    activities.push({ hc_uid: `bot-${dev.id}-${i}`, origin_app: dev.app, exercise_type: 56, activity_type: "running", start_time_local: w.start, duration_seconds: w.min * 60,
      distance_meters: w.km * 1000, calories: w.kcal, avg_hr: w.hr, max_hr: w.hr + 21, hr_series: Array.from({ length: 40 }, (_, n) => w.hr - 12 + (n % 24)),
      ...(dev.app === FB ? { recording_method: 2 } : {}) });
  }
  // APK'nın kaynak adı kuralı: Samsung'da okunur ad, ötekilerde paket adıyla.
  const source_app = [dev.app, dev.second].includes(SH) ? "Samsung Health / Health Connect" : `Health Connect (${dev.app})`;
  return { action: "ingestHealthConnect", source_app, primary_source: dev.app, days, activities, body_records: [], blood_pressure_records: bp,
    menstrual_dates: [], silent: true, notify_new_readings: false, run_daily_analysis: false };
}

// Garmin buluttan çekildiği için yerelde sınanamaz; kayıtlar motorun yazdığı biçimde doğrudan eklenir.
function seedGarmin(dev, uid) {
  const all = [];
  for (let i = 0; i < DAYS; i++) {
    const s = sample(i), g = (k, v) => (has(dev, k) ? v : null);
    all.push(insertSql("daily_biometrics", { user_id: uid, log_date: s.date, steps: s.steps, active_kilocalories: s.kcal, sleep_seconds: s.sleep, deep_sleep_seconds: s.deep, light_sleep_seconds: s.light,
      rem_sleep_seconds: s.rem, awake_seconds: s.awake, sleep_score: 82 - (i % 5), rhr: s.rhr, min_hr: s.minHr, max_hr: s.maxHr, hrv_nightly_avg: g("hrv", s.hrv), hrv_status: g("hrv", "BALANCED"),
      spo2_avg: s.spo2, spo2_min: s.spo2Min, sleep_respiration_avg: s.resp.toFixed(1), skin_temp_deviation: g("skin_temp", s.skin.toFixed(2)), stress_avg: s.stress, sleep_stress_avg: 17,
      body_battery_max: s.bbMax, body_battery_min: 18, body_battery_charged: 58, body_battery_drained: 41, vo2_max: g("vo2", s.vo2), endurance_score: g("endurance", s.endurance),
      fitness_age: null, readiness_score: 78 - (i % 6), readiness_status: "OPTIMAL",
      raw_payload: { telemetry_extra: { source_app: "Garmin", bb_current: s.bb, bb_during_sleep: 55, bb_at_wake: s.bbMax, ...(has(dev, "floors") ? { floors: { ascended: s.floors, descended: 8, goal: 10 } } : {}),
        sleep_insights: { sleep_start_gmt: s.sleepStart, sleep_end_gmt: s.sleepEnd, stages: s.stages, stages_start: s.sleepStart },
        ...(has(dev, "fitness_age") ? { fitness_age_detail: { chronological_age: 38, current_age: s.fitAge } } : {}), metabolism: { total_kcal: s.totalKcal, active_kcal: s.kcal } } } }));
  }
  for (const i of [1, 3, 5]) {
    const w = workout(dev, i);
    all.push(insertSql("activities", { user_id: uid, activity_id: 9e6 + DEVICES.indexOf(dev) * 100 + i, activity_name: "Koşu", activity_type: "running", start_time_local: w.start,
      duration_seconds: w.min * 60, distance_meters: w.km * 1000, calories: w.kcal, avg_hr: w.hr, max_hr: w.hr + 21, source_app: "garmin", post_workout_notified_at: new Date().toISOString() }));
  }
  sql(all.join("\n"));
}

const tr = (v, d = 0) => Number(v).toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
const hm = (sec, h, d) => { const m = Math.round(sec / 60); return `${Math.floor(m / 60)}${h} ${m % 60}${d}`; };
// Beklenen kayıt ve ekrandaki yazılışları (liste ve ayrıntı farklı biçim kullanabiliyor).
function expected(dev) {
  const s = sample(0), y = sample(1), w = workout(dev, 1);
  // İki saat bilerek farklı ölçer. Motorun yazılı kuralı: uyku ve dinlenik nabız yakınsa ortalama, adım APK'nın seçtiği ana saatten.
  if (dev.second) { s.sleep -= 600; s.rhr += 1; }
  return {
    steps: [s.steps, tr(s.steps)], sleep: [s.sleep, hm(s.sleep, "s", "dk"), hm(s.sleep, " sa", " dk")], rhr: [s.rhr, s.rhr + " bpm"], hr_range: [`${s.minHr}-${s.maxHr}`, `${s.minHr}–${s.maxHr}`], hrv: [s.hrv, s.hrv + " ms"],
    spo2: [s.spo2, "%" + s.spo2], resp: [Number(s.resp.toFixed(1)), tr(s.resp, 1)], skin_temp: [Number(s.skin.toFixed(2)), tr(s.skin, 1)], stress: [s.stress, s.stress + " / 100"], energy: [s.bb, s.bb + " / 100", s.bb + "/100"],
    floors: [s.floors, s.floors + " / 10 kat", s.floors + " kat"], vo2: [y.vo2, tr(y.vo2, 1)], endurance: [s.endurance, tr(s.endurance)], fitness_age: [s.fitAge, tr(s.fitAge, 1)],
    workout: [w.min * 60, `00:${pad(w.min)}:00`], weight: [s.weight, tr(s.weight, 1)], bp: [`${s.bp[0]}/${s.bp[1]}`, `${s.bp[0]}/${s.bp[1]}`],
  };
}
function stored(uid) {
  const get = (t, extra = "") => `'${t}',(select coalesce(jsonb_agg(t),'[]') from public.${t} t where user_id='${uid}' ${extra})`;
  const all = JSON.parse(sql(`select jsonb_build_object(${[get("daily_biometrics"), get("blood_pressure_logs", "and source<>'manual'"), get("activities"), get("body_composition")].join()})`));
  const last = (list, k) => list.sort((a, b) => b[k].localeCompare(a[k]))[0];
  const bio = all.daily_biometrics.sort((a, b) => b.log_date.localeCompare(a.log_date));
  const t = bio.find((r) => r.log_date === sample(0).date) || {}, te = t.raw_payload?.telemetry_extra || {};
  const bp = last(all.blood_pressure_logs, "measured_at"), act = last(all.activities, "start_time_local");
  return { steps: t.steps, sleep: t.sleep_seconds, rhr: t.rhr, hr_range: t.min_hr == null ? null : `${t.min_hr}-${t.max_hr}`, hrv: t.hrv_nightly_avg, spo2: t.spo2_avg, resp: t.sleep_respiration_avg,
    skin_temp: t.skin_temp_deviation, stress: t.stress_avg, energy: te.bb_current, floors: te.floors?.ascended, vo2: bio.find((r) => r.vo2_max != null)?.vo2_max, endurance: t.endurance_score,
    fitness_age: t.fitness_age ?? te.fitness_age_detail?.current_age, workout: act?.duration_seconds, weight: all.body_composition[0]?.weight_kg, bp: bp ? `${bp.systolic}/${bp.diastolic}` : null };
}

const LIST = { steps: "today_live", sleep: "sleep", rhr: "hr", hr_range: "hr_live", hrv: "hrv", spo2: "resp_spo2", resp: "resp_spo2", skin_temp: "resp_spo2", stress: "stress", energy: "bb",
  floors: "floors", vo2: "vo2", endurance: "endurance", fitness_age: "fitness_age", bp: "bp" };
// Uygulamanın ekranını kullanıcının gördüğü gibi okur: "Tümü" listesindeki satır, sonra dokununca açılan ayrıntı.
async function readScreen(page) {
  return page.evaluate(async (LIST) => {
    const seen = (el) => { if (!el || !el.getClientRects().length) return ""; const c = el.innerText || ""; return c.replace(/\s+/g, " ").trim(); };
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    const res = {};
    document.querySelector('.nav-btn[data-tab="dashboard"]').click();
    toggleHomeBarsAccordion(true);
    await pause(150);
    for (const [k, metric] of Object.entries(LIST)) {
      const row = document.querySelector(`#home-bars-acc-body [data-metric="${metric}"]`);
      const r = (res[k] = { row: seen(row) || null, value: seen(row?.querySelector("strong")) || null, detail: "" });
      // Listede satırı olmayan ölçüm de bildirimden ya da başka ekrandan açılabilir; ayrıntı yine okunur.
      try { openMeasureDetail(metric); } catch (e) { r.error = String(e.message); }
      await pause(120);
      const d = document.querySelector("dialog[open]");
      r.detail = seen(d).slice(0, 2500);
      r.locked = Boolean(d && [...d.querySelectorAll(".plan-lock-overlay,.plan-lock-card")].some((x) => x.offsetWidth));
      r.nan = /NaN|undefined|null|Invalid/.test((r.row || "") + r.detail);
      document.querySelectorAll("dialog[open]").forEach((x) => x.close());
    }
    toggleHomeBarsAccordion(false);
    for (const [k, tab, sel] of [["workout", "workouts", "#tab-workouts"], ["weight", "body", "#tab-body"], ["health", "health", "#tab-health"], ["home", "dashboard", "#tab-dashboard"]]) {
      document.querySelector(`.nav-btn[data-tab="${tab}"]`).click();
      await pause(500);
      const el = document.querySelector(sel);
      if (k === "health" || k === "home") (res.tiles ||= []).push(...[...el.querySelectorAll("[data-vital],[data-fh],[data-hh-open]")].map((t) => [k, t.dataset.vital || t.dataset.fh || t.dataset.hhOpen, seen(t)]).filter((t) => t[2]));
      const temp = k === "health" && document.querySelector('#fh-grid [data-fh="temp"]');
      if (temp) {
        temp.click(); await pause(150);
        res.tiles.push([k, "temp", seen(document.getElementById("fh-detail"))]);
        document.querySelectorAll("dialog[open]").forEach((x) => x.close());
      }
      res[k] = { row: null, value: null, detail: seen(el).slice(0, 6000), locked: Boolean([...el.querySelectorAll(".plan-lock-overlay")].some((x) => x.offsetWidth)), nan: /NaN|undefined|Invalid Date/.test(seen(el)) };
    }
    return res;
  }, LIST);
}

// Android uygulamasının telefon köprüsü. Samsung ve Fitbit üyeleri tarayıcıyla değil uygulamayla girer; bağlantı ve izin açıklamaları
// yalnız köprü varken çıkar. Köprü bu botun saatinin Health Connect'e yazdığı türleri bildirir.
const HC_TYPES = { sleep: "sleep", heart_rate: "hr_range", resting_hr: "rhr", steps: "steps", exercise: "workout", hrv: "hrv", spo2: "spo2", respiration: "resp", vo2max: "vo2", skin_temp: "skin_temp", blood_pressure: "bp", weight: "weight" };
function phone(dev) {
  const types = Object.fromEntries(Object.entries(HC_TYPES).map(([t, k]) => {
    const n = has(dev, k) && !(t === "resting_hr" && dev.brand === "samsung") ? 14 : 0;
    return [t, { granted: !dev.denied || k === "steps", count: n, origins: n ? { [k === "bp" ? dev.bpApp : dev.app]: n } : {} }];
  }));
  return { granted_count: Object.values(types).filter((t) => t.granted).length, total_permissions: Object.keys(types).length, types };
}

module.exports = { phone, LIST, insertSql, sql, rows, clean, createBot, hcPayload, seedGarmin, expected, stored, readScreen, setPlan, PLANS, EXTRA_PLANS, has, wait, site, api, anon, engine, out, only };
if (require.main === module) require("./main.cjs")().catch((e) => { console.error(e.message); process.exitCode = 1; });
