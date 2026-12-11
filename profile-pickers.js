// v273 — Ayarlar › Profil ve Hedeflerim seçicileri (window.VitalArcPickers: render, open).
// Elle yazma yok: satıra dokununca alttan pencere açılır — doğum tarihi tekerlek (gün·ay·yıl), boy/kilo/hedefler
// cetvel, cinsiyet kartlar. "Kaydet" yalnız o alanı yazar (window.saveProfilePatch / saveGoalPatch, app.js);
// cinsiyet kartı dokununca kaydedilir. Satırlar index.html'de sabittir (Sen araması öğe referanslarını tutar);
// render yalnız #pk-val-* ve #pk-sub-* metinlerini günceller.
(function () {
  "use strict";

  const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
  const GENDERS = [
    ["female", "Kadın"],
    ["male", "Erkek"],
    ["unspecified", "Belirtmek istemiyorum"],
  ];
  const TICK = 10; // cetvelde bir adımın piksel genişliği
  const ROW_H = 40; // tekerlekte bir satırın yüksekliği

  const settings = () => window.__vaSettings?.() || {};
  const goals = () => settings().goals || {};
  const fmtNum = (n, dec) => Number(n).toLocaleString("tr-TR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  const haptic = () => {
    try {
      if (typeof window.triggerHapticTap === "function") window.triggerHapticTap(4);
    } catch (_) {}
  };
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };

  // ---- Alan tanımları ----
  const RULERS = {
    height: { title: "Boy", unit: "cm", min: 120, max: 230, step: 1, dec: 0, label: 10, def: () => settings().height_cm || 170 },
    weight: { title: "Kilo", unit: "kg", min: 30, max: 250, step: 0.1, dec: 1, label: 5, def: () => settings().weight_kg || 70 },
    steps: { title: "Günlük adım hedefi", unit: "adım", min: 1000, max: 50000, step: 500, dec: 0, label: 5000, def: () => goals().steps_daily || 10000 },
    active: { title: "Haftalık aktif dakika", unit: "dk", min: 30, max: 1500, step: 10, dec: 0, label: 100, def: () => goals().active_week_min || 150 },
    goalWeight: {
      title: "Hedef kilo",
      unit: "kg",
      min: 30,
      max: 250,
      step: 0.5,
      dec: 1,
      label: 5,
      def: () => goals().weight_kg || settings().weight_kg || 70,
      clearLabel: "Hedef yok",
    },
  };

  function latestScale() {
    const r = window.GarminBodyScale?.getRecords?.()?.[0];
    return r && r.weight_kg != null ? r : null;
  }

  // ---- Satır metinleri ----
  function render() {
    const s = settings();
    const age = window.GarminProfile?.getAgeInfo?.(s)?.age;
    const bd = parseIso(s.birth_date);
    setText("pk-val-birth", bd ? `${bd.d} ${MONTHS[bd.m - 1]} ${bd.y}` : "Seç");
    setText("pk-sub-birth", bd && age != null ? `${age} yaş · nabız bölgeleri için` : "Yaş → nabız bölgeleri ve sağlık yaşı");
    setText("pk-val-height", s.height_cm != null ? `${fmtNum(s.height_cm, 0)} cm` : "Seç");
    setText("pk-sub-height", "VKİ ve kalori için");
    setText("pk-val-weight", s.weight_kg != null ? `${fmtNum(s.weight_kg, 1)} kg` : "Seç");
    const sc = latestScale();
    let wSub = "Boy + kilo → VKİ ve kalori";
    if (sc && s.weight_kg != null && Math.abs(Number(sc.weight_kg) - Number(s.weight_kg)) < 0.05) {
      const d = new Date(sc.measured_at);
      wSub = `Tartıdan geldi · ${Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("tr-TR", { day: "numeric", month: "short" })}`;
    } else if (s.weight_kg != null) {
      wSub = "Elle girildi · yeni tartı ölçümü günceller";
    }
    setText("pk-sub-weight", wSub);
    const g = GENDERS.find(([k]) => k === (s.gender || "unspecified"));
    setText("pk-sub-gender", "Tahlil aralıkları ve döngü takibi");
    setText("pk-val-gender", g && s.gender && s.gender !== "unspecified" ? g[1] : "Belirtilmedi");
    const gl = goals();
    setText("pk-val-steps", `${fmtNum(gl.steps_daily || 10000, 0)} adım`);
    setText("pk-sub-steps", gl.steps_daily ? "Her gün" : "Varsayılan · her gün");
    setText("pk-sub-active", gl.active_week_min ? "Her hafta" : "Varsayılan · DSÖ önerisi");
    setText("pk-val-active", `${fmtNum(gl.active_week_min || 150, 0)} dk`);
    setText("pk-val-goalWeight", gl.weight_kg ? `${fmtNum(gl.weight_kg, 1)} kg` : "Hedef yok");
    let gwSub = "İsteğe bağlı";
    const cur = Number(sc?.weight_kg ?? s.weight_kg);
    if (gl.weight_kg && Number.isFinite(cur) && cur > 0) {
      const diff = Math.round((cur - Number(gl.weight_kg)) * 10) / 10;
      gwSub = Math.abs(diff) < 0.1 ? `Şu an ${fmtNum(cur, 1)} kg · hedeftesin` : `Şu an ${fmtNum(cur, 1)} kg · ${fmtNum(Math.abs(diff), 1)} kg ${diff > 0 ? "vermen" : "alman"} gerekiyor`;
    }
    setText("pk-sub-goalWeight", gwSub);
  }

  function parseIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    return m ? { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) } : null;
  }
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  // ---- Pencere ----
  let sheet = null;
  let active = null; // { key, read(): value }

  function ensureSheet() {
    if (sheet) return sheet;
    sheet = document.createElement("div");
    sheet.className = "bottom-sheet-backdrop";
    sheet.id = "va-picker-sheet";
    sheet.innerHTML = `<div class="bottom-sheet vp-sheet" role="dialog" aria-modal="true" aria-labelledby="vp-title">
      <div class="bottom-sheet-handle"></div>
      <h3 class="vp-title" id="vp-title"></h3>
      <div id="vp-body"></div>
      <div class="vp-actions" id="vp-actions">
        <button type="button" class="btn vp-clear hidden" data-vp="clear"></button>
        <button type="button" class="btn" data-vp="cancel">Vazgeç</button>
        <button type="button" class="btn btn-primary" data-vp="save">Kaydet</button>
      </div>
    </div>`;
    document.body.appendChild(sheet);
    sheet.addEventListener("click", (ev) => {
      if (ev.target === sheet) return close();
      const b = ev.target.closest("[data-vp],[data-vp-gender],[data-vp-nudge]");
      if (!b) return;
      if (b.dataset.vpGender) return saveGender(b.dataset.vpGender);
      if (b.dataset.vpNudge) return active?.nudge?.(Number(b.dataset.vpNudge));
      const act = b.dataset.vp;
      if (act === "cancel") close();
      else if (act === "save") commit();
      else if (act === "clear") commit(null);
    });
    return sheet;
  }

  function close() {
    sheet?.classList.remove("open");
    active = null;
  }

  function show(title, bodyHtml, opts = {}) {
    ensureSheet();
    setText("vp-title", title);
    document.getElementById("vp-body").innerHTML = bodyHtml;
    sheet.querySelector("#vp-actions").classList.toggle("hidden", Boolean(opts.noActions));
    const clr = sheet.querySelector('[data-vp="clear"]');
    clr.classList.toggle("hidden", !opts.clearLabel);
    clr.textContent = opts.clearLabel || "";
    sheet.classList.add("open");
  }

  // ---- Cetvel ----
  function openRuler(key) {
    const c = RULERS[key];
    const n = Math.round((c.max - c.min) / c.step);
    const clampIdx = (i) => Math.max(0, Math.min(n, i));
    const valOf = (i) => Math.round((c.min + clampIdx(i) * c.step) * 10) / 10;
    let labels = "";
    for (let i = 0; i <= n; i++) {
      const v = valOf(i);
      if (Math.abs(v / c.label - Math.round(v / c.label)) < 1e-6) {
        labels += `<span class="vp-major" style="left:${i * TICK}px"><i></i><b>${fmtNum(v, 0)}</b></span>`;
      }
    }
    show(
      c.title,
      `<div class="vp-big"><span id="vp-val"></span> <small>${c.unit}</small></div>
      <div class="vp-ruler-wrap">
        <button type="button" class="vp-nudge" data-vp-nudge="-1" aria-label="Azalt">−</button>
        <div class="vp-ruler" id="vp-ruler" tabindex="0" aria-label="${c.title}"><div class="vp-track" style="width:${n * TICK + 1}px">${labels}</div></div>
        <button type="button" class="vp-nudge" data-vp-nudge="1" aria-label="Artır">+</button>
      </div>`,
      { clearLabel: c.clearLabel }
    );
    const ru = document.getElementById("vp-ruler");
    const valEl = document.getElementById("vp-val");
    const idx = () => clampIdx(Math.round(ru.scrollLeft / TICK));
    let last = -1;
    let snapT;
    const paint = () => {
      const i = idx();
      if (i !== last) {
        if (last !== -1) haptic();
        last = i;
        valEl.textContent = fmtNum(valOf(i), c.dec);
      }
    };
    ru.addEventListener("scroll", () => {
      paint();
      clearTimeout(snapT);
      snapT = setTimeout(() => ru.scrollTo({ left: idx() * TICK, behavior: "smooth" }), 140);
    });
    ru.addEventListener("keydown", (ev) => {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") (ev.preventDefault(), nudge(-1));
      if (ev.key === "ArrowRight" || ev.key === "ArrowUp") (ev.preventDefault(), nudge(1));
    });
    const nudge = (d) => {
      ru.scrollLeft = clampIdx(idx() + d) * TICK;
      paint();
    };
    // Pencere açıldıktan sonra konumlanır (display:none iken scrollLeft işlemez).
    requestAnimationFrame(() => {
      const pad = ru.clientWidth / 2;
      ru.firstElementChild.style.margin = `0 ${pad}px`;
      ru.scrollLeft = clampIdx(Math.round((Number(c.def()) - c.min) / c.step)) * TICK;
      paint();
    });
    active = { key, nudge, read: () => valOf(idx()) };
  }

  // ---- Tekerlek (doğum tarihi) ----
  function openBirth() {
    const now = new Date().getFullYear();
    const years = [];
    for (let y = 1925; y <= now - 10; y++) years.push(y);
    const bd = parseIso(settings().birth_date) || { y: 1990, m: 1, d: 1 };
    const col = (id, items) =>
      `<div class="vp-col" id="${id}" tabindex="0">${items.map((t) => `<div>${t}</div>`).join("")}</div>`;
    show(
      "Doğum tarihi",
      `<div class="vp-wheel">${col("vp-d", Array.from({ length: 31 }, (_, i) => i + 1))}${col("vp-m", MONTHS)}${col("vp-y", years)}</div>`
    );
    const cols = ["vp-d", "vp-m", "vp-y"].map((id) => document.getElementById(id));
    const at = (c) => Math.max(0, Math.min(c.children.length - 1, Math.round(c.scrollTop / ROW_H)));
    const mark = (c) => {
      const i = at(c);
      if (c._i !== i) {
        if (c._i != null) haptic();
        c.children[c._i]?.classList.remove("is-on");
        c.children[i]?.classList.add("is-on");
        c._i = i;
      }
    };
    const clampDay = () => {
      const y = years[at(cols[2])];
      const dim = daysIn(y, at(cols[1]) + 1);
      if (at(cols[0]) + 1 > dim) cols[0].scrollTo({ top: (dim - 1) * ROW_H, behavior: "smooth" });
    };
    cols.forEach((c) => {
      let t;
      c.addEventListener("scroll", () => {
        mark(c);
        clearTimeout(t);
        t = setTimeout(clampDay, 160);
      });
      c.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowUp" || ev.key === "ArrowDown") {
          ev.preventDefault();
          c.scrollTop += ev.key === "ArrowUp" ? -ROW_H : ROW_H;
        }
      });
    });
    requestAnimationFrame(() => {
      cols[0].scrollTop = (bd.d - 1) * ROW_H;
      cols[1].scrollTop = (bd.m - 1) * ROW_H;
      cols[2].scrollTop = Math.max(0, years.indexOf(bd.y)) * ROW_H;
      cols.forEach(mark);
    });
    active = {
      key: "birth",
      read: () => {
        const y = years[at(cols[2])];
        const m = at(cols[1]) + 1;
        const d = Math.min(at(cols[0]) + 1, daysIn(y, m));
        return { y, m, d };
      },
    };
  }

  // ---- Cinsiyet ----
  function openGender() {
    const cur = settings().gender || "unspecified";
    show(
      "Cinsiyet",
      `<p class="vp-note">Tahlil referans aralıkları ve kadınlarda döngü takibi için kullanılır.</p>
      <div class="vp-cards">${GENDERS.map(
        ([k, t]) => `<button type="button" class="vp-card${k === cur ? " is-on" : ""}" data-vp-gender="${k}" aria-pressed="${k === cur}">${t}</button>`
      ).join("")}</div>`,
      { noActions: true }
    );
    active = { key: "gender" };
  }

  async function saveGender(g) {
    close();
    if ((settings().gender || "unspecified") === g) return;
    await window.saveProfilePatch?.({ gender: g }, "Cinsiyet kaydedildi");
    render();
  }

  // ---- Kaydet ----
  async function commit(clearValue) {
    if (!active) return;
    const { key } = active;
    const v = clearValue === null ? null : active.read();
    close();
    let ok = false;
    if (key === "birth") {
      const iso = `${v.y}-${String(v.m).padStart(2, "0")}-${String(v.d).padStart(2, "0")}`;
      ok = await window.saveProfilePatch?.({ birth_date: iso, birth_year: v.y }, "Doğum tarihi kaydedildi");
    } else if (key === "height") {
      ok = await window.saveProfilePatch?.({ height_cm: v }, `Boy: ${fmtNum(v, 0)} cm`);
    } else if (key === "weight") {
      ok = await window.saveProfilePatch?.({ weight_kg: v }, `Kilo: ${fmtNum(v, 1)} kg`);
    } else if (key === "steps") {
      ok = await window.saveGoalPatch?.("steps_daily", v, `Günlük adım hedefi: ${fmtNum(v, 0)}`);
    } else if (key === "active") {
      ok = await window.saveGoalPatch?.("active_week_min", v, `Haftalık aktif dakika hedefi: ${fmtNum(v, 0)}`);
    } else if (key === "goalWeight") {
      ok = await window.saveGoalPatch?.("weight_kg", v, v == null ? "Kilo hedefi kaldırıldı" : `Hedef kilo: ${fmtNum(v, 1)} kg`);
    }
    if (ok) render();
  }

  function open(key) {
    if (key === "birth") return openBirth();
    if (key === "gender") return openGender();
    if (RULERS[key]) return openRuler(key);
  }

  document.addEventListener("click", (ev) => {
    const row = ev.target.closest?.("[data-pick]");
    if (row) open(row.dataset.pick);
  });

  window.VitalArcPickers = { render, open, close };
})();
