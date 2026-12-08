/* VitalArc — v151 "Seni tanıyalım" ilk giriş anketi + Ana Ekran hedef kartı
 * Yeni hesaplarda (athlete_settings.onboarding_survey_due = true) ilk girişte tam ekran açılır;
 * Ayarlar → "Hedeflerim" ile istenildiğinde yeniden yapılır. Cevaplar athlete_settings.onboarding_survey
 * (jsonb) alanına RLS ile kullanıcının kendi satırına yazılır; ana ekran düzeni GarminProfile.getHomeProfile ile türetilir.
 * Olaylar data-ob-* öznitelikleriyle tek noktadan delege edilir (satır içi onclick yok).
 */
(function () {
  "use strict";

  const SURVEY_VERSION = 1;

  const Q = {
    goals: {
      title: "VitalArc'ı en çok ne için kullanacaksın?",
      hint: "En fazla 2 seçim. Ana ekranın bu hedeflere göre dizilir.",
      multi: true,
      max: 2,
      options: [
        { v: "fitness", icon: "◎", t: "Kondisyon", s: "Formda ve hareketli kalmak" },
        { v: "running", icon: "↗", t: "Koşu / yarış hedefi", s: "Tempo, mesafe, toparlanma" },
        { v: "weight", icon: "⚖\uFE0E", t: "Kilo & vücut yapısı", s: "Yağ, kas, günlük hareket" },
        { v: "sleep", icon: "☾\uFE0E", t: "Uyku & enerji", s: "Daha iyi uyku, dinç uyanış" },
        { v: "stress", icon: "∿", t: "Stres & toparlanma", s: "HRV, dinlenme, denge" },
        { v: "health", icon: "+", t: "Sağlık takibi", s: "Tahlil, ilaç, genel sağlık" },
      ],
    },
    freq: {
      title: "Haftada kaç gün hareket ediyorsun?",
      hint: "Yürüyüş dahil; yük eşikleri ve öneriler buna göre ayarlanır.",
      multi: false,
      options: [
        { v: "0-1", t: "0–1 gün", s: "Yeni başlıyorum" },
        { v: "2-3", t: "2–3 gün", s: "Düzenli ama hafif" },
        { v: "4-5", t: "4–5 gün", s: "Aktifim" },
        { v: "6+", t: "6+ gün", s: "Neredeyse her gün" },
      ],
    },
    activities: {
      title: "Hangi aktiviteleri yapıyorsun?",
      hint: "Birden fazla seçebilirsin.",
      multi: true,
      max: 8,
      options: [
        { v: "walk", t: "Yürüyüş" },
        { v: "run", t: "Koşu" },
        { v: "bike", t: "Bisiklet" },
        { v: "swim", t: "Yüzme" },
        { v: "strength", t: "Ağırlık" },
        { v: "yoga", t: "Yoga / Pilates" },
        { v: "row", t: "Kürek" },
        { v: "other", t: "Diğer" },
      ],
    },
    tracking: {
      title: "Uygulamada takip etmek istediklerin?",
      hint: "İsteğe bağlı. Seçtiklerin ana ekranda kısayol olarak görünür.",
      multi: true,
      max: 3,
      optional: true,
      options: [
        { v: "meds", t: "İlaç & takviye", s: "Günlük doz hatırlatma" },
        { v: "labs", t: "Kan tahlili", s: "PDF/fotoğraftan okuma, trendler" },
        { v: "cycle", t: "Döngü", s: "Faz takibi, luteal düzeltme", female: true },
      ],
    },
    checkin: {
      title: "Uygulamaya genelde ne zaman bakarsın?",
      hint: "Günlük YZ özetinin bildirim saati buna göre ayarlanır.",
      multi: false,
      options: [
        { v: "morning", t: "Sabah", s: "08:00 — güne hazırlık" },
        { v: "midday", t: "Gün içinde", s: "12:30 — öğle molası" },
        { v: "evening", t: "Akşam", s: "20:30 — günün özeti" },
      ],
    },
    tone: {
      title: "Koçundan nasıl bir dil istersin?",
      hint: "Yapay zekâ yorumları bu üslupla yazılır.",
      multi: false,
      options: [
        { v: "brief", t: "Kısa & net", s: "2–3 cümle, öz bilgi" },
        { v: "detailed", t: "Detaylı & bilimsel", s: "Nedenleriyle açıklama" },
        { v: "motivating", t: "Motive edici", s: "Sıcak, cesaretlendirici" },
      ],
    },
  };
  const STEPS = ["intro", "goals", "freq", "activities", "tracking", "checkin", "tone", "done"];
  const CHECKIN_TIME = { morning: "08:00", midday: "12:30", evening: "20:30" };
  const GOAL_LABEL = {
    fitness: "Kondisyon", running: "Koşu", weight: "Kilo & vücut", sleep: "Uyku & enerji", stress: "Stres & toparlanma", health: "Sağlık takibi",
  };

  const st = {
    ctx: null, // { sb, userId, getSettings, onSaved }
    answers: null,
    step: 0,
    saving: false,
    autoShown: false,
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  const toast = (m) => (typeof window.showToast === "function" ? window.showToast(m) : null);
  const settingsNow = () => st.ctx?.getSettings?.() || {};

  function blankAnswers(prev) {
    const p = prev && typeof prev === "object" ? prev : {};
    const arr = (x) => (Array.isArray(x) ? x.map(String) : []);
    return {
      goals: arr(p.goals),
      freq: p.freq || null,
      activities: arr(p.activities),
      tracking: arr(p.tracking),
      checkin: p.checkin || null,
      tone: p.tone || null,
    };
  }

  function visibleOptions(key) {
    const female = settingsNow().gender === "female";
    return Q[key].options.filter((o) => !o.female || female);
  }

  // ---------- Overlay ----------
  function ensureOverlay() {
    let el = document.getElementById("va-onboarding");
    if (el) return el;
    el = document.createElement("div");
    el.id = "va-onboarding";
    el.className = "va-ob-overlay hidden";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "va-ob-title");
    document.body.appendChild(el);
    return el;
  }

  function progressHtml() {
    const qSteps = STEPS.filter((s) => Q[s]);
    const cur = STEPS[st.step];
    const idx = qSteps.indexOf(cur);
    if (idx < 0) return "";
    return `<div class="va-ob-progress" aria-label="Adım ${idx + 1} / ${qSteps.length}">${qSteps
      .map((_, i) => `<span class="${i <= idx ? "is-on" : ""}"></span>`)
      .join("")}</div><div class="va-ob-count mono">${idx + 1} / ${qSteps.length}</div>`;
  }

  function introHtml() {
    const s = settingsNow();
    const first = String(s.display_name || "").trim().split(/\s+/)[0] || "";
    return `
      <div class="va-ob-hero">
        <div class="va-ob-kicker" lang="en">VitalArc</div>
        <h2 id="va-ob-title" class="va-ob-title">${first ? `Hoş geldin, ${esc(first)}` : "Hoş geldin"}</h2>
        <p class="va-ob-lead">6 kısa soruyla ana ekranını, bildirim saatini ve koçunun dilini sana göre ayarlayalım. Yaklaşık 45 saniye sürer.</p>
        <p class="va-ob-legal">Cevapların yalnızca uygulamayı kişiselleştirmek için hesabında saklanır; teşhis sorulmaz. İstediğin zaman Ayarlar → Hedeflerim'den değiştirebilir veya silebilirsin.</p>
      </div>
      <div class="va-ob-actions">
        <button type="button" class="va-ob-btn is-ghost" data-ob-skip>Sonra</button>
        <button type="button" class="va-ob-btn is-primary" data-ob-next>Başlayalım</button>
      </div>`;
  }

  function questionHtml(key) {
    const q = Q[key];
    const val = st.answers[key];
    const opts = visibleOptions(key);
    const isSel = (v) => (q.multi ? val.includes(v) : val === v);
    const canNext = q.optional || (q.multi ? val.length > 0 : Boolean(val));
    const grid = key === "activities" ? "is-chips" : "is-cards";
    return `
      ${progressHtml()}
      <h2 id="va-ob-title" class="va-ob-title">${esc(q.title)}</h2>
      <p class="va-ob-hint">${esc(q.hint)}</p>
      <div class="va-ob-options ${grid}" role="${q.multi ? "group" : "radiogroup"}">
        ${opts
          .map(
            (o) => `<button type="button" class="va-ob-opt${isSel(o.v) ? " is-selected" : ""}" data-ob-pick="${esc(key)}" data-ob-val="${esc(o.v)}" role="${q.multi ? "checkbox" : "radio"}" aria-checked="${isSel(o.v) ? "true" : "false"}">
              ${o.icon ? `<span class="va-ob-opt-ic" aria-hidden="true">${esc(o.icon)}</span>` : ""}
              <span class="va-ob-opt-txt"><strong>${esc(o.t)}</strong>${o.s ? `<span>${esc(o.s)}</span>` : ""}</span>
            </button>`
          )
          .join("")}
      </div>
      <div class="va-ob-actions">
        <button type="button" class="va-ob-btn is-ghost" data-ob-back>← Geri</button>
        <button type="button" class="va-ob-btn is-primary" data-ob-next ${canNext ? "" : "disabled"}>${q.optional && !val.length ? "Atla" : "Devam"}</button>
      </div>`;
  }

  function doneHtml() {
    const s = settingsNow();
    const preview = window.GarminProfile?.getHomeProfile?.({ ...s, onboarding_survey: st.answers }) || null;
    const goals = (st.answers.goals || []).map((g) => GOAL_LABEL[g]).filter(Boolean);
    const brand = String(s.device_brand || "garmin");
    const deviceNote =
      brand === "samsung"
        ? "Galaxy Watch verilerin Samsung Health → Health Connect üzerinden gelir. Android uygulamasında Ayarlar → Android Health Connect → <strong>Health Connect'i Bağla</strong> ile izin ver; ilk gün bazı metrikler veri geldikçe açılır."
        : brand === "fitbit"
          ? "Fitbit / Pixel Watch verilerin Google Health → Health Connect üzerinden gelir. Google Health uygulamasında Health Connect paylaşımını aç, ardından Android uygulamasında Ayarlar → Android Health Connect → <strong>Health Connect'i Bağla</strong> ile izin ver; bazı metrikler veri geldikçe açılır."
          : brand === "garmin"
          ? "Garmin saatin bağlıysa verilerin her açılışta eşitlenir; değilse Ayarlar'dan Garmin anahtarını ekleyebilirsin."
          : "";
    const vitalLbl = { sleep: "Uyku", hrv: "HRV", hr: "Dinlenik nabız", bb: "Body Battery", stress: "Stres", today_live: "Adım", resp_spo2: "Solunum & SpO₂" };
    const caps = window.GarminProfile?.getModelCapabilities?.(brand, s.device_model) || {};
    const vitals = (preview?.vitalKeys || [])
      .filter((k) => {
        const capKey = { bb: "body_battery", hrv: "hrv", stress: "stress", resp_spo2: "spo2" }[k];
        return !capKey || caps[capKey] !== false;
      })
      .slice(0, 4)
      .map((k) => vitalLbl[k])
      .filter(Boolean);
    return `
      <div class="va-ob-hero">
        <div class="va-ob-kicker">Hazır</div>
        <h2 id="va-ob-title" class="va-ob-title">Ana ekranın sana göre dizildi</h2>
        <ul class="va-ob-summary">
          ${goals.length ? `<li><span>Hedefler</span><strong>${esc(goals.join(" · "))}</strong></li>` : ""}
          ${vitals.length ? `<li><span>Üst şerit</span><strong>${esc(vitals.join(" · "))}</strong></li>` : ""}
          ${st.answers.checkin ? `<li><span>Günlük özet</span><strong class="mono">${esc(CHECKIN_TIME[st.answers.checkin] || "")}</strong></li>` : ""}
        </ul>
        ${deviceNote ? `<p class="va-ob-legal">${deviceNote}</p>` : ""}
      </div>
      <div class="va-ob-actions">
        <button type="button" class="va-ob-btn is-ghost" data-ob-back>← Geri</button>
        <button type="button" class="va-ob-btn is-primary" data-ob-finish ${st.saving ? "disabled" : ""}>${st.saving ? "Kaydediliyor…" : "Ana ekranıma git"}</button>
      </div>`;
  }

  function render() {
    const el = ensureOverlay();
    const step = STEPS[st.step];
    const body = step === "intro" ? introHtml() : step === "done" ? doneHtml() : questionHtml(step);
    el.innerHTML = `<div class="va-ob-card">${body}</div>`;
    el.querySelector(".va-ob-card")?.scrollTo?.(0, 0);
  }

  function open(opts) {
    if (!st.ctx) return;
    st.answers = blankAnswers(settingsNow().onboarding_survey);
    st.step = opts?.skipIntro ? 1 : 0;
    st.saving = false;
    const el = ensureOverlay();
    render();
    el.classList.remove("hidden");
    document.body.classList.add("va-ob-open");
  }

  function close() {
    document.getElementById("va-onboarding")?.classList.add("hidden");
    document.body.classList.remove("va-ob-open");
  }

  async function persist(patch) {
    const { sb, userId } = st.ctx || {};
    if (!sb || !userId) throw new Error("Oturum bulunamadı.");
    const { error } = await sb.from("athlete_settings").update(patch).eq("user_id", userId);
    if (error) throw new Error(error.message || "Kaydedilemedi.");
    st.ctx.onSaved?.(patch);
  }

  async function skip() {
    close();
    try {
      if (settingsNow().onboarding_survey_due) await persist({ onboarding_survey_due: false });
    } catch (_) {}
    toast("İstediğin zaman Ayarlar → Hedeflerim'den doldurabilirsin.");
  }

  async function finish() {
    if (st.saving) return;
    st.saving = true;
    render();
    const prev = settingsNow();
    const survey = { v: SURVEY_VERSION, ...st.answers, at: new Date().toISOString() };
    const focus = window.GarminProfile?.deriveFocusFromSurvey?.(survey) || prev.focus_mode || "health";
    try {
      await persist({ onboarding_survey: survey, onboarding_survey_due: false, focus_mode: focus });
      const focusSel = document.getElementById("inp-focus-mode");
      if (focusSel) focusSel.value = focus;
      // Günlük YZ özet saatini ai-insights modülünün kendi akışıyla güncelle (native alarm dahil)
      const t = CHECKIN_TIME[survey.checkin];
      const timeInp = document.getElementById("inp-notif-time");
      if (t && timeInp && prev.notification_time !== t && typeof window.saveAiInsightPreferences === "function") {
        timeInp.value = t;
        window.saveAiInsightPreferences().catch?.(() => {});
      }
      close();
      document.querySelector('.nav-btn[data-tab="dashboard"]')?.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast("Ana ekranın hedeflerine göre ayarlandı.");
    } catch (err) {
      st.saving = false;
      render();
      toast(`Kaydedilemedi: ${err.message}`);
    }
  }

  function pick(key, v) {
    const q = Q[key];
    if (!q) return;
    if (!q.multi) {
      st.answers[key] = v;
      render();
      // Tek seçimlik sorularda kısa bir gecikmeyle otomatik ilerle
      setTimeout(() => {
        if (STEPS[st.step] === key && st.answers[key] === v) {
          st.step = Math.min(STEPS.length - 1, st.step + 1);
          render();
        }
      }, 260);
      return;
    }
    const arr = st.answers[key];
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1);
    else {
      if (arr.length >= (q.max || 99)) arr.shift();
      arr.push(v);
    }
    render();
  }

  // ---------- Ana Ekran hedef kartı ----------
  function weekStartMs() {
    const d = new Date();
    const day = (d.getDay() + 6) % 7; // Pazartesi = 0
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - day);
    return d.getTime();
  }

  function weekActs(state, re) {
    const from = weekStartMs();
    return (state?.activities || []).filter((a) => {
      const t = Date.parse(String(a.start_time_local || "").replace(" ", "T"));
      return Number.isFinite(t) && t >= from && (!re || re.test(String(a.activity_type || "")));
    });
  }

  function goalTiles(prof, s, state) {
    const latest = state?.biometrics?.[0] || {};
    const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, state?.biometrics) || {};
    const tiles = [];
    const hasData = (state?.biometrics || []).length > 0;
    if (!hasData) {
      const samsung = String(s.device_brand) === "samsung" || String(s.device_brand) === "fitbit";
      tiles.push({
        lbl: "Saatini bağla",
        val: samsung ? "Health Connect" : "Garmin",
        sub: samsung ? "Ayarlar → Android Health Connect" : "Ayarlar → Garmin Connect API",
        go: "tab:settings",
        warn: true,
      });
    }
    for (const g of prof.goals || []) {
      if (g === "running") {
        const km = weekActs(state, /run/i).reduce((a, x) => a + (Number(x.distance_meters) || 0), 0) / 1000;
        tiles.push({ lbl: "Koşu · bu hafta", val: `${km.toFixed(1)} km`, sub: "Antrenman sekmesi", go: "tab:workouts" });
      } else if (g === "fitness") {
        const min = Math.round(weekActs(state).reduce((a, x) => a + (Number(x.duration_seconds) || 0), 0) / 60);
        tiles.push({ lbl: "Aktif süre · bu hafta", val: `${min} dk`, sub: `Hedef 150 dk · %${Math.min(100, Math.round((min / 150) * 100))}`, go: "tab:workouts" });
      } else if (g === "weight") {
        const w = Number(s.weight_kg);
        tiles.push({ lbl: "Kilo", val: Number.isFinite(w) && w > 0 ? `${w.toFixed(1)} kg` : "—", sub: "Vücut ölçümü ekle", go: "tab:body" });
      } else if (g === "sleep") {
        const h = latest.sleep_seconds != null ? Number(latest.sleep_seconds) / 3600 : null;
        tiles.push({ lbl: "Dün gece uyku", val: h != null ? `${h.toFixed(1)} sa` : "—", sub: latest.sleep_score != null ? `Skor ${latest.sleep_score}` : "Uyku detayı", go: "metric:sleep" });
      } else if (g === "stress") {
        if (caps.stress !== false && latest.stress_avg != null) {
          tiles.push({ lbl: "Ortalama stres", val: String(latest.stress_avg), sub: "Gün içi stres", go: "metric:stress" });
        } else {
          tiles.push({ lbl: "Gece HRV", val: latest.hrv_nightly_avg != null ? `${latest.hrv_nightly_avg} ms` : "—", sub: "Toparlanma göstergesi", go: "metric:hrv" });
        }
      } else if (g === "health") {
        tiles.push({ lbl: "Dinlenik nabız", val: latest.rhr != null ? `${latest.rhr} bpm` : "—", sub: "Sağlık sekmesi", go: "health:labs" });
      }
    }
    const tracking = Array.isArray(prof.survey?.tracking) ? prof.survey.tracking : [];
    if (tracking.includes("meds")) tiles.push({ lbl: "İlaç & takviye", val: "Bugün", sub: "Dozlarını işaretle", go: "health:meds" });
    if (tracking.includes("labs")) tiles.push({ lbl: "Kan tahlili", val: "Trendler", sub: "Yeni tahlil yükle", go: "health:labs" });
    return tiles.slice(0, 3);
  }

  function renderGoalCard(prof, s, state) {
    const el = document.getElementById("home-goal-card");
    if (!el) return;
    if (!prof?.goals?.length) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    const tiles = goalTiles(prof, s, state);
    el.innerHTML = `
      <div class="va-goal-head">
        <span class="va-goal-title">Hedeflerin</span>
        <span class="va-goal-names">${esc(prof.goals.map((g) => GOAL_LABEL[g]).filter(Boolean).join(" · "))}</span>
        <button type="button" class="va-goal-edit" data-ob-open aria-label="Hedeflerimi düzenle">Düzenle</button>
      </div>
      <div class="va-goal-grid" style="grid-template-columns:repeat(${Math.max(1, tiles.length)},minmax(0,1fr))">
        ${tiles
          .map(
            (t) => `<button type="button" class="va-goal-tile${t.warn ? " is-warn" : ""}" data-ob-go="${esc(t.go)}">
              <span class="va-goal-lbl">${esc(t.lbl)}</span>
              <strong class="va-goal-val">${esc(t.val)}</strong>
              <span class="va-goal-sub">${esc(t.sub)}</span>
            </button>`
          )
          .join("")}
      </div>`;
    el.classList.remove("hidden");
  }

  function go(target) {
    const [kind, arg] = String(target || "").split(":");
    if (kind === "tab") {
      document.querySelector(`.nav-btn[data-tab="${arg}"]`)?.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (kind === "health") {
      document.querySelector('.nav-btn[data-tab="health"]')?.click();
      setTimeout(() => window.switchHealthSubTab?.(arg), 60);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (kind === "metric") {
      window.focusHomeMetric?.(arg);
    }
  }

  // ---------- Olay delegasyonu ----------
  document.addEventListener("click", (e) => {
    const t = e.target.closest?.("[data-ob-pick],[data-ob-next],[data-ob-back],[data-ob-skip],[data-ob-finish],[data-ob-open],[data-ob-go]");
    if (!t) return;
    if (t.hasAttribute("data-ob-pick")) return pick(t.getAttribute("data-ob-pick"), t.getAttribute("data-ob-val"));
    if (t.hasAttribute("data-ob-next")) {
      if (t.disabled) return;
      st.step = Math.min(STEPS.length - 1, st.step + 1);
      return render();
    }
    if (t.hasAttribute("data-ob-back")) {
      st.step = Math.max(0, st.step - 1);
      return render();
    }
    if (t.hasAttribute("data-ob-skip")) return skip();
    if (t.hasAttribute("data-ob-finish")) return finish();
    if (t.hasAttribute("data-ob-open")) {
      e.preventDefault();
      return open({ skipIntro: Boolean(settingsNow().onboarding_survey) });
    }
    if (t.hasAttribute("data-ob-go")) return go(t.getAttribute("data-ob-go"));
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("va-onboarding")?.classList.contains("hidden")) {
      if (STEPS[st.step] === "intro") skip();
      else close();
    }
  });

  // app.js her veri yüklemesinden sonra çağırır; yeni hesapta anketi bir kez açar.
  function attach(ctx) {
    st.ctx = ctx;
    const s = settingsNow();
    if (!st.autoShown && s.onboarding_survey_due === true && !s.onboarding_survey) {
      st.autoShown = true;
      open();
    }
  }

  window.VitalArcOnboarding = { attach, open, close, renderGoalCard };
})();
