// Motorun iki gönderim yolunu örnek cihaz kayıtları ve bellek içi göndericiyle sınar.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const sent = [];
let apk = 173;
const clients = ["fresh","pro"].map((fcm_token,i)=>({fcm_token,private_preview:i===0}));
const db = {from(table){
  return {
    select(){return this;},eq(){return this;},insert(){return this;},update(){return this;},
    delete(){return this;},in(){return this;},is(){return this;},not(){return this;},neq(){return this;},lt(){return this;},
    gte(){return this;},order(){return this;},range(){return this;},limit(){return this;},contains(){return this;},or(){return this;},
    data: table==="user_push_tokens"?clients:null,
    single(){return {data:{id:"notification"}};},maybeSingle(){return {data:table==="athlete_settings"?{client_info_apk:{apk_code:apk}}:{}};}
  };
}};
const rules = stripTypeScriptTypes(readFileSync("supabase/functions/_shared/notif-rules.ts","utf8").replace(/^export /gm,""));
function load(name,start,end){
  const source = readFileSync("supabase/functions/"+name+"/index.ts","utf8");
  const code = source.slice(source.indexOf("async function "+start+"("),source.indexOf(end,source.indexOf("async function "+start+"(")));
  return new Function("fetch",stripTypeScriptTypes(`
    const Deno={env:{get:()=>true}}, getFcmAccessToken=()=>({});
    const deterministicReportNotifId=()=>"1", deterministicNotifId=()=>"2", formatFirstName=()=>"sample";
    ${rules}
    inQuietHours=()=>false;
    ${code}
  `)+"\nreturn "+start)((_,res)=>{sent.push(JSON.parse(res.body).message);return {ok:true};});
}
(async()=>{
  await load("garmin-coach-engine","sendUserNotification","// --- Multi-Tenant Auth Helpers")(db,"user",{type:"BP_READING",title:"sample",body:"sample",extra_data:{detail:"sample"}});
  await load("ai-insights-engine","sendFcmAndInAppNotification","function avgNums")(db,"user",{fcm_token:"fresh"},{id:"example",summary:"sample",title:"sample"},"2026-01-01",true);
  assert.equal(sent.length,4);
  for(const {token,data} of sent){
    // v384 — Gizli önizlemeli telefon da tam metni alır; kilit ekranı için public_* değersiz kalır.
    assert.ok(JSON.stringify(data).includes("sample"), JSON.stringify(data));
    assert.ok(data.type && data.notif_id);
    if(token==="fresh") {
      assert.ok(data.public_title && data.public_body, JSON.stringify(data));
      assert.ok(!/sample|\d/.test(data.public_title+data.public_body), JSON.stringify(data));
      assert.ok(!data.public_body.includes("Yeni bildirimin var"));
    } else {
      assert.equal(data.public_title, undefined);
    }
  }
  // v389 — Eski APK (public_* okumaz): gizli önizlemeli telefona yalnız değersiz metin gider.
  apk = 172;
  sent.length = 0;
  await load("garmin-coach-engine","sendUserNotification","// --- Multi-Tenant Auth Helpers")(db,"user",{type:"BP_READING",title:"sample",body:"sample",extra_data:{detail:"sample"}});
  await load("ai-insights-engine","sendFcmAndInAppNotification","function avgNums")(db,"user",{fcm_token:"fresh"},{id:"example",summary:"sample",title:"sample"},"2026-01-01",true);
  for(const {token,data} of sent){
    if(token!=="fresh") continue;
    const shown = data.title+data.short_body+data.full_body;
    assert.ok(!/sample|\d/.test(shown) && data.public_title===undefined, JSON.stringify(data));
  }
  console.log("İki motorda tam metin + kilit ekranı için değersiz public_* (eski APK'da tümüyle değersiz) geçti.");
})().catch(e=>{console.error(e);process.exitCode=1;});
