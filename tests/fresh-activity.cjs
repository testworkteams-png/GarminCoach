// Ölçümlerim, kutucuk ve Sağlık girişlerinin aynı ekrana gelişini, gün seçimini ve tek adımda dönüşü sına.
module.exports = async (page, owner) => {
  await page.reload();
  if (!await owner()) throw Error("Ölçüm test oturumu");
  await page.setViewportSize({width:320,height:740});
  await page.evaluate(async () => {
    const q = s=>document.querySelector(s);
    const check = (ok,msg)=>{if (!ok) throw Error(msg);};
    const today = getIstanbulTodayIso(), d = q("#measure-detail");
    const events = {};
    window.Capacitor={Plugins:{App:{addListener:(k,f)=>events[k]=f}}};
    initCapacitorBackButton();
    state.settings={home_layout:{ufuk_vitals:["hr","today_live","hrv","sleep"]},birth_year:1990};
    state.biometrics=Array.from({length:32},(_,i)=>({
      log_date:shiftIsoDate(today,-i),rhr:55+i,min_hr:50+i,max_hr:120,steps:i===1?0:7000+i,
      vo2_max:45+i,endurance_score:5300+i,fitness_age:32,
      raw_payload:{telemetry_extra:{intraday_hr:[{time:"08:00",hr:70+i},{time:"08:02",hr:78+i}],
        floors:{ascended:9,meters_up:30},metabolism:{active_min:35,bmr_kcal:1550,active_kcal:350,total_kcal:1900}}}
    }));
    VitalArcPlan.initForUser({plan_tier:"free"},{userId:"free"});
    const press = period=>q(`#measure-period [data-period="${period}"]`).click();
    const marks = ()=>[...d.querySelectorAll("#measure-chart .mp-grid b")];
    const text = id=>q("#measure-"+id).innerText;
    const step = way=>q(`[data-measure-step="${way}"]`).click();
    // Temel üyelik: Gün, 7 ve 14 gün, karşılaştırma ve satırlar açık; laboratuvar ayrıntısı ve yatay grafik Plus'ta.
    focusHomeMetric("hr");
    check(q("#measure-content .plan-lock-overlay").offsetWidth && !q("#lab-hr-kpis").offsetWidth,"Üyelik kilidi");
    check([...q("#measure-period").querySelectorAll("button")].map(b=>b.textContent).join()==="Gün,7 gün,14 gün","Temel dönemler");
    check(marks().length===7 && text("value")==="55 bpm" && !q("#measure-chart .va-wide-btn").offsetWidth,"Temel 7 gün");
    press("14");
    check(marks().length===14 && q("#measure-chart h3").textContent==="Son 14 gün","Temel 14 gün");
    q('[data-measure-row="pair"]').click();
    check(q("#measure-pair").offsetWidth && q("#measure-pair").dataset.key==="today_live","Temel karşılaştırma");
    press("day");
    check(!q("#measure-chart").offsetWidth && text("day").includes("120 bpm"),"Temel gün: saatli grafik yok, gün bilgisi var");
    for (const key of ["hr_live","floors"]) {
      focusHomeMetric(key);
      check(text("value")===({hr_live:"50–120 bpm",floors:"9 kat"})[key] && !q("#measure-period").offsetWidth && !q("#measure-chart").offsetWidth && q("#measure-content .plan-lock-overlay").offsetWidth,"Temel kilitli "+key);
    }
    d.close();
    VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
    renderDashboard();
    toggleHomeBarsAccordion(true);
    const bar = key=>q(`#home-bars-acc-body .home-bar-row[data-metric="${key}"]`);
    const fillColor = key=>getComputedStyle(bar(key).querySelector(".home-bar-fill")).backgroundColor;
    check(bar("hr").querySelector(".home-bar-trend")?.textContent==="↓ 4","Ölçümlerim nabız eğilimi");
    check(fillColor("hr")!==fillColor("today_live") && fillColor("hr")===getComputedStyle(bar("hr").querySelector(".home-bar-ic svg")).color,"Ölçümlerim ölçüm rengi");
    check(!bar("hr").dataset.tone && !bar("hr").querySelector(".home-bar-dot"),"Ölçümlerim sessiz durum");
    state.activities=[{activity_name:"Örnek",activity_type:"running",distance_meters:6000,duration_seconds:1800,avg_hr:125,start_time_local:today+"T10:00:00"}];
    const row = key=>[...document.querySelectorAll(".home-bar-row")].find(el=>el.dataset.onClick.includes("'"+key+"'")).click();
    const chart = ()=>Chart.getChart(d.querySelector("[data-measure]:not([hidden]) canvas"));
    const measured = ()=>Chart.getChart("measureChart"), flip = ()=>d.querySelector("#measure-chart .va-wide-btn").click();
    // Pencerenin kapanma olayı sonraki görevde gelir. İçerik ancak o zaman yerine döner.
    const flat = ()=>new Promise(done=>{ d.querySelector(".va-wide").addEventListener("close",done); flip(); });
    for (const [key,id] of [["hr_live"],["steps"],["floors"],
      ["vo2","labVo2Chart"],["endurance","labEnduranceChart"],["fitness_age","labFitAgeChart"]]) {
      const listed = id && bar(key).innerText;
      row(key);
      check(d.open && (id ? chart().canvas.id===id && chart().width>0 : q("#measure-chart").offsetWidth) && d.scrollWidth<=d.clientWidth+1,key+" grafik ve genişlik");
      const values = id && chart().data.datasets[0].data;
      if (key==="hr_live") {
        check(measured().width>0 && measured().data.datasets[0].data.map(p=>p.x+" "+p.y).join()==="480 70,482 78","Gün içi seri");
        check(measured().scales.x.ticks.map(t=>t.label).join(" ")==="08:00 08:15","Gün içi saatler");
        press("30");
        check(marks().length===30 && marks().every(m=>m.querySelector("i") && m.querySelector("u")),"Günlük aralık ve dinlenik nabız");
        flip();
        check(measured().data.datasets.map(s=>s.label).join()==="Gün aralığı,Dinlenik nabız" && measured().data.datasets[0].data.at(-1).join()==="50,120","Yatay günlük aralık");
        await flat();
      }
      if (key==="steps") {
        check(text("date")==="Dün" && text("value")==="0" && text("status").startsWith("Hedef %0"),"Dünkü sıfır adım");
        step(1);
        check(text("date")==="Bugün" && text("value")==="7.000" && q('[data-measure-step="1"]').disabled,"Dünden bugüne");
        const moveText = q("#lab-move-kpis").textContent+" "+q("#measure-day").textContent;
        check(moveText.includes("1.900 kcal") && !/\d{4,} kcal/.test(moveText),"v522 kalori binlik noktalı "+moveText);
        flip();
        const dayLabels = measured().data.labels, lastDay = state.biometrics[0].log_date;
        check(dayLabels.at(-1)===lastDay.slice(8,10)+"."+lastDay.slice(5,7) && dayLabels.every(l=>/^\d{2}\.\d{2}$/.test(l)),"v523 grafik tarihi gün.ay "+dayLabels.at(-1));
        check(measured().data.datasets[1].label==="Aktif enerji (kcal)" && measured().data.datasets[1].data.at(-1)===350,"Adım ve kalori");
        await flat();
      }
      if (key==="floors") {
        check(marks().length===7 && text("value")==="9 kat" && text("day").includes("30 m"),"Kat ve tırmanış "+[marks().length,text("value"),text("day")].join(" | "));
        q('[data-measure-row="pair"]').click();
        check(q("#measure-pair").offsetWidth && q("#measure-pair").dataset.key==="today_live","Kat ve adım yan yana");
      }
      if (id) {
        // v559 — Üç ekran da öbür ölçümlerin düzenindedir: başlıkta değer, altında düzey çizimi, kartlar ve kaynak.
        const part = d.querySelector("[data-measure]:not([hidden])"), shown = part.innerText+" "+text("source");
        check(values.length===30 && values.at(-1)!=null && part.querySelector(".mp-scene").offsetHeight && text("source").startsWith("Kaynak: "),"Kondisyon "+key);
        check(part.querySelector(".mp-value").textContent==={vo2:"45 ml/kg/dk",endurance:"5.300 puan",fitness_age:"32 yaş"}[key],"Kondisyon değeri "+part.querySelector(".mp-value").textContent);
        check(!/\d\.\d{1,2}(?!\d)|NaN|undefined|null/.test(shown),"Virgüllü ondalık "+shown);
        if (key!=="fitness_age") check(listed.includes(part.querySelector(".mp-status b").textContent),"Liste ve ekran aynı düzeyi söyler "+listed);
      }
      if (key==="vo2") check(q("#lab-vo2-kpis").innerText.includes("1,60 m") && q("#lab-vo2-scale .lab-scale-marker"),"Verimlilik ve ölçek");
      if (key==="endurance") check(q("#lab-endurance-contributors").innerText.includes("Koşu"),"Yük dağılımı");
      if (key==="fitness_age") {
        const pulse = [...q("#lab-fitage-factors").children].find(row=>row.innerText.includes("Dinlenik"));
        const [now,goal] = ["b","small"].map(tag=>parseInt(pulse.querySelector(tag).textContent.replace(/^\D+/,"")));
        check(pulse.style.getPropertyValue("--share")===Math.round(goal/now*100)+"%" && values.at(-1)===32,"Yaş ve etkenler "+pulse.outerHTML);
      }
      events.backButton();
      check(!d.open && q("#home-bars-acc-body .home-bar-row").offsetWidth,"Listeye dönüş "+key);
    }
    const pickDay = i=>{ const s = q("#measure-chart input"); s.value = String(i); s.dispatchEvent(new Event("input")); };
    const back = async name=>{
      events.backButton();
      check(!q("dialog[open]") && q("#home-bars-acc-body .home-bar-row").offsetWidth,"Listeye tek adımda dönüş "+name);
      await new Promise(resolve=>requestAnimationFrame(resolve));
    };
    for (const key of ["hr","today_live"]) {
      row(key);
      check(d.dataset.key===key && d.dataset.period==="7" && q("#measure-from").textContent==="Tümü","Listeden doğrudan açılış "+key);
      pickDay(4);
      check(d.open && d.dataset.date===shiftIsoDate(today,-2),"Grafikten tarih "+key);
      if (key==="hr") {
        check(text("value")==="57 bpm","Seçili gün dinlenik");
        press("day");
        check(measured().data.datasets[0].data[0].y===72,"Seçili gün nabız");
      } else check(text("value")==="7.002","Seçili gün adım");
      await back(key);
    }
    const hrvWas = state.biometrics.map(r=>r.hrv_nightly_avg);
    state.biometrics.forEach((r,i)=>{ r.hrv_nightly_avg = 60+i%3; });
    renderDashboard();
    // v527 — Başlıktaki durum sözcüğü karttakiyle aynıdır.
    q('[data-vital="hrv"]').click();
    const word = q("#measure-status b")?.textContent;
    check(word && q('[data-vital="hrv"] .vital-tile-sub').textContent.startsWith(word),"v527 karttaki durum sözcüğü "+word);
    d.close();
    state.biometrics.forEach((r,i)=>{ r.hrv_nightly_avg = hrvWas[i]; });
    renderDashboard();
    q('[data-vital="hr"]').click();
    pickDay(4);
    check(d.open && d.dataset.date===shiftIsoDate(today,-2),"Kutucuktan seçili tarih");
    q("#measure-detail form button").click();
    check(!q("dialog[open]"),"Bugün'e tek adımda dönüş");
    VitalArcHealthDetail.open("hr",shiftIsoDate(today,-3));
    check(d.open && d.dataset.date===shiftIsoDate(today,-3) && !q("#fh-detail").open,"Sağlık girişi ve tarihi");
    d.close();
    const selected = shiftIsoDate(today,-2);
    state.biometrics.forEach((r,i)=>{
      Object.assign(r,{sleep_seconds:25000+i,sleep_score:80,hrv_nightly_avg:60+i,spo2_avg:98-i%4,sleep_respiration_avg:14,stress_avg:28+i});
      Object.assign(r.raw_payload.telemetry_extra,{
        hrv_readings:[{time:"01:00",val:50+i}],bb_current:80-i,bb_series:[{time:"12:00",bb:80-i}],
        stress_series:[{time:"09:00",stress:30+i}]
      });
    });
    renderDashboard();
    toggleHomeBarsAccordion(true);
    for (const key of ["sleep","hrv","bb","stress","resp_spo2"]) {
      row(key);
      press("7");
      pickDay(4);
      if (key!=="resp_spo2") press("day");
      check(d.open && d.dataset.date===selected && d.dataset.view===key && d.scrollWidth<=d.clientWidth+1,key+" seçili tarih ve genişlik");
      check(text("date").startsWith(Number(selected.slice(8))+" "),key+" seçili gün yazısı "+text("date"));
      if (key==="resp_spo2") check(text("value")==="%96","Seçili oksijen");
      else if (key!=="sleep") check(measured().data.datasets[0].data[0].y===({hrv:52,bb:78,stress:32})[key],key+" saatli seri");
      press("7");
      const on = ()=>[...d.querySelectorAll("#measure-chart [data-i].on")].map(e=>e.dataset.i).join();
      check(marks().length===7 && on()==="4,4",key+" geçmiş grafiği "+on());
      step(-1);
      check(d.dataset.date===shiftIsoDate(selected,-1) && on()==="3,3",key+" önceki gün");
      pickDay(0);
      check(d.dataset.date===shiftIsoDate(today,-6) && on()==="0,0" && text("date").startsWith(Number(d.dataset.date.slice(8))+" "),key+" parmakla gün seçimi");
      step(-1);
      check(d.dataset.date===shiftIsoDate(today,-7) && marks().length===7 && on()==="6,6",key+" aralık bir dönem kayar");
      await back(key);
    }
    for (const btn of document.querySelectorAll("#measure-links button")) {
      check(btn.offsetWidth,"Analiz bağlantısı");
      btn.click();
      check(d.open && d.scrollWidth<=d.clientWidth+1,"Analiz genişliği "+btn.textContent);
      if (d.dataset.view==="trend") {
        q("#lab-trend-chips button:last-child").click();
        check(chart().data.labels.length===14,"Trend dönemi");
      } else check(q("#measure-content [data-measure]:not([hidden]) [id]").innerText.trim(),"Analiz içeriği");
      events.backButton();
    }
    delete state.biometrics[2].spo2_avg;
    openMeasureDetail("resp_spo2",selected);
    check(text("value")==="—" && text("status").includes("bulunamadı") && marks().length===6 && !q("#lab-resp-kpis").innerText.includes("%95"),"Başka gecenin oksijeni gösterilmedi");
    d.close();
    const past = state.biometrics[2];
    delete past.raw_payload.telemetry_extra.hrv_readings;
    openMeasureDetail("hrv",selected);
    check(d.dataset.period==="7" && marks().length===7,"Saatli ölçüm yoksa haftalık grafikle açılır");
    press("day");
    check(text("value")==="62 ms" && !q("#measure-chart").offsetWidth,"Yalnız HRV ortalaması");
    press("7");
    check(marks().length===7,"HRV dönemi gece ölçümü istemez");
    d.close();
    state.biometrics[3].raw_payload.telemetry_extra.stress_breakdown={rest_pct:50,low_pct:30,med_pct:15,high_pct:5};
    openMeasureDetail("stress",selected);
    check(q("#stress-breakdown-legend").innerText.includes("dağılımı yok") && !q("#stress-breakdown-bar").offsetWidth,"Eksik stres dağılımı");
    press("7");
    const shares = [...q("#stress-breakdown-bar").children];
    check(shares.map(day=>day.children.length).join()==="0,0,0,4,0,0,0" && shares[4].className==="on","7 günlük stres dağılımı, eksik gün boş");
    d.close();
    state.biometrics[3].sleep_seconds=null;
    openMeasureDetail("sleep",selected);
    press("7");
    check(marks().map(m=>m.dataset.i).join()==="0,1,2,4,5,6" && text("day").includes("/ 6"),"Eksik geceyi başka günle doldurma");
    openMeasureDetail("sleep",shiftIsoDate(today,-10));
    press("7");
    check(d.dataset.end===shiftIsoDate(today,-10) && q("#measure-chart .on").dataset.i==="6","Geçmiş uyku aralığı");
    d.close();
    const previousTheme = document.documentElement.dataset.theme;
    for (const theme of ["classic","weather_sunny"]) {
      document.documentElement.dataset.theme=theme;
      for (const key of ["sleep","hrv","bb","stress","resp_spo2","trend","summary","correlation"]) {
        openMeasureDetail(key);
        check(d.querySelector(key==="bb" ? "#measure-day .bb-day" : "[data-measure]:not([hidden])").offsetWidth && d.scrollWidth<=d.clientWidth+1,theme+" "+key+" dar ekran");
        if (d.dataset.period) for (const period of ["7","30","90"]) {
          press(period);
          check(q("#measure-chart .mp-grid").offsetWidth && d.scrollWidth<=d.clientWidth+1,theme+" "+key+" "+period+" gün dar ekran");
        }
        d.close();
      }
    }
    document.documentElement.dataset.theme=previousTheme;
    const yesterday = state.biometrics[1];
    const closing = ()=>q(".home-bar-row[data-on-click*=\"'steps'\"]").innerText;
    check(closing().includes("0 adım"),"Gerçek sıfır adım");
    delete yesterday.steps;
    delete state.biometrics[0].vo2_max;
    renderHomeLiveCockpit(state.biometrics[0]);
    check(closing().includes("Adım verisi yok") && !closing().includes("Hedef"),"Eksik kapanış");
    focusHomeMetric("vo2");
    check(q("#lab-vo2-read .mp-read > p").textContent==="Dün" && q("#lab-vo2-read .mp-value").textContent.startsWith("46"),"Son VO₂ tarihi");
    d.close();
    const limits = {intermediate:4500,trained:5000,well_trained:6200,superior:7100};
    const telemetry = state.biometrics[0].raw_payload.telemetry_extra;
    focusHomeMetric("endurance");
    check(q("#lab-endurance-note").textContent.includes("tahmin"),"Türetilen katkı");
    telemetry.endurance_detail={limits,contributors:[{label:"Bisiklet",pct:100}]};
    renderMeasureDetail();
    check(q("#lab-endurance-scale").textContent.includes("Cihaz eşikleri") && q("#lab-endurance-contributors").textContent.includes("Bisiklet"),"Cihaz eşikleri ve katkı");
    for (const trained of [4000,undefined]) {
      limits.trained=trained;
      renderMeasureDetail();
      check(q("#lab-endurance-scale").textContent.includes("Varsayılan eşikler"),"Geçersiz veya eksik eşik");
    }
    d.close();
    delete state.settings.birth_year;
    focusHomeMetric("fitness_age");
    check(q("#lab-fitage-read").textContent.includes("doğum tarihini ekle") && !d.innerText.includes("NaN"),"Eksik yaş");
    d.close();
    // v579 — "Tümü" listesindeki satır da doğum yılı yokken NaN yazmaz, çubuğu bozulmaz.
    renderDashboard();
    const ageRow = [...document.querySelectorAll("#home-bars-acc-body .home-bar-row")].find(r=>r.textContent.includes("Sağlık Yaşı"));
    check(ageRow.textContent.includes("Doğum tarihini ekle") && !ageRow.outerHTML.includes("NaN"),"Listede eksik yaş "+ageRow.outerHTML);
    state.biometrics.splice(1,1);
    const extra = state.biometrics[0].raw_payload.telemetry_extra;
    delete extra.intraday_hr;
    extra.rhr_estimated=true;
    focusHomeMetric("hr_live");
    check(text("status")==="Tahmini dinlenik 55 bpm","Tahmini dinlenik");
    check(d.dataset.period==="7" && marks().length===6 && marks().every(m=>m.querySelector("i") && m.querySelector("u")),"Saatli ölçüm yokken günlük aralık");
    press("day");
    check(!q("#measure-chart").offsetWidth && text("day")==="Bu gün için saatli ölçüm yok.","Saatli ölçüm yok");
    d.close();
    focusHomeMetric("hr");
    check(text("status").includes("tahmini"),"Dinlenik nabız tahmini");
    d.close();
    focusHomeMetric("steps");
    check(text("date")==="Dün" && text("value")==="—" && marks().length===6,"Eksik dün");
    d.close();
    // v564 · Enerji ortalaması ve kaynakları Adım ekranında: bugün ortalamaya girmez, temel pakette de görünür
    {
      const keep = [state.biometrics,VitalArcPlan.can];
      try {
        VitalArcPlan.can = ()=>false;
        state.biometrics = state.biometrics.map((r,i)=>({...r,active_kilocalories:i ? 300 : 9,raw_payload:{telemetry_extra:{metabolism:{total_kcal:i ? 2100 : 90},kcal_sources:{"example.app":{a:0,t:1500}}}}}));
        openMeasureDetail("today_live",today);
        const energy = [...document.querySelectorAll("#measure-day .mp-card")].find(c=>c.querySelector("h3")?.textContent==="Aktif enerji")?.innerText.replace(/\s+/g," ");
        check(/7 günlük ortalama toplam 2\.100 kcal 300 kcal/.test(energy) && /toplam 1\.500 kcal 0 kcal/.test(energy),"Enerji bölümü "+energy);
        openMeasureDetail("floors",today);
        check(!text("day").includes("Aktif enerji"),"Kat ekranında enerji yok");
        d.close();
      } finally { [state.biometrics,VitalArcPlan.can] = keep; }
    }
    state.settings.device_brand="fitbit";
    state.biometrics.forEach(r=>delete r.raw_payload.telemetry_extra.floors);
    delete state.biometrics[0].steps;
    focusHomeMetric("today_live",null);
    check(!text("day").includes("Kat"),"Kat sensörü yok");
    openMeasureDetail("today_live",today);
    check(text("value")==="—" && text("status").includes("bulunamadı") && marks().at(-1).dataset.i==="4","Eksik adım sıfıra dönüşmedi");
    openMeasureDetail("hr",shiftIsoDate(today,-1));
    check(!d.querySelector("[data-measure]:not([hidden])") && text("status").includes("bulunamadı") && marks().length===6 && q("#measure-period").offsetWidth,"Eksik gün");
    d.close();
  });
  console.log("Bağımsız ölçümler, gün seçimi ve ortak analizler geçti.");
};
