/* VitalArc — Arka plan telefon konumu (yalnızca Android APK)
 * Garmin senkronu konum taşımaz; uygulama kapalıyken "Konum" bayatlamasın diye
 * APK saatlik WorkManager görevi telefonun son bilinen konumunu gönderir.
 * Yönetici "Konumu şimdi yenile" ile sessiz push atabilir. Kullanıcı açıkça açar (bg_location_enabled).
 */
(function () {
  "use strict";

  const CFG_KEY = "vitalarc_bgloc_cfg";
  let _settings = null;
  let _busy = false;

  const native = () => window.VitalArcLocation || null;

  function nativeStatus() {
    const n = native();
    if (!n?.getStatusJson) return null;
    try {
      return JSON.parse(n.getStatusJson()) || null;
    } catch (_) {
      return null;
    }
  }

  function relTime(ms) {
    if (!ms) return "";
    const diff = Math.max(0, Date.now() - ms);
    const m = Math.round(diff / 60000);
    if (m < 1) return "az önce";
    if (m < 60) return `${m} dk önce`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} sa önce`;
    return `${Math.round(h / 24)} gün önce`;
  }

  // Sunucudan cihaz anahtarı alır ve yerel görevi kurar (günde en fazla bir kez, ya da zorla).
  async function configureNative(force) {
    const n = native();
    if (!n?.configure || typeof apiCall !== "function") return false;
    const uid = _settings?.user_id || "";
    if (!force) {
      try {
        const c = JSON.parse(localStorage.getItem(CFG_KEY) || "null");
        const st = nativeStatus();
        if (c && c.uid === uid && st?.configured && Date.now() - Number(c.ts || 0) < 24 * 3600 * 1000) return true;
      } catch (_) {}
    }
    try {
      const res = await apiCall({ action: "issueHealthConnectSyncToken" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json.token) return false;
      if (!uid || uid !== _settings?.user_id || !_settings.bg_location_enabled || _settings.manual_city_override?.trim()) return false;
      n.configure(json.token, ENGINE_URL, true);
      try {
        localStorage.setItem(CFG_KEY, JSON.stringify({ uid, ts: Date.now() }));
      } catch (_) {}
      return true;
    } catch (_) {
      return false;
    }
  }

  function render() {
    const box = document.getElementById("bg-loc-block");
    if (!box) return;
    const n = native();
    if (!n) {
      box.classList.add("hidden");
      return;
    }
    box.classList.remove("hidden");
    const fixed = Boolean(_settings?.manual_city_override?.trim());
    const enabled = !fixed && _settings?.bg_location_enabled === true;
    const st = nativeStatus() || {};
    const tgl = document.getElementById("toggle-bg-location");
    if (tgl) { tgl.checked = enabled; tgl.disabled = fixed; }

    const stateEl = document.getElementById("bg-loc-state");
    const actEl = document.getElementById("bg-loc-actions");
    if (!stateEl || !actEl) return;

    let line = "";
    let cls = "";
    let actions = "";
    if (fixed) {
      line = "Sabit şehir seçili. Arka planda konum gönderilmez.";
    } else if (!enabled) {
      line = "Kapalı — konum yalnızca uygulamayı açtığında güncellenir.";
    } else if (!st.foreground) {
      line = "Konum izni verilmemiş.";
      cls = "is-warn";
      actions = `<button type="button" class="btn btn-sm" data-bgloc="perm-fg">Konum iznini ver</button>`;
    } else if (!st.background) {
      line = "Arka plan için “Her zaman izin ver” seçilmeli.";
      cls = "is-warn";
      actions = `<button type="button" class="btn btn-sm" data-bgloc="perm-bg">Her zaman izin ver</button><button type="button" class="btn btn-sm" data-bgloc="settings">Uygulama ayarları</button>`;
    } else {
      const last = st.last_at ? `Son gönderim ${relTime(st.last_at)}` : "Henüz gönderim yok";
      line = st.last_err ? `${last} · ${st.last_err}` : `Açık · ${last}`;
      cls = st.last_err ? "is-warn" : "is-ok";
      actions = `<button type="button" class="btn btn-sm" data-bgloc="now">Şimdi gönder</button>`;
    }
    stateEl.className = `st-bgloc-state ${cls}`;
    stateEl.textContent = line;
    actEl.innerHTML = actions;
  }

  async function setEnabled(enabled) {
    if (_busy || typeof apiCall !== "function" || (enabled && _settings?.manual_city_override?.trim())) return;
    const uid = _settings?.user_id;
    _busy = true;
    const tgl = document.getElementById("toggle-bg-location");
    try {
      const res = await apiCall({ action: "setBgLocation", enabled });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.ok === false) throw new Error(json.error || "Kaydedilemedi.");
      if (!_settings || _settings.user_id !== uid || (enabled && _settings.manual_city_override?.trim())) return;
      _settings.bg_location_enabled = enabled;
      if (enabled) {
        if (!await configureNative(true)) return;
        const st = nativeStatus() || {};
        if (!st.background) native()?.requestBackgroundPermission?.();
        else native()?.reportNow?.();
        window.showToast?.("Arka plan konumu açıldı.");
      } else {
        native()?.clear?.();
        try {
          localStorage.removeItem(CFG_KEY);
        } catch (_) {}
        window.showToast?.("Arka plan konumu kapatıldı.");
      }
    } catch (err) {
      if (tgl) tgl.checked = !enabled;
      window.showToast?.(`Hata: ${err?.message || err}`);
    } finally {
      _busy = false;
      render();
    }
  }

  // app.js ayarlar yüklenince çağırır
  function onSettings(s) {
    _settings = s || null;
    const n = native();
    if (n && s) {
      if (!s.manual_city_override?.trim() && s.bg_location_enabled === true) configureNative(false).then(render);
      else if (nativeStatus()?.configured) n.clear?.();
    }
    render();
  }

  // Yerel izin sonucu / onResume
  function onNativeStatus() {
    render();
    if (!_settings?.manual_city_override?.trim() && _settings?.bg_location_enabled === true) {
      const st = nativeStatus() || {};
      if (st.background && !st.last_at) native()?.reportNow?.();
    }
  }

  function clearOnLogout() {
    try {
      native()?.clear?.();
      localStorage.removeItem(CFG_KEY);
    } catch (_) {}
    _settings = null;
  }

  document.addEventListener("change", (ev) => {
    if (ev.target?.id === "toggle-bg-location") {
      ev.stopPropagation();
      setEnabled(Boolean(ev.target.checked));
    }
  });

  document.addEventListener("click", (ev) => {
    const btn = ev.target.closest?.("[data-bgloc]");
    if (!btn) return;
    const act = btn.getAttribute("data-bgloc");
    const n = native();
    if (!n) return;
    if (act === "perm-fg") n.requestForegroundPermission?.();
    else if (act === "perm-bg") n.requestBackgroundPermission?.();
    else if (act === "settings") n.openAppSettings?.();
    else if (act === "now") {
      n.reportNow?.();
      window.showToast?.("Konum arka planda gönderiliyor…");
      setTimeout(render, 25000);
    }
  });

  window.VitalArcBgLocation = { onSettings, onNativeStatus, render, clearOnLogout };
})();
