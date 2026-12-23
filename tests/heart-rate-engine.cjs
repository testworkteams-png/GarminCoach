const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");

// Gün içi nabız: motorun kendi eşitleme işlevi örnek Garmin yanıtlarıyla ve bellekteki satırlarla çalışır, ağa çıkmaz.
const source = stripTypeScriptTypes(readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8")).replace(/^import [\s\S]*?;$/gm,"");
let replies = {}, rows = [], afterRead = null;
const fetch = async url => {
  const body = Object.entries(replies).find(([part])=>url.includes(part))?.[1];
  return {ok:Boolean(body),status:body ? 200 : 404,json:async()=>structuredClone(body),text:async()=>""};
};
// Yalnız daily_biometrics bellekte durur, öteki tablolar boş döner.
const from = table => {
  let found = table==="daily_biometrics" ? rows.slice() : [], patch, single = false;
  const query = new Proxy({},{get(_,key) {
    if (key==="then") return done=>{
      if (patch) found.forEach(row=>Object.assign(row,structuredClone(patch)));
      const data = structuredClone(single ? found[0] || null : found);
      if (single) afterRead?.();
      done({data,error:null});
    };
    return (...args)=>{
      if (key==="eq") found = found.filter(row=>row[args[0]]===args[1]);
      if (key==="update") patch = args[0];
      if (key==="maybeSingle") single = true;
      return query;
    };
  }});
  return query;
};
const {syncFromGarminForUser} = new Function("Deno","fetch","resolveUserAiConfig",source+"\nreturn {syncFromGarminForUser};")(
  {env:{get:()=>""},serve(){}},fetch,()=>({}));
const sync = (day,options)=>syncFromGarminForUser({from},"test",day,{},{garmin_api_key:"test"},options);

const midnight = "2025-03-09T21:00:00.0";  // İstanbul'da 10 Mart 00:00
const beat = slot=>slot===333 ? 150 : 60+slot%40;
// `gone` dilimleri yanıtta hiç yok, `empty` dilimleri null.
const heart = (count,{start = midnight,gone = [],empty = []} = {})=>({startTimestampGMT:start,minHeartRate:50,maxHeartRate:150,
  heartRateValues:Array.from({length:count},(_,slot)=>[Date.parse(start+"Z")+slot*120000,empty.includes(slot) ? null : beat(slot)])
    .filter((_,slot)=>!gone.includes(slot))});
const today = async (dailyHeartRate,more = {})=>{
  replies = {dailyHeartRate,"usersummary/daily":{totalSteps:5},...more};
  return (await sync("2025-03-10")).telemetry_extra;
};

(async()=>{
  // Saat 16:48'de eşitlenen gün: her ölçüm kendi diliminde, eksik dilimler null, ilk ve son ölçüm seyrek dizide de var.
  const gone = [100,101,102], empty = [200];
  let extra = await today(heart(504,{gone,empty}),{dailyStress:{stressValuesArray:Array.from({length:336},(_,i)=>[Date.parse(midnight+"Z")+i*180000,i%90])}});
  assert.deepEqual(extra.hr_2min,Array.from({length:504},(_,slot)=>gone.includes(slot) || empty.includes(slot) ? null : beat(slot)));
  assert.equal(extra.intraday_hr.length,48);
  assert.deepEqual([extra.intraday_hr[0],extra.intraday_hr.at(-1)],[{time:"00:00",hr:beat(0)},{time:"16:46",hr:beat(503)}]);
  assert.equal(new Set(extra.intraday_hr.map(p=>p.time)).size,48);
  assert.deepEqual([extra.stress_series.length,extra.stress_series.at(-1).time],[48,"16:45"]);

  // Sondaki boşluk saklanmaz. Az ölçümde hepsi kalır, ölçüm yoksa iki dizi de boştur ve kayıtlı eğriyi ezmez.
  assert.equal((await today(heart(504,{empty:[502,503]}))).hr_2min.length,502);
  extra = await today(heart(1));
  assert.deepEqual([extra.hr_2min,extra.intraday_hr],[[60],[{time:"00:00",hr:60}]]);
  for (const none of [heart(5,{empty:[0,1,2,3,4]}),{heartRateValues:null},undefined]) {
    extra = await today(none);
    assert.deepEqual([extra.hr_2min,extra.intraday_hr],[[],[]]);
  }

  // Dilim günün başladığı yerin gece yarısından sayılır (Berlin). Başlangıç yoksa İstanbul gece yarısı kullanılır.
  extra = await today(heart(720,{start:"2025-03-09T23:00:00.0"}));
  assert.deepEqual([extra.hr_2min.length,extra.hr_2min[333]],[720,150]);
  extra = await today({...heart(400),startTimestampGMT:undefined});
  assert.deepEqual([extra.hr_2min.length,extra.hr_2min[333]],[400,150]);
  // Güne ait olmayan zaman damgası diziyi büyütmez.
  extra = await today({...heart(3),heartRateValues:[[0,70],[Date.parse(midnight+"Z"),71],[Date.parse("2025-03-12T00:00:00Z"),72],null]});
  assert.deepEqual(extra.hr_2min,[71]);

  // Kapanmış gün: gece yarısından sonra yüklenen bölüm eklenir, satırın geri kalanı ve updated_at değişmez.
  const stored = {user_id:"test",log_date:"2025-03-10",updated_at:"2025-03-10T17:00:00+00:00",steps:1000,steps_manual:false,min_hr:58,max_hr:99,
    raw_payload:{note:"kalır",telemetry_extra:{bb_current:40,hr_2min:Array(600).fill(70),intraday_hr:[{time:"00:00",hr:70}]}}};
  const close = async (row,dailyHeartRate)=>{
    rows = row ? [structuredClone(row)] : [];
    replies = {dailyHeartRate,"usersummary/daily":{totalSteps:12000}};
    await sync("2025-03-11",{stepsCatchUpDays:["2025-03-10"]});
    return rows[0];
  };
  const row = await close(stored,heart(720));
  const {hr_2min,intraday_hr,...rest} = row.raw_payload.telemetry_extra;
  assert.deepEqual([hr_2min.length,hr_2min[333],intraday_hr.at(-1).time,rest,row.raw_payload.note],[720,150,"23:58",{bb_current:40},"kalır"]);
  assert.deepEqual([row.min_hr,row.max_hr,row.steps,row.updated_at],[50,150,12000,stored.updated_at]);
  // v549 ve öncesinin kaydı da tamamlanır.
  const sparse = {...stored,raw_payload:{telemetry_extra:{intraday_hr:[{time:"00:00",hr:70}]}}};
  assert.equal((await close(sparse,heart(720))).raw_payload.telemetry_extra.hr_2min.length,720);
  // Eğri kısalmaz, yanıt gelmezse kalır; adım yine yazılır.
  for (const [before,reply] of [[stored,heart(500)],[stored],[sparse]]) assert.deepEqual(await close(before,reply),{...before,steps:12000});
  // Satır okunduktan sonra değiştiyse eski kopya üzerine yazılmaz. Olmayan satır açılmaz.
  afterRead = ()=>{ rows[0].updated_at = "2025-03-10T21:05:00+00:00"; };
  assert.deepEqual(await close(stored,heart(720)),{...stored,steps:12000,updated_at:"2025-03-10T21:05:00+00:00"});
  afterRead = null;
  assert.equal(await close(null,heart(720)),undefined);
  console.log("Gün içi nabız motoru geçti.");
})().catch(err=>{ console.error(err); process.exitCode=1; });
