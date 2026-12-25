// Yalnız örnek oturum. Bildirim ve kayıt işlemleri bellekte sınanır.
const fs = require("node:fs");
module.exports = async page => {
  await page.evaluate(async()=>{
    const check = (v,msg)=>{if(!v) throw Error(msg);};
    const q = s=>document.querySelector(s);
    const today = getIstanbulTodayIso();
    const view = VitalArcHealthDetail;
    const dialog = q("#fh-detail");
    view.grid();
    check(q("#fh-grid button"),"Sağlık kısayolları");
    state.biometrics[0].skin_temp_deviation = 0;
    view.open("temp");
    check(dialog.textContent.includes("0 °C"),"Sıfır sapma");
    const week = dialog.querySelectorAll(".fh-calendar button");
    check(week.length===7 && week[6].ariaPressed==="true","Haftalık seçim");
    week[0].click();
    check(dialog.querySelector(".fh-calendar button").ariaPressed==="true" && dialog.querySelector("[data-field=date]").value===shiftIsoDate(today,-6),"Hafta başı");
    dialog.querySelector(".fh-calendar button:last-child").click();
    check(dialog.querySelector(".fh-pair").textContent.includes(fmtDateDmy(shiftIsoDate(today,-1)).slice(0,5)),"Önceki takvim günü");
    const initial = state.biometrics[0];
    state.biometrics[0] = {...initial,deep_sleep_seconds:1800,light_sleep_seconds:3600,rem_sleep_seconds:0,
      raw_payload:{telemetry_extra:{sleep_insights:{stages_start:today+"T00:00:00Z",stages:[[1,0,3600],[2,3600,5400]]}}}};
    dialog.close();
    const sheet = q("#measure-detail");
    view.open("sleep");
    check(sheet.open && !dialog.open && q("#measure-side").textContent.toLowerCase().includes("puan") && q("#measure-day .sl-band-flat") && q("#measure-day .fp-night input"),"Uyku evreleri ve puan");
    sheet.close();
    view.open("resp");
    check(["resp","resp_spo2"].includes(sheet.dataset.key) && sheet.querySelectorAll("#measure-chart .mp-ticks span").length===7 && q("#measure-day").textContent.includes("En düşük"),"Solunum haftası");
    sheet.close();
    state.biometrics[0]=initial;
    view.open("heart");
    check(sheet.dataset.key==="hr" && q("#measure-chart .mp-draw path") && q("#measure-day").textContent.includes("En yüksek"),"Nabız eğrisi");
    sheet.close();
    view.open("temp",shiftIsoDate(today,-3));
    check(dialog.textContent.includes("Veri bekleniyor"),"Eksik ölçüm");
    dialog.close();
    const saved = [VitalArcReminders.load,VitalArcBpDoctor.loadPlan,GarminMeds.loaded,GarminMeds.slotsForDate,GarminBodyScale.reminderSettings,openManualScaleModal,VitalArcCardio.getBpLogs,GarminLabs.getSeries,GarminBodyScale.getRecords];
    try {
      let taken = false, time = "00:00", opened = 0;
      VitalArcReminders.load = ()=>({bp_on:true,bp_m:"08:00",bp_e:"21:00"});
      VitalArcBpDoctor.loadPlan = ()=>({start:today,m:"08:00",e:"21:00",created:"test"});
      GarminMeds.loaded = ()=>true;
      GarminMeds.slotsForDate = ()=>[{slot:time,med:{id:"a",name:"<b>Örnek</b>"},taken}];
      GarminBodyScale.reminderSettings = ()=>({weigh_in_reminder_enabled:true,weigh_in_reminder_time:"00:00:00"});
      GarminBodyScale.getRecords = ()=>[];
      openManualScaleModal = ()=>opened++;
      const start = Date.parse(today+"T00:00:00+03:00");
      const groups = FreshReminders.groups(start-1);
      GarminBodyScale.reminderSettings = ()=>({weigh_in_reminder_time:"00:00:00"});
      if (FreshReminders.groups(start-1).some(g=>g.extra.keys.some(k=>JSON.parse(k)[0]==="scale"))) throw Error("Varsayılan kapalı tartı");
      GarminBodyScale.reminderSettings = ()=>({weigh_in_reminder_enabled:true,weigh_in_reminder_time:"00:00:00"});
      const originalCap = window.Capacitor;
      let schedules=0, display="denied", cancelled=[];
      try {
        window.Capacitor={Plugins:{LocalNotifications:{
          addListener(){},getPending:async()=>({notifications:[{id:304300},{id:305001},{id:101}]}),
          cancel:async opt=>{cancelled=opt.notifications.map(n=>n.id);},
          checkPermissions:async()=>({display}),
          schedule:async()=>{schedules++;}
        }}};
        check((await FreshReminders.sync()).reason==="perm" && !schedules && FreshReminders.inbox(),"Sessiz bildirim");
        check(cancelled.join(",")==="304300,305001","Eski alarm temizliği");
        display="granted";
        await Promise.all([FreshReminders.sync(),FreshReminders.sync()]);
        check(schedules===1,"Tek zamanlama");
        // v384 — APK varsa ilaç ve tartı uygulamanın düğmeli bildirimine gider, Fresh listesine girmez.
        const originalNative = window.GarminNativeNotif;
        const scaleCalls = [];
        try {
          window.GarminNativeNotif = {scheduleMedReminders(){},scheduleWeighInReminder:(...a)=>scaleCalls.push(a),cancelWeighInReminder(){}};
          check(!FreshReminders.groups(start-1).some(g=>g.extra.keys.some(k=>["med","scale"].includes(JSON.parse(k)[0]))),"Yerel ilaç ve tartı");
          await FreshReminders.sync();
          check(scaleCalls.length===1 && scaleCalls[0][1]==="⚖️ Tartılma zamanı" && scaleCalls[0][0]>Date.now(),"Tartı APK bildirimi");
          // v385 — APK v1.0.73: tansiyon/su/hareket uygulamanın düğmeli alarmıyla; Capacitor zamanlaması yapılmaz.
          let freshJson = null;
          const before = schedules;
          window.GarminNativeNotif.scheduleFreshReminders = json=>{freshJson=JSON.parse(json);};
          const snoozeCalls = [];
          window.GarminNativeNotif.cancelReminderSnoozes = arg=>snoozeCalls.push(arg);
          await FreshReminders.sync();
          check(Array.isArray(freshJson) && freshJson.length && schedules===before,"APK hatırlatma listesi");
          const doneArg = JSON.parse(snoozeCalls[0] || "{}");
          check(snoozeCalls.length===1 && ["FRESH_BP","FRESH_MOVE"].every(k=>Number.isFinite(doneArg[k])),"Erteleme iptal bilgisi");
          FreshReminders.reset();
          check(snoozeCalls[1]==="*","Çıkışta erteleme iptali");
          await FreshReminders.sync();
          const bpItem = freshJson.find(x=>x.type==="FRESH_BP");
          check(bpItem && bpItem.title.startsWith("🩺") && JSON.parse(JSON.parse(bpItem.route).fr_keys).length,"Tansiyon Ölç rotası");
          // v510 — Yanıtsız ilaç tekrarı: eski APK'da satır gizli, varsayılan kapalı, seçim APK'ya gider.
          const repeat = document.getElementById("fr-med-repeat"), repeatRow = repeat.closest(".toggle-row"), repeatCalls = [];
          check(repeatRow.classList.contains("hidden"),"Tekrar ayarı eski APK'da gizli");
          window.GarminNativeNotif.setMedRepeat = on=>repeatCalls.push(on);
          await FreshReminders.sync();
          check(!repeatRow.classList.contains("hidden") && !repeat.checked && repeatCalls.at(-1)===false,"Tekrar varsayılan kapalı");
          repeat.click();
          check(repeatCalls.at(-1)===true,"Tekrar açılır");
          repeat.click();
          check(repeatCalls.at(-1)===false,"Tekrar kapanır");
          // v386 — Fresh'te ilaç hatırlatması APK köprüsüne gider (Fresh listesine değil).
          let medJson = null;
          window.GarminNativeNotif.scheduleMedReminders = json=>{medJson=JSON.parse(json);};
          GarminMeds.loaded = saved[2]; GarminMeds.slotsForDate = saved[3];
          await GarminMeds.syncReminders();
          check(Array.isArray(medJson),"Fresh ilaç APK hatırlatması");
          GarminMeds.loaded = ()=>true; GarminMeds.slotsForDate = ()=>[{slot:time,med:{id:"a",name:"<b>Örnek</b>"},taken}];
        } finally {window.GarminNativeNotif=originalNative;}
      } finally {window.Capacitor=originalCap;}
      const prefKey="va_fresh_reminders_"+state.auth.userId;
      const current = state.biometrics[0];
      const oldTime = current.updated_at;
      state.hydrationDay=today;
      state.waterLoaded=true;
      state.hydrationTodayMl=0;
      const clock = getIstanbulClockStr(new Date().toISOString());
      localStorage.setItem(prefKey,JSON.stringify({water:"fixed",time:"00:00",move:true,clock}));
      FreshReminders.sync();
      q("#fr-mute").click();
      check(!FreshReminders.inbox().includes("Su kaydı"),"Su sessiz");
      q("#fr-mute").click();
      const careKey="vitalarc_care_"+state.auth.userId, carePrefs=state.settings.notif_prefs;
      q("#scale-freq").value="days";
      q("#scale-freq").dispatchEvent(new Event("change",{bubbles:true}));
      check(q("#scale-freq").value==="days" && !q("#fr-days").hidden && q("#fr-info progress"),"Seçili günler ve su ilerlemesi");
      const weekday = new Date(today).getUTCDay();
      const button = q('[data-weekday="'+weekday+'"]');
      if(button.ariaPressed==="true") button.click();
      check(!FreshReminders.groups(start-1)[0].extra.keys.some(k=>JSON.parse(k)[0]==="scale"),"Bugün tartı kapalı");
      button.click();
      check(FreshReminders.groups(start-1)[0].extra.keys.some(k=>JSON.parse(k)[0]==="scale"),"Tartı günü");
      current.updated_at=new Date(Date.now()-3600000).toISOString();
      check(!FreshReminders.inbox().includes("Hareket molası") && FreshReminders.inbox().includes("Su kaydı"),"Geciken adım sessiz");
      current.updated_at=new Date().toISOString();
      state.hydrationTodayMl=VitalArcWidgets.waterGoal(state).total;
      check(FreshReminders.inbox().includes("Hareket molası") && !FreshReminders.inbox().includes("Su kaydı"),"Su hedefi ve ara hedef");
      localStorage.removeItem(prefKey);
      localStorage.removeItem(careKey);
      state.settings.notif_prefs=carePrefs;
      current.updated_at=oldTime;
      state.hydrationTodayMl=0;
      const first = groups[0];
      check(first.extra.keys.length===2 && first.schedule.at.getTime()===start,"Dakikaya göre birleştirme");
      check(!JSON.stringify(groups).includes("Örnek"),"Bildirim gizliliği");
      check(groups.filter(g=>g.schedule.at.getTime()===start+8*3600000).length===1,"Plan ve genel çakışması");
      VitalArcCardio.getBpLogs = ()=>[{measured_at:new Date(start+7*3600000).toISOString()}];
      check(!FreshReminders.groups(start-1).some(g=>g.schedule.at.getTime()===start+8*3600000),"Ölçülmüş dilim");
      FreshReminders.route(first.extra.keys);
      check(q("#fr-list").open && !q("#fr-list b") && !opened,"Birlikte ve kaçış");
      taken=true;
      FreshReminders.route(first.extra.keys);
      check(opened===1 && !q("#fr-list").open,"Tek etkin hedef");
      const connection = VitalArcAccessory.connected;
      VitalArcAccessory.connected=()=>true;
      FreshReminders.route(first.extra.keys);
      check(q("#fr-list").open && q("[data-fr-manual]") && opened===1,"Bağlı cihaz");
      q("[data-fr-close]").click();
      VitalArcAccessory.connected=connection;
      time="12:00";
      taken=false;
      GarminBodyScale.getRecords=()=>[{measured_at:new Date(start).toISOString(),weight_kg:70}];
      FreshReminders.route(first.extra.keys);
      check(opened===1 && !q("#fr-list").open,"Değişen saat ve tamamlanan tartı");
      const points=[{date:today,value:2,unit:"a"},{date:today,value:1,unit:"b"}];
      GarminLabs.getSeries=()=>[{name:"Örnek",points,latest:points[1]}];
      view.open("labs");
      const older={date:shiftIsoDate(today,-1),value:3,unit:"mg",report_id:2,flag:"high"};
      points.unshift(older);
      view.open("labs");
      const picker=q('[data-field="report"]');
      picker.value="1";
      picker.dispatchEvent(new Event("change",{bubbles:true}));
      check(dialog.textContent.includes("3 mg"),"Rapora ait sonuç");
      q('[data-fh="lab:0"]').click();
      check(dialog.textContent.includes("karşılaştırılamıyor"),"Farklı birimler");
      dialog.close();
      const host = q("#alerts-drawer-list");
      view.alerts(host,[{itemCrit:true,body:"A"},{body:"B"},{body:"C"}],"s");
      check(host.querySelectorAll("[data-ack]").length===2,"Kritik ayrı");
      host.querySelector("button").click();
      check(!view.acknowledged("s"),"Kısmi onay");
      host.querySelector('[data-ack="1"]').click();
      check(view.acknowledged("s"),"Toplu inceleme");
      view.acknowledged("x"); // v390 — başka imzaya geçip dönmek sayfa yenilemesi gibi depodan okur
      check(view.acknowledged("s") && JSON.parse(localStorage.getItem(ALERT_ACK_STORAGE_KEY)).sig==="s","Yenilemede onay kalır");
      host.querySelector("button").click();
      check(!view.acknowledged("s"),"Geri alma");
      host.replaceChildren();
      state.biometrics[0].red_flags=[{metric:"RHR",severity:"CRITICAL",value:56,threshold:55}];
      renderDashboard();
      check(!q("#fresh-alert").hidden && !q("#red-alert-banner").offsetHeight,"Fresh ikaz özeti");
      q("#fresh-alert").click();
      check(!q("#alerts-drawer").classList.contains("hidden"),"Kritik ikaza geçiş");
      q("#alerts-drawer [data-ack]").click();
      check(q("#fresh-alert").hidden,"İncelenen ikaz");
      state.biometrics[0].red_flags[0].value++;
      renderDashboard();
      check(!q("#fresh-alert").hidden,"Yeni kritik ikaz");
      q("#alerts-drawer [data-ack]").click();
      q("#alerts-drawer [data-ack]").click();
      check(!q("#fresh-alert").hidden,"İkaz geri alma");
      state.biometrics[0].red_flags=[{metric:"RHR",severity:"WARN",value:53,threshold:51},{metric:"HRV",severity:"WARN",value:43,threshold:48},{metric:"RESP",severity:"WARN",value:18,threshold:18},{metric:"SLEEP_STRESS",severity:"WARN",value:40,threshold:23}];
      renderDashboard();
      const list=q("#alerts-drawer-list");
      check(q("#alerts-count-badge").textContent==="1" && list.querySelectorAll("[data-ack]").length===1 && list.textContent.includes("Toparlanma eksik") && list.textContent.includes("sınırda") && !list.textContent.includes("Kalp Dengesi") && q("#alerts-drawer-title").textContent==="İkazlar","Toparlanma tek sorun");
      // Garmin nabız ikazında en sakin yarım saat: 04:10–04:40. Boşluklu ya da seyrek veride yazılmaz.
      const base=state.biometrics[0], brand=state.settings.device_brand;
      const calm=(extra,flags=[{metric:"RHR",severity:"WARN",value:53,threshold:51}])=>{
        state.biometrics[0]={...base,red_flags:flags,raw_payload:{telemetry_extra:extra}};
        renderDashboard();
        return list.querySelector(".fa-card").textContent;
      };
      const curve=Array.from({length:300},(_,i)=>i>=125 && i<140 ? 48 : 60);
      state.settings.device_brand="garmin";
      check(!isHcAccount(),"Garmin hesabı");
      let text=calm({hr_2min:curve});
      check(text.includes("En sakin aralık04:10–04:40 hesaplanan") && text.includes("saatini göndermez"),"En sakin aralık");
      check(calm({hr_2min:curve.map((v,i)=>i===130 ? null : v)}).includes("04:10–04:40"),"Tek boşluk aralığı bozmaz");
      check(calm({hr_2min:curve.map((v,i)=>i>=20 && i<35 ? (i<24 ? 40 : null) : v)}).includes("04:10–04:40"),"Az ölçümlü yarım saat seçilmez");
      check(calm({hr_2min:Array.from({length:720},(_,i)=>i>=705 ? 48 : 60)}).includes("23:30–24:00"),"Gün sonu");
      for (const extra of [{},{hr_2min:curve.slice(0,14)},{intraday_hr:[{time:"04:10",hr:48}]}])
        check(!calm(extra).includes("En sakin"),"Eğri yoksa aralık yok");
      check(!calm({hr_2min:curve},[{metric:"HRV",severity:"WARN",value:43,threshold:48}]).includes("En sakin"),"Yalnız nabız ikazında");
      state.settings.device_brand="samsung";
      check(isHcAccount() && !calm({hr_2min:curve}).includes("En sakin"),"Samsung kartı değişmez");
      state.settings.device_brand=brand;
      state.biometrics[0]=base;
      state.biometrics[0].red_flags=[];
      renderDashboard();
      renderSettings(true);
      const threshold=q("#inp-rhr-warn");
      const before=threshold.value;
      threshold.value="56";
      threshold.dispatchEvent(new Event("input",{bubbles:true}));
      check(q("#fh-impact").textContent.includes("6 / 6"),"Eşik önizlemesi");
      threshold.value=before;
      threshold.dispatchEvent(new Event("input",{bubbles:true}));
      check(!state._settingsFormDirty,"Eşik taslağını geri al");
      taken=true;
      VitalArcReminders.load=()=>({});
      VitalArcBpDoctor.loadPlan=()=>null;
      state.notifications=[{created_at:new Date().toISOString(),id:"a",title:"a"},{created_at:new Date().toISOString(),id:"b",title:"b",read_at:new Date().toISOString()}];
      renderNotifications();
      check(q("#notif-list").querySelectorAll("h3").length===1, "Gün gün");
      q('[data-read-filter="1"]').click();
      check(q("[data-notif-id=a]") && !q("[data-notif-id=b]"),"Okunmamış");
      q('[data-read-filter="0"]').click();
      check(q("[data-notif-id=b]"),"Tümü");
      check(!q(".notif-del-btn") && q(".notif-group [data-notif-row=a] .notif-dot") && q("#notif-list time").textContent.length===5,"Bildirim satırı");
      q("[data-notif-more=a]").click();
      check(q("[data-notif-row=a]").dataset.open==="1","Seçenekler Sil'i açar");
      q("[data-notif-row=a] [data-notif-del]").click();
      await new Promise(r=>setTimeout(r,400));
      check(!q("[data-notif-id=a]") && q("#notif-undo.show") && state.notifications.length===2,"Silme geri alınabilir");
      q("#notif-undo button").click();
      check(q("[data-notif-id=a]") && !q("#notif-undo.show"),"Geri al");
    } finally {
      [VitalArcReminders.load,VitalArcBpDoctor.loadPlan,GarminMeds.loaded,GarminMeds.slotsForDate,GarminBodyScale.reminderSettings,openManualScaleModal,VitalArcCardio.getBpLogs,GarminLabs.getSeries,GarminBodyScale.getRecords]=saved;
      state.notifications=[];
      renderNotifications();
      q("#toast").classList.remove("show");
    }
  });
  await page.evaluate(async()=>{
    const today = getIstanbulTodayIso();
    const make = (i,source)=>({measured_at:today+"T08:"+String(i).padStart(2,"0")+":00+03:00",source,systolic:110,diastolic:70,pulse_bpm:60});
    const rows = Array.from({length:38},(_,i)=>make(i,i===37?"screenshot_ai":"manual"));
    const original = [readHealthRows,VitalArcCardio.getBpLogs,arPdfFromJpegs];
    try {
      VitalArcCardio.init({getAuth:()=>state.auth,escapeHtml});
      VitalArcCardio.getBpLogs=()=>rows;
      VitalArcCardio.setData(rows,[]);
      VitalArcHealthDetail.open("bp");
      const det=document.querySelector("#cardio-detail");
      det.querySelector("[data-cardio-all]").click();
      if (det.querySelectorAll(".fh-bp-row").length!==38 || det.querySelectorAll(".fh-bp-day").length!==1 || !det.querySelector(".fh-bp-cat").textContent.includes("Optimal") || !det.textContent.includes("Elle · nabız 60"))
        throw Error("Tansiyon listesi "+[det.querySelectorAll(".fh-bp-row").length,det.querySelectorAll(".fh-bp-day").length]);
      det.close();
      readHealthRows=async()=>rows;
      let result;
      arPdfFromJpegs=(pages,title)=>{result=original[2](pages,title);return result;};
      VitalArcBpDoctor.openPeriodPicker();
      document.querySelector("#fh-device").value="Elle girildi";
      document.querySelector("#fh-times").checked=true;
      document.querySelector('[data-bpdoc-period="7"]').click();
      await document.fonts.ready;
      for(let i=0;i<30&&!result;i++) await new Promise(r=>setTimeout(r,50));
      if (!result || !(await result.slice(0,500).text()).includes("/Count 3") || !document.querySelector("#ecg-sheet-card").textContent.includes("37 ölçüm"))
        throw Error("Kaynaklı saatli rapor "+document.querySelector("#ecg-sheet-card").textContent.slice(0,180));
      const summary=document.querySelector(".ufuk-bp-summary");
      if (summary?.textContent.trim().replace(/\s/g,"")!=="Sabah110/70Akşam—") throw Error("Sabah ve boş akşam özeti");
      const nav=document.querySelector(".ufuk-pdf-pages");
      const [prev,next]=nav.querySelectorAll("button");
      const image=document.querySelector(".bpdoc-preview");
      const first=image.src;
      for (const [button,n] of [[next,2],[next,3],[prev,2],[prev,1]]) {
        const before=image.src;
        button.click();
        for(let i=0;i<30&&image.src===before;i++) await new Promise(r=>setTimeout(r,30));
        if (image.src===before || (image.src===first)!==(n===1) || nav.querySelector("span").textContent!==n+" / 3" ||
            prev.disabled!==(n===1) || next.disabled!==(n===3)) throw Error("PDF sayfa geçişi "+n);
      }
    } finally {
      [readHealthRows,VitalArcCardio.getBpLogs,arPdfFromJpegs]=original;
      VitalArcCardio.closeSheet();
    }
  });
  await page.evaluate(async()=>{
    const med = {id:"test",name:"Örnek",times:["09:00"],dose:"1 tablet",half_tablet_times:["09:00"],active:true};
    const logs = [];
    const db = {from(table){return {
      select(){return this;},eq(){return this;},order(){return this;},gte(){return this;},
      limit(){return {data:table==="medications"?[med]:[...logs]};},
      delete(){logs.length=0;return this;},
      insert(data){logs.push(data);return this;},single(){return {data:logs[0]};}
    };}};
    await GarminMeds.initForUser(state.auth,db);
    // v589 — Bugün'ün ilaç kutusu ve plan satırı işaretlenen dozu hemen görür.
    const goalCard = document.querySelector("#home-goal-card"), told = [];
    const drawGoals = ()=>VitalArcOnboarding.renderGoalCard({goals:["fitness"],survey:{tracking:["meds"]}},state.settings,state);
    const tell = ()=>told.push((goalCard.querySelector('[data-ob-go="health:meds"] .va-goal-sub')?.textContent || "")+
      (document.querySelector("#home-today-steps").textContent.includes("Bugünkü ilaçların tamam")?" + plan":""));
    drawGoals(); tell();
    VitalArcHealthDetail.open("meds");
    if(!document.querySelector("#fh-detail progress") || !document.querySelector("#fh-detail").textContent.includes("½ tablet")) throw Error("Doz ve ilerleme");
    for(const total of [1,0]){
      document.querySelector('[data-fh^="dose:"]').click();
      await new Promise(r=>setTimeout(r,0));
      if(logs.length!==total) throw Error("Günlük alım ve geri alma");
      tell();
    }
    document.querySelector("#fh-detail").close();
    const head = goalCard.firstElementChild;
    await GarminMeds.markToday(med.id,"09:00");
    await GarminMeds.markToday(med.id,"09:00");
    tell();
    if(goalCard.firstElementChild!==head) throw Error("Hedef kartı baştan çizildi, yazılan yorum silinir");
    // v590 — Aynı gün öne gelince seçilen gün kalır. Ertesi gün dünün işaretleri bugünmüş gibi durmaz.
    const Now = Date, title = ()=>document.querySelector("#med-selected-day-title").textContent, show = ()=>document.dispatchEvent(new Event("visibilitychange"));
    const first = title(); selectMedDate(shiftIsoDate(getIstanbulTodayIso(),-1)); const past = title(); show(); const kept = title(); selectMedDate(getIstanbulTodayIso());
    Date = class extends Now { constructor(...a){ super(...(a.length ? a : [Now.now()+864e5])); } static now(){ return Now.now()+864e5; } };
    try { show(); tell(); } finally { Date = Now; }
    const next = title(), ticks = document.querySelector("#med-today-badge").textContent; show(); tell();
    if(past===first || kept!==past || next===first || !next.startsWith("Bugünün Planı") || ticks!=="0/1" || title()!==first) throw Error("Ertesi gün "+[first,past,kept,next,ticks,title()].join(" · "));
    med.times=["09:00","13:00"]; await GarminMeds.refresh(); tell(); // iki dozdan biri alındı
    med.times=["11:00"];
    med.half_tablet_times=[];
    const history = GarminMeds.historyForDate(getIstanbulTodayIso());
    if(logs.length!==1 || history[0].dose!=="½ tablet" || !history[0].taken || history[1].taken) throw Error("Doz geçmişi");
    // v585 — İşaret dairesi yuvarlak, dokunma alanı 44 piksel. "Günlük plan" ile "İlaçları yönet" kartları ayrı durur.
    openHealthSection("meds");
    const dose = document.querySelector("#med-today-list .med-check");
    dose.scrollIntoView({block:"center"});
    const at = dose.getBoundingClientRect(), hit = dy=>document.elementFromPoint(at.x+at.width/2,at.y+at.height/2+dy)===dose;
    if(!(at.width>0) || at.width!==at.height || !hit(-21) || !hit(21)) throw Error("İlaç işaret dairesi "+at.width+"×"+at.height);
    const gap = document.querySelector("#med-manage-acc").getBoundingClientRect().top-document.querySelector("#med-card").getBoundingClientRect().bottom;
    if(!(gap>=8)) throw Error("İlaç kartları yapışık "+gap);
    // v588 — Gün kutusunda gün adı üstte, sayısı altta. "Cum 25" kendiliğinden kırılıp öteki günlerden ayrı durmaz.
    const strip = [...document.querySelectorAll("#med-week-strip .med-day")];
    if(strip.length!==7 || strip.some(d=>{const [name,num]=[...d.querySelectorAll("span")].map(s=>s.getBoundingClientRect()); return !num || !name.height || num.top<name.bottom || !/^\S+ \d+/.test(d.textContent);})) throw Error("Gün kutusu "+strip[0]?.outerHTML);
    // v589 — Yüzde Türkçe yazılır: "%50"
    const shares = strip.map(d=>d.querySelector("b").textContent);
    if(!shares.some(t=>/^%\d+$/.test(t)) || shares.some(t=>/\d%/.test(t))) throw Error("Gün kutusu yüzdesi "+shares);
    // v585 — Tahlil › Klinik özet: yenile düğmesi kare, kartın sağ kenarına yapışmaz.
    openHealthSection("labs");
    const lab = document.querySelector("#lab-ai-box"), wasHidden = lab.classList.contains("hidden");
    lab.classList.remove("hidden");
    const card = lab.getBoundingClientRect(), redo = document.querySelector("#btn-lab-ai-refresh").getBoundingClientRect();
    lab.classList.toggle("hidden",wasHidden);
    if(!(redo.width>0) || redo.width!==redo.height || !(card.right-redo.right>=12)) throw Error("Klinik özet düğmesi "+redo.width+"×"+redo.height+", boşluk "+(card.right-redo.right));
    // Silinen kart ilaçlar yenilenince geri gelmez (başka hesap). Hiç doz yokken "tamam" yazılmaz.
    goalCard.replaceChildren(); await GarminMeds.refresh(); tell();
    GarminMeds.reset(); drawGoals(); tell();
    if(told.join("|")!=="Dozlarını işaretle|Dozların tamam + plan|Dozlarını işaretle|Dozların tamam + plan|Dozlarını işaretle|Dozların tamam + plan|Dozlarını işaretle||Dozlarını işaretle") throw Error("İlaç kutusu "+told.join("|"));
    renderDashboard();
  });
  // v588 — Birleşik klinik özet, ilaç listesi ya da raporlar değişince Tahlil açıldığında bir kez yenilenir.
  // Kayıtlı iz sunucunun kendi satırıyla kurulur: sunucu izi değiştirirse bu test de kırılır.
  const line = fs.readFileSync("supabase/functions/parse-lab-report/index.ts","utf8").match(/const fingerprint = (`.*`);/)[1].replaceAll(": any","");
  const print = new Function("reportIds","results","activeMeds","return "+line);
  const vitamin = {id:"v",name:"Örnek vitamin",dose:"1 tablet",times:["09:00"],active:true}, drop = {id:"d",name:"Damla",dose:null,times:["10:00"],active:true}, off = {id:"k",name:"Kapalı",dose:null,times:["11:00"],active:false};
  await page.evaluate(async({vitamin,drop,off,old})=>{
    const uid = state.auth.userId, saved = [readHealthRows,VitalArcPlan.can,window.fetch], calls = [];
    const report = (id,date) => ({id,user_id:uid,report_date:date,created_at:date,lab_name:null}), reports = [report("b2","2025-02-01"),report("a1","2025-01-01")];
    const meds = [vitamin,off], q = s=>document.querySelector(s), text = ()=>q("#lab-ai-text").textContent, wait = ()=>new Promise(r=>setTimeout(r,20));
    let row = {fingerprint:old,summary:"Kayıtlı özet"}, reply = {ok:true,summary:"Yenilenen özet"}, during;
    const db = {auth:{getSession:async()=>({data:null})},from(table){return {select(){return this;},eq(){return this;},order(){return this;},gte(){return this;},
      limit(){return {data:table==="medications" ? meds.map(m=>({...m})) : []};},maybeSingle(){return {data:row};}};}};
    const visit = async()=>{ openHealthSection("meds"); openHealthSection("labs"); await wait(); };
    const check = (n,shown,name)=>{ if (calls.length!==n || text()!==shown) throw Error("Klinik özet · "+name+": "+calls.length+" istek, "+text()); };
    try {
      VitalArcPlan.can = ()=>true;
      readHealthRows = async table=>table==="lab_reports" ? reports.map(r=>({...r})) : [{id:"r1",report_id:"a1",user_id:uid,test_name:"Ferritin",value:50,unit:"ng/mL",ref_low:30,ref_high:400}];
      window.fetch = async(url,opt)=>{ if (!String(url).includes("parse-lab-report")) throw Error("Beklenmeyen istek "+url); calls.push(JSON.parse(opt.body)); during = text(); return {ok:reply.ok,json:async()=>reply}; };
      await GarminMeds.initForUser(state.auth,db); await GarminLabs.initForUser(state.auth,db); await visit();
      check(0,"Kayıtlı özet","liste aynıyken istek gitmez");
      meds.push(drop); await GarminMeds.refresh(); await wait();
      check(0,"Kayıtlı özet","ilaç kaydetmek istek göndermez");
      await visit(); check(1,"Yenilenen özet","ilaç eklenince");
      if (JSON.stringify(calls[0])!=='{"action":"analyzeSummary","report_id":null,"force":false}' || !during.startsWith("Tahliller yorumlanıyor")) throw Error("Klinik özet isteği "+JSON.stringify(calls[0])+" "+during);
      await visit(); check(1,"Yenilenen özet","ikinci açılışta istek gitmez");
      const change = async(list,answer)=>{ meds.splice(0,9,...list,off); reply = answer; await GarminMeds.refresh(); await visit(); };
      await change([vitamin],{ok:true,summary:"Damlasız özet"}); check(2,"Damlasız özet","ilaç silinince");
      await change([drop,vitamin],{ok:true,summary:"Damlalı özet"}); check(3,"Damlalı özet","aynı ilaç geri gelince");
      await change([drop],{ok:false,error:"Örnek hata"}); check(4,"Damlalı özet","hata eski metni silmez");
      await visit(); check(4,"Damlalı özet","hatadan sonra yinelenmez");
      // Rapor eklendi: sunucudaki satır hâlâ eski raporların özeti. Kayıt sunucuda güncelse yanıt izsiz gelir.
      reports.unshift(report("c3","2025-03-01")); reply = {ok:true,summary:"Üç raporun özeti",cached:true};
      await GarminLabs.refresh(); await wait(); check(5,"Üç raporun özeti","yeni rapor");
      await visit(); check(5,"Üç raporun özeti","sunucudaki kayıt güncelse yinelenmez");
      row = {fingerprint:"eski",summary:"Kayıtlı özet"}; GarminMeds.reset();
      await GarminLabs.refresh(); await wait(); check(5,"Kayıtlı özet","ilaçlar okunamadıysa istek gitmez");
    } finally { [readHealthRows,VitalArcPlan.can,window.fetch] = saved; GarminMeds.reset(); GarminLabs.reset(); }
  },{vitamin,drop,off,old:print(["b2","a1"],Array(7),[vitamin])});
  await page.evaluate(async()=>{
    const saved = [VitalArcFresh.active,VitalArcAccessory.connected,VitalArcPlan.can,window.GarminNativeNotif];
    let settingRow = null, scheduled = [], cancelled = 0;
    const db = {from(table){return {
      select(){return this;},eq(){return this;},order(){return this;},
      limit(){return {data:[],error:null};},
      maybeSingle(){return {data:table==="user_settings"?settingRow:null,error:null};}
    };}};
    try {
      VitalArcFresh.active = ()=>false;
      window.GarminNativeNotif = {
        requestNotificationPermission(){},
        cancelWeighInReminder(){cancelled++;},
        scheduleWeighInReminder(at,title,shortBody,fullBody){scheduled.push({at,title,shortBody,fullBody});}
      };
      await GarminBodyScale.initForUser(state.auth,db);
      if (scheduled.length || !cancelled) throw Error("Yeni kullanıcıda tartı bildirimi kapalı kalmalı");
      settingRow = {weigh_in_reminder_enabled:true,weigh_in_interval_days:3,weigh_in_reminder_time:"08:00"};
      VitalArcAccessory.connected = k=>k==="body";
      VitalArcPlan.can = ()=>false;
      await GarminBodyScale.refresh();
      let last = scheduled.at(-1);
      if (!last || last.title!=="Tartılma zamanı" || !last.fullBody.includes("Health Connect") || /honor/i.test(last.fullBody))
        throw Error("HC bağlı tartı bildirimi: "+JSON.stringify(last));
      VitalArcAccessory.connected = ()=>false;
      VitalArcPlan.can = k=>k==="scale_ocr_ai";
      await GarminBodyScale.syncWeighInReminder();
      last = scheduled.at(-1);
      if (!last || !last.fullBody.includes("ekran görüntüsünü") || /honor/i.test(last.fullBody))
        throw Error("Pro tartı bildirimi: "+JSON.stringify(last));
      VitalArcPlan.can = ()=>false;
      await GarminBodyScale.syncWeighInReminder();
      last = scheduled.at(-1);
      if (!last || !last.fullBody.includes("＋ menüsünden") || last.fullBody.includes("ekran görüntüsü") || /honor/i.test(last.fullBody))
        throw Error("Temel tartı bildirimi: "+JSON.stringify(last));
    } finally {
      [VitalArcFresh.active,VitalArcAccessory.connected,VitalArcPlan.can,window.GarminNativeNotif] = saved;
      GarminBodyScale.reset();
    }
  });
  for (const width of [320,390,430]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["classic","weather_sunny"]) {
      await page.evaluate(theme=>{
        document.documentElement.dataset.theme=theme;
        const dialog = document.querySelector("#fh-detail"), sheet = document.querySelector("#measure-detail");
        const fits = (box,name) => { if (!box.open || box.scrollWidth>box.clientWidth+1) throw Error(name+" · "+innerWidth); };
        for (const k of ["body","meds","labs","findings","temp","rhythm"]) {
          VitalArcHealthDetail.open(k);
          for(let i=0;i<Math.max(1,dialog.querySelectorAll("[data-fh^='tab:']").length);i++){
            dialog.querySelector('[data-fh="tab:'+i+'"]')?.click();
            fits(dialog,k+" "+i);
          }
        }
        dialog.close();
        for (const k of ["bb","hrv","resp","heart","sleep","stress"]) {
          VitalArcHealthDetail.open(k);
          for (const p of [...document.querySelectorAll("#measure-period button")].map(b=>b.dataset.period)) {
            document.querySelector('#measure-period [data-period="'+p+'"]').click();
            fits(sheet,k+" "+p);
          }
          sheet.close();
        }
        for (const k of ["bp","ecg"]) {
          VitalArcHealthDetail.open(k);
          fits(document.querySelector("#cardio-detail"),k);
          document.querySelector("#cardio-detail").close();
        }
        VitalArcHealthDetail.open("sleep");
      },theme);
      if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:"/private/tmp/va-sleep"+width+theme+".png"});
      await page.evaluate(()=>document.getElementById("measure-detail").close());
    }
  }
  await page.setViewportSize({width:390,height:844});
  // v560 — Dönem seçilince sekme vurgusu oynamaz; dönem vurgusu soldan değil eski seçimden kayar, kartlar kıpırdamaz.
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.evaluate(async()=>{
    const dialog=document.querySelector("#fh-detail"), bars=()=>[...dialog.querySelectorAll(".fh-tabs")];
    const target=bar=>bar.querySelector('[aria-pressed="true"]').offsetLeft;
    const place=bar=>{
      const pill=bar.querySelector(".ufuk-seg-pill"), style=pill && getComputedStyle(pill);
      return style?.opacity==="1" ? Math.round(new DOMMatrix(style.transform).m41) : "yok";
    };
    const check=(ok,msg)=>{ if(!ok) throw Error("Sekme vurgusu · "+msg); };
    VitalArcHealthDetail.open("rhythm","",1);
    check(bars().length===2 && bars().every(bar=>place(bar)===target(bar)),"açılışta seçili düğmenin altında "+bars().map(place));
    for (const command of ["range:90","range:30","range:7","tab:0"]) {
      const from=bars().map(place), seen=[], slid=new Set();
      dialog.querySelector(`[data-fh="${command}"]`).click();
      do {
        await new Promise(requestAnimationFrame);
        seen.push(bars().map(place));
        bars().forEach((bar,i)=>{ if (bar.querySelector(".ufuk-seg-pill")?.getAnimations().some(a=>a.transitionProperty==="transform")) slid.add(i); });
        check(!dialog.getAnimations({subtree:true}).some(a=>a.animationName),command+" kartlar kıpırdamaz");
      } while (seen.length<90 && bars().some((bar,i)=>seen.at(-1)[i]!==target(bar)));
      bars().forEach((bar,i)=>{
        const path=seen.map(row=>row[i]), to=target(bar), low=Math.min(from[i],to), high=Math.max(from[i],to);
        check(path.at(-1)===to && path.every(x=>x>=low && x<=high) && slid.has(i)===(low<high),command+" "+from[i]+" → "+to+": "+path);
      });
    }
    dialog.close();
  });
  await page.emulateMedia({reducedMotion:"reduce"});
  // v561 — Sekmeli pencerenin boyu sabittir: sekme, dönem ya da kaynak seçilince sekmeler dikey oynamaz.
  await page.evaluate(()=>{
    const dialog=document.querySelector("#fh-detail");
    const commands=()=>[...dialog.querySelectorAll(".fh-tabs button")].map(b=>b.dataset.fh);
    const place=()=>dialog.offsetHeight+" / "+dialog.querySelector(".fh-tabs").offsetTop;
    for (const k of ["rhythm","body","meds","labs"]) {
      VitalArcHealthDetail.open(k);
      const first=place();
      const press=command=>{
        [...dialog.querySelectorAll("[data-fh]")].find(b=>b.dataset.fh===command).click();
        if (place()!==first) throw Error("Sekmenin yeri · "+k+" "+command+" · "+first+" → "+place());
      };
      for (const t of commands().filter(c=>c.startsWith("tab:"))) {
        press(t);
        commands().filter(c=>!c.startsWith("tab:")).forEach(press);
      }
    }
    dialog.close();
  });
  // v562 — Pencerelerde tarih gün.ay.yıl yazılır, düğme ham günü taşır. Tahlil farkı işaretli, birimi ayrıdır. Dönem çubuğu üstündeki düğmeye yapışmaz.
  await page.evaluate(()=>{
    const dialog=document.querySelector("#fh-detail"), today=getIstanbulTodayIso();
    const check=(ok,msg)=>{ if (!ok) throw Error("Pencere yazısı · "+msg); };
    const saved=[GarminLabs.getSeries,GarminMeds.loaded,GarminMeds.historyForDate,state.biometrics];
    const show=(k,i)=>{ VitalArcHealthDetail.open(k); dialog.querySelector(`[data-fh="tab:${i}"]`)?.click(); return dialog.textContent; };
    const point=(date,value,report_id)=>({date,value,unit:"br",report_id});
    GarminLabs.getSeries=()=>[{name:"Örnek",points:[point("2025-02-03",5,1),point("2025-03-04",2.5,2),point("2025-04-05",4,3),point("2025-05-06",4,4)]}];
    GarminMeds.loaded=()=>true;
    GarminMeds.historyForDate=()=>[{id:"a",slot:"09:00",name:"Örnek",dose:"1",taken:true}];
    state.biometrics=Array.from({length:12},(_,i)=>({log_date:shiftIsoDate(today,-i),sleep_seconds:25200,steps:5200+i,raw_payload:{}}));
    try {
      for (const [k,i,day] of [["rhythm",0,shiftIsoDate(today,-1)],["findings",0,shiftIsoDate(today,-1)],["meds",0,today],["meds",2,shiftIsoDate(today,-6)],["labs",0,"2025-05-06"],["labs",1,"2025-02-03"]]) {
        const text=show(k,i);
        check(text.includes(fmtDateDmy(day)) && !/\d{4}-\d\d-\d\d/.test(text),k+" "+i+" tarih");
      }
      const deltas=[...dialog.querySelectorAll(".fh-row")].filter(r=>r.firstChild.textContent==="Fark").map(r=>r.lastChild.textContent);
      check(deltas.join(" | ")==="Değişim yok | +1,5 br | −2,5 br","fark "+deltas);
      show("meds",2);
      check(dialog.querySelector('[data-fh^="medDay:"]').dataset.fh==="medDay:"+today,"ilaç günü");
      show("body",1);
      const [,range,source]=[...dialog.querySelectorAll(".fh-tabs")].map(b=>b.getBoundingClientRect());
      const button=[...dialog.querySelectorAll(":scope > button")].at(-1).getBoundingClientRect();
      check(range.top-button.bottom===source.top-range.bottom,"dönem çubuğunun boşluğu "+(range.top-button.bottom));
    } finally {
      [GarminLabs.getSeries,GarminMeds.loaded,GarminMeds.historyForDate,state.biometrics]=saved;
      dialog.close();
    }
  });
  await page.evaluate(async()=>{
    const check=(ok,msg)=>{ if(!ok) throw Error("Ufuk döngü · "+msg); };
    const savedSettings=state.settings;
    const savedTab=state.activeTab;
    const today=getIstanbulTodayIso();
    const s1=shiftIsoDate(today,-17), s2=shiftIsoDate(today,-45);
    const db={from(table){return {
      select(){return this;}, eq(){return this;}, order(){return this;}, gte(){return this;},
      limit(){
        if(table==="menstrual_cycles") return {data:[{id:"c1",start_date:s1,end_date:shiftIsoDate(s1,4)},{id:"c2",start_date:s2,end_date:shiftIsoDate(s2,4)}],error:null};
        if(table==="cycle_day_logs") return {data:[{log_date:today,mood:"calm"}],error:null};
        return {data:[],error:null};
      }
    };}};
    try {
      state.settings={...savedSettings,gender:"female",cycle_length_days:28,period_length_days:5};
      await GarminCycle.initForUser(state.settings,state.auth,db);
      window.openProfileTab("health");
      window.switchHealthSubTab("cycle");
      const wrap=document.getElementById("health-panel-cycle-body");
      check(wrap.querySelectorAll(".ufuk-cy-tabs button").length===3,"üç sekme");
      check(!wrap.querySelector("[data-calendar]") && wrap.querySelector(".ufuk-cy-privacy") && wrap.textContent.includes("18. gün"),"Bugün özeti");
      wrap.querySelector(".ufuk-cy-primary").click();
      check(wrap.querySelector('[data-cy-tab="calendar"].is-active') && wrap.querySelector(".cy-rows"),"Kayıt ekle → Takvim");
      wrap.querySelector('[data-cy-tab="today"]').click();
      wrap.querySelector('[data-cy-day]').click();
      check(wrap.querySelector('[data-cy-tab="calendar"].is-active') && wrap.querySelector(".cy-rows"),"Takvim gününden kayıt");
      wrap.querySelector('[data-cy-tab="today"]').click();
      wrap.querySelector('button.ufuk-cy-row[data-cy-tab="history"]').click();
      check(wrap.querySelector('[data-cy-tab="history"].is-active') && wrap.querySelector(".cy-ring") && wrap.querySelectorAll("details.cy-more[open]").length===1,"Geçmiş sekmesi tekil");
      wrap.querySelector('[data-cy-tab="today"]').click();
    } finally {
      window._ufukCycleCleanup = async ()=>{
        state.settings=savedSettings;
        await GarminCycle.initForUser(savedSettings,state.auth,null);
        window.switchHealthSubTab?.("overview");
        window.openProfileTab(savedTab||"dashboard");
      };
    }
  });
  for (const width of [320,390,412]) {
    await page.setViewportSize({width,height:844});
    for (const theme of ["classic","weather_sunny"]) {
      await page.evaluate(t=>{
        document.documentElement.dataset.theme=t;
        const p=document.getElementById("health-panel-cycle");
        if (!p.clientWidth || p.scrollWidth>p.clientWidth+1) throw Error("Ufuk döngü genişlik "+innerWidth+" "+t+" "+p.scrollWidth+"/"+p.clientWidth);
      },theme);
    }
  }
  await page.evaluate(()=>window._ufukCycleCleanup());
  await page.setViewportSize({width:390,height:844});
  console.log("Fresh sağlık ve hatırlatma kontrolleri geçti.");
};
