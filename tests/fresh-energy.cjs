// v573 — Enerji ölçmeyen saatlerde yaklaşık Vital Enerji: hesap sabit saatlerle, ekranlar uydurma Samsung hesabıyla.
const assert = require("node:assert/strict");

module.exports = async (page, owner) => {
  await page.reload();
  assert.ok(await owner());
  const math = await page.evaluate(() => {
    const saved = [state.settings, state.activities, state.biometrics], today = getIstanbulTodayIso(), wake = Date.parse(today+"T07:00:00+03:00"), H = 3600000;
    state.settings = {...state.settings,device_brand:"samsung"};
    const row = (more,si) => ({log_date:today,sleep_score:80,sleep_seconds:25200,hrv_nightly_avg:62,rhr:54,readiness_score:78,
      raw_payload:{telemetry_extra:{sleep_insights:{sleep_end_gmt:new Date(wake).toISOString(),...si}}},...more});
    const at = (hours,r=row(),acts=[]) => { state.activities = acts; return energyEstimate(r,wake+hours*H); };
    const act = (from,min,avg_hr,activity_type="running") => ({activity_name:"Örnek",activity_type,start_time_local:new Date(wake+from*H).toISOString(),duration_seconds:min*60,avg_hr});
    const nap = (from,min) => row({}, {naps:[{start:new Date(wake+from*H).toISOString(),end:new Date(wake+(from+min/60)*H).toISOString(),seconds:min*60}]});
    const total = e => e.parts.reduce((n,p)=>n+p.sum,0), sums = e => e.parts.map(p=>[p.name,p.min,+p.sum.toFixed(1)]);
    const frozen = row(), before = JSON.stringify(frozen); energyEstimate(frozen,wake+5*H);
    const out = {
      curve:[0,2,4,8,14,30].map(h=>at(h).v),
      levels:[0,2,8].map(h=>at(h).level),
      hard:total(at(3,row(),[act(1,60,140)]))-total(at(3)), mid:total(at(3,row(),[act(1,60,110)]))-total(at(3)), easy:total(at(3,row(),[act(1,60,95)]))-total(at(3)),
      parts:sums(at(3,row(),[act(1,60,140)])),
      ignored:[act(-2,60,150),act(5,60,150),act(1,30,150,"yoga")].map(a=>at(3,row(),[a]).parts.length),
      nap:sums(at(8,nap(6,60))), long:sums(at(10,nap(5,175)))[1], napGain:at(8,nap(6,60)).v-at(8).v, low:at(8,nap(6,60)),
      past:energyEstimate(row({log_date:shiftIsoDate(today,-1)}),wake+9*H),
      early:energyEstimate(row(),wake-H), noWake:energyEstimate(row({raw_payload:{}}),wake+9*H).live,
      manual:energyEstimate(row({body_battery_max:70}),wake+H), untouched:JSON.stringify(frozen)===before
    };
    state.settings.device_brand = "garmin";
    out.garmin = energyEstimate(row(),wake+H);
    [state.settings, state.activities, state.biometrics] = saved;
    return out;
  });
  assert.deepEqual(math.curve,[60,50,40,25,15,5]);
  assert.deepEqual(math.levels,["İyi","Orta","Düşük"]);
  // Antrenmanın payı nabza göre: saatte yaklaşık 5, 2 ve 0 ek puan (sonraki saatlerde bir kısmı eriyor).
  assert.ok(math.hard<-4 && math.hard>-5.1,"zorlu "+math.hard);
  assert.ok(math.mid<-1.5 && math.mid>-2.1,"orta "+math.mid);
  assert.ok(Math.abs(math.easy)<.01,"hafif "+math.easy);
  assert.deepEqual(math.parts.map(p=>p.slice(0,2)),[["Uyanık geçen süre",120],["Örnek",60]]);
  assert.deepEqual(math.ignored,[1,1,1]);
  // Kestirmede düşüş durur ve seviye artar, artış 8 puanla sınırlı.
  assert.deepEqual(math.nap[1],["Kestirme",60,3.3]);
  assert.ok(math.long[2]>=8 && math.long[2]<8.4,"uzun kestirme "+math.long);
  assert.ok(math.napGain>=5);
  assert.ok(math.low.low<=math.low.v);
  assert.deepEqual([math.past.v,math.past.live,math.past.parts.length],[60,false,0]);
  assert.deepEqual([math.early.v,math.early.live,math.noWake],[60,false,false]);
  assert.deepEqual([math.manual,math.garmin,math.untouched],[null,null,true]);

  // Ekranlar: kalkıştan dokuz saat sonra, bir koşu ve bir kestirmeyle.
  const show = (brand,theme,width) => page.setViewportSize({width,height:900}).then(()=>page.evaluate(([brand,theme])=>{
    document.documentElement.dataset.theme = theme;
    const today = getIstanbulTodayIso(), H = 3600000, wake = Date.now()-9*H, iso = ms => new Date(ms).toISOString();
    state.settings = {...state.settings,role:"admin",device_brand:brand,device_model:"",device_capabilities:null,home_layout:null};
    VitalArcPlan.initForUser({plan_tier:"pro"},state.auth);
    state.activities = [{activity_id:1,activity_name:"Akşam Koşusu",activity_type:"running",start_time_local:iso(wake+2*H),duration_seconds:2700,avg_hr:142}];
    state.biometrics = Array.from({length:8},(_,i)=>({log_date:shiftIsoDate(today,-i),steps:4000,sleep_score:80,sleep_seconds:25200,hrv_nightly_avg:62,rhr:54,readiness_score:78+i%3*5,
      deep_sleep_seconds:4000,light_sleep_seconds:15000,rem_sleep_seconds:6200,awake_seconds:600,raw_payload:{telemetry_extra:{source:"health_connect",source_app:"com.sec.android.app.shealth",
        sleep_insights:{sleep_start_gmt:iso(wake-8*H-i*24*H),sleep_end_gmt:iso(wake-i*24*H),naps:i ? [] : [{start:iso(wake+5*H),end:iso(wake+5.75*H),seconds:2700}]}}}}));
    renderDashboard();
    const text = sel => document.querySelector(sel)?.innerText.replace(/\s+/g," ").trim() || "";
    const home = {ring:text('[data-ufuk-ring="bb"]'),opp:document.querySelector("#home-vitals-opp").hidden ? "" : text("#home-vitals-opp"),rings:VitalArcHomeLayout.ufukRings()};
    state.settings.home_layout = {ufuk_rings:["sleep","today_live"],ufuk_vitals:["bb","hr","hrv","sleep"]};
    renderDashboard();
    const tile = document.querySelector('#home-vitals-strip [data-vital="bb"]');
    const sleep = document.querySelector("#tab-dashboard").textContent.match(/(Tahmini puan|Puan): 80/)?.[0];
    const report = ["#readiness-weights","#readiness-breakdown","#ring-legend-val-bb","#bb-ring-label"].map(k=>document.querySelector(k).textContent.replace(/\s+/g," ").trim());
    const parts = [...document.querySelectorAll("#fresh-values .readiness-part")].map(p=>p.textContent);
    return {...home,sleep,report,parts,tile:tile?.innerText.replace(/\s+/g," ").trim(),tone:tile?.dataset.tone ?? null};
  },[brand,theme]));
  for (const [theme,width] of [["classic",412],["classic",320],["weather_sunny",412]]) {
    const home = await show("samsung",theme,width);
    assert.deepEqual(home.rings,["sleep","bb"]);
    assert.match(home.ring,/≈25.*Vital Enerji.*Düşük/);
    assert.match(home.tile,/Vital Enerji ≈25 \/ 100 Düşük · tahmini/);
    assert.equal(home.tone,null);
    assert.equal(home.sleep,"Tahmini puan: 80");
    assert.doesNotMatch(home.opp,/Enerji/);
    // Raporlar: ölçülmeyen enerji 0 yazılmaz, ağırlıklar gerçekten kullanılanlardır.
    assert.equal(home.report[0],"%43 Uyku + %36 Gece HRV + %21 RHR");
    assert.match(home.report[1],/^Uyku Skoru \(%43\)80\/100 Kalp Dengesi · HRV \(%36\)62 ms Dinlenik Nabız \(%21\)54 atım\/dk$/);
    assert.deepEqual(home.report.slice(2),["≈60/100","Enerji ≈60"]);
    assert.equal(home.parts.length,3);
    if (process.env.FRESH_SHOTS) {
      await page.evaluate(()=>{ document.querySelector("#auth-gate-overlay").style.display = "none"; });
      await page.waitForTimeout(300);
      await page.screenshot({animations:"disabled",path:`${process.env.FRESH_SHOTS}/bugun-${theme}-${width}.png`});
      await page.evaluate(()=>{ state.settings.home_layout = null; renderDashboard(); });
      await page.screenshot({animations:"disabled",path:`${process.env.FRESH_SHOTS}/halka-${theme}-${width}.png`});
    }
    await page.evaluate(()=>openMeasureDetail("bb"));
    const screen = () => page.locator("#measure-detail").innerText().then(t=>t.replace(/\s+/g," "));
    const day = await screen();
    assert.match(day,/≈25 ?\/ 100/);
    assert.match(day,/Uyanışta ?≈60/);
    assert.match(day,/Düşük · tahmini/);
    assert.match(day,/Sabah enerjisi uyku, HRV ve nabzından tahmini ≈60 Uyanık geçen süre 7 sa 30 dk ≈ −\d+ Akşam Koşusu 45 dk ≈ −\d+ Kestirme 45 dk ≈ \+\d/);
    assert.match(day,/VitalArc tahmini · Kaynak: Samsung/);
    assert.doesNotMatch(day,/mola ver|Neye harcandı|Uykuda şarj/);
    assert.ok(await page.locator("#measure-detail").evaluate(d=>d.scrollWidth<=d.clientWidth));
    if (process.env.FRESH_SHOTS) await page.screenshot({animations:"disabled",path:`${process.env.FRESH_SHOTS}/enerji-${theme}-${width}.png`});
    await page.locator('#measure-period [data-period="7"]').click();
    const week = await screen();
    assert.match(week,/7 gün ort\. ?≈65/);
    assert.match(week,/En düşük ≈60 \/ 100 \S+ sabahı En yüksek ≈70 \/ 100 \S+ sabahı Uyanışta ≈60 bugün/);
    assert.ok(await page.locator("#measure-detail").evaluate(d=>d.scrollWidth<=d.clientWidth));
    if (process.env.FRESH_SHOTS && width===412) await page.screenshot({animations:"disabled",path:`${process.env.FRESH_SHOTS}/hafta-${theme}.png`});
    // Dün yalnız sabah seviyesi yazar.
    await page.evaluate(()=>{ const d = document.querySelector("#measure-detail"); d.close(); openMeasureDetail("bb",shiftIsoDate(getIstanbulTodayIso(),-1)); });
    assert.match(await screen(),/≈65 ?\/ 100.*İyi · sabah seviyesi, tahmini/);
    await page.evaluate(()=>document.querySelector("#measure-detail").close());
  }
  // v575 — "Düşük" yazarken altında antrenman önerilmez. Hedef tamamsa, gün dinlenme günüyse ya da enerji yetiyorsa kart yazar.
  await show("samsung","classic",412);
  assert.deepEqual(await page.evaluate(() => {
    const steps = VitalArcTodaySteps, goal = steps.goal, insights = state.biometrics[0].raw_payload.telemetry_extra.sleep_insights;
    const plan = {title:"Örnek antrenman",fact:"Örnek neden.",goal:35,done:false,min:0};
    const card = (hours,more) => {
      insights.sleep_end_gmt = new Date(Date.now()-hours*3600000).toISOString();
      steps.goal = () => ({...plan,...more});
      openMeasureDetail("bb");
      const dialog = document.querySelector("#measure-detail"), text = dialog.querySelector(".mp-next")?.innerText.replace(/\s+/g," ").trim() || "";
      dialog.close();
      return text;
    };
    const out = [card(9),card(9,{done:true,min:40}),card(9,{title:"Dinlen",goal:0}),card(2)];
    steps.goal = goal;
    return out;
  }),["","Bugün Örnek antrenman Bugünkü hedefin tamam, 40 dk hareket ettin.","Bugün Dinlen Örnek neden.","Bugün Örnek antrenman Örnek neden."]);
  // Kalkış saati bilinmiyorsa halka sabah seviyesi olduğunu söyler.
  await show("samsung","classic",412);
  assert.match(await page.evaluate(()=>{ delete state.biometrics[0].raw_payload.telemetry_extra.sleep_insights; state.settings.home_layout = null; renderDashboard();
    return document.querySelector('[data-ufuk-ring="bb"]').innerText.replace(/\s+/g," "); }),/≈60.*Sabah seviyesi/);
  // Garmin'de ölçüm gelmediyse tahmin yazılmaz.
  const garmin = await show("garmin","classic",412);
  assert.equal(garmin.sleep,"Puan: 80");
  assert.doesNotMatch(garmin.ring+garmin.tile,/≈|tahmini/);
  assert.deepEqual(garmin.report.slice(2),["--/100","Enerji --"]);
  await page.setViewportSize({width:390,height:844});
};
