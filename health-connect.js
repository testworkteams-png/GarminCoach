(function () {
  const DEFAULT_STATUS = {
    available: false,
    sdk_status: "UNSUPPORTED",
    sdk_code: 0,
    granted_count: 0,
    total_permissions: 0,
    has_core_permissions: false,
    background_sync_configured: false,
    last_bg_sync_at: null,
    last_bg_sync_error: null,
  };

  let deps = {
    getSettings: () => null,
    getIntegration: () => null,
    getAuth: () => null,
    apiCall: null,
    loadAllData: null,
    toast: null,
    escapeHtml: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    engineUrl: "",
  };

  let _syncInFlight = null;
  let _permBefore = null;
  let _cbSeq = 0;
  let _ufukSourceTab = "roles";
  const _pendingReads = new Map();

  function isUfuk() {
    return Boolean(window.VitalArcFresh?.active() && document.documentElement.hasAttribute("data-ufuk"));
  }

  function detectedBpDevice() {
    try {
      const C = window.VitalArcCardio;
      const logs = C?.getBpLogs?.() || [];
      for (const r of logs) {
        const dev = C?.bpDevice?.(r);
        if (dev && dev.key && dev.key !== "watch" && dev.key !== "manual" && dev.brand) {
          return dev.brand;
        }
      }
    } catch (_) {}
    return null;
  }

  function toast(msg) {
    if (typeof deps.toast === "function") deps.toast(msg);
  }

  function esc(val) {
    return deps.escapeHtml(val);
  }

  function isNativeAvailable() {
    return Boolean(
      typeof window !== "undefined" &&
        window.VitalArcHealthConnect &&
        typeof window.VitalArcHealthConnect.getStatusJson === "function"
    );
  }

  function isHealthConnectUser() {
    const s = deps.getSettings?.();
    const integ = deps.getIntegration?.();
    const brand = String(s?.device_brand || "").toLowerCase();
    const prov = String(integ?.provider || "").toLowerCase();
    // v161 — Fitbit / Pixel Watch: Google Health uygulaması verileri Health Connect'e yazar; aynı okuyucu kullanılır.
    return brand === "samsung" || brand === "fitbit" || prov === "health_connect";
  }

  // v193 — Ölçüm cihazları (tansiyon aleti, tartı): ana saati Health Connect olmayan (ör. Garmin) kullanıcı bu türleri
  // Health Connect'ten alabilir. Tercih `athlete_settings.source_prefs.types.<tür>.source = "health_connect"`.
  function accessoryKinds() {
    const t = deps.getSettings?.()?.source_prefs?.types || {};
    return ["blood_pressure", "body"].filter((k) => t?.[k]?.source === "health_connect");
  }
  function hasAccessory() {
    return accessoryKinds().length > 0;
  }
  // Ana saat Health Connect değilse eşitleme yalnız ölçüm cihazı kapsamındadır (sunucu da aynı kuralı uygular).
  function syncScope() {
    return isHealthConnectUser() ? "" : "accessory";
  }

  function getStatus() {
    if (!isNativeAvailable()) return { ...DEFAULT_STATUS };
    try {
      const raw = window.VitalArcHealthConnect.getStatusJson();
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed && typeof parsed === "object") {
        return { ...DEFAULT_STATUS, available: true, ...parsed };
      }
    } catch (_) {}
    return { ...DEFAULT_STATUS, available: true };
  }

  function formatRelativeTr(isoOrMs) {
    const ms = typeof isoOrMs === "number" ? isoOrMs : Date.parse(String(isoOrMs || ""));
    if (!Number.isFinite(ms) || ms <= 0) return "--";
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(ms));
    } catch (_) {
      return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
    }
  }

  // v163/v164 — Aynı telefonda birden çok saat (ör. Fitbit + Galaxy Watch) Health Connect'e yazıyorsa
  // "Ana + Yedek saat" modeli: saat verisi (uyku, antrenman, nabız…) yalnızca bu ikisinden alınır, ana kazanır,
  // yedek boşlukları doldurur, diğerleri yok sayılır. Seçim cihazda saklanır (APK 1.0.32: yalnız ana; 1.0.33+: ana + yedek).
  const HC_ORIGINS_KEY = "vitalarc_hc_origins";
  const HC_WATCH_KEY = "vitalarc_hc_watch_sources";
  const HC_SYNCED_APK_PREFIX = "vitalarc_hc_synced_apk_";
  let _apkUpgradeSyncAttempted = 0;
  const HC_SOURCE_LABELS = {
    "com.sec.android.app.shealth": "Samsung Health (Galaxy Watch)",
    "com.fitbit.FitbitMobile": "Google Health (Fitbit / Pixel Watch)",
    "com.google.android.apps.fitness": "Google Fit",
    "com.google.android.apps.healthdata": "Health Connect (telefon)",
    "com.xiaomi.wearable": "Mi Fitness (Xiaomi)",
    "com.huawei.health": "Huawei Health",
    "com.garmin.android.apps.connectmobile": "Garmin Connect",
    "com.strava": "Strava",
  };

  function sourceLabel(pkg) {
    return HC_SOURCE_LABELS[pkg] || pkg;
  }

  function hcBridge() {
    return isNativeAvailable() ? window.VitalArcHealthConnect : null;
  }

  function supportsSourcePref() {
    return typeof hcBridge()?.setPreferredSource === "function";
  }

  function supportsSecondary() {
    return typeof hcBridge()?.setSecondarySource === "function";
  }

  function readJsonLs(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch (_) {
      return null;
    }
  }

  function getStoredOrigins() {
    const arr = readJsonLs(HC_ORIGINS_KEY);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x) : [];
  }

  function getStoredWatch() {
    const arr = readJsonLs(HC_WATCH_KEY);
    return Array.isArray(arr) ? arr.filter((x) => x && typeof x.pkg === "string" && x.pkg) : [];
  }

  function storeSourcesFromPayload(payload) {
    try {
      if (Array.isArray(payload?.origins)) {
        const clean = payload.origins.filter((x) => typeof x === "string" && x && x !== "com.google.android.apps.healthdata");
        localStorage.setItem(HC_ORIGINS_KEY, JSON.stringify(clean.slice(0, 12)));
      }
      if (Array.isArray(payload?.watch_sources)) {
        const clean = payload.watch_sources
          .filter((w) => w && typeof w.pkg === "string" && w.pkg)
          .slice(0, 12)
          .map((w) => ({ pkg: w.pkg, role: String(w.role || ""), score: Number(w.score) || 0 }));
        localStorage.setItem(HC_WATCH_KEY, JSON.stringify(clean));
      }
    } catch (_) {}
  }

  function readPref(fn, fallback) {
    try {
      const b = hcBridge();
      if (b && typeof b[fn] === "function") return String(b[fn]() || "");
    } catch (_) {}
    return String(fallback || "");
  }

  function renderSourcePicker(st, nativeOk) {
    const box = document.getElementById("settings-hc-source");
    if (!box) return;
    const permsOk = nativeOk && st.sdk_code === 3 && (st.has_core_permissions || st.granted_count > 0);
    const watch = getStoredWatch();
    // v1.0.32 APK yalnız "origins" gönderir; o durumda tüm kökenleri aday say.
    const candidates = watch.length ? watch.map((w) => w.pkg) : getStoredOrigins();
    const primary = readPref("getPreferredSource", st?.preferred_source);
    const secondary = readPref("getSecondarySource", st?.secondary_source);
    if (!permsOk || (candidates.length < 2 && !primary && !secondary)) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    const opts = [...candidates];
    [primary, secondary].forEach((p) => {
      if (p && p !== "none" && !opts.includes(p)) opts.push(p);
    });
    const autoRole = (role) => watch.find((w) => w.role === role)?.pkg || "";
    const autoPrimary = autoRole("primary");
    const autoSecondary = autoRole("secondary");
    const canPrimary = supportsSourcePref();
    const canSecondary = supportsSecondary();

    const primaryOpts = [
      `<option value=""${primary ? "" : " selected"}>Otomatik${!primary && autoPrimary ? ` — ${esc(sourceLabel(autoPrimary))}` : ""}</option>`,
    ]
      .concat(opts.map((pkg) => `<option value="${esc(pkg)}"${pkg === primary ? " selected" : ""}>${esc(sourceLabel(pkg))}</option>`))
      .join("");
    const effPrimary = primary || autoPrimary;
    const secondaryOpts = [
      `<option value=""${secondary ? "" : " selected"}>Otomatik${!secondary && autoSecondary ? ` — ${esc(sourceLabel(autoSecondary))}` : ""}</option>`,
      `<option value="none"${secondary === "none" ? " selected" : ""}>Yedek yok (yalnız ana saat)</option>`,
    ]
      .concat(
        opts
          .filter((pkg) => pkg !== effPrimary)
          .map((pkg) => `<option value="${esc(pkg)}"${pkg === secondary ? " selected" : ""}>${esc(sourceLabel(pkg))}</option>`)
      )
      .join("");

    const ignored = watch.filter((w) => w.role === "ignored").map((w) => sourceLabel(w.pkg));
    let note;
    if (!canPrimary) {
      note = "Birden fazla saat uygulaması algılandı. Ana ve yedek saat seçimi için VitalArc uygulamasını güncelle (<strong>v1.0.33+</strong>).";
    } else if (!canSecondary) {
      note = "Yedek saat seçimi ve 2 saat sınırı için VitalArc uygulamasını güncelle (<strong>v1.0.33+</strong>).";
    } else {
      note =
        "Uyku, antrenman ve nabız yalnızca bu iki saatten alınır: çakışmada <strong>ana saat</strong> esas alınır, <strong>yedek saat</strong> yalnızca boşlukları doldurur (ör. ana saat şarjdayken). Dönemde seçili saatler adım yazıyorsa günlük sıra ana → yedek → mevcut kaydı koru. İkisi de yazmıyorsa Health Connect toplamı kullanılır. Kalori ve aksesuarlar ayrı değerlendirilir." +
        (ignored.length ? `<br>Yok sayılıyor: <strong>${esc(ignored.join(", "))}</strong>` : "");
    }

    if (isUfuk()) {
      const bothReady = canPrimary && canSecondary;
      const tab = _ufukSourceTab === "order" ? "order" : "roles";
      _ufukSourceTab = tab;
      const bpBrand = detectedBpDevice();
      const infoCopy = !bothReady
        ? note
        : "Aynı gün için iki saatten veri geldiğinde ana saat esas alınır; yedek saat yalnızca boşlukları doldurur.";
      const selAttrP = bothReady ? "" : ` data-hc-action="set-source"`;
      const selAttrS = bothReady ? "" : ` data-hc-action="set-secondary"`;
      const labels = opts.map(sourceLabel);
      const watchOrder = [...watch].sort((a, b) => b.score - a.score).map((w) => w.pkg);
      opts.forEach((pkg) => { if (!watchOrder.includes(pkg)) watchOrder.push(pkg); });

      box.innerHTML = `
        <div class="ufuk-hc-head"><strong>Saat önceliği</strong></div>
        <div class="ufuk-hc-tabs" role="tablist" aria-label="Saat önceliği görünümleri">
          <button type="button" role="tab" data-hc-tab="roles" aria-pressed="${tab === "roles"}">Roller</button>
          <button type="button" role="tab" data-hc-tab="order" aria-pressed="${tab === "order"}">Sıra</button>
        </div>
        <div data-hc-pane="roles"${tab === "roles" ? "" : " hidden"}>
          <div class="ufuk-hc-info">
            <strong>Birincil kaynak</strong>
            <p>${bothReady ? esc(infoCopy) : infoCopy}</p>
          </div>
          <div class="ufuk-hc-fields">
            <div class="ufuk-hc-field">
              <label for="sel-hc-source">Ana saat</label>
              <select id="sel-hc-source"${selAttrP}${canPrimary ? "" : " disabled"}>${primaryOpts}</select>
            </div>
            <div class="ufuk-hc-field">
              <label for="sel-hc-source-2">Yedek saat</label>
              <select id="sel-hc-source-2"${selAttrS}${canSecondary ? "" : " disabled"}>${secondaryOpts}</select>
            </div>
          </div>
          <div class="ufuk-hc-metrics" data-hc-metrics></div>
          <p class="ufuk-hc-note" data-hc-effect></p>
          <div class="ufuk-hc-actions">
            ${bothReady ? '<button type="button" class="ufuk-hc-sec" data-hc-role="swap">Yer değiştir</button>' : ""}
            <button type="button" class="ufuk-hc-sec" data-wc-open="1">Ölçümleri karşılaştır</button>
            ${bothReady ? '<button type="button" class="ufuk-hc-prim" data-hc-role="apply" disabled>Tercihleri kaydet</button>' : ""}
          </div>
        </div>
        <div data-hc-pane="order"${tab === "order" ? "" : " hidden"}>
          <h4 class="ufuk-hc-subtitle">Kaynak önceliği</h4>
          <div class="ufuk-hc-rank" data-hc-rank></div>
          <p class="ufuk-hc-note">Otomatik seçiliyse saatler telefondaki aktif veri yoğunluğuna göre sıralanır.</p>
        </div>`;

      const first = box.querySelector("#sel-hc-source");
      const second = box.querySelector("#sel-hc-source-2");
      const metricsBox = box.querySelector("[data-hc-metrics]");
      const effectEl = box.querySelector("[data-hc-effect]");
      const rankBox = box.querySelector("[data-hc-rank]");
      const swapBtn = box.querySelector('[data-hc-role="swap"]');
      const applyBtn = box.querySelector('[data-hc-role="apply"]');

      const preview = () => {
        const main = first.value || autoPrimary;
        if (bothReady) {
          const prev = second.value;
          second.innerHTML = `<option value="">Otomatik${autoSecondary && autoSecondary !== main ? ` — ${esc(sourceLabel(autoSecondary))}` : ""}</option><option value="none">Yedek yok (yalnız ana saat)</option>` +
            opts.map((pkg, i) => pkg === main ? "" : `<option value="${esc(pkg)}">${esc(labels[i])}</option>`).join("");
          second.value = prev === main ? "" : prev;
        }
        const backup = second.value === "none" ? "" : second.value || (autoSecondary === main ? "" : autoSecondary);
        const mainLbl = main ? sourceLabel(main) : "Otomatik";
        const backupNote = backup ? ` → ${sourceLabel(backup)}` : second.value === "none" ? " · yedek yok" : "";

        metricsBox.innerHTML = [
          ["Adımlar", `${mainLbl}${backupNote}`],
          ["Uyku", `${mainLbl}${backupNote}`],
          ["Dinlenik nabız", `${mainLbl}${backupNote}`],
          ...(bpBrand ? [["Tansiyon", `${bpBrand} · Tansiyon aleti`]] : []),
        ].map(([k, v]) => `<div class="ufuk-hc-metric"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join("");

        const ignTxt = ignored.length ? ` Yok sayılıyor: ${ignored.join(", ")}.` : "";
        effectEl.textContent = `Bu telefonda son 14 gün yeniden okunur.${ignTxt}`;

        const rankItems = [];
        const used = new Set();
        if (main) {
          used.add(main);
          rankItems.push([sourceLabel(main), "Adım, uyku ve dinlenik nabız", first.value ? "Birincil" : "Otomatik"]);
        }
        if (backup && backup !== main) {
          used.add(backup);
          rankItems.push([sourceLabel(backup), "Boşlukları doldurur", "Yedek"]);
        }
        watchOrder.forEach((pkg) => {
          if (used.has(pkg)) return;
          used.add(pkg);
          rankItems.push([sourceLabel(pkg), "Çakışmada kullanılmaz", "Yok sayılıyor"]);
        });
        if (bpBrand) {
          rankItems.push([bpBrand, "Tansiyon", "Birincil"]);
        }
        rankBox.innerHTML = rankItems.map(([name, sub, role], idx) => `
          <div class="ufuk-hc-rank-row">
            <div class="ufuk-hc-rank-main">
              <strong>${idx + 1}  ${esc(name)}</strong>
              <small>${esc(sub)}</small>
            </div>
            <span class="ufuk-hc-rank-role">${esc(role)}</span>
          </div>`).join("");

        if (swapBtn) swapBtn.disabled = !main || !backup || main === backup || !opts.includes(main) || !opts.includes(backup);
        if (applyBtn) applyBtn.disabled = first.value === primary && second.value === secondary;
      };

      box.querySelectorAll("[data-hc-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          _ufukSourceTab = btn.dataset.hcTab === "order" ? "order" : "roles";
          box.querySelectorAll("[data-hc-tab]").forEach((t) => {
            t.setAttribute("aria-pressed", String(t.dataset.hcTab === _ufukSourceTab));
          });
          box.querySelectorAll("[data-hc-pane]").forEach((pane) => {
            pane.hidden = pane.dataset.hcPane !== _ufukSourceTab;
          });
        });
      });

      if (bothReady) {
        first.addEventListener("change", preview);
        second.addEventListener("change", preview);
        swapBtn.addEventListener("click", () => {
          const main = first.value || autoPrimary;
          first.value = second.value || autoSecondary;
          preview();
          second.value = main;
          preview();
        });
        applyBtn.addEventListener("click", () => {
          const b = hcBridge();
          try {
            b.setPreferredSource(first.value);
            b.setSecondarySource(second.value);
            if (b.getPreferredSource() !== first.value || b.getSecondarySource() !== second.value) throw Error();
          } catch (_) {
            try { b.setPreferredSource(primary); b.setSecondarySource(secondary); } catch (_) {}
            toast("Saat rolleri doğrulanamadı. Seçimleri kontrol et.");
            return renderConnectionCard();
          }
          renderConnectionCard();
          syncNow({ days: 14, silent: false });
        });
      }
      preview();
      box.classList.remove("hidden");
      return;
    }

    box.innerHTML = `
      <div class="st-form-2col">
        <div class="field">
          <label for="sel-hc-source">Ana saat</label>
          <select id="sel-hc-source" data-hc-action="set-source"${canPrimary ? "" : " disabled"}>${primaryOpts}</select>
        </div>
        <div class="field">
          <label for="sel-hc-source-2">Yedek saat</label>
          <select id="sel-hc-source-2" data-hc-action="set-secondary"${canSecondary ? "" : " disabled"}>${secondaryOpts}</select>
        </div>
      </div>
      <div class="st-status-note" style="margin-top:6px;">${note}</div>`;
    if (window.VitalArcFresh?.active() && canPrimary && canSecondary) {
      const first = box.querySelector("#sel-hc-source");
      const second = box.querySelector("#sel-hc-source-2");
      const apply = document.createElement("button");
      apply.type = "button";
      apply.className = "btn btn-primary";
      apply.textContent = "Rolleri uygula";
      apply.disabled = true;
      const effect = document.createElement("p");
      const swap = document.createElement("button");
      swap.type = "button";
      swap.className = "btn";
      swap.textContent = "Yer değiştir";
      const labels = opts.map(sourceLabel);
      const preview = () => {
        const main = first.value || autoPrimary;
        const prev = second.value;
        second.innerHTML = '<option value="">Otomatik</option><option value="none">Yedek yok</option>' +
          opts.map((pkg,i) => pkg === main ? "" : `<option value="${esc(pkg)}">${esc(labels[i])}</option>`).join("");
        second.value = prev === main ? "" : prev;
        const backup = second.value === "none" ? "" : second.value || (autoSecondary === main ? "" : autoSecondary);
        effect.textContent = "Adım önceliği · " + (main ? sourceLabel(main) : "Otomatik") +
          (backup ? " → "+sourceLabel(backup) : second.value === "none" ? " · yedek yok" : " → otomatik yedek") +
          " · Bu telefonda son 14 gün yeniden okunur.";
        swap.disabled = !main || !backup || main===backup || !opts.includes(main) || !opts.includes(backup);
        apply.disabled = first.value === primary && second.value === secondary;
      };
      for (const el of [first,second]) {
        delete el.dataset.hcAction;
        el.addEventListener("change",preview);
      }
      if (watch.length >= 3) {
        const rank = document.createElement("details");
        rank.innerHTML = "<summary>Otomatik sıralama</summary>" + [...watch].sort((a,b) => b.score-a.score).map(w => esc(sourceLabel(w.pkg))).join(" → ");
        box.append(rank);
      }
      preview();
      box.append(effect,apply,swap);
      swap.addEventListener("click",()=>{
        const main = first.value || autoPrimary;
        first.value = second.value || autoSecondary;
        preview();
        second.value = main;
        preview();
      });
      apply.addEventListener("click", () => {
        const b = hcBridge();
        try {
          b.setPreferredSource(first.value);
          b.setSecondarySource(second.value);
          if (b.getPreferredSource() !== first.value || b.getSecondarySource() !== second.value) throw Error();
        } catch (_) {
          try { b.setPreferredSource(primary); b.setSecondarySource(secondary); } catch (_) {}
          toast("Saat rolleri doğrulanamadı. Seçimleri kontrol et.");
          return renderConnectionCard();
        }
        renderConnectionCard();
        syncNow({days:14,silent:false});
      });
    }
    box.classList.remove("hidden");
  }

  function applySourceChange(kind, pkg) {
    const b = hcBridge();
    const fn = kind === "secondary" ? "setSecondarySource" : "setPreferredSource";
    if (!b || typeof b[fn] !== "function") {
      toast("Bu özellik için VitalArc uygulamasını güncelle (v1.0.33+).");
      renderConnectionCard();
      return;
    }
    const val = String(pkg || "");
    try {
      b[fn](val);
      // Ana saat, mevcut yedekle aynı yapılırsa yedeği otomatiğe al.
      if (kind === "primary" && val && typeof b.getSecondarySource === "function" && b.getSecondarySource() === val) {
        b.setSecondarySource("");
      }
    } catch (e) {
      toast(`Kaynak kaydedilemedi: ${e.message}`);
      return;
    }
    const label = val === "none" ? "yok" : val ? sourceLabel(val) : "otomatik";
    toast(`✓ ${kind === "secondary" ? "Yedek" : "Ana"} saat: ${label} — veriler yeniden eşitleniyor...`);
    renderConnectionCard();
    syncNow({ days: 14, silent: false });
  }

  function setPreferredSource(pkg) {
    applySourceChange("primary", pkg);
  }

  function setSecondarySource(pkg) {
    applySourceChange("secondary", pkg);
  }

  let _sourceDelegated = false;
  function bindSourceDelegation() {
    if (_sourceDelegated) return;
    _sourceDelegated = true;
    document.addEventListener("change", (ev) => {
      const el = ev.target;
      if (!el || !el.dataset) return;
      if (el.dataset.hcAction === "set-source") setPreferredSource(el.value);
      else if (el.dataset.hcAction === "set-secondary") setSecondarySource(el.value);
    });
    // v199 — Pil kısıtlaması kısayolu (tansiyon bildirimi gecikmesin)
    document.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("[data-hc-click]");
      if (!btn) return;
      if (btn.dataset.hcClick === "battery") {
        try {
          window.VitalArcHealthConnect?.openBatteryOptimizationSettings?.();
          toast("Uygulama bilgisi → Pil → \"Kısıtlamasız\" seç. Samsung'da ayrıca Pil → Arka plan kullanım sınırları → \"Asla uyku moduna geçmeyen uygulamalar\"a VitalArc'ı ekle.");
        } catch (_) {}
      }
    });
  }

  // v199 — Tansiyon izleyici (APK v1.0.41+): Health Connect'te yeni tansiyon ölçümü 15 dakikada bir arka planda,
  // uygulama öne geldiğinde ise anında aranır. Pil kısıtlaması varsa Android arka plan kontrolünü erteleyebilir.
  function hasBpWatch() {
    return isNativeAvailable() && typeof window.VitalArcHealthConnect.bpWatchNowAsync === "function";
  }
  function bpWatchWanted() {
    return isHealthConnectUser() || hasAccessory();
  }
  function batteryRestricted() {
    try {
      const b = window.VitalArcHealthConnect;
      if (!b || typeof b.isIgnoringBatteryOptimizations !== "function") return false;
      return !b.isIgnoringBatteryOptimizations();
    } catch (_) {
      return false;
    }
  }
  function bpAlertsHintHtml() {
    if (!hasBpWatch() || !bpWatchWanted()) return "";
    if (batteryRestricted()) {
      return `<span class="acc-note is-warn">Ölçüm ve antrenman bildirimleri gecikebilir: Android pil tasarrufu arka plan kontrolünü erteliyor. <button type="button" class="btn btn-sm" data-hc-click="battery">Pil kısıtlamasını kaldır</button></span>`;
    }
    return `<span class="acc-note">Yeni tansiyon ve antrenman en geç ~15 dk içinde gelir ve bildirim gönderilir.</span>`;
  }

  const _pendingBp = new Map();
  let _bpCheckAt = 0;
  let _bpInFlight = null;
  function onNativeBpWatchResult(cbId, jsonStr) {
    const entry = _pendingBp.get(cbId);
    if (!entry) return;
    _pendingBp.delete(cbId);
    let parsed = null;
    try {
      parsed = typeof jsonStr === "string" ? JSON.parse(jsonStr) : jsonStr;
    } catch (_) {}
    entry(parsed || { ok: false });
  }
  // Uygulama öne gelince: yalnız yeni tansiyon ölçümünü sorar (yoksa ağ isteği yok); varsa kartı yeniler ve yorumu gösterir.
  async function bpQuickCheck(opts = {}) {
    if (!hasBpWatch() || !bpWatchWanted()) return null;
    const auth = deps.getAuth?.();
    if (!auth?.authenticated || !auth?.userId) return null;
    const st = getStatus();
    if (st.sdk_code !== 3 || !st.background_sync_configured) {
      await syncBackgroundConfigIfNeeded(false);
      if (!getStatus().background_sync_configured) return null;
    }
    if (_bpInFlight) return _bpInFlight;
    if (!opts.force && Date.now() - _bpCheckAt < 45 * 1000) return null;
    _bpCheckAt = Date.now();
    const cbId = `bp_${Date.now()}_${++_cbSeq}`;
    _bpInFlight = new Promise((resolve) => {
      const timer = setTimeout(() => {
        _pendingBp.delete(cbId);
        resolve(null);
      }, 30000);
      _pendingBp.set(cbId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      try {
        window.VitalArcHealthConnect.bpWatchNowAsync(cbId);
      } catch (_) {
        clearTimeout(timer);
        _pendingBp.delete(cbId);
        resolve(null);
      }
    }).then(async (res) => {
      _bpInFlight = null;
      // v202 — APK v1.0.42: antrenman / uyku / tartı değiştiyse uygulama açıkken hemen 2 günlük eşitleme
      // (motor antrenman raporunu anında üretir; tartı bildirimi kaldırıldı).
      if (res?.ok && res.other_changed) {
        try {
          const js = await syncNow({ days: 2, silent: true });
          const n = js?.bp_notice;
          if (n?.title) toast(`${n.title} — ${String(n.body || "").split("\n")[0]}`);
        } catch (_) {}
      }
      if (res?.ok && Number(res.synced_bp) > 0) {
        try {
          await window.VitalArcCardio?.reload?.();
        } catch (_) {}
        window.VitalArcAccessory?.render?.();
        const msg = res.notice_title
          ? `${res.notice_title} — ${String(res.notice_body || "").split("\n")[0]}`
          : `✓ ${res.synced_bp} yeni tansiyon ölçümü geldi`;
        toast(msg);
      }
      return res;
    });
    return _bpInFlight;
  }

  // v270 — HC eylemleri satır (quick-action-item); etiket iç <strong>'a yazılır, satır yapısı bozulmaz.
  function setBtnLabel(btn, txt) {
    if (!btn) return;
    const t = btn.querySelector(".quick-action-body > strong") || btn;
    t.textContent = txt;
  }

  function renderConnectionCard() {
    const card = document.getElementById("hc-integration-card");
    if (!card) return;

    const badgeEl = document.getElementById("settings-hc-status-badge");
    const hintEl = document.getElementById("settings-hc-hint");
    const btnConnect = document.getElementById("btn-hc-connect");
    const btnSync = document.getElementById("btn-hc-sync-now");
    const btnOpen = document.getElementById("btn-hc-open-settings");

    const nativeOk = isNativeAvailable();
    const st = getStatus();
    const integ = deps.getIntegration?.();

    let badgeTxt = "Web Tarayıcı";
    let badgeCls = "badge badge-info mono";
    let hintHtml = "";

    if (!nativeOk) {
      badgeTxt = integ?.connection_status === "CONNECTED" ? "APK ile Bağlı" : "APK Gerekli";
      badgeCls = integ?.connection_status === "CONNECTED" ? "badge badge-ok mono" : "badge badge-warn mono";
      hintHtml =
        integ?.connection_status === "CONNECTED"
          ? `Bu hesap Health Connect üzerinden eşitleniyor${integ?.last_tested_at ? ` (son veri: <strong>${esc(formatRelativeTr(integ.last_tested_at))}</strong>)` : ""}. Telefonundaki verileri doğrudan okumak için <strong>VitalArc Android APK</strong> üzerinden giriş yapmalısın.`
          : "Health Connect verileri Google güvenlik kuralları gereği yalnızca telefonda saklanır; tarayıcıdan okunamaz. Verilerini senkronize etmek için telefondaki <strong>VitalArc Android APK</strong> üzerinden giriş yap.";
    } else if (st.sdk_code === 1 || st.sdk_status === "UNAVAILABLE") {
      badgeTxt = "Desteklenmiyor";
      badgeCls = "badge badge-crit mono";
      hintHtml = "Bu Android cihazda Health Connect servisi desteklenmiyor (Android 8.0+ / Play Hizmetleri gerekli).";
    } else if (st.sdk_code === 2 || st.sdk_status === "UPDATE_REQUIRED") {
      badgeTxt = "Health Connect Kur";
      badgeCls = "badge badge-warn mono";
      hintHtml = "Telefonda <strong>Health Connect</strong> uygulaması güncel değil veya kurulu değil. Aşağıdan Health Connect ayarlarını açıp yükleyebilirsin.";
    } else if (!st.has_core_permissions && st.granted_count === 0) {
      badgeTxt = "İzin Bekliyor";
      badgeCls = "badge badge-warn mono";
      hintHtml = "<strong>Health Connect'i Bağla</strong> butonuna basıp uyku, nabız, adım ve egzersiz okuma izinlerini onaylayın. Saatinin uygulamasında (Samsung Health veya Google Health / Fitbit) Health Connect paylaşımının açık olduğundan emin olun.";
    } else {
      badgeTxt = integ?.connection_status === "CONNECTED" ? "Bağlı" : "İzin Verildi";
      badgeCls = "badge badge-ok mono";
      const bgPart = st.background_sync_configured
        ? st.last_bg_sync_error
          ? ` · Arka plan uyarısı: <strong>${esc(st.last_bg_sync_error)}</strong>`
          : st.last_bg_sync_at
          ? ` · Son arka plan eşitlemesi: <strong>${esc(formatRelativeTr(st.last_bg_sync_at))}</strong>`
          : " · Saatlik arka plan senkronu aktif"
        : "";
      const bpHint = bpAlertsHintHtml();
      hintHtml = `Health Connect izinleri aktif (<strong>${esc(st.granted_count)}/${esc(st.total_permissions)}</strong> veri türü)${bgPart}.${bpHint ? ` ${bpHint}` : ""}`;
    }

    const allGrantedNow = st.total_permissions > 0 && st.granted_count >= st.total_permissions;
    const lastDiag = window.VitalArcHcDiag?.last?.();
    const missingPermRows =
      nativeOk && st.sdk_code === 3 && !allGrantedNow && lastDiag?.types && window.VitalArcHcDiag?.analyze
        ? window.VitalArcHcDiag.analyze(lastDiag, deps.getSettings?.() || {}).rows.filter((r) => r.state === "perm")
        : [];
    const missingCount =
      nativeOk && st.sdk_code === 3 && st.total_permissions > 0 && st.granted_count < st.total_permissions
        ? st.total_permissions - st.granted_count
        : 0;
    // v397 — Tanı varsa yalnız gerçekten gereken türler sayılır; saatin üretmediği türler kalıcı "Eksik izin" uyarısı vermez.
    const hasMissingPerm = nativeOk && st.sdk_code === 3 && (lastDiag?.types ? missingPermRows.length > 0 : missingCount > 0);
    const missingLabel = missingPermRows.length
      ? `Eksik izin: ${missingPermRows.slice(0, 3).map((r) => r.label).join(", ")}`
      : `Eksik izin var (${st.granted_count}/${st.total_permissions})`;
    if (missingPermRows.length > 0 && badgeCls === "badge badge-ok mono") {
      badgeTxt = "Eksik İzin";
      badgeCls = "badge badge-warn mono";
    }

    if (badgeEl) {
      badgeEl.textContent = badgeTxt;
      badgeEl.className = badgeCls;
    }
    if (hintEl) {
      if (window.VitalArcFresh?.active()) {
        const next = !nativeOk ? "Android uygulamasından aç" : !st.has_core_permissions ? badgeTxt :
          hasMissingPerm ? missingLabel :
          st.last_bg_sync_error ? "Bağlantıyı kontrol et" : "İzinler açık";
        hintHtml = `<strong>${esc(next)}</strong><details><summary>Veri yolu</summary>
          Saat → saat uygulaması → Health Connect → VitalArc<br>${hintHtml}
          ${nativeOk ? '<button class="btn" type="button" data-hcd-act="open">Ölçümleri kontrol et</button>' : ""}</details>`;
      }
      hintEl.innerHTML = hintHtml;
      hintEl.dataset.state = hasMissingPerm ? "warn" : st.has_core_permissions || integ?.connection_status === "CONNECTED" ? "ok" : nativeOk ? "warn" : "idle";
    }

    renderSourcePicker(st, nativeOk);

    if (btnConnect) {
      btnConnect.disabled = !nativeOk || st.sdk_code === 1;
      setBtnLabel(btnConnect, st.has_core_permissions ? "İzinleri güncelle" : "Health Connect'i bağla");
    }
    if (btnSync) {
      btnSync.disabled = !nativeOk || st.sdk_code !== 3 || (!st.has_core_permissions && st.granted_count === 0);
    }
    if (btnOpen) {
      btnOpen.disabled = !nativeOk || st.sdk_code === 1;
    }
  }

  async function syncBackgroundConfigIfNeeded(force = false) {
    if (!isNativeAvailable() || (!isHealthConnectUser() && !hasAccessory())) return false;
    const auth = deps.getAuth?.();
    if (!auth?.authenticated || !auth?.userId || typeof deps.apiCall !== "function") return false;

    const st = getStatus();
    if (st.sdk_code !== 3 || (!st.has_core_permissions && st.granted_count === 0)) return false;

    const cacheKey = `vitalarc_hc_bg_cfg_${auth.userId}`;
    if (!force && st.background_sync_configured) {
      try {
        const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
        if (cached && Number.isFinite(cached.ts) && Date.now() - cached.ts < 24 * 3600 * 1000) {
          return true;
        }
      } catch (_) {}
    }

    try {
      const res = await deps.apiCall({ action: "issueHealthConnectSyncToken" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json?.token) return false;
      try {
        window.VitalArcHealthConnect.setSyncScope?.(syncScope());
      } catch (_) {}
      window.VitalArcHealthConnect.configureBackgroundSync(json.token, deps.engineUrl, true);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now() }));
      } catch (_) {}
      renderConnectionCard();
      return true;
    } catch (_) {
      return false;
    }
  }

  function readNativePayloadAsync(days = 14) {
    if (!isNativeAvailable()) {
      return Promise.reject(new Error("Health Connect yalnızca VitalArc Android APK içinde kullanılabilir."));
    }
    const cbId = `hc_${Date.now()}_${++_cbSeq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        _pendingReads.delete(cbId);
        reject(new Error("Health Connect veri okuma zaman aşımına uğradı (30 sn)."));
      }, 30000);
      _pendingReads.set(cbId, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      try {
        window.VitalArcHealthConnect.readDataAsync(Number(days) || 14, cbId);
      } catch (e) {
        clearTimeout(timer);
        _pendingReads.delete(cbId);
        reject(e);
      }
    });
  }

  function onNativeReadResult(cbId, jsonPayload, errMsg) {
    const entry = _pendingReads.get(cbId);
    if (!entry) return;
    _pendingReads.delete(cbId);
    if (errMsg) {
      entry.reject(new Error(errMsg));
      return;
    }
    try {
      const parsed = typeof jsonPayload === "string" ? JSON.parse(jsonPayload) : jsonPayload;
      entry.resolve(parsed || {});
    } catch (e) {
      entry.reject(new Error("Health Connect verisi ayrıştırılamadı."));
    }
  }

  async function syncNow(opts = {}) {
    if (_syncInFlight) return _syncInFlight;
    const days = Math.min(30, Math.max(1, Number(opts.days || 14)));
    const silent = Boolean(opts.silent);

    if (!isNativeAvailable()) {
      if (!silent) toast("Health Connect senkronizasyonu yalnızca VitalArc Android APK üzerinden yapılabilir.");
      return { ok: false, skipped: true };
    }
    const st = getStatus();
    if (st.sdk_code !== 3 || (!st.has_core_permissions && st.granted_count === 0)) {
      if (!silent) toast("Önce Ayarlar → Bağlantılar sekmesinden Health Connect izni verin.");
      return { ok: false, needsPermission: true };
    }
    if (typeof deps.apiCall !== "function") {
      return { ok: false, error: "API hazır değil" };
    }

    const syncBtn = document.getElementById("btn-hc-sync-now");
    if (syncBtn && !silent) syncBtn.disabled = true;

    _syncInFlight = (async () => {
      try {
        if (!silent) toast("Health Connect verileri okunuyor...");
        const payload = await readNativePayloadAsync(days);
        storeSourcesFromPayload(payload);
        const res = await deps.apiCall({
          action: "ingestHealthConnect",
          days: Array.isArray(payload?.days) ? payload.days : [],
          activities: Array.isArray(payload?.activities) ? payload.activities : [],
          body_records: Array.isArray(payload?.body_records) ? payload.body_records : [],
          blood_pressure_records: Array.isArray(payload?.blood_pressure_records) ? payload.blood_pressure_records : [],
          menstrual_dates: Array.isArray(payload?.menstrual_dates) ? payload.menstrual_dates : [],
          source_app: payload?.source_app || "Health Connect",
          ...(syncScope() ? { scope: syncScope() } : {}),
          silent,
          run_daily_analysis: true,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.ok === false) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        await syncBackgroundConfigIfNeeded(false);
        markSyncedApkCode(days);
        if (typeof deps.loadAllData === "function") {
          await deps.loadAllData();
        }
        renderConnectionCard();
        window.VitalArcAccessory?.render?.();
        if (!silent && json?.scope === "accessory") {
          toast(`✓ Ölçüm cihazları eşitlendi (${json?.synced_bp ?? 0} tansiyon, ${json?.synced_body ?? 0} tartı ölçümü)`);
        } else if (!silent) {
          const bpTxt = json?.synced_bp ? `, ${json.synced_bp} tansiyon` : "";
          toast(
            `✓ Health Connect eşitlendi (${json?.synced_days ?? 0} gün, ${json?.synced_activities ?? 0} antrenman, ${json?.synced_body ?? 0} tartı${bpTxt})`
          );
        }
        return json;
      } catch (err) {
        if (!silent) toast(`Health Connect hatası: ${err.message}`);
        return { ok: false, error: err.message };
      } finally {
        _syncInFlight = null;
        if (syncBtn && !silent) renderConnectionCard();
      }
    })();

    return _syncInFlight;
  }

  function requestPermissions() {
    if (!isNativeAvailable()) {
      toast("Health Connect izin ekranı yalnızca VitalArc Android APK içinde açılabilir.");
      return;
    }
    const st = getStatus();
    if (st.sdk_code === 2) {
      openSettings();
      return;
    }
    const btn = document.getElementById("btn-hc-connect");
    if (btn) {
      btn.disabled = true;
      setBtnLabel(btn, "İzin ekranı açılıyor...");
    }
    try {
      _permBefore = { granted: Number(st.granted_count || 0), total: Number(st.total_permissions || 0) };
      window.VitalArcHealthConnect.requestPermissions();
    } catch (e) {
      _permBefore = null;
      renderConnectionCard();
      toast(`Health Connect başlatılamadı: ${e.message}`);
    }
  }

  // v289 — Kurulum kartı: arka plan okuma izni tek başına istenir (APK v1.0.60+); eski APK'da Health Connect ayarları açılır.
  let _bgPending = false;
  function requestBackgroundAccess() {
    const b = window.VitalArcHealthConnect;
    if (typeof b?.supportsBackgroundRequest === "function" && typeof b.requestPermissionsFor === "function") {
      _bgPending = true;
      try {
        b.requestPermissionsFor("background");
      } catch (_) {
        _bgPending = false;
        openSettings();
      }
    } else {
      openSettings();
    }
  }

  function onNativePermissionResult(statusJson) {
    if (_bgPending) {
      // Yalnız arka plan izni istendi: eşitleme ve "izinler onaylandı" mesajı yok; kontrol yenilenip kart çizilir.
      _bgPending = false;
      renderConnectionCard();
      const redraw = () => window.VitalArcOnboarding?.renderProfileCard?.(deps.getSettings?.() || {});
      const run = window.VitalArcHcDiag?.run;
      if (run) run().then(redraw, redraw);
      else redraw();
      return;
    }
    const before = _permBefore;
    _permBefore = null;
    let parsed = null;
    try {
      parsed = typeof statusJson === "string" ? JSON.parse(statusJson) : statusJson;
    } catch (_) {}
    renderConnectionCard();
    window.VitalArcAccessory?.render?.();
    const stNow = getStatus();
    const granted = Number(parsed?.granted_count ?? stNow.granted_count ?? 0);
    const total = Number(parsed?.total_permissions ?? stNow.total_permissions ?? before?.total ?? 0);
    if (before && before.granted > 0 && granted <= before.granted && total > 0 && granted < total) {
      toast("Eksik izinler açılmadı. Android izin penceresini göstermediyse Health Connect ayarlarından elle aç.");
      const redraw = () => {
        renderConnectionCard();
        window.VitalArcOnboarding?.renderProfileCard?.(deps.getSettings?.() || {});
      };
      if (window.VitalArcHcDiag?.run) window.VitalArcHcDiag.run().then(redraw, redraw);
      else redraw();
      return;
    }
    if (granted > 0 || parsed?.has_core_permissions) {
      // v290 — İzin onayında 30 gün eşitlenir: bulgu kartının 14 günlük eşiği ilk gün aşılır, ilişkiler için de veri birikir.
      // Kaynak uygulama veri yazıyorsa Bugün ekranına geçilip ilk bulgu gösterilir (bir kez).
      toast("✓ Health Connect izinleri onaylandı, son 30 gün eşitleniyor...");
      syncNow({ days: 30, silent: false })
        .then(() => window.VitalArcHcDiag?.checkAfterConnect?.())
        .then((silent) => {
          if (silent === false) window.VitalArcFinding?.revealFirst?.();
        });
    } else {
      toast("Health Connect okuma izni verilmedi. Ayarlar'dan istediğiniz zaman verebilirsiniz.");
    }
  }

  function openSettings() {
    if (!isNativeAvailable()) {
      toast("Health Connect ayarları yalnızca Android APK üzerinden açılabilir.");
      return;
    }
    try {
      window.VitalArcHealthConnect.openHealthConnectSettings();
    } catch (e) {
      toast(`Health Connect ayarları açılamadı: ${e.message}`);
    }
  }

  function getInstalledApkCode() {
    try {
      const raw = window.VitalArcApp?.getAppInfoJson?.();
      if (!raw) return 0;
      const parsed = JSON.parse(raw);
      return Number(parsed?.versionCode || 0);
    } catch (_) {
      return 0;
    }
  }

  function getInstalledApkName() {
    try {
      const raw = window.VitalArcApp?.getAppInfoJson?.();
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.versionName ? String(parsed.versionName) : null;
    } catch (_) {
      return null;
    }
  }

  function markSyncedApkCode(days) {
    if (Number(days || 0) < 7) return;
    const auth = deps.getAuth?.();
    const apkCode = getInstalledApkCode();
    if (!auth?.userId || apkCode <= 0) return;
    try {
      localStorage.setItem(HC_SYNCED_APK_PREFIX + auth.userId, String(apkCode));
    } catch (_) {}
  }

  async function autoSyncOnApkUpgradeIfNeeded() {
    if (!isNativeAvailable() || !isHealthConnectUser()) return;
    const auth = deps.getAuth?.();
    if (!auth?.authenticated || !auth?.userId || typeof deps.apiCall !== "function") return;
    const st = getStatus();
    if (st.sdk_code !== 3 || (!st.has_core_permissions && st.granted_count === 0)) return;
    const apkCode = getInstalledApkCode();
    if (apkCode <= 0 || _apkUpgradeSyncAttempted === apkCode) return;
    let prevCode = 0;
    try {
      prevCode = Number(localStorage.getItem(HC_SYNCED_APK_PREFIX + auth.userId) || 0);
    } catch (_) {}
    if (apkCode <= prevCode) return;
    _apkUpgradeSyncAttempted = apkCode;
    await syncNow({ days: 14, silent: true });
  }

  function clearOnLogout() {
    try {
      if (isNativeAvailable() && typeof window.VitalArcHealthConnect.clearBackgroundSync === "function") {
        window.VitalArcHealthConnect.clearBackgroundSync();
      }
    } catch (_) {}
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith("vitalarc_hc_bg_cfg_") ||
            k.startsWith(HC_SYNCED_APK_PREFIX) ||
            k === HC_ORIGINS_KEY ||
            k === HC_WATCH_KEY)
        ) {
          keys.push(k);
        }
      }
      keys.forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
      });
    } catch (_) {}
  }

  function init(nextDeps) {
    if (nextDeps && typeof nextDeps === "object") {
      deps = { ...deps, ...nextDeps };
    }
    bindSourceDelegation();
    renderConnectionCard();
    if (isNativeAvailable() && isHealthConnectUser()) {
      syncBackgroundConfigIfNeeded(false);
      autoSyncOnApkUpgradeIfNeeded();
    }
    // v193 — Ana saati Health Connect olmayan, ölçüm cihazı bağlamış kullanıcı: arka plan eşitlemesi + saatte bir sessiz eşitleme.
    if (isNativeAvailable() && !isHealthConnectUser() && hasAccessory()) {
      syncBackgroundConfigIfNeeded(false);
      const auth = deps.getAuth?.();
      const k = `vitalarc_acc_sync_${auth?.userId || ""}`;
      let last = 0;
      try {
        last = Number(localStorage.getItem(k) || 0);
      } catch (_) {}
      if (Date.now() - last > 3600 * 1000) {
        try {
          localStorage.setItem(k, String(Date.now()));
        } catch (_) {}
        setTimeout(() => syncNow({ days: 3, silent: true }), 6000);
      }
    }
    window.VitalArcAccessory?.render?.();
    // v192 — Bağlantı kontrolü: özet satırı + 12 saatte bir sessiz kontrol (APK v1.0.39+).
    window.VitalArcHcDiag?.autoRun?.();
  }

  window.VitalArcHC = {
    init,
    isNativeAvailable,
    isHealthConnectUser,
    getStatus,
    requestPermissions,
    requestBackgroundAccess,
    openSettings,
    syncNow,
    syncBackgroundConfigIfNeeded,
    clearOnLogout,
    renderConnectionCard,
    onNativeReadResult,
    onNativePermissionResult,
    // v199 — Tansiyon izleyici (APK v1.0.41)
    bpQuickCheck,
    onNativeBpWatchResult,
    bpAlertsHintHtml,
    // v192 — Bağlantı kontrolü (hc-diagnostics.js)
    onNativeDiagResult: (...a) => window.VitalArcHcDiag?.onNativeDiagResult?.(...a),
    getSettings: () => deps.getSettings?.() || null,
    getAuth: () => deps.getAuth?.() || null,
    accessoryKinds,
    hasAccessory,
    sourceLabel,
    getInstalledApkName,
    setPreferredSource,
    setSecondarySource,
  };
})();
