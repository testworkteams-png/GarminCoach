/* v222 — Antrenman merkezi (Antrenman › Özet).
 * Mockup'taki Antrenman ekranı: haftalık aktif dakika hedefi, "Bugün ne yapmalı" (gerekçeleriyle), kas hazırlığı,
 * son antrenmanlar ve rekorlara giriş. Yeni hesap yapmaz: app.js'in Antrenman sekmesi için zaten hesapladığı
 * değerleri (window.getWorkoutHubData) ve Ana Ekran'ın uyku değerini (window.getHealthHubVitals) okur.
 * Özet'ten açılan alt sekmelerden "‹ Antrenman özeti" düğmesi / Android geri tuşu ile dönülür (VitalArcReturnPill).
 */
(function () {
  "use strict";

  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const CHEV = '<span class="hh-chev"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>';
  // v238 — Kişisel hedef (Ayarlar › Hedeflerim); varsayılan DSÖ: haftada 150 dk orta yoğunluk.
  const weekGoal = () => window.getUserGoals?.().activeMin || 150;

  function suggestion(D, sleepScore) {
    const reasons = [];
    let title;
    if (D.readiness != null && D.readiness < 55) {
      title = "Hafif yürüyüş veya esneme";
      reasons.push(`Hazırlık puanın ${D.readiness}/100; vücut bugün toparlanmaya öncelik veriyor.`);
    } else if (D.bestRot) {
      title = D.bestRot.title;
      reasons.push(`Bu bölgedeki kasların %${D.bestRot.score} toparlandı.`);
      if (D.readiness != null) reasons.push(`Hazırlık puanın ${D.readiness}/100.`);
    } else {
      title = "Kas toparlanma planına göz at";
    }
    if (D.load?.statusCls === "is-high") reasons.push("Haftalık yükün normalin üzerinde; tempoyu düşük tut.");
    else if (D.load?.statusCls === "is-warn") reasons.push("Son 7 gün yükün düşük; bugün bir seans iyi gelir.");
    else if (D.load?.statusCls === "is-ok") reasons.push("Yük dengen güvenli bölgede; ani artış yok.");
    if (sleepScore != null && sleepScore < 60) reasons.push(`Uyku skorun ${sleepScore}; yüksek tempo yerine kolay tempo seç.`);
    return { title, reasons: reasons.slice(0, 3) };
  }

  function weekHtml(D) {
    const azm = Number(D.weekAzm || 0);
    const WEEK_GOAL = weekGoal();
    const pct = Math.min(100, Math.round((azm / WEEK_GOAL) * 100));
    const left = Math.max(0, WEEK_GOAL - azm);
    const maxMin = Math.max(30, ...(D.weekDays || []).map((d) => d.min));
    const bars = (D.weekDays || [])
      .map(
        (d) => `<span class="wh-day${d.today ? " is-today" : ""}${d.min ? " has-act" : ""}">
          <i style="height:${Math.max(3, Math.round((d.min / maxMin) * 36))}px"></i><em>${esc(d.l)}</em></span>`
      )
      .join("");
    return `<button type="button" class="wh-week" data-wh-open="history">
      <span class="wh-week-top">
        <span class="hh-attn-label mono">BU HAFTA AKTİF DAKİKA</span>
        <span class="wh-week-ses mono">${esc(D.weekSessions || 0)} seans</span>
      </span>
      <span class="wh-week-fig"><strong>${azm}</strong><span>/ ${WEEK_GOAL} dk</span><em>${left ? `${left} dk kaldı` : "Hedef tamam"}</em></span>
      <span class="wh-week-track"><i style="width:${pct}%"></i></span>
      ${window.getUserGoals?.().smart ? `<span class="wh-week-note mono">Süreye göre ${esc(D.weekDurMin || 0)} / ${WEEK_GOAL} dk · Bugün kartı bunu kullanır</span>` : ""}
      <span class="wh-days">${bars}</span>
    </button>`;
  }

  function todayHtml(D, sleepScore) {
    const s = suggestion(D, sleepScore);
    return `<section class="hh-attn wh-today" aria-label="Bugün ne yapmalı">
      <div class="hh-attn-label mono">BUGÜN NE YAPMALI</div>
      <strong class="wh-today-title">${esc(s.title)}</strong>
      ${s.reasons.length ? `<ul class="wh-reasons">${s.reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      <button type="button" class="btn btn-primary btn-sm wh-today-btn" data-wh-open="plan">Kas planını aç</button>
    </section>`;
  }

  function musclesHtml(D) {
    const m = D.muscles;
    if (!m) return "";
    const tiles = Object.entries(m)
      .map(([name, r]) => {
        const pct = Number(r?.pct ?? 100);
        const ready = pct >= 85;
        const wait = !ready && r?.hrs != null ? Math.max(1, 48 - r.hrs) : null;
        return `<span class="wh-mus${ready ? " is-ready" : ""}">
          <span class="wh-mus-name">${esc(name)}</span>
          <span class="wh-mus-track"><i style="width:${pct}%"></i></span>
          <span class="wh-mus-state">${ready ? "Hazır" : wait != null ? `~${wait} sa` : `%${pct}`}</span>
        </span>`;
      })
      .join("");
    return `<section class="hh-group" aria-label="Kasların hazır mı">
      <h3 class="hh-group-title">Kasların hazır mı?</h3>
      <button type="button" class="hh-group-card wh-mus-grid" data-wh-open="plan">${tiles}</button>
    </section>`;
  }

  function recentHtml(D) {
    const list = D.recent || [];
    if (!list.length) {
      return `<section class="hh-group" aria-label="Son antrenmanlar">
        <h3 class="hh-group-title">Son antrenmanlar</h3>
        <div class="hh-group-card"><button type="button" class="hh-row" data-wh-open="add">
          <span class="hh-row-main"><span class="hh-row-name">Henüz antrenman yok</span></span>
          <span class="hh-row-side"><span class="hh-row-state">Antrenman ekle</span></span>${CHEV}
        </button></div>
      </section>`;
    }
    return `<section class="hh-group" aria-label="Son antrenmanlar">
      <div class="wh-group-head"><h3 class="hh-group-title">Son antrenmanlar</h3>
        <button type="button" class="wh-link" data-wh-open="history">Tümü</button></div>
      <div class="hh-group-card">${list
        .map(
          (a) => `<button type="button" class="hh-row" data-wh-open="act" data-wh-id="${esc(a.id)}">
            <span class="hh-row-main">
              <span class="hh-row-name">${esc(a.name)}</span>
              <span class="hh-row-state">${esc(a.when)}${a.auto ? " · otomatik" : ""}</span>
              ${a.src ? `<span class="hh-row-badges"><span class="hh-badge mono">${esc(a.src)}</span></span>` : ""}
            </span>
            ${window.renderMiniRouteSvg?.(a.route) || ""}
            <span class="hh-row-side">
              <span class="hh-row-val">${esc(a.primary)}</span>
              <span class="hh-row-state">${esc(a.sub)}</span>
            </span>${CHEV}
          </button>`
        )
        .join("")}</div>
    </section>`;
  }

  function recordsHtml() {
    return `<section class="hh-group" aria-label="Rekorlar">
      <div class="hh-group-card"><button type="button" class="hh-row" data-wh-open="records">
        <span class="hh-row-main"><span class="hh-row-name">Rekorlar ve gelişim</span></span>
        <span class="hh-row-side"><span class="hh-row-state">En iyi süreler, ağırlıklar</span></span>${CHEV}
      </button></div>
    </section>`;
  }

  function render() {
    const root = document.getElementById("wh-root");
    if (!root || document.getElementById("wk-panel-overview")?.classList.contains("hidden")) return;
    const D = window.getWorkoutHubData?.() || {};
    const sleepScore = window.getHealthHubVitals?.()?.sleepScore ?? null;
    root.innerHTML = weekHtml(D) + todayHtml(D, sleepScore) + musclesHtml(D) + recentHtml(D) + recordsHtml();
  }

  function backToWorkoutOverview() {
    if (!document.getElementById("tab-workouts")?.classList.contains("active")) {
      document.querySelector('.nav-btn[data-tab="workouts"]')?.click();
    }
    window.switchWorkoutSubTab?.("overview");
  }

  document.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-wh-open]");
    if (!btn || !btn.closest("#wh-root")) return;
    const kind = btn.getAttribute("data-wh-open");
    if (kind === "add") {
      window.openWorkoutModal?.();
      return;
    }
    if (kind === "act") {
      // Antrenman detayının kendi "Geri" düğmesi ve Android geri tuşu zaten Özet'e döner (alt sekme değişmez).
      const id = Number(btn.getAttribute("data-wh-id"));
      if (Number.isFinite(id)) window.openWorkoutFromHub?.(id);
      return;
    }
    if (kind === "history" || kind === "plan" || kind === "records") {
      window.VitalArcReturnPill?.remember?.();
      window.switchWorkoutSubTab?.(kind);
      window.scrollTo({ top: 0, behavior: "smooth" });
      window.VitalArcReturnPill?.show?.("Antrenman özeti", backToWorkoutOverview);
    }
  });

  window.VitalArcWorkoutHub = { render };
})();
