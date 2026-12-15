/* VitalArc — Burç Kartı & Geçen Yaşın Raporu
 * Pro → altın madalyon, Plus → gümüş madalyon (Temel planda burç gösterilmez).
 * Rapor tüm planlarda açılır: şerit rozetindeki karttan veya doğum günü etiketinden.
 */
(function () {
  "use strict";

  const esc = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const fmtNum = (n, digits = 0) => {
    if (n == null || !Number.isFinite(Number(n))) return "--";
    return Number(n).toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  };

  const fmtDateTr = (iso) => window.GarminProfile?.formatBirthDateTr?.(iso) || iso || "";

  const ACTIVITY_TYPE_TR = {
    running: "Koşu",
    walking: "Yürüyüş",
    cycling: "Bisiklet",
    strength_training: "Kuvvet",
    swimming: "Yüzme",
    hiking: "Doğa yürüyüşü",
    yoga: "Yoga",
    cardio: "Kardiyo",
  };

  let _lastCard = null;

  function getSettings() {
    return window.__VA_SETTINGS || null;
  }

  function show(id) {
    document.getElementById(id)?.classList.remove("hidden");
  }

  function hide(id) {
    document.getElementById(id)?.classList.add("hidden");
  }

  function closeAll() {
    hide("zodiac-card-modal");
    hide("age-report-modal");
  }

  // ── Burç Kartı ──
  function openCard(opts) {
    const settings = getSettings();
    const state = opts || window.VitalArcPlan?.getZodiacBadgeState?.() || null;
    const sign = state?.sign || window.GarminProfile?.getZodiacBadge?.(settings);
    const metal = state?.metal || "gold";
    const bodyEl = document.getElementById("zodiac-card-body");
    if (!sign || !bodyEl) return;
    _lastCard = { sign, metal };

    const ageInfo = window.GarminProfile?.getAgeInfo?.(settings) || null;
    const tierWord = metal === "gold" ? "Pro · Altın" : "Plus · Gümüş";
    let ageLine = "";
    if (ageInfo) {
      ageLine = ageInfo.isBirthday
        ? `<div class="zodiac-card-birthday">Bugün doğum günün — ${esc(ageInfo.age)} yaşına girdin!</div>`
        : `<div class="zodiac-card-meta mono">${esc(ageInfo.age)} yaş · yeni yaşına ${esc(ageInfo.daysToNext)} gün</div>`;
    }

    bodyEl.innerHTML = `
      <div class="zodiac-card-inner is-${esc(metal)}">
        <div class="zodiac-card-medal">${window.GarminProfile.zodiacMedallionSvg(sign, metal)}</div>
        <div class="zodiac-card-name">${esc(sign.name)}</div>
        <div class="zodiac-card-range mono">${esc(sign.range)}</div>
        ${settings?.birth_date ? `<div class="zodiac-card-meta mono">Doğum tarihi · ${esc(fmtDateTr(settings.birth_date))}</div>` : ""}
        ${ageLine}
        <div class="zodiac-card-tier mono">${esc(tierWord)} madalyon</div>
        <div class="zodiac-card-actions">
          <button type="button" class="btn btn-primary btn-sm" data-zodiac-action="report">Geçen yaşın raporu</button>
          <button type="button" class="btn btn-sm" data-zodiac-action="plan">Plan detayları</button>
        </div>
        <p class="zodiac-card-note">Burç simgesi yalnızca kişiselleştirme amaçlıdır; sağlık önerilerini etkilemez.</p>
      </div>`;
    show("zodiac-card-modal");
  }

  // ── Geçen Yaşın Raporu ──
  function tile(label, value, sub) {
    return `<div class="age-tile"><div class="age-tile-val">${value}</div><div class="age-tile-lbl">${esc(label)}</div>${
      sub ? `<div class="age-tile-sub mono">${sub}</div>` : ""
    }</div>`;
  }

  function trend(start, end, unit, lowerIsBetter) {
    if (start == null || end == null) return null;
    const diff = Number(end) - Number(start);
    const good = lowerIsBetter ? diff < 0 : diff > 0;
    const cls = diff === 0 ? "" : good ? "is-good" : "is-warn";
    const arrow = diff === 0 ? "→" : diff > 0 ? "↑" : "↓";
    return {
      value: `${fmtNum(start)} <span class="age-arrow ${cls}">${arrow}</span> ${fmtNum(end)}`,
      sub: window.VitalArcFresh?.active() ? `${unit} · ilk ve son 21 kayıt` : `${unit} · ilk → son 3 hafta`,
    };
  }

  function renderReport(report) {
    const bodyEl = document.getElementById("age-report-body");
    if (!bodyEl) return;
    const st = report?.stats || {};
    const tiles = [];
    tiles.push(tile("Antrenman", fmtNum(st.activity_count)));
    tiles.push(tile("Toplam mesafe", `${fmtNum(st.total_km, 1)} <small>km</small>`));
    tiles.push(tile("Toplam süre", `${fmtNum(st.total_hours, 1)} <small>sa</small>`));
    if (st.avg_sleep_h != null) tiles.push(tile("Ort. uyku", `${fmtNum(st.avg_sleep_h, 1)} <small>sa</small>`, st.avg_sleep_score ? `skor ${esc(st.avg_sleep_score)}` : ""));
    if (st.avg_steps != null) tiles.push(tile("Ort. adım", fmtNum(st.avg_steps), "günlük"));
    const fresh = window.VitalArcFresh?.active();
    const badge = fresh && window.VitalArcPlan?.getZodiacBadgeState?.();
    const summaryCount = tiles.length;
    const rhr = trend(st.rhr_start, st.rhr_end, "atım/dk", true);
    if (rhr && (!fresh || st.data_days >= 42)) tiles.push(tile("Dinlenik nabız", rhr.value, rhr.sub));
    const hrv = trend(st.hrv_start, st.hrv_end, "ms", false);
    if (hrv && (!fresh || st.data_days >= 42)) tiles.push(tile("HRV", hrv.value, hrv.sub));
    if (st.vo2_max_best != null) tiles.push(tile("En iyi VO₂max", fmtNum(st.vo2_max_best)+(fresh ? " ml/kg/dk" : "")));
    if (st.fitness_age_latest != null) {
      tiles.push(tile("Fitness yaşı", fmtNum(st.fitness_age_latest), `gerçek yaş ${esc(report.new_age)}`));
    }

    const longest = st.longest_activity
      ? `<div class="age-highlight"><span class="age-hl-lbl">En uzun aktivite</span><span>${esc(st.longest_activity.name || "Aktivite")} · ${fmtNum(st.longest_activity.km, 1)} km · ${esc(fmtDateTr(st.longest_activity.date))}</span></div>`
      : "";
    const topType = st.top_activity_type
      ? `<div class="age-highlight"><span class="age-hl-lbl">En sık yaptığın</span><span>${esc(ACTIVITY_TYPE_TR[st.top_activity_type.type] || st.top_activity_type.type)} · ${fmtNum(st.top_activity_type.count)} kez</span></div>`
      : "";
    const coverage = st.data_days
      ? `${fmtNum(st.data_days)} günlük veri (${esc(fmtDateTr(st.data_from))} – ${esc(fmtDateTr(st.data_to))})`
      : "Bu dönemde kayıtlı günlük veri yok";

    bodyEl.innerHTML = `
      <div class="age-report">
        ${fresh ? `<div class="age-season"><div>${window.GarminProfile?.getAgeInfo?.(getSettings())?.isBirthday ? "İyi ki doğdun!" : "Geçen yaşın raporu"}
          <strong>${esc(report.new_age)} yaşındasın</strong>${esc(report.prev_age)} yaşın özeti</div>
          ${badge ? window.GarminProfile.zodiacMedallionSvg(badge.sign,badge.metal) : ""}</div>
          <div class="age-report-period">${esc(fmtDateTr(report.period_start))} – ${esc(fmtDateTr(report.period_end))}</div>
          <p>${coverage}</p>` : `<div class="age-report-head">
          <div class="age-report-age"><span>${esc(report.prev_age)}</span><span class="age-report-sep">→</span><span class="is-new">${esc(report.new_age)}</span></div>
          <div class="age-report-period mono">${esc(fmtDateTr(report.period_start))} – ${esc(fmtDateTr(report.period_end))}</div>
          <div class="age-report-cov mono">${coverage}</div>
        </div>`}
        <div class="age-report-note">${esc(report.note || "")}</div>
        ${fresh ? `<h3 tabindex="-1" id="age-summary">Yılın özeti</h3><div class="age-tiles">${tiles.slice(0,summaryCount).join("")}</div>
          ${topType || longest ? `<details class="fm-card"><summary>Anılar</summary>${topType}${longest}</details>` : ""}
          ${tiles.length > summaryCount ? `<details class="fm-card"><summary>Değişim ve kondisyon</summary><div class="age-tiles">${tiles.slice(summaryCount).join("")}</div></details>` : ""}`
          : `<div class="age-tiles">${tiles.join("")}</div>${topType}${longest}`}
        ${fresh ? '<button type="button" class="btn" data-zodiac-action="summary">Özet ölçümlere dön</button>' : ""}
      </div>`;
  }

  async function openReport() {
    const bodyEl = document.getElementById("age-report-body");
    if (!bodyEl) return;
    const settings = getSettings();
    hide("zodiac-card-modal");
    if (!settings?.birth_date) {
      bodyEl.innerHTML = `<div class="age-report-empty">Raporu görmek için önce <strong>Ayarlar → Profil</strong> bölümünden doğum tarihini gir.</div>`;
      show("age-report-modal");
      return;
    }
    bodyEl.innerHTML = `<div class="age-report-loading"><div class="age-report-spinner"></div><div>Geçen yaşın özetleniyor…</div></div>`;
    show("age-report-modal");
    try {
      if (typeof apiCall !== "function") throw new Error("Oturum bulunamadı.");
      const session = state.auth;
      const res = await apiCall({ action: "ageYearReport", fresh: !!window.VitalArcFresh?.active() });
      const json = await res.json();
      if (session !== state.auth) return;
      if (!res.ok || json.ok === false || !json.report) throw new Error(json.error || "Rapor hazırlanamadı.");
      renderReport(json.report);
    } catch (err) {
      bodyEl.innerHTML = `<div class="age-report-empty">${esc(err?.message || "Rapor hazırlanamadı.")}</div>`;
    }
  }

  document.addEventListener("click", (ev) => {
    const holTag = ev.target.closest?.("#ribbon-holiday-tag");
    if (holTag && document.getElementById("telemetry-ribbon")?.dataset.atmo === "dogum_gunu") {
      openReport();
      return;
    }
    const badgeEl = ev.target.closest?.("[data-zodiac-open]");
    if (badgeEl) {
      ev.preventDefault();
      ev.stopPropagation();
      window.closeProfileMenu?.();
      openCard();
      return;
    }
    const actionEl = ev.target.closest?.("[data-zodiac-action]");
    if (actionEl) {
      const act = actionEl.getAttribute("data-zodiac-action");
      if (act === "report") openReport();
      if (act === "summary") document.getElementById("age-summary")?.focus();
      if (act === "plan") {
        closeAll();
        window.VitalArcPlan?.openUpgradeModal?.();
      }
      return;
    }
    const closeEl = ev.target.closest?.("[data-zodiac-close]");
    if (!closeEl) return;
    const kind = closeEl.getAttribute("data-zodiac-close");
    if (kind === "btn" || (kind === "backdrop" && ev.target === closeEl)) closeAll();
  });

  document.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target?.matches?.("[data-zodiac-open]")) {
      ev.preventDefault();
      window.closeProfileMenu?.();
      openCard();
      return;
    }
    if (ev.key === "Escape") closeAll();
  });

  window.VitalArcZodiac = { openCard, openReport, closeAll };
})();
