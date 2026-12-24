// v574 — Yenilenen sabah raporundan sonra günün hedefi bir kez baştan belirlenir. v579 — rapordan önce sabitlenen hedef de
// rapor gelince bir kez baştan belirlenir. Uydurma veriyle, gerçek getTodayStepsData üzerinden.
const assert = require("node:assert/strict");

module.exports = async (page, owner) => {
  await page.reload();
  assert.ok(await owner());
  const out = await page.evaluate(async () => {
    const saved = {bio:state.biometrics,acts:state.activities,settings:state.settings,now:Date.now,load:window.loadDailyStepOutcome,save:window.saveDailyStepOutcome};
    const today = getIstanbulTodayIso(), key = "va_plan:"+state.auth.userId, lock = () => JSON.parse(localStorage.getItem(key) || "null");
    const clock = t => { const ms = Date.parse(`${today}T${t}:00+03:00`); Date.now = () => ms; };
    const day = (readiness,brief) => { state.biometrics = [{log_date:today,readiness_score:readiness,steps:1000,raw_payload:{},ai_daily_brief:brief && {headline:"Örnek",...brief}}]; };
    const run = {activity_id:1,activity_type:"running",start_time_local:`${today}T09:00:00+03:00`,duration_seconds:300};
    const goal = () => { const g = VitalArcTodaySteps.goal(); return [g.goal,g.title,Boolean(lock()?.redo)]; };
    const start = (readiness=42,brief={}) => { localStorage.removeItem(key); clock("08:00"); state.activities = []; day(readiness,brief); return goal(); };
    const res = {};
    try {
      state.settings = {...state.settings,goals:{...state.settings?.goals,smart:false},onboarding_profile:null};
      // Eksik veriyle "Dinlen" sabitlendi. Puan yükselse de rapor yenilenmedikçe hedef büyümez.
      res.first = start();
      day(88,{}); res.noRefresh = goal();
      day(88,{refreshed:true}); res.redo = goal(); res.why = lock().why;
      // İkinci kez belirlenmez: yalnız hafifler, sonra yeniden büyümez.
      day(60,{refreshed:true}); res.lighter = goal();
      day(90,{refreshed:true}); res.once = goal();
      // Yenilenen raporun önerdiği tür kullanılır.
      start(); day(88,{refreshed:true,plan:{kind:"rest",minutes:0,why:"Örnek neden"}}); res.ai = [...goal(),lock().why];
      // Bugün antrenman yapıldıysa hedef değişmez.
      start(); state.activities = [run]; day(88,{refreshed:true}); res.active = goal();
      // Uygulama ilk kez yenilemeden sonra açıldıysa hedef zaten doğrudur, ikinci hak doğmaz.
      res.late = start(60,{refreshed:true}); day(90,{refreshed:true}); res.lateOnce = goal();
      // Dünkü raporun işareti bugünü etkilemez.
      start(); state.biometrics[0].log_date = shiftIsoDate(today,-1); state.biometrics[0].ai_daily_brief.refreshed = true; res.stale = getTodayStepsData().refreshed;

      // v579 — Uyku geç geldi: 10:30'da rapor yokken "Dinlen" sabitlendi. Rapor gelince bir kez belirlenir, sonra büyümez.
      const late = (t="10:30") => { localStorage.removeItem(key); clock(t); state.activities = []; day(42); return goal(); };
      res.early = late(); res.earlyLock = Boolean(lock());
      day(88); res.waiting = goal(); // rapor gelmeden puan yükselse de değişmez
      day(88,{}); res.arrived = goal(); res.arrivedWhy = lock().why;
      day(60,{}); res.arrivedLighter = goal();
      day(90,{}); res.arrivedOnce = goal();
      day(90,{refreshed:true}); res.arrivedRefresh = goal(); // rapor sonradan yenilenirse v574 hakkı durur
      late("12:10"); day(88,{ai_retry_at:"x"}); res.noon = goal(); // YZ yanıt vermese de gece verisi tamdır
      late(); day(88,{plan:{kind:"rest",minutes:0,why:"Örnek neden"}}); res.arrivedAi = [...goal(),lock().why];
      late(); state.activities = [run]; day(88,{}); res.arrivedActive = goal();
      // Rapordan önce de yalnız hafifler.
      localStorage.removeItem(key); state.activities = []; day(88); res.preHigh = goal(); day(60); res.preLow = goal();

      // Cihazlar arası: sunucudaki hedef görünür olunca okunur.
      let server = null, writes = [];
      window.loadDailyStepOutcome = async () => ({steps:server ? [{id:"train",plan:server}] : [],updated_at:null});
      window.saveDailyStepOutcome = async row => { writes.push(row.steps.find(s=>s.id==="train").plan); return true; };
      const pull = async (plan,mine) => { server = {day:today,title:"Sunucu",why:"x",walk:false,...plan}; localStorage.setItem(key,JSON.stringify({day:today,title:"Bu cihaz",why:"x",walk:false,...mine}));
        document.dispatchEvent(new Event("visibilitychange")); await new Promise(r=>setTimeout(r,30)); return [lock().title,lock().goal,Boolean(lock().redo)]; };
      day(90,{});
      res.oldLight = await pull({goal:10},{goal:20});
      res.newWins = await pull({goal:20,redo:true},{goal:0});
      res.mineStays = await pull({goal:0},{goal:20,redo:true});
      res.bothRedo = await pull({goal:10,redo:true},{goal:20,redo:true});
      res.heavier = await pull({goal:20},{goal:10});
      res.sent = writes.some(p=>p?.redo===true);
      // v579 — rapordan önce sabitlenen hedef, rapordan sonra belirlenenin yerine geçmez; ikisi de önceyse hafif olan geçerlidir.
      res.earlyLoses = await pull({goal:0,early:true},{goal:20});
      res.earlyYields = await pull({goal:20},{goal:0,early:true});
      day(90);
      res.bothEarly = await pull({goal:10,early:true},{goal:20,early:true});
      writes = []; localStorage.removeItem(key); clock("10:30"); day(42); VitalArcTodaySteps.render(); await new Promise(r=>setTimeout(r,30));
      res.earlySent = lock()?.early===true;
      // Raporu henüz almamış cihaz, öteki cihazda rapordan sonra belirlenen hedefi eksik verisiyle hafifletmez.
      day(42); res.stale2 = await pull({goal:20},{goal:0,early:true}); res.staleGoal = goal();

      // v576 — Gece ekranda "Dinlen" yazar, ama sabitlenen hedef ve günün kaydı değişmez.
      server = null; localStorage.removeItem(key); state.activities = []; clock("12:00"); day(90,{}); goal();
      const kept = localStorage.getItem(key), rows = [];
      window.saveDailyStepOutcome = async row => { rows.push(row); return true; };
      clock("23:00"); day(89,{}); VitalArcTodaySteps.render(); await new Promise(r=>setTimeout(r,30));
      const row = rows.at(-1);
      res.night = [VitalArcTodaySteps.goal().title,row?.train_status,row?.train_goal_min===JSON.parse(kept).goal,row?.steps[0].done,localStorage.getItem(key)===kept];
    } finally {
      Date.now = saved.now; state.biometrics = saved.bio; state.activities = saved.acts; state.settings = saved.settings;
      window.loadDailyStepOutcome = saved.load; window.saveDailyStepOutcome = saved.save; localStorage.removeItem(key);
    }
    return res;
  });
  assert.deepEqual(out.first,[0,"Dinlen",false]);
  assert.deepEqual(out.noRefresh,[0,"Dinlen",false]);
  assert.ok(out.redo[0]>=20 && out.redo[2],"yeniden "+out.redo);
  assert.doesNotMatch(out.why,/42/);
  assert.ok(out.lighter[0]>0 && out.lighter[0]<out.redo[0] && out.lighter[2],"hafifler "+out.lighter);
  assert.deepEqual(out.once,out.lighter);
  assert.deepEqual(out.ai,[0,"Dinlen",true,"Örnek neden"]);
  assert.deepEqual(out.active,[0,"Dinlen",false]);
  assert.ok(out.late[2]);
  assert.deepEqual(out.lateOnce,out.late);
  assert.equal(out.stale,false);
  assert.deepEqual(out.early,[0,"Dinlen",false]);
  assert.ok(out.earlyLock);
  assert.deepEqual(out.waiting,out.early);
  assert.ok(out.arrived[0]>=20 && !out.arrived[2],"rapor gelince "+out.arrived);
  assert.doesNotMatch(out.arrivedWhy,/42/);
  assert.ok(out.arrivedLighter[0]>0 && out.arrivedLighter[0]<out.arrived[0],"rapordan sonra hafifler "+out.arrivedLighter);
  assert.deepEqual(out.arrivedOnce,out.arrivedLighter);
  assert.ok(out.arrivedRefresh[0]>=20 && out.arrivedRefresh[2],"yenilenen rapor "+out.arrivedRefresh);
  assert.ok(out.noon[0]>=20,"12'den sonra "+out.noon);
  assert.deepEqual(out.arrivedAi,[0,"Dinlen",false,"Örnek neden"]);
  assert.deepEqual(out.arrivedActive,[0,"Dinlen",false]);
  assert.ok(out.preLow[0]>0 && out.preLow[0]<out.preHigh[0],"rapordan önce hafifler "+out.preHigh+" "+out.preLow);
  assert.deepEqual(out.oldLight,["Sunucu",10,false]);
  assert.deepEqual(out.newWins,["Sunucu",20,true]);
  assert.deepEqual(out.mineStays,["Bu cihaz",20,true]);
  assert.deepEqual(out.bothRedo,["Sunucu",10,true]);
  assert.deepEqual(out.heavier,["Bu cihaz",10,false]);
  assert.deepEqual(out.earlyLoses,["Bu cihaz",20,false]);
  assert.deepEqual(out.earlyYields,["Sunucu",20,false]);
  assert.deepEqual(out.bothEarly,["Sunucu",10,false]);
  assert.ok(out.earlySent);
  assert.deepEqual(out.stale2,["Sunucu",20,false]);
  assert.equal(out.staleGoal[0],20);
  assert.ok(out.sent,"yenilenen hedef sunucuya işaretiyle gider");
  assert.deepEqual(out.night,["Dinlen","none",true,false,true]);
};
