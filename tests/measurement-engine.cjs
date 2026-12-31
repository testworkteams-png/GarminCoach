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
  const maps = part(source,"const STRENGTH_MUSCLES","const GENERIC_STRENGTH_BLOCKS")+part(source,"const GARMIN_MUSCLES","function resolveGarminCredentials(");
  const heatmap = new Function(stripTypeScriptTypes(maps)+"return buildMuscleHeatmapFromActivity;")();
  const act = (type,hours,map,more) => ({activity_type:type,start_time_local:new Date(Date.now()-hours*3600000).toISOString(),muscle_heatmap:map,...more});
  const lift = (hours,map,more) => act("strength_training",hours,map,more), vague = {"Göğüs":85,Omuz:82,"Sırt":80,"Ön Kol":78,Core:70};  // eski kayıtların genel haritası
  const walk = hours => act("walking",hours,heatmap("Yürüyüş","walking",null,6000)), jog = hours => act("running",hours,heatmap("Koşu","running",null,6000));
  const chest = lift(20,{"Göğüs":90,"Ön Kol":86}), back = lift(70,{Omuz:88,"Sırt":88}), legs = lift(120,{Core:86,Bacak:88}), old = lift(200,{"Göğüs":90});
  // Kaydedilirken bölge yalnız bilinen yerden okunur: seans adında ayrı sözcük, Garmin setinde hareketin sınıfı. Yoksa harita boş kalır.
  for (const [name,expected] of [["Sabah Kuvvet",null],["Protokol 5x5",null],["Kolay Kuvvet",null],["Kablo İstasyonu",null],["Hardcore Kuvvet",null],["Tadını Çıkarın",null],["Kuvvet",null],
    ["Kol Günü",["Ön Kol"]],["Kollar",["Ön Kol"]],["Ön Kol",["Ön Kol"]],["Önkol",["Ön Kol"]],["Abs",["Core"]],["Abdominal",["Core"]],["AB-Core",["Core"]],["Karın",["Core"]],["Bacak Günü",["Bacak"]],["Squat",["Bacak"]],
    ["sabah göğüs & kol",["Göğüs","Ön Kol"]],["Omuz/Sırt",["Omuz","Sırt"]]]) {
    const map = heatmap(name,"strength_training",null);
    assert.deepEqual(map && Object.keys(map),expected,name);
  }
  const garmin = new Function("actName","moves",stripTypeScriptTypes(`${maps}
    function build() {
      const a = {summarizedExerciseSets:moves.map(([category,subCategory])=>({category,subCategory,sets:3,reps:36,maxWeight:20000}))}, actType = "strength_training";
      ${part(source,"        const rawSets = a.summarizedExerciseSets","        const sDto = ")}
      return {exercise_sets:parsedSets,muscle_heatmap:muscleHeatmap};
    }`)+"return build();");
  for (const [category,subCategory,muscle] of [["UNKNOWN",null,null],["WARM_UP","ARM_CIRCLES",null],["TOTAL_BODY","BURPEE",null],["CARDIO","JUMP_ROPE",null],["SUSPENSION","LUNGE","Bacak"],
    ["DEADLIFT",null,"Bacak"],["HIP_RAISE",null,"Bacak"],["LEG_CURL",null,"Bacak"],["LATERAL_RAISE",null,"Omuz"],["SHOULDER_PRESS",null,"Omuz"],["ROW","SEATED_CABLE_ROW","Sırt"],
    ["BENCH_PRESS","DUMBBELL_BENCH_PRESS","Göğüs"],["FLYE","CABLE_CROSSOVER","Göğüs"],["CURL",null,"Ön Kol"],["CRUNCH",null,"Core"]])
    assert.equal(garmin("Kol Günü",[[category,subCategory]]).exercise_sets[0].muscle,muscle,category);
  const unnamed = garmin("Sabah Kuvvet",[["UNKNOWN"],["WARM_UP","ARM_CIRCLES"]]);
  assert.equal(unnamed.muscle_heatmap,null);
  assert.deepEqual(garmin("Sabah Kuvvet",[["UNKNOWN"],["DEADLIFT"],["LATERAL_RAISE"]]).muscle_heatmap,{Bacak:89,Omuz:89});
  assert.deepEqual(heatmap("Sabah Bloğu","strength_training",[{muscle:"Genel",sets:3},{muscle:"Göğüs",sets:3}]),{"Göğüs":89});
  assert.equal(context([],[lift(10,null,unnamed)]).exercise_prs.UNKNOWN.muscle,"bilinmiyor");
  // Kaslar sırayla Göğüs, Ön Kol, Omuz, Sırt, Core, Bacak: geçen saat, + 48 saat doldu, ? bilinmiyor.
  for (const [name,acts,next,muscles] of [
    ["Hiç kuvvet kaydı yok",[walk(5),jog(30)],null,"? ? ? ? ? ?"],
    ["Yalnız genel haritalı seans",[60,120,200,300].map(h=>lift(h,vague)),null,"? ? ? ? ? ?"],
    ["Bölgesi belli dört seans",[chest,back,legs,old],"core_legs","20 20 70+ 70+ 120+ 120+"],
    ["Bölgesi belli üç, belirsiz bir seans",[chest,back,legs,lift(200,vague)],null,"20 20 70+ 70+ 120+ 120+"],
    ["Son iki günde belirsiz seans",[lift(10,vague),chest,back,legs,old],null,"20 20 ? ? ? ?"],
    ["Yalnız haritasız seans",[60,120,200,300].map(h=>lift(h,null)),null,"? ? ? ? ? ?"],
    ["Son iki günde hareketleri tanınmayan seans",[lift(10,unnamed.muscle_heatmap),chest,back,legs,old],null,"20 20 ? ? ? ?"],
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
      const userId = "test", ist = {dateStr:"2025-02-11"}, bio = {}, activeSettings = null, firstName = "", athletePromptCtx = "", readiness = 70, redFlags = [], alerts = [], eveningWeather = {};
      const coachHrvLine = () => "HRV", recentWorkoutsForPlan = acts => acts.length;
      ${part(source,"    const [{ data: ctxBios }","    const canDailyAi")}
      return prompt;
    }`)+"return build();");
  const known = await report(walker), unknown = await report(beginner);
  assert.match(known,/"recommended_rotation":\{"id":"chest_arms"/);
  assert.match(known,/Son antrenmanlar: 12\./);
  assert.match(unknown,/"Göğüs":"bilinmiyor".*"recommended_rotation":null/);
  const chat = new Function("supabase","data",stripTypeScriptTypes(`${part(source,"const knownCity =","\n\n")}
    ${source.slice(from,to)}
    ${part(readFileSync("supabase/functions/_shared/ai-client.ts","utf8"),"export function ageConflicts","// İzin zorunlu").replace(/^export /gm,"")}
    async function ask() {
      const toIstanbulDateStr = time => time.slice(0,10);
      const action = "askCoach", body = {question:"Bugün ne yapayım?"}, effectiveTier = "pro", userId = "test", settings = {adult_confirmed:true,ai_consent:true,deletion_requested_at:null}, integration = null;
      const aiConfig = {isPersonal:false}, ist = {dateStr:"2025-02-11"};
      const hasPlanTier = () => true, checkAiQuota = async () => true, formatAthleteFirstName = () => "", computeMenstrualPhaseContext = () => null;
      const buildAthletePromptContext = () => "", coachChatStyle = () => ({}), coachHrvLine = () => "HRV", coachChatMemory = () => [], pulveniaMedicalAnswer = () => null;
      let sent;
      const callUserAiJson = async (...args) => { sent = args[3]; return {ok:Boolean(data),data,debug:[]}; };
      const reply = body => ({...body.reply,prompt:sent});
      ${part(source,'    if (action === "askCoach")','    if (action === "upsertBiometric")')}
    }`)+"return ask();");
  const says = id => ({answer:"Tamam.",suggested_rotation:id});
  const offline = await chat(walker);
  assert.equal(offline.suggested_rotation,"chest_arms");
  assert.match(offline.answer,/Sıradaki kuvvet bölgen Göğüs & Kol\. /);
  assert.doesNotMatch(offline.prompt,/"start":|"name":/);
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
  console.log("Kas kuralı uygulamayla aynı, kayıtta bölge uydurulmuyor, rapor ve sohbet bilinmeyen kasa hüküm yazmıyor.");
})().catch(err => { console.error(err); process.exitCode=1; });
