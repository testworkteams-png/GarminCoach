const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const src = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const branch = src.slice(src.indexOf('    if (action === "undoFreshWorkout")'),src.indexOf('    if (action === "logWorkout")'));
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
// v154 — Kullanıcının "antrenman / günlük hareket" düzeltmesi: yalnız kendi kaydına yazılır, eşitleme ezmez.
const kindTest = async () => {
  const acts = [{user_id:"test",activity_id:5,session_comparison:{water_ml:300}},{user_id:"other",activity_id:6,session_comparison:null}];
  const store = {from() {
    let found = acts.slice(), patch = null;
    return {
      select(){return this;}, update(v){patch=v;return this;},
      eq(k,v){found=found.filter(r=>r[k]===v);return this;},
      async maybeSingle(){return {data:found[0] || null};},
      then(done){found.forEach(r=>Object.assign(r,patch));return Promise.resolve({error:null}).then(done);}
    };
  }};
  const set = (activity_id,kind,actor) => run({action:"setActivityKind",activity_id,kind},store,"free",actor);
  assert.equal((await set(5,"workout")).ok,true);
  assert.deepEqual(acts[0].session_comparison,{water_ml:300,user_kind:"workout"});
  assert.equal((await set(6,"workout")).status,404);
  assert.equal(acts[1].session_comparison,null);
  for (const [id,kind] of [[5,"run"],[5,undefined],["5","workout"],[null,"movement"]]) assert.equal((await set(id,kind)).status,400);
  assert.equal(acts[0].session_comparison.user_kind,"workout");

  const sync = new Function("supabase","actCandidates",stripTypeScriptTypes(`
    const userId = "u", settings = {}, userMaxHr = 180; let syncedActivities = 0;
    const clampOptNum = (v,min,max,round) => v==null ? null : round ? Math.round(v) : Number(v), normalizeRouteCoords = () => null, downsampleRoutePreview = () => null, buildMuscleHeatmapFromActivity = () => ({});
    const resolveHcActivityTypeAndName = t => ({type:t,name:"Yürüyüş"}), HC_WATCH_SOURCE_APPS = new Set(["com.fitbit.FitbitMobile"]);
    ${src.slice(src.indexOf("function hcSpeedPower"),src.indexOf("// v90 — Aynı hareket birden çok"))}
    ${src.slice(src.indexOf("function hcSessionRank"),src.indexOf("function resolveHcActivityTypeAndName"))}
    async function go() { ${src.slice(src.indexOf("      const exActMap = new Map"),src.indexOf("      let syncedBody = 0;"))} }
  `)+"return go();");
  const start = "2025-01-01T10:00:00Z", walk = (id,minutes,app,comparison) => ({user_id:"u",activity_id:id,start_time_local:start,duration_seconds:minutes*60,source_app:app,recording_method:2,session_comparison:comparison,ai_post_workout_analysis:{}});
  const feed = async (saved,id,minutes,app="com.fitbit.FitbitMobile",more={}) => {
    const table = [saved];
    await sync({from:()=>{
      let found = table.slice(), drop = false, cols = null;
      const q = {select:c=>{cols=c.split(",");return q;},gte:()=>q,delete:()=>{drop=true;return q;},eq:(k,v)=>{found=found.filter(r=>r[k]===v);return q;},in:(k,v)=>{found=found.filter(r=>v.includes(r[k]));return q;},lte:()=>q,
        upsert:async r=>{const i=table.findIndex(x=>x.activity_id===r.activity_id);i<0?table.push(r):Object.assign(table[i],r);return {error:null};},
        then:done=>{if(drop) found.forEach(r=>table.splice(table.indexOf(r),1));return Promise.resolve({data:cols ? found.map(r=>Object.fromEntries(cols.map(c=>[c,r[c]]))) : found}).then(done);}};
      return q;
    }},[{actId:id,startIso:start,raw:{activity_type:"walking",duration_seconds:minutes*60,recording_method:2,origin_app:app,...more}}]);
    return table;
  };
  const mine = {water_ml:1,user_kind:"workout"}, fitbit = "com.fitbit.FitbitMobile";
  for (const [saved,id,minutes,name] of [[walk(1,30,fitbit,mine),1,30,"aynı kayıt"],[walk(1,30,fitbit,mine),1,45,"süresi değişen kayıt"],[walk(1,30,"com.google.android.apps.fitness",mine),2,30,"daha iyi kaynağın kopyası"]]) {
    const table = await feed(saved,id,minutes);
    assert.equal(table.length,1,name);
    assert.equal(table[0].activity_id,id,name);
    assert.equal(table[0].session_comparison.user_kind,"workout",name);
    assert.equal(table[0].auto_detected,true,name);
  }
  const plain = await feed(walk(1,30,fitbit,{water_ml:1}),1,45);
  assert.equal("user_kind" in plain[0].session_comparison,false,"düzeltilmemiş kayda işaret yazılmaz");
  // Hız ve güç yazılır, bunları göndermeyen eşitleme (eski APK) kayıtlı değeri silmez.
  const [ride] = await feed(walk(1,30,fitbit,null),1,30,fitbit,{speed_series:[2,null,3],avg_speed:2.5,max_speed:3.5,power_series:[150,0,210],avg_power:120,max_power:260});
  const kept = {speed_kmh:[7.2,null,10.8],speed_kmh_avg:9,speed_kmh_max:12.6,power_w:[150,0,210],power_w_avg:120,power_w_max:260};
  const saved = r => Object.fromEntries(Object.entries(r.time_series).filter(([k]) => /^(speed|power)/.test(k)));
  assert.deepEqual(saved(ride),kept);
  assert.deepEqual(saved((await feed(ride,1,30))[0]),kept);
  assert.deepEqual(saved(plain[0]),{},"hız ve güç yoksa alan açılmaz");
  // Nabızda ölçümsüz dilim yerinde kalır, bölgeler yalnız ölçülen dilimlerden hesaplanır (en yüksek nabız 180).
  const [beat] = await feed(walk(1,30,fitbit,null),1,30,fitbit,{hr_series:[100,null,null,120.4,150,170]});
  assert.deepEqual(beat.time_series.hr,[100,null,null,120,150,170]);
  assert.deepEqual(beat.time_series.labels,["0 dk","6 dk","12 dk","18 dk","24 dk","30 dk"]);
  assert.deepEqual(beat.hr_zones.map(z=>z.seconds),[450,450,0,450,450]);
  const [none] = await feed(walk(1,30,fitbit,null),1,30,fitbit,{hr_series:[null,null]});
  assert.deepEqual([none.time_series.hr,none.time_series.labels,none.hr_zones],[[],[],null]);
};
const planSrc = src.slice(src.indexOf("const DAY_PLAN_KINDS"),src.indexOf("function yerelHaftalikProgramOlustur("));
const {cleanDayPlan,recentWorkoutsForPlan} = new Function(stripTypeScriptTypes(planSrc)+"return {cleanDayPlan,recentWorkoutsForPlan};")();
assert.deepEqual(cleanDayPlan({kind:" Run ",minutes:"33",why:"Dün  dinlendin."}),{kind:"run",minutes:35,why:"Dün dinlendin."});
assert.deepEqual(cleanDayPlan({kind:"rest",minutes:40,why:"Dinlen."}),{kind:"rest",minutes:0,why:"Dinlen."});
assert.equal(cleanDayPlan({kind:"run",minutes:500,why:"x"}).minutes,60);
for (const bad of [null,"run",{},{kind:"box",minutes:30,why:"x"},{kind:"run",minutes:5,why:"x"},{kind:"run",minutes:30},{kind:"run",minutes:30,why:"x".repeat(141)}]) assert.equal(cleanDayPlan(bad),null);
assert.deepEqual(recentWorkoutsForPlan([{start_time_local:"2025-01-01T23:30:00+03:00",duration_seconds:1810,activity_type:"running",avg_hr:140},{duration_seconds:60}],"2025-01-02"),[{days_ago:1,type:"running",min:30,avg_hr:140}]);
const tpl = readFileSync("supabase/functions/_shared/goal-templates.ts","utf8");
const {coachChatStyle,coachChatMemory,coachHrvLine} = new Function(stripTypeScriptTypes(tpl).replace(/^export /gm,"")+"\nreturn {coachChatStyle,coachChatMemory,coachHrvLine};")();
const tone = t => coachChatStyle({onboarding_survey:{tone:t}});
assert.match(tone("brief").length,/2-3 kısa cümle/);
assert.match(tone("detailed").length,/5-7 cümle/);
assert.doesNotMatch(tone("detailed").voice,/terimsiz/);
assert.match(tone("motivating").length,/3-4 cümle/);
for (const s of [null,{},{onboarding_survey:{tone:"x"}}]) assert.deepEqual(coachChatStyle(s),{voice:"Sade, teknik terimsiz, samimi",length:"2-4 cümle"});
const chat = ["a","İyi miyim?","c","d"].map(q=>({q,a:q+"!"}));
assert.deepEqual(coachChatMemory(chat," iyi miyim? ").map(h=>h.q),["c","d"]);
assert.deepEqual(coachChatMemory(chat,"yeni").map(h=>h.q),["İyi miyim?","c","d"]);
assert.deepEqual(coachChatMemory([{q:"a",a:"b",at:"eski",extra:"x"}],"c"),[{q:"a",a:"b"}]);
assert.deepEqual(coachChatMemory(null,"x"),[]);
const ask = src.slice(src.indexOf('    if (action === "askCoach")'),src.indexOf("const coachAiRes = await"));
for (const part of ["${chatStyle.voice}","${chatStyle.length}","coachChatMemory(prevHistory, question, settings)"]) assert.ok(ask.includes(part),part);
assert.doesNotMatch(ask,/2-4 cümle|teknik terimsiz/);
const band = {base_hrv_min:40,base_hrv_max:55};
assert.match(coachHrvLine(48,57,band),/bugün 48 ms, normal aralıkta; 7 günlük ortalama 57 ms, aralığın üstünde; kişinin normal aralığı 40–55 ms/);
assert.match(coachHrvLine(39,40,band),/bugün 39 ms, aralığın altında; 7 günlük ortalama 40 ms, normal aralıkta/);
assert.match(coachHrvLine(null,48,band),/bugün kayıt yok; 7 günlük ortalama 48 ms/);
for (const none of [null,undefined,0]) assert.equal(coachHrvLine(none,null,band),"HRV: kayıt yok (tahmin etme)");
assert.match(coachHrvLine(undefined,48,band),/yorumla\): 7 günlük ortalama 48 ms, normal aralıkta/);
const prompts = src.split("\n").filter(l=>l.startsWith("Bugün (${ist.dateStr}): Hazırlık")||l.includes("const prompt = `Haftalık sporcu"));
assert.equal(prompts.length,2);
for (const p of prompts) assert.doesNotMatch(p,/oparlanma[^,]*puan/);
assert.ok(src.includes("coachHrvLine(bio.hrv_nightly_avg ?? null, hrv7Avg, activeSettings)"));
assert.ok(prompts[1].includes("coachHrvLine(undefined, hrvCur || null, settings)"));
// Ekranda görünen metinler de HRV'yi "puan" diye yazmaz.
for (const [file,text] of [["motor",src],["app.js",readFileSync("app.js","utf8")]])
  for (const line of text.split("\n")) assert.doesNotMatch(line,/hrv[^`}]*\} puan/i,file);
assert.doesNotMatch(readFileSync("index.html","utf8"),/HRV \(puan\)/);
assert.match(src,/`Gece HRV \$\{bio\.hrv_nightly_avg\} ms \(uyarı/);
const askAll = src.slice(src.indexOf('    if (action === "askCoach")'),src.indexOf("coach_history: nextHistory"));
assert.ok(ask.includes("coachHrvLine(todayBio.hrv_nightly_avg ?? null, avgHrv, settings)"));
assert.doesNotMatch(askAll,/avgHrv\} puan|hrv_nightly_avg[^}]*\} puan/);
(async()=>{
  await kindTest();
  const entry = {action:"logFreshWorkout",activity_type:"strength_training",duration_min:30,start_time_local:"2025-01-01T00:10:00+03:00",total_sets:3};
  const member = await run({...entry,user_id:"test"},db,"free","other");
  assert.equal(member.activity.user_id,"other");
  const cancel = {action:"undoFreshWorkout",activity_id:member.activity.activity_id,user_id:"other"};
  assert.equal((await run(cancel,db,"pro","third")).status,400);
  assert.equal((await run(cancel,db,"free","other")).ok,true);
  assert.equal(rows.length,0);
  const expired = Date.now()-16*60000;
  rows.push({...member.activity,activity_id:expired});
  assert.equal((await run({...cancel,activity_id:expired},db,"free","other")).status,400);
  assert.equal(rows.pop().activity_id,expired);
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
  const helperSrc = src.slice(helperStart, helperEnd) + src.slice(src.indexOf("function computeKmSplitsFromDetails("), src.indexOf("function lapsToSplits("));
  const bfStart = src.indexOf('    if (action === "backfillActivityRoutes") {');
  const bfEnd = src.indexOf('    if (action === "yeniAntrenmanKontrol"');
  const bfSrc = src.slice(bfStart, bfEnd);
  assert.ok(helperStart > 0 && helperEnd > helperStart && bfStart > 0 && bfEnd > bfStart, "rota kurtarma dilimleri");
  const helpers = new Function(stripTypeScriptTypes(helperSrc) + "\nreturn { normalizeRouteCoords, downsampleRoutePreview, decodeEncodedPolyline, extractRouteFromGpxXml, extractRouteFromTcxXml, extractRouteFromGarminDetails, fetchGarminActivityRoute, isOutdoorGpsRouteCandidateRow };")();
  assert.equal(helpers.normalizeRouteCoords([[0, 0], [41.02, 29.10]]), null);
  assert.equal(helpers.normalizeRouteCoords([]), null);
  const semiPts = helpers.normalizeRouteCoords([[489385549, 347120312], [489504854, 347239617]], 3);
  assert.ok(semiPts && Math.abs(semiPts[0][0] - 41.02) < 0.01 && Math.abs(semiPts[0][1] - 29.095) < 0.02, "Garmin yarim daire donusumu");
  const encPts = helpers.decodeEncodedPolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5);
  assert.ok(encPts && encPts.length === 3 && Math.abs(encPts[0][0] - 38.5) < 0.01, "Encoded polyline cozumu");
  const gpxPts = helpers.extractRouteFromGpxXml('<gpx><trk><trkseg><trkpt lon="29.101" lat="41.021"></trkpt><trkpt lat="41.028" lon="29.110"/></trkseg></trk></gpx>', 10);
  assert.deepEqual(gpxPts, [[41.021, 29.101], [41.028, 29.11]]);
  const tcxPts = helpers.extractRouteFromTcxXml('<TrainingCenterDatabase><Trackpoint><Position><LatitudeDegrees>41.022</LatitudeDegrees><LongitudeDegrees>29.102</LongitudeDegrees></Position></Trackpoint><Trackpoint><Position><LatitudeDegrees>41.029</LatitudeDegrees><LongitudeDegrees>29.112</LongitudeDegrees></Position></Trackpoint></TrainingCenterDatabase>', 10);
  assert.deepEqual(tcxPts, [[41.022, 29.102], [41.029, 29.112]]);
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
  let refreshCalls = 0;
  const origFetch = global.fetch;
  global.fetch = async (url, init) => {
    fetchCalls++;
    const u = String(url);
    if (init?.headers?.Authorization === "Bearer expired") {
      return { ok: false, status: 401, json: async () => ({}), text: async () => "" };
    }
    if (u.includes("/files/activity/")) {
      return { ok: u.endsWith("/100") || u.endsWith("/101"), status: u.endsWith("/2") ? 404 : 200 };
    }
    if (u.includes("/export/gpx/")) {
      return {
        ok: true,
        status: 200,
        text: async () => '<gpx><trk><trkseg><trkpt lat="41.021" lon="29.101"/><trkpt lat="41.026" lon="29.109"/></trkseg></trk></gpx>',
      };
    }
    return { ok: true, status: 200, json: async () => ({ geoPolylineDTO: { polyline: [] } }), text: async () => "" };
  };
  try {
    const runBackfill = new Function(
      "readGarminFit", "body", "supabase", "userId", "integration", "resolveGarminCredentials", "exchangeGarminBearerToken", "garminBearerCache",
      stripTypeScriptTypes(helperSrc + `\nasync function _runBf() { const action = "backfillActivityRoutes"; const reply = (d, status=200) => ({...d, status}); ${bfSrc} }`) + "\nreturn _runBf();"
    );
    const fit = {
      route: Array.from({length:150}, (_,i)=>[40+i/1000,29]),
      samples: Array.from({length:150}, (_,i)=>[110+i%30, 120+i, 72, i*10, i*5]),
    };
    const res = await runBackfill(
      async () => fit,
      { activity_ids: [1, 2, 3, 100, 101, 102, 103, 104, 105, 106, 107] },
      mockDb,
      "u1",
      {},
      () => ({ garminKey: "GCDC_TEST", base: "https://example.test" }),
      async (_b, _k, opts) => {
        if (opts?.forceRefresh) { refreshCalls++; return "fresh"; }
        return "expired";
      },
      new Map()
    );
    assert.equal(res.status, 200);
    assert.ok(res.routes["1"] && res.routes["2"], "DB ve Garmin GPX yedek rotalari");
    assert.equal(res.routes["3"], undefined, "baska kullanici korumasi");
    assert.equal(res.checked, 7, "maks 8 benzersiz ID siniri");
    assert.equal(refreshCalls, 1, "401 sonrasi token yenilemesi");
    assert.equal(fetchCalls, 5, "401 + FIT 404 + details1 + details2 + gpx");
    assert.equal(res.diag["2"].src, "gpx", "PII-siz diag kaynagi gpx");
    assert.deepEqual(actRows[1].time_series.hr, [105], "mevcut nabiz serisi korundu");
    assert.ok(savedUpdates.some((u) => u.id === 1 && u.patch.route_preview));
    assert.ok(savedUpdates.some((u) => u.id === 2 && u.patch.route_preview && u.patch.time_series?.route?.length === 2));
    const walking = actRows.find(r=>r.activity_id===100);
    const indoor = actRows.find(r=>r.activity_id===101);
    indoor.activity_type="strength_training";
    indoor.route_preview=null;
    indoor.distance_meters=0;
    const repair = () => runBackfill(async r => r.status===200 && { ...fit, route: [] },
      { activity_ids:[100,101,3], include_series:true }, mockDb, "u1", {},
      ()=>({garminKey:"GCDC_TEST",base:"https://example.test"}), async()=>"fresh", new Map());
    const restored = await repair();
    assert.equal(restored.updated,2);
    assert.equal(restored.recovered[100].time_series.hr.length,120);
    assert.equal(walking.time_series.labels.at(-1),"12:25");
    assert.equal(walking.time_series.cadence[0],144);
    assert.equal(walking.splits.items.length,2);
    assert.equal(walking.route_preview.length,2);
    assert.equal(indoor.time_series.cadence[0],72);
    assert.equal(indoor.time_series.route,null);
    assert.equal((await repair()).updated,0);
    const recover = new Function(stripTypeScriptTypes(helperSrc)+";return recoverGarminActivity")();
    const result = await recover(async path=>{
      assert.equal(path,"/download-service/files/activity/100");
      return {status:200,data:fit};
    },{...walking,time_series:{hr:[95,96],cadence:[null,null]},route_preview:null}, {status:404},true);
    assert.equal(result.patch.time_series.route.length,120);
    assert.deepEqual(result.patch.time_series.route.at(-1),[40.149,29]);
    assert.deepEqual(result.patch.time_series.hr.filter(Number.isFinite),[95,96]);
    assert.equal(result.patch.time_series.elevation_m.at(-1),269);
    assert.equal(result.patch.splits,undefined);
  } finally {
    global.fetch = origFetch;
  }
  console.log("Rota kurtarma yardımcıları, GPX/TCX yedek ve backfillActivityRoutes geçti.");
})().catch(err=>{console.error(err);process.exitCode=1;});
