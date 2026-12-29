// HQ üye işlemleri: veri maskeli çıkar, okuma anahtarıyla değişiklik yapılamaz, yalnız Pulvenia üyesi yönetilir.
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const read = (f) => stripTypeScriptTypes(readFileSync("supabase/functions/" + f, "utf8")).replace(/^import .*$/gm, "").replace(/^export /gm, "");
const engine = readFileSync("supabase/functions/garmin-coach-engine/index.ts", "utf8");
const now = Date.parse("2026-12-30T12:00:00Z"), ago = (d) => new Date(now - d * 86400000).toISOString();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const P = { app: "pulvenia", pulvenia_at: ago(1), apk_name: "1.0.92" };
const db = {
  athlete_settings: [
    { user_id: id(1), display_name: "Zeynepsu Örnekoğlu", adult_confirmed: true, client_info: P, plan_tier: "free", trial_ends_at: ago(-5), last_app_open_at: ago(1), deletion_requested_at: ago(2) },
    { user_id: id(2), display_name: "Kaan", client_info: P, plan_tier: "pro", plan_expires_at: ago(-9), last_app_open_at: ago(0) },
    { user_id: id(3), display_name: "Vitalcı", client_info: { platform: "web" }, plan_tier: "free" },
    { user_id: id(4), display_name: "Yönetici", role: "admin", client_info: P, plan_tier: "free" },
    { user_id: id(5), display_name: "İnceleme", client_info: P, feature_flags: { review_demo: true }, plan_tier: "free" },
  ],
  user_integrations: [{ user_id: id(1), connection_status: "ERROR", last_error: "gizli hata" }],
  password_reset_requests: [1, 3, 4, 5].map((n) => ({ id: id(10 + n), user_id: id(n), status: "pending", requested_at: ago(0) }))
    .concat({ id: id(20), user_id: id(2), status: "used", requested_at: ago(1) }),
  invite_codes: [{ id: id(30), code: "GC-ABCDEF", label: "gizli not", is_active: true, used_count: 0, max_uses: 1, assigned_tier: "plus", created_at: ago(1) }],
  app_feedback: [
    { id: id(41), user_id: id(1), body: "Ben Zeynepsu'yum, zeynep@example.com veya 0532 111 22 33. Tansiyonum 145/95, nabzım 88 çıktı, kilom 71,5 kg", ai_summary: "Zeynepsunun nabız 88 sorunu", status: "fits", kind: "veri", created_at: ago(1), hq_status: "new" },
    { id: id(42), user_id: id(2), body: "Koç yanıtı bildirimi\ngizli sağlık verisi", ai_summary: "gizli", status: "fits", created_at: ago(2), hq_status: "new" },
    { id: id(43), user_id: id(3), body: "gizli vitalarc", status: "fits", created_at: ago(1), hq_status: "new" },
  ],
};
const users = [1, 2, 3, 4, 5].map((n) => ({ id: id(n), created_at: ago(9), email: n === 1 ? "zey-ornek@gmail.com" : `kisi${n}@ozelalan.example` }));

let handler, broken = false;
const client = {
  from: (t) => {
    let rows = db[t], patch = null, del = false;
    const run = (list = rows) => {
      if (broken) return { error: Error("gizli ayrıntı") };
      if (patch) list.forEach((r) => Object.assign(r, patch));
      if (del) db[t] = db[t].filter((r) => !list.includes(r));
      return { data: list.map((r) => ({ ...r })) };
    };
    const q = { select: () => q, order: () => q, limit: () => q,
      eq: (k, v) => { rows = rows.filter((r) => r[k] === v); return q; }, in: (k, v) => { rows = rows.filter((r) => v.includes(r[k])); return q; },
      range: async (a, b) => run(rows.slice(a, b + 1)), maybeSingle: async () => { const r = run(); return r.error ? r : { data: r.data[0] || null }; },
      update: (p) => { patch = p; return q; }, delete: () => { del = true; return q; }, insert: async (r) => { db[t].push({ id: id(99), is_active: true, used_count: 0, created_at: ago(0), ...r }); return { data: null }; },
      then: (ok, no) => Promise.resolve(run()).then(ok, no) };
    return q;
  },
  auth: { admin: { listUsers: async () => ({ data: { users } }) } },
};
const env = { SUPABASE_URL: "https://example.invalid", SUPABASE_SERVICE_ROLE_KEY: "sunucu-anahtari" };
const src = ["_shared/feedback-triage.ts", "_shared/hq-summary.ts", "_shared/hq-common.ts", "_shared/hq-admin.ts", "hq-admin/index.ts"].map(read).join("\n");
class FixedDate extends Date { static now() { return now; } }
new Function("Deno", "createClient", "Date", "console", src)({ env: { get: (k) => env[k] }, serve: (f) => { handler = f; } }, () => client, FixedDate, { error() {} });

