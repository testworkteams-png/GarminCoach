// YZ özeti antrenman, adım hedefi ve yatış saati önermez: metin gün boyu aynı kalır, bunları "Bugünün planı" gün içinde günceller.
// Bugünün kritik uyarısını bilir. Motorun kendi kodu örnek kayıtlarla ve sahte YZ yanıtıyla çalışır.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const read = file => readFileSync("supabase/functions/"+file,"utf8"), source = read("ai-insights-engine/index.ts");
let prompt = "", answer = null, saved = null, rows = {};
const {generate,templates} = new Function("callAiJson",stripTypeScriptTypes(read("_shared/goal-templates.ts").replace(/^export /gm,"") + `
  const recordPersonalAiStatus = async () => {}, withPlanTier = config => config;
  ` + source.slice(source.indexOf("const ALLOWED_ORIGINS"),source.indexOf("Deno.serve("))) + "\nreturn {generate:generateOrFetchInsightForUser,templates:GOAL_TEMPLATES};")(
  async (_,ask) => { prompt = ask.prompt; return answer ? {ok:true,data:answer} : {ok:false,attempts:1}; });
// Yalnız istenen sütunları döndürür.
const db = {from(table){
  let cols = "*";
  const q = {
    select(list){ cols = list; return q; },eq(){ return q; },gte(){ return q; },order(){ return q; },limit(){ return q; },
    insert(row){ saved = row; return {select:()=>({single:async()=>({data:row})})}; },
    then(done){ return Promise.resolve({data:(rows[table] || []).map(r=>cols==="*" ? r : Object.fromEntries(cols.split(",").map(c=>[c.trim(),r[c.trim()]])))}).then(done); }
  };
  return q;
}};
const day = "2026-01-15", hoursAgo = h => new Date(Date.now()-h*3600000).toISOString();
const night = (i,more={}) => ({log_date:new Date(Date.parse(day)-i*86400000).toISOString().slice(0,10),readiness_score:80,sleep_score:82,sleep_seconds:27000,hrv_nightly_avg:60,rhr:55,steps:6000,red_flags:[],...more});
const run = async ({today={},from=0,bp=[],ecg=[],acts=[],survey=null}={}) => {
  rows = {daily_biometrics:Array.from({length:14},(_,i)=>night(i+from,i ? {} : today)),blood_pressure_logs:bp,ecg_records:ecg,activities:acts};
  prompt = ""; saved = null;
  await generate(db,"user",{ai_insights_enabled:true,onboarding_survey:survey},{},day);
  return saved;
};
const flag = severity => [{metric:"RHR",severity,message:"Örnek ölçüm"}];
const text = row => [row.title,row.summary,row.action_tip].join(" ");
const order = /koşu|yürüyüş|kardiyo|kuvvet|tempo çalış|yüklen|adım (hedef|ritm)|erken (yat|geç|uyu)|yatış|\d+[^.]{0,4}(dk|dakika)/i;
(async () => {
  // İstem: kural var, ana hedefin antrenman ya da yatış önerten satırı yok, odak verisi duruyor.
  answer = {category:"genel",title:"Başlık",summary:"Özet",action_tip:"Öneri"};
  for (const goal of Object.keys(templates)) {
    assert.equal(text(await run({survey:{goals:[goal]}})),"Başlık Özet Öneri");
    assert.ok(prompt.includes(templates[goal].focus) && !prompt.includes(templates[goal].daily),goal);
    assert.match(prompt,/antrenman türü, süresi ya da yoğunluğu, adım hedefi ve yatış saati verme/);
  }
  // Uyarılar: yalnız bugünün kaydı.
  await run({today:{red_flags:flag("CRITICAL")}});
  assert.match(prompt,/KRİTİK SAĞLIK UYARISI \(bugün\): Örnek ölçüm — .*dinlenmeyi öner/);
  await run({today:{red_flags:flag("WARN")}});
  assert.ok(prompt.includes("Dikkat isteyen ölçümler (bugün): Örnek ölçüm.") && !prompt.includes("KRİTİK SAĞLIK"));
  await run({from:1,today:{red_flags:flag("CRITICAL")}});
  assert.ok(!prompt.includes("Örnek ölçüm"),"dünkü kaydın uyarısı bugünün sayılmaz");

  // YZ yanıt vermezse çıkan hazır metinler de antrenman ve yatış saati önermez.
  answer = null;
  const act = {activity_id:1,activity_name:"Örnek seans",start_time_local:day+"T08:00:00+03:00",duration_seconds:1800};
  for (const [title,sample] of [["Antrenman Yükü",{acts:[act]}],["Toparlanma Önceliği",{today:{sleep_score:60}}],["Yükselen",{today:{hrv_nightly_avg:70,rhr:54}}],["Dengeli",{}],["Dengeli",{today:{red_flags:flag("WARN")}}],
    ["Dengeli",{bp:[{measured_at:hoursAgo(1),systolic:159,diastolic:99}]}],["Dengeli",{bp:[{measured_at:hoursAgo(30),systolic:170,diastolic:105}]}],["Dengeli",{ecg:[{recorded_at:hoursAgo(30),classification:"afib"}]}]]) {
    const row = await run(sample);
    assert.ok(row.title.startsWith(title) && !order.test(text(row)) && !/dinlen\b/i.test(row.action_tip),JSON.stringify(row));
  }
  // Kritik uyarı gününde hazır metin de dinlenme der: bugünün ölçümü, son 24 saatin tansiyonu ve EKG'si.
  for (const sample of [{today:{red_flags:flag("CRITICAL")},acts:[act]},{bp:[{measured_at:hoursAgo(1),systolic:160,diastolic:85}]},{bp:[{measured_at:hoursAgo(1),systolic:150,diastolic:100}]},{ecg:[{recorded_at:hoursAgo(1),classification:"afib"}]}]) {
    const row = await run(sample);
    assert.ok(row.title==="Önce Uyarına Bak" && row.action_tip.startsWith("Bugün dinlen") && !order.test(text(row)),JSON.stringify(row));
  }
  console.log("YZ özeti antrenman önermiyor, bugünün kritik uyarısını biliyor.");
})().catch(e=>{ console.error(e); process.exitCode = 1; });
