// v571 — Günün bulgusu, bulguları etkileyen kayıtların hepsi (eski günler, ilaçlar) gelince bir kez seçilir ve gün boyu kalır.
// Gerçek yükleyici taklit sunucuyla çalışır; uygulamanın kapanıp açılması sayfa yenilenerek denenir. Harici istek yok.
const fs = require("node:fs");

module.exports = async main => {
  const page = await main.context().browser().newPage({serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"Europe/Istanbul",viewport:{width:390,height:844}});
  const errors = [];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",route=>{
    const url = new URL(route.request().url()), file = url.pathname.slice(1);
    if (url.origin!=="https://local.test" || !/^(vendor\/)?[\w.-]+\.(js|css|html|svg|json|webp)$/.test(file) || !fs.existsSync(file)) return route.abort();
    return route.fulfill({path:file});
  });
  // Uygulamayı açar. "geçmiş" ve "ilaç" istekleri T.release ile bırakılana kadar bekler.
  const open = async (sample,fresh=true) => {
    await page.goto("https://local.test/index.html");
    if (fresh) await page.evaluate(()=>{ localStorage.clear(); sessionStorage.clear(); });
    await page.evaluate(async ({meds=false,days=60,tier="pro",fail=false,uid="a"})=>{
      const today = getIstanbulTodayIso(), held = {};
      const wait = name=>{ held[name] = held[name] || {}; held[name].promise ||= new Promise(r=>{ held[name].go = r; }); return held[name].promise; };
      // Son iki haftada geç yatış HRV'yi düşürüyor. İlaç örneğinde bu hep böyle ve ilaç kaydı olmayan günlerde tansiyon yüksek;
      // öteki örnekte eski günlerde bu ilişki yok, az adımdan sonraki uyku kısa.
      const all = Array.from({length:days},(_,i)=>{
        const log_date = shiftIsoDate(today,-i), recent = meds || i<14, lateBed = i%2===0, few = i%4===1, hours = recent ? 7.5 : few || i%4===2 ? 5.5 : 7.5;
        const end = Date.parse(log_date+"T07:30:00+03:00"), start = end-hours*3600000-(lateBed ? 0 : 5400000);
        return {log_date,sleep_seconds:hours*3600,deep_sleep_seconds:5400,awake_seconds:900,sleep_score:80,rhr:57,hrv_nightly_avg:recent ? (lateBed ? (meds ? 54 : 44) : 60) : lateBed ? 70 : 50,
          stress_avg:20,spo2_avg:95,readiness_score:80,steps:recent ? 8000 : few ? 3000 : 12000,raw_payload:{telemetry_extra:{sleep_insights:{sleep_start_gmt:start,sleep_end_gmt:end}}}};
      });
      const rows = {
        athlete_settings:[{user_id:uid,plan_tier:tier,birth_year:1990}],
        blood_pressure_logs:meds ? Array.from({length:30},(_,i)=>({id:"b"+i,measured_at:shiftIsoDate(today,-i)+"T10:00:00+03:00",systolic:i%3===0 ? 136 : 116,diastolic:76})) : [],
        medication_logs:meds ? Array.from({length:30},(_,i)=>({log_date:shiftIsoDate(today,-i)})).filter((_,i)=>i%3) : [],
      };
      const answer = async (table,ask)=>{
        if (table==="daily_biometrics") {
          if (!ask.range) return {data:all.slice(0,ask.limit),error:null};
          await wait("geçmiş");
          return fail ? {data:null,error:{message:"örnek hata"}} : {data:all.slice(ask.range[0],ask.range[1]+1),error:null};
        }
        // Bulgu kartının ilaç isteği; İlaçlar ekranı başka sütunlar ister ve boş yanıt alır.
        if (table==="medications" && ask.select==="id,as_needed,start_date,end_date,active") {
          await wait("ilaç");
          return {data:meds ? [{id:"m",as_needed:false,active:true}] : [],error:null};
        }
        const list = rows[table] || [];
        return {data:ask.maybeSingle || ask.single ? list[0] || null : list,error:null};
      };
      sb.from = table=>{
        const ask = {}, query = new Proxy({},{get:(_,key)=>key==="then" ? (ok,no)=>answer(table,ask).then(ok,no) :
          (...args)=>{ ask[key] = key==="range" ? args : args[0] ?? true; return query; }});
        return query;
      };
      window.fetch = async ()=>({ok:true,json:async()=>({ok:true}),text:async()=>""});
      const card = document.querySelector("#home-finding-card");
      window.T = {
        login:async id=>{
          state.auth = {userId:id,authenticated:true,accessToken:"test"};
          sb.auth.getUser = async ()=>({data:{user:{id}}});
          sessionStorage.setItem("garmin_auto_sync_"+id,String(Date.now())); // açılıştaki arka plan eşitlemesi ayrı adımda denenir
          await VitalArcFresh.authenticate(state.auth);
        },
        go:async (...names)=>{ for (const n of names) { wait(n); held[n].go(); held[n] = null; } await new Promise(r=>setTimeout(r,30)); },
        look:()=>({text:card.classList.contains("hidden") ? "" : card.textContent.replace(/\s+/g," ").trim(),button:Boolean(document.querySelector('#home-today-steps [data-plan="finding"]')),
          seen:Object.keys(JSON.parse(localStorage.getItem("va_df:"+state.auth.userId) || "{}").hist || {}).join()}),
      };
      await T.login(uid);
      document.querySelector("#auth-gate-overlay").style.display = "none";
      document.querySelector("#app-boot-splash")?.remove();
      await loadAllData();
    },sample);
  };
  const look = ()=>page.evaluate(()=>T.look());
  const go = (...names)=>page.evaluate(list=>T.go(...list).then(T.look),names);
  const reload = ()=>page.evaluate(()=>loadAllData().then(T.look));
  const check = (ok,name,view)=>{ if (!ok) throw Error("v571 "+name+" "+JSON.stringify(view)); };
  const isWaiting = v=>v.text.endsWith("Geçmiş günlerin yüklenince bulgun burada görünecek.");
  try {
    // Eski günler gelmeden seçim yok, gelince tek seçim. Düğme hiç kaybolmaz.
    await open({});
    await go("ilaç");
    let view = await look();
    check(isWaiting(view) && view.button && !view.seen,"eski günler beklenir",view);
    view = await go("geçmiş");
    const chosen = view;
    check(view.text.startsWith("Bugünün bulgusu") && !isWaiting(view) && /günlerin/.test(view.text) && view.button && view.seen && !view.seen.includes(","),"bulgu bir kez seçilir",view);
    // Yenilerken açık kart yerinde kalır; arka plan eşitlemesi bütün günleri getirince de aynı bulgu durur.
    await page.evaluate(()=>document.querySelector('#home-today-steps [data-plan="finding"]').click());
    const same = v=>v.text===chosen.text && v.seen===chosen.seen && v.button;
    check(same(await reload()),"yenilerken kart değişmez",await look());
    check(await page.evaluate(()=>document.querySelector("#home-finding-card").offsetHeight>0),"yenilerken açık kart kapanmaz");
    view = await page.evaluate(()=>(sessionStorage.clear(),autoSyncGarminOnLaunch()).then(()=>({...T.look(),days:state.biometrics.length,partial:state.bioPartial})));
    check(view.days===60 && view.partial===false && same(view),"arka plan eşitlemesi",view);
    check(same(await go("geçmiş")),"yenilenince aynı bulgu",await look());
    // Uygulama kapanıp açılınca da aynı bulgu.
    await open({},false);
    check(isWaiting(await go("ilaç")),"yeniden açılışta beklenir",await look());
    check(same(await go("geçmiş")),"yeniden açılışta aynı bulgu",await look());
    // Aynı cihazda çıkış yapıp başka kişi girince öncekinin bulgusu görünmez.
    view = await page.evaluate(async ()=>{
      sb.auth.signOut = async ()=>({error:null});
      await logoutApp();
      await T.login("b");
      await loadAllData();
      return T.look();
    });
    check(isWaiting(view) && !view.seen,"başka kişi öncekinin bulgusunu görmez",view);

    // İlaç bulgusu günün seçimiyse ilaçlar gelmeden kart başka bulguya geçmez.
    await open({meds:true});
    check(isWaiting(await go("geçmiş")),"ilaçlar beklenir",await look());
    view = await go("ilaç");
    check(view.seen==="bp_med" && view.text.includes("İlacını kaydetmediğin"),"ilaç bulgusu",view);
    await open({meds:true},false);
    check(isWaiting(await go("geçmiş")),"yeniden açılışta ilaçlar beklenir",await look());
    check((await go("ilaç")).seen==="bp_med","ilaç bulgusu aynı kalır",await look());

    // İlk bulgu öne çıkarması, seçim yapılana kadar bekler.
    await open({});
    await page.evaluate(()=>VitalArcFinding.revealFirst());
    view = await go("ilaç","geçmiş");
    check(view.text.startsWith("İlk bulgun"),"ilk bulgu",view);

    // Eski günü olmayan kişi, tam 14 günü olan kişi ve uzun geçmişi olmayan üyelik beklemez ya da beklemede kalmaz.
    await open({days:9});
    view = await go("ilaç");
    check(view.text.includes("5 gün daha veri gerekiyor"),"az gün",view);
    await open({days:14});
    view = await go("ilaç","geçmiş");
    check(view.text && !isWaiting(view),"tam 14 gün",view);
    await open({tier:"basic"});
    view = await go("ilaç");
    check(view.seen==="bed_hrv" && !isWaiting(view),"uzun geçmişi olmayan üyelik",view);

    // Eski günler alınamazsa yarım veriyle seçim yapılmaz.
    await open({fail:true});
    view = await go("ilaç","geçmiş");
    check(isWaiting(view) && view.button && !view.seen,"eski günler alınamadı",view);
    if (errors.length) throw Error("v571 sayfa hatası "+errors);
  } finally {
    await page.close();
  }
  console.log("Günün bulgusu gün boyu aynı kaldı.");
};
