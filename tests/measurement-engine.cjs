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

  // Kas kuralı: aynı uydurma kayıtlar sunucudan ve uygulamanın kendi recovery() kodundan geçer, ikisi aynı bölgeyi önermeli.
  const part = (text,a,b) => { const i = text.indexOf(a), j = text.indexOf(b,i); assert.ok(i>=0 && j>i,a); return text.slice(i,j); };
  const appRule = new Function("state","can",part(readFileSync("app.js","utf8"),"const STRENGTH_MUSCLES","window.openWorkoutModalPreset")+
    part(readFileSync("fresh-sport.js","utf8"),"const REST_MS","const muscleName")+"return recovery();");
  const heatmap = new Function(stripTypeScriptTypes(part(source,"function buildMuscleHeatmapFromActivity(","function resolveGarminCredentials("))+
    "return buildMuscleHeatmapFromActivity;")();
  const act = (type,hours,map,more) => ({activity_type:type,start_time_local:new Date(Date.now()-hours*3600000).toISOString(),muscle_heatmap:map,...more});
  const lift = (hours,map,more) => act("strength_training",hours,map,more), vague = heatmap("Kuvvet","strength_training",null);
  const walk = hours => act("walking",hours,heatmap("Yürüyüş","walking",null,6000)), jog = hours => act("running",hours,heatmap("Koşu","running",null,6000));
  const chest = lift(20,{"Göğüs":90,"Ön Kol":86}), back = lift(70,{Omuz:88,"Sırt":88}), legs = lift(120,{Core:86,Bacak:88}), old = lift(200,{"Göğüs":90});
  // Kaslar sırayla Göğüs, Ön Kol, Omuz, Sırt, Core, Bacak: geçen saat, + 48 saat doldu, ? bilinmiyor.
  for (const [name,acts,next,muscles] of [
    ["Hiç kuvvet kaydı yok",[walk(5),jog(30)],null,"? ? ? ? ? ?"],
    ["Yalnız genel haritalı seans",[60,120,200,300].map(h=>lift(h,vague)),null,"? ? ? ? ? ?"],
    ["Bölgesi belli dört seans",[chest,back,legs,old],"core_legs","20 20 70+ 70+ 120+ 120+"],
    ["Bölgesi belli üç, belirsiz bir seans",[chest,back,legs,lift(200,vague)],null,"20 20 70+ 70+ 120+ 120+"],
    ["Son iki günde belirsiz seans",[lift(10,vague),chest,back,legs,old],null,"20 20 ? ? ? ?"],
    ["Bir kası dinlenen bölge",[lift(20,{"Göğüs":90,Bacak:88}),back,legs,old],"shoulders_back","20 ? 70+ 70+ 120+ 20"],
    ["Hazır bölge yok",[lift(20,{"Ön Kol":86,Omuz:88,Core:86}),back,legs,old],null,"200+ 20 20 70+ 20 120+"],
    ["Planla kaydedilen, haritasız seans",[lift(20,null,{session_comparison:{plan_muscles:["Göğüs","Ön Kol"]}}),back,legs,old],"core_legs","20 20 70+ 70+ 120+ 120+"],
    ["Yürüyüş bacağı yormaz",[walk(5),chest,back,legs,old],"core_legs","20 20 70+ 70+ 120+ 120+"],
    ["Koşu bacağı yorar",[jog(5),chest,back,legs,old],"shoulders_back","20 20 70+ 70+ 120+ 5"],
    ["28 günden eski kuvvet",[700,720,740,760].map(h=>lift(h,{"Göğüs":90})),null,"? ? ? ? ? ?"],
  ]) {
    const c = context([],[],null,acts);
    assert.equal(c.recommended_rotation?.id ?? null,next,name);
    assert.equal(appRule({activities:acts,settings:null},()=>true)?.bestRot?.id ?? null,next,name+" · uygulama");
    assert.equal(Object.values(c.muscle_recovery_48h).map(v=>v==="bilinmiyor" ? "?" : v.hours_ago+(v.rested_48h ? "+" : "")).join(" "),muscles,name);
  }

  // Rapor ve sohbet aynı kuralı okur. Her gün yürüyen üyede son 12–15 kayıt dört kuvvet seansını göstermez.
  const db = acts => ({from:table => {
    let cols, count;
    const q = {select:c=>(cols=c.split(","),q),eq:()=>q,order:()=>q,limit:n=>(count=n,q),update:()=>q,maybeSingle:async()=>({data:null}),
      then:done=>done({data:table==="activities" ? acts.slice(0,count).map(a=>Object.fromEntries(cols.map(c=>[c,a[c]]))) : []})};
    return q;
  }});
  const walker = db([...Array.from({length:40},(_,i)=>walk(2+i*12)),back,legs,lift(200,null,{session_comparison:{plan_muscles:["Göğüs"]}}),lift(300,{"Göğüs":90})]
    .sort((a,b)=>Date.parse(b.start_time_local)-Date.parse(a.start_time_local)));
  const beginner = db([walk(5)]);
  const report = new Function("supabase",stripTypeScriptTypes(`${source.slice(from,to)}
    async function build() {
      const userId = "test", ist = {dateStr:"2025-02-11"}, bio = {}, activeSettings = null, firstName = "", athletePromptCtx = "", readiness = 70, redFlags = [], eveningWeather = {};
      const coachHrvLine = () => "HRV", recentWorkoutsForPlan = acts => acts.length;
      ${part(source,"    const [{ data: ctxBios }","    const canDailyAi")}
      return prompt;
    }`)+"return build();");
  const known = await report(walker), unknown = await report(beginner);
  assert.match(known,/"recommended_rotation":\{"id":"chest_arms"/);
  assert.match(known,/Son antrenmanlar: 12\./);
  assert.match(unknown,/"Göğüs":"bilinmiyor".*"recommended_rotation":null/);
  const chat = new Function("supabase","data",stripTypeScriptTypes(`${source.slice(from,to)}
    async function ask() {
      const action = "askCoach", body = {question:"Bugün ne yapayım?"}, effectiveTier = "pro", userId = "test", settings = null, integration = null;
      const aiConfig = {isPersonal:false}, ist = {dateStr:"2025-02-11"};
      const hasPlanTier = () => true, checkAiQuota = async () => true, formatAthleteFirstName = () => "", computeMenstrualPhaseContext = () => null;
      const buildAthletePromptContext = () => "", coachChatStyle = () => ({}), coachHrvLine = () => "HRV", coachChatMemory = () => [];
      let sent;
      const callUserAiJson = async (...args) => { sent = args[3]; return {ok:Boolean(data),data,debug:[]}; };
      const reply = body => ({...body.reply,prompt:sent});
      ${part(source,'    if (action === "askCoach")','    if (action === "upsertBiometric")')}
    }`)+"return ask();");
  const says = id => ({answer:"Tamam.",suggested_rotation:id});
  const offline = await chat(walker);
  assert.equal(offline.suggested_rotation,"chest_arms");
  assert.match(offline.answer,/Sıradaki kuvvet bölgen Göğüs & Kol\. /);
  assert.equal((await chat(walker,says("chest_arms"))).suggested_rotation,"chest_arms");
  assert.equal((await chat(walker,says("core_legs"))).suggested_rotation,null);
  const empty = await chat(beginner);
  assert.equal(empty.suggested_rotation,null);
  assert.doesNotMatch(empty.answer+empty.action_items,/bölge|Kas |undefined|null/);
  assert.equal((await chat(beginner,says("chest_arms"))).suggested_rotation,null);
  assert.match(empty.prompt,/"suggested_rotation":null\}$/);
  for (const prompt of [known,unknown,offline.prompt,empty.prompt]) {
    assert.match(prompt,/"bilinmiyor" yazan kas hakkında cümle kurma.*"tam toparlandı" yazma/);
    assert.doesNotMatch(prompt,/recovery_pct/);
  }
  console.log("Kas kuralı uygulamayla aynı, rapor ve sohbet bilinmeyen kasa hüküm yazmıyor.");
})().catch(err => { console.error(err); process.exitCode=1; });
