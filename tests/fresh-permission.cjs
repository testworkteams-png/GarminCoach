// v578 — Eksik izin satırı yalnız adını yazdığı türleri ister, eski APK'da bugünkü tam liste açılır.
// Uydurma telefon, gerçek ekranlar ve düğmeler. Köprüye giden istek kaydedilir.
const assert = require("node:assert/strict");
const fs = require("node:fs");

module.exports = async (page, owner) => {
  const types = [...fs.readFileSync("hc-diagnostics.js","utf8").split("const TYPES = [")[1].split("];")[0].matchAll(/\["(\w+)"/g)].map(m => m[1]);
  await page.reload();
  assert.ok(await owner());
  const out = await page.evaluate(async types => {
    const q = s => document.querySelector(s), wait = () => new Promise(r => setTimeout(r,30));
    const saved = {settings:state.settings,bio:state.biometrics}, stored = Object.keys(localStorage);
    let off = [], calls = [], said = "";
    // Uydurma telefon: `yeni` tek tür isteyebilen APK, `kapali` izni verilmemiş türler.
    const phone = async (yeni,kapali) => {
      off = kapali;
      const count = () => ({granted_count:types.length-off.length,total_permissions:types.length});
      window.VitalArcHealthConnect = {
        getStatusJson:() => JSON.stringify({sdk_code:3,...count()}),
        diagnoseAsync:id => VitalArcHcDiag.onNativeDiagResult(id,{at:Date.now(),...count(),
          types:Object.fromEntries(types.map(k => [k,{granted:!off.includes(k),count:off.includes(k) ? 0 : 3}]))}),
        requestPermissions:() => calls.push("tam liste"),
        requestPermissionsFor:k => calls.push(k),
        openHealthConnectSettings:() => calls.push("ayarlar"),
        ...(yeni ? {supportsKindRequest:() => true} : {}),
      };
      await VitalArcHcDiag.run();
    };
    const tap = sel => {
      calls = [];
      const el = [...document.querySelectorAll(sel)].find(e => e.offsetWidth);
      el?.click();
      return el ? calls.join(" + ") || "istek yok" : "düğme yok";
    };
    const row = "[data-hc-perm] [data-hcd-act=perm]", first = "[data-hc-priority] [data-hcd-act=perm]";
    const walk = async yeni => {
      const r = {};
      state.settings = {device_brand:"samsung",gender:"female",birth_date:"1990-01-01",height_cm:170,weight_kg:65};
      await phone(yeni,["sleep","menstruation"]);
      openMeasureDetail("sleep");
      r.uyku = tap("#measure-detail "+row);
      said = ""; VitalArcHC.onNativePermissionResult(VitalArcHealthConnect.getStatusJson()); r.vazgec = said;
      q("#measure-detail").close();
      openProfileTab("dashboard");
      VitalArcOnboarding.renderProfileCard(state.settings,state);
      r.kart = tap("#home-profile-card [data-ob-setup=hc_perm]");
      await VitalArcHcDiag.open();
      r.kontrol = tap(first);
      r.tumu = tap(".hcd-actions [data-hcd-act=perm]");
      // İzin verilip dönülünce açık pencere sıradaki eksik türe geçer.
      off = ["menstruation"]; document.dispatchEvent(new Event("visibilitychange")); await wait();
      r.sonraki = tap(first);
      await phone(yeni,types); await VitalArcHcDiag.open();
      r.hicIzinYok = tap(first);
      // Rota izni pencereden verilemez, öncelik kartı orada takılmadan öteki eksik türü ister.
      await phone(yeni,["exercise_routes","hrv"]); await VitalArcHcDiag.open();
      r.rotaVeHrv = tap(first);
      VitalArcCardio.closeSheet();
      // Adı yazmayan düğmeler: Ayarlar ve ilk kurulum.
      await phone(yeni,["sleep"]);
      calls = []; q("#btn-hc-connect").click(); r.ayar = calls.join(" + ");
      VitalArcOnboarding.attach({userId:state.auth.userId,getSettings:() => state.settings}); VitalArcOnboarding.open();
      q("#va-onboarding [data-ob-pick=goals]").click();
      for (let i = 0; i < 6 && !q("#va-onboarding [data-ob-setup]"); i++) q("#va-onboarding [data-ob-next]").click();
      r.kurulum = tap("#va-onboarding [data-ob-setup=hc_perm]");
      VitalArcOnboarding.close();
      openProfileTab("workouts"); switchWorkoutSubTab("history");
      await phone(yeni,["exercise","exercise_routes"]); r.antrenman = tap("#fs-workouts "+row);
      await phone(yeni,["exercise_routes"]); r.rota = tap("#fs-workouts "+row);
      await phone(yeni,["speed","power","exercise_routes"]); r.hizGuc = tap("#fs-workouts "+row);
      await phone(yeni,["blood_pressure"]);
      openMeasureDetail("bp"); r.tansiyon = tap(row); q("dialog[open]").close();
      // Garmin kullanan, tansiyon aleti ve tartısı bağlı kullanıcı: istek bugünküyle aynı.
      state.settings = {device_brand:"garmin",source_prefs:{types:{blood_pressure:{source:"health_connect"},body:{source:"health_connect"}}}};
      await phone(yeni,["blood_pressure"]);
      openMeasureDetail("bp"); r.garmin = tap(row); q("dialog[open]").close();
      return r;
    };
    VitalArcHC.init({getSettings:() => state.settings,getIntegration:() => null,getAuth:() => state.auth,toast:t => { said = t; }});
    try {
      return {yeni:await walk(true),eski:await walk(false)};
    } finally {
      delete window.VitalArcHealthConnect;
      state.settings = saved.settings; state.biometrics = saved.bio;
      Object.keys(localStorage).filter(k => !stored.includes(k)).forEach(k => localStorage.removeItem(k));
    }
  },types);
  const ayni = {tumu:"tam liste",hicIzinYok:"tam liste",ayar:"tam liste",kurulum:"tam liste",garmin:"blood_pressure,body",
    vazgec:"Eksik izinler açılmadı. Android izin penceresini göstermediyse Health Connect ayarlarından elle aç."};
  assert.deepEqual(out.eski,{...ayni,uyku:"tam liste",kart:"tam liste",kontrol:"tam liste",sonraki:"tam liste",rotaVeHrv:"tam liste",antrenman:"tam liste",rota:"tam liste",hizGuc:"tam liste",tansiyon:"tam liste"});
  assert.deepEqual(out.yeni,{...ayni,uyku:"only,sleep",kart:"only,sleep,menstruation",kontrol:"only,sleep",sonraki:"only,menstruation",rotaVeHrv:"only,hrv",
    antrenman:"only,exercise",rota:"ayarlar",hizGuc:"only,speed,power",tansiyon:"only,blood_pressure"});

  // v581 — Fitbit'te izin kapalıysa neden izindir. Samsung'un yazmadığı ve Fitbit'te görülmeyen türler için izin istenmez.
  const fitbit = await page.evaluate(types => {
    const saved = {settings:state.settings,bio:state.biometrics}, watch = ["hrv","respiration","skin_temp","spo2"];
    const why = (brand,granted) => {
      const diag = {scope:"full",types:Object.fromEntries(types.map(k => [k,{granted:granted || !watch.includes(k),count:watch.includes(k) ? 0 : 3}]))};
      const rows = VitalArcHcDiag.analyze(diag,{device_brand:brand,device_capabilities:GarminProfile.getModelCapabilities(brand,"")}).rows;
      return watch.map(k => rows.find(r => r.key===k).state).join(",");
    };
    const day = getIstanbulTodayIso(), text = s => document.querySelector(s)?.innerText.replace(/\s+/g," ").trim() || "";
    const show = row => {
      state.settings = {...saved.settings,device_brand:"fitbit",device_model:"",device_capabilities:null,home_layout:{ufuk_vitals:["resp_spo2","hr","hrv","sleep"]}};
      state.biometrics = Array.from({length:7},(_,i) => ({log_date:shiftIsoDate(day,-i),steps:4000,rhr:54,hrv_nightly_avg:50,sleep_seconds:25200,...row,
        raw_payload:{telemetry_extra:{source_app:"Health Connect (com.fitbit.FitbitMobile)"}}}));
      renderDashboard();
      return text('#home-vitals-strip [data-vital="resp_spo2"]');
    };
    try {
      return {why:[why("fitbit",false),why("fitbit",true),why("samsung",false)],solunum:show({sleep_respiration_avg:14.3}),oksijen:show({sleep_respiration_avg:14.3,spo2_avg:96}),
        kaynak:[state._hubVitals.watch,...["Samsung Health / Health Connect","com.fitbit.FitbitMobile","Garmin","Health Connect",""].map(activitySourceLabel)]};
    } finally { state.settings = saved.settings; state.biometrics = saved.bio; renderDashboard(); }
  },types);
  assert.deepEqual(fitbit.why,["perm,perm,perm,unsupported","unsupported,unsupported,unsupported,unsupported","unsupported,unsupported,unsupported,perm"]);
  // Hız ve güç izni yalnız Samsung'da istenir. Eski APK'nın tanısında bu türler yoktur, satır çıkmaz.
  const pace = await page.evaluate(types => {
    const rows = (brand,has,count=0) => VitalArcHcDiag.analyze({scope:"full",types:Object.fromEntries(types.filter(k => has || !/^(speed|power)$/.test(k)).map(k =>
      [k,/^(speed|power)$/.test(k) ? {granted:count>0,count} : {granted:true,count:3}]))},{device_brand:brand}).rows.filter(r => /^(speed|power)$/.test(r.key)).map(r => r.state).join();
    return [rows("samsung",true),rows("fitbit",true),rows("samsung",false),rows("fitbit",true,4)];
  },types);
  assert.deepEqual(pace,["perm,perm","","","ok,ok"]);
  assert.match(fitbit.solunum,/^Solunum.*14,3 nefes\/dk/);
  assert.doesNotMatch(fitbit.solunum,/Normal|--/);
  assert.match(fitbit.oksijen,/^SpO₂.*%96 Normal/);
  assert.deepEqual(fitbit.kaynak,["Fitbit","Samsung","Fitbit","Garmin","Health Connect",null]);

  // v582 — Değeri olmayan ölçüm nedenini söyler: saat göndermiyor, izin kapalı, ölçüm ekle ya da gerçekten bekleniyor.
  const empty = await page.evaluate(async types => {
    const q = s => document.querySelector(s)?.textContent.replace(/\s+/g," ").trim() || "yok", day = getIstanbulTodayIso();
    const saved = {settings:state.settings,bio:state.biometrics,bpError:state.bpLoadError}, stored = Object.keys(localStorage);
    const logs = VitalArcCardio.getBpLogs, records = GarminBodyScale.getRecords, failed = GarminBodyScale.loadFailed, summary = VitalArcCardio.getLatestSummary;
    const show = async (brand,row={},off=null,model="") => {
      state.settings = {...saved.settings,device_brand:brand,device_model:model,device_capabilities:null,home_layout:{ufuk_vitals:["bp","hr","today_live","sleep"]}};
      state.biometrics = Array.from({length:7},(_,i) => ({log_date:shiftIsoDate(day,-i),steps:4000,...(i ? row : {})}));
      if (off) {
        const count = {granted_count:types.length-off.length,total_permissions:types.length};
        window.VitalArcHealthConnect = {getStatusJson:() => JSON.stringify({sdk_code:3,...count}),diagnoseAsync:id => VitalArcHcDiag.onNativeDiagResult(id,{at:Date.now(),...count,
          types:Object.fromEntries(types.map(k => [k,{granted:!off.includes(k),count:off.includes(k) ? 0 : 3}]))})};
        await VitalArcHcDiag.run();
      } else delete window.VitalArcHealthConnect;
      renderDashboard();
      VitalArcHealthDetail.open("temp");
      const out = [q('[data-hh-open="hrv"] .hh-row-state'),q('[data-hh-open="resp"] .hh-row-state'),q("#fh-detail .fh-calendar + p"),q('#fh-grid [data-fh="bp"] small'),q('#fh-grid [data-fh="body"] small'),
        q('#home-vitals-strip [data-vital="bp"] .vital-tile-sub')];
      document.querySelector("#fh-detail").close();
      return out.join(" | ");
    };
    try {
      VitalArcCardio.getBpLogs = () => []; GarminBodyScale.getRecords = () => []; GarminBodyScale.loadFailed = () => false; state.bpLoadError = false;
      VitalArcCardio.getLatestSummary = () => ({...summary(),bp:{hasData:false}});
      const r = {samsung:await show("samsung"),fitbit:await show("fitbit"),lily:await show("garmin",{},null,"Garmin Lily 2"),
        // Son günlerde verisi olan ölçüm için "göndermiyor" denmez, HRV satırı son değeri gösterir.
        gelmis:(await show("samsung",{hrv_nightly_avg:50,skin_temp_deviation:0.1})).split(" | ").slice(1).join(" | ")};
      const off = ["hrv","respiration","skin_temp","blood_pressure","weight","body_fat"];
      r.izin = await show("fitbit",{},off);
      localStorage.setItem("vitalarc_hc_perm_later_"+state.auth.userId,JSON.stringify(Object.fromEntries(off.map(k => [k,Date.now()]))));
      r.simdiDegil = await show("fitbit",{},off);
      state.bpLoadError = undefined; GarminBodyScale.loadFailed = () => undefined;
      r.yukleniyor = await show("samsung");
      return r;
    } finally {
      delete window.VitalArcHealthConnect;
      VitalArcCardio.getBpLogs = logs; GarminBodyScale.getRecords = records; GarminBodyScale.loadFailed = failed; VitalArcCardio.getLatestSummary = summary;
      state.settings = saved.settings; state.biometrics = saved.bio; state.bpLoadError = saved.bpError;
      Object.keys(localStorage).filter(k => !stored.includes(k)).forEach(k => localStorage.removeItem(k));
      renderDashboard();
    }
  },types);
  const wait = "Veri bekleniyor", never = "Bu saat göndermiyor", off = "İzin kapalı", add = "Ölçüm ekle";
  assert.deepEqual(empty,{
    samsung:[never,wait,never,add,add,add+" ›"].join(" | "),fitbit:[wait,wait,wait,add,add,add+" ›"].join(" | "),
    lily:[never,wait,never,add,add,add+" ›"].join(" | "),gelmis:[wait,wait,add,add,add+" ›"].join(" | "),
    izin:[off,off,off,off,off,add+" ›"].join(" | "),simdiDegil:[off,off,off,add,add,add+" ›"].join(" | "),
    yukleniyor:[never,wait,never,wait,wait,wait].join(" | ")});

  // Android tarafı: rota dışındaki her tür, tanının baktığı kayıt türüyle istenir. Arka plan ve geçmiş izni karışmaz.
  const yml = fs.readFileSync(".github/workflows/build-android-apk.yml","utf8");
  const only = yml.split('if (kinds.contains("only")) {')[1].split("val perms = mutableSetOf")[0];
  const pairs = (re,text) => Object.fromEntries([...text.matchAll(re)].map(m => [m[1],m[2]]));
  const asked = pairs(/"(\w+)" to (\w+)::class/g,only);
  assert.deepEqual(asked,pairs(/diagCheck\(client, granted, "(\w+)", (\w+)::class/g,yml));
  assert.deepEqual(Object.keys(asked).sort(),types.filter(k => k!=="exercise_routes").sort());
  assert.doesNotMatch(only,/BACKGROUND|HISTORY|ROUTES/);
  assert.match(yml,/@JavascriptInterface\s+public boolean supportsKindRequest\(\) \{\s+return true;/);
};
