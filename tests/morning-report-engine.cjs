// Sabah raporu: uyanış enerjisini bekler, puan sonradan belirgin değişirse bir kez yenilenir. Gerçek akış, uydurma veriyle.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const source = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
const part = (from,to) => { const i = source.indexOf(from), j = source.indexOf(to,i); assert.ok(i>=0 && j>i,from); return source.slice(i,j); };
const code = stripTypeScriptTypes([
  part("function calculateReadinessScore(","function dialForAqi("),
  part("function yerelGunlukYorumOlustur(","// Son antrenmanlar (gün önce"),
  part("function evaluateWakeSleepCompletion(","async function generateWeeklyStrategyForUser(")
].join("\n"));

const today = "2026-01-10", ist = {dateStr:today,hour:8,minute:40,dayOfWeekTr:"Cumartesi"};
const {shownFlags} = new Function(stripTypeScriptTypes(readFileSync("supabase/functions/_shared/goal-templates.ts","utf8").replace(/^export /gm,""))+"\nreturn {shownFlags};")();
function day({provider="garmin",ai=true,goals,avg,flags=[],client_info}={}) {
  const settings = {user_id:"u",base_hrv_min:50,base_hrv_max:70,base_rhr:50,rhr_warn_threshold:56,rhr_extreme_threshold:60,goals,client_info};
  const db = {row:null,prompts:[],texts:[],notes:[],logs:[],aiOk:ai};
  const answer = table => ({data:table==="daily_biometrics" ? db.row && [db.row] : []});
  const supabase = {from(table) {
    const q = {update(v) { if (table==="athlete_settings") { q.claim = Object.keys(v).some(k=>k.startsWith("last_") && settings[k]!==v[k]); Object.assign(settings,v); } return q; },
      upsert(v) { db.row = structuredClone(v); return q; },insert(v) { db.logs.push(v); return q; },
      maybeSingle:async()=>table==="athlete_settings" ? {data:q.claim ? {user_id:"u"} : null} : {data:db.row},
      then:(ok,no)=>Promise.resolve(answer(table)).then(ok,no)};
    for (const k of ["select","eq","or","order","limit","neq","gte"]) q[k] = () => q;
    return q;
  }};
  const stubs = {
    aktifKonumuBelirle:async()=>({active_city:"Örnek"}),havaMotoruVeAksamKadran:async()=>({eveningWeather:{city:"Örnek",temp_c:15,aqi_max:20,dial_level:"YEŞİL"}}),
    resolveGarminCredentials:()=>({garminKey:"k",aiConfig:{isPersonal:false},provider}),syncFromGarminForUser:async()=>({synced:true,patch:db.patch}),
    calibrateAdaptiveBaselinesIfNeeded:async(_s,_u,s)=>s,computeMenstrualPhaseContext:()=>null,buildAthletePromptContext:()=>"",detectRedFlags:()=>flags,shownFlags,
    formatAthleteFirstName:()=>"",muscleActivities:async()=>[],buildDeepAthleteContext:()=>({sleep_7d_avg_h:avg}),recentWorkoutsForPlan:()=>[],coachHrvLine:()=>"",MUSCLE_PROMPT_RULE:"",
    hasPlanTier:()=>true,resolveEffectiveTier:()=>"pro",alertIssueSummary:list=>list.map(f=>f.metric).join(),DEFAULT_CITY:"Örnek",inQuietHours:()=>false,
    sendUserNotification:async(_s,_u,n)=>{ db.notes.push(n.title); },
    callUserAiJson:async(_s,_u,_c,prompt)=>{ db.texts.push(prompt); db.prompts.push(Number(prompt.match(/Hazırlık (\d+)\/100/)[1]));
      return db.aiOk ? {ok:true,modelUsed:"ornek",data:{headline:"Rapor "+db.prompts.length,plan:{kind:"walk",minutes:20,why:"Örnek"}}} : {ok:false,attempts:1,errorCode:"HTTP_503"}; }
  };
  const run = new Function(...Object.keys(stubs),code+"\nreturn runDailyAnalysisForUser;")(...Object.values(stubs));
  // woke: kaç dakika önce uyandı. Garmin verisi eşitlemeyle, Health Connect verisi satıra yazılmış olarak gelir.
  db.sync = async ({woke=20,wake,...more}={}) => {
    const data = {sleep_seconds:25200,sleep_score:80,hrv_nightly_avg:64,rhr:50,...more,raw_payload:{telemetry_extra:{...(wake!=null && {bb_at_wake:wake}),
      sleep_insights:{confirmation_type:"ENHANCED_CONFIRMED_FINAL",...(woke!=null && {sleep_end_gmt:Date.now()-woke*60000})}}}};
    if (provider==="garmin") db.patch = data;
    else db.row = {...db.row,...data,log_date:today};
    const res = await run(supabase,"u",settings,{},ist,{isSilent:true,force:false,isCron:true});
    return {ready:res.wake_ready,why:res.wake_reason,score:res.readiness_score,brief:res.ai_daily_brief};
  };
  return db;
}

