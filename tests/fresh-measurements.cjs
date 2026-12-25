// Yerel tarayıcı örnekleri. Veritabanı ve tarama yanıtları bellekte tutulur.
module.exports = async function (page) {
  await page.evaluate(async () => {
    const q = selector => document.querySelector(selector);
    const check = (ok,msg) => { if (!ok) throw Error(msg); };
    const previous = state.biometrics, layout = state.settings.home_layout;
    const cap = window.Capacitor;
    const today = getIstanbulTodayIso();
    try {
      state.biometrics = Array.from({length:7},(_,i)=>({
        log_date:shiftIsoDate(today,-i),sleep_seconds:24000+1200*i,deep_sleep_seconds:4900,
        light_sleep_seconds:13700,rem_sleep_seconds:5400,sleep_score:82,steps:i===1?0:6200+830*i,
        rhr:58+i,hrv_nightly_avg:60-i,stress_avg:20+8*i,sleep_stress_avg:19,
        body_battery_max:88-i,body_battery_min:14+i,body_battery_charged:45,
        spo2_avg:98-i%3,spo2_min:93-i%2,sleep_respiration_avg:14+i%3,
        raw_payload:{telemetry_extra:{bb_current:58-i*4,metabolism:{active_min:20}}}
      }));
      const empty = document.createElement("div");
      empty.innerHTML = renderBbBreakdown({log_date:today,body_battery_max:80,body_battery_drained:0,raw_payload:{telemetry_extra:{bb_during_sleep:16}}});
      check([...empty.querySelectorAll(".bb-totals b")].map(el=>el.textContent).join()==="—,—,0" && empty.textContent.includes("Uykuda şarj 16"),"Zirve, uyku şarjı ve sıfır harcama");
      state.biometrics[0].body_battery_drained = 32;
      state.biometrics[0].raw_payload.telemetry_extra.bb_events = [
        {type:"SLEEP",start_tr:"00:10",duration_min:390,impact:45},
        {type:"ACTIVITY",label:"Koşu <test>",start_tr:"08:00",duration_min:40,impact:-18},
        {type:"STRESS",label:"STRESSFUL_PERIOD",start_tr:"13:10",duration_min:20,impact:-8}
      ];
      state.biometrics[0].raw_payload.telemetry_extra.sleep_insights = {
        stages_start:shiftIsoDate(today,-1)+"T23:00:00+03:00",
        stages:[[1,0,3600],[2,3600,8500],[0,8500,9100],[3,9200,14600],[1,14600,24700]]
      };
      VitalArcCardio.setData([16,8].map(h=>({id:"b"+h,measured_at:today+"T"+String(h).padStart(2,"0")+":00:00+03:00",systolic:110+h,diastolic:74,pulse_bpm:60,source:"manual"})),
        [{id:"e",recorded_at:today+"T09:00:00+03:00",classification:"sinus_rhythm",avg_hr:67,source:"manual"}]);
      const sheet = q("#measure-detail"), cardio = q("#cardio-detail");
      const press = period=>q(`#measure-period [data-period="${period}"]`).click();
      const pickDay = i=>{ const s = q("#measure-chart input"); s.value = i; s.dispatchEvent(new Event("input")); };
      for (const [key,detail] of [["sleep","REM"],["today_live","Aktif"],["bb","Neye harcandı?"],["stress","gece"],["resp_spo2","En düşük"]]) {
        state.settings.home_layout = {...layout,ufuk_rings:["bb","stress"].includes(key)?["sleep","hrv"]:["bb","stress"],ufuk_vitals:[key,"hr","hrv","resp_spo2","today_live"]};
        renderDashboard();
        if (key==="sleep") check(q('[data-vital="sleep"]').textContent.includes("Puan 82 · dünden 20 dk az"),"Uyku kutucuğu "+q('[data-vital="sleep"]').textContent);
        q('[data-vital="'+key+'"]').click();
        check(sheet.open && sheet.dataset.key===key && sheet.textContent.includes(detail),key+" ayrıntısı");
        if (key==="bb") {
          const breakdown = q("#measure-day .bb-day");
          check([...breakdown.querySelectorAll(".bb-totals b")].map(el=>el.textContent).join() === "58/100,+45,−32","Pil ve günlük toplamlar");
          check(breakdown.querySelectorAll(".bb-drain .bb-entry").length===2 && breakdown.textContent.includes("6 puan için") && breakdown.textContent.includes("08:00 · 40 dk"),"Harcama ayrıntısı");
          check(!breakdown.querySelector("test") && breakdown.textContent.includes("Koşu <test>") && breakdown.querySelector(".bb-charge .bb-entry").textContent.includes("+45 puan"),"Olay adı ve şarj");
        }
        if (key==="sleep") {
          const clock = q("#measure-day .fp-night input");
          const at = sec=>{
            clock.value=sec;
            clock.dispatchEvent(new Event("input"));
            return q("#measure-day .fp-night-read").textContent;
          };
          check(at(1)==="Hafif · 23:00 – 00:00" && at(3600).startsWith("Derin · 00:00"),"Gece yarısı evre geçişi");
          check(at(8501).startsWith("Uyanık") && at(9150).includes("Kayıt yok") && at(9200).startsWith("REM"),"Kesintili evreler");
        }
        press("7");
        q('[data-measure-row="pair"]').click();
        pickDay(5);
        check(sheet.querySelectorAll("#measure-chart .mp-grid b").length===(key==="today_live" ? 6 : 7),key+" 7 günlük grafik");
        check([...sheet.querySelectorAll(".mp-plot input")].map(el=>el.value).join()==="5,5" && q("#measure-pair").offsetWidth,key+" ortak gün");
        check(!sheet.innerHTML.includes("NaN") && sheet.scrollWidth<=sheet.clientWidth,key+" grafik yerleşimi");
        if (key==="today_live") check(q("#measure-value").textContent==="0","Sıfır adım");
        if (key==="sleep" || key==="bb") press("day");
        if (key==="sleep") check(!q("#measure-day .fp-night input") && q("#measure-day .fp-night").textContent.includes("evre saatleri yok"),"Evre saatleri eksik gece");
        if (key==="bb") check(!q("#measure-day .bb-entry") && q("#measure-day .bb-totals .bb-drain b").textContent==="—" && q("#measure-day").textContent.includes("ayrıntısı bildirmedi"),"Önceki güne olay taşınmadı");
        q("#measure-detail form button").click();
        check(!q("dialog[open]"),key+" geri");
      }

      // Nereden gelinirse gelinsin tek ekran açılır: başlıktaki değer dokunulan değer, geri düğmesindeki ad dönülen yerdir.
      const events = {};
      window.Capacitor = {Plugins:{App:{addListener:(k,f)=>{ events[k]=f; }}}};
      initCapacitorBackButton();
      state.biometrics.forEach((r,i)=>{
        Object.assign(r,{readiness_score:80-i,min_hr:50,max_hr:120});
        Object.assign(r.raw_payload.telemetry_extra,{floors:{ascended:9,goal:10}});
      });
      const numbers = text=>text.replace(/\D+/g," ").trim();
      const tabName = ()=>q(".nav-btn.active span").textContent;
      const visit = (name,find,shown,place)=>{
        for (const leave of [()=>q("dialog[open] form button").click(),()=>events.backButton()]) {
          const el = find(), text = shown(el);
          el.click();
          const d = q("dialog[open]"), head = [...d.querySelectorAll(".mp-value")].find(b=>b.offsetWidth);
          check(document.querySelectorAll("dialog[open]").length===1 && (d===sheet || d===cardio),name+" tek ekran");
          check(numbers(head.textContent).startsWith(numbers(text)) && (numbers(text) || head.textContent.includes(text)),name+" değeri "+head.textContent+" / "+text);
          check(d.querySelector(".mp-back span").textContent===place && d.scrollWidth<=d.clientWidth,name+" dönüş adı "+d.querySelector(".mp-back span").textContent);
          leave();
          check(!q("dialog[open]") && (place==="Tümü" ? q("#home-bars-acc-body .home-bar-row").offsetWidth : tabName()===place),name+" dönüşü");
        }
      };
      for (const plan of ["free","pro"]) {
        VitalArcPlan.initForUser({plan_tier:plan},plan==="free" ? {userId:"free"} : state.auth);
        check(VitalArcPlan.can("biometrics_lab")===(plan==="pro"),"Üyelik "+plan);
        for (const [rings,vitals] of [[["today_live","hrv"],["sleep","hr","bb","stress","resp_spo2","bp"]],[["sleep","stress"],["today_live","hrv","ecg","hr","bb","resp_spo2"]],[["bb","stress"],["sleep","hr","hrv","today_live"]]]) {
          state.settings.home_layout = {...layout,ufuk_rings:rings,ufuk_vitals:vitals};
          renderDashboard();
          check(document.querySelectorAll("#home-vitals-strip [data-vital]").length===vitals.length,"Kutucuk sayısı "+vitals);
          for (const key of vitals) visit(plan+" kutucuk "+key,()=>q(`#home-vitals-strip [data-vital="${key}"]`),el=>el.querySelector(".vital-tile-val").textContent.trim(),"Bugün");
          for (const key of rings) visit(plan+" halka "+key,()=>q(`#fresh-week [data-ufuk-ring="${key}"]`),el=>el.querySelector(key==="sleep" ? ".ufuk-ring-sub" : "strong").textContent.trim(),"Bugün");
        }
        toggleHomeBarsAccordion(true);
        for (const key of ["sleep","hrv","hr","today_live","hr_live","bb","stress","floors","steps","bp","ecg"])
          visit(plan+" liste "+key,()=>q(`#home-bars-acc-body [data-metric="${key}"]`),el=>numbers(el.querySelector("strong").textContent).split(" ").slice(0,key==="floors" ? 1 : 9).join(" ") || el.querySelector("strong").textContent.trim(),"Tümü");
        visit(plan+" liste resp_spo2",()=>q('#home-bars-acc-body [data-metric="resp_spo2"]'),()=>"98","Tümü");
        toggleHomeBarsAccordion(false);
        q('.nav-btn[data-tab="health"]').click();
        for (const key of ["heart","bp","sleep"]) visit(plan+" Sağlık "+key,()=>q(`#fh-grid [data-fh="${key}"]`),el=>el.querySelector("strong").textContent,"Sağlık");
        visit(plan+" Sağlık bb",()=>q('#fh-grid [data-fh="bb"]'),()=>"58","Sağlık");
        for (const [key,text] of [["ecg","67"],["hrv","60"],["resp","98"]]) visit(plan+" Sağlık "+key,()=>q(`#hh-root [data-hh-open="${key}"]`),()=>key==="ecg" ? "" : text,"Sağlık");
        q('.nav-btn[data-tab="dashboard"]').click();
        for (const key of ["hrv","stress","hr","resp_spo2","today_live"]) {
          openMeasureDetail(key);
          check(q("#measure-chart").offsetWidth && q("#measure-chart .mp-grid b"),plan+" ilk ekranda grafik "+key);
          sheet.close();
        }
        // Uykuyu etkileyenler ayrı pencerededir, ritim onun ikinci sekmesidir; geri önce uykuya, sonra Bugün'e döner.
        for (const [part,tab] of ["Bulgular","Ritim"].entries()) {
          openMeasureDetail("sleep",shiftIsoDate(today,-1));
          q('[data-measure-row="why"]').click();
          q(`#fh-detail [data-fh="tab:${part}"]`).click();
          check(q("#fh-detail").open && q("#fh-title").textContent==="Uyku" && q('#fh-detail .fh-tabs [aria-pressed="true"]').textContent===tab && q("#fh-detail [data-field=date]").value===shiftIsoDate(today,-1),plan+" uyku "+tab);
          events.backButton();
          check(!q("#fh-detail").open && sheet.open && q("#measure-date").textContent.startsWith("Önceki gece"),plan+" uykuya dönüş "+tab);
          events.backButton();
          check(!q("dialog[open]"),plan+" Bugün'e dönüş "+tab);
        }
        // Plus bölümündeki gece ölçümleri Temel üyede ayrı kartta, Plus üyede yalnız bölümde yazar.
        Object.assign(state.biometrics[0],{skin_temp_deviation:.2});
        state.biometrics[0].raw_payload.telemetry_extra.waking_respiration = {avg:15.5};
        openMeasureDetail("resp_spo2");
        const facts = ["15,5 nefes/dk","+0,2 °C"].map(text=>q("#measure-day").textContent.includes(text));
        check(facts.join()===(plan==="free" ? "true,true" : "false,false") && (plan==="free" || q("#lab-resp-kpis").textContent.includes("+0,2 °C")),plan+" gündüz solunumu ve sıcaklık "+facts);
        sheet.close();
      }
      // Bugünün kaydında nabız var, gece ölçümü yok: kutucuk ve ekran son geceninkini gösterir.
      const todayRow = state.biometrics[0];
      state.biometrics[0] = {log_date:today,rhr:71,steps:900,raw_payload:{telemetry_extra:{}}};
      renderDashboard();
      visit("gecesiz gün nabız",()=>q('#home-vitals-strip [data-vital="hr"]'),el=>el.querySelector(".vital-tile-val").textContent.trim(),"Bugün");
      openMeasureDetail("hr");
      check(q("#measure-value").textContent==="59 bpm" && q("#measure-date").textContent==="Dün","Son gecenin nabzı "+q("#measure-value").textContent);
      sheet.close();
      state.biometrics[0] = todayRow;
      // Oksijen yalnız eski günlerdeyse solunum açılır; hiç kayıt yokken her ölçüm boş ama açılır.
      const old = {log_date:shiftIsoDate(today,-20),spo2_avg:97,raw_payload:{}};
      const oxygen = state.biometrics.map(r=>[r.spo2_avg,r.spo2_min]);
      state.biometrics.forEach(r=>{ delete r.spo2_avg; delete r.spo2_min; });
      state.biometrics.push(old);
      openMeasureDetail("resp_spo2");
      check(sheet.dataset.key==="resp" && q("#measure-value").textContent==="14 nefes/dk","Eski oksijen yerine güncel solunum");
      sheet.close();
      state.biometrics.pop();
      state.biometrics.forEach((r,i)=>{ [r.spo2_avg,r.spo2_min] = oxygen[i]; });
      const filled = state.biometrics;
      state.biometrics = [];
      for (const key of ["sleep","hrv","hr","bb","stress","resp_spo2","today_live","hr_live","floors","steps","vo2","endurance","fitness_age"]) {
        openMeasureDetail(key);
        check(sheet.open && sheet.innerText.includes("bulunamadı") && !sheet.innerHTML.includes("NaN"),"Kayıtsız "+key);
        sheet.close();
      }
      state.biometrics = filled;
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      Object.assign(state.biometrics[0],{min_hr:55,max_hr:100,endurance_score:4200});
      state.biometrics[0].raw_payload.telemetry_extra.intraday_hr = [{time:"09:00",hr:75}];
      renderDashboard();
      toggleHomeBarsAccordion(true);
      const rows = document.querySelectorAll("#home-bars-acc-body .home-bar-row");
      check(rows.length===15,"Tümü satır sayısı "+rows.length);
      const openRow = key=>[...rows].find(row=>row.dataset.onClick.includes("'"+key+"'")).click();
      for (const key of ["floors","steps","vo2","endurance","fitness_age","hr_live","hr","hr_live","today_live"]) {
        openRow(key);
        const view = key==="hr_live" ? "hr" : ["floors","steps","today_live"].includes(key) ? "move" : key;
        check(q('#measure-detail[open] [data-measure="'+view+'"]').offsetWidth,key+" analiz");
        const opened = q("#measure-detail").dataset;
        if (view==="hr") check(opened.key===key && opened.period===(key==="hr"?"7":"day"),key+" nabız dönemi");
        if (view==="move") check(opened.key===(key==="floors"?"floors":"today_live") && opened.date===(key==="steps"?shiftIsoDate(today,-1):today),key+" hareket günü");
        q("#measure-detail form button").click();
        check(!q("dialog[open]"),"Tümü geri");
      }
      toggleHomeBarsAccordion(false);
      const earlier = shiftIsoDate(today,-18);
      VitalArcCardio.setData([],[{id:"old",recorded_at:earlier+"T20:00:00+03:00",classification:"sinus_rhythm",avg_hr:61,source:"manual"}]);
      VitalArcHealthDetail.open("ecg");
      check(q("#lab-ecg-history").textContent.includes("61 bpm"),"Eski EKG kaydı listede");
      q("#lab-ecg-history [data-ecg-open]").click();
      check(q("#ecg-sheet.open .ecg-result") && !cardio.open,"Eski EKG izine geçiş");
      events.backButton();
      events.backButton();
      check(!q("dialog[open]") && !q("#ecg-sheet.open"),"Eski EKG izinden dönüş");
      state.biometrics.forEach(r=>{delete r.spo2_avg;delete r.spo2_min;});
      VitalArcHealthDetail.open("resp_spo2",today);
      check(q("#measure-value").textContent.includes("nefes/dk") && q("#measure-title").textContent==="Uykuda Solunum","Yalnız solunum");
      sheet.close();
    } finally {
      window.Capacitor=cap;
      VitalArcCardio.clearSession();
      VitalArcPlan.resetSession();
      state.biometrics=previous;
      state.settings.home_layout=layout;
      renderDashboard();
    }
  });
  // v556 — Arka plan çizimi başlıktaki değerle birlikte değişir. Ölçümsüz günde yeri boş kalır, grafik yerinden oynamaz.
  await page.evaluate(()=>{
    const q = s=>document.querySelector(s), check = (ok,msg)=>{ if (!ok) throw Error(msg); };
    const previous = state.biometrics, settings = state.settings, today = getIstanbulTodayIso(), goals = getUserGoals();
    const sheet = q("#measure-detail"), scene = q("#measure-scene");
    // Ana çizgi: ilk yüksek tepenin yeri, yükseklik farkı ve ortalaması (y aşağı doğru büyür).
    const shape = (el = scene)=>{
      const y = [...el.querySelectorAll("path:not(.mp-dot)")].at(-1).getAttribute("d").slice(1).split("L").map(p=>Number(p.split(" ")[1]));
      const top = Math.min(...y), low = Math.max(...y);
      return {first:y.findIndex((v,i)=>v<(top+low)/2 && v<=y[i+1]),range:low-top,mean:y.reduce((a,b)=>a+b)/y.length};
    };
    const dots = ()=>[...scene.querySelectorAll(".mp-dot")].map(p=>Number(p.getAttribute("d").slice(1).split(" ")[0]));
    const pick = i=>{ const s = q("#measure-chart input"); s.value = i; s.dispatchEvent(new Event("input")); };
    const top = ()=>q("#measure-chart").getBoundingClientRect().top;
    try {
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      // Dün düşük, önceki gün yüksek, ondan önceki gün ölçümsüz. Değerler birbirine yakındır, eski günler kişinin aralığını verir.
      state.biometrics = Array.from({length:35},(_,i)=>{
        const step = i===1 ? -1 : i===2 ? 1 : 0, log_date = shiftIsoDate(today,-i);
        return i===3 ? {log_date,raw_payload:{}} : {log_date,
          sleep_seconds:goals.sleepH*3600+step*2400,deep_sleep_seconds:4800+step*600,rem_sleep_seconds:5400,light_sleep_seconds:14400,
          rhr:i<4 ? 58+step : 56+i%4,min_hr:50,max_hr:130+step*15,hrv_nightly_avg:60+step*3,stress_avg:35+step*8,body_battery_max:90,
          spo2_avg:96+step,sleep_respiration_avg:i<4 ? 14.5+step*.4 : 14+(i%3)/2,steps:Math.round(goals.stepsBase*(.5+step*.2)),vo2_max:44,
          raw_payload:{telemetry_extra:{bb_current:55+step*10,floors:{ascended:5+step*2,goal:10}}}};
      });
      for (const [key,part,sign] of [["hr","first",-1],["hr_live","first",-1],["resp","first",-1],["hrv","range",1],["stress","range",1],["bb","mean",-1],["resp_spo2","mean",-1],["sleep"],["today_live"],["floors"]]) {
        openMeasureDetail(key);
        q('#measure-period [data-period="7"]').click();
        const at = top();
        pick(5);
        const low = part ? shape()[part] : dots();
        pick(4);
        const high = part ? shape()[part] : dots();
        if (part) check(sign*(high-low)>0,key+" çizimi "+low+" / "+high);
        else if (key==="sleep") {
          check(low.at(-1)<low[0] && high.at(-1)>high[0]+4,"Ay kısa gecede çentiğin gerisinde, uzun gecede ilerisinde "+[low,high]);
          pick(6);
          check(dots().length===2,"Ay tam hedefteyken çentik çizilmez "+dots());
        }
        else check(Math.abs(low[0]-384*.3)<1 && Math.abs(high[0]-384*.7)<1,key+" yolu hedefin payı kadar "+[low,high]);
        check(!scene.innerHTML.includes("NaN") && top()===at && scene.offsetHeight,key+" çizim yeri");
        pick(3);
        check(!scene.innerHTML && top()===at,key+" ölçümsüz gün");
        q('[data-measure-row="pair"]').click();
        check(scene.hidden===!q("#measure-pair").hidden,key+" karşılaştırmada çizim");
        sheet.close();
      }
      check(getComputedStyle(sheet).backgroundImage.includes("radial-gradient") && getComputedStyle(sheet).backgroundImage===getComputedStyle(q("#measure-detail .measure-head")).backgroundImage,"Işıma başlıkta kesilmez");
      // Yan ölçümü ya da evresi olmayan gün de çizilir.
      Object.assign(state.biometrics[0],{deep_sleep_seconds:null,rem_sleep_seconds:null,light_sleep_seconds:null,spo2_avg:null});
      Object.assign(state.biometrics[2],{sleep_respiration_avg:null});
      for (const [key,back] of [["sleep",0],["resp",0],["resp_spo2",2]]) {
        openMeasureDetail(key,shiftIsoDate(today,-back));
        check(scene.querySelector("path") && !/NaN|undefined/.test(scene.innerHTML) && (key!=="sleep" || !scene.querySelector('[fill^="var"]')),key+" eksik yan ölçüm");
        sheet.close();
      }
      // Günlük grafiği olmayan ölçümler kendi ölçeğindeki yeri gösterir; önceki ölçümün çizimi kalmaz.
      const level = name=>q(`#lab-${name}-read .mp-scene`), source = q("#measure-source"), rows = state.biometrics;
      // Kayıt gelmeden açılış ve çıkış ekranları boşaltır; kayıt gelince üç ekran da eksiksiz çizilir.
      state.biometrics = [];
      renderDashboard();
      state.biometrics = rows.map((r,i)=>({...r,endurance_score:i ? 6000 : 6100}));
      openMeasureDetail("endurance");
      check(level("endurance").offsetHeight && q("#labEnduranceChart").offsetHeight,"Boşaltılan ekran yeniden çizilir");
      state.biometrics = rows;
      openMeasureDetail("vo2");
      check(Math.abs(shape(level("vo2")).mean-(140-122*19/37))<3 && level("vo2").offsetHeight && !scene.offsetHeight,"VO₂ düzeyi "+shape(level("vo2")).mean);
      openMeasureDetail("trend");
      check(!scene.offsetHeight && !source.offsetHeight,"Trend ekranında çizim ve kaynak yok");
      openMeasureDetail("endurance");
      check(q("#lab-endurance-read").innerText==="Ölçüm bulunamadı." && !source.offsetHeight && !q("#labEnduranceChart").offsetHeight && !q("#lab-endurance-scale").offsetHeight,"Kayıtsız dayanıklılık");
      state.biometrics[0].fitness_age = 35;
      state.settings = {...settings,birth_year:null};
      openMeasureDetail("fitness_age");
      check(!level("fitage") && q("#lab-fitage-read .mp-value").textContent==="35 yaş","Doğum yılı yokken Sağlık Yaşı");
      state.settings = {...settings,birth_year:new Date().getFullYear()-40};
      openMeasureDetail("fitness_age");
      check(Math.abs(shape(level("fitage")).mean-(140-122*.75))<3,"Sağlık Yaşı gerçek yaştan genç");
      openMeasureDetail("hrv");
      check(["period","read","scene","chart","rows"].every(id=>q("#measure-"+id).offsetHeight) && q("#measure-rows [data-measure-row]") && source.offsetHeight,"Sağlık Yaşı'ndan sonra HRV eksiksiz");
      VitalArcPlan.initForUser({plan_tier:"free"},{userId:"free"});
      openMeasureDetail("vo2");
      check(q("#measure-content .plan-lock-overlay").offsetHeight && !q("#lab-vo2-read").offsetHeight && !scene.offsetHeight && !source.offsetHeight,"Kilitli ekranda değer, çizim ve kaynak yok");
      sheet.close();
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      // Hedefini 0 bildiren cihazda varsayılan 10 kat kullanılır.
      state.biometrics = [{log_date:today,raw_payload:{telemetry_extra:{floors:{ascended:0,goal:0}}}}];
      openMeasureDetail("floors");
      check(q("#measure-status").textContent==="Hedef %0 · 10 kat kaldı" && !scene.innerHTML.includes("NaN"),"Sıfır kat hedefi "+q("#measure-status").textContent);
      sheet.close();
      // 90 günden eski güne tarihe dokunarak gidilir. Aralık o güne kayar; boş ya da ileri tarih yok sayılır.
      state.biometrics = Array.from({length:240},(_,i)=>({log_date:shiftIsoDate(today,-i),sleep_seconds:25200+i*60,raw_payload:{}}));
      openMeasureDetail("sleep");
      const calendar = q("#measure-pick"), far = shiftIsoDate(today,-200);
      const choose = date=>{ calendar.value = date; calendar.dispatchEvent(new Event("change",{bubbles:true})); };
      check(calendar.offsetWidth>=44 && calendar.offsetHeight>=44 && [calendar.min,calendar.max,calendar.value].join()===[shiftIsoDate(today,-239),today,today].join(),"Takvim sınırları");
      choose(far);
      check(calendar.value===far && q("#measure-value").textContent==="10 sa 20 dk","Takvimden seçilen gün "+q("#measure-value").textContent);
      q('#measure-period [data-period="90"]').click();
      check(q("#measure-chart input").value==="89" && q("#measure-value").textContent==="10 sa 20 dk","Seçilen günün 90 günü");
      choose("");
      choose(shiftIsoDate(today,3));
      check(sheet.dataset.date===far,"Geçersiz gün yok sayılır");
      choose(today);
      check(q("#measure-chart input").value==="89" && q("#measure-value").textContent==="7 sa","Bugüne dönüş");
      sheet.close();
    } finally {
      state.biometrics = previous;
      state.settings = settings;
      VitalArcPlan.resetSession();
    }
  });
  // v567 — Ölçümün altı: ortalamadan fark, bugün ne yapmalı, ne etkiliyor ve kaynak. Yatış saati her zamanki kalkıştan geriye sayılır.
  await page.evaluate(()=>{
    const q = s=>document.querySelector(s), check = (ok,msg)=>{ if (!ok) throw Error("v567 "+msg); };
    const {biometrics,settings,activities} = state, today = getIstanbulTodayIso(), yesterday = shiftIsoDate(today,-1), sheet = q("#measure-detail");
    const text = id=>{ const el = q("#measure-"+id); return el.offsetHeight ? el.innerText.replace(/\s+/g," ").trim() : ""; };
    const screen = (key,date)=>{ if (sheet.open) sheet.close(); openMeasureDetail(key,date); };
    const nights = (n,set=()=>({}))=>Array.from({length:n},(_,i)=>{
      const log_date = shiftIsoDate(today,-i), {hours=8,wake="07:00",awake=20,...rest} = set(i), end = wake && Date.parse(log_date+"T"+wake+":00+03:00");
      return {log_date,sleep_seconds:hours*3600,awake_seconds:awake==null ? null : awake*60,...rest,raw_payload:{telemetry_extra:{
        bb_current:55,bb_series:i ? undefined : [{time:"08:00",bb:80},{time:"16:00",bb:55}],floors:{ascended:4,goal:10},sleep_insights:end ? {sleep_start_gmt:end-hours*3600000-(awake || 0)*60000,sleep_end_gmt:end} : {}}}};
    });
    const bed = set=>{ const plan = sleepPlan(nights(7,set)); return [plan.bedtime,plan.wake,plan.nightMin].join(); };
    try {
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      state.settings = {...settings,goals:{sleep_target_hours:8}};
      for (const [name,set,want] of [
        ["borçsuz hafta",()=>({}),"22:40,07:00,480"],
        ["tek geç kalkış saati kaydırmaz",i=>i===2 ? {wake:"11:30"} : {},"22:40,07:00,480"],
        ["gecelik eksik eklenir",()=>({hours:7.5}),"22:10,07:00,510"],
        ["eksik en çok 45 dk",()=>({hours:6}),"21:55,07:00,525"],
        ["uyanıklık bilinmiyor",()=>({awake:null}),"23:00,07:00,480"],
        ["5 dakikaya aşağı yuvarlanır",()=>({wake:"07:03",awake:12}),"22:50,07:00,480"],
        ["gece çalışan",()=>({wake:"13:00"}),"04:40,13:00,480"],
        ["üçten az kalkış saatinde öneri yok",i=>({wake:i<2 && "07:00"}),",,480"]
      ]) check(bed(set)===want,name+" "+bed(set));

      // Her üçüncü gece kısa ve geç; o sabahın HRV'si düşük, nabzı yüksek.
      state.activities = [];
      state.biometrics = nights(60,i=>({hours:i%3 ? 8 : 6,rhr:i%3 ? 55 : 60,min_hr:50,max_hr:120,hrv_nightly_avg:i%3 ? 56 : 44,stress_avg:30,
        deep_sleep_seconds:i%3 ? 5760 : 3024,body_battery_max:80,spo2_avg:96,sleep_respiration_avg:14,steps:4000,vo2_max:44}));
      screen("sleep");
      check(text("say")==="Her zamankinden 2 sa kısa uyudun.","uyku cümlesi "+text("say"));
      // v587 — Aşırı uzun iki gece "her zamanki" değeri kaydırmaz; ölçüm ekranı, rapor ve hazırlık halkası aynı farkı söyler.
      const odd = [20000,22011,40000,41000,26999,23000,24500,25500,23900], usual = state.biometrics;
      state.biometrics = odd.map((sleep_seconds,i)=>({...usual[i],sleep_seconds,rhr:i ? 50+i%2 : 55,hrv_nightly_avg:i ? 60+i : 50,readiness_score:70}));
      const told = ()=>["sleep_seconds","rhr","hrv_nightly_avg"].map(VitalArcSport.note);
      check(told()[0]==="Uyku her zamankinden 1 sa 32 dk kısa, hedefinin altında." && told()[1]==="Dinlenik nabız her zamankinden 4 bpm yüksek.","rapor farkı "+told());
      for (const [key,i,side] of [["sleep",0],["hr",1,"Her zamanki 51 bpm"],["hrv",2,"Her zamanki 65 ms"]]) {
        screen(key);
        if (sheet.dataset.period!=="day") {
          check(text("say").startsWith("7 günlük ortalamandan "),"dönem cümlesi ortalamayı adlandırır "+text("say"));
          q('#measure-period [data-period="day"]').click();
        }
        const same = text("say").replace(/ uyudun\.$|\.$/,"").toLocaleLowerCase("tr-TR");
        check(same.length>12 && told()[i].toLocaleLowerCase("tr-TR").includes(same) && (!side || text("side")===side),key+" raporla aynı "+text("say")+" / "+told()[i]+" / "+text("side"));
      }
      VitalArcUfuk.render(state.biometrics[0],state.biometrics);
      check(q("#fresh-week").getAttribute("aria-label").includes(told()[0]),"halka aynı farkı okur "+q("#fresh-week").getAttribute("aria-label"));
      state.biometrics = usual;
      screen("sleep");
      check(text("today")==="Bu gece En geç yatış 21:55 Son 7 gecede 6 sa uyku borcun birikti. Genelde 07:00 gibi kalkıyorsun, böylece 8 sa 45 dk uyursun.","bu gece "+text("today"));
      check(!q("#lab-sleep-debt-box").textContent.includes("uyku borcu"),"uyku borcu iki kez yazmaz");
      screen("sleep",yesterday);
      check(!text("today") && q("#lab-sleep-debt-box").textContent.includes("Haftalık uyku borcu"),"geçmiş gecede yatış önerisi yok, borç satırı var");

      // Kayıtsız günler haftalar öncesinin geceleriyle doldurulmaz; kart ve borç satırı aynı geceleri sayar.
      const full = state.biometrics;
      state.biometrics = full.filter((r,i)=>i<3 || i>=20);
      screen("sleep");
      check(text("today").includes("Son 3 gecede 2 sa uyku borcun birikti.") && !q("#lab-sleep-debt-box").textContent.includes("uyku borcu"),"kayıtsız günler "+text("today"));
      check(sleepPlan([])===null,"kayıtsız hesap");
      state.biometrics = full;

      const plan = VitalArcTodaySteps.goal();
      for (const key of ["hrv","hr","bb"]) {
        screen(key);
        check(plan.title && text("today").startsWith("Bugün "+plan.title),key+" önerisi Bugünün planı ile aynı "+text("today"));
        screen(key,yesterday);
        check(!text("today"),key+" geçmiş günde öneri yok");
      }
      for (const key of ["sleep","hrv","hr","hr_live","bb","stress","resp_spo2","resp","today_live","floors"]) {
        screen(key);
        const pair = sheet.querySelectorAll('[data-measure-row="pair"]');
        check(pair.length===1 && pair[0].offsetWidth && pair[0].closest(".mp-head") && text("source").startsWith("Kaynak: "),key+" karşılaştırma ve kaynak");
        check(Boolean(q("#measure-more").offsetHeight)===!["hr_live","floors"].includes(key),key+" diğer seçenekler");
        check(Boolean(text("rows"))===["sleep","hrv","hr"].includes(key),key+" ne etkiliyor satırı");
        if (["hr_live","stress","resp_spo2","resp","floors"].includes(key)) check(!text("today"),key+" kuralı olmayan ölçümde öneri yok");
        check(!sheet.innerHTML.includes("NaN") && sheet.scrollWidth<=sheet.clientWidth,key+" yerleşimi");
      }
      screen("bb",yesterday);
      check(!text("chart") && !q('#measure-content [data-measure-row="pair"]'),"grafiksiz günde boşta karşılaştırma düğmesi yok");
      q('#measure-period [data-period="7"]').click();
      check(q('#measure-chart [data-measure-row="pair"]').offsetWidth,"7 günde karşılaştırma döner");
      screen("hrv");
      screen("vo2");
      check(!text("today") && !text("rows") && !q("#measure-more").offsetHeight && text("source").startsWith("Kaynak: "),"HRV önerisi VO₂ ekranına taşınmaz");

      screen("sleep");
      q('[data-measure-row="pair"]').click();
      check(text("pair") && q("#measure-pair [data-measure-row]").textContent==="Kapat","karşılaştırma ikinci kartın başlığından kapanır");
      q('[data-measure-row="pair"]').click();
      check(!text("pair") && q("#measure-chart [data-measure-row]").textContent==="Karşılaştır ›","karşılaştırma kapanınca düğme grafiğe döner");
      q("#measure-more summary").click();
      check(q("#measure-more").open,"diğer seçenekler açılır");
      q("#measure-value").click();
      check(!q("#measure-more").open,"dışına dokununca kapanır");

      const why = key=>{
        screen(key);
        q('[data-measure-row="why"]').click();
        const shown = q("#fh-detail").innerText.replace(/\s+/g," ");
        q("#fh-detail").close();
        return shown;
      };
      let shown = why("hrv");
      check(shown.includes("HRV’mi ne etkiliyor?") && shown.includes("44 ms") && shown.includes("56 ms") && shown.includes("Antrenmanın etkisini görmek için kayıtların henüz yetmiyor."),"HRV'yi etkileyenler "+shown);
      check(!/yatmayı dene|hafif tempo|erken yat/.test(shown),"pencere ikinci bir öneri yazmaz "+shown);
      check(why("hr").includes("60 bpm") && why("sleep").includes("derin uyku oranın ortalama 6 puan daha düşük"),"nabzı ve uykuyu etkileyenler "+why("sleep"));
      // Antrenman ertesi HRV daha iyi: kayıt yeter, olumsuz etki yok.
      state.activities = Array.from({length:12},(_,i)=>({activity_type:"walking",duration_seconds:1800,start_time_local:shiftIsoDate(today,-3*i-2)+"T18:00:00"}));
      shown = why("hrv");
      check(shown.includes("Antrenmanın olumsuz bir etkisi görünmüyor."),"olumsuz etkisi olmayan antrenman "+shown);

      VitalArcPlan.initForUser({plan_tier:"free"},{userId:"free"});
      screen("hrv");
      check(!text("rows") && text("today"),"Temel üyede etki satırı yok, günün önerisi var");
      screen("sleep");
      check(text("rows").startsWith("Uykumu ne etkiliyor? Adım ve uyku ritmin") && text("today").startsWith("Bu gece"),"Temel üyede uyku satırları "+text("rows"));
      check(!why("sleep").includes("yattığın gecelerde"),"Temel üyede yatış saatinin etkisi yazmaz");
    } finally {
      if (sheet.open) sheet.close();
      Object.assign(state,{biometrics,settings,activities});
      VitalArcPlan.resetSession();
    }
  });
  // Öneriler gece değişir (v576), sonraki iki bölüm sabit saatle sınanır. setHour() gerçek saate döner.
  await page.evaluate(()=>{
    const RealDate = Date, day = getIstanbulTodayIso();
    window.setHour = t=>{
      const ms = t && RealDate.parse(day+"T"+t+":00+03:00");
      window.Date = t ? class extends RealDate { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } } : RealDate;
    };
  });
  // v570 — Öneriler tek ağızdan: Bugün'deki satır, ölçüm ekranı, Bulgu kartı ve Sağlık özeti günün planıyla ve tek yatış saatiyle konuşur.
  await page.evaluate(()=>{
    const q = s=>document.querySelector(s), check = (ok,msg)=>{ if (!ok) throw Error("v570 "+msg); };
    const {biometrics,settings,activities} = state, data = getTodayStepsData, logs = VitalArcCardio.getBpLogs, today = getIstanbulTodayIso(), sheet = q("#measure-detail");
    const text = el=>el.innerText.replace(/\s+/g," ").trim(), line = ()=>q("#home-vitals-opp").hidden ? "" : text(q("#home-vitals-opp"));
    const card = (key,date)=>{ if (sheet.open) sheet.close(); openMeasureDetail(key,date); return q("#measure-today").offsetHeight ? text(q("#measure-today")) : ""; };
    // Bugün dışında her üçüncü gece kısa ve geç; o sabahın HRV'si düşük, nabzı ve tansiyonu yüksek, önceki gün az adım ve antrenman var.
    const show = ({row={},plan={},wake="07:00",wakes=60,rings=["bb","stress"]}={})=>{
      state.settings.home_layout = {...settings.home_layout,ufuk_rings:rings,ufuk_vitals:["bb","stress","resp_spo2","sleep","hr","hrv"]};
      state.biometrics = Array.from({length:60},(_,i)=>{
        const log_date = shiftIsoDate(today,-i), short = i%3===0 && !row.good, hours = short ? 5 : 8, end = i<wakes && Date.parse(log_date+"T"+(i<7 ? wake : "07:00")+":00+03:00");
        const r = {log_date,sleep_seconds:hours*3600,deep_sleep_seconds:short ? 2000 : 6000,awake_seconds:1200,sleep_score:short ? 70 : 85,rhr:short ? 64 : 57,hrv_nightly_avg:short ? 43 : 61,
          stress_avg:20,spo2_avg:95,steps:i%3===1 ? 3000 : 12000,...i ? {} : row};
        return {...r,raw_payload:{telemetry_extra:{bb_current:i || row.bb==null ? 70 : row.bb,sleep_insights:end ? {sleep_start_gmt:end-hours*3600000-1200000,sleep_end_gmt:end} : {}}}};
      });
      window.getTodayStepsData = ()=>({...data(),readiness:82,radar:null,steps:0,...plan});
      localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));
      renderDashboard();
    };
    const good = {good:1,sleep_score:85,rhr:57,hrv_nightly_avg:61}, light = {readiness:60}, rest = {radar:{score:60,level:"Dikkat"}};
    const findings = ()=>{ const {buildCtx,relTemplates,devFindings} = VitalArcFinding._test, ctx = buildCtx(state); return [...relTemplates(ctx).out,...devFindings(ctx)]; };
    const hours = s=>s.match(/\d\d:\d\d/g) || [];
    setHour("17:00");
    try {
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      state.settings = {...settings,base_hrv_min:50,base_hrv_max:70,goals:{sleep_target_hours:8}};
      state.activities = Array.from({length:19},(_,i)=>({activity_type:"running",duration_seconds:2400,start_time_local:shiftIsoDate(today,-3*i-1)+"T18:00:00"}));
      VitalArcCardio.getBpLogs = ()=>Array.from({length:30},(_,i)=>({measured_at:shiftIsoDate(today,-i)+"T10:00:00+03:00",systolic:i%3 ? 116 : 128,diastolic:76}));

      // Sınırın iki yanı: zayıf değerde satır ve kart aynı öneriyi yazar, "Orta" ya da "İyi" değerde satır çıkmaz.
      for (const [key,low,okay,tip,screen] of [
        ["bb",{bb:29},{bb:30},"Enerjin düşük; önce kısa bir mola ver.","Bugün Önce kısa bir mola ver Enerjin düşük."],
        ["stress",{stress_avg:51},{stress_avg:50},"Stresin yüksek; 2 dakikalık sakin nefes dene.","Bugün 2 dakikalık sakin nefes dene Stresin yüksek."],
        ["resp_spo2",{spo2_avg:91},{spo2_avg:92},"Gece oksijeni düşük göründü; saatin bileğe tam oturduğundan emin ol.","Bu gece Saatin bileğe tam oturduğundan emin ol Gece oksijeni düşük göründü."]
      ]) {
        const rings = ["sleep","hrv"]; // halkadaki ölçüm satıra girmez
        show({row:{...good,...low},rings});
        check(line().startsWith("Bugünün fırsatı") && line().endsWith(tip) && card(key)===screen,key+" zayıf "+line()+" | "+card(key));
        check(!card(key,shiftIsoDate(today,-1)),key+" geçmiş günde öneri yok");
        show({row:{...good,...okay},rings});
        const plan = VitalArcTodaySteps.goal();
        check(!line() && (key==="bb" ? card(key).startsWith("Bugün "+plan.title) : !card(key)),key+" sınırda "+line()+" | "+card(key));
      }
      // Dünün düşük enerjisi bugünün önerisi olmaz.
      show({row:{...good,bb:29},rings:["sleep","hrv"]});
      state.biometrics.forEach((r,i)=>{ r.log_date = shiftIsoDate(today,-i-1); });
      renderDashboard();
      check(!line().includes("Enerjin düşük") && !card("bb"),"dünkü enerji "+line());
      // Dinlenme gününde Bugün satırı da Adım ekranı da yürüyüş önermez. Gece (v576) antrenman yapılmış olsa da önerilmez.
      for (const [t,plan,want] of [["17:00",{},true],["17:00",rest,false],["23:00",{},false],["23:00",{activityMinToday:60,activityToday:true},false]]) {
        setHour(t);
        show({row:{...good,steps:900},plan});
        check(line().includes("kısa bir yürüyüş")===want && card("today_live").startsWith("Bugün Dinlen")===(plan===rest),t+" az adım "+line()+" | "+card("today_live"));
      }
      show({row:{...good}});
      for (const key of ["hrv","hr","bb"]) check(card(key)==="Bugün Dinlen Yeni hedefin sabah hazır olur",key+" gece "+card(key));
      setHour("17:00");
      // Nabız ve HRV satırı planla aynı yönde: hafif günde ve dinlenme gününde yüklenme önermez.
      for (const row of [{rhr:72},{hrv_nightly_avg:28}]) for (const [plan,want] of [[{},/zorlanırsan tempoyu düşür/],[light,/hafif/],[rest,/hafif/]]) {
        show({row:{...good,...row},plan});
        check(want.test(line()),JSON.stringify([row,plan])+" "+line());
        setHour("23:00"); // v577 — gece antrenmandan söz etmez
        show({row:{...good,...row},plan});
        check(!line(),"gece "+JSON.stringify([row,plan])+" "+line());
        setHour("17:00");
      }

      // v579 — 22:00'den önce çizilen ekran, uygulama gece öne gelince yenilenir. Gece durumu değişmediyse yeniden çizilmez.
      const wakeApp = ()=>document.dispatchEvent(new Event("visibilitychange")), note = ()=>q("#immunity-action-note").textContent;
      setHour("21:00");
      show({row:{...good,rhr:72}});
      const evening = [line(),note()], tile = q("#home-vitals-strip .vital-tile");
      wakeApp();
      check(line() && tile.isConnected,"akşam öne gelince çizim aynı kalır "+line());
      setHour("23:00");
      wakeApp();
      check(!line() && note()!==evening[1] && !/antrenman/i.test(note()),"gece öne gelince yazılar yenilenir "+line()+" | "+note());
      setHour("17:00");
      wakeApp();
      check(line()===evening[0] && note()===evening[1],"gündüz öne gelince geri gelir "+line()+" | "+note());

      // Yatış saati her yerde aynı: Bugün satırı, Uyku ekranı ve bulgular.
      show({row:{sleep_score:50}});
      const {bedtime} = sleepPlan(state.biometrics), ids = findings().map(f=>f.id);
      check(line().endsWith(`Bu gece en geç yatış ${bedtime}.`) && card("sleep").startsWith("Bu gece En geç yatış "+bedtime),"yatış "+line()+" | "+card("sleep"));
      for (const id of ["sleep_rhr","sleep_hrv","bed_hrv","bed_deep","train_hrv","train_rhr","steps_deep","steps_sleep","bp_sleep","dev_hrv_low","dev_rhr_low","dev_sleep_low"]) check(ids.includes(id),"örnekte bulgu yok "+id+" "+ids);
      // Kritik sağlık uyarısı olan günde öneriler uyarının yanındadır, plan dinlenmeye döner (v571). "Dikkat" uyarısı planı değiştirmez.
      const flag = severity=>({row:{red_flags:[{metric:"RHR",severity,value:64,threshold:63}]}}), load = /hafif|yükü azalt/, push = /zorlanırsan|planladığın|hedefle/;
      show();
      const title = VitalArcTodaySteps.goal().title;
      for (const [name,day,never] of [["yoğun gün",{},load],["hafif gün",{plan:light},push],["dinlenme",{plan:rest},push],["uyarı",flag("WARN"),load],["kritik uyarı",flag("CRITICAL"),push]]) {
        show(day);
        if (day.row) check(VitalArcTodaySteps.goal().title===(never===push ? "Dinlen" : title) && (never===push ? /hafif/ : /zorlanırsan/).test(line()),name+" plan ve satır "+line());
        const list = findings();
        for (const f of list) check(!never.test(f.action) && hours(f.action).every(h=>h===bedtime),name+" "+f.id+" "+f.action);
        for (const id of ["sleep_hrv","bed_hrv","bed_deep","bp_sleep","dev_sleep_low"]) check(hours(list.find(f=>f.id===id).action)[0]===bedtime,name+" yatış saati "+id);
        check(list.some(f=>q("#home-finding-card .va-df-action").textContent==="Bugün: "+f.action),name+" kart "+q("#home-finding-card").textContent);
        show({...day,row:{...good,hrv_nightly_avg:95,...day.row}});
        const high = findings().find(f=>f.id==="dev_hrv_high");
        check(high && !never.test(high.action) && high.action.includes("planladığın")===(never===load),name+" yüksek HRV "+high?.action);
      }
      // Kalkış saati bilinmiyorsa saat yazılmaz; bulgu kendi verisindeki saati verir. Planın saati ondan geçse saat vermez.
      show({row:{sleep_score:50},wakes:0});
      check(line().endsWith("Bu gece 30 dk erken yatmayı dene.") && !card("sleep") && findings().every(f=>!hours(f.action).length),"saatsiz "+line());
      show();
      state.biometrics.slice(0,5).forEach(r=>{ r.raw_payload.telemetry_extra.sleep_insights.sleep_end_gmt = null; });
      check(sleepPlan(state.biometrics).bedtime===null && findings().filter(f=>f.id.startsWith("bed_")).every(f=>/22:40 civarında/.test(f.action)),"kendi saati "+findings().find(f=>f.id==="bed_hrv")?.action);
      show({wake:"11:00"});
      const late = findings().filter(f=>f.id.startsWith("bed_"));
      check(late.length===2 && late.every(f=>f.action==="Bu gece biraz daha erken yatmayı dene."),"geç plan "+sleepPlan(state.biometrics).bedtime+" "+late.map(f=>f.action));

      // Sağlık özetindeki düşük uyku puanı satırı da plana uyar.
      for (const [plan,want] of [[{},"Antrenmanda zorlanırsan tempoyu düşür."],[light,"Bugün yoğun antrenman yerine toparlanmaya öncelik ver."]]) {
        show({row:{sleep_score:50},plan});
        check(VitalArcHealthHub.buildModel().attention.some(a=>a.title==="Uyku skoru düşük (50)" && a.sub===want),"sağlık özeti "+want);
      }
    } finally {
      if (sheet.open) sheet.close();
      setHour();
      window.getTodayStepsData = data;
      VitalArcCardio.getBpLogs = logs;
      localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));
      Object.assign(state,{biometrics,settings,activities});
      VitalArcPlan.resetSession();
      renderDashboard();
    }
  });
  // v571 — Bugün'de "Kritik ikaz" varken plan "Dinlen" yazar, uyarı kalkınca günün hedefi geri gelir. Radar kartı plana ters öneri yazmaz.
  await page.evaluate(async ()=>{
    const q = s=>document.querySelector(s), check = (ok,msg)=>{ if (!ok) throw Error("v571 "+msg); };
    const {biometrics,settings,activities} = state, today = getIstanbulTodayIso(), sheet = q("#measure-detail"), drawer = q("#alerts-drawer");
    const at = h=>new Date(Date.now()-h*3600000).toISOString(), bp = (systolic,diastolic,h=1)=>({id:"b"+h,measured_at:at(h),systolic,diastolic});
    const ecg = (classification,h=1)=>({id:"e"+h,recorded_at:at(h),classification}), flag = (metric,severity)=>[{metric,severity,value:60,threshold:59,message:"Örnek"}];
    const text = el=>el.innerText.replace(/\s+/g," ").trim();
    const note = ()=>q("#immunity-action-note").textContent;
    // from: son günlük kaç gün önceye ait (1 = bugünün verisi henüz gelmedi)
    const show = ({flags=[],old=[],bps=[],ecgs=[],from=0,row={}}={})=>{
      state.biometrics = Array.from({length:14},(_,i)=>({log_date:shiftIsoDate(today,-i-from),sleep_seconds:28800,sleep_score:85,rhr:57,hrv_nightly_avg:60,stress_avg:20,spo2_avg:96,readiness_score:82,...(i ? {} : row),red_flags:i ? i===1 ? old : [] : flags}));
      VitalArcCardio.setData(bps,ecgs);
      renderDashboard();
      return VitalArcTodaySteps.goal();
    };
    setHour("17:00");
    try {
      state.activities = [];
      localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));
      const plan = show().title;
      check(plan!=="Dinlen" && q("#fresh-alert").hidden,"uyarısız gün "+plan);
      for (const [name,day,critical] of [
        ["nabız",{flags:flag("RHR","CRITICAL")},true],["HRV",{flags:flag("HRV","CRITICAL")},true],["oksijen",{flags:flag("SPO2","CRITICAL")},true],
        ["büyük tansiyon",{bps:[bp(160,85)]},true],["küçük tansiyon",{bps:[bp(150,100)]},true],["AFib",{ecgs:[ecg("afib")]},true],
        ["nabızda dikkat",{flags:flag("RHR","WARN")},false],["tansiyonda dikkat",{bps:[bp(159,99)]},false],["dünkü uyarı",{old:flag("RHR","CRITICAL")},false],
        ["dünkü tansiyon",{bps:[bp(180,110,25)]},false],["dünkü EKG",{ecgs:[ecg("afib",25)]},false],["yeni ölçüm normal",{bps:[bp(116,76),bp(170,100,2)]},false],
        ["bugünün verisi gelmedi, dünkü uyarı",{from:1,flags:flag("RHR","CRITICAL")},true],["iki gün önceki uyarı",{from:2,flags:flag("RHR","CRITICAL")},false]
      ]) {
        const goal = show(day), banner = !q("#fresh-alert").hidden && q("#fresh-alert strong").textContent==="Kritik ikaz";
        check(banner===critical && goal.title===(critical ? "Dinlen" : plan) && (!critical || !goal.goal && goal.why==="Kritik sağlık uyarısı var"),name+" "+banner+" "+JSON.stringify(goal));
        check(note()===(critical ? "Kritik sağlık uyarısı var; bugün dinlen" : "Rutin antrenman ve normal tempoya uygun"),name+" radar kartı "+note());
      }
      const signs = {rhr:64,spo2_avg:93}; // radar "Hafif sinyal" (25–49)
      for (const [row,line] of [[{readiness_score:60},"Hastalık sinyali yok; bugün hafif tempoda kal"],[{readiness_score:40},"Hastalık sinyali yok; bugün dinlen"],
        [{...signs},"Kontrollü tempo, ekstra su ve kaliteli uyku önerilir"],[{...signs,readiness_score:40},"Bugün dinlen, ekstra su ve kaliteli uyku önerilir"]]) {
        localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));
        show({row});
        check(note()===line,"radar kartı plana uyar "+JSON.stringify(row)+" "+note()+" "+q("#immunity-compact-score").textContent);
      }
      // v577 — Gece antrenman ve tempo yazmaz; dinlenme günü ve kritik uyarı aynı kalır.
      for (const t of ["22:00","00:30"]) for (const [day,line] of [[{},"Hastalık sinyali yok"],[{row:{readiness_score:60}},"Hastalık sinyali yok"],[{row:{readiness_score:40}},"Hastalık sinyali yok; bugün dinlen"],
        [{row:signs},"Dinlen, ekstra su ve kaliteli uyku önerilir"],[{flags:flag("RHR","CRITICAL")},"Kritik sağlık uyarısı var; bugün dinlen"]]) {
        setHour(t);
        localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));
        show(day);
        check(note()===line,t+" radar kartı "+JSON.stringify(day)+" "+note());
      }
      setHour("17:00");
      localStorage.removeItem("va_plan:"+(state.auth.userId || "anon"));

      // Dinlen satırı uyarıyı açar ve açık bırakır; "Anladım" denince plan yine dinlenmede kalır.
      show({flags:flag("RHR","CRITICAL")});
      const row = q("#home-today-steps .ts-rest");
      check(text(row)==="Dinlen Kritik sağlık uyarısı var ›","satır "+text(row));
      drawer.classList.add("hidden");
      row.click();
      await new Promise(r=>setTimeout(r,30));
      check(!drawer.classList.contains("hidden") && drawer.innerText.includes("Bugün antrenmanı ertele"),"satır uyarıyı açar "+text(drawer).slice(0,120));
      drawer.querySelectorAll("[data-ack]").forEach(b=>b.click());
      renderDashboard();
      check(q("#fresh-alert").hidden && VitalArcTodaySteps.goal().title==="Dinlen","Anladım sonrası plan "+VitalArcTodaySteps.goal().title);
      drawer.classList.add("hidden");
      // Aynı hedef Antrenman'da ve ölçüm ekranında.
      openMeasureDetail("hr");
      check(text(q("#measure-today"))==="Bugün Dinlen Kritik sağlık uyarısı var","nabız ekranı "+text(q("#measure-today")));
      sheet.close();
      switchWorkoutSubTab("overview");
      check(/Bugün\s*Dinlen\s*Kritik sağlık uyarısı var/.test(q("#fs-workouts").textContent),"Antrenman "+q("#fs-workouts").textContent.slice(0,200));
    } finally {
      setHour();
      if (sheet.open) sheet.close();
      drawer.classList.add("hidden");
      Object.assign(state,{biometrics,settings,activities});
      VitalArcCardio.setData([],[]);
      renderDashboard();
    }
  });
  // v559 — APK'da alt sistem çubuğu, alt menüyü örten pencere açıkken sayfa zemininin rengindedir; her kapanışta alt menünün rengine döner.
  await page.evaluate(async ()=>{
    const bridge = window.VitalArcApp, calls = [], check = (ok,msg)=>{ if (!ok) throw Error(msg+" "+calls.at(-1)); };
    const settled = ()=>new Promise(done=>setTimeout(done));
    window.VitalArcApp = {setSystemBars:(...colors)=>calls.push(colors)};
    try {
      GarminThemeEngine.applyCurrentTheme();
      const [page,menu] = calls.at(-1);
      check(page!==menu,"Zemin ve alt menü ayrı renkte");
      for (const [open,id] of [[()=>openMeasureDetail("sleep"),"#measure-detail"],[()=>openMeasureDetail("bp"),"#cardio-detail"],
        [()=>VitalArcHealthDetail.open("body"),"#fh-detail"],...["#fs-dialog","#fr-list"].map(id=>[()=>document.querySelector(id).showModal(),id])]) {
        open();
        await settled();
        check(calls.at(-1)[1]===page,id+" açıkken alt çubuk");
        GarminThemeEngine.applyCurrentTheme();
        check(calls.at(-1)[1]===page,id+" açıkken tema yenilenince alt çubuk");
        document.querySelector(id).close();
        await settled();
        check(calls.at(-1)[1]===menu,id+" kapanınca alt çubuk");
      }
    } finally {
      window.VitalArcApp = bridge;
    }
  });
  // Saydamlık azaltılmışsa ışıma ve çizim kapanır.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-transparency",value:"reduce"}]});
  const plain = await page.evaluate(()=>{
    const previous = state.biometrics, sheet = document.querySelector("#measure-detail");
    state.biometrics = [{log_date:getIstanbulTodayIso(),stress_avg:30,raw_payload:{}}];
    openMeasureDetail("stress");
    const seen = [getComputedStyle(sheet).backgroundImage.includes("gradient"),document.querySelector("#measure-scene").offsetHeight];
    sheet.close();
    state.biometrics = previous;
    return seen;
  });
  await cdp.send("Emulation.setEmulatedMedia",{features:[]});
  await cdp.detach();
  if (plain.join()!=="false,0") throw Error("Azaltılmış saydamlık "+plain);
  // Pencere her genişlikte ortada, evre adları tek satırdadır. Alçak ekranda çizim kısalır.
  const size = page.viewportSize();
  for (const [width,height,strip] of [[320,568,80],[384,832,104],[832,384,54],[1280,800,104]]) {
    await page.setViewportSize({width,height});
    await page.evaluate(strip=>{
      const check = (ok,msg)=>{ if (!ok) throw Error(msg+" "+innerWidth); };
      const previous = state.biometrics, sheet = document.querySelector("#measure-detail"), scene = document.querySelector("#measure-scene");
      state.biometrics = [{log_date:getIstanbulTodayIso(),sleep_seconds:27000,deep_sleep_seconds:4500,rem_sleep_seconds:5400,light_sleep_seconds:17100,raw_payload:{}}];
      openMeasureDetail("sleep");
      const r = sheet.getBoundingClientRect(), stages = [...sheet.querySelectorAll("#measure-day .sl-legend div")];
      check(Math.abs(r.left-(innerWidth-r.right))<1 && sheet.scrollWidth<=sheet.clientWidth,"Pencere ortada");
      check(stages.length>2 && stages.every(el=>el.offsetHeight<24),"Evre adları tek satırda");
      check(Math.abs(scene.offsetHeight-21-strip)<=1,"Çizim yüksekliği "+scene.offsetHeight);
      state.biometrics.push({log_date:shiftIsoDate(getIstanbulTodayIso(),-1),sleep_seconds:45600,raw_payload:{}});
      sheet.querySelector('[data-period="7"]').click();
      const spans = [...sheet.querySelectorAll(".mp-stats b")];
      check(spans.some(b=>b.textContent==="12 sa 40 dk") && spans.every(b=>b.offsetHeight<27) && sheet.scrollWidth<=sheet.clientWidth,"Uzun süre tek satırda "+spans.map(b=>b.textContent+" "+b.offsetHeight));
      sheet.close();
      state.biometrics = previous;
    },strip);
  }
  await page.setViewportSize(size);
  await page.evaluate(async () => {
    const uid = state.auth.userId;
    const check = (ok,msg) => { if (!ok) throw Error(msg); };
    const firstLayout = state.settings.home_layout;
    state.settings.home_layout = {...firstLayout,ufuk_rings:["bb","stress"],ufuk_vitals:["hr","hrv","resp_spo2","sleep"]};
    renderDashboard();
    document.querySelector('[data-vital="sleep"]').click();
    const sheet = document.querySelector("#measure-detail");
    check(sheet.open && sheet.querySelector("#measure-title").textContent === "Uyku","v526 başlık yalnız ölçümün adı");
    sheet.querySelector('#measure-period [data-period="7"]').click();
    const slider = sheet.querySelector("#measure-chart input");
    check(slider.max === "6" && sheet.querySelectorAll("#measure-chart .mp-ticks span").length === 7,"Ölçüm haftası");
    slider.value = "3";
    slider.dispatchEvent(new Event("input"));
    check(sheet.querySelector("#measure-value").textContent === "—" && sheet.querySelector("#measure-status").textContent.includes("bulunamadı"),"Eksik gün");
    await GarminLabs.initForUser(state.auth,null);
    openLabModal();
    const draft = document.querySelector("#lab-draft-body");
    draft.querySelector(".lab-in-name").value = "Test";
    const input = draft.querySelector(".lab-in-value");
    input.value = "0";
    input.dispatchEvent(new Event("input",{bubbles:true}));
    check(document.querySelector(".lab-progress").textContent.includes("0 eksik"),"Sıfır sonuç");
    addLabDraftRow();
    check(draft.querySelectorAll(".scan-summary[aria-expanded=true]").length===1 && draft.rows[1].dataset.missing==="true","Yeni test");
    removeLabDraftRow(1);
    check(draft.querySelector(".lab-in-value").value==="0","Sonucu koru");
    closeLabModal();
    VitalArcCardio.init({sb,getAuth:()=>state.auth,escapeHtml});
    VitalArcHomeLayout.init({getSettings:()=>state.settings});
    const prevLayout = state.settings.home_layout;
    const from = sb.from;
    try {
      sb.from = () => ({update:() => ({eq:async () => ({error:null})})});
      sheet.querySelector("#measure-more summary").click();
      check(sheet.querySelector('[data-measure-row="pin"]').offsetWidth,"İlk sıraya taşı seçeneği");
      sheet.querySelector('[data-measure-row="pin"]').click();
      check(!sheet.open,"İlk sıraya taşıyınca Bugün'e dönüş");
      await new Promise(resolve => setTimeout(resolve,0));
      const order = state.settings.home_layout.ufuk_vitals;
      check(order[0] === "sleep" && new Set(order).size === order.length,"Ölçüm sırası");
      const q = s=>document.querySelector(s);
      const edit = () => {
        VitalArcHomeLayout.openEdit();
        q('[data-pane="metrics"]').click();
      };
      const pick = k=>q('.hle-fresh [data-hl-act="vital"][data-hl-key="'+k+'"]').click();
      const save = async () => {
        q('.hle-fresh [data-hle-act="done"]').click();
        await new Promise(resolve=>setTimeout(resolve,0));
      };
      edit();
      pick("sleep");
      check(q('.hle-fresh [data-hle-act="done"]').disabled,"En az dört");
      pick("sleep");
      pick("bp");
      await save();
      const bar = q("#hl-undo.show");
      check(bar?.textContent.includes("düzenin kaydedildi"),"Kayıt mesajı");
      const root = document.documentElement;
      const theme = root.dataset.theme;
      for (const [mode,bg,accent] of [
        ["classic","rgb(22, 38, 47)","rgb(124, 224, 198)"],
        ["weather_sunny","rgb(255, 255, 255)","rgb(15, 107, 99)"]
      ]) {
        root.dataset.theme = mode;
        const undo = bar.querySelector("button");
        check(getComputedStyle(bar).backgroundColor===bg && getComputedStyle(undo).color===accent,"Horizon kayıt renkleri " + mode);
        check(undo.offsetHeight>=44 && bar.scrollWidth<=bar.clientWidth,"Geri al yerleşimi");
      }
      if (theme == null) delete root.dataset.theme;
      else root.dataset.theme = theme;
      check(q('#home-vitals-strip[data-count="5"]'),"Beş favori");
      edit();
      pick("ecg");
      await save();
      check(q('#home-vitals-strip[data-count="6"]') && state.settings.home_layout.ufuk_vitals.length===6,"Altı favori");
      check(state.settings.home_layout.vitals===prevLayout.vitals,"Profesyonel ölçümleri koru");
      q('[data-vital="bp"]').click();
      check(q("#cardio-detail").open && q("#cardio-title").textContent==="Tansiyon","Tansiyon favorisi");
      q("#cardio-detail").close();
      q('[data-vital="sleep"]').click();
      check(sheet.open && sheet.dataset.view==="sleep","Uyku grafiği");
      q("#measure-detail button").click();
      check(!q("dialog[open]"),"Grafikten dönüş");
      q("[data-hl-undo]").click();
      await new Promise(resolve=>setTimeout(resolve,0));
      check(q('#home-vitals-strip[data-count="5"]'),"Favorileri geri al");
    } finally { sb.from = from; state.settings.home_layout = firstLayout; renderDashboard(); }
    const old = { from:sb.from, can:VitalArcPlan.can, download:downloadTextBlob };
    const day = getIstanbulTodayIso();
    const tables = {
      daily_biometrics:[{log_date:day,steps:8}],
      manual_biometrics:[{log_date:day,steps:0}],
      blood_pressure_logs:[{id:"test",measured_at:"2025-01-01T09:01:00Z",systolic:111,diastolic:72,source:"manual"}],
      hydration_logs:Array.from({length:501},(_,id) => ({id})),
    };
    let failure = "", saved = [], files = [];
    VitalArcPlan.can = () => true;
    downloadTextBlob = (...args) => files.push(args);
    sb.from = table => ({
      select(){ return this; }, eq(){return this;}, order(){return this;}, gte(){return this;}, limit(){return {data:table==="device_daily_metrics"?tables[table]:[]};},
      range(start,end) {
        const data = tables[table] || [];
        return { data:data.slice(start,end+1).map(r => ({...r,user_id:uid})),count:data.length,error:failure === table };
      },
      insert(rows) { check(table === "blood_pressure_logs","Beklenmedik yazma"); saved.push(...rows); return {}; }
    });
    try {
      check((await readHealthRows("hydration_logs",uid)).length === 501,"Sayfalama");
      const report = await archiveReport();
      check(report.rows[0].cells[4] === "0","Elle düzeltme");
      archiveSource.value = "original";
      check((await archiveReport()).rows[0].cells[4] === "8","Özgün kayıt");
      archiveSource.value = "manual";
      check((await archiveReport()).rows[0].cells[4] === "0","Elle girilenler");
      archiveSource.value = "all";
      await exportCsv();
      check(files.pop()[2].includes('"0"'),"CSV");
      const deliver = arDeliverPdf;
      let pdf;
      try {
        arDeliverPdf = async blob => { pdf = blob; };
        await exportArchivePdf();
        check(pdf && (await pdf.slice(0,4).text()) === "%PDF","PDF üretimi");
        pdf = null;
        failure = "body_composition";
        await exportArchivePdf();
        check(!pdf,"Eksik PDF");
      } finally { arDeliverPdf = deliver; }
      failure = "ecg_records";
      await exportUserHealthData("json");
      check(!files.length,"Eksik arşiv");
      failure = "";
      await exportUserHealthData("json");
      const json = JSON.parse(files.pop()[2]);
      check(json.biometrics[0].steps === 0 && json.biometrics[0].original.steps === 8 && json.hydration_logs.length === 501,"JSON");
      const period = document.getElementById("fm-period");
      period.value="30";
      tables.daily_biometrics.push({log_date:shiftIsoDate(day,-30),steps:400});
      tables.lab_reports=[{id:1,report_date:shiftIsoDate(day,-29)},{id:2,report_date:shiftIsoDate(day,-30)}];
      tables.lab_results=[{id:4,report_id:1},{id:5,report_id:2}];
      await exportUserHealthData("json");
      const subset=JSON.parse(files.pop()[2]);
      check(subset.biometrics.length===1 && subset.lab_results.length===1 && subset.lab_results[0].report_id===1,"Dönem ve bağlı sonuçlar");
      await exportUserHealthData("csv");
      check(files.pop()[2].split("\n").length===2,"CSV dönemi");
      period.value="0";
      document.getElementById("toast").classList.remove("show");
      document.getElementById("med-dose").value = "1 tablet";
      const slots = document.getElementById("med-times");
      slots.value = "09:00, 20:00";
      slots.dispatchEvent(new Event("change"));
      check(document.querySelectorAll("#med-halves input").length === 2,"Yarım tablet saatleri");
      tables.device_daily_metrics=[1,2,3].flatMap(i=>["com.fitbit.FitbitMobile","com.huawei.health"].map((source,j)=>({
        source,log_date:shiftIsoDate(day,-i),metrics:{steps:1200+i+j}
      })));
      await VitalArcWatchCompare.open();
      check(document.querySelector("#ecg-sheet .fh-pair details")?.textContent.includes("Adım"),"Saat sütunları");
      VitalArcCardio.closeSheet();
      const now = Date.now;
      try {
        Date.now = ()=>Date.parse("2025-01-10T12:00:00+03:00");
        tables.device_daily_metrics=[0,1,2,3,4,7,8,9,10,11].flatMap(i=>["com.fitbit.FitbitMobile","com.huawei.health"].map((source,j)=>({
          source,log_date:shiftIsoDate("2025-01-10",-i),metrics:{sleep_seconds:i===0 || i===7 ? 36000 : i===4 && j ? null : (i<7?7:8)*3600}
        })));
        await VitalArcWatchCompare.load(true);
        await VitalArcWatchCompare.open();
        const periods = document.querySelector(".ufuk-watch-week").textContent;
        check(periods.includes("3 eşleşen gün") && periods.includes("7 sa") && periods.includes("8 sa"),"İki saat ve iki hafta");
        tables.device_daily_metrics = tables.device_daily_metrics.filter(r=>r.log_date!=="2025-01-09");
        await VitalArcWatchCompare.load(true);
        await VitalArcWatchCompare.open();
        check(document.querySelector(".ufuk-watch-week").textContent.includes("en az üç"),"Eksik ortak gün");
      } finally {
        Date.now = now;
        VitalArcCardio.closeSheet();
      }
      let first = "a", second = "b", writes = 0;
      window.VitalArcHealthConnect = {
        getStatusJson:()=>JSON.stringify({sdk_code:3,has_core_permissions:true}),
        getPreferredSource:()=>first, getSecondarySource:()=>second,
        setPreferredSource:v=>{first=v;writes++;}, setSecondarySource:v=>{second=v;writes++;}
      };
      localStorage.setItem("vitalarc_hc_watch_sources", JSON.stringify(["a","b","c"].map((pkg,score)=>({pkg,score}))));
      VitalArcHC.renderConnectionCard();
      const select = document.querySelector("#sel-hc-source");
      const swap = document.querySelector('#settings-hc-source [data-hc-role="swap"]');
      swap.click();
      check(!writes && select.value==="b" && document.querySelector("#sel-hc-source-2").value==="a","Rol değişimi taslak");
      swap.click();
      select.value = "b";
      select.dispatchEvent(new Event("change",{bubbles:true}));
      check(!writes && !document.querySelector("#sel-hc-source-2").value,"Rol önizlemesi");
      document.querySelector('#settings-hc-source [data-hc-role="apply"]').click();
      check(writes === 2 && first === "b" && second === "","Rol kaydı");
      const prevTheme = document.documentElement.dataset.theme;
      const hcCard = document.getElementById("hc-integration-card");
      const wasHidden = hcCard.classList.contains("hidden");
      try {
        hcCard.classList.remove("hidden");
        window.openMeSettings("watch");
        const box = document.querySelector("#settings-hc-source");
        check(box.querySelectorAll("[data-hc-tab]").length === 2, "Ufuk saat önceliği sekmeleri");
        check(box.querySelector('[data-hc-tab="roles"][aria-pressed="true"]') && !box.querySelector('[data-hc-pane="roles"]').hidden, "Ufuk Roller sekmesi");
        let uWrites = 0;
        const uBridge = {
          getStatusJson:()=>JSON.stringify({sdk_code:3,has_core_permissions:true}),
          getPreferredSource:()=>first, getSecondarySource:()=>second,
          setPreferredSource:v=>{first=v;uWrites++;}, setSecondarySource:v=>{second=v;uWrites++;}
        };
        window.VitalArcHealthConnect = uBridge;
        first = "com.garmin.android.apps.connectmobile";
        second = "com.sec.android.app.shealth";
        localStorage.setItem("vitalarc_hc_watch_sources", JSON.stringify([
          {pkg:"com.garmin.android.apps.connectmobile",score:90},
          {pkg:"com.sec.android.app.shealth",score:80},
          {pkg:"com.fitbit.FitbitMobile",score:70}
        ]));
        VitalArcHC.renderConnectionCard();
        box.querySelector('[data-hc-role="swap"]').click();
        check(!uWrites && box.querySelector("#sel-hc-source").value === "com.sec.android.app.shealth" && box.querySelector("#sel-hc-source-2").value === "com.garmin.android.apps.connectmobile", "Ufuk yer değiştir taslak");
        box.querySelector('[data-hc-tab="order"]').click();
        check(!box.querySelector('[data-hc-pane="order"]').hidden && box.querySelector('[data-hc-rank]').textContent.includes("1  Samsung Health"), "Ufuk Sıra taslağı");
        box.querySelector('[data-hc-tab="roles"]').click();
        check(box.querySelector("#sel-hc-source").value === "com.sec.android.app.shealth", "Ufuk taslak korundu");
        box.querySelector('[data-hc-role="apply"]').click();
        check(uWrites === 2 && first === "com.sec.android.app.shealth" && second === "com.garmin.android.apps.connectmobile", "Ufuk rol kaydı");
        tables.device_daily_metrics = [1,2,3].flatMap(i=>["com.garmin.android.apps.connectmobile","com.sec.android.app.shealth"].map((source,j)=>({
          source, log_date:shiftIsoDate(day,-i), metrics:{steps:5000+i*100+j*200}
        })));
        await VitalArcWatchCompare.load(true);
        box.querySelector('[data-wc-open]').click();
        await new Promise(resolve=>setTimeout(resolve,40));
        check(document.querySelector("#ecg-sheet.open"), "Ufuk saat karşılaştırma açılışı");
        VitalArcCardio.closeSheet();
        for (const t of ["classic","weather_sunny"]) {
          document.documentElement.dataset.theme = t;
          if (!hcCard.clientWidth || hcCard.scrollWidth > hcCard.clientWidth + 1) throw Error("Ufuk saat genişlik "+t+" "+hcCard.scrollWidth+"/"+hcCard.clientWidth);
        }
      } finally {
        hcCard.classList.toggle("hidden", wasHidden);
        if (prevTheme == null) delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = prevTheme;
        window.openProfileTab("dashboard");
      }
      delete window.VitalArcHealthConnect;
      localStorage.removeItem("vitalarc_hc_watch_sources");
      VitalArcHC.renderConnectionCard();

      const prevThemeScale = document.documentElement.dataset.theme;
      const inpEcg = document.getElementById("ecg-file-input");
      const origEcgClick = inpEcg.click.bind(inpEcg);
      let ecgClicks = 0;
      inpEcg.click = () => { ecgClicks++; };
      try {
        window.openMeSettings("connections");
        const scaleDb = {
          from(table) {
            return {
              select() { return this; },
              eq() { return this; },
              order() { return this; },
              limit() {
                if (table === "body_composition") {
                  return {
                    data: [
                      { id: "s1", measured_at: new Date().toISOString(), weight_kg: 70.2, source: "manual", garmin_synced: true, garmin_synced_at: new Date().toISOString() },
                      { id: "s2", measured_at: shiftIsoDate(day, -1) + "T08:00:00Z", weight_kg: 70.5, source: "screenshot_ai", garmin_synced: false },
                      { id: "s3", measured_at: shiftIsoDate(day, -2) + "T08:00:00Z", weight_kg: 70.8, source: "health_connect", garmin_synced: false },
                    ],
                    error: null,
                  };
                }
                return { data: [], error: null };
              },
              maybeSingle() {
                return { data: table === "user_settings" ? { garmin_auto_sync_scale: true, weigh_in_reminder_enabled: false } : null, error: null };
              },
            };
          },
        };
        await GarminBodyScale.initForUser(state.auth, scaleDb);
        check(!document.getElementById("scale-settings-card") && !document.getElementById("body-history-list")?.innerHTML.includes("İstek işlendi"), "Tartı Garmin aktarımı kaldırıldı");

        window.openQuickAddSheet();
        quickAdd("ecg");
        const ecgView = document.getElementById("qa-ecg-view");
        check(!ecgView.classList.contains("hidden") && document.getElementById("qa-title").textContent === "EKG ekle", "Ufuk EKG ekle görünümü");
        check(document.getElementById("qa-ecg-device").textContent.length > 0 && document.getElementById("qa-ecg-last").textContent.length > 0, "Ufuk EKG kayıt bilgileri");
        for (const t of ["classic", "weather_sunny"]) {
          document.documentElement.dataset.theme = t;
          const sheet = document.querySelector("#quick-add-sheet .bottom-sheet");
          if (!sheet.clientWidth || sheet.scrollWidth > sheet.clientWidth + 1) throw Error("Ufuk EKG ekle genişlik " + t);
        }
        quickAdd("ecg_pdf");
        check(ecgClicks === 1 && inpEcg.accept === "application/pdf" && !document.getElementById("quick-add-sheet").classList.contains("open"), "Ufuk EKG PDF seç");
        window.openQuickAddSheet();
        quickAdd("ecg");
        quickAdd("ecg_image");
        check(ecgClicks === 2 && inpEcg.accept === "image/png,image/jpeg,image/webp", "Ufuk EKG görsel seç");
        window.openQuickAddSheet();
        quickAdd("ecg");
        quickAddBack();
        check(ecgView.classList.contains("hidden") && !document.getElementById("qa-menu-view").classList.contains("hidden"), "Ufuk EKG geri");
        window.closeQuickAddSheet();

      } finally {
        inpEcg.click = origEcgClick;
        window.closeQuickAddSheet();
        GarminBodyScale.reset();
        if (prevThemeScale == null) delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = prevThemeScale;
        window.openProfileTab("dashboard");
      }
      const canvas = document.createElement("canvas");
      canvas.width = 400; canvas.height = 300;
      const file = await new Promise(resolve => canvas.toBlob(resolve));
      VitalArcCardio.init({sb,getAuth:()=>state.auth,escapeHtml,apiCall:async body => {
        check(body.action === "previewBpScreenshot","Salt okunur tarama");
        return {ok:true,json:async()=>({ok:true,readings:[
          {date:"2025-01-01",time:"12:00",systolic:111,diastolic:72,pulse_bpm:65},
          {date:"2025-01-01",time:"",systolic:115,diastolic:70}
        ]})};
      }});
      await VitalArcCardio.uploadBpScreenshot(file);
      const form = document.querySelector("#bp-review");
      check(form,document.querySelector("#ecg-sheet-card")?.innerText || "Tarama");
      const summaries = form.querySelectorAll(".scan-summary");
      check(summaries[0].ariaExpanded === "true" && summaries[1].ariaExpanded === "false","Önce eksik");
      summaries[1].click();
      check(summaries[0].ariaExpanded === "false" && summaries[1].ariaExpanded === "true","Tek ölçümü düzenle");
      const checks = form.querySelectorAll('[type="checkbox"]');
      check(!saved.length && checks[0].disabled && !form.querySelector('[type="time"]').value,"Eksik saat");
      check(form.querySelector(".different") && !checks[1].checked,"Kaynak kıyası");
      check(form.querySelector(".bp-pair")?.children.length===2,"Yan yana ölçümler");
      const otherTime = form.querySelectorAll('[type="time"]')[1];
      const setTime = value => { otherTime.value=value; otherTime.dispatchEvent(new Event("change",{bubbles:true})); };
      setTime("12:01");
      checks[1].click();
      check(checks[1].disabled && form.querySelector('[type="submit"]').disabled,"Aynı dakika");
      setTime("12:00");
      checks[1].click();
      form.querySelectorAll("[data-choice=wait]")[1].click();
      check(!checks[1].checked && form.querySelector("[data-counts]").textContent.includes("1 bekliyor"),"Beklet");
      const skip = form.querySelectorAll("[data-choice=skip]")[1];
      skip.click();
      check(checks[1].disabled,"Kayıtlı olanı koru");
      skip.click();
      const time = form.querySelector('[type="time"]');
      time.value = "11:00"; time.dispatchEvent(new Event("change",{bubbles:true}));
      checks[0].click();
      check(!saved.length && !form.querySelector('[type="submit"]').disabled,"Onay bekliyor");
      state.auth.userId = "other";
      form.requestSubmit();
      state.auth.userId = uid;
      check(!saved.length,"Hesap değişimi");
      time.value = ""; time.dispatchEvent(new Event("change",{bubbles:true}));
      check(!checks[0].checked,"Düzeltmede yeniden onay");
      window.finishBpTest = async () => {
        try {
          checks[1].click();
          form.requestSubmit();
          await new Promise(resolve => setTimeout(resolve,30));
          check(saved.length === 1 && saved[0].measured_at === "2025-01-01T09:00:00.000Z","Seçili satır ve TSİ");
          document.querySelector("#ecg-sheet").classList.remove("open");
        } finally {
          sb.from = old.from; VitalArcPlan.can = old.can; downloadTextBlob = old.download;
        }
      };
    } catch(e) {
      sb.from = old.from; VitalArcPlan.can = old.can; downloadTextBlob = old.download;
      throw e;
    }
  });
  for (const width of [320,390,430]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["classic","weather_sunny"]) {
      await page.evaluate(t => { document.documentElement.dataset.theme = t; },theme);
      await page.waitForTimeout(120);
      if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va-measure"+width+theme+".png"});
      await page.evaluate(() => {
        const card = document.querySelector("#ecg-sheet-card");
        if (card.scrollWidth > card.clientWidth+1 || !card.clientWidth) throw Error("Tarama genişliği "+innerWidth+" "+card.scrollWidth+" / "+card.clientWidth);
      });
    }
  }
  await page.evaluate(() => window.finishBpTest());
  await page.evaluate(() => {
    window.openProfileTab("health");
    VitalArcHealthHub.render();
  });
  for (const width of [320,390,430]) {
    await page.setViewportSize({width,height:844});
    await page.waitForTimeout(140);
    if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va-health"+width+".png"});
    await page.evaluate(() => {
      const root = document.querySelector("#hh-root");
      if (!root.clientWidth || root.scrollWidth > root.clientWidth+1) throw Error("Sağlık matrisi "+root.scrollWidth+" / "+root.clientWidth);
      if (document.querySelectorAll("#fh-grid .fh-metric").length!==4) throw Error("Dört sağlık ölçümü");
      window.openQuickAddSheet();
      quickAdd("water");
      window.closeQuickAddSheet();
      if (document.getElementById("fm-water").open) throw Error("Önceki su paneli açık");
      window.openQuickAddSheet();
      quickAdd("water");
      if (!document.getElementById("fm-water").open) throw Error("Su paneli");
    });
    await page.waitForTimeout(180);
    if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va-add"+width+".png"});
    await page.evaluate(() => {
      const sheet = document.querySelector("#quick-add-sheet .bottom-sheet");
      if (sheet.getBoundingClientRect().top < 0 || !sheet.clientWidth || sheet.scrollWidth > sheet.clientWidth+1) throw Error("Hızlı ekle genişliği "+sheet.scrollWidth+" / "+sheet.clientWidth);
      window.closeQuickAddSheet();
    });
  }
  await page.evaluate(async () => {
    const check = (ok, msg) => { if (!ok) throw Error("Ufuk tarama · " + msg); };
    const oldCan = VitalArcPlan.can;
    const oldFrom = sb.from;
    const prevTheme = document.documentElement.dataset.theme;
    const labInp = document.getElementById("lab-file-input");
    const origLabClick = labInp.click.bind(labInp);
    let labClicks = 0;
    labInp.click = () => { labClicks++; };
    try {
      VitalArcPlan.can = () => true;

      // 48 · Tahlil ekle
      window.openQuickAddSheet();
      quickAdd("lab");
      const labView = document.getElementById("qa-lab-view");
      check(!labView.classList.contains("hidden") && document.getElementById("qa-title").textContent === "Tahlil ekle", "Tahlil ekle görünümü");
      for (const t of ["classic", "weather_sunny"]) {
        document.documentElement.dataset.theme = t;
        const s = document.querySelector("#quick-add-sheet .bottom-sheet");
        check(s.clientWidth && s.scrollWidth <= s.clientWidth + 1, "Tahlil ekle genişlik " + t);
      }
      quickAdd("lab_pdf");
      check(labClicks === 1 && labInp.accept === "application/pdf", "Tahlil PDF seç");
      window.openQuickAddSheet();
      quickAdd("lab");
      quickAdd("lab_image");
      check(labClicks === 2 && labInp.accept === "image/*", "Tahlil fotoğraf seç");
      window.openQuickAddSheet();
      quickAdd("lab");
      quickAdd("lab_manual");
      check(document.getElementById("lab-modal").classList.contains("open"), "Tahlil elle ekleme");
      closeLabModal();

      // 50 · Tarama kontrolü
      GarminLabs.openModal({
        report_date: "2026-12-16",
        lab_name: "Örnek Lab",
        source: "ai",
        rows: [
          { name: "Hemoglobin", raw_name: "Hemoglobin", value: 14, unit: "g/dL", ref_low: 12, ref_high: 16 },
          { name: "TSH", raw_name: "TSH", value: null, unit: "mIU/L", ref_low: 0.4, ref_high: 4.0 },
        ],
      });
      const labProg = document.querySelector("#lab-modal .lab-progress");
      check(labProg?.textContent.includes("Tahlil sonuçları") && labProg.textContent.includes("2 satır") && labProg.textContent.includes("1 hazır · 1 eksik"), "Tarama kontrolü özeti");
      check(document.querySelector("#lab-draft-body").textContent.includes("Belgeden gir"), "Tarama eksik satır");
      for (const t of ["classic", "weather_sunny"]) {
        document.documentElement.dataset.theme = t;
        const mc = document.querySelector("#lab-modal .modal-card");
        check(mc.clientWidth && mc.scrollWidth <= mc.clientWidth + 1, "Tarama kontrolü genişlik " + t);
      }
      closeLabModal();

      // 53 · Olası tekrar
      sb.from = (table) => {
        const rows = table === "blood_pressure_logs"
          ? [{ id: "bp-old", user_id: state.auth.userId, measured_at: "2025-01-01T09:00:00.000Z", systolic: 118, diastolic: 76, pulse_bpm: 64, source: "health_connect", origin_app: "com.omronhealthcare.omronconnect" }]
          : [];
        return {
          select() { return this; },
          eq() { return this; },
          order() { return this; },
          gte() { return this; },
          limit() { return { data: rows, error: null }; },
          range(s, e) { return { data: rows.slice(s, e + 1), count: rows.length, error: null }; },
        };
      };
      const canvas = document.createElement("canvas");
      canvas.width = 320; canvas.height = 240;
      const bpFile = await new Promise((resolve) => canvas.toBlob(resolve));
      VitalArcCardio.init({
        sb,
        getAuth: () => state.auth,
        escapeHtml,
        apiCall: async () => ({
          ok: true,
          json: async () => ({ ok: true, readings: [{ date: "2025-01-01", time: "12:01", systolic: 118, diastolic: 76, pulse_bpm: 64 }] }),
        }),
      });
      await VitalArcCardio.uploadBpScreenshot(bpFile);
      const dupBanner = document.querySelector("#bp-review .ufuk-dup-banner");
      check(dupBanner?.textContent.includes("Aynı zamana yakın iki kayıt"), "Olası tekrar başlığı");
      check(document.querySelector("#bp-review .bp-pair")?.textContent.includes("Mevcut kayıt") && document.querySelector("#bp-review .bp-pair")?.textContent.includes("Taranan kayıt"), "Olası tekrar panelleri");
      check(document.querySelector("#bp-review [data-choice='skip']")?.textContent === "Kayıtlı olanı koru", "Kayıtlı olanı koru düğmesi");
      for (const t of ["classic", "weather_sunny"]) {
        document.documentElement.dataset.theme = t;
        const card = document.querySelector("#ecg-sheet-card");
        check(card.clientWidth && card.scrollWidth <= card.clientWidth + 1, "Olası tekrar genişlik " + t);
      }
      VitalArcCardio.closeSheet();

    } finally {
      labInp.click = origLabClick;
      window.closeQuickAddSheet();
      closeLabModal();
      VitalArcCardio.closeSheet();
      VitalArcPlan.can = oldCan;
      sb.from = oldFrom;
      if (prevTheme == null) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = prevTheme;
      window.openProfileTab("dashboard");
    }
  });
  await page.evaluate(() => window.openProfileTab("dashboard"));
  console.log("Fresh arşiv, kaynak ve tarama kontrolleri geçti.");
};
