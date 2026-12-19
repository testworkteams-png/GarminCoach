/* v226 — Ana Ekran "Bugün için 3 adım" (mockup'taki Bugün).
 * Günün en fazla 3 somut adımı, öncelik sırasıyla: antrenman (hazırlık puanı / kas toparlanması), sıradaki ilaç dozu,
 * tansiyon ölçümü, ardından uyku ve yürüyüş. Ölçülebilen adımlar kendiliğinden tamamlanır (bugün antrenman var, doz
 * işaretlendi, bugün tansiyon ölçüldü); ölçülemeyenler (uyku, yürüyüş) dokunarak işaretlenir; günlük olarak
 * localStorage'da tutulur ve v291'den beri daily_step_outcomes üzerinden cihazlar arası eşitlenir. Yeni hesap yok: window.getTodayStepsData, getHealthHubVitals, GarminMeds, VitalArcCardio.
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
  const SHORT_DONE = { train: "Antrenman", med: "İlaçlar", bp: "Tansiyon", sleep: "Uyku", walk: "Yürüyüş", water: "Su" };

  const storeKey = (D) => `va_ts:${D.userId || "anon"}:${D.today}`;
  // v291 — Elle işaretlenen adımlar (uyku, yürüyüş, su) cihazlar arası eşitlenir: yerelde { id: { on, at } } tutulur,
  // açılışta ve uygulamaya dönüşte günün `daily_step_outcomes` satırı okunur; yerel değişiklik satırdan yeniyse yerel,
  // değilse satırdaki değer geçerlidir. Satır okunmadan sonuç yazılmaz (eski cihaz yenisinin işaretini silmesin diye).
  const MANUAL_IDS = new Set(["sleep", "walk", "water"]);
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

  const expandKey = (D) => `va_ts_open:${D.userId || "anon"}:${D.today}`;
  function expandedToday(D) {
    try {
      return localStorage.getItem(expandKey(D)) === "1";
    } catch (_) {
      return false;
    }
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

  function buildSteps() {
    const D = window.getTodayStepsData?.() || {};
    if (!D.today) return { D, steps: [] };
    const V = window.getHealthHubVitals?.() || {};
    const manual = manualDone(D);
    const watch = (document.getElementById("mobile-watch-pill")?.textContent || "").trim();
    const steps = [];
    // v279 — en uygun yürüyüş saati yalnız bugünse ve henüz geçmediyse kullanılır
    const nowHour = new Date(Date.now() + 3 * 3600000).getUTCHours();
    const bw = D.bestWalk && D.bestWalk.day === D.today && parseInt(D.bestWalk.hour, 10) >= nowHour ? D.bestWalk : null;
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
      if (r != null && r < 55) {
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
      const prog = goalMin && min > 0 ? { min, goal: goalMin } : null;
      const src = manualMin > 0 && manualMin >= min ? "ELLE" : watch;
      steps.push({ id: "train", title, why, src, done, partial, auto: true, prog, open: !goalMin && window.VitalArcFresh?.active() ? "readiness" : "train", add: !done, goal: goalMin, min });
    }

    // 2) İlaç dozları — v262: birden çok bekleyen doz tek adımda alt satırlar olarak (her biri ayrı işaretlenir)
    const slots = window.GarminMeds?.todaySlots?.() || [];
    if (slots.length) {
      const pending = slots.filter((x) => !x.taken);
      const next = pending[0];
      if (pending.length > 1) {
        steps.push({
          id: "med",
          title: "İlaçlarını al",
          why: `${pending.length} doz bekliyor · ${slots.length - pending.length}/${slots.length} alındı`,
          src: "İLAÇ",
          done: false,
          auto: true,
          doses: pending.map((x) => ({ id: x.med?.id, slot: x.slot, name: x.med?.name || "İlaç", dose: x.med?.dose })),
          open: "meds",
        });
      } else if (next) {
        steps.push({
          id: "med",
          title: `${next.med?.name || "İlacını"} al`,
          why: [next.med?.dose, next.slot].filter(Boolean).join(" · "),
          src: "İLAÇ",
          done: false,
          med: { id: next.med?.id, slot: next.slot },
          open: "meds",
        });
      } else {
        steps.push({ id: "med", title: "Bugünkü ilaçların tamam", why: `${slots.length} doz işaretlendi.`, short: `${slots.length} doz`, src: "İLAÇ", done: true, auto: true, open: "meds" });
      }
    }

    // 3) Tansiyon (yalnız tansiyon takibi yapan kullanıcıda)
    const bp = window.VitalArcCardio?.getBpLogs?.() || [];
    if (bp.length) {
      const lastMs = Date.parse(String(bp[0].measured_at || ""));
      const doneToday = Number.isFinite(lastMs) && istDayOf(lastMs) === D.today;
      const daysAgo = Number.isFinite(lastMs) ? Math.floor((Date.now() - lastMs) / 86400000) : null;
      steps.push({
        id: "bp",
        title: doneToday ? "Tansiyon bugün ölçüldü" : "Tansiyonunu ölç",
        why: doneToday
          ? `${bp[0].systolic}/${bp[0].diastolic} mmHg`
          : `${daysAgo != null && daysAgo >= 2 ? `Son ölçüm ${daysAgo} gün önce. ` : ""}Oturarak, 5 dk dinlendikten sonra.`,
        src: window.VitalArcCardio?.bpDevice?.(bp[0])?.short || "",
        done: doneToday,
        auto: true,
        open: "bp",
      });
    }

    // 4) Uyku
    if (steps.length < 3 && V.sleepScore != null && V.sleepScore < 70) {
      steps.push({ id: "sleep", title: "Bu akşam erken yat", why: `Uyku skorun ${V.sleepScore}; 7 saati hedefle.`, src: watch, done: manual.has("sleep") });
    }
    // 5) Yürüyüş
    if (steps.length < 3 && bw && !eveningWalk) {
      steps.push({
        id: "walk",
        title: `Yürüyüş: en uygun saat ${bw.hour}`,
        why: `${bw.temp}° · AQI ${bw.aqi}`,
        src: "HAVA",
        done: manual.has("walk"),
      });
    }
    if (steps.length < 3) {
      steps.push({ id: "water", title: "Gün boyunca su iç", why: "Öğün aralarında birer bardak; antrenman günü fazlası.", src: "", done: manual.has("water") });
    }
    return { D, steps: steps.slice(0, 3) };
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
    const doneN = steps.reduce((t, s) => t + (s.done ? 1 : s.partial ? 0.5 : 0), 0); // v277 — kısmen = yarım
    card.classList.remove("hidden");
    // v292 — Hepsi tamamsa kart tek satıra küçülür (yerinde kalır); "Aç" o gün için tam haline döndürür.
    // Bir adımın işareti kaldırılınca kendiliğinden tam hale döner.
    const fresh = window.VitalArcFresh?.active();
    const ufuk = fresh && isUfuk();
    const compact = !fresh && doneN === steps.length && !expandedToday(D);
    card.classList.toggle("is-compact", compact);
    if (compact) {
      const SHORT = { med: "ilaçlar", bp: "tansiyon", sleep: "erken yatış", walk: "yürüyüş", water: "su" };
      const parts = steps.map((s) => (s.id === "train" ? (s.prog ? `${s.prog.min} dk antrenman` : "dinlenme") : s.short || SHORT[s.id] || s.title));
      card.innerHTML = `<div class="ts-compact">
          <span class="ts-compact-ok" aria-hidden="true">${TICK}</span>
          <span class="ts-compact-txt"><strong>Bugünün ${steps.length} adımı tamam</strong> · ${esc(parts.join(" · "))}</span>
          <button type="button" class="va-df-btn" data-ts-expand aria-label="Bugün için adımları aç">Aç</button>
        </div>`;
      return;
    }
    const renderStep = (s, i) => s.open === "readiness" ? `<div class="ts-step${s.done ? " is-done" : ""}">
            <button type="button" class="ts-body ts-rest" data-ts-open="${i}">
              <strong>Dinlen</strong><span class="plan-dose">Hazırlık puanını incele ›</span>
            </button>
            ${s.add ? '<button type="button" class="ts-add" data-ts-add>Saatsiz antrenman ekle</button>' : ""}
          </div>` : `<div class="ts-step${s.done ? " is-done" : s.partial ? " is-partial" : ""}${s.doses || s.add ? " ts-step--group" : ""}">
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
                      (d, j) => `<div class="ts-dose">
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
      const pct = Math.min(100, Math.round((doneN / Math.max(1, steps.length)) * 100));
      const doneNames = doneIdx.map((i) => steps[i].short || SHORT_DONE[steps[i].id] || steps[i].title).join(" · ");
      const hasUndoable = doneIdx.some((i) => !steps[i].auto || steps[i].med);
      const finding = document.getElementById("home-finding-card");
      const available = !finding.classList.contains("hidden") && !finding.classList.contains("hl-off");
      if (!available) card.classList.remove("finding-open");
      const doneDrawerList = `<div class="ufuk-ts-done-list"${doneDrawerOpen ? "" : " hidden"}>${doneIdx.map((i) => renderStep(steps[i], i)).join("")}${hasUndoable ? '<small class="ufuk-ts-done-hint">Elle işaretlenen adımlara dokunarak geri alabilirsin.</small>' : ""}</div>`;
      if (allDone) {
        card.innerHTML = `<div class="ufuk-ts-celebrate">
            <span class="ufuk-ts-celebrate-ico" aria-hidden="true">${TICK}</span>
            <span class="ufuk-ts-celebrate-body"><strong>Bugünün ${steps.length} adımı tamamlandı</strong><small>${esc(doneNames)}</small></span>
            <button type="button" class="ufuk-ts-done-act" data-plan="done" aria-expanded="${doneDrawerOpen}">${doneDrawerOpen ? "Gizle ⌃" : "Gör ⌄"}</button>
          </div>
          <div class="ufuk-ts-prog is-full" aria-hidden="true"><i style="width:100%"></i></div>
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
          <span class="ufuk-ts-pill">${String(doneN).replace(".", ",")} / ${steps.length} tamam</span>
        </div>
        <div class="ufuk-ts-prog" aria-hidden="true"><i style="width:${pct}%"></i></div>
        ${pendingIdx.map((i) => renderStep(steps[i], i)).join("")}
        ${doneBlock}
        <div class="plan-tools">
          <button type="button" data-plan="list" aria-expanded="${full}">${full ? "Küçült" : `Planım · ${String(doneN).replace(".", ",")}/${steps.length}`}</button>
          ${available ? `<button type="button" data-plan="finding" aria-controls="home-finding-card" aria-expanded="${card.classList.contains("finding-open")}">Bulgu</button>` : ""}
          ${window.VitalArcPlan.can("daily_ai") ? '<button type="button" data-plan="ai">YZ özeti</button>' : ""}
        </div>`;
      if (!full && pendingIdx.length) {
        const index = pendingIdx[0];
        const label = { train: "Antrenman", meds: "İlaçlar", bp: "Ölçüm ekle" }[steps[index]?.open];
        if (label) {
          card.querySelector(".ts-step")?.insertAdjacentHTML("beforeend",
            `<button type="button" class="ufuk-action" data-ts-open="${index}">${label} ›</button>`);
        }
      }
      return;
    }
    card.innerHTML = `<div class="ts-head">
        <span class="hh-attn-label mono">BUGÜN İÇİN ${steps.length} ADIM</span>
        <span class="ts-head-end">
          <span class="ts-count mono">${String(doneN).replace(".", ",")}/${steps.length}</span>
          ${!fresh && doneN === steps.length ? `<button type="button" class="va-df-btn" data-ts-collapse aria-label="Bugün için adımları küçült">Küçült</button>` : ""}
        </span>
      </div>
      ${steps.map(renderStep).join("")}`;
    if (fresh) {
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
    } else {
      onCheck(i);
    }
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target;
    if (!t?.closest?.("#home-today-steps")) return;
    const tool = t.closest("[data-plan]");
    if (tool && window.VitalArcFresh?.active()) {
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
    if (t.closest("[data-ts-expand]")) {
      const D = window.getTodayStepsData?.() || {};
      try {
        localStorage.setItem(expandKey(D), "1");
      } catch (_) {}
      render();
      return;
    }
    if (t.closest("[data-ts-collapse]")) {
      const D = window.getTodayStepsData?.() || {};
      try {
        localStorage.removeItem(expandKey(D));
      } catch (_) {}
      render();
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

  window.VitalArcTodaySteps = { render };
})();