(async () => {
  const R = "r".repeat(40), W = "w".repeat(40);
  const get = (view, key = R) => handler(new Request("https://example.invalid/?view=" + view, { headers: { "x-hq-key": key } }));
  const post = async (body, key = W) => { const r = await handler(new Request("https://example.invalid/", { method: "POST", headers: { "x-hq-key": key }, body: JSON.stringify(body) })); return [r.status, await r.json()]; };

  assert.equal((await get("members")).status, 503, "Anahtar yok");
  Object.assign(env, { HQ_ADMIN_READ_KEY: R, HQ_ADMIN_WRITE_KEY: R });
  assert.equal((await get("members")).status, 503, "İki anahtar aynı olamaz");
  env.HQ_ADMIN_WRITE_KEY = W;
  assert.equal((await get("members", W)).status, 401);
  assert.equal((await post({ action: "revoke_invite", id: id(30) }, R))[0], 401, "Okuma anahtarı değişiklik yapamaz");
  assert.equal(db.invite_codes[0].is_active, true);

  const text = await (await get("members")).text(), out = JSON.parse(text);
  assert.deepEqual(out.members.map((m) => [m.name, m.email, m.tier, m.tier_source, m.connection]), [
    ["K***", "ki***@***.example", "pro", "panel", "NOT_CONFIGURED"], ["Z*** Ö***", "ze***@gmail.com", "pro", "deneme", "ERROR"]]);
  assert.equal(out.members[1].deletion_due_at, ago(-5));
  assert.deepEqual(out.resets.map((r) => r.id), [id(11)], "Yalnız Pulvenia üyesinin açık talebi");
  assert.deepEqual([out.invites[0].code_end, out.invites[0].state], ["EF", "acik"]);
  assert.doesNotMatch(text, /zey-|zeynepsu|örnekoğlu|kaan|kisi\d|ozelalan|gizli|ABCDEF|00000000-0000-4000-8000-00000000000\d"/i, "Açık ad, e-posta, gerçek kimlik, not ve kod çıkmaz");

  const ftext = await (await get("feedback")).text(), items = JSON.parse(ftext).items;
  assert.deepEqual(items.map((f) => [f.id, f.coach_report]), [[id(41), false], [id(42), true]]);
  assert.equal(items[1].text, null);
  assert.doesNotMatch(ftext, /zeynep|0532|145|88|71|gizli/i, "Ad, iletişim, ölçüm ve koç bildirimi çıkmaz");
  assert.match(items[0].text, /\[ad\].*\[e-posta\].*\[numara\].*\[değer\]/);

  const ref = out.members[1].ref;
  assert.deepEqual(await post({ action: "set_plan", ref, tier: "plus", expires: "2026-12-29" }), [400, { ok: false, error: "invalid_plan" }]);
  assert.equal((await post({ action: "set_plan", ref, tier: "plus", expires: "2027-01-31" }))[0], 200);
  assert.deepEqual([db.athlete_settings[0].plan_tier, db.athlete_settings[0].plan_expires_at], ["plus", "2027-01-31T20:59:59.000Z"]);
  assert.equal((await post({ action: "set_active", ref, active: false }))[0], 200);
  assert.equal(db.athlete_settings[0].is_active, false);
  const { memberRef } = new Function(src.replace(/Deno\.serve[\s\S]*$/, "") + "\nreturn { memberRef };")();
  for (const n of [3, 4, 5]) assert.equal((await post({ action: "set_active", ref: await memberRef(id(n), env.SUPABASE_SERVICE_ROLE_KEY), active: false }))[0], 404, "VitalArc, yönetici ve inceleme hesabı yönetilemez");
  assert.equal((await post({ action: "set_active", ref: id(1), active: false }))[0], 404);

  const [st, issued] = await post({ action: "issue_reset", id: id(11) });
  const row = db.password_reset_requests[0];
  assert.equal(st, 200);
  assert.match(issued.code, /^\d{6}$/);
  assert.equal(row.code_hash, createHash("sha256").update(`${row.id}:${issued.code}`).digest("hex"), "Motorun doğruladığı biçim");
  assert.ok(engine.includes("const hash = await sha256Hex(`${rr.id}:${code}`);") && engine.includes("const PW_RESET_CODE_TTL_MS = 30 * 60 * 1000;") && engine.includes("const ACCOUNT_DELETION_GRACE_DAYS = 7;"), "Motorun kuralı değişti");
  assert.deepEqual([row.status, row.attempts, Date.parse(row.code_expires_at) - now], ["code_issued", 0, 1800000]);
  for (const n of [13, 14, 15, 20]) assert.equal((await post({ action: "issue_reset", id: id(n) }))[0], 404, "Başka hesaba ve kapanmış talebe kod verilmez");
  assert.equal((await post({ action: "cancel_reset", id: id(11) }))[0], 200);
  assert.deepEqual([row.status, row.code_hash], ["cancelled", null]);

  const [, inv] = await post({ action: "create_invite", tier: "pro", brand: "samsung", max_uses: 2, expires_days: 30 });
  assert.match(inv.code, /^GC-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(db.invite_codes[1].created_by, id(4));
  for (const bad of [{ max_uses: 0 }, { max_uses: 101 }, { expires_days: 0 }, { tier: "x" }, { brand: "x" }]) assert.equal((await post({ action: "create_invite", tier: "pro", brand: "samsung", max_uses: 2, expires_days: 30, ...bad }))[0], 400);
  assert.equal((await post({ action: "revoke_invite", id: id(30) }))[0], 200);
  assert.equal(db.invite_codes[0].is_active, false);

  assert.equal((await post({ action: "set_feedback", id: id(41), status: "resolved" }))[0], 200);
  assert.deepEqual([db.app_feedback[0].hq_status, db.app_feedback[0].status], ["resolved", "fits"]);
  assert.equal((await post({ action: "set_feedback", id: id(41), status: "x" }))[0], 400);
  assert.equal((await post({ action: "delete_feedback", id: id(43) }))[0], 404);
  assert.equal((await post({ action: "delete_feedback", id: id(41) }))[0], 200);
  assert.deepEqual(db.app_feedback.map((f) => f.id), [id(42), id(43)]);
  assert.equal((await post({ action: "x" }))[0], 400);
  assert.equal((await post(null))[0], 400);

  broken = true;
  const bad = await get("members");
  assert.equal(bad.status, 500);
  assert.doesNotMatch(await bad.text(), /gizli/);
  console.log("hq-admin: maskeli üye verisi, ayrı anahtarlar, yalnız Pulvenia üyesine işlem.");
})().catch((e) => { console.error(e); process.exit(1); });
