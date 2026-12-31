// HQ özeti: yalnız Pulvenia üyeleri sayılır, kişisel veri çıkmaz, anahtarsız istek reddedilir.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const read = (f) => stripTypeScriptTypes(readFileSync(f, "utf8"));
const shared = read("supabase/functions/_shared/hq-summary.ts").replace(/^export /gm, "");
const now = Date.parse("2026-12-29T12:00:00Z"), ago = (d) => new Date(now - d * 86400000).toISOString();
const P = { app: "pulvenia", pulvenia_at: ago(1), apk_name: "1.0.92" };
const db = {
  athlete_settings: [
    { user_id: "u1", plan_tier: "free", trial_ends_at: ago(-5), device_brand: "samsung", last_app_open_at: ago(0.5), client_info: P, display_name: "Gizli Ad", adult_confirmed: true, birth_date: "1990-01-01", gender: "male", height_cm: 171, weight_kg: 72, garmin_device: "Saat", onboarding_survey: { tone: "gizli" } },
    { user_id: "u2", plan_tier: "pro", plan_expires_at: ago(3), store_tier: "plus", store_expires_at: ago(-3), device_brand: "garmin", last_app_open_at: ago(3), client_info: { pulvenia_at: ago(60) }, deletion_requested_at: ago(1) },
    { user_id: "u3", plan_tier: "free", device_brand: "garmin", last_app_open_at: ago(20), client_info: P, is_active: false },
    { user_id: "vitalarc", plan_tier: "pro", client_info: { platform: "web" }, last_app_open_at: ago(0) },
    { user_id: "acmadi", adult_confirmed: true, client_info: null },
    { user_id: "yonetici", role: "admin", adult_confirmed: true, client_info: null },
    { user_id: "inceleme", client_info: P, feature_flags: { review_demo: true }, last_app_open_at: ago(0) },
  ],
  user_integrations: [{ user_id: "u1", connection_status: "CONNECTED" }, { user_id: "u2", connection_status: "ERROR" }, { user_id: "vitalarc", connection_status: "CONNECTED" }],
  ai_usage_events: [
    { user_id: "u1", provider: "gemini", ok: true, input_tokens: 10, output_tokens: 4, created_at: ago(0), model: "m1", feature: "coach_chat", latency_ms: 100 },
    { user_id: "u1", provider: "groq", ok: false, input_tokens: 0, output_tokens: 0, created_at: "2026-12-28T21:30:00Z", feature: "coach_chat", error_code: "TIMEOUT", error_detail: "gizli" },
    ...Array.from({ length: 1500 }, () => ({ user_id: "vitalarc", provider: "gemini", ok: true, input_tokens: 9, output_tokens: 9 })),
    { user_id: "u2", provider: "gemini", ok: true, input_tokens: 5, output_tokens: 1, created_at: "2026-12-28T20:30:00Z", model: "m1", is_personal: true, feature: "daily_coach", latency_ms: 300 },
  ],
  app_feedback: [{ user_id: "u1", kind: "hata", created_at: ago(2), body: "Gizli metin" }, { user_id: "u3", kind: null, created_at: ago(30) }, { user_id: "vitalarc", kind: "hata", created_at: ago(1) }],
  daily_biometrics: [{ user_id: "vitalarc", created_at: ago(50) }, { user_id: "u2", created_at: ago(89) }, { user_id: "u1", created_at: ago(1.5) }, { user_id: "u1", created_at: ago(1) }],
};
const health = {
  database: { size_bytes: 5, cache_hit_ratio: 99.5, gizli_alan: 1 }, connections: { max: 60, total: 9, by_role: [{ role: "gizli" }] }, storage: { bytes: 7 }, auth: { users: 4 },
  tables: [{ name: "sync_logs", rows: 3, total_bytes: 4 }], cron: [{ jobid: 1, name: "is", schedule: "0 6 * * *", active: true, fails_24h: 0, command: "gizli" }],
  slow_queries: [{ query: "gizli sorgu" }],
};
const users = [["u1", 2], ["u2", 90], ["u3", 40], ["vitalarc", 1], ["inceleme", 1], ["acmadi", 3], ["yonetici", 3]].map(([id, d]) => ({ id, created_at: ago(d), email: "gizli@example.invalid" }));

let handler, fail = false, dbFail = false, writes = 0;
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "x" };
const client = {
  rpc: async (n) => { assert.equal(n, "admin_db_health"); return dbFail ? { error: Error("gizli ayrıntı") } : { data: health }; },
  from: (t) => {
    let only = () => true;
    const q = { select: () => q, order: () => q, gte: () => q, in: (k, v) => { only = (r) => v.includes(r[k]); return q; },
      range: async (a, b) => fail ? { error: Error("gizli ayrıntı") } : { data: db[t].filter(only).slice(a, b + 1) } };
    for (const w of ["insert", "update", "upsert", "delete"]) q[w] = () => { writes++; return q; };
    return q;
  },
  auth: { admin: { listUsers: async () => ({ data: { users } }) } },
};
const src = shared + read("supabase/functions/_shared/hq-common.ts").replace(/^export /gm, "") + read("supabase/functions/hq-summary/index.ts").replace(/^import .*$/gm, "");
class FixedDate extends Date { static now() { return now; } }
new Function("Deno", "createClient", "Date", "console", src)({ env: { get: (k) => env[k] }, serve: (f) => { handler = f; } }, () => client, FixedDate, { error() {} });

