// v370 — Bildirim düzeni kuralları: kısa telefon metni, sessiz saat, günlük sınır, kutu birleştirme ve saklama.
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {stripTypeScriptTypes} = require("node:module");
const rules = stripTypeScriptTypes(readFileSync("supabase/functions/_shared/notif-rules.ts","utf8").replace(/^export /gm,""));
const R = new Function(rules+"\nreturn {clipText,pushCopy,privatePushCopy,describedCopy,inQuietHours,quietExempt,istanbulNow,cappedPushesToday,pruneNotifications};")();

// Kayıt tutan sahte veritabanı: her sorgu zinciri {table, op, filters} olarak kaydedilir.
function makeDb(rows){
  const log = [];
  const sent = [];
  const db = {log, sent, from(table){
    const q = {table, op:"select", f:[], body:null};
    log.push(q);
    const chain = {
      select(){return chain;}, insert(b){q.op="insert";q.body=b;return chain;}, update(b){q.op="update";q.body=b;return chain;},
      delete(){q.op="delete";return chain;}, order(){return chain;}, limit(){return chain;}, range(a,b){q.f.push(["range",a,b]);return chain;},
      single(){return chain;}, maybeSingle(){q.maybe=true;return chain;},
      then(res){res(rows(q));},
    };
    for (const m of ["eq","in","is","not","neq","lt","gte","contains","or"]) chain[m]=(...a)=>{q.f.push([m,...a]);return chain;};
    return chain;
  }};
  return db;
}

