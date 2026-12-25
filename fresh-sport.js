// Fresh · Seanslar ve dönemler İstanbul takvimini paylaşır.
window.VitalArcSport = (() => {
  const el = id => document.getElementById(id);
  const modal = el("fs-dialog");
  const esc = value => escapeHtml(value);
  const can = key => window.VitalArcPlan.can(key);
  const ai = key => can(key) && state.integration?.ai_allowed !== false;
  const known = v => v != null && v !== "" && Number.isFinite(Number(v));
  const num = (v, unit = "") => known(v) ? Number(v).toLocaleString("tr-TR", { maximumFractionDigits: 3 }) + unit : "—";
  const today = () => getIstanbulTodayIso();
  const day = a => getIstanbulIsoForDate(a.start_time_local);
  const source = a => activitySourceLabel(a.source_app) || "Kaynak belirtilmemiş";
  const label = a => getActivityTypeMeta(a.activity_type).label;
  const extra = r => r?.raw_payload?.telemetry_extra || {};
  const row = (k,v) => `<div class="fh-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`;
  const card = (title, body) => `<section class="fm-card"><h3>${esc(title)}</h3>${body}</section>`;
  const fold = (title, body) => `<details class="fm-card"><summary>${esc(title)}</summary>${body}</details>`;
  const btn = (action, text, value = "") => `<button type="button" class="fs-btn" data-fs="${action}" data-val="${esc(value)}">${esc(text)}</button>`;
  const option = (v,t,selected) => `<option value="${esc(v)}" ${selected ? "selected" : ""}>${esc(t)}</option>`;
  const sum = (records,key) => records.reduce((s,r) => s + (Number(r[key]) || 0),0);
  const average = (records,key) => {
    const valid = records.filter(r => known(r[key]));
    return valid.length ? Math.round(sum(valid,key) / valid.length) : null;
  };
  const duration = s => known(s) ? [Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s%60)].map(n=>String(n).padStart(2,"0")).join(":") : "—";
  const distance = a => a.distance_meters > 0 ? num(a.distance_meters/1000," km") : "—";
  const pace = a => {
    const d = a.distance_meters, t = a.duration_seconds;
    if (!(d > 0 && t > 0)) return null;
    if (isCyclingActivity(a)) return num(Math.round(d/t*36)/10," km/sa");
    if (getWorkoutSportMode(a) === "rowing") return fmtRowingSplit500(t,d);
    return fmtPaceMinKm(t,d);
  };
  const stamp = a => fmtIstanbulDateTime(a.start_time_local) + " · " + source(a);
  const sportEdgeArt = a => {
    const t = String(a?.activity_type || "").toLowerCase();
    const n = String(a?.activity_name || "").toLowerCase();
    const has = (re) => re.test(t) || re.test(n);
    let kind = "other", tone = "accent", body = "";
    if (has(/meditat|meditasyon|mindful/)) {
      kind = "meditation"; tone = "mindful";
      body = '<circle class="ufuk-se-bg" cx="68" cy="40" r="26"/><circle class="ufuk-se-bg" cx="68" cy="40" r="18"/>'
        + '<path class="ufuk-se-glow" d="M68 20c5 8 5 18 0 26-5-8-5-18 0-26Zm0 26c9-4 17-3 22 4-8 4-16 3-22-4Zm0 0c-9-4-17-3-22 4 8 4 16 3 22-4Z"/>'
        + '<path class="ufuk-se-line" d="M68 20c5 8 5 18 0 26-5-8-5-18 0-26Zm0 26c9-4 17-3 22 4-8 4-16 3-22-4Zm0 0c-9-4-17-3-22 4 8 4 16 3 22-4Z"/>'
        + '<path class="ufuk-se-line" d="M48 56q20-6 40 0"/>'
        + '<circle class="ufuk-se-dot" cx="68" cy="46" r="2.6"/>';
    } else if (has(/breath|nefes/)) {
      kind = "breathwork"; tone = "mindful";
      body = '<circle class="ufuk-se-bg" cx="68" cy="38" r="24"/>'
        + '<path class="ufuk-se-glow" d="M36 28c10-10 22-10 32 0s22 10 32 0M36 39c10-10 22-10 32 0s22 10 32 0M36 50c10-10 22-10 32 0s22 10 32 0"/>'
        + '<path class="ufuk-se-line" d="M36 28c10-10 22-10 32 0s22 10 32 0M36 39c10-10 22-10 32 0s22 10 32 0M36 50c10-10 22-10 32 0s22 10 32 0"/>'
        + '<circle class="ufuk-se-dot" cx="68" cy="39" r="2.6"/>';
    } else if (has(/yoga|pilates|stretch|esneme|mobility/)) {
      kind = "yoga"; tone = "mindful";
      body = '<path class="ufuk-se-bg" d="M28 54h80"/><path class="ufuk-se-bg" d="M42 54a26 26 0 0 1 52 0"/>'
        + '<path class="ufuk-se-glow" d="M44 50c10-24 38-24 48 0"/>'
        + '<path class="ufuk-se-line" d="M38 52h60M44 50c10-24 38-24 48 0M68 24v28"/>'
        + '<circle class="ufuk-se-dot" cx="68" cy="24" r="2.6"/>';
    } else if (has(/cycling|virtual_ride|bike|spin|bisiklet/)) {
      kind = "cycling"; tone = "accent";
      body = '<path class="ufuk-se-bg" d="M24 56h82"/><circle class="ufuk-se-bg" cx="72" cy="40" r="24"/>'
        + '<path class="ufuk-se-glow" d="M72 20a20 20 0 1 0 0 40 20 20 0 0 0 0-40Z"/>'
        + '<circle class="ufuk-se-line" cx="72" cy="40" r="19"/>'
        + '<path class="ufuk-se-line" d="M72 21v38M53 40h38M58.5 26.5l27 27M85.5 26.5l-27 27M34 32h14M28 42h16"/>'
        + '<path class="ufuk-se-line" d="M72 40l10 8"/>'
        + '<circle class="ufuk-se-dot" cx="82" cy="48" r="2.8"/>';
    } else if (has(/rowing|kürek|kurek/)) {
      kind = "rowing"; tone = "energy";
      body = '<path class="ufuk-se-bg" d="M28 50c10-5 20-5 30 0s20 5 30 0 16-5 20-2"/>'
        + '<path class="ufuk-se-glow" d="M44 56l44-34"/>'
        + '<path class="ufuk-se-line" d="M32 52c9-4 18-4 27 0s18 4 27 0 14-4 18-2M36 60c8-3 16-3 24 0s16 3 24 0"/>'
        + '<path class="ufuk-se-line" d="M44 56l40-31M82 22c7-5 14-4 15 1s-3 10-10 12l-6-4"/>'
        + '<circle class="ufuk-se-dot" cx="95" cy="24" r="2.6"/>';
    } else if (has(/strength|weight|kuvvet|dumbbell|barbell|ağırlık/)) {
      kind = "strength"; tone = "accent";
      body = '<path class="ufuk-se-bg" d="M26 38h84"/>'
        + '<path class="ufuk-se-glow" d="M46 38h44"/>'
        + '<path class="ufuk-se-line" d="M36 28v20M44 22v32M92 22v32M100 28v20M44 38h48"/>'
        + '<circle class="ufuk-se-dot" cx="68" cy="38" r="2.6"/>';
    } else if (has(/swim|yüzme|yuzme|pool/)) {
      kind = "swim"; tone = "swim";
      body = '<path class="ufuk-se-bg" d="M26 26c12-6 24-6 36 0s24 6 36 0"/>'
        + '<path class="ufuk-se-glow" d="M28 40c12-7 24-7 36 0s24 7 36 0"/>'
        + '<path class="ufuk-se-line" d="M28 40c12-7 24-7 36 0s24 7 36 0M28 52c12-7 24-7 36 0s24 7 36 0M52 34c8-14 22-14 30-4"/>'
        + '<circle class="ufuk-se-dot" cx="84" cy="26" r="2.6"/>';
    } else if (has(/treadmill|indoor_run|running|koşu|kosu/)) {
      kind = "run"; tone = "accent";
      body = '<path class="ufuk-se-bg" d="M28 56h80"/>'
        + '<path class="ufuk-se-glow" d="M38 50l54-12"/>'
        + '<path class="ufuk-se-line" d="M36 52l56-13a5 5 0 0 1 2 9.5L40 58M32 34h16M26 42h14M66 42l8-18h10"/>'
        + '<circle class="ufuk-se-dot" cx="92" cy="43" r="2.6"/>';
    } else if (has(/walk|hik|yürüyüş|yuruyus/)) {
      kind = "walk"; tone = "accent";
      body = '<path class="ufuk-se-bg" d="M24 54l22-18 18 12 20-20 24 26"/>'
        + '<path class="ufuk-se-glow" d="M32 54c14-14 26-8 38-18s18-12 28-10"/>'
        + '<path class="ufuk-se-line" stroke-dasharray="3 4" d="M32 54c14-14 26-8 38-18s18-12 28-10"/>'
        + '<circle class="ufuk-se-dot" cx="98" cy="26" r="2.6"/>';
    } else if (has(/elliptical|hiit|cardio|fitness|eliptik|kardiyo/)) {
      kind = "cardio"; tone = "energy";
      body = '<path class="ufuk-se-bg" d="M26 40h84"/>'
        + '<path class="ufuk-se-glow" d="M30 40h18l8-18 12 34 10-24 8 8h20"/>'
        + '<path class="ufuk-se-line" d="M30 40h18l8-18 12 34 10-24 8 8h20"/>'
        + '<circle class="ufuk-se-dot" cx="56" cy="22" r="2.6"/>';
    } else {
      body = '<circle class="ufuk-se-bg" cx="68" cy="39" r="24"/>'
        + '<path class="ufuk-se-glow" d="M40 50a30 30 0 0 1 56 0"/>'
        + '<path class="ufuk-se-line" d="M40 50a30 30 0 0 1 56 0M52 50a18 18 0 0 1 32 0"/>'
        + '<circle class="ufuk-se-dot" cx="68" cy="20" r="2.6"/>';
    }
    return `<span class="ufuk-sport-edge" data-art="${kind}" data-tone="${tone}" aria-hidden="true"><svg viewBox="0 0 120 76" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg></span>`;
  };
  const sessions = (items, annual = false) => {
    if (!annual && items.length) window.ensureMissingRoutePreviews?.(items);
    return items.map(a => {
      const pts = window.getActivityRoutePoints ? window.getActivityRoutePoints(a) : (a.route_preview || a.time_series?.route);
      const mini = window.renderMiniRouteSvg?.(pts, { edge: true }) || "";
      const art = !mini ? sportEdgeArt(a) : "";
      return `<button class="fs-session${mini ? " has-route" : art ? " has-art" : ""}" type="button" data-fs="session" data-val="${esc(a.activity_id)}">
    <strong>${esc(a.activity_name || label(a))}</strong><small>${esc(stamp(a))}</small>
    <b>${duration(a.duration_seconds)}</b>
    <span class="fs-session-meta">${esc([a.distance_meters > 0 && distance(a),pace(a),known(a.training_load) && num(a.training_load," puan")].filter(Boolean).join(" · "))}</span>${mini || art}</button>`;
    }).join("") || "Seans kaydı yok.";
  };
  let filter = "", selectedDay = "", recordFilter = "", waterBusy = false, kindBusy = false;
  let part = "", opened = null;  // Geçmiş'te seçili bölüm (workouts | moves), Günlük hareket'te açık gün ve haftalar
  let coachView = "";
  const restore = new Map();
  function restoreCoach() {
    for (const [node,mark] of restore) mark.replaceWith(node);
    restore.clear();
  }
  function coachPane(id) {
    const panel = el("fs-coach-panel");
    if (!panel) return;
    restoreCoach();
    coachView = id;
    for (const button of document.querySelectorAll('[data-fs="coach"]')) button.setAttribute("aria-pressed",String(button.dataset.val===id));
    if (!id) return;
    const node = id==="coach-question-input" ? el(id).closest(".coach-chat-box") : el(id);
    const mark = document.createComment("coach");
    node.before(mark);
    restore.set(node,mark);
    panel.append(node);
  }
  function reset() {
    restoreCoach();
    coachView = "";
    modal.close();
    modal.replaceChildren();
    el("wd-full")?.close();
    filter = selectedDay = recordFilter = part = "";
    opened = null;
    view = {};
    chart = here = null;
    for (const id of ["fs-workouts","selected-act-title","selected-act-sub","wd-insight","selected-act-kpis","strength-sets-table","wd-live",
      "selected-act-ai","hr-zones-bars","wk-splits-list","wk-te-band","wd-kind","wd-around","wd-recent","muscle-heatmap-box","rehydration-panel"]) el(id)?.replaceChildren();  // önbellekten açılan eski sayfada bir kısmı yoktur
  }

  // Antrenman'ın başlık çubuğunda görünmeyen ayrıntı sayfaları. Özet'teki bir satırla açılır, "Antrenman" ile dönülür.
  const pages = {
    plan:["Kas toparlanması",musclePage],
    load:["Antrenman yükü",loadPage],
    goals:["Hedeflerin",goalsPage]
  };
  let overviewY = 0;
  function openPage(id) {
    overviewY = scrollY;
    window.switchWorkoutSubTab(id);
    window.scrollTo(0,0);
    document.querySelector("#fs-workouts .wd-back").focus({preventScroll:true});
  }
  // Telefonun geri tuşu da bunu çağırır; açık ayrıntı sayfası yoksa false döner.
  function back() {
    if (state.workoutViewMode==="detail" || !Object.hasOwn(pages,state.workoutSubTab)) return false;
    window.switchWorkoutSubTab("overview");
    window.scrollTo(0,overviewY);
    return true;
  }

  // Özet ve ayrıntı satırı: ad, tek cümle, isteğe bağlı küçük çizim. action verilirse satır düğmedir.
  const line = (title,note,{action,value = "",mini = "",side = ""} = {}) => {
    const body = `<span>${esc(title)}<small>${esc(note)}</small></span>${mini}${side}`;
    return action ? `<button type="button" data-fs="${action}" data-val="${esc(value)}">${body}<i aria-hidden="true">›</i></button>` : `<div>${body}</div>`;
  };
  const lines = (title,items) => items.length ? `<h3 class="fs-group">${esc(title)}</h3><section class="fm-card mp-rows">${items.join("")}</section>` : "";
  const mini = body => `<svg class="fs-mini" viewBox="0 0 70 28" aria-hidden="true">${body}</svg>`;
  const names = list => list.length>1 ? list.slice(0,-1).join(", ")+" ve "+list.at(-1) : list[0];

  function list(tab) {
    const box = el("fs-workouts");
    const acts = state.activities || [], trained = acts.filter(a=>!isDailyMovement(a));
    if (state.workoutViewMode!=="detail") view = {};
    if (Object.hasOwn(pages,tab)) {
      const [title,draw] = pages[tab];
      box.innerHTML = `<button type="button" class="wd-back" data-fs="back"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>Antrenman</span></button>
        <h2 class="fs-title">${title}</h2>${draw()}`;
      return;
    }
    if (tab === "records") {
      box.innerHTML = can("muscle_analytics") ? records(acts) : card("Plus", "Kişisel rekorlar Plus ve Pro paketlerinde açılır.");
      return;
    }
    const permBanner = '<div data-hc-perm="exercise,speed,power,exercise_routes">' + (window.VitalArcHcDiag?.permRowHtml?.("exercise,speed,power,exercise_routes") || "") + "</div>";
    if (tab === "history") {
      const moving = acts.filter(isDailyMovement), on = section(moving,trained);
      const parts = !moving.length ? "" : `<div class="fs-part" role="group" aria-label="Kayıt türü">${[["workouts","Antrenmanlar",trained],["moves","Günlük hareket",moving]]
        .map(([id,name,list])=>`<button type="button" data-fs="part" data-val="${id}" aria-pressed="${id===on}">${name}<small>${list.length}</small></button>`).join("")}</div>`;
      if (on === "moves") {
        box.innerHTML = parts + permBanner + movement(moving);
        return;
      }
      const types = [...new Set(trained.map(a => a.activity_type))];
      if (!types.includes(filter)) filter = "";
      const items = trained.filter(a => !filter || a.activity_type === filter);
      const picker = btn("preset","Saatsiz seans ekle")+
        '<div class="fs-picks">'+["",...types].map(t=>`<button type="button" class="fs-btn" data-fs="sport" data-val="${esc(t)}" aria-pressed="${t===filter}">${t ? esc(getActivityTypeMeta(t).label) : "Tümü"}</button>`).join("")+"</div>";
      box.innerHTML = parts + card("Geçmiş · "+items.length, permBanner + picker + (items.length ? totals(items) : sessions(items))) + months(items);
      return;
    }
    const {days,current,sport,moving,active,goal} = week();
    if (!days.includes(selectedDay)) selectedDay = "";
    const mindful = current.filter(a => isMindfulActivity(a.activity_type));
    const minutes = days.map(d => Math.round(sum(current.filter(a => day(a) === d), "duration_seconds") / 60));
    const peak = Math.max(...minutes);
    const labels = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
    const chosen = selectedDay && trained.filter(a => day(a) === selectedDay);
    box.innerHTML = permBanner+`<section class="fm-card fs-week">
        <small>Bu hafta${sport.length ? ` · ${sport.length} seans${mindful.length ? " "+spell(sum(sport,"duration_seconds")) : ""}` : ""}${mindful.length ? ` · zihin${sport.length ? " "+spell(sum(mindful,"duration_seconds")) : ""}` : ""}</small>
        <strong class="fs-number">${current.length ? spell(sum(current, "duration_seconds")) : "Henüz seans yok"}</strong>
        <div class="fs-wk-days" role="group" aria-label="Günlere göre süre">${days.map((d,i) => `<button type="button" class="fs-wk-day${d === today() ? " is-today" : ""}" data-fs="day" data-val="${d}" aria-pressed="${selectedDay === d}" aria-label="${fmtDateDmy(d)} · ${minutes[i]} dk"${d>today() ? " disabled" : ""}>
          <span class="ufuk-duration" aria-hidden="true"><i style="height:${peak ? 100*minutes[i]/peak : 0}%"></i></span>${labels[i]}</button>`).join("")}</div>
        <button type="button" class="fs-wk-goal" data-fs="goals">
          <span>Aktif dakika</span><span><b>${active}</b> / ${goal} ›</span>
          <span class="fs-wk-track" aria-hidden="true"><i style="width:${Math.min(100,100*active/goal)}%"></i></span>
          <small>${active<goal ? `Haftalık hedefe ${goal-active} dk kaldı` : "Haftalık hedefin tamam"}</small>
        </button>
      </section>`+
      (chosen ? `<h3 class="fs-group">${esc(fmtDateDmy(selectedDay))}<button type="button" data-fs="day" data-val="${selectedDay}">Kapat</button></h3>`+
        (chosen.length ? sessions(chosen) : '<p class="fm-card">Bu gün seans yok.</p>') : "")+
      lines("Bugün",todayLines())+lines("Gidişatın",[loadLine(),moving.length && line("Günlük hareket","Bu hafta "+walks(moving),{action:"moves"}),fitnessLine(),muscleLine()].filter(Boolean))+
      (chosen ? "" : `<h3 class="fs-group">Son seanslar${trained.length>3 ? '<button type="button" data-fs="history">Tümü ›</button>' : ""}</h3>`+
        (trained.length ? sessions(trained.slice(0,3)) : '<p class="fm-card">Seans kaydı yok.</p>'));
  }

  // Aktif dakika bütün hareketi sayar; süre ve seans sayısı yalnız antrenmanı.
  function week() {
    const monday = getMondayOfWeekIso(today()), days = Array.from({length:7},(_,i)=>shiftIsoDate(monday,i));
    const all = (state.activities || []).filter(a => day(a)>=monday && day(a)<=today()), current = all.filter(a=>!isDailyMovement(a));
    const body = a => !isMindfulActivity(a.activity_type);
    return {days,current,sport:current.filter(body),moving:all.filter(isDailyMovement),
      active:all.filter(body).reduce((t,a)=>t+computeActiveZoneMinutes(a),0),goal:getUserGoals().activeMin || 150};
  }

  // Günlük hareket yoksa bölüm seçimi hiç çıkmaz. Yalnız günlük hareket varsa önce o açılır.
  const section = (moving,trained) => !moving.length ? "workouts" : part || (trained.length ? "workouts" : "moves");
  const walks = (list,total = true) => list.length+(list.every(a=>a.activity_type==="walking") ? " yürüyüş" : " hareket")+(total ? " · "+spell(sum(list,"duration_seconds")) : "");

  // Günler hafta hafta toplanır. En yeni hafta ve gün açık başlar, şerit hareketin günün hangi saatinde olduğunu gösterir.
  function movement(items) {
    const by = (list,key) => {
      const groups = new Map();
      for (const a of list) groups.set(key(a),[...(groups.get(key(a)) || []),a]);
      return [...groups];
    };
    const weeks = by(items,a=>"w"+getMondayOfWeekIso(day(a))), monday = getMondayOfWeekIso(today());
    opened ||= new Set([weeks[0][0],day(items[0])]);
    const date = (iso,part) => new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",part);
    const fold = (key,title,note,strip = "") => `<button type="button" class="fs-fold" data-fs="fold" data-val="${key}" aria-expanded="${opened.has(key)}"><span>${esc(title)}<small>${esc(note)}</small></span><i aria-hidden="true">›</i>${strip}</button>`;
    const strip = list => `<em class="fs-when" aria-hidden="true">${list.map(a=>{
      const [h,m] = getIstanbulClockStr(a.start_time_local).split(":").map(Number), left = (h*60+m)/14.4;
      return `<b style="left:min(${left}%,100% - 5px);width:${Math.min(100-left,a.duration_seconds/864)}%"></b>`;
    }).join("")}</em>`;
    return '<p class="fs-foot">Saatinin ya da telefonunun kendiliğinden kaydettiği hareketler. Aktif dakikana sayılır, antrenman sayılmaz.</p>'+weeks.map(([key,list],i)=>{
      const from = key.slice(1), short = {day:"numeric",month:"short"};
      const note = walks(list,from===monday || can("history_extended"));  // geçmiş haftaların toplam süresi, aylar gibi uzun geçmiş hakkı ister
      const title = from===monday ? "Bu hafta" : from===shiftIsoDate(monday,-7) ? "Geçen hafta" : date(from,short)+" – "+date(shiftIsoDate(from,6),short);
      if (!opened.has(key)) return `<section class="fm-card mp-rows">${fold(key,title,note)}</section>`;
      return `<h3 class="fs-group">${esc(title)}${i ? `<button type="button" data-fs="fold" data-val="${key}">Kapat</button>` : `<small>${esc(note)}</small>`}</h3>
        <section class="fm-card mp-rows">${by(list,day).map(([d,own])=>
          fold(d,d===today() ? "Bugün" : d===shiftIsoDate(today(),-1) ? "Dün" : date(d,from===monday ? {weekday:"long"} : {day:"numeric",month:"long",weekday:"long"}),walks(own),strip(own))+
          (opened.has(d) ? [...own].reverse().map(a=>line(getIstanbulClockStr(a.start_time_local)+" · "+spell(a.duration_seconds),
            [a.activity_type!=="walking" && label(a),a.distance_meters>0 && far([a]),source(a)].filter(Boolean).join(" · "),{action:"session",value:a.activity_id})).join("") : "")).join("")}</section>`;
    }).join("");
  }

  // Bugün'ün hedefi ana ekrandaki Bugünün planı ile aynıdır.
  function todayLines() {
    const plan = VitalArcTodaySteps.goal();
    if (!plan) return [];
    const body = can("muscle_analytics") && getStrengthPlan().some(p=>plan.title.startsWith(p.title+" · "));
    const note = plan.done && plan.goal ? `Bugünkü hedefin tamam, ${plan.min} dk hareket ettin.` : plan.why;
    return [line(plan.title,note,body ? {action:"plan"} : {}),plan.goal && !plan.done && !plan.night ? weatherLine() : ""].filter(Boolean);
  }

  // Tek saat: en uygun yürüyüş saati bugünse o, yoksa sıradaki saat.
  function weatherLine() {
    const now = (state.biometrics || []).find(r=>r.log_date===today());
    const slots = (now?.evening_weather?.hourly_slots || []).filter(s=>
      Number(s.day_offset||0)===0 && parseInt(s.hour,10)>=getIstanbulHour() && known(s.temp_c));
    const best = getTodayStepsData().bestWalk, s = slots.find(s=>best?.day===today() && s.hour===best.hour) || slots[0];
    if (!s) return "";
    const feels = s.feels_like_c ?? s.temp_c, rain = s.precip_prob;
    const wear = feels<10 ? "Uzun kollu üst ve ince mont" : feels<18 ? "İnce uzun kollu üst" : "Hafif, nefes alan üst";
    return line(`Saat ${s.hour} · ${Math.round(s.temp_c)}°${!known(rain) ? "" : rain>=50 ? ", yağmur bekleniyor" : rain>=20 ? ", az yağmur olabilir" : ", yağış beklenmiyor"}`,
      wear+(rain>=50 ? " ve yağmurluk al." : " yeterli."));
  }

  // Bu haftanın yükü, önceki üç haftanın aynı günleriyle karşılaştırılır. Bugün seans yoksa dün gece itibarıyla bakılır.
  // Haftalardan birinde yük puanı olmayan seans varsa hepsi süreyle ölçülür. Ölçü ortancadır, tek sakin ya da ağır hafta yorumu değiştirmez.
  function load() {
    const monday = getMondayOfWeekIso(today()), acts = (state.activities || []).filter(a=>!isMindfulActivity(a.activity_type) && !isDailyMovement(a));
    if (!acts.length) return null;
    const until = acts.some(a=>day(a)===today()) ? today() : shiftIsoDate(today(),-1), first = day(state.activities.at(-1));
    const weeks = Array.from({length:can("history_extended") ? 4 : 1},(_,i)=>({from:shiftIsoDate(monday,-7*i),to:shiftIsoDate(until,-7*i)}))
      .filter((w,i)=>!i || w.from>=first).map(w=>({...w,acts:acts.filter(a=>day(a)>=w.from && day(a)<=w.to)}));
    const all = weeks.flatMap(w=>w.acts), scored = all.length>0 && all.every(a=>known(a.training_load));
    for (const w of weeks) w.value = sum(w.acts,scored ? "training_load" : "duration_seconds");
    const text = v => scored ? whole(v," puan") : spell(v), now = weeks[0].value, past = weeks.slice(1).map(w=>w.value).sort((a,b)=>a-b), usual = past.length===3 ? past[1] : past.length ? mean(past) : 0;
    const compared = until>=monday && past.length>1 && usual>0;
    const say = until<monday ? "Hafta yeni başladı" : !now ? "Bu hafta henüz seans yok" : !compared ? "Bu hafta "+text(now)
      : now>usual*1.2 ? "Her zamankinden yüksek" : now<usual*.8 ? "Her zamankinden düşük" : "Her zamanki düzeyinde";
    return {weeks,scored,text,compared,say,until};
  }
  const bars = l => {
    const top = Math.max(...l.weeks.map(w=>w.value)), list = [...l.weeks].reverse();
    return mini(list.map((w,i)=>{ const h = Math.max(2,24*w.value/top); return `<rect x="${70-(list.length-i)*16}" y="${26-h}" width="10" height="${h}" rx="3" opacity="${i===list.length-1 ? 1 : .35}"/>`; }).join(""));
  };
  function loadLine() {
    const l = load();
    return l && line("Antrenman yükü",l.say,l.compared ? {action:"load",mini:bars(l)} : {});
  }
  function loadPage() {
    const l = load();
    if (!l?.compared) return `<p class="fs-say">${l ? esc(l.say)+". " : ""}Karşılaştırma için önceki haftalardan kayıt gerekiyor.</p>`;
    const top = Math.max(...l.weeks.map(w=>w.value)), n = l.weeks[0].acts.length;
    const until = new Date(l.until+"T12:00:00").toLocaleDateString("tr-TR",{weekday:"long"});
    return `<p class="fs-say">${esc(l.say)}.</p>
      <section class="fm-card"><small>${l.until===l.weeks[0].from ? "Yalnız pazartesi günleri" : "Pazartesi–"+until+" arası"} · son ${l.weeks.length} hafta</small>
        <div class="fs-bars">${[...l.weeks].reverse().map((w,i,a)=>`<span${i===a.length-1 ? ' class="is-now"' : ""}><b>${esc(l.scored ? whole(w.value) : spell(w.value))}</b><i style="height:${Math.max(3,96*w.value/top)}px"></i>${i===a.length-1 ? "Bu hafta" : esc(fmtDateDmy(w.from).slice(0,5))}</span>`).join("")}</div></section>
      <section class="fm-card mp-rows">${line("Ne demek?",l.scored ? "Yük puanı, seansların vücudunu ne kadar zorladığını gösterir. Birden çok artarsa dinlenmeye yer aç."
          : "Bazı seanslarda yük puanı yok, bu yüzden haftalar süreyle karşılaştırıldı. Süre birden çok artarsa dinlenmeye yer aç.")}
        ${line("Bu haftanın seansları",n ? n+" seans · "+spell(sum(l.weeks[0].acts,"duration_seconds")) : "Henüz seans yok",{action:"history"})}</section>`;
  }

  // Kondisyon yalnız kişinin kendi değişimini söyler. Dört haftadan kısa kayıtta yalnız son değer yazar.
  function fitnessLine() {
    const rows = recent(can("history_extended") ? 90 : 7).filter(r=>r.vo2_max>0), now = rows[0], first = rows.at(-1);
    if (!now) return "";
    const span = Math.round((Date.parse(now.log_date)-Date.parse(first.log_date))/86400000), diff = now.vo2_max-first.vo2_max;
    const note = "VO₂ Maks "+num(now.vo2_max)+(span<28 ? "" : ` · ${Math.round(span/7)} haftada ${Math.abs(diff)<.5 ? "değişmedi" : diff>0 ? "yükseldi" : "düştü"}`);
    const v = rows.map(r=>Number(r.vo2_max)).reverse(), low = Math.min(...v), size = Math.max(...v)-low;
    const points = v.map((n,i)=>[3+62*i/(v.length-1),size ? 23-18*(n-low)/size : 14]);
    return line("Kondisyon",note,{...(can("biometrics_lab") && {action:"vo2"}),
      mini:span<28 ? "" : mini(`<polyline points="${points.join(" ")}"/><circle cx="${points.at(-1)[0]}" cy="${points.at(-1)[1]}" r="3.2"/>`)});
  }

  function goalsPage() {
    const {active,goal} = week(), goals = getUserGoals(), weight = GarminBodyScale.getRecords()[0]?.weight_kg;
    const steps = (state.biometrics || []).find(r=>r.log_date===today())?.steps;
    const bar = (title,v,target,note) => `<div style="--share:${Math.min(100,100*(v || 0)/target)}%"><span>${title}<small>${esc(note)}</small></span><b>${esc(num(v))} / ${esc(num(target))}</b></div>`;
    const gap = known(weight) && goals.weightKg ? Math.abs(weight-goals.weightKg) : null;
    return `<div data-hc-perm="steps">${window.VitalArcHcDiag?.permRowHtml?.("steps") || ""}</div>
      <section class="fm-card mp-rows fs-goals">${bar("Aktif dakika",active,goal,"Bu hafta nabzının yükseldiği süre")}${
        bar("Adım",steps,goals.steps,goals.recovery ? "Bugün · Toparlanma günü, normal hedefin "+num(goals.stepsBase) : "Bugün")}${
        goals.weightKg ? line("Kilo",gap==null ? "Tartı kaydı yok" : gap<.05 ? "Hedefindesin" : "Hedefe "+num(Math.round(gap*10)/10," kg"),{side:`<b>${esc(num(weight))} / ${esc(num(goals.weightKg," kg"))}</b>`}) : ""}</section>
      <section class="fm-card mp-rows">${line("Hedefleri düzenle",goals.smart ? "Akıllı hedefler açık" : "Akıllı hedefler kapalı",{action:"goal-settings"})}</section>`;
  }

  // Tümü'nde kilometre ve adım yalnız yürüyüş ve koşudandır, kürek veya bisiklet yolu eklenmez.
  function totals(items) {
    if (!can("history_extended")) return "";
    const foot = items.filter(onFoot), counted = foot.filter(steps), road = filter ? items : foot;
    const volume = items.reduce((t,a)=>t+(getActivityTotalVolumeKg(a) || 0),0), all = filter ? "" : "Bütün seanslar", first = items.at(-1);
    const list = [sum(road,"distance_meters")>0 && ["accent","Mesafe",far(road),filter ? "" : "Yürüyüş ve koşu"],
      counted.length && ["blue","Adım",about(counted.reduce((t,a)=>t+steps(a),0)),counted.length+" seanstan hesaplandı"],
      ["accent","Süre",spell(sum(items,"duration_seconds")),all],
      filter && volume>0 && ["energy","Hacim",whole(volume," kg"),""],
      sum(items,"calories")>0 && ["energy","Enerji",whole(sum(items,"calories")," kcal"),all]].filter(Boolean);
    const days = !filter || foot.length ? (state.biometrics || []).filter(r=>r.steps>0 && r.log_date>=day(first)) : [];
    const since = new Date(first.start_time_local).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short",year:"numeric"});
    return `<div class="fs-sum">${head("Toplam",state.activities.length>=200 ? "Son 200 seans" : since+" – bugün")}<div class="wd-figs">${figs(list)}</div>${
      days.length ? row("Gün boyu adım · "+days.length+" gün",num(sum(days,"steps"))) : ""}</div>`;
  }

  const tally = (list,sport) => list.length+" seans · "+(sport && sum(list,"distance_meters")>0 ? far(list) : spell(sum(list,"duration_seconds")));

  function months(items) {
    const groups = new Map();
    for (const a of items) {
      const key = day(a).slice(0,7);
      groups.set(key,[...(groups.get(key) || []),a]);
    }
    return [...groups].map(([key,list])=>{
      const name = new Date(key+"-15").toLocaleDateString("tr-TR",{month:"long",year:"numeric"});
      return `<section class="fm-card">${head(name,can("history_extended") ? tally(list,filter) : "")}${sessions(list)}</section>`;
    }).join("");
  }

  // v563 — Kasların son çalıştığı an ve sıradaki kuvvet bölgesi. Bugünün planı ile Antrenman aynı hesabı kullanır.
  // Bir kas son çalışmasından 48 saat sonra hazır sayılır; bu bir tahmindir, ölçüm değildir. Yürüyüş bacağı yormuş sayılmaz.
  const REST_MS = 48*3600000;
  // Sunucunun v152'ye kadarki sürümleri, bölgesi bilinmeyen kuvvet seansına hep aynı genel haritayı yazar (Göğüs 85 … Core 70). Gerçek bölge değildir: hesaba girmez, gösterilmez.
  const generic = a => a.muscle_heatmap?.["Göğüs"]===85 && a.muscle_heatmap.Core===70;
  const worked = a => STRENGTH_MUSCLES.filter(m => a.session_comparison?.plan_muscles?.includes(m) ||
    (a.activity_type==="strength_training" ? !generic(a) && a.muscle_heatmap?.[m]>=60 : m==="Bacak" && a.activity_type!=="walking" && a.muscle_heatmap?.[m]>=75));
  function recovery() {
    if (!can("muscle_analytics")) return null;
    const now = Date.now(), last = {}, at = a => Date.parse(a.start_time_local), acts = state.activities || [];
    const strength = acts.filter(a=>a.activity_type==="strength_training" && now-at(a)<28*86400000);
    const known = strength.filter(a=>worked(a).length);
    if (!known.length) return null;
    for (const a of acts) for (const m of worked(a)) last[m] = Math.max(last[m] || 0,at(a));
    // Son iki günde çalıştığı bölge bilinmeyen kuvvet seansı varsa öneri çıkmaz.
    const unclear = strength.some(a=>now-at(a)<REST_MS && !worked(a).length);
    // Öneri yalnız kuvveti düzenli (28 günde bölgesi belli en az 4 seans) çalışana çıkar; hazır bölgelerden en uzun süredir çalışmayanı seçilir.
    const ready = unclear || known.length<4 ? [] : getStrengthPlan()
      .map(p=>({id:p.id,title:p.title,last:Math.max(...p.muscles.map(m=>last[m] || 0))}))
      .filter(p=>p.last && now-p.last>=REST_MS).sort((a,b)=>a.last-b.last);
    return {last,unclear,bestRot:ready[0] || null};
  }

  const muscleName = m => m==="Core" ? "Karın" : m;
  // Her kas için sade durum: Hazır, bugün içinde ya da sonraki bir gün hazır, kayıt yok.
  function muscleStates(r) {
    return STRENGTH_MUSCLES.map(m=>{
      const last = r.last[m], name = muscleName(m);
      if (!last) return {m,name,tone:"none",text:"Kayıt yok"};
      const ready = last+REST_MS, on = getIstanbulIsoForDate(ready), hour = parseInt(getIstanbulClockStr(ready),10);
      if (ready<=Date.now()) return {m,name,last,tone:"ready",text:"Hazır"};
      if (on===today()) return {m,name,last,tone:"soon",text:hour<12 ? "Öğleden önce" : hour<17 ? "Öğleden sonra" : "Bu akşam"};
      return {m,name,last,tone:"later",text:on===shiftIsoDate(today(),1) ? "Yarın" : new Date(ready).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul",weekday:"long"})};
    });
  }
  const muscleSay = (r,states) => {
    const resting = states.filter(s=>s.tone==="soon" || s.tone==="later").map(s=>s.name);
    return r.unclear ? "Son kuvvet seansında çalışan bölge kayıtlı değil" : !resting.length ? "Çalıştırdığın bölgeler dinlendi" :
      resting.length>2 ? resting.length+"\u00a0bölge dinleniyor" : names(resting)+" dinleniyor";
  };
  function muscleLine() {
    const r = recovery();
    if (!r) return "";
    const states = muscleStates(r);
    return line("Kas toparlanması",muscleSay(r,states),{action:"plan",mini:mini(states.map((s,i)=>`<circle data-state="${s.tone}" cx="${5+i*12}" cy="14" r="4"/>`).join(""))});
  }
  function musclePage() {
    if (!can("muscle_analytics")) return card("Plus","Kas toparlanması Plus ve Pro paketlerinde açılır.");
    const r = recovery(), next = r?.bestRot;
    const save = [...getStrengthPlan()].sort((a,b)=>(b.id===next?.id)-(a.id===next?.id))
      .map(p=>line(p.title,p.id===next?.id ? "Sıradaki bölgen" : "Saatsiz seans olarak ekle",{action:"preset",value:p.id}));
    if (!r) return `<p class="fs-say">Son 28 günde bölgesi belli kuvvet kaydın yok. Aşağıdan bir seans kaydedince bölgelerinin ne zaman dinlendiği burada görünür.</p>`+lines("Seans kaydet",save);
    const states = muscleStates(r), groups = new Map();
    for (const s of states) groups.set(s.text,[...(groups.get(s.text) || []),s]);
    const when = list => {
      const at = Math.max(...list.map(s=>s.last || 0)), date = getIstanbulIsoForDate(at);
      return !at ? "Son kayıtlarda çalışmamış" : list[0].tone==="ready" ? "En az iki gündür dinleniyor"
        : "Son çalışma "+(date===today() ? "bugün" : date===shiftIsoDate(today(),-1) ? "dün" : "önceki gün")+" "+getIstanbulClockStr(at);
    };
    const order = {ready:0,soon:1,later:2,none:3};
    return `<p class="fs-say">${next ? `Sıradaki bölgen ${esc(next.title)}. ` : ""}${esc(muscleSay(r,states))}.</p>
      <section class="fm-card fs-plan-map">${renderDualAnatomySvg(Object.fromEntries(states.map(s=>[s.m,s.tone])),"recovery")}
        <output data-states="${esc(JSON.stringify(Object.fromEntries(states.map(s=>[s.m,s.name+" · "+s.text]))))}">Ayrıntı için bir bölgeye dokun</output></section>
      <section class="fm-card mp-rows">${[...groups].sort(([,a],[,b])=>order[a[0].tone]-order[b[0].tone]).map(([text,list])=>
        line(names(list.map(s=>s.name)),when(list),{side:`<b data-state="${list[0].tone}">${esc(text)}</b>`})).join("")}</section>`+
      lines("Seans kaydet",save)+
      '<p class="fs-foot">Son çalışmanın üstünden 48 saat geçince bölge hazır sayılır. Bu bir tahmindir, kasın kendisi ölçülmez. Yürüyüş bacağı yormuş sayılmaz.</p>';
  }

  function records(acts) {
    const best = new Map(), names = moveNames(acts.flatMap(a=>a.exercise_sets||[]));
    for (const a of [...acts].reverse()) {
      const add = (key,value,unit,reps=null,title=key) => {
        if (!(value>0)) return;
        const old = best.get(key);
        const faster = unit==="tempo";
        if (!old || (faster ? value<old.value : value>old.value) ||
            (value===old.value && known(reps) && known(old.reps) && reps>old.reps)) {
          const text = faster ? fmtRowingSplit500(a.duration_seconds,a.distance_meters) :
            num(value,unit)+(known(reps)?" · "+num(reps," tekrar"):"");
          best.set(key,{title,a,value,reps,text,previous:old ? {date:day(old.a),text:old.text,delta:faster?num(Math.round((old.value-value)*500)," sn/500 m"):num(value-old.value,unit)} : null,strength:unit===" kg"});
        }
      };
      if (getWorkoutSportMode(a)==="strength") {
        add("Seans hacmi",getActivityTotalVolumeKg(a)," kg");
        for (const s of a.exercise_sets||[]) {
          if (s.exercise) add("Hareket · "+s.exercise,Number(s.volume_kg)," kg",s.total_reps,"Hareket · "+names.get(s.exercise));
        }
      } else if (!isMindfulActivity(a.activity_type)) {
        add("En uzun · "+label(a),Number(a.distance_meters)/1000," km");
        if (getWorkoutSportMode(a)==="rowing" && a.distance_meters>=300)
          add("Kürek · Seans ortalaması",a.duration_seconds/a.distance_meters,"tempo");
        add("En yüksek yük",Number(a.training_load)," puan");
      }
    }
    const entries = [...best.values()].filter(r=>!recordFilter || (recordFilter==="strength")===r.strength)
      .sort((x,y)=>Date.parse(y.a.start_time_local)-Date.parse(x.a.start_time_local));
    return card("Yüklü seanslarda en iyiler",btn("record","Tümü")+btn("record","Branş","sport")+btn("record","Kuvvet","strength")+
      (entries.map(({a,title,text,previous},i)=>{
        const detail = (previous ? row("Önceki rekor · "+fmtDateDmy(previous.date),previous.text)+row("Fark · "+fmtDateDmy(day(a)),previous.delta) : "<small>İlk kayıt</small>")+sessions([a]);
        return i ? row(title,text)+detail : `<div class="fs-best"><small>Son rekor · ${esc(fmtDateDmy(day(a)))}</small><b>${esc(title)}</b><strong>${esc(text)}</strong>${detail}</div>`;
      }).join("") || "<p>Karşılaştırılabilir kayıt yok.</p>"));
  }


  const recent = n => (state.biometrics || []).filter(r=>r.log_date<=today() && r.log_date>=shiftIsoDate(today(),1-n));

  // Antrenman ayrıntısı. view, aynı seansta kalındıkça seçili ölçümü, grafikteki yeri ve harita boyutunu korur.
  let view = {}, chart = null, here = null;
  const show = (id,on) => el(id).classList.toggle("hidden",!on);
  const whole = (v,unit = "") => num(Math.round(v),unit);
  const km = m => m<1000 ? whole(m," m") : num(Math.round(m/10)/100," km");
  const clock = s => {
    const t = Math.round(s), h = Math.floor(t/3600), m = Math.floor(t/60)%60, x = String(t%60).padStart(2,"0");
    return h ? h+":"+String(m).padStart(2,"0")+":"+x : m+":"+x;
  };
  const spell = s => {
    const m = Math.round(s/60);
    return s<60 ? whole(s," sn") : m<60 ? m+" dk" : Math.floor(m/60)+" sa"+(m%60 ? " "+m%60+" dk" : "");
  };
  const mean = v => v.reduce((s,x)=>s+x,0)/v.length;
  const middle = list => {
    const v = list.map(Number).sort((x,y)=>x-y), n = v.length;
    return (v[(n-1)>>1]+v[n>>1])/2;
  };
  const ends = v => {
    const n = Math.max(1,Math.round(v.length*.1));
    return [mean(v.slice(0,n)),mean(v.slice(-n))].map(Math.round);
  };
  const strokes = a => isCyclingActivity(a) ? "devir/dk" : getWorkoutSportMode(a)==="rowing" ? "çekiş/dk" : "adım/dk";
  // Kayıtta seansın adım sayısı yoktur. Yürüyüş ve koşuda ortalama kadans ile süreden hesaplanır.
  const onFoot = a => /walk|hik|run/.test(a.activity_type || "");
  const far = list => km(Math.round(sum(list,"distance_meters")/100)*100);  // toplam yol 100 metreye yuvarlanır
  const steps = a => onFoot(a) && a.avg_cadence>0 ? a.avg_cadence*a.duration_seconds/60 : 0;
  const about = v => {
    const n = v<10000 ? 10 : 100;
    return "≈\u00a0"+num(Math.round(v/n)*n);
  };
  const bar = (share,tone) => `<i class="wd-bar" aria-hidden="true"><i data-tone="${tone}" style="width:${Math.max(2,Math.round(share*100))}%"></i></i>`;
  const head = (title,note = "") => `<header class="wd-head"><h3>${esc(title)}</h3><span>${esc(note)}</span></header>`;
  const kind = a => {
    const meta = getActivityTypeMeta(a.activity_type), lower = meta.label.toLocaleLowerCase("tr-TR");
    return meta.group==="other" ? "benzer" : meta.label==="HIIT" ? meta.label : lower;
  };

  // Garmin hareket adlarını İngilizce ve büyük harfle verir. Elle yazılan adlar olduğu gibi kalır.
  const moveBases = [[/PUSH.?UP/,"şınav"],[/(PULL|CHIN).?UP/,"barfiks"],[/PULL ?DOWN/,"lat çekişi"],[/LEG PRESS/,"bacak presi"],
    [/(BENCH|CHEST|FLOOR) PRESS/,"göğüs presi"],[/PRESS ?DOWN|PUSH ?DOWN/,"arka kol itişi"],[/(SHOULDER|OVERHEAD|MILITARY|ARNOLD|PUSH).*PRESS/,"omuz presi"],
    [/(REAR|REVERSE|BENT OVER).*(RAISE|FLY)/,"arka omuz açış"],[/FLY|CROSSOVER/,"göğüs açış"],[/WRIST CURL/,"bilek bükme"],[/(LEG|HAMSTRING) CURL/,"bacak bükme"],[/HAMMER CURL/,"çekiç kol bükme"],[/CURL/,"kol bükme"],
    [/KICKBACK|TRICEPS/,"arka kol açış"],[/\bDIPS?\b/,"dips"],[/FACE PULL/,"yüze çekiş"],[/UPRIGHT ROW/,"dik çekiş"],[/\bROW\b/,"sırt çekişi"],
    [/FRONT RAISE/,"öne açış"],[/LATERAL RAISE/,"yana açış"],[/CALF RAISE/,"baldır kaldırma"],
    [/(LEG|KNEE) RAISE/,"bacak kaldırma"],[/LEG EXTENSION/,"bacak açış"],[/HIP (RAISE|THRUST)|BRIDGE/,"kalça itişi"],[/SHRUG/,"omuz silkme"],[/DEADLIFT/,"deadlift"],
    [/SPLIT SQUAT|LUNGE/,"hamle"],[/WALL (SIT|SQUAT)/,"duvar oturuşu"],[/SQUAT/,"squat"],[/TWIST/,"gövde çevirme"],[/CRUNCH|SIT.?UP/,"mekik"],
    [/PLANK/,"plank"],[/MOUNTAIN CLIMBER/,"dağ tırmanışı"],[/(HYPER|BACK )EXTENSION/,"ters mekik"],[/SWING/,"savurma"],[/CARRY|FARMER/,"ağırlık taşıma"],
    [/JUMP ROPE/,"ip atlama"],[/WARM.?UP/,"ısınma"],[/^CORE$/,"karın ve gövde"],[/^UNKNOWN$/,"hareket"]];
  const moveKinds = [[/INCLINE/,"eğimli"],[/DECLINE/,"ters eğimli"],[/SEATED/,"oturarak"],[/STANDING/,"ayakta"],[/LYING/,"yatarak"],
    [/(ONE|SINGLE) ARM/,"tek kol"],[/ALTERNATING/,"dönüşümlü"],[/CLOSE GRIP/,"dar tutuş"],[/WIDE GRIP/,"geniş tutuş"],
    [/DUMBBELL/,"dambıl"],[/BARBELL/,"halter"],[/EZ BAR/,"Z bar"],[/CABLE/,"kablo"],[/KETTLEBELL/,"kettlebell"],[/SMITH MACHINE/,"Smith"]];
  function moveName(raw) {
    const name = raw || "Hareket";
    if (name!==name.toLocaleUpperCase("en-US")) return name;
    const base = moveBases.find(([test])=>test.test(name));
    if (!base) return plainName(name);
    const text = [...moveKinds.filter(([test])=>test.test(name)),base].map(([,word])=>word).join(" ");
    return text.charAt(0).toLocaleUpperCase("tr-TR")+text.slice(1);
  }
  const plainName = name => name.charAt(0)+name.slice(1).toLocaleLowerCase("en-US");
  // İki farklı hareket aynı Türkçe ada düşerse ikisi de özgün adıyla yazılır.
  function moveNames(sets) {
    const all = [...new Set(sets.map(s=>s.exercise||"Hareket"))], names = all.map(moveName);
    return new Map(all.map((raw,i)=>[raw,names.indexOf(names[i])===names.lastIndexOf(names[i]) ? names[i] : plainName(raw)]));
  }

  // Kaynak alanı eklenmeden önceki seanslarda alan boştur; motor gibi, Garmin hesabında Garmin sayılır.
  const origin = a => a.source_app || (isHcAccount() ? null : "garmin");
  const akin = (a,x) => x.activity_type===a.activity_type && isDailyMovement(x)===isDailyMovement(a);
  // "Genelde": aynı tür ve kaynaktan, seanstan önceki 90 günün ortancası.
  function peers(a) {
    if (!can("history_extended")) return [];
    const at = Date.parse(a.start_time_local), from = origin(a);
    return state.activities.filter(x=>akin(a,x) && origin(x)===from &&
      Date.parse(x.start_time_local)<at && Date.parse(x.start_time_local)>=at-90*86400000);
  }
  const usual = (past,get) => {
    const v = past.map(get).filter(x=>x>0);
    return v.length>=3 ? middle(v) : null;
  };
  const perMeter = x => x.distance_meters>0 && x.duration_seconds>0 ? x.duration_seconds/x.distance_meters : null;

  function detail(a) {
    if (!el("wd-live")) return;  // önbellekten açılan eski sayfa
    const past = peers(a);
    if (view.id!==a.activity_id) {
      el("wd-full")?.close();
      view = {id:a.activity_id};
      state.workoutAiExpanded = false;
      const box = el("workouts-detail-view");  // giriş hareketi her seansta yeniden oynar
      box.classList.remove("ufuk-sub-enter");
      void box.offsetWidth;
      box.classList.add("ufuk-sub-enter");
    }
    el("wk-detail-adaptive-sections").dataset.sportMode = getWorkoutSportMode(a);
    el("wd-icon").innerHTML = getActivityTypeSvg(a.activity_type);
    el("selected-act-title").textContent = a.activity_name || label(a);
    el("selected-act-sub").textContent = [new Date(a.start_time_local).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul",
      day:"numeric",month:"long",weekday:"long",...(day(a).slice(0,4)===today().slice(0,4) ? {} : {year:"numeric"})}),
      getIstanbulClockStr(a.start_time_local),activitySourceLabel(a.source_app)].filter(Boolean).join(" · ");
    const line = insight(a,past);
    el("wd-insight").hidden = !line;
    el("wd-insight").textContent = line;
    document.querySelector("#workouts-detail-view .wd-back span").textContent = part==="moves" && state.workoutSubTab==="history" ? "Günlük hareket" : "Antrenmanlar";
    figures(a,past);
    place(a);
    moves(a);
    map(a);
    live(a);
    verdict(a);
    zones(a);
    splits(a);
    effect(a,past);
    around(a);
    recents(a,past);
    muscles(a);
    water(a);
  }

  // Saat yanlış ayırdıysa kullanıcı kaydın yerini buradan değiştirir. Saatsiz eklenen ve zihin seansları hep antrenmanda kalır.
  function place(a) {
    if (!el("wd-kind")) return;  // önbellekten açılan eski sayfa
    const moving = isDailyMovement(a);
    const on = a.source_app!=="manual" && !isMindfulActivity(a.activity_type) &&
      (moving || a.auto_detected || a.session_comparison?.user_kind || /walk|hik/.test(a.activity_type));
    show("wd-kind",on);
    el("wd-kind").innerHTML = !on ? "" : moving ? line("Bunu antrenman say","Antrenmanlar'a taşınır ve orada kalır",{action:"kind",value:"workout"})
      : line("Günlük harekete taşı","Antrenman sayılmaz, aktif dakikana eklenmeye devam eder",{action:"kind",value:"movement"});
  }

  async function setKind(a,kind) {
    const session = state.auth, id = a.activity_id;
    const result = await apiCall({action:"setActivityKind",activity_id:Number(id),kind}).then(r=>r.json()).catch(()=>null);
    if (session!==state.auth) return;
    if (!result?.ok) return showToast("Kaydın yeri değiştirilemedi. Bağlantını kontrol edip yeniden dene.",{type:"error"});
    const now = state.activities.find(x=>x.activity_id===id);  // beklerken eşitleme listeyi yenilemiş olabilir
    if (now) now.session_comparison = {...now.session_comparison,user_kind:kind};
    renderWorkouts();
    showToast(kind==="workout" ? "Antrenmanlar'a taşındı" : "Günlük harekete taşındı",{type:"success"});
  }

  function insight(a,past) {
    if (getWorkoutSportMode(a)==="mindful") {
      const hr = (a.time_series?.hr||[]).filter(v=>v>0);
      const [first,last] = hr.length>=5 ? ends(hr) : [0,0];
      return first-last>=3 ? "Nabzın "+(first-last)+" atım yavaşladı" : "";
    }
    const than = kind(a)==="benzer" ? "benzer seanstan" : kind(a)+" seansından";
    const volume = getActivityTotalVolumeKg(a)>0;
    const size = volume ? getActivityTotalVolumeKg : a.distance_meters>0 ? x=>x.distance_meters : x=>x.duration_seconds;
    const others = past.map(size).filter(v=>v>0);
    if (others.length>=3 && size(a)>Math.max(...others))
      return volume ? `Hacmin önceki ${others.length} ${than} daha yüksek` : `Önceki ${others.length} ${than} daha uzun`;
    const alike = past.filter(x=>a.avg_hr>0 && x.avg_hr>0 && Math.abs(x.avg_hr-a.avg_hr)<=4 && x.distance_meters>=1000);
    const before = usual(alike,perMeter), now = a.distance_meters>=1000 ? perMeter(a) : null;
    if (!before || !now || now>before*.98) return "";
    if (isCyclingActivity(a)) return "Benzer nabızda saatte "+num(Math.round((1/now-1/before)*36)/10," km")+" daha hızlı";
    const unit = getWorkoutSportMode(a)==="rowing" ? 500 : 1000;
    return `Benzer nabızda her ${unit===500 ? "500 metre" : "kilometre"} ${whole((before-now)*unit)} saniye daha hızlı`;
  }

  const figs = list => list.map(([tone,name,text,note])=>
    `<div class="wd-fig"><span data-tone="${tone}">${name}</span><b>${esc(text).replace(/ [^\d ][^ ]*/g,"<small>$&</small>")}</b><em>${esc(note)}</em></div>`).join("");

  function figures(a,past) {
    const mode = getWorkoutSportMode(a), sets = a.exercise_sets || [], list = [];
    const add = (tone,name,text,note = "") => { if (text) list.push([tone,name,text,note]); };
    const often = (get,fmt) => {
      const v = usual(past,get);
      return v==null ? "" : "Genelde "+fmt(v);
    };
    const total = key => sets.length && sets.every(s=>known(s[key])) ? sum(sets,key) : null;
    const volume = getActivityTotalVolumeKg(a);
    add("accent","Süre",a.duration_seconds>0 && clock(a.duration_seconds),often(x=>x.duration_seconds,clock));
    add("energy","Hacim",volume>0 && whole(volume," kg"),often(getActivityTotalVolumeKg,v=>whole(v," kg")));
    if (mode==="strength") {
      const count = a.session_comparison?.total_sets ?? total("sets"), reps = total("total_reps");
      add("blue","Set",count>0 && num(count),sets.length>1 ? sets.length+" hareket" : "");
      add("blue","Tekrar",reps>0 && num(reps));
    }
    const climb = mode==="cardio" && a.elevation_gain>=1;
    add("accent","Mesafe",a.distance_meters>0 && km(a.distance_meters),often(x=>x.distance_meters,km));
    add("blue","Adım",steps(a)>0 && about(steps(a)),climb ? often(steps,about) : "Dakikada "+whole(a.avg_cadence));
    add("blue",isCyclingActivity(a) ? "Ortalama hız" : "Ortalama tempo",pace(a),often(perMeter,v=>pace({...a,duration_seconds:v*a.distance_meters})));
    add("heart","Ortalama nabız",a.avg_hr>0 && whole(a.avg_hr," bpm"),mode==="mindful" ? often(x=>x.avg_hr,v=>whole(v," bpm")) :
      a.max_hr>0 ? "En yüksek "+whole(a.max_hr," bpm") : "");
    add("energy","Enerji",a.calories>0 && whole(a.calories," kcal"),often(x=>x.calories,v=>whole(v," kcal")));
    const {power_w_avg:watts,power_w_max:peak} = a.time_series || {};
    add("energy","Ortalama güç",watts>0 && whole(watts," W"),peak>0 ? "En yüksek "+whole(peak," W") : "");
    const heights = (a.time_series?.elevation_m||[]).filter(Number.isFinite);
    if (climb) add("bp","Tırmanış",whole(a.elevation_gain," m"),heights.length>1 ? "En yüksek nokta "+whole(Math.max(...heights)," m") : "");
    // Kadans adımın notunda yazılıyorsa ayrıca gösterilmez.
    if ((mode==="cardio" || mode==="rowing") && climb===(steps(a)>0)) add("blue","Kadans",a.avg_cadence>0 && whole(a.avg_cadence," "+strokes(a)));
    const base = kind(a)==="benzer" ? "benzer seansın" : kind(a)+" seansının";
    el("selected-act-kpis").innerHTML = figs(list)+(list.some(([,,,note])=>note.startsWith("Genelde")) ? `<p class="wd-note">Genelde: önceki ${past.length} ${base} ortancası</p>` : "");
  }

  function moves(a) {
    const sets = Array.isArray(a.exercise_sets) ? a.exercise_sets : [], top = Math.max(...sets.map(s=>Number(s.volume_kg)||0)), names = moveNames(sets);
    show("strength-sets-card",sets.length);
    el("wd-moves-note").textContent = top>0 ? "Hacim" : "";
    el("strength-sets-table").innerHTML = sets.map(s=>{
      const still = /PLANK|HOLD|WALL SIT/i.test(s.exercise);  // süreyle yapılan harekette motorun tekrar sayısı tahmindir
      const even = known(s.sets) && known(s.reps) && s.sets*s.reps===(s.total_reps ?? s.sets*s.reps), reps = s.total_reps ?? s.reps;
      const text = [known(s.sets) && num(s.sets," set")+(even && !still ? " × "+num(s.reps) : ""),!even && !still && known(reps) && num(reps," tekrar"),
        s.weight_kg>0 && (origin(a)==="garmin" ? "en ağır " : "")+num(s.weight_kg," kg")].filter(Boolean).join(" · ");
      return `<div class="wd-move"><strong>${esc(names.get(s.exercise||"Hareket"))}</strong><b>${s.volume_kg>0 ? whole(s.volume_kg," kg") : ""}</b>
        <span>${esc(text)}</span>${s.volume_kg>0 ? bar(s.volume_kg/top,"accent") : ""}</div>`;
    }).join("");
  }

  function map(a) {
    const route = getWorkoutSportMode(a)==="cardio" &&
      (window.normalizeRoutePoints(a.time_series?.route) || window.normalizeRoutePoints(a.route_preview));
    show("wk-map-card",route);
    if (!route) return;
    if (typeof L==="undefined") {
      ensureLeafletLoaded().then(()=>{ if (view.id===a.activity_id && state.workoutViewMode==="detail") map(a); }).catch(()=>{
        show("wk-map-card",false);
        live(a);
      });
      return;
    }
    if (!state.map) {
      state.map = L.map("activity-map",{dragging:false,scrollWheelZoom:false}).setView(route[0],14);
      state.map.attributionControl.setPrefix(false);
      applyMapTileLayer();
    } else if (view.route?.length===route.length) return;
    view.route = route;
    here = null;
    if (state.routeLayer) state.map.removeLayer(state.routeLayer);
    const line = (name,weight) => L.polyline(route,{className:name,weight,interactive:false});
    // Bayrağın renkleri sabittir, sokak, arazi ve uydu görüntüsünde aynı okunur. Başlangıcı örtmemek için ters yöne açılır.
    const left = route[0][1]>route.at(-1)[1];
    const pole = "M5 30V4h18v12H5", flag = L.divIcon({className:"wd-flag"+(left ? " is-left" : ""),iconSize:[26,33],iconAnchor:[left ? 21 : 5,30],
      html:`<svg viewBox="0 0 26 33" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${pole}" stroke="#fff" stroke-width="5"/>
        <path d="${pole}" fill="#fff" stroke="#10181c" stroke-width="2"/><path d="M5 4h4.5v4H5zm9 0h4.5v4H14zM9.5 8H14v4H9.5zm9 0H23v4h-4.5zM5 12h4.5v4H5zm9 0h4.5v4H14z" fill="#10181c"/></svg>`});
    state.routeLayer = L.featureGroup([line("wd-route-edge",8),line("wd-route",4),
      L.circleMarker(route[0],{className:"wd-start",radius:6,weight:3}).bindTooltip("Başlangıç"),
      L.marker(route.at(-1),{icon:flag,keyboard:false}).bindTooltip("Bitiş")]).addTo(state.map);
    sizeMap();
    if (known(view.at)) scrub(view.at);
  }

  function sizeMap() {
    const button = el("btn-map-size");
    el("wk-map-card").classList.toggle("is-wide",Boolean(view.wide));
    button.setAttribute("aria-expanded",String(Boolean(view.wide)));
    button.setAttribute("aria-label",view.wide ? "Haritayı küçült" : "Haritayı büyüt");
    // Küçük haritada tek parmak sayfayı kaydırır.
    for (const handler of [state.map.dragging,state.map.scrollWheelZoom]) view.wide ? handler.enable() : handler.disable();
    requestAnimationFrame(()=>setTimeout(()=>{
      if (!state.map || !view.route || state.workoutViewMode!=="detail") return;
      state.map.invalidateSize();
      const fit = top => state.map.fitBounds(state.routeLayer.getBounds(),{paddingTopLeft:[24,top],paddingBottomRight:[30,24],maxZoom:17,animate:false});
      fit(44);
      // Bayrak sağ üstteki düğmelerin, büyük haritada sol üstteki yakınlaştırmanın altında kalmasın.
      const end = state.map.latLngToContainerPoint(view.route.at(-1));
      const low = end.x>state.map.getSize().x-115 ? 80 : view.wide && end.x<70 ? 120 : 0;
      if (end.y<low) fit(low+2);
    },60));
  }

  function mark(share) {
    if (!view.route || !state.routeLayer) return;
    if (here) state.routeLayer.removeLayer(here);
    here = share==null ? null : L.circleMarker(view.route[Math.round(share*(view.route.length-1))],
      {className:"wd-here",radius:7,weight:3,interactive:false}).addTo(state.routeLayer);
  }

  function series(a) {
    const mode = getWorkoutSportMode(a), pick = (key,low) => {
      const v = a.time_series?.[key];
      return Array.isArray(v) ? v.map(x=>Number.isFinite(x) && x>low ? x : null) : [];
    };
    const list = [{key:"hr",name:"Nabız",unit:"bpm",tone:"heart",values:pick("hr",0),average:a.avg_hr,top:a.max_hr}];
    // Hız ve güçte sıfır gerçek ölçümdür (durma, pedal çevirmeme). Hızın ortalaması üstteki sayıyla aynı hesaptır.
    const {speed_kmh_avg,speed_kmh_max,power_w_avg,power_w_max} = a.time_series || {};
    if (mode==="cardio" && !/swim/.test(a.activity_type || ""))
      list.push({key:"speed_kmh",name:"Hız",unit:"km/sa",tone:"accent",values:pick("speed_kmh",-1),top:speed_kmh_max,say:v=>num(Math.round(v*10)/10),
        average:a.distance_meters>0 && a.duration_seconds>0 ? a.distance_meters/a.duration_seconds*3.6 : speed_kmh_avg});
    list.push({key:"power_w",name:"Güç",unit:"W",tone:"energy",values:pick("power_w",-1),average:power_w_avg,top:power_w_max});
    if (mode==="cardio" || mode==="rowing")
      list.push({key:"cadence",name:"Kadans",unit:strokes(a),tone:"blue",values:pick("cadence",0),average:a.avg_cadence});
    if (mode==="cardio") {
      const values = pick("elevation_m",-500), real = values.filter(known);
      if (Math.max(...real)-Math.min(...real)>.5) list.push({key:"elevation_m",name:"Rakım",unit:"m",tone:"bp",values});
    }
    return list.filter(s=>s.values.filter(known).length>=2);
  }

  // Garmin etiketi "18:20", Health Connect etiketi "18 dk". Etiket yoksa süre eşit bölünür.
  function moments(a,n) {
    const labels = a.time_series.labels;
    const seconds = (Array.isArray(labels) && labels.length===n ? labels : []).map(t=>{
      const minute = /^(\d+) dk$/.exec(t), parts = String(t).split(":").map(Number);
      return minute ? minute[1]*60 : parts.length>1 ? parts.reduce((s,x)=>s*60+x,0) : NaN;
    });
    const read = seconds.length && seconds.every(Number.isFinite);
    const at = read ? seconds : Array.from({length:n},(_,i)=>i/(n-1)*(a.duration_seconds||0));
    return {at,text:i=>read && /dk$/.test(labels[i]) ? labels[i] : clock(at[i])};
  }

  function axis(values,most,key) {
    let low = Math.min(...values), high = Math.max(...values);
    const speed = key==="speed_kmh", span = speed ? 4 : 10;
    if (high-low<span) [low,high] = [(low+high-span)/2,(low+high+span)/2];
    if (low<0 && (speed || key==="power_w")) [low,high] = [0,high-low];
    const step = [...(speed ? [1,2] : []),5,10,20,25,50,100,200,250,500,1000].find(s=>Math.ceil(high/s)-Math.floor(low/s)<=most) || 2500;
    const from = Math.floor(low/step)*step, to = Math.ceil(high/step)*step;
    return {from,to,lines:Array.from({length:(to-from)/step+1},(_,i)=>from+i*step)};
  }

  function live(a) {
    const list = series(a), box = el("wd-live"), tabs = el("wd-seg");
    const item = list.find(s=>s.key===view.metric) || list[0];
    const waiting = !item && _tsLoadingIds.has(Number(a.activity_id));
    show("wk-series-card",item || waiting || !el("wk-map-card").classList.contains("hidden"));
    show("wd-series-note",item);
    show("wd-seg",list.length>1);
    const keys = list.map(s=>s.key).join();
    if (tabs.dataset.keys!==keys) {
      tabs.dataset.keys = keys;
      tabs.innerHTML = list.map(s=>`<button type="button" data-fs="metric" data-val="${s.key}">${s.name}</button>`).join("");
    }
    for (const b of tabs.querySelectorAll("button")) b.setAttribute("aria-pressed",String(b.dataset.val===item?.key));
    VitalArcUfuk.refreshSegBars();
    chart = null;
    const wide = Boolean(el("wd-full")?.open);
    if (!item) {
      if (wide) el("wd-full").close();
      box.innerHTML = waiting ? '<div class="wd-wait va-skel" role="status" aria-label="Grafik yükleniyor"></div>' : "";
      return;
    }
    const {values,key} = item, n = values.length, found = values.flatMap((v,i)=>v==null ? [] : [i]), real = values.filter(known);
    const time = moments(a,n), low = Math.min(...real), high = Math.max(...real), rise = key==="elevation_m";
    // Saatin ortalaması örneklerle uyuşmuyorsa (tek ayak kadansı gibi) örneklerin ortalaması kullanılır.
    const average = rise ? null : Math.abs(item.average-mean(real))<=mean(real)*.15 ? item.average : mean(real);
    const scale = axis(rise ? real : [...real,average],wide ? 6 : 3,key);
    const x = i => Math.round(10000*i/(n-1))/100, y = v => Math.round(10000*(scale.to-v)/(scale.to-scale.from))/100;
    // Olağan örnek aralığının dört katını aşan boşluk birleştirilmez.
    const gap = 4*middle(found.slice(1).map((i,k)=>i-found[k])), runs = [];
    found.forEach((i,k)=>{
      if (!k || i-found[k-1]>gap) runs.push([]);
      runs.at(-1).push(i);
    });
    const trace = run => "M"+run.map(i=>x(i)+" "+y(values[i])).join("L");
    const minutes = time.at[n-1]/60, step = [1,2,5,10,15,20,30,60,90,120,180,240].find(s=>minutes/s<=(wide ? 10 : 4.5)) || 480;
    const ticks = Array.from({length:Math.floor(minutes/step)+1},(_,k)=>k*step);
    const top = item.top>0 ? item.top : high;
    const [first,last] = ends(real), calm = getWorkoutSportMode(a)==="mindful";
    chart = {item,values,found,time,x,y,rest:wide ? list.filter(s=>s!==item) : [],
      idle:rise ? ["En yüksek nokta",high,[["En düşük",low],...(a.elevation_gain>=1 ? [["Tırmanış",a.elevation_gain]] : [])]] :
        ["Ortalama",average,calm ? [["Başta",first],["Sonda",last]] : [["En düşük",low],["En yüksek",top]]],
      side:rise ? [["En düşük",low],["En yüksek",high]] : [["Ortalama",average],["En yüksek",top]]};
    el("wk-series-card").dataset.tone = item.tone;
    box.innerHTML = `<div class="wd-read"><div><span id="wd-when"></span><strong id="wd-now"></strong></div><div id="wd-side"></div>
        ${VitalArcUfuk.wideButton(wide,'id="btn-chart-size" data-fs="chart-size"')}</div>
      <div class="wd-plot">
        <div id="wd-area">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path class="wd-grid" d="${scale.lines.map(v=>"M0 "+y(v)+"H100").join("")}"/>
            <path class="wd-fill" d="${runs.map(r=>trace(r)+"L"+x(r.at(-1))+" 100L"+x(r[0])+" 100Z").join("")}"/>
            ${rise ? "" : `<path class="wd-avg" d="M0 ${y(average)}H100"/>`}
            <path class="wd-line" d="${runs.map(trace).join("")}"/>
          </svg>
          <input type="range" id="wd-scrub" min="0" max="${n-1}" value="${view.at||0}" aria-label="${item.name} grafiğinde gezin">
        </div>
        <div class="wd-y" aria-hidden="true">${scale.lines.map(v=>`<span style="top:${y(v)}%">${num(v)}</span>`).join("")}</div>
        <div class="wd-x" aria-hidden="true">${ticks.map(m=>`<span style="left:${x(time.at.findIndex(t=>t>=m*60))}%">${m ? m+" dk" : 0}</span>`).join("")}</div>
      </div>${effort(a)}`;
    scrub(view.at);
  }

  function openChart() {
    VitalArcUfuk.openWide("Yatay grafik",[el("wd-seg"),el("wd-live")],()=>{
      const now = state.activities.find(x=>x.activity_id===view.id);
      if (now) live(now);
    },"wd-full");
  }

  // Seçili anda öteki ölçümler. Yakınında ölçüm yoksa yazılmaz.
  function together(at) {
    return chart.rest.flatMap(({name,unit,values,say = whole})=>{
      const i = Math.round(at/(chart.values.length-1)*(values.length-1));
      const v = [0,1,-1,2,-2].map(k=>values[i+k]).find(known);
      return v==null ? [] : [[name,say(v),unit]];
    });
  }

  function scrub(i) {
    const {item,values,found,time,x,y,idle,side} = chart, say = item.say || whole, on = known(i), area = el("wd-area"), note = el("wd-series-note");
    view.at = i;
    note.disabled = !on;
    note.textContent = on ? "Seçimi kaldır" : "Grafikte gezin";
    const at = on ? found.reduce((best,k)=>Math.abs(k-i)<Math.abs(best-i) ? k : best) : 0;
    const value = say(on ? values[at] : idle[1]), title = on ? time.text(at) : idle[0];
    el("wd-when").textContent = title;
    el("wd-now").innerHTML = value+"<small> "+item.unit+"</small>";
    const beside = on && chart.rest.length ? together(at) : (on ? side : idle[2]).map(([name,v])=>[name,say(v)]);
    el("wd-side").innerHTML = beside.map(([name,v,unit])=>`<span>${name} ${v}${unit ? " "+unit : ""}</span>`).join("");
    el("wd-scrub").setAttribute("aria-valuetext",title+", "+value+" "+item.unit);
    area.classList.toggle("is-on",on);
    if (on) {
      el("wd-scrub").value = i;
      area.style.setProperty("--x",x(at)+"%");
      area.style.setProperty("--y",y(values[at])+"%");
    }
    mark(on ? at/(values.length-1) : null);
  }

  function effort(a) {
    const {hr,elevation_m:height} = a.time_series, steep = [], flat = [];
    if (!Array.isArray(hr) || !["cardio","rowing"].includes(getWorkoutSportMode(a))) return "";
    const beats = hr.filter(v=>v>40), half = beats.length>>1;
    if (beats.length<8) return "";
    if (Array.isArray(height)) hr.forEach((v,i)=>{
      if (v>40 && Number.isFinite(height[i]) && Number.isFinite(height[i-1])) (height[i]-height[i-1]>=.6 ? steep : flat).push(v);
    });
    const pair = (x,y) => whole(mean(x))+" → "+whole(mean(y)," bpm");
    return row("Nabız · ilk ve ikinci yarı",pair(beats.slice(0,half),beats.slice(half)))+
      (steep.length>=4 && flat.length>=4 ? row("Nabız · düz ve yokuş",pair(flat,steep)) : "");
  }

  function verdict(a) {
    const r = a.ai_post_workout_analysis || {}, text = r.summary || r.highlight || r.recovery_plan || r.next_step;
    // Health Connect'in hazır metni üstteki sayıları yineler, değerlendirme sayılmaz.
    const on = ai("workout_ai") && text && !String(r.highlight||"").includes("(Health Connect)");
    show("wk-ai-section",on);
    if (!on) return;
    const more = [["Öne çıkan",r.highlight],["Toparlanma",r.recovery_plan],["Sonraki adım",r.next_step]].filter(([,t])=>t && t!==text);
    const open = state.workoutAiExpanded;
    el("selected-act-ai").innerHTML = `<p id="wk-ai-summary-text" class="wk-ai-text${open ? "" : " is-clamped"}">${esc(text)}</p>
      <div id="wk-ai-extra" class="wk-ai-extra${open ? "" : " hidden"}">${more.map(([t,v])=>`<p><strong>${t}</strong> ${esc(v)}</p>`).join("")}</div>
      <button type="button" class="wd-more" id="btn-wk-ai-expand" data-on-click="toggleWorkoutAiExpand()">${open ? "Daha az" : "Devamını gör"}</button>`;
    const full = el("wk-ai-summary-text");
    show("btn-wk-ai-expand",open || more.length || full.scrollHeight>full.clientHeight+1);
  }

  const zoneNames = [["Toparlanma","toparlanma bölgesinde"],["Aerobik baz","aerobik bazda"],["Tempo","tempo bölgesinde"],
    ["Eşik","eşik bölgesinde"],["VO₂ Max","VO₂ Max bölgesinde"]];
  function zones(a) {
    const list = (Array.isArray(a.hr_zones) ? a.hr_zones : []).map(z=>({n:Number(String(z.zone).slice(1)),seconds:Number(z.seconds)||0,pct:Number(z.pct)||0}))
      .filter(z=>zoneNames[z.n-1] && (z.seconds>0 || z.pct>0));
    const on = list.length && getWorkoutSportMode(a)!=="mindful";
    show("wk-zones-card",on);
    if (!on) return;
    const total = sum(list,"seconds"), key = total ? "seconds" : "pct", most = list.reduce((x,y)=>y[key]>x[key] ? y : x);
    el("wd-zones-note").textContent = [a.source_app && !["garmin","manual"].includes(a.source_app) && "Tahmini",total && spell(total)].filter(Boolean).join(" · ");
    el("hr-zones-bars").innerHTML = `<p class="wd-say">En çok ${zoneNames[most.n-1][1]} kaldın</p><div class="wd-zones">`+list.map(z=>
      `<div><b>${z.n}</b><span>${zoneNames[z.n-1][0]}</span>${bar(z[key]/most[key],"z"+z.n)}<strong>${total ? spell(z.seconds) : ""}</strong><small>%${whole(z.pct || 100*z.seconds/total)}</small></div>`).join("")+"</div>";
  }

  function splits(a) {
    if (!el("wd-live")) return;
    const items = Array.isArray(a.splits?.items) ? a.splits.items : [], laps = a.splits?.source==="laps";
    const request = a.splits==null && a.source_app==="garmin" && !isHcAccount() && a.distance_meters>=500 &&
      getWorkoutSportMode(a)==="cardio" && !/swim/.test(a.activity_type) && (a.time_series!==undefined || _tsLoadingIds.has(Number(a.activity_id)));
    show("wk-splits-card",items.length || request);
    el("wd-splits-title").textContent = laps ? "Turlar" : "Kilometreler";
    el("wk-splits-sub").textContent = "";
    const box = el("wk-splits-list");
    box.innerHTML = request ? VitalArcSkeleton.rows(3) : "";
    if (request && a.time_series!==undefined) ensureActivitySplits(a);
    if (!items.length) return;
    const cycling = isCyclingActivity(a), full = items.filter(x=>x.dist_m>=990 && x.dist_m<=1010 && x.pace_s_km>0);
    const best = full.length>=2 ? Math.min(...full.map(x=>Number(x.pace_s_km))) : null;
    const quick = best || Math.min(...items.map(x=>Number(x.pace_s_km)).filter(v=>v>0));
    const climbs = items.some(x=>x.elev_gain>0), beats = items.some(x=>x.avg_hr>0);
    el("wk-splits-sub").textContent = [cycling ? "km/sa" : "Tempo",beats && "nabız",climbs && "tırmanış"].filter(Boolean).join(" · ");
    const long = items.length>12 && !view.laps;
    box.innerHTML = items.slice(0,long ? 10 : items.length).map((x,i)=>{
      const speed = x.pace_s_km>0 ? Math.min(1,quick/x.pace_s_km)*(laps ? 1 : Math.min(1,x.dist_m/1000)) : 0;
      const rate = !(x.pace_s_km>0) ? "" : cycling ? num(Math.round(36000/x.pace_s_km)/10) : fmtSplitPace(x.pace_s_km);
      const name = laps || x.dist_m>=990 ? i+1 : num(Math.round(x.dist_m/10)/100);
      const lasted = x.dur_s ?? x.pace_s_km*x.dist_m/1000;
      const more = [laps && ["Mesafe",km(x.dist_m)],lasted>0 && ["Süre",clock(lasted)],x.max_hr>0 && ["En yüksek nabız",whole(x.max_hr," bpm")],
        x.cadence>0 && ["Kadans",whole(x.cadence," "+strokes(a))],x.elev_gain>0 && ["Tırmanış",whole(x.elev_gain," m")],
        x.elev_loss>0 && ["İniş",whole(x.elev_loss," m")]].filter(Boolean);
      return `<details class="wd-km"><summary><b>${name}</b><span class="wd-pace"><i style="width:${Math.round(speed*100)}%">${rate}${
        full.includes(x) && Number(x.pace_s_km)===best ? "<small>En hızlı</small>" : ""}</i></span>${beats ? `<span>${x.avg_hr>0 ? whole(x.avg_hr," bpm") : ""}</span>` : ""}${
        climbs ? `<span class="wd-climb">${x.elev_gain>0 ? "↑ "+whole(x.elev_gain," m") : ""}</span>` : ""}</summary>${more.map(([k,v])=>row(k,v)).join("")}</details>`;
    }).join("")+(long ? `<button type="button" class="wd-more" data-fs="laps">Tümünü göster · ${items.length}</button>` : "");
  }

  function effect(a,past) {
    const list = [["Aerobik",a.aerobic_te,"z3"],["Anaerobik",a.anaerobic_te,"z4"]].filter(([,v])=>v>0);
    const load = a.training_load>0, often = load ? usual(past,x=>x.training_load) : null;
    const on = getWorkoutSportMode(a)!=="mindful" && (list.length || load);
    show("wk-te-band",on);
    if (!on) return;
    const compare = often==null ? "" : "genelde "+whole(often);
    el("wk-te-band").innerHTML = list.length ? head("Antrenman etkisi",[load && "Yük "+whole(a.training_load),compare].filter(Boolean).join(" · "))+
      list.map(([name,v,tone])=>`<div class="wd-te"><span>${name}</span><strong>${num(Math.round(v*10)/10)} · ${getTrainingEffectLabel(v)}</strong>${bar(Math.min(1,v/5),tone)}</div>`).join("") :
      head("Antrenman yükü",compare)+`<p class="wd-big">${whole(a.training_load)}<small> puan</small></p>`;
  }

  // Gece verisi sabahın tarihine yazılır: seans günü önceki geceyi, ertesi gün sonraki geceyi taşır.
  function around(a) {
    const date = day(a), hour = parseInt(getIstanbulClockStr(a.start_time_local),10), rows = state.biometrics || [];
    const on = d => rows.find(r=>r.log_date===d) || {}, before = on(date), after = on(shiftIsoDate(date,1));
    const past = rows.filter(r=>r.log_date<date && r.log_date>=shiftIsoDate(date,-28));
    const often = key => {
      const v = past.map(r=>r[key]).filter(x=>x>0);
      return v.length>=5 ? middle(v) : null;
    };
    const night = s => { const m = Math.round(s/60); return Math.floor(m/60)+" sa "+String(m%60).padStart(2,"0"); };
    const measures = hour<5 ? [] : [["Uyku","sleep_seconds",night],["Dinlenik nabız","rhr",v=>whole(v," bpm")],["HRV","hrv_nightly_avg",v=>whole(v," ms")]]
      .map(([name,key,fmt])=>({name,fmt,v:[before[key],after[key],often(key)]})).filter(m=>m.v[0]>0 || m.v[1]>0);
    const columns = ["Önceki gece","Sonraki gece","Genelde"].map((name,i)=>[name,i]).filter(([,i])=>measures.some(m=>m.v[i]>0));
    const energy = a.session_comparison?.bb_impact, facts = known(energy) && Number(energy) ? [["Vital Enerji",(energy>0 ? "+" : "−")+Math.abs(energy)]] : [];
    const w = before.evening_weather, route = window.getActivityRoutePoints(a);
    const air = route && known(w?.lat) && Math.abs(route[0][0]-w.lat)<.5 && Math.abs(route[0][1]-w.lon)<.6 &&
      (w.hourly_slots||[]).find(s=>!Number(s.day_offset) && parseInt(s.hour,10)===hour && known(s.humidity));
    if (air) {
      facts.push(["Hava",whole(air.temp_c,"°")+" · nem %"+whole(air.humidity)]);
      const guess = (air.aqi===28 && air.pm25===8.5) || (air.aqi===25 && air.pm25===8);  // motorun veri yokken yazdığı değer
      if (known(air.aqi) && !guess) facts.push(["Hava kalitesi",whole(air.aqi)+" · "+(air.aqi>75 ? "Yüksek" : air.aqi>50 ? "Hassas" : air.aqi>25 ? "Orta" : "İyi")]);
    }
    const shown = can("biometrics_lab") && (measures.length || facts.length);
    show("wd-around",shown);
    if (!shown) return;
    el("wd-around").innerHTML = head(measures.length ? "Önce ve sonra" : "Koşullar")+(measures.length ? `<p class="wd-say">${esc(nightNote(measures,date))}</p>
      <table class="wd-nights"><thead><tr><td></td>${columns.map(([name])=>`<th scope="col">${name}</th>`).join("")}</tr></thead><tbody>${
        measures.map(m=>`<tr><th scope="row">${m.name}</th>${columns.map(([,i])=>`<td${i===2 ? ' class="wd-soft"' : ""}>${m.v[i]>0 ? m.fmt(m.v[i]) : ""}</td>`).join("")}</tr>`).join("")
      }</tbody></table>` : "")+facts.map(([k,v])=>row(k,v)).join("");
  }

  // Yalnız gözlem yazılır, seansla neden-sonuç kurulmaz.
  function nightNote(measures,date) {
    const gap = name => {
      const v = measures.find(m=>m.name===name)?.v;
      return v?.[1]>0 && v[2] ? v[1]-v[2] : null;
    };
    const pulse = gap("Dinlenik nabız"), hrv = gap("HRV"), sleep = gap("Uyku");
    const way = v => v>0 ? "yüksekti" : "düşüktü";
    if (pulse!=null && Math.abs(pulse)>=3) return `Ertesi sabah dinlenik nabzın genelden ${whole(Math.abs(pulse))} atım ${way(pulse)}.`;
    if (hrv!=null && Math.abs(hrv)>=Math.max(5,measures.find(m=>m.name==="HRV").v[2]*.1)) return `Ertesi sabah HRV'n genelden ${whole(Math.abs(hrv))} ms ${way(hrv)}.`;
    if (sleep!=null && Math.abs(sleep)>=1800) return `O gece genelden ${whole(Math.abs(sleep)/60)} dakika ${sleep>0 ? "fazla" : "az"} uyudun.`;
    if (pulse!=null && hrv!=null) return "Ertesi sabah nabzın ve HRV'n her zamanki aralığındaydı.";
    return date===today() ? "Sonraki gecenin verisi yarın eklenir." : "";
  }

  function recents(a,past) {
    const [name,get,text] = a.distance_meters>0 ? ["Mesafe",x=>x.distance_meters,x=>[km(x.distance_meters),!isCyclingActivity(x) && pace(x)?.split(" ")[0]].filter(Boolean).join(" · ")] :
      getActivityTotalVolumeKg(a)>0 ? ["Hacim",getActivityTotalVolumeKg,x=>whole(getActivityTotalVolumeKg(x)," kg")] : ["Süre",x=>x.duration_seconds,x=>clock(x.duration_seconds)];
    const list = past.filter(x=>get(x)>0).slice(0,4);
    show("wd-recent",list.length);
    if (!list.length) return;
    const top = Math.max(...[a,...list].map(get));
    const date = x => new Date(x.start_time_local).toLocaleDateString("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short"});
    const cells = (x,title,tone) => `<span>${title}</span>${bar(get(x)/top,tone)}<strong>${esc(text(x))}</strong>`;
    el("wd-recent").innerHTML = head(`Önceki ${kind(a)} seansların`,name)+`<div class="wd-past">${cells(a,"Bu seans","accent")}</div>`+list.map(x=>
      `<button type="button" class="wd-past" data-fs="session" data-val="${esc(x.activity_id)}">${cells(x,date(x),"z1")}</button>`).join("")+
      `<button type="button" class="wd-all" data-fs="all" data-val="${esc(a.activity_type)}"><span>Tüm ${esc(kind(a))} seansların</span><strong>${
        tally(state.activities.filter(x=>akin(a,x)),true)}</strong></button>`;
  }

  // Yalnız kuvvet seansında: ötekilerde sunucu bölgeyi ölçmez, yüzdeleri mesafe ve tırmanıştan üretir.
  function muscles(a) {
    const load = Object.entries(a.muscle_heatmap||{}).filter(([,v])=>v>0).sort((x,y)=>y[1]-x[1]);
    const on = load.length && getWorkoutSportMode(a)==="strength" && !generic(a);
    show("wk-muscle-card",on);
    if (!on) return;
    el("selected-muscle-badge").textContent = load[0][0]+" %"+load[0][1];
    el("muscle-heatmap-box").innerHTML = renderDualAnatomySvg(a.muscle_heatmap,"load")+'<div class="wd-muscles">'+load.map(([name,v])=>
      `<div><span>${esc(name)}</span>${bar(v/100,v>=85 ? "z5" : v>=60 ? "z4" : "z3")}<strong>%${whole(v)}</strong></div>`).join("")+"</div>";
  }

  function water(a) {
    const on = day(a)===today() && !isMindfulActivity(a.activity_type);
    show("rehydration-section",on);
    if (!on) return;
    const loaded = state.waterLoaded && state.hydrationDay===today();
    const logs = (state.sessionWater||[]).filter(r=>Number(r.activity_id)===Number(a.activity_id));
    const target = a.session_comparison?.rehyd_ml;
    const act = (action,text) => `<button type="button" class="wd-act" data-fs="${action}" data-val="${esc(a.activity_id)}"><span>${text}</span></button>`;
    el("rehydration-daily-badge").textContent = loaded ? "Bugün "+num(state.hydrationTodayMl," ml") : "";
    el("rehydration-panel").innerHTML = row("Bu seansa eklenen",loaded ? num(sum(logs,"amount_ml")," ml") : "—")+
      (target>0 ? row("Tahmini ihtiyaç",num(target," ml")) : "")+act("water","250 ml ekle")+
      (state.hydrationLastAdd?.activityId===Number(a.activity_id) ? act("unwater","Son eklemeyi geri al") : "");
  }

  function finding() {
    if (!can("biometrics_lab")) return "";
    const rows = recent(14);
    const pairs = rows.map(r=>{
      const next = rows.find(p=>p.log_date===shiftIsoDate(r.log_date,1));
      return {date:r.log_date,next:next?.log_date,x:r.steps,y:next?.rhr};
    }).filter(p=>known(p.x) && p.y>0);
    const result = VitalArcFinding.stepComparison(pairs);
    if (!result?.notable) return "";  // v388 — Üst alanda yalnız gerçek bulgu; "fark yok" gösterilmez.
    const title = "Adım ve ertesi sabah nabzı";
    const message = result?.notable ?
      "Daha az adım attığın günlerin ertesi sabahı dinlenik nabzın ortalama "+num(Math.round(result.d)," bpm")+" daha yüksek. Bu ilişki neden göstermez."
      : result?.ready ? "Belirgin bir fark yok." : "Karşılaştırma için yeterli ortak kayıt yok.";
    const graph = result?.notable ? [["Düşük adım",result.mr,result.nRisk],["Yüksek adım",result.mf,result.nRef]]
      .map(([name,v,n])=>row(name+" · "+n+" gün",num(Math.round(v)," bpm"))+
        `<progress aria-label="${name}" max="${Math.max(result.mr,result.mf)}" value="${v}"></progress>`).join("") : "";
    return card(title,esc(message)+row("14 günde eşleşen gün",pairs.length)+
      (pairs.length ? fold("Grafikte incele",graph+fold("Gün gün karşılaştır",pairs.map(p=>
        row(fmtDateDmy(p.date)+" → "+fmtDateDmy(p.next),num(p.x," adım")+" · "+num(p.y," bpm"))).join(""))) : ""));
  }


  // v585 — Dört rapor aynı sırayı izler: ne oldu, bugün ne yapmalı, neden (değerler). Fark kişinin kendi değerine göredir;
  // tolerans altı "benzer" sayılır, renk ölçümün iyi yönünü izler (nabızda düşüş iyidir).
  const measures = {
    steps:{name:"Adım",view:"today_live",fmt:v=>whole(v),better:1,more:"fazla",less:"az",up:"adımın arttı",down:"adımın azaldı"},
    sleep_seconds:{name:"Uyku",view:"sleep",fmt:spell,tol:900,better:1,more:"uzun",less:"kısa",up:"uykun uzadı",down:"uykun kısaldı",high:"uykun her zamankinden uzundu",low:"uykun her zamankinden kısaydı"},
    rhr:{name:"Dinlenik nabız",view:"hr",fmt:v=>whole(v," bpm"),tol:2,better:-1,more:"yüksek",less:"düşük",up:"dinlenik nabzın yükseldi",down:"dinlenik nabzın düştü",high:"dinlenik nabzın yüksekti",low:"dinlenik nabzın düşüktü"},
    hrv_nightly_avg:{name:"HRV",view:"hrv",fmt:v=>whole(v," ms"),tol:3,better:1,more:"yüksek",less:"düşük",up:"HRV yükseldi",down:"HRV düştü",high:"HRV yüksekti",low:"HRV düşüktü"},
    body_battery_max:{name:"Sabah enerjisi",view:"bb",fmt:v=>whole(v," / 100"),gap:v=>whole(v," puan"),tol:5,better:1,more:"yüksek",less:"düşük",high:"sabah enerjin yüksekti",low:"sabah enerjin düşüktü"}
  };
  // eras: karşılaştırılan dönemin adı, [-den hâli, -le hâli]
  const eras = {daily:["Her zamankinden",""],weekly:["Geçen haftadan","Geçen haftayla"],monthly:["Geçen aydan","Geçen ayla"],yearly:["Geçen yıldan","Geçen yılla"]};
  function compare(key,now,ref,mode) {
    const m = measures[key];
    if (!known(now)) return null;
    if (!known(ref)) return {key,text:mode==="daily" ? "Karşılaştırma için kayıt yetersiz" : "Karşılaştırma için 3 ortak gün gerekir",tone:0};
    const d = Math.round(now)-Math.round(ref);
    // Gecenin iyi mi kısa mı olduğuna hedef karar verir: hep kısa uyuyan birinde biraz uzun gece övülmez.
    const met = mode!=="daily" || key!=="sleep_seconds" || now>=getUserGoals().sleepH*3600-m.tol, goal = met ? "" : ", hedefinin altında";
    if (Math.abs(d)<(m.tol || Math.max(300,ref*.1))) return {key,text:(mode==="daily" ? "Her zamanki gibi" : eras[mode][1]+" benzer")+goal,tone:0,known:true};
    const good = Math.sign(d)*m.better, clash = mode==="daily" && key==="sleep_seconds" && (good>0)!==met;
    return {key,text:`${eras[mode][0]} ${(m.gap || m.fmt)(Math.abs(d))} ${d>0 ? m.more : m.less}${goal}`,tone:clash ? 0 : good,
      say:mode==="daily" ? (d>0 ? m.high : m.low) : (d>0 ? m.up : m.down),known:true};
  }
  // Tek cümle: önce iyi giden, sonra zayıf kalan. Yalnız ölçülen farktan yazılır.
  function say(list,mode,young) {
    const seen = list.filter(c=>c?.known), pick = t => seen.filter(c=>c.tone===t).slice(0,2).map(c=>c.say);
    if (!seen.length) {
      for (const c of list) if (c) c.text = "";  // üstteki cümle söylüyor, her satırda yinelenmez
      if (young) return {weekly:"Hafta",monthly:"Ay",yearly:"Yıl"}[mode]+" yeni başladı. Karşılaştırma üç günlük kayıttan sonra gelir.";
      return !list.some(Boolean) ? "Bu dönemde kayıt yok." : mode==="daily" ? "Karşılaştırma için birkaç gün daha kayıt gerekiyor." : eras[mode][1]+" karşılaştıracak kadar kayıt yok.";
    }
    const good = pick(1), bad = pick(-1), plain = pick(0).filter(Boolean);
    if (!good.length && plain.length) good.push(...plain);  // hedefle çelişen gece: övülmez, yalnız söylenir
    if (!good.length && !bad.length) return mode==="daily" ? "Değerlerin her zamanki gibi." : `Değerlerin ${eras[mode][1].toLocaleLowerCase("tr-TR")} benzer.`;
    const text = [good.length && names(good),bad.length && names(bad)].filter(Boolean).join(", ama ")+".";
    return text[0].toLocaleUpperCase("tr-TR")+text.slice(1);
  }
  const tone = c => c?.tone ? ` data-tone="${c.tone>0 ? "good" : "low"}"` : "";
  const more = (title,note,value,body,c) => `<details class="rp-row"><summary><span>${esc(title)}${note ? `<small${tone(c)}>${esc(note)}</small>` : ""}</span>${value ? `<b>${esc(value)}</b>` : ""}<i aria-hidden="true">›</i></summary><div>${body}</div></details>`;
  const dayName = (iso,part = {day:"numeric",month:"long"}) => new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",part);
  const span = (from,to) => from===to ? dayName(from) : from.slice(0,7)===to.slice(0,7) ? Number(from.slice(8))+" – "+dayName(to) : dayName(from)+" – "+dayName(to);

  // Günün adımı Bugün ekranındaki planla aynıdır; rapor ikinci bir öneri üretmez.
  function step() {
    const plan = VitalArcTodaySteps.goal();
    return plan ? line(plan.title,plan.done && plan.goal ? `Bugünkü hedefin tamam, ${plan.min} dk hareket ettin.` : plan.why) : "";
  }

  function morning() {
    const rows = recent(15), now = rows.find(r=>r.log_date===today());
    const title = `<h3>Sabah raporu</h3><small>${esc(dayName(today(),{day:"numeric",month:"long",weekday:"long"}))}</small>`;
    if (!now) return `<section class="fm-card rp-top">${title}<p class="rp-say">Bugünün verisi henüz gelmedi.</p><p class="fs-note">Saatin eşitlenince rapor burada hazır olur.</p></section>`+lines("Bugün",[step()].filter(Boolean));
    const base = rows.filter(r=>r!==now);
    const median = key => {
      const v = base.map(r=>r[key]).filter(x=>known(x) && x>0).map(Number).sort((x,y)=>x-y);
      return v.length>=3 ? v[Math.floor(v.length/2)] : null;
    };
    const list = ["sleep_seconds","rhr","hrv_nightly_avg","body_battery_max"].filter(k=>known(now[k]) && now[k]>0).map(k=>compare(k,now[k],median(k),"daily"));
    const score = known(now.readiness_score) ? Math.round(now.readiness_score) : null;
    const flags = Array.isArray(now.red_flags) ? now.red_flags : [];
    const groups = groupAlertItems([...flags.map(f=>({flag:f,itemCrit:f?.severity==="CRITICAL"})),
      ...(window.VitalArcCardio?.getActiveAlerts?.()||[]).map(a=>({cardio:true,itemCrit:a.level==="critical",head:a.title+": "}))]);
    const alert = groups.length ? line(VitalArcHealthDetail.alertTitle(groups[0]),(groups.length>1 ? (groups.length-1)+" ikaz daha · " : "")+"Nedenini ve ne yapabileceğini gör",{action:"alerts"}) : "";
    const summary = list.length ? say(list,"daily") : "Gece verin henüz gelmedi.";
    const value = (c,v) => `<button type="button" data-fs="measure" data-val="${measures[c.key].view}"><span>${measures[c.key].name}${c.text ? `<small${tone(c)}>${esc(c.text)}</small>` : ""}</span><b>${esc(v)}</b><i aria-hidden="true">›</i></button>`;
    const goal = getUserGoals().steps, pct = known(now.steps) ? Math.floor(100*now.steps/goal) : null;
    // Gün sürerken adım dünün toplamıyla kıyaslanmaz, hedefe göre yazılır.
    const steps = pct==null ? "" : value({key:"steps",text:pct>=100 ? "Günlük hedefin tamam" : `Hedefinin %${pct} kadarı`,tone:pct>=100 ? 1 : 0},whole(now.steps));
    return `<section class="fm-card rp-top">${title}`+
      (score!=null ? `<p class="fs-ready"><b>${score}</b><span>${esc(readinessLabel(score))}</span></p>` : "")+
      `<p class="rp-say">${esc(summary)}</p></section>`+
      (alert ? `<section class="fm-card mp-rows rp-alert">${alert}</section>` : "")+
      lines("Bugün",[step()].filter(Boolean))+
      lines("Değerlerin",[...list.map(c=>value(c,measures[c.key].fmt(now[c.key]))),steps].filter(Boolean))+
      (list.some(c=>c.known) ? '<p class="fs-foot">Son 14 günün ortanca değeriyle karşılaştırıldı.</p>' : "");
  }

  // Yapay zekânın yazdıkları tek bölümde durur, ölçülen değerlerle karışmaz.
  function coachRows() {
    if (!ai("daily_ai")) return "";
    const brief = (state.biometrics || []).find(r=>r.log_date===today())?.ai_daily_brief;
    // Notun antrenman ve yürüyüş satırları yazılmaz: öneri tek yerde, yukarıdaki Bugün bölümünde.
    const notes = brief?.morning_coach_note ? `<p>${esc(brief.morning_coach_note)}</p>` : "";
    return lines("VitalArc Koç",[
      brief?.headline && notes && more(brief.headline,"Sabah notu"+(brief.source==="LOCAL_DETERMINISTIC" ? "" : " · yapay zekâ"),"",notes),
      line("Günün özeti","Son 14 günün gidişatı",{action:"coach",value:"ai-daily-insight-card"}),
      ai("ai_coach") && line("Koça sor","Uyku, nabız ve antrenman verine göre yanıtlar",{action:"coach",value:"coach-question-input"})
    ].filter(Boolean))+'<div id="fs-coach-panel"></div>';
  }

  function ufukCoachEvidence() {
    const cutoff = shiftIsoDate(today(), -60);
    const bioList = (state.biometrics || []).filter(r => r && r.log_date);
    const bioMap = new Map(bioList.map(r => [String(r.log_date).slice(0, 10), r]));
    const actMap = new Map();
    for (const a of (state.activities || [])) {
      const d = day(a);
      if (!d) continue;
      if (!actMap.has(d)) actMap.set(d, []);
      actMap.get(d).push(a);
    }
    const goalSteps = getUserGoals().stepsBase || 10000;
    const nights = bioList
      .filter(r => String(r.log_date).slice(0, 10) >= cutoff && known(r.sleep_seconds) && Number(r.sleep_seconds) > 0)
      .sort((a, b) => String(b.log_date).localeCompare(String(a.log_date)));
    const walkDays = [], otherDays = [];
    for (const r of nights) {
      const d = String(r.log_date).slice(0, 10);
      const prev = shiftIsoDate(d, -1);
      const prevActs = actMap.get(prev) || [];
      const prevBio = bioMap.get(prev);
      const prevSteps = prevBio && known(prevBio.steps) ? Number(prevBio.steps) : null;
      const isWalk = prevActs.length > 0 || (prevSteps != null && prevSteps >= goalSteps);
      const entry = { date: d, prev, sleep_seconds: Number(r.sleep_seconds), prevActs, prevSteps, isWalk };
      (isWalk ? walkDays : otherDays).push(entry);
    }
    // Az gece ya da birkaç dakikalık fark bulgu sayılmaz.
    if (walkDays.length < 7 || otherDays.length < 7) return "";
    const hm = s => { const m = Math.round(s / 60); return Math.floor(m / 60) + " sa " + String(m % 60).padStart(2, "0") + " dk"; };
    const avgWalk = Math.round(sum(walkDays, "sleep_seconds") / walkDays.length);
    const avgOther = Math.round(sum(otherDays, "sleep_seconds") / otherDays.length);
    const diffMin = Math.round((avgWalk - avgOther) / 60);
    if (Math.abs(diffMin) < 10) return "";
    const headline = `Hareketli günlerin gecesinde ortalama ${Math.abs(diffMin)} dk daha ${diffMin > 0 ? "uzun" : "kısa"} uyudun.`;
    const sample = [...walkDays, ...otherDays]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10)
      .map(x => {
        const tag = x.prevActs.length
          ? label(x.prevActs[0])
          : x.prevSteps != null ? num(x.prevSteps, " adım") : "Aktivite yok";
        return row(`${fmtDateDmy(x.date)} · ${tag}`, hm(x.sleep_seconds));
      }).join("");
    const evBars = list => {
      const slice = list.slice(0, 7).reverse();
      const maxS = Math.max(1, ...slice.map(x => Number(x.sleep_seconds) || 0));
      const minS = Math.min(...slice.map(x => Number(x.sleep_seconds) || 0));
      const span = Math.max(1, maxS - minS * 0.7);
      return `<span class="ufuk-ev-bars" aria-hidden="true">${slice.map(x => {
        const pct = Math.max(24, Math.min(100, Math.round(((x.sleep_seconds - minS * 0.7) / span) * 100)));
        return `<i style="height:${pct}%"></i>`;
      }).join("")}</span>`;
    };
    const rhrOf = list => list.map(x => Number(bioMap.get(x.date)?.rhr)).filter(v => Number.isFinite(v) && v > 0);
    const rw = rhrOf(walkDays), ro = rhrOf(otherDays);
    const crossHtml = rw.length >= 2 && ro.length >= 2
      ? `<div class="ufuk-ev-cross">Dinlenik nabız · ${Math.round(rw.reduce((a, b) => a + b, 0) / rw.length)} ve ${Math.round(ro.reduce((a, b) => a + b, 0) / ro.length)} bpm</div>`
      : "";
    return `<section class="fm-card ufuk-ev-card" data-ufuk-prop="113">
      <div class="ufuk-ev-kicker">Senin verinden · Son 60 gün</div>
      <h3>${esc(headline)}</h3>
      ${crossHtml}
      <div class="ufuk-ev-pair">
        <div class="ufuk-ev-box is-on"><span>Hareketli günler</span><strong>${hm(avgWalk)}</strong><small>${walkDays.length} gece</small>${evBars(walkDays)}</div>
        <div class="ufuk-ev-box"><span>Diğer günler</span><strong>${hm(avgOther)}</strong><small>${otherDays.length} gece</small>${evBars(otherDays)}</div>
      </div>
      <details class="ufuk-ev-acc"><summary>Son 10 gece</summary><div class="ufuk-ev-list">${sample}</div></details>
      <p class="ufuk-ev-note">Hareketli gün: antrenman, yürüyüş ya da adım hedefi. Birlikte görülmeleri birinin ötekine yol açtığını göstermez.</p>
    </section>`;
  }

  function ufukYearlyRhythm({end, days:bio, acts}) {
    const yr = end.slice(0,4);
    if (!bio.length && !acts.length) {
      return `<section class="fm-card ufuk-yr-card" data-ufuk-prop="115">
        <div class="ufuk-ev-kicker">Bu yıl · ${esc(yr)}</div>
        <h3>Yılın ritmi</h3>
        <p class="ufuk-ev-note">Yıllık ritim için en az bir ölçüm veya seans gerekli.</p>
      </section>`;
    }
    const LONG = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
    const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
    const monthTotals = Array(12).fill(null);
    const goalSteps = getUserGoals().stepsBase || 10000;
    const sources = new Set();
    const goalDays = [], activeDays = [];
    for (const r of bio) {
      const m = Number(String(r.log_date).slice(5, 7)) - 1;
      if (known(r.steps) && m >= 0 && m < 12) {
        monthTotals[m] = (monthTotals[m] ?? 0) + Number(r.steps);
        if (Number(r.steps) > 0) activeDays.push(String(r.log_date).slice(0, 10));
        if (Number(r.steps) >= goalSteps) goalDays.push(String(r.log_date).slice(0, 10));
      }
      const fs = r.field_sources;
      if (fs && typeof fs === "object") {
        Object.values(fs).forEach(entry => (entry?.s || []).forEach(src => { const l = activitySourceLabel(src); if (l) sources.add(l); }));
      }
    }
    const maxMonth = Math.max(0, ...monthTotals);
    const bestMonthIdx = maxMonth > 0 ? monthTotals.indexOf(maxMonth) : -1;
    const calcStreak = list => {
      const uniq = [...new Set(list)].sort();
      let best = 0, cur = 0, prev = null;
      for (const d of uniq) {
        cur = prev && shiftIsoDate(prev, 1) === d ? cur + 1 : 1;
        if (cur > best) best = cur;
        prev = d;
      }
      return best;
    };
    const goalStreak = calcStreak(goalDays);
    const activeStreak = calcStreak(activeDays);
    const streakVal = goalStreak > 0 ? `${goalStreak} gün` : activeStreak > 0 ? `${activeStreak} gün` : "—";
    const streakSub = goalStreak > 0 ? "Hedef günü serisi" : activeStreak > 0 ? "Aktif gün serisi" : "Veri bekleniyor";
    const sportMap = new Map();
    for (const a of acts) {
      const k = label(a);
      const cur = sportMap.get(k) || { count: 0, sec: 0 };
      cur.count += 1;
      cur.sec += Number(a.duration_seconds) || 0;
      sportMap.set(k, cur);
      const sl = activitySourceLabel(a.source_app);
      if (sl) sources.add(sl);
    }
    const topSport = [...sportMap.entries()].sort((a, b) => b[1].count - a[1].count)[0] || null;
    const bars = monthTotals.map((val, i) => {
      const h = maxMonth > 0 ? Math.max(val > 0 ? 8 : 2, Math.round((val / maxMonth) * 100)) : 2;
      return `<div class="ufuk-yr-col${i === bestMonthIdx ? " is-best" : ""}" title="${MONTHS[i]}: ${val == null ? "Kayıt yok" : num(val, " adım")}"><i style="height:${h}%"></i><span>${MONTHS[i]}</span></div>`;
    }).join("");
    const srcHtml = sources.size ? `<div class="ufuk-yr-sources">${[...sources].map(s => `<span>${esc(s)}</span>`).join("")}</div>` : "";
    return `<section class="fm-card ufuk-yr-card" data-ufuk-prop="115">
      <div class="ufuk-ev-kicker">Yılın öne çıkanları · ${esc(yr)}</div>
      <h3>Yılın ritmi</h3>
      <div class="ufuk-yr-grid">
        <div class="ufuk-yr-stat"><span>En hareketli ay</span><strong>${bestMonthIdx >= 0 ? LONG[bestMonthIdx] : "—"}</strong><small>${bestMonthIdx >= 0 ? num(maxMonth, " adım") : "Veri yok"}</small></div>
        <div class="ufuk-yr-stat"><span>En uzun seri</span><strong>${esc(streakVal)}</strong><small>${esc(streakSub)}</small></div>
        <div class="ufuk-yr-stat"><span>En sık etkinlik</span><strong>${topSport ? esc(topSport[0]) : "—"}</strong><small>${topSport ? `${topSport[1].count} seans · ${spell(topSport[1].sec)}` : "Seans yok"}</small></div>
      </div>
      <div class="ufuk-yr-bars" aria-label="Aylık adım ritmi">${bars}</div>
      ${srcHtml}
    </section>`;
  }

  function report(annual) {
    restoreCoach();
    const mode = state.ceoMode || "daily";
    if (mode!=="daily" || !ai("daily_ai") || (coachView==="coach-question-input" && !ai("ai_coach"))) coachView="";
    const box = el("rep-summary");
    const details = el("rep-details");
    details.classList.toggle("fs-unavailable",mode==="yearly" ? !can("history_extended") : mode!=="daily" && !ai("ceo_reports"));
    details.classList.toggle("fs-no-chat",!ai("ai_coach"));
    details.classList.toggle("fs-no-daily",!ai("daily_ai"));
    details.classList.toggle("fs-no-reports",!ai("ceo_reports"));
    details.classList.toggle("fs-limited",!can("history_extended"));
    if (mode!=="daily" && !can("history_extended")) {
      box.innerHTML = card("Dönem karşılaştırması","Uzun geçmiş Plus ve Pro paketlerinde açılır.");
      return;
    }
    const end = annual?.end || today();
    const from = annual?.from || (mode==="monthly"?end.slice(0,7)+"-01":mode==="weekly"?getMondayOfWeekIso(end):end);
    const prior = shiftIsoDate(from,-1);
    const start = annual?.start || (mode==="monthly"?prior.slice(0,7)+"-01":mode==="weekly"?shiftIsoDate(from,-7):prior);
    const n = Math.round((Date.parse(end)-Date.parse(from))/86400000);
    const until = annual?.until || [prior,shiftIsoDate(start,n)].sort()[0];
    const period = (first,last) => (state.biometrics||[]).filter(r=>r.log_date>=first && r.log_date<=last);
    const cur = annual?.days || period(from,end), prev = annual?.previous || period(start,until);
    const acts = annual?.acts || state.activities.filter(a=>day(a)>=from && day(a)<=end);
    const moving = acts.filter(isDailyMovement).length;
    const training = acts.length ? more("Antrenman",acts.length+" seans"+(moving ? ` · ${moving} tanesi günlük hareket` : ""),spell(sum(acts,"duration_seconds")),sessions(acts,!!annual)) : "";
    document.querySelector("#rep-details .rep-details-sum small").textContent = {daily:"Hazırlık dökümü, kişisel aralıklar ve grafikler",weekly:"Haftalık rapor, hedefler ve plan",monthly:"Aylık rapor, takvim ve hedefler",yearly:"Ay ay döküm ve grafik"}[mode];
    if (mode==="daily") {
      box.innerHTML = morning()+(training ? `<section class="fm-card mp-rows">${training}</section>` : "")+coachRows()+finding()+ufukCoachEvidence();
      if (coachView) coachPane(coachView);
      return;
    }
    const previousDate = date => annual ? start.slice(0,4)+date.slice(4) : shiftIsoDate(start,(Date.parse(date)-Date.parse(from))/86400000);
    const list = Object.keys(measures).filter(k=>k!=="body_battery_max").map(key=>{
      const m = measures[key], b = new Map(prev.filter(r=>known(r[key])).map(r=>[r.log_date,r]));
      const all = cur.filter(r=>known(r[key]));
      // Yarım kalan bugünün adımı haftanın ve ayın ortalamasını düşürmesin.
      const a = key==="steps" && !annual && all.length>1 ? all.filter(r=>r.log_date!==today()) : all;
      const matched = a.map(r=>[r,b.get(previousDate(r.log_date))]).filter(pair=>pair[1]);
      const left = average(matched.map(pair=>pair[0]),key), right = average(matched.map(pair=>pair[1]),key);
      const c = compare(key,average(a,key),null,mode);
      return {m,key,a,matched,left,right,c:c && matched.length>=3 ? {...compare(key,left,right,mode)} : c};
    });
    const field = {steps:"steps",rhr:"rhr",sleep_seconds:"sleep",hrv_nightly_avg:"hrv"};
    const summary = say(list.map(x=>x.c),mode,n<3 && prev.length>0);  // satır notlarını da belirler, satırlardan önce kurulur
    const values = list.filter(x=>x.a.length).map(({m,key,a,matched,left,right,c})=>{
      const sourceNames = r => {
        const names = (r.field_sources || extra(r).field_sources)?.[field[key]]?.s;
        return Array.isArray(names) ? names.map(activitySourceLabel).filter(Boolean).join(" + ") : "";
      };
      const max = Math.max(1,...a.map(r=>r[key]));
      const graph = [...a].reverse().map(r=>row([fmtDateDmy(r.log_date),sourceNames(r)].filter(Boolean).join(" · "),m.fmt(r[key]))+`<progress aria-label="${m.name}" value="${Number(r[key])}" max="${max}"></progress>`).join("");
      const byDay = matched.map(([x,y])=>row(fmtDateDmy(x.log_date)+" / "+fmtDateDmy(y.log_date),m.fmt(x[key])+" / "+m.fmt(y[key]))).join("");
      return more(m.name,c.text,m.fmt(average(a,key)),
        (c.known ? row("Aynı günlerin ortalaması · "+matched.length+" ortak gün",m.fmt(left)+" / "+m.fmt(right)) : "")+
        fold("Gün gün · "+a.length+" gün",graph)+(byDay ? fold(eras[mode][1]+" gün gün",byDay) : ""),c);
    });
    const goal = getUserGoals().stepsBase, trained = new Set(acts.filter(a=>!isDailyMovement(a)).map(day)), byDate = new Map(cur.map(r=>[r.log_date,r]));
    const active = d => trained.has(d) || Number(byDate.get(d)?.steps)>=goal;
    const last = annual ? end : mode==="weekly" ? shiftIsoDate(from,6) : shiftIsoDate(shiftIsoDate(from,31).slice(0,7)+"-01",-1);
    const days = annual ? [] : Array.from({length:Math.round((Date.parse(last)-Date.parse(from))/86400000)+1},(_,i)=>shiftIsoDate(from,i));
    const count = days.filter(d=>d<=end && active(d)).length;
    const names7 = ["P","S","Ç","P","C","C","P"], lead = days.length ? (new Date(from+"T12:00:00Z").getUTCDay()+6)%7 : 0;
    const grid = days.length ? `<div class="rp-days${mode==="monthly" ? " is-month" : ""}" role="img" aria-label="${days.length} günün ${count} tanesi hareketli">${mode==="monthly" ? "<i></i>".repeat(lead) : ""}${days.map((d,i)=>
      `<span class="${[d>end ? "is-next" : active(d) ? "is-on" : "",d===today() ? "is-today" : ""].filter(Boolean).join(" ")}">${mode==="weekly" ? names7[i] : Number(d.slice(8))}</span>`).join("")}</div>${count ? '<p class="fs-note">Dolu günlerde adım hedefine ulaştın ya da antrenman yaptın.</p>' : ""}` : "";
    const heading = {weekly:"Bu hafta",monthly:"Bu ay",yearly:"Bu yıl"}[mode];
    box.innerHTML = `<section class="fm-card rp-top"><h3>${heading}</h3><small>${annual ? esc(fmtDateDmy(from)+" – "+fmtDateDmy(end)) : esc(span(from,end))}</small>`+
      (annual ? "" : count ? `<p class="fs-ready"><b>${count}</b><span>hareketli gün</span></p>` : '<p class="fs-ready"><span>Henüz hareketli gün yok</span></p>')+
      `<p class="rp-say">${esc(summary)}</p>${grid}</section>`+
      (annual ? ufukYearlyRhythm(annual) : "")+
      (mode==="weekly" ? lines("Bugün",[step()].filter(Boolean)) : "")+
      lines("Günlük ortalaman",[...values,training].filter(Boolean))+
      (annual ? `<p class="fs-foot">${cur.length} / ${n+1} günün kaydı var.${prev.length ? ` Geçen yıldan ${prev.length} gün.` : ""}</p>` : "");
  }


  function entry(preset) {
    const plans = can("muscle_analytics") ? getStrengthPlan() : [];
    modal.innerHTML = `<h2>Saatsiz antrenman</h2><form>
      <label>Branş<select name="sport">${option("walking","Yürüyüş") + option("running","Koşu") + option("cycling","Bisiklet") + option("strength_training","Kuvvet",!!preset)}</select></label>
      <label>Tarih<input type="date" name="date" required min="2000-01-01" max="${today()}" value="${today()}"></label>
      <label>Başlangıç · TSİ<input type="time" name="start" required></label>
      <label>Süre · dk<input type="number" name="minutes" required min="1" max="720"></label>
      <div class="fs-picks"><button type="button" class="fs-btn" data-min="-5">−5 dk</button><button type="button" class="fs-btn" data-min="5">+5 dk</button></div>
      <label>Mesafe · km (isteğe bağlı)<input type="number" name="km" min="0.001" step="0.001" max="500"></label>
      <label>Plan<select name="plan">${option("","Plansız")+plans.map(p=>option(p.id,p.title,p.id===preset)).join("")}</select></label>
      <label>Toplam set (isteğe bağlı)<input name="sets" type="number" min="1" max="100"></label>
      <label>Ortalama nabız · bpm (isteğe bağlı)<input name="hr" type="number" min="30" max="230"></label>
      <p aria-live="polite"></p><div role="alert"></div>
      <button class="fs-btn" type="submit">Kaydet</button>${btn("close","Vazgeç")}</form>`;
    const form = modal.querySelector("form"), f = form.elements;
    const message = form.querySelector("[role=alert]");
    const submit = form.querySelector("[type=submit]");
    const optional = field => field.disabled || !field.value ? null : field.valueAsNumber;
    let separate = false, pending = false;
    function preview() {
      separate = false;
      submit.textContent = "Kaydet";
      message.replaceChildren();
      [...sports.children].forEach((b,i)=>b.setAttribute("aria-pressed",i===f.sport.selectedIndex));
      const strength = f.sport.value==="strength_training";
      for (const field of [f.km,f.plan,f.sets]) {
        field.parentElement.hidden = field.disabled = field===f.km ? strength : !strength || (field===f.plan && !plans.length);
      }
      const start = Date.parse(f.date.value+"T"+f.start.value+":00+03:00");
      const end = start+f.minutes.valueAsNumber*60000;
      const rate = pace({activity_type:f.sport.value,distance_meters:optional(f.km)*1000,duration_seconds:f.minutes.value*60});
      f.minutes.setCustomValidity(end>Date.now() ? "Bitiş gelecekte olamaz." : "");
      form.querySelector("p").textContent = Number.isFinite(end) ? "Bitiş "+fmtIstanbulDateTime(end)+(rate?" · "+rate:"")+(end>Date.now()?" · Bitiş gelecekte olamaz.":""):"";
    }
    const sports = document.createElement("div");
    sports.className = "fs-picks";
    f.sport.parentElement.after(sports);
    for (const item of f.sport.options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "fs-btn";
      b.textContent = item.text;
      b.addEventListener("click",()=>{ f.sport.value=item.value; preview(); });
      sports.append(b);
    }
    f.sport.parentElement.hidden = true;
    form.querySelectorAll("[data-min]").forEach(b=>b.addEventListener("click",()=>{
      f.minutes.value = Math.min(720,Math.max(1,(f.minutes.valueAsNumber || 0)+Number(b.dataset.min)));
      preview();
    }));
    form.addEventListener("input",preview);
    preview();
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if (pending) return;
      const plan = !f.plan.disabled && plans.find(p=>p.id===f.plan.value);
      const payload = {action:"logFreshWorkout",activity_type:f.sport.value,duration_min:f.minutes.valueAsNumber,
        start_time_local:f.date.value+"T"+f.start.value+":00+03:00",avg_hr:optional(f.hr),distance_km:optional(f.km),
        total_sets:optional(f.sets),plan_name:plan?.title,plan_muscles:plan?.muscles,separate};
      pending = form.inert = true;
      const result = await save(payload,message);
      pending = form.inert = false;
      if (result?.conflict && form.isConnected) {
        separate = true;
        message.innerHTML = "Çakışan kayıt var."+result.overlaps.map(a=>row(stamp(a),duration(a.duration_seconds))).join("")+
          btn("close","Mevcut kaydı koru");
        submit.textContent = "Ayrı seans olarak kaydet";
      }
    });
    modal.showModal();
  }

  async function save(payload,message) {
    const session = state.auth;
    const result = await apiCall(payload).then(r=>r.json()).catch(()=>null);
    if (session!==state.auth || !VitalArcFresh.active()) return;
    if (!result?.ok) {
      message.textContent = result?.error || "İşlem tamamlanamadı. Kayıtlarını kontrol et.";
      return result;
    }
    const a = result.activity;
    state.activities = state.activities.filter(x=>Number(x.activity_id)!==Number(a?.activity_id??payload.activity_id));
    if (a) {
      state.activities.push({...a,time_series:null});
      state.activities.sort((x,y)=>Date.parse(y.start_time_local)-Date.parse(x.start_time_local));
    }
    if (message.isConnected) modal.innerHTML = card(a?"Seans kaydedildi":"Kayıt geri alındı",
      (a?esc(stamp(a))+row("Süre",duration(a.duration_seconds))+btn("undo","Geri al · 15 dk",a.activity_id):"")+
      btn("close","Kapat")+'<p role="alert"></p>');
    renderWorkouts();
    renderReportSummary();
    renderDashboard();
  }

  document.addEventListener("input",e=>{
    if (e.target.id==="wd-scrub") scrub(Number(e.target.value));
  });

  // Grafikte gezinme. Parmak dikey giderse sayfa kayar ve seçim değişmez, kayan sayfayı durduran dokunuş da seçmez.
  // Klavye ve ekran okuyucu #wd-scrub'ı kullanır.
  let press = null, scrolled = 0;
  document.addEventListener("scroll",()=>{ scrolled = performance.now(); },{passive:true});
  function pick(e) {
    const area = el("wd-area");
    if (!area) return;
    const share = VitalArcUfuk.localPoint(area,e).x/area.offsetWidth;
    scrub(Math.round(Math.min(1,Math.max(0,share))*(chart.values.length-1)));
  }
  document.addEventListener("pointerdown",e=>{
    const plot = e.isPrimary && !e.button && performance.now()-scrolled>100 && e.target.closest?.(".wd-plot");
    press = plot ? {id:e.pointerId,x:e.clientX,y:e.clientY,at:view.at,on:e.pointerType==="mouse" || Boolean(plot.closest("dialog"))} : null;
    if (!press?.on) return;
    plot.setPointerCapture(e.pointerId);
    pick(e);
  });
  document.addEventListener("pointermove",e=>{
    if (press?.id!==e.pointerId) return;
    press.on = press.on || Math.abs(e.clientX-press.x)>Math.abs(e.clientY-press.y);
    if (press.on) pick(e);
  });
  document.addEventListener("pointerup",e=>{
    if (press?.id!==e.pointerId) return;
    press = null;
    pick(e);
  });
  document.addEventListener("pointercancel",e=>{
    if (press?.id!==e.pointerId) return;
    if (press.on && el("wd-area")) scrub(press.at);
    press = null;
  });

  document.addEventListener("click",async e=>{
    const b = e.target.closest("[data-fs]");
    if (!b || !VitalArcFresh.active()) return;
    const {fs,val} = b.dataset;
    if (fs==="close") modal.close();
    if (fs==="sport") {
      filter = val;
      selectedDay = "";
      list(state.workoutSubTab);
    }
    if (fs==="all") {
      part = isDailyMovement(state.activities.find(x=>Number(x.activity_id)===Number(state.selectedActivityId))) ? "moves" : "workouts";
      filter = part==="moves" ? "" : val;
      state.workoutSubTab = "history";
      state._wkListY = 0;
      window.closeWorkoutDetail();
    }
    if (fs==="preset") entry(val);
    if (fs==="undo") {
      b.disabled = true;
      await save({action:"undoFreshWorkout",activity_id:Number(val)},modal.querySelector("[role=alert]"));
      b.disabled = false;
    }
    if (fs==="session") {
      if (b.closest("#rep-summary")) {
        if (state.ceoMode==="yearly" && !state.activities.some(a=>String(a.activity_id)===val)) {
          const uid = state.auth.userId;
          if (!uid || !can("history_extended")) return;
          const {data,error} = await sb.from("activities").select(ACTIVITY_LIST_COLS)
            .eq("user_id",uid).eq("activity_id",val).maybeSingle();
          if (state.auth.userId!==uid || !can("history_extended") || !b.isConnected || !b.closest(".active") || state.ceoMode!=="yearly") return;
          if (error || !data || data.user_id!==uid) return showToast("Seans yüklenemedi.");
          if (!state.activities.some(a=>String(a.activity_id)===val)) state.activities.push(data);
        }
        window.openProfileTab("workouts");
      }
      window.openWorkoutFromHub(val);
    }
    if (fs==="day") selectedDay = val===selectedDay ? "" : val;
    if (Object.hasOwn(pages,fs)) return openPage(fs);
    if (fs==="back") back();
    if (fs==="part") part = val;
    if (fs==="fold" && !opened.delete(val)) opened.add(val);
    if (fs==="history" || fs==="moves") {
      filter = "";
      part = fs==="moves" ? "moves" : "workouts";
      window.switchWorkoutSubTab("history");
      window.scrollTo(0,0);
    }
    if (fs==="measure") openMeasureDetail(val,"","Raporlar");
    if (fs==="vo2") openMeasureDetail("vo2","","Antrenman");
    if (fs==="record") recordFilter = val;
    if (["day","record","part","fold"].includes(fs)) list(state.workoutSubTab);
    if (fs==="alerts") window.acknowledgeRedFlags();  // Fresh: ikaz çekmecesini açar (kapatmaz)
    if (fs==="goal-settings") {
      window.openSettingsTarget("pk-row-steps","center");
    }
    if (fs==="coach" && ai(val==="coach-question-input"?"ai_coach":"daily_ai")) {
      coachPane(val);
      if (val==="ai-daily-insight-card" && !el(val).classList.contains("is-open")) window.toggleAiInsightAccordion();
      el("fs-coach-panel").scrollIntoView({block:"start"});
      if (val==="coach-question-input") el(val).focus();
    }
    const a = state.activities.find(x=>Number(x.activity_id)===Number(state.selectedActivityId));
    if (fs==="kind" && a && !kindBusy) {
      kindBusy = true;
      try { await setKind(a,val); } finally { kindBusy = false; }
    }
    if (fs==="metric" && a) {
      // Ölçümlerin örnek sayısı farklı olabilir. Seçili an, seansın aynı noktasında kalır.
      const next = series(a).find(s=>s.key===val);
      if (known(view.at) && chart && next) view.at = Math.round(view.at/(chart.values.length-1)*(next.values.length-1));
      view.metric = val;
      live(a);
    }
    if (fs==="unpick") scrub();
    if (fs==="chart-size" && a) el("wd-full") ? el("wd-full").close() : openChart();
    if (fs==="map-size" && state.map) {
      view.wide = !view.wide;
      sizeMap();
    }
    if (fs==="laps" && a) {
      view.laps = true;
      splits(a);
    }
    if ((fs==="water" || fs==="unwater") && !waterBusy && a && Number(val)===Number(a.activity_id) && day(a)===today()) {
      waterBusy = true;
      try {
        if (fs==="water") await addHydrationMl(250,Number(val));
        else if (state.hydrationLastAdd?.activityId===Number(val)) await undoLastHydration();
      } finally { waterBusy = false; }
    }
  });

  return {finding,list,detail,water,splits,report,entry,reset,recovery,pages,back};
})();
