(function () {
  const DEFAULT_REPO_URL = "https://github.com/testworkteams-png/GarminCoach";
  const DISMISS_STORAGE_KEY = "vitalarc_update_dismiss_v1";
  const WEB_BUILD_VERSION = "v433";
  const LAST_APK_KEY = "vitalarc_last_apk_code_v1";
  const SILENT_ASKED_KEY = "vitalarc_silent_scheduled_v1";
  window.__VITALARC_SW_VERSION = WEB_BUILD_VERSION;

  const _state = {
    engineUrl: "",
    publishableKey: "",
    toast: null,
    installed: null,
    remote: null,
    checking: false,
    checkFailed: false,
    lastCheckedAt: 0,
    visBound: false,
    apiCall: null,
    notifyPref: true,
    notifySaving: false,
    download: {
      state: "idle",
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      message: "",
    },
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatMb(bytes) {
    const n = Number(bytes || 0);
    if (!(n > 0)) return "";
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  function getInstalledInfo() {
    let info = {
      isAndroidNative: false,
      isLegacyApk: false,
      supportsSelfUpdate: false,
      canRequestPackageInstalls: false,
      packageName: "com.testworkteams.garmincoach",
      versionCode: 0,
      versionName: null,
    };
    let parsedNative = false;
    try {
      const raw = window.VitalArcApp?.getAppInfoJson?.();
      if (raw) {
        const parsed = JSON.parse(raw);
        info = {
          isAndroidNative: true,
          isLegacyApk: false,
          supportsSelfUpdate: Boolean(parsed.supportsSelfUpdate || window.VitalArcApp?.startSelfUpdate),
          canRequestPackageInstalls: Boolean(parsed.canRequestPackageInstalls),
          packageName: parsed.packageName || "com.testworkteams.garmincoach",
          versionCode: Number(parsed.versionCode || 0),
          versionName: parsed.versionName || null,
          manufacturer: parsed.manufacturer || null,
          supportsSilentUpdate: Boolean(parsed.supportsSilentUpdate && window.VitalArcApp?.scheduleSilentUpdate),
        };
        parsedNative = true;
      }
    } catch (_) {}

    if (!parsedNative) {
      const hasLegacyBridge = Boolean(
        window.GarminNativeShare || window.GarminNativeNotif || window.VitalArcHealthConnect
      );
      let hasCapacitorAndroid = false;
      try {
        hasCapacitorAndroid = Boolean(
          window.Capacitor?.isNativePlatform?.() &&
            (!window.Capacitor?.getPlatform || window.Capacitor.getPlatform() === "android")
        );
      } catch (_) {}
      if (hasLegacyBridge || hasCapacitorAndroid) {
        const hasHealthConnect = Boolean(window.VitalArcHealthConnect);
        info = {
          isAndroidNative: true,
          isLegacyApk: true,
          supportsSelfUpdate: false,
          canRequestPackageInstalls: false,
          packageName: "com.testworkteams.garmincoach",
          versionCode: hasHealthConnect ? 124 : 120,
          versionName: hasHealthConnect ? "≤1.0.24" : "≤1.0.21",
        };
      }
    }

    _state.installed = info;
    return info;
  }

  function getApkDownloadUrl() {
    const cleanRepo = String(_state.remote?.obtainium_repo_url || DEFAULT_REPO_URL).replace(/\/+$/, "");
    return _state.remote?.apk_url || `${cleanRepo}/releases/latest`;
  }

  // v218 — Sessiz güncelleme (APK v1.0.47+, Android 12+): yerel durum (kurulum kaynağı, son oturum sonucu, onay gerekiyor mu).
  function getUpdateStatus() {
    try {
      const raw = window.VitalArcApp?.getUpdateStatusJson?.();
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  // v267 — Yönetici teşhisi: Android sistem izinleri. APK v1.0.57+ tek köprüden; eski APK'larda pil ve konum mevcut
  // köprülerden okunur (src: "legacy"). Okunamayan alan gönderilmez.
  function getSystemStatus() {
    try {
      const raw = window.VitalArcApp?.getSystemStatusJson?.();
      if (raw) return { ...JSON.parse(raw), src: "native" };
    } catch (_) {}
    const o = {};
    try {
      const hc = window.VitalArcHealthConnect;
      if (typeof hc?.isIgnoringBatteryOptimizations === "function") o.battery_unrestricted = Boolean(hc.isIgnoringBatteryOptimizations());
    } catch (_) {}
    try {
      const raw = window.VitalArcLocation?.getStatusJson?.();
      const l = raw ? JSON.parse(raw) : null;
      if (l) Object.assign(o, { loc_fg: Boolean(l.foreground), loc_bg: Boolean(l.background), loc_precise: Boolean(l.precise) });
    } catch (_) {}
    return Object.keys(o).length ? { ...o, src: "legacy" } : null;
  }

  // Rutin ya da önemli fark etmez: güncelleme varsa ve cihaz destekliyorsa arka planda sessiz kurulum planlanır
  // (Wi-Fi, uygulama ön planda değilken). Aynı sürüm için oturum başına bir kez.
  function maybeScheduleSilent() {
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;
    if (!info.supportsSilentUpdate || !remote) return;
    const code = Number(remote.latest_version_code || 0);
    if (!(code > info.versionCode)) return;
    try {
      if (sessionStorage.getItem(SILENT_ASKED_KEY) === String(code)) return;
      sessionStorage.setItem(SILENT_ASKED_KEY, String(code));
    } catch (_) {}
    try {
      window.VitalArcApp.scheduleSilentUpdate(getApkDownloadUrl(), String(code), String(remote.latest_version_name || ""));
    } catch (_) {}
  }

  // Güncelleme kurulduktan sonraki ilk açılışta kısa bilgi (bildirim yerine).
  function announceInstalledOnce() {
    const info = _state.installed || getInstalledInfo();
    if (!info.isAndroidNative || info.isLegacyApk || !(info.versionCode > 0)) return;
    try {
      const prev = Number(localStorage.getItem(LAST_APK_KEY) || 0);
      localStorage.setItem(LAST_APK_KEY, String(info.versionCode));
      if (prev > 0 && info.versionCode > prev) {
        setTimeout(() => _state.toast?.(`VitalArc v${info.versionName || info.versionCode} sürümüne güncellendi.`), 1200);
      }
    } catch (_) {}
  }

  function getDismissedInfo() {
    try {
      const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function dismissBanner() {
    const latestCode = Number(_state.remote?.latest_version_code || 0);
    try {
      localStorage.setItem(
        DISMISS_STORAGE_KEY,
        JSON.stringify({ versionCode: latestCode, at: Date.now() })
      );
    } catch (_) {}
    document.getElementById("app-update-banner")?.classList.add("hidden");
  }

  function openExternalFallback(url) {
    if (!url) return;
    const info = _state.installed || getInstalledInfo();
    if (info.isAndroidNative) {
      window.location.href = url;
      return;
    }
    const w = window.open(url, "_blank", "noopener");
    if (!w) window.location.href = url;
  }

  function openApkDownload() {
    const apkUrl = getApkDownloadUrl();
    if (window.VitalArcApp?.openExternalUrl) {
      window.VitalArcApp.openExternalUrl(apkUrl);
      return;
    }
    openExternalFallback(apkUrl);
  }

  // v130 — Samsung Otomatik Engelleyici rehberi.
  // Otomatik Engelleyici, Play/Galaxy Store dışındaki APK kurulumlarını engeller; uygulama kapatamaz.
  // APK v1.0.28+ native köprüsü (openSecuritySettings) "Güvenlik ve gizlilik" ekranını açar.
  function isSamsungDevice(info) {
    if (/samsung/i.test(String(info?.manufacturer || ""))) return true;
    return /Android[^;]*;\s*SM-[A-Z0-9]/i.test(navigator.userAgent || "");
  }

  function openSecuritySettings() {
    if (window.VitalArcApp?.openSecuritySettings && window.VitalArcApp.openSecuritySettings()) return;
    _state.toast?.("Ayarlar → Güvenlik ve gizlilik → Otomatik Engelleyici yolunu izleyin.");
  }

  function samsungBlockerHintHtml(info, dl) {
    if (!info?.isAndroidNative || !isSamsungDevice(info)) return "";
    const failed = dl?.state === "install_incomplete";
    const canOpen = Boolean(window.VitalArcApp?.openSecuritySettings);
    const lead = failed
      ? "Kurulum tamamlanmadı. Samsung Otomatik Engelleyici açıksa APK kurulumunu engeller."
      : "Samsung kullanıyorsan: Otomatik Engelleyici açıksa kurulum engellenir.";
    return `
      <div class="updater-samsung-hint${failed ? " is-warn" : ""}">
        <span>${esc(lead)} Güncellerken <strong>Ayarlar → Güvenlik ve gizlilik → Otomatik Engelleyici</strong>'yi geçici kapat, kurulumdan sonra yeniden aç.</span>
        ${canOpen ? `<button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.openSecuritySettings()">Güvenlik ayarlarını aç</button>` : ""}
      </div>`;
  }

  function renderProgressMarkup(dl) {
    if (!dl || dl.state === "idle" || dl.state === "cancelled") return "";
    const pct = Math.max(0, Math.min(100, Number(dl.percent || 0)));
    if (dl.state === "error") {
      return `<div class="updater-progress-err">${esc(dl.message || "İndirme başarısız oldu.")}</div>`;
    }
    if (dl.state === "install_incomplete") {
      return `<div class="updater-progress-err">${esc("Kurulum tamamlanmadı — tekrar deneyebilirsiniz.")}</div>`;
    }
    let label = "";
    if (dl.state === "downloading") {
      const dlMb = formatMb(dl.downloadedBytes);
      const totMb = formatMb(dl.totalBytes);
      const sizeStr = dlMb && totMb ? ` (${dlMb} / ${totMb})` : dlMb ? ` (${dlMb})` : "";
      label = `İndiriliyor... %${pct}${sizeStr}`;
    } else if (dl.state === "verifying") {
      label = "Paket doğrulanıyor...";
    } else if (dl.state === "permission_required") {
      label = "Yükleme izni bekleniyor — ayarlardan izin verip geri dönün.";
    } else if (dl.state === "installing") {
      label = "Android kurulum ekranı açılıyor...";
    }
    const barPct = dl.state === "downloading" ? pct : 100;
    return `
      <div class="updater-progress-wrap">
        <div class="updater-progress-track">
          <div class="updater-progress-fill" style="width:${barPct}%;"></div>
        </div>
        <div class="updater-progress-meta">
          <span>${esc(label)}</span>
          <span class="mono">${barPct}%</span>
        </div>
      </div>
    `;
  }

  function startUpdate() {
    const apkUrl = getApkDownloadUrl();
    if (window.VitalArcApp?.startSelfUpdate) {
      const started = window.VitalArcApp.startSelfUpdate(apkUrl);
      if (started) {
        _state.download = {
          state: "downloading",
          percent: 0,
          downloadedBytes: 0,
          totalBytes: 0,
          message: "",
        };
        renderUpdateUi({ manual: true });
      } else {
        _state.toast?.("Güncelleme başlatılamadı — tarayıcıdan indiriliyor...");
        openApkDownload();
      }
      return;
    }
    openApkDownload();
    _state.toast?.("APK indiriliyor — indirme bitince açıp güncelleyin.");
  }

  function cancelUpdate() {
    window.VitalArcApp?.cancelSelfUpdate?.();
    _state.download = {
      state: "idle",
      percent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      message: "",
    };
    renderUpdateUi({ manual: true });
  }

  function onNativeUpdateState(raw) {
    let payload = raw;
    if (typeof raw === "string") {
      try {
        payload = JSON.parse(raw);
      } catch (_) {
        return;
      }
    }
    if (!payload || typeof payload !== "object") return;
    const st = String(payload.state || "idle");
    if (st === "cancelled") {
      _state.download = {
        state: "idle",
        percent: 0,
        downloadedBytes: 0,
        totalBytes: 0,
        message: "",
      };
    } else {
      _state.download = {
        state: st,
        percent: Number(payload.percent || 0),
        downloadedBytes: Number(payload.downloadedBytes || 0),
        totalBytes: Number(payload.totalBytes || 0),
        message: payload.message || "",
      };
    }
    if (st === "installing") _state.installingAt = Date.now();
    if (st === "permission_required") {
      _state.toast?.("Ayarlardan VitalArc için yükleme iznini açıp geri dönün.");
    } else if (st === "error" && payload.message) {
      _state.toast?.(payload.message);
    }
    renderUpdateUi({ manual: true });
  }

  function renderUpdateUi(opts) {
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;
    const dl = _state.download;
    const isActiveDl = dl.state === "downloading" || dl.state === "verifying";

    renderVersionTags();
    renderSettingsCard();

    const bannerEl = document.getElementById("app-update-banner");
    const forceModal = document.getElementById("app-force-update-modal");

    if (!remote || !info.isAndroidNative || !(info.versionCode > 0)) {
      bannerEl?.classList.add("hidden");
      forceModal?.classList.add("hidden");
      return;
    }

    const latestCode = Number(remote.latest_version_code || 0);
    const minCode = Number(remote.min_required_version_code || 0);
    const isForce = minCode > 0 && info.versionCode < minCode;
    const hasUpdate = latestCode > 0 && info.versionCode < latestCode;
    const installedLabel = info.isLegacyApk
      ? `Eski APK (${info.versionName || `#${info.versionCode}`})`
      : info.versionName
      ? `v${info.versionName}`
      : `#${info.versionCode}`;

    if (isForce && forceModal) {
      bannerEl?.classList.add("hidden");
      const msgEl = document.getElementById("app-force-update-msg");
      const verEl = document.getElementById("app-force-update-vers");
      const progEl = document.getElementById("app-force-update-progress");
      const priBtn = document.getElementById("btn-force-update-primary");
      const cancelBtn = document.getElementById("btn-force-update-cancel");
      if (msgEl) {
        msgEl.textContent =
          remote.force_update_message ||
          "Güvenlik ve uyumluluk için uygulamanın yeni sürümüne geçmeniz gerekiyor.";
      }
      if (verEl) {
        const curLabel = info.isLegacyApk
          ? installedLabel
          : info.versionName
          ? `v${info.versionName} (#${info.versionCode})`
          : `#${info.versionCode}`;
        const minLabel = remote.min_required_version_name
          ? `v${remote.min_required_version_name} (#${minCode})`
          : `#${minCode}`;
        const latLabel = remote.latest_version_name
          ? `v${remote.latest_version_name} (#${latestCode})`
          : `#${latestCode}`;
        verEl.textContent = `Yüklü: ${curLabel} · Zorunlu alt sınır: ${minLabel}${latestCode > 0 ? ` · Güncel: ${latLabel}` : ""}`;
      }
      if (progEl) {
        const markup = renderProgressMarkup(dl) + samsungBlockerHintHtml(info, dl);
        progEl.innerHTML = markup;
        progEl.classList.toggle("hidden", !markup);
      }
      if (priBtn) {
        priBtn.disabled = isActiveDl;
        priBtn.textContent = isActiveDl
          ? "İndiriliyor..."
          : dl.state === "error" || dl.state === "install_incomplete"
          ? "Tekrar Dene"
          : "Şimdi Güncelle";
      }
      if (cancelBtn) {
        cancelBtn.classList.toggle("hidden", dl.state !== "downloading");
      }
      forceModal.classList.remove("hidden");
      return;
    }

    forceModal?.classList.add("hidden");

    if (!hasUpdate || !bannerEl) {
      bannerEl?.classList.add("hidden");
      return;
    }

    // v218 — Duyuru seviyesi: rutin sürümde şerit yok (sessiz kurulum ya da Ayarlar'dan elle). İstisna: sessiz kurulum
    // bu cihazda bir kez onay istedi → tek seferlik "bir kez onayla, sonrakiler sessiz" şeridi.
    const ust = info.supportsSilentUpdate ? getUpdateStatus() : null;
    const needsConfirm = Boolean(ust?.needs_confirm && Number(ust.needs_confirm_code || 0) >= latestCode);
    const isRoutine = remote.notify_level === "routine";
    if (isRoutine && !needsConfirm && !opts?.manual && dl.state === "idle") {
      bannerEl.classList.add("hidden");
      return;
    }

    if (!opts?.manual && dl.state === "idle") {
      const dis = getDismissedInfo();
      if (dis && Number(dis.versionCode) === latestCode && Date.now() - Number(dis.at || 0) < 24 * 3600 * 1000) {
        bannerEl.classList.add("hidden");
        return;
      }
    }

    const verLabel = remote.latest_version_name ? `v${remote.latest_version_name}` : `#${latestCode}`;
    const subCopy = needsConfirm
      ? `Yüklü: ${installedLabel} · Bir kez onaylarsan sonraki güncellemeler arka planda, sana sormadan kurulur.`
      : info.supportsSelfUpdate
      ? `Yüklü: ${installedLabel} · Tek dokunuşla uygulama içinden indirip güncelleyebilirsiniz.`
      : `Yüklü: ${installedLabel} · Tek seferlik APK güncellemesi; sonraki sürümler uygulama içinden otomatik kurulur.`;
    const progressHtml = renderProgressMarkup(dl);
    const isRetry = dl.state === "error" || dl.state === "install_incomplete";
    const primaryLabel = isActiveDl ? "İndiriliyor..." : isRetry ? "Tekrar Dene" : "Şimdi Güncelle";
    const samsungHint = samsungBlockerHintHtml(info, dl);

    let actionsHtml = "";
    if (dl.state === "downloading") {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-sm" disabled>${esc(primaryLabel)}</button>
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.cancelUpdate()">İptal</button>
      `;
    } else if (isRetry) {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-sm" data-on-click="window.VitalArcUpdater.startUpdate()">Tekrar Dene</button>
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.openApkDownload()">Tarayıcıdan İndir</button>
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.dismissBanner()">Daha sonra</button>
      `;
    } else {
      actionsHtml = `
        <button type="button" class="btn btn-primary btn-sm" ${isActiveDl ? "disabled" : ""} data-on-click="window.VitalArcUpdater.startUpdate()">${esc(primaryLabel)}</button>
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.dismissBanner()">Daha sonra</button>
      `;
    }

    bannerEl.innerHTML = `
      <div class="app-update-banner-main" style="flex:1 1 260px;">
        <span class="badge badge-info mono">${esc(verLabel)}</span>
        <div class="app-update-banner-copy" style="flex:1 1 auto;">
          <strong>Yeni VitalArc sürümü hazır</strong>
          <span>${esc(subCopy)}</span>
          ${progressHtml}
          ${samsungHint}
        </div>
      </div>
      <div class="app-update-banner-actions">
        ${actionsHtml}
      </div>
    `;
    bannerEl.classList.remove("hidden");
  }

  function renderVersionTags() {
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;
    const latestCode = Number(remote?.latest_version_code || 0);
    const hasUpdate = Boolean(info.isAndroidNative && info.versionCode > 0 && latestCode > info.versionCode);

    let baseText = `VitalArc Web · ${WEB_BUILD_VERSION}`;
    if (info.isAndroidNative && info.versionName && !info.isLegacyApk) {
      baseText = `VitalArc v${info.versionName}`;
    } else if (info.isAndroidNative && info.isLegacyApk) {
      baseText = `VitalArc ${info.versionName || "APK"}`;
    }
    const label = hasUpdate ? `${baseText} · Güncelleme var` : baseText;

    ["profile-version-tag", "side-version-tag"].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = label;
      el.classList.toggle("has-update", hasUpdate);
    });
    // v375 — Sen ekranının altındaki sürüm satırı: güncelleme varsa tek dokunuşla indirmeyi başlatır.
    const me = document.getElementById("me-version");
    if (me) {
      const busy = _state.download?.state === "downloading" || _state.download?.state === "verifying";
      me.innerHTML = hasUpdate
        ? `<button type="button" class="me-version-update" ${busy ? "disabled" : ""} data-on-click="window.VitalArcUpdater.startUpdate()">${esc(baseText)} · ${busy ? "İndiriliyor…" : "Güncelleme var · Şimdi güncelle"}</button>`
        : esc(label);
    }
  }

  function openVersionSettings() {
    window.closeProfileMenu?.();
    if (typeof window.openProfileTab === "function") {
      window.openProfileTab("settings");
    } else {
      document.querySelector('[data-tab="settings"]')?.click();
    }
    window.switchSettingsSubTab?.("account");
    setTimeout(() => {
      document.getElementById("st-app-version-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
  }

  function renderSettingsCard() {
    renderVersionTags();
    const host = document.getElementById("st-app-version-card");
    if (!host) return;
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;
    const dl = _state.download;
    const latestCode = Number(remote?.latest_version_code || 0);
    const hasUpdate = info.isAndroidNative && info.versionCode > 0 && latestCode > info.versionCode;
    const isActiveDl = dl.state === "downloading" || dl.state === "verifying";

    const installedText = info.isLegacyApk
      ? `Eski Android APK (${info.versionName || "≤1.0.24"})`
      : info.isAndroidNative
      ? `${info.versionName ? `v${info.versionName}` : "APK"} (Kod: ${info.versionCode})`
      : "Web / PWA (Tarayıcı)";
    const latestText = remote?.latest_version_name
      ? `v${remote.latest_version_name} (Kod: ${latestCode || "--"})`
      : _state.checking
      ? "Kontrol ediliyor..."
      : "--";
    const ust = info.supportsSilentUpdate ? getUpdateStatus() : null;
    const statusText = !info.isAndroidNative
      ? "Android APK güncellemeleri doğrudan uygulama içinden indirilir"
      : info.supportsSilentUpdate
      ? ust?.needs_confirm
        ? "Sessiz güncelleme için bir kez onay gerekiyor — Şimdi Güncelle'ye dokun"
        : "Güncellemeler Wi-Fi'de, uygulamayı kullanmadığın bir anda sessizce kurulur"
      : info.supportsSelfUpdate
      ? info.canRequestPackageInstalls
        ? "Uygulama içi direkt güncelleme hazır — tek dokunuşla kurulur"
        : "Uygulama içi güncelleme destekleniyor (ilk kurulumda 1 kez izin istenir)"
      : "v1.0.26 kurulduğunda sonraki tüm güncellemeler doğrudan uygulama içinden yapılır";

    const progressHtml = renderProgressMarkup(dl);
    const primaryBtn =
      dl.state === "downloading"
        ? `<button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.cancelUpdate()">İndirmeyi İptal Et</button>`
        : hasUpdate
        ? `<button type="button" class="btn btn-primary btn-sm" ${isActiveDl ? "disabled" : ""} data-on-click="window.VitalArcUpdater.startUpdate()">${isActiveDl ? "İndiriliyor..." : dl.state === "error" || dl.state === "install_incomplete" ? "Tekrar Dene" : "Şimdi Güncelle"}</button>`
        : "";

    const required = info.isAndroidNative && info.versionCode > 0 && info.versionCode < Number(remote?.min_required_version_code);
    const summary = isActiveDl ? "İndirme sürüyor" : dl.state === "error" ? "İndirme başarısız"
      : dl.state === "install_incomplete" ? "Kurulum tamamlanmadı"
      : dl.state === "installing" ? "Kurulum bekleniyor"
      : dl.state === "permission_required" ? "Kurulum izni gerekiyor"
      : required ? "Güncelleme gerekli" : _state.checking ? "Kontrol ediliyor…"
      : _state.checkFailed || !latestCode ? "Sürüm doğrulanamadı" : !info.isAndroidNative ? "Web uygulaması"
      : ust?.needs_confirm ? "Kurulum onayı gerekiyor" : hasUpdate
      ? remote.notify_level === "important" ? "Önemli güncelleme" : "Güncelleme var"
      : info.versionCode > 0 ? "Uygulama güncel" : "Yüklü sürüm bilinmiyor";
    host.innerHTML = `
      ${window.VitalArcFresh?.active() ? `<div class="fa-update"><strong>${summary}</strong><span>Arayüz ${WEB_BUILD_VERSION}</span>
        ${remote?.release_notes ? `<details><summary>Yenilikler · ${esc(latestText)}</summary><p>${esc(remote.release_notes)}</p></details>` : ""}
        ${hasUpdate ? `<details><summary>Kurulum</summary><p>${esc(statusText)}</p></details>` : ""}
      </div>` : ""}
      <div class="updater-settings-grid">
        <div class="updater-kv">
          <span>Yüklü Sürüm</span>
          <strong class="mono">${esc(installedText)}</strong>
        </div>
        <div class="updater-kv">
          <span>Son GitHub Sürümü</span>
          <strong class="mono">${esc(latestText)} ${hasUpdate ? `<span class="badge badge-info" style="margin-left:6px;">Güncelleme Var</span>` : ""}</strong>
        </div>
      </div>
      <div class="st-toggle-sub pro-only" style="margin-top:8px;">${esc(statusText)}</div>
      ${progressHtml}
      ${hasUpdate ? samsungBlockerHintHtml(info, dl) : ""}
      ${
        info.isAndroidNative
          ? `<div class="toggle-row updater-notify-row">
        <div class="st-toggle-copy">
          <div class="st-toggle-title">Güncelleme bildirimleri</div>
          <div class="st-toggle-sub">Yalnız önemli sürümlerde telefona ve Garmin saate bildirim: İndir · Ertele · Atla. Rutin sürümler bildirimsiz kurulur.</div>
        </div>
        <label class="toggle-switch" aria-label="Güncelleme bildirimleri">
          <input type="checkbox" ${_state.notifyPref ? "checked" : ""} ${_state.notifySaving ? "disabled" : ""} data-on-change="window.VitalArcUpdater.setUpdateNotify(this.checked)" />
          <span class="toggle-slider"></span>
        </label>
      </div>`
          : ""
      }
      <div class="updater-actions-row">
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.checkNow({ manual: true })">
          ${_state.checking ? "Kontrol ediliyor..." : "Güncellemeleri Denetle"}
        </button>
        ${primaryBtn}
        <button type="button" class="btn btn-sm" data-on-click="window.VitalArcUpdater.openApkDownload()">
          APK İndir
        </button>
      </div>
    `;
  }

  async function checkNow(opts) {
    if (!_state.engineUrl) return null;
    _state.checking = true;
    renderSettingsCard();
    try {
      const headers = { "Content-Type": "application/json" };
      if (_state.publishableKey) headers.apikey = _state.publishableKey;
      const res = await fetch(_state.engineUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({ action: "checkAppUpdate", force: Boolean(opts?.manual) }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error("Sürüm doğrulanamadı.");
      _state.checkFailed = !(Number(json.latest_version_code) > 0);
      _state.remote = json;
      maybeScheduleSilent();
      if (opts?.manual) {
        const info = _state.installed || getInstalledInfo();
        if (_state.checkFailed) {
          _state.toast?.("Sürüm bilgisi alınamadı.");
        } else if (info.isAndroidNative && Number(json.latest_version_code || 0) > info.versionCode) {
          _state.toast?.(`Yeni sürüm bulundu: v${json.latest_version_name || json.latest_version_code}`);
        } else if (info.isAndroidNative) {
          _state.toast?.("Uygulamanız güncel.");
        } else {
          _state.toast?.(`Son Android sürümü: v${json.latest_version_name || "--"}`);
        }
      }
    } catch (_) {
      _state.checkFailed = true;
      if (opts?.manual) _state.toast?.("Sürüm bilgisi alınamadı.");
    } finally {
      _state.checking = false;
      _state.lastCheckedAt = Date.now();
      renderUpdateUi(opts);
    }
    return _state.remote;
  }

  function init(cfg) {
    _state.engineUrl = cfg?.engineUrl || _state.engineUrl || "";
    _state.publishableKey = cfg?.publishableKey || _state.publishableKey || "";
    if (cfg?.toast) _state.toast = cfg.toast;
    getInstalledInfo();
    announceInstalledOnce();
    renderVersionTags();
    renderSettingsCard();
    if (!_state.visBound && typeof document !== "undefined") {
      _state.visBound = true;
      document.addEventListener("visibilitychange", () => {
        if (
          document.visibilityState === "visible" &&
          _state.download.state === "installing" &&
          Date.now() - (_state.installingAt || 0) > 1500
        ) {
          _state.download = { ..._state.download, state: "install_incomplete", message: "" };
          renderUpdateUi({ manual: true });
        }
        if (
          document.visibilityState === "visible" &&
          !_state.checking &&
          Date.now() - _state.lastCheckedAt > 15 * 60 * 1000
        ) {
          checkNow({ manual: false });
        }
      });
    }
    checkNow({ manual: false });
  }

  // v126 — İstemci sürüm & cihaz bilgisini toplar (yönetim paneli sürüm/telefon rozeti).
  // Cihaz modeli: Android WebView UA'sında açıkça yazar; Chrome'da UA azaltıldığı için Client Hints ile istenir.
  async function collectClientInfo() {
    const info = getInstalledInfo();
    let platform = "browser";
    if (info.isAndroidNative) platform = "android_apk";
    else if (window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone) platform = "pwa";

    const ua = navigator.userAgent || "";
    const device = { brand: null, model: null, os: null };
    const android = ua.match(/Android\s+([\d.]+)(?:;\s*([^;)]+?))?(?:\s+Build\/[^;)]*)?[;)]/);
    if (android) {
      const m = (android[2] || "").trim();
      // Chrome azaltılmış UA: her cihazda sabit "Android 10; K" → gerçek sürüm Client Hints'ten gelir
      device.os = m === "K" ? null : `Android ${android[1]}`;
      if (m && m !== "K" && !/^wv$/i.test(m) && !/^[a-z]{2}[-_][a-z]{2}$/i.test(m)) device.model = m;
    } else if (/iPhone|iPad/.test(ua)) {
      const ios = ua.match(/OS (\d+)[_.](\d+)/);
      device.brand = "Apple";
      device.model = /iPad/.test(ua) ? "iPad" : "iPhone";
      device.os = ios ? `iOS ${ios[1]}.${ios[2]}` : "iOS";
    } else if (/Macintosh/.test(ua)) {
      device.os = "macOS";
    } else if (/Windows/.test(ua)) {
      device.os = "Windows";
    }
    try {
      if ((!device.model || !device.os) && navigator.userAgentData?.getHighEntropyValues) {
        const hi = await navigator.userAgentData.getHighEntropyValues(["model", "platformVersion"]);
        if (hi.model) device.model = hi.model;
        if (!device.os && hi.platform === "Android" && hi.platformVersion) device.os = `Android ${String(hi.platformVersion).split(".")[0]}`;
      }
    } catch (_) {}

    const update = platform === "android_apk" ? getUpdateStatus() : null;
    const sys = platform === "android_apk" ? getSystemStatus() : null;
    return {
      web: WEB_BUILD_VERSION,
      platform,
      apk_name: platform === "android_apk" ? info.versionName : null,
      apk_code: platform === "android_apk" ? info.versionCode : null,
      device,
      ...(update ? { update } : {}),
      ...(sys ? { sys } : {}),
    };
  }

  // v132 — Ayarlardaki "Güncelleme bildirimleri" anahtarı (athlete_settings.app_update_notify).
  function syncUserPrefs(apiCallFn, settings) {
    if (typeof apiCallFn === "function") _state.apiCall = apiCallFn;
    _state.notifyPref = settings?.app_update_notify !== false;
    renderSettingsCard();
  }

  async function setUpdateNotify(enabled) {
    const next = Boolean(enabled);
    if (typeof _state.apiCall !== "function") return;
    _state.notifyPref = next;
    _state.notifySaving = true;
    renderSettingsCard();
    try {
      const res = await _state.apiCall({ action: "setAppUpdateNotify", enabled: next });
      const json = typeof res?.json === "function" ? await res.json() : res;
      if (!json?.ok) throw new Error(json?.error || "Kaydedilemedi");
      _state.toast?.(next ? "Güncelleme bildirimleri açıldı." : "Güncelleme bildirimleri kapatıldı.");
    } catch (_) {
      _state.notifyPref = !next;
      _state.toast?.("Tercih kaydedilemedi, tekrar deneyin.");
    } finally {
      _state.notifySaving = false;
      renderSettingsCard();
    }
  }

  // Sunucudaki son kayıtla karşılaştırır; sürüm/cihaz değiştiyse veya 24 saati geçtiyse gönderir.
  // power_save ve standby_bucket gün içinde sık değişir; tek başına yeniden gönderim sebebi değildir.
  function sysKey(s) {
    if (!s) return null;
    const { power_save, standby_bucket, ...rest } = s;
    return Object.keys(rest).sort().map((k) => [k, rest[k]]);
  }

  async function reportClientInfo(apiCallFn, currentServerInfo) {
    if (typeof apiCallFn !== "function") return;
    try {
      const ci = await collectClientInfo();
      const prev = currentServerInfo || {};
      const prevAt = Date.parse(prev.at || "") || 0;
      const changed =
        prev.web !== ci.web ||
        prev.platform !== ci.platform ||
        (prev.apk_name || null) !== (ci.apk_name || null) ||
        (prev.device?.model || null) !== (ci.device.model || null) ||
        (prev.device?.os || null) !== (ci.device.os || null) ||
        (ci.update && (Number(prev.update?.last_status ?? -9999) !== Number(ci.update.last_status ?? -9999) ||
          Number(prev.update?.last_code || 0) !== Number(ci.update.last_code || 0))) ||
        (ci.sys && JSON.stringify(sysKey(prev.sys)) !== JSON.stringify(sysKey(ci.sys)));
      if (!changed && Date.now() - prevAt < 24 * 60 * 60 * 1000) return;
      await apiCallFn({ action: "reportClientInfo", ...ci });
    } catch (_) {}
  }

  window.VitalArcUpdater = {
    init,
    renderVersionTags,
    collectClientInfo,
    reportClientInfo,
    checkNow,
    getInstalledInfo,
    startUpdate,
    cancelUpdate,
    onNativeUpdateState,
    openApkDownload,
    openVersionSettings,
    dismissBanner,
    renderSettingsCard,
    openSecuritySettings,
    syncUserPrefs,
    setUpdateNotify,
    getUpdateStatus,
  };
})();
