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
    rain: { label: "Yağmur", note: "Camda duran yağmur damlaları", land: "forest", phase: "evening", weather: "rain" },
    snow: { label: "Kar", note: "Süzülen kar, kırağı ve biriken kar", land: "forest", phase: "day", weather: "snow" },
    storm: { label: "Fırtına", note: "Sık ve yatık damlalar", land: "coast", phase: "day", weather: "storm" },
    fog: { label: "Sis", note: "Buğulu cam ve ince izler", land: "forest", phase: "day", weather: "fog" },
    wind: { label: "Rüzgâr", note: "Esintiyle savrulan parçacıklar", land: "coast", phase: "day", weather: "wind" }
  };
  const SEASON_KEY = "va_ufuk_season";
  const SEASONS = { spring: "İlkbahar", summer: "Yaz", autumn: "Sonbahar", winter: "Kış" };
  const PLAIN_KEY = "va_ufuk_plain";
  const DAYS_KEY = "va_ufuk_days";
  const DAY_LABELS = { ramazan: "Ramazan Bayramı", kurban: "Kurban Bayramı", cumhuriyet: "Cumhuriyet Bayramı", nisan23: "Egemenlik ve Çocuk Bayramı", mayis19: "Gençlik ve Spor Bayramı", agustos30: "Zafer Bayramı", kasim10: "Atatürk'ü saygıyla anıyoruz", yilbasi: "Mutlu yıllar", dogum_gunu: "İyi ki doğdun", halloween: "Cadılar Bayramı" };
  let previewDay, previewTimer;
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
  document.getElementById("ufuk-motion").addEventListener("click", event => {
    const btn = event.target.closest("[data-ufuk-motion]");
    if (btn) setMotion(btn.dataset.ufukMotion);
  });
  document.getElementById("ufuk-days").addEventListener("change", event => {
    try { localStorage.setItem(DAYS_KEY, event.target.checked ? "1" : "0"); } catch {}
    endPreview();
    update();
    VitalArcFresh.syncContext();
  });
  document.getElementById("ufuk-day-preview").addEventListener("click", () => showDay(nextDay().theme.id));
  scenePicker?.addEventListener("click", event => {
    const btn = event.target.closest("[data-ufuk-preset]");
    if (btn) setPreset(btn.dataset.ufukPreset);
    const season = event.target.closest("[data-ufuk-season]");
    if (season) setSeason(season.dataset.ufukSeason);
  });
  statusSlot?.addEventListener("click", event => {
    if (event.target.closest("[data-ufuk-open-conn]")) openMeSettings("connections");
    else if (event.target.closest("[data-ufuk-open-edit]")) VitalArcHomeLayout.openEdit("metrics");
    else if (event.target.closest("[data-ufuk-simple-off]")) setSimpleHome(false);
  });
  week?.addEventListener("click", event => {
    if (horizon.hidden) return;
    const kind = event.target.closest?.("[data-ufuk-ring]")?.dataset?.ufukRing;
    if (kind && kind !== "readiness") {
      event.preventDefault();
      event.stopImmediatePropagation();
      openMeasureDetail(kind);
    }
  }, true);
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

  // Otomatik mevsim takvimden gelir: Mart–Mayıs ilkbahar, Haziran–Ağustos yaz, Eylül–Kasım sonbahar, Aralık–Şubat kış.
  const calendarSeason = () => ["winter", "spring", "summer", "autumn"][Math.floor(Number(getIstanbulTodayIso().slice(5, 7)) % 12 / 3)];

  function getSeason() {
    try {
      const saved = localStorage.getItem(SEASON_KEY);
      return Object.prototype.hasOwnProperty.call(SEASONS, saved) ? saved : "auto";
    } catch {
      return "auto";
    }
  }

  // Canlı hareketli · Sabit aynı manzara, hareketsiz · Sade düz zemin. Eskiden efektleri kapatmış olan Sabit görür.
  function getMotion() {
    try { if (localStorage.getItem(PLAIN_KEY) === "1") return "plain"; } catch {}
    return GarminThemeEngine.isCalmMode() ? "still" : "live";
  }

  function setMotion(mode) {
    try { localStorage.setItem(PLAIN_KEY, mode === "plain" ? "1" : "0"); } catch {}
    endPreview();
    GarminThemeEngine.setCalmMode(mode !== "live");
    syncPresetUi();
    update();
  }

  const daysOn = () => { try { return localStorage.getItem(DAYS_KEY) !== "0"; } catch { return true; } };

  // Bugünün özel günü: { id, label }. Cadılar Bayramı takvimde 30–31 Ekim, burada yalnız 31 Ekim.
  function specialDay() {
    if (previewDay) return { id: previewDay, label: "Önizleme: " + DAY_LABELS[previewDay] };
    if (!daysOn()) return null;
    if (window.GarminProfile?.isBirthdayToday?.(state.settings)) return { id: "dogum_gunu", label: DAY_LABELS.dogum_gunu };
    const day = GarminThemeEngine.resolveHolidayTheme(new Date());
    if (!day || day.id === "halloween" && day.dayIndex === 1) return null;
    const more = day.id === "ramazan" || day.id === "kurban" ? ` ${day.dayIndex}. gün` : day.id === "cumhuriyet" && day.dayIndex === 1 ? " arifesi" : "";
    return { id: day.id, label: DAY_LABELS[day.id] + more };
  }

  function nextDay() {
    const next = GarminThemeEngine.getNextUpcomingHoliday(new Date());
    if (next.theme.id === "halloween") return { ...next, daysLeft: next.daysLeft + 1 };
    // 30 Ekim: takvimde başlamış sayılır, burada bir gün var.
    const eve = GarminThemeEngine.getNextUpcomingHoliday(new Date(Date.now() - 864e5));
    return eve.theme.id === "halloween" ? eve : next;
  }

  // Özel günü Bugün ekranında 45 saniye gösterir, sonra kendiliğinden bugüne döner.
  function showDay(id) {
    if (horizon.hidden || !DAY_LABELS[id]) return false;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(endPreview, 45000);
    openProfileTab("dashboard");
    window.scrollTo(0, 0);
    previewDay = id;
    lastKey = null;
    update();
    VitalArcFresh.syncContext();
    return true;
  }

  // Süre dolunca veya manzara ayarı değişince.
  function endPreview() {
    if (!previewDay) return;
    clearTimeout(previewTimer);
    previewDay = null;
    lastKey = null;
    update();
    VitalArcFresh.syncContext();
  }

  function setSeason(id) {
    try { localStorage.setItem(SEASON_KEY, Object.prototype.hasOwnProperty.call(SEASONS, id) ? id : "auto"); } catch {}
    endPreview();
    syncPresetUi();
    update();
  }

  function syncPresetUi() {
    if (!scenePicker) return;
    const current = getPreset(), motion = getMotion();
    document.querySelectorAll("[data-ufuk-motion]").forEach(btn => {
      const active = btn.dataset.ufukMotion === motion;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    document.getElementById("ufuk-motion-note").textContent = { live: "Hava ve mevsimle hareket eder", still: "Aynı manzara, hareketsiz", plain: "Düz arka plan" }[motion];
    document.getElementById("ufuk-custom").hidden = motion === "plain";
    document.getElementById("ufuk-days").checked = daysOn();
    const next = nextDay();
    document.getElementById("ufuk-next-day").textContent = `Sıradaki: ${next.theme.shortLabel}, ${next.daysLeft} gün sonra`;
    scenePicker.querySelectorAll("[data-ufuk-preset]").forEach(btn => {
      const active = btn.dataset.ufukPreset === current;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    document.getElementById("ufuk-custom-note").textContent = `Manzara: ${PRESETS[current].label} · Mevsim: ${SEASONS[getSeason()] || "Otomatik"}`;
    if (sceneNote) sceneNote.textContent = PRESETS[current].note;
    const season = getSeason(), note = document.getElementById("ufuk-season-note");
    scenePicker.querySelectorAll("[data-ufuk-season]").forEach(btn => {
      const active = btn.dataset.ufukSeason === season;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
    if (note) note.textContent = ["lake", "dark_lake", "dawn"].includes(current) ? "Göl, Koyu göl ve Şafak manzarasında mevsim değişmez"
      : season === "auto" ? `Tarihe göre otomatik · şu an ${SEASONS[calendarSeason()]}` : `Hep ${SEASONS[season]}`;
  }

  function setPreset(id) {
    const next = Object.prototype.hasOwnProperty.call(PRESETS, id) ? id : "auto";
    try { localStorage.setItem(PRESET_KEY, next); } catch {}
    endPreview();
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
      const goal = getUserGoals().steps;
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
  }
  document.querySelectorAll("[data-ufuk-target]").forEach(button => {
    button.addEventListener("click", () => {
      document.getElementById("alerts-drawer").classList.add("hidden");
      openSettingsTarget(button.dataset.ufukTarget);
    });
  });

  function hydration() {
    edit.hidden = horizon.hidden || !VitalArcHomeLayout.enabled();
    const ready = !horizon.hidden && state.waterLoaded && state.hydrationDay === getIstanbulTodayIso();
    water.hidden = !ready;
    const valEl = document.getElementById("ufuk-water-val");
    const fillEl = document.getElementById("ufuk-water-fill");
    const dropEl = document.getElementById("ufuk-water-drop-fill");
    if (!ready) {
      if (valEl) valEl.textContent = "";
      if (fillEl) fillEl.style.width = "0%";
      if (dropEl) {
        dropEl.setAttribute("y", "21.3");
        dropEl.setAttribute("height", "0");
      }
      water.classList.remove("is-done");
      return;
    }
    const g = window.VitalArcWidgets?.waterGoal?.(state) || { total: 2000 };
    const ml = Math.max(0, Number(state.hydrationTodayMl) || 0);
    const total = Math.max(1, Number(g.total) || 2000);
    const pct = Math.min(100, Math.round((ml / total) * 100));
    const done = ml >= total;
    const fmt = v => Math.round(v).toLocaleString("tr-TR");
    if (valEl) valEl.textContent = `${fmt(ml)} / ${fmt(total)} ml${done ? " ✓" : ""}`;
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (dropEl) {
      const fillH = Number(((18.7 * pct) / 100).toFixed(2));
      dropEl.setAttribute("y", (21.3 - fillH).toFixed(2));
      dropEl.setAttribute("height", String(fillH));
    }
    water.classList.toggle("is-done", done);
    document.getElementById("ufuk-water-log")?.setAttribute("aria-label", `Su ${fmt(ml)} / ${fmt(total)} ml, yüzde ${pct}`);
  }
  const observer = new IntersectionObserver(([entry]) => {
    scene.classList.toggle("in-view", entry.isIntersecting);
    VitalArcGlass.motion();
  });

  function activate() {
    horizon.hidden = false;
    hydration();
    clearInterval(timer);
    observer.disconnect();
    lastKey = recordDay = score = lastRows = null;
    scene.replaceChildren();
    VitalArcGlass.clear();
    horizon.append(week);
    observer.observe(horizon);
    syncPresetUi();
    syncSimpleUi();
    syncSmartNotifUi();
    bindMotionEvents();
    requestAnimationFrame(refreshAllSegBars);
    timer = setInterval(update, 60000);
    update();
    renderStatusCards();
  }

  function backdropKey(phase, weather, preset) {
    if (preset === "dark_lake") return "night";
    if (preset === "dawn") return "dawn";
    if (preset === "lake") return "day";
    if (weather === "rain" || weather === "storm") return "rain";
    if (weather === "snow") return "snow";
    if (phase === "night") return "night";
    if (weather === "cloudy" || weather === "fog" || weather === "wind") return "cloudy";
    if (phase === "morning") return "dawn";
    if (phase === "evening") return "evening";
    return "day";
  }

  // Hava kodu ve rüzgârdan camın sahnesi; rüzgâr eşiği hava çubuğundaki "Rüzgarlı" etiketiyle aynı.
  function weatherOf(live) {
    const code = Number(live?.weather_code ?? NaN);
    if (!Number.isFinite(code)) return "unknown";
    if (code >= 95) return "storm";
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return "snow";
    if (code >= 51) return "rain";
    if (code === 45 || code === 48) return "fog";
    if (Number(live.wind_kmh ?? live.wind_speed_10m ?? 0) >= 25) return "wind";
    return code >= 2 ? "cloudy" : "clear";
  }

  // Çisenti ve hafif kar seyrek, sağanak ve yoğun kar sık.
  const rainAmount = code => [51,53,55,56,57,61,66,71,77,80,85].includes(code) ? .6 : [65,67,75,82,86].includes(code) ? 1.4 : 1;

  // Göl, koyu göl ve şafak seçimleri ile hava verisi yokken görsel manzara kalır; üstüne yalnız yıldız veya kuş çizilir.
  function artwork(weather, phase) {
    let seed = 5;
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const night = phase === "night";
    const stars = night && weather === "clear" ? Array.from({ length: 22 }, () =>
      `<circle cx="${Math.round(rand() * 412)}" cy="${Math.round(rand() * 62)}" r="${rand() > 0.7 ? 1 : .7}" fill="rgba(255,255,255,.55)"/>`).join("") : "";
    const birds = !night && weather === "clear"
      ? '<path class="birds" d="M292 34q4-2 8 2 3-4 8-4m14-8q3 0 5 2 2-3 6-3" stroke="rgba(255,255,255,.28)" stroke-width="1" fill="none"/>'
      : "";
    return `<svg viewBox="0 0 412 126" preserveAspectRatio="xMidYMid slice" focusable="false">${stars}${birds}</svg>`;
  }

  function update() {
    if (horizon.hidden) return;
    const day = specialDay();
    scene.classList.toggle("still", document.hidden || GarminThemeEngine.isCalmMode() || day?.id === "kasim10");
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
    const preset = previewDay ? "auto" : getPreset();
    const fixed = preset !== "auto" ? PRESETS[preset] : null;
    const phase = fixed ? fixed.phase : (hour < 6 || hour >= 20 ? "night" : hour < 10 ? "morning" : hour < 17 ? "day" : "evening");
    const live = GarminThemeEngine.getLiveWeather();
    const known = fixed ? fixed.weather : weatherOf(live), weather = day && known === "unknown" ? "clear" : known;
    const land = fixed ? fixed.land : ["lake","coast","forest"][Math.floor(Date.parse(date)/86400000)%3];
    const season = getSeason() === "auto" ? calendarSeason() : getSeason();
    const energy = score == null ? "neutral" : score>=80 ? "high" : score>=60 ? "balanced" : "low";
    const backdrop = backdropKey(phase, weather, preset);
    header.dataset.phase = phase;
    header.dataset.backdrop = backdrop;
    header.dataset.energy = energy;
    scene.dataset.energy = energy;
    scene.dataset.weather = weather;
    scene.dataset.land = land;
    scene.dataset.season = season;
    scene.dataset.day = day?.id || "";
    // Sade görünüm: düz zemin, dal, damla ve süs yok.
    const plain = getMotion() === "plain" && !previewDay;
    header.toggleAttribute("data-plain", plain);
    if (plain) {
      delete header.dataset.glass;
      if (lastKey === "plain") return;
      lastKey = "plain";
      VitalArcGlass.clear();
      scene.replaceChildren();
      return;
    }
    if (weather !== "unknown" && !["lake","dark_lake","dawn"].includes(preset)) {
      const night = phase === "night";
      const light = !night && document.documentElement.dataset.theme === "weather_sunny";
      const kind = night && weather === "rain" ? "nrain" : night && weather === "clear" ? "night" : weather;
      header.dataset.glass = light ? "light" : "dark";
      lastKey = null;
      // Kar ve buz sıcaklığa bağlı: elle seçilen Kış ve kar yağışı karlı, 3 °C ve altı kırağılı, üstü veya bilinmiyorsa buzsuz.
      const chill = getSeason() === "winter" || kind === "snow" ? "winter" : live?.temp_c != null && Number(live.temp_c) <= 3 ? "frost" : "bare";
      scene.dataset.chill = season === "winter" ? chill : "";
      VitalArcGlass.show(scene, { kind, light, phase, season, chill, day: day?.id || "", amount: fixed ? 1 : rainAmount(Number(live?.weather_code)) });
      VitalArcGlass.motion();
      return;
    }
    delete header.dataset.glass;
    const key = [preset,phase,land,weather,backdrop].join("-");
    if (key === lastKey) return;
    lastKey = key;
    VitalArcGlass.clear();
    scene.innerHTML = artwork(weather,phase);
  }

  function render(today, rows) {
    recordDay = getIstanbulTodayIso();
    lastRows = Array.isArray(rows) ? rows : [];
    score = Number.isFinite(today?.readiness_score) ? Math.round(today.readiness_score) : null;
    update();
    if (score == null) {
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
      const goalH = getUserGoals().sleepH;
      sleepPct = Math.min(100, Math.round((sleepSec / (goalH * 3600)) * 100));
      sleepSub = `Hedef ${String(goalH).replace(".", ",")} sa`;
    }
    const bbEst = energyEstimate(today);
    const bbRaw = today?.raw_payload?.telemetry_extra?.bb_current ?? today?.body_battery_max ?? bbEst?.v;
    const energyScore = bbRaw != null && Number.isFinite(Number(bbRaw)) && Number(bbRaw) > 0 ? Math.round(Number(bbRaw)) : null;
    const bbMax = Number.isFinite(Number(today?.body_battery_max)) && Number(today.body_battery_max) > 0 ? Math.round(Number(today.body_battery_max)) : null;
    const energySub = bbEst ? (bbEst.live ? bbEst.level : "Sabah seviyesi") : bbMax ? `Sabah ${bbMax}` : (energyScore != null ? "Canlı" : "Veri yok");
    const ringHtml = (kind, val, pct, label, sub, mod, compact = false) => {
      const clamped = Math.min(100, Math.max(0, Number(pct) || 0));
      return `<span class="ufuk-ring-item" data-ufuk-ring="${escapeHtml(kind)}"><span class="ufuk-ring ${mod}${compact ? " is-compact" : ""}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="${clamped} 100"/></svg><strong>${escapeHtml(val)}</strong></span><span class="ufuk-ring-lbl">${escapeHtml(label)}</span><span class="ufuk-ring-sub">${escapeHtml(sub)}</span></span>`;
    };
    const buildRing = (kind) => {
      if (kind === "sleep") return ringHtml("sleep", sleepVal, sleepPct, "Uyku ›", sleepSub, "is-sleep", sleepCompact);
      if (kind === "bb") return ringHtml("bb", energyScore == null ? "—" : (bbEst ? "≈" : "") + energyScore, energyScore ?? 0, "Vital Enerji ›", energySub, "is-energy");
      if (kind === "today_live") {
        const steps = Number.isFinite(today?.steps) && today.steps >= 0 ? Math.round(today.steps) : null;
        const goal = getUserGoals().steps;
        const pct = steps != null ? Math.round((steps / goal) * 100) : 0;
        const val = steps == null ? "—" : (steps >= 1000 ? `${(steps / 1000).toFixed(steps >= 10000 ? 0 : 1).replace(".", ",")}b` : String(steps));
        return ringHtml("today_live", val, pct, "Adım ›", steps != null ? `Hedef %${pct}` : "Veri yok", "is-readiness", steps != null && steps >= 1000);
      }
      if (kind === "hrv") {
        const hrv = Number.isFinite(today?.hrv_nightly_avg) && today.hrv_nightly_avg > 0 ? Math.round(today.hrv_nightly_avg) : null;
        return ringHtml("hrv", hrv == null ? "—" : String(hrv), hrv == null ? 0 : Math.min(100, Math.round((hrv / 90) * 100)), "HRV ›", hrv == null ? "Veri yok" : "Gece ms", "is-sleep");
      }
      if (kind === "stress") {
        const st = Number.isFinite(today?.stress_avg) && today.stress_avg >= 0 ? Math.round(today.stress_avg) : null;
        const sSub = st == null ? "Veri yok" : st < 26 ? "Düşük" : st < 51 ? "Orta" : "Yüksek";
        return ringHtml("stress", st == null ? "—" : String(st), st ?? 0, "Stres ›", sSub, "is-energy");
      }
      return "";
    };
    const activeRings = window.VitalArcHomeLayout?.ufukRings?.() || ["sleep", "bb"];
    week.innerHTML = `<span class="ufuk-rings">${ringHtml("readiness", String(score), score, "Hazırlık ›", status, "is-readiness")}${activeRings.map(buildRing).join("")}</span>`;
    week.setAttribute("aria-label", "Hazırlık "+score+". "+status+". "+caption+" Ayrıntıları aç");
    renderStatusCards({ rows: lastRows });
  }

  // v439 — Mobil hareket katmanı: swipe-to-dismiss, kayan sekme hapı ve alt-sekme girişi.
  const SHEET_DIALOG_IDS = ["fs-dialog", "fh-detail", "fr-list", "fresh-week-detail", "cardio-detail", "measure-detail", "va-confirm"];
  const SEG_BAR_SELECTOR = "#wk-sub-nav, #health-sub-nav, #body-sub-nav, #tab-weekly .report-mode-tabs, .bps-period, #fh-detail .fh-tabs, #tab-admin .adm-tabs, #wd-seg, #measure-period, #lab-bp-range";
  const NO_SWIPE_SELECTOR = "input, textarea, select, canvas, [data-no-swipe], .hourly-rail, .fs-picks, .med-preset-strip, .lab-cat-strip, .adm-tabs";
  let motionBound = false;
  let segObserver = null;
  let segResizeObs = null;

  function motionReduced() {
    return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  }

  function positionSegPill(bar) {
    if (!bar) return;
    let pill = bar.querySelector(":scope > .ufuk-seg-pill");
    // v560 — Yalnız görünen vurgu kayar. Yeni kurulan ya da yeni açılan çubukta doğrudan seçili düğmenin altında belirir.
    const slide = pill && bar.classList.contains("ufuk-seg-has-pill");
    if (!pill) {
      pill = document.createElement("span");
      pill.className = "ufuk-seg-pill";
      pill.setAttribute("aria-hidden", "true");
      bar.prepend(pill);
    }
    const activeBtn = bar.querySelector(':scope > :is(.active, .is-active, [aria-selected="true"], [aria-pressed="true"])');
    if (!activeBtn || activeBtn.offsetWidth < 8 || bar.offsetParent === null) {
      if (bar.classList.contains("ufuk-seg-has-pill")) bar.classList.remove("ufuk-seg-has-pill");
      return;
    }
    const x = Math.round(activeBtn.offsetLeft);
    const w = Math.round(activeBtn.offsetWidth);
    const nextT = `translate3d(${x}px, 0, 0)`;
    if (!slide) pill.style.transition = "none";
    if (pill.style.width !== w + "px") pill.style.width = w + "px";
    if (pill.style.transform !== nextT) pill.style.transform = nextT;
    if (!bar.classList.contains("ufuk-seg-has-pill")) bar.classList.add("ufuk-seg-has-pill");
    if (!slide) {
      void pill.offsetWidth;
      pill.style.transition = "";
    }
  }

  function refreshAllSegBars() {
    document.querySelectorAll(SEG_BAR_SELECTOR).forEach(bar => {
      if (!bar.classList.contains("ufuk-seg-bar")) bar.classList.add("ufuk-seg-bar");
      positionSegPill(bar);
      if (!bar.dataset.ufukSegObs) {
        bar.dataset.ufukSegObs = "1";
        segResizeObs?.observe(bar);
        segObserver?.observe(bar, { subtree: true, attributes: true, attributeFilter: ["class", "aria-selected", "aria-pressed"] });
      }
    });
  }

  function pulseSubEnter(fromBar) {
    if (!fromBar || motionReduced()) return;
    const targets = fromBar.id === "wk-sub-nav"
      ? document.querySelectorAll("#tab-workouts .wk-sub-panel:not(.hidden), #fs-workouts")
      : fromBar.id === "health-sub-nav"
        ? document.querySelectorAll("#tab-health .health-sub-panel:not(.hidden)")
        : fromBar.closest("#tab-weekly")
          ? document.querySelectorAll("#rep-summary")
          : [];
    targets.forEach(el => {
      el.classList.remove("ufuk-sub-enter");
      void el.offsetWidth;
      el.classList.add("ufuk-sub-enter");
      el.addEventListener("animationend", () => el.classList.remove("ufuk-sub-enter"), { once: true });
    });
  }

  function resolveSwipeTarget(startEl) {
    const dlg = startEl.closest(SHEET_DIALOG_IDS.map(id => "#" + id).join(","));
    if (dlg && dlg.open) return { el: dlg, close: () => dlg.close() };
    const qa = startEl.closest("#quick-add-sheet .bottom-sheet");
    if (qa && qa.parentElement?.classList.contains("open")) return { el: qa, close: () => window.closeQuickAddSheet?.() };
    const lab = startEl.closest("#lab-detail-sheet .bottom-sheet");
    if (lab && lab.parentElement?.classList.contains("open")) return { el: lab, close: () => window.closeLabDetailSheet?.() };
    const med = startEl.closest("#med-scan-source-sheet .bottom-sheet");
    if (med && med.parentElement?.classList.contains("open")) return { el: med, close: () => window.closeMedScanSourceSheet?.() };
    const hle = startEl.closest("#hle-overlay .hle-panel");
    if (hle && hle.parentElement?.classList.contains("open")) return { el: hle, close: () => window.VitalArcHomeLayout?.closeEdit?.() };
    return null;
  }

  function bindMotionEvents() {
    if (motionBound) return;
    motionBound = true;
    if (typeof MutationObserver !== "undefined") {
      segObserver = new MutationObserver(muts => {
        const bars = new Set();
        muts.forEach(m => {
          const bar = m.target?.closest?.(SEG_BAR_SELECTOR);
          if (bar && m.target !== bar) bars.add(bar);
        });
        bars.forEach(bar => positionSegPill(bar));
      });
    }
    if (typeof ResizeObserver !== "undefined") {
      segResizeObs = new ResizeObserver(entries => {
        entries.forEach(e => positionSegPill(e.target));
      });
    }

    document.addEventListener("click", e => {
      const bar = e.target?.closest?.(SEG_BAR_SELECTOR);
      if (bar) {
        requestAnimationFrame(() => {
          refreshAllSegBars();
          pulseSubEnter(bar);
        });
        return;
      }
      if (e.target?.closest?.("[data-tab], #fresh-week, #ufuk-sleep, .fh-grid button, .fs-row")) {
        requestAnimationFrame(refreshAllSegBars);
      }
    }, true);

    // 1:1 Swipe-to-dismiss for mobile bottom sheets & dialogs
    let drag = null;
    document.addEventListener("touchstart", e => {
      if (motionReduced()) return;
      if (e.touches.length !== 1 || window.innerWidth > 720) return;
      const t = e.target;
      if (!t || t.closest(NO_SWIPE_SELECTOR)) return;
      const hit = resolveSwipeTarget(t);
      if (!hit) return;
      const touch = e.touches[0];
      const topZone = touch.clientY - hit.el.getBoundingClientRect().top < 28;
      const onGrip = topZone || Boolean(t.closest(".bottom-sheet-handle"));
      const scroller = t.closest(".hle-list") || hit.el;
      if (!onGrip && scroller.scrollTop > 1) return;
      drag = { ...hit, x0: touch.clientX, y0: touch.clientY, t0: performance.now(), dy: 0, active: false };
    }, { passive: true });

    document.addEventListener("touchmove", e => {
      if (!drag || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = touch.clientX - drag.x0;
      const dy = touch.clientY - drag.y0;
      if (!drag.active) {
        if (Math.abs(dx) > Math.abs(dy) * 0.9 || dy < 8) return;
        drag.active = true;
        drag.el.dataset.swiping = "1";
      }
      if (e.cancelable) e.preventDefault();
      drag.dy = Math.max(0, dy);
      drag.el.style.transform = `translateY(${drag.dy}px)`;
    }, { passive: false });

    const finishDrag = () => {
      if (!drag) return;
      const cur = drag;
      drag = null;
      if (!cur.active) return;
      const dt = Math.max(16, performance.now() - cur.t0);
      const velocity = cur.dy / dt;
      delete cur.el.dataset.swiping;
      cur.el.style.transform = "";
      if (cur.dy > 84 || velocity > 0.55) {
        cur.close();
      }
    };
    document.addEventListener("touchend", finishDrag, { passive: true });
    document.addEventListener("touchcancel", finishDrag, { passive: true });
  }

  // v546 — Yatay grafik. Uygulama ekranın yönünü değiştiremediği için dik duran telefonda içeriği CSS çevirir.
  // Öğeler pencereye taşınır, kapanınca yerlerine döner; draw iki durumda da yeniden çizer. Yerlerini aynı boyda
  // boşluk tutar, arkadaki sayfa oynamaz.
  function openWide(label, nodes, draw, id) {
    const box = document.createElement("dialog"), turn = document.createElement("div");
    const home = nodes[0].parentNode;
    const marks = nodes.map(node => {
      const mark = document.createElement("div"), { display, width, height, margin } = getComputedStyle(node);
      Object.assign(mark.style, { display, width, height, margin });
      node.before(mark);
      return mark;
    });
    if (id) box.id = id;
    box.className = "va-wide";
    box.dataset.noSwipe = "";
    box.setAttribute("aria-label", label);
    nodes[0].before(box);
    turn.append(...nodes);
    box.append(turn);
    box.addEventListener("close", () => {
      marks.forEach((mark, i) => mark.replaceWith(nodes[i]));
      box.remove();
      draw();
      home.querySelector(".va-wide-btn")?.focus({ preventScroll: true });
    });
    box.showModal();
    draw();
    // Arkadaki ekran değişirse görünmeyen pencere uygulamayı kilitlemesin.
    new ResizeObserver(() => { if (!box.offsetWidth) box.close(); }).observe(box);
  }

  const wideButton = (open, attrs = "") => `<button type="button" class="va-wide-btn" ${attrs} aria-label="${open ? "Yatay grafiği kapat" : "Grafiği yatay aç"}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h5v5M20 4l-6 6M9 20H4v-5M4 20l6-6"/><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;

  // Satıra yatay açma düğmesi ekler. Satır, seçili değerin yazıldığı başlık ve rest() öğeleri pencereye gider.
  function addWide(row, label, rest, draw) {
    row.insertAdjacentHTML("beforeend", wideButton(false));
    const button = row.lastElementChild;
    button.addEventListener("click", () => {
      const box = button.closest(".va-wide");
      if (box) return box.close();
      const read = document.createElement("div");
      read.className = "va-wide-read";
      read.innerHTML = "<span></span><strong></strong><p></p>";
      openWide(label, [row, read, ...rest()], () => {
        draw();
        button.setAttribute("aria-label", button.closest(".va-wide") ? "Yatay grafiği kapat" : "Grafiği yatay aç");
      });
    });
  }

  // Ekrandaki noktanın öğe içindeki yeri. Çevrilmiş pencerede ekranın dikeyi grafiğin yatayıdır.
  function localPoint(el, { clientX, clientY }) {
    const r = el.getBoundingClientRect(), turn = el.closest(".va-wide > div");
    return turn && getComputedStyle(turn).transform !== "none" ? { x: clientY - r.top, y: r.right - clientX } : { x: clientX - r.left, y: clientY - r.top };
  }

  document.addEventListener("visibilitychange", update);
  window.addEventListener("online", () => renderStatusCards());
  window.addEventListener("offline", () => renderStatusCards());
  return { activate, update, render, hydration, getPreset, setPreset, getSeason, setSeason, getMotion, setMotion, specialDay, showDay, renderStatusCards, isSimpleHome, setSimpleHome, getSmartNotif, setSmartNotif, refreshSegBars: refreshAllSegBars, openWide, wideButton, addWide, localPoint };
})();
