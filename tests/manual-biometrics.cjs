// Node 24 · Gerçek işlem dalını ağ ve kullanıcı verisi olmadan çalıştırır.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { stripTypeScriptTypes } = require("node:module");
const read = file => readFileSync(file, "utf8");
const engine = read("supabase/functions/garmin-coach-engine/index.ts");
const start = engine.indexOf('if (action === "upsertBiometric")');
const end = engine.indexOf('if (action === "logWorkout")', start);
assert(start > 0 && end > start);
const execute = new Function("body", "supabase", `
  const action = body.action, ist = { dateStr: "2026-12-13" }, userId = "test";
  const reply = (json, status = 200) => ({ json, status });
  ${stripTypeScriptTypes("async function run() {" + engine.slice(start, end) + "}")}
  return run();
`);
const device = Object.freeze({ steps: 1234, steps_manual: false, rhr: 55, spo2_avg: 97 });
let manual = null, failure = "", writes = 0;
const db = {
  from(table) {
    const filters = {};
    let patch, insert;
    return {
      select() { return this; },
      eq(k, v) { filters[k] = v; return this; },
      insert(data) { insert = true; patch = data; return this; },
      update(data) { patch = data; return this; },
      maybeSingle() {
        const scope = insert ? patch : filters;
        assert.equal(scope.user_id, "test");
        assert.equal(scope.log_date, "2026-12-13");
        if (!patch) return { data: table === "daily_biometrics" ? device : manual, error: failure === "read" };
        assert.equal(table, "manual_biometrics");
        if (failure === "race") return insert ? { error: { code: "23505" } } : { data: null };
        if (!insert) assert.equal(filters.revision, manual.revision);
        writes++;
        manual = { revision: 1, ...manual, ...patch };
        return { data: manual };
      },
    };
  },
};
const save = async (status, changes, previous = {}, extra = {}) => {
  const result = await execute({ action: "saveManualBiometrics", log_date: "2026-12-13",
    changes, previous, revision: manual?.revision ?? 0, ...extra }, db);
  assert.equal(result.status, status);
};
(async () => {
  await save(409, {}, {}, { action: "upsertBiometric" });
  for (const value of [null, "", false, "0", -1, 200001, 0.5]) await save(400, { steps: value });
  for (const key of ["steps_manual", "spo2_avg", "user_id", "constructor"]) await save(400, { [key]: 1 });
  for (const log_date of ["2026-02-30", "2026-12-14", ""]) await save(400, { steps: 0 }, {}, { log_date });
  await save(400, {});
  await save(409, { steps: 0 }, { steps: null });
  await save(400, { steps: 1234 }, { steps: 1234 });
  failure = "read";
  await save(500, { steps: 0 }, { steps: 1234 });
  failure = "race";
  await save(409, { steps: 0 }, { steps: 1234 });
  failure = "";
  await save(200, { sleep_score: 0 }, { sleep_score: null });
  assert.deepEqual(Object.keys(manual).sort(), ["log_date", "revision", "sleep_score", "user_id"]);
  await save(200, { steps: 0 }, { steps: 1234 });
  assert.equal(manual.sleep_score, 0);
  assert.equal(manual.steps, 0);
  await save(409, { rhr: 60 }, { rhr: 55 }, { revision: 1 });
  failure = "race";
  await save(409, { rhr: 60 }, { rhr: 55 });
  failure = "";
  await save(200, { steps: 1234 }, { steps: 0 });
  assert.equal(manual.steps, null);
  assert.equal(writes, 3);
  console.log("Günlük ölçüm testleri geçti.");
})();