(async () => {
  // Uyku geldi, enerji hâlâ gece yarısındaki düşük değerde: rapor yazılmaz. Enerji gelince doğru puanla yazılır.
  let d = day(), r = await d.sync({body_battery_max:10});
  assert.deepEqual([r.ready,r.why,r.brief,d.prompts,d.notes],[false,"AWAITING_ENERGY_AFTER_WAKE",undefined,[],[]]);
  r = await d.sync({woke:22,body_battery_max:75,wake:75});
  assert.deepEqual([r.ready,r.score,r.brief.headline,r.brief.readiness,r.brief.refreshed],[true,87,"Rapor 1",87,undefined]);
  assert.deepEqual([d.prompts,d.notes.length],[[87],1]);
  // Aynı veriyle ve küçük değişimle yenilenmez.
  await d.sync({woke:60,body_battery_max:75,wake:75});
  r = await d.sync({woke:90,body_battery_max:88,wake:75});
  assert.deepEqual([r.score,r.brief.headline,d.prompts],[90,"Rapor 1",[87]]);

  // Enerji hiç gelmezse 35 dakikada yazılır; uyanış saati bilinmiyorsa ya da saat enerji ölçmüyorsa hiç beklenmez.
  for (const [data,ready] of [[{woke:34,body_battery_max:10},false],[{woke:36,body_battery_max:10},true],[{woke:null,body_battery_max:10},true],[{woke:5},true]])
    assert.equal((await day().sync(data)).ready,ready,JSON.stringify(data));

  // Beklemeden sonra yazılan rapor, enerji geç gelince bir kez yenilenir. Bildirim tekrarlanmaz, sonraki değişim yeni rapor üretmez.
  d = day();
  await d.sync({woke:40,body_battery_max:10});
  r = await d.sync({woke:70,body_battery_max:75,wake:75});
  assert.deepEqual([r.brief.headline,r.brief.readiness,r.brief.refreshed,d.prompts,d.notes.length],["Rapor 2",87,true,[67,87],1]);
  r = await d.sync({woke:90,body_battery_max:75,wake:75,sleep_score:50});
  assert.deepEqual([r.score,r.brief.headline,d.prompts.length],[78,"Rapor 2",2]);

  // Health Connect: yarım gelen uyku tamamlanınca, puan düşünce de yenilenir. Sınır tam 5 puandır.
  for (const [from,to,times] of [[40,90,2],[90,40,2],[80,90,2],[80,89,1]]) {
    d = day({provider:"health_connect"});
    const a = await d.sync({sleep_score:from}), b = await d.sync({woke:200,sleep_score:to});
    assert.equal(d.prompts.length,times,`${from}→${to}: ${a.score}→${b.score}`);
    assert.equal(b.brief.readiness,times===2 ? b.score : a.score);
  }

  // Eski sürümün yazdığı, puanı bilinmeyen rapor yenilenmez.
  d = day({provider:"health_connect"});
  d.row = {readiness_score:40,ai_daily_brief:{headline:"Eski"}};
  assert.equal((await d.sync()).brief.headline,"Eski");

  // Yenilemede YZ yanıt vermezse hazır metin doğru puanla yazılır, yeniden deneme ikinci bir yenileme hakkı açmaz.
  d = day({provider:"health_connect"});
  await d.sync({sleep_score:40});
  d.aiOk = false;
  r = await d.sync({woke:200,sleep_score:90});
  assert.deepEqual([r.brief.source,r.brief.readiness,r.brief.refreshed],["LOCAL_DETERMINISTIC",r.score,true]);
  d.row.ai_daily_brief.ai_retry_at = new Date(0).toISOString();
  d.aiOk = true;
  r = await d.sync({woke:230,sleep_score:90});
  assert.deepEqual([r.brief.headline,r.brief.refreshed],["Rapor 3",true]);
  await d.sync({woke:260,sleep_score:40});
  assert.deepEqual([d.prompts.length,d.notes.length],[3,1]);

  // Uyku süresi rapora yazılır. Hedefin ya da 7 günlük ortalamanın en az 1 saat altındaki gecede uykuyu övmemesi söylenir.
  for (const [seconds,goal,avg,text,short] of [
    [18000,null,null,"süresi 5 sa 0 dk, hedefi 7 sa 30 dk",true],[23400,null,null,"süresi 6 sa 30 dk",true],[23460,null,null,"süresi 6 sa 31 dk",false],
    [21570,6,null,"süresi 6 sa 0 dk, hedefi 6 sa 0 dk",false],[27000,null,8.5,"süresi 7 sa 30 dk",true],[27000,null,8.4,"süresi 7 sa 30 dk",false]
  ]) {
    d = day({goals:goal && {sleep_target_hours:goal},avg});
    await d.sync({body_battery_max:75,wake:75,sleep_seconds:seconds});
    assert.doesNotMatch(d.texts[0], /Örnek/);
    assert.deepEqual([d.texts.length,d.texts[0].includes(text),d.texts[0].includes("uykuyu övme")],[1,true,short],`${seconds} sn, hedef ${goal}, ortalama ${avg}`);
  }
  // Pulvenia'da oksijen ve solunum uyarısı rapora ve bildirime girmez; kayıt tam saklanır. Yalnız bu uyarılar varsa bildirim de gitmez.
  const flag = metric => ({metric,severity:"WARN",message:metric+" örneği"});
  for (const [client_info,flags,shown] of [[{app:"pulvenia"},["SPO2","RESP"],[]],[{app:"pulvenia"},["SPO2","HRV"],["HRV"]],[{web:"v580"},["SPO2","HRV"],["SPO2","HRV"]]]) {
    d = day({client_info,flags:flags.map(flag)});
    await d.sync({body_battery_max:75,wake:75});
    assert.ok(d.texts[0].includes(`Uyarılar: ${JSON.stringify(shown.map(flag))}.`),d.texts[0]);
    assert.deepEqual([d.row.red_flags.map(f=>f.metric),d.notes.filter(n=>n.startsWith("⚠️"))],[flags,shown.length ? ["⚠️ "+shown.join()] : []]);
  }
  console.log("Sabah raporunun beklemesi, yenilenmesi ve kısa gece kuralı geçti.");
})().catch(e=>{ console.error(e.message); process.exit(1); });
