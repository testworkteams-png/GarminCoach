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
  // S1 (v203) — Hızlı anket 2 soru (hedef + üslup); diğer 4 soru "Daha fazla kişiselleştir" ile isteğe bağlı.
  const STEPS_QUICK = ["intro", "goals", "tone", "done"];
  const STEPS_FULL = ["intro", "goals", "tone", "freq", "activities", "tracking", "checkin", "done"];
  const STEPS_UFUK = ["u_goals", "u_routine", "u_watch", "u_perms"];
  const steps = () => {
    if (st.ufuk) return STEPS_UFUK;
    const list = st.full ? STEPS_FULL : STEPS_QUICK;
    return st.fresh ? list.filter((k) => k !== "intro" && (st.coach || (k !== "tone" && k !== "checkin"))) : list;
  };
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
    full: false,
    gate: false,
    ufuk: false,
    ufukDraft: null,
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
    const qSteps = steps().filter((s) => Q[s]);
    const cur = steps()[st.step];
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
        <p class="va-ob-lead">2 kısa soruyla ana ekranını ve koçunun dilini sana göre ayarlayalım. Yaklaşık 15 saniye sürer; istersen sonra daha fazla kişiselleştirirsin.</p>
        <p class="va-ob-legal">Cevapların yalnızca uygulamayı kişiselleştirmek için hesabında saklanır; teşhis sorulmaz. İstediğin zaman Ayarlar › Profil › Ana ekran'dan değiştirebilir veya silebilirsin.</p>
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
      <div class="va-ob-toprow">${progressHtml()}<button type="button" class="va-ob-later" data-ob-skip>Sonra</button></div>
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
      ${st.fresh && key === "goals" ? `<div class="fa-package"><b>${esc(window.VitalArcPlan.tierLabel(window.VitalArcPlan.getTier()))}</b>
        <p>${esc(window.VitalArcPlan.sourceLine())}</p>${window.VitalArcPlan.comparison()}</div>` : ""}
      <div class="va-ob-actions">
        ${st.step ? '<button type="button" class="va-ob-btn is-ghost" data-ob-back>← Geri</button>' : ""}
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
    const vitalLbl = { sleep: "Uyku", hrv: "HRV", hr: "Dinlenik nabız", bb: window.VitalArcFresh?.active?.() ? "Vital Enerji" : "Body Battery", stress: "Stres", today_live: "Adım", resp_spo2: "Solunum & SpO₂" };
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
          ${(!st.fresh || st.coach) && st.answers.checkin ? `<li><span>Günlük özet</span><strong class="mono">${esc(CHECKIN_TIME[st.answers.checkin] || "")}</strong></li>` : ""}
        </ul>
        ${deviceNote ? `<p class="va-ob-legal">${deviceNote}</p>` : ""}
        ${st.full ? "" : `<button type="button" class="va-ob-more" data-ob-more>Daha fazla kişiselleştir <span>· hareket sıklığı, aktiviteler, takip, bildirim saati</span></button>`}
      </div>
      <div class="va-ob-actions">
        <button type="button" class="va-ob-btn is-ghost" data-ob-back>← Geri</button>
        <button type="button" class="va-ob-btn is-primary" data-ob-finish ${st.saving ? "disabled" : ""}>${st.saving ? "Kaydediliyor…" : "Ana ekranıma git"}</button>
      </div>`;
  }

  function ufukStepHtml(step) {
    const d = st.ufukDraft || {};
    const idx = STEPS_UFUK.indexOf(step);
    const bars = STEPS_UFUK.map((_, i) => `<span class="${i <= idx ? "is-on" : ""}"></span>`).join("");
    const meta = {
      u_goals: ["İlk hedefler", "1 / 4 · Önceliğin ne?"],
      u_routine: ["Günlük düzen", "2 / 4 · Rutinini tanıyalım"],
      u_watch: ["Saatini bağla", "3 / 4 · Veri kaynağı"],
      u_perms: ["İzinler", "4 / 4 · Kontrol sende"],
    }[step] || ["İlk kurulum", ""];
    const head = `<div class="va-ob-toprow"><div class="va-ob-progress" aria-label="Adım ${idx + 1} / 4">${bars}</div><button type="button" class="va-ob-later" data-ob-skip>Sonra</button></div>
      <div class="va-ob-kicker" lang="en">VitalArc</div>
      <h2 id="va-ob-title" class="va-ob-title">${meta[0]}</h2>
      <p class="ufuk-ob-sub">${meta[1]}</p>`;
    if (step === "u_goals") {
      const val = st.answers.goals || [];
      return `${head}<p class="va-ob-hint">${esc(Q.goals.hint)}</p>
        <div class="va-ob-options is-cards" role="group">
          ${Q.goals.options.map((o) => {
            const on = val.includes(o.v);
            return `<button type="button" class="va-ob-opt${on ? " is-selected" : ""}" data-ob-pick="goals" data-ob-val="${esc(o.v)}" role="checkbox" aria-checked="${on}">
              <span class="va-ob-opt-ic" aria-hidden="true">${esc(o.icon)}</span>
              <span class="va-ob-opt-txt"><strong>${esc(o.t)}</strong><span>${esc(o.s)}</span></span>
            </button>`;
          }).join("")}
        </div>
        <div class="va-ob-actions is-single"><button type="button" class="va-ob-btn is-primary" data-ob-next ${val.length ? "" : "disabled"}>Devam</button></div>`;
    }
    if (step === "u_routine") {
      const stepOpts = [6000, 8000, 10000, 12000];
      const sleepOpts = [7, 7.5, 8, 8.5];
      const freqOpts = [
        ["0-1", "0–1 gün"],
        ["2-3", "2–3 gün"],
        ["4-5", "4–5 gün"],
        ["6+", "6+ gün"],
      ];
      return `${head}<section class="ufuk-ob-card">
          <div class="ufuk-ob-card-head"><strong>Günlük adım</strong><span>${Number(d.steps || 10000).toLocaleString("tr-TR")} adım</span></div>
          <div class="ufuk-ob-chips">${stepOpts.map((v) => `<button type="button" class="ufuk-ob-chip${d.steps === v ? " is-on" : ""}" data-ob-u-steps="${v}" aria-pressed="${d.steps === v}">${(v / 1000).toLocaleString("tr-TR")}.000</button>`).join("")}</div>
        </section>
        <section class="ufuk-ob-card">
          <div class="ufuk-ob-card-head"><strong>Uyku hedefi</strong><span>${String(d.sleep || 7.5).replace(".", ",")} sa</span></div>
          <div class="ufuk-ob-chips">${sleepOpts.map((v) => `<button type="button" class="ufuk-ob-chip${d.sleep === v ? " is-on" : ""}" data-ob-u-sleep="${v}" aria-pressed="${d.sleep === v}">${String(v).replace(".", ",")} sa</button>`).join("")}</div>
        </section>
        <section class="ufuk-ob-card">
          <div class="ufuk-ob-card-head"><strong>Haftalık hareket</strong><span>${esc(freqOpts.find(([k]) => k === st.answers.freq)?.[1] || "Seç")}</span></div>
          <div class="ufuk-ob-chips">${freqOpts.map(([k, lbl]) => `<button type="button" class="ufuk-ob-chip${st.answers.freq === k ? " is-on" : ""}" data-ob-u-freq="${k}" aria-pressed="${st.answers.freq === k}">${lbl}</button>`).join("")}</div>
        </section>
        <div class="va-ob-actions"><button type="button" class="va-ob-btn is-ghost" data-ob-back>Geri</button><button type="button" class="va-ob-btn is-primary" data-ob-next>Devam</button></div>`;
    }
    if (step === "u_watch") {
      const watches = [
        ["garmin", "G", "Garmin", "Garmin Connect hesabıyla otomatik eşitleme"],
        ["samsung", "S", "Samsung", "Galaxy Watch · Health Connect ile senkron"],
        ["fitbit", "F", "Fitbit / Pixel", "Google Health Connect ile senkron"],
      ];
      const infoMap = {
        garmin: "Garmin hesabını Ayarlar → Garmin Connect bölümünden bağladığında günlük ölçümler ve antrenmanlar otomatik akar.",
        samsung: "Samsung Health verilerin Android uygulamasındaki Health Connect izni üzerinden VitalArc'a güvenle aktarılır.",
        fitbit: "Google Health / Fitbit verilerin Android uygulamasındaki Health Connect izni üzerinden VitalArc'a güvenle aktarılır.",
      };
      return `${head}<div class="va-ob-options" role="radiogroup">
          ${watches.map(([id, ic, t, s]) => {
            const on = d.watch === id;
            return `<button type="button" class="va-ob-opt${on ? " is-selected" : ""}" data-ob-u-watch="${id}" role="radio" aria-checked="${on}">
              <span class="va-ob-opt-ic" aria-hidden="true">${ic}</span>
              <span class="va-ob-opt-txt"><strong>${t}</strong><span>${s}</span></span>
            </button>`;
          }).join("")}
        </div>
        <div class="ufuk-ob-banner"><strong>Bağlantı notu</strong><p>${infoMap[d.watch] || infoMap.garmin}</p></div>
        <div class="va-ob-actions"><button type="button" class="va-ob-btn is-ghost" data-ob-back>Geri</button><button type="button" class="va-ob-btn is-primary" data-ob-next>Devam</button></div>`;
    }
    const hcRow = (d.watch === "samsung" || d.watch === "fitbit") && window.VitalArcHealthConnect
      ? `<button type="button" class="va-ob-opt" data-ob-setup="hc_perm"><span class="va-ob-opt-ic" aria-hidden="true">♡</span><span class="va-ob-opt-txt"><strong>Health Connect izinleri</strong><span>Uyku, nabız ve adım okuma iznini yönet</span></span><span class="ufuk-ob-chev" aria-hidden="true">›</span></button>`
      : `<div class="ufuk-ob-banner"><strong>Gizlilik</strong><p>Tercihlerin yalnızca hesabında saklanır; tüm izin ve bildirimleri dilediğin an Ayarlar'dan değiştirebilirsin.</p></div>`;
    return `${head}
      <div class="ufuk-ob-toggle"><div><strong>Sağlık hatırlatmaları</strong><small>İlaç, tartı ve günlük takip uyarıları</small></div><label class="toggle-switch" aria-label="Sağlık hatırlatmaları"><input type="checkbox" data-ob-u-perm="health"${d.notifHealth ? " checked" : ""}><span class="toggle-slider"></span></label></div>
      <div class="ufuk-ob-toggle"><div><strong>Mücadele bildirimleri</strong><small>Adım yarışı tezahürat ve tur özetleri</small></div><label class="toggle-switch" aria-label="Mücadele bildirimleri"><input type="checkbox" data-ob-u-perm="challenge"${d.notifChallenge ? " checked" : ""}><span class="toggle-slider"></span></label></div>
      ${hcRow}
      <div class="va-ob-actions"><button type="button" class="va-ob-btn is-ghost" data-ob-back>Geri</button><button type="button" class="va-ob-btn is-primary" data-ob-finish ${st.saving ? "disabled" : ""}>${st.saving ? "Kaydediliyor…" : "Kurulumu tamamla"}</button></div>`;
  }

  function render() {
    const el = ensureOverlay();
    const step = steps()[st.step];
    const body = st.ufuk ? ufukStepHtml(step) : step === "intro" ? introHtml() : step === "done" ? doneHtml() : questionHtml(step);
    el.innerHTML = `<div class="va-ob-card"${st.ufuk ? ` data-ufuk-ob="${esc(step)}"` : ""}>${body}</div>`;
    el.querySelector(".va-ob-card")?.scrollTo?.(0, 0);
  }

  // v268 — Samsung / Fitbit verisi Health Connect üzerinden yalnız Android uygulamasına gelir. Web'de bu kullanıcıya anket
  // yerine "uygulamayı indir" ekranı açılır; onboarding_survey_due açık kaldığı için anket uygulamadaki ilk girişte açılır.
  function needsAppFirst(s) {
    const brand = String(s.device_brand || "").toLowerCase();
    if (brand !== "samsung" && brand !== "fitbit") return false;
    return !(window.VitalArcApp || window.VitalArcHealthConnect || window.Capacitor?.isNativePlatform?.());
  }

  function appGateHtml() {
    const s = settingsNow();
    const first = String(s.display_name || "").trim().split(/\s+/)[0] || "";
    const watch = String(s.device_brand).toLowerCase() === "fitbit" ? "Fitbit / Pixel Watch" : "Galaxy Watch";
    const onAndroid = /Android/i.test(navigator.userAgent || "");
    const download = onAndroid
      ? `<div class="quick-actions-list">
          <button type="button" class="quick-action-item" data-ob-apk>
            <span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></span>
            <div class="quick-action-body">
              <strong>Android uygulamasını indir</strong>
              <span>Son sürüm APK · GitHub</span>
            </div>
            <span class="quick-action-chevron" aria-hidden="true">›</span>
          </button>
        </div>`
      : `<p class="va-ob-legal">Bu adımı Android telefonundan yap: telefonunda vitalarc.alidincerozdemir.com adresini açıp giriş yapınca indirme bağlantısı bu ekranda çıkar.</p>`;
    return `
      <div class="va-ob-hero">
        <div class="va-ob-kicker" lang="en">VitalArc</div>
        <h2 id="va-ob-title" class="va-ob-title">${first ? `Hesabın hazır, ${esc(first)}` : "Hesabın hazır"}</h2>
        <p class="va-ob-lead">${watch} verilerin Health Connect üzerinden yalnızca VitalArc Android uygulamasına gelir. Kurulumun geri kalanı uygulamada.</p>
        <ol class="va-ob-steps">
          <li>Uygulamayı indirip kur. Android "bilinmeyen uygulama" izni isteyebilir.</li>
          <li>Uygulamada aynı hesapla giriş yap (e-posta ya da Google).</li>
          <li>2 kısa soruyu yanıtla ve Health Connect'i bağla.</li>
        </ol>
      </div>
      ${download}
      <div class="va-ob-actions">
        <button type="button" class="va-ob-btn" data-ob-gate-close>Şimdilik kapat</button>
        <button type="button" class="va-ob-btn" data-ob-gate-survey>Anketi burada yap</button>
      </div>`;
  }

  function openAppGate() {
    st.gate = true;
    const el = ensureOverlay();
    el.innerHTML = `<div class="va-ob-card">${appGateHtml()}</div>`;
    el.classList.remove("hidden");
    document.body.classList.add("va-ob-open");
  }

  function open(opts) {
    if (!st.ctx) return;
    st.gate = false;
    const s = settingsNow();
    st.answers = blankAnswers(s.onboarding_survey);
    // Ayarlar → Hedeflerim'den (anket önceden yapılmışsa) tüm sorular açılır; ilk girişte hızlı 2 soru.
    st.full = Boolean(opts?.full);
    st.fresh = Boolean(window.VitalArcFresh?.active());
    st.ufuk = Boolean(st.fresh && document.documentElement.hasAttribute("data-ufuk"));
    st.coach = window.VitalArcPlan?.can("daily_ai");
    if (st.ufuk) {
      const b = String(s.device_brand || "").toLowerCase();
      st.ufukDraft = {
        steps: Number(s.goals?.steps_daily) || 10000,
        sleep: Number(s.goals?.sleep_target_hours) || 7.5,
        watch: ["garmin", "samsung", "fitbit"].includes(b) ? b : "garmin",
        notifHealth: s.notif_prefs?.health !== false,
        notifChallenge: s.notif_prefs?.challenge === true,
      };
      st.step = 0;
    } else {
      st.ufukDraft = null;
      st.step = !st.fresh && opts?.skipIntro ? 1 : 0;
    }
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
    if (st.ctx?.userId !== userId) throw new Error("Oturum değişti.");
    st.ctx.onSaved?.(patch);
  }

  async function skip() {
    // Hedef seçildiyse "Sonra" verilen cevapları kaydeder (kalan sorular boş kalır).
    if (st.answers && (st.answers.goals.length || st.answers.tone) && steps()[st.step] !== "intro") return finish();
    close();
    try {
      if (settingsNow().onboarding_survey_due) await persist({ onboarding_survey_due: false });
    } catch (_) {}
    toast("İstediğin zaman Ayarlar › Profil › Ana ekran'dan doldurabilirsin.");
  }

  async function finish() {
    if (st.saving) return;
    st.saving = true;
    render();
    const prev = settingsNow();
    const survey = { v: SURVEY_VERSION, ...st.answers, at: new Date().toISOString() };
    const focus = window.GarminProfile?.deriveFocusFromSurvey?.(survey) || prev.focus_mode || "health";
    const patch = { onboarding_survey: survey, onboarding_survey_due: false, focus_mode: focus };
    if (st.ufuk && st.ufukDraft) {
      survey.sleep_target_hours = st.ufukDraft.sleep;
      patch.goals = { ...(prev.goals || {}), steps_daily: st.ufukDraft.steps, sleep_target_hours: st.ufukDraft.sleep };
      patch.device_brand = st.ufukDraft.watch || prev.device_brand || "garmin";
      patch.notif_prefs = {
        ...(prev.notif_prefs || {}),
        health: st.ufukDraft.notifHealth,
        challenge: st.ufukDraft.notifChallenge,
      };
    }
    try {
      await persist(patch);
      // Günlük YZ özet saatini ai-insights modülünün kendi akışıyla güncelle (native alarm dahil)
      const t = !st.fresh || window.VitalArcPlan.can("daily_ai") ? CHECKIN_TIME[survey.checkin] : null;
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
        if (steps()[st.step] === key && st.answers?.[key] === v) {
          st.step = Math.min(steps().length - 1, st.step + 1);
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
        const goalMin = window.getUserGoals?.().activeMin || 150;
        const chgA = window.getUserGoals?.().changes?.active;
        tiles.push({ lbl: "Aktif süre · bu hafta", val: `${min} dk`, sub: `Hedef ${chgA > 0 ? "↑ " : chgA < 0 ? "↓ " : ""}${goalMin} dk · %${Math.min(100, Math.round((min / goalMin) * 100))}`, go: "tab:workouts" });
      } else if (g === "weight") {
        const w = Number(s.weight_kg);
        const goalW = window.getUserGoals?.().weightKg;
        const leftW = goalW && Number.isFinite(w) && w > 0 ? Math.round(Math.abs(w - goalW) * 10) / 10 : null;
        const subW = leftW == null ? "Vücut ölçümü ekle" : window.getUserGoals?.().stepDone ? `Basamak tamam · sıradaki ${goalW} kg` : leftW < 0.1 ? `Hedef ${goalW} kg · hedeftesin` : `Hedef ${goalW} kg · ${leftW.toLocaleString("tr-TR")} kg kaldı`;
        tiles.push({ lbl: "Kilo", val: Number.isFinite(w) && w > 0 ? `${w.toFixed(1)} kg` : "—", sub: subW, go: "tab:body" });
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

  // ---------- Faz 4 (v205) — 14. gün hedef memnuniyeti ----------
  // Anket (onboarding_survey.at) 14 günü doldurunca hedef kartının altında tek soru: öneriler hedefe yardımcı oldu mu?
  // Cevap public.goal_feedback'e yazılır (anket turu başına bir kez); "Sonra" 3 gün erteler (yalnız bu cihazda).
  const FB_DUE_MS = 14 * 86400000;
  const FB_SNOOZE_MS = 3 * 86400000;
  const FB_SNOOZE_KEY = "va_goal_fb_snooze";
  const FB_LABELS = ["Hiç", "Az", "Kısmen", "Çok", "Tam olarak"];
  const fb = { key: null, status: "idle", rating: 0, sending: false, last: null };

  function fbSnoozeKey(s) {
    return `${FB_SNOOZE_KEY}:${s?.user_id || st.ctx?.userId || "anon"}`;
  }
  function fbSurveyAt(s) {
    const at = s?.onboarding_survey?.at;
    const t = Date.parse(String(at || ""));
    return Number.isFinite(t) ? { at: String(at), t } : null;
  }
  async function fbCheck(key) {
    const { sb, userId } = st.ctx || {};
    if (!sb || !userId) return;
    fb.status = "loading";
    try {
      const { data, error } = await sb.from("goal_feedback").select("id").eq("user_id", userId).eq("survey_at", key).limit(1);
      if (error) throw error;
      if (fb.key !== key) return;
      fb.status = data && data.length ? "done" : "open";
    } catch (_) {
      if (fb.key === key) fb.status = "error";
    }
    if (fb.last) renderGoalCard(...fb.last);
  }
  function feedbackHtml(prof, s) {
    const sv = fbSurveyAt(s);
    if (!sv || Date.now() - sv.t < FB_DUE_MS) return "";
    if (fb.key !== sv.at) {
      fb.key = sv.at;
      fb.status = "idle";
      fb.rating = 0;
    }
    if (fb.status === "thanks") {
      return `<div class="va-fb is-thanks" role="status">Teşekkürler! Cevabın, önerileri hedeflerine göre iyileştirmemize yardım edecek.</div>`;
    }
    let snoozed = false;
    try {
      snoozed = Date.now() < Number(localStorage.getItem(fbSnoozeKey(s)) || 0);
    } catch (_) {}
    if (snoozed) return "";
    if (fb.status === "idle") {
      fbCheck(sv.at);
      return "";
    }
    if (fb.status !== "open") return "";
    const names = (prof.goals || []).map((g) => GOAL_LABEL[g]).filter(Boolean).join(" · ");
    const days = Math.floor((Date.now() - sv.t) / 86400000);
    return `<div class="va-fb">
      <p class="va-fb-q">${days} gündür hedeflerin: <strong>${esc(names)}</strong>. VitalArc'ın önerileri bu hedeflere yardımcı oldu mu?</p>
      <div class="va-fb-scale" role="radiogroup" aria-label="Memnuniyet">
        ${FB_LABELS.map(
          (l, i) =>
            `<button type="button" class="va-fb-opt${fb.rating === i + 1 ? " is-on" : ""}" role="radio" aria-checked="${fb.rating === i + 1}" data-ob-fb-rate="${i + 1}"><span class="mono">${i + 1}</span><small>${esc(l)}</small></button>`
        ).join("")}
      </div>
      ${
        fb.rating
          ? `<textarea id="va-fb-comment" class="va-fb-comment" maxlength="500" rows="2" placeholder="${fb.rating <= 3 ? "Neyi daha iyi yapalım? (isteğe bağlı)" : "En çok ne işine yaradı? (isteğe bağlı)"}"></textarea>`
          : ""
      }
      <div class="va-fb-actions">
        <button type="button" class="btn btn-sm btn-primary" data-ob-fb-send ${fb.rating && !fb.sending ? "" : "disabled"}>${fb.sending ? "Gönderiliyor…" : "Gönder"}</button>
        <button type="button" class="va-goal-edit" data-ob-fb-snooze>Sonra</button>
      </div>
    </div>`;
  }
  async function fbSend() {
    const { sb, userId } = st.ctx || {};
    const s = settingsNow();
    const sv = fbSurveyAt(s);
    if (!sb || !userId || !sv || !fb.rating || fb.sending) return;
    const comment = String(document.getElementById("va-fb-comment")?.value || "").trim().slice(0, 500) || null;
    fb.sending = true;
    if (fb.last) renderGoalCard(...fb.last);
    try {
      const goals = Array.isArray(s.onboarding_survey?.goals) ? s.onboarding_survey.goals.map(String).slice(0, 6) : [];
      const { error } = await sb.from("goal_feedback").insert({ user_id: userId, survey_at: sv.at, goals, rating: fb.rating, comment });
      if (error && !/duplicate|unique/i.test(String(error.message || ""))) throw error;
      fb.status = "thanks";
      setTimeout(() => {
        if (fb.status === "thanks") {
          fb.status = "done";
          if (fb.last) renderGoalCard(...fb.last);
        }
      }, 6000);
    } catch (e) {
      toast(`Gönderilemedi: ${e?.message || e}`);
    } finally {
      fb.sending = false;
      if (fb.last) renderGoalCard(...fb.last);
    }
  }

  function renderGoalCard(prof, s, state) {
    const el = document.getElementById("home-goal-card");
    if (!el) return;
    fb.last = [prof, s, state];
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
      </div>${feedbackHtml(prof, s)}`;
    el.classList.remove("hidden");
  }

  // ---------- S1 (v203) — "Profilini tamamla" kartı ----------
  // Kayıt artık yalnız 5 alan istiyor; geri kalan profil bilgileri burada, her biri neden gerektiğini söyleyerek istenir.
  // Hesap (ad, e-posta, saat markası) kayıtta tamamlandığı için baştan sayılır. Yönetim paneli kayıt hunisi aynı ölçütü kullanır.
  const PROFILE_DISMISS_KEY = "va_profile_card_snooze";
  const PROFILE_SNOOZE_MS = 3 * 86400000;
  function profileItems(s) {
    const model = String(s.device_model || s.weather_cache?.garmin_device?.name || "").trim();
    const g = String(s.gender || "unspecified");
    return [
      { key: "birth", done: Boolean(s.birth_date), lbl: "Doğum tarihi", why: "Yaş → nabız bölgeleri ve sağlık yaşı", field: "inp-birth-date" },
      { key: "gender", done: g === "female" || g === "male" || g === "other" || Boolean(window.VitalArcFresh?.genderSkipped()), lbl: "Cinsiyet", why: "Tahlil referans aralıkları, kadınlarda döngü takibi", field: "inp-gender" },
      { key: "body", done: s.height_cm != null && s.weight_kg != null, lbl: "Boy & kilo", why: "Boy + kilo → VKİ ve kalori", field: s.height_cm == null ? "inp-height" : "inp-weight" },
      { key: "model", done: Boolean(model), lbl: "Saat modeli", why: "Yalnız saatinin ölçtüğü kartları gösteririz", field: "inp-watch-model" },
    ];
  }
  const ACCOUNT_DONE = 3; // ad, e-posta, saat markası
  function profileCompletion(s) {
    const items = profileItems(s || {});
    const done = items.filter((i) => i.done).length;
    return { items, pct: Math.round(((ACCOUNT_DONE + done) / (ACCOUNT_DONE + items.length)) * 100) };
  }
  function snoozeKey(s) {
    return `${PROFILE_DISMISS_KEY}:${s?.user_id || st.ctx?.userId || "anon"}`;
  }

  // v288 — Kurulum sihirbazı 1. aşama: aynı kart APK'daki kurulum eksiklerini de gösterir (saatin uygulaması Health
  // Connect'e yazmıyor, arka plan okuma izni, pil kısıtı, bildirim izni). Sıra sihirbaz kuralına göre: kaynak satırı
  // bağlandıktan sonra, diğerleri ilk değer görüldükten sonra. Durumu bilinmeyen (köprüsü olmayan) satır gösterilmez ve
  // yüzdeye girmez. Bağlanma adımı ana ekrandaki "Bağlantı bekleniyor" kartında kalır. profileCompletion (kayıt hunisi
  // ölçütü) değişmez; kartın yüzdesi ayrıca hesaplanır.
  let _lastState = null;
  let _lastSettings = null;
  function jsonOf(fn) {
    try {
      const raw = fn?.();
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }
  function setupItems(s, state) {
    const hcB = window.VitalArcHealthConnect;
    if (!hcB) return [];
    const items = [];
    const hcUser = Boolean(window.VitalArcHC?.isHealthConnectUser?.());
    const hasData = (state?.biometrics || []).some((b) => b && (b.sleep_seconds || b.steps || b.rhr));
    const hcSt = hcUser ? jsonOf(() => hcB.getStatusJson?.()) : null;
    const connected = Number(hcSt?.granted_count || 0) > 0;
    const D = window.VitalArcHcDiag;
    const diag = D?.last?.();
    if (hcUser && connected && diag?.types && D?.sourceSilent) {
      const app = D.sourceApp?.(s);
      const name = app?.name || "Saatin uygulaması";
      const silent = D.sourceSilent(D.analyze(diag, s));
      items.push({ key: "source", done: !silent, lbl: `${name} paylaşımını aç`, why: `Uyku, nabız ve adım ${name} uygulamasından Health Connect'e yazılınca gelir` });
    }
    const allGrantedNow = Number(hcSt?.total_permissions || 0) > 0 && Number(hcSt?.granted_count) >= Number(hcSt?.total_permissions);
    if (hcUser && connected && diag?.types && D?.analyze && !allGrantedNow) {
      const missingPerms = D.analyze(diag, s).rows.filter(
        (r) => r.state === "perm" && (r.group === "core" || r.key === "menstruation")
      );
      if (missingPerms.length) {
        const names = missingPerms.map((r) => r.label).join(", ");
        items.push({
          key: "hc_perm",
          done: false,
          lbl: `Eksik Health Connect izni (${names})`,
          why: "Dokun, açılan Health Connect ekranında bu türleri aç",
        });
      }
    }
    if (hcUser && hasData && hcSt && diag && typeof diag.background_granted === "boolean") {
      // Health Connect ayarından dönüşte 12 saatlik kontrolü beklemeden: izin sayısı tamamsa arka plan da verilmiştir.
      const allGranted = Number(hcSt.total_permissions || 0) > 0 && Number(hcSt.granted_count) >= Number(hcSt.total_permissions);
      const direct = typeof hcB.supportsBackgroundRequest === "function";
      items.push({ key: "bg", done: diag.background_granted || allGranted, lbl: "Arka planda okuma izni", why: direct ? "Uygulama kapalıyken de veri gelsin" : "Uygulama kapalıyken de veri gelsin · Health Connect → Uygulama izinleri → VitalArc → Ek erişim" });
    }
    if (hcUser && hasData && typeof hcB.isIgnoringBatteryOptimizations === "function") {
      items.push({ key: "battery", done: Boolean(hcB.isIgnoringBatteryOptimizations()), lbl: "Pil kısıtlamasını kaldır", why: "Gece eşitlemesi ertelenmesin · Pil → Kısıtlanmamış" });
    }
    const sys = jsonOf(() => window.VitalArcApp?.getSystemStatusJson?.());
    if (hasData && sys && Number(sys.sdk) >= 33 && typeof sys.post_notif === "boolean" && typeof window.GarminNativeNotif?.requestNotificationPermission === "function") {
      items.push({ key: "notif", done: sys.post_notif, lbl: "Bildirimlere izin ver", why: "İlaç, tartı ve sabah özeti hatırlatmaları" });
    }
    return items;
  }
  function runSetup(key) {
    const hcB = window.VitalArcHealthConnect;
    if (key === "source") {
      const app = window.VitalArcHcDiag?.sourceApp?.(_lastSettings || settingsNow());
      if (app && typeof hcB?.openSourceApp === "function") hcB.openSourceApp(app.pkg);
      else window.VitalArcHcDiag?.open?.();
    } else if (key === "hc_perm") {
      // v397 — Ara pencere yok: doğrudan Health Connect izin ekranı açılır.
      if (window.VitalArcHC?.requestPermissions) window.VitalArcHC.requestPermissions();
      else window.VitalArcHcDiag?.open?.();
    } else if (key === "bg") {
      if (window.VitalArcHC?.requestBackgroundAccess) window.VitalArcHC.requestBackgroundAccess();
      else hcB?.openHealthConnectSettings?.();
    }
    else if (key === "battery") hcB?.openBatteryOptimizationSettings?.();
    else if (key === "notif") window.GarminNativeNotif?.requestNotificationPermission?.();
  }
  // Ayardan dönünce satırlar canlı durumdan yeniden çizilir; izin sayısı değiştiyse bağlantı kontrolü yenilenir.
  let _seenGranted = null;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !_lastState) return;
    const n = jsonOf(() => window.VitalArcHealthConnect?.getStatusJson?.())?.granted_count;
    const redraw = () => renderProfileCard(settingsNow(), _lastState);
    if (n != null && _seenGranted != null && n !== _seenGranted && window.VitalArcHcDiag?.run) {
      _seenGranted = n;
      window.VitalArcHcDiag.run().then(redraw, redraw);
    } else {
      if (n != null) _seenGranted = n;
      redraw();
    }
  });

  function renderProfileCard(s, state) {
    const el = document.getElementById("home-profile-card");
    if (!el) return;
    if (state) _lastState = state;
    _lastSettings = s || null;
    const { items } = profileCompletion(s || {});
    const setup = setupItems(s || {}, _lastState);
    if (_seenGranted == null) _seenGranted = jsonOf(() => window.VitalArcHealthConnect?.getStatusJson?.())?.granted_count ?? null;
    const all = [...setup, ...items];
    const pct = Math.round(((ACCOUNT_DONE + all.filter((i) => i.done).length) / (ACCOUNT_DONE + all.length)) * 100);
    const setupMissing = setup.filter((i) => !i.done);
    const missing = [...setupMissing, ...items.filter((i) => !i.done)];
    let snoozed = false;
    try {
      snoozed = Date.now() < Number(localStorage.getItem(snoozeKey(s)) || 0);
    } catch (_) {}
    if (!missing.length || snoozed) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    el.innerHTML = `
      <div class="va-goal-head">
        <span class="va-goal-title">${setupMissing.length ? "Kurulumu tamamla" : "Profilini tamamla"}</span>
        <span class="va-goal-names mono">%${esc(pct)}</span>
        <button type="button" class="va-goal-edit" data-ob-profile-snooze>Sonra</button>
      </div>
      <div class="va-prof-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${esc(pct)}" aria-label="Kurulum tamamlanma"><span style="width:${esc(pct)}%"></span></div>
      <div class="va-prof-list">
        ${missing
          .map((i) =>
            i.field
              ? `<button type="button" class="va-prof-item" data-ob-profile-field="${esc(i.field)}">
              <span class="va-prof-txt"><strong>${esc(i.lbl)}</strong><span>${esc(i.why)}</span></span>
              <span class="va-prof-go" aria-hidden="true">Ekle →</span>
            </button>`
              : `<button type="button" class="va-prof-item" data-ob-setup="${esc(i.key)}">
              <span class="va-prof-txt"><strong>${esc(i.lbl)}</strong><span>${esc(i.why)}</span></span>
              <span class="va-prof-go" aria-hidden="true">Aç →</span>
            </button>`
          )
          .join("")}
      </div>`;
    el.classList.remove("hidden");
  }
  // v273 — Profil alanları seçici satırı: kart bağlantısı satıra gider ve seçiciyi açar.
  const PICK_FOR_FIELD = { "inp-birth-date": "birth", "inp-gender": "gender", "inp-height": "height", "inp-weight": "weight" };
  function goProfileField(fieldId) {
    const pick = PICK_FOR_FIELD[fieldId];
    if (pick) {
      window.openMeSettings?.("general");
      setTimeout(() => {
        document.getElementById(`pk-row-${pick}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        window.VitalArcPickers?.open?.(pick);
      }, 300);
      return;
    }
    // v270 — Alanın bulunduğu Ayarlar alt ekranına geçilir (saat modeli artık Cihazlar'da).
    const panel = document.getElementById(fieldId)?.closest('[id^="st-panel-"]');
    if (panel) window.switchSettingsSubTab?.(panel.id.replace("st-panel-", ""));
    document.querySelector('.nav-btn[data-tab="settings"]')?.click();
    setTimeout(() => {
      const f = document.getElementById(fieldId);
      if (!f) return;
      f.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => {
        try {
          f.focus({ preventScroll: true });
        } catch (_) {}
        f.closest(".field")?.classList.add("va-prof-flash");
        setTimeout(() => f.closest(".field")?.classList.remove("va-prof-flash"), 1800);
      }, 380);
    }, 120);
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
    const t = e.target.closest?.(
      "[data-ob-pick],[data-ob-next],[data-ob-back],[data-ob-skip],[data-ob-finish],[data-ob-open],[data-ob-go],[data-ob-more],[data-ob-profile-field],[data-ob-setup],[data-ob-profile-snooze],[data-ob-fb-rate],[data-ob-fb-send],[data-ob-fb-snooze],[data-ob-apk],[data-ob-gate-close],[data-ob-gate-survey],[data-ob-u-steps],[data-ob-u-sleep],[data-ob-u-freq],[data-ob-u-watch]"
    );
    if (!t) return;
    if (t.hasAttribute("data-ob-u-steps") && st.ufukDraft) { st.ufukDraft.steps = Number(t.getAttribute("data-ob-u-steps")) || 10000; return render(); }
    if (t.hasAttribute("data-ob-u-sleep") && st.ufukDraft) { st.ufukDraft.sleep = Number(t.getAttribute("data-ob-u-sleep")) || 7.5; return render(); }
    if (t.hasAttribute("data-ob-u-freq") && st.answers) { st.answers.freq = t.getAttribute("data-ob-u-freq"); return render(); }
    if (t.hasAttribute("data-ob-u-watch") && st.ufukDraft) { st.ufukDraft.watch = t.getAttribute("data-ob-u-watch") || "garmin"; return render(); }
    if (t.hasAttribute("data-ob-apk")) return window.VitalArcUpdater?.openApkDownload?.();
    if (t.hasAttribute("data-ob-gate-close")) return close();
    if (t.hasAttribute("data-ob-gate-survey")) return open();
    if (t.hasAttribute("data-ob-profile-field")) return goProfileField(t.getAttribute("data-ob-profile-field"));
    if (t.hasAttribute("data-ob-setup")) return runSetup(t.getAttribute("data-ob-setup"));
    if (t.hasAttribute("data-ob-fb-rate")) {
      const r = Number(t.getAttribute("data-ob-fb-rate"));
      const prevComment = document.getElementById("va-fb-comment")?.value || "";
      fb.rating = r >= 1 && r <= 5 ? r : 0;
      if (fb.last) renderGoalCard(...fb.last);
      const ta = document.getElementById("va-fb-comment");
      if (ta && prevComment) ta.value = prevComment;
      return;
    }
    if (t.hasAttribute("data-ob-fb-send")) return fbSend();
    if (t.hasAttribute("data-ob-fb-snooze")) {
      try {
        localStorage.setItem(fbSnoozeKey(settingsNow()), String(Date.now() + FB_SNOOZE_MS));
      } catch (_) {}
      if (fb.last) renderGoalCard(...fb.last);
      return;
    }
    if (t.hasAttribute("data-ob-profile-snooze")) {
      try {
        localStorage.setItem(snoozeKey(settingsNow()), String(Date.now() + PROFILE_SNOOZE_MS));
      } catch (_) {}
      return renderProfileCard(settingsNow(), _lastState);
    }
    if (t.hasAttribute("data-ob-pick")) return pick(t.getAttribute("data-ob-pick"), t.getAttribute("data-ob-val"));
    if (t.hasAttribute("data-ob-next")) {
      if (t.disabled) return;
      st.step = Math.min(steps().length - 1, st.step + 1);
      return render();
    }
    if (t.hasAttribute("data-ob-back")) {
      st.step = Math.max(0, st.step - 1);
      return render();
    }
    if (t.hasAttribute("data-ob-skip")) return skip();
    if (t.hasAttribute("data-ob-more")) {
      st.full = true;
      st.step = steps().indexOf("freq");
      return render();
    }
    if (t.hasAttribute("data-ob-finish")) return finish();
    if (t.hasAttribute("data-ob-open")) {
      e.preventDefault();
      const done = Boolean(settingsNow().onboarding_survey);
      return open({ skipIntro: done, full: done });
    }
    if (t.hasAttribute("data-ob-go")) return go(t.getAttribute("data-ob-go"));
  });
  document.addEventListener("change", (e) => {
    const p = e.target?.closest?.("[data-ob-u-perm]");
    if (!p || !st.ufukDraft) return;
    const key = p.getAttribute("data-ob-u-perm");
    if (key === "health") st.ufukDraft.notifHealth = !!p.checked;
    else if (key === "challenge") st.ufukDraft.notifChallenge = !!p.checked;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.getElementById("va-onboarding")?.classList.contains("hidden")) {
      if (st.gate) close();
      else if (steps()[st.step] === "intro") skip();
      else close();
    }
  });

  // app.js her veri yüklemesinden sonra çağırır; yeni hesapta anketi bir kez açar.
  function attach(ctx) {
    if (st.ctx?.userId !== ctx.userId) {
      close();
      st.autoShown = false;
      st.answers = null;
    }
    st.ctx = ctx;
    const s = settingsNow();
    if (!s.deletion_requested_at && !st.autoShown && s.onboarding_survey_due === true && !s.onboarding_survey) {
      st.autoShown = true;
      if (needsAppFirst(s)) openAppGate();
      else open();
    }
  }

  window.VitalArcOnboarding = { attach, open, close, renderGoalCard, renderProfileCard, profileCompletion };
})();
