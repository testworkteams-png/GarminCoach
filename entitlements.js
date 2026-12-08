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
        "13 Slaytlı Detaylı Biyometri & Enerji Laboratuvarı",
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
    biometrics_lab: { tier: "plus", title: "13 Slaytlı Biyometri Laboratuvarı", desc: "Uyku mimarisi, HRV koridoru, gün içi Body Battery, stres dağılımı ve Çapraz Trend Lab." },
    muscle_analytics: { tier: "plus", title: "Kas Toparlanma & Kişisel Rekorlar", desc: "48 saatlik kas toparlanma rotasyonu, egzersiz hacim rekorları ve antrenman planı." },
    cycle_radar: { tier: "plus", title: "Döngü Faz Radarı", desc: "Luteal faz fizyolojik nabız/ısı adaptasyonu ve dönemsel hazırlık takibi." },
    archive_export: { tier: "plus", title: "30G Doküman, Sınırsız Arşiv & Dışa Aktarım", desc: "Tüm geçmiş biyometri akışını arayın ve CSV/JSON yedeği alın." },
    history_extended: { tier: "plus", title: "Genişletilmiş Geçmiş & Karşılaştırma", desc: "7 günden uzun biyometri geçmişi ve trend analizleri." },
    daily_ai: { tier: "plus", title: "Günlük AI Özet & Active Intelligence", desc: "Her sabah ve gün içinde biyometrik değişimlerinize özel AI koç özeti." },
    // Pro özellikleri
    ai_coach: { tier: "pro", title: "AI Performans Koçu Sohbeti", desc: "Kendi uyku, HRV, antrenman yükü ve hava verilerinizle kişiselleştirilmiş koç sohbeti." },
    ceo_reports: { tier: "pro", title: "Haftalık Strateji & Aylık CEO AI Raporları", desc: "Dönemsel ilerleme karnesi, MoM trend analizi ve yönetici aksiyon planı." },
    workout_ai: { tier: "pro", title: "Antrenman Sonrası AI Analizi", desc: "Her antrenmandan sonra önceki benzer seanslarla kıyaslamalı AI yorum ve toparlanma reçetesi." },
    scale_ocr_ai: { tier: "pro", title: "Tartı Görseli AI Okuyucu & Vücut Yorumu", desc: "Huawei/Honor akıllı tartı ekran görüntüsünden otomatik veri okuma ve tek seferlik AI değerlendirme." },
    lab_ocr_ai: { tier: "pro", title: "Kan Tahlili PDF/Görsel AI Analizi", desc: "E-Nabız PDF veya laboratuvar fotoğrafını otomatik ayrıştırma ve birleşik AI tahlil özeti." },
    med_ocr_ai: { tier: "pro", title: "İlaç & Takviye Etiketi AI Okuyucu", desc: "Kutu veya reçete fotoğrafından etken madde, doz ve kullanım sıklığını otomatik ekleme." },
  };

  let _rawTier = "free";
  let _effectiveTier = "free";
  let _zodiac = null; // { id, name, range, path } — yalnızca Pro şerit rozetinde
  let _expiresAt = null;
  let _isExpired = false;
  let _isAdmin = false;
  let _userId = null;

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

  function initForUser(settings, auth) {
    _userId = auth?.userId || settings?.user_id || null;
    _isAdmin = Boolean(settings?.role === "admin" || _userId === OWNER_UID);
    _rawTier = normalizeTier(settings?.plan_tier || "free");
    _expiresAt = settings?.plan_expires_at || null;

    if (_isAdmin) {
      _effectiveTier = "pro";
      _isExpired = false;
    } else if (_rawTier !== "free" && _expiresAt) {
      const expMs = Date.parse(String(_expiresAt));
      if (Number.isFinite(expMs) && expMs < Date.now()) {
        _effectiveTier = "free";
        _isExpired = true;
      } else {
        _effectiveTier = _rawTier;
        _isExpired = false;
      }
    } else {
      _effectiveTier = _rawTier;
      _isExpired = false;
    }

    applyUiLocks();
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

  function renderAccountPlanCard() {
    const host = document.getElementById("st-plan-card-body");
    if (!host) return;
    const tInfo = TIERS[_effectiveTier] || TIERS.free;
    const expStr = formatDateTr(_expiresAt);
    const statusLine = _isAdmin
      ? "Yönetici hesabı (tüm Pro özellikler kalıcı olarak açık)"
      : _isExpired
      ? `${tierLabel(_rawTier)} plan süreniz ${expStr || ""} tarihinde dolduğu için Temel plana geçildi.`
      : expStr
      ? `Plan bitiş tarihi: ${expStr}`
      : "Aktif üyelik segmenti";

    host.innerHTML = `
      <div class="plan-account-card">
        <div class="plan-account-head">
          <div>
            <div class="plan-account-title">
              <span>${esc(tInfo.label)} Plan</span>
              ${tierBadgeHtml(_effectiveTier)}
              ${_isExpired ? `<span class="badge badge-warn">Süre Doldu</span>` : ""}
            </div>
            <p class="st-group-sub">${esc(tInfo.tagline)}</p>
          </div>
          ${_effectiveTier !== "pro" ? `<button type="button" class="btn btn-primary btn-sm" onclick="window.VitalArcPlan.openUpgradeModal('ceo_reports')">Planları Karşılaştır</button>` : ""}
        </div>
        <div class="plan-account-meta mono">${esc(statusLine)}</div>
        <ul class="plan-feature-list">
          ${tInfo.highlights.map((h) => `<li>✓ ${esc(h)}</li>`).join("")}
        </ul>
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
      const tierWord = _effectiveTier === "pro" ? "PRO" : "PLUS";
      const title = `${z.sign.name} · ${z.sign.range} — burç kartını aç`;
      const bday = window.GarminProfile?.isBirthdayToday?.(window.__VA_SETTINGS) ? " is-birthday" : "";
      el.className = `ribbon-tier-pill ${badgeCls} has-zodiac is-${z.metal}${bday}`;
      el.innerHTML = `${window.GarminProfile.zodiacSvg(z.sign, "ribbon-zodiac-glyph", z.metal)}<span>${tierWord}</span>`;
      el.dataset.zodiac = z.sign.id;
      el.title = title;
      el.setAttribute("aria-label", title);
    } else {
      el.className = `ribbon-tier-pill ${badgeCls}`;
      el.textContent = badgeTxt;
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
    renderPlanBadge(document.getElementById("settings-plan-badge"), badgeCls, badgeTxt, "");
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

  function openUpgradeModal(featureOrTier) {
    const modal = document.getElementById("plan-upgrade-modal");
    const bodyEl = document.getElementById("plan-upgrade-body");
    if (!modal || !bodyEl) {
      const req = requiredTier(featureOrTier || "pro");
      window.showToast?.(`Bu özellik ${tierLabel(req)} plan gerektirir.`);
      return;
    }

    const req = requiredTier(featureOrTier || "pro");
    const feat = FEATURES[featureOrTier];
    const focusTitle = feat?.title || `${tierLabel(req)} Planı`;
    const focusDesc = feat?.desc || TIERS[req]?.tagline || "";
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
          <span class="mono" style="font-size:11px; color:var(--text-muted);">Mevcut: ${esc(curInfo.label)}${expStr && !_isAdmin ? ` · Bitiş ${esc(expStr)}` : ""}</span>
        </div>
        <h4>${esc(focusTitle)}</h4>
        <p>${esc(focusDesc)}</p>
      </div>
      <div class="plan-compare-grid">${tierCards}</div>
      <div class="plan-upgrade-foot">
        <span>${!featureOrTier && _effectiveTier === "pro" ? "Tüm <strong>Pro</strong> özellikler hesabınızda aktif." : `Hesabınızı <strong>${esc(tierLabel(req))}</strong> segmentine yükseltmek için yöneticinizle iletişime geçebilirsiniz.`}</span>
        <button type="button" class="btn btn-primary btn-sm" onclick="window.VitalArcPlan.closeUpgradeModal()">Tamam</button>
      </div>
    `;

    modal.classList.remove("hidden");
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
    initForUser,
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
  };
})();
