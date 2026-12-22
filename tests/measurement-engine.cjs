const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const source = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const branch = source.slice(source.indexOf('    if (action === "parseBpScreenshot")'),source.indexOf('    if (action === "parseEcgDocument")'));
const run = new Function("action","readings","effectiveTier",stripTypeScriptTypes(`
  async function preview() {
    const body = {file_base64:"example",mime_type:"image/png"};
    const reply = (data,status=200) => ({...data,status});
    const hasPlanTier = tier => tier === "pro";
    const upgradeRequiredResp = () => ({status:403});
    const aiConfig = {isPersonal:true}, userId = "test", integration = null, supabase = {};
    const callUserAiJson = async () => ({ok:true,data:{app:"omron",readings}});
    ${branch}
  }
`) + "return preview();");
(async () => {
  const action = "previewBpScreenshot";
  assert.equal((await run("parseBpScreenshot",[],"pro")).status,409);
  assert.equal((await run(action,[],"free")).status,403);
  const item = {date:"2025-02-11",systolic:120,diastolic:82};
  const data = await run(action,[item,item,{...item,time:"9:01"}],"pro");
  assert.equal(data.readings.length,3);
  assert.equal(data.readings[0].time,"");
  assert.equal(data.readings[0].pulse_bpm,null);
  assert.equal(data.readings[2].time,"09:01");
  assert.equal(data.readings[2].origin_app,"omron.connect.screenshot");
  assert.equal((await run(action,Array(61).fill(item),"pro")).truncated,true);
  const from = source.indexOf("const STRENGTH_MUSCLES"), to = source.indexOf("const ALERT_ISSUES");
  assert.ok(from>0 && to>from);
  const context = new Function(stripTypeScriptTypes(source.slice(from,to))+"return buildDeepAthleteContext;")();
  const nights = Array(7).fill({sleep_seconds:7.5*3600});
  const debt = goals => context(nights,[],{goals}).sleep_7d_debt_h;
  assert.equal(debt({sleep_target_hours:8}),3.5);
  assert.equal(debt({sleep_target_hours:7}),0);
  assert.equal(debt({}),0);
  assert.equal(context(nights,[],null).sleep_7d_debt_h,0);
  console.log("Tarama motoru önizlemesi geçti.");
})().catch(err => { console.error(err); process.exitCode=1; });
