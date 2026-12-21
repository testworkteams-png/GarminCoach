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
    state.settings={home_layout:{fresh_vitals:["hr","today_live","hrv","sleep"]},birth_year:1990};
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
    state.activities=[{activity_name:"Örnek",activity_type:"running",distance_meters:6000,duration_seconds:1800,avg_hr:125,start_time_local:today+"T10:00:00"}];
    q("#fresh-graphs").remove();
    const row = key=>[...document.querySelectorAll(".home-bar-row")].find(el=>el.dataset.onClick.includes("'"+key+"'")).click();
    const chart = ()=>Chart.getChart(d.querySelector("section:not([hidden]) canvas"));
    for (const [key,id] of [["hr_live","intradayHrChart"],["steps","labMoveChart"],["floors","labMoveChart"],
      ["vo2","labVo2Chart"],["endurance","labEnduranceChart"],["fitness_age","labFitAgeChart"]]) {
      row(key);
      check(d.open && chart().canvas.id===id && chart().width>0 && d.scrollWidth<=d.clientWidth+1,key+" grafik ve genişlik");
      const values = chart().data.datasets[0].data;
      if (key==="hr_live") {
        check(values.join()==="70,78","Gün içi seri");
        q('[data-hr-mode="rhr14"]').click();
        check(chart().data.datasets[0].data.length===14 && chart().data.datasets.length>=2,"Dinlenik ve baz");
      }
      if (key==="steps") {
        check(q("#lab-move-badge").textContent.endsWith("%0"),"Dünkü sıfır adım");
        q('[data-move-day="today"]').click();
        check(q("#lab-move-kpis").textContent.includes("1.900 kcal"),"Metabolizma");
      }
      if (key==="floors") {
        check(values.length===14 && values[0]===30,"Kat ve tırmanış");
        q('[data-move-chart="steps"]').click();
        check(q('[data-move-chart="steps"]').classList.contains("active"),"Adım ve kalori");
      }
      if (key==="vo2" || key==="endurance" || key==="fitness_age") {
        check(values.length===30 && d.querySelector("section:not([hidden]) .lab-kpi-grid").innerText.trim(),"Kondisyon "+key);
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
        check(chart().data.datasets[0].data[0]===72,"Seçili gün nabız");
      } else check(q("#lab-move-kpis").innerText.includes("7.002"),"Seçili gün adım");
      events.backButton();
      check(q("#fm-metric").open && slider.value==="4","Haftaya dönüş");
      events.backButton();
      await new Promise(resolve=>requestAnimationFrame(resolve));
    }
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
    check(!d.querySelector("section:not([hidden])") && d.innerText.includes("bulunamadı"),"Eksik gün");
    d.close();
  });
  console.log("Bağımsız nabız, hareket ve kondisyon kontrolleri geçti.");
};
