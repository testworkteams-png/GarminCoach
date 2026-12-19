const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const src = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const branch = src.slice(src.indexOf('    if ((action === "undoFreshWorkout"'),src.indexOf('    if (action === "logWorkout")'));
const run = new Function("body","supabase","effectiveTier","actor",stripTypeScriptTypes(`
  async function processEntry() {
    const action = body.action, OWNER_UUID = "test", userId = actor || OWNER_UUID;
    const reply = (data,status=200) => ({...data,status});
    const hasPlanTier = tier => tier!=="free";
    ${branch}
  }
`)+"return processEntry();");
const rows = [];
const db = {from(table) {
  assert.equal(table,"activities");
  let found = rows.slice();
  return {
    select(){return this;}, delete(){return this;},
    eq(k,v){found=found.filter(r=>(k==="session_comparison->>manual_entry"?String(r.session_comparison?.manual_entry):r[k])===v);return this;},
    gte(k,v){found=found.filter(r=>Date.parse(r[k])>=Date.parse(v));return this;},
    lt(k,v){return {data:found.filter(r=>Date.parse(r[k])<Date.parse(v))};},
    insert(a){rows.push(a);return {};},
    maybeSingle(){if(found.length===1) rows.splice(rows.indexOf(found[0]),1);return {data:found[0]};}
  };
}};
(async()=>{
  const entry = {action:"logFreshWorkout",activity_type:"strength_training",duration_min:30,start_time_local:"2025-01-01T00:10:00+03:00",total_sets:3};
  assert.equal((await run(entry,db,"pro","other")).status,403);
  assert.equal((await run({action:"undoFreshWorkout"},db,"pro","other")).status,403);
  for (const change of [{duration_min:0},{duration_min:1.2},{total_sets:101},{avg_hr:500},{distance_km:1},
    {start_time_local:"2099-01-01T00:10:00+03:00"},{start_time_local:"2025-02-30T00:10:00+03:00"},{plan_muscles:["Core"]}]) {
    assert.equal((await run({...entry,...change},db,"free")).status,400);
  }
  const watch = {...entry,user_id:"test",source_app:"garmin",duration_seconds:3600,activity_id:Date.now()-100};
  rows.push(watch);
  assert.equal((await run(entry,db,"plus")).conflict,true);
  assert.equal(rows.length,1);
  const {activity} = await run({...entry,separate:true,plan_muscles:["Core","Bacak"]},db,"plus");
  assert.equal(activity.start_time_local,"2024-12-31T21:10:00.000Z");
  assert.equal(activity.session_comparison.total_sets,3);
  assert.equal(activity.distance_meters,null);
  assert.equal(activity.avg_hr,null);
  assert.equal(activity.exercise_sets,undefined);
  assert.equal((await run({...entry,separate:true},db)).status,409);
  const undo = id=>run({action:"undoFreshWorkout",activity_id:id},db);
  rows.push({...activity,user_id:"other"});
  assert.equal((await undo(watch.activity_id)).status,400);
  assert.equal((await undo(activity.activity_id)).ok,true);
  assert.equal((await undo(activity.activity_id)).status,400);
  assert.equal(rows.length,2);
  const walk = await run({...entry,activity_type:"walking",start_time_local:"2025-01-01T01:10:00+03:00",total_sets:null,distance_km:3},db);
  assert.equal(walk.activity.distance_meters,3000);
  console.log("Saatsiz seans ve kullanıcıya özel geri alma geçti.");

  const helperStart = src.indexOf("function normalizeRouteCoords(");
  const helperEnd = src.indexOf("// v103 —");
  const helperSrc = src.slice(helperStart, helperEnd);
  const bfStart = src.indexOf('    if (action === "backfillActivityRoutes") {');
  const bfEnd = src.indexOf('    if (action === "yeniAntrenmanKontrol"');
  const bfSrc = src.slice(bfStart, bfEnd);
  assert.ok(helperStart > 0 && helperEnd > helperStart && bfStart > 0 && bfEnd > bfStart, "rota kurtarma dilimleri");
  const helpers = new Function(stripTypeScriptTypes(helperSrc) + "\nreturn { normalizeRouteCoords, downsampleRoutePreview, extractRouteFromGarminDetails, isOutdoorGpsRouteCandidateRow };")();
  assert.equal(helpers.normalizeRouteCoords([[0, 0], [41.02, 29.10]]), null);
  assert.deepEqual(helpers.downsampleRoutePreview([{ lat: 41.02001, lon: 29.10001 }, { lat: 0, lon: 0 }, { latitude: 41.03001, longitude: 29.11001 }]), [[41.02, 29.1], [41.03, 29.11]]);
  assert.deepEqual(helpers.extractRouteFromGarminDetails({
    metricDescriptors: [{ key: "directLatitude", metricsIndex: 0 }, { key: "directLongitude", metricsIndex: 1 }],
    activityDetailMetrics: [{ metrics: [41.021, 29.101] }, { metrics: [41.025, 29.108] }],
  }), [[41.021, 29.101], [41.025, 29.108]]);
  assert.equal(helpers.isOutdoorGpsRouteCandidateRow({ source_app: "garmin", activity_type: "indoor_rowing", distance_meters: 2500 }), false);
  assert.equal(helpers.isOutdoorGpsRouteCandidateRow({ source_app: "manual", activity_type: "walking", distance_meters: 3000, start_lat: 41, start_lon: 29 }), false);
  assert.equal(helpers.isOutdoorGpsRouteCandidateRow({ source_app: "garmin", activity_type: "walking", distance_meters: 4000 }), true);

  const actRows = [
    { user_id: "u1", activity_id: 1, activity_type: "walking", source_app: "garmin", distance_meters: 3000, start_lat: 41.02, start_lon: 29.1, route_preview: null, time_series: { labels: ["0 dk"], hr: [100], route: [[41.02, 29.1], [41.03, 29.11]] } },
    { user_id: "u1", activity_id: 2, activity_type: "walking", source_app: "garmin", distance_meters: 4000, start_lat: 41.02, start_lon: 29.1, route_preview: null, time_series: { labels: ["0 dk"], hr: [105], route: null } },
    { user_id: "u2", activity_id: 3, activity_type: "walking", source_app: "garmin", distance_meters: 5000, start_lat: 41.02, start_lon: 29.1, route_preview: null, time_series: { route: [[41.02, 29.1], [41.04, 29.12]] } },
    ...Array.from({ length: 8 }, (_, i) => ({ user_id: "u1", activity_id: 100 + i, activity_type: "walking", source_app: "garmin", distance_meters: 2000, start_lat: 41.02, start_lon: 29.1, route_preview: [[41.02, 29.1], [41.025, 29.105]], time_series: null })),
  ];
  const savedUpdates = [];
  const mockDb = {
    from(table) {
      assert.equal(table, "activities");
      const filters = [];
      let pendingUpdate = null;
      return {
        select() { return this; },
        update(patch) { pendingUpdate = patch; return this; },
        eq(k, v) { filters.push((r) => r[k] === v); return this; },
        in(k, arr) {
          filters.push((r) => arr.includes(r[k]));
          return Promise.resolve({ data: actRows.filter((r) => filters.every((f) => f(r))) });
        },
        then(resolve, reject) {
          if (pendingUpdate) {
            for (const r of actRows.filter((x) => filters.every((f) => f(x)))) {
              Object.assign(r, pendingUpdate);
              savedUpdates.push({ id: r.activity_id, patch: pendingUpdate });
            }
          }
          return Promise.resolve({ error: null }).then(resolve, reject);
        },
      };
    },
  };
  let fetchCalls = 0;
  const origFetch = global.fetch;
  global.fetch = async () => {
    fetchCalls++;
    return {
      ok: true,
      json: async () => ({
        metricDescriptors: [{ key: "directLatitude", metricsIndex: 0 }, { key: "directLongitude", metricsIndex: 1 }],
        activityDetailMetrics: [{ metrics: [41.021, 29.101] }, { metrics: [41.026, 29.109] }],
      }),
    };
  };
  try {
    const runBackfill = new Function(
      "body", "supabase", "userId", "integration", "resolveGarminCredentials", "exchangeGarminBearerToken",
      stripTypeScriptTypes(helperSrc + `\nasync function _runBf() { const action = "backfillActivityRoutes"; const reply = (d, status=200) => ({...d, status}); ${bfSrc} }`) + "\nreturn _runBf();"
    );
    const res = await runBackfill(
      { activity_ids: [1, 2, 3, 100, 101, 102, 103, 104, 105, 106, 107] },
      mockDb,
      "u1",
      {},
      () => ({ garminKey: "GCDC_TEST", base: "https://example.test" }),
      async () => "tok"
    );
    assert.equal(res.status, 200);
    assert.ok(res.routes["1"] && res.routes["2"], "DB ve Garmin yedek rotalari");
    assert.equal(res.routes["3"], undefined, "baska kullanici korumasi");
    assert.equal(res.checked, 7, "maks 8 benzersiz ID siniri");
    assert.equal(fetchCalls, 1, "yalniz eksik Garmin satirina istek");
    assert.deepEqual(actRows[1].time_series.hr, [105], "mevcut nabiz serisi korundu");
    assert.ok(savedUpdates.some((u) => u.id === 1 && u.patch.route_preview));
    assert.ok(savedUpdates.some((u) => u.id === 2 && u.patch.route_preview && u.patch.time_series?.route?.length === 2));
  } finally {
    global.fetch = origFetch;
  }
  console.log("Rota kurtarma yardımcıları ve backfillActivityRoutes geçti.");
})().catch(err=>{console.error(err);process.exitCode=1;});
