// YZ özeti antrenman, adım hedefi ve yatış saati önermez: metin gün boyu aynı kalır, bunları "Bugünün planı" gün içinde günceller.
// Bugünün kritik uyarısını bilir. Motorun kendi kodu örnek kayıtlarla ve sahte YZ yanıtıyla çalışır.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {generateKeyPairSync} = require("node:crypto");
const {stripTypeScriptTypes} = require("node:module");
const read = file => readFileSync("supabase/functions/"+file,"utf8"), source = read("ai-insights-engine/index.ts");
let prompt = "", answer = null, saved = null, rows = {};
const {generate,templates,surveyNote,memory,fixed} = new Function("callAiJson",stripTypeScriptTypes(read("_shared/goal-templates.ts").replace(/^export /gm,"") + `
  const recordPersonalAiStatus = async () => {}, withPlanTier = config => config;
  ` + source.slice(source.indexOf("const ALLOWED_ORIGINS"),source.indexOf("Deno.serve("))) + "\nreturn {generate:generateOrFetchInsightForUser,templates:GOAL_TEMPLATES,fixed:pulveniaMedicalAnswer,surveyNote:buildSurveyPromptNote,memory:coachChatMemory};")(
  async (_,ask) => { prompt = ask.prompt; return answer ? {ok:true,data:answer} : {ok:false,attempts:1}; });
