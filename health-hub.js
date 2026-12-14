/* v220 — Sağlık merkezi (Sağlık › Özet).
 * Dikkat isteyen konular en üstte; ardından vücut sistemlerine göre gruplu satırlar ve her satırda verinin
 * geldiği cihaz rozeti. Yeni hesap yapmaz: Ana Ekran'ın hesapladığı değerleri (window.getHealthHubVitals),
 * VitalArcCardio, GarminLabs, GarminMeds, GarminBodyScale ve GarminCycle özetlerini okur.
 * Tıbbi tanı koymaz; metinler sade ve yönlendiricidir. Olaylar data-hh-open ile delegasyonla bağlanır.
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

  // Renk değerleri yalnız modüllerin kendi sabit paletinden gelir; yine de güvenli bir alt kümeyle sınırla.
  const safeColor = (c) => (/^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\))$/i.test(String(c || "")) ? c : "var(--text-secondary)");

  const daysSince = (iso) => {
    const ms = Date.parse(String(iso || ""));
    return Number.isFinite(ms) ? Math.floor((Date.now() - ms) / 86400000) : null;
  };

  const nowHHMM = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const ICON = {
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>',
  };

  // Ana Ekran'daki ilgili grafik kartını açar (tansiyon, EKG, uyku…).
  function openHomeMetric(key) {
    document.querySelector('.nav-btn[data-tab="dashboard"]')?.click();
    setTimeout(() => window.focusHomeMetric?.(key), 120);
  }

  const ACTIONS = {
    bp: () => window.openHealthSection?.("bp"),
    ecg: () => openHomeMetric("ecg"),
    sleep: () => openHomeMetric("sleep"),
    hrv: () => openHomeMetric("hrv"),
    hr: () => openHomeMetric("hr"),
    resp: () => openHomeMetric("resp_spo2"),
    body: () => window.openHealthSection?.("body"),
    labs: () => window.switchHealthSubTab?.("labs"),
    meds: () => window.switchHealthSubTab?.("meds"),
    cycle: () => window.switchHealthSubTab?.("cycle"),
    add_bp: () => {
      window.openQuickAddSheet?.();
      window.quickAdd?.("bp");
    },
    add_scale: () => {
      window.openQuickAddSheet?.();
    },
  };

  function badgesHtml(list) {
    const uniq = [...new Set((list || []).filter(Boolean).map((x) => String(x).trim()).filter(Boolean))].slice(0, 3);
    return uniq.map((b) => `<span class="hh-badge mono">${esc(b)}</span>`).join("");
  }

  function rowHtml(r) {
    return `<button type="button" class="hh-row" data-hh-open="${esc(r.action)}">
      <span class="hh-row-main">
        <span class="hh-row-name">${esc(r.name)}</span>
        <span class="hh-row-badges">${badgesHtml(r.badges)}</span>
      </span>
      <span class="hh-row-side">
        <span class="hh-row-val">${esc(r.value)}</span>
        <span class="hh-row-state" style="color:${safeColor(r.color)}">${esc(r.state)}</span>
      </span>
      <span class="hh-chev">${ICON.chevron}</span>
    </button>`;
  }

  function groupHtml(title, rows) {
    const list = rows.filter(Boolean);
    if (!list.length) return "";
    return `<section class="hh-group" aria-label="${esc(title)}">
      <h3 class="hh-group-title">${esc(title)}</h3>
      <div class="hh-group-card">${list.map(rowHtml).join("")}</div>
    </section>`;
  }

  // Ana Ekran değerinin "sub" metni "Skor 78 · 2 saat ort." gibi kaynak etiketi içerebilir; rozet olarak ayır.
  function splitSub(tile) {
    const sub = String(tile?.sub || "");
    const parts = sub.split(" · ").map((x) => x.trim()).filter(Boolean);
    return { state: parts[0] || "", extra: parts.slice(1) };
  }

  function vitalRow(tile, name, action, watch) {
    if (!tile || tile.val == null || tile.val === "--") {
      return { name, badges: [], value: "--", state: "Veri bekleniyor", color: "var(--text-muted)", action };
    }
    const { state, extra } = splitSub(tile);
    const srcTag = extra.find((x) => /saat ort\.|garmin|samsung|fitbit|pixel|galaxy|apple|watch/i.test(x));
    return {
      name,
      badges: [srcTag || watch].filter(Boolean),
      value: tile.val,
      state: [state, ...extra.filter((x) => x !== srcTag)].join(" · "),
      color: tile.subColor || "var(--text-secondary)",
      action,
    };
  }

  function buildModel() {
    const V = window.getHealthHubVitals?.() || {};
    const watch = V.watch || null;
    const cardio = window.VitalArcCardio?.getLatestSummary?.() || {};
    const bp = cardio.bp || { hasData: false };
    const ecg = cardio.ecg || { hasData: false };
    const cardioAlerts = window.VitalArcCardio?.getActiveAlerts?.() || [];
    const labs = window.GarminLabs?.getSummary?.() || { reportCount: 0, abnormal: [] };
    const medSlots = window.GarminMeds?.todaySlots?.() || [];
    const bodyRecs = window.GarminBodyScale?.getRecords?.() || [];
    const body = bodyRecs[0] || null;
    const cycle = window.GarminCycle?.getActivePhase?.() || null;

    // ---- Dikkat isteyenler (öncelik sırasıyla) ----
    const attention = [];
    cardioAlerts.forEach((a) => {
      attention.push({
        title: a.title,
        sub: a.msg,
        action: /ekg|afib/i.test(a.title) ? "ecg" : "bp",
        crit: a.level === "critical",
      });
    });
    const bpAge = bp.hasData ? daysSince(bp.measured_at) : null;
    if (bpAge != null && bpAge >= 7) {
      attention.push({
        title: `Tansiyon ${bpAge} gündür ölçülmedi`,
        sub: "Haftada birkaç ölçüm, eğilimi tek ölçümden daha doğru gösterir.",
        action: "add_bp",
      });
    }
    if (labs.abnormal?.length) {
      const names = labs.abnormal.slice(0, 3).map((x) => x.name).join(", ");
      attention.push({
        title: `${labs.abnormal.length} tahlil değeri referans dışında`,
        sub: names + (labs.abnormal.length > 3 ? "…" : ""),
        action: "labs",
      });
    }
    const now = nowHHMM();
    const overdue = medSlots.filter((x) => !x.taken && x.slot <= now);
    if (overdue.length) {
      attention.push({
        title: `${overdue.length} ilaç dozu bekliyor`,
        sub: overdue.slice(0, 3).map((x) => `${x.med?.name || "İlaç"} ${x.slot}`).join(" · "),
        action: "meds",
      });
    }
    const bodyAge = body ? daysSince(body.measured_at) : null;
    if (bodyAge != null && bodyAge >= 14) {
      attention.push({
        title: `Son tartı ${bodyAge} gün önce`,
        sub: "Kilo ve vücut yapısı eğilimi için yeni bir ölçüm ekle.",
        action: "add_scale",
      });
    }
    if (V.sleepScore != null && V.sleepScore < 60) {
      attention.push({
        title: `Uyku skoru düşük (${V.sleepScore})`,
        sub: "Bugün yoğun antrenman yerine toparlanmaya öncelik ver.",
        action: "sleep",
      });
    }

    // ---- Gruplar ----
    const heart = [
      bp.hasData
        ? {
            name: "Tansiyon",
            badges: bp.devices?.length ? bp.devices : [bp.source === "manual" ? "Elle" : null],
            value: `${bp.systolic}/${bp.diastolic}`,
            state: `${bp.statusLabel} · ${bp.dateShort}`,
            color: bp.color,
            action: "bp",
          }
        : { name: "Tansiyon", badges: [], value: "--", state: "Ölçüm ekle", color: "var(--text-muted)", action: "add_bp" },
      ecg.hasData
        ? {
            name: "EKG ve ritim",
            badges: [ecg.device],
            value: ecg.avg_hr != null ? `${ecg.avg_hr} bpm` : "--",
            state: `${ecg.statusLabel} · ${ecg.dateShort}`,
            color: ecg.color,
            action: "ecg",
          }
        : { name: "EKG ve ritim", badges: [], value: "--", state: "Kayıt yok", color: "var(--text-muted)", action: "ecg" },
      vitalRow(V.hr, "Dinlenik nabız", "hr", watch),
    ];
    const sleep = [
      vitalRow(V.sleep, "Uyku", "sleep", watch),
      vitalRow(V.hrv, "HRV", "hrv", watch),
      vitalRow(V.resp_spo2, "Solunum ve SpO₂", "resp", watch),
    ];
    const bodyRows = [
      body
        ? {
            name: "Vücut ölçümü",
            badges: [body.source === "screenshot_ai" ? "Görsel" : body.source === "manual" ? "Elle" : body.source === "health_connect" ? "Health Connect" : "Tartı"],
            value: body.weight_kg != null ? `${Number(body.weight_kg).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} kg` : "--",
            state: [
              body.body_fat_pct != null ? `Yağ %${Number(body.body_fat_pct).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : null,
              bodyAge === 0 ? "bugün" : bodyAge != null ? `${bodyAge} gün önce` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            color: "var(--text-secondary)",
            action: "body",
          }
        : { name: "Vücut ölçümü", badges: [], value: "--", state: "İlk tartıyı ekle", color: "var(--text-muted)", action: "body" },
      cycle
        ? {
            name: "Döngü",
            badges: [],
            value: cycle.hasData ? `${cycle.cycleDay}. gün` : "--",
            state: cycle.phaseLabel || "",
            color: cycle.phaseColor || "var(--text-secondary)",
            action: "cycle",
          }
        : null,
    ];
    const takenCount = medSlots.filter((x) => x.taken).length;
    const labRows = [
      {
        name: "Kan tahlilleri",
        badges: [],
        value: labs.reportCount ? (labs.abnormal?.length ? `${labs.abnormal.length} sınır dışı` : window.VitalArcFresh?.active() ? "Sonuçlar" : "Normal") : "--",
        state: labs.reportCount ? `${labs.reportCount} rapor · son ${fmtDay(labs.latestDate)}` : "PDF veya fotoğraf yükle",
        color: labs.abnormal?.length ? "var(--amber)" : labs.reportCount ? "var(--text-secondary)" : "var(--text-muted)",
        action: "labs",
      },
      {
        name: "İlaç ve takviye",
        badges: [],
        value: medSlots.length ? `${takenCount}/${medSlots.length}` : "--",
        state: medSlots.length ? (overdue.length ? `${overdue.length} doz bekliyor` : "Bugünkü dozlar yolunda") : "Bugün planlı doz yok",
        color: overdue.length ? "var(--amber)" : "var(--text-secondary)",
        action: "meds",
      },
    ];

    return { attention, heart, sleep, bodyRows, labRows };
  }

  function fmtDay(iso) {
    if (!iso) return "--";
    const p = String(iso).slice(0, 10).split("-");
    return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : String(iso);
  }

  function attentionHtml(items) {
    if (!items.length) {
      return `<section class="hh-attn is-clear" aria-label="Dikkat isteyenler">
        <span class="hh-attn-ok">${ICON.ok}</span>
        <div><strong>Şu an dikkat isteyen bir konu yok</strong><span>Yeni ölçüm geldikçe burası güncellenir.</span></div>
      </section>`;
    }
    const crit = items.some((x) => x.crit);
    return `<section class="hh-attn${crit ? " is-crit" : ""}" aria-label="Dikkat isteyenler">
      <div class="hh-attn-label mono">DİKKAT İSTEYEN ${items.length} KONU</div>
      ${items
        .map(
          (a) => `<button type="button" class="hh-attn-item" data-hh-open="${esc(a.action)}">
            <span class="hh-attn-copy"><strong>${esc(a.title)}</strong><span>${esc(a.sub)}</span></span>
            <span class="hh-chev">${ICON.chevron}</span>
          </button>`
        )
        .join("")}
    </section>`;
  }

  function render() {
    const root = document.getElementById("hh-root");
    if (!root) return;
    // Özet paneli gizliyken çizme; Sağlık sekmesi veya Özet açılınca yeniden çağrılır.
    if (document.getElementById("health-panel-overview")?.classList.contains("hidden")) return;
    const isFresh = Boolean(window.VitalArcFresh?.active());
    if (isFresh) VitalArcHealthDetail.grid();
    const m = buildModel();
    root.innerHTML = isFresh
      ? attentionHtml(m.attention) +
        groupHtml(
          "Takip ve raporlar",
          [m.heart[1], m.labRows[0], m.sleep[1], m.sleep[2], m.bodyRows[1]].filter(Boolean)
        )
      : attentionHtml(m.attention) +
        groupHtml("Kalp ve dolaşım", m.heart) +
        groupHtml("Uyku ve toparlanma", m.sleep) +
        groupHtml("Vücut", m.bodyRows) +
        groupHtml("Tahlil ve ilaç", m.labRows);
  }

  // v221/v222 — Özet'ten açılan ekrandan tek dokunuşla geri dönüş (Sağlık ve Antrenman ortak): altta "‹ … özeti"
  // düğmesi, Android geri tuşu (goBack) ve kaydırma konumunun korunması. Kullanıcı menüden kendisi başka yere
  // giderse düğme kalkar.
  const ReturnPill = (() => {
    let btn = null;
    let restore = null;
    let scrollY = 0;
    function hide() {
      btn?.classList.remove("is-on");
      restore = null;
    }
    function show(label, restoreFn) {
      if (!btn) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hh-back-btn";
        btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span></span>';
        btn.addEventListener("click", () => goBack());
        document.body.appendChild(btn);
      }
      btn.querySelector("span").textContent = label;
      restore = restoreFn;
      btn.classList.add("is-on");
    }
    function remember() {
      scrollY = window.scrollY;
    }
    function goBack() {
      if (!btn?.classList.contains("is-on") || typeof restore !== "function") return false;
      const fn = restore;
      const y = scrollY;
      hide();
      window.closeQuickAddSheet?.();
      fn();
      setTimeout(() => window.scrollTo({ top: y, behavior: "auto" }), 80);
      return true;
    }
    document.addEventListener("click", (ev) => {
      if (ev.isTrusted && ev.target?.closest?.("[data-tab], .health-sub-btn, .wk-sub-btn")) hide();
    });
    return { show, hide, remember, goBack };
  })();
  window.VitalArcReturnPill = ReturnPill;

  function backToHealthOverview() {
    if (!document.getElementById("tab-health")?.classList.contains("active")) {
      document.querySelector('.nav-btn[data-tab="health"]')?.click();
    }
    window.switchHealthSubTab?.("overview");
  }

  document.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-hh-open]");
    if (!btn || !btn.closest("#hh-root")) return;
    const kind = btn.getAttribute("data-hh-open");
    if (VitalArcFresh.active() && VitalArcHealthDetail.open(kind)) return;
    const fn = ACTIONS[kind];
    if (typeof fn !== "function") return;
    ReturnPill.remember();
    fn();
    // Tansiyon ekranının kendi "‹ Sağlık" dönüşü var; ikinci bir düğme gösterilmez.
    if (kind !== "bp") ReturnPill.show("Sağlık özeti", backToHealthOverview);
  });

  window.VitalArcHealthHub = { render, buildModel, goBack: ReturnPill.goBack };
})();