(async () => {
  const call = (key, method = "GET", query = "") => handler(new Request("https://example.invalid/" + query, { method, headers: key ? { "x-hq-key": key } : {} }));
  const KEY = "k".repeat(40);
  assert.equal((await call(KEY)).status, 503, "Anahtar tanımlı değil");
  env.HQ_SUMMARY_KEY = "kisa";
  assert.equal((await call("kisa")).status, 503, "Kısa anahtar kabul edilmez");
  env.HQ_SUMMARY_KEY = KEY;
  for (const k of ["", "k".repeat(39), "x".repeat(40)]) assert.equal((await call(k)).status, 401);
  assert.equal((await call(KEY, "POST")).status, 405);
  const res = await call(KEY), text = await res.text(), out = JSON.parse(text);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
  assert.deepEqual(out.members, { total: 3, new_7d: 1, opened_24h: 1, opened_7d: 2, inactive: 1, deletion_pending: 1 });
  assert.deepEqual(out.tiers, { free: 1, plus: 1, pro: 1 });
  assert.deepEqual(out.devices, { samsung: 1, garmin: 2 });
  assert.deepEqual(out.connections, { connected: 1, not_configured: 1, issue: 1 });
  assert.deepEqual(out.versions, { "1.0.92": 2, bilinmiyor: 1 });
  assert.deepEqual(out.ai_7d, { requests: 3, errors: 1, input_tokens: 15, output_tokens: 5, by_provider: { gemini: 2, groq: 1 } });
  assert.deepEqual(out.feedback, { total: 2, new_7d: 1, by_kind: { hata: 1, siniflanmadi: 1 } });
  assert.doesNotMatch(text, /gizli|example|user_id|"u1"/i, "Kişisel veri çıkmaz");

  // İzleme: yapay zekâ ve huni yalnız Pulvenia, veritabanı yalnız izinli alanlar.
  const izle = "?view=monitoring";
  assert.equal((await call("x".repeat(40), "GET", izle)).status, 401);
  const mres = await call(KEY, "GET", izle), mtext = await mres.text(), m = JSON.parse(mtext);
  assert.equal(mres.status, 200);
  assert.deepEqual(m.ai.totals, { requests: 3, errors: 1, tokens: 20, users: 2, personal: 1, avg_latency_ms: 200 });
  assert.equal(m.ai.daily.length, 30);
  assert.deepEqual([m.ai.daily[0].day, ...m.ai.daily.slice(-2).map((x) => [x.day, x.requests, x.errors])], ["2026-11-30", ["2026-12-28", 1, 0], ["2026-12-29", 2, 1]], "Gün İstanbul'a göre ayrılır");
  assert.deepEqual(m.ai.by_model.map((x) => [x.model, x.personal_provider, x.requests]).sort(), [["m1", "gemini", 1], ["m1", null, 1], [null, null, 1]].sort());
  assert.deepEqual(m.ai.by_feature.map((x) => [x.feature, x.requests, x.errors]), [["coach_chat", 2, 1], ["daily_coach", 1, 0]]);
  assert.deepEqual(m.ai.error_codes, { TIMEOUT: 1 });
  assert.deepEqual(m.signups.recent, { registered: 2, opened: 1, connected: 1, first_data: 1, profile_full: 1, surveyed: 1, median_min_to_data: 720 }, "Kaydolup açmayan sayılır, yönetici ve VitalArc sayılmaz");
  assert.deepEqual(m.signups.older, { registered: 2, opened: 2, connected: 0, first_data: 1, profile_full: 0, surveyed: 0, median_min_to_data: 1440 });
  assert.equal(m.db.database.size_bytes, 5);
  assert.deepEqual([m.db.cron[0].name, m.db.tables[0].name, m.db.connections.max], ["is", "sync_logs", 60]);
  assert.doesNotMatch(mtext, /gizli|example|user_id|"u1"|1990|171|slow_queries|command/i, "Kişisel veri ve sorgu metni çıkmaz");
  dbFail = true;
  const part = await (await call(KEY, "GET", izle)).json();
  assert.equal(part.db, null, "Veritabanı okunamazsa ötekiler gelir");
  assert.equal(part.ai.totals.requests, 3);

  fail = true;
  assert.equal((await call(KEY, "GET", izle)).status, 500);
  const bad = await call(KEY);
  assert.equal(bad.status, 500);
  assert.doesNotMatch(await bad.text(), /gizli/);
  assert.equal(writes, 0);
  console.log("hq-summary: yalnız Pulvenia sayıları, kişisel veri yok, anahtarsız istek reddedilir.");
})().catch((e) => { console.error(e); process.exit(1); });
