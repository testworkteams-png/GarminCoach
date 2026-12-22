/* v235 — Ayarlar › Bildirimler › Hatırlatıcılar: tansiyon ölçümü ve "Erken yat".
 * Android APK'da Capacitor LocalNotifications (tansiyon doktor planıyla aynı kalıp: mutlak saat + allowWhileIdle).
 * Tercihler cihazda, kullanıcıya özel localStorage'da (vitalarc_reminders_<uid>); bildirimler zaten cihaza bağlıdır.
 * Kurulum her veri yüklemesinde (loadAllData sonu), tansiyon kaydından sonra ve ayar değişince yenilenir:
 *  - Tansiyon: önümüzdeki 14 gün, sabah/akşam; o dilimde ölçüm varsa o hatırlatıcı kurulmaz; doktor planı
 *    sürerken genel hatırlatıcı kurulmaz (planın kendi hatırlatıcıları var).
 *  - Erken yat: bugünün uykusu 6 saatten kısa ya da uyku puanı 60'ın altındaysa bu akşam tek bildirim.
 * id blokları: tansiyon 304200–304229, erken yat 304300.
 * v541 — Tansiyon takvimi (sıklık, saatler) ve tartı planı tek kayıttadır: care() (aşağıda "Takip takvimi"). Bu
 *  depodaki bp_m/bp_e/bp_days yalnız eski sürüme dönülürse diye yazılan kopyadır; bp_on ve bed_* burada geçerlidir.
 * v236 — Aynı ekrandaki bildirim türü anahtarları (`data-notif-pref`): athlete_settings.notif_prefs (jsonb) — sunucu
 * kapalı türün push'unu göndermez (workout, reports, health, new_reading).
 */
