// v594 — Yapay zekâ izni: izin kapalıyken hiçbir sağlayıcıya istek gitmez, her çağrı noktası izni okur.
const assert = require("node:assert/strict");
const {readFileSync, writeFileSync, mkdtempSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const {join} = require("node:path");
const {pathToFileURL} = require("node:url");
const read = f => readFileSync(`supabase/functions/${f}/index.ts`,"utf8");

(async () => {
  const file = join(mkdtempSync(join(require("node:os").tmpdir(),"va-izin-")),"ai-client.mjs");
  writeFileSync(file,stripTypeScriptTypes(readFileSync("supabase/functions/_shared/ai-client.ts","utf8")));
  globalThis.Deno = {env:{get:name=>name==="GEMINI_API_KEY" ? "uydurma-anahtar" : ""}};
  let calls = 0, sent;
  globalThis.fetch = async (_, options) => { sent = options.body; calls++; return new Response("{}",{status:500}); };
  const ai = await import(pathToFileURL(file));
  const pool = ai.resolveUserAiConfig(null), own = ai.resolveUserAiConfig({ai_provider:"openai",ai_api_key:"uydurma"});
  const ledger = clean => ({from(table) {
    assert.equal(table,"ai_context_without_hc");
    return {select:()=>({eq:(_,id)=>({maybeSingle:async()=>({data:clean ? {user_id:id} : null})})})};
  }});
  const run = async (config,profile,req={},db) => {
    const before = calls; sent = "";
    const res = await ai.callAiJson(ai.withPlanTier(config,"pro",profile),
      {prompt:"ÖLÇÜM test@example.invalid 0555 000 00 00 12345678901 72.5",usage:{userId:"test",feature:"daily_coach"},timeoutMs:3000,totalDeadlineMs:3000,...req},db);
    return {...res,went:calls>before};
  };
  const off = async (config,profile) => {
    const res = await run(config,profile,{},ledger(true));
    assert.ok(!res.went && res.errorCode==="AI_CONSENT_REQUIRED" && !res.isPersonalKey && ai.isAiOff(res.errorCode),JSON.stringify(profile));
  };

  // Yalnız VitalArc kullanan hesap: boş izin açık sayılır, kaynak koruması yoktur. Kapatılan izin kapalıdır.
  const old = {adult_confirmed:false,ai_consent:null,deletion_requested_at:null,birth_year:1990};
  // Pulvenia'da yaş beyanı vermiş hesap: açık izin şart, ölçüm yalnız Health Connect'siz hesapta gider.
  const adult = {adult_confirmed:true,ai_consent:true,deletion_requested_at:null};
  for (const config of [pool,own]) {
    for (const profile of [old,{...old,ai_consent:true}]) for (const db of [undefined,ledger(false)]) {
      assert.ok((await run(config,profile,{},db)).went,"Eski üyenin yapay zekâsı çalışır");
      assert.match(sent,/ÖLÇÜM .*72\.5/);
      assert.doesNotMatch(sent,/example\.invalid|0555|12345678901/);
      assert.match(sent,/Tanı koyma/);
    }
    for (const profile of [null,undefined,{...old,ai_consent:false},{...adult,ai_consent:null},{...adult,ai_consent:false},{...adult,ai_consent:undefined},
      {...adult,birth_date:"2090-01-01"},{...adult,birth_year:2090},{...adult,deletion_requested_at:"2026-12-26"},{...adult,deletion_requested_at:undefined}]) await off(config,profile);

    assert.ok((await run(config,adult,{},ledger(true))).went,"Health Connect'siz Pulvenia hesabı");
    const offline = {from(){throw Error("offline")}};
    for (const db of [undefined,offline,ledger(false)]) {
      for (const feature of ["daily_coach","weekly_report","monthly_report","age_year_report","workout_analysis","scale_analyze","ecg_comment","daily_insight","coach_chat","coach_other",""]) {
        const res = await run(config,adult,{usage:{userId:"test",feature}},db);
        assert.ok(!res.went && res.localContext && res.errorCode==="LOCAL_CONTEXT_ONLY" && ai.isAiOff(res.errorCode) && !res.isPersonalKey && !res.attempts,feature);
      }
      const chat = await run(config,adult,{systemPrompt:"GİZLİ",files:[{mimeType:"image/png",dataBase64:"HC_FILE"}],userQuestion:"Dinlenme nasıl planlanır?",usage:{userId:"test",feature:"coach_chat"}},db);
      assert.ok(chat.went && chat.localContext);
      assert.match(sent,/Dinlenme nasıl/);
      // Uygulamanın kendi özetiyle çelişmez, ölçüm istemez, tıbbi konuyu değerlendirmez.
      for (const rule of [/erişimin olmadığından söz etme/,/kişiden ölçüm isteme/,/Tansiyon, EKG, .*değerlendirmediğini/]) assert.match(sent,rule);
      assert.doesNotMatch(sent,/ÖLÇÜM|GİZLİ|HC_FILE/);
      for (const feature of ["lab_summary","lab_ocr","med_ocr","scale_ocr","bp_ocr","ecg_ocr","feedback_triage","ai_test"]) assert.ok((await run(config,adult,{usage:{userId:"test",feature}},db)).went,feature);
    }
  }
  assert.ok((await run(pool,{},{usage:{userId:null,feature:"feedback_triage"}})).went,"Hesapsız geri bildirim");

  // Planı okuyan her sorgu izin ve yaş alanlarını da okur, sağlayıcıya giden her yol profili verir ve kaynak kaydını sorar.
  const fields = /store_expires_at, ai_consent, adult_confirmed, birth_date, birth_year.*deletion_requested_at/;
  const uses = {"garmin-coach-engine":2,"ai-insights-engine":1,"parse-lab-report":1,"parse-scale-screenshot":1};
  for (const [name,count] of Object.entries(uses)) {
    const src = read(name), queries = src.split("\n").filter(line=>line.includes("store_expires_at, ai_consent"));
    assert.equal(src.match(/withPlanTier\(/g).length,count,name);
    assert.equal((src.match(/withPlanTier\(.*, (?:profile|planRow|settings)\)|access\.profile\n/g) || []).length,count,name);
    assert.equal(queries.length,name==="ai-insights-engine" ? 2 : 1,name);
    for (const query of queries) assert.match(query,fields,name);
    assert.doesNotMatch(src,/ai_consent [!=]==/,name);
  }
  const engine = read("garmin-coach-engine");
  assert.equal(engine.match(/await callAiJson\(/g).length,3,"Yeni doğrudan çağrı izni atlamasın");
  assert.match(engine,/feature: "coach_chat", userQuestion: question/);
  for (const [src,feature] of [[engine,'opts?.feature || "coach_other"'],[read("ai-insights-engine"),'"daily_insight"'],[read("parse-scale-screenshot"),'"scale_analyze"']])
    assert.match(src.slice(src.indexOf("feature: "+feature)),/^.*\n  }, supabase\);/,feature);

  // İlk Health Connect kaydından önce işaret silinir. Silinemezse hiçbir kayıt yazılmaz.
  const ingest = engine.split('if (action === "ingestHealthConnect") {')[1];
  assert.ok(ingest.indexOf('from("ai_context_without_hc")') < ingest.indexOf('from("daily_biometrics")'));
  const write = new Function("supabase","body","settings",stripTypeScriptTypes(
    'async function test(){const userId="test", integration=null, reply=(_,code)=>code;' +
    ingest.slice(0,ingest.indexOf("const { data: cyclesForHc }")) + 'return 200;}')+"return test();");
  for (const body of [{days:[{}]},{activities:[{}]},{body_records:[{}]},{blood_pressure_records:[{}]},{menstrual_dates:[{}]},
    {scope:"bp_watch",blood_pressure_records:[{}]},{scope:"accessory",body_records:[{}]}]) {
    let revoked = false;
    const db = {from:t=>({delete:()=>({eq:async(k,v)=>{ revoked = t==="ai_context_without_hc" && k==="user_id" && v==="test"; return {error:"denied"}; }})})};
    const settings = {device_brand:body.scope==="accessory"?"garmin":"samsung",source_prefs:{types:{body:{source:"health_connect"}}}};
    assert.equal(await write(db,body,settings),503);
    assert.ok(revoked);
  }
  console.log("Yapay zekâ izni ve kaynak koruması geçti.");
})();
