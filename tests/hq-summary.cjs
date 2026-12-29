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
    { user_id: "u1", plan_tier: "free", trial_ends_at: ago(-5), device_brand: "samsung", last_app_open_at: ago(0.5), client_info: P, display_name: "Gizli Ad" },
    { user_id: "u2", plan_tier: "pro", plan_expires_at: ago(3), store_tier: "plus", store_expires_at: ago(-3), device_brand: "garmin", last_app_open_at: ago(3), client_info: { pulvenia_at: ago(60) }, deletion_requested_at: ago(1) },
    { user_id: "u3", plan_tier: "free", device_brand: "garmin", last_app_open_at: ago(20), client_info: P, is_active: false },
    { user_id: "vitalarc", plan_tier: "pro", client_info: { platform: "web" }, last_app_open_at: ago(0) },
    { user_id: "inceleme", client_info: P, feature_flags: { review_demo: true }, last_app_open_at: ago(0) },
  ],
  user_integrations: [{ user_id: "u1", connection_status: "CONNECTED" }, { user_id: "u2", connection_status: "ERROR" }, { user_id: "vitalarc", connection_status: "CONNECTED" }],
  ai_usage_events: [
    { user_id: "u1", provider: "gemini", ok: true, input_tokens: 10, output_tokens: 4 },
    { user_id: "u1", provider: "groq", ok: false, input_tokens: 0, output_tokens: 0 },
    ...Array.from({ length: 1500 }, () => ({ user_id: "vitalarc", provider: "gemini", ok: true, input_tokens: 9, output_tokens: 9 })),
    { user_id: "u2", provider: "gemini", ok: true, input_tokens: 5, output_tokens: 1 },
  ],
  app_feedback: [{ user_id: "u1", kind: "hata", created_at: ago(2), body: "Gizli metin" }, { user_id: "u3", kind: null, created_at: ago(30) }, { user_id: "vitalarc", kind: "hata", created_at: ago(1) }],
};
const users = [["u1", 2], ["u2", 90], ["u3", 40], ["vitalarc", 1], ["inceleme", 1]].map(([id, d]) => ({ id, created_at: ago(d), email: "gizli@example.invalid" }));

let handler, fail = false, writes = 0;
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "x" };
const client = {
  from: (t) => {
    const q = { select: () => q, order: () => q, gte: () => q, range: async (a, b) => fail ? { error: Error("gizli ayrıntı") } : { data: db[t].slice(a, b + 1) } };
    for (const w of ["insert", "update", "upsert", "delete"]) q[w] = () => { writes++; return q; };
    return q;
  },
  auth: { admin: { listUsers: async () => ({ data: { users } }) } },
};
const src = shared + read("supabase/functions/hq-summary/index.ts").replace(/^import .*$/gm, "");
class FixedDate extends Date { static now() { return now; } }
new Function("Deno", "createClient", "Date", "console", src)({ env: { get: (k) => env[k] }, serve: (f) => { handler = f; } }, () => client, FixedDate, { error() {} });

(async () => {
  const call = (key, method = "GET") => handler(new Request("https://example.invalid", { method, headers: key ? { "x-hq-key": key } : {} }));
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
  fail = true;
  const bad = await call(KEY);
  assert.equal(bad.status, 500);
  assert.doesNotMatch(await bad.text(), /gizli/);
  assert.equal(writes, 0);
  console.log("hq-summary: yalnız Pulvenia sayıları, kişisel veri yok, anahtarsız istek reddedilir.");
})().catch((e) => { console.error(e); process.exit(1); });
