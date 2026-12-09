// v195 — Ana sayfamı düzenle (beta). Yalnızca `athlete_settings.feature_flags.home_layout === true` olan kullanıcıda
// görünür (yönetici paneli → Sistem → Beta özellikleri). Kullanıcı bölümleri gösterir/gizler, sıralar, hazırlık kartının
// altındaki 4 metriği seçer veya hazır düzen (Sade / Sporcu / Sağlık takibi / Hepsi) uygular. Kayıt
// `athlete_settings.home_layout`'a yazılır (telefon ve web aynı). Tercih yoksa ankete/odağa göre otomatik düzen aynen sürer.
(function () {
  "use strict";

  const FLAG = "home_layout";
  // Hazırlık kartı her zaman görünür (ana sayfanın çekirdeği); diğerleri gizlenebilir.
  const SECTIONS = [
    { key: "readiness", id: "home-readiness-hero", label: "Hazırlık & öne çıkan metrikler", locked: true },
    { key: "goal", id: "home-goal-card", label: "Hedefim" },
    { key: "biometrics", id: "home-bars-card", label: "Biyometri barları" },
    { key: "cycle", id: "cycle-dashboard-card", label: "Döngü" },
    { key: "immunity", id: "immunity-radar-card", label: "Bağışıklık radarı" },
    { key: "weather", id: "evening-weather-card", label: "Hava & yürüyüş" },
    { key: "lab", id: "lab-carousel-section", label: "Sağlık laboratuvarı (tansiyon, EKG…)" },
  ];
  const VITALS = [
    { key: "sleep", label: "Uyku" },
    { key: "hrv", label: "HRV" },
    { key: "hr", label: "Dinlenik nabız" },
    { key: "bb", label: "Body Battery" },
    { key: "stress", label: "Stres" },
    { key: "resp_spo2", label: "SpO₂ / solunum" },
    { key: "today_live", label: "Adım" },
  ];
  const PRESETS = {
    simple: {
      label: "Sade",
      sub: "Yalnızca hazırlık ve biyometri",
      order: ["readiness", "biometrics", "goal", "cycle", "immunity", "weather", "lab"],
      hidden: ["goal", "immunity", "weather", "lab"],
      vitals: ["sleep", "hrv", "hr", "today_live"],
    },
    athlete: {
      label: "Sporcu",
      sub: "Toparlanma, hava, antrenmana hazırlık",
      order: ["readiness", "biometrics", "weather", "goal", "immunity", "cycle", "lab"],
      hidden: [],
      vitals: ["hrv", "sleep", "bb", "today_live"],
    },
    health: {
      label: "Sağlık takibi",
      sub: "Tansiyon, EKG, bağışıklık önde",
      order: ["readiness", "lab", "immunity", "biometrics", "cycle", "goal", "weather"],
      hidden: [],
      vitals: ["hr", "sleep", "hrv", "resp_spo2"],
    },
    all: {
      label: "Hepsi",
      sub: "Tüm bölümler, otomatik sıra",
      order: null,
      hidden: [],
      vitals: null,
    },
  };

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const C = () => window.VitalArcCardio || {};
  let _getSettings = () => null;
  let _draft = null;

  function settings() {
    return _getSettings() || null;
  }
  function enabled(s = settings()) {
    return Boolean(s?.feature_flags && s.feature_flags[FLAG] === true);
  }
  function layout(s = settings()) {
    if (!enabled(s)) return null;
    const l = s?.home_layout;
    return l && typeof l === "object" ? l : null;
  }
  const SEC_KEYS = SECTIONS.map((x) => x.key);
  const VIT_KEYS = VITALS.map((x) => x.key);
  function cleanOrder(arr) {
    const out = (Array.isArray(arr) ? arr : []).filter((k, i, a) => SEC_KEYS.includes(k) && a.indexOf(k) === i);
    SEC_KEYS.forEach((k) => {
      if (!out.includes(k)) out.push(k);
    });
    return out;
  }

  // getHomeProfile çıktısının üstüne kullanıcının tercihini uygular (sıra + öne çıkan metrikler).
  function apply(profile, s) {
    const l = layout(s);
    if (!profile || !l) return profile;
    const next = { ...profile };
    if (Array.isArray(l.order) && l.order.length) {
      const orders = {};
      cleanOrder(l.order).forEach((k, i) => (orders[k] = (i + 1) * 10));
      next.orders = orders;
      next.userOrder = true;
    }
    if (Array.isArray(l.vitals) && l.vitals.length) {
      next.vitalKeys = l.vitals.filter((k) => VIT_KEYS.includes(k)).slice(0, 4);
    }
    return next;
  }

  // DOM: gizli bölümler, hedef kartı sırası, Düzenle düğmesi.
  function applyDom(s = settings()) {
    const on = enabled(s);
    const l = layout(s);
    const hidden = new Set(on && l && Array.isArray(l.hidden) ? l.hidden : []);
    SECTIONS.forEach((sec) => {
      const el = document.getElementById(sec.id);
      if (!el) return;
      el.classList.toggle("hl-off", !sec.locked && hidden.has(sec.key));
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
      bar.innerHTML = `<button type="button" class="btn btn-sm" data-hl-act="open">Ana sayfamı düzenle</button><span class="hl-edit-meta">Düzen: ${esc(pName)} · <span class="hl-beta">Beta</span></span>`;
    }
  }

  // Kişisel tercih olmadan (ankete / odağa göre) otomatik sıra ve metrikler.
  function autoProfile() {
    const s = settings();
    return window.GarminProfile?.getHomeProfile?.(s) || window.GarminProfile?.getFocusProfile?.(s?.focus_mode) || {};
  }
  function autoOrderOf(prof) {
    return cleanOrder(
      Object.entries({ goal: 15, ...(prof.orders || {}) })
        .sort((a, b) => a[1] - b[1])
        .map(([k]) => k)
    );
  }

  // v195.1 — Profile/saate uymayan seçenekler düzenleyicide gösterilmez:
  // döngü yalnız kadın profilde, "Hedefim" yalnız ankette hedef seçilmişse, metrikler saatin desteklediklerinden.
  function sectionAvailable(key, s = settings(), prof = autoProfile()) {
    if (key === "cycle") return String(s?.gender || "").toLowerCase() === "female";
    if (key === "goal") return Array.isArray(prof?.goals) && prof.goals.length > 0;
    return true;
  }
  function vitalSupported(key, s = settings()) {
    const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, []) || {};
    if (key === "hrv") return caps.hrv !== false;
    if (key === "bb") return caps.body_battery !== false;
    if (key === "stress") return caps.stress !== false;
    if (key === "resp_spo2") return caps.respiration !== false || caps.spo2 !== false;
    return true;
  }
  // Seçimi desteklenenlerle sınırlar, eksik kalırsa uygun metriklerle 4'e tamamlar.
  function fitVitals(list) {
    const out = (list || []).filter((k, i, a) => VIT_KEYS.includes(k) && vitalSupported(k) && a.indexOf(k) === i).slice(0, 4);
    for (const k of ["sleep", "hr", "today_live", "hrv", "resp_spo2", "bb", "stress"]) {
      if (out.length >= 4) break;
      if (!out.includes(k) && vitalSupported(k)) out.push(k);
    }
    return out;
  }

  function currentDraft() {
    const s = settings();
    const l = layout(s);
    const prof = autoProfile();
    const autoOrder = autoOrderOf(prof);
    return {
      preset: l?.preset || null,
      order: cleanOrder(l?.order?.length ? l.order : autoOrder),
      hidden: Array.isArray(l?.hidden) ? l.hidden.filter((k) => SEC_KEYS.includes(k)) : [],
      vitals: fitVitals(Array.isArray(l?.vitals) && l.vitals.length ? l.vitals : prof.vitalKeys || ["sleep", "hrv", "bb", "today_live"]),
    };
  }

  function sheetHtml() {
    const d = _draft;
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
      return `<button type="button" class="hl-chip${on ? " is-on" : ""}" data-hl-act="vital" data-hl-key="${esc(v.key)}">${esc(v.label)}</button>`;
    }).join("");
    return `<div class="hl-sheet">
      <div class="hl-head"><h3>Ana sayfamı düzenle <span class="hl-beta">Beta</span></h3>
        <button type="button" class="btn btn-sm" data-hl-act="close">Kapat</button></div>
      <div class="hl-sec-title">Hazır düzenler</div>
      <div class="hl-presets">${presets}</div>
      <div class="hl-sec-title">Bölümler <span>göster / gizle, sırala</span></div>
      <ul class="hl-list">${rows}</ul>
      <div class="hl-sec-title">Öne çıkan 4 metrik <span>${esc(d.vitals.length)}/4 seçili</span></div>
      <div class="hl-chips">${vit}</div>
      <div class="hl-note">Saatin desteklemediği metrik seçilirse yerine sıradaki uygun metrik gösterilir.</div>
      <div class="hl-actions">
        <button type="button" class="btn btn-primary" data-hl-act="save">Kaydet</button>
        <button type="button" class="btn" data-hl-act="reset">Varsayılana dön</button>
      </div>
    </div>`;
  }

  function redraw() {
    C().openSheet?.(sheetHtml());
  }

  function open() {
    if (!enabled()) return;
    _draft = currentDraft();
    redraw();
  }

  async function persist(value) {
    const sb = C().getSb?.();
    const uid = C().getAuth?.()?.userId;
    if (!sb || !uid) throw new Error("Oturum bulunamadı.");
    const { error } = await sb.from("athlete_settings").update({ home_layout: value }).eq("user_id", uid);
    if (error) throw new Error(error.message || "Kaydedilemedi.");
    const s = settings();
    if (s) s.home_layout = value;
  }

  function rerenderHome() {
    try {
      window.renderDashboard?.();
    } catch (_) {}
    applyDom();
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
      updated_at: new Date().toISOString(),
    };
    try {
      await persist(value);
    } catch (e) {
      C().toast?.(`Kaydedilemedi: ${e.message}`);
      return;
    }
    C().closeSheet?.();
    rerenderHome();
    C().toast?.("✓ Ana sayfa düzenin kaydedildi.");
  }

  async function reset() {
    try {
      await persist(null);
    } catch (e) {
      C().toast?.(`Sıfırlanamadı: ${e.message}`);
      return;
    }
    C().closeSheet?.();
    rerenderHome();
    C().toast?.("Varsayılan düzene dönüldü (hedefine göre otomatik).");
  }

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-hl-act]");
    if (!b) return;
    const act = b.getAttribute("data-hl-act");
    const key = b.getAttribute("data-hl-key") || "";
    if (act === "open") return open();
    if (!_draft) return;
    if (act === "close") return C().closeSheet?.();
    if (act === "save") return save();
    if (act === "reset") return reset();
    const d = _draft;
    if (act === "preset" && PRESETS[key]) {
      const p = PRESETS[key];
      const prof = autoProfile();
      d.preset = key;
      d.order = cleanOrder(p.order || autoOrderOf(prof));
      d.hidden = [...p.hidden];
      d.vitals = fitVitals(p.vitals || prof.vitalKeys || ["sleep", "hrv", "bb", "today_live"]);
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
    } else if (act === "vital") {
      if (d.vitals.includes(key)) d.vitals = d.vitals.filter((k) => k !== key);
      else if (d.vitals.length < 4) d.vitals = [...d.vitals, key];
      else {
        C().toast?.("En fazla 4 metrik seçebilirsin; önce birini kaldır.");
        return;
      }
      d.preset = null;
    } else return;
    redraw();
  });

  function init(deps) {
    if (typeof deps?.getSettings === "function") _getSettings = deps.getSettings;
  }

  window.VitalArcHomeLayout = { init, enabled, apply, applyDom, open, PRESETS, SECTIONS, VITALS };
})();
