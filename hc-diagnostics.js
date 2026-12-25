// v192 — Health Connect bağlantı kontrolü. APK v1.0.39+ `diagnoseAsync` her veri türü için VitalArc okuma iznini, son 30 günde
// Health Connect'teki kayıt sayısını ve kaydı yazan uygulamaları döndürür. Bu modül sonucu kullanıcıya "neden gelmiyor"
// sorusunun cevabı olarak gösterir (izin yok / kaynak uygulama Health Connect'e yazmıyor / Health Connect'te var ama
// VitalArc'a gelmedi / saat bu veriyi sağlamıyor), sonucu `athlete_settings.hc_diagnostics`'e yazar (yönetici paneli okur)
// ve 12 saatte bir sessizce tekrarlar.
(function () {
  "use strict";

  // [anahtar, etiket, grup, saat yeteneği anahtarı]
  // grup: core = saatten beklenen temel veri, watch = saat destekliyorsa, opt = isteğe bağlı (tartı, tansiyon aleti, döngü)
  const TYPES = [
    ["sleep", "Uyku", "core", null],
    ["heart_rate", "Nabız", "core", null],
    ["resting_hr", "Dinlenik nabız", "core", null],
    ["steps", "Adım", "core", null],
    ["exercise", "Antrenman", "core", null],
    ["hrv", "HRV", "watch", "hrv"],
    ["spo2", "SpO₂", "watch", "spo2"],
    ["respiration", "Solunum", "watch", "respiration"],
    ["vo2max", "VO₂ maks", "watch", "vo2_max"],
    ["skin_temp", "Cilt ısısı", "watch", "skin_temp"],
    ["blood_pressure", "Tansiyon", "opt", null],
    ["weight", "Kilo", "opt", null],
    ["body_fat", "Yağ oranı", "opt", null],
    ["menstruation", "Regl", "opt", null],
    ["speed", "Antrenman hızı", "opt", null],
    ["power", "Antrenman gücü", "opt", null],
    // Rota izni istek penceresinden verilemez. Sonda durur ki öncelik kartı öteki eksik izinlerin önünü kesmesin.
    ["exercise_routes", "Antrenman rotaları", "opt", null],
  ];
  const AUTO_MS = 12 * 3600 * 1000;
  const _pending = new Map();
  let _seq = 0;
  let _running = null;
  let _last = null;

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const C = () => window.VitalArcCardio || {};
  const HC = () => window.VitalArcHC || {};

  function settings() {
    return HC().getSettings?.() || {};
  }
  function uid() {
    return HC().getAuth?.()?.userId || C().getAuth?.()?.userId || "";
  }
  function supported() {
    return typeof window.VitalArcHealthConnect?.diagnoseAsync === "function";
  }
  function lsKey() {
    return `vitalarc_hc_diag_${uid()}`;
  }
  function loadLast() {
    if (_last) return _last;
    try {
      _last = JSON.parse(localStorage.getItem(lsKey()) || "null");
    } catch (_) {
      _last = null;
    }
    if (!_last && settings().hc_diagnostics) _last = settings().hc_diagnostics;
    return _last;
  }

  // Kaynak paket → okunur ad (cihaz kataloğu, sonra Health Connect kaynak etiketleri, sonra paket adı).
  function appName(pkg) {
    const l = HC().sourceLabel?.(pkg);
    if (l && l !== pkg) return l;
    const m = C().matchDevice?.(pkg);
    return m?.brand || pkg;
  }

  function watchAppName(s) {
    const b = String(s?.device_brand || "").toLowerCase();
    if (b === "samsung") return "Samsung Health";
    if (b === "fitbit") return "Fitbit / Google Health";
    return "saatinin uygulaması";
  }

  // v287 — Kurulum rehberi: izin verildiği hâlde temel türlerin hiçbiri Health Connect'te yoksa sorun saatin
  // uygulamasındaki Health Connect paylaşımıdır (saha testi 2026-12-11). Uygulamayı açan satır APK v1.0.58+ ister.
  const SOURCE_APP = {
    fitbit: { pkg: "com.fitbit.FitbitMobile", name: "Fitbit", path: "Profil → Ayarlar → Health Connect → paylaşımı aç ve tüm veri türlerini seç" },
    samsung: { pkg: "com.sec.android.app.shealth", name: "Samsung Health", path: "Ayarlar → Health Connect → İzinler → Tümüne izin ver" },
  };
  function sourceApp(s) {
    return SOURCE_APP[String(s?.device_brand || "").toLowerCase()] || null;
  }
  function sourceSilent(a) {
    const core = a.rows.filter((r) => r.group === "core");
    return core.length > 0 && core.every((r) => r.state === "nodata");
  }
  function sourceBlockHtml(s) {
    const app = sourceApp(s);
    const name = app?.name || watchAppName(s);
    const canOpen = app && typeof window.VitalArcHealthConnect?.openSourceApp === "function";
    return `<div class="hcd-sum is-warn">${esc(name)} henüz Health Connect'e veri yazmıyor</div>
      <div class="ecg-sheet-note">VitalArc'ın izinleri tamam; uyku, nabız ve adım ${esc(name)} uygulamasından Health Connect'e yazılınca gelir.${
        app ? ` ${esc(name)} → ${esc(app.path)}. Sonra buraya dönüp "Şimdi eşitle"ye bas.` : ""
      }</div>
      ${
        canOpen
          ? `<div class="quick-actions-list"><button type="button" class="quick-action-item" data-hcd-act="source">
          <div class="quick-action-body"><strong>${esc(name)} uygulamasını aç</strong><span>Health Connect paylaşımını orada aç</span></div>
          <span class="quick-action-chevron" aria-hidden="true">›</span>
        </button></div>`
          : ""
      }`;
  }

  // ---- Native çağrı ----
  function runNative() {
    if (!supported()) return Promise.reject(new Error("unsupported"));
    const cbId = `hcd_${Date.now()}_${++_seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        _pending.delete(cbId);
        reject(new Error("Health Connect kontrolü zaman aşımına uğradı (45 sn)."));
      }, 45000);
      _pending.set(cbId, { resolve, reject, timer });
      try {
        window.VitalArcHealthConnect.diagnoseAsync(cbId);
      } catch (e) {
        clearTimeout(timer);
        _pending.delete(cbId);
        reject(e);
      }
    });
  }

  function onNativeDiagResult(cbId, json, err) {
    const p = _pending.get(cbId);
    if (!p) return;
    _pending.delete(cbId);
    clearTimeout(p.timer);
    if (err) return p.reject(new Error(err));
    try {
      p.resolve(typeof json === "string" ? JSON.parse(json) : json);
    } catch (_) {
      p.reject(new Error("Kontrol sonucu okunamadı."));
    }
  }

  async function run() {
    if (_running) return _running;
    _running = (async () => {
      const d = await runNative();
      const apk = HC().getInstalledApkName?.() || null;
      // v193 — Ana saati Health Connect olmayan (ölçüm cihazı) kullanıcıda yalnız tansiyon / tartı türleri değerlendirilir.
      const scope = HC().isHealthConnectUser?.() ? "full" : "accessory";
      const kinds = scope === "accessory" ? HC().accessoryKinds?.() || [] : null;
      const diag = { ...d, apk, scope, ...(kinds ? { kinds } : {}) };
      _last = diag;
      try {
        localStorage.setItem(lsKey(), JSON.stringify(diag));
      } catch (_) {}
      const sb = C().getSb?.();
      const id = uid();
      if (sb && id) {
        try {
          await sb.from("athlete_settings").update({ hc_diagnostics: diag }).eq("user_id", id);
        } catch (_) {}
      }
      renderSummary();
      // İzin verilip dönülünce açık duran kontrol penceresi de yenilenir; düğme sıradaki eksik türe geçer.
      if (document.querySelector("#ecg-sheet.open .hcd-list")) C().openSheet?.(`${sheetHead()}${resultHtml(diag)}`);
      return diag;
    })();
    try {
      return await _running;
    } finally {
      _running = null;
    }
  }

  // v581 — Yetenek listesinde kapalı başlayan ama Fitbit'in yazdığı sahada görülen türler. İzin kapalıysa neden saat değil izindir.
  const FITBIT_WRITES = ["hrv", "respiration", "skin_temp"];

  // ---- Değerlendirme ----
  // Dönen satır: { key, label, group, state, title, hint, sources }
  // state: ok | perm | nodata | notsynced | unsupported | error | skip
  function analyze(diag, s, opts) {
    s = s || {};
    const caps = s.device_capabilities || {};
    const female = String(s.gender || "").toLowerCase() === "female";
    const bpLogs = (opts && opts.bpLogs) || null;
    const rows = [];
    const types = diag?.types || {};
    const kinds = Array.isArray(diag?.kinds) ? diag.kinds : ["blood_pressure", "body"];
    const ACC = [...(kinds.includes("blood_pressure") ? ["blood_pressure"] : []), ...(kinds.includes("body") ? ["weight", "body_fat"] : [])];
    TYPES.forEach(([key, label, group, cap]) => {
      const t = types[key];
      if (!t) return;
      if (diag?.scope === "accessory" && !ACC.includes(key)) return;
      if (key === "menstruation" && !female && !(t.count > 0)) return;
      // Hız ve gücü yazdığı bilinen tek uygulama Samsung Health. Ötekilerde veri görülmedikçe izin istenmez.
      if ((key === "speed" || key === "power") && String(s.device_brand || "").toLowerCase() !== "samsung" && !(t.count > 0)) return;
      const srcs = Object.entries(t.origins || {})
        .sort((a, b) => b[1] - a[1])
        .map(([pkg, n]) => ({ pkg, name: appName(pkg), n }));
      const row = { key, label, group, sources: srcs, count: t.count || 0, more: Boolean(t.more) };
      const permFirst = !t.granted && String(s.device_brand || "").toLowerCase() === "fitbit" && FITBIT_WRITES.includes(key);
      const capOff = group === "watch" && cap && caps[cap] === false && !(t.count > 0) && !permFirst;
      if (capOff) {
        row.state = "unsupported";
        row.title = "Saatin bu veriyi sağlamıyor";
        row.hint = "";
      } else if (t.error) {
        row.state = "error";
        row.title = "Okunamadı";
        row.hint = String(t.error);
      } else if (!t.granted) {
        row.state = "perm";
        row.title = "VitalArc'ın okuma izni yok";
        row.hint = "\"İzinleri güncelle\"ye bas ve Health Connect ekranında bu veri türünü aç.";
      } else if (!t.count) {
        if (key === "resting_hr" && types.heart_rate?.count > 0) {
          // v312 — Samsung Health dinlenik nabız kaydı yazmaz (izin listesinde böyle bir seçenek yok); APK gece nabzından hesaplar.
          row.state = "ok";
          row.title = "Gece nabzından hesaplanıyor";
          row.hint = `${watchAppName(s)} dinlenik nabzı Health Connect'e paylaşmıyor; VitalArc bunu gece nabzından kendisi hesaplıyor. Yapman gereken bir şey yok.`;
        } else if (group === "watch" && cap && caps[cap] === false) {
          row.state = "unsupported";
          row.title = "Saatin bu veriyi sağlamıyor";
          row.hint = "";
        } else if (group === "opt") {
          row.state = "nodata";
          row.title = "Health Connect'te veri yok (son 30 gün)";
          row.hint =
            key === "blood_pressure"
              ? "Tansiyon aleti kullanıyorsan, aletin uygulamasının (OMRON connect, Withings…) ayarlarından Health Connect'e yazmayı aç. Saatinin tansiyon ölçümü Health Connect'e gitmiyorsa ekran görüntüsünden ekleyebilirsin."
              : key === "weight" || key === "body_fat"
              ? "Akıllı tartı kullanıyorsan, tartının uygulamasında Health Connect paylaşımını aç. Kullanmıyorsan sorun değil."
              : "Kullanmıyorsan sorun değil.";
        } else {
          row.state = "nodata";
          row.title = "Health Connect'te veri yok (son 30 gün)";
          row.hint = `${watchAppName(s)} bu veriyi Health Connect'e yazmıyor. ${watchAppName(s)} → Health Connect izinlerinden "${label}" yazmayı aç.`;
        }
      } else if (key === "blood_pressure" && Array.isArray(bpLogs)) {
        const since = Date.now() - 30 * 86400000;
        const got = bpLogs.filter((r) => r.source === "health_connect" && Date.parse(r.measured_at) >= since).length;
        if (!got) {
          row.state = "notsynced";
          row.title = "Health Connect'te var, VitalArc'a gelmedi";
          row.hint = "\"Şimdi eşitle\"ye bas; 14 günlük eşitleme tansiyonu son 180 günden okur.";
        } else {
          row.state = "ok";
          row.title = `${got} ölçüm alındı`;
        }
      } else {
        row.state = "ok";
        row.title = `${row.count}${row.more ? "+" : ""} kayıt`;
      }
      rows.push(row);
    });
    const order = { perm: 0, notsynced: 1, error: 2, nodata: 3, unsupported: 4, ok: 5 };
    // Ölçüm cihazı kapsamında kullanıcı bu türleri bilerek bağladığı için "veri yok" da sorundur.
    const accScope = diag?.scope === "accessory";
    const problems = rows.filter((r) => r.state === "perm" || r.state === "notsynced" || r.state === "error" || (r.state === "nodata" && (r.group !== "opt" || accScope)));
    return { rows: rows.sort((a, b) => (order[a.state] - order[b.state]) || 0), problems };
  }

  // ---- Arayüz ----
  const STATE_TONE = { ok: "ok", perm: "warn", notsynced: "warn", error: "warn", nodata: "info", unsupported: "muted" };
  const STATE_ICON = { ok: "✓", perm: "!", notsynced: "↻", error: "!", nodata: "–", unsupported: "·" };

  function fmtAgo(ms) {
    const m = Math.round((Date.now() - Number(ms)) / 60000);
    if (!Number.isFinite(m)) return "";
    if (m < 2) return "az önce";
    if (m < 60) return `${m} dk önce`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} sa önce`;
    return `${Math.round(h / 24)} gün önce`;
  }

  function rowsHtml(a) {
    return a.rows
      .map((r) => {
        const tone = r.state === "nodata" && r.group !== "opt" ? "warn" : STATE_TONE[r.state] || "info";
        const src = r.sources.length ? r.sources.map((x) => `${x.name} · ${x.n}`).join(", ") : "";
        return `<div class="hcd-row is-${tone}">
          <span class="hcd-ic" aria-hidden="true">${STATE_ICON[r.state] || "·"}</span>
          <div class="hcd-main">
            <div class="hcd-line"><strong>${esc(r.label)}</strong><span class="hcd-state">${esc(r.title)}</span></div>
            ${src ? `<div class="hcd-src">Kaynak: ${esc(src)}</div>` : ""}
            ${r.hint ? `<div class="hcd-hint">${esc(r.hint)}</div>` : ""}
          </div>
        </div>`;
      })
      .join("");
  }

  function resultHtml(diag) {
    const a = analyze(diag, settings(), { bpLogs: C().getBpLogs?.() || null });
    const okN = a.rows.filter((r) => r.state === "ok").length;
    const head = a.problems.length
      ? `<div class="hcd-sum is-warn">${a.problems.length} veri türünde sorun var · ${okN} tür geliyor</div>`
      : `<div class="hcd-sum is-ok">Bağlantı sorunsuz · ${okN} veri türü geliyor</div>`;
    const needPerm = a.rows.some((r) => r.state === "perm");
    const needSync = a.rows.some((r) => r.state === "notsynced");
    const first = a.rows.find(row=>a.problems.includes(row));
    const next = first?.state==="perm" ? ["perm","İzinleri güncelle"] : first?.state==="notsynced" ? ["sync","Şimdi eşitle"] :
      first?.state==="nodata" ? ["settings","Health Connect ayarları"] : ["rerun","Tekrar kontrol et"];
    const priority = first ? `<div class="fm-card" data-hc-priority>
      <b>${esc(first.label)} · ${esc(first.title)}</b><p>${esc(first.hint)}</p>
      <button type="button" class="btn" data-hcd-act="${next[0]}" data-hcd-keys="${esc(first.key)}">${next[1]}</button></div>` : "";
    return `${priority}${sourceSilent(a) ? sourceBlockHtml(settings()) : ""}${head}
      <div class="hcd-list">${rowsHtml(a)}</div>
      <div class="ecg-sheet-note">Son 30 gün, Health Connect'teki kayıtlar · kontrol ${esc(fmtAgo(diag.at))}. Health Connect başka uygulamaların yazma iznini göstermez; "veri yok" görünüyorsa kaynak uygulamanın paylaşımını kontrol et.</div>
      <div class="ecg-sheet-actions hcd-actions">
        <button type="button" class="btn btn-sm${needPerm ? " btn-primary" : ""}" data-hcd-act="perm">İzinleri güncelle</button>
        <button type="button" class="btn btn-sm" data-hcd-act="settings">Health Connect ayarları</button>
        <button type="button" class="btn btn-sm${needSync ? " btn-primary" : ""}" data-hcd-act="sync">Şimdi eşitle</button>
        <button type="button" class="btn btn-sm" data-hcd-act="rerun">Tekrar kontrol et</button>
      </div>`;
  }

  function sheetHead() {
    return `<div class="ecg-sheet-head"><div>
        <div class="ecg-sheet-kicker mono">Health Connect</div>
        <div class="ecg-sheet-title">Bağlantı kontrolü</div>
      </div></div>`;
  }

  async function open() {
    const openSheet = C().openSheet;
    if (!openSheet) return;
    if (!HC().isNativeAvailable?.()) {
      openSheet(`${sheetHead()}<div class="ecg-sheet-note">Bağlantı kontrolü telefonundaki Health Connect'i okur; yalnızca VitalArc Android uygulamasında çalışır.</div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`);
      return;
    }
    if (!supported()) {
      openSheet(`${sheetHead()}<div class="ecg-sheet-note">Bu kontrol için VitalArc Android uygulamasını <strong>v1.0.39</strong> ya da üstüne güncelle. Güncelleme bildirimi gelmediyse Sen › Hesap ve gizlilik › Uygulama sürümü'nden indirebilirsin.</div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-ecg-act="close">Kapat</button></div>`);
      return;
    }
    openSheet(`${sheetHead()}<div class="hcd-loading">Health Connect'teki veri türleri okunuyor…</div>`);
    try {
      const diag = await run();
      openSheet(`${sheetHead()}${resultHtml(diag)}`);
    } catch (e) {
      openSheet(`${sheetHead()}<div class="ecg-error">${esc(String(e?.message || e))}</div>
        <div class="ecg-sheet-actions"><button type="button" class="btn btn-sm" data-hcd-act="rerun">Tekrar dene</button></div>`);
    }
  }

  // Ayarlar → Health Connect kartındaki özet satırı
  function renderSummary() {
    renderPermHosts();
    window.VitalArcHealthDetail?.refreshPerm?.();
    // v397 — Tanı her yenilendiğinde Health Connect kartı ve kurulum kartı da aynı sonuçtan çizilir (eski liste kalmaz).
    HC().renderConnectionCard?.();
    if (document.getElementById("home-profile-card")?.childElementCount) window.VitalArcOnboarding?.renderProfileCard?.(settings());
    const el = document.getElementById("hc-diag-summary");
    if (!el) return;
    const d = loadLast();
    if (!d || !d.types) {
      el.textContent = "";
      el.classList.add("hidden");
      return;
    }
    const a = analyze(d, settings(), { bpLogs: C().getBpLogs?.() || null });
    el.classList.remove("hidden");
    el.className = `hcd-inline ${a.problems.length ? "is-warn" : "is-ok"}`;
    el.textContent = a.problems.length
      ? `Son kontrol (${fmtAgo(d.at)}): ${a.problems.map((r) => r.label).join(", ")} gelmiyor · ayrıntı için "Bağlantı Kontrolü"`
      : `Son kontrol (${fmtAgo(d.at)}): tüm temel veri türleri geliyor`;
  }

  // v396 — Bağlamsal izin satırı: bir veri türünün okuma izni yoksa, o verinin göründüğü kartta tek satır çıkar.
  // Kart boş bir `data-hc-perm="sleep,hrv"` kabı koyar; bu modül kabı doldurur. Yalnız "perm" durumu satır alır
  // (veri yok / saat desteklemiyor durumunda izin istenmez). Yalnız kısmi izinde çıkar (en az bir izin verilmiş).
  // "Şimdi değil" o türleri 30 gün gizler; bildirim yok.
  const PERM_WHY = {
    sleep: "Uykunu nabız, HRV ve tansiyonunla ilişkilendirebilmemiz için",
    heart_rate: "Gün içi nabız eğrin ve antrenman yükün için",
    resting_hr: "Toparlanma ve hazırlık hesabın için",
    steps: "Günlük hareketin ve adım hedeflerin için",
    exercise: "Antrenmanlarını ve yük dengeni görebilmemiz için",
    speed: "Antrenmanda hızının ve gücünün nasıl değiştiğini gösterebilmemiz için",
    power: "Antrenmanda gücünün nasıl değiştiğini gösterebilmemiz için",
    exercise_routes: "Açık alan yürüyüş, koşu ve bisiklet rotalarının haritasını gösterebilmemiz için",
    hrv: "Otonom dengeni ve stres yükünü izleyebilmemiz için",
    spo2: "Gece kan oksijenini izleyebilmemiz için",
    respiration: "Gece solunum hızını izleyebilmemiz için",
    vo2max: "Aerobik kapasiteni izleyebilmemiz için",
    skin_temp: "Gece sıcaklık sapmanı izleyebilmemiz için",
    blood_pressure: "Tansiyon aletinin ölçümlerini saatinle tek yerde görebilmen için",
    weight: "Tartı ölçümlerini otomatik alabilmemiz için",
    body_fat: "Vücut kompozisyonunu izleyebilmemiz için",
    menstruation: "Döngü kayıtlarını otomatik alabilmemiz için",
  };
  const PERM_LATER_MS = 30 * 86400000;
  const laterKey = () => `vitalarc_hc_perm_later_${uid()}`;
  function laterMap() {
    try {
      return JSON.parse(localStorage.getItem(laterKey()) || "{}") || {};
    } catch (_) {
      return {};
    }
  }
  // `all`: "Şimdi değil" denmiş türler de sayılır.
  function missingPerms(keysCsv, all) {
    const keys = String(keysCsv || "").split(",").map((k) => k.trim()).filter(Boolean);
    const d = loadLast();
    // Hiç izin yokken her kartta satır çıkmaz; o durumu Health Connect bağlantı kartı tek yerden karşılar.
    if (!keys.length || !supported() || !d?.types || !(Number(HC().getStatus?.()?.granted_count) > 0)) return [];
    const later = all ? {} : laterMap();
    return analyze(d, settings()).rows.filter(
      (r) => r.state === "perm" && keys.includes(r.key) && !(Date.now() - Number(later[r.key] || 0) < PERM_LATER_MS)
    );
  }
  // v582 — Değeri olmayan ölçümün kısa nedeni: izin kapalı, saat hiç göndermiyor ya da veri bekleniyor.
  // Son iki haftada verisi olan ya da Fitbit'in yazdığı bilinen tür için "göndermiyor" denmez.
  function emptyText(keysCsv, brings = []) {
    if (missingPerms(keysCsv, true).length) return "İzin kapalı";
    const P = window.GarminProfile, s = state.settings || {}, brand = String(s.device_brand || "garmin").toLowerCase();
    const preset = P.getModelCapabilities(brand, s.device_model || s.weather_cache?.garmin_device?.name || "");
    const now = P.resolveEffectiveCapabilities(s, state.biometrics);
    const never = (c) => preset[c] === false && now[c] === false && !(brand === "fitbit" && FITBIT_WRITES.includes(c));
    return brings.length && brings.every(never) ? "Bu saat göndermiyor" : "Veri bekleniyor";
  }
  function permRowHtml(keysCsv) {
    const rows = missingPerms(keysCsv);
    if (!rows.length) return "";
    const title = `${rows.map((r) => r.label).join(", ")} ${rows.length > 1 ? "izinleri" : "izni"} kapalı`;
    const keys = esc(rows.map((r) => r.key).join(","));
    return `<div class="quick-actions-list hc-perm-row">
      <button type="button" class="quick-action-item" data-hcd-act="perm" data-hcd-keys="${keys}">
        <span class="quick-action-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>
        <div class="quick-action-body"><strong>${esc(title)}</strong><span>${esc(PERM_WHY[rows[0].key] || "Bu veriyi gösterebilmemiz için")} Health Connect'te aç.</span></div>
        <span class="quick-action-chevron" aria-hidden="true">›</span>
      </button>
      <button type="button" class="quick-action-item hc-perm-later" data-hcd-act="later" data-hcd-keys="${keys}">
        <div class="quick-action-body"><span>Şimdi değil</span></div>
      </button>
    </div>`;
  }
  function renderPermHosts(root) {
    (root || document).querySelectorAll("[data-hc-perm]").forEach((h) => {
      h.innerHTML = permRowHtml(h.dataset.hcPerm);
    });
  }

  // Oturum açıldıktan sonra 12 saatte bir sessiz kontrol (yönetici paneli güncel durumu görsün).
  function autoRun() {
    if (!supported() || !(HC().isHealthConnectUser?.() || HC().hasAccessory?.())) {
      renderSummary();
      return;
    }
    const d = loadLast();
    if (d && Date.now() - Number(d.at || 0) < AUTO_MS && !permChanged(d)) {
      renderSummary();
      return;
    }
    setTimeout(() => run().catch(() => {}), 8000);
  }
  // v398 — İzin telefon ayarlarından açılıp kapatılınca 12 saat beklenmez: canlı izin sayısı son tanıdan farklıysa
  // tanı yeniden çalışır (yönetici paneli eski "izin yok" kaydını göstermesin).
  function permChanged(d) {
    const n = Number(HC().getStatus?.()?.granted_count);
    return d?.granted_count != null && Number.isFinite(n) && n !== Number(d.granted_count);
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !supported() || !uid()) return;
    const d = loadLast();
    if (d && permChanged(d)) run().catch(() => {});
  });

  document.addEventListener("click", (ev) => {
    const b = ev.target?.closest?.("[data-hcd-act]");
    if (!b) return;
    const act = b.getAttribute("data-hcd-act");
    if (act === "open" || act === "rerun") open();
    else if (act === "perm") {
      // v193 — Ölçüm cihazı kullanıcısında yalnız bağlanan türlerin izni istenir.
      const bridge = window.VitalArcHealthConnect;
      const kinds = HC().isHealthConnectUser?.() ? [] : HC().accessoryKinds?.() || [];
      if (kinds.length && typeof bridge?.requestPermissionsFor === "function") bridge.requestPermissionsFor(kinds.join(","));
      else HC().requestPermissions?.(b.getAttribute("data-hcd-keys"));
    }
    else if (act === "later") {
      const map = laterMap();
      String(b.getAttribute("data-hcd-keys") || "").split(",").filter(Boolean).forEach((k) => { map[k] = Date.now(); });
      try {
        localStorage.setItem(laterKey(), JSON.stringify(map));
      } catch (_) {}
      renderPermHosts();
      window.VitalArcHealthDetail?.refreshPerm?.();
    }
    else if (act === "settings") HC().openSettings?.();
    else if (act === "source") {
      const app = sourceApp(settings());
      if (app && window.VitalArcHealthConnect?.openSourceApp?.(app.pkg) === false) {
        C().toast?.(`${app.name} yüklü değil; Play Store sayfası açılıyor.`);
      }
    }
    else if (act === "sync") {
      C().closeSheet?.();
      HC().syncNow?.({ days: 14, silent: false });
    }
  });

  // v287 — İzin verilip ilk eşitleme bitince bir kez kontrol et; temel türlerin hiçbiri yoksa rehberi aç.
  async function checkAfterConnect() {
    if (!supported() || !HC().isHealthConnectUser?.()) return;
    try {
      const diag = await run();
      const a = analyze(diag, settings());
      const silent = sourceSilent(a);
      if (silent) C().openSheet?.(`${sheetHead()}${resultHtml(diag)}`);
      return silent;
    } catch (_) {}
  }

  window.VitalArcHcDiag = { open, run, analyze, autoRun, renderSummary, supported, onNativeDiagResult, checkAfterConnect, last: loadLast, sourceSilent, sourceApp, missingPerms, emptyText, permRowHtml, renderPermHosts };
})();
