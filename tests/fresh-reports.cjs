const assert = require("node:assert/strict");

module.exports = async (page,owner) => {
  await page.reload();
  assert.ok(await owner());
  await page.setViewportSize({width:320,height:900});
  await page.evaluate(async () => {
    const check = (v,m) => { if (!v) throw Error(m); };
    const q = id => document.getElementById(id);
    const click = id => q(id).click();
    const change = (id,value) => {
      q(id).value = value;
      q(id).dispatchEvent(new Event("change",{bubbles:true}));
    };
    const tick = () => new Promise(resolve=>setTimeout(resolve,0));
    const uid = state.auth.userId;
    getIstanbulTodayIso = () => "2025-01-07";
    state.settings = {device_brand:"garmin"};
    state.integration = {ai_allowed:true};
    VitalArcPlan.can = () => true;
    q("app-boot-splash")?.remove();
    q("auth-gate-overlay").style.display="none";
    openProfileTab("weekly");
    const weeks = ["2024-12-23","2025-01-06"].map((week_start_date,i)=>({
      week_start_date,user_id:uid,ai_executive_summary:i?"Yeni":"Eski <img>",
      wow_deltas:{readiness_avg:60+i*6,distance_km:i*3},zone_distribution:[{zone:"Z1",minutes:10+i}]
    }));
    const months = ["2024-12","2025-01"].map((month_key,i)=>({
      month_key,user_id:uid,ceo_brief:{verdict_headline:i?"Ocak":"Aralık"},mom_deltas:{steps:{current:5000+i*20}}
    }));
    state.weekly = weeks[1];
    state.monthly = months[1];
    state.biometrics = [{log_date:"2025-01-06",rhr:88}];
    let error=false, calls=0, delay=false, release;
    sb.from = table => {
      calls++;
      const days = table==="daily_biometrics";
      const rows = table==="weekly_strategies"?weeks:months;
      let from, before, record, scoped=false;
      return {
        select(){return this;},order(){return this;},
        eq(k,v){if(k==="user_id") scoped=v===uid;else record=rows.find(r=>r[k]===v);return this;},
        gte(k,v){from=v;return this;},lt(k,v){before=v;return this;},
        async range(){
          check(scoped,"Arşiv kullanıcı filtresi");
          if(error) return {error:true};
          if(!days) return {data:rows,count:rows.length};
          check(shiftIsoDate(from,14)===before,"14 takvim günü");
          if(delay) await new Promise(resolve=>{release=resolve;});
          return {data:Array.from({length:14},(_,i)=>({user_id:uid,log_date:shiftIsoDate(from,i),
            sleep_seconds:25200,hrv_nightly_avg:44,rhr:from==="2024-12-16"?50+i:70+i})),count:14};
        },
        async maybeSingle(){check(scoped,"Rapor kullanıcı filtresi");return {data:record};}
      };
    };
    await switchCeoMode("weekly");
    await tick();
    click("report-toggle");
    await tick();
    const period=q("report-period"), result=q("report-result");
    check(period.value==="2025-01-06" && q("report-next").disabled && result.textContent.includes("Yeni"),"Son hafta");
    click("report-prev");
    check(!q("report-trend").hidden && q("rep-details").hidden && result.textContent.includes("yok"),"Boş hafta");
    click("report-trend");
    check(q("measure-detail").open && q("measure-detail").dataset.view==="trend","Trend Lab");
    q("measure-detail").close();
    click("report-prev");
    await tick();
    check(period.value==="2024-12-23" && q("report-prev").disabled && !result.querySelector("img"),"Yıl geçişi");
    change("report-compare","2025-01-06");
    check(result.textContent.includes("-6") && result.textContent.includes("-3"),"Sıfırla kıyas");
    check(q("report-archive").scrollWidth<=q("report-archive").clientWidth+1,"Dar rapor arşivi");
    q("rep-details").open=true;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    check(q("weekly-exec-summary").textContent==="Eski <img>" && state.charts.weekPair.data.datasets[1].data[0]===57,"Geçmiş rapor haftası");
    q("week-trend-pairs").querySelector('[data-pair="hrv"]').click();
    check(q("ufuk-week-pair").querySelector("p").textContent.includes("16.12.2024"),"Rapor haftasında biten çift");
    q("week-trend-pairs").querySelector('[data-pair="week"]').click();
    delay=true;
    change("report-period","2025-01-06");
    await tick();
    delay=false;
    change("report-period","2024-12-23");
    await tick();
    release();
    await tick();
    renderWeeklyPair();
    check(state.charts.weekPair.data.datasets[1].data[0]===57,"Geç gelen ölçüm");
    click("report-toggle");
    check(q("weekly-exec-summary").textContent==="Yeni" && state.biometrics[0].rhr===88,"Güncel özete dönüş");
    await switchCeoMode("monthly");
    error=true;
    click("report-toggle");
    await tick();
    error=false;
    result.querySelector("button").click();
    await tick();
    click("report-prev");
    await tick();
    change("report-compare","2025-01");
    check(result.textContent.includes("-20") && q("monthly-ceo-headline").textContent==="Aralık","Ay kıyası");
    click("report-next");
    await tick();
    check(q("monthly-ceo-headline").textContent==="Ocak","Sonraki ay");
    const count=calls;
    state.integration.ai_allowed=false;
    await switchCeoMode("monthly");
    click("report-toggle");
    check(q("report-archive").hidden && calls===count && !result.textContent,"YZ erişimi kapalı");
    state.integration.ai_allowed=true;
    VitalArcPlan.can=k=>k!=="ceo_reports";
    await switchCeoMode("weekly");
    click("report-toggle");
    check(q("report-archive").hidden && calls===count,"Pro sınırı");
    VitalArcPlan.can=()=>true;
    await switchCeoMode("weekly");
    click("report-toggle");
    await tick();
    delay=true;
    change("report-period","2024-12-23");
    await tick();
    VitalArcFresh.reset();
    release();
    await tick();
    check(q("report-archive").hidden && !result.textContent && !period.options.length &&
      !state.charts.weekPair && !state.charts.weeklyZones,"Oturum değişince arşivi temizle");
  });
  console.log("Rapor arşivi, dönem karşılaştırması ve geçmiş ölçüm çiftleri geçti.");
};
