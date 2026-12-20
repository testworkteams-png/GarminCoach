// Ufuk yalnızca doğrulanmış tema seçimiyle çalışır. Yeni hava isteği yapmaz.
window.VitalArcUfuk = (() => {
  const header = document.getElementById("telemetry-ribbon");
  const horizon = document.getElementById("ufuk-horizon");
  const scene = document.getElementById("ufuk-scene");
  const week = document.getElementById("fresh-week");
  const statusSlot = document.getElementById("ufuk-status-slot");
  const coachCard = document.getElementById("ufuk-coach-card");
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
  week?.addEventListener("click", event => {
    if (horizon.hidden) return;
    const kind = event.target.closest?.("[data-ufuk-ring]")?.dataset?.ufukRing;
    if (kind === "sleep" || kind === "bb") {
      event.preventDefault();
      event.stopImmediatePropagation();
      window.VitalArcHealthDetail?.open?.(kind);
    }
  }, true);
  coachCard?.addEventListener("click", event => {
    if (event.target.closest("[data-ufuk-open-coach]")) {
      openDailyReportView();
      setTimeout(() => {
        const btn = document.querySelector('#rep-summary [data-fs="coach"][data-val="coach-question-input"]')
          || document.querySelector('#rep-summary button[data-fs="coach"]');
        if (btn) btn.click();
        document.getElementById("fs-coach-panel")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 60);
    } else if (event.target.closest("[data-ufuk-open-finding]")) {
      const card = document.getElementById("home-finding-card");
      if (card && !card.classList.contains("hidden")) {
        card.scrollIntoView({ block: "center", behavior: "smooth" });
      } else {
        openDailyReportView();
      }
    }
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
    if (v.includes("garmin")) return "Garmin";
    if (v.includes("samsung") || v.includes("shealth")) return "Samsung";
    if (v.includes("fitbit")) return "Fitbit";
    if (v.includes("apple")) return "Apple";
    return "";
  }

  function detectSources(rec) {
    const set = new Set();
    const te = rec?.raw_payload?.telemetry_extra;
    if (te?.by_source && typeof te.by_source === "object") {
      Object.keys(te.by_source).forEach(k => {
        const lbl = brandLabel(k);
        if (lbl) set.add(lbl);
      });
    }
    const appLbl = brandLabel(te?.source_app);
    if (appLbl) set.add(appLbl);
    const setLbl = brandLabel(state.settings?.watch_brand);
    if (setLbl && set.size === 0) set.add(setLbl);
    return [...set];
  }

  function miniBarsHtml(values, accentClass) {
    const clean = values.map(v => Number.isFinite(v) && v > 0 ? v : null);
    const valid = clean.filter(v => v != null);
    if (valid.length < 2) return "";
    const min = Math.min(...valid);
    const max = Math.max(...valid);
    const span = Math.max(1, max - min * 0.7);
    const bars = clean.map(v => {
      if (v == null) return '<i class="is-empty" style="height:18%"></i>';
      const pct = Math.max(22, Math.min(100, Math.round(((v - min * 0.7) / span) * 100)));
      return `<i style="height:${pct}%"></i>`;
    }).join("");
    return `<span class="ufuk-mini-bars${accentClass ? " " + accentClass : ""}" aria-hidden="true">${bars}</span>`;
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
      const rhrText = Number.isFinite(rec?.rhr) && rec.rhr > 0 ? `${Math.round(rec.rhr)} bpm` : "—";
      const clock = formatSyncClock(rec);
      const srcs = detectSources(rec);
      cards.push(`<section class="ufuk-status-card ufuk-offline-card" data-ufuk-prop="111" aria-label="Çevrimdışı son veriler">
        <div class="ufuk-status-head">
          <div>
            <div class="ufuk-status-eyebrow">Bugün · Son eşitleme ${escapeHtml(clock)}${srcs.length ? " · " + escapeHtml(srcs.join(" · ")) : ""}</div>
            <h3 class="ufuk-status-title">Son verilerin burada</h3>
          </div>
          <span class="ufuk-status-pill is-offline">Çevrimdışı</span>
        </div>
        <div class="ufuk-off-grid">
          <div class="ufuk-off-tile"><span>Uyku</span><strong>${escapeHtml(sleepText)}</strong></div>
          <div class="ufuk-off-tile"><span>Adım</span><strong>${escapeHtml(stepsText)}</strong></div>
          <div class="ufuk-off-tile"><span>Dinlenik nabız</span><strong>${escapeHtml(rhrText)}</strong></div>
          <div class="ufuk-off-tile"><span>Kaynak</span><strong>${escapeHtml(srcs.length ? srcs.join(" · ") : "Kayıtlı veri")}</strong></div>
        </div>
        <p class="ufuk-status-sub">İnternet bağlantısı gelince yeni ölçümler otomatik eşitlenir.</p>
      </section>`);
    } else if (rows.length === 0) {
      const brand = brandLabel(state.settings?.watch_brand);
      const connDone = Boolean(brand || state.settings?.garmin_connected || state.settings?.health_connect_enabled);
      const connState = brand ? brand + " bağlı" : (connDone ? "Bağlı" : "Saat seçilmedi");
      const permDone = brand === "Garmin" ? Boolean(state.settings?.garmin_connected) : Boolean(state.settings?.health_connect_enabled);
      const permState = permDone ? "Hazır" : "Kontrol et";
      const doneCount = (connDone ? 1 : 0) + (permDone ? 1 : 0);
      const pct = doneCount === 2 ? 67 : doneCount === 1 ? 33 : 15;
      cards.push(`<section class="ufuk-status-card ufuk-sync-card" data-ufuk-prop="110" aria-label="İlk eşitleme durumu">
        <div class="ufuk-status-head">
          <div>
            <div class="ufuk-status-eyebrow">Bağlantı durumu</div>
            <h3 class="ufuk-status-title">Saatinden veri bekliyoruz</h3>
          </div>
          <span class="ufuk-status-pill">%${pct}</span>
        </div>
        <div class="ufuk-sync-bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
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
      const weekDates = Array.from({ length: 7 }, (_, i) => shiftIsoDate(todayIso, i - 6));
      const weekRows = weekDates.map(d => rows.find(r => r.log_date === d) || null);
      const sleepBars = miniBarsHtml(weekRows.map(r => Number(r?.sleep_seconds) || 0), "is-sleep");
      const stepBars = miniBarsHtml(weekRows.map(r => Number(r?.steps) || 0), "is-steps");
      const rhrBars = miniBarsHtml(weekRows.map(r => Number(r?.rhr) || 0), "is-energy");
      const srcs = detectSources(rec);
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
          <div class="ufuk-off-tile"><span>Uyku</span><strong>${escapeHtml(sleepText)}</strong>${sleepBars}</div>
          <div class="ufuk-off-tile"><span>Adım</span><strong>${escapeHtml(stepsText)}</strong>${stepBars}</div>
          <div class="ufuk-off-tile"><span>Nabız</span><strong>${escapeHtml(rhrText)}</strong>${rhrBars}</div>
        </div>
        ${srcs.length ? `<div class="ufuk-simple-sources">${escapeHtml(srcs.join(" · "))}</div>` : ""}
        <button type="button" class="ufuk-status-btn ufuk-status-btn-ghost" data-ufuk-simple-off>Tüm kartları göster</button>
      </section>`);
    }
    statusSlot.innerHTML = cards.join("");
    statusSlot.hidden = cards.length === 0;
    if (coachCard) {
      if (offline || rows.length === 0 || isSimpleHome() || score == null) coachCard.hidden = true;
      else if (coachCard.innerHTML.trim()) coachCard.hidden = false;
    }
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
      delete header.dataset.backdrop;
      delete header.dataset.energy;
      document.documentElement.removeAttribute("data-ufuk-simple");
      if (statusSlot) {
        statusSlot.hidden = true;
        statusSlot.replaceChildren();
      }
      if (coachCard) {
        coachCard.hidden = true;
        coachCard.replaceChildren();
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

  function backdropKey(phase, weather, preset) {
    if (preset === "dark_lake") return "night";
    if (preset === "dawn") return "dawn";
    if (preset === "rain") return "rain";
    if (preset === "lake") return "day";
    if (phase === "night") return "night";
    if (weather === "rain") return "rain";
    if (weather === "snow") return "snow";
    if (weather === "cloudy") return "cloudy";
    if (phase === "morning") return "dawn";
    if (phase === "evening") return "evening";
    return "day";
  }

  // Sinematik atmosfer görselinin üzerine yalnız hafif hava hareketi katmanı çizer.
  function artwork(_land, weather, phase) {
    let seed = 5;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const repeat = (count, fn) => Array.from({ length: count }, fn).join("");
    const night = phase === "night";
    const rain = weather === "rain", snow = weather === "snow";
    const drops = !rain && !snow ? "" : repeat(2, (_, i) => `<g class="${weather} layer-${i}">${repeat(42, () => {
      const x = Math.round(rand() * 440), y = Math.round(rand() * 165) - 35;
      return rain
        ? `<path d="M${x} ${y}l-3 10" stroke="rgba(214,238,255,.55)" stroke-width="1"/>`
        : `<circle fill="rgba(255,255,255,.68)" cx="${x}" cy="${y}" r="${rand() > 0.5 ? 1 : 1.8}"/>`;
    })}</g>`);
    const stars = night && weather === "clear" ? repeat(22, () =>
      `<circle cx="${Math.round(rand() * 412)}" cy="${Math.round(rand() * 62)}" r="${rand() > 0.7 ? 1 : .7}" fill="rgba(255,255,255,.55)"/>`) : "";
    const birds = !night && weather === "clear"
      ? '<path class="birds" d="M292 34q4-2 8 2 3-4 8-4m14-8q3 0 5 2 2-3 6-3" stroke="rgba(255,255,255,.28)" stroke-width="1" fill="none"/>'
      : "";
    return `<svg viewBox="0 0 412 126" preserveAspectRatio="xMidYMid slice" focusable="false">${stars}${birds}${drops}</svg>`;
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
    const energy = score == null ? "neutral" : score>=80 ? "high" : score>=60 ? "balanced" : "low";
    const backdrop = backdropKey(phase, weather, preset);
    header.dataset.phase = phase;
    header.dataset.backdrop = backdrop;
    header.dataset.energy = energy;
    scene.dataset.energy = energy;
    scene.dataset.weather = weather;
    const key = [preset,phase,land,weather,backdrop].join("-");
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
    if (score == null) {
      if (coachCard) { coachCard.hidden = true; coachCard.replaceChildren(); }
      renderStatusCards({ rows: lastRows });
      return;
    }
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
    const sleepSec = Number.isFinite(today?.sleep_seconds) && today.sleep_seconds > 0 ? today.sleep_seconds : null;
    const sleepText = sleepSec ? fmtSleepHoursCompact(sleepSec).replace("s ", " sa ").replace("dk", " dk") : null;
    const sleepScore = Number.isFinite(today?.sleep_score) && today.sleep_score > 0 ? Math.round(today.sleep_score) : null;
    let sleepVal = "—", sleepPct = 0, sleepSub = "Veri yok", sleepCompact = false;
    if (sleepScore != null) {
      sleepVal = String(sleepScore);
      sleepPct = sleepScore;
      sleepSub = sleepText || "Skor";
    } else if (sleepSec != null) {
      const totalMin = Math.round(sleepSec / 60);
      const h = Math.floor(totalMin / 60);
      const m = totalMin % 60;
      sleepVal = m ? `${h}s ${m}d` : `${h} sa`;
      sleepCompact = true;
      const goalH = Math.max(4, Number(state.settings?.sleep_goal_hours) || 8);
      sleepPct = Math.min(100, Math.round((sleepSec / (goalH * 3600)) * 100));
      sleepSub = `Hedef ${goalH} sa`;
    }
    const bbRaw = today?.raw_payload?.telemetry_extra?.bb_current ?? today?.body_battery_max;
    const energyScore = bbRaw != null && Number.isFinite(Number(bbRaw)) && Number(bbRaw) > 0 ? Math.round(Number(bbRaw)) : null;
    const bbMax = Number.isFinite(Number(today?.body_battery_max)) && Number(today.body_battery_max) > 0 ? Math.round(Number(today.body_battery_max)) : null;
    const energySub = bbMax ? `Sabah ${bbMax}` : (energyScore != null ? "Canlı" : "Veri yok");
    const ringHtml = (kind, val, pct, label, sub, mod, compact = false) => {
      const clamped = Math.min(100, Math.max(0, Number(pct) || 0));
      return `<span class="ufuk-ring-item" data-ufuk-ring="${escapeHtml(kind)}"><span class="ufuk-ring ${mod}${compact ? " is-compact" : ""}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="${clamped} 100"/></svg><strong>${escapeHtml(val)}</strong></span><span class="ufuk-ring-lbl">${escapeHtml(label)}</span><span class="ufuk-ring-sub">${escapeHtml(sub)}</span></span>`;
    };
    week.innerHTML = `<span class="ufuk-rings">${ringHtml("readiness", String(score), score, "Hazırlık ›", status, "is-readiness")}${ringHtml("sleep", sleepVal, sleepPct, "Uyku ›", sleepSub, "is-sleep", sleepCompact)}${ringHtml("bb", energyScore == null ? "—" : String(energyScore), energyScore ?? 0, "Vital Enerji ›", energySub, "is-energy")}</span>`;
    week.setAttribute("aria-label", "Hazırlık "+score+". "+status+". "+caption+" Ayrıntıları aç");
    if (coachCard) {
      const srcs = detectSources(today);
      const meta = srcs.length ? `${srcs.join(" · ")} · YZ özeti` : "YZ özeti";
      coachCard.innerHTML = `<div class="ufuk-coach-head"><strong>${escapeHtml(status)}</strong><span class="ufuk-coach-meta">${escapeHtml(meta)}</span></div>
        <p>${escapeHtml(caption)}</p>
        <div class="ufuk-coach-actions">
          <button type="button" class="ufuk-coach-primary" data-ufuk-open-coach>Koça sor</button>
          <button type="button" class="ufuk-coach-link" data-ufuk-open-finding>Bulgu ›</button>
        </div>`;
    }
    renderStatusCards({ rows: lastRows });
  }

  document.addEventListener("visibilitychange", update);
  window.addEventListener("online", () => renderStatusCards());
  window.addEventListener("offline", () => renderStatusCards());
  return { activate, update, render, hydration, getPreset, setPreset, renderStatusCards, isSimpleHome, setSimpleHome, getSmartNotif, setSmartNotif };
})();