// Yalnız istenen sütunları döndürür.
let asked = [];
const db = {from(table){
  asked.push(table);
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
const run = async ({today={},past={},goals,from=0,bp=[],ecg=[],acts=[],survey=null,more={}}={}) => {
  rows = {daily_biometrics:Array.from({length:14},(_,i)=>night(i+from,i ? past : today)),blood_pressure_logs:bp,ecg_records:ecg,activities:acts,menstrual_cycles:[{start_date:day}]};
  prompt = ""; saved = null; asked = [];
  await generate(db,"user",{ai_insights_enabled:true,onboarding_survey:survey,goals,...more},{},day);
  return saved;
};
const flag = severity => [{metric:"RHR",severity,message:"Örnek ölçüm"}];
const text = row => [row.title,row.summary,row.action_tip].join(" ");
const order = /koşu|yürüyüş|kardiyo|kuvvet|tempo çalış|yüklen|adım (hedef|ritm)|erken (yat|geç|uyu)|yatış|\d+[^.]{0,4}(dk|dakika)/i;
// "Test bildirimi gönder": isteğin tamamı, sahte veritabanı ve sahte Firebase ile. Özet üretmez, kayıt yazmaz.
async function testPush() {
  let handler = null, tables = {}, writes = [], sent = [], asked = 0, configured = true;
  const {privateKey} = generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
  const env = {FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:"ornek@example.com",private_key:privateKey,project_id:"ornek"})};
  const client = {
    auth:{getUser:async()=>({data:{user:{id:"u"}},error:null})},
    rpc:async()=>({data:[]}),
    from(table) {
      const tests = [];
      const found = () => (tables[table] || []).filter(r=>tests.every(t=>t(r)));
      const q = {select:()=>q,order:()=>q,limit:()=>q,eq(k,v){ tests.push(r=>r[k]===v); return q; },
        maybeSingle:async()=>({data:found()[0] || null}),single:async()=>({data:found()[0] || null}),then(done){ return Promise.resolve({data:found()}).then(done); }};
      for (const w of ["insert","update","upsert","delete"]) q[w] = () => { writes.push(table+" "+w); return q; };
      return q;
    }
  };
  const reply = body => new Response(JSON.stringify(body),{status:200});
  new Function("Deno","createClient","fetch","callAiJson",stripTypeScriptTypes((read("_shared/notif-rules.ts")+read("_shared/goal-templates.ts")).replace(/^export /gm,"") + `
    const recordPersonalAiStatus = async () => {}, withPlanTier = config => config, resolveUserAiConfig = () => ({isPersonal:false}), testPoolProviders = null;
    ` + source.slice(source.indexOf("const ALLOWED_ORIGINS"))))(
    {serve:h=>{ handler = h; },env:{get:k=>k==="FIREBASE_SERVICE_ACCOUNT_JSON" && !configured ? undefined : env[k] || "x"}},() => client,
    async (url,options) => { if (!url.includes("messages:send")) return reply({access_token:"t",expires_in:3600}); sent.push(JSON.parse(options.body).message); return reply({}); },
    async () => { asked++; return {ok:false}; });
  const today = new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Istanbul"});
  const press = async (insights,{tokens=1,firebase=true}={}) => {
    tables = {athlete_settings:[{user_id:"u",is_active:true,ai_insights_enabled:false,plan_tier:"free"}],ai_insights:insights,
      user_push_tokens:Array.from({length:tokens},(_,i)=>({user_id:"u",enabled:true,fcm_token:"telefon"+i,private_preview:false}))};
    writes = []; sent = []; asked = 0; configured = firebase;
    const res = await handler(new Request("https://example.com",{method:"POST",headers:{Authorization:"Bearer a.b.c"},body:JSON.stringify({action:"sendTestPush"})}));
    return {status:res.status,...await res.json()};
  };
  const insight = (id,date,user_id="u") => ({id,user_id,date,title:"Başlık "+id,summary:"Özet "+id,action_tip:"Öneri"});

  let res = await press([insight("bugun",today),insight("eski","2020-01-01")]);
  assert.deepEqual([res.status,res.ok,res.sent_count,res.token_count,res.fcm_configured],[200,true,1,1,true],JSON.stringify(res));
  assert.ok(sent.length===1 && sent[0].token==="telefon0" && sent[0].data.insight_id==="bugun" && sent[0].data.full_body.includes("Özet bugun"),JSON.stringify(sent));
  // Bugünün özeti yoksa örnek metin gider; dünün ya da başkasının özeti gitmez. Örnek metin ölçüm yorumu içermez.
  res = await press([insight("eski","2020-01-01"),insight("baska",today,"v")]);
  assert.ok(res.sent_count===1 && sent[0].data.insight_id==="test-"+today && sent[0].data.title.includes("Deneme Bildirimi"),JSON.stringify(sent));
  assert.doesNotMatch(sent[0].data.full_body,/Garmin|yük|toparlanma|kontrol altında/i);
  assert.deepEqual([writes,asked],[[],0],"özet üretmez, kayıt yazmaz");
  // Uygulamanın açıkladığı iki durum: kayıtlı telefon yok, Firebase ayarı yok.
  res = await press([],{tokens:0});
  assert.deepEqual([res.ok,res.sent_count,res.token_count],[true,0,0]);
  res = await press([],{firebase:false});
  assert.deepEqual([res.ok,res.sent_count,res.fcm_configured],[true,0,false]);
}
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

  // Pulvenia: tıbbi kayıt sorgulanmaz, metne girmez. VitalArc aynı kayıtla eskisi gibi çalışır.
  const medical = {bp:[{measured_at:hoursAgo(1),systolic:171,diastolic:102}],ecg:[{recorded_at:hoursAgo(1),classification:"afib"}],survey:{goals:["health"]},
    today:{red_flags:[{metric:"SPO2",severity:"CRITICAL",message:"Oksijen örneği"},{metric:"RESP",severity:"WARN",message:"Solunum örneği"},{metric:"HRV",severity:"WARN",message:"HRV örneği"}]}};
  const ago = d => new Date(Date.now()-d*86400000).toISOString(), tables = ["blood_pressure_logs","ecg_records","menstrual_cycles"];
  for (const [client_info,sade] of [[{app:"pulvenia"},true],[{web:"v580",pulvenia_at:ago(29)},true],[{web:"v580",pulvenia_at:ago(31)},false],[{web:"v580"},false],[null,false]]) {
    const row = await run({...medical,more:{gender:"female",client_info}}), name = JSON.stringify(client_info);
    assert.deepEqual(tables.map(t=>asked.includes(t)),tables.map(()=>!sade),name);
    for (const word of ["171/102","AFib","Oksijen örneği","Solunum örneği","Regl Dönemi","ev tansiyonu ortalaması","ilaç uyumu"]) assert.equal(prompt.includes(word),!sade,name+" "+word);
    assert.ok(prompt.includes("HRV örneği") && prompt.includes("spor, uyku ve kilo içindir")===sade,name);
    answer = null;
    assert.equal((await run({...medical,more:{gender:"female",client_info}})).title==="Önce Uyarına Bak",!sade,name+" hazır metin");
    answer = {category:"genel",title:"Başlık",summary:"Özet",action_tip:"Öneri"};
  }
  assert.equal(source.match(/\.select\("user_id, display_name[^"]*, client_info,/g)?.length,2);
  const app = {client_info:{app:"pulvenia"},onboarding_survey:{goals:["running","health"]}};
  for (const use of ["daily","workout","weekly","chat"]) assert.doesNotMatch(surveyNote(app,use),/tansiyon|SpO|EKG|ilaç|laboratuvar/i,use);
  // Koç sohbeti: Pulvenia'da eski tıbbi yazışma belleğe alınmaz.
  const chats = [{q:"Tansiyonum nasıl?",a:"Örnek"},{q:"Bugün ne yapayım?",a:"Luteal fazdasın"},{q:"Koşu?",a:"Kolay koş"}];
  assert.deepEqual([memory(chats,"Yeni",app).length,memory(chats,"Yeni",{}).length,memory(chats,"Yeni").length],[1,3,3]);
  // Açık tıbbi soru Pulvenia'da sabit yanıt alır, spor sorusu yapay zekâya gider. VitalArc'ta kural çalışmaz.
  for (const q of ["Tansiyonum nasıl?","TANSİYONUM KAÇ","TANSIYON","Kan basıncım","EKG'm normal mi","İlacımı aldım, koşayım mı","ilacim","Tahlil sonucum","Adet döngüm","adet gördüm","Regl oldum","SpO₂ kaç"])
    assert.ok(fixed(q,app)?.includes("hekimine danış") && fixed(q,{})===null,q);
  for (const q of ["Bugün hangi kas grubunu çalışmalıyım?","10 adet şınav yeter mi","Antrenman döngüsü nasıl kurulur","Uyku borcum","Oksijen kullanımım artar mı","Kilo verirken ne yapmalıyım"]) assert.equal(fixed(q,app),null,q);

  // Kısa gece: hedefin ya da son 7 kaydın ortalamasının en az 1 saat altı. Süre gelmemişse kural yazılmaz.
  for (const [seconds,goal,past,short] of [[18000,null,27000,true],[23400,null,27000,true],[23460,null,27000,false],[21600,6,21600,false],[27000,null,31200,true],[27000,null,31000,false],[null,null,27000,false]]) {
    await run({today:{sleep_seconds:seconds},past:{sleep_seconds:past},goals:goal && {sleep_target_hours:goal}});
    assert.deepEqual([prompt.includes("uykuyu övme"),prompt.includes(`"sleep_goal_hours":${goal || 7.5}`)],[short,true],`${seconds} sn, hedef ${goal}, geçmiş ${past}`);
  }
  // HRV 14 günlük ortalamanın en az 4 ms altındaysa yüksek diye anlatılmaz.
  for (const [hrv,low] of [[50,true],[57,false],[70,false],[null,false]]) {
    await run({today:{hrv_nightly_avg:hrv}});
    assert.equal(prompt.includes("yükseliyor diye anlatma"),low,"HRV "+hrv);
  }
  // Hedef iki ayar sorgusunda da istenir, yoksa herkes için 7,5 saat sayılır.
  assert.equal(source.match(/\.select\("user_id, display_name[^"]*, goals,/g)?.length,2);

  // YZ yanıt vermezse çıkan hazır metinler de antrenman ve yatış saati önermez.
  answer = null;
  const act = {activity_id:1,activity_name:"Örnek seans",start_time_local:day+"T08:00:00+03:00",duration_seconds:1800};
  for (const [title,sample] of [["Antrenman Yükü",{acts:[act]}],["Toparlanma Önceliği",{today:{sleep_score:60}}],["Yükselen",{today:{hrv_nightly_avg:70,rhr:54}}],["Toparlanma Önceliği",{today:{hrv_nightly_avg:70,rhr:54,sleep_seconds:18000}}],["Dengeli",{}],["Dengeli",{today:{red_flags:flag("WARN")}}],
    ["Dengeli",{bp:[{measured_at:hoursAgo(1),systolic:159,diastolic:99}]}],["Dengeli",{bp:[{measured_at:hoursAgo(30),systolic:170,diastolic:105}]}],["Dengeli",{ecg:[{recorded_at:hoursAgo(30),classification:"afib"}]}]]) {
    const row = await run(sample);
    assert.ok(row.title.startsWith(title) && !order.test(text(row)) && !/dinlen\b/i.test(row.action_tip),JSON.stringify(row));
  }
  // Kritik uyarı gününde hazır metin de dinlenme der: bugünün ölçümü, son 24 saatin tansiyonu ve EKG'si.
  for (const sample of [{today:{red_flags:flag("CRITICAL")},acts:[act]},{bp:[{measured_at:hoursAgo(1),systolic:160,diastolic:85}]},{bp:[{measured_at:hoursAgo(1),systolic:150,diastolic:100}]},{ecg:[{recorded_at:hoursAgo(1),classification:"afib"}]}]) {
    const row = await run(sample);
    assert.ok(row.title==="Önce Uyarına Bak" && row.action_tip.startsWith("Bugün dinlen") && !order.test(text(row)),JSON.stringify(row));
  }
  await testPush();
  console.log("YZ özeti antrenman önermiyor, bugünün kritik uyarısını biliyor. Test bildirimi özet üretmeden gidiyor.");
})().catch(e=>{ console.error(e); process.exitCode = 1; });
