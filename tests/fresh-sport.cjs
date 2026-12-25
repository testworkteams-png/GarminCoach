// Yalıtılmış örnek oturum, ağ ve gerçek hesap kullanılmaz.
const assert = require("node:assert/strict");
module.exports = async page => {
  await page.evaluate(()=>{
    window.sportBackup = [state.activities,state.settings,state.biometrics,VitalArcPlan.can,apiCall,state.integration];
    VitalArcPlan.can = ()=>true;
    state.integration = {};
    const today = getIstanbulTodayIso();
    state.biometrics = state.biometrics.map((r,i)=>i?r:{...r,vo2_max:42,active_kilocalories:0,
      raw_payload:{telemetry_extra:{training_readiness:{score:77},kcal_sources:{"example.app":{a:0}}}},
      evening_weather:{hourly_slots:[{hour:"23:00",temp_c:12}]}});
    const act = {activity_type:"running",activity_name:"Örnek <em>koşu</em>",activity_id:10,source_app:"garmin",
      start_time_local:shiftIsoDate(today,-1)+"T22:10:00Z",duration_seconds:1500,distance_meters:5000,
      route_preview:[[41.021,29.101],[41.025,29.108],[41.031,29.114]],
      time_series:null,training_load:42,splits:{items:[{dist_m:1000,pace_s_km:300,elev_gain:4,elev_loss:7},
        {dist_m:1000,pace_s_km:310},{dist_m:300,pace_s_km:200}]}};
    state.activities = [act,{...act,activity_id:11,activity_type:"cycling",source_app:"manual",training_load:null,splits:null,route_preview:null}];
    const stored = [state.sessionWater,state.hydrationDay,state.waterLoaded,state.hydrationTodayMl,state.waterDays];
    try {
      state.sessionWater = [{activity_id:10,amount_ml:300,created_at:act.start_time_local}];
      state.hydrationDay=today;
      state.waterLoaded=true;
      state.hydrationTodayMl=400;
      state.waterDays={[today]:400};
      const picker = document.getElementById("fm-activity");
      picker.innerHTML='<option value="10">Test</option>';
      picker.dispatchEvent(new Event("change",{bubbles:true}));
      if (!document.getElementById("fm-water-session").textContent.includes("300 ml") ||
          !document.getElementById("fm-water-total").textContent.includes("400 ml")) throw Error("Seans su kapsamı");
    } finally {
      [state.sessionWater,state.hydrationDay,state.waterLoaded,state.hydrationTodayMl,state.waterDays]=stored;
    }
    state.workoutSubTab = "overview";
    state.workoutViewMode = "list";
    window.openProfileTab("workouts");
    renderWorkouts();
    renderWorkouts();
    if (document.querySelector("#fs-workouts :is(.intel-card,details)")) throw Error("Özette kapalı kutu ve yinelenen seans yok");
    const current = state.biometrics.find(r=>r.log_date===today);
    const savedFlags = current.red_flags;
    current.red_flags = [{message:"Örnek <em>ikaz</em>"}];
    VitalArcFresh.week(state.biometrics);
    openMeasureDetail("summary");
    const daily = [...document.querySelectorAll("#fresh-values .intel-card")];
    const summary = [...document.querySelectorAll("#active-intel-3x .intel-card")];
    if (daily.length!==2 || daily.some((el,i)=>el.textContent!==summary[i].textContent) ||
        !daily[0].textContent.includes("Örnek <em>ikaz</em>") || daily[0].querySelector("em") ||
        !summary[2].textContent.includes("Son antrenman"))
      throw Error("Günlük hazırlık ve antrenman kartlarının özetle eşleşmesi");
    document.getElementById("measure-detail").close();
    current.red_flags = savedFlags;
    VitalArcFresh.week(state.biometrics);
    const bars = [...document.querySelectorAll("#fs-workouts .ufuk-duration i")];
    if (bars.length !== 7 || bars.filter(bar=>bar.style.height==="100%").length !== 1 ||
        bars.filter(bar=>bar.style.height==="0%").length !== 6) throw Error("Ufuk haftalık süre dağılımı");
  });
  for (const width of [320,412]) {
    await page.setViewportSize({width,height:839});
    for (const theme of ["weather_sunny","classic"]) {
      await page.evaluate(t=>{
        document.documentElement.dataset.theme=t;
        const box = document.getElementById("fs-workouts");
        const check = (v,name)=>{ if (!v) throw Error(name); };
        for (const tab of ["overview","history","records"]) {
          switchWorkoutSubTab(tab);
          const cards = [...box.querySelectorAll(".fs-session")];
          const routed = cards.filter(c=>c.classList.contains("has-route"));
          const plain = cards.filter(c=>!c.classList.contains("has-route"));
          check(routed.length>=1,"Ufuk kenar rota eksik "+tab+" "+innerWidth+" "+t);
          for (const card of routed) {
            const edge = card.querySelector(".va-mini-route.ufuk-route-edge");
            check(edge && edge.querySelector(".va-mr-line") && edge.querySelector(".ufuk-mr-topo"),"Ufuk rota SVG "+tab);
            const cr = card.getBoundingClientRect(), er = edge.getBoundingClientRect(), sr = card.querySelector("strong").getBoundingClientRect();
            check(er.right>=cr.right-2 && er.width>=90,"Ufuk kenar hizası "+tab+" "+innerWidth);
            check(sr.right<=er.left+12,"Ufuk metin çakışması "+tab+" "+innerWidth);
          }
          for (const card of plain) {
            check(!card.querySelector(".ufuk-route-edge"),"GPS siz kart "+tab);
            const art = card.querySelector(".ufuk-sport-edge[data-art]");
            check(card.classList.contains("has-art") && art && art.querySelector(".ufuk-se-line"),"Ufuk branş sembolü "+tab);
            const cr = card.getBoundingClientRect(), ar = art.getBoundingClientRect(), sr = card.querySelector("strong").getBoundingClientRect();
            check(ar.right>=cr.right-2 && ar.width>=90,"Ufuk sembol kenar hizası "+tab+" "+innerWidth);
            check(sr.right<=ar.left+12,"Ufuk sembol metin çakışması "+tab+" "+innerWidth);
          }
          check(box.scrollWidth<=box.clientWidth+1,"Ufuk rota taşma "+tab+" "+innerWidth+" "+t);
        }
        switchWorkoutSubTab("overview");
        document.querySelector("#fs-workouts .fs-session").click();
        const hero = document.querySelector(".wk-detail-hero").getBoundingClientRect();
        const water = document.querySelector("#rehydration-section").getBoundingClientRect();
        const kpis = document.querySelector("#selected-act-kpis").getBoundingClientRect();
        if (!hero.width || !water.width || kpis.left<=hero.left || kpis.right>=hero.right || water.top<=hero.bottom ||
            document.documentElement.scrollWidth>innerWidth) throw Error("Ufuk seans kartları "+innerWidth+" "+t);
        closeWorkoutDetail();
        openProfileTab("weekly");
        switchCeoMode("daily");
        document.querySelector('[data-fs="coach"][data-val="coach-question-input"]').click();
        const chat = document.querySelector("#fs-coach-panel .chat-input-row");
        if (!chat.offsetWidth || chat.scrollWidth>chat.clientWidth+1 || document.documentElement.scrollWidth>innerWidth)
          throw Error("Ufuk koç sohbeti "+innerWidth+" "+t);
        const saved = [state.weekly,state.biometrics];
        const start = shiftIsoDate(getMondayOfWeekIso(getIstanbulTodayIso()),-7);
        state.weekly = {week_start_date:start,zone_distribution:[{zone:"Z1",minutes:12}]};
        state.biometrics = [0,2,3].map(i=>({log_date:shiftIsoDate(start,i),sleep_seconds:25200,rhr:55+i}));
        switchCeoMode("weekly");
        const data = state.charts.weekPair.data;
        if (data.labels.length!==7 || data.datasets[0].data[0]!==7 || data.datasets[0].data[1]!==null ||
            data.datasets[1].data[2]!==57 || state.charts.weeklyZones.data.datasets[0].data[0]!==12)
          throw Error("Ufuk dolu rapor ve eksik gün");
        const second = document.getElementById("ufuk-second");
        second.value="sleep_hours";
        second.dispatchEvent(new Event("change",{bubbles:true}));
        if (!document.querySelector("#ufuk-week-pair .chart-wrap").hidden) throw Error("Aynı ölçüm");
        second.value="rhr";
        const panel = document.getElementById("ufuk-week-pair");
        const first = document.getElementById("ufuk-first");
        const caps = GarminProfile.resolveEffectiveCapabilities;
        try {
          GarminProfile.resolveEffectiveCapabilities=()=>({hrv:true,stress:true});
          state.biometrics.forEach((r,i)=>Object.assign(r,{
            hrv_nightly_avg:54+i, readiness_score:80-i, sleep_score:70+i, steps:3000+i,
            sleep_stress_avg:10+i, stress_avg:25+i, spo2_avg:98-i,active_kilocalories:300+i
          }));
          renderWeeklyPair();
          panel.querySelector('[data-pair="steps"]').click();
          const points = state.charts.weekPair.data;
          check(points.labels.length===14 && points.datasets[1].data[7]===10 && points.datasets[1].data[8]==null,"14 gün ve uyku stresi");
          panel.querySelector('[data-pair="readiness"]').click();
          check(state.charts.weekPair.data.datasets.every(d=>d.yAxisID==="y"),"Ortak puan ekseni");
          GarminProfile.resolveEffectiveCapabilities=()=>({hrv:false,stress:false});
          renderWeeklyPair();
          panel.querySelector('[data-pair="rhr_spo2"]').click();
          check(first.value==="rhr" && second.value==="spo2_avg" && state.charts.weekPair.data.datasets[1].data[7]===98,"Alternatif çift");
          check(panel.scrollWidth<=panel.clientWidth+1,"Haftalık çiftlerin genişliği");
          panel.querySelector('[data-pair="week"]').click();
          check(state.charts.weekPair.data.labels.length===7,"Rapor haftasına dönüş");
        } finally {
          GarminProfile.resolveEffectiveCapabilities=caps;
          first.value="sleep_hours";
          second.value="rhr";
        }
        [state.weekly,state.biometrics] = saved;
        switchCeoMode("weekly");
        openProfileTab("workouts");
      },theme);
    }
  }
  for (const width of [320,390,430]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["weather_sunny","classic"]) {
      await page.evaluate(t=>{
        document.documentElement.dataset.theme=t;
        const check = (v,name)=>{ if (!v) throw Error(name); };
        const q = s=>document.querySelector(s);
        const box = q("#fs-workouts");
        for (const tab of ["history","records","plan","load","goals","overview"]) {
          switchWorkoutSubTab(tab);
          if (tab==="records") check(box.querySelectorAll(".fs-best").length===1,"Öne çıkan rekor");
          if (tab==="overview") {
            check(box.querySelectorAll(".fs-wk-day").length===7 && box.querySelector(".fs-wk-goal").textContent.includes("/ 150"),"Fresh haftalık kart");
            const sess = box.querySelectorAll(":scope > .fs-session");
            check(sess.length===2 && sess[0].querySelector(".va-mini-route polyline") && !sess[1].querySelector(".va-mini-route"),"Mini SVG rota");
          }
          check(box.offsetWidth>0 && box.scrollWidth<=box.clientWidth+1,"Taşma "+tab+" "+box.scrollWidth+" / "+box.clientWidth);
        }
        check(!q("#fs-workouts em") && box.textContent.includes("5:00 /km") && box.textContent.includes("12 km/sa"),"Birim ve kaçış");
        check(box.textContent.includes("Bu hafta 50 dk") && box.textContent.includes("VO₂ Maks 42"),"Puansız seansta süre, kondisyon");
        switchWorkoutSubTab("history");
        q('[data-fs="sport"][data-val="running"]').click();
        check(box.querySelectorAll(":scope > section > .fs-session").length===1,"Branş seçimi");
        switchWorkoutSubTab("overview");
        check(box.querySelectorAll(":scope > .fs-session").length===2 && box.querySelector(".fs-week").textContent.includes("2 seans"),"Geçmiş'teki branş seçimi özeti süzmez");
        switchWorkoutSubTab("history");
        q('[data-fs="sport"][data-val=""]').click();
        switchWorkoutSubTab("overview");
        q("#fs-workouts .fs-session").click();
        check(q("#selected-act-kpis").textContent.includes("5:00 /km"),"Seans");
        check(q("#wk-splits-list").textContent.split("En hızlı").length===2 && !q("#wk-splits-list details:last-child").textContent.includes("En hızlı"),"Kısmi bölüm");
        check(q("#wk-splits-list").scrollWidth<=q("#wk-splits-list").clientWidth+1,"Tablo");
        check(!q("#rehydration-panel").textContent.includes("Tahmini"),"Su tahmini");
        closeWorkoutDetail();
        openWorkoutModal();
        const d = q("#fs-dialog");
        check(d.open && d.scrollWidth<=d.clientWidth+1,"Saatsiz form");
        d.querySelector('[data-min="5"]').click();
        check(d.querySelector('[name="minutes"]').value==="5","Hızlı süre");
        d.close();
      },theme);
      if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va-sport-"+width+theme+".png"});
    }
  }
  await page.evaluate(async()=>{
    const q = s=>document.querySelector(s);
    const check = (v,msg)=>{ if (!v) throw Error(msg); };
    const d = q("#fs-dialog");
    const today = getIstanbulTodayIso();
    const backup = state.biometrics;
    state.biometrics = Array.from({length:14},(_,i)=>({log_date:shiftIsoDate(today,-i),steps:i*500,rhr:75-i*2}));
    check(VitalArcSport.finding().includes("daha yüksek") && VitalArcSport.finding().includes("<strong>13</strong>"),"Tek bulgu");
    state.biometrics.splice(7,1);
    // v388 — Bulgu yoksa kart hiç çıkmaz; eksik gün köprülenseydi 12 eşleşmeyle bulgu oluşurdu.
    check(VitalArcSport.finding()==="","Eksik gün atlanmaz");
    const caps = GarminProfile.resolveEffectiveCapabilities;
    try {
      GarminProfile.resolveEffectiveCapabilities=()=>({hrv:true,body_battery:true});
      state.biometrics.forEach((r,i)=>Object.assign(r,{sleep_seconds:20000+i,readiness_score:90-i,
        body_battery_max:90-i,hrv_nightly_avg:65,sleep_stress_avg:30+i}));
      VitalArcHealthDetail.open("findings");
      const cards = [...document.querySelectorAll("#fh-detail .corr-card")];
      check(cards.length===4 && cards[0].textContent.includes("Ters yönde") && cards[1].textContent.includes("11 eşleşme"),"Tepkilerde yön ve takvim");
      check(cards[2].textContent.includes("sabit") && cards[3].textContent.includes("0 eşleşme"),"Sabit seri ve eksik şarj");
      q("#fh-detail").close();
      GarminProfile.resolveEffectiveCapabilities=()=>({hrv:false,body_battery:false});
      check(reactionCards().includes("SpO₂") && !reactionCards().includes("Gece stresi"),"Alternatif ilişkiler");
      check(!dailySummaryCards(state.biometrics[0]).includes("Kalan enerji 90") && !dailySummaryCards(state.biometrics[0]).includes("hava orta"),"Özette eksik enerji ve hava");
      check(!sessionSummaryCard(state.activities[0]).includes("<em>"),"Seans adını kaçır");
    } finally { GarminProfile.resolveEffectiveCapabilities=caps; }
    state.biometrics = backup;
    const strength = {...state.activities[0],activity_id:13,activity_type:"strength_training",muscle_heatmap:{"Core":80},splits:null};
    state.activities.push(strength);
    switchWorkoutSubTab("plan");
    selectMuscle("Bacak",0,"recovery");
    check(q(".fs-plan-map output").textContent.startsWith("Bacak · "),"Bölge ayrıntısı");
    state.activities.pop();
    // v563 · Sıradaki kuvvet bölgesi: yalnız düzenli kuvvet çalışana, 48 saatini dolduran ve en uzun süredir çalışmayan bölge
    {
      const keep = [state.activities,state.settings,VitalArcPlan.can], H = 3600000;
      const lift = (hours,map,more) => ({activity_id:9000+hours,activity_type:"strength_training",start_time_local:new Date(Date.now()-hours*H).toISOString(),duration_seconds:1800,muscle_heatmap:map,...more});
      const old = [lift(400,{"Göğüs":90,"Ön Kol":80}),lift(450,{"Göğüs":90})];
      const next = acts => { state.activities = acts; return VitalArcSport.recovery()?.bestRot?.id; };
      try {
        state.settings = {...state.settings,strength_plan:null};
        check(next([{...state.activities[0],start_time_local:new Date(Date.now()-90*H).toISOString()}])===undefined && VitalArcSport.recovery()===null,"Kuvvet kaydı olmayana bölge önerilmez");
        check(next([lift(60,{"Göğüs":90}),lift(80,{Omuz:90})])===undefined && VitalArcSport.recovery().last.Omuz>0,"Seyrek kuvvette öneri yok, son çalışma var");
        check(next([lift(60,{"Göğüs":90,"Ön Kol":80}),lift(90,{Omuz:90,"Sırt":88}),lift(100,{Core:86}),lift(500,{Bacak:90})])==="core_legs","En uzun süredir çalışmayan bölge");
        check(next([lift(20,{Bacak:90}),lift(60,{"Göğüs":90,"Ön Kol":80}),lift(90,{Omuz:90,"Sırt":88}),lift(100,{Core:86})])==="shoulders_back","Bir kası dinlenmeyen bölge önerilmez");
        check(next([lift(20,{Omuz:90,Core:90,"Ön Kol":90}),lift(60,{"Göğüs":90}),...old])===undefined,"Hazır bölge yoksa öneri yok");
        check(next([lift(20,{}),lift(60,{"Göğüs":90,"Ön Kol":80}),...old])===undefined && VitalArcSport.recovery().unclear,"Bölgesi bilinmeyen yeni seansta öneri yok");
        check(next([lift(20,{},{session_comparison:{plan_muscles:["Göğüs","Ön Kol"]}}),lift(90,{Omuz:90}),...old])==="shoulders_back","Planla kaydedilen seans");
        const step = type => ({activity_id:8000,activity_type:type,start_time_local:new Date(Date.now()-5*H).toISOString(),muscle_heatmap:{Bacak:90}});
        const legs = [lift(90,{Core:86,Bacak:90}),lift(60,{"Göğüs":90,"Ön Kol":80,Omuz:80}),...old];
        check(next([step("walking"),...legs])==="core_legs" && next([step("running"),...legs])!=="core_legs","Yürüyüş bacağı yormaz, koşu yorar");
        check(getTodayStepsData().wk && "bestRot" in getTodayStepsData().wk,"Bugünün planı aynı öneriyi okur");
        VitalArcPlan.can = ()=>false;
        check(getTodayStepsData().wk===null,"Üyelik sınırı");
      } finally { [state.activities,state.settings,VitalArcPlan.can] = keep; }
    }
    // v564 · Özet satırları, ayrıntı sayfaları ve geri dönüş
    {
      const keep = [state.activities,state.settings,state.biometrics,VitalArcPlan.can,Date], H = 3600000, monday = getMondayOfWeekIso(today), box = q("#fs-workouts");
      // Perşembe 15:00, İstanbul
      const thursday = Date.parse(shiftIsoDate(monday,3)+"T15:00:00+03:00"), iso = n => shiftIsoDate(monday,n);
      window.Date = class extends keep[4] { constructor(...a) { super(...(a.length ? a : [thursday])); } static now() { return thursday; } };
      const run = (n,load,more) => ({activity_id:7000+n,activity_type:"running",activity_name:"Koşu "+n,source_app:"garmin",start_time_local:iso(n)+"T18:00:00+03:00",duration_seconds:3000,training_load:load,...more});
      const row = name => [...box.querySelectorAll(".mp-rows > *")].find(e=>e.textContent.startsWith(name));
      const show = acts => { state.activities = acts.sort((a,b)=>Date.parse(b.start_time_local)-Date.parse(a.start_time_local)); switchWorkoutSubTab("overview"); return row("Antrenman yükü")?.querySelector("small").textContent; };
      const past = [run(-7,100),run(-14,100),run(-21,100),run(-30,10),run(-2,900),run(-9,900)]; // hafta sonları aynı günlere girmez
      try {
        state.settings = {...state.settings,strength_plan:null};
        state.biometrics = Array.from({length:70},(_,i)=>({log_date:iso(3-i),readiness_score:82,steps:4000,sleep_seconds:27000,vo2_max:i<20 ? 44 : 42}));
        check(show([run(0,110),...past])==="Her zamanki düzeyinde" && show([run(0,130),...past])==="Her zamankinden yüksek" && show([run(0,70),...past])==="Her zamankinden düşük","Yük aynı günlerle karşılaştırılır");
        check(show([run(0,110),run(-7,20),...past.slice(1)])==="Her zamanki düzeyinde" && show([run(0,110),run(-7,350),...past.slice(1)])==="Her zamanki düzeyinde","Tek sakin ya da ağır hafta yorumu değiştirmez");
        check(show([run(0,130),run(-7,120),run(-14,80)])==="Her zamankinden yüksek","İki haftalık geçmiş");
        show([run(0,110),{...run(1,null),activity_type:"meditation",duration_seconds:600}]);
        check(box.querySelector(".fs-week small").textContent==="Bu hafta · 1 seans 50 dk · zihin 10 dk" && box.querySelector(".fs-number").textContent.startsWith("1 sa"),"Haftalık süre açıklaması "+box.querySelector(".fs-week small").textContent);
        show([{...run(1,null),activity_type:"meditation",duration_seconds:600}]);
        check(box.querySelector(".fs-week small").textContent==="Bu hafta · zihin","Yalnız zihin haftası");
        check(show([run(0,110),{...run(-7,null)},...past.slice(1)])==="Her zamanki düzeyinde" && (row("Antrenman yükü").click(),box.textContent.includes("süreyle karşılaştırıldı")),"Puansız seans varsa süre");
        check(show([run(0,110)])==="Bu hafta 110 puan" && row("Antrenman yükü").tagName==="DIV","Kısa geçmişte yorum yok");
        check(show(past)==="Bu hafta henüz seans yok","Boş hafta");
        check(show([])===undefined && box.textContent.includes("Henüz seans yok"),"Kayıtsız hesap");
        show([run(0,110),...past]);
        check(row("Kondisyon").querySelector("small").textContent==="VO₂ Maks 44 · 10 haftada yükseldi" && !row("Kas toparlanması"),"Kondisyon, kuvvetsiz hesapta kas satırı yok");
        const plan = VitalArcTodaySteps.goal();
        check(row(plan.title) && box.textContent.includes(plan.why),"Bugün satırı planla aynı "+plan.title);
        q('[data-fs="day"][data-val="'+iso(0)+'"]').click();
        check(box.querySelectorAll(":scope > .fs-session").length===1 && box.textContent.includes("Koşu 0"),"Seçilen gün");
        check(box.querySelector(".fs-week").nextElementSibling.matches(".fs-group") && box.querySelector(".fs-session").getBoundingClientRect().top-box.querySelector(".fs-week").getBoundingClientRect().bottom<80,"Günün seansı hafta kartının hemen altında");
        q('.fs-group [data-fs="day"]').click();
        check(box.querySelectorAll(":scope > .fs-session").length===3,"Son üç seans");
        q('.fs-group [data-fs="history"]').click();
        check(state.workoutSubTab==="history","Tümü geçmişi açar");
        // Kas satırı ve durumlar: Çarşamba 20:00 omuz → cuma, salı 20:00 göğüs → bu akşam, salı 10:00 → hazır
        const lift = (n,hour,map) => ({...run(n,40),activity_id:7100+n*24+hour,activity_type:"strength_training",activity_name:"Kuvvet",start_time_local:iso(n)+"T"+hour+":00:00+03:00",muscle_heatmap:map});
        show([lift(2,20,{Omuz:90}),lift(1,20,{"Göğüs":90}),lift(1,10,{"Sırt":88,Core:86}),lift(-3,10,{Core:86})]);
        check(row("Kas toparlanması").querySelector("small").textContent==="Göğüs ve Omuz dinleniyor","Kas cümlesi");
        // Bölgesi bilinmeyen seansa yazılan genel harita gerçek bölge sayılmaz
        const vague = {"Göğüs":85,Omuz:82,"Sırt":80,"Ön Kol":78,Core:70}, real = {...state};
        for (const days of [[2,1,0,-1],[-4,-6,-8,-10]]) {
          show(days.map(n=>lift(n,10,vague)));
          check(!row("Kas toparlanması") && !VitalArcSport.recovery(),"Genel harita kas satırı çıkarmaz "+days[0]);
          switchWorkoutSubTab("plan");
          check(box.textContent.includes("bölgesi belli kuvvet kaydın yok") && !box.querySelector(".fs-plan-map"),"Genel haritada boş sayfa");
        }
        show([lift(2,10,vague),...[-4,-6,-8].map(n=>lift(n,10,{Core:86}))]);
        check(row("Kas toparlanması").textContent.includes("çalışan bölge kayıtlı değil") && !VitalArcSport.recovery().bestRot,"Son seans belirsizse öneri yok");
        show([...[-3,-5].map(n=>lift(n,10,vague)),...[-4,-6,-8].map(n=>lift(n,10,{Core:86}))]);
        check(!VitalArcSport.recovery().bestRot,"Belirsiz seans dört seans eşiğine sayılmaz");
        state.activities[0].session_comparison = {plan_muscles:["Göğüs"]};
        check(VitalArcSport.recovery().last["Göğüs"] && !VitalArcSport.recovery().last.Omuz,"Planla kayıtta yalnız planın kasları");
        show(real.activities);
        window.scrollTo(0,150);
        const y = scrollY;
        row("Kas toparlanması").click();
        const labels = [...box.querySelectorAll("b[data-state]")].map(b=>b.textContent+":"+b.parentElement.querySelector("span").firstChild.textContent).join("|");
        check(labels==="Hazır:Sırt ve Karın|Bu akşam:Göğüs|Yarın:Omuz|Kayıt yok:Ön Kol ve Bacak","Kas durumları "+labels);
        check(!box.textContent.includes("%") && q("#wk-sub-nav").classList.contains("hidden") && scrollY===0,"Yüzdesiz ayrıntı sayfası");
        selectMuscle("Core",0,"recovery");
        check(q(".fs-plan-map output").textContent==="Karın · Hazır","Haritada durum");
        check(q('[data-fs="preset"][data-val="core_legs"]'),"Planla kayıt");
        check(VitalArcSport.back() && state.workoutSubTab==="overview" && scrollY===y && !q("#wk-sub-nav").classList.contains("hidden") && !VitalArcSport.back(),"Geri tuşu özete ve aynı yere döner");
        state.settings = {...state.settings,goals:{...state.settings.goals,active_week_min:200}};
        q(".fs-wk-goal").click();
        check(box.textContent.includes("/ 200") && box.textContent.includes("nabzının yükseldiği süre") && !box.textContent.includes("süreye bakar") && q('[data-fs="goal-settings"]'),"Hedefler sayfası");
        q("#fs-workouts .wd-back").click();
        applyAiSuggestedRotation();
        check(box.querySelector(".fs-title").textContent==="Kas toparlanması","YZ bağlantısı");
        VitalArcPlan.can = ()=>false;
        show([run(0,110),...past]);
        check(row("Antrenman yükü").textContent.includes("Bu hafta 110 puan") && row("Kondisyon").tagName==="DIV" && !row("Kas toparlanması"),"Temel paket");
      } finally { [state.activities,state.settings,state.biometrics,VitalArcPlan.can,window.Date] = keep; }
    }
    switchWorkoutSubTab("overview");
    const before = {...state};
    applyHydrationRows([{log_date:today,activity_id:10,amount_ml:250},{log_date:today,amount_ml:300}]);
    VitalArcSport.water(state.activities[0]);
    check(q("#rehydration-daily-badge").textContent.includes("550 ml") && q("#rehydration-panel strong").textContent==="250 ml","Su bir kez sayılır");
    Object.assign(state,before);
    state.sessionWater = before.sessionWater;
    state.settings = {...state.settings,device_brand:"samsung"};
    VitalArcPlan.can = ()=>false;
    check(!dailySummaryCards(state.biometrics[0]) && !sessionSummaryCard(state.activities[0]) && !reactionCards(),"Üyelik sınırı");
    renderWorkouts();
    check(!q("#fs-workouts").textContent.includes("77 / 100"),"Desteksiz hazırlık");
    switchWorkoutSubTab("plan");
    check(!q("[data-fs=preset]"),"Temel plan");
    switchCeoMode("daily");
    check(!q("[data-fs=coach]") && q("#rep-summary").textContent.includes("5:00 /km"),"Gün ve paket");
    VitalArcPlan.can = key=>key==="daily_ai";
    renderReportSummary();
    check(document.querySelectorAll("[data-fs=coach]").length===1,"Plus");
    VitalArcPlan.can = ()=>true;
    renderReportSummary();
    check(document.querySelectorAll("[data-fs=coach]").length===2,"Pro");
    for (const b of document.querySelectorAll("[data-fs=coach]")) {
      b.click();
      check(q("#fs-coach-panel #"+b.dataset.val),"Koç paneli "+b.dataset.val);
    }
    const keepBio = state.biometrics;
    state.biometrics = [{log_date:today,readiness_score:58,rhr:53,red_flags:[{metric:"RHR",severity:"WARN",value:53,threshold:51}],
      ai_daily_brief:{headline:"Başlık",morning_coach_note:"Günaydın! Dün gece uykun kısa kaldı ve nabzın biraz yüksek.",strength_prescription:"Ağır setleri ertele. Ek cümle.",evening_walk_plan:"Hava iyi. 30 dk yürüyüş uygun."}},
      ...[1,2,3].map(i=>({log_date:shiftIsoDate(today,-i),rhr:50}))];
    renderReportSummary();
    const top = q("#rep-summary"), rowOf = name => [...top.querySelectorAll(".mp-rows > *")].find(x=>x.querySelector("span")?.firstChild.textContent===name);
    check(top.textContent.includes("Sabah raporu") && top.querySelector(".fs-ready b").textContent==="58" && top.querySelector(".rp-say").textContent==="Dinlenik nabzın yüksekti.","Sabah raporu");
    check(rowOf("Dinlenik nabız").textContent.includes("Her zamankinden 3 bpm yüksek") && rowOf("Dinlenik nabız").querySelector("[data-tone=low]") && !rowOf("Uyku") && !rowOf("HRV"),"Yalnız ölçülen değer, nabızda yükseliş zayıf yön");
    check(rowOf("Başlık").textContent.includes("yapay zekâ") && rowOf("Başlık").textContent.includes("uykun kısa kaldı") && !top.textContent.includes("Ağır setleri"),"Koç notu ayrı bölümde, ikinci öneri yok");
    check(rowOf(VitalArcTodaySteps.goal().title),"Raporun adımı Bugün planıyla aynı");
    renderDashboard();
    check([...document.querySelectorAll("#baseline-cards .corridor-title")].map(x=>x.textContent).join()==="Dinlenik Nabız","Ölçülmeyen değere Normal yazılmaz");
    top.querySelector("[data-fs=alerts]").click();
    check(!q("#alerts-drawer").classList.contains("hidden"),"Sabah raporundan ikaz");
    q("#alerts-drawer").classList.add("hidden");
    VitalArcPlan.can = ()=>false;
    renderReportSummary();
    check(!rowOf("Başlık") && !q("[data-fs=coach]") && q("#rep-summary .fs-ready") && rowOf(VitalArcTodaySteps.goal().title),"Temel sabah raporu");
    VitalArcPlan.can = ()=>true;
    {
      const NativeDate = Date, keepNow = [state.activities,state.weekly,state.settings];
      window.Date = class extends NativeDate { constructor(...a) { super(...(a.length ? a : ["2026-12-17T14:00:00+03:00"])); } static now() { return +new NativeDate("2026-12-17T14:00:00+03:00"); } };
      const at = i => shiftIsoDate("2026-12-17",-i);
      // Perşembe öğleni: bu hafta uyku 8 sa, geçen hafta 7 sa. Bugünün adımı henüz 900.
      state.activities = [];
      state.settings = {...state.settings,goals:{steps_daily:8000}};
      state.biometrics = Array.from({length:14},(_,i)=>({log_date:at(i),steps:i ? 9000 : 900,sleep_seconds:i<4 ? 28800 : 25200,rhr:i<4 ? 50 : 55,hrv_nightly_avg:60}));
      state.weekly = {week_start_date:"2026-12-07",weather_forecast_7d:[{date:"2026-12-07"}],cardio_vs_strength:{goal_scorecard:[{goal:"Haftalık 25+ km Yürüyüş/Koşu",target:"25.0 km",actual:"14.2 km",status:"WARN"},{goal:"Gece HRV >= 59 ms",target:"59 ms",actual:"60 ms",status:"PASS"}]},ai_executive_summary:"Eski hafta",weekly_schedule:[{day:"Pazartesi",intensity:"Orta",focus:"Yürüyüş",plan:"30 dk"}],wow_deltas:{hrv_avg_ms:60,strength_sessions:0,strength_delta:-2,rhr_avg_bpm:55,rhr_delta_bpm:-1.5,distance_km:14.2}};
      await switchCeoMode("weekly");
      check(rowOf("Adım").textContent.includes("9.000") && rowOf("Adım").textContent.includes("benzer"),"Yarım gün ortalamayı düşürmez");
      check(q(".rp-say").textContent==="Uykun uzadı ve dinlenik nabzın düştü." && rowOf("Dinlenik nabız").querySelector("[data-tone=good]"),"Nabızda düşüş iyi yön "+q(".rp-say").textContent);
      check(rowOf("Uyku").textContent.includes("Geçen haftadan 1 sa uzun") && q(".rp-top .fs-ready").textContent==="3hareketli gün" && document.querySelectorAll(".rp-days .is-next").length===3,"Hafta özeti ve kalan günler");
      check(q("#weekly-date-label").textContent.includes("Değerler 01.12.2026 – 07.12.2026 arasına ait.") && q("#ufuk-week-pair p").textContent.startsWith("01.12.2026 – 07.12.2026"),"Değerler ve grafik aynı 7 gün "+q("#ufuk-week-pair p").textContent);
      const goalRows = [...document.querySelectorAll("#weekly-scorecard .mp-rows > *")];
      check(goalRows.length===2 && goalRows[0].textContent==="Haftalık 25+ km Yürüyüş/KoşuHedef 25,0 km14,2 kmEksik" && goalRows[1].textContent.endsWith("60 msTamam"),"Haftalık hedefler");
      check(!q("#weekly-schedule-cards").childElementCount,"Geçen haftanın planı gösterilmez");
      check(!q("#rep-summary").textContent.includes("Eski hafta") && q("#weekly-date-label").textContent.includes("07.12.2026") && q("#weekly-date-label").textContent.includes("Bu haftanın raporu henüz yok"),"Eski rapor kendi haftasıyla anılır");
      const cards = q("#weekly-wow-grid").textContent;
      check(cards.includes("14,2 km") && cards.includes("0 seans") && cards.includes("-2 seans") && cards.includes("-1,5 atım/dk") && !cards.includes("Hazırlık") && !cards.includes("+0"),"Eksik fark sıfır yazılmaz");
      state.biometrics = state.biometrics.map(r=>({...r,sleep_seconds:25200,rhr:55}));
      await switchCeoMode("weekly");
      check(q(".rp-say").textContent==="Değerlerin geçen haftayla benzer.","Küçük fark yorumlanmaz");
      // Kısa gecede yapay zekânın "uykun harika" gerekçesi raporun ve ölçümün yanında yinelenmez; Bugün planı onu yazmayı sürdürür.
      const lockKeys = () => Object.keys(localStorage).filter(k=>k.startsWith("va_plan:")), locks = lockKeys().map(k=>[k,localStorage.getItem(k)]);
      lockKeys().forEach(k=>localStorage.removeItem(k));
      state.biometrics[0] = {...state.biometrics[0],sleep_seconds:18000,readiness_score:84,ai_daily_brief:{headline:"Başlık",plan:{kind:"walk",minutes:30,why:"Uyku kaliten harika."}}};
      await switchCeoMode("daily");
      const today30 = VitalArcTodaySteps.goal();
      check(today30.why==="Uyku kaliten harika." && today30.goal>10 && rowOf(today30.title).querySelector("small").textContent===today30.alt && today30.alt && !q("#rep-summary").textContent.includes("harika"),"Raporda yapay zekâ gerekçesi yok "+rowOf(today30.title)?.textContent);
      lockKeys().forEach(k=>localStorage.removeItem(k));
      locks.forEach(([k,v])=>localStorage.setItem(k,v));
      state.biometrics = state.biometrics.slice(0,1);
      await switchCeoMode("weekly");
      check(q(".rp-say").textContent==="Geçen haftayla karşılaştıracak kadar kayıt yok." && !rowOf("Uyku").querySelector("small") && !q("#rep-summary [data-tone]"),"Önceki hafta yoksa kıyas yok");
      // Dönemin ilk günleri: geçmiş tam, karşılaştırma henüz erken.
      const on = iso => { window.Date = class extends NativeDate { constructor(...a) { super(...(a.length ? a : [iso+"T10:00:00+03:00"])); } static now() { return +new NativeDate(iso+"T10:00:00+03:00"); } };
        state.biometrics = Array.from({length:45},(_,i)=>({log_date:shiftIsoDate(iso,-i),steps:9000,sleep_seconds:25200,rhr:55})); };
      for (const [iso,mode,word] of [["2026-12-14","weekly","Hafta"],["2026-12-01","monthly","Ay"]]) {
        on(iso);
        await switchCeoMode(mode);
        check(q(".rp-say").textContent===word+" yeni başladı. Karşılaştırma üç günlük kayıttan sonra gelir.",word+" başı "+q(".rp-say").textContent);
      }
      // Gecenin tonunu hedef belirler (hedef 7,5 sa).
      state.settings = {...state.settings,goals:{sleep_target_hours:7.5}};
      for (const [night,usual,note,tone,sentence] of [
        [22200,20400,"Her zamankinden 30 dk uzun, hedefinin altında",null,"Uykun her zamankinden uzundu."],
        [28800,30600,"Her zamankinden 30 dk kısa",null,"Uykun her zamankinden kısaydı."],
        [28800,25200,"Her zamankinden 1 sa uzun","good","Uykun her zamankinden uzundu."],
        [21600,25200,"Her zamankinden 1 sa kısa, hedefinin altında","low","Uykun her zamankinden kısaydı."]]) {
        state.biometrics = Array.from({length:8},(_,i)=>({log_date:shiftIsoDate("2026-12-01",-i),sleep_seconds:i ? usual : night}));
        await switchCeoMode("daily");
        const small = rowOf("Uyku").querySelector("small");
        check(small.textContent===note && (small.dataset.tone || null)===tone && q(".rp-say").textContent===sentence,"Gece ve hedef "+small.textContent+" "+small.dataset.tone+" "+q(".rp-say").textContent);
      }
      window.Date = NativeDate;
      [state.activities,state.weekly,state.settings] = keepNow;
      state.ceoMode = "daily";
    }
    state.biometrics = keepBio;
    renderReportSummary();
    switchCeoMode("daily");
    const keepBioU = state.biometrics, keepActU = state.activities, keepModeU = state.ceoMode;
    const t0 = getIstanbulTodayIso();
    const loadAnnual = loadAnnualReport;
    loadAnnualReport = async () => ({end:t0,from:t0.slice(0,4)+"-01-01",start:shiftIsoDate(t0,-365),until:shiftIsoDate(t0,-365),
      days:state.biometrics,previous:[],acts:state.activities});
    const nights = Array.from({length:16},(_,i)=>({ log_date: shiftIsoDate(t0, -1-i), sleep_seconds: i%2 ? 25200 : 28800, steps: i%2 ? 12000 : 4000 }));
    state.biometrics = nights;
    state.activities = [
      { activity_id: 901, activity_type: "walking", activity_name: "Yürüyüş", start_time_local: shiftIsoDate(t0, -2) + "T10:00:00+03:00", duration_seconds: 2400, source_app: "garmin" },
      { activity_id: 902, activity_type: "walking", activity_name: "Yürüyüş", start_time_local: shiftIsoDate(t0, -5) + "T18:00:00+03:00", duration_seconds: 1800, source_app: "com.sec.android.app.shealth" },
    ];
    for (const theme of ["weather_sunny", "classic"]) {
      document.documentElement.dataset.theme = theme;
      switchCeoMode("daily");
      const ev = q('[data-ufuk-prop="113"]');
      check(ev && ev.textContent.includes("Hareketli günlerin gecesinde ortalama") && ev.textContent.includes("birinin ötekine yol açtığını göstermez") && ev.querySelector(".ufuk-ev-acc"), "Ufuk 113 dolu " + theme);
      check(document.documentElement.scrollWidth <= innerWidth, "Ufuk 113 taşma " + theme);
      await switchCeoMode("yearly");
      const yr = q('[data-ufuk-prop="115"]');
      check(yr && yr.textContent.includes("En hareketli ay") && yr.textContent.includes("En uzun seri") && yr.textContent.includes("Yürüyüş") && yr.querySelectorAll(".ufuk-yr-col").length === 12, "Ufuk 115 dolu " + theme);
      check(document.documentElement.scrollWidth <= innerWidth, "Ufuk 115 taşma " + theme);
    }
    // Adım hedefi tutan günler arasındaki antrenman günü seriyi bölmez; günlük hareket sayılmaz.
    const goalDay = getUserGoals().stepsBase, gym = {activity_id:903,activity_type:"strength_training",activity_name:"Kuvvet",start_time_local:shiftIsoDate(t0,-3)+"T10:00:00+03:00",duration_seconds:2400,source_app:"garmin"};
    state.biometrics = [1,2,3,4,5].map(i=>({log_date:shiftIsoDate(t0,-i),steps:i===3 ? 500 : goalDay,sleep_seconds:25200}));
    for (const [acts,want] of [[[gym],"5 gün"],[[],"2 gün"]]) {
      state.activities = acts;
      await switchCeoMode("yearly");
      const streak = [...document.querySelectorAll(".ufuk-yr-stat")].find(x=>x.textContent.startsWith("En uzun seri"));
      check(streak.querySelector("strong").textContent===want && streak.querySelector("small").textContent==="Hareketli gün serisi","Seri takvimle aynı "+streak.textContent);
    }
    state.activities = [];
    state.biometrics = nights.slice(0, 13);
    switchCeoMode("daily");
    check(!q('[data-ufuk-prop="113"]'), "Az geceyle bulgu yazılmaz");
    state.biometrics = nights.map(r => ({ ...r, sleep_seconds: 25200 + r.steps / 40 }));
    switchCeoMode("daily");
    check(!q('[data-ufuk-prop="113"]'), "Birkaç dakikalık fark bulgu değildir");
    [state.biometrics, state.activities, state.ceoMode] = [keepBioU, keepActU, keepModeU];
    switchCeoMode("daily");
    for (const mode of ["weekly","monthly","yearly","daily"]) {
      await switchCeoMode(mode);
      check(q("#rep-details .coach-chat-box") && q("#rep-details #ai-daily-insight-card"),"Koç dönüşü");
      check(q("#rep-summary").textContent.includes("50 dk"),"Dönem "+mode);
    }
    loadAnnualReport = loadAnnual;
    const profile = window.__VA_SETTINGS;
    window.__VA_SETTINGS = state.settings;
    apiCall = async payload=>({ok:true,json:async()=>({report:{prev_age:30,new_age:31,period_start:"2025-12-15",period_end:"2026-12-14",note:payload.fresh?"Örnek yıl":"",stats:{
      data_days:10,data_from:"2026-12-05",data_to:"2026-12-14",activity_count:3,total_km:18,total_hours:2,rhr_start:66,rhr_end:64,top_activity_type:{type:"running",count:2}}}})});
    q("[data-zodiac-action=report]").click();
    await new Promise(resolve=>setTimeout(resolve,0));
    const year = q("#age-report-body").textContent;
    check(q(".age-season strong")?.textContent==="31 yaşındasın","Yaş özeti");
    check(year.includes("Örnek yıl") && year.includes("Anılar") && !year.includes("Dinlenik nabız"),"Yaş raporu");
    q("#age-report-modal [data-zodiac-close=btn]").click();
    window.__VA_SETTINGS = profile;
    const calls = [];
    apiCall = async payload=>{
      calls.push(payload);
      return {json:async()=>payload.action==="undoFreshWorkout"?{ok:true}:payload.separate?
        {ok:true,activity:{...payload,activity_id:20,source_app:"manual",activity_name:"Test",duration_seconds:1800}}:
        {ok:false,conflict:true,overlaps:[state.activities[0]]}};
    };
    openWorkoutModalPreset(getStrengthPlan()[0].id);
    const form = d.querySelector("form"), f = form.elements;
    f.minutes.value="30"; f.start.value="23:59"; f.km.value="5"; f.sets.value="3";
    form.dispatchEvent(new Event("input"));
    check(!form.checkValidity(),"Gelecek");
    f.date.value=shiftIsoDate(getIstanbulTodayIso(),-2); // -1 gün 23:59 + 30 dk, 00:00–00:29 arasında geleceğe düşer
    form.dispatchEvent(new Event("input"));
    const tick = ()=>new Promise(resolve=>setTimeout(resolve,0));
    form.requestSubmit();
    await tick();
    check(calls[0].distance_km===null && calls[0].total_sets===3 && calls[0].avg_hr===null && calls[0].plan_muscles.length,"Kuvvet");
    check(d.textContent.includes("Çakışan") && state.activities.length===2,"Çakışma");
    form.requestSubmit();
    await tick();
    check(calls[1].separate && state.activities.length===3,"Ayrı kayıt");
    q("#fs-dialog [data-fs=undo]").click();
    await tick();
    check(state.activities.length===2,"Geri alma");
    d.close();
    const keepFromR = sb.from;
    const waitTick = (ms = 20) => new Promise(r => setTimeout(r, ms));
    const checkR = (v, n) => { if (!v) throw Error(n); };
    checkR(window.getActivityRoutePoints({ route_preview: [], time_series: { route: [{ lat: 41.02, lon: 29.10 }, { lat: 0, lon: 0 }, { latitude: 41.03, longitude: 29.11 }] } })?.length === 2, "Rota yedeği ve (0,0) eleme");
    checkR(window.renderMiniRouteSvg([{ lat: 41.02, lon: 29.10 }, { lat: 41.03, lon: 29.11 }], { edge: true }).includes("ufuk-route-edge"), "Nesne nokta mini SVG");
    checkR(!window.renderMiniRouteSvg([[0, 0], [0, 0]], { edge: true }), "Sıfır nokta mini SVG boş");

    const dbReqIds = [];
    const bfReqIds = [];
    let seriesRequests = 0;
    sb.from = () => ({
      select() { return this; },
      eq() { return this; },
      maybeSingle() { return Promise.resolve({ data: { time_series: { hr: [null,null] }, splits: {items:[]} } }); },
      in(_k, ids) {
        dbReqIds.push(...ids);
        return Promise.resolve({
          data: ids.map(id => id === 951
            ? { activity_id: 951, time_series: { route: [[41.021, 29.101], [41.026, 29.108], [41.031, 29.114]] } }
            : { activity_id: id, time_series: null }),
          error: null,
        });
      },
    });
    apiCall = async payload => {
      if (payload.action === "backfillActivityRoutes") {
        if (payload.include_series) {
          seriesRequests++;
          return { ok:true, json:async()=>({ok:true, recovered:{952:{time_series:{
            fit_checked:true, labels:["0:00","1:00","2:00"], hr:[100,110,120], cadence:[90,100,110], elevation_m:[10,14,12]
          }}}}) };
        }
        bfReqIds.push(...payload.activity_ids);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            routes: { 952: [[41.020, 29.100], [41.025, 29.106], [41.030, 29.112]] },
          }),
        };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    const rDate = shiftIsoDate(getIstanbulTodayIso(), -1) + "T12:00:00+03:00";
    state.activities = [
      { activity_id: 951, activity_type: "walking", activity_name: "DB Yedek Yürüyüş", source_app: "garmin", start_time_local: rDate, duration_seconds: 2400, distance_meters: 4200, start_lat: 41.021, start_lon: 29.101, route_preview: null },
      { activity_id: 952, activity_type: "walking", activity_name: "Motor Yedek Yürüyüş", source_app: "garmin", start_time_local: rDate, duration_seconds: 2600, distance_meters: 4500, start_lat: 41.020, start_lon: 29.100, route_preview: null },
      { activity_id: 953, activity_type: "indoor_rowing", activity_name: "Kapalı Kürek", source_app: "garmin", start_time_local: rDate, duration_seconds: 1200, distance_meters: 2500, route_preview: null },
      { activity_id: 954, activity_type: "walking", activity_name: "Manuel Yürüyüş", source_app: "manual", start_time_local: rDate, duration_seconds: 1800, distance_meters: 3000, start_lat: 41.02, start_lon: 29.1, route_preview: null },
    ];
    window.openProfileTab("workouts");
    switchWorkoutSubTab("history");
    await waitTick(30);
    checkR(dbReqIds.includes(951) && dbReqIds.includes(952), "DB kurtarma adayları");
    checkR(!dbReqIds.includes(953) && !dbReqIds.includes(954) && !bfReqIds.includes(953) && !bfReqIds.includes(954), "Kapalı/manuel hariç");
    checkR(bfReqIds.includes(952) && !bfReqIds.includes(951), "Motor yalnız DB'de bulunmayanı ister");
    checkR(document.querySelectorAll("#fs-workouts .fs-session.has-route").length === 2, "Ön yüz kurtarma sonrası 2 kenar rota");
    const recoveredAct = state.activities.find(a => a.activity_id === 952);
    checkR(recoveredAct && recoveredAct.time_series === undefined, "Backfill sonrası time_series tazeleme için temizlenir");
    state.selectedActivityId = 952;
    state.workoutViewMode = "detail";
    renderWorkouts();
    checkR(!document.getElementById("wk-map-card").classList.contains("hidden"), "Detay ekranı route_preview yedeği ile haritayı gösterir");
    checkR(document.getElementById("btn-map-size").offsetWidth >= 44, "Detay harita düğmesi kurtarılmış rotada görünür");
    await waitTick(30);
    checkR(seriesRequests === 1 && recoveredAct.time_series?.hr?.length === 3, "Rota varken eksik grafik bir kez kurtarılır");
    const plotted = key => {
      document.querySelector(`#wd-seg [data-val="${key}"]`).click();
      return document.querySelector("#wd-area .wd-line").getAttribute("d").split("L").length === 3 && document.getElementById("wd-now").textContent;
    };
    checkR(!document.getElementById("wk-series-card").classList.contains("hidden") &&
      plotted("hr") === "110 bpm" && plotted("cadence") === "100 adım/dk", "Nabız ve kadans grafiği çizildi");
    checkR(plotted("elevation_m") === "14 m", "Rakım grafiği çizildi");
    closeWorkoutDetail();

    // Health Connect exercise_routes izin satırı
    const keepDiagFn = window.VitalArcHealthConnect?.diagnoseAsync;
    const keepStatusFn = window.VitalArcHealthConnect?.getStatusJson;
    const keepIsHcFn = window.VitalArcHC.isHealthConnectUser;
    const keepHcKey = `vitalarc_hc_diag_${state.auth.userId}`;
    const keepHcLs = localStorage.getItem(keepHcKey);
    const keepHcSettings = state.settings;
    let fakeDiagPayload = {
      types: { exercise: { granted: true, count: 2 }, exercise_routes: { granted: false, count: 0, consent_required: 2 } },
    };
    try {
      window.VitalArcHealthConnect = {
        ...(window.VitalArcHealthConnect || {}),
        diagnoseAsync(cbId) {
          setTimeout(() => window.VitalArcHcDiag.onNativeDiagResult(cbId, JSON.stringify(fakeDiagPayload), null), 0);
        },
        getStatusJson: () => JSON.stringify({ granted_count: 3 }),
      };
      window.VitalArcHC.isHealthConnectUser = () => true;
      state.settings = { ...(state.settings || {}), device_brand: "samsung" };
      await window.VitalArcHcDiag.run();
      const closedHtml = window.VitalArcHcDiag.permRowHtml("exercise,exercise_routes");
      checkR(closedHtml.includes("Antrenman rotaları"), "HC exercise_routes kapalıyken izin satırı");
      fakeDiagPayload = {
        types: { exercise: { granted: true, count: 2 }, exercise_routes: { granted: true, count: 2, consent_required: 0 } },
      };
      await window.VitalArcHcDiag.run();
      checkR(!window.VitalArcHcDiag.permRowHtml("exercise,exercise_routes"), "HC exercise_routes açıkken satır yok");
    } finally {
      window.VitalArcHC.isHealthConnectUser = keepIsHcFn;
      state.settings = keepHcSettings;
      if (keepHcLs == null) localStorage.removeItem(keepHcKey);
      else localStorage.setItem(keepHcKey, keepHcLs);
      if (keepDiagFn) window.VitalArcHealthConnect.diagnoseAsync = keepDiagFn;
      else if (window.VitalArcHealthConnect) delete window.VitalArcHealthConnect.diagnoseAsync;
      if (keepStatusFn) window.VitalArcHealthConnect.getStatusJson = keepStatusFn;
      else if (window.VitalArcHealthConnect) delete window.VitalArcHealthConnect.getStatusJson;
    }

    // HTTP 400 (Edge dağıtılmamış) sessizce durmalı
    let errCalls = 0;
    apiCall = async payload => {
      if (payload.action === "backfillActivityRoutes") {
        errCalls++;
        return { ok: false, status: 400, json: async () => ({ ok: false, error: "Bilinmeyen action" }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    };
    state.activities = [
      { activity_id: 961, activity_type: "walking", activity_name: "Sessiz 400", source_app: "garmin", start_time_local: rDate, duration_seconds: 2100, distance_meters: 3500, start_lat: 41.02, start_lon: 29.1, route_preview: null },
      { activity_id: 962, activity_type: "walking", activity_name: "Sessiz 400-2", source_app: "garmin", start_time_local: rDate, duration_seconds: 2100, distance_meters: 3500, start_lat: 41.02, start_lon: 29.1, route_preview: null },
    ];
    switchWorkoutSubTab("history");
    await waitTick(30);
    window.ensureMissingRoutePreviews([{ activity_id: 963, activity_type: "walking", source_app: "garmin", distance_meters: 3500, start_lat: 41.02, start_lon: 29.1, route_preview: null }]);
    await waitTick(30);
    checkR(errCalls === 1, "HTTP 400 sonrası sessizce durur");
    sb.from = keepFromR;

    [state.activities,state.settings,state.biometrics,VitalArcPlan.can,apiCall,state.integration] = window.sportBackup;
    delete window.sportBackup;
    state.selectedActivityId = null;
    state.workoutSubTab = "overview";
    VitalArcSport.reset();
    window.openProfileTab("dashboard");
    renderDashboard();
  });
  await detail(page);
  await movement(page);
  console.log("Fresh spor ve analiz kontrolleri geçti.");
};

// Antrenman ayrıntısı: kişisel karşılaştırma, grafikte gezinme, branşa göre içerik, üyelik sınırı ve taşma.
async function detail(page) {
  await page.setViewportSize({width:412,height:844});
  await page.evaluate(async()=>{
    window.detailBackup = [state.activities,state.biometrics,VitalArcPlan.can];
    const q = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)];
    const check = (v,name)=>{ if (!v) throw Error("Antrenman ayrıntısı · "+name); };
    const shown = id=>!document.getElementById(id).classList.contains("hidden");
    const wait = ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const today = getIstanbulTodayIso(), ago = n=>shiftIsoDate(today,-n);
    const walk = (id,days,km,more)=>({activity_id:id,activity_type:"walking",activity_name:"Yürüyüş "+id,source_app:"garmin",
      start_time_local:ago(days)+"T18:00:00+03:00",duration_seconds:km*600,distance_meters:km*1000,avg_hr:110,max_hr:140,calories:200,
      time_series:{fit_checked:true},splits:{items:[]},route_preview:null,...more});
    const minutes = Array.from({length:21},(_,i)=>i);
    state.activities = [
      {...walk(712,0,1),activity_type:"breathwork",distance_meters:0,calories:0,muscle_heatmap:{Core:20},hr_zones:[{zone:"Z1",seconds:600,pct:100}],
        time_series:{labels:minutes.map(i=>i+":00"),hr:minutes.map(i=>i<10 ? 72 : 58)}},
      walk(701,2,4.2,{activity_name:"Örnek <em>yürüyüş</em>",aerobic_te:2.4,avg_cadence:110,hr_zones:[{zone:"Z2",seconds:1200,pct:100}],
        ai_post_workout_analysis:{summary:"Rahat <em>tempo</em>.",next_step:"Dinlen."},
        time_series:{labels:minutes.map(i=>i+":00"),hr:minutes.map(i=>i>7 && i<16 ? null : 100+i),
          route:minutes.map(i=>[41.02+i*.0004,29.1+(i%7)*.0006])},
        splits:{items:Array.from({length:14},(_,i)=>({dist_m:1000,pace_s_km:600-i,avg_hr:110,elev_gain:i}))}}),
      walk(702,3,3),walk(703,4,4),walk(704,5,5,{source_app:null}),walk(705,6,9,{source_app:"com.sec.android.app.shealth"}),walk(706,6,9,{source_app:"manual"}),
      walk(711,7,5,{activity_type:"running",source_app:"com.sec.android.app.shealth",hr_zones:[{zone:"Z3",seconds:1200,pct:100}],
        time_series:{labels:minutes.map(i=>i+" dk"),hr:minutes.map(i=>140+i)}}),
      walk(710,8,3,{activity_type:"strength_training",distance_meters:0,muscle_heatmap:{"Göğüs":90},exercise_sets:[
        {exercise:"INCLINE DUMBBELL BENCH PRESS",sets:3,reps:12,total_reps:36,weight_kg:15,volume_kg:540},
        {exercise:"Kendi <b>hareketim</b>",sets:2,reps:10,total_reps:20},{exercise:"DEADLIFT",sets:1},{exercise:"ROMANIAN DEADLIFT",sets:1}]}),
      walk(713,9,10,{activity_type:"cycling",avg_cadence:80,time_series:{route:minutes.map(i=>[41.02+i*.00138,29.12-i*.00126])}}),
      ...Array.from({length:12},(_,i)=>walk(720+i,20+i,2,{activity_type:"hiking"})),
    ];
    state.biometrics = Array.from({length:12},(_,i)=>({log_date:ago(i),steps:i ? 5000 : null,sleep_seconds:i===1 ? 27000 : 25200,rhr:i===1 ? 60 : 55,hrv_nightly_avg:50}));
    VitalArcPlan.can = ()=>true;
    window.openProfileTab("workouts");
    switchWorkoutSubTab("history");

    const text = s=>q(s)?.innerText.replace(/\s+/g," ") || "";
    check(text(".fs-sum .wd-figs")==="Mesafe 63,2 km Yürüyüş ve koşu Adım ≈ 4.620 1 seanstan hesaplandı Süre 12 sa 52 dk Bütün seanslar Enerji 4.200 kcal Bütün seanslar","bütün türlerin toplamı "+text(".fs-sum .wd-figs"));
    check(text(".fs-sum .fh-row")==="Gün boyu adım · 11 gün 55.000","günlük adımlar ayrı satırda "+text(".fs-sum .fh-row"));
    const groups = ()=>all("#fs-workouts > section:not(:first-child)");
    check(groups().length>=2 && groups().every(g=>g.querySelectorAll(".fs-session").length===parseInt(g.querySelector(".wd-head span").textContent)) &&
      all("#fs-workouts .fs-session").length===state.activities.length,"aylara bölünen liste");
    q('[data-fs="sport"][data-val="cycling"]').click();
    check(text(".fs-sum .wd-figs")==="Mesafe 10 km Süre 1 sa 40 dk Enerji 200 kcal" && !q(".fs-sum .fh-row"),"bisiklette adım yok "+text(".fs-sum .wd-figs"));
    q('[data-fs="sport"][data-val=""]').click();

    window.scrollTo(0,200);
    selectActivity(701);
    check(window.scrollY===0,"üstten açılır");
    check(q("#selected-act-title").textContent==="Örnek <em>yürüyüş</em>" && !q("#selected-act-title em,#selected-act-ai em"),"ad kaçışı");
    const figures = q("#selected-act-kpis").textContent;
    check(figures.includes("Genelde 4 km") && figures.includes("önceki 3 yürüyüş seansının ortancası"),"aynı tür ve kaynaktan genel değer");
    check(figures.includes("Adım≈\u00a04.620Dakikada 110") && !figures.includes("Kadans"),"kadanstan adım");
    check(q("#wd-around").textContent.includes("genelden 5 atım yüksekti") && all(".wd-nights tbody tr")[0].textContent==="Uyku7 sa 007 sa 307 sa 00","seans öncesi ve sonrası gece");
    check(all("#wk-splits-list .wd-km").length===10,"ilk on kilometre");
    q("#wk-splits-list .wd-more").click();
    check(all("#wk-splits-list .wd-km").length===14 && !q("#wk-splits-list .wd-more"),"tüm kilometreler");

    check(q("#wd-when").textContent==="Ortalama" && q("#wd-now").textContent==="110 bpm" && !shown("wd-seg"),"grafik özeti");
    check(q("#wd-area .wd-line").getAttribute("d").split("M").length===3,"veri boşluğu birleştirilmez");
    q("#wd-scrub").value = 11;
    q("#wd-scrub").dispatchEvent(new Event("input",{bubbles:true}));
    renderWorkouts();
    check(q("#wd-when").textContent==="7:00" && q("#wd-now").textContent==="107 bpm" && q("#wd-area").classList.contains("is-on"),"en yakın ölçüm, yenilemede korunur");
    for (let i=0; i<40 && !q("#activity-map .wd-here"); i++) await wait(50);
    check(q("#activity-map .wd-route") && q("#activity-map .wd-here"),"haritada aynı an");
    const flagged = ()=>{
      const [edge,flag,...tools] = ["#activity-map","#activity-map .wd-flag",".wd-map-tools",".leaflet-control-zoom"].map(s=>q(s).getBoundingClientRect());
      return flag.width===26 && flag.top>=edge.top && flag.left>=edge.left && flag.right<=edge.right &&
        tools.every(r=>flag.right<=r.left || flag.left>=r.right || flag.top>=r.bottom);
    };
    for (let i=0; i<40 && !flagged(); i++) await wait(50);
    check(flagged(),"bitiş bayrağı haritada, düğmelerin dışında");
    q("#wd-series-note").click();
    check(q("#wd-when").textContent==="Ortalama" && q("#wd-series-note").disabled && !q("#wd-area.is-on,#activity-map .wd-here"),"seçim kaldırılır");
    const tap = ()=>{
      const area = q("#wd-area"), r = area.getBoundingClientRect();
      for (const type of ["pointerdown","pointerup"]) area.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerId:7,pointerType:"touch",clientX:r.left+r.width*.1,clientY:r.top+20}));
      return area.classList.contains("is-on");
    };
    document.dispatchEvent(new Event("scroll"));
    check(!tap(),"kayan sayfayı durduran dokunuş seçmez");
    await wait(150);
    check(tap() && q("#wd-when").textContent==="2:00" && q("#wd-scrub").value==="2","dokunulan an");
    for (const wide of [true,false]) {
      q("#btn-map-size").click();
      check(q("#wk-map-card").classList.contains("is-wide")===wide && state.map.dragging.enabled()===wide &&
        q("#btn-map-size").getAttribute("aria-expanded")===String(wide),"harita boyutu "+wide);
    }

    q("#wd-recent button").click();
    check(q("#selected-act-title").textContent==="Yürüyüş 702" && !shown("wk-series-card") && shown("wd-recent"),"önceki seansa geçiş");
    closeWorkoutDetail();
    check(window.scrollY===200,"listede kalınan yer");
    selectActivity(701);
    check(text(".wd-all")==="Tüm yürüyüş seansların 6 seans · 34,2 km","aynı türün toplamı "+text(".wd-all"));
    q(".wd-all").click();
    check(state.workoutViewMode==="list" && window.scrollY===0 && q('[data-fs="sport"][data-val="walking"]').getAttribute("aria-pressed")==="true" &&
      text(".fs-sum .wd-figs").startsWith("Mesafe 34,2 km Adım ≈ 4.620") && all("#fs-workouts .fs-session").length===6,"seanstan toplama geçiş");
    check(text(".fs-sum .fh-row")==="Gün boyu adım · 6 gün 30.000","günlük adım toplamla aynı günleri sayar "+text(".fs-sum .fh-row"));
    q('[data-fs="sport"][data-val=""]').click();

    selectActivity(710);
    const moves = q("#strength-sets-table");
    check(moves.textContent.includes("Eğimli dambıl göğüs presi") && moves.textContent.includes("3 set × 12 · en ağır 15 kg") &&
      moves.textContent.includes("Kendi <b>hareketim</b>") && !moves.querySelector("strong b"),"hareket adları");
    check([...moves.querySelectorAll("strong")].slice(-2).map(x=>x.textContent).join()==="Deadlift,Romanian deadlift","aynı ada düşen hareketler ayrılır");
    check(shown("wk-muscle-card") && q(".wd-muscles").textContent==="Göğüs%90","bölgesi belli seansta kas yükü");
    const lift = state.activities.find(a=>a.activity_id===710), known = lift.muscle_heatmap;
    for (const map of [{"Göğüs":85,Omuz:82,"Sırt":80,"Ön Kol":78,Core:70},null]) {
      lift.muscle_heatmap = map;
      selectActivity(710);
      check(!shown("wk-muscle-card") && moves.textContent.includes("Romanian deadlift"),"bölgesi bilinmeyen seansta yalnız kas yükü çıkmaz");
    }
    lift.muscle_heatmap = known;
    const other = state.activities.find(a=>a.activity_id===702);
    for (const type of ["running","cycling","rowing","indoor_rowing","walking"]) {
      Object.assign(other,{activity_type:type,muscle_heatmap:{Bacak:71,Core:40,"Sırt":28}});
      selectActivity(702);
      check(!shown("wk-muscle-card") && q("#selected-act-kpis").textContent.includes("Süre"),"kuvvet dışında kas yükü çıkmaz: "+type);
    }
    delete other.muscle_heatmap;
    selectActivity(713);
    q("#btn-map-size").click();
    await wait(200);
    for (let i=0; i<40 && !flagged(); i++) await wait(50);
    check(flagged(),"büyük haritada bayrak yakınlaştırmanın altında kalmaz");
    q("#btn-map-size").click();
    selectActivity(711);
    q("#wd-scrub").value = 5;
    q("#wd-scrub").dispatchEvent(new Event("input",{bubbles:true}));
    check(q("#wd-zones-note").textContent==="Tahmini · 20 dk" && q("#wd-when").textContent==="5 dk","Health Connect etiketleri");
    check(!shown("wd-seg") && !q("#selected-act-kpis").textContent.includes("güç"),"hız ve güç yoksa seans eskisi gibi");
    // Hız ve güç serisi nabızdan farklı uzunlukta: 60 dilim, ortada ölçümsüz bir ara ve bir duruş.
    const slots = Array.from({length:60},(_,i)=>i), run = state.activities.find(a=>a.activity_id===711), bare = run.time_series;
    run.time_series = {...bare,speed_kmh:slots.map(i=>i>20 && i<32 ? null : i===45 ? 0 : 5+i%5/10),speed_kmh_avg:5.1,speed_kmh_max:7.4,
      power_w:slots.map(i=>i%10 ? 200+i : 0),power_w_avg:205,power_w_max:412};
    const [km,sec] = [run.distance_meters,run.duration_seconds];
    Object.assign(run,{distance_meters:5200,duration_seconds:3600});
    selectActivity(711);
    const tabs = all("#wd-seg button"), side = ()=>text("#wd-side"), pickAt = v=>{ q("#wd-scrub").value = v; q("#wd-scrub").dispatchEvent(new Event("input",{bubbles:true})); };
    check(shown("wd-seg") && tabs.map(b=>b.textContent).join()==="Nabız,Hız,Güç","hız ve güç sekmeleri");
    check(q("#selected-act-kpis").textContent.includes("Ortalama güç205 WEn yüksek 412 W"),"güç kutucuğu "+q("#selected-act-kpis").textContent);
    pickAt(10);
    tabs[1].click();
    check(q("#wd-scrub").max==="59" && q("#wd-scrub").value==="30","sekme değişince seans içindeki yer korunur "+q("#wd-scrub").value);
    pickAt(43);
    check(q("#wd-now").textContent==="5,3 km/sa","hızda bir ondalık "+q("#wd-now").textContent);
    pickAt(45);
    check(q("#wd-now").textContent==="0 km/sa","duruş sıfır yazılır "+q("#wd-now").textContent);
    q("#wd-series-note").click();
    check(q("#wd-now").textContent==="5,2 km/sa" && side()==="En düşük 0 En yüksek 7,4","hız özeti "+q("#wd-now").textContent+" "+side());
    check(q("#wd-area .wd-line").getAttribute("d").split("M").length===3,"ölçümsüz ara birleştirilmez");
    check(all(".wd-y span").map(s=>s.textContent).every(v=>parseFloat(v)>=0) && all(".wd-y span").length>=3,"hız ekseni sıfırın altına inmez");
    tabs[2].click();
    check(q("#wd-now").textContent==="205 W" && side()==="En düşük 0 En yüksek 412","güç özeti "+q("#wd-now").textContent+" "+side());
    tabs[0].click();
    run.time_series = bare;
    Object.assign(run,{distance_meters:km,duration_seconds:sec});
    selectActivity(712);
    check(q("#wd-insight").textContent==="Nabzın 14 atım yavaşladı" && !q("#selected-act-kpis").textContent.includes("Enerji") &&
      !["wk-zones-card","wk-te-band","wk-muscle-card","rehydration-section"].some(shown),"nefes seansı sade kalır");

    const settings = state.settings;
    state.settings = {...settings,device_brand:"samsung"};
    selectActivity(701);
    check(!q("#selected-act-kpis").textContent.includes("Genelde"),"boş kaynak Health Connect hesabında Garmin sayılmaz");
    state.settings = settings;
    VitalArcPlan.can = ()=>false;
    selectActivity(701);
    check(!q("#selected-act-kpis").textContent.includes("Genelde") && !["wd-around","wd-recent","wk-ai-section"].some(shown) &&
      ["wk-zones-card","wk-splits-card","wk-series-card"].every(shown),"üyelik sınırı");
    switchWorkoutSubTab("history");
    check(!q(".fs-sum") && all("#fs-workouts .fs-session").length===state.activities.length && all("#fs-workouts .wd-head span").every(x=>!x.textContent),"toplam Plus ve Pro'da, liste herkeste");
    VitalArcPlan.can = ()=>true;
  });
  // Gerçek dokunma: grafiğin üstünden sayfayı kaydırmak seçim yapmaz, yatay sürüklemek gezinir.
  const cdp = await page.context().newCDPSession(page);
  const still = ()=>page.evaluate(async()=>{
    for (let y; y!==scrollY;) {
      y = scrollY;
      await new Promise(resolve=>setTimeout(resolve,200));
    }
  });
  const swipe = async(dx,dy,left)=>{
    await still();
    await page.evaluate(()=>document.querySelector("#wd-area").scrollIntoView({block:"center"}));
    await still();
    const from = await page.evaluate(left=>{
      const r = document.querySelector("#wd-area").getBoundingClientRect();
      return {x:left ? r.left-8 : r.left+r.width/2,y:r.top+r.height/2,scroll:scrollY};
    },left);
    const touch = (type,k)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd" ? [] : [{x:from.x+dx*k,y:from.y+dy*k}]});
    await touch("touchStart",0);
    for (let k=1; k<=8; k++) await touch("touchMove",k/8);
    await touch("touchEnd");
    await page.waitForTimeout(100);
    return page.evaluate(before=>({picked:document.querySelector("#wd-area").classList.contains("is-on"),scrolled:Math.abs(scrollY-before)>40}),from.scroll);
  };
  assert.deepEqual(await swipe(0,-120),{picked:false,scrolled:true},"grafiğin üstünden kaydırma");
  assert.deepEqual(await swipe(100,6),{picked:true,scrolled:false},"grafikte parmakla gezinme");
  await page.evaluate(()=>document.querySelector("#wd-series-note").click());
  assert.deepEqual(await swipe(60,4,true),{picked:true,scrolled:false},"grafiğin sol boşluğundan gezinme");
  assert(await page.evaluate(()=>document.querySelector("#wd-area").getBoundingClientRect().left>30),"çizim kenardan geri hareketinin dışında başlar");

  // Yatay grafik: dik telefonda içerik dönüktür, soldan sağa gezinmek ekranda aşağı sürüklemektir.
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true});
  const full = await page.evaluate(async()=>{
    const cap = window.Capacitor;
    window.Capacitor = {Plugins:{App:{addListener(name,run){ if (name==="backButton") window.testBack = run; }}}};
    initCapacitorBackButton();
    window.Capacitor = cap;
    scrollTo(0,0);
    await new Promise(resolve=>setTimeout(resolve,200));  // kaydırmadan hemen sonraki dokunuş seçmez
    document.querySelector("#btn-chart-size").click();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const r = document.querySelector("#wd-full #wd-area").getBoundingClientRect();
    return {x:r.left+r.width/2,top:r.top,height:r.height,wide:r.width,first:document.querySelector("#wd-when").textContent,
      round:getComputedStyle(document.querySelector("#wd-full .va-wide-btn svg")).backgroundColor!==getComputedStyle(document.querySelector("#wd-full")).backgroundColor};
  });
  assert(full.height>full.wide*1.5,"dik telefonda yan çevrilir");
  assert(full.round,"kapatma düğmesi zeminden ayrılır");
  const drag = (type,share)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd" ? [] : [{x:full.x,y:full.top+full.height*share}]});
  await drag("touchStart",.1);
  for (let k=2; k<=10; k++) await drag("touchMove",k/10);
  const until = run=>page.waitForFunction(run,null,{timeout:2000}).catch(()=>{});  // süre dolarsa asıl denetim söyler
  await until(()=>document.querySelector("#wd-when").textContent==="20:00");
  const state = ()=>page.evaluate(()=>({when:document.querySelector("#wd-when").textContent,open:Boolean(document.querySelector("#wd-full")?.open),
    pull:document.querySelector("#ptr-indicator")?.classList.contains("ptr-ready") || false,detail:!document.querySelector("#workouts-detail-view").classList.contains("hidden"),
    home:[...document.querySelector("#wk-series-card").children].map(x=>x.id).filter(Boolean).slice(-2).join(),size:document.querySelector("#btn-chart-size").getAttribute("aria-label")}));
  assert.deepEqual(await state(),{when:"20:00",open:true,pull:false,detail:true,home:"wk-map-card,wd-full",size:"Yatay grafiği kapat"},"yatay grafikte gezinme sayfayı yenilemez");
  await drag("touchEnd");
  await page.evaluate(()=>window.testBack());
  await until(()=>!document.querySelector("#wd-full"));
  assert.deepEqual(await state(),{when:"20:00",open:false,pull:false,detail:true,home:"wd-seg,wd-live",size:"Grafiği yatay aç"},"geri tuşu yalnız yatay grafiği kapatır, seçim kalır");
  await page.evaluate(()=>{
    document.querySelector("#btn-chart-size").click();
    closeWorkoutDetail();
    delete window.testBack;
  });
  await until(()=>!document.querySelector("#wd-full"));
  assert.equal(await page.locator("#wd-full").count(),0,"seanstan çıkınca yatay grafik kapanır");
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await cdp.detach();
  for (const width of [320,412]) {
    await page.setViewportSize({width,height:844});
    await page.evaluate(()=>{
      for (const theme of ["weather_sunny","classic"]) for (const id of [701,710,711,712]) {
        document.documentElement.dataset.theme = theme;
        selectActivity(id);
        const wide = [document.documentElement,...document.querySelectorAll("#workouts-detail-view .wk-section:not(.hidden),.wk-detail-hero")].find(el=>el.scrollWidth>el.clientWidth);
        if (wide) throw Error("Antrenman ayrıntısı taşma "+[innerWidth,theme,id,wide.id||wide.className].join(" "));
      }
    });
  }
  await page.evaluate(()=>{
    [state.activities,state.biometrics,VitalArcPlan.can] = window.detailBackup;
    delete window.detailBackup;
    closeWorkoutDetail();
    state.selectedActivityId = null;
    state.workoutSubTab = "overview";
    VitalArcSport.reset();
    window.openProfileTab("dashboard");
  });
}

