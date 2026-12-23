// Eski pencereyi kaldırarak Ölçümlerim, haftalık grafik ve Sağlık dönüşlerini sına.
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
    focusHomeMetric("hr");
    check(q("#measure-content .plan-lock-overlay").offsetWidth && !q("#lab-hr-kpis").offsetWidth,"Üyelik kilidi");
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
    for (const [key,id] of [["hr_live","intradayHrChart"],["steps","labMoveChart"],["floors","labMoveChart"],
      ["vo2","labVo2Chart"],["endurance","labEnduranceChart"],["fitness_age","labFitAgeChart"]]) {
      row(key);
      check(d.open && chart().canvas.id===id && chart().width>0 && d.scrollWidth<=d.clientWidth+1,key+" grafik ve genişlik");
      const values = chart().data.datasets[0].data;
      if (key==="hr_live") {
        check(values.map(p=>p.x+" "+p.y).join()==="480 70,482 78","Gün içi seri");
        check(chart().scales.x.ticks.map(t=>t.label).join(" ")==="08:00 08:15","Gün içi saatler");
        q('[data-hr-mode="rhr14"]').click();
        check(chart().data.datasets[0].data.length===14 && chart().data.datasets.length>=2,"Dinlenik ve baz");
      }
      if (key==="steps") {
        check(q("#lab-move-badge").textContent.endsWith("%0"),"Dünkü sıfır adım");
        q('[data-move-day="today"]').click();
        check(q("#lab-move-kpis").textContent.includes("1.900 kcal"),"Metabolizma");
        const dayLabels = chart().data.labels, lastDay = state.biometrics[0].log_date;
        check(dayLabels.at(-1)===lastDay.slice(8,10)+"."+lastDay.slice(5,7) && dayLabels.every(l=>/^\d{2}\.\d{2}$/.test(l)),"v523 grafik tarihi gün.ay "+dayLabels.at(-1));
        const moveText = q("#lab-move-compare").textContent + " " + q("#lab-move-kpis").textContent;
        check(moveText.includes("(1.900 kcal)") && !/\d{4,} kcal|BMR \d{4}/.test(moveText),"v522 kalori binlik noktalı "+moveText);
      }
      if (key==="floors") {
        check(values.length===14 && values[0]===30,"Kat ve tırmanış");
        q('[data-move-chart="steps"]').click();
        check(q('[data-move-chart="steps"]').classList.contains("active"),"Adım ve kalori");
      }
      if (key==="vo2" || key==="endurance" || key==="fitness_age") {
        check(values.length===30 && d.querySelector("[data-measure]:not([hidden]) .lab-kpi-grid").innerText.trim(),"Kondisyon "+key);
      }
      if (key==="vo2") check(q("#lab-vo2-kpis").innerText.includes("1.60") && q("#lab-vo2-scale .lab-scale-marker"),"Verimlilik ve ölçek");
      if (key==="endurance") check(q("#lab-endurance-contributors").innerText.includes("Koşu"),"Yük dağılımı");
      if (key==="fitness_age") check(q("#lab-fitage-factors").innerText.includes("Dinlenik") && values.at(-1)===32,"Yaş ve etkenler");
      events.backButton();
      check(!d.open && q("#home-bars-acc-body .home-bar-row").offsetWidth,"Listeye dönüş "+key);
    }
    for (const key of ["hr","today_live"]) {
      row(key);
      const slider=q("#fm-metric .fp-chart input");
      slider.value="4";
      slider.dispatchEvent(new Event("input"));
      q("#fm-metric [data-all-charts]").click();
      check(d.open && d.dataset.date===shiftIsoDate(today,-2),"Grafikten tarih "+key);
      if (key==="hr") {
        check(chart().data.datasets[0].data.at(-1)===57,"Seçili gün dinlenik");
        q('[data-hr-mode="intraday"]').click();
        check(chart().data.datasets[0].data[0].y===72,"Seçili gün nabız");
      } else check(q("#lab-move-kpis").innerText.includes("7.002"),"Seçili gün adım");
      events.backButton();
      check(q("#fm-metric").open && slider.value==="4","Haftaya dönüş");
      events.backButton();
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    const hrvWas = state.biometrics.map(r=>r.hrv_nightly_avg);
    state.biometrics.forEach((r,i)=>{ r.hrv_nightly_avg = 60+i%3; });
    renderDashboard();
    for (const key of ["hrv","hr"]) {
      const tile = q(`[data-vital="${key}"]`);
      check(tile,"v527 kart "+key);
      tile.click();
      const word = ()=>q("#fm-metric .fm-tone")?.textContent;
      if (key==="hrv") check(word() && q('[data-vital="hrv"] .vital-tile-sub').textContent.startsWith(word()),"v527 karttaki durum sözcüğü "+word());
      else check(!word(),"v527 nabız özetinde durum yok "+word());
      q('#fm-metric [data-day="4"]').click();
      check(!word(),"v527 geçmiş günde durum yok");
      q("#fm-metric").close();
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
    state.biometrics.forEach((r,i)=>{ r.hrv_nightly_avg = hrvWas[i]; });
    renderDashboard();
    q('[data-vital="hr"]').click();
    q('#fm-metric [data-day="4"]').click();
    q("#fm-metric [data-graph]").click();
    q("#fm-metric [data-all-charts]").click();
    check(d.open && d.dataset.date===shiftIsoDate(today,-2),"Özetten seçili tarih");
    q("#measure-detail form button").click();
    q("#fm-metric [data-summary]").click();
    check(q('#fm-metric [data-day="4"][aria-pressed="true"]'),"Özete dönüş");
    q("#fm-metric").close();
    await new Promise(resolve=>requestAnimationFrame(resolve));
    VitalArcHealthDetail.open("hr",today);
    q('[data-fh="graph:hr"]').click();
    q("#fm-metric [data-all-charts]").click();
    d.close();
    q("#fm-metric [data-summary]").click();
    check(q("#fh-detail").open,"Sağlık dönüşü");
    q("#fh-detail").close();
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
      const slider=q("#fm-metric .fp-chart input");
      slider.value="4";
      slider.dispatchEvent(new Event("input"));
      q("#fm-metric [data-all-charts]").click();
      check(d.open && d.dataset.date===selected && d.dataset.view===key && d.scrollWidth<=d.clientWidth+1,key+" seçili tarih ve genişlik");
      if (key==="sleep") {
        check(q("#lab-sleep-date").innerText===fmtDateDmy(selected),"Seçili gece");
        q('[data-sleep-nav="1"]').click();
        check(d.dataset.date===shiftIsoDate(selected,-1),"Önceki gece");
      } else {
        if (key==="resp_spo2") check(q("#lab-resp-kpis").innerText.includes("%96"),"Seçili oksijen");
        else {
          check(chart().data.datasets[0].data[0]===({hrv:52,bb:78,stress:32})[key],key+" saatli seri");
          q('[data-'+key+'-mode="'+(key==="hrv"?"trend":"trend14")+'"]').click();
        }
        check(chart().data.labels.at(-1)===selected.slice(8,10)+"."+selected.slice(5,7),key+" geçmiş grafiği");
      }
      events.backButton();
      check(q("#fm-metric").open && slider.value==="4",key+" haftaya dönüş");
      events.backButton();
      await new Promise(resolve=>requestAnimationFrame(resolve));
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
    check(!q("#lab-resp-kpis").innerText.includes("%95"),"Başka gecenin oksijeni gösterilmedi");
    d.close();
    const past = state.biometrics[2];
    delete past.raw_payload.telemetry_extra.hrv_readings;
    openMeasureDetail("hrv",selected);
    check(q('[data-hrv-mode="night"]').disabled && state.hrvChartMode==="trend","Yalnız HRV ortalaması");
    d.close();
    openMeasureDetail("stress",selected);
    check(q("#stress-breakdown-legend").innerText.includes("dağılımı yok"),"Eksik stres dağılımı");
    q('[data-stress-mode="breakdown7"]').click();
    check(chart().data.datasets[0].data.at(-1)===null,"Eksik stres yüzdesi");
    d.close();
    state.biometrics[3].sleep_seconds=null;
    openMeasureDetail("sleep",selected);
    check(q("#lab-sleep-week-avg").textContent.includes("6 gece") && q('#lab-sleep-week [aria-label="Kayıt yok"]'),"Eksik geceyi başka günle doldurma");
    check(q("#sleep-week-range").innerText.startsWith(fmtDateDmy(shiftIsoDate(selected,-6)).slice(0,5)),"Geçmiş uyku aralığı");
    d.close();
    const previousTheme = document.documentElement.dataset.theme;
    for (const theme of ["classic","weather_sunny"]) {
      document.documentElement.dataset.theme=theme;
      for (const key of ["sleep","hrv","bb","stress","resp_spo2","trend","summary","correlation"]) {
        openMeasureDetail(key);
        check(d.querySelector("[data-measure]:not([hidden])").offsetWidth && d.scrollWidth<=d.clientWidth+1,theme+" "+key+" dar ekran");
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
    check(q("#lab-vo2-kpis").textContent.includes(fmtDateDmy(yesterday.log_date)),"Son VO₂ tarihi");
    d.close();
    const limits = {intermediate:4500,trained:5000,well_trained:6200,superior:7100};
    const telemetry = state.biometrics[0].raw_payload.telemetry_extra;
    focusHomeMetric("endurance");
    check(q("#lab-endurance-contributors").textContent.includes("tahmin"),"Türetilen katkı");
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
    check(q("#lab-fitage-trio").textContent.includes("Doğum tarihini ekle") && !d.innerText.includes("NaN"),"Eksik yaş");
    d.close();
    state.biometrics.splice(1,1);
    const extra = state.biometrics[0].raw_payload.telemetry_extra;
    delete extra.intraday_hr;
    extra.rhr_estimated=true;
    focusHomeMetric("hr_live");
    check(q("#lab-hr-kpis").innerText.includes("Tahmini"),"Tahmini dinlenik");
    check(state.hrChartMode==="rhr14" && chart().data.datasets.length===4,"Min–maks yedek seri");
    d.close();
    focusHomeMetric("steps");
    check(q('[data-move-day="yesterday"]').disabled && state.moveDayMode==="today","Eksik dün");
    d.close();
    state.settings.device_brand="fitbit";
    state.biometrics.forEach(r=>delete r.raw_payload.telemetry_extra.floors);
    delete state.biometrics[0].steps;
    focusHomeMetric("floors");
    check(!q('[data-move-chart="floors"]').offsetWidth && state.moveChartMode==="steps","Kat sensörü yok");
    check(q("#lab-move-kpis").innerText.includes("Adım verisi yok"),"Eksik adım sıfıra dönüşmedi");
    d.close();
    openMeasureDetail("hr",shiftIsoDate(today,-1));
    check(!d.querySelector("[data-measure]:not([hidden])") && d.innerText.includes("bulunamadı"),"Eksik gün");
    d.close();
  });
  console.log("Bağımsız ölçümler, gün seçimi ve ortak analizler geçti.");
};
