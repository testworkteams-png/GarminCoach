// Fresh erişimi her oturumda sunucuda doğrulanır. Yerel tercih yetki vermez.
window.VitalArcFresh = (() => {
  const root = document.documentElement;
  const picker = document.getElementById("fresh-picker");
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
  sleepButton.addEventListener("click", () => openMeasureDetail("sleep", "", "Bugün"));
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
    return validSession(state.auth);
  }

  function isOwner(auth = verified) {
    return validSession(auth) && auth.userId === SCALE_EXPORT_OWNER_UID;
  }

  function apply() {
    VitalArcUfuk.activate();
    contextButton.hidden = false;
    contextButton.setAttribute("aria-expanded", "false");
    syncContext();
    sleepButton.hidden = true;
    sleepButton.replaceChildren();
    document.getElementById("fresh-signature").hidden = !signature.checked;
    VitalArcHealthDetail.reset();
    VitalArcSport.reset();
    VitalArcChallenge.refreshView();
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
    if (betaRow) betaRow.hidden = true;
    document.getElementById("fresh-search-back").hidden = true;
    document.getElementById("fresh-medal").replaceChildren();
    document.getElementById("fresh-member").textContent = "";
    document.getElementById("home-today-steps").classList.remove("plan-open", "finding-open");
    VitalArcUfuk.activate();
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
    window.GarminThemeEngine?.applyCurrentTheme?.();
    window.applyChartDesignDefaults?.();
  }

  async function authenticate(auth) {
    reset();
    if (!validSession(auth)) return;
    dirty = true;
    signature.checked = localStorage.getItem(preference("signature")) !== "off";
    picker.hidden = false;
    apply();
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
      if (betaRow) {
        betaRow.hidden = !isOwner();
        const inBeta = isBetaPath();
        if (betaBtn) betaBtn.textContent = inBeta ? "Canlıya dön" : "Beta'ya geç";
        if (betaSub) betaSub.textContent = inBeta ? "Şu an test kanalındasın (/beta/)" : "Yeni özellikleri yalnız kendi hesabında dene";
      }
      if (isOwner()) apply();
    } catch (_) {}
  }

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
    const meta = [source, wake].filter(Boolean).join(" · ");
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
    document.getElementById("fresh-measures").textContent = !stale ? "Ölçümlerim" :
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
    const names = list => [list || extra?.source_app || today?.raw_payload?.source_app].flat().map(s=>s==="all" ? "Health Connect" : activitySourceLabel(s)).filter(Boolean).join(" + ");
    const source = names(extra?.multi_watch);
    VitalArcUfuk.render(today, rows);
    renderUfukSleep(rows, series, names(extra?.field_sources?.sleep?.s));
    const parts = today && score != null ? computeClientReadinessComponents(today).filter(c=>c.seen) : [];
    document.getElementById("fresh-values").innerHTML =
      `<p class="fresh-score"><strong>${score == null ? "—" : Math.round(score)}</strong> ${escapeHtml(status)}</p>` +
      (score != null && score < 55 ? "<p>Hazırlık puanın 55’in altında olduğu için bugünkü planda dinlenme öneriliyor.</p>" : "") +
      chips +
      '<b>Son 7 gün</b><div class="fresh-days">' + scores.map((v, i) => {
        const date = shiftIsoDate(getIstanbulTodayIso(), i - 6);
        return `<span>${date.slice(8)}.${date.slice(5,7)}<b>${v == null ? "—" : Math.round(v)}</b></span>`;
      }).join("") + "</div>" +
      dailySummaryCards(today) +
      (parts.length ? `<p>Kaynak · ${escapeHtml(source || "Belirtilmemiş")} · ${escapeHtml(when)}</p>
        <b>Ölçümler ve ağırlıkları</b>` : "") + parts.map((c) =>
        `<p class="readiness-part">${escapeHtml(c.label)} <b>${escapeHtml(c.raw)}</b></p>`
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
    advanced: "M4 20v-7m5.3 7V9m5.4 11V5M20 20v-9",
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
    const colors = ["var(--sl-awake)","var(--sl-light)","var(--sl-deep)","var(--sl-rem)"];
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
      if (Number.isFinite(v)) parts.push(label+" "+(unit==="%" ? "%"+Math.round(v) : arNum(v,Number.isInteger(v)?0:1)+unit));
    };
    if (k==="today_live") {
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
    } else if (k==="hrv") add("5 dk tepe",extra.hrv_5min_high," ms");
    return parts.join(" · ");
  }

  function graphValue(k,r) {
    if (k==="bb") return r?.raw_payload?.telemetry_extra?.bb_current ?? r?.body_battery_max ?? energyEstimate(r)?.v;
    return r?.[fields[k]];
  }

  const fields = { today_live:"steps", resp:"sleep_respiration_avg", sleep: "sleep_seconds", hrv: "hrv_nightly_avg", hr: "rhr", stress: "stress_avg", resp_spo2: "spo2_avg" };
  function trend(key, rows) {
    const series = days(rows);
    const values = series.map((r) => r?.[fields[key]]);
    const valid = values.filter(Number.isFinite);
    if (valid.length < 2) return "";
    if (key === "sleep") {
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

  // v553 — Ölçüm ekranı: üstte seçili günün değeri, altında dönem grafiği ve o günün ayrıntısı.
  // Ölçüm, dönem, gün ve aralık sonu sheet.dataset'te durur; bunları açılış ve kullanıcı değiştirir, çizim değiştirmez.
  const sheet = document.getElementById("measure-detail");
  const part = id => document.getElementById("measure-"+id);
  const measures = {
    sleep:{name:"Uyku",kind:"bars",day:true,night:true,pair:"hrv",perm:"sleep"},
    hrv:{name:"Gece HRV",kind:"line",unit:" ms",day:true,night:true,pair:"hr",perm:"hrv"},
    hr:{name:"Dinlenik Nabız",kind:"line",unit:" bpm",day:true,opens:"7",pair:"hrv",perm:"heart_rate,resting_hr"},
    hr_live:{name:"Gün İçi Nabız",kind:"range",unit:" bpm",day:true,pair:"stress",perm:"heart_rate,resting_hr"},
    bb:{name:"Vital Enerji",kind:"range",unit:" / 100",day:true,pair:"stress"},
    stress:{name:"Stres",kind:"bars",unit:" / 100",day:true,pair:"bb"},
    resp_spo2:{name:"SpO₂",kind:"range",night:true,pair:"resp",perm:"spo2,respiration,skin_temp"},
    resp:{name:"Uykuda Solunum",kind:"line",unit:" nefes/dk",night:true,pair:"resp_spo2",perm:"spo2,respiration,skin_temp"},
    today_live:{name:"Adım",kind:"bars",unit:" adım",pair:"sleep",perm:"steps"},
    floors:{name:"Çıkılan Kat",kind:"bars",unit:" kat",pair:"today_live"}
  };
  const extras = r => r?.raw_payload?.telemetry_extra || {};
  const watch = () => GarminProfile.resolveEffectiveCapabilities(state.settings || {},state.biometrics);
  const rowOf = iso => (state.biometrics || []).find(r=>r.log_date===iso);
  const dayMonth = iso => AR_DM.format(new Date(iso+"T12:00:00Z"));

  // Bir günün grafikteki yeri: v başlıktaki değer, lo–hi günün aralığı, dot aralığın içindeki işaret.
  function readMeasure(k,r) {
    const te = extras(r);
    if (k==="floors") return {v:te.floors?.ascended};
    if (k==="hr_live") return Number.isFinite(r?.min_hr) ? {v:r.max_hr,lo:r.min_hr,hi:r.max_hr,dot:r.rhr} : {};
    const v = graphValue(k,r), est = k==="bb" && energyEstimate(r);
    // Ortalama sabah seviyelerinden alınır (base), günün saatine göre oynamaz.
    if (est) return {v,lo:est.low,hi:est.wake,dot:v,base:est.wake};
    if (k==="bb") return {v,lo:te.bb_min ?? r?.body_battery_min,hi:r?.body_battery_max,dot:v};
    if (k==="resp_spo2") return {v,lo:r?.spo2_min,hi:v,dot:v};
    return measures[k].kind==="line" ? {v,dot:v} : {v};
  }
  function measureText(k,v,lo) {
    if (!Number.isFinite(v)) return "—";
    if (k==="sleep") return sleepDurShort(v);
    if (k==="resp_spo2") return "%"+Math.round(v);
    return (k==="hr_live" ? lo+"–" : k==="bb" && scoreEstimated() ? "≈" : "")+arNum(v,Number.isInteger(v) ? 0 : 1)+measures[k].unit;
  }
  function measureMean(k,rows) {
    const list = rows.map(r=>readMeasure(k,r)).filter(p=>Number.isFinite(p.v));
    const round = k==="sleep" ? v=>Math.round(v/60)*60 : k==="resp" ? v=>Math.round(v*10)/10 : list[0]?.base ? energyStep : Math.round;
    const mean = field => round(list.reduce((sum,p)=>sum+(field==="v" ? p.base ?? p.v : p[field]),0)/list.length);
    return {count:list.length,v:mean("v"),lo:mean("lo")};
  }
  function measureBand(k,rows,end) {
    if (k==="hrv") {
      const r = rows.filter(r=>Number.isFinite(r?.hrv_nightly_avg)).pop();
      if (!r) return null;
      const {low,high,device} = hrvRange(r);
      return {lo:low,hi:high,from:device ? "saatinden" : "ayarlarından"};
    }
    if (!["hr","resp","resp_spo2"].includes(k)) return null;
    // Son 7 günden önceki 28 günün ortadaki yarısı; dönem değişince değişmez.
    const past = (state.biometrics || []).filter(r=>r.log_date>=shiftIsoDate(end,-34) && r.log_date<shiftIsoDate(end,-6))
      .map(r=>graphValue(k,r)).filter(Number.isFinite).sort((a,b)=>a-b);
    return past.length<7 ? null : {lo:past[Math.floor(past.length/4)],hi:past[Math.ceil(past.length*3/4)-1],from:"önceki 28 gün"};
  }
  function measureGoal(k,rows) {
    const goals = getUserGoals();
    return k==="sleep" ? goals.sleepH*3600 : k==="today_live" ? goals.stepsBase
      : k==="floors" ? extras(rows.filter(Boolean).pop()).floors?.goal || 10 : undefined;
  }
  // v567 — "Ne etkiliyor" satırı: açtığı pencere, başlığı ve gerçekten karşılaştırılan etkenler.
  const reasons = {
    sleep:["rhythm","Uykumu ne etkiliyor?","Adım, yatış saati ve uyku ritmin"],
    hrv:["why_hrv","HRV’mi ne etkiliyor?","Uyku, yatış saati ve antrenmanın etkisi"],
    hr:["why_hr","Nabzımı ne etkiliyor?","Uyku ve antrenmanın etkisi"]
  };
  const pairButton = document.createElement("button");
  Object.assign(pairButton,{type:"button",className:"mp-compare"});
  pairButton.dataset.measureRow = "pair";
  const dayGoal = (k,r,date) => k==="floors" ? extras(r).floors?.goal || 10 : getUserGoals()[date===getIstanbulTodayIso() ? "steps" : "stepsBase"];
  function measureScale(k,all) {
    const list = all.filter(Number.isFinite), min = Math.min(...list), max = Math.max(...list);
    if (k==="sleep") return [0,Math.max(9,Math.ceil(max/3600))*3600];
    if (k==="bb" || k==="stress") return [0,100];
    if (k==="resp_spo2") return [Math.min(90,Math.floor((min-1)/2)*2),100];
    if (measures[k].kind==="bars") {
      const ten = 10**Math.floor(Math.log10(Math.max(max,1)));
      return [0,ten*[1,1.2,1.6,2,2.4,3,4,5,6,8,10,12].find(n=>n*ten>=max*1.04)];
    }
    const pad = Math.max(k==="resp" ? 1 : 4,(max-min)*(measures[k].kind==="range" ? .08 : .3)), low = Math.max(0,Math.floor(min-pad)), high = Math.ceil(max+pad);
    return [low,high+(high-low)%2];
  }
  // Başlığın alt satırı: durum sözcüğü ve yanındaki kısa bilgi. Sözcükler Bugün'dekiyle aynı kurala bağlıdır.
  function measureStatus(k,r,v,band,date,day) {
    if (!Number.isFinite(v)) return ["","Bu gün için ölçüm bulunamadı."];
    const te = extras(r), s = state.settings || {}, goals = getUserGoals();
    const off = band && Math.max(band.lo-v,v-band.hi);
    const own = band && "Kişisel "+(off<=0 ? "aralığında" : off<=(k==="resp" ? .5 : 1) ? "aralığına yakın" : v<band.lo ? "aralığının altında" : "aralığının üstünde");
    if (k==="sleep") {
      const part = "hedef %"+Math.round(v/36/goals.sleepH);
      return r.sleep_score==null ? ["",part] : [sleepWordForScore(r.sleep_score),day ? part : "puan "+r.sleep_score];
    }
    if (k==="hrv") return [hrvWord(r),hrvRange(r).low+"–"+hrvRange(r).high+" ms"];
    if (k==="hr") return [own,[band ? band.lo+"–"+band.hi+" bpm" : "Kişisel aralık için 7 kayıt gerekiyor",te.rhr_estimated && "uyku tabanından tahmini"].filter(Boolean).join(" · ")];
    if (k==="hr_live") return ["",Number.isFinite(r.rhr) ? (te.rhr_estimated ? "Tahmini dinlenik " : "Dinlenik ")+r.rhr+" bpm" : ""];
    const est = k==="bb" && energyEstimate(r);
    if (est) return [est.level,est.live ? "tahmini" : "sabah seviyesi, tahmini"];
    if (k==="bb") return [v>=60 ? "Yüksek" : v>=30 ? "Orta" : "Düşük",
      !Number.isFinite(te.bb_current) ? "günün en yükseği" : te.bb_during_sleep>0 ? "uykuda "+te.bb_during_sleep+" puan doldu" : ""];
    if (k==="stress") return [v<=25 ? "Düşük" : v<=50 ? "Orta" : "Yüksek",r.sleep_stress_avg==null ? "" : "gece "+Math.round(r.sleep_stress_avg)];
    if (k==="resp_spo2") return [v>=94 ? "Normal" : v>(s.spo2_warn_threshold ?? 91) ? "İyi" : "Dikkat",r.spo2_min==null ? "" : "en düşük %"+Math.round(r.spo2_min)];
    if (k==="resp") return band ? [own,arNum(band.lo,1)+"–"+arNum(band.hi,1)+" nefes/dk"] : [v<(s.resp_warn_threshold ?? 18) ? "Normal" : "Yüksek",""];
    const today = k==="today_live" && date===getIstanbulTodayIso(), goal = dayGoal(k,r,date);
    return [(today && goals.recovery ? "Toparlanma hedefi" : "Hedef")+" %"+Math.round(100*v/goal),v<goal ? measureText(k,goal-v)+" kaldı" : "tamamlandı"];
  }
  function measureSource(k,r) {
    const te = extras(r), field = {today_live:"steps",hr:"rhr",hr_live:"rhr",resp_spo2:"spo2",resp:"respiration"}[k] || k;
    const list = te.field_sources?.[field]?.s || [k==="today_live" && te.steps_sources?.used || te.source_app || r?.raw_payload?.source_app];
    return [...new Set(list.filter(Boolean).map(s=>s==="all" ? "Health Connect" : activitySourceLabel(s)))].join(" + ") || "Belirtilmemiş";
  }
  const whole = text => text.replace(/ /g,"\u00a0");  // satır sonunda bölünmez
  function dayName(iso,night) {
    const today = getIstanbulTodayIso();
    if (iso===today) return night ? "Dün gece" : "Bugün";
    if (iso===shiftIsoDate(today,-1)) return night ? "Önceki gece" : "Dün";
    return new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",{day:"numeric",month:"long",weekday:"long",...(iso.slice(0,4)!==today.slice(0,4) && {year:"numeric"})});
  }
  const statsHtml = list => list.length ? `<div class="mp-card ${list.length>1 ? "mp-stats" : "mp-rows"}">${list.map(([label,value,note])=>
    `<div><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b>${note ? `<small>${escapeHtml(note)}</small>` : ""}</div>`).join("")}</div>` : "";
  // Gün seçimi olmayan ekranların başlığı (Tansiyon, EKG, VO₂ Maks, Dayanıklılık, Sağlık Yaşı). value ve status HTML'dir, kaçışı çağıran yapar.
  const readHtml = (when,value,side,status,note) => `<div class="mp-read"><p>${escapeHtml(when)}</p><strong class="mp-value">${value}</strong>${
    side ? `<p class="mp-side">${escapeHtml(side[0])}<b>${escapeHtml(side[1])}</b></p>` : ""}
      <p class="mp-status">${status}</p>${note ? `<p class="mp-status">${escapeHtml(note)}</p>` : ""}</div>`;
  const sceneHtml = (kind,value) => `<div class="mp-scene">${scene(kind,value)}</div>`;

  // Seçili günün kalan ölçümleri. Plus ayrıntısında yazan değer Plus üyeye burada yinelenmez.
  function dayFacts(k,r) {
    const te = extras(r), temp = ["Cilt sıcaklığı farkı",r?.skin_temp_deviation," °C"];
    const facts = {
      hrv:[["5 dk tepe",te.hrv_5min_high," ms"]],
      hr:[["Gün içi en düşük",r?.min_hr," bpm"],["Gün içi en yüksek",r?.max_hr," bpm"]],
      ...(!VitalArcPlan.can("biometrics_lab") && {
        stress:[["Dinlenme",te.stress_breakdown?.rest_pct,"%"],["Yüksek stres",te.stress_breakdown?.high_pct,"%"]],
        resp_spo2:[["Gündüz solunumu",te.waking_respiration?.avg," nefes/dk"],temp],
        resp:[["En düşük SpO₂",r?.spo2_min,"%"],temp]
      })
    }[k] || [];
    return statsHtml(facts.filter(([,v])=>Number.isFinite(v)).map(([label,v,unit])=>
      [label,unit==="%" ? "%"+Math.round(v) : (unit===" °C" && v>=0 ? "+" : "")+arNum(v,Number.isInteger(v) ? 0 : 1)+unit]));
  }
  // Dönem görünümünün üç bilgisi: dönemin uçları ve seçili günün bir ayrıntısı.
  function periodFacts(k,rows,dates,date) {
    const r = rowOf(date), te = extras(r), today = getIstanbulTodayIso();
    const note = date===today ? "bugün" : date===shiftIsoDate(today,-1) ? "dün" : dayMonth(date);
    const num = (v,unit="") => Number.isFinite(v) ? arNum(v,Number.isInteger(v) ? 0 : 1)+unit : "—";
    if (k==="today_live") return [
      ...(watch().floors===false ? []
        : [["Kat",Number.isFinite(te.floors?.ascended) ? num(te.floors.ascended)+" / "+(te.floors.goal || 10) : "—",note]]),
      ["Aktif enerji",num(r?.active_kilocalories ?? te.metabolism?.active_kcal," kcal"),Number.isFinite(te.metabolism?.total_kcal) ? "toplam "+arNum(te.metabolism.total_kcal) : note],
      ["Hareket",num(te.metabolism?.active_min," dk"),note]
    ];
    const points = rows.map((r,i)=>({...readMeasure(k,r),date:dates[i]})).filter(p=>Number.isFinite(p.v));
    if (!points.length) return [];
    // Tahmini enerjide günler sabah seviyesiyle (base) karşılaştırılır.
    const low = p => p.base ?? (Number.isFinite(p.lo) ? p.lo : p.v), high = p => p.base ?? (Number.isFinite(p.hi) ? p.hi : p.v);
    const least = points.reduce((a,p)=>low(p)<low(a) ? p : a), most = points.reduce((a,p)=>high(p)>high(a) ? p : a);
    const when = iso => dates.length===7 ? new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",{weekday:"long"}) : dayMonth(iso);
    const text = v => k==="resp" ? num(v) : measureText(k==="hr_live" ? "hr" : k,v);
    const ends = [[k==="sleep" ? "En kısa" : "En düşük",text(low(least)),when(least.date)+(least.base ? " sabahı" : "")],[k==="sleep" ? "En uzun" : "En yüksek",text(high(most)),when(most.date)+(most.base ? " sabahı" : "")]];
    const goal = getUserGoals().sleepH*3600;
    if (k==="resp_spo2" && watch().respiration===false) return ends;
    return [...ends,{
      sleep:["Hedef tutan",points.filter(p=>p.v>=goal).length+" / "+points.length,"gece"],
      hrv:["5 dk tepe",num(te.hrv_5min_high," ms"),note],
      hr:["Gün içi",Number.isFinite(r?.min_hr) && Number.isFinite(r.max_hr) ? r.min_hr+" – "+r.max_hr : "—",note],
      hr_live:["Dinlenik",num(r?.rhr," bpm"),note],
      bb:energyEstimate(r) ? ["Uyanışta","≈"+energyEstimate(r).wake,note] : ["Uykuda şarj",Number.isFinite(te.bb_during_sleep) ? "+"+te.bb_during_sleep : "—",note],
      stress:["Dinlenme",Number.isFinite(te.stress_breakdown?.rest_pct) ? "%"+Math.round(te.stress_breakdown.rest_pct) : "—",note],
      resp_spo2:["Gece solunumu",num(r?.sleep_respiration_avg),note],
      resp:["Gündüz",num(te.waking_respiration?.avg),note],
      floors:["Tırmanış",num(te.floors?.meters_up," m"),note]
    }[k]];
  }
  // Adım ekranının enerji bölümü: son 7 tam günün ortalaması ve seçili günün kaynakları. Kaynaklar toplanmaz.
  function energyHtml(r,date) {
    const kcal = r => ({active:r?.active_kilocalories ?? extras(r).metabolism?.active_kcal,total:extras(r).metabolism?.total_kcal});
    const today = getIstanbulTodayIso(), end = date===today ? shiftIsoDate(today,-1) : date, days = Array.from({length:7},(_,i)=>kcal(rowOf(shiftIsoDate(end,-i))));
    const text = v => Number.isFinite(v) ? arNum(v)+" kcal" : "—";
    const mean = key => { const v = days.map(d=>d[key]).filter(Number.isFinite); return v.length ? Math.round(v.reduce((a,b)=>a+b)/v.length) : null; };
    const list = Object.entries(extras(r).kcal_sources || {}).map(([pkg,v])=>[activitySourceLabel(pkg),text(v?.a),"toplam "+text(v?.t)]);
    if (mean("active")!=null) list.unshift(["7 günlük ortalama",text(mean("active")),mean("total")==null ? "" : "toplam "+text(mean("total"))]);
    return list.length ? `<div class="mp-card"><div class="mp-head"><h3>Aktif enerji</h3></div><div class="mp-rows">${list.map(([name,value,note])=>
      `<div><span>${escapeHtml(name)}${note ? `<small>${escapeHtml(note)}</small>` : ""}</span><b>${escapeHtml(value)}</b></div>`).join("")}</div></div>` : "";
  }
  // Gün görünümünde gece ölçümleri raporla aynı değere, kişinin her zamankine göre okunur.
  const nightField = {sleep:"sleep_seconds",hrv:"hrv_nightly_avg",hr:"rhr"};
  function usualSentence(k,v,usual) {
    const sleep = k==="sleep", diff = Math.round(v)-Math.round(usual);
    return Math.abs(diff)<{sleep:900,hrv:3,hr:2}[k] ? (sleep ? "Her zamanki kadar uyudun." : "Her zamanki gibi.")
      : `Her zamankinden ${whole(measureText(k,Math.abs(diff)))} ${sleep ? (diff>0 ? "uzun" : "kısa")+" uyudun" : diff>0 ? "yüksek" : "düşük"}.`;
  }
  // Değerin altındaki tek cümle: dönem ortalamasından farkı. Hangi ortalama olduğu yazılır.
  function saySentence(k,v,mean,n) {
    if (!Number.isFinite(v) || mean.count<3) return "";
    const sleep = k==="sleep", diff = (sleep ? Math.round(v/60)*60 : Math.round(v))-mean.v;
    const size = whole(k==="stress" ? Math.abs(diff)+" puan" : measureText(k,Math.abs(diff)));
    return Math.abs(diff)<({sleep:600,stress:4}[k] || 2) ? (sleep ? "Ortalaman kadar uyudun." : "Ortalamana çok yakın.")
      : `${n} günlük ortalamandan ${size} ${sleep ? (diff>0 ? "uzun" : "kısa")+" uyudun" : diff>0 ? "yüksek" : "düşük"}.`;
  }
  // Bugün ne yapmalı: Uyku'da yatış saati, Adım'da yürüyüş saati, HRV, nabız ve Vital Enerji'de Bugünün planı.
  // v570 — Enerji düşükken, stres yüksekken ve gece oksijeni düşükken Bugün'deki öneri yazar. Kuralı olmayan ölçümde çıkmaz.
  function todayHtml(k,r,date) {
    if (date!==getIstanbulTodayIso()) return "";
    const box = (head,title,note) => `<section class="mp-card mp-next"><h3>${head}</h3><p>${escapeHtml(title)}</p><small>${escapeHtml(note)}</small></section>`;
    if (k==="sleep") {
      const plan = sleepPlan(state.biometrics || []);
      return plan?.bedtime ? box("Bu gece","En geç yatış "+plan.bedtime,(plan.debtH>=.5 ? `Son ${plan.nights} gecede ${whole(sleepDurShort(plan.debtH*3600))} uyku borcun birikti. ` : "")+
        `Genelde ${plan.wake} gibi kalkıyorsun, böylece ${whole(sleepDurShort(plan.nightMin*60))} uyursun.`) : "";
    }
    const weak = weakMeasureTip(k,readMeasure(k,r).v);
    if (weak && !(k==="bb" && energyEstimate(r))) return box(k==="resp_spo2" ? "Bu gece" : "Bugün",weak[1][0].toLocaleUpperCase("tr-TR")+weak[1].slice(1),weak[0]+".");
    const plan = ["hrv","hr","bb","today_live"].includes(k) && VitalArcTodaySteps.goal();
    // v575 — Tahmini enerji her akşam düştüğü için mola önermez, ama "Düşük" yazarken altında antrenman da önermez.
    if (!plan || (weak && plan.goal && !plan.done)) return "";
    if (k==="today_live" && plan.goal) {
      const best = getTodayStepsData().bestWalk, left = dayGoal(k,r,date)-readMeasure(k,r).v;
      return left>0 && best?.day===date && parseInt(best.hour,10)>=getIstanbulHour() ? box("Bugün","Yürüyüşe en uygun saat "+best.hour,"Hedefine "+measureText(k,left)+" kaldı.") : "";
    }
    return box("Bugün",plan.title,plan.done && plan.goal ? `Bugünkü hedefin tamam, ${plan.min} dk hareket ettin.` : plan.fact);
  }
  // Gün görünümü: o günün ayrıntısı.
  function dayContent(k,r) {
    const box = document.createDocumentFragment();
    const add = html => box.append(document.createRange().createContextualFragment(html));
    if (k==="sleep") {
      const parts = [r.deep_sleep_seconds,r.light_sleep_seconds,r.rem_sleep_seconds,r.awake_seconds].map(n=>Number(n || 0));
      const total = parts.reduce((a,b)=>a+b);
      add(`<section class="mp-card"><div class="mp-head"><h3>Evreler</h3><span>${total ? "Yatakta "+sleepDurShort(total) : ""}</span></div>${total ? sleepBandHtml(...parts)+`<p class="mp-note">Derin ve REM payı %${sleepRestorativePct(r)}</p>` : ""}</section>`);
      box.lastElementChild.append(nightTimeline(r));
    }
    if (k==="bb") add(energyEstimate(r) ? energyRows(r) : `<section class="mp-card">${renderBbBreakdown(r)}</section>`);
    if (k==="hr_live" && !measureSeries(k,r).length) add('<p class="mp-card">Bu gün için saatli ölçüm yok.</p>');
    add(dayFacts(k,r));
    return box;
  }

  // Uyku ekranının gün altı: geceden ayrılan gündüz uykuları ve enerji ölçmeyen saatlerde yaklaşık uyanış seviyesi.
  function sleepRows(r) {
    const clock = iso => sleepClock(sleepTsMs(iso)), energy = morningEnergy(r);
    const list = (extras(r).sleep_insights?.naps || []).map(n=>["Gündüz uykusu",clock(n.start)+" – "+clock(n.end)+" · gece süresine katılmaz",sleepDurShort(n.seconds)]);
    if (energy) list.push(["Sabah enerjisi",energy.from+" tahmini","≈"+energy.v+" · "+energy.level]);
    return rowsHtml(list);
  }
  const rowsHtml = list => list.length ? `<div class="mp-card mp-rows">${list.map(([name,note,value])=>
    `<div><span>${escapeHtml(name)}<small>${escapeHtml(note)}</small></span><b>${escapeHtml(value)}</b></div>`).join("")}</div>` : "";
  // Tahmini enerjinin gerekçesi: sabah seviyesi ve onu değiştirenler.
  function energyRows(r) {
    const points = n => (n<0 ? "−" : "+")+Math.abs(Math.round(n));
    return rowsHtml([["Sabah enerjisi",morningEnergy(r).from+" tahmini","≈"+energyEstimate(r).wake],
      ...energyEstimate(r).parts.map(p=>[p.name,whole(sleepDurShort(p.min*60)),"≈ "+points(p.sum)])]);
  }

  // Günün saatli ölçümleri. x İstanbul gün başından dakikadır; gece yarısını aşan dizi geri dönmez.
  // hr_2min: gün başından bu yana 2 dakikalık dilimler, ölçümsüz dilim null. Eski günlerde yalnız seyrek intraday_hr var.
  function measureSeries(k,r) {
    const te = extras(r), heart = k==="hr" || k==="hr_live";
    if (heart && te.hr_2min?.length) return te.hr_2min.flatMap((y,i)=>y==null ? [] : [{x:i*2,y}]);
    const [list,field] = heart ? [te.intraday_hr,"hr"] : {hrv:[te.hrv_readings,"val"],bb:[te.bb_series,"bb"],stress:[te.stress_series,"stress"]}[k] || [];
    if (!list?.length) return [];
    const minute = p => Number(p.time.slice(0,2))*60+Number(p.time.slice(3)), first = minute(list[0]);
    return list.map(p=>({x:first+(minute(p)-first+1440)%1440,y:p[field]}));
  }
  const pulseRange = r => Number.isFinite(r.min_hr) && Number.isFinite(r.max_hr) ? `Gün içi ${r.min_hr}–${r.max_hr} bpm` : "";
  function drawDay(k,r,points,wide) {
    const te = extras(r), heart = k==="hr" || k==="hr_live", dense = heart && te.hr_2min?.length && points.length>1;
    const css = getComputedStyle(document.getElementById("measureChart")), tone = css.getPropertyValue("--mx").trim(), night = css.getPropertyValue("--mx-blue").trim();
    const clock = min => String(min===1440 && k!=="hrv" ? 24 : Math.floor(min/60)%24).padStart(2,"0")+":"+String(min%60).padStart(2,"0");
    const first = points[0].x, last = points.at(-1).x;
    // Dikte sığmayan etiket eğik yazılır; etiket başına 40 piksel ayrılır.
    const most = wide ? 13 : Math.floor((part("chart").clientWidth-66)/40);
    const step = [15,30,60,120,180,240,360,720].find(min=>Math.floor(last/min)-Math.floor(first/min)<most);
    const sleepArea = {id:"measureSleep",beforeDatasetsDraw({ctx,scales,chartArea:{left,right,top,bottom}}) {
      const si = te.sleep_insights || {}, at = v => scales.x.getPixelForValue((sleepTsMs(v)-Date.parse(r.log_date+"T00:00:00+03:00"))/60000);
      const from = Math.max(left,at(si.sleep_start_gmt)), to = Math.min(right,at(si.sleep_end_gmt));
      if (!(to>from)) return;
      ctx.save();
      ctx.fillStyle = night+"1a";
      ctx.fillRect(from,top,to-from,bottom-top);
      ctx.fillStyle = css.getPropertyValue("--sea-muted");
      ctx.font = "12px "+css.fontFamily;
      if (to-from>52) ctx.fillText("Uyku",from+8,top+16);
      ctx.restore();
    }};
    renderLabChart("measure","measureChart",{
      type:"line",
      plugins:k==="bb" ? [sleepArea] : [],
      data:{datasets:[{
        label:heart ? "Nabız (atım/dk)" : k==="hrv" ? "HRV (ms)" : measures[k].name,
        data:points,borderColor:tone,backgroundColor:tone+"24",hoverBorderColor:tone,hoverBackgroundColor:tone,fill:true,tension:.3,clip:6,
        // Sık noktada çizgi incedir ve 10 dakikadan uzun ölçümsüz aralıkta kesilir.
        ...(dense ? {borderWidth:1.25,spanGaps:10} : {pointRadius:1})
      }]},
      options:{
        responsive:true,maintainAspectRatio:false,
        plugins:{legend:{display:false},tooltip:{callbacks:{
          title:([p])=>(wide ? fmtDateDmy(r.log_date)+" · " : "")+clock(p.parsed.x),
          ...(wide && {label:p=>measureText(k==="hr_live" ? "hr" : k,p.parsed.y),afterLabel:()=>heart ? pulseRange(r) : graphExtras(k,r)})
        }}},
        scales:{
          // Sınırlar adımın katıdır, tek ölçümlü günde de etiketler tam saatte kalır.
          x:{type:"linear",min:Math.floor(first/step)*step,max:(Math.floor(last/step)+1)*step,border:{display:false},ticks:{stepSize:step,callback:clock},grid:{display:false}},
          y:{position:"right",...(heart || k==="hrv" ? {} : {min:0,max:100}),border:{display:false},ticks:{maxTicksLimit:wide ? 6 : 4},grid:{color:"rgba(148,163,184,0.14)"}}
        }
      }
    });
  }
  // Yatay dönem grafiği. Baştaki ölçümsüz günler atılır; başlığa gün sayısı, aralık ve ortalama yazılır.
  function drawWide(k,days) {
    const m = measures[k], rows = days.slice(Math.max(0,days.findIndex(r=>Number.isFinite(readMeasure(k,r).v))));
    const points = rows.map(r=>readMeasure(k,r)), mean = measureMean(k,rows), short = r => fmtDateDmy(r.log_date).slice(0,5);
    const css = getComputedStyle(document.getElementById("measureChart")), color = name => css.getPropertyValue(name).trim();
    const tone = color("--mx"), muted = color("--sea-muted"), s = state.settings || {}, sleep = k==="sleep";
    const [title,range] = part("chart").querySelector(".mp-head").children;
    title.textContent = "Son "+rows.length+(m.night ? " gece" : " gün");
    range.textContent = whole(short(rows[0])+" – "+short(rows.at(-1)))+" · "+whole("ort. "+(mean.count ? measureText(k,mean.v,mean.lo) : "—"));
    const list = pick => rows.map((r,i)=>Number.isFinite(pick(r,points[i])) ? pick(r,points[i]) : null);
    const line = (label,data,more) => ({type:"line",label,data,borderColor:tone,backgroundColor:tone,hoverBorderColor:tone,hoverBackgroundColor:tone,tension:.35,pointRadius:rows.length>31 ? 0 : 3,clip:6,order:-1,...more});
    const dashed = {borderColor:muted,backgroundColor:muted,borderDash:[4,4],borderWidth:1.5,pointRadius:0,pointHoverRadius:0};
    const stages = r => sleepStageRows(Number(r.deep_sleep_seconds || 0),Number(r.light_sleep_seconds || 0),Number(r.rem_sleep_seconds || 0),Number(r.awake_seconds || 0));
    let sets;
    if (sleep) {
      const bar = (label,seconds,fill) => ({label,stack:"gece",data:rows.map(r=>Math.max(0,seconds(r))/3600),backgroundColor:fill,hoverBackgroundColor:fill,borderRadius:4,borderSkipped:"middle",maxBarThickness:26});
      sets = stages({}).slice(0,3).map(([label,,,,,fill],i)=>bar(label,r=>stages(r)[i][1],color(fill.slice(4,-1))));
      // Evre toplamı olmayan gecede süre tek parça çizilir.
      const rest = bar("Evresi yok",r=>Number(r.sleep_seconds || 0)-stages(r)[0][2],"rgba(148,163,184,0.55)");
      if (rest.data.some(h=>h>1/60)) sets.push(rest);
      const goal = getUserGoals().sleepH;
      sets.push(line("Hedef "+sleepDurShort(goal*3600),rows.map(()=>goal),{...dashed,borderWidth:1}));
    } else if (m.kind==="bars") sets = [{label:m.name,data:list((r,p)=>p.v),backgroundColor:tone,hoverBackgroundColor:tone,borderRadius:4,maxBarThickness:26}];
    else if (m.kind==="range") sets = [
      {label:"Gün aralığı",data:points.map(p=>p.lo<=p.hi ? [p.lo,p.hi] : null),backgroundColor:tone+"59",hoverBackgroundColor:tone+"8c",borderSkipped:false,borderRadius:6,maxBarThickness:12},
      line({bb:"Son değer",hr_live:"Dinlenik nabız"}[k] || "Ortalama",list((r,p)=>p.dot),{showLine:false})
    ];
    else sets = [line(m.name,list((r,p)=>p.v),{backgroundColor:tone+"24",fill:true})];
    const base = Number(s.base_rhr ?? 46), warn = Number(s.spo2_warn_threshold ?? 91);
    const [name,pick,axis] = {
      hrv:["7 gün ort.",r=>r.hrv_weekly_avg],
      hr:["Kişisel baz "+base,()=>base],
      stress:["Gece uyku stresi",r=>r.sleep_stress_avg],
      resp_spo2:watch().respiration===false ? ["Uyarı eşiği %"+warn,()=>warn] : ["Gece solunumu (nefes/dk)",r=>r.sleep_respiration_avg,"y1"],
      today_live:["Aktif enerji (kcal)",r=>r.active_kilocalories ?? extras(r).metabolism?.active_kcal,"y1"],
      floors:["Tırmanış (m)",r=>extras(r).floors?.meters_up,"y1"]
    }[k] || [];
    if (name) sets.push(line(name,list(pick),{...dashed,...(axis && {yAxisID:axis})}));
    const [min,max] = sleep ? [0] : measureScale(k,[...points.flatMap(p=>[p.v,p.lo,p.hi,p.dot]),...(name && !axis ? list(pick) : [])]);
    const read = r => {
      const {v,lo} = readMeasure(k,r);
      if (!Number.isFinite(v)) return ["Kayıt yok"];
      if (k==="hr") return [measureText(k,v),(extras(r).rhr_estimated ? "Tahmini dinlenik" : "Dinlenik")+" nabız · Kişisel baz "+base,pulseRange(r)];
      if (!sleep) return [measureText(k,v,lo),k==="hr_live" ? measureStatus(k,r,v)[1] : graphExtras(k,r)];
      const si = extras(r).sleep_insights || {}, bed = sleepClock(sleepTsMs(si.sleep_start_gmt)), wake = sleepClock(sleepTsMs(si.sleep_end_gmt));
      return [sleepDurShort(v),[r.sleep_score!=null && (scoreEstimated() ? "Tahmini puan " : "Puan ")+r.sleep_score,bed && wake && bed+" – "+wake].filter(Boolean).join(" · "),
        stages(r).filter(([,v])=>v>0).map(([name,v])=>name+" "+sleepDurShort(v)).join(" · ")];
    };
    renderLabChart("measure","measureChart",{
      type:m.kind==="line" ? "line" : "bar",
      data:{labels:rows.map(short),datasets:sets},
      options:{
        responsive:true,maintainAspectRatio:false,
        plugins:{legend:{labels:{boxWidth:12,sort:(a,b)=>a.datasetIndex-b.datasetIndex}},tooltip:{callbacks:{title:([p])=>fmtDateDmy(rows[p.dataIndex].log_date),beforeBody:([p])=>read(rows[p.dataIndex]),label:()=>null}}},
        scales:{
          x:{stacked:sleep,border:{display:false},grid:{display:false},ticks:{maxRotation:0,autoSkipPadding:10}},
          y:{stacked:sleep,beginAtZero:m.kind==="bars",suggestedMin:min,suggestedMax:max,border:{display:false},grid:{color:"rgba(148,163,184,0.14)"},ticks:sleep ? {stepSize:2,callback:v=>v+" sa"} : {maxTicksLimit:7}},
          ...(axis && {y1:{position:"right",beginAtZero:true,border:{display:false},grid:{display:false},ticks:{maxTicksLimit:6}}})
        }
      }
    });
  }

  // Dik dönem grafiği. Parmağın seçtiği gün `update` ile işaretlenir, çizim yenilenmez.
  function plotMeasure(card,k,rows,dates,band) {
    const n = dates.length, m = measures[k], points = rows.map(r=>readMeasure(k,r)), goal = measureGoal(k,rows);
    const seen = i => Number.isFinite(points[i]?.v);
    const [low,high] = measureScale(k,[...points.flatMap(p=>[p.v,p.lo,p.hi,p.dot]),band?.lo,band?.hi,goal]);
    const x = i => 100*(i+.5)/n, y = v => 100*(high-v)/(high-low);
    const bar = (from,to,fill="") => `<i style="top:${y(to)}%;height:${y(from)-y(to)}%${fill}"></i>`;
    const marks = points.map((p,i)=>{
      let body = "";
      if (k==="sleep" && p.v>0) {
        let from = 0;
        for (const [seconds,stage] of [[rows[i].deep_sleep_seconds,"deep"],[rows[i].rem_sleep_seconds,"rem"],[rows[i].light_sleep_seconds,"light"],[p.v,"rest"]]) {
          const to = Math.min(p.v,from+(seconds || 0));
          if (to-from>60) body += bar(from,to,";background:var(--sl-"+stage+")");
          from = to;
        }
      } else if (m.kind==="bars" && p.v>0) body = bar(0,p.v);
      else if (p.lo<=p.hi) body = bar(p.lo,p.hi);
      if (Number.isFinite(p.dot)) body += `<u style="top:${y(p.dot)}%"></u>`;
      return body && `<b data-i="${i}"${seen(i-1) || seen(i+1) ? "" : ' class="solo"'} style="left:${100*i/n}%">${body}</b>`;
    }).join("");
    // Eksik günde çizgi kesilir.
    const path = m.kind!=="line" ? "" : points.map((p,i)=>{
      if (!seen(i)) return "";
      const at = j => seen(j) && [x(j),y(points[j].v)], [px,py] = at(i), b = at(i-1);
      if (!b) return `M${px} ${py}`;
      const a = at(i-2) || b, c = at(i+1) || [px,py];
      return `C${b[0]+(px-a[0])/6} ${b[1]+(py-a[1])/6} ${px-(c[0]-b[0])/6} ${py-(c[1]-b[1])/6} ${px} ${py}`;
    }).join("");
    const axis = (v,i) => k==="sleep" ? arNum(v/3600,v%3600 ? 1 : 0)+(i ? "" : " sa") : v>=1000 ? arNum(v/1000,v%1000 ? 1 : 0)+" b" : arNum(v,Number.isInteger(v) ? 0 : 1);
    const label = (iso,i) => n<8 ? AR_WD.format(new Date(iso+"T12:00:00Z")) : n<15 ? Number(iso.slice(8)) : n<46 ? ((n-1-i)%7 ? "" : dayMonth(iso))
      : iso.endsWith("-01") && (n<200 || iso.slice(5,7)%2) ? new Date(iso+"T12:00:00").toLocaleDateString("tr-TR",{month:"short"}) : "";
    const draw = card.querySelector(".mp-draw"), input = card.querySelector("input"), legend = card.querySelector(".mp-legend");
    draw.style.setProperty("--n",n);
    draw.parentNode.dataset.kind = m.kind;
    draw.classList.toggle("many",n>14);
    draw.innerHTML = points.some(p=>Number.isFinite(p.v)) ? `<div class="mp-grid">${[high,(high+low)/2,low].map((v,i)=>`<span style="top:${y(v)}%">${axis(v,i)}</span>`).join("")}
      ${band ? `<em class="mp-band" style="top:${y(band.hi)}%;height:${Math.max(1,y(band.lo)-y(band.hi))}%"></em>` : ""}<s></s>${marks}
      ${path && `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${path}"/></svg>`}
      ${goal ? `<em class="mp-goal" style="top:${y(goal)}%"></em>` : ""}</div>
      <div class="mp-ticks">${dates.map((iso,i)=>label(iso,i) && `<span${n<=14 ? ` data-i="${i}"` : ""} style="left:${x(i)}%">${label(iso,i)}</span>`).join("")}</div>`
      : `<p class="mp-none">Bu aralıkta ölçüm yok.</p>`;
    const key = (text,cls,fill="var(--mx)") => `<span><i class="${cls}" style="background:${fill}"></i>${text}</span>`;
    legend.innerHTML = !draw.querySelector(".mp-grid") ? "" : [
      ...(k==="sleep" ? [key("Derin","","var(--sl-deep)"),key("REM","","var(--sl-rem)"),key("Hafif","","var(--sl-light)")] : []),
      ...(k==="bb" || k==="hr_live" ? [key("Gün aralığı","mp-bar"),key(k==="bb" ? "Son değer" : "Dinlenik nabız","")] : []),
      ...(k==="resp_spo2" ? [key("En düşük – ortalama","mp-bar")] : []),
      ...(band ? [key("Kişisel aralık · "+band.from,"mp-area")] : []),
      ...(goal ? [`<span class="mp-dash">hedef ${k==="sleep" ? sleepDurShort(goal) : measureText(k,goal)}</span>`] : [])
    ].join("");
    input.max = n-1;
    input.style.setProperty("--n",n);
    input.setAttribute("aria-label",m.name+" günü");
    return i => {
      input.value = i;
      input.setAttribute("aria-valuetext",dayName(dates[i],m.night)+" · "+measureText(k,points[i].v,points[i].lo));
      draw.style.setProperty("--x",x(i)+"%");
      draw.querySelectorAll("[data-i]").forEach(el=>el.classList.toggle("on",Number(el.dataset.i)===i));
    };
  }

  // Aynı günlerin ikinci ölçümü. Dönen işlev seçilen günü işaretler ve değerini başlığa yazar.
  function plotPair(card,k,dates) {
    const rows = dates.map(rowOf), mark = plotMeasure(card,k,rows,dates,measureBand(k,rows,dates.at(-1)));
    const [name,value] = card.querySelector(".mp-head").children;
    name.textContent = measures[k].name;
    return i => { mark(i); const p = readMeasure(k,rows[i]); value.textContent = measureText(k,p.v,p.lo); };
  }

  // v556 — Başlığın altındaki arka plan çizimi seçili günün değerinden hesaplanır. Koordinatlar 384×150'dir ve kutuya esner,
  // çizgi ile nokta kalınlığı pikseldir. Dolgular alttaki kartın arkasına (LOW) kadar iner.
  // ref kişinin aralığıdır; place değerin aralık ortasına uzaklığıdır, dar aralıkta fark abartılmaz.
  const scene = (()=>{
    const W = 384, H = 150, LOW = 180, at = n => Math.round(n*10)/10, clamp = (v,lo=0,hi=1) => Math.min(hi,Math.max(lo,v));
    const place = (v,[lo,hi],least) => (v-(lo+hi)/2)/Math.max(hi-lo,least), bump = (t,mid,wide) => Math.exp(-(((t-mid)/wide)**2));
    const ease = (x,from,to) => { const t = clamp((x-from)/(to-from)); return t*t*(3-2*t); };
    const points = (y,n=192,from=0,to=1) => Array.from({length:n+1},(_,i)=>{ const x = from+(to-from)*i/n; return at(x*W)+" "+at(y(x)); });
    const line = (p,opacity,width=2) => `<path d="M${p.join("L")}" stroke-opacity="${at(opacity*10)/10}" stroke-width="${width}"/>`;
    const fill = (p,opacity,tone="currentColor") => `<path d="M0 ${LOW}L${p.join("L")}L${p.at(-1).split(" ")[0]} ${LOW}Z" fill="${tone}" fill-opacity="${at(opacity*10)/10}" stroke="none"/>`;
    const dot = (x,y,width,opacity=1) => `<path class="mp-dot" d="M${at(x*W)} ${at(y)}h.01" stroke-opacity="${opacity}" stroke-width="${width}"/>`;
    const draw = {
      // Ay uyku süresi kadar yol alır, çentik hedeftir, ay üstüne gelince çizilmez. Tepeler o gecenin hafif, REM ve derin dakikalarıdır.
      sleep({min,goal,light,rem,deep}) {
        const to = p => .05+.9*p, end = to(clamp(.7*min/goal,.1)), arc = x => 128-104*Math.sin(Math.PI*(x-.05)/.9);
        const hill = (height,shift,f,opacity,tone) => height ? fill(points(x=>{
          const rest = 1-ease(x,end-.13,end+.02);
          return LOW-rest*(LOW-H+Math.min(height,118)*(.62+.38*Math.sin(x*f+shift))*ease(x,-.06,.1));
        }),opacity,tone) : "";
        const x = at(to(.7)*W), y = arc(to(.7));
        return hill(light*.33,.4,9,.2,"var(--sl-light)")+hill(rem*.62,2.2,12,.26,"var(--sl-rem)")+hill(deep*.6,4.1,15,.34,"var(--sl-deep)")
          +line(points(arc,48,.05,.95),.16,1.5)+line(points(arc,48,.05,end),.55)
          +(Math.abs(end*W-x)<15 ? "" : `<path class="mp-dot" d="M${x-4} ${at(y+10)}L${x+4} ${at(y-10)}" stroke="var(--sea-ink)" stroke-opacity=".75" stroke-width="1.8"/>`)
          +dot(end,arc(end),30,.14)+dot(end,arc(end),13,.95);
      },
      // Vuruşlar nabız hızlandıkça sıklaşır. Gün içi ekranında soldan sağa günün en düşüğünden en yükseğine çıkar.
      pulse({bpm,ref=[54,66],lo,hi}) {
        const n = clamp(3.6+1.7*place(bpm,ref,4),1.7,8), beats = lo ? x => (lo*x+(hi-lo)*x*x/2)/20 : x => n*x;
        const p = points(x=>{ const t = (beats(x)+.42)%1; return H-26-62*bump(t,.2,.085)-20*bump(t,.46,.1)-6*bump(t,.7,.14); });
        return fill(p,.1)+line(p,.42);
      },
      // Kaydın ortalama hızında EKG izi. Düzensiz ritimde aralıklar eşit değildir ve P tepesi yoktur.
      ecg({bpm,uneven}) {
        const n = clamp(2.2+.07*(bpm-40),1.6,7), gaps = uneven ? [.85,1.3,.75,1.1,.9,1.4,.75] : [1];
        let from = -.3, i = 0;
        return line(points(x=>{
          while (x*n-from>=gaps[i%gaps.length]) from += gaps[i++%gaps.length];
          const t = x*n-from;
          return 100-(uneven ? 0 : 9*bump(t,.24,.035))+12*bump(t,.36,.012)-78*bump(t,.39,.013)+20*bump(t,.425,.014)-17*bump(t,.62,.05);
        },768),.42);
      },
      // Şerit ne kadar açıksa vuruşlar arası esneklik o kadar yüksektir.
      hrv({ms,ref}) {
        const t = clamp(.5+.9*place(ms,ref,10));
        return [-2,-1,1,2,0].map(k=>line(points(x=>82+(12+10*t)*Math.sin(7.2*x+.4)+k*(2+17*t)*(.45+.55*Math.sin(4.4*x+.9)**2)),k ? .26 : .6,k ? 1.6 : 2.2)).join("");
      },
      // Düşük streste dalga uzun ve sakindir, stres arttıkça sıklaşır ve büyür.
      stress({v}) {
        const t = clamp(v/100), k = Math.max(0,t-.15), f = 7+30*t;
        const p = points(x=>106-9*Math.sin(6*x+.6)-k*(84*Math.abs(Math.sin(x*f*.62+1.1))**1.5*(.62+.38*Math.sin(7*x))+30*Math.sin(x*f*1.5)*Math.sin(11*x+2)));
        return fill(p,.08+.12*t)+line(p,.34+.3*t);
      },
      // Dolu yükseklik değerdir (0–1).
      level({p}) {
        const wave = (size,f,shift) => points(x=>H-10-122*clamp(p)+size*Math.sin(x*f+shift)), top = wave(4.5,7,.3);
        return fill(wave(5,8,2.4),.1)+fill(top,.14)+line(top,.6);
      },
      // Işık hedefin ne kadarı bittiyse oraya kadar gider.
      path({p}) {
        const end = clamp(p,.02), y = x => 118-66*x-13*Math.sin(8.6*x+.5), way = points(y,96,0,end);
        return fill(way,.16)+line(points(y,96),.18)+line(way,.7,2.6)+dot(Math.min(end,.977),y(end),12);
      },
      // Dalga sayısı dakikadaki nefes, dolu yükseklik SpO₂. Ölçülmeyen değer orta yerde kalır.
      breath({rate,spo2,ref=[13,17]}) {
        const n = clamp(3+2*place(rate ?? (ref[0]+ref[1])/2,ref,2.5),1.4,5.5), top = 116-52*clamp(((spo2 ?? 95)-86)/13);
        const p = points(x=>top-17*Math.sin(2*Math.PI*n*x-1.2));
        return fill(p,.13)+line(p,.5);
      },
      // Dalganın tepesi büyük, altı küçük tansiyondur; kesikli çizgiler iki değerin yeridir.
      pressure({sys,dia}) {
        const y = v => at(H-4-138*(clamp(v,60,170)-60)/110), low = y(dia), high = y(sys);
        const p = points(x=>{ const t = (3.1*x+.1)%1; return low-(low-high)*Math.min(1,bump(t,.24,.12)+.42*bump(t,.55,.14)); });
        return fill(p,.12)+line(p,.55)+[high,low].map(y=>`<path d="M0 ${y}H${W}" stroke-opacity=".3" stroke-width="1.2" stroke-dasharray="2 6"/>`).join("");
      }
    };
    return (kind,value) => `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${draw[kind](value)}</svg>`;
  })();
  // Çizimin girdisi başlıktaki değer ile durum satırındaki hedef ya da aralıktır.
  function dayScene(k,r,date,band) {
    const {v,lo} = readMeasure(k,r), minutes = stage => (r[stage+"_sleep_seconds"] || 0)/60;
    if (!Number.isFinite(v)) return "";
    if (k==="sleep") return scene("sleep",{min:v/60,goal:getUserGoals().sleepH*60,light:minutes("light"),rem:minutes("rem"),deep:minutes("deep")});
    if (k==="hrv") return scene("hrv",{ms:v,ref:[hrvRange(r).low,hrvRange(r).high]});
    if (k==="hr") return scene("pulse",{bpm:v,ref:band ? [band.lo,band.hi] : undefined});
    if (k==="hr_live") return scene("pulse",{lo,hi:v});
    if (k==="bb") return scene("level",{p:v/100});
    if (k==="stress") return scene("stress",{v});
    if (k==="today_live" || k==="floors") return scene("path",{p:v/dayGoal(k,r,date)});
    const own = measureBand("resp",[],sheet.dataset.end);
    return scene("breath",{rate:graphValue("resp",r),spo2:graphValue("resp_spo2",r),ref:own ? [own.lo,own.hi] : undefined});
  }

  function startMeasure(key,date) {
    const d = sheet.dataset, known = Object.hasOwn(measures,key), rows = state.biometrics || [], week = days(rows), seen = k => week.some(r=>Number.isFinite(graphValue(k,r)));
    // Son bir haftada oksijen yok, solunum varsa solunum açılır.
    if (key==="resp_spo2" && !seen(key) && seen("resp")) key = "resp";
    for (const id of ["period","read","chart","pair","perm","today","rows","source"]) part(id).hidden = !known;
    part("scene").hidden = part("more").hidden = true;
    part("more").open = false;
    Object.assign(d,{key,period:"",date:"",end:"",pair:""});
    if (!known) return;
    const m = measures[key], today = getIstanbulTodayIso();
    // Bugün'deki dinlenik nabız son gecenin kaydındandır; ekran aynı değerle açılır.
    const night = key==="hr" && nightRecord(rows);
    date ||= (Number.isFinite(night?.rhr) ? night : rows.find(r=>Number.isFinite(readMeasure(key,r).v)))?.log_date || today;
    // Gün görünümünde çizim yoksa (saatli ölçüm yok ya da Plus'ta) haftalık grafikle açılır.
    const day = m.day && !m.opens && (key==="sleep" || key==="bb" || VitalArcPlan.can("biometrics_lab") && measureSeries(key,rowOf(date)).length);
    Object.assign(d,{period:day ? "day" : "7",date,end:date>shiftIsoDate(today,-7) ? today : date});
    part("perm").dataset.hcPerm = m.perm || "";
    window.VitalArcHcDiag?.renderPermHosts?.(part("content"));
    part("more").hidden = ["hr_live","floors"].includes(key);
    // Yatış saatinin etkisi Plus'ta hesaplanır; Temel üyenin uyku satırı onu anmaz.
    const plus = VitalArcPlan.can("biometrics_lab"), [,title,note] = plus || key==="sleep" ? reasons[key] || [] : [];
    part("rows").innerHTML = title ? `<div class="mp-card mp-rows"><button type="button" data-measure-row="why"><span>${title}<small>${plus ? note : "Adım ve uyku ritmin"}</small></span><i aria-hidden="true">›</i></button></div>` : "";
  }

  function drawMeasure() {
    const d = sheet.dataset, k = d.key, m = measures[k], day = d.period==="day", n = day ? 7 : Number(d.period);
    const today = getIstanbulTodayIso(), lab = VitalArcPlan.can("biometrics_lab"), locked = !lab && (k==="hr_live" || k==="floors");
    const dates = Array.from({length:n},(_,i)=>shiftIsoDate(day ? d.date : d.end,i+1-n)), rows = dates.map(rowOf);
    const band = measureBand(k,rows,d.end), mean = measureMean(k,rows);
    const card = part("chart"), head = card.querySelector(".mp-head"), wrap = document.getElementById("measureChart").parentNode, wide = Boolean(head.closest(".va-wide"));
    const points = day && lab ? measureSeries(k,rows[n-1]) : [];
    part("title").textContent = k==="resp_spo2" && watch().respiration===false ? "Pulse Ox" : m.name;

    const bar = part("period"), list = [...(m.day ? ["day"] : []),...(VitalArcPlan.can("history_extended") ? ["7","30","90"] : ["7","14"])];
    if (bar.dataset.list!==list.join()) {
      bar.dataset.list = list.join();
      bar.innerHTML = list.map(p=>`<button type="button" data-period="${p}">${p==="day" ? "Gün" : p+" gün"}</button>`).join("");
    }
    bar.hidden = locked;
    bar.querySelectorAll("button").forEach(b=>{
      b.setAttribute("aria-pressed",String(b.dataset.period===d.period));
      b.disabled = wide && b.dataset.period==="day" && !measureSeries(k,rowOf(d.date)).length;
    });

    const other = [m.pair,"hr","sleep","hrv","today_live"].find(p=>p!==k && rows.some(r=>Number.isFinite(readMeasure(p,r).v)));
    const pair = part("pair"), paired = Boolean(d.pair && other && !day);
    pair.hidden = !paired;
    // Karşılaştırmada iki grafik bir arada görünsün diye çizim kapanır. Ölçümsüz günde yeri boş kalır, grafik parmağın altında oynamaz.
    part("scene").hidden = paired || !rows.some(r=>Number.isFinite(readMeasure(k,r).v));
    pair.dataset.key = other || "";

    card.hidden = locked || (day && !points.length);
    wrap.hidden = !day && !wide;
    card.querySelector(".mp-plot").hidden = card.querySelector(".mp-legend").hidden = day;
    head.querySelector(".va-wide-btn").hidden = !lab || (!day && mean.count<2);
    head.children[0].textContent = day ? (k==="hrv" ? "Gece boyunca" : "Gün içinde") : "Son "+n+(m.night ? " gece" : " gün");
    head.children[1].textContent = "";
    const updates = [];
    if (points.length) drawDay(k,rows[n-1],points,wide);
    else if (wide) drawWide(k,dates.map((log_date,i)=>rows[i] || {log_date}));
    else if (!day && !locked) {
      updates.push(plotMeasure(card,k,rows,dates,band));
      if (paired) updates.push(plotPair(pair,other,dates));
    }

    const show = date => {
      const r = rowOf(date), te = extras(r), {v,lo} = readMeasure(k,r), si = te.sleep_insights || {}, last = te.bb_series?.at(-1);
      const bed = k==="sleep" && sleepClock(sleepTsMs(si.sleep_start_gmt)), wake = sleepClock(sleepTsMs(si.sleep_end_gmt));
      const time = !day ? "" : bed && wake ? bed+" – "+wake : k==="bb" && last && last.bb===v ? last.time : "";
      part("date").textContent = [dayName(date,m.night),time].filter(Boolean).join(" · ");
      part("value").innerHTML = k==="today_live" && Number.isFinite(v) ? arNum(v)
        : escapeHtml(measureText(k,v,lo)).replace(/ (sa|dk|bpm|ms|kat|nefes\/dk|\/ 100)(?= |$)/g,"<small> $1</small>");
      const usual = day && nightField[k] && Number.isFinite(v) ? usualValue(nightField[k],date) : null;
      const [label,value] = day && k==="sleep" ? [scoreEstimated() ? "Tahmini puan" : "Puan",r?.sleep_score ?? "—"]
        : day && k==="bb" && Number.isFinite(te.bb_at_wake) ? ["Uyanışta",te.bb_at_wake]
        : day && k==="bb" && energyEstimate(r) ? ["Uyanışta","≈"+energyEstimate(r).wake]
        : usual ? ["Her zamanki",measureText(k,usual)]
        : [n+" gün ort.",!mean.count ? "—" : k==="today_live" ? arNum(mean.v) : measureText(k,mean.v,mean.lo)];
      const side = part("side");
      side.innerHTML = label+"<b>"+value+"</b>";
      side.title = label==="Tahmini puan" ? "Saatin kendi uyku puanı Health Connect'e yazılmıyor; bu puan süre, evre ve uyanıklıktan hesaplanan bir tahmindir." : "";
      const [word,note] = measureStatus(k,r,v,band,date,day);
      part("status").innerHTML = [word && "<b>"+word+"</b>",note].filter(Boolean).join(" · ");
      part("say").hidden = !m.day || ["hr_live","bb"].includes(k);
      part("say").textContent = part("say").hidden ? "" : usual ? usualSentence(k,v,usual) : saySentence(k,v,mean,n);
      part("scene").innerHTML = dayScene(k,r,date,band);
      const first = state.biometrics?.at(-1)?.log_date;
      Object.assign(part("pick"),{min:first || "",max:today,value:date});
      sheet.querySelectorAll("[data-measure-step]").forEach(b=>{ b.disabled = b.dataset.measureStep==="1" ? date>=today : !(date>first); });
      part("day").innerHTML = day || locked ? "" : statsHtml(periodFacts(k,rows,dates,date))+(m.day ? "" : dayFacts(k,r))+(k==="today_live" ? energyHtml(r,date) : "");
      if (day && Number.isFinite(v)) part("day").append(dayContent(k,r));
      if (day && k==="sleep") part("day").insertAdjacentHTML("beforeend",sleepRows(r));
      part("today").innerHTML = locked ? "" : todayHtml(k,r,date);
      part("source").textContent = (k==="bb" && energyEstimate(r) ? "VitalArc tahmini · " : "")+"Kaynak: "+measureSource(k,r);
      renderMeasureLab(date);
      // Karşılaştırma düğmesi grafiğin başlığında, grafik yoksa günün ilk kartında, açıkken ikinci grafiğin başlığında durur.
      const place = (paired ? pair : card.hidden ? part("day") : card).querySelector(".mp-head");
      pairButton.textContent = paired ? "Kapat" : "Karşılaştır ›";
      pairButton.setAttribute("aria-label",paired ? "Karşılaştırmayı kapat" : "Başka ölçümle karşılaştır");
      if (!place || !other || locked) pairButton.remove();
      else if (pairButton.parentNode!==place) place.insertBefore(pairButton,place.querySelector(".va-wide-btn"));
    };
    const pick = i => { d.date = dates[i]; updates.forEach(update=>update(i)); show(dates[i]); };
    for (const box of [card,pair]) box.querySelector("input").oninput = ev => pick(ev.target.valueAsNumber);
    updates.forEach(update=>update(dates.indexOf(d.date)));
    show(d.date);
  }

  // Gün aralığın dışına çıkınca aralık bir dönem kayar.
  function redraw() {
    const d = sheet.dataset, n = d.period==="day" ? 7 : Number(d.period);
    if (d.date>d.end) d.end = d.period==="day" ? d.date : [getIstanbulTodayIso(),shiftIsoDate(d.date,n-1)].sort()[0];
    else if (d.date<=shiftIsoDate(d.end,-n)) d.end = d.date;
    renderMeasureDetail();
  }
  part("pick").addEventListener("change",ev=>{
    if (!ev.target.value || !ev.target.validity.valid) return;
    sheet.dataset.date = ev.target.value;
    redraw();
  });
  sheet.addEventListener("click",ev=>{
    const button = ev.target.closest("button"), d = sheet.dataset;
    if (!ev.target.closest("#measure-more")) part("more").open = false;
    if (!button) return;
    const {period,measureStep:step,measureRow:row} = button.dataset;
    if (row==="why") return VitalArcHealthDetail.open(reasons[d.key][0],d.date);
    if (row==="pin") {
      sheet.close();
      return VitalArcHomeLayout.pinVital(d.key==="resp" ? "resp_spo2" : d.key);
    }
    if (row==="pair") {
      d.pair = d.pair && d.period!=="day" ? "" : "1";
      if (d.period==="day") d.period = "7";
    } else if (period) d.period = period;
    else if (step) d.date = shiftIsoDate(d.date,Number(step));
    else return;
    redraw();
    if (row==="pair") pairButton.focus({preventScroll:true});
    if (row==="pair" && d.pair) sheet.scrollTo({top:0});
  });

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
    pdf.textContent = "PDF için arşivi aç · "+(Number(period.value) || 30)+" gün";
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
    const sources = [
      ["Uyku", data?.sleep_seconds], ["Nabız", data?.rhr], ["HRV", data?.hrv_nightly_avg],
      ["Antrenman", state.activities?.[0]?.start_time_local],
    ];
    const label = state.integration?.ai_allowed === false ? "YZ erişimi kapalı" : p.can("ai_coach") ? "Günlük özet ve Koç sohbeti" : p.can("daily_ai") ? "Günlük özet" : "YZ Koçu kapalı";
    const tone = state.settings?.onboarding_survey?.tone;
    const [style,sample] = ({brief:["Kısa ve net","Bu hafta daha uzun yürüdün."],detailed:["Detaylı","Bu haftanın kayıtlı yürüyüş süresi geçen haftanın aynı günlerinden daha uzun."],motivating:["Motive edici","Bu hafta yürüyüşe daha fazla zaman ayırdın. Bu ilerlemeyi kutla!"]})[["brief","detailed","motivating"].includes(tone) ? tone : "default"] || ["Üslup seç","Bu hafta yürüyüş süren geçen haftaya göre arttı."];
    coach.innerHTML = `<b>${p.tierLabel(p.getTier())} · ${label}</b>
      ${p.can("daily_ai") && state.integration?.ai_allowed !== false ? `<p>${style} · Örnek</p><p>${sample}</p>
        <button type="button" class="fa-link" data-ob-open="tone">Koç üslubunu düzenle</button>
        <details><summary>Örnek ve veriler</summary>
        <p>Son kayıtlardaki veriler</p>
        ${sources.map(([name, value]) => `<div>${name} · ${value == null ? "Veri yok" : "Kayıt var"}</div>`).join("")}
        <button type="button" class="fa-link" data-fa-daily>Günlük özet ayarları</button></details>` : ""}`;
  }
  document.getElementById("fa-coach").addEventListener("click", (ev) => {
    if (ev.target.hasAttribute("data-fa-daily")) {
      window.openSettingsTarget("inp-notif-time", "center");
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
  return { authenticate, reset, active, startMeasure, drawMeasure, dayName, statsHtml, readHtml, sceneHtml, measureSource, plotPair, preference, week, trend, shape, icon, value, renderAccount, finishNameEdit, genderSkipped, syncContext, isBeta: isBetaPath };
})();
