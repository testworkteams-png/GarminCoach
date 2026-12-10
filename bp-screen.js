/* v224 — Tansiyon ekranı (Sağlık › Tansiyon, #tab-bp).
 * Mockup'taki ekran: dönem ortalaması ve sınıfı, sabah/akşam, "Ne anlama geliyor", "Ne yapmalı", cihaz uyumu,
 * cihaz rozetli ölçüm listesi, doktor raporu. Yeni hesap modeli kurmaz: ölçümleri ve bulguları VitalArcCardio'dan
 * (getBpLogs, classifyBp, bpDevice, bpInsights, bpCrossFindings, getBpCross) okur. Tıbbi tanı koymaz.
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
  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || "")) ? c : "var(--text-secondary)");

  let period = 30;

  const C = () => window.VitalArcCardio || {};
  const atMs = (r) => Date.parse(String(r?.measured_at || ""));
  const hourOf = (r) => Number(C().istParts?.(atMs(r))?.h ?? new Date(atMs(r)).getHours());

  function avgOf(list) {
    if (!list.length) return null;
    const s = Math.round(list.reduce((u, r) => u + Number(r.systolic), 0) / list.length);
    const d = Math.round(list.reduce((u, r) => u + Number(r.diastolic), 0) / list.length);
    return { s, d, n: list.length };
  }

  function segOf(s, d) {
    if (s >= 140 || d >= 90) return 3;
    if (s >= 130 || d >= 85) return 2;
    if (s >= 120 || d >= 80) return 1;
    return 0;
  }

  function dayLabel(ms) {
    const p = C().istParts?.(ms);
    const today = C().istParts?.(Date.now());
    const yest = C().istParts?.(Date.now() - 86400000);
    if (!p) return "";
    const key = (x) => `${x.y}-${x.mo}-${x.d}`;
    if (today && key(p) === key(today)) return "Bugün";
    if (yest && key(p) === key(yest)) return "Dün";
    return `${p.d}.${p.mo}`;
  }

  function heroHtml(avg, am, pm) {
    const cat = C().classifyBp?.(avg.s, avg.d) || { label: "", color: "" };
    const seg = segOf(avg.s, avg.d);
    const segs = ["<120", "120–129", "130–139", "140+"]
      .map((l, i) => `<span class="bps-seg${i === seg ? " is-on" : ""}${i >= 2 ? " is-high" : ""}"><i></i><em>${l}</em></span>`)
      .join("");
    const half = (lbl, a) =>
      `<span class="bps-half"><span>${lbl}</span><strong>${a ? `${a.s}/${a.d}` : "--"}</strong><em>${a ? `${a.n} ölçüm` : "ölçüm yok"}</em></span>`;
    return `<section class="bps-hero">
      <div class="hh-attn-label mono">SON ${period} GÜN ORTALAMASI · ${avg.n} ÖLÇÜM</div>
      <div class="bps-hero-fig">
        <strong>${avg.s}/${avg.d}</strong><span>mmHg</span>
        <b class="bps-cat" style="color:${safeColor(cat.color)};border-color:${safeColor(cat.color)}">${esc(cat.label)}</b>
      </div>
      <div class="bps-scale">${segs}</div>
      <div class="bps-halves">${half("Sabah", am)}${half("Akşam", pm)}</div>
    </section>`;
  }

  function meaningAndActions(list, avg, am, pm) {
    const meaning = [];
    const actions = [];
    const cross = C().getBpCross?.();
    const findings = cross ? C().bpCrossFindings?.(list, cross)?.items || [] : [];
    const notable = findings.filter((x) => x.ready && x.notable).sort((a, b) => Math.abs(b.ds) - Math.abs(a.ds));
    if (notable[0]) meaning.push(`${notable[0].label}: ${notable[0].text}`);

    if (am && pm && am.n >= 2 && pm.n >= 2 && Math.abs(am.s - pm.s) >= 5) {
      const diff = Math.abs(am.s - pm.s);
      meaning.push(`${am.s > pm.s ? "Sabah" : "Akşam"} değerlerin ${am.s > pm.s ? "akşamdan" : "sabahtan"} ortalama ${diff} mmHg yüksek.`);
    }
    const high = list.filter((r) => Number(r.systolic) >= 140 || Number(r.diastolic) >= 90).length;
    if (high) meaning.push(`${list.length} ölçümün ${high} tanesi 140/90 ve üzerinde.`);
    if (!meaning.length) {
      const cat = C().classifyBp?.(avg.s, avg.d);
      meaning.push(`Bu dönemde belirgin bir örüntü yok; ortalaman ${cat?.label ? cat.label.toLocaleLowerCase("tr-TR") : "normal"} aralıkta.`);
    }

    const byKey = (k) => notable.find((x) => x.key === k && x.ds > 0);
    if (byKey("sleep")) actions.push("Kısa uyuduğun gecelerin ertesinde tansiyonun daha yüksek. Bu hafta en az 7 saat uyumayı dene; etkisini birkaç gün sonra burada görürsün.");
    if (byKey("stress")) actions.push("Stresli günlerde değerlerin yüksek. Ölçümden önce 5 dakika sakin nefes alıp ver.");
    if (byKey("med")) actions.push("İlacın kaydedilmediği günlerde değerlerin yüksek. Dozlarını İlaçlar bölümünden işaretlemeyi unutma.");
    if (list.length < 6) actions.push(`Bu dönemde yalnız ${list.length} ölçüm var. Güvenilir bir ortalama için haftada en az 3 gün sabah ve akşam ölç.`);
    else if (!am || !pm || am.n < 3 || pm.n < 3) actions.push("Sabah (ilaç ve kahvaltıdan önce) ve akşam, oturarak 5 dakika dinlendikten sonra ölç; iki zaman karşılaştırılabilir olur.");
    if (avg.s >= 135 || avg.d >= 85) actions.push("Ev ölçümü ortalaman 135/85 sınırının üzerinde. Doktor raporunu oluşturup hekimine danış.");
    else actions.push("Değerlerin 2 hafta boyunca 135/85 üzerinde kalırsa doktor raporunu hekimine götür.");
    return { meaning: meaning.slice(0, 3), actions: actions.slice(0, 3) };
  }

  function deviceHtml(allLogs) {
    const item = (C().bpInsights?.(allLogs) || []).find((x) => x.icon === "watch");
    if (!item) return "";
    return `<section class="hh-group" aria-label="Cihaz uyumu">
      <h3 class="hh-group-title">Cihaz uyumu</h3>
      <div class="hh-group-card bps-note"><strong>${esc(item.title)}</strong><span>${esc(item.body)}</span></div>
    </section>`;
  }

  function listHtml(list) {
    const rows = list
      .slice(0, 30)
      .map((r) => {
        const ms = atMs(r);
        const p = C().istParts?.(ms);
        const cat = C().classifyBp?.(r.systolic, r.diastolic) || {};
        const dev = C().bpDevice?.(r);
        return `<div class="hh-row bps-row">
          <span class="bps-dot" style="background:${safeColor(cat.color)}"></span>
          <span class="hh-row-main">
            <span class="hh-row-name">${esc(dayLabel(ms))} <span class="bps-time mono">${esc(p ? `${p.h}:${p.mi}` : "")}</span></span>
            ${dev?.short ? `<span class="hh-row-badges"><span class="hh-badge mono" title="${esc(dev.long || "")}">${esc(dev.short)}</span></span>` : ""}
          </span>
          <span class="hh-row-side">
            <span class="hh-row-val">${esc(r.systolic)}/${esc(r.diastolic)}</span>
            <span class="hh-row-state">${r.pulse_bpm != null ? `${esc(r.pulse_bpm)} bpm · ` : ""}${esc(cat.label || "")}</span>
          </span>
        </div>`;
      })
      .join("");
    return `<section class="hh-group" aria-label="Ölçümler">
      <div class="wh-group-head"><h3 class="hh-group-title">Ölçümler</h3>
        <button type="button" class="wh-link" data-bps-act="add">+ Ölçüm ekle</button></div>
      <div class="hh-group-card">${rows}</div>
      ${list.length > 30 ? `<div class="bps-more">Son 30 ölçüm gösteriliyor · tümü grafikte</div>` : ""}
    </section>`;
  }

  function render() {
    const root = document.getElementById("bps-root");
    if (!root || !document.getElementById("tab-bp")?.classList.contains("active")) return;
    document.querySelectorAll("[data-bps-period]").forEach((b) =>
      b.classList.toggle("is-active", Number(b.getAttribute("data-bps-period")) === period)
    );
    const all = (C().getBpLogs?.() || []).filter((r) => Number.isFinite(atMs(r)) && Number(r.systolic) > 0 && Number(r.diastolic) > 0);
    if (!C().getBpCross?.() && all.length) C().loadBpCross?.();
    const list = all.filter((r) => Date.now() - atMs(r) <= period * 86400000);
    const footer = `<div class="bps-actions">
        <button type="button" class="btn btn-primary bps-btn" data-bpdoc-act="report">Doktor raporu oluştur (PDF)</button>
        <button type="button" class="btn bps-btn" data-bps-act="chart">Grafik ve tüm ayrıntılar</button>
      </div>`;
    if (!list.length) {
      root.innerHTML = `<section class="hh-attn is-clear">
          <div><strong>${all.length ? `Son ${period} günde ölçüm yok` : "Henüz tansiyon ölçümü yok"}</strong>
          <span>${all.length ? "Daha uzun bir dönem seçebilir ya da yeni ölçüm ekleyebilirsin." : "Saatinden, tansiyon aletinden ya da elle ölçüm ekle."}</span></div>
        </section>
        <button type="button" class="btn btn-primary bps-btn" data-bps-act="add">+ Ölçüm ekle</button>
        ${all.length ? footer : ""}`;
      return;
    }
    const avg = avgOf(list);
    const am = avgOf(list.filter((r) => hourOf(r) >= 6 && hourOf(r) < 11));
    const pm = avgOf(list.filter((r) => hourOf(r) >= 18));
    const ma = meaningAndActions(list, avg, am, pm);
    root.innerHTML =
      heroHtml(avg, am, pm) +
      `<section class="hh-group" aria-label="Ne anlama geliyor">
        <h3 class="hh-group-title">Ne anlama geliyor</h3>
        <div class="hh-group-card bps-note">${ma.meaning.map((m) => `<span>${esc(m)}</span>`).join("")}</div>
      </section>
      <section class="hh-group" aria-label="Ne yapmalı">
        <h3 class="hh-group-title">Ne yapmalı</h3>
        <div class="hh-group-card bps-steps">${ma.actions.map((a, i) => `<div class="bps-step"><b class="mono">${i + 1}</b><span>${esc(a)}</span></div>`).join("")}</div>
        <div class="bps-disclaimer">Tıbbi tanı değildir; doktorunun önerisi önceliklidir. Birlikte görülme, neden-sonuç anlamına gelmez.</div>
      </section>` +
      deviceHtml(all) +
      listHtml(list) +
      footer;
  }

  document.addEventListener("click", (ev) => {
    const per = ev.target?.closest?.("[data-bps-period]");
    if (per) {
      period = Number(per.getAttribute("data-bps-period")) || 30;
      render();
      return;
    }
    const btn = ev.target?.closest?.("[data-bps-act]");
    if (!btn || !btn.closest("#tab-bp")) return;
    const act = btn.getAttribute("data-bps-act");
    if (act === "add") {
      window.openQuickAddSheet?.();
      window.quickAdd?.("bp");
    } else if (act === "chart") {
      window.VitalArcReturnPill?.remember?.();
      document.querySelector('.nav-btn[data-tab="dashboard"]')?.click();
      setTimeout(() => window.focusHomeMetric?.("bp"), 120);
      window.VitalArcReturnPill?.show?.("Tansiyon", () => window.openHealthSection?.("bp"));
    }
  });

  window.VitalArcBpScreen = { render };
})();