(async()=>{
  // 1) Kırpma ve kısa kopya
  assert.equal(R.clipText("kısa",10),"kısa");
  const long = R.clipText("Bugün toparlanman iyi görünüyor ve orta tempolu bir antrenman yapabilirsin, akşam erken yat",70);
  assert.ok(long.length<=70 && long.endsWith("…"), long);
  const c = R.pushCopy("Başlık", "Birinci satır\nİkinci satır\nÜçüncü satır");
  assert.equal(c.full, "Birinci satır\nİkinci satır");
  assert.equal(c.short, "Birinci satır");
  const p = R.pushCopy("x", "uzun gövde", {title:"☀️ Hazırlık 72/100", line1:"Satır 1", line2:""});
  assert.equal(p.full,"Satır 1");
  // v384 — İsteğe bağlı 3. satır yalnız push.line3 ile.
  assert.equal(R.pushCopy("x","",{line1:"a",line2:"b",line3:"c"}).full,"a\nb\nc");
  assert.equal(R.pushCopy("x","",{line1:"a",line2:"",line3:"c"}).full,"a\nc");
  assert.ok(R.pushCopy("A".repeat(80),"").title.length<=40);
  // v382 — Gizli önizleme: türe göre açıklama, ölçüm değeri yok, başlık ≤40.
  const priv = [
    ["MORNING_REPORT",{}],["WORKOUT_REPORT",{}],["WEEKLY_CEO",{}],["MONTHLY_CEO",{}],["AI_INSIGHT",{}],
    ["BP_READING",{}],["BP_READING",{bp_crisis:true}],["HEALTH_ALERT",{kind:"red_flags"}],["HEALTH_ALERT",{kind:"admin_notice"}],
    ["CHALLENGE",{kind:"challenge_cheer",cheer:"poke"}],["CHALLENGE",{kind:"challenge_cheer",cheer:"clap"}],
    ["CHALLENGE",{kind:"challenge_overtake"}],["CHALLENGE",{kind:"challenge_round_end"}],["CHALLENGE",{kind:"challenge_goal"}],
    ["CHALLENGE",{kind:"challenge_rematch_req"}],
  ].map(([t,pl])=>R.privatePushCopy(t,pl));
  for (const x of priv) {
    assert.ok(x.title.length<=40 && x.short.length<=70 && x.title!=="VitalArc" && !/\d/.test(x.title+x.full), JSON.stringify(x));
  }
  assert.equal(R.privatePushCopy("MORNING_REPORT").title,"☀️ Sabah raporun hazır");
  assert.equal(R.privatePushCopy("CHALLENGE",{kind:"challenge_cheer",cheer:"poke"}).title,"🔥 Mücadelede dürtüldün");
  assert.equal(R.privatePushCopy("CHALLENGE",{kind:"challenge_goal",merge_count:3}).title,"🔥 Mücadelede bugün 3 hareket");
  // v382 — Kimin dürttüğü/alkışladığı/geçtiği görünür; birleşik kayıtta son olayın kişisi + günün sayısı.
  const poke = R.privatePushCopy("CHALLENGE",{kind:"challenge_cheer",cheer:"poke",from_name:"Ayşe"});
  assert.equal(poke.title,"🔥 Ayşe seni dürttü");
  assert.equal(R.privatePushCopy("CHALLENGE",{kind:"challenge_cheer",cheer:"clap",from_name:"Ayşe"}).title,"👏 Ayşe seni alkışladı");
  assert.equal(R.privatePushCopy("CHALLENGE",{kind:"challenge_overtake",from_name:"Ayşe"}).title,"🏃 Ayşe seni geçti");
  assert.equal(R.privatePushCopy("CHALLENGE",{kind:"challenge_rematch_req",from_name:"Deniz"}).title,"🏁 Deniz yeni tur istiyor");
  const pokeDay = R.privatePushCopy("CHALLENGE",{kind:"challenge_cheer",cheer:"poke",from_name:"Ayşe",merge_count:3});
  assert.equal(pokeDay.title,"🔥 Ayşe seni dürttü"); assert.equal(pokeDay.short,"Bugün 3 hareket, ayrıntı uygulamada.");
  assert.ok(R.privatePushCopy("CHALLENGE",{kind:"challenge_cheer",cheer:"poke",from_name:"Çok Uzun Bir İsim Soyisim Örneği"}).title.length<=40);
  assert.equal(R.privatePushCopy("BILINMEYEN").short,"Ne olduğunu uygulamada gör.");
  // v382 — Her bildirim açıklamalı: boş kısa satır türün açıklamasına düşer, dolu olan korunur.
  assert.equal(R.describedCopy(R.pushCopy("⚠️ Sağlık uyarısı",""),"HEALTH_ALERT",{kind:"red_flags"}).short,"Bugün hafif tempoda kal. Ayrıntı uygulamada.");
  assert.equal(R.describedCopy(R.pushCopy("x","Dolu satır"),"MORNING_REPORT").short,"Dolu satır");
  for (const t of ["APP_UPDATE","ADMIN_ALERT","BILINMEYEN"]) assert.ok(!/Yeni bildirimin var/.test(R.privatePushCopy(t).short));

  // 2) Sessiz saat (İstanbul = UTC+3): 23:00–08:30
  const at = (h,m)=>new Date(Date.UTC(2026,11,15,h-3,m));
  assert.equal(R.inQuietHours(at(23,0)),true);
  assert.equal(R.inQuietHours(at(8,29)),true);
  assert.equal(R.inQuietHours(at(8,30)),false);
  assert.equal(R.inQuietHours(at(22,59)),false);
  assert.equal(R.istanbulNow(at(1,0)).dateStr,"2026-12-15");
  assert.equal(R.quietExempt("BP_READING",{bp_crisis:true}),true);
  assert.equal(R.quietExempt("BP_READING",{}),false);
  assert.equal(R.quietExempt("HEALTH_ALERT",{kind:"admin_notice"}),true);
  assert.equal(R.quietExempt("CHALLENGE",{}),false);
  assert.equal(R.quietExempt("APP_UPDATE",{}),true);
  assert.equal(R.quietExempt("AI_INSIGHT",{}),true);
  assert.equal(R.quietExempt("WORKOUT_REPORT",{}),false);

  // 3) Günlük sınır sayımı: birleştirilmiş kayıtta push_count toplanır
  const capDb = makeDb(()=>({data:[{payload:{}},{payload:{push_count:3}}]}));
  assert.equal(await R.cappedPushesToday(capDb,"u"),4);

  // 4) Saklama: iki zaman silmesi + 50 üstü kayıtlar
  const prDb = makeDb(q=>q.op==="select"?{data:[{id:"a"},{id:"b"}]}:{data:null});
  await R.pruneNotifications(prDb,"u",at(12,0));
  const dels = prDb.log.filter(q=>q.op==="delete");
  assert.equal(dels.length,3);
  assert.ok(dels[0].f.some(f=>f[0]==="not" && f[1]==="read_at"));
  assert.deepEqual(dels[2].f.find(f=>f[0]==="in"),["in","id",["a","b"]]);
  // Tartı yapay zekâ yorumu (önbellek) saklama silmesine girmez
  for (const q of [dels[0],dels[1],prDb.log.find(q=>q.op==="select")]) assert.ok(q.f.some(f=>f[0]==="or" && f[1].includes("body_ai_commentary")));
  assert.deepEqual(prDb.log.find(q=>q.op==="select").f.find(f=>f[0]==="range"),["range",50,550]);

  // 5) sendUserNotification: mücadele olayı bugünkü okunmamış kayda birleşir, telefona kısa özet gider
  const src = readFileSync("supabase/functions/garmin-coach-engine/index.ts","utf8");
  const start = src.indexOf("async function sendUserNotification(");
  const code = src.slice(start, src.indexOf("// --- Multi-Tenant Auth Helpers", start));
  const pushes = [];
  const make = (quiet)=>new Function("fetch", stripTypeScriptTypes(`
    const Deno={env:{get:()=>"{}"}}, getFcmAccessToken=()=>({token:"t",projectId:"p"});
    const deterministicReportNotifId=()=>"1";
    ${rules}
    inQuietHours=()=>${quiet};
    ${code}
  `)+"\nreturn sendUserNotification")(async(_,res)=>{pushes.push(JSON.parse(res.body).message.data);return {ok:true};});
  const prev = {id:"n1", title:"Üye A seni geçti", body:"eski", payload:{merge_key:"challenge_day", merge_count:1, push_count:1}};
  const db = makeDb(q=>{
    if (q.table==="user_push_tokens") return {data:[{id:"k",fcm_token:"tok",private_preview:false}]};
    if (q.table==="athlete_settings") return {data:{notif_prefs:{}}};
    if (q.op==="select" && q.maybe && q.f.some(f=>f[0]==="contains")) return {data:prev};
    if (q.op==="update") return {data:{id:"n1", payload:q.body.payload||{merge_key:"challenge_day",merge_count:2,push_count:1}}};
    if (q.op==="select" && q.f.some(f=>f[0]==="gte")) return {data:[{payload:{push_count:1}}]};
    return {data:[]};
  });
  const send = make(false);
  await send(db,"u",{type:"CHALLENGE",title:"👏 Üye B seni alkışladı",body:"Grup: tebrik etti.",payload:{kind:"challenge_cheer"},merge:{key:"challenge_day",mode:"digest"}});
  const upd = db.log.find(q=>q.op==="update" && q.body.title);
  assert.ok(upd, "birleştirme güncellemesi yok");
  assert.equal(db.log.some(q=>q.op==="insert"),false, "yeni kayıt açılmamalı");
  assert.equal(upd.body.title,"🔥 Mücadelede bugün 2 hareket");
  assert.equal(upd.body.payload.merge_count,2);
  assert.equal(pushes.length,1);
  assert.equal(pushes[0].full_body,"👏 Üye B seni alkışladı\nÜye A seni geçti");
  const pc = db.log.filter(q=>q.op==="update" && q.body.push_status==="SENT")[0];
  assert.equal(pc.body.payload.push_count,2);

  // 6) Sessiz saatte push gitmez (kayıt yine yazılır), kritik tansiyon gider
  pushes.length=0;
  const quietDb = makeDb(q=>q.table==="user_push_tokens"?{data:[{id:"k",fcm_token:"tok",private_preview:false}]}:q.table==="athlete_settings"?{data:{notif_prefs:{}}}:{data:{id:"x",payload:{}}});
  const quiet = make(true);
  const r1 = await quiet(quietDb,"u",{type:"WORKOUT_REPORT",title:"Koşu",body:"uzun\nmetin"});
  assert.equal(r1.muted_by_pref,"quiet_hours");
  assert.ok(quietDb.log.some(q=>q.op==="insert"));
  await quiet(quietDb,"u",{type:"BP_READING",title:"t",body:"b",payload:{bp_crisis:true}});
  assert.equal(pushes.length,1);
  // Kriz tansiyonu telefonda kritik kanala gider (sound_class)
  assert.equal(pushes[0].sound_class,"critical");
  assert.equal(pushes[0].channel !== undefined,true);

  // 7) Günlük sınır doluysa mücadele push'u gitmez
  pushes.length=0;
  const fullDb = makeDb(q=>{
    if (q.table==="athlete_settings") return {data:{notif_prefs:{}}};
    if (q.op==="select" && q.f.some(f=>f[0]==="gte")) return {data:[{payload:{push_count:5}}]};
    return {data:{id:"y",payload:{}}};
  });
  const r2 = await send(fullDb,"u",{type:"CHALLENGE",title:"🎯 hedef",body:"b"});
  assert.equal(r2.muted_by_pref,"daily_cap");
  assert.equal(pushes.length,0);
  // Antrenman raporu sınır dolu olsa da gider (kullanıcının başlattığı oturum)
  const fullDbW = makeDb(q=>{
    if (q.table==="user_push_tokens") return {data:[{id:"k",fcm_token:"tok",private_preview:false}]};
    if (q.table==="athlete_settings") return {data:{notif_prefs:{}}};
    if (q.op==="select" && q.f.some(f=>f[0]==="gte")) return {data:[{payload:{push_count:5}}]};
    return {data:{id:"w",payload:{}}};
  });
  const r3 = await send(fullDbW,"u",{type:"WORKOUT_REPORT",title:"Koşu",body:"b"});
  assert.notEqual(r3.muted_by_pref,"daily_cap");
  assert.equal(pushes.length,1);

  console.log("Bildirim düzeni kuralları geçti.");
})().catch(e=>{console.error(e);process.exitCode=1;});
