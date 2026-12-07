(function () {
  const DEFAULT_REPO_URL = "https://github.com/testworkteams-png/GarminCoach";
  const DISMISS_STORAGE_KEY = "vitalarc_update_dismiss_v1";

  const _state = {
    engineUrl: "",
    publishableKey: "",
    toast: null,
    installed: null,
    remote: null,
    checking: false,
    lastCheckedAt: 0,
    visBound: false,
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getInstalledInfo() {
    let info = {
      isAndroidNative: false,
      isLegacyApk: false,
      packageName: "com.testworkteams.garmincoach",
      versionCode: 0,
      versionName: null,
      obtainiumInstalled: false,
      obtainiumPackage: null,
    };
    let parsedNative = false;
    try {
      const raw = window.VitalArcApp?.getAppInfoJson?.();
      if (raw) {
        const parsed = JSON.parse(raw);
        info = {
          isAndroidNative: true,
          isLegacyApk: false,
          packageName: parsed.packageName || "com.testworkteams.garmincoach",
          versionCode: Number(parsed.versionCode || 0),
          versionName: parsed.versionName || null,
          obtainiumInstalled: Boolean(parsed.obtainiumInstalled),
          obtainiumPackage: parsed.obtainiumPackage || null,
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
          packageName: "com.testworkteams.garmincoach",
          versionCode: hasHealthConnect ? 124 : 120,
          versionName: hasHealthConnect ? "≤1.0.24" : "≤1.0.21",
          obtainiumInstalled: false,
          obtainiumPackage: null,
        };
      }
    }

    _state.installed = info;
    return info;
  }

  function buildObtainiumConfigJson(repoUrl) {
    const cleanRepo = String(repoUrl || DEFAULT_REPO_URL).replace(/\/+$/, "");
    return {
      id: "com.testworkteams.garmincoach",
      url: cleanRepo,
      author: "testworkteams-png",
      name: "VitalArc",
      preferredApkIndex: 0,
      additionalSettings: JSON.stringify({
        includePrereleases: false,
        fallbackToOlderReleases: true,
        filterReleaseTitlesByRegEx: "",
        verifyLatestTag: false,
        sortMethodChoice: "date",
        useLatestAssetDateAsReleaseDate: false,
        releaseTitleAsVersion: false,
        trackOnly: false,
        versionExtractionRegEx: "",
        matchGroupToUse: "",
        versionDetection: true,
        useVersionCodeAsOSVersion: false,
        apkFilterRegEx: "VitalArc.*\\.apk",
        invertAPKFilter: false,
        autoApkFilterByArch: true,
        appName: "VitalArc",
        appAuthor: "Ali Dinçer Özdemir",
        shizukuPretendOrInstall: false,
        exemptFromBackgroundUpdates: false,
        skipUpdateNotifications: false,
        about: "VitalArc Sağlık & Performans Kokpiti",
      }),
    };
  }

  function buildObtainiumLinks(repoUrl, apkUrl) {
    const cfgStr = JSON.stringify(buildObtainiumConfigJson(repoUrl));
    const deepLink = `obtainium://app/${encodeURIComponent(cfgStr)}`;
    const redirectUrl = `https://apps.obtainium.imranr.dev/redirect?r=${encodeURIComponent(`obtainium://app/${cfgStr}`)}`;
    return {
      deepLink,
      redirectUrl,
      apkUrl: apkUrl || `${String(repoUrl || DEFAULT_REPO_URL).replace(/\/+$/, "")}/releases/latest`,
    };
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

  function openObtainiumUpdate() {
    const links = buildObtainiumLinks(_state.remote?.obtainium_repo_url, _state.remote?.apk_url);
    if (window.VitalArcApp?.openObtainium) {
      const launched = window.VitalArcApp.openObtainium(links.deepLink, links.apkUrl);
      if (!launched) _state.toast?.("Obtainium veya indirme bağlantısı açılamadı.");
      return;
    }
    openExternalFallback(links.redirectUrl);
  }

  function openObtainiumAdd() {
    const links = buildObtainiumLinks(_state.remote?.obtainium_repo_url, _state.remote?.apk_url);
    if (window.VitalArcApp?.openObtainiumAdd) {
      const launched = window.VitalArcApp.openObtainiumAdd(links.deepLink, links.redirectUrl);
      if (!launched) _state.toast?.("Obtainium bağlantısı açılamadı.");
      return;
    }
    openExternalFallback(links.redirectUrl);
  }

  function openApkDownload() {
    const links = buildObtainiumLinks(_state.remote?.obtainium_repo_url, _state.remote?.apk_url);
    if (window.VitalArcApp?.openExternalUrl) {
      window.VitalArcApp.openExternalUrl(links.apkUrl);
      return;
    }
    openExternalFallback(links.apkUrl);
  }

  function renderUpdateUi(opts) {
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;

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
      const priBtn = document.getElementById("btn-force-update-obtainium");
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
      if (priBtn) {
        priBtn.textContent = info.obtainiumInstalled ? "Obtainium'da Güncelle" : "Obtainium ile Kur / Güncelle";
      }
      forceModal.classList.remove("hidden");
      return;
    }

    forceModal?.classList.add("hidden");

    if (!hasUpdate || !bannerEl) {
      bannerEl?.classList.add("hidden");
      return;
    }

    if (!opts?.manual) {
      const dis = getDismissedInfo();
      if (dis && Number(dis.versionCode) === latestCode && Date.now() - Number(dis.at || 0) < 24 * 3600 * 1000) {
        bannerEl.classList.add("hidden");
        return;
      }
    }

    const verLabel = remote.latest_version_name ? `v${remote.latest_version_name}` : `#${latestCode}`;
    const btnLabel = info.obtainiumInstalled
      ? "Obtainium'da Güncelle"
      : info.isLegacyApk
      ? "Obtainium ile Güncelle"
      : "Obtainium'a Ekle / İndir";
    const apkFallbackBtn =
      info.isLegacyApk || !info.obtainiumInstalled
        ? `<button type="button" class="btn btn-sm" onclick="window.VitalArcUpdater.openApkDownload()">APK İndir</button>`
        : "";
    bannerEl.innerHTML = `
      <div class="app-update-banner-main">
        <span class="badge badge-info mono">${esc(verLabel)}</span>
        <div class="app-update-banner-copy">
          <strong>Yeni VitalArc sürümü hazır</strong>
          <span>Yüklü: ${esc(installedLabel)} · Obtainium üzerinden tek dokunuşla güncelleyebilirsiniz.</span>
        </div>
      </div>
      <div class="app-update-banner-actions">
        <button type="button" class="btn btn-primary btn-sm" onclick="window.VitalArcUpdater.openObtainiumUpdate()">${esc(btnLabel)}</button>
        ${apkFallbackBtn}
        <button type="button" class="btn btn-sm" onclick="window.VitalArcUpdater.dismissBanner()">Daha sonra</button>
      </div>
    `;
    bannerEl.classList.remove("hidden");
  }

  function renderSettingsCard() {
    const host = document.getElementById("st-app-version-card");
    if (!host) return;
    const info = _state.installed || getInstalledInfo();
    const remote = _state.remote;
    const latestCode = Number(remote?.latest_version_code || 0);
    const hasUpdate = info.isAndroidNative && info.versionCode > 0 && latestCode > info.versionCode;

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
    const obtStatus = info.isLegacyApk
      ? "Bu APK sürümünde doğrudan Obtainium köprüsü yok — v1.0.25+ kurulduğunda otomatik algılanır."
      : info.isAndroidNative
      ? info.obtainiumInstalled
        ? `Obtainium kurulu (${info.obtainiumPackage})`
        : "Obtainium algılanmadı — tek dokunuşla kur/ekle"
      : "Android APK güncellemeleri Obtainium üzerinden yönetilir";

    host.innerHTML = `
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
      <div class="st-toggle-sub" style="margin-top:8px;">${esc(obtStatus)}</div>
      <div class="updater-actions-row">
        <button type="button" class="btn btn-sm" onclick="window.VitalArcUpdater.checkNow({ manual: true })">
          ${_state.checking ? "Kontrol ediliyor..." : "Güncellemeleri Denetle"}
        </button>
        <button type="button" class="btn btn-primary btn-sm" onclick="window.VitalArcUpdater.openObtainiumUpdate()">
          ${info.obtainiumInstalled ? "Obtainium'u Aç" : "Obtainium ile İndir"}
        </button>
        <button type="button" class="btn btn-sm" onclick="window.VitalArcUpdater.openObtainiumAdd()">
          Obtainium'a Ekle
        </button>
        <button type="button" class="btn btn-sm" onclick="window.VitalArcUpdater.openApkDownload()">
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
      if (res.ok && json.ok) {
        _state.remote = json;
        if (opts?.manual) {
          const info = _state.installed || getInstalledInfo();
          if (info.isAndroidNative && Number(json.latest_version_code || 0) > info.versionCode) {
            _state.toast?.(`Yeni sürüm bulundu: v${json.latest_version_name || json.latest_version_code}`);
          } else if (info.isAndroidNative) {
            _state.toast?.("Uygulamanız güncel.");
          } else {
            _state.toast?.(`Son Android sürümü: v${json.latest_version_name || "--"}`);
          }
        }
      }
    } catch (_) {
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
    renderSettingsCard();
    if (!_state.visBound && typeof document !== "undefined") {
      _state.visBound = true;
      document.addEventListener("visibilitychange", () => {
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

  window.VitalArcUpdater = {
    init,
    checkNow,
    getInstalledInfo,
    openObtainiumUpdate,
    openObtainiumAdd,
    openApkDownload,
    dismissBanner,
    renderSettingsCard,
  };
})();
