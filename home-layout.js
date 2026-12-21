// v195 — Ana sayfamı düzenle. v230'dan beri herkese açık (önceden yalnız `feature_flags.home_layout` beta kullanıcıları). Kullanıcı bölümleri gösterir/gizler, sıralar, hazırlık kartının
// altındaki 4 metriği seçer veya hazır düzen (Sade / Sporcu / Sağlık takibi / Hepsi) uygular. Kayıt
// `athlete_settings.home_layout`'a yazılır (telefon ve web aynı). Tercih yoksa ankete/odağa göre otomatik düzen aynen sürer.
(function () {
  "use strict";

  // Hazırlık kartı her zaman görünür (ana sayfanın çekirdeği); diğerleri gizlenebilir.
  const SECTIONS = [
    { key: "readiness", id: "home-readiness-hero", label: "Günlük hazırlık", locked: true },
    { key: "steps", id: "home-today-steps", label: "Bugün için 3 adım" },
    { key: "finding", id: "home-finding-card", label: "Bugünün bulgusu" },
    { key: "goal", id: "home-goal-card", label: "Hedefim" },
    { key: "biometrics", id: "home-bars-card", label: "Biyometri" },
    { key: "widgets", id: "home-widgets-card", label: "Kısayollarım (tansiyon, ilaç, antrenman…)" },
    { key: "cycle", id: "cycle-dashboard-card", label: "Döngü" },
    { key: "immunity", id: "immunity-radar-card", label: "Bağışıklık radarı" },
    { key: "weather", id: "evening-weather-card", label: "Hava & yürüyüş" },
    { key: "lab", id: "lab-carousel-section", label: "Detaylı grafikler" },
  ];
  // v198 — Kart boyutu: s = Küçük (yalnız başlık satırı; dokununca açılır), m = Normal (bugünkü), l = Büyük (açık başlar).
  // Yalnızca etkisi olan boyutlar sunulur.
  const SIZES = {
    readiness: ["m", "s"],
    biometrics: ["m", "s", "l"],
    weather: ["m", "s", "l"],
    immunity: ["m", "l"],
    lab: ["m", "s", "l"],
    cycle: ["m", "s"],
  };
  const SIZE_LABEL = { s: "Küçük", m: "Normal", l: "Büyük" };
  const ACC_OPEN = {
    biometrics: () => window.toggleHomeBarsAccordion?.(true),
    weather: () => window.toggleWeatherAccordion?.(true),
    immunity: () => window.toggleImmunityAccordion?.(true),
    lab: () => window.toggleLabCarouselAccordion?.(true),
  };
  const _openedOnce = new Set();
  function cleanSizes(obj) {
    const out = {};
    Object.entries(obj && typeof obj === "object" ? obj : {}).forEach(([k, v]) => {
      if (SIZES[k] && SIZES[k].includes(v) && v !== "m") out[k] = v;
    });
    return out;
  }

  const VITALS = [
    { key: "sleep", label: "Uyku" },
    { key: "hrv", label: "HRV" },
    { key: "hr", label: "Dinlenik nabız" },
    { key: "bb", label: "Body Battery" },
    { key: "stress", label: "Stres" },
    { key: "resp_spo2", label: "SpO₂ / solunum" },
    { key: "today_live", label: "Adım" },
    { key: "bp", label: "Tansiyon" },
    { key: "ecg", label: "EKG" },
  ];
  const PRESETS = {
    simple: {
      label: "Sade",
      sub: "Hazırlık ve temel ölçümler",
      order: ["readiness", "biometrics", "goal", "cycle", "immunity", "weather", "lab"],
      hidden: ["goal", "immunity", "weather", "lab"],
      vitals: ["sleep", "hrv", "hr", "today_live"],
      rings: ["sleep", "bb"],
      ufukVitals: ["today_live", "hr", "hrv", "stress"],
    },
    athlete: {
      label: "Sporcu",
      sub: "Toparlanma, hava ve plan",
      order: ["readiness", "biometrics", "weather", "goal", "immunity", "cycle", "lab"],
      hidden: [],
      vitals: ["hrv", "sleep", "bb", "today_live"],
      rings: ["today_live", "hrv"],
      ufukVitals: ["sleep", "bb", "hr", "stress"],
    },
    health: {
      label: "Sağlık takibi",
      sub: "Tansiyon, EKG, bağışıklık",
      order: ["readiness", "lab", "immunity", "biometrics", "cycle", "goal", "weather"],
      hidden: [],
      vitals: ["hr", "sleep", "hrv", "resp_spo2"],
      rings: ["sleep", "hrv"],
      ufukVitals: ["hr", "bp", "resp_spo2", "today_live"],
    },
    all: {
      label: "Hepsi",
      sub: "Tüm bölümler, otomatik sıra",
      order: null,
      hidden: [],
      vitals: null,
      rings: ["sleep", "bb"],
      ufukVitals: null,
    },
  };
  const UFUK_RING_OPTIONS = ["sleep", "bb", "today_live", "hrv", "stress"];
  const UFUK_DEFAULT_RINGS = ["sleep", "bb"];

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isUfuk = () => document.documentElement.hasAttribute("data-ufuk");
  const C = () => window.VitalArcCardio || {};
  let _getSettings = () => null;
  let _draft = null;

  function settings() {
    return _getSettings() || null;
  }
  // v230 — beta bitti: oturum açmış herkes düzenleyebilir.
  function enabled(s = settings()) {
    return Boolean(s);
  }
  function layout(s = settings()) {
    if (!enabled(s)) return null;
    const l = s?.home_layout;
    return l && typeof l === "object" ? l : null;
  }
  const SEC_KEYS = SECTIONS.map((x) => x.key);
  const VIT_KEYS = VITALS.map((x) => x.key);
  // Kayıtlı sırada olmayan (sonradan eklenen) bölüm, varsayılan listede kendinden önce gelen bölümün hemen arkasına girer
  // (ör. v230'da eklenen "Bugün için 3 adım" eski düzenlerde hazırlık kartının altına yerleşir, en sona düşmez).
  function cleanOrder(arr) {
    const out = (Array.isArray(arr) ? arr : []).filter((k, i, a) => SEC_KEYS.includes(k) && a.indexOf(k) === i);
    SEC_KEYS.forEach((k, i) => {
      if (out.includes(k)) return;
      const prev = SEC_KEYS.slice(0, i).reverse().find((p) => out.includes(p));
      out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, k);
    });
    return out;
  }

  // getHomeProfile çıktısının üstüne kullanıcının tercihini uygular (sıra + öne çıkan metrikler).
  function apply(profile, s) {
    const l = layout(s);
    if (!profile) return profile;
    if (window.VitalArcFresh?.active()) {
      if (isUfuk()) {
        const rings = getUfukRings(s);
        const selected = Array.isArray(l?.ufuk_vitals) && l.ufuk_vitals.length ? l.ufuk_vitals : null;
        profile = { ...profile, vitalKeys: selected ? fitVitals(selected, true, rings, selected.length) : ufukDefaultVitals(s, rings) };
      } else {
        const selected = l?.fresh_vitals || l?.vitals;
        profile = { ...profile, vitalKeys: fitVitals(selected?.length ? selected : profile.vitalKeys?.slice(0,4)) };
      }
      if (!l?.order?.length && document.documentElement.hasAttribute("data-ufuk")) {
        profile.orders = dengeOrders(profile);
      }
    }
    if (!l) return profile;
    const next = { ...profile };
    if (Array.isArray(l.order) && l.order.length) {
      const orders = {};
      cleanOrder(l.order).forEach((k, i) => (orders[k] = (i + 1) * 10));
      next.orders = orders;
      next.userOrder = true;
    }
    if (!window.VitalArcFresh?.active() && Array.isArray(l.vitals) && l.vitals.length) {
      next.vitalKeys = l.vitals.filter((k) => VIT_KEYS.includes(k)).slice(0, 4);
    }
    return next;
  }

  // DOM: gizli bölümler, hedef kartı sırası, Düzenle düğmesi.
  function applyDom(s = settings()) {
    const on = enabled(s);
    const l = layout(s);
    const hidden = new Set(on && l && Array.isArray(l.hidden) ? l.hidden : []);
    const sizes = on && l ? cleanSizes(l.sizes) : {};
    const fresh = window.VitalArcFresh?.active();
    // v379 — Üst panel "Sade": hava animasyonu, saat/konum satırı ve hava çubuğu gizlenir; başlık, zil ve profil kalır.
    document.getElementById("telemetry-ribbon")?.classList.toggle("ribbon-compact", on && l?.ribbon === "compact");
    SECTIONS.forEach((sec) => {
      const el = document.getElementById(sec.id);
      if (!el) return;
      el.classList.toggle("hl-off", !(fresh && sec.key === "lab") && !sec.locked && hidden.has(sec.key));
      if (fresh && ["lab","widgets","biometrics"].includes(sec.key)) {
        el.classList.remove("hl-size-s","hl-size-l");
        return;
      }
      el.classList.toggle("hl-size-s", sizes[sec.key] === "s");
      el.classList.toggle("hl-size-l", sizes[sec.key] === "l");
      // Büyük: oturumda bir kez açık başlatılır; kullanıcı kapatırsa kapalı kalır.
      if (sizes[sec.key] === "l" && !_openedOnce.has(sec.key) && !el.classList.contains("is-open") && !hidden.has(sec.key)) {
        _openedOnce.add(sec.key);
        try {
          ACC_OPEN[sec.key]?.();
        } catch (_) {}
      }
    });
    if (on && l && Array.isArray(l.order) && l.order.length) {
      const goalEl = document.getElementById("home-goal-card");
      const idx = cleanOrder(l.order).indexOf("goal");
      if (goalEl && idx >= 0) goalEl.style.order = String((idx + 1) * 10);
    }
    const panel = document.getElementById("tab-dashboard");
    let bar = document.getElementById("hl-edit-bar");
    if (!on) {
      bar?.remove();
      return;
    }
    if (panel && !bar) {
      bar = document.createElement("div");
      bar.id = "hl-edit-bar";
      bar.className = "hl-edit-bar";
      panel.appendChild(bar);
    }
    if (bar) {
      const pName = l?.preset && PRESETS[l.preset] ? PRESETS[l.preset].label : l ? "Kişisel" : "Otomatik";
      setTimeout(maybeShowHint, 1200);
      bar.innerHTML = `<span class="hl-edit-meta">Kartları sırala, küçült ya da gizle (bir karta basılı tutmak da açar) · Düzen: ${esc(pName)}</span><button type="button" class="btn btn-sm" data-hl-act="edit">Ana sayfamı düzenle</button>`;
    }
  }

  // Kişisel tercih olmadan (ankete / odağa göre) otomatik sıra ve metrikler.
  function autoProfile() {
    const s = settings();
    return window.GarminProfile?.getHomeProfile?.(s) || window.GarminProfile?.getFocusProfile?.(s?.focus_mode) || {};
  }
  function dengeOrders(prof) {
    const first = prof.orders?.readiness ?? 10;
    return { ...prof.orders, biometrics: first + 1, steps: first + 2, finding: first + 3 };
  }
  function autoOrderOf(prof) {
    const orders = document.documentElement.hasAttribute("data-ufuk") ? dengeOrders(prof) : prof.orders;
    return cleanOrder(
      Object.entries({ steps: 11, finding: 12, goal: 15, widgets: (orders?.biometrics ?? 30) + 5, ...(orders || {}) })
        .sort((a, b) => a[1] - b[1])
        .map(([k]) => k)
    );
  }

  // v195.1 — Profile/saate uymayan seçenekler düzenleyicide gösterilmez:
  // döngü yalnız kadın profilde, "Hedefim" yalnız ankette hedef seçilmişse, metrikler saatin desteklediklerinden.
  function sectionAvailable(key, s = settings(), prof = autoProfile()) {
    if (window.VitalArcFresh?.active() && (key === "widgets" || key === "lab")) return false;
    if (key === "cycle") return String(s?.gender || "").toLowerCase() === "female";
    if (key === "goal") return Array.isArray(prof?.goals) && prof.goals.length > 0;
    return true;
  }
  function vitalSupported(key, s = settings()) {
    const fresh = window.VitalArcFresh?.active();
    if (key === "bp" || key === "ecg") return fresh;
    const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, fresh ? state.biometrics : []) || {};
    if (key === "hrv") return caps.hrv !== false;
    if (key === "bb") return caps.body_battery !== false;
    if (key === "stress") return caps.stress !== false;
    if (key === "resp_spo2") return caps.respiration !== false || caps.spo2 !== false;
    return true;
  }
  function cleanRings(list, s = settings()) {
    const out = (Array.isArray(list) ? list : []).filter(
      (k, i, a) => UFUK_RING_OPTIONS.includes(k) && vitalSupported(k, s) && a.indexOf(k) === i
    ).slice(0, 2);
    for (const k of UFUK_RING_OPTIONS) {
      if (out.length >= 2) break;
      if (!out.includes(k) && vitalSupported(k, s)) out.push(k);
    }
    return out;
  }
  function getUfukRings(s = settings()) {
    const l = layout(s);
    return cleanRings(Array.isArray(l?.ufuk_rings) && l.ufuk_rings.length ? l.ufuk_rings : UFUK_DEFAULT_RINGS, s);
  }
  // Seçimi desteklenenlerle sınırlar, Horizon'da halkadaki verileri hariç tutar, eksikse hedef sayıya (4–6) tamamlar.
  function fitVitals(list, horizonMode = false, excludeRings = null, minCount = 4) {
    const maxCount = window.VitalArcFresh?.active() ? 6 : 4;
    const target = Math.min(maxCount, Math.max(4, Number(minCount) || 4));
    const ex = horizonMode ? new Set(Array.isArray(excludeRings) ? excludeRings : getUfukRings()) : null;
    const out = (Array.isArray(list) ? list : [])
      .filter((k, i, a) => VIT_KEYS.includes(k) && vitalSupported(k) && (!ex || !ex.has(k)) && a.indexOf(k) === i)
      .slice(0, maxCount);
    const fill = horizonMode ? UFUK_FILL_ORDER : ["sleep", "hr", "today_live", "hrv", "resp_spo2", "bb", "stress", "bp"];
    for (const k of fill) {
      if (out.length >= target) break;
      if (!out.includes(k) && vitalSupported(k) && (!ex || !ex.has(k))) out.push(k);
    }
    return out;
  }
  function ufukDefaultVitals(s = settings(), rings = getUfukRings(s)) {
    const hasBp = Boolean(C().getLatestSummary?.()?.bp?.hasData);
    const base = hasBp ? ["today_live", "hr", "hrv", "bp", "stress", "resp_spo2"] : ["today_live", "hr", "hrv", "stress", "resp_spo2", "sleep"];
    return fitVitals(base, true, rings).slice(0, 4);
  }

  function currentDraft() {
    const s = settings();
    const l = layout(s);
    const prof = autoProfile();
    const autoOrder = autoOrderOf(prof);
    const rings = isUfuk() ? getUfukRings(s) : UFUK_DEFAULT_RINGS.slice();
    const favorites = isUfuk()
      ? (Array.isArray(l?.ufuk_vitals) && l.ufuk_vitals.length ? l.ufuk_vitals : null)
      : ((window.VitalArcFresh?.active() && l?.fresh_vitals) || l?.vitals);
    return {
      preset: l?.preset || null,
      sizes: cleanSizes(l?.sizes),
      order: cleanOrder(l?.order?.length ? l.order : autoOrder),
      hidden: Array.isArray(l?.hidden) ? l.hidden.filter((k) => SEC_KEYS.includes(k)) : [],
      rings,
      vitals: isUfuk()
        ? (favorites ? fitVitals(favorites, true, rings, favorites.length) : ufukDefaultVitals(s, rings))
        : fitVitals(favorites?.length ? favorites : prof.vitalKeys?.slice(0,4)),
      widgets: Array.isArray(l?.widgets) ? l.widgets.slice() : null,
      ribbon: l?.ribbon === "compact" ? "compact" : null,
    };
  }
  // v213 — Kısayollarım: null = otomatik (verisi olan ilk 4 kart).
  function widgetKeys() {
    return (window.VitalArcWidgets?.WIDGETS || []).map((w) => w.key);
  }

  const UFUK_TOP_VITALS = new Set(["sleep", "bb"]);
  const UFUK_FILL_ORDER = ["today_live", "hr", "hrv", "stress", "bp", "resp_spo2", "ecg", "sleep", "bb"];
  function vitalLabel(key) {
    const v = VITALS.find((x) => x.key === key);
    if (!v) return key;
    return key === "bb" && window.VitalArcFresh?.active?.() ? "Vital Enerji" : v.label;
  }
  function vitalSummary(key) {
    const tile = document.querySelector(`#home-vitals-strip [data-vital="${key}"]`);
    if (tile) {
      const val = tile.querySelector(".vital-tile-val")?.textContent?.trim();
      const sub = tile.querySelector(".vital-tile-sub")?.textContent?.trim();
      if (val && val !== "—" && val !== "--") return [val, sub].filter(Boolean).join(" · ");
    }
    const row = Array.isArray(window.state?.biometrics) ? window.state.biometrics[0] : null;
    if (key === "sleep" && row?.sleep_seconds != null) return window.fmtSleepHoursCompact?.(row.sleep_seconds) || "Kayıt var";
    if (key === "hrv" && row?.hrv_nightly_avg != null) return `${Math.round(Number(row.hrv_nightly_avg))} ms`;
    if (key === "hr" && row?.rhr != null) return `${Math.round(Number(row.rhr))} bpm`;
    if (key === "bb") {
      const bb = row?.raw_payload?.telemetry_extra?.bb_current ?? row?.body_battery_max;
      if (bb != null) return `${Math.round(Number(bb))} / 100`;
    }
    if (key === "today_live" && row?.steps != null) return `${Number(row.steps).toLocaleString("tr-TR")} adım`;
    if (key === "stress" && row?.stress_avg != null) return `Ort. ${Math.round(Number(row.stress_avg))}`;
    if (key === "resp_spo2" && row?.spo2_avg != null) return `%${Math.round(Number(row.spo2_avg))}`;
    if (key === "bp") {
      const bp = C().getLatestSummary?.()?.bp;
      if (bp?.hasData) {
        const dev = C().bpDevice?.(C().getBpLogs?.()[0])?.short;
        return [dev, `${bp.systolic}/${bp.diastolic}`].filter(Boolean).join(" · ");
      }
    }
    if (key === "ecg") {
      const ecg = C().getLatestSummary?.()?.ecg;
      if (ecg?.hasData) return ecg.statusLabel || "Kayıt var";
    }
    return "Veri bekleniyor";
  }
  function ufukMetricsHtml(d) {
    const activeRings = cleanRings(d.rings || getUfukRings());
    const ringSet = new Set(d.rings || activeRings);
    const supported = VITALS.filter((v) => vitalSupported(v.key)).map((v) => v.key);
    const chosen = d.vitals.filter((k) => supported.includes(k) && !ringSet.has(k));
    const available = supported.filter((k) => !chosen.includes(k) && !ringSet.has(k));
    const lockedInRings = supported.filter((k) => ringSet.has(k));
    const isSix = chosen.length > 4;
    const isFull = chosen.length >= 6;
    const ico = (k) => window.VitalArcFresh?.icon?.(k) || "";
    const shortName = (k) => (k === "hr" ? "Nabız" : k === "bb" ? "Enerji" : k === "resp_spo2" ? "SpO₂" : vitalLabel(k));
    const miniItems = chosen
      .map((k, i) => `<span class="ufuk-vm-mini-item" data-vm-key="${esc(k)}"><i class="ufuk-vm-dot" data-vm-dot="${esc(k)}" aria-hidden="true"></i><b>${i + 1}</b> ${esc(shortName(k))}</span>`)
      .join("");
    const ringChips = UFUK_RING_OPTIONS.filter((k) => vitalSupported(k))
      .map((k) => {
        const on = ringSet.has(k);
        return `<button type="button" class="ufuk-ring-chip${on ? " is-on" : ""}" data-hl-act="ring" data-hl-key="${esc(k)}" aria-pressed="${on}">${on ? "● " : ""}${esc(shortName(k))}</button>`;
      })
      .join("");
    const selRows = chosen
      .map((k, i) => `<li class="ufuk-vm-row" data-vm-key="${esc(k)}">
        <span class="ufuk-vm-handle" data-hl-vital-handle="1" aria-label="Sürükle" role="button" tabindex="-1">⋮⋮</span>
        <span class="ufuk-vm-num">${i + 1}</span>
        <span class="ufuk-vm-ico" data-vm-ico="${esc(k)}" aria-hidden="true">${ico(k)}</span>
        <span class="ufuk-vm-info"><strong>${esc(vitalLabel(k))}</strong><small>${esc(vitalSummary(k))}</small></span>
        <span class="ufuk-vm-ctrls">
          <button type="button" class="ufuk-vm-ctrl" data-hl-act="vital-up" data-hl-key="${esc(k)}" ${i === 0 ? "disabled" : ""} aria-label="Yukarı">↑</button>
          <button type="button" class="ufuk-vm-ctrl" data-hl-act="vital-down" data-hl-key="${esc(k)}" ${i === chosen.length - 1 ? "disabled" : ""} aria-label="Aşağı">↓</button>
          <button type="button" class="ufuk-vm-ctrl is-remove" data-hl-act="vital" data-hl-key="${esc(k)}" aria-pressed="true" aria-label="${esc(vitalLabel(k))} kaldır">−</button>
        </span>
      </li>`)
      .join("");
    const availRows = available
      .map((k) => `<div class="ufuk-vm-avail-row" data-vm-key="${esc(k)}">
        <span class="ufuk-vm-ico" data-vm-ico="${esc(k)}" aria-hidden="true">${ico(k)}</span>
        <span class="ufuk-vm-info"><strong>${esc(vitalLabel(k))}</strong><small>${esc(vitalSummary(k))}</small></span>
        <button type="button" class="ufuk-vm-add" data-hl-act="vital" data-hl-key="${esc(k)}" aria-pressed="false"${isFull ? ' data-full="1"' : ""}>+ Ekle</button>
      </div>`)
      .join("");
    const lockedRows = lockedInRings
      .map((k) => `<div class="ufuk-vm-locked-row" data-vm-key="${esc(k)}">
        <span class="ufuk-vm-ico" data-vm-ico="${esc(k)}" aria-hidden="true">${ico(k)}</span>
        <span class="ufuk-vm-info"><strong>${esc(vitalLabel(k))}<em class="ufuk-vm-top-tag">Üst halkada</em></strong><small>Üstteki 3 halkada gösteriliyor; aşağıda tekrarlanmaz.</small></span>
      </div>`)
      .join("");
    return `<div class="ufuk-vm">
      <section class="ufuk-ring-picker" aria-label="Üst 3 Halka seçici">
        <div class="ufuk-ring-picker-head">
          <strong>Üst 3 Halka</strong>
          <span class="ufuk-vm-badge">${ringSet.size} / 2 seçili</span>
        </div>
        <div class="ufuk-ring-chips">
          <span class="ufuk-ring-chip is-locked" aria-label="Hazırlık sabit">🔒 Hazırlık</span>
          ${ringChips}
        </div>
        <p class="ufuk-ring-picker-note">Halkaya aldığın veri aşağıda tekrarlanmaz; seçiliyse otomatik yer değiştirir.</p>
      </section>
      <div class="ufuk-vm-intro">
        <p>Ana ekrandaki kart sayısını ve sırasını düzenle.</p>
        <button type="button" class="ufuk-vm-reset" data-hl-act="vital-reset">Varsayılana dön</button>
      </div>
      <section class="ufuk-vm-preview-card" aria-label="Kart sayısı ve canlı önizleme">
        <div class="ufuk-vm-seg" role="group" aria-label="Kart sayısı">
          <button type="button" data-hl-act="vital-count" data-hl-key="4" aria-pressed="${!isSix}">4 değer · Geniş</button>
          <button type="button" data-hl-act="vital-count" data-hl-key="6" aria-pressed="${isSix}">6 değer · Dengeli</button>
        </div>
        <div class="ufuk-vm-preview-head">
          <span>CANLI ÖNİZLEME · ${isSix ? "2×3" : "2×2"} IZGARA</span>
          <b>İlk sıra üstte</b>
        </div>
        <div class="ufuk-vm-mini-grid">${miniItems}</div>
      </section>
      <div class="ufuk-vm-sec-head">
        <strong>Ana ekranda gösterilenler</strong>
        <span class="ufuk-vm-badge">${chosen.length} / 6${isFull ? " dolu" : ""}</span>
      </div>
      ${chosen.length < 4 ? `<p class="ufuk-vm-warn" role="status">Kaydetmek için ${4 - chosen.length} ölçüm daha seç.</p>` : ""}
      <ul class="ufuk-vm-list" id="ufuk-vm-list">${selRows}</ul>
      <div class="ufuk-vm-avail">
        <div class="ufuk-vm-avail-head">
          <strong>Eklenebilir diğer ölçümler · ${available.length}</strong>
          <small>${isFull ? "Yeni ölçüm eklemek için yukarıdan birini çıkar (en fazla 6)." : "Eklemek istediğin ölçüme dokun."}</small>
        </div>
        ${availRows}
        ${lockedRows}
      </div>
    </div>`;
  }
  function ufukPresetsHtml(d) {
    const shortName = (k) => (k === "hr" ? "Nabız" : k === "bb" ? "Enerji" : k === "today_live" ? "Adım" : vitalLabel(k));
    const cards = Object.entries(PRESETS).map(([k, p]) => {
      const on = d.preset === k;
      const rings = cleanRings(p.rings || UFUK_DEFAULT_RINGS);
      const hidden = new Set(p.hidden || []);
      const vCount = (p.ufukVitals || []).length || 4;
      const wireBars = (p.order || ["readiness", "biometrics", "weather", "immunity"]).filter((sk) => ["readiness", "biometrics", "weather", "immunity", "lab"].includes(sk)).slice(0, 4).map((sk) =>
        `<i class="${hidden.has(sk) ? "is-off" : ""}${sk === "biometrics" ? " is-grid" : ""}${sk === "weather" || sk === "immunity" ? " is-accent" : ""}"></i>`
      ).join("");
      return `<button type="button" class="ufuk-preset-card${on ? " is-on" : ""}" data-hl-act="preset" data-hl-key="${esc(k)}" aria-pressed="${on}">
        <span class="ufuk-preset-top">
          <span class="ufuk-preset-rings" aria-hidden="true"><i></i><i></i><i></i></span>
          ${on ? `<em class="ufuk-preset-badge">Seçili</em>` : ""}
        </span>
        <span class="ufuk-preset-wire" aria-hidden="true">${wireBars}</span>
        <strong>${esc(p.label)}</strong>
        <span class="ufuk-preset-sub">${esc(p.sub)}</span>
        <small>Halka: ${esc(rings.map(shortName).join(" · "))} · ${vCount} ölçüm</small>
      </button>`;
    }).join("");
    return `<div class="ufuk-presets-wrap"><p class="ufuk-presets-lead">Tek dokunuşla üst halkaları, kart sırasını ve ölçümleri ayarla.</p><div class="ufuk-presets-grid">${cards}</div></div>`;
  }

  function sheetHtml(d = _draft, pane = "") {
    const presets = Object.entries(PRESETS)
      .map(
        ([k, p]) => `<button type="button" class="hl-preset${d.preset === k ? " is-on" : ""}" data-hl-act="preset" data-hl-key="${esc(k)}">
          <strong>${esc(p.label)}</strong><span>${esc(p.sub)}</span></button>`
      )
      .join("");
    const s = settings();
    const prof = autoProfile();
    const shown = d.order.filter((k) => sectionAvailable(k, s, prof));
    const rows = shown
      .map((k, i) => {
        const sec = SECTIONS.find((x) => x.key === k);
        if (!sec) return "";
        const off = d.hidden.includes(k);
        return `<li class="hl-row${off ? " is-off" : ""}">
          <button type="button" class="hl-eye" data-hl-act="toggle" data-hl-key="${esc(k)}" ${sec.locked ? "disabled" : ""} aria-label="${off ? "Göster" : "Gizle"}">${sec.locked ? "●" : off ? "○" : "●"}</button>
          <span class="hl-name">${esc(sec.label)}${sec.locked ? ' <em>sabit</em>' : ""}</span>
          <span class="hl-move">
            <button type="button" class="btn btn-sm" data-hl-act="up" data-hl-key="${esc(k)}" ${i === 0 ? "disabled" : ""} aria-label="Yukarı">↑</button>
            <button type="button" class="btn btn-sm" data-hl-act="down" data-hl-key="${esc(k)}" ${i === shown.length - 1 ? "disabled" : ""} aria-label="Aşağı">↓</button>
          </span>
        </li>`;
      })
      .join("");
    const vit = VITALS.filter((v) => vitalSupported(v.key)).map((v) => {
      const on = d.vitals.includes(v.key);
      const lbl = v.key === "bb" && window.VitalArcFresh?.active?.() ? "Vital Enerji" : v.label;
      return `<button type="button" class="hl-chip${on ? " is-on" : ""}" data-hl-act="vital" aria-pressed="${on}" data-hl-key="${esc(v.key)}">${pane==="metrics" && on ? (d.vitals.indexOf(v.key)+1)+" · " : ""}${esc(lbl)}</button>`;
    }).join("");
    if (pane === "presets") return isUfuk() ? ufukPresetsHtml(d) : `<div class="hl-presets">${presets}</div>`;
    if (pane === "metrics") return isUfuk() ? ufukMetricsHtml(d) : `<div class="hl-sec-title">Favoriler · ${d.vitals.length}/6</div>
      <p>4–6 favori seç. İlk seçtiğin ölçüm ilk sırada görünür. 5 veya 6 favoride kartlar daha az yer kaplar.</p>
      <div class="hl-chips">${vit}</div>${d.vitals.length<4?`<p role="status">Kaydetmek için ${4-d.vitals.length} ölçüm daha seç.</p>`:""}`;
    return `<div class="hl-sheet">
      <div class="hl-head"><h3>Hazır düzenler ve metrikler</h3>
        <button type="button" class="btn btn-sm" data-hl-act="close">Kapat</button></div>
      <div class="hl-sec-title">Hazır düzenler</div>
      <div class="hl-presets">${presets}</div>
      <div class="hl-sec-title">Bölümler <span>göster / gizle, sırala</span></div>
      <ul class="hl-list">${rows}</ul>
      <div class="hl-sec-title">Öne çıkan 4 metrik <span>${esc(d.vitals.length)}/4 seçili</span></div>
      <div class="hl-chips">${vit}</div>
      <div class="hl-note">Saatin desteklemediği metrik seçilirse yerine sıradaki uygun metrik gösterilir.</div>
      ${widgetsHtml(d)}
      <div class="hl-actions">
        <button type="button" class="btn btn-primary" data-hl-act="save">Kaydet</button>
        <button type="button" class="btn" data-hl-act="reset">Varsayılana dön</button>
      </div>
    </div>`;
  }

  function widgetsHtml(d) {
    const W = window.VitalArcWidgets;
    if (!W?.WIDGETS?.length) return "";
    const avail = new Set(W.available?.() || []);
    const cur = d.widgets || W.autoKeys?.() || [];
    const chips = W.WIDGETS.map((w) => {
      const i = cur.indexOf(w.key);
      const on = d.widgets ? i >= 0 : cur.includes(w.key);
      const empty = !avail.has(w.key);
      return `<button type="button" class="hl-chip${on ? " is-on" : ""}${empty ? " is-empty" : ""}" data-hl-act="widget" data-hl-key="${esc(w.key)}">${d.widgets && i >= 0 ? `<b>${i + 1}</b> ` : ""}${esc(w.label)}${empty ? " · veri yok" : ""}</button>`;
    }).join("");
    return `<div class="hl-sec-title">Kısayollarım <span>${d.widgets ? `${esc(d.widgets.length)}/${esc(W.MAX_PICK)} seçili` : "otomatik"}</span></div>
      <div class="hl-chips">${chips}</div>
      <div class="hl-note">${d.widgets ? 'Seçme sırası ekrandaki sıradır. <button type="button" class="hl-link" data-hl-act="widgets-auto">Otomatiğe dön</button>' : "Şu an verisi olan kartlardan en çok 4'ü otomatik gösteriliyor; bir karta dokunarak kendi seçimini yap."} Verisi olmayan kart ana ekranda görünmez.</div>`;
  }

  function redraw() {
    C().openSheet?.(sheetHtml());
  }

  function open() {
    if (!enabled()) return;
    _draft = currentDraft();
    redraw();
  }

  async function persist(value, restore=false) {
    const sb = C().getSb?.();
    const uid = C().getAuth?.()?.userId;
    if (!sb || !uid) throw new Error("Oturum bulunamadı.");
    if (!restore && value && isUfuk()) {
      const rings = cleanRings(value.rings || getUfukRings());
      value = { ...value, ufuk_rings: rings, ufuk_vitals: fitVitals(value.vitals, true, rings, value.vitals?.length), fresh_vitals: layout(settings())?.fresh_vitals ?? null, vitals: layout(settings())?.vitals ?? null };
    } else if (!restore && value && window.VitalArcFresh?.active()) {
      value = { ...value, fresh_vitals: value.vitals, vitals: layout(settings())?.vitals ?? null, ...(layout(settings())?.ufuk_vitals ? { ufuk_vitals: layout(settings()).ufuk_vitals } : {}), ...(layout(settings())?.ufuk_rings ? { ufuk_rings: layout(settings()).ufuk_rings } : {}) };
    } else if (!restore && value) {
      if (layout(settings())?.fresh_vitals) value = { ...value, fresh_vitals: layout(settings()).fresh_vitals };
      if (layout(settings())?.ufuk_vitals) value = { ...value, ufuk_vitals: layout(settings()).ufuk_vitals };
      if (layout(settings())?.ufuk_rings) value = { ...value, ufuk_rings: layout(settings()).ufuk_rings };
    }
    const { error } = await sb.from("athlete_settings").update({ home_layout: value }).eq("user_id", uid);
    if (error) throw new Error(error.message || "Kaydedilemedi.");
    if (uid !== C().getAuth?.()?.userId) return;
    const s = settings();
    if (s) s.home_layout = value;
  }

  function rerenderHome() {
    try {
      window.renderDashboard?.();
    } catch (_) {}
    applyDom();
  }

  async function pinVital(key) {
    if (!window.VitalArcFresh?.active() || !VIT_KEYS.includes(key)) return;
    const d = currentDraft();
    const prev = settings()?.home_layout ?? null;
    const uid = C().getAuth?.()?.userId;
    try {
      await persist({ ...d, v:1, preset:null, hidden:d.hidden.filter(k => k !== "biometrics"),
        vitals:fitVitals([key,...d.vitals], isUfuk()), updated_at:new Date().toISOString() });
      if (uid !== C().getAuth?.()?.userId) return;
      rerenderHome();
      showUndo("Ölçüm ilk sıraya taşındı.", prev);
    } catch (e) { C().toast?.("Kaydedilemedi · "+e.message); }
  }

  async function save() {
    const d = _draft;
    if (!d.vitals.length) {
      C().toast?.("En az bir metrik seç.");
      return;
    }
    const value = {
      v: 1,
      preset: d.preset,
      order: d.preset === "all" ? null : d.order,
      hidden: d.hidden,
      vitals: d.preset === "all" ? null : d.vitals,
      widgets: d.widgets && d.widgets.length ? d.widgets : null,
      sizes: d.preset === "all" ? {} : cleanSizes(d.sizes),
      ribbon: d.ribbon || null,
      updated_at: new Date().toISOString(),
    };
    const prev = settings()?.home_layout ?? null;
    try {
      await persist(value);
    } catch (e) {
      C().toast?.(`Kaydedilemedi: ${e.message}`);
      return;
    }
    C().closeSheet?.();
    rerenderHome();
    showUndo("Ana sayfa düzenin kaydedildi.", prev);
  }

  async function reset() {
    const prev = settings()?.home_layout ?? null;
    try {
      await persist(null);
    } catch (e) {
      C().toast?.(`Sıfırlanamadı: ${e.message}`);
      return;
    }
    C().closeSheet?.();
    rerenderHome();
    showUndo("Varsayılan düzene dönüldü.", prev);
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-hl-act]");
    if (!b) return;
    const act = b.getAttribute("data-hl-act");
    const key = b.getAttribute("data-hl-key") || "";
    if (act === "open") return open();
    const inline = !!b.closest(".hle-fresh");
    const d = inline ? _edit : _draft;
    if (!d) return;
    if (act === "close") return C().closeSheet?.();
    if (act === "save") return save();
    if (act === "reset") return reset();
    if (act === "preset" && PRESETS[key]) {
      const p = PRESETS[key];
      const prof = autoProfile();
      d.preset = key;
      d.order = cleanOrder(p.order || autoOrderOf(prof));
      d.hidden = [...p.hidden];
      if (isUfuk()) {
        d.rings = cleanRings(p.rings || UFUK_DEFAULT_RINGS);
        d.vitals = fitVitals(p.ufukVitals || ufukDefaultVitals(settings(), d.rings), true, d.rings);
        haptic("light");
      } else {
        d.vitals = fitVitals(p.vitals || prof.vitalKeys?.slice(0,4) || ["sleep", "hrv", "bb", "today_live"]);
      }
    } else if (act === "ring" && isUfuk() && UFUK_RING_OPTIONS.includes(key) && vitalSupported(key)) {
      const prevRings = Array.isArray(d.rings) ? d.rings.slice() : getUfukRings();
      const prevVitals = Array.isArray(d.vitals) ? d.vitals.slice() : [];
      const targetCount = Math.min(6, Math.max(4, prevVitals.length));
      let nextRings = prevRings;
      if (prevRings.includes(key)) {
        if (prevRings.length > 1) nextRings = prevRings.filter((k) => k !== key);
      } else if (prevRings.length < 2) {
        nextRings = [...prevRings, key];
      } else {
        nextRings = [prevRings[1], key];
      }
      const dropped = prevRings.filter((k) => !nextRings.includes(k));
      const added = nextRings.filter((k) => !prevRings.includes(k));
      d.rings = nextRings;
      const nextVitals = prevVitals.slice();
      let swappedIn = null;
      if (added.length === 1 && nextVitals.includes(added[0])) {
        const movedUp = added[0];
        const slotIdx = nextVitals.indexOf(movedUp);
        const nextRingSet = new Set(nextRings);
        const rep =
          dropped.find((k) => VIT_KEYS.includes(k) && vitalSupported(k) && !nextRingSet.has(k) && !nextVitals.includes(k)) ||
          UFUK_FILL_ORDER.find((k) => VIT_KEYS.includes(k) && vitalSupported(k) && !nextRingSet.has(k) && !nextVitals.includes(k)) ||
          null;
        if (rep) {
          nextVitals[slotIdx] = rep;
          swappedIn = rep;
        } else {
          nextVitals.splice(slotIdx, 1);
        }
      }
      d.vitals = fitVitals(nextVitals, true, d.rings, targetCount);
      d.preset = null;
      haptic("light");
      if (added.length === 1 && swappedIn) {
        C().toast?.(`${vitalLabel(added[0])} üst halkaya alındı · ${vitalLabel(swappedIn)} ölçümlere taşındı.`);
      }
    } else if (act === "toggle") {
      d.hidden = d.hidden.includes(key) ? d.hidden.filter((k) => k !== key) : [...d.hidden, key];
      d.preset = null;
    } else if (act === "up" || act === "down") {
      const avail = d.order.filter((k) => sectionAvailable(k));
      const ai = avail.indexOf(key);
      const aj = act === "up" ? ai - 1 : ai + 1;
      if (ai < 0 || aj < 0 || aj >= avail.length) return;
      const i = d.order.indexOf(key);
      const j = d.order.indexOf(avail[aj]);
      [d.order[i], d.order[j]] = [d.order[j], d.order[i]];
      d.preset = null;
    } else if (act === "widget" && widgetKeys().includes(key)) {
      const W = window.VitalArcWidgets;
      const cur = d.widgets ? d.widgets.slice() : (W?.autoKeys?.() || []).slice();
      if (cur.includes(key)) d.widgets = cur.filter((k) => k !== key);
      else if (cur.length < (W?.MAX_PICK || 6)) d.widgets = [...cur, key];
      else {
        C().toast?.(`En fazla ${W?.MAX_PICK || 6} kısayol seçebilirsin; önce birini kaldır.`);
        return;
      }
    } else if (act === "widgets-auto") {
      d.widgets = null;
    } else if (act === "vital-count") {
      const ex = isUfuk() ? d.rings || getUfukRings() : null;
      if (key === "4") {
        d.vitals = fitVitals(d.vitals, isUfuk(), ex).slice(0, 4);
      } else if (key === "6") {
        const exSet = ex ? new Set(ex) : null;
        const next = d.vitals.filter((k, i, a) => VIT_KEYS.includes(k) && vitalSupported(k) && (!exSet || !exSet.has(k)) && a.indexOf(k) === i).slice(0, 6);
        for (const k of UFUK_FILL_ORDER) {
          if (next.length >= 6) break;
          if (!next.includes(k) && vitalSupported(k) && (!exSet || !exSet.has(k))) next.push(k);
        }
        d.vitals = next;
      }
      if (inline) d.hidden = d.hidden.filter((k) => k !== "biometrics");
      d.preset = null;
      haptic("light");
    } else if (act === "vital-up" || act === "vital-down") {
      const idx = d.vitals.indexOf(key);
      const swap = act === "vital-up" ? idx - 1 : idx + 1;
      if (idx < 0 || swap < 0 || swap >= d.vitals.length) return;
      [d.vitals[idx], d.vitals[swap]] = [d.vitals[swap], d.vitals[idx]];
      d.preset = null;
      haptic("light");
    } else if (act === "vital-reset") {
      if (isUfuk()) {
        d.rings = cleanRings(UFUK_DEFAULT_RINGS);
        d.vitals = ufukDefaultVitals(settings(), d.rings);
      } else {
        d.vitals = fitVitals(autoProfile().vitalKeys?.slice(0, 4));
      }
      d.preset = null;
      haptic("light");
    } else if (act === "vital") {
      if (isUfuk() && !d.vitals.includes(key) && (d.rings || getUfukRings()).includes(key)) {
        C().toast?.("Bu ölçüm üst halkada gösteriliyor; önce üst halkadan değiştir.");
        return;
      }
      if (d.vitals.includes(key)) d.vitals = d.vitals.filter((k) => k !== key);
      else if (d.vitals.length < (inline ? 6 : 4)) d.vitals = [...d.vitals, key];
      else {
        C().toast?.(inline ? "En fazla 6 ölçüm seçebilirsin. Önce birini kaldır." : "En fazla 4 metrik seçebilirsin; önce birini kaldır.");
        return;
      }
      if (inline) d.hidden = d.hidden.filter(k=>k!=="biometrics");
      d.preset = null;
    } else return;
    if (inline) redrawEdit(); else redraw();
  });

  // ── v197 — Düzenleme modu: bölüme basılı tut (≈0,5 sn) ya da "Ana sayfamı düzenle" → bölümler tek satırlık şeritlere
  // dönüşür; tutamaçla (⠿) sürükle-bırak, göz ile gizle/göster, Bitti ile kaydet. Kart içi dokunmalar bu sırada kapalı.
  // Kütüphane yok: Pointer Events (dokunmatik + fare aynı kod). Titreşim: Capacitor Haptics varsa, yoksa navigator.vibrate.
  // U+FE0E: emoji yerine düz metin simgesi (Android'de renkli emojiye dönüşmesin).
  const ICONS = { readiness: "◎\uFE0E", steps: "✓\uFE0E", finding: "✦\uFE0E", widgets: "▦\uFE0E", goal: "◇\uFE0E", biometrics: "▤\uFE0E", cycle: "◐\uFE0E", immunity: "✚\uFE0E", weather: "☁\uFE0E", lab: "♥\uFE0E" };
  let _edit = null; // { order, hidden, vitals, preset }
  let _closeTimer = null;

  function haptic(kind = "light") {
    try {
      const H = window.Capacitor?.Plugins?.Haptics;
      if (H?.impact) {
        H.impact({ style: kind === "medium" ? "MEDIUM" : "LIGHT" });
        return;
      }
    } catch (_) {}
    try {
      navigator.vibrate?.(kind === "medium" ? 18 : 8);
    } catch (_) {}
  }

  let pane = "cards";
  function preview(sec) {
    const root = document.getElementById(sec.id);
    const txt = selector => root?.querySelector(selector)?.textContent.trim() || "";
    if (sec.key === "biometrics") return _edit.vitals.map(key => {
      const name = key === "bb" ? "Vital Enerji" : VITALS.find(v => v.key === key)?.label;
      return `<span>${esc(name)} <b>${esc(txt('[data-vital="' + key + '"] .vital-tile-val') || "—")}</b></span>`;
    }).join("");
    const summary = txt(".fresh-score") || txt(".ts-body strong") || txt("#immunity-inner-badge") ||
      txt(".card-sub") || txt("strong") || txt(".card-title") || txt("p");
    return esc(summary.slice(0,100) || "Veri bekleniyor");
  }

  // v379 — Üst panel anahtarı (Tam / Sade); sürüklenen listenin dışında durur.
  function ribbonRow(fresh) {
    const compact = _edit.ribbon === "compact";
    const btn = `<button type="button" class="hle-eye" data-hle-act="ribbon" aria-pressed="${compact}" aria-label="Üst panel: ${compact ? "Sade" : "Tam"}">${compact ? "Sade" : "Tam"}</button>`;
    const sub = compact ? "Yalnız başlık, zil ve profil" : "Hava, saat ve konum görünür";
    if (fresh) return `<div class="hle-strip hle-ribbon"><div class="hle-title"><strong>Üst panel</strong></div>
      <div class="hle-preview">${sub}</div><div class="hle-tools">${btn}</div></div>`;
    return `<div class="hle-strip hle-ribbon"><span class="hle-ico" aria-hidden="true">▭\uFE0E</span>
      <span class="hle-name">Üst panel <small>${sub}</small></span>${btn}</div>`;
  }

  function freshEditor() {
    const tabs = {cards:"Kartlar", presets:"Hazır düzen", metrics:"Ölçümler"};
    const ufuk = isUfuk();
    if (ufuk) {
      const compact = _edit.ribbon === "compact";
      const ribbonItem = `<div class="ufuk-card-row ufuk-card-ribbon">
        <div class="ufuk-card-meta"><strong>Üst panel</strong><small>${compact ? "Sade · başlık, zil ve profil" : "Tam · hava, saat ve konum"}</small></div>
        <button type="button" class="ufuk-switch" data-hle-act="ribbon" aria-pressed="${!compact}" aria-label="Üst panel: ${compact ? "Sade" : "Tam"}"></button>
      </div>`;
      const availCards = _edit.order.filter(k => sectionAvailable(k));
      const rows = availCards.map((k, idx) => {
        const sec = SECTIONS.find(x => x.key === k);
        const off = _edit.hidden.includes(k);
        const size = _edit.sizes[k] || "m";
        const label = ({biometrics:"Ölçümler",steps:"Planım"})[k] || sec.label;
        const meta = k === "biometrics"
          ? `<button type="button" class="ufuk-card-chip" data-hle-act="metrics">${_edit.vitals.length} ölçüm · Seç ›</button>`
          : (!off && SIZES[k] ? `<button type="button" class="ufuk-card-chip" data-hle-act="size" data-hle-key="${k}">${SIZE_LABEL[size]}</button>` : "");
        const toggle = sec.locked
          ? `<span class="ufuk-card-lock">Sabit</span>`
          : `<button type="button" class="ufuk-switch" data-hle-act="toggle" data-hle-key="${k}" aria-pressed="${!off}" aria-label="${esc(label)} ${off ? "göster" : "gizle"}"></button>`;
        return `<li class="hle-strip ufuk-card-row${off ? " is-off" : ""}" data-hle-key="${k}">
          <span class="hle-handle ufuk-card-handle" data-hle-handle="1" aria-label="Sürükle">⋮⋮</span>
          <div class="ufuk-card-meta"><strong>${esc(label)}</strong>${meta}</div>
          <span class="ufuk-card-acts">
            <button type="button" class="ufuk-card-arrow" data-hl-act="up" data-hl-key="${k}" ${idx === 0 ? "disabled" : ""} aria-label="Yukarı">↑</button>
            <button type="button" class="ufuk-card-arrow" data-hl-act="down" data-hl-key="${k}" ${idx === availCards.length - 1 ? "disabled" : ""} aria-label="Aşağı">↓</button>
            ${toggle}
          </span>
        </li>`;
      }).join("");
      return `<div class="hle-panel hle-fresh ufuk-hle" role="dialog" aria-label="Ana sayfam">
        <div class="hle-head"><strong>Ana sayfam</strong><button type="button" data-hle-act="cancel">Vazgeç</button></div>
        <div class="hle-tabs">${Object.entries(tabs).map(([key,title])=>`<button type="button" data-hle-act="page" data-pane="${key}" aria-pressed="${pane===key}">${title}</button>`).join("")}</div>
        ${pane==="cards"?`${ribbonItem}<ul class="hle-list ufuk-card-list" id="hle-list">${rows}</ul>`:`<div class="hle-list">${sheetHtml(_edit,pane)}</div>`}
        <button type="button" class="btn btn-primary" data-hle-act="done" ${_edit.vitals.length<4?"disabled":""}>${pane === "metrics" ? "Kaydet ve Bugün'e dön" : "Kaydet ve gör"}</button></div>`;
    }
    const cards = _edit.order.filter(k => sectionAvailable(k)).map(k => {
      const sec = SECTIONS.find(x => x.key === k);
      const off = _edit.hidden.includes(k);
      const size = _edit.sizes[k] || "m";
      const control = (act,label,disabled=false) => `<button type="button" data-hle-act="${act}" data-hle-key="${k}" ${disabled?"disabled":""}>${label}</button>`;
      return `<li class="hle-strip${off?" is-off":""}" data-hle-key="${k}">
        <div class="hle-title"><strong>${esc(({biometrics:"Ölçümler",steps:"Planım"})[k] || sec.label)}</strong>
        <span class="hle-handle" data-hle-handle="1" aria-label="Sürükle">⠿</span></div>
        ${off?"":`<div class="hle-preview size-${size}">${preview(sec)}</div>`}
        <div class="hle-tools">${sec.locked?"":control("toggle",off?"Göster":"Gizle")}${!off && k!=="biometrics" && SIZES[k]?control("size",SIZE_LABEL[size]):""}
        ${!off && k==="biometrics"?control("metrics","Ölçümleri seç"):""}
        <button type="button" data-hl-act="up" data-hl-key="${k}" aria-label="Yukarı">↑</button>
        <button type="button" data-hl-act="down" data-hl-key="${k}" aria-label="Aşağı">↓</button></div></li>`;
    }).join("");
    return `<div class="hle-panel hle-fresh" role="dialog" aria-label="Ana sayfam">
      <div class="hle-head"><strong>Ana sayfam</strong><button type="button" data-hle-act="cancel">Vazgeç</button></div>
      <div class="hle-tabs">${Object.entries(tabs).map(([key,title])=>`<button type="button" data-hle-act="page" data-pane="${key}" aria-pressed="${pane===key}">${title}</button>`).join("")}</div>
      ${pane==="cards"?`${ribbonRow(true)}<ul class="hle-list" id="hle-list">${cards}</ul>`:`<div class="hle-list">${sheetHtml(_edit,pane)}</div>`}
      <button type="button" class="btn btn-primary" data-hle-act="done" ${_edit.vitals.length<4?"disabled":""}>${isUfuk() && pane === "metrics" ? "Kaydet ve Bugün'e dön" : "Kaydet ve gör"}</button></div>`;
  }

  function editHtml() {
    if (window.VitalArcFresh?.active()) return freshEditor();
    const s = settings();
    const prof = autoProfile();
    const strips = _edit.order
      .filter((k) => sectionAvailable(k, s, prof))
      .map((k) => {
        const sec = SECTIONS.find((x) => x.key === k);
        const off = _edit.hidden.includes(k);
        return `<li class="hle-strip${off ? " is-off" : ""}${sec.locked ? " is-locked" : ""}" data-hle-key="${esc(k)}">
          <span class="hle-ico" aria-hidden="true">${esc(ICONS[k] || "•")}</span>
          <span class="hle-name">${esc(sec.label)}</span>
          ${
            SIZES[k] && !off
              ? `<button type="button" class="hle-size" data-hle-act="size" data-hle-key="${esc(k)}" aria-label="Kart boyutu: ${esc(SIZE_LABEL[_edit.sizes[k] || "m"])}">${esc(SIZE_LABEL[_edit.sizes[k] || "m"])}</button>`
              : ""
          }
          <button type="button" class="hle-eye" data-hle-act="toggle" data-hle-key="${esc(k)}" ${sec.locked ? "disabled" : ""} aria-label="${sec.locked ? "Sabit bölüm" : off ? "Göster" : "Gizle"}">${sec.locked ? "sabit" : off ? "Gizli" : "Açık"}</button>
          <span class="hle-handle" data-hle-handle="1" aria-label="Sürükle" role="button" tabindex="-1">⠿</span>
        </li>`;
      })
      .join("");
    return `<div class="hle-panel" role="dialog" aria-label="Ana sayfa düzenleme modu">
      <div class="hle-head">
        <div><strong>Ana sayfamı düzenle</strong><p>Sıralamak için ⠿ tutamacından sürükle. Gizlemek için “Açık”, boyut için “Normal” düğmesine dokun.</p></div>
        <button type="button" class="btn btn-primary btn-sm" data-hle-act="done">Bitti</button>
      </div>
      ${ribbonRow(false)}
      <ul class="hle-list" id="hle-list">${strips}</ul>
      <div class="hle-foot">
        <button type="button" class="btn btn-sm" data-hle-act="more">${window.VitalArcFresh?.active() ? "Hazır düzenler ve kısayollar" : "Hazır düzenler ve metrikler"}</button>
        <button type="button" class="btn btn-sm" data-hle-act="cancel">Vazgeç</button>
      </div>
    </div>`;
  }

  function openEdit(initialPane = "cards") {
    if (!enabled()) return;
    if (_closeTimer) {
      clearTimeout(_closeTimer);
      _closeTimer = null;
    }
    const d = currentDraft();
    pane = initialPane === "metrics" ? "metrics" : "cards";
    _edit = d;
    let host = document.getElementById("hle-overlay");
    if (!host) {
      host = document.createElement("div");
      host.id = "hle-overlay";
      host.className = "hle-overlay";
      document.body.appendChild(host);
    }
    host.innerHTML = editHtml();
    host.classList.remove("hle-static");
    host.classList.add("open");
    if (document.getElementById("hl-hint")) {
      try {
        localStorage.setItem(hintKey(), String(Date.now()));
      } catch (_) {}
      document.getElementById("hl-hint")?.remove();
    }
    document.documentElement.classList.add("hle-lock");
    haptic("medium");
  }

  function closeEdit() {
    _edit = null;
    const host = document.getElementById("hle-overlay");
    host?.classList.remove("open");
    document.documentElement.classList.remove("hle-lock");
    if (_closeTimer) {
      clearTimeout(_closeTimer);
      _closeTimer = null;
    }
    const animateClose =
      host &&
      document.documentElement.hasAttribute("data-ufuk") &&
      !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (animateClose) {
      _closeTimer = setTimeout(() => {
        _closeTimer = null;
        if (!_edit && !host.classList.contains("open")) host.replaceChildren();
      }, 220);
    } else {
      host?.replaceChildren();
    }
  }

  function redrawEdit() {
    const host = document.getElementById("hle-overlay");
    if (!host || !_edit) return;
    // v230 — her dokunuşta panelin kayma/sallanma animasyonu yeniden oynamasın (titreme gibi görünüyordu).
    host.classList.add("hle-static");
    const top = host.querySelector(".hle-list")?.scrollTop || 0;
    host.innerHTML = editHtml();
    host.querySelector(".hle-list").scrollTop = top;
  }

  // Görünen şerit sırası → tam sıra (görünmeyen bölümler göreli yerlerini korur).
  function mergeVisibleOrder(visibleKeys) {
    const vis = new Set(visibleKeys);
    const q = [...visibleKeys];
    return _edit.order.map((k) => (vis.has(k) ? q.shift() : k));
  }

  async function doneEdit() {
    const fresh = window.VitalArcFresh?.active();
    if (fresh && _edit.vitals.length<4) return C().toast?.("En az 4 ölçüm seç.");
    if (!_edit.vitals.length) return C().toast?.("En az bir ölçüm seç.");
    const value = {
      v: 1,
      preset: fresh ? _edit.preset : null,
      order: _edit.order,
      hidden: _edit.hidden,
      rings: isUfuk() ? cleanRings(_edit.rings || getUfukRings()) : undefined,
      vitals: _edit.vitals,
      widgets: fresh ? _edit.widgets : Array.isArray(layout(settings())?.widgets) ? layout(settings()).widgets : null,
      sizes: cleanSizes(_edit.sizes),
      ribbon: _edit.ribbon || null,
      updated_at: new Date().toISOString(),
    };
    const prev = settings()?.home_layout ?? null;
    const changedLarge = Object.entries(value.sizes).filter(([, v]) => v === "l").map(([k]) => k);
    try {
      await persist(value);
    } catch (e) {
      C().toast?.(`Kaydedilemedi: ${e.message}`);
      return;
    }
    closeEdit();
    changedLarge.forEach((k) => _openedOnce.delete(k));
    rerenderHome();
    showUndo("Ana sayfa düzenin kaydedildi.", prev);
  }

  // Sürükle-bırak (tutamaç).
  let _drag = null;
  function onHandleDown(ev) {
    const vHandle = ev.target?.closest?.("[data-hl-vital-handle]");
    if (vHandle && _edit) {
      const row = vHandle.closest(".ufuk-vm-row");
      const list = document.getElementById("ufuk-vm-list");
      if (!row || !list) return;
      ev.preventDefault();
      const rect = row.getBoundingClientRect();
      const ph = document.createElement("li");
      ph.className = "hle-placeholder ufuk-vm-placeholder";
      ph.style.height = `${rect.height}px`;
      row.after(ph);
      row.classList.add("is-dragging");
      row.style.width = `${rect.width}px`;
      row.style.left = `${rect.left}px`;
      row.style.top = `${rect.top}px`;
      _drag = { kind: "vital", strip: row, ph, list, offY: ev.clientY - rect.top, pid: ev.pointerId, lastY: ev.clientY, raf: 0 };
      try {
        vHandle.setPointerCapture(ev.pointerId);
      } catch (_) {}
      haptic("light");
      return;
    }
    const handle = ev.target?.closest?.("[data-hle-handle]");
    if (!handle || !_edit) return;
    const strip = handle.closest(".hle-strip");
    const list = document.getElementById("hle-list");
    if (!strip || !list) return;
    ev.preventDefault();
    const rect = strip.getBoundingClientRect();
    const ph = document.createElement("li");
    ph.className = "hle-placeholder";
    ph.style.height = `${rect.height}px`;
    strip.after(ph);
    strip.classList.add("is-dragging");
    strip.style.width = `${rect.width}px`;
    strip.style.left = `${rect.left}px`;
    strip.style.top = `${rect.top}px`;
    _drag = { kind: "card", strip, ph, list, offY: ev.clientY - rect.top, pid: ev.pointerId, lastY: ev.clientY, raf: 0 };
    try {
      handle.setPointerCapture(ev.pointerId);
    } catch (_) {}
    haptic("light");
  }
  function placeAt(y) {
    const d = _drag;
    d.strip.style.top = `${y - d.offY}px`;
    const selector = d.kind === "vital" ? ".ufuk-vm-row:not(.is-dragging)" : ".hle-strip:not(.is-dragging)";
    const others = [...d.list.querySelectorAll(selector)];
    let before = null;
    for (const o of others) {
      const r = o.getBoundingClientRect();
      if (y < r.top + r.height / 2) {
        before = o;
        break;
      }
    }
    if (before) {
      if (d.ph.nextElementSibling !== before) {
        d.list.insertBefore(d.ph, before);
        haptic("light");
      }
    } else if (d.list.lastElementChild !== d.ph) {
      d.list.appendChild(d.ph);
      haptic("light");
    }
  }
  function autoScroll() {
    const d = _drag;
    if (!d) return;
    const scroller = d.kind === "vital" ? d.list.closest(".hle-list") || d.list : d.list;
    const r = scroller.getBoundingClientRect();
    const edge = 48;
    let dy = 0;
    if (d.lastY < r.top + edge) dy = -8;
    else if (d.lastY > r.bottom - edge) dy = 8;
    if (dy) {
      scroller.scrollTop += dy;
      placeAt(d.lastY);
    }
    d.raf = requestAnimationFrame(autoScroll);
  }
  function onMove(ev) {
    if (!_drag || ev.pointerId !== _drag.pid) return;
    ev.preventDefault();
    _drag.lastY = ev.clientY;
    if (!_drag.raf) _drag.raf = requestAnimationFrame(autoScroll);
    placeAt(ev.clientY);
  }
  function onUp(ev) {
    if (!_drag || (ev && ev.pointerId !== _drag.pid)) return;
    const d = _drag;
    _drag = null;
    cancelAnimationFrame(d.raf);
    d.strip.classList.remove("is-dragging");
    d.strip.style.cssText = "";
    d.ph.replaceWith(d.strip);
    if (d.kind === "vital") {
      _edit.vitals = [...d.list.querySelectorAll(".ufuk-vm-row")].map((el) => el.getAttribute("data-vm-key")).filter((k) => VIT_KEYS.includes(k));
      _edit.preset = null;
      haptic("medium");
      redrawEdit();
      return;
    }
    const keys = [...d.list.querySelectorAll(".hle-strip")].map((el) => el.getAttribute("data-hle-key"));
    _edit.order = mergeVisibleOrder(keys);
    _edit.preset = null;
    haptic("medium");
  }
  document.addEventListener("pointerdown", onHandleDown, { passive: false });
  document.addEventListener("pointermove", onMove, { passive: false });
  document.addEventListener("pointerup", onUp);
  document.addEventListener("pointercancel", onUp);

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-hle-act], [data-hl-act='edit']");
    if (!b) return;
    if (b.getAttribute("data-hl-act") === "edit") return openEdit();
    if (!_edit) return;
    const act = b.getAttribute("data-hle-act");
    if (act === "page" || act === "metrics") {
      pane = act === "metrics" ? "metrics" : b.dataset.pane;
      redrawEdit();
      document.querySelector("#hle-overlay .hle-list").scrollTop = 0;
    } else if (act === "done") doneEdit();
    else if (act === "cancel") closeEdit();
    else if (act === "more") {
      const draft = _edit;
      closeEdit();
      if (window.VitalArcFresh?.active()) {
        _draft = { ...currentDraft(), ...draft };
        redraw();
      } else open();
    } else if (act === "size") {
      const k = b.getAttribute("data-hle-key");
      const opts = SIZES[k] || ["m"];
      const cur = _edit.sizes[k] || "m";
      _edit.sizes[k] = opts[(opts.indexOf(cur) + 1) % opts.length];
      if (_edit.sizes[k] === "m") delete _edit.sizes[k];
      _edit.preset = null;
      haptic("light");
      redrawEdit();
    } else if (act === "ribbon") {
      _edit.ribbon = _edit.ribbon === "compact" ? null : "compact";
      haptic("light");
      redrawEdit();
    } else if (act === "toggle") {
      const k = b.getAttribute("data-hle-key");
      _edit.hidden = _edit.hidden.includes(k) ? _edit.hidden.filter((x) => x !== k) : [..._edit.hidden, k];
      _edit.preset = null;
      haptic("light");
      redrawEdit();
    }
  });

  // Basılı tutma: ana sayfadaki bir bölümde ≈0,5 sn, parmak 10 px'ten fazla kıpırdamazsa ve hedef bir düğme/bağlantı/
  // form alanı değilse düzenleme modu açılır. Kaydırma ya da karusel kaydırması basılı tutmayı iptal eder.
  const LP_MS = 520;
  let _lp = null;
  function lpCancel() {
    if (_lp) clearTimeout(_lp.t);
    _lp = null;
  }
  document.addEventListener(
    "pointerdown",
    (ev) => {
      if (_edit || !enabled() || ev.button > 0) return;
      const panel = document.getElementById("tab-dashboard");
      if (!panel || !panel.contains(ev.target) || panel.offsetParent === null) return;
      if (ev.target.closest("button, a, input, select, textarea, label, [role='tab'], [contenteditable], .hl-edit-bar")) return;
      const sec = SECTIONS.find((x) => {
        const el = document.getElementById(x.id);
        return el && el.contains(ev.target);
      });
      if (!sec) return;
      lpCancel();
      _lp = {
        x: ev.clientX,
        y: ev.clientY,
        t: setTimeout(() => {
          _lp = null;
          _suppressClick = true;
          setTimeout(() => (_suppressClick = false), 600);
          openEdit();
        }, LP_MS),
      };
    },
    { passive: true }
  );
  document.addEventListener(
    "pointermove",
    (ev) => {
      if (_lp && (Math.abs(ev.clientX - _lp.x) > 10 || Math.abs(ev.clientY - _lp.y) > 10)) lpCancel();
    },
    { passive: true }
  );
  ["pointerup", "pointercancel", "scroll"].forEach((t) => document.addEventListener(t, lpCancel, { passive: true, capture: true }));
  // Basılı tutmanın ardından gelen tıklama ve Android uzun basma menüsü yutulur.
  let _suppressClick = false;
  document.addEventListener(
    "click",
    (ev) => {
      if (_suppressClick && !ev.target?.closest?.("#hle-overlay")) {
        ev.preventDefault();
        ev.stopPropagation();
        _suppressClick = false;
      }
    },
    true
  );
  document.addEventListener("contextmenu", (ev) => {
    if (!enabled()) return;
    const panel = document.getElementById("tab-dashboard");
    if ((panel && panel.contains(ev.target) && !ev.target.closest("input, textarea")) || ev.target?.closest?.("#hle-overlay")) ev.preventDefault();
  });

  // ── v198 — Geri al: kaydetme / sıfırlamadan sonra 6 sn'lik bildirim; dokununca önceki düzen geri yazılır.
  let _undoTimer = 0;
  function showUndo(msg, prev) {
    let bar = document.getElementById("hl-undo");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "hl-undo";
      bar.className = "hl-undo";
      bar.setAttribute("role", "status");
      document.body.appendChild(bar);
    }
    bar.innerHTML = `<span>✓ ${esc(msg)}</span><button type="button" data-hl-undo="1">Geri al</button>`;
    bar._prev = prev;
    bar.classList.add("show");
    clearTimeout(_undoTimer);
    _undoTimer = setTimeout(() => bar.classList.remove("show"), 6000);
  }
  document.addEventListener("click", async (ev) => {
    const b = ev.target?.closest?.("[data-hl-undo]");
    if (!b) return;
    const bar = document.getElementById("hl-undo");
    const prev = bar?._prev ?? null;
    bar?.classList.remove("show");
    clearTimeout(_undoTimer);
    try {
      await persist(prev,true);
      _openedOnce.clear();
      rerenderHome();
      C().toast?.("Önceki düzen geri getirildi.");
    } catch (e) {
      C().toast?.(`Geri alınamadı: ${e.message}`);
    }
  });

  // ── v198 — İlk seferlik ipucu: beta kullanıcısı ana sayfayı ilk gördüğünde bir kez.
  function hintKey() {
    return `vitalarc_hl_hint_${C().getAuth?.()?.userId || "anon"}`;
  }
  function maybeShowHint() {
    if (!enabled() || _edit) return;
    const panel = document.getElementById("tab-dashboard");
    if (!panel || panel.offsetParent === null) return;
    try {
      if (localStorage.getItem(hintKey())) return;
    } catch (_) {
      return;
    }
    if (document.getElementById("hl-hint")) return;
    const el = document.createElement("div");
    el.id = "hl-hint";
    el.className = "hl-hint";
    el.setAttribute("role", "note");
    el.innerHTML = `<div><strong>Yeni: ana sayfanı düzenle</strong><p>Bir bölüme basılı tut; sırala, küçült ya da gizle.</p></div>
      <div class="hl-hint-btns"><button type="button" class="btn btn-primary btn-sm" data-hl-hint="try">Dene</button><button type="button" class="btn btn-sm" data-hl-hint="ok">Tamam</button></div>`;
    panel.prepend(el);
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-hl-hint]");
    if (!b) return;
    try {
      localStorage.setItem(hintKey(), String(Date.now()));
    } catch (_) {}
    document.getElementById("hl-hint")?.remove();
    if (b.getAttribute("data-hl-hint") === "try") openEdit();
  });

  function init(deps) {
    if (typeof deps?.getSettings === "function") _getSettings = deps.getSettings;
  }

  window.VitalArcHomeLayout = { init, enabled, pinVital, apply, applyDom, open, openEdit, closeEdit, ufukRings: getUfukRings, PRESETS, SECTIONS, VITALS, SIZES };
})();
