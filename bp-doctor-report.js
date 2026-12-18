// v188 — Doktor için 7 günlük ev tansiyon ölçüm planı + PDF rapor.
// Protokol (ESH 2023 ev ölçümü önerisi): 7 gün, sabah (ilaç ve kahvaltı öncesi) ve akşam, 5 dk oturarak dinlendikten sonra
// 1 dk arayla 2 ölçüm; 1. gün ortalamaya katılmaz; ev ölçümünde yüksek sınır 135/85.
// Ölçümler hangi cihazla yapılırsa yapılsın (OMRON, Galaxy Watch, elle) aynı plana sayılır. Rapor telefonda çizilir (Türkçe
// karakterler için canvas), tek sayfalık PDF'e gömülür. APK'da WebView dosya indiremediği için kullanıcının kendi depo
// klasörüne (bp-reports/<user_id>/) yüklenip kısa ömürlü imzalı bağlantıyla tarayıcıda açılır.
(function () {
  "use strict";

  const NOTIF_BASE = 304100; // 304100..304119 tansiyon planı hatırlatıcıları
  const PLAN_DAYS = 7;
  let _listenerAttached = false;
  let _busy = false;
  let _lastReport = null; // { blob, filename, dataUrl }

  const C = () => window.VitalArcCardio || {};
  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function uid() {
    return C().getAuth?.()?.userId || "anon";
  }
  function lsKey() {
    return `vitalarc_bp_plan_${uid()}`;
  }
  function loadPlan() {
    try {
      const p = JSON.parse(localStorage.getItem(lsKey()) || "null");
      return p && /^\d{4}-\d{2}-\d{2}$/.test(p.start) ? p : null;
    } catch (_) {
      return null;
    }
  }
  function savePlan(p) {
    try {
      if (p) localStorage.setItem(lsKey(), JSON.stringify(p));
      else localStorage.removeItem(lsKey());
    } catch (_) {}
  }

  // ---- Tarih yardımcıları (Europe/Istanbul) ----
  function parts(ms) {
    return C().istParts ? C().istParts(ms) : (() => {
      const t = new Date(ms + 3 * 3600000).toISOString();
      return { y: t.slice(0, 4), mo: t.slice(5, 7), d: t.slice(8, 10), h: t.slice(11, 13), mi: t.slice(14, 16) };
    })();
  }
  function dayKey(ms) {
    const p = parts(ms);
    return `${p.y}-${p.mo}-${p.d}`;
  }
  function addDays(day, n) {
    return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  }
  function fmtDay(day, withYear) {
    const [y, m, d] = day.split("-");
    return withYear ? `${d}.${m}.${y}` : `${d}.${m}`;
  }
  const WD = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  function weekday(day) {
    return WD[new Date(`${day}T12:00:00Z`).getUTCDay()];
  }
  // Ev saati (İstanbul) "HH:MM" → o günün UTC ms'i
  function istMs(day, hhmm) {
    return Date.parse(`${day}T${hhmm}:00+03:00`);
  }

  // Ölçüm → plan dilimi: 04–12 sabah, 17–24 akşam, 00–04 önceki günün akşamı (gece geç ölçüm).
  function slotOf(ms) {
    const p = parts(ms);
    const h = Number(p.h);
    const day = `${p.y}-${p.mo}-${p.d}`;
    if (h < 4) return { day: addDays(day, -1), slot: "E" };
    if (h < 12) return { day, slot: "M" };
    if (h >= 17) return { day, slot: "E" };
    return { day, slot: "X" };
  }

  function readingsIn(days) {
    const set = new Set(days);
    const logs = C().getBpLogs?.() || [];
    return logs
      .map((r) => ({ r, ms: Date.parse(r.measured_at) }))
      .filter((x) => Number.isFinite(x.ms))
      .map((x) => ({ ...x, ...slotOf(x.ms) }))
      .filter((x) => set.has(x.day))
      .sort((a, b) => a.ms - b.ms);
  }

  function planDays(start) {
    return Array.from({ length: PLAN_DAYS }, (_, i) => addDays(start, i));
  }

  function cellState(day, slot, n, nowMs) {
    if (n >= 2) return "done";
    if (n === 1) return "part";
    const endMs = slot === "M" ? istMs(day, "12:00") : istMs(addDays(day, 1), "04:00");
    const startMs = slot === "M" ? istMs(day, "04:00") : istMs(day, "17:00");
    if (nowMs > endMs) return "miss";
    if (nowMs >= startMs) return "now";
    return "next";
  }

  // ---- Hatırlatıcılar (Android: Capacitor LocalNotifications) ----
  function ln() {
    return window.Capacitor?.Plugins?.LocalNotifications || null;
  }
  function attachListener() {
    const L = ln();
    if (_listenerAttached || !L?.addListener) return;
    _listenerAttached = true;
    try {
      L.addListener("localNotificationActionPerformed", (a) => {
        if (a?.notification?.extra?.kind === "bp_plan") window.focusHomeMetric?.("bp");
      });
    } catch (_) {}
  }
  async function cancelReminders() {
    const L = ln();
    if (!L) return;
    try {
      await L.cancel({ notifications: Array.from({ length: 20 }, (_, i) => ({ id: NOTIF_BASE + i })) });
    } catch (_) {}
  }
  async function scheduleReminders(plan) {
    if (window.VitalArcFresh?.active()) return FreshReminders.sync();
    const L = ln();
    if (!L) return { ok: false, reason: "web" };
    try {
      attachListener();
      const perm = await L.requestPermissions?.().catch(() => null);
      if (perm && perm.display && perm.display !== "granted") return { ok: false, reason: "perm" };
      await cancelReminders();
      const now = Date.now();
      const list = [];
      planDays(plan.start).forEach((day, i) => {
        [
          ["M", plan.m, "Sabah tansiyon ölçümü", "İlaç ve kahvaltıdan önce: 5 dk otur, 1 dk arayla 2 ölçüm al."],
          ["E", plan.e, "Akşam tansiyon ölçümü", "Akşam yemeğinden önce: 5 dk otur, 1 dk arayla 2 ölçüm al."],
        ].forEach(([slot, hhmm, title, body], j) => {
          const at = istMs(day, hhmm);
          if (at > now + 60000) {
            list.push({
              id: NOTIF_BASE + i * 2 + j,
              title: `${title} · Gün ${i + 1}/${PLAN_DAYS}`,
              body,
              schedule: { at: new Date(at), allowWhileIdle: true },
              extra: { kind: "bp_plan", slot },
            });
          }
        });
      });
      if (list.length) await L.schedule({ notifications: list });
      return { ok: true, count: list.length };
    } catch (e) {
      return { ok: false, reason: String(e?.message || e) };
    }
  }

  // ---- Kart (Tansiyon slaytı içinde) ----
  function render() {
    const el = document.getElementById("lab-bp-doctor");
    if (!el) return;
    const plan = loadPlan();
    const now = Date.now();
    if (!plan) {
      el.innerHTML = `<div class="bpdoc-cta">
          <div class="bpdoc-cta-txt">
            <div class="bpdoc-title">Doktor için 7 günlük ölçüm</div>
            <div class="bpdoc-sub">Sabah ve akşam ikişer ölçüm; sonunda hekimine götürebileceğin tek sayfalık PDF rapor.</div>
          </div>
          <div class="bpdoc-cta-btns">
            <button type="button" class="btn btn-sm btn-primary" data-bpdoc-act="open-start">Planı başlat</button>
            <button type="button" class="btn btn-sm" data-bpdoc-act="report">Rapor al</button>
          </div>
        </div>`;
      return;
    }
    const days = planDays(plan.start);
    const rows = readingsIn(days);
    const today = dayKey(now);
    const dayIdx = Math.min(PLAN_DAYS, Math.max(1, days.indexOf(today) + 1 || (today > days[6] ? PLAN_DAYS : 1)));
    const finished = now > istMs(addDays(days[6], 1), "04:00");
    let done = 0;
    const cells = (slot) =>
      days
        .map((d) => {
          const n = rows.filter((x) => x.day === d && x.slot === slot).length;
          const st = cellState(d, slot, n, now);
          if (st === "done") done++;
          const lbl = st === "done" ? "✓" : st === "part" ? "1/2" : st === "miss" ? "–" : st === "now" ? "•" : "";
          return `<span class="bpdoc-cell is-${st}" title="${esc(fmtDay(d))} ${slot === "M" ? "sabah" : "akşam"}: ${n} ölçüm">${esc(lbl)}</span>`;
        })
        .join("");
    const mRow = cells("M");
    const eRow = cells("E");
    const task = window.VitalArcFresh?.active() && days.includes(today) && !finished ?
      ["M","E"].map(slot=>{
        const n = rows.filter(x=>x.day===today && x.slot===slot).length;
        const state = cellState(today,slot,n,now);
        const time = slot==="M" ? "Sabah "+plan.m : "Akşam "+plan.e;
        return `<div class="fh-row"><span>${esc(time)}</span><strong>${state==="done"?"Tamamlandı":state==="miss"?"Süre geçti":n+" / 2 ölçüm"}</strong></div>`;
      }).join("") : "";
    el.innerHTML = `<div class="bpdoc-plan">
        ${task ? "<b>Bugünün ölçümleri</b>"+task : ""}
        <div class="bpdoc-plan-head">
          <div>
            <div class="bpdoc-title">${finished ? "Ölçüm planı tamamlandı" : `Doktor ölçüm planı · Gün ${dayIdx}/${PLAN_DAYS}`}</div>
            <div class="bpdoc-sub">${esc(fmtDay(days[0]))} – ${esc(fmtDay(days[6]))} · ${done}/${PLAN_DAYS * 2} oturum tamam · sabah ${esc(plan.m)}, akşam ${esc(plan.e)}</div>
          </div>
        </div>
        <div class="bpdoc-grid" role="table" aria-label="7 günlük ölçüm takibi">
          <span class="bpdoc-rowlbl"></span>${days.map((d) => `<span class="bpdoc-day${d === today ? " is-today" : ""}">${esc(weekday(d))}<br>${esc(fmtDay(d).slice(0, 2))}</span>`).join("")}
          <span class="bpdoc-rowlbl">Sabah</span>${mRow}
          <span class="bpdoc-rowlbl">Akşam</span>${eRow}
        </div>
        <div class="bpdoc-legend"><span><i class="is-done"></i>2 ölçüm</span><span><i class="is-part"></i>1 ölçüm</span><span><i class="is-miss"></i>kaçtı</span><span>Her cihazdan gelen ölçüm sayılır</span></div>
        <div class="bpdoc-cta-btns">
          <button type="button" class="btn btn-sm btn-primary" data-bpdoc-act="report">Raporu oluştur</button>
          <button type="button" class="btn btn-sm" data-bpdoc-act="how">Nasıl ölçmeli?</button>
          <button type="button" class="btn btn-sm" data-bpdoc-act="${finished ? "clear" : "stop"}">${finished ? "Kapat" : "Planı bitir"}</button>
        </div>
      </div>`;
  }

  const HOW_HTML = `<ol class="bpdoc-how">
      <li>Ölçümden önce 30 dk kahve, sigara ve egzersiz yok; tuvalet ihtiyacını gider.</li>
      <li>Sırtın destekli, ayaklar yerde, bacak bacak üstüne atmadan <strong>5 dk otur</strong>.</li>
      <li>Kolun kalp hizasında, masaya dayalı; manşon çıplak kolda. Ölçüm sırasında konuşma.</li>
      <li><strong>1 dk arayla 2 ölçüm</strong> al. Sabah: ilaç ve kahvaltıdan önce; akşam: yemekten önce.</li>
      <li>Saatle ölçüyorsan bileği kalp hizasında tut ve saati düzenli olarak kol aletiyle kalibre et.</li>
    </ol>`;

  function openStart() {
    const plan = loadPlan();
    C().openSheet?.(`<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Ev tansiyon ölçümü</div>
        <div class="ecg-sheet-title">7 günlük doktor planı</div>
      </div></div>
      <div class="ecg-sheet-note">Hekimlerin istediği ev ölçümü düzeni: 7 gün boyunca sabah ve akşam ikişer ölçüm. Kol aleti, saat ya da elle girdiğin her ölçüm plana sayılır. Sonunda ortalamalar, grafik ve günlük tablo içeren PDF rapor hazırlanır.</div>
      ${HOW_HTML}
      <div class="bpdoc-times">
        <label><span>Sabah hatırlatma</span><input type="time" id="bpdoc-m" value="${esc(plan?.m || "07:30")}" /></label>
        <label><span>Akşam hatırlatma</span><input type="time" id="bpdoc-e" value="${esc(plan?.e || "21:00")}" /></label>
      </div>
      <div class="ecg-sheet-note">${ln() ? "Hatırlatıcılar bu telefona bildirim olarak kurulur." : "Hatırlatıcı bildirimleri Android uygulamasında çalışır; web'de plan takibi ve rapor kullanılabilir."}</div>
      <div class="ecg-sheet-actions">
        <button type="button" class="btn btn-sm" data-ecg-act="close">Vazgeç</button>
        <button type="button" class="btn btn-sm btn-primary" data-bpdoc-act="start">Bugün başlat</button>
      </div>`);
  }

  async function startPlan() {
    const tm = (id, def) => {
      const v = String(document.getElementById(id)?.value || "");
      return /^\d{2}:\d{2}$/.test(v) ? v : def;
    };
    const m = tm("bpdoc-m", "07:30");
    const e = tm("bpdoc-e", "21:00");
    const plan = { start: dayKey(Date.now()), m, e, created: new Date().toISOString() };
    savePlan(plan);
    const r = await scheduleReminders(plan);
    C().closeSheet?.();
    render();
    const ufuk = document.documentElement.hasAttribute("data-ufuk");
    if (ufuk) {
      window.toggleLabCarouselAccordion(true);
      requestAnimationFrame(() => document.getElementById("lab-bp-doctor").scrollIntoView({ behavior: "instant", block: "center" }));
    }
    const msg = r.ok
      ? `7 günlük plan başladı · ${r.count} hatırlatıcı kuruldu`
      : r.reason === "perm"
      ? "Plan başladı · bildirim izni verilmediği için hatırlatıcı kurulamadı"
      : "Plan başladı";
    C().toast?.(msg);
    if (!ufuk) document.getElementById("lab-bp-doctor")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function stopPlan(clear) {
    await cancelReminders();
    savePlan(null);
    if (window.VitalArcFresh?.active()) FreshReminders.sync();
    render();
    if (!clear) C().toast?.("Ölçüm planı bitirildi");
  }

  // ---- Rapor verisi ----
  function avgOf(list) {
    if (!list.length) return null;
    const s = list.reduce((a, x) => a + Number(x.r.systolic), 0) / list.length;
    const d = list.reduce((a, x) => a + Number(x.r.diastolic), 0) / list.length;
    const ps = list.map((x) => x.r.pulse_bpm).filter((v) => v != null).map(Number);
    return { s: Math.round(s), d: Math.round(d), n: list.length, p: ps.length ? Math.round(ps.reduce((a, v) => a + v, 0) / ps.length) : null };
  }

  // v189 — Rapor dönemi: plan | 7 | 30 | 90 | all. 7 günlük dönemler günlük tablo, uzun dönemler haftalık/aylık özet.
  function allReadings(logs = C().getBpLogs?.() || []) {
    return logs
      .map((r) => ({ r, ms: Date.parse(r.measured_at) }))
      .filter((x) => Number.isFinite(x.ms) && Number(x.r.systolic) > 0 && Number(x.r.diastolic) > 0)
      .map((x) => ({ ...x, ...slotOf(x.ms) }))
      .sort((a, b) => a.ms - b.ms);
  }
  const PERIOD_LABEL = { plan: "7 günlük ölçüm planı", 7: "son 7 gün", 30: "son 30 gün", 90: "son 90 gün", all: "tüm ölçümler" };
  function periodRange(period, readings) {
    const today = dayKey(Date.now());
    const plan = loadPlan();
    if (period === "plan" && plan) return { start: plan.start, end: addDays(plan.start, PLAN_DAYS - 1), daily: true };
    if (period === "all") {
      const first = (readings || allReadings())[0];
      const start = first ? first.day : addDays(today, -(PLAN_DAYS - 1));
      return { start, end: today, daily: daysBetween(start, today) < PLAN_DAYS };
    }
    const n = Number(period) || PLAN_DAYS;
    return { start: addDays(today, -(n - 1)), end: today, daily: n <= PLAN_DAYS };
  }
  function daysBetween(a, b) {
    return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);
  }
  function periodCount(period) {
    const { start, end } = periodRange(period);
    return allReadings().filter((x) => x.day >= start && x.day <= end).length;
  }
  const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
  function buildBuckets(rows, start, end) {
    const span = daysBetween(start, end) + 1;
    const monthly = span > 13 * 7;
    const out = [];
    if (!monthly) {
      for (let i = 0; i * 7 < span; i++) {
        const a = addDays(start, i * 7);
        const b = addDays(start, Math.min(span - 1, i * 7 + 6));
        out.push({ label: `${fmtDay(a)}–${fmtDay(b)}`, list: rows.filter((x) => x.day >= a && x.day <= b) });
      }
    } else {
      const keys = [...new Set(rows.map((x) => x.day.slice(0, 7)))].sort();
      keys.forEach((k) => out.push({ label: `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`, list: rows.filter((x) => x.day.startsWith(k)) }));
    }
    const MAX = 13;
    return { unit: monthly ? "ay" : "hafta", list: out.slice(-MAX), cut: Math.max(0, out.length - MAX) };
  }

  function buildReportData(period, readings) {
    const plan = loadPlan();
    if (!period) period = plan ? "plan" : "7";
    const range = periodRange(period, readings);
    const days = range.daily ? planDays(range.start) : [range.start, range.end];
    const rows = readings ? readings.filter(x=>x.day>=range.start && x.day<=range.end) : range.daily
      ? readingsIn(days)
      : allReadings().filter((x) => x.day >= range.start && x.day <= range.end);
    const daysWithData = new Set(rows.map((x) => x.day));
    // ESH: 1. gün ortalamaya katılmaz (en az 4 günlük veri varsa) — yalnızca 7 günlük raporda.
    const dropFirst = range.daily && daysWithData.size >= 4;
    const firstDay = [...daysWithData].sort()[0];
    const used = dropFirst ? rows.filter((x) => x.day !== firstDay) : rows;
    const all = avgOf(used);
    const morning = avgOf(used.filter((x) => x.slot === "M"));
    const evening = avgOf(used.filter((x) => x.slot === "E"));
    const high = used.filter((x) => Number(x.r.systolic) >= 135 || Number(x.r.diastolic) >= 85).length;
    const sys = used.map((x) => Number(x.r.systolic));
    const dia = used.map((x) => Number(x.r.diastolic));
    const devices = {};
    rows.forEach((x) => {
      const d = C().bpDevice?.(x.r) || { key: "other", long: "Diğer" };
      if (!devices[d.long]) devices[d.long] = { n: 0, key: d.key };
      devices[d.long].n++;
    });
    const sessionsDone = days.reduce(
      (a, d) => a + ["M", "E"].filter((s) => rows.filter((x) => x.day === d && x.slot === s).length >= 2).length,
      0
    );
    return {
      plan: period === "plan",
      period,
      periodLabel: PERIOD_LABEL[period] || "",
      daily: range.daily,
      start: range.start,
      end: range.daily ? days[days.length - 1] : range.end,
      dayCount: daysWithData.size,
      buckets: range.daily ? null : buildBuckets(rows, range.start, range.end),
      days,
      rows,
      used,
      dropFirst,
      firstDay,
      all,
      morning,
      evening,
      high,
      max: used.length ? { s: Math.max(...sys), d: Math.max(...dia) } : null,
      min: used.length ? { s: Math.min(...sys), d: Math.min(...dia) } : null,
      devices,
      sessionsDone,
    };
  }

  // ---- Canvas çizimi (A4, 150 dpi) ----
  const PW = 1240;
  const PH = 1754;
  const DEV_STYLE = {
    watch: { fill: "#d4943a", stroke: "#b5761f", hollow: false },
    cuff: { fill: "#ffffff", stroke: "#2f78c4", hollow: true },
    wrist: { fill: "#ffffff", stroke: "#2c9c88", hollow: true },
    manual: { fill: "#8a8f98", stroke: "#6b7078", hollow: false },
    other: { fill: "#ffffff", stroke: "#8a8f98", hollow: true },
  };

  async function drawReport(data) {
    try {
      await document.fonts?.ready;
    } catch (_) {}
    const cv = document.createElement("canvas");
    cv.width = PW;
    cv.height = PH;
    const g = cv.getContext("2d");
    const SANS = '"IBM Plex Sans", "Segoe UI", Roboto, Arial, sans-serif';
    const COND = '"Barlow Condensed", "IBM Plex Sans", Arial, sans-serif';
    const MONO = '"IBM Plex Mono", Menlo, monospace';
    const INK = "#1d1f22";
    const SUB = "#5d626b";
    const LINE = "#d9dce1";
    const AMBER = "#c27f22";
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, PW, PH);
    const M = 80;
    let y = 78;
    const text = (t, x, yy, font, color = INK, align = "left") => {
      g.font = font;
      g.fillStyle = color;
      g.textAlign = align;
      g.fillText(t, x, yy);
    };

    // Başlık
    text("VitalArc", M, y, `600 22px ${SANS}`, AMBER);
    const now = Date.now();
    const np = parts(now);
    text(`Oluşturma: ${np.d}.${np.mo}.${np.y} ${np.h}:${np.mi}`, PW - M, y, `400 20px ${SANS}`, SUB, "right");
    y += 54;
    text("Ev Tansiyon Ölçüm Raporu", M, y, `700 52px ${COND}`);
    y += 40;
    text(
      data.daily
        ? `${fmtDay(data.start, true)} – ${fmtDay(data.end, true)} · ${data.periodLabel} · ${data.rows.length} ölçüm · ${data.sessionsDone}/14 sabah-akşam oturumu tam`
        : `${fmtDay(data.start, true)} – ${fmtDay(data.end, true)} · ${data.periodLabel} · ${data.rows.length} ölçüm · ${data.dayCount} farklı günde`,
      M,
      y,
      `400 22px ${SANS}`,
      SUB
    );
    y += 44;
    text("Ad Soyad: ____________________________", M, y, `400 22px ${SANS}`, INK);
    text("Doğum tarihi: ______________", PW - M, y, `400 22px ${SANS}`, INK, "right");
    y += 26;
    g.strokeStyle = LINE;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(M, y);
    g.lineTo(PW - M, y);
    g.stroke();
    y += 30;

    // Özet kutuları
    const boxes = [
      ["Ortalama" + (data.dropFirst ? " (1. gün hariç)" : ""), data.all],
      ["Sabah ortalaması", data.morning],
      ["Akşam ortalaması", data.evening],
    ];
    const bw = (PW - 2 * M - 3 * 24) / 4;
    boxes.forEach(([lbl, a], i) => {
      const x = M + i * (bw + 24);
      g.fillStyle = i === 0 ? "#fbf3e6" : "#f4f5f7";
      g.fillRect(x, y, bw, 132);
      text(lbl, x + 18, y + 36, `500 19px ${SANS}`, SUB);
      text(a ? `${a.s}/${a.d}` : "—", x + 18, y + 92, `700 50px ${COND}`, INK);
      text(a ? `mmHg · ${a.n} ölçüm` : "ölçüm yok", x + 18, y + 120, `400 17px ${SANS}`, SUB);
    });
    {
      const x = M + 3 * (bw + 24);
      g.fillStyle = "#f4f5f7";
      g.fillRect(x, y, bw, 132);
      text("Nabız ortalaması", x + 18, y + 36, `500 19px ${SANS}`, SUB);
      text(data.all?.p != null ? `${data.all.p}` : "—", x + 18, y + 92, `700 50px ${COND}`, INK);
      text("atım/dk", x + 18, y + 120, `400 17px ${SANS}`, SUB);
    }
    y += 132 + 38;

    // Değerlendirme satırı (bilgilendirme)
    if (data.all) {
      const over = data.all.s >= 135 || data.all.d >= 85;
      g.fillStyle = over ? "#fdecea" : "#eaf6ee";
      g.fillRect(M, y - 26, PW - 2 * M, 84);
      text(
        over
          ? `Ev ölçümü ortalaması ${data.all.s}/${data.all.d} mmHg: ev ölçümü için kabul edilen 135/85 sınırının üzerinde.`
          : `Ev ölçümü ortalaması ${data.all.s}/${data.all.d} mmHg: ev ölçümü için kabul edilen 135/85 sınırının altında.`,
        M + 18,
        y + 6,
        `600 22px ${SANS}`,
        over ? "#a5372c" : "#2f7a4b"
      );
      text(
        `135/85 ve üzeri ölçüm: ${data.high}/${data.used.length} · En yüksek ${data.max.s}/${data.max.d} · En düşük ${data.min.s}/${data.min.d} mmHg`,
        M + 18,
        y + 40,
        `400 19px ${SANS}`,
        SUB
      );
      y += 84 + 30;
    } else {
      text("Bu dönemde ölçüm yok.", M, y + 10, `500 22px ${SANS}`, SUB);
      y += 50;
    }

    // Grafik
    text(
      data.daily
        ? "Günlük ölçümler (çubuk: küçük → büyük tansiyon; sol yarı sabah, sağ yarı akşam)"
        : "Dönemdeki tüm ölçümler (çubuk: küçük → büyük tansiyon)",
      M,
      y,
      `600 20px ${SANS}`,
      INK
    );
    y += 18;
    const cx = M + 56;
    const cw = PW - M - cx;
    const ch = 330;
    const cy = y + 10;
    const vMin = 60;
    const vMax = Math.max(180, Math.ceil(((data.max?.s || 160) + 10) / 20) * 20);
    const Y = (v) => cy + ch - ((v - vMin) / (vMax - vMin)) * ch;
    g.font = `400 16px ${MONO}`;
    g.textAlign = "right";
    for (let v = vMin; v <= vMax; v += 20) {
      g.strokeStyle = "#eef0f3";
      g.lineWidth = 1;
      g.setLineDash([]);
      g.beginPath();
      g.moveTo(cx, Y(v));
      g.lineTo(cx + cw, Y(v));
      g.stroke();
      g.fillStyle = SUB;
      g.fillText(String(v), cx - 10, Y(v) + 5);
    }
    [
      [135, "#c9483b"],
      [85, "#c9483b"],
    ].forEach(([v, c]) => {
      g.strokeStyle = c;
      g.lineWidth = 1.5;
      g.setLineDash([8, 6]);
      g.beginPath();
      g.moveTo(cx, Y(v));
      g.lineTo(cx + cw, Y(v));
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = c;
      g.textAlign = "left";
      g.font = `600 15px ${SANS}`;
      g.fillText(String(v), cx + cw + 6, Y(v) + 5);
    });
    const drawBar = (x, bx, bwid) => {
      const key = (C().bpDevice?.(x.r) || {}).key || "other";
      const st = DEV_STYLE[key] || DEV_STYLE.other;
      const top = Y(Number(x.r.systolic));
      const bot = Y(Number(x.r.diastolic));
      g.fillStyle = st.fill;
      g.strokeStyle = st.stroke;
      g.lineWidth = bwid < 6 ? 1.5 : 2;
      g.beginPath();
      if (g.roundRect) g.roundRect(bx, top, bwid, Math.max(4, bot - top), Math.min(4, bwid / 2));
      else g.rect(bx, top, bwid, Math.max(4, bot - top));
      g.fill();
      g.stroke();
    };
    if (!data.daily) {
      const t0 = istMs(data.start, "00:00");
      const t1 = istMs(addDays(data.end, 1), "04:00");
      const X = (ms) => cx + ((ms - t0) / (t1 - t0)) * cw;
      const nDays = daysBetween(data.start, data.end) + 1;
      const bwid = Math.max(3, Math.min(10, (cw / nDays) * 0.55));
      const ticks = 6;
      const longSpan = nDays > 300;
      for (let i = 0; i <= ticks; i++) {
        const day = addDays(data.start, Math.round(((nDays - 1) * i) / ticks));
        const tx = X(istMs(day, "12:00"));
        g.strokeStyle = "#eef0f3";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(tx, cy);
        g.lineTo(tx, cy + ch);
        g.stroke();
        const [yy, mm, dd] = day.split("-");
        g.fillStyle = SUB;
        g.textAlign = i === 0 ? "left" : i === ticks ? "right" : "center";
        g.font = `500 17px ${SANS}`;
        g.fillText(longSpan ? `${MONTHS[Number(mm) - 1]} ${yy}` : `${dd}.${mm}`, tx, cy + ch + 26);
      }
      data.rows.forEach((x) => drawBar(x, X(x.ms) - bwid / 2, bwid));
    }
    const colW = cw / PLAN_DAYS;
    (data.daily ? data.days : []).forEach((d, i) => {
      const x0 = cx + i * colW;
      if (i % 2 === 1) {
        g.fillStyle = "rgba(0,0,0,0.022)";
        g.fillRect(x0, cy, colW, ch);
      }
      g.fillStyle = SUB;
      g.textAlign = "center";
      g.font = `500 17px ${SANS}`;
      g.fillText(`${weekday(d)} ${fmtDay(d)}`, x0 + colW / 2, cy + ch + 26);
      ["M", "E", "X"].forEach((slot) => {
        const list = data.rows.filter((x) => x.day === d && x.slot === slot);
        const half = slot === "M" ? 0 : slot === "E" ? 1 : 0.5;
        const left = slot === "X" ? x0 + colW * 0.4 : x0 + half * colW * 0.5 + colW * 0.06;
        const span = slot === "X" ? colW * 0.2 : colW * 0.38;
        list.forEach((x, k) => {
          const bwid = Math.max(1, Math.min(14, span / list.length - 3));
          const bx = left + (span / Math.max(1, list.length)) * k + 1;
          drawBar(x, bx, bwid);
        });
      });
    });
    y = cy + ch + 46;
    // Cihaz açıklaması
    let lx = M;
    Object.entries(data.devices).forEach(([name, dv]) => {
      const n = dv.n;
      const st = DEV_STYLE[dv.key] || DEV_STYLE.other;
      g.fillStyle = st.fill;
      g.strokeStyle = st.stroke;
      g.lineWidth = 2;
      g.fillRect(lx, y - 14, 12, 18);
      g.strokeRect(lx, y - 14, 12, 18);
      const t = `${name}: ${n} ölçüm`;
      text(t, lx + 20, y, `400 18px ${SANS}`, SUB);
      g.font = `400 18px ${SANS}`;
      lx += 20 + g.measureText(t).width + 32;
    });
    y += 40;

    // Tablo
    if (!data.daily) y = drawBucketTable(g, data, y, { M, SANS, MONO, INK, SUB, LINE, text });
    const cols = [
      ["Tarih", 170],
      ["Sabah 1", 150],
      ["Sabah 2", 150],
      ["Akşam 1", 150],
      ["Akşam 2", 150],
      ["Nabız ort.", 130],
      ["Not", PW - 2 * M - 900],
    ];
    if (data.daily) {
    g.fillStyle = "#f4f5f7";
    g.fillRect(M, y, PW - 2 * M, 40);
    let tx = M + 14;
    cols.forEach(([h, w]) => {
      text(h, tx, y + 27, `600 18px ${SANS}`, INK);
      tx += w;
    });
    y += 40;
    data.days.forEach((d) => {
      const m = data.rows.filter((x) => x.day === d && x.slot === "M");
      const e = data.rows.filter((x) => x.day === d && x.slot === "E");
      const o = data.rows.filter((x) => x.day === d && x.slot === "X");
      const all = data.rows.filter((x) => x.day === d);
      const pv = all.map((x) => x.r.pulse_bpm).filter((v) => v != null).map(Number);
      const v = (x) => (x ? `${x.r.systolic}/${x.r.diastolic}` : "—");
      const isWatch = (x) => Boolean(x) && (C().bpDevice?.(x.r) || {}).key === "watch";
      const watchFlags = [false, isWatch(m[0]), isWatch(m[1]), isWatch(e[0]), isWatch(e[1]), false, false];
      const notes = [];
      if (data.dropFirst && d === data.firstDay) notes.push("1. gün (ortalama dışı)");
      if (m.length > 2) notes.push(`sabah +${m.length - 2} ölçüm`);
      if (e.length > 2) notes.push(`akşam +${e.length - 2} ölçüm`);
      if (o.length) notes.push(`gün içi: ${o.map((x) => `${x.r.systolic}/${x.r.diastolic}`).join(", ")}`);
      const cells = [`${weekday(d)} ${fmtDay(d, true)}`, v(m[0]), v(m[1]), v(e[0]), v(e[1]), pv.length ? `${Math.round(pv.reduce((a, b) => a + b, 0) / pv.length)}` : "—", notes.join(" · ")];
      let cxx = M + 14;
      cells.forEach((c, i) => {
        const isVal = i >= 1 && i <= 4 && c !== "—";
        const [sS, dS] = isVal ? c.split("/").map(Number) : [0, 0];
        const hi = isVal && (sS >= 135 || dS >= 85);
        let t = c;
        g.font = i === 6 ? `400 15px ${SANS}` : i === 0 ? `500 18px ${SANS}` : `500 19px ${MONO}`;
        if (i === 6) {
          while (t && g.measureText(t).width > cols[6][1] - 18) t = t.slice(0, -2);
          if (t !== c) t += "…";
        }
        const f = g.font;
        text(t, cxx, y + 30, f, hi ? "#a5372c" : i === 6 ? SUB : INK);
        if (watchFlags[i]) {
          g.font = f;
          const w = g.measureText(t).width;
          text("saat", cxx + w + 6, y + 30, `500 13px ${SANS}`, AMBER);
        }
        cxx += cols[i][1];
      });
      g.strokeStyle = LINE;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(M, y + 44);
      g.lineTo(PW - M, y + 44);
      g.stroke();
      y += 44;
    });
    }
    y += 34;

    // Yöntem ve uyarı
    const para = (t, font, color, maxW) => {
      g.font = font;
      g.fillStyle = color;
      g.textAlign = "left";
      const words = t.split(" ");
      let line = "";
      words.forEach((w) => {
        const test = line ? `${line} ${w}` : w;
        if (g.measureText(test).width > maxW && line) {
          g.fillText(line, M, y);
          y += 26;
          line = w;
        } else line = test;
      });
      if (line) {
        g.fillText(line, M, y);
        y += 26;
      }
    };
    if (!data.daily) {
      para(
        `Yöntem: Seçilen dönemdeki tüm ev ölçümleri (her cihaz). Tablo ${data.buckets.unit === "ay" ? "aylık" : "haftalık"} ortalamalardır; "Saat" sütunu akıllı saatle alınan ölçüm sayısıdır. 04:00–12:00 sabah, 17:00–04:00 akşam sayılır. 135/85 ev ölçümü için kabul edilen sınırdır. Düzensiz zamanlarda alınan ölçümler ortalamayı etkileyebilir; kesin ev ölçümü değerlendirmesi için 7 günlük sabah-akşam ölçüm planı önerilir.`,
        `400 18px ${SANS}`,
        SUB,
        PW - 2 * M
      );
    } else para(
      "Yöntem: ESH 2023 ev ölçümü önerisi. \"saat\" işaretli değerler akıllı saatle, diğerleri kol tansiyon aleti ya da elle girilen ölçümlerdir. 7 gün boyunca sabah (ilaç ve kahvaltı öncesi) ve akşam, 5 dk oturarak dinlendikten sonra 1 dk arayla 2 ölçüm. 1. günün ölçümleri ortalamaya katılmaz (en az 4 günlük veri varsa). 04:00–12:00 sabah, 17:00–04:00 akşam sayılır. Kırmızı değerler 135/85 ve üzeridir.",
      `400 18px ${SANS}`,
      SUB,
      PW - 2 * M
    );
    y += 8;
    para(
      "Bu rapor, kullanıcının ev ölçümlerinden VitalArc tarafından otomatik hazırlanmıştır; tanı amaçlı değildir. Değerlendirme hekime aittir. Kol tansiyon aleti dışındaki (ör. saat) ölçümler ayrı işaretlenmiştir.",
      `italic 400 17px ${SANS}`,
      "#7a7f88",
      PW - 2 * M
    );
    return cv;
  }

  function drawBucketTable(g, data, y, k) {
    const { M, SANS, MONO, INK, SUB, LINE, text } = k;
    const cols = [
      [data.buckets.unit === "ay" ? "Ay" : "Hafta", 190],
      ["Ölçüm", 100],
      ["Ortalama", 150],
      ["Sabah ort.", 150],
      ["Akşam ort.", 150],
      ["En yüksek", 140],
      ["Nabız", 90],
      ["Saat", PW - 2 * M - 970],
    ];
    const RH = 36;
    g.fillStyle = "#f4f5f7";
    g.fillRect(M, y, PW - 2 * M, 40);
    let tx = M + 14;
    cols.forEach(([h, w]) => {
      text(h, tx, y + 27, `600 18px ${SANS}`, INK);
      tx += w;
    });
    y += 40;
    data.buckets.list.forEach((b) => {
      const a = avgOf(b.list);
      const mo = avgOf(b.list.filter((x) => x.slot === "M"));
      const ev = avgOf(b.list.filter((x) => x.slot === "E"));
      const top = b.list.reduce((best, x) => (!best || Number(x.r.systolic) > Number(best.r.systolic) ? x : best), null);
      const watch = b.list.filter((x) => (C().bpDevice?.(x.r) || {}).key === "watch").length;
      const bp = (v) => (v ? `${v.s}/${v.d}` : "—");
      const cells = [
        b.label,
        String(b.list.length || "—"),
        bp(a),
        bp(mo),
        bp(ev),
        top ? `${top.r.systolic}/${top.r.diastolic}` : "—",
        a?.p != null ? String(a.p) : "—",
        watch ? String(watch) : "—",
      ];
      let cxx = M + 14;
      cells.forEach((c, i) => {
        const isVal = i >= 2 && i <= 5 && c !== "—";
        const [sS, dS] = isVal ? c.split("/").map(Number) : [0, 0];
        const hi = isVal && (sS >= 135 || dS >= 85);
        text(c, cxx, y + 25, i === 0 ? `500 18px ${SANS}` : `500 18px ${MONO}`, hi ? "#a5372c" : c === "—" ? SUB : INK);
        cxx += cols[i][1];
      });
      g.strokeStyle = LINE;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(M, y + RH);
      g.lineTo(PW - M, y + RH);
      g.stroke();
      y += RH;
    });
    if (data.buckets.cut) {
      text(`Tabloda son ${data.buckets.list.length} ${data.buckets.unit} gösteriliyor; ortalamalar tüm dönemi kapsar.`, M, y + 26, `400 16px ${SANS}`, SUB);
      y += 32;
    }
    return y;
  }

  // ---- Tek sayfalık PDF (gömülü JPEG) ----
  function dataUrlToBytes(dataUrl) {
    const b64 = dataUrl.split(",")[1] || "";
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function jpegPdf(jpeg, wPx, hPx) {
    const enc = new TextEncoder();
    const chunks = [];
    let len = 0;
    const offs = [];
    const add = (x) => {
      const b = typeof x === "string" ? enc.encode(x) : x;
      chunks.push(b);
      len += b.length;
    };
    const obj = (n, body) => {
      offs[n] = len;
      add(`${n} 0 obj\n${body}\nendobj\n`);
    };
    const W = 595.28;
    const H = 841.89;
    add("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
    offs[4] = len;
    add(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${wPx} /Height ${hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    add(jpeg);
    add("\nendstream\nendobj\n");
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    obj(6, "<< /Title (Ev Tansiyon Olcum Raporu) /Producer (VitalArc) >>");
    const xref = len;
    let x = "xref\n0 7\n0000000000 65535 f \n";
    for (let i = 1; i <= 6; i++) x += `${String(offs[i]).padStart(10, "0")} 00000 n \n`;
    add(x);
    add(`trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(chunks, { type: "application/pdf" });
  }

  // ---- Rapor akışı ----
  function openPeriodPicker() {
    const plan = loadPlan();
    const sources = window.VitalArcFresh?.active() ? [...new Set(allReadings().map(x=>C().bpDevice(x.r).long))] : [];
    const opts = [...(plan ? ["plan"] : []), "7", "30", "90", "all"];
    const sub = {
      plan: "Sabah-akşam plan ölçümleri, günlük tablo",
      7: "Günlük tablo",
      30: "Haftalık özet",
      90: "Haftalık özet",
      all: "Haftalık ya da aylık özet",
    };
    const rows = opts
      .map((p) => {
        const n = periodCount(p);
        const r = periodRange(p);
        const lbl = PERIOD_LABEL[p];
        return `<button type="button" class="bpdoc-period" data-bpdoc-act="report-go" data-bpdoc-period="${esc(p)}"${n ? "" : " disabled"}>
            <span class="bpdoc-period-main">${esc(lbl.charAt(0).toLocaleUpperCase("tr") + lbl.slice(1))}</span>
            <span class="bpdoc-period-sub">${esc(fmtDay(r.start, true))} – ${esc(fmtDay(r.end, true))} · ${esc(sub[p])}</span>
            <span class="bpdoc-period-n mono">${n ? `${n} ölçüm` : "ölçüm yok"}</span>
          </button>`;
      })
      .join("");
    C().openSheet?.(`<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Doktor raporu</div>
        <div class="ecg-sheet-title">Hangi dönemin raporu?</div>
      </div></div>
      ${window.VitalArcFresh?.active() ? `<div class="fm-card" id="fh-pdf">
        <label>Kaynak<select id="fh-device"><option value="">Tüm kaynaklar</option>${sources.map(name=>`<option>${esc(name)}</option>`).join("")}</select></label>
        <label><input type="checkbox" id="fh-times"> Saatli listeyi ekle</label>
        <p>Sayılar yüklü ölçümleri gösterir. Seçilen dönem rapor hazırlanırken yeniden okunur.</p></div>` : ""}
      <div class="bpdoc-periods">${rows}</div>
      <div class="ecg-sheet-note">Kesin ev ölçümü değerlendirmesi için hekimler 7 günlük sabah-akşam planını ister; uzun dönem raporu genel eğilimi gösterir.</div>
      <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Vazgeç</button></div>`);
  }

  async function makeReport(period) {
    if (_busy) return;
    _busy = true;
    const auth = C().getAuth();
    const fresh = window.VitalArcFresh?.active();
    const source = document.getElementById("fh-device")?.value;
    const timed = document.getElementById("fh-times")?.checked;
    C().openSheet?.(`<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Doktor raporu</div>
        <div class="ecg-sheet-title">Rapor hazırlanıyor</div>
      </div></div>
      <div class="ecg-loading"><span class="ecg-pulse-line" aria-hidden="true"></span></div>`);
    try {
      const readings = fresh ? allReadings(await readHealthRows("blood_pressure_logs",uid())).filter(x=>!source || C().bpDevice(x.r).long===source) : undefined;
      const data = buildReportData(period,readings);
      if (fresh && !data.rows.length) throw Error("Bu dönem ve kaynak için ölçüm yok.");
      const cv = await drawReport(data);
      const dataUrl = cv.toDataURL("image/jpeg", 0.9);
      if (auth !== C().getAuth() || fresh !== window.VitalArcFresh?.active()) return;
      const pages = [{bytes:dataUrlToBytes(dataUrl),w:PW,h:PH}];
      if (timed) {
        const g = cv.getContext("2d");
        g.textAlign = "left";
        data.rows.forEach(({r},i)=>{
          if (i%36===0) {
            g.fillStyle="#fff";
            g.fillRect(0,0,PW,PH);
            g.fillStyle="#132939";
            g.font="bold 32px sans-serif";
            g.fillText("VitalArc · Saatli ölçümler · TSİ",60,80);
            g.font="22px sans-serif";
            g.fillText("Tarih ve saat",60,135);
            g.fillText("mmHg",340,135);
            g.fillText("Nabız",520,135);
            g.fillText("Kaynak",680,135);
          }
          const y = 185+(i%36)*((PH-250)/36);
          g.fillText(fmtIstanbulDateTime(r.measured_at),60,y,260);
          g.fillText(r.systolic+"/"+r.diastolic,340,y);
          g.fillText(String(r.pulse_bpm ?? "—"),520,y);
          g.fillText(C().bpDevice(r).long,680,y,PW-740);
          if (i%36===35 || i===data.rows.length-1) pages.push({bytes:dataUrlToBytes(cv.toDataURL("image/jpeg",0.9)),w:PW,h:PH});
        });
      }
      const blob = timed ? arPdfFromJpegs(pages,"VitalArc Tansiyon") : jpegPdf(pages[0].bytes,PW,PH);
      cv.width = 0;
      cv.height = 0;
      const filename = `tansiyon-raporu-${data.start}_${data.end}.pdf`;
      _lastReport = { blob, filename, auth };
      const thin = data.rows.length < 6;
      const ufuk = document.documentElement.hasAttribute("data-ufuk");
      const pressure = avg => avg ? avg.s+"/"+avg.d : "—";
      C().openSheet?.(`<div class="ecg-sheet-head"><div>
          <div class="ecg-sheet-kicker mono">Doktor raporu · ${esc(fmtDay(data.start))}–${esc(fmtDay(data.end))} · ${esc(data.periodLabel)}</div>
          <div class="ecg-sheet-title">${data.all ? `Ortalama ${data.all.s}/${data.all.d} mmHg` : "Rapor hazır"}</div>
        </div></div>
        ${ufuk ? `<div class="ufuk-bp-summary">
          <span>Sabah<strong>${pressure(data.morning)}</strong></span>
          <span>Akşam<strong>${pressure(data.evening)}</strong></span>
        </div>${data.dropFirst ? "<p>İlk ölçüm günü ortalamalara dahil değil.</p>" : ""}` : ""}
        ${thin ? `<div class="ecg-error">Bu dönemde yalnızca ${data.rows.length} ölçüm var; anlamlı bir ortalama için ${data.daily ? "7 günlük planı tamamlaman" : "daha uzun bir dönem seçmen ya da 7 günlük planı yapman"} önerilir.</div>` : ""}
        ${ufuk && pages.length>1 ? `<div class="ufuk-pdf-pages">
          <button type="button" class="btn" disabled>Önceki</button>
          <span aria-live="polite">1 / ${pages.length}</span>
          <button type="button" class="btn">Sonraki</button>
        </div>` : ""}
        <img class="bpdoc-preview" src="${esc(dataUrl)}" alt="Rapor önizlemesi" />
        <div class="ecg-sheet-note">${timed ? pages.length+" sayfalık" : "Tek sayfalık"} PDF · ${data.rows.length} ölçüm · ${esc(String(Math.round(blob.size / 1024)))} KB. Rapor yalnızca sende kalır; paylaşmadıkça kimse göremez.</div>
        <div class="ecg-sheet-actions">
          <button type="button" class="btn btn-sm" data-bpdoc-act="report">Başka dönem</button>
          <button type="button" class="btn btn-sm btn-primary" data-bpdoc-act="deliver">${window.VitalArcApp?.openExternalUrl ? "PDF'i aç" : "PDF'i paylaş / indir"}</button>
        </div>`);
      const nav = document.querySelector("#ecg-sheet-card .ufuk-pdf-pages");
      if (nav) {
        let page = 0;
        const [prev,next] = nav.querySelectorAll("button");
        const preview = nav.nextElementSibling;
        function show(index) {
          page = index;
          prev.disabled = index === 0;
          next.disabled = index === pages.length-1;
          nav.querySelector("span").textContent = (index+1)+" / "+pages.length;
          const reader = new FileReader();
          reader.onload = () => {
            if (page === index) preview.src = reader.result;
          };
          reader.readAsDataURL(new Blob([pages[index].bytes],{type:"image/jpeg"}));
        }
        prev.addEventListener("click", () => show(page-1));
        next.addEventListener("click", () => show(page+1));
      }
    } catch (e) {
      C().openSheet?.(`<div class="ecg-sheet-head"><div><div class="ecg-sheet-title">Rapor hazırlanamadı</div></div></div>
        <div class="ecg-error">${esc(String(e?.message || e))}</div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`);
    } finally {
      _busy = false;
    }
  }

  async function deliver() {
    if (!_lastReport || _lastReport.auth !== C().getAuth()) return;
    const { blob, filename } = _lastReport;
    const sb = C().getSb?.();
    const id = C().getAuth?.()?.userId;
    // APK: WebView indirme yapamaz → kullanıcının kendi klasörüne yükle, imzalı bağlantıyla tarayıcıda aç.
    if (window.VitalArcApp?.openExternalUrl && sb && id) {
      try {
        const path = `${id}/${filename}`;
        const up = await sb.storage.from("bp-reports").upload(path, blob, { contentType: "application/pdf", upsert: true });
        if (up.error) throw up.error;
        const sg = await sb.storage.from("bp-reports").createSignedUrl(path, 3600);
        if (sg.error || !sg.data?.signedUrl) throw sg.error || new Error("Bağlantı oluşturulamadı");
        window.VitalArcApp.openExternalUrl(sg.data.signedUrl);
        C().toast?.("Rapor tarayıcıda açılıyor · oradan kaydedip paylaşabilirsin");
        return;
      } catch (e) {
        C().toast?.(`PDF açılamadı: ${String(e?.message || e)}`);
        return;
      }
    }
    try {
      const file = new File([blob], filename, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Ev tansiyon raporu" });
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function openHow() {
    C().openSheet?.(`<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Ev tansiyon ölçümü</div>
        <div class="ecg-sheet-title">Doğru ölçüm nasıl yapılır?</div>
      </div></div>
      ${HOW_HTML}
      <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm btn-primary" data-ecg-act="close">Tamam</button></div>`);
  }

  document.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-bpdoc-act]");
    if (!btn) return;
    const act = btn.getAttribute("data-bpdoc-act");
    if (act === "open-start") openStart();
    else if (act === "start") startPlan();
    else if (act === "stop") stopPlan(false);
    else if (act === "clear") stopPlan(true);
    else if (act === "report") openPeriodPicker();
    else if (act === "report-go") makeReport(btn.getAttribute("data-bpdoc-period") || "7");
    else if (act === "deliver") deliver();
    else if (act === "how") openHow();
  });

  window.VitalArcBpDoctor = { openPeriodPicker, scheduleReminders, render, buildReportData, periodCount, drawReport, jpegPdf, slotOf, loadPlan };
})();
