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
    if (window.VitalArcFresh?.active()) {
      const fields = { birth: !bd, height: s.height_cm == null, weight: s.weight_kg == null,
        gender: (!s.gender || s.gender === "unspecified") && !window.VitalArcFresh.genderSkipped() };
      for (const [key, missing] of Object.entries(fields)) {
        document.getElementById("pk-row-" + key).classList.toggle("fa-empty", missing);
      }
      const count = Object.values(fields).filter(Boolean).length;
      const labels = {birth:"Doğum tarihi",height:"Boy",weight:"Kilo",gender:"Cinsiyet"};
      setText("fa-missing", count ? (4-count)+" / 4 tamam · Eksikler · "+Object.keys(fields).filter(k=>fields[k]).map(k=>labels[k]).join(", ") : "Profilin tamam");
    }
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
    if (window.VitalArcFresh?.active()) {
      wSub = sc && s.weight_kg != null && Math.abs(Number(sc.weight_kg) - Number(s.weight_kg)) < 0.05
        ? "Son tartı ölçümüyle aynı" : "Yeni uygun tartı ölçümüyle güncellenir";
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
    // v274 — Akıllı hedefler açıkken üç hedef satırı soluk ve kilitli; alt yazı hedefin nedenini söyler.
    const smart = gl.smart === true;
    const meta = gl.smart_meta || {};
    const tg = document.getElementById("toggle-smart-goals");
    if (tg) tg.checked = smart;
    SMART_ROWS.forEach((k) => {
      const row = document.getElementById(`pk-row-${k}`);
      if (!row) return;
      row.disabled = smart;
      row.classList.toggle("is-locked", smart);
      if (smart && meta[k]) setText(`pk-sub-${k}`, meta[k]);
    });
    const ug = smart ? window.getUserGoals?.() : null;
    const arrow = (d) => (d > 0 ? "↑ " : d < 0 ? "↓ " : "");
    if (ug) {
      setText("pk-val-steps", `${arrow(ug.changes.steps)}${fmtNum(gl.steps_daily || 10000, 0)} adım`);
      setText("pk-val-active", `${arrow(ug.changes.active)}${fmtNum(gl.active_week_min || 150, 0)} dk`);
      if (ug.stepDone && gl.weight_kg) setText("pk-sub-goalWeight", `Basamak tamam · sıradaki ${fmtNum(gl.weight_kg, 1)} kg`);
    }
    if (ug?.recovery) {
      setText("pk-sub-steps", `Bugün toparlanma günü (${ug.recovery}) · ${fmtNum(ug.steps, 0)} adım`);
    }
  }

  // ---- v274 Akıllı hedefler ----
  // Adım: tipik gün (son 14 gün ortancası) ve geçen haftanın tutma oranıyla haftalık uyarlama (4.000–12.000).
  // Aktif dakika: DSÖ 150–300 dk/hafta çerçevesinde kademeli artış; toparlanma düşükse artırılmaz.
  // Kilo: DSÖ VKİ 18,5–24,9 (65+ yaşta 22–27); uzaksa %7'lik ara basamaklar; tartıda sağlıklı yağ oranı varsa korunur.
  const SMART_ROWS = ["steps", "active", "goalWeight"];
  const round = (v, st) => Math.round(v / st) * st;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let smartBusy = false;

  function computeSmart(g, D, weightOnly) {
    const prev = g.smart_meta || {};
    const out = { ...g, smart: true };
    const meta = { week: D.monday };
    if (!weightOnly) {
    const past = D.bio.filter((b) => b.log_date < D.today && Number(b.steps) >= 500);

    // Adım
    const curS = prev.week ? Number(g.steps_daily) || null : null;
    const last14 = past.slice(0, 14).map((b) => Number(b.steps)).sort((a, b) => a - b);
    if (last14.length >= 7) {
      const med = last14[Math.floor(last14.length / 2)];
      const w0 = D.weeks[0];
      const lw = past.filter((b) => b.log_date >= w0.from && b.log_date <= w0.to);
      // Toparlanma gününde %80'e ulaşmak da tutmuş sayılır (o günün hedefi zaten düşürülmüştü).
      const dayGoal = (b) => (window.__vaRecoveryReason?.(b) ? curS * 0.8 : curS);
      const hits = curS ? lw.filter((b) => Number(b.steps) >= dayGoal(b)).length : 0;
      let t;
      if (!curS) {
        t = med * 1.05;
        meta.steps = `Tipik günün ${fmtNum(round(med, 100), 0)} adım · biraz üstü`;
      } else if (lw.length < 4) {
        t = curS;
        meta.steps = "Geçen hafta veri az · aynı kaldı";
      } else if (hits >= 5) {
        t = curS * 1.07;
        meta.steps = `Geçen hafta ${hits}/${lw.length} gün tamam · yükseldi`;
      } else if (hits >= 3) {
        t = curS;
        meta.steps = `Geçen hafta ${hits}/${lw.length} gün tamam · aynı kaldı`;
      } else {
        t = curS * 0.95;
        meta.steps = `Geçen hafta ${hits}/${lw.length} gün tamam · biraz indi`;
      }
      out.steps_daily = clamp(round(t, 500), 4000, 12000);
      if (out.steps_daily === 12000 && t >= 12000) meta.steps = "Üst sınırda · bu sağlık için yeterli";
    } else {
      out.steps_daily = Number(g.steps_daily) || 8000;
      meta.steps = "Veri birikiyor · 7 gün sonra ayarlanır";
    }

    // Aktif dakika (haftalık)
    const curA = prev.week ? Number(g.active_week_min) || null : null;
    const wks = D.weeks.filter((w) => w.worn >= 4 || w.min > 0);
    const lowReady = D.bio.slice(0, 7).filter((b) => b.readiness_score != null && Number(b.readiness_score) < 40).length >= 3;
    if (wks.length) {
      const avg = wks.reduce((t, w) => t + w.min, 0) / wks.length;
      const last = D.weeks[0].min;
      let t;
      if (!curA) {
        t = avg < 150 ? clamp(avg * 1.15, 60, 150) : avg < 300 ? Math.min(300, avg * 1.1) : 300;
        meta.active = `${wks.length} haftalık ort. ${Math.round(avg)} dk · ${avg < 150 ? "150'ye kademeli" : "DSÖ 150–300 aralığı"}`;
      } else if (last >= curA) {
        t = Math.min(300, curA * (curA < 150 ? 1.15 : 1.1));
        meta.active = `Geçen hafta ${last} dk · tamam, ${t > curA ? "yükseldi" : "üst sınırda"}`;
      } else if (last >= curA * 0.6) {
        t = curA;
        meta.active = `Geçen hafta ${last} dk · aynı kaldı`;
      } else {
        t = Math.max(60, curA * 0.9);
        meta.active = `Geçen hafta ${last} dk · biraz indi`;
      }
      if (lowReady && curA && t > curA) {
        t = curA;
        meta.active = "Toparlanman düşük · bu hafta artırılmadı";
      }
      out.active_week_min = clamp(round(t, 10), 60, 300);
    } else {
      out.active_week_min = Number(g.active_week_min) || 150;
      meta.active = "Veri birikiyor · DSÖ önerisi 150 dk";
    }
    } else {
      // Hafta içinde kilo basamağına ulaşıldı: adım ve aktif dakika bu hafta değişmez.
      meta.steps = prev.steps;
      meta.active = prev.active;
      meta.changedOn = prev.changedOn;
      meta.chg = prev.chg;
      meta.stepDoneOn = D.today;
    }

    // Kilo
    const s = settings();
    const h = Number(s.height_cm) / 100;
    const sc = latestScale();
    const w = Number(sc?.weight_kg ?? s.weight_kg);
    const age = window.GarminProfile?.getAgeInfo?.(s)?.age;
    delete out.weight_kg;
    if (!(h > 1)) meta.goalWeight = "Boy gerekli · Profil › Boy";
    else if (!(w > 0)) meta.goalWeight = "Kilo verisi gerekli";
    else if (age != null && age < 18) meta.goalWeight = "18 yaş altı için otomatik verilmez";
    else {
      const [lo, hi] = age != null && age >= 65 ? [22, 27] : [18.5, 24.9];
      const loW = Math.ceil(lo * h * h * 2) / 2;
      const hiW = Math.floor(hi * h * h * 2) / 2;
      const range = `${fmtNum(loW, 0)}–${fmtNum(hiW, 0)} kg`;
      const fat = sc?.body_fat_pct != null && Date.now() - new Date(sc.measured_at).getTime() < 60 * 864e5 ? Number(sc.body_fat_pct) : null;
      const fatOk = fat != null && ((s.gender === "male" && fat <= 24) || (s.gender === "female" && fat <= 31));
      if (w > hiW && fatOk) {
        out.weight_kg = round(w, 0.5);
        meta.weightMode = "keep";
        meta.goalWeight = `Yağ oranın %${fmtNum(fat, 0)} · sağlıklı, korunur`;
      } else if (w > hiW) {
        const keep = prev.weightMode === "loss" && Number(g.weight_kg) < w && Number(g.weight_kg) >= hiW;
        const t = keep ? Number(g.weight_kg) : Math.max(hiW, Math.ceil(w * 0.93 * 2) / 2);
        out.weight_kg = t;
        meta.weightMode = "loss";
        const wk = Math.ceil((w - t) / 0.5);
        meta.goalWeight = t > hiW ? `Ara basamak · sağlıklı aralık ${range} · ~${wk} hafta` : `Sağlıklı aralık ${range} · ~${wk} hafta`;
      } else if (w < loW) {
        const keep = prev.weightMode === "gain" && Number(g.weight_kg) > w;
        const t = keep ? Number(g.weight_kg) : Math.min(Math.ceil(Math.max(lo + 0.5, 19) * h * h * 2) / 2, Math.ceil(w * 1.05 * 2) / 2);
        out.weight_kg = t;
        meta.weightMode = "gain";
        meta.goalWeight = `Sağlıklı aralık ${range} · kademeli alım`;
      } else {
        out.weight_kg = round(w, 0.5);
        meta.weightMode = "keep";
        meta.goalWeight = `Sağlıklı aralıktasın (${range}) · ±2 kg korunur`;
      }
    }
    // Haftalık değişim yönü (ilk açılışta yok): yalnız o gün etiket olarak gösterilir.
    if (!weightOnly && prev.week) {
      const dir = (a, b) => (Number(a) > Number(b) ? 1 : Number(a) < Number(b) ? -1 : 0);
      meta.chg = { steps: dir(out.steps_daily, g.steps_daily), active: dir(out.active_week_min, g.active_week_min) };
      meta.changedOn = D.today;
    }
    out.smart_meta = meta;
    return out;
  }

  // Haftada bir (pazartesi) veya kilo basamağına ulaşınca yeniden hesaplar; açılışta renderAll çağırır.
  async function smartTick(force) {
    const g = goals();
    if (smartBusy || (!force && g.smart !== true) || typeof window.__vaGoalData !== "function") return;
    const D = window.__vaGoalData();
    if (!force && !D.bio.length) return;
    const meta = g.smart_meta || {};
    const w = Number(latestScale()?.weight_kg ?? settings().weight_kg);
    const reached = (meta.weightMode === "loss" && w <= Number(g.weight_kg)) || (meta.weightMode === "gain" && w >= Number(g.weight_kg));
    if (!force && meta.week === D.monday && !reached) return;
    smartBusy = true;
    try {
      const weightOnly = !force && meta.week === D.monday;
      const next = computeSmart(force ? { ...g, smart_meta: {} } : g, D, weightOnly);
      const msg = force ? "Akıllı hedefler açıldı" : false;
      await window.saveProfilePatch?.({ goals: next }, msg);
    } finally {
      smartBusy = false;
      render();
    }
  }

  async function setSmart(on) {
    const g = goals();
    if (on) {
      await smartTick(true);
    } else {
      const { smart_meta, ...rest } = g;
      await window.saveProfilePatch?.({ goals: { ...rest, smart: false } }, "Akıllı hedefler kapandı · hedeflerini kendin seçebilirsin");
    }
    render();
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
      `${window.VitalArcFresh?.active() && ["height", "weight"].includes(key) ? '<p class="vp-note">Vücut kitle indeksi ve kalori hesaplarında kullanılır.</p>' : ""}
      <div class="vp-big"><span id="vp-val"></span> <small>${c.unit}</small></div>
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
      `${window.VitalArcFresh?.active() ? '<p class="vp-note">Yaş, nabız bölgeleri ve yaş raporunda kullanılır.</p>' : ""}
      <div class="vp-wheel">${col("vp-d", Array.from({ length: 31 }, (_, i) => i + 1))}${col("vp-m", MONTHS)}${col("vp-y", years)}</div>`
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
    const same = (settings().gender || "unspecified") === g;
    if (!same && !await window.saveProfilePatch?.({ gender: g }, "Cinsiyet kaydedildi")) return;
    if (window.VitalArcFresh?.active()) {
      localStorage.setItem(VitalArcFresh.preference("gender_skipped"), g === "unspecified" ? "1" : "0");
      window.renderDashboard();
    }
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
    if (goals().smart === true && SMART_ROWS.includes(key)) return;
    if (key === "birth") return openBirth();
    if (key === "gender") return openGender();
    if (RULERS[key]) return openRuler(key);
  }

  document.addEventListener("click", (ev) => {
    const row = ev.target.closest?.("[data-pick]");
    if (row) open(row.dataset.pick);
  });
  document.addEventListener("change", (ev) => {
    if (ev.target?.id === "toggle-smart-goals") setSmart(ev.target.checked);
  });

  window.VitalArcPickers = { render, open, close, smartTick };
})();
