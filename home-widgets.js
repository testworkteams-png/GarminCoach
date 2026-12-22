// v213 — Kısayollarım (widget kataloğu, Faz 1). v214 — Faz 2: su kartı (+250 ml, Geri al, kişisel hedef) ve
// Android ana ekran widget'ı için anlık görüntü (`snapshot()` → varsa `VitalArcApp.setWidgetSnapshot`). Ana ekranda 2 sütunlu küçük kartlar: son tansiyon, bugünkü ilaçlar,
// son antrenman, haftalık yük, uyku borcu, kilo/vücut. Her kart tek bakışta bir bilgi verir; dokununca ilgili ekran açılır.
// Varsayılan: verisi olan kartlardan en çok 4'ü (boş kart gösterilmez). Düzenleyicide (beta) en çok 6 kart seçilip
// sıralanır → `athlete_settings.home_layout.widgets`. Tamamen istemcide; zaten yüklenen verileri kullanır.
(function () {
  "use strict";

  const IST_MS = 3 * 3600000;
  const istDay = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
  const shiftDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const num = (v) => {
    const n = Number(v);
    return v == null || v === "" || !Number.isFinite(n) ? null : n;
  };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  function esc(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  function fmtDur(sec) {
    const m = Math.round(Math.abs(sec) / 60);
    const h = Math.floor(m / 60);
    return h ? `${h} sa${m % 60 ? ` ${m % 60} dk` : ""}` : `${m} dk`;
  }
  function relDay(ms) {
    const d = istDay(ms);
    const t = istDay(Date.now());
    const hm = new Date(ms + IST_MS).toISOString().slice(11, 16);
    if (d === t) return `bugün ${hm}`;
    if (d === shiftDay(t, -1)) return `dün ${hm}`;
    const diff = Math.round((Date.parse(`${t}T12:00:00Z`) - Date.parse(`${d}T12:00:00Z`)) / 86400000);
    return diff < 7 ? `${diff} gün önce` : `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  }
  // start_time_local saat dilimsiz yerel saattir → IST'ye çevirmeden doğrudan okunur.
  const localMs = (s) => Date.parse(`${String(s || "").slice(0, 19).replace(" ", "T")}Z`) - IST_MS;

  const UNDO_MS = 60000;
  const fmtL = (ml) => (ml >= 1000 ? `${(ml / 1000).toFixed(1).replace(".", ",")} L` : `${Math.round(ml)} ml`);
  const fmtMl = (ml) => String(Math.round(ml)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  let _hydKick = null;

  const MIND_RE = /meditat|breath|mindful|yoga|pilates|stretch/i;
  const FOOT_RE = /run|walk|hike|trail|treadmill/i;
  const DIURETIC_RE = /(furosemid|lasix|desal|torasemid|spironolakton|aldactone|aldactazide|hidroklorotiyazid|hydrochlorothiazide|\bhctz\b|\bhct\b|indapamid|fludex|di[uü]retik|idrar\s*s[oö]kt[uü]r|co-?diovan|exforge\s*hct|delix\s*plus|micardis\s*plus|atacand\s*plus|hyzaar|co-?irvela|karvezide|norvasc\s*plus)/i;
  const MED_BOOST_RULES = [
    [/(kreatin|creatine)/i, 350],
    [/(empagliflozin|dapagliflozin|canagliflozin|forxiga|jardiance|invokana|synjardy|xigduo|sglt2)/i, 300],
    [/(psyllium|karn[ıi]yar[ıi]k|in[uü]lin|\blif\b|\bfiber\b|allopurinol|[uü]rikoliz|kol[sş]isin|potasyum\s*sitrat|[uü]rocit|gut)/i, 250],
    [/(amoksisilin|augmentin|siprofloksasin|cipro|doksisiklin|azitromisin|klaritromisin|sefiksim|antibiyotik|ibuprofen|advil|nurofen|naproksen|apranax|diklofenak|voltaren|dexketoprofen|arveles|etodolak|metformin|glukofaj|glucophage|matofin)/i, 200],
    [/(magnezyum|magnesium|c\s*vit|vitamin\s*c|askorbik|\bdemir\b|ferritin|ferro|gynoferon|tardyferon|maltofer)/i, 150],
  ];

  // Dinamik günlük su hedefi: baz (kilo × 33 ml, 1,8–3,5 L) + bugünkü antrenman/ter telafisi + net adım + hava + ilaç/takviye.
  function waterGoal(st) {
    const recs = (window.GarminBodyScale?.getRecords?.() || []).filter((r) => num(r?.weight_kg) && Date.parse(r?.measured_at));
    const lastRec = recs.sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at))[0];
    const kg = num(lastRec?.weight_kg) || num(st?.settings?.weight_kg);
    const base = kg ? Math.min(3500, Math.max(1800, Math.round((kg * 33) / 50) * 50)) : 2000;
    const today = istDay(Date.now());
    let sportRaw = 0;
    let workoutSteps = 0;
    for (const a of st?.activities || []) {
      if (String(a?.start_time_local || "").slice(0, 10) !== today) continue;
      const label = `${a?.activity_type || ""} ${a?.activity_name || ""}`;
      if (MIND_RE.test(label)) continue;
      const rehyd = num(a?.session_comparison?.rehyd_ml);
      const sweat = num(a?.session_comparison?.water_ml);
      const dur = num(a?.duration_seconds) || 0;
      let contrib = 0;
      if (rehyd && rehyd > 0) contrib = rehyd;
      else if (sweat && sweat > 0) contrib = Math.max(200, Math.round((sweat * 1.35) / 50) * 50);
      else if (dur >= 600) contrib = Math.max(150, Math.round((((dur / 60) * 6.5 + (num(a?.calories) || 0) * 0.45) * 1.25) / 50) * 50);
      if (contrib > 0) {
        sportRaw += contrib;
        if (FOOT_RE.test(label)) {
          const distM = num(a?.distance_meters) || 0;
          if (distM > 0) workoutSteps += Math.round((distM / 1000) * 1300);
        }
      }
    }
    const sport = Math.min(2000, Math.round(sportRaw / 50) * 50);
    const todayBio = (st?.biometrics || []).find((r) => String(r?.log_date || "").slice(0, 10) === today);
    const todaySteps = Math.max(0, num(todayBio?.steps) || 0);
    const netSteps = Math.max(0, todaySteps - workoutSteps);
    const steps = netSteps > 6000 ? Math.min(500, Math.floor((netSteps - 6000) / 2000) * 100) : 0;
    const w = st?.liveWeather || window.GarminThemeEngine?.getLiveWeather?.() || null;
    const effC = num(w?.feels_like_c) ?? num(w?.temp_c);
    const hum = num(w?.humidity);
    const tempAdd = effC != null && effC >= 24 ? Math.min(600, Math.floor((effC - 21) / 3) * 150) : 0;
    const humAdd = effC != null && effC >= 22 && hum != null && hum >= 70 ? 100 : 0;
    const weather = Math.min(700, Math.round((tempAdd + humAdd) / 50) * 50);
    const medSlots = Array.isArray(st?.todayMedSlots) ? st.todayMedSlots : (window.GarminMeds?.todaySlots?.() || []);
    const seenMeds = new Set();
    let medCaution = false;
    const cautionNames = [];
    let medRaw = 0;
    const medLabels = [];
    for (const row of medSlots) {
      const m = row?.med || row;
      if (!m || !m.name) continue;
      const key = String(m.id || m.name).trim().toLocaleLowerCase("tr-TR");
      if (seenMeds.has(key)) continue;
      seenMeds.add(key);
      const hay = `${m.name || ""} ${m.purpose || ""} ${m.notes || ""}`.toLocaleLowerCase("tr-TR");
      if (DIURETIC_RE.test(hay)) {
        medCaution = true;
        cautionNames.push(String(m.name).trim());
        continue;
      }
      for (const [re, addMl] of MED_BOOST_RULES) {
        if (re.test(hay)) {
          medRaw += addMl;
          if (medLabels.length < 3) medLabels.push(String(m.name).trim());
          break;
        }
      }
    }
    const meds = medCaution ? 0 : Math.min(500, Math.round(medRaw / 50) * 50);
    const total = Math.min(4800, Math.max(1800, Math.round((base + sport + steps + weather + meds) / 50) * 50));
    const parts = [];
    if (sport > 0) parts.push(`antrenman +${sport} ml`);
    if (steps > 0) parts.push(`adım +${steps} ml`);
    if (weather > 0) parts.push(`hava +${weather} ml`);
    if (meds > 0) parts.push(`ilaç +${meds} ml`);
    return { base, sport, steps, weather, meds, medLabels, medCaution, cautionNames, total, fromWeight: Boolean(kg), effC, hum, todaySteps, parts };
  }
  const MAX_AUTO = 4;
  const MAX_PICK = 6;

  // ===== Kartlar =====
  // build(state) → null (veri yok, kart gösterilmez) ya da { value, unit, sub, tone, badge, action? }
  const WIDGETS = [
    {
      key: "bp",
      label: "Son tansiyon",
      go: () => window.focusHomeMetric?.("bp"),
      build() {
        const C = window.VitalArcCardio;
        const logs = (C?.getBpLogs?.() || []).filter((r) => num(r.systolic) && num(r.diastolic) && Date.parse(r.measured_at));
        if (!logs.length) return null;
        const last = [...logs].sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at))[0];
        const lastMs = Date.parse(last.measured_at);
        if (Date.now() - lastMs > 60 * 86400000) return null;
        const cls = C.classifyBp?.(last.systolic, last.diastolic) || { label: "", cls: "" };
        const wk = logs.filter((r) => Date.now() - Date.parse(r.measured_at) <= 7 * 86400000);
        const avg = wk.length >= 2 ? `${Math.round(mean(wk.map((r) => num(r.systolic))))}/${Math.round(mean(wk.map((r) => num(r.diastolic))))}` : null;
        const dev = C.bpDevice?.(last)?.short || "";
        return {
          value: `${Math.round(num(last.systolic))}/${Math.round(num(last.diastolic))}`,
          unit: "mmHg",
          tag: cls.label,
          tone: cls.cls === "danger" ? "bad" : cls.cls === "warn" ? "warn" : "ok",
          sub: [relDay(lastMs), avg ? `7 gün ort. ${avg}` : null].filter(Boolean).join(" · "),
          badge: dev,
        };
      },
    },
    {
      key: "meds",
      label: "Bugünkü ilaçlar",
      go: () => {
        document.querySelector('.nav-btn[data-tab="health"]')?.click();
        setTimeout(() => window.switchHealthSubTab?.("meds"), 60);
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
      build() {
        const rows = window.GarminMeds?.todaySlots?.() || null;
        if (!rows || !rows.length) return null;
        const done = rows.filter((r) => r.taken).length;
        const now = new Date(Date.now() + IST_MS).toISOString().slice(11, 16);
        const next = rows.find((r) => !r.taken);
        const late = next && next.slot < now;
        const out = {
          value: `${done}/${rows.length}`,
          unit: "alındı",
          tone: done === rows.length ? "ok" : late ? "warn" : "",
          sub: next ? `${late ? "Gecikti" : "Sıradaki"} ${next.slot} · ${next.med?.name || ""}` : "Bugünkü dozlar tamam",
        };
        if (next) out.action = { act: "med-take", label: "Alındı", medId: next.med?.id, slot: next.slot };
        return out;
      },
    },
    {
      key: "workout",
      label: "Son antrenman",
      go: (st, data) => {
        if (data?.id && typeof window.openWorkoutDetailFromNotif === "function") window.openWorkoutDetailFromNotif(data.id);
        else document.querySelector('.nav-btn[data-tab="workouts"]')?.click();
      },
      build(st) {
        // Elle başlatılanlar ≥5 dk; saatin otomatik algıladıkları (Fitbit/Samsung yürüyüşleri) ≥15 dk.
        const acts = (st?.activities || []).filter(
          (a) => a?.start_time_local && (num(a.duration_seconds) || 0) >= (a.auto_detected ? 900 : 300)
        );
        if (!acts.length) return null;
        const a = [...acts].sort((x, y) => String(y.start_time_local).localeCompare(String(x.start_time_local)))[0];
        const ms = localMs(a.start_time_local);
        if (!Number.isFinite(ms) || Date.now() - ms > 30 * 86400000) return null;
        const meta = typeof window.getActivityTypeMeta === "function" ? window.getActivityTypeMeta(a.activity_type) : null;
        const km = num(a.distance_meters) && num(a.distance_meters) >= 200 ? `${(num(a.distance_meters) / 1000).toFixed(1).replace(".", ",")} km` : null;
        return {
          value: fmtDur(num(a.duration_seconds)),
          unit: "",
          tag: meta?.label || a.activity_name || "Antrenman",
          sub: [relDay(ms), km, a.auto_detected ? "otomatik" : null].filter(Boolean).join(" · "),
          data: { id: a.activity_id },
        };
      },
    },
    {
      key: "load",
      label: "Haftalık yük",
      go: () => document.querySelector('.nav-btn[data-tab="workouts"]')?.click(),
      build(st) {
        const acts = (st?.activities || []).filter((a) => !a?.auto_detected && a?.start_time_local);
        if (acts.length < 3) return null;
        const useLoad = acts.filter((a) => num(a.training_load) > 0).length >= acts.length * 0.6;
        const val = (a) => (useLoad ? num(a.training_load) || 0 : (num(a.duration_seconds) || 0) / 60);
        const now = Date.now();
        let wk = 0;
        let prev = 0;
        let oldest = now;
        acts.forEach((a) => {
          const ms = localMs(a.start_time_local);
          if (!Number.isFinite(ms)) return;
          const age = now - ms;
          oldest = Math.min(oldest, ms);
          if (age < 0 || age > 28 * 86400000) return;
          if (age <= 7 * 86400000) wk += val(a);
          else prev += val(a);
        });
        // Kıyas için en az ~3 haftalık geçmiş gerekir.
        if (now - oldest < 21 * 86400000) return null;
        // Akut/kronik oran: son 7 gün ÷ son 4 haftanın haftalık ortalaması (bu hafta dahil). 0,8–1,3 dengeli.
        const base = (wk + prev) / 4;
        if (!(base > 0)) return null;
        const ratio = wk / base;
        const state = ratio > 1.3 ? "Yüksek" : ratio < 0.8 ? "Düşük" : "Dengeli";
        return {
          value: String(Math.round(wk)),
          unit: useLoad ? "yük" : "dk",
          tag: state,
          tone: state === "Yüksek" ? "warn" : state === "Dengeli" ? "ok" : "",
          sub: `Son 7 gün · 4 hafta ort. ${Math.round(base)}${useLoad ? "" : " dk"}`,
        };
      },
    },
    {
      key: "sleepdebt",
      label: "Uyku borcu",
      go: () => window.focusHomeMetric?.("sleep"),
      build(st) {
        const today = istDay(Date.now());
        const byDay = new Map((st?.biometrics || []).map((r) => [String(r?.log_date || "").slice(0, 10), r]));
        const nights = [];
        for (let k = 0; k < 7; k++) {
          const s = num(byDay.get(shiftDay(today, -k))?.sleep_seconds);
          if (s && s >= 3 * 3600) nights.push(s);
        }
        if (nights.length < 4) return null;
        const goal = getUserGoals().sleepH * 3600;
        const debt = nights.reduce((acc, s) => acc + (goal - s), 0);
        const per = mean(nights);
        const owed = debt > 15 * 60;
        return {
          value: owed ? `−${fmtDur(debt)}` : "Yok",
          unit: "",
          tone: debt > 5 * 3600 ? "bad" : owed ? "warn" : "ok",
          tag: `${nights.length} gece`,
          sub: owed
            ? `Ort. ${fmtDur(per)} · bu gece +${fmtDur(Math.min(90 * 60, Math.max(20 * 60, debt / 3)))} dene`
            : `Ort. ${fmtDur(per)} · hedef ${fmtDur(goal)}`,
        };
      },
    },
    {
      key: "water",
      label: "Su",
      alwaysPickable: true,
      go: (st) => {
        const g = waterGoal(st);
        const why = g.fromWeight ? "kilona göre" : "genel öneri";
        const extra = g.parts?.length ? ` + ${g.parts.join(" + ")}` : "";
        window.showToast?.(`💧 Bugünkü hedef ${fmtL(g.total)}: ${fmtL(g.base)} ${why}${extra}.`);
      },
      build(st, opts) {
        const today = istDay(Date.now());
        // Uygulama gece yarısını açık geçirdiyse dünün toplamı gösterilmez; yenilemeyi tetikle.
        const fresh = st?.hydrationDay === today;
        if (!fresh && _hydKick !== today && window.VitalArcHydration?.refresh) {
          _hydKick = today;
          setTimeout(() => window.VitalArcHydration.refresh(), 0);
        }
        const ml = fresh ? num(st?.hydrationTodayMl) || 0 : 0;
        const g = waterGoal(st);
        // Otomatik modda yalnız su kaydeden (son 7 gün) ya da bugün telafi hedefli antrenmanı olan kullanıcıda görünür.
        if (!opts?.picked && !(num(st?.hydrationRecentDays) > 0) && !(g.sport > 0) && ml <= 0) return null;
        const pct = Math.round((ml / g.total) * 100);
        // Gün içi beklenen: 08:00–22:00 arası doğrusal.
        const hm = new Date(Date.now() + IST_MS);
        const hour = hm.getUTCHours() + hm.getUTCMinutes() / 60;
        const expected = g.total * Math.min(1, Math.max(0, (hour - 8) / 14));
        const behind = ml < g.total && hour >= 12 && ml < expected * 0.7;
        const last = st?.hydrationLastAdd;
        const canUndo = last?.id && Date.now() - last.at < UNDO_MS;
        const actions = [{ act: "water-add", label: "+250 ml", ml: 250 }];
        if (canUndo) actions.push({ act: "water-undo", label: "Geri al", ghost: true });
        return {
          value: fmtMl(ml),
          unit: "ml",
          tag: `%${pct}`,
          tone: ml >= g.total ? "ok" : behind ? "warn" : "",
          sub:
            ml >= g.total
              ? `Hedef ${fmtL(g.total)} tamam`
              : behind
                ? `Hedef ${fmtL(g.total)} · şu an ~${fmtL(Math.round(expected / 50) * 50)} olmalı`
                : `Hedef ${fmtL(g.total)}${g.parts?.length ? ` (${g.parts[0]})` : ""}`,
          actions,
          undoUntil: canUndo ? last.at + UNDO_MS : 0,
          goalMl: g.total,
        };
      },
    },
    {
      key: "body",
      label: "Kilo / vücut",
      go: () => document.querySelector('.nav-btn[data-tab="body"]')?.click(),
      build() {
        const recs = (window.GarminBodyScale?.getRecords?.() || []).filter((r) => num(r?.weight_kg) && Date.parse(r?.measured_at));
        if (!recs.length) return null;
        const sorted = [...recs].sort((a, b) => Date.parse(b.measured_at) - Date.parse(a.measured_at));
        const last = sorted[0];
        const lastMs = Date.parse(last.measured_at);
        const ref = sorted.find((r) => lastMs - Date.parse(r.measured_at) >= 25 * 86400000);
        const d = ref ? num(last.weight_kg) - num(ref.weight_kg) : null;
        const fat = num(last.body_fat_pct);
        const f1 = (v) => v.toFixed(1).replace(".", ",");
        return {
          value: f1(num(last.weight_kg)),
          unit: "kg",
          tag: d == null ? "" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${f1(Math.abs(d))} kg / 30 gün`,
          sub: [relDay(lastMs), fat ? `Yağ %${f1(fat)}` : null].filter(Boolean).join(" · "),
        };
      },
    },
  ];
  const KEYS = WIDGETS.map((w) => w.key);
  const AUTO_ORDER = ["bp", "meds", "sleepdebt", "workout", "load", "water", "body"];

  let _lastState = null;
  let _bound = false;
  let _busy = false;
  let _undoTimer = null;

  function chosen(st) {
    const l = window.VitalArcHomeLayout?.enabled?.() ? st?.settings?.home_layout : null;
    const pick = Array.isArray(l?.widgets) ? l.widgets.filter((k, i, a) => KEYS.includes(k) && a.indexOf(k) === i).slice(0, MAX_PICK) : null;
    return pick;
  }

  function build(st) {
    const pick = chosen(st);
    const order = pick || AUTO_ORDER;
    const out = [];
    for (const k of order) {
      const w = WIDGETS.find((x) => x.key === k);
      let v = null;
      try {
        v = w.build(st, { picked: Boolean(pick) });
      } catch (e) {
        console.warn("widget build failed", k, e);
      }
      if (v) out.push({ w, v });
      if (!pick && out.length >= MAX_AUTO) break;
    }
    return out;
  }

  function actHtml(a) {
    return `<button type="button" class="va-hw-act${a.ghost ? " is-ghost" : ""}" data-hw-act="${esc(a.act)}" data-hw-med="${esc(a.medId ?? "")}" data-hw-slot="${esc(a.slot ?? "")}" data-hw-ml="${esc(a.ml ?? "")}">${esc(a.label)}</button>`;
  }

  function tileHtml({ w, v }) {
    const list = v.actions || (v.action ? [v.action] : []);
    const action = list.length ? `<div class="va-hw-acts">${list.map(actHtml).join("")}</div>` : "";
    return `<div class="va-hw-tile${v.tone ? ` is-${esc(v.tone)}` : ""}" role="button" tabindex="0" data-hw-go="${esc(w.key)}" data-hw-data="${esc(JSON.stringify(v.data || {}))}" aria-label="${esc(w.label)}: ${esc(v.value)} ${esc(v.unit)}">
        <div class="va-hw-top"><span class="va-hw-label">${esc(w.label)}</span>${v.badge ? `<span class="va-hw-badge">${esc(v.badge)}</span>` : ""}</div>
        <div class="va-hw-val"><strong class="mono">${esc(v.value)}</strong>${v.unit ? `<span>${esc(v.unit)}</span>` : ""}${v.tag ? `<em class="va-hw-tag">${esc(v.tag)}</em>` : ""}</div>
        <div class="va-hw-sub">${esc(v.sub || "")}</div>
        ${action}
      </div>`;
  }

  function render(st) {
    if (st) _lastState = st;
    const el = document.getElementById("home-widgets-card");
    if (!el) return;
    bind(el);
    if (!_lastState?.auth?.authenticated) {
      el.classList.add("hidden");
      pushSnapshot([]);
      return;
    }
    const tiles = build(_lastState);
    if (!tiles.length) {
      el.classList.add("hidden");
      el.innerHTML = "";
      pushSnapshot([]);
      return;
    }
    el.classList.remove("hidden");
    el.innerHTML = `<div class="va-hw-head"><span class="va-hw-kicker">Kısayollarım</span></div>
      <div class="va-hw-grid">${tiles.map(tileHtml).join("")}</div>`;
    // "Geri al" süresi dolunca kart kendini yeniler.
    clearTimeout(_undoTimer);
    const until = Math.max(0, ...tiles.map((t) => t.v.undoUntil || 0));
    if (until > Date.now()) _undoTimer = setTimeout(refresh, until - Date.now() + 50);
    pushSnapshot(tiles);
  }

  // Android ana ekran widget'ı (APK v1.0.45, `VitalArcHomeWidget`): kartların sade JSON görüntüsü; köprü varsa yazılır.
  // Çıkışta / kart yokken boş görüntü gider → widget "VitalArc'ı aç" der.
  function snapshotOf(tiles) {
    return {
      v: 1,
      at: new Date().toISOString(),
      day: istDay(Date.now()),
      tiles: tiles.map(({ w, v }) => ({
        key: w.key,
        label: w.label,
        value: v.value,
        unit: v.unit || "",
        tag: v.tag || "",
        sub: v.sub || "",
        tone: v.tone || "",
        // Widget arka planda su ekleyince yüzdeyi kendisi hesaplasın (APK v1.0.46).
        ...(v.goalMl ? { goal_ml: v.goalMl } : {}),
      })),
    };
  }
  let _lastSnap = "";
  function pushSnapshot(tiles) {
    const fn = window.VitalArcApp?.setWidgetSnapshot;
    if (typeof fn !== "function") return;
    try {
      const snap = snapshotOf(tiles);
      // Gün ya da saat değişince içerik aynı olsa da yazılır (widget'ın "güncellendi" saati / bayatlık kontrolü için).
      const key = `${snap.day}T${snap.at.slice(11, 13)}|${JSON.stringify(snap.tiles)}`;
      if (key === _lastSnap) return;
      _lastSnap = key;
      fn.call(window.VitalArcApp, JSON.stringify(snap));
    } catch (_) {}
  }

  function refresh() {
    if (_lastState) render(_lastState);
  }

  function go(key, tile) {
    const w = WIDGETS.find((x) => x.key === key);
    if (!w) return;
    let data = {};
    try {
      // Android widget'ından gelince kart DOM'u olmayabilir; ana ekrandaki kartın verisi kullanılır.
      const src = tile || document.querySelector(`#home-widgets-card [data-hw-go="${key}"]`);
      data = JSON.parse(src?.getAttribute("data-hw-data") || "{}");
    } catch (_) {}
    try {
      window.triggerHapticTap?.(8);
    } catch (_) {}
    w.go(_lastState, data);
  }

  function bind(el) {
    if (_bound) return;
    _bound = true;
    el.addEventListener("click", async (ev) => {
      if (document.documentElement.classList.contains("hle-lock")) return;
      const act = ev.target.closest("[data-hw-act]");
      if (act && el.contains(act)) {
        ev.stopPropagation();
        if (_busy) return;
        const kind = act.getAttribute("data-hw-act");
        const run = {
          "med-take": () => window.GarminMeds?.markToday?.(act.getAttribute("data-hw-med"), act.getAttribute("data-hw-slot")),
          "water-add": () => window.VitalArcHydration?.add?.(Number(act.getAttribute("data-hw-ml")) || 250),
          "water-undo": () => window.VitalArcHydration?.undo?.(),
        }[kind];
        if (!run) return;
        _busy = true;
        act.disabled = true;
        try {
          window.triggerHapticTap?.(8);
        } catch (_) {}
        try {
          await run();
        } finally {
          _busy = false;
          refresh();
        }
        return;
      }
      const tile = ev.target.closest("[data-hw-go]");
      if (tile && el.contains(tile)) go(tile.getAttribute("data-hw-go"), tile);
    });
    el.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const tile = ev.target.closest?.("[data-hw-go]");
      if (!tile || ev.target !== tile) return;
      ev.preventDefault();
      go(tile.getAttribute("data-hw-go"), tile);
    });
  }

  window.VitalArcWidgets = {
    waterGoal,
    render,
    refresh,
    WIDGETS: WIDGETS.map((w) => ({ key: w.key, label: w.label })),
    MAX_PICK,
    available: (st) => WIDGETS.filter((w) => {
      if (w.alwaysPickable) return true;
      try {
        return Boolean(w.build(st || _lastState));
      } catch (_) {
        return false;
      }
    }).map((w) => w.key),
    autoKeys: (st) => build(st || _lastState).map((x) => x.w.key),
    snapshot: (st) => snapshotOf(build(st || _lastState)),
    open: (key) => (KEYS.includes(key) ? go(key, null) : null),
  };
})();
