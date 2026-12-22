// Fresh erişimi her oturumda sunucuda doğrulanır. Yerel tercih yetki vermez.
window.VitalArcFresh = (() => {
  const root = document.documentElement;
  const picker = document.getElementById("fresh-picker");
  const designRow = document.getElementById("fresh-design-row");
  const BETA_KEY = "va_owner_beta_channel";
  const isBetaPath = () => /^\/beta(\/|$)/.test(window.location.pathname || "");
  const isTestHost = () => ["local.test", "127.0.0.1", "localhost"].includes(window.location.hostname || "");
  const betaRow = document.getElementById("va-beta-channel-row");
  const betaBtn = document.getElementById("va-beta-channel-btn");
  const betaSub = document.getElementById("va-beta-channel-sub");
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("prod") === "1") {
      localStorage.removeItem(BETA_KEY);
      sp.delete("prod");
      const qs = sp.toString();
      window.history.replaceState({}, "", window.location.pathname + (qs ? "?" + qs : "") + window.location.hash);
    }
  } catch (_) {}
  if (isBetaPath()) root.setAttribute("data-va-channel", "beta");
  const signature = document.getElementById("fresh-show-signature");
  const weekButton = document.getElementById("fresh-week");
  const contextButton = document.getElementById("ufuk-context");
  const contextLabel = document.getElementById("ufuk-context-label");
  const locationPill = document.getElementById("pill-location");
  const temperature = document.getElementById("ribbon-weather-temp");
  function syncContext() {
    if (!root.hasAttribute("data-ufuk")) return;
    const city = locationPill.textContent.trim();
    const temp = temperature.textContent.trim();
    const weather = [city === "--" || city === "Konum..." ? "" : city, /\d/.test(temp) ? temp : ""].filter(Boolean).join(" ");
    const day = VitalArcUfuk.specialDay();
    contextLabel.textContent = (day ? [getDashboardDateTitle().match(/\d+ [^\s,]+/)?.[0], day.label, day.label.length < 20 && /\d/.test(temp) ? temp : ""]
      : [getDashboardDateTitle().replace(/(\d+ \S+), /, "$1 "), weather]).filter(Boolean).join("  ·  ");
    contextButton.setAttribute("aria-label", contextLabel.textContent + ". Saat bağlantısı, üyelik ve hava ayrıntıları");
  }
  const contextUpdates = new MutationObserver(syncContext);
  for (const el of [locationPill, temperature, document.getElementById("page-title")]) {
    contextUpdates.observe(el, {childList:true, characterData:true, subtree:true});
  }
  contextButton.addEventListener("click", () => {
    contextButton.setAttribute("aria-expanded", String(contextButton.getAttribute("aria-expanded") !== "true"));
  });
  const sleepButton = document.getElementById("ufuk-sleep");
  sleepButton.addEventListener("click", () => VitalArcHealthDetail.open("sleep"));
  const detail = document.getElementById("fresh-week-detail");
  weekButton.addEventListener("click", () => {
    if (detail.open) return closeWeek();
    detail.hidden = false;
    detail.showModal();
    weekButton.setAttribute("aria-expanded", "true");
  });
  function closeWeek() {
    detail.close();
    detail.hidden = true;
    weekButton.setAttribute("aria-expanded", "false");
  }
  detail.addEventListener("cancel", closeWeek);
  detail.addEventListener("click", ev => {
    if (ev.target.closest("button")) closeWeek();
  });
  // Ufuk görünümü ağdan bağımsızdır (çevrimdışı da açılır); sunucu doğrulaması yalnız sahip ve beta kanalı içindir.
  let verified = null;
  let attempt = 0;
  let dirty = false;

  function validSession(auth) {
    return auth === state.auth && auth?.authenticated === true &&
      !!auth.userId && !!auth.accessToken;
  }

  function preference(key) {
    const uid = state.auth?.userId;
    return uid === SCALE_EXPORT_OWNER_UID ? "va_owner_" + key : "va_fresh_" + uid + "_" + key;
  }

  function active() {
    return validSession(state.auth) && root.dataset.family === "fresh";
  }

  function isOwner(auth = verified) {
    return validSession(auth) && auth.userId === SCALE_EXPORT_OWNER_UID;
  }

  function apply(family) {
    const next = family === "ufuk" ? "ufuk" : "fresh";
    root.dataset.family = "fresh";
    root.toggleAttribute("data-ufuk", next === "ufuk");
    VitalArcUfuk.activate(next === "ufuk");
    contextButton.hidden = next !== "ufuk";
    contextButton.setAttribute("aria-expanded", "false");
    syncContext();
    sleepButton.hidden = true;
    sleepButton.replaceChildren();
    picker.querySelectorAll("[data-family]").forEach((btn) => {
      const selected = btn.dataset.family === next;
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
    document.getElementById("fresh-signature").hidden = !signature.checked;
    VitalArcHealthDetail.reset();
    VitalArcSport.reset();
    VitalArcChallenge.changeFamily();
    window.GarminThemeEngine?.applyCurrentTheme?.();
    window.applyChartDesignDefaults?.();
    if (state.settings) {
      if (typeof populateSettingsWatchSuggestions === "function") {
        populateSettingsWatchSuggestions(state.settings.watch_brand);
      }
      renderNotifications();
      VitalArcHealthHub.render();
      GarminCycle.renderHealthPanel();
      window.VitalArcHC?.renderConnectionCard?.();
      window.GarminBodyScale?.renderScaleSettings?.();
      VitalArcHealthDetail.impact();
      renderDashboard();
      renderWorkouts();
      renderReportSummary();
      window.VitalArcPlan.renderAccountPlanCard();
      window.VitalArcUpdater.renderSettingsCard();
      window.VitalArcPickers.render();
      window.VitalArcAiSettings.render();
      renderAccount();
      window.renderMeHub?.();
    }
  }

  function reset() {
    attempt++;
    document.getElementById("measure-detail").close();
    if (!dirty) return;
    dirty = false;
    reportArchive.reset();
    window.VitalArcHomeLayout?.closeEdit();
    metric.close();
    VitalArcHealthDetail.reset();
    FreshReminders.reset();
    VitalArcChallenge.initForUser(null, null);
    VitalArcSport.reset();
    verified = null;
    finishNameEdit();
    nameInput.value = "";
    document.getElementById("fa-display").textContent = "";
    document.getElementById("fa-coach").replaceChildren();
    archive.querySelector("summary").textContent = "JSON içeriğini seç";
    document.getElementById("fa-hours").textContent = "";
    document.getElementById("fa-missing").textContent = "";
    picker.hidden = true;
    if (designRow) designRow.hidden = true;
    if (betaRow) betaRow.hidden = true;
    document.getElementById("fresh-search-back").hidden = true;
    document.getElementById("fresh-medal").replaceChildren();
    document.getElementById("fresh-member").textContent = "";
    document.getElementById("home-today-steps").classList.remove("plan-open", "finding-open");
    root.dataset.family = "fresh";
    root.setAttribute("data-ufuk", "");
    VitalArcUfuk.activate(true);
    contextButton.hidden = true;
    contextLabel.textContent = "";
    contextButton.removeAttribute("aria-label");
    sleepButton.hidden = true;
    sleepButton.replaceChildren();
    weekButton.replaceChildren();
    closeWeek();
    VitalArcMeHub.reset();
    document.getElementById("fresh-values").replaceChildren();
    document.getElementById("fresh-dismiss").click();
    document.getElementById("me-settings-search").value = "";
    document.getElementById("me-search-results").replaceChildren();
    document.getElementById("me-search-results").classList.add("hidden");
    document.getElementById("me-settings-list").classList.remove("hidden");
    window.GarminThemeEngine?.applyCurrentTheme?.();
    window.applyChartDesignDefaults?.();
  }

  async function authenticate(auth) {
    reset();
    if (!validSession(auth)) return;
    dirty = true;
    signature.checked = localStorage.getItem(preference("signature")) !== "off";
    picker.hidden = false;
    apply("ufuk");
    const id = attempt;
    try {
      const uid = auth.userId;
      const { data, error } = await sb.auth.getUser(auth.accessToken);
      if (error || data?.user?.id !== uid || id !== attempt || !validSession(auth)) return;
      if (isBetaPath() && uid !== SCALE_EXPORT_OWNER_UID && !isTestHost()) {
        window.location.replace("/");
        return;
      }
      if (!isBetaPath() && uid === SCALE_EXPORT_OWNER_UID && localStorage.getItem(BETA_KEY) === "1" && !isTestHost()) {
        window.location.replace("/beta/");
        return;
      }
      verified = auth;
      // Eski görünüm yalnızca sahip test kanalında karşılaştırma için kullanılabilir.
      designRow.hidden = !isOwner() || !(isBetaPath() || window.location.hostname === "local.test");
      if (betaRow) {
        betaRow.hidden = !isOwner();
        const inBeta = isBetaPath();
        if (betaBtn) betaBtn.textContent = inBeta ? "Canlıya dön" : "Beta'ya geç";
        if (betaSub) betaSub.textContent = inBeta ? "Şu an test kanalındasın (/beta/)" : "Yeni özellikleri yalnız kendi hesabında dene";
      }
      if (isOwner()) apply("ufuk");
    } catch (_) {}
  }

  picker.addEventListener("click", (ev) => {
    const family = ev.target.closest("button[data-family]")?.dataset.family;
    if (!["fresh","ufuk"].includes(family) || !verified || !validSession(verified)) return;
    if (designRow.hidden || !isOwner()) return;
    apply(family);
    FreshReminders.changeFamily();
  });
  signature.addEventListener("change", () => {
    if (!active()) return;
    localStorage.setItem(preference("signature"), signature.checked ? "on" : "off");
    document.getElementById("fresh-signature").hidden = !signature.checked;
  });

  document.getElementById("fresh-report").addEventListener("click", () => {
    document.querySelector('[data-me-report="weekly"]').click();
  });

  function value(v) {
    const text = escapeHtml(String(v.val));
    if (v.val === "—" || v.val === "--") return text;
    if (v.key === "today_live") return text + " <small>adım</small>";
    if (v.key === "bb") return text + " <small>/ 100</small>";
    return text.replace(/(\d)\s*(s|dk|bpm|ms)\b/g, (_, digit, unit) => digit + " <small>" + (unit === "s" ? "sa" : unit) + "</small>");
  }

  function days(rows, today = getIstanbulTodayIso()) {
    return Array.from({ length: 7 }, (_, i) => {
      const date = shiftIsoDate(today, i - 6);
      return rows.find((row) => row.log_date === date);
    });
  }

  function renderUfukSleep(rows, series, source) {
    const seconds = series[6]?.sleep_seconds;
    sleepButton.hidden = !(Number.isFinite(seconds) && seconds > 0);
    sleepButton.replaceChildren();
    if (sleepButton.hidden) return;
    const nights = series.map(row => row?.sleep_seconds);
    const start = shiftIsoDate(series[6].log_date, -7);
    const previous = [rows.find(r => r.log_date === start)?.sleep_seconds, ...nights.slice(0,6)];
    const valid = n => Number.isFinite(n) && n > 0;
    const max = Math.max(...nights.filter(valid));
    const bars = nights.map(n => valid(n) ? `<i style="height:${100*n/max}%"></i>` : '<i class="gap"></i>').join("");
    let summary = "Uyku ayrıntılarını gör ›";
    if (previous.every(valid)) {
      const diff = Math.round((seconds - previous.reduce((a,b) => a+b, 0)/7)/60);
      summary = diff === 0 ? "Uyku süren önceki 7 gecenin ortalamasıyla aynı." :
        `Geçen gece, önceki 7 gecenin ortalamasından <b>${Math.abs(diff)} dk daha ${diff > 0 ? "uzun" : "kısa"} uyudun.</b>`;
    }
    const wake = sleepClock(sleepTsMs(series[6].raw_payload?.telemetry_extra?.sleep_insights?.sleep_end_gmt));
    const meta = [source === "all" ? "Health Connect" : source, wake].filter(Boolean).join(" · ");
    const device = meta ? `<small>${escapeHtml(meta)}</small>` : "";
    sleepButton.innerHTML = `<span>Geçen gece<strong>${fmtSleepHoursCompact(seconds).replace("s ", " sa ").replace("dk", " dk")}</strong>${device}</span>
      <span><span class="fresh-bars" aria-hidden="true">${bars}</span>Son 7 gece</span><span>${summary}</span>`;
  }

  function week(rows) {
    const series = days(rows);
    const scores = series.map((row) => row?.readiness_score);
    const today = series[6];
    const latest = rows[0];
    const yesterday = series[5];
    const score = scores[6];
    const stale = !today && !!latest;
    const waiting = today && score == null && today.sleep_score == null && today.sleep_seconds == null;
    const date = latest?.log_date;
    const when = date ? date.slice(8) + "." + date.slice(5,7) + "." + date.slice(0,4) : "";
    document.getElementById("fresh-measures").textContent = !stale ? (root.hasAttribute("data-ufuk") ? "Ölçümlerim" : "Ölçümler") :
      yesterday ? "Dünkü ölçümler" : "Ölçümler · " + when;
    const connect = document.getElementById("fresh-connect");
    connect.hidden = !!today && !waiting;
    const sync = document.getElementById("pill-sync-time");
    const stamp = sync.classList.contains("hidden") ? "" : sync.textContent.trim();
    connect.textContent = "Bağlantıyı kontrol et" + (stamp ? " · " + stamp : "") + " ›";
    const status = score == null ? "Veri bekleniyor" : document.getElementById("hero-readiness-badge").textContent;
    const bars = scores.map((n) => n == null ? '<i class="gap"></i>' :
      `<i style="height:${Math.max(3, Math.min(100, Number(n)))}%"></i>`).join("");
    const badges = score == null ? [] : window.readinessBadges?.(today, scores) || [];
    const chips = badges.length ? '<span class="fresh-badges">' + badges.map((b) =>
      `<span data-tone="${b.tone}">${escapeHtml(b.text)}</span>`).join("") + "</span>" : "";
    weekButton.innerHTML = `<span>Günlük hazırlık<span class="fresh-score"><strong>${score == null ? "—" : Math.round(score)}</strong> ${escapeHtml(status)}</span>${chips}</span>
      <span><span class="fresh-bars" aria-hidden="true">${bars}</span>Son 7 gün ›</span>`;
    weekButton.setAttribute("aria-label", "Günlük hazırlık, " + status + (badges.length ? ". " + badges.map((b) => b.text).join(", ") : "") + ". Son 7 gün " +
      scores.map((v) => v ?? "eksik").join(", ") + ". Hazırlık ayrıntıları");
    if (stale || waiting) {
      const title = stale ? "Bugün henüz eşitlenmedi" : "Uyku kaydı bekleniyor";
      const hint = stale ? (yesterday ? "Dünkü hazırlık" : "Son kayıt · " + when) +
        (latest.readiness_score == null ? "" : " · " + Math.round(latest.readiness_score) + "/100") : "Veri bekleniyor";
      weekButton.innerHTML = `<span><b>${title}</b><br>${escapeHtml(hint)}</span><span>›</span>`;
      weekButton.setAttribute("aria-label", title + ". " + hint + ". Hazırlık ayrıntıları");
    }
    const extra = today?.raw_payload?.telemetry_extra;
    const source = extra?.multi_watch?.join?.(" + ") || extra?.source_app || today?.raw_payload?.source_app;
    if (root.hasAttribute("data-ufuk")) {
      VitalArcUfuk.render(today, rows);
      renderUfukSleep(rows, series, extra?.field_sources?.sleep?.s?.join(" + ") || extra?.source_app || today?.raw_payload?.source_app);
    }
    const inputs = [today?.body_battery_max, today?.sleep_score, today?.hrv_nightly_avg, today?.rhr];
    const parts = today && score != null ? computeClientReadinessComponents(today) : [];
    document.getElementById("fresh-values").innerHTML =
      `<p class="fresh-score"><strong>${score == null ? "—" : Math.round(score)}</strong> ${escapeHtml(status)}</p>` +
      (score != null && score < 55 ? "<p>Hazırlık puanın 55’in altında olduğu için bugünkü planda dinlenme öneriliyor.</p>" : "") +
      (root.hasAttribute("data-ufuk") ? chips : "") +
      '<b>Son 7 gün</b><div class="fresh-days">' + scores.map((v, i) => {
        const date = shiftIsoDate(getIstanbulTodayIso(), i - 6);
        return `<span>${date.slice(8)}.${date.slice(5,7)}<b>${v == null ? "—" : Math.round(v)}</b></span>`;
      }).join("") + "</div>" +
      dailySummaryCards(today) +
      (parts.length ? `<p>Kaynak · ${escapeHtml(source === "all" ? "Health Connect" : source || "Belirtilmemiş")} · ${escapeHtml(when)}</p>
        <b>Ölçümler ve ağırlıkları</b>` : "") + parts.map((c, i) =>
        `<p class="readiness-part">${escapeHtml(c.label)} <b>${inputs[i] == null ? "—" : escapeHtml(c.raw)}</b></p>`
      ).join("") + "<p>0–44 Dinlenme zamanı · 45–59 Toparlanıyorsun · 60–79 Dengedesin · 80–100 Formdasın</p>";
  }

  const icons = {
    mail:"M3 5h18v14H3z M3 6l9 7 9-7",
    key:"M14 12a6 6 0 1 0-5 3L4 20h5v-3h3v-3z M15 7h1",
    google:"M20 6a10 10 0 1 0 2 6H12",
    devices: "M8 6V2h8v4M8 18v4h8v-4M8 6h8q3 0 3 3v6q0 3-3 3H8q-3 0-3-3V9q0-3 3-3ZM12 9v3l2 1",
    reports: "M5 3h10l4 4v14H5ZM9 17v-4m3 4V8m3 9v-6",
    personal: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5h4v4H7ZM13 15h4v4h-4Z",
    notifications: "M6 10a6 6 0 0 1 12 0q0 5 3 7H3q3-2 3-7ZM10 20q2 3 4 0",
    account: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5ZM8 12l3 3 5-6",
    feedback: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2ZM8 9h8M8 13h5",
    today_live: "M4 15v-5q1-9 6-4v9ZM5 18h4v2H5ZM14 11V6q3-8 6 0v5ZM15 14h4v2h-4Z",
    sleep: "M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z",
    hr: "M12 21 3 12C-2 4 8 0 12 7c4-7 14-3 9 5Z",
    resp_spo2: "M10 4.5a6.5 6.5 0 1 1 0 13a6.5 6.5 0 1 1 0-13M17.5 16q.3-2 2.2-2q2 0 2 1.8q0 1.2-4.2 4.7h4.4",
    temp: "M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 8v10",
    resp: "M2 9q2.5-4 5 0t5 0 5 0 5 0M2 16q2.5-4 5 0t5 0 5 0 5 0",
    findings: "M4 20v-6m6 6V8m6 12V4m5 16H2",
    hrv: "M4 5v14M20 5v14M7.5 12h9M10 9.5 7.5 12l2.5 2.5M14 9.5l2.5 2.5-2.5 2.5",
    stress: "M4 18a9 9 0 1 1 16 0M12 15l4-5",
    bp: "M3 4h11v9H3ZM7 4v9M14 8h3q3 0 3 4v1M20 13a2.5 3.5 0 1 1 0 7a2.5 3.5 0 1 1 0-7",
    ecg: "M2 12h5l2.5-7 4 14 2.5-7H22",
    bb: "M2 6h17v12H2ZM22 10v4M6 10v4m4-4v4",
    meds: "M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7ZM8.5 8.5l7 7",
  };
  function icon(key) {
    return `<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" aria-hidden="true"><path d="${icons[key] || "M2 12h5l3-8 4 16 3-8h5"}"/></svg>`;
  }

  document.querySelectorAll("[data-me-icon]").forEach(el => el.innerHTML = icon(el.dataset.meIcon));

  function nightTimeline(row) {
    const si = row?.raw_payload?.telemetry_extra?.sleep_insights || {};
    const night = sleepStageTimeline(si.stages,si.stages_start,row?.deep_sleep_seconds,row?.light_sleep_seconds,row?.rem_sleep_seconds);
    const box = document.createElement("section");
    box.className = "fp-night";
    if (!night) {
      const from = sleepClock(sleepTsMs(si.sleep_start_gmt));
      const to = sleepClock(sleepTsMs(si.sleep_end_gmt));
      box.textContent = (from && to ? "Uyku aralığı "+from+" – "+to+" · " : "")+"Bu gece için doğrulanmış evre saatleri yok.";
      return box;
    }
    const {segs,t0,T} = night;
    const stages = ["Uyanık","Hafif","Derin","REM"];
    const order = [0,3,1,2];
    const colors = ["var(--ufuk-energy,var(--f-lvl-3))","var(--phase1)","var(--phase0)","var(--phase2)"];
    const time = sec => sleepClock(t0+sec*1000);
    const pct = sec => 100*sec/T;
    const center = code => order.indexOf(code)*32+16;
    const marks = segs.map(([code,a,b],i)=>{
      const prev = segs[i-1];
      const join = prev && prev[2]===a ? `<path d="M${pct(a)} ${center(prev[0])} V${center(code)}" stroke="var(--sea-muted)" opacity=".55" vector-effect="non-scaling-stroke"/>` : "";
      return join+`<rect x="${pct(a)}" y="${center(code)-9}" width="${pct(b-a)}" height="18" rx="1" fill="${colors[code]}"/>`;
    }).join("");
    box.innerHTML = `<b>Gece boyunca uyku evreleri</b>
      <div class="fp-night-read" aria-live="polite"></div>
      <div class="fp-night-chart">
        <div>${order.map(c=>"<span>"+stages[c]+"</span>").join("")}</div>
        <div class="fp-night-track">
          <svg viewBox="0 0 100 128" preserveAspectRatio="none" aria-hidden="true">${marks}</svg>
          <i></i><input aria-label="Gece boyunca saat seç" type="range" min="0" max="${T-1}" step="1">
          <div class="fp-time">${[0,1,2,3].map(n=>"<span>"+time(T*n/3)+"</span>").join("")}</div>
        </div>
      </div>`;
    const field = box.querySelector("input");
    const read = box.querySelector(".fp-night-read");
    const cursor = box.querySelector("i");
    function inspect() {
      const sec = field.valueAsNumber;
      const part = segs.find(([,a,b])=>a<=sec && sec<b);
      cursor.style.left = pct(sec)+"%";
      read.textContent = part ? stages[part[0]]+" · "+time(part[1])+" – "+time(part[2]) : time(sec)+" · Kayıt yok";
      field.setAttribute("aria-valuetext",time(sec)+" · "+(part ? stages[part[0]] : "Kayıt yok"));
    }
    field.value = segs[0][1];
    field.addEventListener("input",inspect);
    inspect();
    return box;
  }

  function graphExtras(k,r) {
    if (!r) return "";
    const extra = r.raw_payload?.telemetry_extra || {};
    const parts = [];
    const add = (label,v,unit="") => {
      if (Number.isFinite(v)) parts.push(label+" "+(unit==="time" ? (v===0?"0 dk":fmtSleepHoursCompact(v)) : arNum(v,Number.isInteger(v)?0:1)+unit));
    };
    if (k==="sleep") {
      add("Puan",r.sleep_score);
      add("Derin",r.deep_sleep_seconds,"time");
      add("Hafif",r.light_sleep_seconds,"time");
      add("REM",r.rem_sleep_seconds,"time");
      add("Uyanık",r.awake_seconds,"time");
    } else if (k==="today_live") {
      add("Aktif",extra.metabolism?.active_min," dk");
      add("Toplam",extra.metabolism?.total_kcal," kcal");
      add("Kat",extra.floors?.ascended);
      add("Aktif enerji",r.active_kilocalories ?? extra.metabolism?.active_kcal," kcal");
    } else if (k==="stress") {
      add("Gece",r.sleep_stress_avg);
      add("Dinlenme",extra.stress_breakdown?.rest_pct,"%");
      add("Yüksek stres",extra.stress_breakdown?.high_pct,"%");
    } else if (k==="resp_spo2" || k==="resp") {
      add("En düşük SpO₂",r.spo2_min,"%");
      add("Gece",r.sleep_respiration_avg," nefes/dk");
      add("Gündüz",extra.waking_respiration?.avg," nefes/dk");
      add("Cilt sıcaklığı farkı",r.skin_temp_deviation," °C");
    } else if (k==="hr") {
      if (extra.rhr_estimated) parts.push("Tahmini dinlenik nabız");
      add("Gün içi en düşük",r.min_hr," bpm");
      add("En yüksek",r.max_hr," bpm");
    } else if (k==="hrv") add("5 dk tepe",extra.hrv_5min_high," ms");
    return parts.join(" · ");
  }

  const graphTypes = {
    hrv:["Gece HRV","ms","hr","Gece ölçümleri ve 14 günlük trend"],
    hr:["Dinlenik nabız","bpm","hrv","Gün içi nabız ve 14 günlük trend"],
    sleep:["Uyku","","hrv","Uyku ayrıntıları"],
    bb:["Vital Enerji","puan","stress","Gün içi enerji"],
    stress:["Stres","puan","bb","Stres ayrıntıları"],
    today_live:["Adım","adım","sleep","Hareket ayrıntıları"],
    resp_spo2:["SpO₂","%","resp","Oksijen ve solunum ayrıntıları"],
    resp:["Uykuda solunum","nefes/dk","resp_spo2","Oksijen ve solunum ayrıntıları"],
    bp:["Tansiyon","mmHg","hr","Tansiyon kayıtları"],
    ecg:["EKG kayıtları","kayıt","hr","EKG ekranı"]
  };

  function graphValue(k,r) {
    if (k==="bb") return r?.raw_payload?.telemetry_extra?.bb_current ?? r?.body_battery_max;
    return r?.[fields[k]];
  }

  function plotData(k,series,dates,history) {
    const unit = graphTypes[k][1];
    const columns = ["sleep","today_live","stress","ecg"].includes(k);
    const fixed = k==="stress" || k==="bb";
    const goal = k==="today_live" && dates[6]===getIstanbulTodayIso() ? getUserGoals().steps : null;
    let values = series.map(r=>graphValue(k,r));
    let lower = [], upper = [];
    let note = "";
    const records = dates.map(()=>[]);
    const mean = a => a.length ? a.reduce((s,v)=>s+v,0)/a.length : null;
    const format = (v,avg=false) => {
      if (!Number.isFinite(v)) return "—";
      if (k==="sleep") return v===0 ? "0 dk" : fmtSleepHoursCompact(v);
      const digits = avg ? Number(k!=="today_live") : Number(!Number.isInteger(v));
      return arNum(v,digits)+" "+unit;
    };
    if (k==="bp" || k==="ecg") {
      const bp = k==="bp";
      const rows = bp ? VitalArcCardio.getBpLogs() : VitalArcCardio.getEcgHistory();

      for (const r of rows) {
        const time = Date.parse(bp ? r.measured_at : r.date);
        if (!Number.isFinite(time) || (bp && ![r.systolic,r.diastolic].every(Number.isFinite))) continue;
        const index = dates.indexOf(getIstanbulIsoForDate(time));
        if (index>=0) records[index].push({time,r});
      }
      records.forEach(list=>list.sort((a,b)=>b.time-a.time));
      if (bp) {
        values = records.map(list=>list[0]?.r.systolic);
        lower = records.map(list=>list[0]?.r.diastolic);
        upper = values;
        note = "Her günün son ölçümü · Büyük / küçük tansiyon";
      } else {
        values = records.map(list=>list.length);
        note = "Günlük EKG kayıt sayısı · İzler için EKG ekranını aç.";
      }
    } else if (k==="bb") {
      lower = series.map(r=>r?.raw_payload?.telemetry_extra?.bb_min ?? r?.body_battery_min);
      upper = series.map(r=>r?.body_battery_max);
      note = "Çubuk günlük aralığı, nokta son değeri gösterir. Son değer yoksa günlük tepe kullanılır.";
    } else if (k==="today_live") {
      note = Number.isFinite(goal) ? "Kesikli çizgi · Bugünkü hedef "+format(goal) : "Günlük adım toplamı";
    } else if (k==="stress") note = "Günlük ortalama · Renk yoğunluğu stres puanıyla artar.";
    else if (k==="sleep") note = '<span class="fp-phases"><b>Derin</b><b>Hafif</b><b>REM</b><b>Diğer</b></span>';
    else if (k==="resp_spo2") {
      lower = series.map(r=>r?.spo2_min);
      upper = values;
      note = "Noktalar ortalamayı, alt uçlar varsa en düşük değeri gösterir.";
    }
    const valid = values.filter(Number.isFinite);
    const past = ["hrv","hr","resp","resp_spo2"].includes(k) ? history.map(r=>graphValue(k,r)).filter(Number.isFinite).sort((a,b)=>a-b) : [];
    const band = past.length >= 7 ? [past[Math.floor(past.length/4)],past[Math.ceil(past.length*3/4)-1]] : [];
    if (band.length) note += (note?"<br>":"")+"Kişisel aralık · "+band.join("–")+" "+unit+"<br>Önceki 28 günün ortadaki %50’si · "+past.length+" kayıt";
    else if (!note) note = "Kişisel aralık için önceki 28 günde en az 7 kayıt gerekli.";
    const extent = [...valid,...band,...lower,...upper,goal].filter(Number.isFinite);
    const lo = extent.length ? Math.min(...extent) : 0, hi = Math.max(...extent,1);
    const pad = Math.max(2,Math.ceil((hi-lo)*.12));
    const bottom = columns || fixed ? 0 : Math.max(0,Math.floor(lo-pad));
    const top = fixed ? 100 : k==="sleep" ? Math.ceil(hi/3600)*3600 :
      columns ? Math.ceil(hi) : k==="resp_spo2" ? 100 : Math.ceil(hi+pad);
    const x = i => (i+.5)*100/7;
    const y = v => 100*(top-v)/(top-bottom);
    const rect = (i,low,high,color,opacity,width=8) =>
      `<rect x="${x(i)-width/2}" y="${y(high)}" width="${width}" height="${Math.max(.65,y(low)-y(high))}" fill="${color}" opacity="${opacity}"/>`;
    const bars = values.map((v,i)=>{
      if (!Number.isFinite(v)) return "";
      if (!columns) return Number.isFinite(lower[i]) && Number.isFinite(upper[i]) && lower[i]<=upper[i]
        ? rect(i,lower[i],upper[i],"currentColor",.32,4) : "";
      if (k==="sleep") {
        const r = series[i];
        const parts = [r.deep_sleep_seconds,r.light_sleep_seconds,r.rem_sleep_seconds];
        let total = 0;
        return [...parts,v].map((part,j)=>{
          if (!Number.isFinite(part) || part<=0 || total>=v) return "";
          const from = total;
          total = Math.min(v,total+part);
          return rect(i,from,total,"var(--phase"+j+")",1);
        }).join("");
      }
      return v===0 ? "" : rect(i,0,v,"currentColor",k==="stress" ? .3+.007*v : .82);
    }).join("");
    const line = values.map((v,i)=>Number.isFinite(v) ? (Number.isFinite(values[i-1])?"L":"M")+x(i)+" "+y(v) : "").join(" ");
    const axis = v => k==="sleep" ? arNum(v/3600,v%3600?1:0)+"s" : k==="today_live" ? arNum(v) : v;
    const middle = k==="sleep" ? top/2 : Math.round((top+bottom)/2);
    const graph = valid.length ? `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${band.length ? `<rect y="${y(band[1])}" width="100" height="${Math.max(.8,y(band[0])-y(band[1]))}" fill="currentColor" opacity=".14"/>`:""}
      ${bars}
      ${columns || k==="bp" ? "" : `<path d="${line}" stroke="currentColor" stroke-width="3" fill="none" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`}
      ${Number.isFinite(goal) ? `<path d="M0 ${y(goal)} H100" stroke="currentColor" stroke-dasharray="5 4" stroke-width="2" vector-effect="non-scaling-stroke"/>`:""}</svg>
      ${[...new Set([top,middle,bottom])].map(v=>`<span style="top:${y(v)}%">${axis(v)}</span>`).join("")}
      ${columns ? "" : [values,lower].map(list=>list.map((v,i)=>Number.isFinite(v) && Number.isFinite(values[i]) ? `<i data-point="${i}" style="left:${x(i)}%;top:${y(v)}%"></i>`:"").join("")).join("")}` : "Bu hafta ölçüm yok";
    const pair = (a,b) => Math.round(a)+"/"+Math.round(b)+" mmHg";
    const valueAt = i => !Number.isFinite(values[i]) ? "Veri yok" : k==="bp" ? pair(values[i],lower[i]) : format(values[i]);
    const average = k==="ecg" ? format(valid.reduce((a,b)=>a+b,0)) : k==="bp" && valid.length ? pair(mean(valid),mean(lower.filter(Number.isFinite))) : format(mean(valid),true);
    const stats = k==="bb" && valid.length ? `<div class="fp-stats">7 günlük aralık <b>${format(Math.min(...valid))} – ${format(Math.max(...valid))}</b></div>`
      : valid.length && !["bp","ecg"].includes(k) ? `<div class="fp-stats">En düşük <b>${format(Math.min(...valid))}</b> En yüksek <b>${format(Math.max(...valid))}</b></div>`:"";
    const details = i => {
      if (k==="bp") return records[i].map(({r})=>getIstanbulClockStr(r.measured_at)+" · "+pair(r.systolic,r.diastolic)+" · "+VitalArcCardio.bpDevice(r).short+(Number.isFinite(r.pulse_bpm)?" · "+r.pulse_bpm+" bpm":"")).join("\n");
      if (k==="ecg") {
        const list = document.createDocumentFragment();
        for (const {r} of records[i]) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "btn";
          btn.textContent = getIstanbulClockStr(r.date)+" · "+r.label+(Number.isFinite(r.hr)?" · "+r.hr+" bpm":"")+" ›";
          btn.addEventListener("click",()=>{
            metric.close();
            VitalArcCardio.openEcgById(r.id);
          });
          list.appendChild(btn);
        }
        return list;
      }
      if (k==="today_live" && i===6 && Number.isFinite(values[i]) && goal>0) {
        return ["Hedefin %"+Math.round(values[i]*100/goal),graphExtras(k,series[i])].filter(Boolean).join(" · ");
      }
      return graphExtras(k,series[i]);
    };
    return {graph,note,stats,average,valueAt,x,details};
  }

  function respirationOnly(key,series) {
    return key==="resp_spo2" && !series.some(r=>Number.isFinite(r?.spo2_avg)) && series.some(r=>Number.isFinite(r?.sleep_respiration_avg));
  }

  function openMetricGraph(key,series,dates,selected,draw,origin) {
    if (respirationOnly(key,series)) key="resp";
    const [title,,partner,link] = graphTypes[key];
    const other = !series.some(r=>Number.isFinite(graphValue(partner,r))) && key!=="hr" && key!=="hrv"
      ? ["hr","sleep","hrv","today_live"].find(k=>k!==key && series.some(r=>Number.isFinite(graphValue(k,r)))) || partner : partner;
    const start = shiftIsoDate(dates[0],-28);
    const history = (state.biometrics || []).filter(r => r.log_date >= start && r.log_date < dates[0]);
    const dateText = iso => new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long"});
    const labels = dates.map(d => new Date(d+"T12:00:00").toLocaleDateString("tr-TR",{weekday:"short"}));
    metric.innerHTML = `<section class="fm-pulse" data-kind="${key}">
      <header><button type="button" class="btn" data-summary>‹ Özet</button>
        <button type="button" class="btn" data-compare aria-pressed="false">+ Karşılaştır</button></header>
      <h2>${title}</h2><p>${dateText(dates[0])} – ${dateText(dates[6])} · 7 gün</p>
      <div data-plot="${key}"></div><div data-plot="${other}" hidden></div>
      <p>Günü seçmek için grafiğe dokun veya kaydır.</p>
      <button type="button" class="btn" data-all-charts>${link} ›</button>
    </section>`;
    const panel = metric.querySelector(".fm-pulse");
    const compare = panel.querySelector("[data-compare]");
    function chart(k) {
      const host = panel.querySelector('[data-plot="'+k+'"]');
      const {graph,note,stats,average,valueAt,x,details} = plotData(k,series,dates,history);
      const name = graphTypes[k][0];
      host.innerHTML = `${k===key?"":'<h3>'+name+'</h3>'}
        <div class="fp-read"><div><small></small><strong></strong></div>
        <div>${k==="ecg"?"Haftalık toplam":"Haftalık ort."}<b>${average}</b></div></div>
        <div class="fp-chart">
          <div class="fp-grid">${graph}<div class="fp-cursor"></div></div>
          <div class="fp-days">${labels.map(l=>"<b>"+l+"</b>").join("")}</div>
          <input type="range" min="0" max="6" aria-label="${name} günü">
        </div>
        <p>${note}</p><div class="fp-detail"></div>${stats}`;
      const slider = host.querySelector("input");
      slider.addEventListener("input",()=>select(slider.valueAsNumber));
      return i => {
        const day = dateText(dates[i])+" · "+labels[i];
        const value = valueAt(i);
        const detail = host.querySelector(".fp-detail");
        if (k==="bb") detail.innerHTML = renderBbBreakdown(series[i]);
        else detail.replaceChildren(details(i));
        if (k==="sleep" && (series[i]?.sleep_seconds!=null || series[i]?.raw_payload?.telemetry_extra?.sleep_insights?.stages)) detail.prepend(nightTimeline(series[i]));
        host.querySelector("small").textContent = day;
        host.querySelector("strong").textContent = value;
        slider.value = i;
        slider.setAttribute("aria-valuetext",day+" · "+value);
        host.querySelector(".fp-cursor").style.left = x(i)+"%";
        host.querySelectorAll(".fp-days b").forEach((el,j)=>el.classList.toggle("selected",i===j));
        host.querySelectorAll("[data-point]").forEach(el=>el.classList.toggle("selected",Number(el.dataset.point)===i));
      };
    }
    const plots = [chart(key),chart(other)];
    function select(i) { selected=i; plots.forEach(update=>update(i)); }
    select(selected);
    compare.addEventListener("click",()=>{
      const pair = panel.classList.toggle("paired");
      panel.querySelector('[data-plot="'+other+'"]').hidden = !pair;
      compare.setAttribute("aria-pressed",String(pair));
      compare.textContent = pair ? "Tek grafik" : "+ Karşılaştır";
    });
    const back = panel.querySelector("[data-summary]");
    function restore() {
      cleanup();
      draw(selected);
      metric.querySelector("[data-graph]")?.focus();
    }
    function cancel(e) { e.preventDefault(); restore(); }
    metric.addEventListener("cancel",cancel);
    function cleanup() {
      metric.removeEventListener("cancel",cancel);
      metric.removeEventListener("close",cleanup);
    }
    metric.addEventListener("close",cleanup);
    back.addEventListener("click",restore);
    panel.querySelector("[data-all-charts]").addEventListener("click",ev=>{
      ev.stopPropagation();
      if (openMeasureDetail(key==="resp" ? "resp_spo2" : key, dates[selected])) return;
      metric.close();
      window.focusHomeMetric(key);
    });
    if (!metric.open) metric.showModal();

    metric.scrollTop = 0;
    back.focus({preventScroll:true});
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const rect = panel.getBoundingClientRect();
      const offset = origin.top+origin.height/2-rect.top-rect.height/2;
      const inset = Math.max(0,(rect.height-origin.height)/2);
      panel.animate([{transform:`translateY(${offset}px) scale(.97)`,clipPath:`inset(${inset}px 0 round 20px)`,opacity:.5},
        {transform:"none",clipPath:"inset(0 round 0px)",opacity:1}],{duration:300,easing:"cubic-bezier(0.23, 1, 0.32, 1)"});
    }
  }

  function healthGraph(key,date,origin,fromList=false) {
    if (!active() || !Object.hasOwn(graphTypes,key)) return;
    if (key==="bp" || key==="ecg") {
      const rows = key==="bp" ? VitalArcCardio.getBpLogs() : VitalArcCardio.getEcgHistory();
      const latest = rows.map(r=>getIstanbulIsoForDate(key==="bp"?r.measured_at:r.date)).filter(d=>d && d<=date).sort().pop();
      if (latest) date = latest;
    }
    const end = date < shiftIsoDate(getIstanbulTodayIso(),-6) ? date : getIstanbulTodayIso();
    const dates = Array.from({length:7},(_,i)=>shiftIsoDate(end,i-6));
    openMetricGraph(key,days(state.biometrics || [],end),dates,Math.max(0,dates.indexOf(date)),i=>{
      metric.close();
      if (!fromList && key!=="today_live") VitalArcHealthDetail.open(key,dates[i]);
    },origin);
    if (fromList || key==="today_live") metric.querySelector("[data-summary]").textContent = fromList ? "‹ Tümü" : "‹ Bugün";
    return true;
  }

  const fields = { today_live:"steps", resp:"sleep_respiration_avg", sleep: "sleep_seconds", hrv: "hrv_nightly_avg", hr: "rhr", stress: "stress_avg", resp_spo2: "spo2_avg" };
  const metric = document.getElementById("fm-metric");
  document.getElementById("home-vitals-strip").addEventListener("click", ev => {
    const tile = ev.target.closest("[data-vital]");
    if (!tile || !active()) return;
    const key = tile.dataset.vital;
    if (key==="bp" || key==="ecg") {
      ev.stopPropagation();
      return VitalArcHealthDetail.open(key);
    }
    const field = fields[key];
    if (!field && key !== "bb") return;
    ev.stopPropagation();
    const series = days(state.biometrics || []);
    const dates = series.map((_,i) => shiftIsoDate(getIstanbulTodayIso(), i-6));
    const showResp = respirationOnly(key,series);
    const values = series.map(r => graphValue(showResp ? "resp" : key,r));

    const unit = showResp ? " nefes/dk" : {sleep:"",hrv:" ms",hr:" bpm",resp_spo2:" %",today_live:" adım"}[key] || "";
    const format = v => !Number.isFinite(v) ? "—" : key === "sleep" ? fmtSleepHoursCompact(v) : arNum(v,Number.isInteger(v) ? 0 : 1)+unit;
    const lblEl = tile.querySelector(".vital-tile-lbl").cloneNode(true);
    lblEl.querySelector(".sr-only")?.remove();
    const label = showResp ? "Uykuda solunum" : lblEl.textContent;
    // Durum sözcüğü karttakiyle aynıdır ve yalnız karttaki (en son) güne aittir; başka gün seçilince gösterilmez.
    const word = showResp ? "" : tile.dataset.word;
    function draw(index) {
      const reference = values.slice(0,index).filter(Number.isFinite);
      const average = reference.reduce((a,b)=>a+b,0)/reference.length;
      const delta = values[index]-average;
      const row = series[index], extra = row?.raw_payload?.telemetry_extra;
      const sourceKey = showResp ? "respiration" : {today_live:"steps",hr:"rhr",resp_spo2:"spo2"}[key] || key;
      const source = extra?.field_sources?.[sourceKey]?.s?.join(" + ") ||
        (field === "steps" && extra?.steps_sources?.used) || extra?.source_app || row?.raw_payload?.source_app;
      const stages = key === "sleep" ? [["Derin",row?.deep_sleep_seconds],["REM",row?.rem_sleep_seconds],["Hafif",row?.light_sleep_seconds]]
        .filter(([,v]) => Number.isFinite(v)).map(([name,v]) => `<p>${name} · ${format(v)}</p>`).join("") : "";
      metric.innerHTML = `<button type="button" class="btn" data-back>‹ Bugün</button>
        <h2>${escapeHtml(label)}</h2><p>${fmtDateDmy(dates[index])}</p><strong>${format(values[index])}</strong>${word && index === latestIndex && Number.isFinite(values[index]) ? ` <span class="fm-tone">${escapeHtml(word)}</span>` : ""}
        <p>${values[index] == null ? "Veri bekleniyor" : "Kaynak · "+escapeHtml(source === "all" ? "Health Connect" : source || "Belirtilmemiş")}</p>
        ${field === "steps" && index === 6 ? `<p>Bugünkü hedef · ${arNum(getUserGoals().steps)} adım</p>` : ""}
        <div class="fm-days">${dates.map((d,i) => `<button data-day="${i}" aria-pressed="${index === i}" aria-label="${fmtDateDmy(d)} · ${format(values[i])}">
          <i style="height:${values[i] == null ? 0 : Math.max(3,90*values[i]/Math.max(1,...values.filter(Number.isFinite)))}px"></i>${d.slice(-2)}</button>`).join("")}</div>
        ${key==="bb" ? renderBbBreakdown(row) : ""}
        <section class="fm-card">Önceki günler<p>${reference.length ? reference.length+" kayıtlı gün ortalaması · "+format(average) : "Karşılaştırma verisi yok"}${Number.isFinite(values[index]) && reference.length ? "<br>Fark · "+(delta<0?"−":delta>0?"+":"")+format(Math.abs(delta)) : ""}</p>${stages}</section>
        ${key === "today_live" ? "" : '<button type="button" class="btn" data-health-detail>Günü incele</button>'}
        <button type="button" class="btn" data-pin>İlk sıraya taşı</button>
        <button type="button" data-graph class="btn btn-primary">Ayrıntılı grafiği aç</button>`;
    }
    const latestIndex = dates.indexOf(state.biometrics?.[0]?.log_date);
    draw(latestIndex >= 0 ? latestIndex : 6);
    const handler = e => {
      const target = e.target.closest("button");
      if (!target) return;
      if (target.hasAttribute("data-day")) return draw(Number(target.dataset.day));
      if (target.matches("[data-summary],[data-compare]")) return;
      if (target.hasAttribute("data-graph")) {
        const index = Number(metric.querySelector('[data-day][aria-pressed="true"]').dataset.day);
        return openMetricGraph(key,series,dates,index,draw,metric.querySelector(".fm-days").getBoundingClientRect());
      }
      metric.close();
      if (target.hasAttribute("data-pin")) return VitalArcHomeLayout.pinVital(key);
      if (target.hasAttribute("data-health-detail")) {
        const day = metric.querySelector('[data-day][aria-pressed="true"]');
        VitalArcHealthDetail.open(key, dates[day.dataset.day]);
      }
    };
    metric.addEventListener("click",handler);
    metric.addEventListener("close",() => { metric.removeEventListener("click",handler); metric.replaceChildren(); },{once:true});
    metric.showModal();
  });

  function trend(key, rows, pct, endDate) {
    const series = days(rows, endDate);
    if (key === "today_live") {
      if (series[6]?.steps == null) return "";
      return `<span class="fresh-track"><i style="width:${pct}%"></i></span>`;
    }
    const values = series.map((r) => key === "bb" ? r?.raw_payload?.telemetry_extra?.bb_current ?? r?.body_battery_max : r?.[fields[key]]);
    const valid = values.filter(Number.isFinite);
    if (valid.length < 2) return "";
    if (key === "sleep" && root.hasAttribute("data-ufuk")) {
      const max = Math.max(...valid);
      if (max <= 0) return "";
      const bars = values.map((v, i) => {
        if (!Number.isFinite(v) || v <= 0) return "";
        const h = 16 * v / max;
        return `<rect x="${i * 18}" y="${16 - h}" width="12" height="${h}" rx="2" opacity="${i === 6 ? 1 : .55}"/>`;
      }).join("");
      return `<svg class="fresh-line" viewBox="0 0 120 16" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">${bars}</svg>`;
    }
    const min = Math.min(...valid);
    const range = Math.max(...valid) - min;
    const path = values.map((v, i) => {
      if (!Number.isFinite(v)) return "";
      return (Number.isFinite(values[i - 1]) ? "L" : "M") + i * 20 + " " + (range ? 14 - 12 * (v - min) / range : 8);
    }).join("");
    return `<svg class="fresh-line" viewBox="0 0 120 16" preserveAspectRatio="none" aria-hidden="true"><path d="${path}" stroke="currentColor" stroke-width="1.5" fill="none"/></svg>`;
  }

  // v490 — 4/6 ölçüm kartında ölçüme özgü şekil; renk CSS `--mx`. Yüzdeli koordinat: kart genişleyince daireler bozulmaz.
  function shape(key, rows, now) {
    if (!root.hasAttribute("data-ufuk")) return trend(key, rows, now.stepPct);
    const svg = (body) => `<svg class="fresh-line vital-shape" data-shape="${key}" width="100%" height="22" aria-hidden="true" fill="currentColor">${body}</svg>`;
    const num = (v) => v != null && Number.isFinite(Number(v));
    const at = (pct) => (4 + 92 * Math.max(0, Math.min(1, pct))).toFixed(1) + "%";
    const stretch = (body) => `<svg viewBox="0 0 100 22" width="100%" height="22" preserveAspectRatio="none">${body}</svg>`;
    if (key === "bb") {
      if (!num(now.bb)) return "";
      const level = Math.max(0, Math.min(100, now.bb));
      return svg('<rect class="vital-shape-case" x="1%" y="4" width="93%" height="14" rx="4"/><rect x="96%" y="8.5" width="3%" height="5" rx="1"/>' +
        (level ? `<rect x="4%" y="7" width="${(0.87 * level).toFixed(1)}%" height="8" rx="2"/>` : ""));
    }
    if (key === "stress") {
      if (!num(now.stress)) return "";
      const level = Math.max(0, Math.min(100, now.stress));
      return svg(stretch(`<path d="M0 20L100 3V20Z" opacity=".2"/><path d="M0 20L${level} ${(20 - 0.17 * level).toFixed(1)}V20Z"/>`));
    }
    if (key === "today_live") {
      if (days(rows)[6]?.steps == null) return "";
      const done = Math.max(0, Math.min(10, Math.floor(now.stepPct / 10)));
      return svg(Array.from({ length: 10 }, (_, i) => `<circle cx="${at(i / 9)}" cy="${i % 2 ? 7 : 15}" r="3.2" opacity="${i < done ? 1 : .2}"/>`).join(""));
    }
    if (key === "resp_spo2") {
      if (!num(now.spo2)) return "";
      const mark = Math.max(0, Math.min(10, Math.round(now.spo2) - 90));
      return svg(Array.from({ length: 11 }, (_, i) => `<rect x="${1 + i * 9.6}%" y="${i === mark ? 2 : 7}" width="${i === mark ? 2.4 : 1.5}" height="${i === mark ? 18 : 8}" rx=".7" opacity="${i === mark ? 1 : i < mark ? .6 : .2}"/>`).join(""));
    }
    if (key === "bp") {
      if (!num(now.bp?.systolic) || !num(now.bp?.diastolic)) return "";
      const low = at((now.bp.diastolic - 40) / 140), high = at((now.bp.systolic - 40) / 140);
      return svg(`<rect width="100%" y="9.5" height="3" rx="1.5" opacity=".2"/><rect x="${low}" y="9.5" width="${(parseFloat(high) - parseFloat(low)).toFixed(1)}%" height="3"/>` +
        `<circle class="vital-shape-ring" cx="${low}" cy="11" r="4.4"/><circle cx="${high}" cy="11" r="5.4"/>`);
    }
    if (key === "ecg") {
      // Her atım bir kayıt (sağdaki en yeni); gerçek EKG izi değildir. Okunamayan ve boş yer kesik çizgi.
      if (!now.ecg) return "";
      const slots = now.ecgSlots, step = 100 / slots;
      return svg(Array.from({ length: slots }, (_, i) => {
        const cls = now.ecg[slots - 1 - i], beat = cls && cls !== "muted", newest = cls && i === slots - 1;
        const tone = cls === "danger" ? ' style="color:var(--f-lvl-4)"' : cls === "warn" ? ' style="color:var(--f-lvl-2)"' : "";
        return `<svg x="${(i * step).toFixed(1)}%" width="${(step * .88).toFixed(1)}%" height="22" viewBox="0 0 20 22" preserveAspectRatio="none"${tone}>` +
          `<path class="vital-shape-stroke" d="${beat ? "M0 14H5l1.8 2.5L10 3l3 16 1.8-5H20" : "M0 14H20"}"${beat ? "" : ' stroke-dasharray="2 3"'} opacity="${newest ? 1 : cls ? .55 : .4}"/></svg>`;
      }).join(""));
    }
    const values = days(rows).map((r) => r?.[fields[key]]).map((v) => (num(v) ? Number(v) : null));
    const valid = values.filter((v) => v != null);
    if (valid.length < 2) return "";
    const last = values.reduce((found, v, i) => (v != null ? i : found), -1);
    if (key === "sleep") {
      const max = Math.max(...valid);
      if (max <= 0) return "";
      return svg(values.map((v, i) => {
        if (!v) return "";
        const h = Math.max(3, 20 * v / max);
        return `<rect x="${i * 15.6}%" y="${(21 - h).toFixed(1)}" width="6.4%" height="${h.toFixed(1)}" rx="3" opacity="${i === last ? 1 : .42}"/>`;
      }).join(""));
    }
    if (key === "hrv") {
      // Orta çizgi kişisel aralığın ortası, yoksa haftanın ortalaması; çubuklar üstünü ve altını gösterir.
      const mid = num(now.hrvBase?.[0]) && num(now.hrvBase?.[1]) ? (Number(now.hrvBase[0]) + Number(now.hrvBase[1])) / 2 : valid.reduce((a, b) => a + b, 0) / valid.length;
      const most = Math.max(...valid.map((v) => Math.abs(v - mid))) || 1;
      return svg('<rect y="10.6" width="100%" height=".8" opacity=".35"/>' + values.map((v, i) => {
        if (v == null) return "";
        const h = Math.max(2, 9 * Math.abs(v - mid) / most);
        return `<rect x="${(i * 14.3 + 3.6).toFixed(1)}%" y="${(v >= mid ? 11 - h : 11).toFixed(1)}" width="7%" height="${h.toFixed(1)}" rx="1.2" opacity="${i === last ? 1 : .55}"/>`;
      }).join(""));
    }
    const min = Math.min(...valid), range = Math.max(...valid) - min;
    const y = (v) => (range ? 17 - 12 * (v - min) / range : 11);
    // Nabız: eksik günde dalga kesilir.
    const x = (i) => 4 + 92 * i / 6;
    const runs = [];
    values.forEach((v, i) => { if (v != null) (values[i - 1] == null ? runs[runs.push([]) - 1] : runs[runs.length - 1]).push([x(i), y(v)]); });
    const waves = runs.filter((run) => run.length > 1).map((run) => {
      const d = run.map(([px, py], i) => {
        if (!i) return `M${px.toFixed(1)} ${py.toFixed(1)}`;
        const mid = ((run[i - 1][0] + px) / 2).toFixed(1);
        return `C${mid} ${run[i - 1][1].toFixed(1)} ${mid} ${py.toFixed(1)} ${px.toFixed(1)} ${py.toFixed(1)}`;
      }).join("");
      return `<path d="${d}L${run[run.length - 1][0].toFixed(1)} 22L${run[0][0].toFixed(1)} 22Z" opacity=".12"/><path class="vital-shape-stroke" d="${d}"/>`;
    }).join("");
    return svg(stretch(waves) + `<circle cx="${at(last / 6)}" cy="${y(values[last]).toFixed(1)}" r="3.2"/>`);
  }

  const nameInput = document.getElementById("inp-auth-username");
  function finishNameEdit() {
    nameInput.form.classList.remove("fresh-editing");
    nameInput.value = state.settings?.display_name || state.auth.username || "";
    document.getElementById("fa-display").textContent = nameInput.value;
    document.getElementById("fa-label").textContent = "";
  }
  function labelPreview() {
    const first = nameInput.value.trim().split(/\s+/)[0];
    document.getElementById("fa-label").textContent = first
      ? "Mücadele’de " + first + " görünür. Adaşın varsa soyadının baş harfi eklenebilir." : "";
  }
  nameInput.addEventListener("input", () => { if (active()) labelPreview(); });
  document.getElementById("fa-edit").addEventListener("click", () => {
    nameInput.form.classList.add("fresh-editing");
    labelPreview();
    nameInput.focus();
  });
  document.getElementById("fa-cancel").addEventListener("click", finishNameEdit);
  document.addEventListener("click", (ev) => {
    if (!active()) return;
    const id = ev.target.dataset.faTarget;
    if (id==="fm-export") document.getElementById(id).open = true;
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  });
  document.getElementById("fa-weather").addEventListener("click", () => {
    if (document.getElementById("evening-weather-card").classList.contains("hl-off")) {
      window.showToast("Saatlik tahmin için ana ekran düzeninden Hava kartını aç.");
      return;
    }
    window.openProfileTab("dashboard");
    if (state._activeTab !== "dashboard") return;
    window.toggleWeatherAccordion(true);
    document.getElementById("hourly-walk-strip").scrollIntoView({ block: "center" });
  });
  function genderSkipped() {
    return active() && localStorage.getItem(preference("gender_skipped")) === "1";
  }
  const archive = document.getElementById("fm-export");
  const period = document.getElementById("fm-period");
  const pdf = document.getElementById("fm-pdf");
  pdf.addEventListener("click", () => {
    if (!active()) return;
    window.openProfileTab("archive");
    document.querySelector('[data-ar-range="'+(Number(period.value) || 30)+'"]')?.click();
    document.getElementById("btn-archive-pdf").scrollIntoView({block:"center"});
  });
  function archiveSummary() {
    pdf.textContent = (root.hasAttribute("data-ufuk") ? "PDF için arşivi aç · " : "PDF önizlemesi · ")+(Number(period.value) || 30)+" gün";
    if (active()) archive.querySelector("summary").textContent =
      "JSON · "+period.selectedOptions[0].textContent+" · "+archive.querySelectorAll("input:checked").length+" bölüm seçili";
  }
  archive.addEventListener("change",archiveSummary);
  function renderAccount() {
    if (!active()) return;
    archiveSummary();
    if (!nameInput.form.classList.contains("fresh-editing")) finishNameEdit();
    const p = window.VitalArcPlan;
    const coach = document.getElementById("fa-coach");
    const data = state.biometrics?.[0];
    const slots = data?.log_date === getIstanbulTodayIso() ? data.evening_weather?.hourly_slots : null;
    const hours = (Array.isArray(slots) ? slots : []).filter((slot) =>
      !slot.day_offset && parseInt(slot.hour, 10) >= getIstanbulHour() && slot.temp_c != null
    ).slice(0, 3);
    const city = state.settings?.manual_city_override;
    const autoCity = state.settings?.active_city || state.settings?.default_city;
    const weatherDate = data?.evening_weather ? data.log_date : null;
    document.getElementById("fa-hours").textContent = (city ? city+" · Sabit şehir" : [autoCity,"Otomatik konum"].filter(Boolean).join(" · "))+(weatherDate?" · Tahmin günü "+fmtDateDmy(weatherDate):"")+
      " · "+(hours.length ? hours.map((s) => s.hour + " · " + Math.round(s.temp_c) + "°").join("   ")
      : "Bugün için saatlik tahmin bekleniyor.");
    document.getElementById("fa-weather").disabled = !hours.length;
    const sources = [
      ["Uyku", data?.sleep_seconds], ["Nabız", data?.rhr], ["HRV", data?.hrv_nightly_avg],
      ["Antrenman", state.activities?.[0]?.start_time_local],
    ];
    const label = state.integration?.ai_allowed === false ? "YZ erişimi kapalı" : p.can("ai_coach") ? "Günlük özet ve Koç sohbeti" : p.can("daily_ai") ? "Günlük özet" : "YZ Koçu kapalı";
    const tone = state.settings?.onboarding_survey?.tone;
    const [style,sample] = ({brief:["Kısa ve net","Bu hafta daha uzun yürüdün."],detailed:["Detaylı","Bu haftanın kayıtlı yürüyüş süresi geçen haftanın aynı günlerinden daha uzun."],motivating:["Motive edici","Bu hafta yürüyüşe daha fazla zaman ayırdın. Bu ilerlemeyi kutla!"]})[["brief","detailed","motivating"].includes(tone) ? tone : "default"] || ["Üslup seç","Bu hafta yürüyüş süren geçen haftaya göre arttı."];
    coach.innerHTML = `<b>${p.tierLabel(p.getTier())} · ${label}</b>
      ${p.can("daily_ai") && state.integration?.ai_allowed !== false ? `<p>${style} · Örnek</p><p>${sample}</p>
        <button type="button" class="fa-link" data-ob-open>Koç üslubunu düzenle</button>
        <details><summary>Örnek ve veriler</summary>
        <p>Son kayıtlardaki veriler</p>
        ${sources.map(([name, value]) => `<div>${name} · ${value == null ? "Veri yok" : "Kayıt var"}</div>`).join("")}
        <button type="button" class="fa-link" data-fa-daily>Günlük özet ayarları</button></details>` : ""}`;
  }
  document.getElementById("fa-coach").addEventListener("click", (ev) => {
    if (ev.target.hasAttribute("data-fa-daily")) {
      window.switchSettingsSubTab("notifications");
      document.getElementById("inp-notif-time").closest(".st-group").scrollIntoView();
    }
  });
  betaBtn?.addEventListener("click", () => {
    if (!isOwner()) return;
    if (isBetaPath()) {
      localStorage.removeItem(BETA_KEY);
      if (!isTestHost()) window.location.replace("/?prod=1");
    } else {
      localStorage.setItem(BETA_KEY, "1");
      if (!isTestHost()) window.location.replace("/beta/");
    }
  });
  return { authenticate, reset, active, healthGraph, preference, week, trend, shape, icon, value, renderAccount, finishNameEdit, genderSkipped, syncContext, isBeta: isBetaPath };
})();