(function () {
  "use strict";

  const BP_BASE = 304200;
  const BP_SLOTS = 30;
  const BED_ID = 304300;
  const DAYS_AHEAD = 14;
  const DEFAULTS = { bp_on: false, bp_m: "08:00", bp_e: "21:00", bp_days: "daily", bed_on: false, bed_time: "22:45" };
  const PLAN_WEEKDAYS = new Set([1, 3, 5]); // Pzt, Çar, Cum

  const deps = { getAuth: () => state.auth, getBiometrics: () => [], todayIso: () => getIstanbulTodayIso(), getSettings: () => state.settings, sb: null, toast: null };
  let _listener = false;

  const ln = () => window.Capacitor?.Plugins?.LocalNotifications || null;
  const uid = () => deps.getAuth?.()?.userId || "";
  const key = () => `vitalarc_reminders_${uid()}`;

  function load() {
    try {
      return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(key()) || "null") || {}) };
    } catch (_) {
      return { ...DEFAULTS };
    }
  }
  function save(p) {
    try {
      localStorage.setItem(key(), JSON.stringify(p));
    } catch (_) {}
  }

  // Cihaz saatine göre (alarm telefonun saatinde çalar) gün + "HH:MM" → Date
  function at(base, hhmm, addDays = 0) {
    const [h, m] = String(hhmm || "00:00").split(":").map((x) => Number(x) || 0);
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + addDays, h, m, 0, 0);
  }
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // Ölçüm dilimi (doktor planıyla aynı): 04–12 sabah, 17–04 akşam (00–04 önceki günün akşamı).
  function measuredSlots() {
    const set = new Set();
    (window.VitalArcCardio?.getBpLogs?.() || []).forEach((r) => {
      const ms = Date.parse(r?.measured_at);
      if (!Number.isFinite(ms)) return;
      const d = new Date(ms);
      const h = d.getHours();
      if (h < 4) set.add(`${dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1))}|E`);
      else if (h < 12) set.add(`${dayKey(d)}|M`);
      else if (h >= 17) set.add(`${dayKey(d)}|E`);
    });
    return set;
  }

  function lowSleepToday() {
    const today = deps.todayIso?.();
    const row = (deps.getBiometrics?.() || []).find((b) => String(b?.log_date || "").slice(0, 10) === today);
    if (!row) return null;
    const sec = Number(row.sleep_seconds);
    const score = row.sleep_score == null ? null : Number(row.sleep_score);
    const short = Number.isFinite(sec) && sec > 0 && sec < 6 * 3600;
    const lowScore = Number.isFinite(score) && score > 0 && score < 60;
    if (!short && !lowScore) return null;
    const hm = Number.isFinite(sec) && sec > 0 ? `${Math.floor(sec / 3600)} sa ${Math.round((sec % 3600) / 60)} dk` : "";
    return { hm, score: Number.isFinite(score) ? score : null };
  }

  function attachListener() {
    const L = ln();
    if (_listener || !L?.addListener) return;
    _listener = true;
    try {
      L.addListener("localNotificationActionPerformed", (a) => {
        const kind = a?.notification?.extra?.kind;
        if (kind === "bp_reminder") window.focusHomeMetric?.("bp");
        else if (kind === "bed_reminder") window.openProfileTab?.("dashboard");
      });
    } catch (_) {}
  }

  async function cancelAll() {
    const L = ln();
    if (!L) return;
    try {
      const ids = Array.from({ length: BP_SLOTS }, (_, i) => ({ id: BP_BASE + i }));
      ids.push({ id: BED_ID });
      await L.cancel({ notifications: ids });
    } catch (_) {}
  }

  let _lastStatus = "";
  async function sync() {
    if (window.VitalArcFresh?.active()) return FreshReminders.sync();
    const p = load();
    const L = ln();
    if (!L || !uid()) {
      _lastStatus = L ? "" : "web";
      renderHint();
      return { ok: false, reason: _lastStatus || "auth" };
    }
    attachListener();
    await cancelAll();
    if (!p.bp_on && !p.bed_on) {
      _lastStatus = "off";
      renderHint();
      return { ok: true, count: 0 };
    }
    try {
      const perm = await L.requestPermissions?.().catch(() => null);
      if (perm && perm.display && perm.display !== "granted") {
        _lastStatus = "perm";
        renderHint();
        return { ok: false, reason: "perm" };
      }
    } catch (_) {}

    const now = new Date();
    const list = [];
    let bpSkippedForPlan = false;
    if (p.bp_on) {
      const plan = window.VitalArcBpDoctor?.loadPlan?.();
      const planStart = plan?.start && !plan.remote ? Date.parse(`${plan.start}T00:00:00`) : 0;
      const planEnd = planStart ? planStart + 7 * 86400000 : 0;
      const done = measuredSlots();
      let n = 0;
      for (let i = 0; i < DAYS_AHEAD && n < BP_SLOTS; i++) {
        const day = at(now, "00:00", i);
        if (p.bp_days === "3pw" && !PLAN_WEEKDAYS.has(day.getDay())) continue;
        if (planStart && day.getTime() >= planStart && day.getTime() < planEnd) {
          bpSkippedForPlan = true;
          continue;
        }
        [
          ["M", p.bp_m, "Sabah tansiyon ölçümü", "İlaç ve kahvaltıdan önce: 5 dk otur, 1 dk arayla 2 ölçüm al."],
          ["E", p.bp_e, "Akşam tansiyon ölçümü", "Yatmadan önce: 5 dk otur, 1 dk arayla 2 ölçüm al."],
        ].forEach(([slot, hhmm, title, body]) => {
          const when = at(now, hhmm, i);
          if (n >= BP_SLOTS || when.getTime() <= now.getTime() + 60000 || done.has(`${dayKey(day)}|${slot}`)) return;
          list.push({ id: BP_BASE + n++, title, body, schedule: { at: when, allowWhileIdle: true }, extra: { kind: "bp_reminder", slot } });
        });
      }
    }
    let bedSet = false;
    let bedPassed = false;
    if (p.bed_on) {
      const low = lowSleepToday();
      const when = at(now, p.bed_time, 0);
      bedPassed = Boolean(low) && when.getTime() <= now.getTime() + 60000;
      if (low && !bedPassed) {
        const why = low.hm ? `Dün gece ${low.hm} uyudun` : `Uyku puanın ${low.score}`;
        list.push({
          id: BED_ID,
          title: "Bu akşam erken yat",
          body: `${why}. Bu gece erken yatmak yarınki hazırlığını toparlar.`,
          schedule: { at: when, allowWhileIdle: true },
          extra: { kind: "bed_reminder" },
        });
        bedSet = true;
      }
    }
    try {
      if (list.length) await L.schedule({ notifications: list });
    } catch (e) {
      _lastStatus = "error";
      renderHint();
      return { ok: false, reason: String(e?.message || e) };
    }
    _lastStatus = { bp: list.filter((x) => x.extra.kind === "bp_reminder").length, bed: bedSet, bedPassed, plan: bpSkippedForPlan };
    renderHint();
    return { ok: true, count: list.length, list };
  }

  // ---- Ayarlar satırları ----
  function renderForm() {
    const p = load();
    const bp = care().bp;
    const set = (id, v, prop = "value") => {
      const el = document.getElementById(id);
      if (el) el[prop] = v;
    };
    set("toggle-bp-reminder", p.bp_on, "checked");
    set("inp-bp-rem-m", bp.m);
    set("inp-bp-rem-e", bp.e);
    set("bp-freq", bp.interval ? String(bp.interval) : bp.days);
    set("bp-freq", false, "disabled");
    set("toggle-bed-reminder", p.bed_on, "checked");
    set("inp-bed-time", p.bed_time);
    document.getElementById("bp-reminder-options")?.classList.toggle("is-off", !p.bp_on);
    document.getElementById("bed-reminder-options")?.classList.toggle("is-off", !p.bed_on);
    renderHint();
  }

  function renderHint() {
    const el = document.getElementById("rem-extra-hint");
    if (!el) return;
    const p = load();
    const s = _lastStatus;
    let txt = "";
    if (!ln()) txt = "Tansiyon ve Erken yat hatırlatıcıları yalnız Android uygulamasında çalışır.";
    else if (s === "perm") txt = "Bildirim izni verilmedi; telefon ayarlarından VitalArc bildirimlerini aç.";
    else if (s === "error") txt = "Hatırlatıcılar kurulamadı; uygulamayı yeniden açınca tekrar denenecek.";
    else if (s && typeof s === "object") {
      const parts = [];
      if (p.bp_on) parts.push(s.plan && !s.bp ? "Tansiyon: doktor ölçüm planı sürüyor, onun hatırlatıcıları geçerli" : `Tansiyon: önümüzdeki 14 gün için ${s.bp} hatırlatıcı kurulu (ölçtüğün dilim${s.plan ? " ve doktor planı günleri" : ""} atlanır)`);
      if (p.bed_on)
        parts.push(
          s.bed
            ? `Erken yat: bu akşam ${p.bed_time}'te hatırlatılacak`
            : s.bedPassed
              ? "Erken yat: bugün uykun kısaydı ama hatırlatma saati geçti"
              : "Erken yat: bugünkü uykun yeterli ya da henüz gelmedi, bu akşam hatırlatma yok"
        );
      txt = parts.join(" · ");
    }
    el.textContent = txt;
    el.classList.toggle("hidden", !txt);
  }

  // ---- Takip takvimi (v528) ----
  // "Bugünün planı" kartı her cihazda aynı takvimi göstersin diye doktor ölçüm planı, tansiyon ve tartı günleri
  // athlete_settings.notif_prefs.care içinde de tutulur: { plan|bp|scale: { at, v } }, parça başına yeni olan geçerlidir.
  // v541 — Tansiyon ve tartı bildirimleri, ayar ekranı ve kart aynı kaydı okur (tek doğru kaynak).
  // Tansiyon anahtarı ve doktor planı bildirimi cihaza bağlı kalır: başka cihazdan gelen doktor planı `remote` işaretlidir, bu telefonda alarm kurmaz.
  const CARE_PARTS = ["plan", "bp", "scale"];
  const careKey = () => `vitalarc_care_${uid()}`;
  const freshPrefs = () => {
    try {
      return JSON.parse(localStorage.getItem(`va_fresh_reminders_${uid()}`) || "{}") || {};
    } catch (_) {
      return {};
    }
  };
  function careStore() {
    try {
      return JSON.parse(localStorage.getItem(careKey()) || "{}") || {};
    } catch (_) {
      return {};
    }
  }
  function newerCare(a, b) {
    const out = {};
    CARE_PARTS.forEach((k) => {
      const x = a?.[k];
      const y = b?.[k];
      const v = (Number(y?.at) || 0) > (Number(x?.at) || 0) ? y : x;
      if (v) out[k] = v;
    });
    return out;
  }
  function localCare(part) {
    const f = freshPrefs();
    if (part === "plan") {
      const p = window.VitalArcBpDoctor?.loadPlan?.();
      return p ? { start: p.start, m: p.m, e: p.e, created: p.created } : null;
    }
    if (part === "bp") {
      const p = load();
      return { on: p.bp_on, m: p.bp_m, e: p.bp_e, days: p.bp_days, interval: Number(f.interval) || 0, anchor: f.anchor || null };
    }
    return { scale: f.scale || "auto", period: f.period || "3", start: f.start || null, days: Array.isArray(f.days) ? f.days : [1, 3, 5] };
  }
  function care() {
    const c = newerCare(careStore(), deps.getSettings?.()?.notif_prefs?.care);
    const out = Object.fromEntries(CARE_PARTS.map((k) => [k, c[k] ? c[k].v : localCare(k)]));
    if (load().bp_on) out.bp = { ...out.bp, on: true }; // bu telefonda çalıyorsa kartta da görünür
    return out;
  }
  // v540 ve öncesi kendi depolarını okur; eski sürüme dönülürse seçim kaybolmasın diye kopya yazılır.
  function mirrorCare() {
    const { bp, scale } = care();
    save({ ...load(), bp_m: bp.m, bp_e: bp.e, bp_days: bp.days });
    try {
      localStorage.setItem(`va_fresh_reminders_${uid()}`, JSON.stringify({
        ...freshPrefs(), interval: String(bp.interval || 0), anchor: bp.anchor || undefined,
        scale: scale.scale, period: scale.period, start: scale.start || undefined, days: scale.days,
      }));
    } catch (_) {}
  }

  let _carePush = Promise.resolve();
  function pushCare() {
    const id = uid();
    if (!id || !deps.sb) return _carePush;
    _carePush = _carePush
      .then(async () => {
        if (uid() !== id) return;
        const table = () => deps.sb.from("athlete_settings");
        // Başka cihazın tercihleri ezilmesin diye yazmadan önce güncel satır okunur.
        const { data, error } = await table().select("notif_prefs").eq("user_id", id).maybeSingle();
        if (error || !data || uid() !== id) return;
        const next = { ...(data.notif_prefs || {}), care: newerCare(careStore(), data.notif_prefs?.care) };
        const res = await table().update({ notif_prefs: next }).eq("user_id", id);
        const s = deps.getSettings?.();
        if (!res.error && s && uid() === id) s.notif_prefs = next;
      })
      .catch(() => {}); // yazılamazsa sonraki açılışta yeniden denenir (yerel kayıt daha yeni)
    return _carePush;
  }
  function saveCare(part, patch) {
    if (!uid()) return _carePush;
    const v = patch ? { ...care()[part], ...patch } : localCare(part);
    // Başka cihazın saati ileriyse de burada yapılan son seçim geçerli olsun.
    const prev = newerCare(careStore(), deps.getSettings?.()?.notif_prefs?.care)[part];
    const at = Math.max(Date.now(), (Number(prev?.at) || 0) + 1);
    try {
      localStorage.setItem(careKey(), JSON.stringify({ ...careStore(), [part]: { at, v } }));
    } catch (_) {}
    if (patch) mirrorCare();
    window.VitalArcTodaySteps?.render?.();
    return pushCare();
  }
  function syncCare() {
    if (!uid()) return;
    const mine = careStore();
    const server = deps.getSettings?.()?.notif_prefs?.care || {};
    const set = { plan: Boolean(localCare("plan")), bp: load().bp_on, scale: localCare("scale").scale !== "auto" };
    CARE_PARTS.forEach((k) => {
      if (!mine[k] && !server[k] && set[k]) mine[k] = { at: Date.now(), v: localCare(k) }; // önceki sürümden kalan yerel ayar
    });
    const merged = newerCare(mine, server);
    if (merged.plan && merged.plan !== mine.plan) window.VitalArcBpDoctor?.adoptPlan?.(merged.plan.v);
    try {
      localStorage.setItem(careKey(), JSON.stringify(merged));
    } catch (_) {}
    if (merged.bp || merged.scale) mirrorCare();
    if (CARE_PARTS.some((k) => (merged[k]?.at || 0) > (server[k]?.at || 0))) pushCare();
    window.VitalArcTodaySteps?.render?.();
  }

  function onFormChange(field) {
    const { id, value, checked } = field;
    // Yalnız değişen alan yazılır; başka cihazdan gelen saat ve sıklık ekrandaki eski değerle ezilmez.
    if (id === "toggle-bp-reminder") {
      save({ ...load(), bp_on: checked });
      saveCare("bp", { on: checked });
    } else if (id === "inp-bp-rem-m") saveCare("bp", { m: value || DEFAULTS.bp_m });
    else if (id === "inp-bp-rem-e") saveCare("bp", { e: value || DEFAULTS.bp_e });
    else if (id === "bp-freq") saveCare("bp", Number(value) ? { interval: Number(value), anchor: deps.todayIso() } : { interval: 0, days: value });
    else if (id === "toggle-bed-reminder") save({ ...load(), bed_on: checked });
    else save({ ...load(), bed_time: value || DEFAULTS.bed_time });
    renderForm();
    sync();
  }

  // ---- Bildirim türleri (sunucu push'u) ----
  function renderNotifPrefs() {
    const prefs = deps.getSettings?.()?.notif_prefs || {};
    document.querySelectorAll("[data-notif-pref]").forEach((el) => {
      el.checked = prefs[el.getAttribute("data-notif-pref")] !== false;
    });
  }

  async function onNotifPrefChange(el) {
    const s = deps.getSettings?.();
    const id = uid();
    if (!s || !id || !deps.sb) return;
    const prev = { ...(s.notif_prefs || {}) };
    const next = { ...prev, [el.getAttribute("data-notif-pref")]: Boolean(el.checked) };
    s.notif_prefs = next;
    const { error } = await deps.sb.from("athlete_settings").update({ notif_prefs: next }).eq("user_id", id);
    if (error) {
      s.notif_prefs = prev;
      deps.toast?.("Bildirim tercihi kaydedilemedi, tekrar dene.");
    }
    renderNotifPrefs(); // v297 — aynı tercihin başka ekrandaki anahtarı (ör. Mücadele grup ayarları) eşit kalsın
  }

  document.addEventListener("change", (ev) => {
    if (ev.target?.closest?.("[data-rem-field]")) onFormChange(ev.target);
    else if (ev.target?.matches?.("[data-notif-pref]")) onNotifPrefChange(ev.target);
  });

  function init(next) {
    Object.assign(deps, next || {});
    syncCare();
    renderForm();
    renderNotifPrefs();
    sync();
  }

  const notifPref = (key) => deps.getSettings?.()?.notif_prefs?.[key] !== false;
  window.VitalArcReminders = { init, sync, cancelAll, renderForm, load, notifPref, care, saveCare };
})();
