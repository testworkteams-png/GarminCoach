// v210 — Bugünün bulgusu (Faz 1). Kullanıcının kendi verisinden her gün tek bir kişisel bulgu: günler iki gruba ayrılıp
// karşılaştırılır (ör. kısa uyunan geceler ↔ uzun uyunan geceler → ertesi sabah dinlenik nabız) ya da bugünkü değer kişisel
// 14 günlük ortalamayla kıyaslanır. Tamamen istemcide çalışır (YZ / kota yok); veri: `state.biometrics`, `state.activities`,
// tansiyon kayıtları (`VitalArcCardio.getBpLogs`) ve ilaç kayıtları (`medications`, `medication_logs`).
// Güvenilirlik: her grupta en az 4 gün; fark hem metrik eşiğini (nabız 2 bpm, HRV %8, uyku 20 dk, derin uyku 2 puan,
// tansiyon 4 mmHg) hem kişinin günlük oynamasının yarısını geçmeli; yalnız fizyolojik olarak beklenen yöndeki farklar
// gösterilir (küçük örneklemde ters yön çoğunlukla gürültüdür). Metin neden-sonuç iddia etmez.
// Seçim: bugünle ilgili olan (ör. dün gece kısa uyunduysa uyku → nabız) öne geçer; son 7 günde gösterilen tekrar edilmez;
// günün seçimi gün boyu sabit kalır. Geçmiş + "Faydalı / Değil" yerelde (`localStorage` `va_df:<kullanıcı>`).
(function () {
  "use strict";

  const MIN_GROUP = 4;
  const MIN_DAYS = 14;
  const WINDOW_DAYS = 90;
  const NO_REPEAT_DAYS = 7;
  const IST_MS = 3 * 3600000;

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const istDay = (ms) => new Date(ms + IST_MS).toISOString().slice(0, 10);
  const shiftDay = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  function median(a) {
    const s = [...a].sort((x, y) => x - y);
    if (!s.length) return null;
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }
  function noiseOf(a) {
    const m = median(a);
    if (m == null) return 0;
    return 1.4826 * median(a.map((x) => Math.abs(x - m)));
  }
  function fmtDur(sec) {
    const m = Math.round(Number(sec) / 60);
    const h = Math.floor(m / 60);
    const r = m % 60;
    return h ? (r ? `${h} sa ${r} dk` : `${h} sa`) : `${r} dk`;
  }
  // Yatış: 18:00'den itibaren dakika (gece yarısını aşan yatışlar sıralanabilsin).
  function bedMinOf(row) {
    const raw = row?.raw_payload?.telemetry_extra?.sleep_insights?.sleep_start_gmt;
    if (raw == null || raw === "") return null;
    const ms = /^\d+$/.test(String(raw)) ? Number(raw) : Date.parse(raw);
    if (!Number.isFinite(ms)) return null;
    const d = new Date(ms + IST_MS);
    const m = d.getUTCHours() * 60 + d.getUTCMinutes();
    return (m - 18 * 60 + 1440) % 1440;
  }
  const fmtBed = (min) => {
    const m = (Math.round(min) + 18 * 60) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const bedAt = (hhmm) => (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) - 18 * 60 + 1440) % 1440; // fmtBed'in tersi
  const bedOr = (ctx, other) => (ctx.bedtime ? `bu gece en geç yatış ${ctx.bedtime}` : other);
  const sleepOk = (r) => (num(r?.sleep_seconds) || 0) >= 3 * 3600;
  const deepPct = (r) => {
    const s = num(r?.sleep_seconds);
    const d = num(r?.deep_sleep_seconds);
    return sleepOk(r) && d != null && d > 0 ? (d / s) * 100 : null;
  };

  // Sonuç metrikleri: eşik (mutlak ya da oransal), hangi yön iyi, biçim.
  const METRICS = {
    rhr: { name: "dinlenik nabzın", thr: 2, better: "low", fmt: (v) => `${Math.round(v)} bpm`, unit: "bpm", get: (r) => num(r?.rhr) },
    hrv: { name: "HRV'n", thrRel: 0.08, better: "high", fmt: (v) => `${Math.round(v)} ms`, unit: "ms", get: (r) => num(r?.hrv_nightly_avg) },
    sleep: { name: "uykun", thr: 1200, better: "high", fmt: fmtDur, get: (r) => (sleepOk(r) ? num(r.sleep_seconds) : null) },
    deep: { name: "derin uyku oranın", thr: 2, better: "high", fmt: (v) => `%${Math.round(v)}`, unit: "puan", get: deepPct },
    sys: { name: "büyük tansiyonun", thr: 4, better: "low", fmt: (v) => `${Math.round(v)} mmHg`, unit: "mmHg" },
  };
  function diffText(metric, d, ref) {
    const a = Math.abs(d);
    if (metric.thrRel) return `%${Math.round((a / ref) * 100)}`;
    if (metric === METRICS.sleep) return fmtDur(a);
    return `${Math.round(a)} ${metric.unit}`;
  }

  // İki grup karşılaştırması. pairs: [{x, y}], groupOf(x) → "risk" | "ref" | null.
  // Yalnız risk grubunun sonucu beklenen yönde kötüyse ve fark anlamlıysa döner.
  function compare(pairs, groupOf, metric) {
    const risk = [];
    const ref = [];
    pairs.forEach((p) => {
      if (p.y == null || !Number.isFinite(p.y)) return;
      const g = groupOf(p.x);
      if (g === "risk") risk.push(p.y);
      else if (g === "ref") ref.push(p.y);
    });
    if (risk.length < MIN_GROUP || ref.length < MIN_GROUP) return { ready: false, nRisk: risk.length, nRef: ref.length };
    const mr = mean(risk);
    const mf = mean(ref);
    const d = mr - mf;
    const worse = metric.better === "high" ? d < 0 : d > 0;
    const thr = metric.thrRel ? metric.thrRel * mf : metric.thr;
    const noise = noiseOf([...risk, ...ref]);
    const ad = Math.abs(d);
    if (!worse || ad < thr || ad < 0.5 * noise) return { ready: true, notable: false, nRisk: risk.length, nRef: ref.length };
    return {
      ready: true,
      notable: true,
      mr,
      mf,
      d,
      nRisk: risk.length,
      nRef: ref.length,
      strong: ad >= noise && Math.min(risk.length, ref.length) >= 6,
      score: Math.min(4, ad / thr),
    };
  }
  // Kişinin kendi değerlerine göre alt / üst üçte bir (gruplar ayrık kalır).
  function tertiles(xs) {
    const s = xs.filter((v) => v != null && Number.isFinite(v)).sort((a, b) => a - b);
    if (s.length < MIN_GROUP * 3) return null;
    const lo = s[Math.floor(s.length / 3) - 1];
    const hi = s[Math.ceil((2 * s.length) / 3)];
    return lo < hi ? { lo, hi } : null;
  }

  // ===== Veri hazırlığı =====
  function buildCtx(state) {
    const today = istDay(Date.now());
    const from = shiftDay(today, -WINDOW_DAYS);
    const rows = (state?.biometrics || []).filter((r) => r?.log_date && String(r.log_date).slice(0, 10) >= from);
    const byDay = new Map(rows.map((r) => [String(r.log_date).slice(0, 10), r]));
    const days = [...byDay.keys()].sort();
    const dataDays = rows.filter((r) => sleepOk(r) || num(r.rhr) != null || num(r.hrv_nightly_avg) != null).length;
    // Bugünün satırı yoksa dünkü (eşitleme gecikmesi) bugünün yerine geçer.
    const latestDay = byDay.has(today) ? today : byDay.has(shiftDay(today, -1)) ? shiftDay(today, -1) : null;

    // Antrenman günleri: elle başlatılan / otomatik olmayan, ≥20 dk.
    const acts = (state?.activities || []).filter((a) => !a?.auto_detected && (num(a?.duration_seconds) || 0) >= 1200);
    const trainDays = new Set(acts.map((a) => String(a.start_time_local || "").slice(0, 10)).filter(Boolean));
    const firstAct = acts.length ? [...trainDays].sort()[0] : null;

    // Tansiyon: aynı gün 30 dk içindeki ölçümler bir oturum; günün değeri oturumların ortalaması. 00–06 arası önceki güne.
    const bpByDay = new Map();
    const logs = (window.VitalArcCardio?.getBpLogs?.() || [])
      .map((r) => ({ ms: Date.parse(r.measured_at), s: num(r.systolic), d: num(r.diastolic) }))
      .filter((r) => Number.isFinite(r.ms) && r.s && r.d)
      .sort((a, b) => a.ms - b.ms);
    const sessions = [];
    logs.forEach((r) => {
      const last = sessions[sessions.length - 1];
      if (last && r.ms - last.lastMs <= 30 * 60000) {
        last.vals.push(r);
        last.lastMs = r.ms;
      } else sessions.push({ firstMs: r.ms, lastMs: r.ms, vals: [r] });
    });
    sessions.forEach((x) => {
      const day = istDay(x.firstMs - 6 * 3600000);
      if (day < from) return;
      const s = mean(x.vals.map((v) => v.s));
      const arr = bpByDay.get(day) || [];
      arr.push(s);
      bpByDay.set(day, arr);
    });
    const bpDay = new Map([...bpByDay].map(([d, arr]) => [d, mean(arr)]));
    // v570 — Öneriler Bugünün planıyla ve Uyku ekranındaki yatış saatiyle aynı şeyi söyler (kart yalnız bugünün kaydı varken çıkar).
    const easy = latestDay === today && window.VitalArcTodaySteps?.goal?.()?.easy;
    const bedtime = latestDay === today && window.sleepPlan?.(state.biometrics)?.bedtime;

    return { today, days, byDay, dataDays, latestDay, trainDays, firstAct, bpDay, easy, bedtime };
  }

  // ===== Şablonlar =====
  // Her şablon: grupları kurar, karşılaştırır; anlamlıysa bulgu döner. `todayRisk`: bugünün (son gecenin) durumu risk
  // grubunda mı — öyleyse bulgu bugün için anlamlıdır, öne geçer ve metin buna göre başlar.
  function relFinding(id, family, cmp, metric, labels, todayRisk, actions) {
    if (!cmp?.notable) return null;
    const dTxt = diffText(metric, cmp.d, cmp.mf);
    const dir = metric === METRICS.sleep ? (cmp.d > 0 ? "uzun" : "kısa") : cmp.d > 0 ? "yüksek" : "düşük";
    const core = `${labels.risk} ${metric.name} ortalama ${dTxt} daha ${dir}`;
    return {
      id,
      family,
      kind: "rel",
      text: `${todayRisk && labels.today ? `${labels.today} ` : ""}${core}.`,
      bars: [
        { label: labels.riskShort, n: cmp.nRisk, v: cmp.mr, txt: metric.fmt(cmp.mr) },
        { label: labels.refShort, n: cmp.nRef, v: cmp.mf, txt: metric.fmt(cmp.mf) },
      ],
      action: todayRisk ? actions.today : actions.general,
      strong: cmp.strong,
      n: cmp.nRisk + cmp.nRef,
      score: cmp.score * (cmp.strong ? 1.5 : 1) * (todayRisk ? 2 : 1),
      today: todayRisk,
    };
  }

  function relTemplates(ctx) {
    const out = [];
    const pending = [];
    const same = []; // v567 — kaydı yeten ama olumsuz etkisi görünmeyen karşılaştırmalar
    const { byDay, days, latestDay, easy, bedtime } = ctx;
    const latest = latestDay ? byDay.get(latestDay) : null;
    const add = (f, cmp, label, id) => {
      if (f) out.push(f);
      else if (cmp && !cmp.ready) pending.push({ label, have: Math.min(cmp.nRisk, MIN_GROUP) + Math.min(cmp.nRef, MIN_GROUP) });
      else if (cmp && id) same.push(id);
    };

    // 1) Uyku süresi → aynı sabahın dinlenik nabzı / HRV'si
    const sleepT = tertiles(days.map((d) => METRICS.sleep.get(byDay.get(d))));
    if (sleepT) {
      const g = (x) => (x == null ? null : x <= sleepT.lo ? "risk" : x >= sleepT.hi ? "ref" : null);
      const labels = {
        risk: `${fmtDur(sleepT.lo)} ve altı uyuduğun gecelerden sonra`,
        riskShort: `≤ ${fmtDur(sleepT.lo)} uyku`,
        refShort: `≥ ${fmtDur(sleepT.hi)} uyku`,
        today: "Dün gece kısa uyudun.",
      };
      const todayRisk = latest ? g(METRICS.sleep.get(latest)) === "risk" : false;
      for (const mk of ["rhr", "hrv"]) {
        const m = METRICS[mk];
        const pairs = days.map((d) => ({ x: METRICS.sleep.get(byDay.get(d)), y: m.get(byDay.get(d)) }));
        const cmp = compare(pairs, g, m);
        add(
          relFinding(`sleep_${mk}`, "sleep", cmp, m, labels, todayRisk, {
            today: `${easy ? "Bugün yoğun antrenman yerine hafif tempo seç" : "Antrenmanda zorlanırsan tempoyu düşür"}; ${bedOr(ctx, "bu akşam 30 dk erken yatmayı dene")}.`,
            general: `Uykunu ${fmtDur(sleepT.hi)} üstünde tutmaya çalış; vücudun bunu ${mk === "rhr" ? "daha sakin bir nabızla" : "daha yüksek HRV ile"} ödüllendiriyor.`,
          }),
          cmp,
          "Uyku süresi ↔ sabah değerleri",
          `sleep_${mk}`
        );
      }
    }

    // 2) Yatış saati → HRV / derin uyku oranı (geç yatış risk)
    const bedT = tertiles(days.map((d) => (sleepOk(byDay.get(d)) ? bedMinOf(byDay.get(d)) : null)));
    if (bedT) {
      const g = (x) => (x == null ? null : x >= bedT.hi ? "risk" : x <= bedT.lo ? "ref" : null);
      const labels = {
        risk: `${fmtBed(bedT.hi)} sonrası yattığın gecelerde`,
        riskShort: `${fmtBed(bedT.hi)} sonrası yatış`,
        refShort: `${fmtBed(bedT.lo)} öncesi yatış`,
        today: "Dün gece geç yattın.",
      };
      const todayRisk = latest && sleepOk(latest) ? g(bedMinOf(latest)) === "risk" : false;
      // Planın saati, kişinin iyi geçen gecelerindeki yatıştan geçse saat yazılmaz.
      const bed = bedtime && (bedAt(bedtime) <= bedT.lo ? `Bu gece en geç yatış ${bedtime}.` : "Bu gece biraz daha erken yatmayı dene.");
      for (const mk of ["hrv", "deep"]) {
        const m = METRICS[mk];
        const pairs = days.map((d) => {
          const r = byDay.get(d);
          return { x: sleepOk(r) ? bedMinOf(r) : null, y: m.get(r) };
        });
        const cmp = compare(pairs, g, m);
        add(
          relFinding(`bed_${mk}`, "bed", cmp, m, labels, todayRisk, {
            today: bed || `Bu akşam ${fmtBed(bedT.lo)} civarında yatmayı dene.`,
            general: bed || `Yatış saatini ${fmtBed(bedT.lo)} civarında sabitlemek ${mk === "hrv" ? "HRV'ni" : "derin uykunu"} destekliyor.`,
          }),
          cmp,
          "Yatış saati ↔ uyku kalitesi",
          `bed_${mk}`
        );
      }
    }

    // 3) Antrenman günü → o gecenin HRV'si / ertesi sabah nabzı
    if (ctx.firstAct) {
      const pairsFor = (m) =>
        days
          .filter((d) => d >= ctx.firstAct && byDay.has(shiftDay(d, 1)))
          .map((d) => ({ x: ctx.trainDays.has(d), y: m.get(byDay.get(shiftDay(d, 1))) }));
      const g = (x) => (x ? "risk" : "ref");
      const labels = {
        risk: "Antrenman yaptığın günlerin gecesinde",
        riskShort: "Antrenman günü",
        refShort: "Dinlenme günü",
        today: "Dün antrenman yaptın.",
      };
      const todayRisk = latestDay ? ctx.trainDays.has(shiftDay(latestDay, -1)) : false;
      for (const mk of ["hrv", "rhr"]) {
        const m = METRICS[mk];
        const cmp = compare(pairsFor(m), g, m);
        add(
          relFinding(`train_${mk}`, "train", cmp, m, labels, todayRisk, {
            today: easy ? "Bugünü hafif bir toparlanma günü yapmak değerlerinin normale dönmesine yardım eder." : "Antrenmanda zorlanırsan tempoyu düşür; toparlanma bedeli verinde görünüyor.",
            general: "Yoğun antrenmanların arasına hafif bir gün koymaya devam et; toparlanma bedeli verinde görünüyor.",
          }),
          cmp,
          "Antrenman ↔ gece toparlanması",
          `train_${mk}`
        );
      }
    }

    // 4) Günlük adım → o gecenin uykusu / derin uyku (az hareket risk). Bugün yarım gün olduğu için dahil değil.
    // Takılmama ayıklaması: az adım çoğu zaman saatin takılmadığı gün demektir; yalnız önceki gece uykusu ve dinlenik
    // nabzı olan (saat takılı) günler sayılır.
    const stepDays = days.filter((d) => d < ctx.today && sleepOk(byDay.get(d)) && num(byDay.get(d)?.rhr) != null);
    const stepT = tertiles(stepDays.map((d) => num(byDay.get(d)?.steps)).filter((v) => v > 0));
    if (stepT) {
      const g = (x) => (x == null || !(x > 0) ? null : x <= stepT.lo ? "risk" : x >= stepT.hi ? "ref" : null);
      const fmtSteps = (v) => Math.round(v).toLocaleString("tr-TR");
      const labels = {
        risk: `${fmtSteps(stepT.lo)} adımın altında kaldığın günlerin gecesinde`,
        riskShort: `≤ ${fmtSteps(stepT.lo)} adım`,
        refShort: `≥ ${fmtSteps(stepT.hi)} adım`,
        today: "Dün az hareket ettin.",
      };
      const todayRisk = latestDay ? g(num(byDay.get(shiftDay(latestDay, -1))?.steps)) === "risk" : false;
      const calm = easy && `${fmtSteps(stepT.hi)} adımı geçtiğin günlerin gecesi daha iyi uyuyorsun; bugün kendini zorlama.`;
      for (const mk of ["deep", "sleep"]) {
        const m = METRICS[mk];
        const pairs = stepDays.filter((d) => byDay.has(shiftDay(d, 1))).map((d) => ({ x: num(byDay.get(d)?.steps), y: m.get(byDay.get(shiftDay(d, 1))) }));
        const cmp = compare(pairs, g, m);
        add(
          relFinding(`steps_${mk}`, "steps", cmp, m, labels, todayRisk, {
            today: calm || `Bugün ${fmtSteps(stepT.hi)} adımı geçmeyi hedefle; aktif günlerinin gecesi daha iyi uyuyorsun.`,
            general: calm || `Günlük ${fmtSteps(stepT.hi)} adım ve üstü günlerde uykun daha iyi; akşam kısa bir yürüyüş işe yarayabilir.`,
          }),
          cmp,
          "Günlük hareket ↔ uyku"
        );
      }
    }

    // 5) Gündüz stresi → o gecenin HRV'si (yalnız stres verisi olan saatlerde)
    const stressDays = days.filter((d) => num(byDay.get(d)?.stress_avg) > 0 && d < ctx.today);
    const stressT = tertiles(stressDays.map((d) => num(byDay.get(d).stress_avg)));
    if (stressT) {
      const g = (x) => (x == null ? null : x >= stressT.hi ? "risk" : x <= stressT.lo ? "ref" : null);
      const labels = {
        risk: "Stresli günlerinin gecesinde",
        riskShort: `Stres ≥ ${Math.round(stressT.hi)}`,
        refShort: `Stres ≤ ${Math.round(stressT.lo)}`,
        today: "Dün stresin yüksekti.",
      };
      const todayRisk = latestDay ? g(num(byDay.get(shiftDay(latestDay, -1))?.stress_avg)) === "risk" : false;
      const m = METRICS.hrv;
      const pairs = stressDays.filter((d) => byDay.has(shiftDay(d, 1))).map((d) => ({ x: num(byDay.get(d).stress_avg), y: m.get(byDay.get(shiftDay(d, 1))) }));
      const cmp = compare(pairs, g, m);
      add(
        relFinding("stress_hrv", "stress", cmp, m, labels, todayRisk, {
          today: "Bugün gün içinde iki kez 5 dakikalık nefes molası ver; akşam ekranı erken bırak.",
          general: "Stresli günlerin akşamına kısa bir nefes ya da yürüyüş molası eklemek gece toparlanmanı destekleyebilir.",
        }),
        cmp,
        "Gündüz stresi ↔ gece HRV"
      );
    }

    // 6–8) Tansiyon: uyku, önceki gün antrenman, ilaç
    const bpDays = [...ctx.bpDay.keys()].sort();
    if (bpDays.length >= MIN_GROUP * 2) {
      const sys = METRICS.sys;
      const latestBpDay = bpDays[bpDays.length - 1];
      const bpRecent = latestBpDay >= shiftDay(ctx.today, -1);
      const sT = tertiles(bpDays.map((d) => METRICS.sleep.get(byDay.get(d))));
      if (sT) {
        const g = (x) => (x == null ? null : x <= sT.lo ? "risk" : x >= sT.hi ? "ref" : null);
        const pairs = bpDays.map((d) => ({ x: METRICS.sleep.get(byDay.get(d)), y: ctx.bpDay.get(d) }));
        const cmp = compare(pairs, g, sys);
        const todayRisk = bpRecent && latest ? g(METRICS.sleep.get(latest)) === "risk" : false;
        add(
          relFinding("bp_sleep", "bp", cmp, sys, {
            risk: `${fmtDur(sT.lo)} ve altı uyuduğun günlerde`,
            riskShort: `≤ ${fmtDur(sT.lo)} uyku`,
            refShort: `≥ ${fmtDur(sT.hi)} uyku`,
            today: "Dün gece kısa uyudun.",
          }, todayRisk, {
            today: `Bugünkü tansiyon ölçümünü dinlenmiş olarak, 5 dk oturduktan sonra yap; ${bedOr(ctx, "bu gece erken yatmayı dene")}.`,
            general: "Uyku süren tansiyonuna yansıyor; düzenli ve yeterli uyku, ev ölçümlerini de iyileştirebilir.",
          }),
          cmp,
          "Uyku ↔ tansiyon"
        );
      }
      if (ctx.firstAct) {
        // Risk = önceki gün dinlenme (antrenman sonrası tansiyon genelde düşer).
        const pairs = bpDays.filter((d) => shiftDay(d, -1) >= ctx.firstAct).map((d) => ({ x: ctx.trainDays.has(shiftDay(d, -1)), y: ctx.bpDay.get(d) }));
        const cmp = compare(pairs, (x) => (x ? "ref" : "risk"), sys);
        if (cmp?.notable) {
          out.push({
            id: "bp_train",
            family: "bp",
            kind: "rel",
            text: `Antrenman yaptığın günlerin ertesinde büyük tansiyonun ortalama ${Math.round(Math.abs(cmp.d))} mmHg daha düşük.`,
            bars: [
              { label: "Antrenman ertesi", n: cmp.nRef, v: cmp.mf, txt: sys.fmt(cmp.mf) },
              { label: "Dinlenme ertesi", n: cmp.nRisk, v: cmp.mr, txt: sys.fmt(cmp.mr) },
            ],
            action: "Düzenli hareket tansiyonunu destekliyor; haftada en az 3 gün 30 dakikalık tempolu yürüyüş iyi bir taban.",
            strong: cmp.strong,
            n: cmp.nRisk + cmp.nRef,
            score: cmp.score * (cmp.strong ? 1.5 : 1),
            today: false,
          });
        } else if (cmp && !cmp.ready) pending.push({ label: "Antrenman ↔ tansiyon", have: Math.min(cmp.nRisk, MIN_GROUP) + Math.min(cmp.nRef, MIN_GROUP) });
      }
      const med = _meds;
      const regular = (med?.meds || []).filter((m) => !m.as_needed);
      if (regular.length) {
        const taken = new Set((med.logs || []).map((l) => String(l.log_date).slice(0, 10)));
        const activeOn = (day) =>
          regular.some((m) => (!m.start_date || String(m.start_date).slice(0, 10) <= day) && (!m.end_date || String(m.end_date).slice(0, 10) >= day));
        const pairs = bpDays.filter(activeOn).map((d) => ({ x: taken.has(d), y: ctx.bpDay.get(d) }));
        const cmp = compare(pairs, (x) => (x ? "ref" : "risk"), sys);
        add(
          relFinding("bp_med", "bp", cmp, sys, {
            risk: "İlacını kaydetmediğin günlerde",
            riskShort: "İlaç kaydı yok",
            refShort: "İlaç alındı",
          }, false, {
            general: "İlacını her gün aynı saatte almak ve uygulamada işaretlemek tansiyonunun dengesini görmeni kolaylaştırır.",
          }),
          cmp,
          "İlaç ↔ tansiyon"
        );
      }
    }
    return { out, pending, same };
  }

  // Kişisel sapma: bugünkü değer önceki 14 günle (en az 7 gün) kıyaslanır; seri ve rekor.
  function devFindings(ctx) {
    const out = [];
    const { byDay, latestDay, easy } = ctx;
    if (!latestDay) return out;
    const latest = byDay.get(latestDay);
    const prevDays = (n) => Array.from({ length: n }, (_, i) => shiftDay(latestDay, -(i + 1)));
    const DEV = [
      { k: "hrv", m: METRICS.hrv, label: "HRV'n", unitTxt: "ms",
        bad: `Vücudun toparlanma modunda olabilir; ${easy ? "bugün antrenmanı hafif tut" : "antrenmanda zorlanırsan tempoyu düşür"}, su ve uykuya öncelik ver.`,
        good: easy ? "Toparlanman güçlü; bu düzeni korumaya çalış." : "Toparlanman güçlü; planladığın antrenman için iyi bir gün." },
      { k: "rhr", m: METRICS.rhr, label: "dinlenik nabzın", unitTxt: "bpm",
        bad: `Yorgunluk, az uyku ya da başlayan bir hastalığın erken işareti olabilir; ${easy ? "bugün yükü azalt" : "antrenmanda zorlanırsan tempoyu düşür"} ve yarın tekrar bak.`,
        good: "Nabzın sakin; vücudun iyi dinlenmiş görünüyor." },
      { k: "sleep", m: METRICS.sleep, label: "uykun",
        bad: `Öğleden sonra kafeinden kaçın; ${bedOr(ctx, "bu akşam erken yat")}.`,
        good: "Uzun ve rahat bir gece geçirdin; bu ritmi korumaya çalış." },
      { k: "deep", m: METRICS.deep, label: "derin uyku oranın",
        bad: "Akşam geç yemek, alkol ve geç ekran derin uykuyu azaltabilir; bu akşam bunlara dikkat et.",
        good: "Derin uykun güçlüydü; kas onarımı ve bağışıklık için iyi bir gece." },
    ];
    for (const x of DEV) {
      const v = x.m.get(latest);
      if (v == null) continue;
      const base = prevDays(14).map((d) => x.m.get(byDay.get(d))).filter((u) => u != null);
      if (base.length < 7) continue;
      const mu = mean(base);
      const sd = Math.max(noiseOf(base), x.m.thrRel ? x.m.thrRel * mu : x.m.thr);
      const z = (v - mu) / sd;
      const worse = x.m.better === "high" ? z <= -1.5 : z >= 1.5;
      const better = x.m.better === "high" ? z >= 1.5 : z <= -1.5;
      if (!worse && !better) continue;
      const dTxt = diffText(x.m, v - mu, mu);
      const dir = v > mu ? "üstünde" : "altında";
      out.push({
        id: `dev_${x.k}_${worse ? "low" : "high"}`,
        family: `dev_${x.k}`,
        kind: "dev",
        text: `Bu sabah ${x.label} son 14 günlük ortalamanın ${dTxt} ${dir}.`,
        bars: [
          { label: "Bugün", n: null, v, txt: x.m.fmt(v) },
          { label: "14 gün ort.", n: null, v: mu, txt: x.m.fmt(mu) },
        ],
        action: worse ? x.bad : x.good,
        strong: Math.abs(z) >= 2.5,
        n: base.length,
        score: Math.min(3, Math.abs(z) / 1.5) * (worse ? 1.6 : 1.1),
        today: true,
      });
    }
    // Seri: HRV 3+ gündür 14 günlük ortalamanın altında
    const hrvSeq = [latestDay, ...prevDays(6)].map((d) => METRICS.hrv.get(byDay.get(d)));
    const hrvBase = prevDays(14).map((d) => METRICS.hrv.get(byDay.get(d))).filter((u) => u != null);
    if (hrvBase.length >= 7 && hrvSeq[0] != null) {
      const mu = mean(hrvBase);
      let run = 0;
      for (const v of hrvSeq) {
        if (v != null && v < mu * 0.95) run++;
        else break;
      }
      if (run >= 3) {
        out.push({
          id: "streak_hrv_low",
          family: "dev_hrv",
          kind: "dev",
          text: `HRV'n ${run} gündür kişisel ortalamanın altında seyrediyor.`,
          bars: [
            { label: `Son ${run} gün ort.`, n: null, v: mean(hrvSeq.slice(0, run)), txt: METRICS.hrv.fmt(mean(hrvSeq.slice(0, run))) },
            { label: "14 gün ort.", n: null, v: mu, txt: METRICS.hrv.fmt(mu) },
          ],
          action: "Birikmiş yorgunluk olabilir: bu hafta bir dinlenme günü planla ve uykuyu öne al.",
          strong: run >= 5,
          n: hrvBase.length,
          score: 1.4 + run * 0.15,
          today: true,
        });
      }
    }
    // Rekor: son 30 günün en uzun derin uykusu (en az 20 gün veri)
    const deepNow = METRICS.deep.get(latest);
    const deep30 = prevDays(30).map((d) => METRICS.deep.get(byDay.get(d))).filter((u) => u != null);
    if (deepNow != null && deep30.length >= 20 && deepNow > Math.max(...deep30)) {
      out.push({
        id: "record_deep",
        family: "dev_deep",
        kind: "dev",
        text: "Dün gece son 30 günün en yüksek derin uyku oranını yakaladın.",
        bars: [
          { label: "Dün gece", n: null, v: deepNow, txt: METRICS.deep.fmt(deepNow) },
          { label: "30 gün ort.", n: null, v: mean(deep30), txt: METRICS.deep.fmt(mean(deep30)) },
        ],
        action: "Dünkü günü hatırla (yatış saati, hareket, akşam yemeği); bu düzeni tekrarlamaya değer.",
        strong: true,
        n: deep30.length,
        score: 1.3,
        today: true,
      });
    }
    return out;
  }

  // ===== İlaç kayıtları (bir kez yüklenir) =====
  let _meds = null;
  let _medsLoading = false;
  async function loadMeds(uid) {
    if (_meds?.uid === uid || _medsLoading) return;
    const sb = window.VitalArcCardio?.getSb?.();
    if (!sb || !uid) return;
    _medsLoading = true;
    try {
      const from = shiftDay(istDay(Date.now()), -WINDOW_DAYS);
      const [m, l] = await Promise.all([
        sb.from("medications").select("id,as_needed,start_date,end_date,active").eq("user_id", uid).limit(100),
        sb.from("medication_logs").select("log_date").eq("user_id", uid).gte("log_date", from).limit(3000),
      ]);
      _meds = { uid, meds: m.data || [], logs: l.data || [] };
    } catch (_) {
      _meds = { uid, meds: [], logs: [] };
    } finally {
      _medsLoading = false;
    }
    if (_lastState) render(_lastState);
  }

  // ===== Seçim ve kalıcılık =====
  function storeKey(uid) {
    return `va_df:${uid || "anon"}`;
  }
  function loadStore(uid) {
    try {
      const s = JSON.parse(localStorage.getItem(storeKey(uid)) || "null");
      return s && typeof s === "object" ? { hist: {}, fb: {}, ...s } : { hist: {}, fb: {} };
    } catch (_) {
      return { hist: {}, fb: {} };
    }
  }
  function saveStore(uid, s) {
    try {
      const cutoff = shiftDay(istDay(Date.now()), -30);
      Object.keys(s.hist || {}).forEach((k) => {
        if (s.hist[k] < cutoff) delete s.hist[k];
      });
      localStorage.setItem(storeKey(uid), JSON.stringify(s));
    } catch (_) {}
  }

  function pickOrder(cands, store, today) {
    const recentCut = shiftDay(today, -NO_REPEAT_DAYS);
    const scored = cands
      .map((c) => ({ c, s: c.score * (store.fb?.[c.id] === "down" ? 0.4 : 1) }))
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c);
    const fresh = scored.filter((c) => !(store.hist[c.id] && store.hist[c.id] >= recentCut && store.hist[c.id] < today));
    const pool = fresh.length ? fresh : scored;
    // Aynı aileden (ör. uyku → nabız ve uyku → HRV) art arda iki bulgu gösterme.
    const order = [];
    const fam = new Set();
    for (const c of pool) {
      if (fam.has(c.family)) continue;
      order.push(c.id);
      fam.add(c.family);
      if (order.length >= 3) break;
    }
    return order;
  }

  // ===== Çizim =====
  let _lastState = null;
  let _revealPending = false; // v290 — ilk bağlantı eşitlemesinden sonra ilk bulguyu bir kez öne çıkar
  let _bound = false;
  let _shown = ""; // kartta kimin, hangi günü duruyor
  let _cands = [];

  function cardEl() {
    return document.getElementById("home-finding-card");
  }

  function barsHtml(bars) {
    const vals = bars.map((b) => b.v).filter((v) => Number.isFinite(v));
    const hi = Math.max(...vals);
    const lo0 = Math.min(...vals) * 0.85;
    return bars
      .map((b) => {
        const w = hi > lo0 ? Math.max(8, Math.round(((b.v - lo0) / (hi - lo0)) * 100)) : 100;
        return `<div class="va-df-bar">
          <span class="va-df-bar-lbl">${esc(b.label)}${b.n ? ` <span class="va-df-n">${esc(b.n)} gün</span>` : ""}</span>
          <span class="va-df-bar-track"><span class="va-df-bar-fill" style="width:${w}%"></span></span>
          <span class="va-df-bar-val">${esc(b.txt)}</span>
        </div>`;
      })
      .join("");
  }

  function render(state) {
    _lastState = state;
    const el = cardEl();
    if (!el) return;
    bind(el);
    const uid = state?.auth?.userId || "";
    if (uid) loadMeds(uid);
    const ctx = buildCtx(state);
    if (!ctx.days.length || state.biometrics?.[0]?.log_date !== getIstanbulTodayIso()) {
      _revealPending = false;
      el.classList.add("hidden");
      return;
    }
    el.classList.remove("hidden");
    // v571 — Seçim, bulguları etkileyen kayıtların hepsi (eski günler, ilaçlar) gelince yapılır. Yarım veriyle seçilince kart
    // gün içinde başka bulguya geçiyordu. Beklerken aynı kişinin bugünkü kartı yerinde kalır.
    const shown = `${uid} ${ctx.today}`;
    const waiting = _medsLoading || (state.bioPartial && window.VitalArcPlan.can("history_extended"));
    if (waiting && _shown !== shown) {
      el.innerHTML = `<div class="va-df-head"><span class="va-df-kicker">Bugünün bulgusu</span></div>
        <p class="va-df-foot-note">Geçmiş günlerin yüklenince bulgun burada görünecek.</p>`;
    }
    _shown = shown;
    if (waiting) return;
    if (ctx.dataDays < MIN_DAYS) {
      _revealPending = false;
      const need = MIN_DAYS - ctx.dataDays;
      const pct = Math.round((ctx.dataDays / MIN_DAYS) * 100);
      el.innerHTML = `<div class="va-df-head"><span class="va-df-kicker">Bugünün bulgusu</span></div>
        <p class="va-df-text">Verinden sana özel bulgular çıkarmak için <strong>${esc(need)} gün</strong> daha veri gerekiyor.</p>
        <div class="va-df-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${MIN_DAYS}" aria-valuenow="${esc(ctx.dataDays)}"><span style="width:${pct}%"></span></div>
        <p class="va-df-foot-note">Saatini her gece takman yeterli; uyku, nabız ve hareketin arasındaki ilişkileri biz buluruz.</p>`;
      return;
    }
    const rel = relTemplates(ctx);
    _cands = [...rel.out, ...devFindings(ctx)];
    const store = loadStore(uid);
    if (!_cands.length) {
      _revealPending = false;
      const pend = rel.pending.sort((a, b) => b.have - a.have)[0];
      el.innerHTML = `<div class="va-df-head"><span class="va-df-kicker">Bugünün bulgusu</span></div>
        <p class="va-df-text">Bugün öne çıkan bir sapma yok; değerlerin kendi normalinde.</p>
        <p class="va-df-foot-note">${pend ? `Sıradaki ilişki: ${esc(pend.label)} — iki grubu karşılaştırmak için biraz daha veri birikmeli.` : "Veri biriktikçe uyku, hareket ve nabız arasındaki ilişkiler burada görünecek."}</p>`;
      return;
    }
    const ids = new Set(_cands.map((c) => c.id));
    if (store.day !== ctx.today || !Array.isArray(store.order) || !store.order.length || !ids.has(store.order[0])) {
      store.day = ctx.today;
      store.order = pickOrder(_cands, store, ctx.today);
      store.idx = 0;
      if (store.order[0]) store.hist[store.order[0]] = ctx.today;
      saveStore(uid, store);
    }
    const order = store.order.filter((id) => ids.has(id));
    const idx = Math.min(store.idx || 0, order.length - 1);
    const c = _cands.find((x) => x.id === order[idx]) || _cands[0];
    const fb = store.fb?.[c.id];
    // v212 — Küçük kart: "Faydalı" → yalnız öneri kalır; "Değil" ve başka bulgu yok → teşekkür satırı;
    // art arda 3 gün "Değil" → 7 gün küçük başlar. "Aç" ile o gün için tam hale döner.
    const mode = _revealPending && !store.firstShown ? null : store.compact?.day === ctx.today ? store.compact.mode : store.quietUntil && ctx.today <= store.quietUntil ? "quiet" : null;
    el.classList.toggle("is-compact", Boolean(mode && mode !== "open"));
    if (mode && mode !== "open") {
      const line =
        mode === "up"
          ? `<span class="va-df-ok" aria-hidden="true">✓</span> <strong>Bugün:</strong> ${esc(c.action)}`
          : mode === "done"
          ? "Teşekkürler, yarın yeni bir bulgu gelecek."
          : esc(c.text);
      el.innerHTML = `<div class="va-df-compact">
          <span class="va-df-kicker">Bugünün bulgusu</span>
          <span class="va-df-compact-txt">${line}</span>
          <button type="button" class="va-df-btn" data-df-act="expand" aria-label="Bugünün bulgusunu aç">Aç</button>
        </div>`;
      return;
    }
    // İlk bulgu: o gösterimde tam kart, başlık "İlk bulgun"; kart görünür alana kaydırılır.
    const first = _revealPending && !store.firstShown;
    _revealPending = false;
    if (first) {
      store.firstShown = ctx.today;
      saveStore(uid, store);
      setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "center" }), 450);
    }
    el.innerHTML = `<div class="va-df-head">
        <span class="va-df-kicker">${first ? "İlk bulgun" : "Bugünün bulgusu"}</span>
        <span class="va-df-conf ${c.strong ? "is-strong" : ""}">${c.strong ? "Güçlü" : "Olası"}</span>
      </div>
      <p class="va-df-text">${esc(c.text)}</p>
      <div class="va-df-bars">${barsHtml(c.bars)}</div>
      <p class="va-df-action"><strong>Bugün:</strong> ${esc(c.action)}</p>
      <div class="va-df-foot">
        <span class="va-df-foot-note">${esc(c.n)} gün veriye dayalı · ${c.kind === "rel" ? "ilişki, neden değil" : "kişisel ortalamana göre"}</span>
        <span class="va-df-btns">
          <button type="button" class="va-df-btn ${fb === "up" ? "is-on" : ""}" data-df-act="up" data-df-id="${esc(c.id)}">Faydalı</button>
          <button type="button" class="va-df-btn ${fb === "down" ? "is-on" : ""}" data-df-act="down" data-df-id="${esc(c.id)}">Değil</button>
          ${order.length > 1 ? `<button type="button" class="va-df-btn" data-df-act="next">Başka bulgu (${idx + 1}/${order.length})</button>` : ""}
        </span>
      </div>`;
  }

  function bind(el) {
    if (_bound) return;
    _bound = true;
    el.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-df-act]");
      if (!b || !el.contains(b)) return;
      const uid = _lastState?.auth?.userId || "";
      const store = loadStore(uid);
      const act = b.getAttribute("data-df-act");
      const today = istDay(Date.now());
      const order = Array.isArray(store.order) ? store.order : [];
      store.fb = store.fb || {};
      if (act === "next") {
        const n = order.length || 1;
        store.idx = ((store.idx || 0) + 1) % n;
        const id = order[store.idx];
        if (id) store.hist[id] = today;
      } else if (act === "expand") {
        store.compact = { day: today, mode: "open" };
      } else if (act === "up") {
        store.fb[b.getAttribute("data-df-id")] = "up";
        store.compact = { day: today, mode: "up" };
        store.quietUntil = null;
      } else if (act === "down") {
        store.fb[b.getAttribute("data-df-id")] = "down";
        const dd = new Set([...(store.downDays || []), today]);
        store.downDays = [...dd].sort().slice(-10);
        if ([0, 1, 2].every((k) => dd.has(shiftDay(today, -k)))) store.quietUntil = shiftDay(today, 7);
        // Sıradaki, bugün "Değil" denmemiş bulgu; yoksa teşekkür satırı.
        let nextIdx = -1;
        for (let k = 1; k < order.length; k++) {
          const j = ((store.idx || 0) + k) % order.length;
          if (store.fb[order[j]] !== "down") {
            nextIdx = j;
            break;
          }
        }
        if (nextIdx >= 0) {
          store.idx = nextIdx;
          store.hist[order[nextIdx]] = today;
          store.compact = { day: today, mode: "open" };
          window.showToast?.("Teşekkürler — işte başka bir bulgu.");
        } else {
          store.compact = { day: today, mode: "done" };
        }
      }
      saveStore(uid, store);
      if (_lastState) render(_lastState);
    });
  }

  // v290 — İlk Health Connect eşitlemesinden sonra (kaynak veri yazıyorsa) çağrılır: Bugün ekranına geçip ilk bulguyu gösterir.
  function revealFirst() {
    const uid = _lastState?.auth?.userId || "";
    if (!uid || loadStore(uid).firstShown) return;
    _revealPending = true;
    const nav = document.querySelector('.nav-btn[data-tab="dashboard"]');
    if (nav && !nav.classList.contains("active")) nav.click();
    if (_lastState) render(_lastState);
  }

  function stepComparison(pairs) {
    const limits = tertiles(pairs.map(p=>Number(p.x)));
    if (!limits) return null;
    return compare(pairs.map(p=>({x:Number(p.x),y:Number(p.y)})),
      x=>x<=limits.lo ? "risk" : x>=limits.hi ? "ref" : null, METRICS.rhr);
  }

  // v567 — Ölçüm ekranındaki "ne etkiliyor": aynı karşılaştırmaların o ölçüme ait olanları, en belirgini önce.
  // Satırda adı geçen etken bulgu çıkarmadıysa nedeni yazılır: olumsuz etkisi görünmüyordur ya da kaydı yetmiyordur.
  const EFFECTS = {
    sleep: { bed_deep: "Yatış saatinin derin uykuna", steps_deep: "" },
    hrv: { sleep_hrv: "Uyku sürenin", bed_hrv: "Yatış saatinin", train_hrv: "Antrenmanın", stress_hrv: "" },
    hr: { sleep_rhr: "Uyku sürenin", train_rhr: "Antrenmanın" },
  };
  function effects(state, key) {
    const names = EFFECTS[key], { out, same } = relTemplates(buildCtx(state));
    const found = out.filter((f) => Object.hasOwn(names, f.id)).sort((a, b) => b.score - a.score);
    const rest = Object.keys(names).filter((id) => names[id] && !found.some((f) => f.id === id))
      .map((id) => names[id] + (same.includes(id) ? " olumsuz bir etkisi görünmüyor." : " etkisini görmek için kayıtların henüz yetmiyor."));
    return { found, rest };
  }

  window.VitalArcFinding = { effects, stepComparison, render, revealFirst, _test: { buildCtx, relTemplates, devFindings, compare, tertiles } };
})();
