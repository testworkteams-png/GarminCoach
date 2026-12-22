/* v226 — Ana Ekran "Bugünün planı". v528'den beri iki bölüm:
 *  - Bugünün önerisi (en fazla 2): antrenman (hazırlık puanı / kas toparlanması), ardından uyku ya da yürüyüş.
 *  - Takiplerin: yalnız bugün zamanı gelenler — ilaç dozları, tansiyon (doktor planı / hatırlatma günleri / düzenli ölçüm),
 *    kilo (tartı takvimi / düzenli tartı). Takvim cihazlar arası ortaktır: VitalArcReminders.care().
 * Kapalı kart tek adım gösterir (`is-focus`): önce saati gelen takip, sonra öneri, sonra günün ilerisindeki takip.
 * Ölçülebilen adımlar kendiliğinden tamamlanır; uyku ve yürüyüş dokunarak işaretlenir, localStorage'da tutulur ve
 * v291'den beri daily_step_outcomes üzerinden cihazlar arası eşitlenir.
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
  const isUfuk = () => document.documentElement.hasAttribute("data-ufuk");
  const SHORT_DONE = { train: "Antrenman", med: "İlaçlar", bp: "Tansiyon", sleep: "Uyku", walk: "Yürüyüş", scale: "Kilo" };

  const storeKey = (D) => `va_ts:${D.userId || "anon"}:${D.today}`;
  // v291 — Elle işaretlenen adımlar (uyku, yürüyüş) cihazlar arası eşitlenir: yerelde { id: { on, at } } tutulur,
  // açılışta ve uygulamaya dönüşte günün `daily_step_outcomes` satırı okunur; yerel değişiklik satırdan yeniyse yerel,
  // değilse satırdaki değer geçerlidir. Satır okunmadan sonuç yazılmaz (eski cihaz yenisinin işaretini silmesin diye).
  const MANUAL_IDS = new Set(["sleep", "walk"]);
  function manualMap(D) {
    try {
      const v = JSON.parse(localStorage.getItem(storeKey(D)) || "{}");
      // v290 öncesi biçim (zamansız dizi): o cihazın işareti en yeni sayılır, ilk okumada yeni biçimle kaydedilir.
      if (Array.isArray(v)) return Object.fromEntries(v.map((id) => [id, { on: true, at: Date.now() }]));
      return v && typeof v === "object" ? v : {};
    } catch (_) {
      return {};
    }
  }
  function saveMap(D, m) {
    try {
      localStorage.setItem(storeKey(D), JSON.stringify(m));
    } catch (_) {}
  }
  function manualDone(D) {
    const m = manualMap(D);
    return new Set(Object.keys(m).filter((id) => m[id]?.on));
  }
  function setManual(D, id, on) {
    const m = manualMap(D);
    m[id] = { on: Boolean(on), at: Date.now() };
    saveMap(D, m);
  }

  let pulledKey = "";
  let pulling = null;
  function pull(D) {
    if (pulling || !D.userId || !D.today || typeof window.loadDailyStepOutcome !== "function") return;
    const key = storeKey(D);
    pulling = Promise.resolve(window.loadDailyStepOutcome(D.today))
      .then((row) => {
        if (!row) return; // okunamadı: bir sonraki çizimde yeniden denenir
        const srvAt = row.updated_at ? Date.parse(row.updated_at) : 0;
        const m = manualMap(D);
        for (const s of Array.isArray(row.steps) ? row.steps : []) {
          if (!MANUAL_IDS.has(s?.id)) continue;
          if (!m[s.id] || (m[s.id].at || 0) < srvAt) m[s.id] = { on: Boolean(s.done), at: srvAt };
        }
        saveMap(D, m);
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

  // v530 — Antrenman ve yürüyüş önerilmeyen gün: bağışıklık radarı "Dikkat" ve üstü (≥50) ya da adım hedefin 1,5 katı
  // (en az 10.000; küçük hedefi olan kişi normal bir günde dinlenmeye yönlendirilmesin).
  function restReason(D) {
    if (D.radar?.score >= 50) return { open: "radar", why: `Bağışıklık radarı: ${D.radar.level}` };
    const limit = Math.max(10000, (window.getUserGoals?.().stepsBase || 10000) * 1.5);
    if (D.steps >= limit) return { open: "steps", why: `Bugün ${D.steps.toLocaleString("tr-TR")} adım attın` };
    return null;
  }

  function buildSteps() {
    const D = window.getTodayStepsData?.() || {};
    if (!D.today) return { D, steps: [] };
    const V = window.getHealthHubVitals?.() || {};
    const manual = manualDone(D);
    const watch = (document.getElementById("mobile-watch-pill")?.textContent || "").trim();
    const steps = [];
    // v279 — en uygun yürüyüş saati yalnız bugünse ve henüz geçmediyse kullanılır
    const nowHour = new Date(Date.now() + 3 * 3600000).getUTCHours();
    const bw = D.bestWalk && D.bestWalk.day === D.today && toMin(D.bestWalk.hour) >= nowMin() ? D.bestWalk : null;
    let eveningWalk = false; // v277 — antrenman adımı akşam yürüyüşüne döndüyse ayrı yürüyüş adımı gösterilmez

    // 1) Antrenman
    {
      const r = D.readiness;
      let title;
      let why;
      let goalMin = 30; // v263 — ilerleme çubuğu hedefi (başlıktaki alt sınır); dinlen önerisinde yok
      // v378 — Profile göre: ankette haftada 0–1 gün diyen ya da (anket yoksa) son 28 günde 4 günden az hareket eden
      // kişiye yoğun antrenman yerine yürüyüş; son 14 günde 6+ gün hareket ettikçe süre 20'den 30 dakikaya çıkar.
      // Aktif kullanıcıda ankette seçilen ilk aktivite (yürüyüş dışı) başlığa yazılır.
      const P = D.profile || {};
      const beginner = P.freq === "0-1" || (!P.freq && (P.activeDays28 || 0) < 4);
      const ACT = { run: "koşu", bike: "bisiklet", swim: "yüzme", strength: "ağırlık antrenmanı", yoga: "yoga / pilates", row: "kürek" };
      const pref = (P.activities || []).map((a) => ACT[a]).find(Boolean);
      let noun = beginner ? "tempolu yürüyüş" : pref || "orta yoğunlukta antrenman";
      const rest = restReason(D);
      if (rest) {
        title = "Dinlen";
        goalMin = 0;
        why = rest.why;
      } else if (r != null && r < 55) {
        title = "Dinlen: hafif yürüyüş veya esneme";
        goalMin = 0;
        why = `Hazırlık puanın ${r}/100; vücut toparlanmaya öncelik veriyor.`;
      } else if (!beginner && D.wk?.bestRot && (r == null || r >= 70)) {
        title = `Antrenman: ${D.wk.bestRot.title}`;
        why = `Kasların %${D.wk.bestRot.score} toparlandı${r != null ? `, hazırlık ${r}/100` : ""}.`;
      } else if (r != null && r < 70) {
        goalMin = beginner ? 15 : 20;
        noun = beginner ? "kolay yürüyüş" : "hafif antrenman ya da tempolu yürüyüş";
        title = beginner ? `${goalMin} dk ${noun}` : "Hafif antrenman ya da tempolu yürüyüş";
        why = `Hazırlık puanın ${r}/100; yüksek tempo yerine kolay tempo.`;
      } else if (beginner) {
        goalMin = (P.activeDays14 || 0) >= 6 ? 30 : 20;
        title = `${goalMin} dk ${noun}`;
        why = goalMin === 30 ? "Son iki haftada düzenli hareket ettin; süreyi biraz uzattık." : "Kısa ve kolay başla; düzenli yaptıkça süre artar.";
      } else {
        title = `30–45 dk ${noun}`;
        why = r != null ? `Hazırlık puanın ${r}/100; orta yoğunluğa hazırsın.` : `Haftalık ${window.getUserGoals?.().activeMin || 150} dk aktif hedefine katkı.`;
      }
      // v282 — Akıllı hedefler açıksa bugünün dakikası haftalık hedefin kalanından gelir: (hedef − pazartesiden düne yapılan) ÷ bugün dahil
      // kalan gün; kaçan dakika ertesi güne katlanmaz, tamamlanan gün yarının hedefini büyütmez. 15–60 dk; hafif günde en çok 20,
      // toparlanma gününde temelden yukarı çıkmaz. Ölçü antrenman süresidir (adımın ilerlemesiyle aynı); değişim yalnız okla gösterilir.
      const baseMin = goalMin;
      const G = window.getUserGoals?.() || {};
      if (G.smart && goalMin && D.daysLeft) {
        const left = Math.round(G.activeMin - (D.weekMinBefore || 0));
        if (left <= 0) {
          why += " Haftalık hedef tamam.";
        } else {
          let t = Math.max(15, Math.min(60, Math.round(left / D.daysLeft / 5) * 5));
          if (baseMin === 20) t = Math.min(t, 20);
          if (beginner) t = Math.min(t, baseMin + 10);
          if (G.recovery) t = Math.min(t, baseMin);
          if (t !== baseMin) {
            const arrow = t > baseMin ? "↑ " : "↓ ";
            title = title.startsWith("Antrenman:") ? `${title} · ${arrow}${t} dk` : `${arrow}${t} dk ${noun}`;
          }
          goalMin = t;
          why = `Düne kadar ${Math.round(D.weekMinBefore || 0)} / ${G.activeMin} dk · ${D.daysLeft} gün${r != null ? ` · hazırlık ${r}` : ""}`; // v283
        }
      }
      const min = D.activityMinToday || 0;
      const manualMin = D.manualMinToday || 0;
      let done = goalMin ? min >= goalMin : Boolean(D.activityToday);
      // v282 — akşam kalan süre en çok temel hedef kadar istenir (büyük haftalık açık tek akşama yüklenmez)
      if (goalMin && !done && nowHour >= 18 && goalMin - min > baseMin) {
        goalMin = min + baseMin;
        done = min >= goalMin;
      }
      // v277 — İstanbul saatiyle akşam (18–22) kalan süre küçük bir yürüyüşe çevrilir; 22'den sonra yapılan kısım "kısmen" sayılır.
      let partial = false;
      if (goalMin && !done && nowHour >= 18 && nowHour < 22) {
        eveningWalk = true;
        const w = bw ? ` · ${bw.temp}° · AQI ${bw.aqi}` : "";
        title = min > 0 ? `Kalan ${goalMin - min} dk: akşam tempolu yürüyüş` : `Akşam ${goalMin} dk tempolu yürüyüş`;
        why = (min > 0 ? `${min} dk yapıldı; kalanı kolay tempoda tamamla.` : "Gün bitmeden kolay tempoda kısa bir yürüyüş yeterli.") + w;
      } else if (goalMin && !done && nowHour >= 22 && min > 0) {
        partial = true;
        why = `Kısmen tamamlandı${min > manualMin ? " · haftalık hedefe katkı" : ""}`;
      }
      if (bw && !done && !eveningWalk && /yürüyüş/i.test(title)) why = `${why.replace(/\.$/, "")} · en uygun saat ${bw.hour}`; // v528
      const prog = goalMin && min > 0 ? { min, goal: goalMin } : null;
      const src = manualMin > 0 && manualMin >= min ? "ELLE" : watch;
      // Dinlen bir görev değil bilgidir: sayıma girmez, kapalı kartta bekleyen iş varsa arkada kalır.
      const info = !goalMin && !done;
      steps.push({ id: "train", title, why, src, done, partial, auto: true, prog, open: rest ? rest.open : !goalMin ? "readiness" : "train", add: !done && !rest, goal: goalMin, min, info, rank: info ? 4 : 1 });
    }

    // 2) Uyku ya da yürüyüş (dinlenme günü, antrenman tamamsa ya da zaten yürüyüşse ayrı yürüyüş adımı yok)
    const goalOpen = () => !steps[0].done && !steps[0].info;
    if (V.sleepScore != null && V.sleepScore < 70) {
      const target = String(window.getUserGoals?.().sleepH || 7.5).replace(".", ",");
      steps.push({ id: "sleep", title: "Bu akşam erken yat", why: `Uyku skorun ${V.sleepScore}; ${target} saati hedefle.`, src: watch, done: manual.has("sleep"), rank: nowHour >= 18 ? 1 : 3 });
    } else if (manual.has("walk") || (bw && goalOpen() && !eveningWalk && !/yürüyüş/i.test(steps[0].title))) {
      steps.push({
        id: "walk",
        title: bw ? `Yürüyüş: en uygun saat ${bw.hour}` : "Yürüyüş",
        why: bw ? `${bw.temp}° · AQI ${bw.aqi}` : "",
        src: "HAVA",
        done: manual.has("walk"),
      });
    }
    steps.push(...[medStep(), bpStep(D), scaleStep(D)].filter(Boolean).map((s) => ({ ...s, track: true })));
    return { D, steps };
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
    const total = steps.filter((s) => !s.info).length;
    const doneN = steps.reduce((t, s) => t + (s.done ? 1 : s.partial ? 0.5 : 0), 0); // v277 — kısmen = yarım
    card.classList.remove("hidden");
    const ufuk = isUfuk();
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
    if (ufuk) {
      const full = card.classList.contains("plan-open");
      const pendingIdx = steps.map((s, i) => (!s.done ? i : -1)).filter((i) => i >= 0);
      const doneIdx = steps.map((s, i) => (s.done ? i : -1)).filter((i) => i >= 0);
      if (!doneIdx.length) doneDrawerOpen = false;
      const allDone = doneIdx.length === steps.length;
      const pct = Math.min(100, Math.round((doneN / Math.max(1, total)) * 100));
      const doneNames = doneIdx.map((i) => steps[i].short || SHORT_DONE[steps[i].id] || steps[i].title).join(" · ");
      const hasUndoable = doneIdx.some((i) => !steps[i].auto || steps[i].med);
      const finding = document.getElementById("home-finding-card");
      const available = !finding.classList.contains("hidden") && !finding.classList.contains("hl-off");
      if (!available) card.classList.remove("finding-open");
      const doneDrawerList = `<div class="ufuk-ts-done-list"${doneDrawerOpen ? "" : " hidden"}>${doneIdx.map((i) => renderStep(steps[i], i)).join("")}${hasUndoable ? '<small class="ufuk-ts-done-hint">Elle işaretlenen adımlara dokunarak geri alabilirsin.</small>' : ""}</div>`;
      if (allDone) {
        card.innerHTML = `<div class="ufuk-ts-celebrate">
            <span class="ufuk-ts-done-tick" aria-hidden="true">${TICK}</span>
            <span class="ufuk-ts-celebrate-body"><strong>Planın tamam</strong><small>${esc(doneNames)}</small></span>
            <button type="button" class="ufuk-ts-done-act" data-plan="done" aria-expanded="${doneDrawerOpen}">${doneDrawerOpen ? "Gizle ⌃" : "Gör ⌄"}</button>
          </div>
          ${doneDrawerOpen ? `<div class="ufuk-ts-done is-open is-all">${doneDrawerList}</div>` : ""}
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
        ${[["Bugünün önerisi", false], ["Takiplerin", true]].map(([label, track]) => {
          const idx = pendingIdx.filter((i) => Boolean(steps[i].track) === track);
          return idx.length ? `<div class="plan-sec">${label}</div>${idx.map((i) => renderStep(steps[i], i)).join("")}` : "";
        }).join("")}
        ${doneBlock}
        <div class="plan-tools">
          <button type="button" data-plan="list" aria-expanded="${full}">${full ? "Küçült" : total ? `Planım · ${String(doneN).replace(".", ",")}/${total}` : "Planım"}</button>
          ${available ? `<button type="button" data-plan="finding" aria-controls="home-finding-card" aria-expanded="${card.classList.contains("finding-open")}">Bulgu</button>` : ""}
          ${window.VitalArcPlan.can("daily_ai") ? '<button type="button" data-plan="ai">YZ özeti</button>' : ""}
        </div>`;
      if (!full && pendingIdx.length) {
        const index = focus;
        const label = { train: "Antrenman", meds: "İlaçlar", bp: "Ölçüm ekle", scale: "Kilo ekle" }[steps[index]?.open];
        if (label) {
          card.querySelector(".ts-step.is-focus")?.insertAdjacentHTML("beforeend",
            `<button type="button" class="ufuk-action" data-ts-open="${index}">${label} ›</button>`);
        }
      }
      return;
    }
    card.innerHTML = `<div class="ts-head">
        <span class="hh-attn-label mono">BUGÜN İÇİN ${steps.length} ADIM</span>
        <span class="ts-head-end">
          <span class="ts-count mono">${String(doneN).replace(".", ",")}/${steps.length}</span>
        </span>
      </div>
      ${steps.map(renderStep).join("")}`;
    const full = card.classList.contains("plan-open");
    const allDone = doneN === steps.length;
    const finding = document.getElementById("home-finding-card");
    const available = !finding.classList.contains("hidden") && !finding.classList.contains("hl-off");
    if (!available) card.classList.remove("finding-open");
    card.insertAdjacentHTML("beforeend", `
      ${allDone ? '<b class="plan-complete">Bugünün planı tamamlandı</b>' : ""}
      <div class="plan-tools">
        <button type="button" data-plan="list" aria-expanded="${full}">${full ? "Küçült" : "Planım"} · ${String(doneN).replace(".", ",")}/${steps.length}</button>
        ${available ? `<button type="button" data-plan="finding" aria-controls="home-finding-card" aria-expanded="${card.classList.contains("finding-open")}">Bulgu</button>` : ""}
        ${window.VitalArcPlan.can("daily_ai") ? '<button type="button" data-plan="ai">YZ özeti</button>' : ""}
      </div>`);
  }

  // v285 — günün sonucu Supabase'e (daily_step_outcomes); yalnız değiştiğinde yazılır, günün son yazımı o günün sonucudur.
  let savedKey = "";
  let saveChain = Promise.resolve();
  function saveOutcome(D, steps) {
    const t = steps.find((s) => s.id === "train");
    if (!D.userId || !D.today || !t || !window.saveDailyStepOutcome) return;
    if (pulledKey !== storeKey(D)) {
      pull(D);
      return;
    }
    const row = {
      log_date: D.today,
      train_goal_min: t.goal || null,
      train_min: Math.min(1440, t.min || 0),
      train_status: !t.goal ? "rest" : t.done ? "done" : t.min > 0 ? "partial" : "none",
      readiness: D.readiness != null ? Math.round(D.readiness) : null,
      steps: steps.map((s) => ({ id: s.id, done: Boolean(s.done) })),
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
    if (!s || (s.auto && !s.med)) return;
    if (s.med) {
      if (s.med.id && s.med.slot) {
        await window.GarminMeds?.markToday?.(s.med.id, s.med.slot);
      }
    } else {
      const D = window.getTodayStepsData?.() || {};
      setManual(D, s.id, !s.done);
    }
    render();
  }

  function onOpen(i) {
    const s = current[i];
    if (!s) return;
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

  window.VitalArcTodaySteps = { render, restReason: () => restReason(window.getTodayStepsData?.() || {}) };
})();
