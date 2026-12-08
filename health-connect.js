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
  let _cbSeq = 0;
  const _pendingReads = new Map();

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

  // v163 — Aynı anda birden çok saat (ör. Fitbit + Galaxy Watch) Health Connect'e yazıyorsa
  // uyku / antrenman / nabız için tek ana kaynak seçilir (APK 1.0.32+; seçim cihazda saklanır).
  const HC_ORIGINS_KEY = "vitalarc_hc_origins";
  const HC_SOURCE_LABELS = {
    "com.sec.android.app.shealth": "Samsung Health (Galaxy Watch)",
    "com.fitbit.FitbitMobile": "Google Health (Fitbit / Pixel Watch)",
    "com.google.android.apps.fitness": "Google Fit",
    "com.google.android.apps.healthdata": "Health Connect (telefon)",
  };

  function sourceLabel(pkg) {
    return HC_SOURCE_LABELS[pkg] || pkg;
  }

  function supportsSourcePref() {
    return isNativeAvailable() && typeof window.VitalArcHealthConnect.setPreferredSource === "function";
  }

  function getStoredOrigins() {
    try {
      const arr = JSON.parse(localStorage.getItem(HC_ORIGINS_KEY) || "[]");
      return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x) : [];
    } catch (_) {
      return [];
    }
  }

  function storeOrigins(list) {
    if (!Array.isArray(list)) return;
    const clean = list.filter((x) => typeof x === "string" && x && x !== "com.google.android.apps.healthdata");
    try {
      localStorage.setItem(HC_ORIGINS_KEY, JSON.stringify(clean.slice(0, 12)));
    } catch (_) {}
  }

  function getPreferredSource(st) {
    try {
      if (supportsSourcePref() && typeof window.VitalArcHealthConnect.getPreferredSource === "function") {
        return String(window.VitalArcHealthConnect.getPreferredSource() || "");
      }
    } catch (_) {}
    return String(st?.preferred_source || "");
  }

  function renderSourcePicker(st, nativeOk) {
    const box = document.getElementById("settings-hc-source");
    if (!box) return;
    const permsOk = nativeOk && st.sdk_code === 3 && (st.has_core_permissions || st.granted_count > 0);
    const origins = getStoredOrigins();
    const pref = getPreferredSource(st);
    if (!permsOk || (origins.length < 2 && !pref)) {
      box.classList.add("hidden");
      box.innerHTML = "";
      return;
    }
    const opts = [...origins];
    if (pref && !opts.includes(pref)) opts.push(pref);
    const canSet = supportsSourcePref();
    const optionsHtml = [`<option value=""${pref ? "" : " selected"}>Otomatik (en çok veri gönderen)</option>`]
      .concat(opts.map((pkg) => `<option value="${esc(pkg)}"${pkg === pref ? " selected" : ""}>${esc(sourceLabel(pkg))}</option>`))
      .join("");
    box.innerHTML = `
      <label for="sel-hc-source">Uyku, antrenman ve nabız için ana kaynak</label>
      <select id="sel-hc-source" data-hc-action="set-source"${canSet ? "" : " disabled"}>${optionsHtml}</select>
      <div class="st-status-note" style="margin-top:6px;">${
        canSet
          ? `Telefonunda birden fazla saat uygulaması algılandı (<strong>${esc(opts.map(sourceLabel).join(", "))}</strong>). Uyku ve antrenmanlar çift sayılmaz; çakışmada seçtiğin kaynak esas alınır. Adım ve kalori Health Connect öncelik sırasına göre zaten tekilleştirilir.`
          : "Birden fazla saat uygulaması algılandı. Ana kaynak seçimi için VitalArc uygulamasını güncelle (<strong>v1.0.32+</strong>)."
      }</div>`;
    box.classList.remove("hidden");
  }

  function setPreferredSource(pkg) {
    if (!supportsSourcePref()) {
      toast("Bu özellik için VitalArc uygulamasını güncelle (v1.0.32+).");
      renderConnectionCard();
      return;
    }
    const val = String(pkg || "");
    try {
      window.VitalArcHealthConnect.setPreferredSource(val);
    } catch (e) {
      toast(`Kaynak kaydedilemedi: ${e.message}`);
      return;
    }
    toast(val ? `✓ Ana kaynak: ${sourceLabel(val)} — veriler yeniden eşitleniyor...` : "✓ Ana kaynak otomatik — veriler yeniden eşitleniyor...");
    syncNow({ days: 14, silent: false });
  }

  let _sourceDelegated = false;
  function bindSourceDelegation() {
    if (_sourceDelegated) return;
    _sourceDelegated = true;
    document.addEventListener("change", (ev) => {
      const el = ev.target;
      if (el && el.dataset && el.dataset.hcAction === "set-source") {
        setPreferredSource(el.value);
      }
    });
  }

  function renderConnectionCard() {
    const card = document.getElementById("hc-integration-card");
    if (!card) return;

    const badgeEl = document.getElementById("settings-hc-status-badge");
    const hintEl = document.getElementById("settings-hc-hint");
    const btnConnect = document.getElementById("btn-hc-connect");
    const btnSync = document.getElementById("btn-hc-sync-now");
    const btnOpen = document.getElementById("btn-hc-open-settings");
    const geminiHint = document.getElementById("hc-gemini-hint");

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
      hintHtml = `Health Connect izinleri aktif (<strong>${esc(st.granted_count)}/${esc(st.total_permissions)}</strong> veri türü)${bgPart}.`;
    }

    if (badgeEl) {
      badgeEl.textContent = badgeTxt;
      badgeEl.className = badgeCls;
    }
    if (hintEl) {
      hintEl.innerHTML = hintHtml;
      hintEl.dataset.state = st.has_core_permissions || integ?.connection_status === "CONNECTED" ? "ok" : nativeOk ? "warn" : "idle";
    }

    renderSourcePicker(st, nativeOk);

    if (btnConnect) {
      btnConnect.disabled = !nativeOk || st.sdk_code === 1;
      btnConnect.textContent = st.has_core_permissions ? "İzinleri Güncelle" : "Health Connect'i Bağla";
    }
    if (btnSync) {
      btnSync.disabled = !nativeOk || st.sdk_code !== 3 || (!st.has_core_permissions && st.granted_count === 0);
    }
    if (btnOpen) {
      btnOpen.disabled = !nativeOk || st.sdk_code === 1;
    }
    if (geminiHint) {
      geminiHint.textContent = integ?.has_personal_gemini_key
        ? `Kişisel Gemini anahtarı aktif (${integ.gemini_key_hint || "kayıtlı"})`
        : integ?.allow_system_gemini !== false
        ? "Şu an ortak VitalArc Gemini AI havuzu aktif (isteğe bağlı kendi anahtarını girebilirsin)."
        : "Bu hesapta ortak AI havuzu kapalı; yapay zeka özetleri için kendi Gemini anahtarını girmelisin.";
    }
  }

  async function syncBackgroundConfigIfNeeded(force = false) {
    if (!isNativeAvailable() || !isHealthConnectUser()) return false;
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
        if (Array.isArray(payload?.origins)) storeOrigins(payload.origins);
        const res = await deps.apiCall({
          action: "ingestHealthConnect",
          days: Array.isArray(payload?.days) ? payload.days : [],
          activities: Array.isArray(payload?.activities) ? payload.activities : [],
          body_records: Array.isArray(payload?.body_records) ? payload.body_records : [],
          menstrual_dates: Array.isArray(payload?.menstrual_dates) ? payload.menstrual_dates : [],
          source_app: payload?.source_app || "Health Connect",
          silent,
          run_daily_analysis: true,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.ok === false) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        await syncBackgroundConfigIfNeeded(false);
        if (typeof deps.loadAllData === "function") {
          await deps.loadAllData();
        }
        renderConnectionCard();
        if (!silent) {
          toast(
            `✓ Health Connect eşitlendi (${json?.synced_days ?? 0} gün, ${json?.synced_activities ?? 0} antrenman, ${json?.synced_body ?? 0} tartı)`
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
      btn.textContent = "İzin ekranı açılıyor...";
    }
    try {
      window.VitalArcHealthConnect.requestPermissions();
    } catch (e) {
      renderConnectionCard();
      toast(`Health Connect başlatılamadı: ${e.message}`);
    }
  }

  function onNativePermissionResult(statusJson) {
    let parsed = null;
    try {
      parsed = typeof statusJson === "string" ? JSON.parse(statusJson) : statusJson;
    } catch (_) {}
    renderConnectionCard();
    const granted = Number(parsed?.granted_count ?? getStatus().granted_count ?? 0);
    if (granted > 0 || parsed?.has_core_permissions) {
      toast("✓ Health Connect izinleri onaylandı, son 14 gün eşitleniyor...");
      syncNow({ days: 14, silent: false });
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

  async function savePersonalGeminiKey(ev) {
    if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
    const inp = document.getElementById("inp-hc-gemini-key");
    const btn = document.getElementById("btn-save-hc-gemini");
    const keyVal = inp ? inp.value.trim() : "";
    if (!deps.apiCall) return;
    if (btn) btn.disabled = true;
    try {
      const res = await deps.apiCall({ action: "saveGeminiKey", gemini_api_key: keyVal });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.ok === false) {
        throw new Error(json?.error || "Gemini anahtarı kaydedilemedi.");
      }
      if (inp) inp.value = "";
      if (typeof deps.loadAllData === "function") await deps.loadAllData();
      renderConnectionCard();
      toast(keyVal ? "✓ Kişisel Gemini AI anahtarı kaydedildi." : "✓ Kişisel Gemini anahtarı temizlendi.");
    } catch (err) {
      toast(`Kayıt hatası: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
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
        if (k && (k.startsWith("vitalarc_hc_bg_cfg_") || k === HC_ORIGINS_KEY)) keys.push(k);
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
    }
  }

  window.VitalArcHC = {
    init,
    isNativeAvailable,
    isHealthConnectUser,
    getStatus,
    requestPermissions,
    openSettings,
    syncNow,
    syncBackgroundConfigIfNeeded,
    savePersonalGeminiKey,
    clearOnLogout,
    renderConnectionCard,
    onNativeReadResult,
    onNativePermissionResult,
    setPreferredSource,
  };
})();
