// Motorun iki gönderim yolunu örnek cihaz kayıtları ve bellek içi göndericiyle sınar.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const sent = [];
const clients = ["fresh","pro"].map((fcm_token,i)=>({fcm_token,private_preview:i===0}));
const db = {from(table){
  return {
    select(){return this;},eq(){return this;},insert(){return this;},update(){return this;},
    delete(){return this;},in(){return this;},is(){return this;},not(){return this;},neq(){return this;},lt(){return this;},
    gte(){return this;},order(){return this;},range(){return this;},limit(){return this;},contains(){return this;},or(){return this;},
    data: table==="user_push_tokens"?clients:null,
    single(){return {data:{id:"notification"}};},maybeSingle(){return {data:{}};}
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
    assert.equal(JSON.stringify(data).includes("sample"),token==="pro");
    assert.ok(data.type && data.notif_id);
    // v382 — Gizli önizlemede genel "Yeni bildirimin var." değil, türü söyleyen değersiz açıklama.
    if(token==="fresh") assert.ok(data.title!=="VitalArc" && data.short_body && !data.short_body.includes("Yeni bildirimin var"), JSON.stringify(data));
  }
  console.log("İki motorda cihaz bazlı bildirim gizliliği geçti.");
})().catch(e=>{console.error(e);process.exitCode=1;});
