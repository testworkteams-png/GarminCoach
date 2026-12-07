(function () {
  const _state = {
    isAdmin: false,
    apiCall: null,
    overview: null,
    editingUser: null,
  };

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtDateShort(iso) {
    if (!iso) return "--";
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch (_) {
      return String(iso).slice(0, 16);
    }
  }

  function initForUser(settings, auth, apiCallFn) {
    _state.apiCall = apiCallFn || null;
    const isAdmin = settings?.role === "admin" || auth?.userId === "c4953941-0b4f-42b1-b18c-a3c8693aa32f";
    _state.isAdmin = Boolean(isAdmin);

    const sideBtn = document.getElementById("nav-btn-admin");
    const menuBtn = document.getElementById("profile-menu-admin");
    if (sideBtn) sideBtn.classList.toggle("hidden", !_state.isAdmin);
    if (menuBtn) menuBtn.classList.toggle("hidden", !_state.isAdmin);
  }

  async function callApi(payload) {
    if (!_state.apiCall) throw new Error("API istemcisi hazır değil.");
    const res = await _state.apiCall(payload);
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    return json;
  }

  async function loadOverview() {
    if (!_state.isAdmin) return;
    const root = document.getElementById("admin-panel-root");
    if (!root) return;
    root.innerHTML = `<div class="card"><p class="card-sub">Yönetim verileri yükleniyor...</p></div>`;
    try {
      const data = await callApi({ action: "adminListOverview" });
      _state.overview = data;
      renderOverview();
    } catch (err) {
      root.innerHTML = `<div class="card"><p class="card-sub" style="color:#cc584c;">Yönetim verisi alınamadı: ${esc(err.message)}</p></div>`;
    }
  }

  function renderOverview() {
    const root = document.getElementById("admin-panel-root");
    const data = _state.overview;
    if (!root || !data) return;

    const users = Array.isArray(data.users) ? data.users : [];
    const invites = Array.isArray(data.invites) ? data.invites : [];
    const rawSum = data.summary || {};
    const sum = {
      total_users: rawSum.total_users ?? users.length,
      active_users: rawSum.active_users ?? users.filter((u) => u.is_active !== false).length,
      connected_devices: rawSum.connected_devices ?? users.filter((u) => u.connection_status === "CONNECTED").length,
      active_invites: rawSum.active_invites ?? invites.filter((c) => c.is_active && Number(c.used_count || 0) < Number(c.max_uses || 1)).length,
    };

    const tierLabels = { free: "Temel", plus: "Plus", pro: "Pro" };
    const tierBadge = (t) => {
      const clean = ["free", "plus", "pro"].includes(String(t)) ? String(t) : "free";
      return `<span class="plan-badge is-${clean}">${esc(tierLabels[clean])}</span>`;
    };
    const tb = rawSum.tier_breakdown || {
      free: users.filter((u) => (u.effective_tier || "free") === "free").length,
      plus: users.filter((u) => u.effective_tier === "plus").length,
      pro: users.filter((u) => u.effective_tier === "pro").length,
    };

    const focusLabels = { sport: "Spor", health: "Sağlık", daily: "Günlük" };
    const statusLabels = { CONNECTED: "Bağlı", ERROR: "Hata", NOT_CONFIGURED: "Kurulum Bekliyor" };

    const usersHtml = users.length
      ? users
          .map((u) => {
        const gSymbol = u.gender === "female" ? " ♀" : u.gender === "male" ? " ♂" : "";
        const gCls = u.gender === "female" ? "is-female" : u.gender === "male" ? "is-male" : "";
        const stCls = u.connection_status === "CONNECTED" ? "badge-ok" : u.connection_status === "ERROR" ? "badge-crit" : "badge-warn";
        const aiTxt = u.has_personal_gemini_key
          ? "Kişisel AI"
          : u.allow_system_gemini
          ? "Sistem AI Açık"
          : "AI Kapalı";
        const effTier = u.effective_tier || u.plan_tier || "free";
        const expTag = u.plan_expires_at ? ` · Bitiş ${String(u.plan_expires_at).slice(0, 10)}` : "";
        const locSrc = String(u.location_source || "DEFAULT");
        const locTag =
          locSrc === "LIVE_GPS"
            ? (u.location_updated_at ? `Canlı GPS · ${fmtDateShort(u.location_updated_at)}` : "Canlı GPS")
            : locSrc === "MANUAL"
            ? "Manuel"
            : locSrc === "GARMIN_GPS"
            ? "Saat GPS"
            : "Varsayılan";

        return `
        <div class="admin-user-card ${u.is_active ? "" : "is-disabled"}">
          <div class="admin-user-head">
            <div>
              <div class="admin-user-name">
                <strong>${esc(u.display_name)}</strong>
                ${tierBadge(effTier)}
                ${gSymbol ? `<span class="gender-mini-badge ${gCls}">${esc(gSymbol.trim())}</span>` : ""}
                ${u.role === "admin" ? `<span class="badge badge-info">Admin</span>` : ""}
                ${!u.is_active ? `<span class="badge badge-crit">Pasif</span>` : ""}
              </div>
              <div class="admin-user-email mono">${esc(u.email || u.user_id)}${esc(expTag)}</div>
            </div>
            <button type="button" class="btn btn-sm" onclick="window.GarminAdmin.openUserModal('${esc(u.user_id)}')">Yönet / Bağla</button>
          </div>
          <div class="admin-user-meta">
            <span class="badge ${stCls}">${esc(statusLabels[u.connection_status] || u.connection_status)}</span>
            <span class="admin-chip">${esc(u.device_model || u.device_brand || "Saat")}</span>
            <span class="admin-chip">${esc(focusLabels[u.focus_mode] || "Spor")}</span>
            <span class="admin-chip">${esc(aiTxt)}</span>
          </div>
          ${u.last_error ? `<div class="admin-user-err">${esc(u.last_error)}</div>` : ""}
          <div class="admin-user-foot mono">
            <span>Son senkron: ${esc(fmtDateShort(u.updated_at))}</span>
            ${u.active_city ? `<span class="admin-user-loc">📍 ${esc(u.active_city)} (${esc(locTag)})</span>` : ""}
          </div>
        </div>`;
          })
          .join("")
      : `<p class="card-sub">Kayıtlı kullanıcı bulunamadı.</p>`;

    const invitesHtml = invites.length
      ? invites
          .map((inv) => {
            const url = `https://vitalarc.alidincerozdemir.com/?invite=${inv.code}`;
            const exhausted = Number(inv.used_count || 0) >= Number(inv.max_uses || 1);
            const active = Boolean(inv.is_active && !exhausted);
            return `
            <div class="admin-invite-row ${active ? "" : "is-expired"}">
              <div class="admin-invite-info">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong class="mono">${esc(inv.code)}</strong>
                  ${tierBadge(inv.assigned_tier || "free")}
                  ${inv.label ? `<span class="admin-invite-label">· ${esc(inv.label)}</span>` : ""}
                </div>
                <div class="admin-invite-sub mono">
                  Kullanım: ${esc(inv.used_count)}/${esc(inv.max_uses)} · ${inv.allow_system_gemini ? "Sistem AI Açık" : "BYOK AI"} · ${active ? "Aktif" : exhausted ? "Kullanıldı" : "İptal"}
                </div>
              </div>
              <div class="admin-invite-actions">
                ${active ? `<button type="button" class="btn btn-sm" onclick="window.GarminAdmin.copyInvite('${esc(url)}', '${esc(inv.code)}')">Link Kopyala</button>` : ""}
                ${active ? `<button type="button" class="btn btn-sm" onclick="window.GarminAdmin.shareInvite('${esc(url)}', '${esc(inv.code)}')">Paylaş</button>` : ""}
                ${inv.is_active ? `<button type="button" class="btn btn-sm" onclick="window.GarminAdmin.revokeInvite('${esc(inv.id)}')">İptal</button>` : ""}
              </div>
            </div>`;
          })
          .join("")
      : `<p class="card-sub">Henüz davet kodu oluşturulmadı.</p>`;

    const appRelCfg = data.app_release?.config || {};
    const appLatest = data.app_release?.latest || null;

    root.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="admin-kpi-box">
          <span>Toplam Kullanıcı</span>
          <strong class="mono">${esc(sum.total_users ?? 0)}</strong>
          <small class="mono admin-kpi-sub">Temel ${esc(tb.free)} · Plus ${esc(tb.plus)} · Pro ${esc(tb.pro)}</small>
        </div>
        <div class="admin-kpi-box">
          <span>Aktif Hesap</span>
          <strong class="mono">${esc(sum.active_users ?? 0)}</strong>
        </div>
        <div class="admin-kpi-box">
          <span>Bağlı Saat</span>
          <strong class="mono">${esc(sum.connected_devices ?? 0)}</strong>
        </div>
        <div class="admin-kpi-box">
          <span>Aktif Davet</span>
          <strong class="mono">${esc(sum.active_invites ?? 0)}</strong>
        </div>
      </div>

      <section class="st-group admin-section">
        <header class="st-group-head">
          <div>
            <h3 class="st-group-title">Yeni Davet Kodu / Linki Oluştur</h3>
            <p class="st-group-sub">Eşin veya aile üyelerin bu linki açtığında doğrudan seçtiğin paketle kolay kayıt ekranına yönlenir</p>
          </div>
          <button type="button" class="btn btn-sm" onclick="window.GarminAdmin.loadOverview()">Yenile</button>
        </header>
        <div class="st-group-body">
          <form class="st-form-2col" onsubmit="window.GarminAdmin.createInvite(event)">
            <div class="field">
              <label for="adm-inv-label">Etiket (kime gönderiliyor?)</label>
              <input id="adm-inv-label" type="text" placeholder="Örn. Eşim - Garmin" maxlength="60" />
            </div>
            <div class="field">
              <label for="adm-inv-uses">Kullanım Limiti</label>
              <select id="adm-inv-uses">
                <option value="1" selected>1 Kişi (Tek Kullanımlık)</option>
                <option value="3">3 Kişi</option>
                <option value="10">10 Kişi</option>
              </select>
            </div>
            <div class="field">
              <label for="adm-inv-tier">Üyelik Segmenti (Paket)</label>
              <select id="adm-inv-tier">
                <option value="free">Temel (Free)</option>
                <option value="plus">Plus (Analiz &amp; Radar)</option>
                <option value="pro" selected>Pro (Tam AI &amp; OCR)</option>
              </select>
            </div>
            <div class="field">
              <label class="auth-remember-row" style="margin:24px 0 0;">
                <input id="adm-inv-gemini" type="checkbox" checked />
                <span>Sistem AI havuzunu kullanabilsin</span>
              </label>
            </div>
            <div class="st-col-span-2 st-form-actions">
              <button type="submit" class="btn btn-primary" id="btn-adm-create-inv">Davet Linki Üret</button>
            </div>
          </form>
          <div id="adm-last-invite-box" class="admin-last-invite hidden"></div>
          <div class="admin-invites-list">${invitesHtml}</div>
        </div>
      </section>

      <section class="st-group admin-section">
        <header class="st-group-head">
          <div>
            <h3 class="st-group-title">Kayıtlı Kullanıcılar &amp; Uzaktan Saat Bağlantısı</h3>
            <p class="st-group-sub">Kullanıcının saatini uzaktan bağlayabilir, üyelik segmentini yükseltip düşürebilirsin</p>
          </div>
        </header>
        <div class="st-group-body">
          <div class="admin-users-list">${usersHtml}</div>
        </div>
      </section>

      <section class="st-group admin-section">
        <header class="st-group-head">
          <div>
            <h3 class="st-group-title">Android APK &amp; Obtainium Güncelleme Yönetimi</h3>
            <p class="st-group-sub">GitHub son APK sürümü: ${esc(appLatest?.latest_version_name ? `v${appLatest.latest_version_name} (Kod: ${appLatest.latest_version_code || "--"})` : "Henüz yayın yok")}</p>
          </div>
        </header>
        <div class="st-group-body">
          <form class="st-form-2col" onsubmit="window.GarminAdmin.saveAppReleaseConfig(event)">
            <div class="field">
              <label for="adm-min-ver-code">Zorunlu Minimum Version Code</label>
              <input id="adm-min-ver-code" type="number" min="0" max="999999" value="${esc(appRelCfg.min_required_version_code ?? 0)}" />
              <small class="st-field-hint">0 = Zorunlu güncelleme kapalı (yalnızca üst banner önerisi)</small>
            </div>
            <div class="field">
              <label for="adm-min-ver-name">Minimum Sürüm Etiketi (opsiyonel)</label>
              <input id="adm-min-ver-name" type="text" placeholder="Örn. 1.0.28" value="${esc(appRelCfg.min_required_version_name || "")}" />
            </div>
            <div class="field st-col-span-2">
              <label for="adm-force-msg">Zorunlu Güncelleme Mesajı</label>
              <input id="adm-force-msg" type="text" maxlength="250" placeholder="Güvenlik ve uyumluluk için lütfen Obtainium üzerinden güncelleyin." value="${esc(appRelCfg.force_update_message || "")}" />
            </div>
            <div class="st-col-span-2 st-form-actions">
              <button type="submit" class="btn btn-primary btn-sm" id="btn-adm-save-release">APK Sürüm Kuralını Kaydet</button>
            </div>
          </form>
        </div>
      </section>
    `;
  }

  async function createInvite(ev) {
    ev.preventDefault();
    const label = document.getElementById("adm-inv-label")?.value?.trim() || "";
    const maxUses = Number(document.getElementById("adm-inv-uses")?.value || 1);
    const assignedTier = document.getElementById("adm-inv-tier")?.value || "free";
    const allowSys = Boolean(document.getElementById("adm-inv-gemini")?.checked);
    const btn = document.getElementById("btn-adm-create-inv");
    if (btn) btn.disabled = true;
    try {
      const data = await callApi({
        action: "adminCreateInvite",
        label,
        max_uses: maxUses,
        assigned_tier: assignedTier,
        allow_system_gemini: allowSys,
      });
      await loadOverview();
      const box = document.getElementById("adm-last-invite-box");
      if (box && data.invite_url) {
        box.classList.remove("hidden");
        box.innerHTML = `
          <div><strong>Hazır Davet Linki (${esc(data.invite.code)}):</strong></div>
          <div class="mono admin-invite-url">${esc(data.invite_url)}</div>
          <div class="admin-invite-actions">
            <button type="button" class="btn btn-primary btn-sm" onclick="window.GarminAdmin.copyInvite('${esc(data.invite_url)}', '${esc(data.invite.code)}')">Linki Kopyala</button>
            <button type="button" class="btn btn-sm" onclick="window.GarminAdmin.shareInvite('${esc(data.invite_url)}', '${esc(data.invite.code)}')">WhatsApp / Paylaş</button>
          </div>`;
      }
      window.showToast?.(`Davet kodu üretildi: ${data.invite?.code}`);
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function revokeInvite(inviteId) {
    try {
      await callApi({ action: "adminRevokeInvite", invite_id: inviteId });
      await loadOverview();
      window.showToast?.("Davet kodu iptal edildi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    }
  }

  async function copyInvite(url, code) {
    try {
      await navigator.clipboard.writeText(url);
      window.showToast?.(`Davet linki kopyalandı (${code})`);
    } catch (_) {
      window.prompt("Davet linkini kopyalayın:", url);
    }
  }

  async function shareInvite(url, code) {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "VitalArc Davetiyesi",
          text: `Uygulamaya kayıt olmak için bu davet linkini kullanabilirsin (Kod: ${code}):`,
          url,
        });
        return;
      } catch (_) {}
    }
    copyInvite(url, code);
  }

  function openUserModal(uid) {
    const user = _state.overview?.users?.find((u) => u.user_id === uid);
    if (!user) return;
    _state.editingUser = user;
    const modal = document.getElementById("admin-user-modal");
    if (!modal) return;

    document.getElementById("adm-edit-uid").value = user.user_id;
    document.getElementById("adm-edit-title").textContent = `${user.display_name} (${user.email || ""})`;
    document.getElementById("adm-edit-name").value = user.display_name || "";
    document.getElementById("adm-edit-gender").value = user.gender || "unspecified";
    document.getElementById("adm-edit-focus").value = user.focus_mode || "sport";
    document.getElementById("adm-edit-brand").value = user.device_brand || "garmin";
    document.getElementById("adm-edit-model").value = user.device_model || "";
    const tierEl = document.getElementById("adm-edit-tier");
    if (tierEl) tierEl.value = user.plan_tier || "free";
    const expEl = document.getElementById("adm-edit-plan-expires");
    if (expEl) expEl.value = user.plan_expires_at ? String(user.plan_expires_at).slice(0, 10) : "";
    document.getElementById("adm-edit-active").checked = Boolean(user.is_active);
    document.getElementById("adm-edit-sys-gemini").checked = Boolean(user.allow_system_gemini);
    document.getElementById("adm-edit-adaptive").checked = Boolean(user.adaptive_baselines);
    document.getElementById("adm-edit-garmin-key").value = "";
    document.getElementById("adm-edit-gemini-key").value = "";
    const gHint = document.getElementById("adm-edit-garmin-hint");
    if (gHint) {
      gHint.textContent = user.has_garmin_key
        ? `Mevcut anahtar: ${user.garmin_key_hint || "Kayıtlı"} · Durum: ${user.connection_status}`
        : "Henüz Garmin anahtarı girilmemiş — aşağıdan uzaktan tanımlayıp eşitleyebilirsin.";
    }
    modal.classList.remove("hidden");
  }

  function closeUserModal() {
    document.getElementById("admin-user-modal")?.classList.add("hidden");
  }

  async function saveUserProfile(ev) {
    ev?.preventDefault?.();
    const target_user_id = document.getElementById("adm-edit-uid")?.value;
    if (!target_user_id) return;
    try {
      await callApi({
        action: "adminUpdateUser",
        target_user_id,
        display_name: document.getElementById("adm-edit-name")?.value?.trim(),
        gender: document.getElementById("adm-edit-gender")?.value,
        focus_mode: document.getElementById("adm-edit-focus")?.value,
        device_brand: document.getElementById("adm-edit-brand")?.value,
        device_model: document.getElementById("adm-edit-model")?.value?.trim(),
        plan_tier: document.getElementById("adm-edit-tier")?.value || "free",
        plan_expires_at: document.getElementById("adm-edit-plan-expires")?.value?.trim() || "",
        is_active: Boolean(document.getElementById("adm-edit-active")?.checked),
        allow_system_gemini: Boolean(document.getElementById("adm-edit-sys-gemini")?.checked),
        adaptive_baselines: Boolean(document.getElementById("adm-edit-adaptive")?.checked),
      });
      closeUserModal();
      await loadOverview();
      window.showToast?.("Kullanıcı profili güncellendi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    }
  }

  async function saveUserGarmin(ev) {
    ev?.preventDefault?.();
    const target_user_id = document.getElementById("adm-edit-uid")?.value;
    const garmin_api_key = document.getElementById("adm-edit-garmin-key")?.value?.trim();
    const gemini_raw = document.getElementById("adm-edit-gemini-key")?.value;
    if (!target_user_id || !garmin_api_key) {
      window.showToast?.("Lütfen Garmin API anahtarı girin.");
      return;
    }
    const btn = document.getElementById("btn-adm-save-garmin");
    if (btn) btn.disabled = true;
    try {
      const payload = {
        action: "adminSetUserIntegration",
        target_user_id,
        garmin_api_key,
        allow_system_gemini: Boolean(document.getElementById("adm-edit-sys-gemini")?.checked),
        sync_now: true,
      };
      if (gemini_raw !== undefined && gemini_raw.trim().length > 0) {
        payload.gemini_api_key = gemini_raw.trim();
      }
      await callApi(payload);
      closeUserModal();
      await loadOverview();
      window.showToast?.("Kullanıcının Garmin saati uzaktan bağlandı ve senkronize edildi!");
    } catch (err) {
      window.showToast?.(`Bağlantı hatası: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function saveAppReleaseConfig(ev) {
    ev?.preventDefault?.();
    const minCode = Number(document.getElementById("adm-min-ver-code")?.value || 0);
    const minName = document.getElementById("adm-min-ver-name")?.value?.trim() || "";
    const forceMsg = document.getElementById("adm-force-msg")?.value?.trim() || "";
    const btn = document.getElementById("btn-adm-save-release");
    if (btn) btn.disabled = true;
    try {
      await callApi({
        action: "adminUpdateAppReleaseConfig",
        min_required_version_code: minCode,
        min_required_version_name: minName,
        force_update_message: forceMsg,
      });
      await loadOverview();
      window.showToast?.("Android APK sürüm kuralı güncellendi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  window.GarminAdmin = {
    initForUser,
    loadOverview,
    createInvite,
    revokeInvite,
    copyInvite,
    shareInvite,
    openUserModal,
    closeUserModal,
    saveUserProfile,
    saveUserGarmin,
    saveAppReleaseConfig,
    isAdmin: () => _state.isAdmin,
  };
})();
