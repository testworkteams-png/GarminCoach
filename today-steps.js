/* v226 — Ana Ekran "Bugünün planı".
 *  - Bugünün hedefi: günde tek ana hedef (antrenman, yürüyüş ya da dinlenme). Sabah, gece verisi kesinleşince sabitlenir;
 *    gün içinde yalnız hafifleyebilir (v574 — sabah raporu yenilenirse, v579 — hedef rapordan önce sabitlendiyse rapor gelince
 *    bir kez baştan belirlenir). Yanında küçük seçenek vardır, ikisi de tamam sayılır.
 *  - Takiplerin: yalnız bugün zamanı gelenler — ilaç dozları, tansiyon (doktor planı / hatırlatma günleri / düzenli ölçüm),
 *    kilo (tartı takvimi / düzenli tartı). Takvim cihazlar arası ortaktır: VitalArcReminders.care().
 *  - Uyku görev değildir: sabah dün geceyi, akşam yatış saatini söyleyen, sayıma girmeyen bir satırdır.
 * Kapalı kart tek adım gösterir (`is-focus`): önce saati gelen takip, sonra hedef, sonra günün ilerisindeki takip.
 * Sabitlenen hedef `va_plan:<kullanıcı>` içinde ve daily_step_outcomes.steps[train].plan ile cihazlar arasında tutulur.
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
  const TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';

  let current = [];
  let doneDrawerOpen = false;
  const SHORT_DONE = { train: "Antrenman", med: "İlaçlar", bp: "Tansiyon", scale: "Kilo" };

  const dayId = (D) => `${D.userId || "anon"}:${D.today}`;
  // v531 — Günün sabitlenen hedefi: { day, goal, title, why, walk, redo, early }. İki cihaz farklı hesapladıysa hafif olan geçerlidir;
  // v574 — yenilenen rapordan sonra belirlenen hedef (redo) eskisinden önce gelir. v579 — rapordan önce sabitlenen (early) en sondadır.
  const lockRank = (l) => (l.redo ? 2 : l.early ? 0 : 1);
  const lockKey = (D) => `va_plan:${D.userId || "anon"}`;
  function getLock(D) {
    try {
      const l = JSON.parse(localStorage.getItem(lockKey(D)) || "null");
      return l?.day === D.today && Number.isFinite(l.goal) ? l : null;
    } catch (_) {
      return null;
    }
  }
  function setLock(D, p) {
    const l = { day: D.today, goal: p.goal, title: String(p.title), why: String(p.why), walk: Boolean(p.walk), redo: Boolean(p.redo), early: Boolean(p.early) };
    try {
      localStorage.setItem(lockKey(D), JSON.stringify(l));
    } catch (_) {}
    return l;
  }

  let pulledKey = "";
  let pulling = null;
  function pull(D) {
    if (pulling || !D.userId || !D.today || typeof window.loadDailyStepOutcome !== "function") return;
    const key = dayId(D);
    pulling = Promise.resolve(window.loadDailyStepOutcome(D.today))
      .then((row) => {
        if (!row) return; // okunamadı: bir sonraki çizimde yeniden denenir
        const plan = (Array.isArray(row.steps) ? row.steps : []).find((s) => s?.id === "train")?.plan;
        const mine = getLock(D);
        if (plan?.day === D.today && Number.isFinite(plan.goal) && (!mine || (lockRank(plan) === lockRank(mine) ? plan.goal <= mine.goal : lockRank(plan) > lockRank(mine)))) setLock(D, plan);
        pulledKey = key;
      })
      .catch(() => {})
      .finally(() => {
        pulling = null;
        if (pulledKey === key) render();
      });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    pulledKey = "";
    const D = window.getTodayStepsData?.() || {};
    if (D.today) pull(D);
  });

  function istDayOf(ms) {
    return new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
  }

  // v530 — Antrenman ve yürüyüş önerilmeyen gün: kritik sağlık uyarısı (v571), bağışıklık radarı "Dikkat" ve üstü (≥50) ya da adım
  // hedefin 1,5 katı (en az 10.000; küçük hedefi olan kişi normal bir günde dinlenmeye yönlendirilmesin).
  function restReason(D) {
    if (D.alert) return { open: "alert", why: "Kritik sağlık uyarısı var" };
    if (D.radar?.score >= 50) return { open: "radar", why: `Bağışıklık radarı: ${D.radar.level}` };
    const limit = Math.max(10000, (window.getUserGoals?.().stepsBase || 10000) * 1.5);
    if (D.steps >= limit) return { open: "steps", why: `Bugün ${D.steps.toLocaleString("tr-TR")} adım attın` };
    return null;
  }

  const round5 = (n) => Math.round(n / 5) * 5;

  // Bugünün verisine göre hedef önerisi (dakika 0 = dinlen). Süre kişinin gerçekte yaptığına göre seçilir.
  function suggestGoal(D) {
    const r = D.readiness;
    const P = D.profile || {};
    if (r != null && r < 55) return { goal: 0, title: "Dinlen", why: `Hazırlık puanın ${r}/100`, walk: false };
    // v378 — ankette haftada 0–1 gün diyen ya da (anket yoksa) son 28 günde 4 günden az hareket eden kişiye yürüyüş;
    // son 14 günde 6+ gün hareket ettikçe süre 20'den 30 dakikaya çıkar.
    const beginner = P.freq === "0-1" || (!P.freq && (P.activeDays28 || 0) < 4);
    const ACT = { run: "koşu", bike: "bisiklet", swim: "yüzme", strength: "ağırlık antrenmanı", yoga: "yoga / pilates", row: "kürek" };
    const pref = (P.activities || []).map((a) => ACT[a]).find(Boolean);
    const easy = r != null && r < 70;
    const rot = !beginner && !easy ? D.wk?.bestRot : null;
    const noun = beginner ? (easy ? "kolay yürüyüş" : "tempolu yürüyüş") : easy ? "hafif antrenman" : pref || "orta yoğunlukta antrenman";
    const base = beginner ? (easy ? 15 : (P.activeDays14 || 0) >= 6 ? 30 : 20) : easy ? 20 : 30;
    const usual = !beginner && !easy && P.typicalMin ? Math.max(15, Math.min(60, round5(P.typicalMin))) : base;
    let goal = usual;
    let why = rot
      ? `Bu bölge en az iki gündür dinleniyor${r != null ? `, hazırlık puanın ${r}/100` : ""}.`
      : easy
        ? `Hazırlık puanın ${r}/100; yüksek tempo yerine kolay tempo.`
        : beginner
          ? base === 30 ? "Son iki haftada düzenli hareket ettin; süreyi biraz uzattık." : "Kısa ve kolay başla; düzenli yaptıkça süre artar."
          : r != null ? `Hazırlık puanın ${r}/100; orta yoğunluğa hazırsın.` : `Haftalık ${window.getUserGoals?.().activeMin || 150} dk aktif hedefine katkı.`;
    // v282 — Akıllı hedefler açıksa dakika haftalık hedefin kalanından gelir: (hedef − pazartesiden düne yapılan) ÷ bugün dahil
    // kalan gün; 15–60 dk, hafif günde en çok 20, alışılmış sürenin en çok 10 dk üstü, toparlanma gününde temelden yukarı çıkmaz.
    const G = window.getUserGoals?.() || {};
    if (G.smart && D.daysLeft) {
      const left = Math.round(G.activeMin - (D.weekMinBefore || 0));
      if (left <= 0) {
        why += " Haftalık hedef tamam.";
      } else {
        goal = Math.max(15, Math.min(60, round5(left / D.daysLeft)));
        if (base === 20) goal = Math.min(goal, 20);
        if (beginner || P.typicalMin) goal = Math.min(goal, usual + 10);
        if (G.recovery) goal = Math.min(goal, base);
        why = `Düne kadar ${Math.round(D.weekMinBefore || 0)} / ${G.activeMin} dk · ${D.daysLeft} gün${r != null ? ` · hazırlık ${r}` : ""}`; // v283
      }
    }
    return { goal, title: rot ? `${rot.title} · ${goal} dk` : `${goal} dk ${noun}`, why, walk: beginner };
  }

  // v533 — Sabah raporundaki YZ hedefi, kuralların sınırı içinde: dinlenme gününü değiştiremez, süreyi uzatamaz; kolay günde ve
  // yeni başlayanda yalnız hafif türler. Sınır dışı ya da eksik öneride kurallı hedef kalır.
  function withAi(D, rule) {
    const p = D.aiPlan;
    if (!p || !rule.goal || typeof p.why !== "string" || !p.why) return rule;
    if (p.kind === "rest") return { goal: 0, title: "Dinlen", why: p.why, walk: false };
    const NAMES = { easy: "hafif antrenman", walk: "tempolu yürüyüş", run: "koşu", bike: "bisiklet", swim: "yüzme", strength: "ağırlık antrenmanı", yoga: "yoga / pilates", row: "kürek" };
    const light = rule.walk ? ["walk", "yoga"] : D.readiness != null && D.readiness < 70 ? ["easy", "walk", "yoga"] : null;
    if (!Object.hasOwn(NAMES, p.kind) || (light && !light.includes(p.kind)) || !(p.minutes >= 10)) return rule;
    const goal = Math.min(rule.goal, round5(p.minutes));
    const rot = p.kind === "strength" ? D.wk?.bestRot : null;
    const noun = p.kind === "walk" && light ? "kolay yürüyüş" : NAMES[p.kind];
    return { goal, title: rot ? `${rot.title} · ${goal} dk` : `${goal} dk ${noun}`, why: p.why, walk: p.kind === "walk" };
  }

  // Sabah sabitlenen hedef: gece verisi kesinleşince (sabah raporu hazır ya da saat 10), veri gelmediyse 12'de, antrenman
  // başladıysa hemen. Sonra yalnız daha hafif bir hedefle değişir; gün içinde büyümez.
  // v574 — Rapor eksik gece verisiyle yazılıp yenilendiyse ve bugün antrenman yoksa hedef bir kez baştan belirlenir.
  // v579 — Uyku geç gelip hedef rapordan önce sabitlendiyse (early) aynı şey ilk rapor gelince yapılır. Raporu henüz almamış
  // cihaz, öteki cihazda rapordan sonra belirlenen hedefi eksik verisiyle hafifletmez.
  function dayGoal(D, hour) {
    const old = getLock(D);
    const lock = !D.activityToday && ((D.refreshed && !old?.redo) || (D.reported && old?.early)) ? null : old;
    const rule = suggestGoal(D);
    if (lock && (lock.goal <= rule.goal || (!D.reported && !lock.early))) return lock;
    const fresh = lock ? rule : withAi(D, rule); // sabitlendikten sonra yalnız kurallar hafifletir
    const settled = (D.readiness != null && (D.briefed || hour >= 10)) || hour >= 12 || D.activityMinToday > 0;
    return old || settled ? setLock(D, { ...fresh, redo: lock ? lock.redo : D.refreshed, early: lock ? lock.early : !D.reported }) : fresh;
  }

  function trainStep(D) {
    const now = nowMin();
    const hour = Math.floor(now / 60);
    const min = D.activityMinToday || 0;
    const manualMin = D.manualMinToday || 0;
    const rest = restReason(D);
    const plan = dayGoal(D, hour);
    const goal = rest ? 0 : plan.goal;
    const small = goal ? Math.min(20, Math.max(10, round5(goal / 2))) : 0; // küçük seçenek de tamam sayılır
    const done = goal ? min >= small : Boolean(D.activityToday);
    let { title, why } = rest ? { title: "Dinlen", why: rest.why } : plan;
    let alt = "";
    let target = goal;
    let partial = false;
    // v576 — Gece (22:00'den sabah raporuna, en geç 06:00'ya kadar) antrenman önerilmez. Hedefin kendisi, sayım ve günün kaydı değişmez.
    const night = hour >= 22 || (hour < 6 && !D.briefed);
    if (goal && !done && night) {
      partial = min > 0;
      title = partial ? `${min} dk hareket ettin` : "Dinlen";
      why = partial ? `Kısmen tamamlandı${min > manualMin ? " · haftalık hedefe katkı" : ""}` : "Yeni hedefin sabah hazır olur";
    } else if (goal && !done && hour >= 18) {
      // v277 — akşam yalnız küçük seçeneğin kalanı istenir
      target = small;
      title = min > 0 ? `Kalan ${small - min} dk: akşam yürüyüşü` : `Akşam ${small} dk yürüyüş`;
      why = "Kolay tempoda kısa bir yürüyüş yeterli.";
    } else if (goal && !done) {
      // v279 — en uygun yürüyüş saati yalnız bugünse ve henüz geçmediyse yazılır
      const bw = D.bestWalk && D.bestWalk.day === D.today && toMin(D.bestWalk.hour) >= now ? D.bestWalk : null;
      if (small < goal) alt = `Vaktin yoksa ${small} dk${plan.walk ? "" : " yürüyüş"} yeter`;
      if (bw) alt = [alt, `${alt ? "en" : "En"} uygun saat ${bw.hour}`].filter(Boolean).join(" · ");
    }
    // Dinlen bir görev değil bilgidir: kapalı kartta bekleyen iş varsa arkada kalır. Dinlenme günü sayıma girmez, gece yapılmamış hedef girer.
    const info = !done && (!goal || (night && !partial));
    return {
      id: "train", title, why, alt,
      fact: goal && why === D.aiPlan?.why ? alt || "Bugünün planı" : why, // v587 — ölçümlerin yanında yapay zekânın uyku ve nabız yorumu yinelenmez
      done, partial, auto: true, goal, min, info, night,
      src: manualMin > 0 && manualMin >= min ? "ELLE" : (document.getElementById("mobile-watch-pill")?.textContent || "").trim(),
      prog: goal && min > 0 ? { min, goal: target } : null,
      easy: !goal || (D.readiness != null && D.readiness < 70), // v570 — hafif gün: öteki öneriler de yüklenme önermez
      open: rest ? rest.open : !goal ? "readiness" : "train",
      add: !done && !rest,
      rank: info || night ? 4 : 1,
    };
  }

  function buildSteps() {
    const D = window.getTodayStepsData?.() || {};
    if (!D.today) return { D, steps: [] };
    return { D, steps: [trainStep(D), ...[medStep(), bpStep(D), scaleStep(D)].filter(Boolean).map((s) => ({ ...s, track: true }))] };
  }

  // Uyku satırı: sabah dün gece, akşam yatış saati. Tik yok, sayıma girmez.
  function sleepLine(D) {
    const S = D.sleep;
    if (!S) return "";
    const hour = Math.floor(nowMin() / 60);
    if (hour < 12 && S.lastH) {
      const gap = S.targetH - S.lastH;
      return `Dün gece ${S.fmt(S.lastH)} uyudun · ${gap > 1 / 120 ? `hedefine ${S.fmt(gap)} kaldı` : "hedefin tamam"}`;
    }
    if (hour >= 18 && S.bedtime) return `Bu gece en geç yatış ${S.bedtime}${S.debtH >= 0.5 ? ` · uyku borcun ${S.fmt(S.debtH)}` : ""}`;
    return "";
  }

  // Plan bitince: haftaya katkı (seri ya da kaçan gün gösterilmez)
  function doneNote(D) {
    const goal = window.getUserGoals?.().activeMin || 150;
    const pct = Math.round(((D.weekMin || 0) / goal) * 100);
    // v588 — hafif yürüyüş nabzı yükseltmeyebilir: planını bitirene "%0" yazılmaz
    return [pct >= 100 ? "Haftalık hedefin tamam" : pct ? `Haftalık hedef %${pct}` : "", D.weekDays >= 2 ? `${D.weekDays}. gün` : ""].filter(Boolean).join(" · ");
  }

  // ---- Takipler (v528) ----
  const toMin = (hhmm) => Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5));
  const nowMin = () => {
    const d = new Date(Date.now() + 3 * 3600000);
    return d.getUTCHours() * 60 + d.getUTCMinutes();
  };
  const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
  const agoText = (n) => (n === 1 ? "dün" : `${n} gün önce`);
  // Son `win` günde kayıt olan farklı gün sayısı (düzenli takip ölçütü; bugün hariç)
  const recentDays = (days, today, win) => new Set(days.filter((d) => d < today && dayDiff(today, d) <= win)).size;

  // İlaç: saati gelen (30 dk kala) dozlar öne, kalanlar "Sonra". Saati 1 saatten çok geçen doz yalnız "işaretlenmedi"
  // diye yazılır; geç almaya yönlendirilmez.
  function medStep() {
    const slots = window.GarminMeds?.todaySlots?.() || [];
    if (!slots.length) return null;
    const pending = slots.filter((x) => !x.taken);
    const base = { id: "med", src: "İLAÇ", open: "meds" };
    if (!pending.length) {
      return { ...base, title: "Bugünkü ilaçların tamam", why: `${slots.length} doz işaretlendi.`, short: `${slots.length} doz`, done: true, auto: true };
    }
    const now = nowMin();
    const doses = pending.map((x) => {
      const m = toMin(x.slot);
      return { id: x.med?.id, slot: x.slot, name: x.med?.name || "İlaç", dose: x.med?.dose, later: m > now + 30, late: m < now - 60 };
    });
    const due = doses.filter((d) => !d.later);
    const later = doses.filter((d) => d.later);
    const rank = due.length ? 0 : 2;
    if (doses.length === 1) {
      const d = doses[0];
      return {
        ...base,
        title: d.late || d.later ? d.name : `${d.name} al`,
        why: d.late ? `${d.slot} dozu işaretlenmedi` : [d.later ? `Saat ${d.slot}` : d.slot, d.dose].filter(Boolean).join(" · "),
        done: false,
        rank,
        med: { id: d.id, slot: d.slot },
      };
    }
    const late = due.filter((d) => d.late).length;
    return {
      ...base,
      title: due.length === 1 ? (due[0].late ? due[0].name : `${due[0].name} al`) : due.length ? "İlaç dozların" : `Sıradaki doz ${later[0].slot}`,
      why: [
        due.length === 1 ? (late ? `${due[0].slot} dozu işaretlenmedi` : due[0].slot) : "",
        due.length > 1 && due.length > late ? `${due.length - late} doz şimdi` : "",
        due.length > 1 && late ? `${late}${due.length > late ? "" : " doz"} işaretlenmedi` : "",
        later.length ? `${later.length}${due.length > 1 ? "" : " doz"} sonra` : "",
      ].filter(Boolean).join(" · "),
      done: false,
      auto: true,
      rank,
      doses: [...due, ...later],
    };
  }

  // Tansiyon: 7 günlük doktor planı (dilim başına 2 ölçüm) → hatırlatma günleri (dilim başına 1) → hatırlatma yoksa
  // son 30 günde en az 2 gün ölçen kişiye son ölçümden 4 gün sonra (haftada 1–2).
  function bpStep(D) {
    if (state.bpLoadError) return null;
    const Doc = window.VitalArcBpDoctor;
    const logs = window.VitalArcCardio?.getBpLogs?.() || [];
    const rows = logs.map((r) => ({ r, ms: Date.parse(String(r.measured_at || "")) })).filter((x) => Number.isFinite(x.ms));
    const care = window.VitalArcReminders?.care?.() || {};
    const plan = care.plan;
    const planDay = plan ? dayDiff(D.today, plan.start) + 1 : 0;
    const inPlan = planDay >= 1 && planDay <= 7;
    const rem = care.bp;
    const remToday = Boolean(rem?.on) && (rem.interval && rem.anchor
      ? dayDiff(D.today, rem.anchor) % rem.interval === 0
      : rem.days !== "3pw" || [1, 3, 5].includes(new Date(D.today).getUTCDay()));
    const today = rows.filter((x) => istDayOf(x.ms) === D.today);
    const base = { id: "bp", auto: true, open: "bp", src: "" };
    const finish = (last, note) => ({
      ...base,
      title: "Tansiyon bugün ölçüldü",
      why: [`${last.r.systolic}/${last.r.diastolic} mmHg`, note].filter(Boolean).join(" · "),
      src: window.VitalArcCardio?.bpDevice?.(last.r)?.short || "",
      done: true,
    });
    if (inPlan || remToday) {
      const need = inPlan ? 2 : 1;
      const count = (slot) => rows.filter((x) => {
        const s = Doc.slotOf(x.ms);
        return s.day === D.today && s.slot === slot;
      }).length;
      const m = count("M");
      const e = count("E");
      const now = nowMin();
      const head = inPlan ? `Doktor planı ${planDay}/7` : "";
      if (e >= need) return finish(today[0], head);
      const morning = now < 12 * 60 && m < need;
      const n = morning ? m : e;
      const at = morning ? (inPlan ? plan.m : rem.m) : inPlan ? plan.e : rem.e;
      return {
        ...base,
        title: morning ? "Sabah tansiyonunu ölç" : "Akşam tansiyonunu ölç",
        why: [head, need > 1 ? `${n}/${need} ölçüm` : "", `saat ${at}`].filter(Boolean).join(" · "),
        done: false,
        rank: now >= toMin(at) - 30 ? 0 : 2,
      };
    }
    if (!recentDays(rows.map((x) => istDayOf(x.ms)), D.today, 30)) return null;
    if (today.length) return finish(today[0]);
    if (rem?.on || recentDays(rows.map((x) => istDayOf(x.ms)), D.today, 30) < 2) return null; // hatırlatma günü değil / düzenli değil
    const ago = dayDiff(D.today, istDayOf(Math.max(...rows.map((x) => x.ms))));
    if (ago < 4) return null;
    return { ...base, title: "Tansiyonunu ölç", why: `Son ölçüm ${agoText(ago)} · 5 dk dinlendikten sonra`, done: false, rank: 1 };
  }

  // Kilo: tartı hatırlatması açıksa onun takvimi; kapalıysa son 30 günde en az 3 gün tartılan kişiye haftada bir.
  function scaleStep(D) {
    const S = window.GarminBodyScale;
    const set = S?.reminderSettings?.();
    if (!set) return null; // kayıtlar henüz yüklenmedi
    const rows = (S.getRecords() || []).filter((r) => r.weight_kg != null && Number.isFinite(Date.parse(r.measured_at)));
    const days = rows.map((r) => istDayOf(Date.parse(r.measured_at)));
    const last = days[0] || null;
    const on = set.weigh_in_reminder_enabled === true;
    if (!on && recentDays(days, D.today, 30) < 3) return null;
    const kg = (v) => `${Number(v).toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg`;
    const base = { id: "scale", auto: true, open: "scale", src: "" };
    if (last === D.today) {
      const prev = rows.find((r, i) => days[i] < D.today);
      const diff = prev ? Number(rows[0].weight_kg) - Number(prev.weight_kg) : null;
      const sign = diff == null || Math.abs(diff) < 0.05 ? "" : diff > 0 ? "+" : "−";
      return { ...base, title: "Bugün tartıldın", why: [kg(rows[0].weight_kg), diff == null ? "" : sign ? `öncekine göre ${sign}${kg(Math.abs(diff))}` : "öncekiyle aynı"].filter(Boolean).join(" · "), done: true };
    }
    const c = window.VitalArcReminders?.care?.().scale || { scale: "auto" };
    const interval = Math.max(1, Number(set.weigh_in_interval_days || 3));
    const due = on
      ? window.FreshReminders.weighDay(D.today, { ...c, start: c.start || D.today }, last, interval)
      : dayDiff(D.today, last) >= 7;
    if (!due) return null;
    const at = String(set.weigh_in_reminder_time || "08:00").slice(0, 5);
    return {
      ...base,
      title: "Tartıl",
      why: last ? `Son: ${kg(rows[0].weight_kg)} · ${agoText(dayDiff(D.today, last))}` : `Saat ${at}`,
      done: false,
      rank: on && nowMin() < toMin(at) - 30 ? 2 : on ? 0 : 1,
    };
  }

  function render() {
    const card = document.getElementById("home-today-steps");
    if (!card) return;
    const { D, steps } = buildSteps();
    current = steps;
    saveOutcome(D, steps);
    if (!steps.length) {
      card.classList.add("hidden");
      return;
    }
    const total = steps.filter((s) => !s.info || s.goal).length;
    const doneN = steps.reduce((t, s) => t + (s.done ? 1 : s.partial ? 0.5 : 0), 0); // v277 — kısmen = yarım
    card.classList.remove("hidden");
    card.classList.remove("is-compact");
    // Kapalı kartta yalnız bu adım görünür: 0 saati gelen takip · 1 öneri · 2 günün ilerisindeki takip · 3 akşam işi
    const focus = steps.map((s, i) => i).filter((i) => !steps[i].done).sort((a, b) => (steps[a].rank ?? 1) - (steps[b].rank ?? 1) || a - b)[0];
    const renderStep = (s, i) => s.info ? `<div class="ts-step${s.done ? " is-done" : ""}${i === focus ? " is-focus" : ""}">
            <button type="button" class="ts-body ts-rest" data-ts-open="${i}">
              <strong>Dinlen</strong><span class="plan-dose">${s.open === "readiness" ? "Hazırlık puanını incele" : esc(s.why)} ›</span>
            </button>
            ${s.add ? '<button type="button" class="ts-add" data-ts-add>Saatsiz antrenman ekle</button>' : ""}
          </div>` : `<div class="ts-step${s.done ? " is-done" : s.partial ? " is-partial" : ""}${i === focus ? " is-focus" : ""}${s.doses || s.add ? " ts-step--group" : ""}">
            <button type="button" class="ts-check" data-ts-check="${i}" aria-pressed="${s.done}" aria-label="${esc(s.title)}: ${s.done ? "tamamlandı" : s.partial ? "kısmen tamamlandı" : "tamamlandı olarak işaretle"}"${s.auto && !s.med ? " disabled" : ""}>${TICK}</button>
            <button type="button" class="ts-body" data-ts-open="${i}">
              <strong>${esc(s.title)}</strong>
              <span${s.med || s.doses ? ' class="plan-dose"' : ""}>${esc(s.why)}</span>
              ${s.alt ? `<span class="ts-alt">${esc(s.alt)}</span>` : ""}
              ${
                s.prog
                  ? `<span class="ts-prog"><span class="ts-prog-track"><span class="ts-prog-fill" style="width:${Math.min(100, Math.round((s.prog.min / s.prog.goal) * 100))}%"></span></span><span class="ts-prog-label mono">${s.done ? `${s.prog.min} dk tamam` : `${s.prog.min}/${s.prog.goal} dk`}</span></span>`
                  : ""
              }
            </button>
            ${s.src ? `<span class="hh-badge mono">${esc(s.src)}</span>` : ""}
            ${s.add ? `<button type="button" class="ts-add" data-ts-add>Saatsiz antrenman ekle</button>` : ""}
            ${
              s.doses
                ? `<div class="ts-doses">${s.doses
                    .slice(0, 4)
                    .map(
                      (d, j) => `<div class="ts-dose${d.later ? " is-later" : ""}">
                  <button type="button" class="ts-check" data-ts-dose="${i}:${j}" aria-pressed="false" aria-label="${esc(d.name)} ${esc(d.slot)}: alındı olarak işaretle">${TICK}</button>
                  <span class="ts-dose-name">${esc(d.name)}</span>
                  <span class="ts-dose-meta mono">${esc([d.dose, d.slot].filter(Boolean).join(" · "))}</span>
                </div>`
                    )
                    .join("")}${s.doses.length > 4 ? `<button type="button" class="ts-dose-more" data-ts-open="${i}">+${s.doses.length - 4} doz daha · tümünü gör</button>` : ""}</div>`
                : ""
            }
          </div>`;
    const full = card.classList.contains("plan-open");
    const pendingIdx = steps.map((s, i) => (!s.done ? i : -1)).filter((i) => i >= 0);
    const doneIdx = steps.map((s, i) => (s.done ? i : -1)).filter((i) => i >= 0);
    if (!doneIdx.length) doneDrawerOpen = false;
    const allDone = doneIdx.length === steps.length;
    const sleep = sleepLine(D);
    const sleepRow = sleep ? `<p class="plan-sleep">${esc(sleep)}</p>` : "";
    const pct = Math.min(100, Math.round((doneN / Math.max(1, total)) * 100));
    const doneNames = doneIdx.map((i) => steps[i].short || SHORT_DONE[steps[i].id] || steps[i].title).join(" · ");
    const finding = document.getElementById("home-finding-card");
    const available = !finding.classList.contains("hidden") && !finding.classList.contains("hl-off");
    if (!available) card.classList.remove("finding-open");
    const doneDrawerList = `<div class="ufuk-ts-done-list"${doneDrawerOpen ? "" : " hidden"}>${doneIdx.map((i) => renderStep(steps[i], i)).join("")}</div>`;
    if (allDone) {
      card.innerHTML = `<div class="ufuk-ts-celebrate">
          <span class="ufuk-ts-done-tick" aria-hidden="true">${TICK}</span>
          <span class="ufuk-ts-celebrate-body"><strong>Planın tamam</strong><small>${esc(doneNote(D))}</small></span>
          <button type="button" class="ufuk-ts-done-act" data-plan="done" aria-expanded="${doneDrawerOpen}">${doneDrawerOpen ? "Gizle ⌃" : "Gör ⌄"}</button>
        </div>
        ${doneDrawerOpen ? `<div class="ufuk-ts-done is-open is-all">${doneDrawerList}</div>${sleepRow}` : ""}
        <div class="plan-tools">
          ${available ? `<button type="button" data-plan="finding" aria-controls="home-finding-card" aria-expanded="${card.classList.contains("finding-open")}">Bulgu</button>` : ""}
          ${window.VitalArcPlan.can("daily_ai") ? '<button type="button" data-plan="ai">YZ özeti</button>' : ""}
        </div>`;
      return;
    }
    const doneBlock = doneIdx.length
      ? `<div class="ufuk-ts-done${doneDrawerOpen ? " is-open" : ""}">
          <button type="button" class="ufuk-ts-done-toggle" data-plan="done" aria-expanded="${doneDrawerOpen}">
            <span class="ufuk-ts-done-tick" aria-hidden="true">${TICK}</span>
            <span class="ufuk-ts-done-sum"><strong>${doneIdx.length} tamamlandı</strong>${doneNames ? ` <small>· ${esc(doneNames)}</small>` : ""}</span>
            <span class="ufuk-ts-done-act">${doneDrawerOpen ? "Gizle ⌃" : "Gör ⌄"}</span>
          </button>
          ${doneDrawerList}
        </div>`
      : "";
    card.innerHTML = `<div class="ts-head ufuk-ts-head">
        <strong class="ufuk-ts-title">Bugünün planı</strong>
        ${total ? `<span class="ufuk-ts-pill">${String(doneN).replace(".", ",")} / ${total} tamam</span>` : ""}
      </div>
      <div class="ufuk-ts-prog" aria-hidden="true"><i style="width:${pct}%"></i></div>
      ${[["Bugünün hedefi", false], ["Takiplerin", true]].map(([label, track]) => {
        const idx = pendingIdx.filter((i) => Boolean(steps[i].track) === track);
        return idx.length ? `<div class="plan-sec">${label}</div>${idx.map((i) => renderStep(steps[i], i)).join("")}` : "";
      }).join("")}
      ${doneBlock}
      ${sleepRow}
      <div class="plan-tools">
        <button type="button" data-plan="list" aria-expanded="${full}">${full ? "Küçült" : total ? `Planım · ${String(doneN).replace(".", ",")}/${total}` : "Planım"}</button>
        ${available ? `<button type="button" data-plan="finding" aria-controls="home-finding-card" aria-expanded="${card.classList.contains("finding-open")}">Bulgu</button>` : ""}
        ${window.VitalArcPlan.can("daily_ai") ? '<button type="button" data-plan="ai">YZ özeti</button>' : ""}
      </div>`;
  }

  // v285 — günün sonucu Supabase'e (daily_step_outcomes); yalnız değiştiğinde yazılır, günün son yazımı o günün sonucudur.
  let savedKey = "";
  let saveChain = Promise.resolve();
  function saveOutcome(D, steps) {
    const t = steps.find((s) => s.id === "train");
    if (!D.userId || !D.today || !t || !window.saveDailyStepOutcome) return;
    if (pulledKey !== dayId(D)) {
      pull(D);
      return;
    }
    const row = {
      log_date: D.today,
      train_goal_min: t.goal || null,
      train_min: Math.min(1440, t.min || 0),
      train_status: !t.goal ? "rest" : t.done ? "done" : t.min > 0 ? "partial" : "none",
      readiness: D.readiness != null ? Math.round(D.readiness) : null,
      steps: steps.map((s) => ({ id: s.id, done: Boolean(s.done), ...(s === t && getLock(D) ? { plan: getLock(D) } : {}) })),
    };
    const key = JSON.stringify(row);
    const lsKey = `va_ts_out:${D.userId}`;
    try {
      if (key === savedKey || key === localStorage.getItem(lsKey)) return;
    } catch (_) {}
    savedKey = key;
    // Yazımlar sırayla gider; sıra gelene kadar daha yeni bir sonuç oluştuysa eskisi atlanır (eski içerik yenisinin üstüne yazılmaz).
    saveChain = saveChain.then(async () => {
      if (key !== savedKey) return;
      const ok = await Promise.resolve(window.saveDailyStepOutcome(row)).catch(() => false);
      if (!ok) {
        if (key === savedKey) savedKey = "";
        return;
      }
      try {
        localStorage.setItem(lsKey, key);
      } catch (_) {}
    });
  }

  async function onCheck(i) {
    const s = current[i];
    if (!s?.med) return;
    if (s.med.id && s.med.slot) await window.GarminMeds?.markToday?.(s.med.id, s.med.slot);
    render();
  }

  function onOpen(i) {
    const s = current[i];
    if (!s) return;
    if (s.open === "alert") return setTimeout(window.acknowledgeRedFlags); // uyarı çekmecesi; "dışarı dokunulunca kapan" kuralı aynı dokunuşta kapatmasın
    if (s.open === "steps") return window.focusHomeMetric?.("today_live");
    if (s.open === "radar") {
      window.toggleImmunityAccordion?.(true);
      return document.getElementById("immunity-radar-card")?.scrollIntoView({ block: "center" });
    }
    if (s.open === "readiness") return document.getElementById("fresh-week").click();
    if (s.open === "train") {
      window.switchWorkoutSubTab?.("overview");
      document.querySelector('.nav-btn[data-tab="workouts"]')?.click();
    } else if (s.open === "meds") {
      window.openHealthSection?.("meds");
    } else if (s.open === "bp") {
      if (s.done) window.openHealthSection?.("bp");
      else {
        window.openQuickAddSheet?.();
        window.quickAdd?.("bp");
      }
    } else if (s.open === "scale") {
      if (s.done) window.openHealthSection?.("body");
      else window.openManualScaleModal?.();
    } else {
      onCheck(i);
    }
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t?.closest?.("#home-today-steps")) return;
    const tool = t.closest("[data-plan]");
    if (tool) {
      const card = tool.closest("#home-today-steps");
      if (tool.dataset.plan === "ai") {
        if (!window.VitalArcPlan.can("daily_ai")) return;
        window.openDailyReportView();
        document.getElementById("rep-details").open = true;
        const toggle = document.getElementById("ai-acc-toggle");
        if (toggle.getAttribute("aria-expanded") !== "true") toggle.click();
        toggle.scrollIntoView({ block: "center" });
      } else if (tool.dataset.plan === "done") {
        doneDrawerOpen = !doneDrawerOpen;
        render();
        if (ev.detail === 0) card.querySelector("[data-plan=done]")?.focus({ preventScroll: true });
      } else if (tool.dataset.plan === "list") {
        const opened = card.classList.toggle("plan-open");
        if (!opened) doneDrawerOpen = false;
        render();
        if (ev.detail === 0) card.querySelector("[data-plan=list]")?.focus({ preventScroll: true });
      } else {
        const open = card.classList.toggle("finding-open");
        tool.setAttribute("aria-expanded", String(open));
        if (open) document.getElementById("home-finding-card").scrollIntoView({ block: "center" });
      }
      return;
    }
    const d = t.closest("[data-ts-dose]");
    if (d) {
      const [i, j] = d.getAttribute("data-ts-dose").split(":").map(Number);
      const dose = current[i]?.doses?.[j];
      if (dose?.id && dose.slot) {
        d.disabled = true;
        Promise.resolve(window.GarminMeds?.markToday?.(dose.id, dose.slot)).finally(render);
      }
      return;
    }
    if (t.closest("[data-ts-add]")) {
      window.openWorkoutModal?.(); // v277 — saati takmadan yapılan antrenman (kaynak: manual → "ELLE" rozeti)
      return;
    }
    const c = t.closest("[data-ts-check]");
    if (c) {
      onCheck(Number(c.getAttribute("data-ts-check")));
      return;
    }
    const o = t.closest("[data-ts-open]");
    if (o) onOpen(Number(o.getAttribute("data-ts-open")));
  });

  window.VitalArcTodaySteps = {
    render,
    // v564 — günün hedefi, Antrenman › Özet'teki "Bugün" satırı için ({ title, why, goal, min, done, easy, night })
    goal: () => {
      const D = window.getTodayStepsData?.() || {};
      return D.today ? trainStep(D) : null;
    },
  };
})();
