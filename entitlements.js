(function () {
  const OWNER_UID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";

  const TIERS = {
    free: {
      id: "free",
      rank: 0,
      label: "Temel",
      badgeClass: "is-free",
      tagline: "Saat senkronu, canlı hazırlık, hava/AQI ve temel sağlık kaydı",
      highlights: [
        "Garmin & Samsung Health Connect otomatik senkronizasyon",
        "Sabah Hazırlık Skoru & 12 temel biyometri barı",
        "Anlık Yürüyüş & AQI hava kadranı",
        "Antrenman geçmişi, nabız bölgeleri & ter/sıvı telafisi",
        "Manuel tartı, ilaç/takviye & kan tahlili arşivi",
      ],
    },
    plus: {
      id: "plus",
      rank: 1,
      label: "Plus",
      badgeClass: "is-plus",
      tagline: "Derin sağlık analizleri, Bağışıklık Radarı, Biyometri Lab ve Günlük AI",
      highlights: [
        "Temel paketteki tüm özellikler",
        "Bağışıklık & Hastalık Risk Radarı (14G kişisel bazlar)",
        "Detaylı Biyometri & Enerji Laboratuvarı",
        "Anatomik Kas Isı Haritası, 48 Saat Toparlanma & PR Rekorlar",
        "Kadın Döngüsü Faz Radarı & Sınırsız Geçmiş + CSV/JSON Dışa Aktarım",
        "Günlük AI Sabah Özeti & Active Intelligence",
      ],
    },
    pro: {
      id: "pro",
      rank: 2,
      label: "Pro",
      badgeClass: "is-pro",
      tagline: "Kişisel AI Koç, CEO raporları ve görsel/PDF akıllı tarama",
      highlights: [
        "Plus paketindeki tüm özellikler",
        "7/24 AI Performans Koçu Sohbeti",
        "Haftalık Strateji & Aylık CEO Yönetici AI Raporları",
        "Antrenman Sonrası AI Analizi & Push Özetleri",
        "Tartı Ekran Görüntüsü AI OCR + Tek Seferlik Vücut Yorumu",
        "Kan Tahlili PDF/Fotoğraf OCR & İlaç Etiketi AI Okuyucu",
      ],
    },
  };

  const FEATURES = {
    // Plus özellikleri
    immunity_radar: { tier: "plus", title: "Bağışıklık & Hastalık Risk Radarı", desc: "14 günlük kişisel medyan bazlarına göre ateş, nabız ve gece onarım sapmalarını erken yakalayın." },
    biometrics_lab: { tier: "plus", title: "Biyometri Laboratuvarı", desc: "Uyku mimarisi, HRV koridoru, gün içi Body Battery, stres dağılımı ve Çapraz Trend Lab." },
    muscle_analytics: { tier: "plus", title: "Kas Toparlanma & Kişisel Rekorlar", desc: "48 saatlik kas toparlanma rotasyonu, egzersiz hacim rekorları ve antrenman planı." },
    cycle_radar: { tier: "plus", title: "Döngü Faz Radarı", desc: "Luteal faz fizyolojik nabız/ısı adaptasyonu ve dönemsel hazırlık takibi." },
    archive_export: { tier: "plus", title: "30G Doküman, Sınırsız Arşiv & Dışa Aktarım", desc: "Tüm geçmiş biyometri akışını arayın ve CSV/JSON yedeği alın." },
    history_extended: { tier: "plus", title: "Genişletilmiş Geçmiş & Karşılaştırma", desc: "7 günden uzun biyometri geçmişi ve trend analizleri." },
    daily_ai: { tier: "plus", title: "Günlük AI Özet & Active Intelligence", desc: "Her sabah ve gün içinde biyometrik değişimlerinize özel AI koç özeti." },
    // Pro özellikleri
    ai_coach: { tier: "pro", title: "AI Performans Koçu Sohbeti", desc: "Kendi uyku, HRV, antrenman yükü ve hava verilerinizle kişiselleştirilmiş koç sohbeti." },
    ceo_reports: { tier: "pro", title: "Haftalık Strateji & Aylık CEO AI Raporları", desc: "Dönemsel ilerleme karnesi, MoM trend analizi ve yönetici aksiyon planı." },
    workout_ai: { tier: "pro", title: "Antrenman Sonrası AI Analizi", desc: "Her antrenmandan sonra önceki benzer seanslarla kıyaslamalı AI yorum ve toparlanma reçetesi." },
    scale_ocr_ai: { tier: "pro", title: "Tartı Görseli AI Okuyucu & Vücut Yorumu", desc: "Akıllı tartı ekran görüntüsünden otomatik veri okuma ve tek seferlik AI değerlendirme." },
    lab_ocr_ai: { tier: "pro", title: "Kan Tahlili PDF/Görsel AI Analizi", desc: "E-Nabız PDF veya laboratuvar fotoğrafını otomatik ayrıştırma ve birleşik AI tahlil özeti." },
    ecg_ocr_ai: { tier: "pro", title: "EKG PDF/Görsel AI Okuyucu", desc: "Samsung Health Monitor / Apple Watch EKG PDF veya ekran görüntüsünden ritim, nabız ve aralıkları otomatik okuma." },
    bp_ocr_ai: { tier: "pro", title: "Tansiyon Listesi Ekran Görüntüsü AI Okuyucu", desc: "Saat ya da tansiyon aleti uygulamasındaki (Samsung Health Monitor, OMRON, Withings…) tansiyon listesinin ekran görüntüsünden tüm ölçümleri (tarih, büyük/küçük, nabız) tek seferde alma." },
    med_ocr_ai: { tier: "pro", title: "İlaç & Takviye Etiketi AI Okuyucu", desc: "Kutu veya reçete fotoğrafından etken madde, doz ve kullanım sıklığını otomatik ekleme." },
  };

  let _rawTier = "free";
  let _effectiveTier = "free";
  let _zodiac = null; // { id, name, range, path } — yalnızca Pro şerit rozetinde
  let _expiresAt = null;
  let _isExpired = false;
  let _isAdmin = false;
  let _userId = null;
  // v166 — 7 günlük Pro deneme + mağaza aboneliği
  const TRIAL_DAYS = 7;
  let _trialStartedAt = null;
  let _trialEndsAt = null;
  let _storeTier = null;
  let _storeExpiresAt = null;
  let _storeSource = null;
  let _storeWillRenew = null;
  let _source = "free"; // admin | plan | trial | store | free
  let _deps = { apiCall: null, reload: null, toast: null, sb: null };
  let _trialBusy = false;
  let _ufukPlanTab = null;

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeTier(raw) {
    const t = String(raw || "free").toLowerCase();
    return TIERS[t] ? t : "free";
  }

  let expirationTimer;
  let endedTimer;
  function resetSession() {
    clearTimeout(expirationTimer);
    clearTimeout(endedTimer);
    endedTimer = null;
    _userId = null;
    _effectiveTier = _rawTier = _source = "free";
    _isAdmin = _isExpired = false;
    _trialStartedAt = _trialEndsAt = _expiresAt = _storeTier = _storeExpiresAt = null;
    closeUpgradeModal();
    document.getElementById("st-plan-card-body")?.replaceChildren();
  }

  function initForUser(settings, auth) {
    if (_userId && _userId !== (auth?.userId || settings?.user_id)) resetSession();
    clearTimeout(expirationTimer);
    _userId = auth?.userId || settings?.user_id || null;
    _isAdmin = Boolean(settings?.role === "admin" || _userId === OWNER_UID);
    _rawTier = normalizeTier(settings?.plan_tier || "free");
    _expiresAt = settings?.plan_expires_at || null;
    _trialStartedAt = settings?.trial_started_at || null;
    _trialEndsAt = settings?.trial_ends_at || null;
    _storeTier = settings?.store_tier ? normalizeTier(settings.store_tier) : null;
    _storeExpiresAt = settings?.store_expires_at || null;
    _storeSource = settings?.store_source || null;
    _storeWillRenew = settings?.store_will_renew ?? null;

    // v166 — Etkin plan = şu an geçerli en yüksek hak (yönetici planı, Pro deneme, mağaza aboneliği).
    // Sunucudaki resolveEffectiveTier ile aynı kural; asıl yetki kontrolü sunucudadır.
    const now = Date.now();
    const rank = (t) => TIERS[t]?.rank ?? 0;
    let planRank = 0;
    let planExpired = false;
    if (_rawTier !== "free") {
      const expMs = _expiresAt ? Date.parse(String(_expiresAt)) : NaN;
      if (_expiresAt && Number.isFinite(expMs) && expMs < now) planExpired = true;
      else planRank = rank(_rawTier);
    }
    const trialMs = _trialEndsAt ? Date.parse(String(_trialEndsAt)) : NaN;
    const trialRank = Number.isFinite(trialMs) && trialMs > now ? 2 : 0;
    let storeRank = 0;
    if (_storeTier && _storeTier !== "free") {
      const sMs = _storeExpiresAt ? Date.parse(String(_storeExpiresAt)) : NaN;
      if (!_storeExpiresAt || (Number.isFinite(sMs) && sMs > now)) storeRank = rank(_storeTier);
    }

    if (_isAdmin) {
      _effectiveTier = "pro";
      _source = "admin";
      _isExpired = false;
    } else {
      const best = Math.max(planRank, trialRank, storeRank);
      _effectiveTier = best >= 2 ? "pro" : best === 1 ? "plus" : "free";
      _source = best === 0 ? "free" : storeRank === best ? "store" : planRank === best ? "plan" : "trial";
      // "Süre doldu" yalnızca yönetici planı bitti ve başka hak onu karşılamıyorsa gösterilir.
      _isExpired = planExpired && best < rank(_rawTier);
    }

    applyUiLocks();
    window.VitalArcFresh?.renderAccount();
    if (settings?.deletion_requested_at) {
      clearTimeout(endedTimer);
      endedTimer = null;
    } else if (settings) maybeShowTrialEnded();
    const next = Math.min(...[_trialEndsAt, _expiresAt, _storeExpiresAt].map(Date.parse).filter((t) => t > now));
    if (Number.isFinite(next) && !_isAdmin) {
      expirationTimer = setTimeout(() => {
        initForUser(settings, auth);
        window.VitalArcAiSettings?.render();
        _deps.reload?.();
      }, Math.min(next - now + 50, 2147483647));
    }
  }

  function getTier() {
    return _effectiveTier;
  }

  function getRawTier() {
    return _rawTier;
  }

  function isExpired() {
    return _isExpired;
  }

  function getExpiresAt() {
    return _expiresAt;
  }

  function requiredTier(featureOrTier) {
    if (TIERS[featureOrTier]) return featureOrTier;
    return FEATURES[featureOrTier]?.tier || "free";
  }

  function tierLabel(tier) {
    return (TIERS[normalizeTier(tier)] || TIERS.free).label;
  }

  function tierSymbolLabel(tier) {
    const t = normalizeTier(tier);
    if (t === "pro") return "✦ PRO";
    if (t === "plus") return "◆ PLUS";
    return "TEMEL";
  }

  function tierBadgeHtml(tier, extraClass) {
    const t = normalizeTier(tier);
    const info = TIERS[t];
    const cls = extraClass ? ` ${extraClass}` : "";
    return `<span class="plan-badge ${info.badgeClass}${cls}">${esc(tierSymbolLabel(t))}</span>`;
  }

  function can(featureOrMinTier) {
    const req = requiredTier(featureOrMinTier);
    const curRank = TIERS[_effectiveTier]?.rank ?? 0;
    const reqRank = TIERS[req]?.rank ?? 0;
    return curRank >= reqRank;
  }

  function clearLockOverlay(target) {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return;
    el.classList.remove("plan-lock-host", "is-locked-compact");
    const overlays = el.querySelectorAll(":scope > .plan-lock-overlay");
    overlays.forEach((n) => n.remove());
  }

  function renderLockOverlay(target, featureOrTier, customTitle, customDesc, opts) {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el) return;
    const req = requiredTier(featureOrTier);
    const feat = FEATURES[featureOrTier];
    const title = customTitle || feat?.title || `${tierLabel(req)} Özelliği`;
    const desc = customDesc || feat?.desc || `Bu modülü kullanmak için ${tierLabel(req)} planına geçin.`;
    const compact = Boolean(opts?.compact);

    el.classList.add("plan-lock-host");
    el.classList.toggle("is-locked-compact", compact);

    let overlay = el.querySelector(":scope > .plan-lock-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.className = "plan-lock-overlay";
      el.appendChild(overlay);
    }

    overlay.innerHTML = `
      <div class="plan-lock-card">
        <div class="plan-lock-top">
          <span class="plan-lock-ic" aria-hidden="true">🔒</span>
          ${tierBadgeHtml(req)}
        </div>
        <div class="plan-lock-title">${esc(title)}</div>
        <p class="plan-lock-desc">${esc(desc)}</p>
        <button type="button" class="btn btn-primary btn-sm plan-lock-btn" data-upgrade-feature="${esc(featureOrTier)}">
          ${esc(tierLabel(req))} Planı İncele
        </button>
      </div>
    `;

    const btn = overlay.querySelector(".plan-lock-btn");
    if (btn) {
      btn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openUpgradeModal(featureOrTier);
      };
    }
  }

  function applyGate(selectorOrEl, feature, opts) {
    const el = typeof selectorOrEl === "string" ? document.querySelector(selectorOrEl) : selectorOrEl;
    if (!el) return;
    if (can(feature)) {
      clearLockOverlay(el);
    } else {
      renderLockOverlay(el, feature, opts?.title, opts?.desc, opts);
    }
  }

  function formatDateTr(iso) {
    if (!iso) return null;
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(iso));
    } catch (_) {
      return String(iso).slice(0, 10);
    }
  }

  function isTrialActive() {
    return _source === "trial";
  }

  function trialDaysLeft() {
    const ms = _trialEndsAt ? Date.parse(String(_trialEndsAt)) : NaN;
    if (!Number.isFinite(ms)) return 0;
    return Math.max(0, Math.ceil((ms - Date.now()) / 86400000));
  }

  function isTrialEligible() {
    return Boolean(_userId && !_isAdmin && !_trialStartedAt && !_trialEndsAt && _effectiveTier !== "pro");
  }

  function trialEndedRecently() {
    const ms = _trialEndsAt ? Date.parse(String(_trialEndsAt)) : NaN;
    return Number.isFinite(ms) && ms <= Date.now() && _effectiveTier !== "pro";
  }

  // Deneme bittiğinde bir kez plan karşılaştırma penceresi (kullanıcı başına, cihazda hatırlanır).
  function maybeShowTrialEnded() {
    if (!_userId || !trialEndedRecently()) return;
    const key = `vitalarc_trial_end_seen_${_userId}`;
    try {
      if (localStorage.getItem(key)) return;
      if (endedTimer) return;
    } catch (_) {
      return;
    }
    const uid = _userId;
    endedTimer = setTimeout(() => {
      endedTimer = null;
      if (_userId !== uid || !trialEndedRecently()) return;
      try { localStorage.setItem(key, "1"); } catch (_) {}
      openUpgradeModal("pro", { trialEnded: true });
    }, 1800);
  }

  async function startTrial() {
    if (_trialBusy) return;
    if (!isTrialEligible()) {
      toast(_trialStartedAt ? "Pro deneme bu hesapta daha önce kullanıldı." : "Hesabında Pro zaten aktif.");
      return;
    }
    if (typeof _deps.apiCall !== "function") {
      toast("Bağlantı hazır değil, birazdan tekrar dene.");
      return;
    }
    _trialBusy = true;
    document.querySelectorAll('[data-plan-action="start-trial"]').forEach((b) => {
      b.disabled = true;
    });
    try {
      const res = await _deps.apiCall({ action: "startTrial" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      closeUpgradeModal();
      toast(`🎁 ${TRIAL_DAYS} günlük Pro deneme başladı — tüm Pro özellikler açık.`);
      if (typeof _deps.reload === "function") await _deps.reload();
    } catch (err) {
      toast(`Deneme başlatılamadı: ${err.message}`);
    } finally {
      _trialBusy = false;
      document.querySelectorAll('[data-plan-action="start-trial"]').forEach((b) => {
        b.disabled = false;
      });
    }
  }

  function toast(msg) {
    if (typeof _deps.toast === "function") _deps.toast(msg);
    else window.showToast?.(msg);
  }

  function configure(next) {
    if (next && typeof next === "object") _deps = { ..._deps, ...next };
    bindPlanActions();
  }

  let _actionsBound = false;
  function bindPlanActions() {
    if (_actionsBound) return;
    _actionsBound = true;
    document.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("[data-plan-action]");
      if (!btn) return;
      const act = btn.dataset.planAction;
      if (act === "start-trial") {
        ev.preventDefault();
        startTrial();
      } else if (act === "buy") {
        ev.preventDefault();
        Billing.purchase(btn.dataset.product || "");
      } else if (act === "restore") {
        ev.preventDefault();
        Billing.restore();
      } else if (act === "compare") {
        ev.preventDefault();
        openUpgradeModal(btn.dataset.feature || "pro");
      } else if (act === "close") {
        ev.preventDefault();
        closeUpgradeModal();
      }
    });
  }

  // v166 — Mağaza satın alma soyutlaması. Play Store / App Store yayınında RevenueCat Capacitor eklentisi
  // (@revenuecat/purchases-capacitor → Capacitor.Plugins.Purchases) eklenip window.__VA_RC_KEYS ile
  // yapılandırılınca aktif olur. Satın alma sonucu sunucuya store-webhook üzerinden gelir (istemci yetki yazmaz).
  const Billing = {
    _configured: false,
    plugin() {
      return window.Capacitor?.Plugins?.Purchases || null;
    },
    platform() {
      return window.Capacitor?.getPlatform?.() || "web";
    },
    isAvailable() {
      return Boolean(this.plugin() && this._configured);
    },
    async init(userId) {
      const p = this.plugin();
      const keys = window.__VA_RC_KEYS || null;
      const plat = this.platform();
      const apiKey = keys ? (plat === "ios" ? keys.ios : plat === "android" ? keys.android : null) : null;
      if (!p || !apiKey || !userId) return false;
      try {
        if (!this._configured) {
          await p.configure({ apiKey, appUserID: userId });
          this._configured = true;
        } else {
          await p.logIn({ appUserID: userId });
        }
        return true;
      } catch (_) {
        return false;
      }
    },
    async purchase(productId) {
      if (!this.isAvailable()) {
        toast("Uygulama içi satın alma yakında Google Play ve App Store sürümleriyle gelecek. Şimdilik plan için yöneticinle iletişime geç.");
        return false;
      }
      try {
        const p = this.plugin();
        const offerings = await p.getOfferings();
        const pkgs = offerings?.current?.availablePackages || [];
        const pkg = pkgs.find((x) => x?.product?.identifier === productId || x?.product?.identifier?.startsWith(`${productId}:`));
        if (!pkg) throw new Error("Ürün mağazada bulunamadı.");
        await p.purchasePackage({ aPackage: pkg });
        toast("✓ Satın alma alındı. Planın birkaç saniye içinde güncellenecek.");
        this.refreshSoon();
        return true;
      } catch (err) {
        if (err?.userCancelled || err?.code === "1" || /cancel/i.test(String(err?.message || ""))) return false;
        toast(`Satın alma tamamlanamadı: ${err?.message || err}`);
        return false;
      }
    },
    async restore() {
      if (!this.isAvailable()) {
        toast("Geri yüklenecek mağaza satın alımı bulunamadı.");
        return false;
      }
      try {
        await this.plugin().restorePurchases();
        toast("✓ Satın alımlar geri yüklendi. Planın birkaç saniye içinde güncellenecek.");
        this.refreshSoon();
        return true;
      } catch (err) {
        toast(`Geri yükleme başarısız: ${err?.message || err}`);
        return false;
      }
    },
    refreshSoon() {
      [4000, 12000, 30000].forEach((ms) => setTimeout(() => _deps.reload?.(), ms));
    },
  };

  async function loadStoreProducts() {
    if (!_deps.sb) return [];
    try {
      const { data } = await _deps.sb.from("store_products").select("*").eq("is_active", true).order("sort_order");
      return Array.isArray(data) ? data : [];
    } catch (_) {
      return [];
    }
  }

  function afterTrial() {
    const end = Date.parse(_trialEndsAt);
    const valid = (until) => !until || Date.parse(until) > end;
    const plan = valid(_expiresAt) ? _rawTier : "free";
    const store = _storeTier && valid(_storeExpiresAt) ? _storeTier : "free";
    return TIERS[store].rank > TIERS[plan].rank ? store : plan;
  }

  function sourceLine() {
    const expStr = formatDateTr(_expiresAt);
    if (_userId === OWNER_UID) return "Sahip hesabı · Pro erişimi kalıcı";
    if (_isAdmin) return "Yönetici hesabı (tüm Pro özellikler kalıcı olarak açık)";
    if (_source === "trial") {
      const d = trialDaysLeft();
      return `Pro deneme · ${d} gün kaldı (bitiş ${formatDateTr(_trialEndsAt)}). Mevcut haklarına göre sonraki planın ${tierLabel(afterTrial())}.`;
    }
    if (_source === "store") {
      const storeName = _storeSource === "app_store" ? "App Store" : _storeSource === "google_play" ? "Google Play" : "Mağaza";
      const exp = formatDateTr(_storeExpiresAt);
      return `${storeName} aboneliği${exp ? ` · ${_storeWillRenew === false ? "bitiş" : _storeWillRenew === true ? "yenileme" : "mevcut dönem sonu"} ${exp}` : ""}`;
    }
    if (_isExpired && _effectiveTier === "free") return `${tierLabel(_rawTier)} plan süreniz ${expStr || ""} tarihinde dolduğu için Temel plana geçildi.`;
    if (trialEndedRecently()) return `Pro denemen ${formatDateTr(_trialEndsAt)} tarihinde sona erdi. ${tierLabel(_effectiveTier)} planın aktif.`;
    if (_source === "plan") return expStr ? `Plan bitiş tarihi: ${expStr}` : "Aktif üyelik segmenti";
    return "Temel plan";
  }

  const needs = [
    ["free", "Ölçüm ve su takibi"], ["daily_ai", "Günlük YZ özeti"],
    ["history_extended", "Uzun geçmiş"], ["ai_coach", "Koç sohbeti"],
    ["ceo_reports", "Haftalık ve aylık YZ raporları"], ["workout_ai", "Antrenman yorumu"],
    ["lab_ocr_ai", "Belge tarama"],
  ];

  function comparison() {
    const rows = needs.map(([key, label]) => {
      const tier = requiredTier(key);
      return `<tr><th scope="row"><label><input type="checkbox" data-need="${tier}"> ${label}</label></th>
        ${Object.values(TIERS).map((t) => `<td>${t.rank >= TIERS[tier].rank ? "✓" : "—"}</td>`).join("")}</tr>`;
    }).join("");
    const dates = _source==="trial" ? `<div class="fa-trial">
      ${_trialStartedAt ? "<span>Başlangıç · "+esc(formatDateTr(_trialStartedAt))+"</span>" : ""}
      <strong>Bugün · ${esc(trialDaysLeft())} gün kaldı</strong>
      <span>${esc(formatDateTr(_trialEndsAt))} · ${esc(tierLabel(afterTrial()))} planına geçiş</span></div>` : "";
    return dates+`<details class="fa-compare"><summary>Paketleri karşılaştır</summary>
      <p>İstediğin özellikleri seç. Seçim üyeliğini değiştirmez.</p>
      <table><thead><tr><th>Özellik</th><th>Temel</th><th>Plus</th><th>Pro</th></tr></thead>
      <tbody>${rows}</tbody></table><output aria-live="polite"></output></details>`;
  }

  document.addEventListener("click", (ev) => {
    const tabBtn = ev.target?.closest?.("[data-ufuk-plan-tab]");
    if (!tabBtn) return;
    _ufukPlanTab = normalizeTier(tabBtn.getAttribute("data-ufuk-plan-tab"));
    renderAccountPlanCard();
  });
  document.addEventListener("change", (ev) => {
    if (!ev.target.matches?.("[data-need]")) return;
    const box = ev.target.closest(".fa-compare");
    const selected = [...box.querySelectorAll("[data-need]:checked")];
    const min = selected.reduce((t, el) => TIERS[el.dataset.need].rank > t.rank ? TIERS[el.dataset.need] : t, TIERS.free);
    box.querySelector("output").textContent = selected.length
      ? `En düşük uygun paket ${min.label}. ${can(min.id) ? "Mevcut planın yeterli." : ""}` : "";
  });

  function renderAccountPlanCard() {
    const host = document.getElementById("st-plan-card-body");
    if (!host) return;
    const tInfo = TIERS[_effectiveTier] || TIERS.free;
    const actions = [];
    if (isTrialEligible()) {
      actions.push(`<button type="button" class="btn btn-primary btn-sm" data-plan-action="start-trial">${TRIAL_DAYS} gün Pro'yu ücretsiz dene</button>`);
    }
    if (_effectiveTier !== "pro" || _source === "trial") {
      actions.push(`<button type="button" class="btn btn-sm" data-plan-action="compare" data-feature="ceo_reports">Planları Karşılaştır</button>`);
    }
    if (Billing.isAvailable()) {
      actions.push(`<button type="button" class="btn btn-sm" data-plan-action="restore">Satın Alımları Geri Yükle</button>`);
    }

    const isUfuk = Boolean(window.VitalArcFresh?.active() && document.documentElement.hasAttribute("data-ufuk"));
    const tabTier = TIERS[_ufukPlanTab] ? _ufukPlanTab : _effectiveTier;
    const tabInfo = TIERS[tabTier] || tInfo;
    const ufukTabsHtml = isUfuk
      ? `<div class="ufuk-plan-tabs" role="tablist" aria-label="Üyelik seçenekleri">${["free", "plus", "pro"].map((k) => {
          const on = k === tabTier;
          return `<button type="button" role="tab" aria-selected="${on}" class="ufuk-plan-tab${on ? " is-on" : ""}" data-ufuk-plan-tab="${k}">${esc(TIERS[k].label)}</button>`;
        }).join("")}</div>
        <div class="ufuk-plan-panel" data-ufuk-plan-panel="${tabTier}">
          <div class="ufuk-plan-panel-head"><strong>${esc(tabInfo.label)} Plan</strong>${tabTier === _effectiveTier ? `<span class="ufuk-plan-cur">Mevcut</span>` : ""}</div>
          <p>${esc(tabInfo.tagline)}</p>
          <ul>${tabInfo.highlights.slice(0, 4).map((h) => `<li>${esc(h)}</li>`).join("")}</ul>
        </div>`
      : "";
    host.innerHTML = `
      <div class="plan-account-card">
        <div class="plan-account-head">
          <div>
            <div class="plan-account-title">
              <span>${esc(tInfo.label)} Plan</span>
              ${tierBadgeHtml(_effectiveTier)}
              ${_source === "trial" ? `<span class="badge badge-info">Deneme · ${esc(trialDaysLeft())}G</span>` : ""}
              ${_isExpired ? `<span class="badge badge-warn">Süre Doldu</span>` : ""}
            </div>
            <p class="st-group-sub">${esc(tInfo.tagline)}</p>
          </div>
          ${actions.length ? `<div class="plan-account-actions">${actions.join("")}</div>` : ""}
        </div>
        <div class="plan-account-meta mono">${esc(sourceLine())}</div>
        <ul class="plan-feature-list pro-only">
          ${tInfo.highlights.map((h) => `<li>✓ ${esc(h)}</li>`).join("")}
        </ul>
        ${ufukTabsHtml}
        ${window.VitalArcFresh?.active() ? comparison() : ""}
      </div>
    `;
  }

  // Pro → altın, Plus → gümüş burç figürü; Temel planda burç gösterilmez
  function zodiacBadgeState() {
    const metal = window.GarminProfile?.metalForTier?.(_effectiveTier) || null;
    if (!metal || !_zodiac || !window.GarminProfile?.zodiacSvg) return null;
    return { sign: _zodiac, metal };
  }

  function renderRibbonBadge(el, badgeCls, badgeTxt, badgeTitle) {
    const z = zodiacBadgeState();
    if (z) {
      const tierWord = (_effectiveTier === "pro" ? "PRO" : "PLUS") + (isTrialActive() ? ` · ${trialDaysLeft()}G` : "");
      const title = `${z.sign.name} · ${z.sign.range} — burç kartını aç`;
      const bday = window.GarminProfile?.isBirthdayToday?.(window.__VA_SETTINGS) ? " is-birthday" : "";
      el.className = `ribbon-tier-pill ${badgeCls} has-zodiac is-${z.metal}${bday}`;
      el.innerHTML = `${window.GarminProfile.zodiacSvg(z.sign, "ribbon-zodiac-glyph", z.metal)}<span>${tierWord}</span>`;
      el.dataset.zodiac = z.sign.id;
      el.title = title;
      el.setAttribute("aria-label", title);
    } else {
      el.className = `ribbon-tier-pill ${badgeCls}`;
      el.textContent = badgeTxt + (isTrialActive() ? ` · ${trialDaysLeft()}G` : "");
      delete el.dataset.zodiac;
      el.title = badgeTitle;
      el.setAttribute("aria-label", badgeTitle);
    }
  }

  // v144 — Profil menüsü, yan panel ve Ayarlar plan rozetleri: şerit rozetiyle aynı burç madalyonu (Pro altın, Plus gümüş).
  function renderPlanBadge(el, badgeCls, badgeTxt, baseTitle) {
    if (!el) return;
    const z = zodiacBadgeState();
    if (z) {
      const tierWord = _effectiveTier === "pro" ? "PRO" : "PLUS";
      const bday = window.GarminProfile?.isBirthdayToday?.(window.__VA_SETTINGS) ? " is-birthday" : "";
      el.className = `plan-badge ${badgeCls} has-zodiac is-${z.metal}${bday}`;
      el.innerHTML = `${window.GarminProfile.zodiacSvg(z.sign, "ribbon-zodiac-glyph plan-zodiac-glyph", z.metal)}<span>${tierWord}</span>`;
      el.dataset.zodiacOpen = "1";
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.title = `${z.sign.name} · ${z.sign.range} — burç kartını aç`;
    } else {
      el.className = `plan-badge ${badgeCls}`;
      el.textContent = badgeTxt;
      delete el.dataset.zodiacOpen;
      el.removeAttribute("role");
      el.removeAttribute("tabindex");
      if (baseTitle) el.title = baseTitle;
      else el.removeAttribute("title");
    }
  }

  function renderSecondaryBadges() {
    const badgeCls = TIERS[_effectiveTier].badgeClass;
    const badgeTxt = tierSymbolLabel(_effectiveTier);
    renderPlanBadge(document.getElementById("profile-plan-badge"), badgeCls, badgeTxt, "");
    renderPlanBadge(document.getElementById("side-plan-badge"), badgeCls, badgeTxt, `Aktif Plan: ${TIERS[_effectiveTier].label}`);
  }

  function onRibbonBadgeClick() {
    const z = zodiacBadgeState();
    if (z && window.VitalArcZodiac?.openCard) {
      window.VitalArcZodiac.openCard({ sign: z.sign, metal: z.metal, tier: _effectiveTier });
      return;
    }
    openUpgradeModal();
  }

  function getZodiacBadgeState() {
    return zodiacBadgeState();
  }

  function setZodiac(sign) {
    const nextId = sign ? sign.id : null;
    const curId = _zodiac ? _zodiac.id : null;
    _zodiac = sign || null;
    if (nextId === curId) return;
    const ribbonBadge = document.getElementById("ribbon-plan-badge");
    if (ribbonBadge) {
      renderRibbonBadge(
        ribbonBadge,
        TIERS[_effectiveTier].badgeClass,
        tierSymbolLabel(_effectiveTier),
        `Aktif Plan: ${TIERS[_effectiveTier].label} · Plan detaylarını aç`
      );
    }
    renderSecondaryBadges();
  }

  function applyUiLocks() {
    const badgeCls = TIERS[_effectiveTier].badgeClass;
    const badgeTxt = tierSymbolLabel(_effectiveTier);
    const badgeTitle = `Aktif Plan: ${TIERS[_effectiveTier].label} · Plan detaylarını aç`;

    const ribbon = document.getElementById("telemetry-ribbon");
    if (ribbon) {
      ribbon.setAttribute("data-tier", _effectiveTier);
    }
    const ribbonBadge = document.getElementById("ribbon-plan-badge");
    if (ribbonBadge) {
      renderRibbonBadge(ribbonBadge, badgeCls, badgeTxt, badgeTitle);
    }
    // Profil menüsü, yan panel & Ayarlar rozetleri (burç madalyonlu)
    renderSecondaryBadges();

    // Plus modülleri
    applyGate("#immunity-radar-card", "immunity_radar");
    applyGate("#lab-carousel-section", "biometrics_lab");
    applyGate("#measure-content", "biometrics_lab");
    applyGate("#cardio-content", "biometrics_lab", { title: "Kalp sağlığı ayrıntıları", desc: "Ölçüm geçmişi, grafikler ve kayıt işlemleri" });
    applyGate("#cycle-dashboard-card", "cycle_radar", { compact: true });
    applyGate("#health-panel-cycle", "cycle_radar");
    applyGate("#wk-panel-plan", "muscle_analytics");
    applyGate("#wk-panel-records", "muscle_analytics");
    applyGate("#tab-archive", "archive_export");
    applyGate("#ai-daily-insight-card", "daily_ai", { compact: true });

    // Pro modülleri
    applyGate("#ceo-weekly-view", "ceo_reports");
    applyGate("#ceo-monthly-view", "ceo_reports");
    applyGate(".coach-chat-box", "ai_coach", { compact: true });
    const labAiBox = document.getElementById("lab-ai-box");
    if (labAiBox && !labAiBox.classList.contains("hidden")) {
      applyGate(labAiBox, "lab_ocr_ai", { compact: true });
    } else if (labAiBox) {
      clearLockOverlay(labAiBox);
    }

    // Export butonları (Temel planda kilit rozeti)
    const expCsv = document.getElementById("btn-export-csv");
    const expJson = document.getElementById("btn-export-json");
    [expCsv, expJson].forEach((b) => {
      if (!b) return;
      b.classList.toggle("is-plan-gated", !can("archive_export"));
    });

    renderAccountPlanCard();
  }

  function openUpgradeModal(featureOrTier, opts) {
    document.getElementById("fresh-graphs")?.close();
    document.getElementById("measure-detail")?.close();
    document.getElementById("cardio-detail")?.close();
    const modal = document.getElementById("plan-upgrade-modal");
    const bodyEl = document.getElementById("plan-upgrade-body");
    if (!modal || !bodyEl) {
      const req = requiredTier(featureOrTier || "pro");
      window.showToast?.(`Bu özellik ${tierLabel(req)} plan gerektirir.`);
      return;
    }

    const req = requiredTier(featureOrTier || "pro");
    const feat = FEATURES[featureOrTier];
    const trialEnded = Boolean(opts?.trialEnded);
    const focusTitle = trialEnded ? "Pro denemen sona erdi" : feat?.title || `${tierLabel(req)} Planı`;
    const rawDesc = trialEnded
      ? `${tierLabel(_effectiveTier)} planın aktif. Kayıtların korunuyor.`
      : feat?.desc || TIERS[req]?.tagline || "";
    const focusDesc = window.VitalArcFresh?.active?.() ? rawDesc.replace(/Body Battery/g, "Vital Enerji") : rawDesc;
    const curInfo = TIERS[_effectiveTier] || TIERS.free;
    const expStr = formatDateTr(_expiresAt);

    const tierCards = ["free", "plus", "pro"]
      .map((tKey) => {
        const t = TIERS[tKey];
        const isCurrent = tKey === _effectiveTier;
        const isTarget = tKey === req;
        return `
          <div class="plan-compare-card ${isCurrent ? "is-current" : ""} ${isTarget ? "is-target" : ""}">
            <div class="plan-compare-head">
              <div>
                <strong>${esc(t.label)}</strong>
                ${tierBadgeHtml(tKey)}
              </div>
              ${isCurrent ? `<span class="badge badge-ok">Mevcut Plan</span>` : isTarget ? `<span class="badge badge-info">Önerilen</span>` : ""}
            </div>
            <p class="plan-compare-tag">${esc(t.tagline)}</p>
            <ul class="plan-feature-list">
              ${t.highlights.map((h) => `<li>✓ ${esc(h)}</li>`).join("")}
            </ul>
          </div>
        `;
      })
      .join("");

    bodyEl.innerHTML = `
      <div class="plan-upgrade-hero">
        <div class="plan-upgrade-hero-top">
          ${tierBadgeHtml(req)}
          <span class="mono" style="font-size:11px; color:var(--text-muted);">Mevcut: ${esc(curInfo.label)}${_source === "trial" ? ` · Deneme ${esc(trialDaysLeft())}G` : expStr && !_isAdmin && _source === "plan" ? ` · Bitiş ${esc(expStr)}` : ""}</span>
        </div>
        <h4>${esc(focusTitle)}</h4>
        <p>${esc(focusDesc)}</p>
      </div>
      <div class="plan-compare-grid">${tierCards}</div>
      <div id="plan-store-products" class="plan-store-products hidden"></div>
      <div class="plan-upgrade-foot">
        <span>${
          _effectiveTier === "pro" && _source !== "trial"
            ? "Tüm <strong>Pro</strong> özellikler hesabınızda aktif."
            : isTrialEligible()
            ? `Kart bilgisi gerekmeden <strong>${TRIAL_DAYS} gün</strong> boyunca tüm Pro özellikleri dene.`
            : Billing.isAvailable()
            ? "Aboneliğini mağaza hesabınla yönetebilir, istediğin zaman iptal edebilirsin."
            : `Hesabınızı <strong>${esc(tierLabel(req))}</strong> segmentine yükseltmek için yöneticinizle iletişime geçebilirsiniz.`
        }</span>
        <div class="plan-upgrade-foot-actions">
          ${isTrialEligible() ? `<button type="button" class="btn btn-primary btn-sm" data-plan-action="start-trial">${TRIAL_DAYS} gün ücretsiz dene</button>` : ""}
          ${Billing.isAvailable() ? `<button type="button" class="btn btn-sm" data-plan-action="restore">Geri Yükle</button>` : ""}
          <button type="button" class="btn btn-sm${isTrialEligible() ? "" : " btn-primary"}" data-plan-action="close">Tamam</button>
        </div>
      </div>
    `;

    modal.classList.remove("hidden");
    if (Billing.isAvailable() && !(_effectiveTier === "pro" && _source !== "trial")) renderStoreProducts();
  }

  async function renderStoreProducts() {
    const host = document.getElementById("plan-store-products");
    if (!host) return;
    const products = await loadStoreProducts();
    const plat = Billing.platform() === "ios" ? "app_store" : "google_play";
    const list = products.filter((p) => p.platform === "any" || p.platform === plat);
    if (!list.length) return;
    host.innerHTML = list
      .map(
        (p) => `<button type="button" class="plan-store-btn" data-plan-action="buy" data-product="${esc(p.product_id)}">
          <strong>${esc(p.display_name)}</strong>${p.price_hint ? `<span class="mono">${esc(p.price_hint)}</span>` : ""}
        </button>`
      )
      .join("");
    host.classList.remove("hidden");
  }

  function closeUpgradeModal() {
    document.getElementById("plan-upgrade-modal")?.classList.add("hidden");
  }

  window.VitalArcPlan = {
    TIERS,
    setZodiac,
    onRibbonBadgeClick,
    getZodiacBadgeState,
    FEATURES,
    initForUser, resetSession, sourceLine, comparison,
    getTier,
    getRawTier,
    isExpired,
    getExpiresAt,
    can,
    requiredTier,
    tierLabel,
    tierBadgeHtml,
    renderLockOverlay,
    clearLockOverlay,
    openUpgradeModal,
    closeUpgradeModal,
    applyUiLocks,
    renderAccountPlanCard,
    configure,
    startTrial,
    isTrialActive,
    isTrialEligible,
    trialDaysLeft,
    getSource: () => _source,
  };
  window.VitalArcBilling = Billing;
})();
