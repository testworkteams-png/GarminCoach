// Node 24. Motorun ilgili dallarını yalnızca bellek içi örneklerle çalıştırır.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const src = readFileSync("supabase/functions/garmin-coach-engine/index.ts", "utf8");
const branches = ["cancelAccountDeletion", "updateAppCredentials", "setBgLocation", "reportBackgroundLocation", "update_settings"];
const code = branches.map((action) => {
  const start = src.indexOf('    if (action === "' + action + '") {');
  const end = src.indexOf("\n    }", start);
  assert(start >= 0 && end > start);
  return src.slice(start, end + 6);
}).join("\n");
const run = new Function("body", "settings", "supabase", stripTypeScriptTypes(`
  async function execute() {
    const {action} = body, userId = "example", ACCOUNT_DELETION_GRACE_DAYS = 7;
    const reply = (json, status = 200) => ({...json,status});
    const aktifKonumuBelirle = () => ({}), havaMotoruVeAksamKadran = () => ({}), ist = {};
    ${code}
  }
`) + "return execute();");

function db(error = null) {
  return {
    patch: null,
    from(table) {
      const query = {
        eq(key, val) {
          if (key === "user_id") assert.equal(val, "example");
          if (key === "deletion_requested_at") this.requested = val;
          return this;
        },
        gt(key, cutoff) {
          assert.equal(key, "deletion_requested_at");
          this.valid = Date.parse(this.requested) > Date.parse(cutoff);
          return this;
        },
        select() { return this; },
        single: () => ({ data: this.patch, error }),
        maybeSingle() { return { data: this.valid ? { user_id: "example" } : null, error }; },
        insert() {},
        update: (patch) => {
          if (table === "athlete_settings") this.patch = patch;
          return query;
        },
      };
      return query;
    },
  };
}

(async () => {
  const rename = { action: "updateAppCredentials", display_name: "Örnek" };
  assert.equal((await run(rename, {}, db("error"))).status, 500);
  assert.equal((await run(rename, {}, db())).display_name, "Örnek");
  for (const days of [1, 7, 8]) {
    const deletion_requested_at = new Date(Date.now() - days * 86400000).toISOString();
    const result = await run({ action: "cancelAccountDeletion" }, { deletion_requested_at }, db());
    assert.equal(result.status, days < 7 ? 200 : 409);
  }
  const mock = db();
  const fixed = { manual_city_override: "Ankara", bg_location_enabled: true };
  await run({ action: "update_settings", manual_city_override: fixed.manual_city_override }, {}, mock);
  assert.equal(mock.patch.bg_location_enabled, false);
  assert.equal((await run({ action: "setBgLocation", enabled: true }, fixed, db())).status, 409);
  assert.equal((await run({ action: "reportBackgroundLocation" }, fixed, db())).disabled, true);

  // v598 — Konumu bilinmeyen hesaba sabit şehir ve onun havası yazılmaz; hava servisi hiç çağrılmaz.
  const part = (from, to) => { const i = src.indexOf(from), j = src.indexOf(to, i); assert(i >= 0 && j > i, from); return src.slice(i, j); };
  const place = new Function("fetch", stripTypeScriptTypes([
    part("const knownCity =", "\n\n"), part("async function aktifKonumuBelirle(", "\nfunction kiyafetOnerisiUret("),
    part("async function havaMotoruVeAksamKadran(", "\nfunction detectRedFlags("), part("function yerelGunlukYorumOlustur(", "\nfunction yerelHaftalikProgramOlustur("),
  ].join("\n")) + "\nconst alertIssueSummary = () => ''; return { knownCity, aktifKonumuBelirle, havaMotoruVeAksamKadran, yerelGunlukYorumOlustur };")(() => { throw new Error("ağ çağrısı"); });
  let saved = null;
  const chain = { select: () => chain, eq: () => chain, neq: () => chain, not: () => chain, order: () => chain, limit: async () => ({ data: [] }), update: (p) => { saved = p; return chain; } };
  const old = { default_city: "Örnekşehir", default_lat: 1, default_lon: 2, active_city: "Örnekşehir", location_source: "DEFAULT" };
  const loc = await place.aktifKonumuBelirle({ from: () => chain }, "example", old);
  assert.deepEqual(loc, { active_city: null, active_lat: null, active_lon: null, location_source: "DEFAULT" });
  assert.equal(saved.active_city, null);
  assert.deepEqual(await place.havaMotoruVeAksamKadran({ from: () => chain }, "example", old, loc, "2026-12-25"), { eveningWeather: null, forecast7d: [] });
  assert.equal(place.knownCity(old), null);
  assert.equal(place.knownCity({ active_city: "Ankara", location_source: "MANUAL" }), "Ankara");
  const brief = place.yerelGunlukYorumOlustur({ readiness_score: 70 }, null, [], { dayOfWeekTr: "Cuma" }, {});
  assert(!/°C|null|undefined|hava kalitesi/.test(brief.evening_walk_plan), brief.evening_walk_plan);
  assert(!/Ümraniye|"İstanbul"/.test(src), "Sabit şehir");
  console.log("Motor hesap ve konum testleri geçti.");
})().catch((e) => { console.error(e); process.exitCode = 1; });