// v580 — Antrenmanlar ve Günlük hareket ayrı durur, yanlış düşen kayıt ayrıntıdan taşınır. Bütün değerler uydurma.
async function movement(page) {
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(async()=>{
    const today = getIstanbulTodayIso(), monday = getMondayOfWeekIso(today), RealDate = Date, thursday = Date.parse(shiftIsoDate(monday,3)+"T20:00:00+03:00");
    window.moveBackup = [state.activities,state.biometrics,state.settings,VitalArcPlan.can,apiCall,RealDate];
    window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [thursday])); } static now() { return thursday; } };
    const q = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)], text = s=>q(s)?.innerText.replace(/\s+/g," ").trim() || "";
    const check = (v,name)=>{ if (!v) throw Error("Günlük hareket · "+name); };
    const make = (id,n,clock,min,type,more)=>({activity_id:id,activity_type:type,activity_name:type==="walking" ? "Yürüyüş" : "Kuvvet",start_time_local:shiftIsoDate(monday,n)+"T"+clock+":00+03:00",
      duration_seconds:min*60,distance_meters:type==="walking" ? min*80 : 0,avg_hr:120,training_load:null,time_series:null,splits:{items:[]},source_app:"com.sec.android.app.shealth",auto_detected:type==="walking",session_comparison:{water_ml:1},...more});
    const walks = [make(1,3,"18:20",22,"walking"),make(2,3,"08:10",14,"walking"),make(3,2,"23:50",20,"walking"),make(4,-5,"12:00",30,"walking"),make(5,-12,"12:00",25,"walking")];
    const lifts = [make(11,3,"19:05",48,"strength_training",{source_app:"com.fitbit.FitbitMobile",auto_detected:true,recording_method:2}),
      make(12,1,"18:40",31,"walking",{source_app:"garmin",auto_detected:false}),make(13,-6,"18:00",40,"strength_training",{training_load:50}),make(14,-13,"18:00",40,"strength_training",{training_load:50})];
    const set = list=>{ state.activities = list.map(a=>({...a})).sort((a,b)=>Date.parse(b.start_time_local)-Date.parse(a.start_time_local)); VitalArcSport.reset(); state.workoutSubTab = "overview"; renderWorkouts(); };
    const line = name=>all("#fs-workouts .mp-rows > *").find(e=>e.textContent.startsWith(name));
    const part = id=>q('#fs-workouts [data-fs="part"][data-val="'+id+'"]');
    window.moveTest = {set,walks,lifts,line};
    VitalArcPlan.can = ()=>true;
    state.biometrics = [];
    window.openProfileTab("workouts");

    set([...walks,...lifts]);
    check(text(".fs-week > small")==="Bu hafta · 2 seans" && text(".fs-number")==="1 sa 19 dk","özet yalnız antrenmanı sayar "+text(".fs-week > small")+" "+text(".fs-number"));
    const minutes = list=>list.reduce((t,a)=>t+computeActiveZoneMinutes(a),0);
    check(Number(q(".fs-wk-goal b").textContent)===minutes([...walks.slice(0,3),...lifts.slice(0,2)]) && minutes(walks.slice(0,3))>0,"aktif dakika günlük hareketi de sayar");
    check(all("#fs-workouts > .fs-session").length===3 && all("#fs-workouts > .fs-session").every(b=>Number(b.dataset.val)>10),"son seanslarda günlük hareket yok");
    check(line("Günlük hareket").querySelector("small").textContent==="Bu hafta 3 yürüyüş · 56 dk","özet satırı "+line("Günlük hareket").textContent);
    q('#fs-workouts [data-fs="day"][data-val="'+shiftIsoDate(monday,2)+'"]').click();
    check(text("#fs-workouts").includes("Bu gün seans yok."),"yalnız yürünen günde seans yok");
    // Puansız günlük yürüyüş haftalık yükü süreye çevirmez
    set([...walks,...[3,-4,-11,-18].map((n,i)=>make(20+i,n,"10:00",40,"strength_training",{training_load:100}))]);
    line("Antrenman yükü").click();
    check(text("#fs-workouts").includes("Yük puanı, seansların") && all(".fs-bars b").at(-1).textContent==="100","yük puanla kalır "+text(".fs-bars"));

    set([...walks,...lifts]);
    q('.fs-group [data-fs="history"]').click();
    check(part("workouts").getAttribute("aria-pressed")==="true" && part("workouts").textContent==="Antrenmanlar4" && part("moves").textContent==="Günlük hareket5","bölüm sayıları");
    check(all("#fs-workouts .fs-session").length===4 && q("#wk-seg-history-badge").textContent==="4","geçmişte yalnız antrenman");
    part("moves").click();
    check(!q("#fs-workouts .fs-session") && !q('[data-fs="preset"]') && text("#fs-workouts .fs-group")==="Bu hafta 3 yürüyüş · 56 dk","hafta başlığı "+text("#fs-workouts .fs-group"));
    const folds = ()=>all("#fs-workouts .fs-fold").map(b=>b.querySelector("span").innerText.replace(/\s+/g," ")+(b.getAttribute("aria-expanded")==="true" ? " açık" : ""));
    check(folds()[0]==="Bugün 2 yürüyüş · 36 dk açık" && folds()[1]==="Dün 1 yürüyüş · 20 dk" && folds()[2]==="Geçen hafta 1 yürüyüş · 30 dk" && folds().length===4,"günler ve haftalar "+folds().join(" | "));
    const rows = ()=>all('#fs-workouts .mp-rows > [data-fs="session"]').map(b=>b.innerText.replace(/\s+/g," "));
    check(rows().join("|")==="08:10 · 14 dk 1,1 km · Samsung ›|18:20 · 22 dk 1,8 km · Samsung ›","açık günün yürüyüşleri "+rows().join("|"));
    for (const strip of all(".fs-when")) {
      const box = strip.getBoundingClientRect(), row = strip.parentElement.getBoundingClientRect();
      check(Math.abs(box.width-row.width)<2,"şerit satır boyunca");
      for (const b of strip.children) { const r = b.getBoundingClientRect(); check(r.left>=box.left-1 && r.right<=box.right+1 && r.width>=4,"şeritteki yer"); }
    }
    q('[data-fs="fold"][data-val="'+shiftIsoDate(monday,3)+'"]').click();
    check(!rows().length,"gün kapanır");
    all('#fs-workouts .fs-fold')[2].click();
    check(all("#fs-workouts .fs-group").length===2 && folds().some(t=>t.startsWith("13")||/^\d+ \S+ \S+/.test(t)),"eski hafta açılır "+folds().join(" | "));
    all("#fs-workouts .fs-group button")[0].click();
    check(all("#fs-workouts .fs-group").length===1,"eski hafta kapanır");
    q('[data-fs="fold"][data-val="'+shiftIsoDate(monday,3)+'"]').click();

    // Uzun geçmiş hakkı yoksa geçmiş haftaların toplam süresi yazılmaz, bu hafta yazılır
    VitalArcPlan.can = name=>name!=="history_extended";
    switchWorkoutSubTab("history");
    check(folds().at(-2)==="Geçen hafta 1 yürüyüş" && text("#fs-workouts .fs-group")==="Bu hafta 3 yürüyüş · 56 dk","üyelik sınırı "+folds().join(" | "));
    set(walks.slice(3));
    switchWorkoutSubTab("history");
    check(text("#fs-workouts .fs-group")==="Geçen hafta 1 yürüyüş","açık geçmiş haftada üyelik sınırı "+text("#fs-workouts .fs-group"));
    VitalArcPlan.can = ()=>true;
    // Ayrıntıdan "Tüm yürüyüş seansların" Günlük hareket'e döner, Antrenmanlar süzgeçli kalmaz
    set([...walks,...lifts]);
    switchWorkoutSubTab("history");
    part("moves").click();
    q('#fs-workouts [data-fs="session"][data-val="1"]').click();
    q('#workouts-detail-view [data-fs="all"]').click();
    check(part("moves").getAttribute("aria-pressed")==="true","tümü aynı bölüme döner");
    part("workouts").click();
    check(all("#fs-workouts .fs-session").length===4,"antrenmanlar süzgeçsiz açılır");
    part("moves").click();

    // Düzeltme: hata yerinde kalır, başarı taşır, çift dokunuş tek istek gönderir
    const calls = [];
    let answer = {ok:false};
    apiCall = async p=>{ calls.push(p); await new Promise(r=>setTimeout(r,20)); return {json:async()=>answer}; };
    const wait = ()=>new Promise(r=>setTimeout(r,60)), kind = ()=>q("#wd-kind [data-fs]");
    q('#fs-workouts [data-fs="session"][data-val="1"]').click();
    check(text(".wd-back")==="Günlük hareket" && kind().textContent.startsWith("Bunu antrenman say"),"ayrıntı satırı");
    kind().click(); kind().click();
    await wait();
    check(calls.length===1 && !state.activities.find(a=>a.activity_id===1).session_comparison.user_kind && kind().dataset.val==="workout","hata kaydı yerinde bırakır");
    answer = {ok:true};
    kind().click();
    await wait();
    check(JSON.stringify(calls[1])==='{"action":"setActivityKind","activity_id":1,"kind":"workout"}',"istek "+JSON.stringify(calls[1]));
    const moved = state.activities.find(a=>a.activity_id===1);
    check(moved.session_comparison.water_ml===1 && !isDailyMovement(moved) && kind().textContent.startsWith("Günlük harekete taşı"),"antrenmana taşındı");
    closeWorkoutDetail();
    check(part("moves").getAttribute("aria-pressed")==="true" && part("workouts").textContent==="Antrenmanlar5" && rows().length===1,"dönünce listeden çıkmış");
    part("workouts").click();
    q('#fs-workouts [data-fs="session"][data-val="1"]').click();
    check(text(".wd-back")==="Antrenmanlar","antrenmandan dönüş");
    kind().click();
    await wait();
    check(calls[2].kind==="movement" && isDailyMovement(state.activities.find(a=>a.activity_id===1)),"geri taşınır");
    closeWorkoutDetail();
    // Satır yalnız gerekli kayıtta: Fitbit'in otomatik dediği kuvvette var, saatsiz ve zihin seansında yok
    for (const [more,on] of [[{},false],[{auto_detected:true},true],[{auto_detected:true,source_app:"manual"},false],[{auto_detected:true,activity_type:"yoga"},false],[{activity_type:"walking"},true]]) {
      set([{...lifts[2],...more}]);
      q("#fs-workouts .fs-session").click();
      check(q("#wd-kind").classList.contains("hidden")===!on,"düzeltme satırı "+JSON.stringify(more));
      closeWorkoutDetail();
    }
    check(!line("Günlük hareket"),"hareket yoksa özet satırı yok");
    set(lifts);
    switchWorkoutSubTab("history");
    check(!q(".fs-part") && all("#fs-workouts .fs-session").length===4,"hareket yoksa bölüm seçimi yok");
    set(walks);
    check(text("#fs-workouts").includes("Henüz seans yok") && line("Günlük hareket"),"yalnız yürüyüş olan özet");
    switchWorkoutSubTab("history");
    check(part("moves").getAttribute("aria-pressed")==="true","yalnız yürüyüş varsa o açılır");
    part("workouts").click();
    check(part("workouts").getAttribute("aria-pressed")==="true","boş antrenman bölümü seçilebilir");
    set([]);
    switchWorkoutSubTab("history");
    check(!q(".fs-part"),"boş hesap");
  });
  for (const width of [320,412]) for (const theme of ["weather_sunny","classic"]) {
    await page.setViewportSize({width,height:900});
    for (const view of ["workouts","moves","overview","detail"]) {
      await page.evaluate(([theme,view])=>{
        document.documentElement.dataset.theme = theme;
        const {set,walks,lifts} = window.moveTest, q = s=>document.querySelector(s);
        if (state.workoutViewMode==="detail") closeWorkoutDetail();
        set([...walks,...lifts]);
        if (view!=="overview") {
          switchWorkoutSubTab("history");
          q('[data-fs="part"][data-val="'+(view==="workouts" ? view : "moves")+'"]').click();
          if (view==="detail") q('[data-fs="session"][data-val="1"]').click();
        }
        window.scrollTo(0,0);
        const wide = [document.documentElement,...document.querySelectorAll("#fs-workouts,#fs-workouts *,#wd-kind")].find(e=>e.offsetWidth && e.scrollWidth>e.clientWidth+1 && getComputedStyle(e).overflowX!=="auto" && getComputedStyle(e).display!=="inline");
        if (wide) throw Error("Günlük hareket taşma "+[innerWidth,theme,view,wide.id||wide.className].join(" "));
        const low = [...document.querySelectorAll("#fs-workouts :is(.fs-part button,.fs-fold),#wd-kind button")].find(e=>e.offsetWidth && e.offsetHeight<44);
        if (low) throw Error("Dokunma alanı "+low.className);
      },[theme,view]);
      if (process.env.MOVE_SHOTS) await page.screenshot({animations:"disabled",path:`${process.env.MOVE_SHOTS}/${view}-${width}-${theme}.png`});
    }
  }
  await page.evaluate(()=>{
    closeWorkoutDetail();
    [state.activities,state.biometrics,state.settings,VitalArcPlan.can,apiCall,window.Date] = window.moveBackup;
    delete window.moveBackup;
    delete window.moveTest;
    state.workoutSubTab = "overview";
    VitalArcSport.reset();
    window.openProfileTab("dashboard");
  });
}
