// Ufuk yalnızca doğrulanmış tema seçimiyle çalışır. Yeni hava isteği yapmaz.
window.VitalArcUfuk = (() => {
  const header = document.getElementById("telemetry-ribbon");
  const horizon = document.getElementById("ufuk-horizon");
  const scene = document.getElementById("ufuk-scene");
  const week = document.getElementById("fresh-week");
  const statusSlot = document.getElementById("ufuk-status-slot");
  const scenePicker = document.getElementById("ufuk-scene-picker");
  const sceneNote = document.getElementById("ufuk-scene-preset-note");
  const simpleInput = document.getElementById("ufuk-simple-home");
  const smartNotifEl = document.getElementById("ufuk-smart-notif");
  const PRESET_KEY = "va_ufuk_scene_preset";
  const SIMPLE_KEY = "va_ufuk_simple_home";
  const SMART_NOTIF_KEY = "va_ufuk_smart_notif";
  const SMART_NOTIF_DEFAULT = { bundle: true, importantOnly: false, duringWorkout: true, quiet: true, start: "22:30", end: "07:30" };
  const PRESETS = {
    auto: { label: "Otomatik", note: "Saate ve havaya göre otomatik" },
    lake: { label: "Göl", note: "Sakin gündüz gölü", land: "lake", phase: "day", weather: "clear" },
    dark_lake: { label: "Koyu göl", note: "Gece gölü ve yıldızlar", land: "lake", phase: "night", weather: "clear" },
    dawn: { label: "Şafak", note: "Sabah ışığında kıyı", land: "coast", phase: "morning", weather: "clear" },
    rain: { label: "Yağmur", note: "Akşam ormanında yağmur", land: "forest", phase: "evening", weather: "rain" }
  };
  let timer, lastKey, recordDay, score, lastRows;
  const edit = document.getElementById("ufuk-edit");
  const water = document.getElementById("ufuk-water");
  const add = document.getElementById("ufuk-water-add");
  edit.addEventListener("click", () => VitalArcHomeLayout.openEdit("metrics"));
  document.getElementById("ufuk-water-log").addEventListener("click", () => {
    openQuickAddSheet();
    quickAdd("water");
  });
  add.addEventListener("click", async () => {
    add.disabled = true;
    try { await VitalArcHydration.add(250); }
    finally { add.disabled = false; }
  });
  document.getElementById("ufuk-effects").addEventListener("change", event => {
    if (event.target.checked === GarminThemeEngine.isCalmMode()) toggleCalmThemeMode();
    update();
  });
  scenePicker?.addEventListener("click", event => {
    const btn = event.target.closest("[data-ufuk-preset]");
    if (btn) setPreset(btn.dataset.ufukPreset);
  });
  statusSlot?.addEventListener("click", event => {
    if (event.target.closest("[data-ufuk-open-conn]")) openMeSettings("connections");
    else if (event.target.closest("[data-ufuk-open-edit]")) VitalArcHomeLayout.openEdit("metrics");
    else if (event.target.closest("[data-ufuk-simple-off]")) setSimpleHome(false);
  });
  simpleInput?.addEventListener("change", () => setSimpleHome(simpleInput.checked));
  smartNotifEl?.addEventListener("change", () => {
    setSmartNotif({
      bundle: Boolean(document.getElementById("ufuk-sn-bundle")?.checked),
      importantOnly: Boolean(document.getElementById("ufuk-sn-important")?.checked),
      duringWorkout: Boolean(document.getElementById("ufuk-sn-workout")?.checked),
      quiet: Boolean(document.getElementById("ufuk-sn-quiet")?.checked),
      start: document.getElementById("ufuk-sn-start")?.value || SMART_NOTIF_DEFAULT.start,
      end: document.getElementById("ufuk-sn-end")?.value || SMART_NOTIF_DEFAULT.end
    });
  });

  function isSimpleHome() {
    try { return localStorage.getItem(SIMPLE_KEY) === "1"; } catch { return false; }
  }

  function syncSimpleUi() {
    const on = !horizon.hidden && isSimpleHome();
    document.documentElement.toggleAttribute("data-ufuk-simple", on);
    if (on) document.documentElement.setAttribute("data-ufuk-simple", "1");
    if (simpleInput) simpleInput.checked = isSimpleHome();
  }

  function setSimpleHome(on) {
    try { localStorage.setItem(SIMPLE_KEY, on ? "1" : "0"); } catch {}
    syncSimpleUi();
    renderStatusCards();
  }

  function getSmartNotif() {
    try {
      const raw = JSON.parse(localStorage.getItem(SMART_NOTIF_KEY) || "null");
      if (!raw || typeof raw !== "object") return { ...SMART_NOTIF_DEFAULT };
      return {
        bundle: typeof raw.bundle === "boolean" ? raw.bundle : SMART_NOTIF_DEFAULT.bundle,
        importantOnly: typeof raw.importantOnly === "boolean" ? raw.importantOnly : SMART_NOTIF_DEFAULT.importantOnly,
        duringWorkout: typeof raw.duringWorkout === "boolean" ? raw.duringWorkout : SMART_NOTIF_DEFAULT.duringWorkout,
        quiet: typeof raw.quiet === "boolean" ? raw.quiet : SMART_NOTIF_DEFAULT.quiet,
        start: /^\d{2}:\d{2}$/.test(String(raw.start || "")) ? raw.start : SMART_NOTIF_DEFAULT.start,
        end: /^\d{2}:\d{2}$/.test(String(raw.end || "")) ? raw.end : SMART_NOTIF_DEFAULT.end
      };
    } catch {
      return { ...SMART_NOTIF_DEFAULT };
    }
  }

  function syncSmartNotifUi() {
    if (!smartNotifEl) return;
    const cfg = getSmartNotif();
    const bind = (id, prop, val) => { const el = document.getElementById(id); if (el) el[prop] = val; };
    bind("ufuk-sn-bundle", "checked", cfg.bundle);
    bind("ufuk-sn-important", "checked", cfg.importantOnly);
    bind("ufuk-sn-workout", "checked", cfg.duringWorkout);
    bind("ufuk-sn-quiet", "checked", cfg.quiet);
    bind("ufuk-sn-start", "value", cfg.start);
    bind("ufuk-sn-end", "value", cfg.end);
    const badge = document.getElementById("ufuk-sn-quiet-badge");
    if (badge) badge.textContent = cfg.quiet ? `${cfg.start} – ${cfg.end}` : "Kapalı";
    const times = document.getElementById("ufuk-sn-times");
    if (times) times.hidden = !cfg.quiet;
  }

  function setSmartNotif(patch) {
    const next = { ...getSmartNotif(), ...(patch || {}) };
    try { localStorage.setItem(SMART_NOTIF_KEY, JSON.stringify(next)); } catch {}
    syncSmartNotifUi();
  }

  function getPreset() {
    try {
      const saved = localStorage.getItem(PRESET_KEY);
      return saved && Object.prototype.hasOwnProperty.call(PRESETS, saved) ? saved : "auto";
    } catch {
      return "auto";
    }
  }

  function syncPresetUi() {
    if (!scenePicker) return;
    const current = getPreset();
    scenePicker.querySelectorAll("[data-ufuk-preset]").forEach(btn => {
      const active = btn.dataset.ufukPreset === current;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    if (sceneNote) sceneNote.textContent = PRESETS[current].note;
  }

  function setPreset(id) {
    const next = Object.prototype.hasOwnProperty.call(PRESETS, id) ? id : "auto";
    try { localStorage.setItem(PRESET_KEY, next); } catch {}
    syncPresetUi();
    lastKey = null;
    update();
  }

  function brandLabel(raw) {
    const v = String(raw || "").trim().toLowerCase();
    if (v === "garmin") return "Garmin";
    if (v === "samsung") return "Samsung";
    if (v === "fitbit") return "Fitbit";
    if (v === "apple") return "Apple";
    return "";
  }

  function formatSyncClock(latest) {
    const syncEl = document.getElementById("pill-sync-time");
    if (syncEl && !syncEl.classList.contains("hidden")) {
      const txt = syncEl.textContent.trim();
      if (txt) return txt;
    }
    const iso = latest?.updated_at || state.settings?.last_sync_at;
    if (iso) {
      const dt = new Date(iso);
      if (Number.isFinite(dt.getTime())) {
        try {
          const parts = new Intl.DateTimeFormat("tr-TR", {
            timeZone: "Europe/Istanbul",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
          }).format(dt);
          return parts.replace(":", ".");
        } catch {}
      }
    }
    return "Kayıtlı veri";
  }

  function renderStatusCards(opts = {}) {
    if (!statusSlot) return;
    if (horizon.hidden) {
      statusSlot.hidden = true;
      statusSlot.replaceChildren();
      return;
    }
    const rows = Array.isArray(opts.rows) ? opts.rows : (Array.isArray(lastRows) ? lastRows : (state.biometrics || []));
    const offline = typeof opts.offline === "boolean" ? opts.offline : (typeof navigator !== "undefined" && navigator.onLine === false);
    const cards = [];
    if (offline) {
      const todayIso = getIstanbulTodayIso();
      const rec = rows.find(r => r.log_date === todayIso) || rows[0] || null;
      const sleepText = Number.isFinite(rec?.sleep_seconds) && rec.sleep_seconds > 0
        ? fmtSleepHoursCompact(rec.sleep_seconds).replace("s ", " sa ").replace("dk", " dk")
        : "—";
      const stepsText = Number.isFinite(rec?.steps) && rec.steps >= 0
        ? Math.round(rec.steps).toLocaleString("tr-TR")
        : "—";
      const clock = formatSyncClock(rec);
      cards.push(`<section class="ufuk-status-card ufuk-offline-card" data-ufuk-prop="111" aria-label="Çevrimdışı son veriler">
        <div class="ufuk-status-head">
          <div>
            <div class="ufuk-status-eyebrow">Bugün · Son eşitleme ${escapeHtml(clock)}</div>
            <h3 class="ufuk-status-title">Son verilerin burada</h3>
          </div>
          <span class="ufuk-status-pill">Çevrimdışı</span>
        </div>
        <div class="ufuk-off-grid">
          <div class="ufuk-off-tile"><span>Uyku</span><strong>${escapeHtml(sleepText)}</strong></div>
          <div class="ufuk-off-tile"><span>Adım</span><strong>${escapeHtml(stepsText)}</strong></div>
        </div>
        <p class="ufuk-status-sub">İnternet bağlantısı gelince yeni ölçümler otomatik eşitlenir.</p>
      </section>`);
    } else if (rows.length === 0) {
      const brand = brandLabel(state.settings?.watch_brand);
      const connDone = Boolean(brand || state.settings?.garmin_connected || state.settings?.health_connect_enabled);
      const connState = brand ? brand + " bağlı" : (connDone ? "Bağlı" : "Saat seçilmedi");
      const permDone = brand === "Garmin" ? Boolean(state.settings?.garmin_connected) : Boolean(state.settings?.health_connect_enabled);
      const permState = permDone ? "Hazır" : "Kontrol et";
      cards.push(`<section class="ufuk-status-card ufuk-sync-card" data-ufuk-prop="110" aria-label="İlk eşitleme durumu">
        <div class="ufuk-status-head">
          <div>
            <div class="ufuk-status-eyebrow">Bağlantı durumu</div>
            <h3 class="ufuk-status-title">Saatinden veri bekliyoruz</h3>
          </div>
        </div>
        <p class="ufuk-status-sub">İlk eşitleme tamamlandığında uyku, nabız ve günlük hazırlık burada görünecek.</p>
        <ul class="ufuk-sync-steps">
          <li class="${connDone ? "is-done" : "is-wait"}"><span>Saat bağlantısı</span><strong>${escapeHtml(connState)}</strong></li>
          <li class="${permDone ? "is-done" : "is-wait"}"><span>İzinler</span><strong>${escapeHtml(permState)}</strong></li>
          <li class="is-wait"><span>İlk aktarım</span><strong>Bekleniyor</strong></li>
        </ul>
        <button type="button" class="ufuk-status-btn" data-ufuk-open-conn>Bağlantıyı kontrol et</button>
      </section>`);
    } else if (isSimpleHome()) {
      const todayIso = getIstanbulTodayIso();
      const rec = rows.find(r => r.log_date === todayIso) || rows[0] || null;
      const goal = Math.max(1000, Number(state.settings?.daily_step_goal) || 8000);
      const hasSteps = Number.isFinite(rec?.steps) && rec.steps >= 0;
      const goalHeadline = hasSteps
        ? (rec.steps >= goal
          ? "Günlük adım hedefine ulaştın"
          : `${Math.round(goal - rec.steps).toLocaleString("tr-TR")} adım kaldı`)
        : "Bugün sakin temponu koru";
      const goalSub = hasSteps
        ? `${Math.round(rec.steps).toLocaleString("tr-TR")} / ${goal.toLocaleString("tr-TR")} adım`
        : `Günlük hedef ${goal.toLocaleString("tr-TR")} adım`;
      const sleepText = Number.isFinite(rec?.sleep_seconds) && rec.sleep_seconds > 0
        ? fmtSleepHoursCompact(rec.sleep_seconds).replace("s ", " sa ").replace("dk", " dk")
        : "—";
      const stepsText = hasSteps ? Math.round(rec.steps).toLocaleString("tr-TR") : "—";
      const rhrText = Number.isFinite(rec?.rhr) && rec.rhr > 0 ? `${Math.round(rec.rhr)} bpm` : "—";
      cards.push(`<section class="ufuk-status-card ufuk-simple-card" data-ufuk-prop="109" aria-label="Sade başlangıç">
        <div class="ufuk-status-head">
          <div>
            <div class="ufuk-status-eyebrow">Sade başlangıç</div>
            <h3 class="ufuk-status-title">Bugün tek hedef</h3>
          </div>
          <button type="button" class="ufuk-link-btn" data-ufuk-open-edit>Düzenle</button>
        </div>
        <div class="ufuk-simple-goal">
          <strong>${escapeHtml(goalHeadline)}</strong>
          <span>${escapeHtml(goalSub)}</span>
        </div>
        <div class="ufuk-simple-label">Önceliklerin</div>
        <div class="ufuk-simple-priorities">
          <div class="ufuk-off-tile"><span>Uyku</span><strong>${escapeHtml(sleepText)}</strong></div>
          <div class="ufuk-off-tile"><span>Adım</span><strong>${escapeHtml(stepsText)}</strong></div>
          <div class="ufuk-off-tile"><span>Nabız</span><strong>${escapeHtml(rhrText)}</strong></div>
        </div>
        <button type="button" class="ufuk-status-btn ufuk-status-btn-ghost" data-ufuk-simple-off>Tüm kartları göster</button>
      </section>`);
    }
    statusSlot.innerHTML = cards.join("");
    statusSlot.hidden = cards.length === 0;
  }
  document.getElementById("ufuk-notifications").addEventListener("click", event => {
    // Belgedeki dışarı tıklama işleyicisi çekmeceyi aynı anda kapatmasın.
    event.stopPropagation();
    toggleNotifDrawer();
  });
  document.querySelectorAll("[data-ufuk-target]").forEach(button => {
    button.addEventListener("click", () => {
      const section = document.getElementById(button.dataset.ufukTarget);
      document.getElementById("alerts-drawer").classList.add("hidden");
      openMeSettings("general");
      if (section.tagName === "DETAILS") section.open = true;
      section.scrollIntoView({ block: "start", behavior: "instant" });
    });
  });

  function hydration() {
    edit.hidden = horizon.hidden || !VitalArcHomeLayout.enabled();
    const ready = !horizon.hidden && state.waterLoaded && state.hydrationDay === getIstanbulTodayIso();
    water.hidden = !ready;
    water.querySelector("span").textContent = ready ? state.hydrationTodayMl + " ml" : "";
  }
  const observer = new IntersectionObserver(([entry]) => {
    scene.classList.toggle("in-view", entry.isIntersecting);
  });

  function activate(on) {
    horizon.hidden = !on;
    hydration();
    clearInterval(timer);
    observer.disconnect();
    lastKey = recordDay = score = lastRows = null;
    scene.replaceChildren();
    if (!on) {
      if (week.parentElement === horizon) document.getElementById("home-readiness-hero").prepend(week);
      delete header.dataset.phase;
      document.documentElement.removeAttribute("data-ufuk-simple");
      if (statusSlot) {
        statusSlot.hidden = true;
        statusSlot.replaceChildren();
      }
      return;
    }
    horizon.append(week);
    observer.observe(horizon);
    syncPresetUi();
    syncSimpleUi();
    syncSmartNotifUi();
    timer = setInterval(update, 60000);
    update();
    renderStatusCards();
  }

  // Sabit dağılım sayesinde her çizimde ağaçlar ve yağış aynı noktadan başlar.
  function artwork(land, weather, phase) {
    let seed = 5;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const repeat = (count, fn) => Array.from({length:count}, fn).join("");
    const night = phase === "night";
    const coast = land === "coast";
    const sunX = coast ? 228 : 289;
    const sunY = phase === "day" ? 31 : 48;
    const trees = (base, size, color) => `<g fill="var(--${color})">${repeat(80, (_,i) => {
      const x = i*6-22, edge = Math.abs(x-206)/206;
      const y = Math.round(base - 38*edge*edge);
      const h = Math.round(size*(0.4+rand())*(0.45+edge));
      return `<path d="M${x} ${y-h}l-6 ${h}h12z"/>`;
    })}<path d="M-25 ${base-50}Q206 ${base+44} 437 ${base-50}V150H-25Z"/></g>`;
    const light = night ? '<path class="beam" fill="#ffefb2" d="M345 35L175 16V58L345 39Z"/>' : "";
    const lighthouse = `<path fill="var(--near)" d="M412 60L354 69 310 82 277 91 342 98 210 122H412Z M337 78L342 40H354L359 78Z M338 40H358V43H338Z M339 33L348 26 357 33Z M112 81h25l-6 4h-15Z M123 59v20h-11Z"/>
      <path fill="#ffe5ae" d="M343 33h10v7h-10Z M343 45h3l-2 24h-5Z"/>${light}`;
    const clouds = weather === "clear" || weather === "unknown" ? "" : `<g class="clouds" fill="var(--hill)" opacity=".38">
      <path d="M-45 35Q15 0 66 28Q120 13 185 44H-45Z M182 49Q248 19 300 36Q377 7 467 34V51Z"/></g>`;
    const rain = weather === "rain", snow = weather === "snow";
    const drops = !rain && !snow ? "" : repeat(2, (_,i) => `<g class="${weather} layer-${i}">${repeat(48, () => {
      const x = Math.round(rand()*440), y = Math.round(rand()*165)-35;
      return rain ? `<path d="M${x} ${y}l-3 9" stroke="#d9f2ff"/>` : `<circle fill="white" cx="${x}" cy="${y}" r="${rand()>0.5?1:2}"/>`;
    })}</g>`);
    const stars = night && weather === "clear" ? repeat(30, () =>
      `<circle cx="${Math.round(rand()*412)}" cy="${Math.round(rand()*55)}" r=".8" fill="white"/>`) : "";
    const birds = !night && weather === "clear" ? '<path class="birds" d="M99 27q5-2 9 3 3-5 9-5m11-8q4 0 6 3 2-4 7-4m-64 4q4 0 6 3 2-4 7-4" stroke="var(--front)" fill="none"/>' : "";
    return `<svg viewBox="0 0 412 126" preserveAspectRatio="none" focusable="false">
      ${stars}${weather==="clear" ? `<circle cx="${sunX}" cy="${sunY}" r="17" fill="#fff4d5"/>` : ""}
      ${clouds}${birds}
      <path fill="var(--hill)" d="M0 30L42 45 87 34 139 59 188 40 252 65 297 58 354 36 412 17V128H0Z"/>
      <path fill="var(--mid)" d="M0 39L61 58 108 60 175 77 226 69 295 78 412 35V128H0Z"/>
      <path fill="var(--lake)" d="M0 76H412V130H0Z"/>
      <path class="reflection" stroke="#ffefc5" stroke-width="1.6" transform="translate(${sunX} 0)" d="M-16 79h32m-37 5h25m-15 5h31m-38 6h17m-4 5h14"/>
      <path fill="var(--front)" d="M0 50Q72 78 198 88L112 94 163 104 0 127Z"/>
      ${coast ? lighthouse : land==="forest" ? trees(87,30,"front")+trees(116,41,"near") : trees(118,19,"near")}
      ${drops}</svg>`;
  }

  function update() {
    if (horizon.hidden) return;
    scene.classList.toggle("still", document.hidden || GarminThemeEngine.isCalmMode());
    if (document.hidden) return;
    const date = getIstanbulTodayIso();
    hydration();
    if (recordDay && recordDay !== date) {
      recordDay = null;
      renderTopbar();
      VitalArcFresh.week(state.biometrics);
      return;
    }
    const hour = getIstanbulHour();
    const preset = getPreset();
    const fixed = preset !== "auto" ? PRESETS[preset] : null;
    const phase = fixed ? fixed.phase : (hour < 6 || hour >= 20 ? "night" : hour < 10 ? "morning" : hour < 17 ? "day" : "evening");
    const code = Number(GarminThemeEngine.getLiveWeather()?.weather_code ?? NaN);
    const weather = fixed ? fixed.weather : (!Number.isFinite(code) ? "unknown" : (code>=71 && code<=77 || code===85 || code===86) ? "snow" :
      code>=51 ? "rain" : code>=2 ? "cloudy" : "clear");
    const land = fixed ? fixed.land : ["lake","coast","forest"][Math.floor(Date.parse(date)/86400000)%3];
    header.dataset.phase = phase;
    scene.dataset.energy = score == null ? "neutral" : score>=80 ? "high" : score>=60 ? "balanced" : "low";
    scene.dataset.weather = weather;
    const key = [preset,phase,land,weather].join("-");
    if (key === lastKey) return;
    lastKey = key;
    scene.dataset.land = land;
    scene.innerHTML = artwork(land,weather,phase);
  }

  function render(today, rows) {
    recordDay = getIstanbulTodayIso();
    lastRows = Array.isArray(rows) ? rows : [];
    score = Number.isFinite(today?.readiness_score) ? Math.round(today.readiness_score) : null;
    update();
    renderStatusCards({ rows: lastRows });
    if (score == null) return;
    const status = readinessLabel(score);
    const prior = Array.from({length:7}, (_,i) => rows.find(r => r.log_date===shiftIsoDate(recordDay,-1-i)));
    const notes = [];
    for (const [key,scale,unit,more,less] of [["sleep_seconds",60,"dk","uzun","kısa"],["rhr",1,"atım/dk","yüksek","düşük"]]) {
      if (!Number.isFinite(today[key]) || today[key]<=0 || !prior.every(r => Number.isFinite(r?.[key]) && r[key]>0)) continue;
      const diff = Math.round((today[key]-prior.reduce((sum,r)=>sum+r[key],0)/7)/scale);
      const subject = key==="rhr" ? "dinlenik nabzın" : "uyku süren";
      notes.push(subject+" "+(diff ? Math.abs(diff)+" "+unit+" daha "+(diff>0?more:less) : "aynı"));
    }
    const caption = notes.length ? "Önceki 7 güne göre " + notes.join(", ")+"." : "Günlük hazırlık puanını ve son 7 günü incele.";
    week.innerHTML = `<span class="ufuk-ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="${Math.min(100,Math.max(0,score))} 100"/></svg>
      <strong>${score}</strong>Hazırlık</span><span class="ufuk-summary"><strong>${escapeHtml(status)} ›</strong>${escapeHtml(caption)}</span>`;
    week.setAttribute("aria-label", "Hazırlık "+score+". "+status+". "+caption+" Ayrıntıları aç");
  }

  document.addEventListener("visibilitychange", update);
  window.addEventListener("online", () => renderStatusCards());
  window.addEventListener("offline", () => renderStatusCards());
  return { activate, update, render, hydration, getPreset, setPreset, renderStatusCards, isSimpleHome, setSimpleHome, getSmartNotif, setSmartNotif };
})();
