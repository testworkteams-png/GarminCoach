// Aynı dakika için tek alarm. v384'ten beri tek türlü bildirimde kısa bilgi (su miktarı, kalan adım, ilaç adı) yazılır.
window.FreshReminders = (() => {
  const sheet = document.getElementById("fr-list");
  const options = document.querySelectorAll("#fr-options,#fr-scale-card");
  const status = document.getElementById("fr-status");
  const info = document.getElementById("fr-info");
  const field = key => document.getElementById("fr-"+key);
  const fields = ["water","time","move","clock"];
  const freq = document.getElementById("scale-freq");
  field("days").innerHTML = ["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"].map((label,i) =>
    `<button type="button" class="btn" data-weekday="${(i+1)%7}">${label}</button>`).join("");
  const enabled = () => window.VitalArcFresh?.active();
  const plugin = () => window.Capacitor?.Plugins?.LocalNotifications;
  const today = () => getIstanbulTodayIso();
  const storage = () => "va_fresh_reminders_"+state.auth.userId;
  const at = (day,t) => Date.parse(day+"T"+t+":00+03:00");
  const base = 305000;
  // v384 — APK'da ilaç ve tartı uygulamanın kendi düğmeli bildirimleriyle (Aldım · Ertele · Atla / Tartıl) gider.
  const native = () => window.GarminNativeNotif;
  const nativeMed = () => typeof native()?.scheduleMedReminders==="function";
  const nativeScale = () => typeof native()?.scheduleWeighInReminder==="function";
  // v385 — APK v1.0.73+: tansiyon/su/hareket uygulamanın düğmeli bildirimiyle (Ölç · 30 dk sonra · Bugün atla vb.).
  const nativeFresh = () => typeof native()?.scheduleFreshReminders==="function";
  const medRepeat = document.getElementById("fr-med-repeat");
  let generation = 0, chain = Promise.resolve(), listening = false;
  function prefs() {
    return {water:"0",waterLast:"auto",time:"10:00",move:false,clock:"18:00",...JSON.parse(localStorage.getItem(storage()) || "{}")};
  }
  // v541 — Tartı planı ve tansiyon sıklığı VitalArcReminders.care() içinde; bu depoda yalnız su, hareket ve ilaç tekrarı geçerli.
  const scalePlan = () => {
    const c = VitalArcReminders.care().scale;
    return {...c,start:c.start || today()};
  };
  function movement(clock) {
    const rec = state.biometrics?.find(r=>r.log_date===today());
    const updated = Date.parse(rec?.updated_at);
    const age = Math.max(Date.now(),at(today(),clock))-updated;
    if (!Number.isFinite(rec?.steps) || rec.steps_manual || !Number.isFinite(age) || age<0 || age>15*60000) return null;
    return Math.max(0,getUserGoals().steps-rec.steps);
  }
  function weighDay(day,p,last,interval) {
    if (last && day<=last) return false;
    if (p.scale==="days") return day>=p.start && p.days.includes(new Date(day).getUTCDay());
    if (p.scale==="period") return day>=p.start && (Date.parse(day)-Date.parse(p.start))/86400000 % Number(p.period)===0;
    return !last || day>=shiftIsoDate(last,interval);
  }
  function inQuiet(ms) {
    const sn = window.VitalArcUfuk?.getSmartNotif?.();
    if (sn && sn.quiet === false) return false;
    const parseMin = (hhmm, fallback) => {
      const m = String(hhmm || fallback).match(/^(\d{1,2}):(\d{2})$/);
      return m ? Number(m[1]) * 60 + Number(m[2]) : Number(fallback.slice(0,2)) * 60 + Number(fallback.slice(3,5));
    };
    const start = parseMin(sn?.start, "22:30");
    const end = parseMin(sn?.end, "07:30");
    const clk = getIstanbulClockStr(new Date(ms).toISOString());
    const cur = parseMin(clk, "12:00");
    if (start === end) return false;
    return start > end ? (cur >= start || cur < end) : (cur >= start && cur < end);
  }
  function waterTimes(p,last) {
    const day = today();
    if (!state.waterLoaded || state.hydrationDay!==day || p.water==="0" || p.mute===day) return [];
    const g = VitalArcWidgets.waterGoal(state);
    const ml = Number(state.hydrationTodayMl) || 0;
    if (ml>=g.total) return [];
    const sameToday = ms => getIstanbulIsoForDate(ms)===day;
    if (p.water==="fixed") {
      const when = p.later>last && sameToday(p.later) ? p.later : at(day,p.time);
      return when>last && sameToday(when) ? [when] : [];
    }
    const rem = g.total - ml;
    const stepMin = p.water==="auto" ? (rem>=1800 || g.sport>0 || g.weather>0 ? 120 : 150) : Number(p.water);
    const stepMs = Math.max(60, Number.isFinite(stepMin) ? stepMin : 120) * 60000;
    const medMs = GarminMeds.loaded()
      ? GarminMeds.slotsForDate(day).filter(r=>!r.taken && r.med.reminder_enabled!==false).map(r=>at(day,r.slot)).filter(Number.isFinite)
      : [];
    let t = p.later>last && sameToday(p.later) ? p.later : (last ? last+stepMs : at(day,p.time || "09:30"));
    if (t<=last) t = last + stepMs;
    const out = [];
    while (sameToday(t) && out.length<6) {
      const nearMed = medMs.some(m=>Math.abs(t-m)<=1200000);
      if (!inQuiet(t) && !nearMed) out.push(t);
      t += stepMs;
    }
    return out;
  }
  function waterTime(p,last) {
    return waterTimes(p,last)[0] || null;
  }
  // v395 — APK'daki "30 dk sonra" ertelemesi, iş ertelemeden sonra yapıldıysa (ölçüm, su kaydı, hedef, susturma) iptal edilir.
  function doneTimes() {
    const p = prefs(), now = Date.now(), day = today();
    const bp = VitalArcCardio.getBpLogs().filter(r=>getIstanbulIsoForDate(r.measured_at)===day)
      .map(r=>Math.max(Date.parse(r.created_at)||0,Date.parse(r.measured_at)||0));
    const done = {FRESH_BP:Math.max(0,...bp)};
    if (state.waterLoaded && state.hydrationDay===day) done.FRESH_WATER = waterTime(p,state.lastWaterAt || 0) ? state.lastWaterAt || 0 : now;
    const left = movement(p.clock);
    done.FRESH_MOVE = !p.move || left!=null && left<=0 ? now : 0;
    return done;
  }
  function tasks(day) {
    const result = [], p = prefs(), bp = VitalArcReminders.care().bp, bpOn = VitalArcReminders.load().bp_on, plan = VitalArcBpDoctor.loadPlan();
    const add = (kind,time,label,version="",id="") => {
      const ms = at(day,time);
      if (Number.isFinite(ms)) result.push({kind,time,ms,label,id,key:JSON.stringify([kind,ms,id,version])});
    };
    const inPlan = plan && !plan.remote && day>=plan.start && day<shiftIsoDate(plan.start,7);
    const regular = bp.interval ? (Date.parse(day)-Date.parse(bp.anchor))/86400000 % bp.interval === 0 :
      bp.days!=="3pw" || [1,3,5].includes(new Date(day).getUTCDay());
    if (!state.bpLoadError && (inPlan || bpOn && regular)) {
      const slots = VitalArcCardio.getBpLogs().filter(r=>Number.isFinite(Date.parse(r.measured_at)))
        .map(r=>VitalArcBpDoctor.slotOf(Date.parse(r.measured_at)));
      for (const slot of ["M","E"]) {
        if (slots.some(s=>s.day===day && s.slot===slot)) continue;
        const t = slot==="M" ? (inPlan?plan.m:bp.m) : (inPlan?plan.e:bp.e);
        add("bp",t,slot==="M"?"Sabah tansiyon ölçümü":"Akşam tansiyon ölçümü",inPlan?plan.created:[String(bp.interval || 0),bp.days,bp.anchor],slot);
      }
    }
    if (GarminMeds.loaded()) {
      for (const {med,slot,taken} of GarminMeds.slotsForDate(day)) {
        if (!taken && med.reminder_enabled!==false) add("med",slot,med.name,med.updated_at,med.id);
      }
    }
    const scale = GarminBodyScale.reminderSettings();
    if (scale && scale.weigh_in_reminder_enabled===true) {
      const last = getIstanbulIsoForDate(GarminBodyScale.getRecords()[0]?.measured_at);
      const interval = Math.max(1,Number(scale.weigh_in_interval_days || 3));
      if (weighDay(day,scalePlan(),last,interval)) add("scale",(scale.weigh_in_reminder_time || "08:00").slice(0,5),"Tartıl",interval);
    }
    if (day===today()) {
      const last = state.lastWaterAt || 0;
      for (const when of waterTimes(p,last)) {
        add("water",getIstanbulClockStr(new Date(when).toISOString()),"Su kaydı",last+":"+when);
      }
      const left = movement(p.clock);
      if (p.move && left>0) add("move",p.clock,"Hareket molası · "+left+" adım kaldı · Ara hedef +"+Math.min(left,200),getUserGoals().steps);
    }
    return result.sort((a,b)=>a.ms-b.ms);
  }
  function groups(now) {
    const byTime = new Map();
    const labels = new Map();
    for (let i=0;i<14;i++) {
      for (const t of tasks(shiftIsoDate(today(),i))) {
        if (t.ms<=now) continue;
        if (t.kind==="med" && nativeMed() || t.kind==="scale" && nativeScale()) continue;
        labels.set(t.key,t.label);
        if (!byTime.has(t.ms)) byTime.set(t.ms,new Set());
        byTime.get(t.ms).add(t.key);
      }
    }
    // v384 — Tek tür: kendi başlığı + kısa bilgi (tansiyonda "Ölç" düğmesi); birden çok tür: sayı + türler.
    const KIND = {med:["💊","İlaç zamanı"],bp:["🩺","Tansiyon ölçüm zamanı"],scale:["⚖️","Tartılma zamanı"],water:["💧","Su içme zamanı"],move:["🚶","Hareket molası"]};
    const water = () => {
      if (!state.waterLoaded || state.hydrationDay!==today()) return "Su kaydını ekle.";
      const g = VitalArcWidgets.waterGoal(state);
      const ml = Number(state.hydrationTodayMl) || 0;
      const rem = Math.max(0, g.total - ml);
      return "Bugün "+arNum(ml)+" / "+arNum(g.total)+" ml · Kalan "+arNum(rem)+" ml"+(g.parts?.length ? " ("+g.parts.join(", ")+")" : "");
    };
    const describe = keys => {
      const list = [...keys];
      const kinds = [...new Set(list.map(k=>JSON.parse(k)[0]))].filter(k=>KIND[k]);
      if (kinds.length===1) {
        const k = kinds[0], label = labels.get(list[0]) || KIND[k][1];
        if (k==="bp") return {title:"🩺 "+label,body:"Ölçmek için dokun.",actionTypeId:"fr-bp",type:"FRESH_BP"};
        if (k==="water") return {title:"💧 Su içme zamanı",body:water(),type:"FRESH_WATER"};
        if (k==="move") return {title:"🚶 "+label.split(" · ")[0],body:label.split(" · ").slice(1).join(" · ") || "Kısa bir yürüyüş yap.",type:"FRESH_MOVE"};
        if (k==="med") return {title:"💊 İlaç zamanı",body:list.map(x=>labels.get(x)).join(" · ")};
        return {title:KIND[k].join(" "),body:"Kaydetmek için dokun."};
      }
      return {title:"⏰ "+list.length+" hatırlatma",body:kinds.map(k=>KIND[k][1]).join(" · ")+". Kaydetmek için dokun."};
    };
    return [...byTime].map(([ms,keys],i)=>{
      const {type="FRESH_MIXED",...copy} = describe(keys);
      return {id:base+i, ...copy, schedule:{at:new Date(ms),allowWhileIdle:true}, extra:{kind:"fresh",keys:[...keys],type}};
    });
  }
  // v384 — Sıradaki tartı günü (Fresh kuralı) APK'nın tartı bildirimine verilir: Tartıl · 1 sa sonra · Bugün atla.
  function scheduleNativeScale() {
    let next = null;
    for (let i=0;i<14 && !next;i++) next = tasks(shiftIsoDate(today(),i)).find(t=>t.kind==="scale" && t.ms>Date.now());
    if (!next) return native().cancelWeighInReminder?.();
    const last = GarminBodyScale.getRecords()[0]?.measured_at;
    const ago = last ? Math.round((Date.now()-Date.parse(last))/86400000) : null;
    native().scheduleWeighInReminder(next.ms,"⚖️ Tartılma zamanı","Tartıl'a dokun, ölçümü ekle.",
      ago!=null && ago>0 ? "Son ölçüm "+ago+" gün önce. Tartıl'a dokun, ölçümü ekle." : "Tartıl'a dokun, ölçümü ekle.");
  }
  function due() {
    return tasks(today()).filter(t=>t.ms<=Date.now());
  }
  function inbox() {
    const rows = due();
    return rows.length ? '<h3 class="fh-day">Bekleyenler · Bugün</h3>'+rows.map(t=>
      `<button class="fr-item" data-fr-key="${escapeHtml(t.key)}">${t.time} · ${escapeHtml(t.label)}</button>`).join("") : "";
  }
  function route(keys,manual=false) {
    if (!enabled()) return;
    const rows = due().filter(t=>keys.includes(t.key));
    document.getElementById("notif-drawer").classList.add("hidden");
    sheet.close();
    if (!rows.length) {
      showToast("Kayıt alınmış veya plan değişmiş olabilir. Güncel hatırlatmaları kontrol et.");
      renderNotifications();
      return;
    }
    if (rows.length>1) {
      sheet.innerHTML = "<h2>Bekleyenler</h2>"+rows.map(t=>`<button class="fr-item" data-fr-key="${escapeHtml(t.key)}">${t.time} · ${escapeHtml(t.label)}</button>`).join("")+'<button class="fr-item" data-fr-close>Kapat</button>';
      sheet.showModal();
      return;
    }
    const t = rows[0];
    const device = {bp:"blood_pressure",scale:"body"}[t.kind];
    if (!manual && device && VitalArcAccessory.connected(device)) {
      sheet.innerHTML = `<h2>${t.kind==="bp"?"Tansiyonunu ölç":"Tartıl"}</h2>
        <p>Ölçümü bağlı cihazında başlat. Health Connect üzerinden gelen kaydı uygulamada kontrol edebilirsin.</p>
        <button class="fr-item" data-fr-check="${t.kind}">Kayıtları incele</button>
        <button class="fr-item" data-fr-key="${escapeHtml(t.key)}" data-fr-manual>Elle gir</button>
        <button class="fr-item" data-fr-close>Kapat</button>`;
      sheet.showModal();
      return;
    }
    if (t.kind==="bp") {openQuickAddSheet();quickAdd("bp");}
    if (t.kind==="scale") openManualScaleModal();
    if (t.kind==="water") {openQuickAddSheet();document.getElementById("fm-water").open=true;}
    if (t.kind==="med") {
      openHealthSection("meds");
      selectMedDate(today());
      const btn = [...document.querySelectorAll("#med-today-list [data-med-slot]")].find(b=>b.dataset.medId===String(t.id)&&b.dataset.medSlot===t.time);
      btn?.focus();
      btn?.scrollIntoView({block:"center"});
    }
    if (t.kind==="move") {
      document.querySelector('.nav-btn[data-tab="dashboard"]').click();
      focusHomeMetric("today_live");
    }
  }
  document.addEventListener("click",ev=>{
    if (ev.target.hasAttribute("data-fr-close")) sheet.close();
    if (ev.target.dataset.frKey) route([ev.target.dataset.frKey],ev.target.hasAttribute("data-fr-manual"));
    if (ev.target.dataset.frCheck && enabled()) {
      sheet.close();
      VitalArcHealthDetail.open(ev.target.dataset.frCheck==="bp"?"bp":"body");
    }
  });
  function render() {
    const p = prefs(), plan = scalePlan();
    medRepeat.checked = p.medRepeat===true;
    medRepeat.closest(".toggle-row").classList.toggle("hidden",typeof native()?.setMedRepeat!=="function");
    for (const f of fields) document.getElementById("fr-"+f)[f==="move"?"checked":"value"] = p[f];
    field("period").value = plan.period;
    field("start").value = plan.start;
    field("custom").hidden = plan.scale==="auto";
    field("period-row").hidden = plan.scale!=="period";
    field("days").hidden = plan.scale!=="days";
    for (const btn of field("days").children) btn.setAttribute("aria-pressed",String(plan.days.includes(Number(btn.dataset.weekday))));
    const scale = GarminBodyScale.reminderSettings();
    freq.disabled = !scale;
    freq.value = plan.scale==="auto" ? "auto:"+(scale?.weigh_in_interval_days || 3) : plan.scale;
    const measured = getIstanbulIsoForDate(GarminBodyScale.getRecords()[0]?.measured_at);
    const time = (scale?.weigh_in_reminder_time || "08:00").slice(0,5);
    let day = plan.scale!=="auto" && plan.start>today() ? plan.start : today();
    const on = Boolean(scale && scale.weigh_in_reminder_enabled===true);
    if (on) for (let i=0;i<15;i++,day=shiftIsoDate(day,1)) {
      if (at(day,time)>Date.now() && weighDay(day,plan,measured,scale.weigh_in_interval_days || 3)) break;
    }
    field("next").textContent = !scale ? "Tartı verisi bekleniyor" : !on ? "Tartı hatırlatması kapalı" :
      "Sıradaki tartı · "+fmtDateDmy(day)+" · "+time+(day>=shiftIsoDate(today(),14) ? " · 14 günlük planın dışında" : "");
    const last = state.lastWaterAt || 0;
    const workout = state.activities?.find(a=>getIstanbulIsoForDate(a.start_time_local)===today());
    const left = movement(p.clock);
    const loaded = state.waterLoaded && state.hydrationDay===today();
    const goalObj = VitalArcWidgets.waterGoal(state);
    const goal = goalObj.total;
    const slots = waterTimes(p,last);
    const next = slots[0] || null;
    field("water-on").checked = p.water!=="0";
    field("water-cfg").hidden = p.water==="0";
    field("actions").hidden = p.water==="0";
    field("mute").textContent = p.mute===today() ? "Sesi geri aç" : "Bugün sustur";
    field("later").disabled = !next || getIstanbulIsoForDate(Math.max(Date.now(),next)+1800000)!==today();
    const progress = (label,value,max,unit) => `<b>${label} · ${arNum(value)} / ${arNum(max)} ${unit}</b>
      <progress aria-label="${label}" value="${Number(value)}" max="${Number(max)}"></progress>`;
    const breakdown = ["Baz "+arNum(goalObj.base)+" ml"]
      .concat(goalObj.sport>0 ? ["Antrenman +"+arNum(goalObj.sport)+" ml"] : [])
      .concat(goalObj.steps>0 ? ["Adım +"+arNum(goalObj.steps)+" ml"] : [])
      .concat(goalObj.weather>0 ? ["Hava +"+arNum(goalObj.weather)+" ml"] : [])
      .concat(goalObj.meds>0 ? ["İlaç +"+arNum(goalObj.meds)+" ml"] : [])
      .join(" · ");
    const clock = p.mute===today() ? "Bugün sessiz" : !next ? "" :
      (slots.length>1 ? "Bugün "+slots.length+" bildirim · " : "")+(next>Date.now()?"Sıradaki":"Bekleyen")+" · "+getIstanbulClockStr(next);
    info.innerHTML = (loaded ? progress("Bugün",state.hydrationTodayMl,goal,"ml") : "")+
      `<p>${breakdown}</p>`+
      (goalObj.medCaution ? "<p>İdrar söktürücü kayıtlı — sıvı sınırın için hekiminin önerisini esas al.</p>" : "")+
      `<p>${!loaded?"Su kayıtları alınamadı":last?"Son su kaydı · "+getIstanbulClockStr(last):"Bugün su kaydı yok"}</p>`+
      (clock ? `<strong>${clock}</strong>` : "")+
      (workout ? state.waterSessions?.has(String(workout.activity_id))?"<p>Antrenman su kaydı var.</p>":"<p>Bugün antrenman kaydın var.</p>" : "");
    const steps = state.biometrics?.find(r=>r.log_date===today())?.steps;
    field("motion").innerHTML = !p.move ? "" :
      (Number.isFinite(steps) ? progress("Son kayıt",steps,getUserGoals().steps,"adım") : "")+
      (left==null?"<p>Mola için kontrol saatinde güncel adım gerekiyor.</p>":left<=0?"<p>Hedef tamamlandı</p>":
        `<p>Kalan ${arNum(left)} adım · Ara hedef +${arNum(Math.min(left,200))} adım</p>`)+
      "<small>Bildirim örneği · 🚶 Hareket molası · kalan adım ve ara hedef.</small>";
    renderNotifications();
  }
  function onAction(ev) {
    const btn = ev.target.closest("button");
    if (!enabled() || !btn) return;
    if (btn.dataset.weekday!=null) {
      const d = Number(btn.dataset.weekday), {days} = scalePlan();
      if (days.includes(d) && days.length===1) return showToast("En az bir gün seç.");
      return saveScale({days:days.includes(d) ? days.filter(i=>i!==d) : [...days,d]});
    }
    const p = prefs();
    if (btn===field("mute")) p.mute = p.mute===today() ? "" : today();
    else if (btn===field("later")) {
      const next = waterTime(p,state.lastWaterAt || 0);
      if (!next) return render();
      p.later = Math.ceil(Math.max(Date.now(),next)/60000)*60000 + 1800000;
      if (getIstanbulIsoForDate(p.later)!==today()) return render();
    } else return;
    localStorage.setItem(storage(),JSON.stringify(p));
    sync();
  }
  function saveScale(patch) {
    VitalArcReminders.saveCare("scale",{...scalePlan(),...patch});
    sync();
  }
  // Tek seçim: "auto:N" son tartıdan N gün sonra (aralık user_settings'te), "days" seçili günler, "period" sabit aralık.
  async function onFreq() {
    const [scale,days] = freq.value.split(":"), auth = state.auth;
    if (days && Number(days)!==Number(GarminBodyScale.reminderSettings().weigh_in_interval_days) && !await saveScaleSettings(Number(days))) return render();
    if (auth===state.auth) saveScale({scale});
  }
  function onChange(ev) {
    if (!enabled()) return;
    if (ev.target.type!=="checkbox" && (!ev.target.value || !ev.target.checkValidity())) return render();
    if (ev.target===field("start") || ev.target===field("period")) return saveScale({[ev.target.id.slice(3)]:ev.target.value});
    const p = prefs();
    for (const f of fields) p[f]=document.getElementById("fr-"+f)[f==="move"?"checked":"value"];
    if (ev.target.id==="fr-water-on") {
      if (ev.target.checked) p.water = p.waterLast && p.waterLast!=="0" ? p.waterLast : "auto";
      else { if (p.water!=="0") p.waterLast = p.water; p.water = "0"; }
      delete p.later;
    } else if (ev.target.id==="fr-water") {
      if (p.water!=="0") p.waterLast = p.water;
      delete p.later;
    } else if (ev.target.id==="fr-time") delete p.later;
    localStorage.setItem(storage(),JSON.stringify(p));
    sync();
  }
  medRepeat.addEventListener("change",()=>{
    if (!enabled()) return;
    localStorage.setItem(storage(),JSON.stringify({...prefs(),medRepeat:medRepeat.checked}));
    sync();
  });
  freq.addEventListener("change",onFreq);
  options.forEach(card=>{
    card.addEventListener("click",onAction);
    card.addEventListener("change",onChange);
  });
  async function clear(L,legacy) {
    const pending = await L.getPending();
    const notifications = pending.notifications.filter(({id})=>
      id>=base && id<base+10000 || legacy && (id===202602 || id>=303000 && id<304000 || id>=304100 && id<304120 || id>=304200 && id<304230 || id===304300)
    ).map(({id})=>({id}));
    if (notifications.length) await L.cancel({notifications});
  }
  function sync() {
    if (!enabled()) return;
    render();
    native()?.setMedRepeat?.(prefs().medRepeat===true);
    const L = plugin(), auth = state.auth, version = ++generation;
    const current = () => enabled() && auth===state.auth && version===generation;
    if (!L) {
      status.textContent = "Hatırlatmalar yalnız uygulamada görünür.";
      return {ok:false,reason:"web"};
    }
    if (!listening) {
      listening = true;
      L.addListener("localNotificationActionPerformed",async event=>{
        const extra = event.notification?.extra;
        if (extra?.kind!=="fresh" || !enabled()) return;
        const session = state.auth;
        try { await loadAllData(); } catch { return showToast("Hatırlatmalar doğrulanamadı."); }
        if (session===state.auth && enabled()) route(extra.keys || []);
      });
    }
    chain = chain.then(async()=>{
      if (!current()) return {ok:false};
      const perm = await L.checkPermissions();
      if (!current()) return {ok:false};
      if (perm.display==="granted" && (!GarminMeds.loaded() || !GarminBodyScale.reminderSettings() || state.bpLoadError)) {
        status.textContent = "Kayıtlar eksik. Telefon planı yenilenemedi.";
        return {ok:false,reason:"incomplete"};
      }
      if (!nativeMed()) native()?.cancelAllMedReminders?.();
      if (!nativeScale()) native()?.cancelWeighInReminder?.();
      await clear(L,true);
      if (!current()) return {ok:false};
      if (perm.display!=="granted") {
        if (nativeFresh()) native().scheduleFreshReminders("[]");
        status.textContent = "Telefon bildirimi kapalı. Hatırlatmalar uygulamada görünür.";
        return {ok:false,reason:"perm"};
      }
      if (nativeScale()) scheduleNativeScale();
      const notifications = groups(Date.now());
      if (nativeFresh()) {
        native().cancelReminderSnoozes?.(JSON.stringify(doneTimes()));
        native().scheduleFreshReminders(JSON.stringify(notifications.map(n=>({
          at:n.schedule.at.getTime(), type:n.extra.type, title:n.title, body:n.body,
          route:JSON.stringify({type:n.extra.type,fr_keys:JSON.stringify(n.extra.keys)})
        }))));
      } else {
        await L.registerActionTypes?.({types:[{id:"fr-bp",actions:[{id:"measure",title:"Ölç"}]}]});
        if (notifications.length) await L.schedule({notifications});
      }
      if (current()) status.textContent = "Önümüzdeki 14 gün · "+notifications.length+" bildirim. Su ve hareket yalnız bugün için planlanır.";
      return {ok:true,count:notifications.length};
    }).catch(()=>{
      if (current()) status.textContent="Telefon hatırlatmaları doğrulanamadı.";
      return {ok:false,reason:"error"};
    });
    return chain;
  }
  function reset() {
    generation++;
    sheet.close();
    sheet.replaceChildren();
    field("next").textContent=field("motion").textContent=info.textContent=status.textContent="";
    const L = plugin();
    if (nativeFresh()) native().scheduleFreshReminders("[]");
    native()?.cancelReminderSnoozes?.("*");
    if (L) chain=chain.then(()=>clear(L,false)).catch(()=>{});
  }
  return {sync,reset,inbox,route,groups,weighDay};
})();
