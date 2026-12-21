// Yerel tarayıcı örnekleri. Veritabanı ve tarama yanıtları bellekte tutulur.
module.exports = async function (page) {
  await page.evaluate(async () => {
    const q = selector => document.querySelector(selector);
    const check = (ok,msg) => { if (!ok) throw Error(msg); };
    const previous = state.biometrics, layout = state.settings.home_layout;
    const {getBpLogs,getEcgHistory,openEcgById} = VitalArcCardio;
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
      VitalArcCardio.getBpLogs = ()=>[8,16].map(h=>({measured_at:today+"T"+String(h).padStart(2,"0")+":00:00+03:00",systolic:110+h,diastolic:74,pulse_bpm:60}));
      VitalArcCardio.getEcgHistory = ()=>[{date:today+"T09:00:00+03:00",label:"Örnek",hr:67,id:"test"}];
      for (const [key,detail,shape] of [
        ["sleep","REM","rect"],["today_live","Aktif","path[stroke-dasharray]"],["bb","Neye harcandı?","rect"],
        ["stress","Gece","rect"],["resp_spo2","En düşük","rect"],["bp","126/74","rect"],["ecg","Örnek","rect"]
      ]) {
        state.settings.home_layout = {...layout,fresh_vitals:[key,"hr","hrv","resp_spo2","today_live"]};
        renderDashboard();
        q('[data-vital="'+key+'"]').click();
        if (key==="bb") check(q("#fm-metric .bb-day"),"Vital Enerji özeti");
        const cardio = key==="bp" || key==="ecg";
        q(cardio ? '[data-fh="graph:'+key+'"]' : '#fm-metric [data-graph]').click();
        const plot = q('.fm-pulse [data-plot="'+key+'"]');
        check(plot && plot.querySelector("svg "+shape) && plot.querySelector(".fp-detail").textContent.includes(detail),key+" grafik ayrıntısı");
        check(!plot.innerHTML.includes("NaN") && q("#fm-metric").scrollWidth<=q("#fm-metric").clientWidth,key+" grafik yerleşimi");
        if (key==="bb") {
          q("#fm-metric [data-all-charts]").click();
          const breakdown = plot.querySelector(".bb-day");
          check(q("#measure-detail").open && q("#bb-events-list .bb-day").textContent===breakdown.textContent,"Vital Enerji gün içi dökümü");
          q("#measure-detail").close();
          check([...breakdown.querySelectorAll(".bb-totals b")].map(el=>el.textContent).join() === "58/100,+45,−32","Pil ve günlük toplamlar");
          check(breakdown.querySelectorAll(".bb-drain .bb-entry").length===2 && breakdown.textContent.includes("6 puan için") && breakdown.textContent.includes("08:00 · 40 dk"),"Harcama ayrıntısı");
          check(!breakdown.querySelector("test") && breakdown.textContent.includes("Koşu <test>") && breakdown.querySelector(".bb-charge .bb-entry").textContent.includes("+45 puan"),"Olay adı ve şarj");
        }
        if (key==="sleep") {
          const clock = plot.querySelector(".fp-night input");
          const at = sec=>{
            clock.value=sec;
            clock.dispatchEvent(new Event("input"));
            return plot.querySelector(".fp-night-read").textContent;
          };
          check(at(1)==="Hafif · 23:00 – 00:00" && at(3600).startsWith("Derin · 00:00"),"Gece yarısı evre geçişi");
          check(at(8501).startsWith("Uyanık") && at(9150).includes("Kayıt yok") && at(9200).startsWith("REM"),"Kesintili evreler");
        }
        q("[data-compare]").click();
        const slider = plot.querySelector("input");
        slider.value = 5;
        slider.dispatchEvent(new Event("input"));
        check([...document.querySelectorAll(".fp-chart input")].every(el=>el.value==="5"),key+" ortak gün");
        if (key==="sleep") check(!plot.querySelector(".fp-night input") && plot.querySelector(".fp-night").textContent.includes("evre saatleri yok"),"Evre saatleri eksik gece");
        if (key==="bb") check(!plot.querySelector(".bb-entry") && plot.querySelector(".bb-totals .bb-drain b").textContent==="—" && plot.textContent.includes("ayrıntısı bildirmedi"),"Önceki güne olay taşınmadı");
        if (key==="today_live") check(plot.querySelector("strong").textContent==="0 adım","Sıfır adım");
        q("[data-summary]").click();
        check(cardio ? q("#fh-detail").open : q('#fm-metric [data-day="5"]').getAttribute("aria-pressed")==="true",key+" geri");
        q(cardio ? "#fh-detail" : "#fm-metric").close();
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
      Object.assign(state.biometrics[0],{min_hr:55,max_hr:100,endurance_score:4200});
      state.biometrics[0].raw_payload.telemetry_extra.intraday_hr = [{time:"09:00",hr:75}];
      renderDashboard();
      toggleHomeBarsAccordion(true);
      const rows = document.querySelectorAll("#home-bars-acc-body .home-bar-row");
      check(rows.length===15,"Tümü satır sayısı "+rows.length);
      const openRow = key=>[...rows].find(row=>row.dataset.onClick.includes("'"+key+"'")).click();
      const closeChart = async ()=>{
        q("#measure-detail form button").click();
        if (q("#fm-metric").open) q("#fm-metric [data-summary]").click();
        await new Promise(resolve=>setTimeout(resolve,30));
        check(!q("#fm-metric").open && !q("#fh-detail").open,"Tümü geri");
      };
      for (const key of ["sleep","hrv","hr","resp_spo2","today_live","bb","stress","bp","ecg"]) {
        openRow(key);
        check(q("#fm-metric").open && q(".fm-pulse [data-plot]").dataset.plot===key,key+" Tümü grafiği");
        q("[data-compare]").click();
        const slider = q(".fp-chart input");
        slider.value="3";
        slider.dispatchEvent(new Event("input"));
        check([...document.querySelectorAll(".fp-chart input")].every(el=>el.value==="3"),key+" Tümü ortak gün");
        q("[data-summary]").click();
        check(!q("#fm-metric").open && !q("#fh-detail").open,key+" Tümü dönüşü");
        await new Promise(resolve=>setTimeout(resolve,30));
      }
      for (const key of ["floors","steps","vo2","endurance","fitness_age","hr_live","hr","hr_live","today_live"]) {
        openRow(key);
        if (key==="hr" || key==="today_live") q("#fm-metric [data-all-charts]").click();
        const view = key==="hr_live" ? "hr" : ["floors","steps","today_live"].includes(key) ? "move" : key;
        check(q('#measure-detail[open] [data-measure="'+view+'"]').offsetWidth,key+" analiz");
        if (view==="hr") check(state.hrChartMode===(key==="hr"?"rhr14":"intraday"),key+" nabız modu");
        if (view==="move") check(state.moveDayMode===(key==="steps"?"yesterday":"today") && state.moveChartMode===(key==="floors"?"floors":"steps"),key+" hareket modu");
        await closeChart();
      }
      toggleHomeBarsAccordion(false);
      const earlier = shiftIsoDate(today,-18);
      let opened = "";
      VitalArcCardio.getEcgHistory = ()=>[{date:earlier+"T20:00:00+03:00",label:"Eski iz",id:"old"}];
      VitalArcCardio.openEcgById = id=>{ opened=id; };
      VitalArcHealthDetail.open("ecg");
      q('[data-fh="graph:ecg"]').click();
      check(q(".fp-read b").textContent==="1 kayıt","EKG haftalık toplam");
      q(".fp-detail button").click();
      check(opened==="old" && !q("#fm-metric").open,"Eski EKG izine geçiş");
      await new Promise(resolve=>setTimeout(resolve,25));
      state.biometrics.forEach(r=>{delete r.spo2_avg;delete r.spo2_min;});
      VitalArcHealthDetail.open("resp_spo2",today);
      q('[data-fh="graph:resp_spo2"]').click();
      check(q('[data-plot="resp"] strong').textContent.includes("nefes/dk"),"Yalnız solunum");
      q("#fm-metric").close();
    } finally {
      VitalArcCardio.getBpLogs=getBpLogs;
      VitalArcCardio.getEcgHistory=getEcgHistory;
      VitalArcCardio.openEcgById=openEcgById;
      VitalArcPlan.resetSession();
      state.biometrics=previous;
      state.settings.home_layout=layout;
      renderDashboard();
    }
  });
  await page.evaluate(async () => {
    const uid = state.auth.userId;
    const check = (ok,msg) => { if (!ok) throw Error(msg); };
    document.querySelector('[data-vital="sleep"]').click();
    const metric = document.querySelector("#fm-metric");
    check(metric.open && metric.querySelectorAll("[data-day]").length === 7,"Ölçüm haftası");
    metric.querySelector('[data-day="3"]').click();
    check(metric.textContent.includes("Veri bekleniyor"),"Eksik gün");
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
      metric.querySelector("[data-pin]").click();
      await new Promise(resolve => setTimeout(resolve,0));
      const order = state.settings.home_layout.fresh_vitals;
      check(order[0] === "sleep" && new Set(order).size === order.length,"Ölçüm sırası");
      const q = s=>document.querySelector(s);
      const edit = () => {
        VitalArcHomeLayout.openEdit();
        q('[data-pane="metrics"]').click();
      };
      const pick = k=>q('.hle-fresh [data-hl-key="'+k+'"]').click();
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
        ["classic","rgb(18, 35, 46)","rgb(106, 230, 212)"],
        ["weather_sunny","rgb(255, 255, 255)","rgb(0, 111, 104)"]
      ]) {
        root.dataset.theme = mode;
        const undo = bar.querySelector("button");
        check(getComputedStyle(bar).backgroundColor===bg && getComputedStyle(undo).color===accent,"Fresh kayıt renkleri " + mode);
        check(undo.offsetHeight>=44 && bar.scrollWidth<=bar.clientWidth,"Geri al yerleşimi");
      }
      if (theme == null) delete root.dataset.theme;
      else root.dataset.theme = theme;
      check(q('#home-vitals-strip[data-count="5"]'),"Beş favori");
      edit();
      pick("ecg");
      q('.hle-fresh [data-hl-act="vital"]:not(.is-on)')?.click();
      await save();
      check(q('#home-vitals-strip[data-count="6"]') && state.settings.home_layout.fresh_vitals.length===6,"Altı favori");
      check(state.settings.home_layout.vitals===prevLayout.vitals,"Profesyonel ölçümleri koru");
      q('[data-vital="bp"]').click();
      check(q("#fh-detail").open,"Tansiyon favorisi");
      q("#fh-detail").close();
      q('[data-vital="sleep"]').click();
      q("#fm-metric [data-graph]").click();
      check(q('.fm-pulse [data-plot="sleep"]'),"Haftalık uyku grafiği");
      q(".fm-pulse [data-all-charts]").click();
      check(q("#measure-detail").open && q("#measure-detail").dataset.view==="sleep","Ayrı uyku grafiği");
      q("#measure-detail button").click();
      check(!q("#measure-detail").open && q("#fm-metric").open,"Grafikten dönüş");
      q("#fm-metric").close();
      q("[data-hl-undo]").click();
      await new Promise(resolve=>setTimeout(resolve,0));
      check(q('#home-vitals-strip[data-count="5"]'),"Favorileri geri al");
    } finally { sb.from = from; state.settings.home_layout = prevLayout; renderDashboard(); }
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
        document.querySelector('#fresh-picker [data-family="ufuk"]').click();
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
        document.querySelector('#fresh-picker [data-family="fresh"]').click();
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
      const swap = document.querySelector("#settings-hc-source button:last-child");
      swap.click();
      check(!writes && select.value==="b" && document.querySelector("#sel-hc-source-2").value==="a","Rol değişimi taslak");
      swap.click();
      select.value = "b";
      select.dispatchEvent(new Event("change",{bubbles:true}));
      check(!writes && !document.querySelector("#sel-hc-source-2").value,"Rol önizlemesi");
      document.querySelector("#settings-hc-source button").click();
      check(writes === 2 && first === "b" && second === "","Rol kaydı");
      const prevTheme = document.documentElement.dataset.theme;
      const hcCard = document.getElementById("hc-integration-card");
      const wasHidden = hcCard.classList.contains("hidden");
      try {
        hcCard.classList.remove("hidden");
        document.querySelector('#fresh-picker [data-family="ufuk"]').click();
        window.openMeSettings("connections");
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
        document.querySelector('#fresh-picker [data-family="fresh"]').click();
        window.openProfileTab("dashboard");
      }
      delete window.VitalArcHealthConnect;
      localStorage.removeItem("vitalarc_hc_watch_sources");
      VitalArcHC.renderConnectionCard();

      const hadExport = document.documentElement.classList.contains("va-scale-export");
      const prevThemeScale = document.documentElement.dataset.theme;
      const scaleCard = document.getElementById("scale-settings-card");
      const inpEcg = document.getElementById("ecg-file-input");
      const origEcgClick = inpEcg.click.bind(inpEcg);
      let ecgClicks = 0;
      inpEcg.click = () => { ecgClicks++; };
      try {
        document.documentElement.classList.add("va-scale-export");
        document.querySelector('#fresh-picker [data-family="ufuk"]').click();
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
        const sBox = document.getElementById("scale-sync-status-box");
        const retryBtn = document.getElementById("btn-retry-scale-sync");
        check(sBox.querySelectorAll("[data-scale-tab]").length === 2, "Ufuk tartı sekmeleri");
        check(sBox.querySelector(".ufuk-scale-hero-val")?.textContent.includes("70,2") && sBox.querySelectorAll('[data-scale-pane="status"] .ufuk-scale-row').length === 3, "Ufuk tartı Durum");
        check(!retryBtn.hidden, "Ufuk tartı düğmesi görünür");
        sBox.querySelector('[data-scale-tab="history"]').click();
        check(!sBox.querySelector('[data-scale-pane="history"]').hidden && retryBtn.hidden && sBox.querySelectorAll('[data-scale-pane="history"] .ufuk-scale-row').length === 3, "Ufuk tartı Geçmiş");
        sBox.querySelector('[data-scale-tab="status"]').click();
        check(!retryBtn.hidden, "Ufuk tartı Durum dönüşü");
        for (const t of ["classic", "weather_sunny"]) {
          document.documentElement.dataset.theme = t;
          if (!scaleCard.clientWidth || scaleCard.scrollWidth > scaleCard.clientWidth + 1) throw Error("Ufuk tartı genişlik " + t);
        }

        document.querySelector('#fresh-picker [data-family="fresh"]').click();
        check(sBox.querySelector("details") && !sBox.querySelector("[data-scale-tab]"), "Fresh tartı dönüşü");

        document.querySelector('#fresh-picker [data-family="ufuk"]').click();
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

        document.querySelector('#fresh-picker [data-family="fresh"]').click();
        window.openQuickAddSheet();
        quickAdd("ecg");
        check(ecgClicks === 3 && inpEcg.accept === "application/pdf,image/png,image/jpeg,image/webp", "Fresh EKG doğrudan seçici");
      } finally {
        inpEcg.click = origEcgClick;
        window.closeQuickAddSheet();
        GarminBodyScale.reset();
        document.documentElement.classList.toggle("va-scale-export", hadExport);
        if (prevThemeScale == null) delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = prevThemeScale;
        document.querySelector('#fresh-picker [data-family="fresh"]').click();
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
      document.querySelector('#fresh-picker [data-family="ufuk"]').click();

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

      document.querySelector('#fresh-picker [data-family="fresh"]').click();
      window.openQuickAddSheet();
      quickAdd("lab");
      check(labClicks === 3 && labInp.accept === "application/pdf,image/*", "Fresh tahlil doğrudan seçici");
    } finally {
      labInp.click = origLabClick;
      window.closeQuickAddSheet();
      closeLabModal();
      VitalArcCardio.closeSheet();
      VitalArcPlan.can = oldCan;
      sb.from = oldFrom;
      if (prevTheme == null) delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = prevTheme;
      document.querySelector('#fresh-picker [data-family="fresh"]').click();
      window.openProfileTab("dashboard");
    }
  });
  await page.evaluate(() => window.openProfileTab("dashboard"));
  console.log("Fresh arşiv, kaynak ve tarama kontrolleri geçti.");
};
