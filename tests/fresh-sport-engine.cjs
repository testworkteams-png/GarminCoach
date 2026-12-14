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
})().catch(err=>{console.error(err);process.exitCode=1;});
