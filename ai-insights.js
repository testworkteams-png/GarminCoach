(function () {
  "use strict";

  const SUPABASE_URL = "https://htooqswstuuzslvrgxsx.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5_1RDXV8unnW9ttkHEA_HQ_n8fJrt4I";
  const AI_ENGINE_URL = `${SUPABASE_URL}/functions/v1/ai-insights-engine`;
  const DAILY_NOTIF_ID = 202601;

  const CAT_LABELS = {
    uyku: { icon: "😴", text: "Uyku", cls: "badge-info" },
    antrenman: { icon: "🏃", text: "Antrenman", cls: "badge-ok" },
    toparlanma: { icon: "🔋", text: "Toparlanma", cls: "badge-warn" },
    genel: { icon: "✨", text: "Genel Ritim", cls: "badge-info" },
  };

  const moduleState = {
    auth: null,
    sbClient: null,
    insight: null,
    prefs: {
      ai_insights_enabled: true,
      daily_notification_enabled: true,
      notification_time: "09:00",
    },
    loading: false,
    voting: false,
    listenerAttached: false,
    actionTokenSynced: false,
  };

  const ISTANBUL_ISO_FMT = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(msg) {
    if (typeof window.showToast === "function") {
      window.showToast(msg);
    }
  }

  async function aiApiCall(payload) {
    let token = moduleState.auth?.accessToken || null;
    try {
      if (moduleState.sbClient?.auth?.getSession) {
        const { data } = await moduleState.sbClient.auth.getSession();
        if (data?.session?.access_token) {
          token = data.session.access_token;
        }
      }
    } catch (_) {}

    if (!token) throw new Error("Oturum bulunamadı.");

    const res = await fetch(AI_ENGINE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    if (json?.native_action_token) {
      try {
        window.GarminNativeNotif?.saveActionToken?.(json.native_action_token);
        moduleState.actionTokenSynced = true;
      } catch (_) {}
    }
    return json;
  }

  function attachLocalNotificationTapListener() {
    if (moduleState.listenerAttached) return;
    const localNotifs = window.Capacitor?.Plugins?.LocalNotifications;
    if (!localNotifs || typeof localNotifs.addListener !== "function") return;
    moduleState.listenerAttached = true;

    try {
      localNotifs.addListener("localNotificationActionPerformed", (action) => {
        const extra = action?.notification?.extra || {};
        if (extra.focus_card === "ai-daily-insight-card" || extra.type === "AI_INSIGHT") {
          setTimeout(() => window.focusAiInsightCard(), 180);
        }
      });
    } catch (_) {}
  }

  async function syncLocalDailyNotification(insight) {
    attachLocalNotificationTapListener();

    const localNotifs = window.Capacitor?.Plugins?.LocalNotifications;
    const enabled =
      moduleState.prefs.ai_insights_enabled !== false &&
      moduleState.prefs.daily_notification_enabled !== false;

    const hintEl = document.getElementById("ai-notif-cap-hint");
    const fcmActive = Boolean(window.GarminNativeNotif?.isFcmAvailable?.());

    if (fcmActive) {
      if (localNotifs) {
        try {
          await localNotifs.cancel({ notifications: [{ id: DAILY_NOTIF_ID }] });
        } catch (_) {}
      }
      if (hintEl) {
        hintEl.textContent = enabled
          ? `Firebase Push aktif: Her gün ${moduleState.prefs.notification_time} saatinde günlük özet kısa bildirim olarak cihazınıza iletilir; oylamayı uygulamadaki kartta yapabilirsin.`
          : "Günlük özet bildirimleri kapalı.";
      }
      return;
    }

    if (!localNotifs) {
      if (hintEl) {
        hintEl.textContent = enabled
          ? `Web sürümündesiniz: ${moduleState.prefs.notification_time} saati uygulama içi bildirim zamanlayıcısına kaydedildi. Android APK'da Firebase Push aktif olur.`
          : "Günlük özet bildirimleri kapalı.";
      }
      return;
    }

    try {
      // Eski zamanlamayı önce temizle (kapatıldıysa tamamen iptal eder, açıksa günceller)
      await localNotifs.cancel({ notifications: [{ id: DAILY_NOTIF_ID }] });

      if (!enabled) {
        if (hintEl) {
          hintEl.textContent = "Günlük bildirimler kapalı · Cihazdaki tüm zamanlı bildirimler iptal edildi.";
        }
        return;
      }

      let perm = await localNotifs.checkPermissions();
      if (perm.display !== "granted" && !window.VitalArcFresh?.active()) {
        perm = await localNotifs.requestPermissions();
      }
      if (perm.display !== "granted") {
        if (hintEl) {
          hintEl.textContent = "Android bildirim izni verilmedi. Cihaz ayarlarından bildirim iznini açın.";
        }
        return;
      }

      const m = String(moduleState.prefs.notification_time || "09:00").match(/^(\d{2}):(\d{2})$/);
      const hour = m ? Number(m[1]) : 9;
      const minute = m ? Number(m[2]) : 0;

      const shortBody = insight?.summary
        ? String(insight.summary).trim().slice(0, 140)
        : "Bugünkü saat verilerine göre hazırlanan yapay zeka özetin seni bekliyor.";
      const fullBody = insight?.summary
        ? `${String(insight.summary).trim()}${insight.action_tip ? `\n\n💡 Öneri: ${String(insight.action_tip).trim()}` : ""}`
        : shortBody;

      const privatePreview = window.VitalArcFresh?.active();
      await localNotifs.schedule({
        notifications: [
          {
            id: DAILY_NOTIF_ID,
            title: privatePreview ? "VitalArc" : insight?.title ? `✨ ${insight.title}` : "✨ Active Intelligence · Günlük AI Özeti",
            body: privatePreview ? "Yeni bildirimin var." : shortBody,
            largeBody: privatePreview ? "Ayrıntıları uygulamada incele." : fullBody,
            summaryText: privatePreview ? "VitalArc" : "Günlük AI Özeti",
            schedule: {
              on: { hour, minute },
              repeats: true,
              allowWhileIdle: true,
            },
            extra: {
              tab: "weekly",
              mode: "daily",
              focus_card: "ai-daily-insight-card",
            },
          },
        ],
      });

      if (hintEl) {
        hintEl.textContent = `Android cihaz alarmı aktif: Her gün ${moduleState.prefs.notification_time} saatinde bildirim gönderilir.`;
      }
    } catch (err) {
      if (hintEl) {
        hintEl.textContent = `Cihaz bildirimi ayarlanamadı: ${err?.message || err}`;
      }
    }
  }

  function renderSettingsControls() {
    const aiToggle = document.getElementById("toggle-ai-insights");
    const notifToggle = document.getElementById("toggle-daily-notif");
    const timeInp = document.getElementById("inp-notif-time");
    const timeRow = document.getElementById("ai-notif-time-row");

    if (aiToggle) aiToggle.checked = moduleState.prefs.ai_insights_enabled !== false;
    if (notifToggle) notifToggle.checked = moduleState.prefs.daily_notification_enabled !== false;
    if (timeInp) {
      timeInp.value = moduleState.prefs.notification_time || "09:00";
      timeInp.disabled = moduleState.prefs.daily_notification_enabled === false;
    }
    if (timeRow) {
      timeRow.style.opacity = moduleState.prefs.daily_notification_enabled === false ? "0.48" : "1";
    }
  }

  const ACC_KEY = "garmincoach.aiInsightExpanded";

  function shortSummary(txt) {
    const t = String(txt || "").trim();
    if (!t) return "--";
    const m = t.match(/^.+?[.!?](\s|$)/);
    const first = (m ? m[0] : t).trim();
    return first.length > 140 ? first.slice(0, 137).trimEnd() + "…" : first;
  }

  function setAiAccordion(open, persist) {
    const card = document.getElementById("ai-daily-insight-card");
    const btn = document.getElementById("ai-acc-toggle");
    if (!card) return;
    card.classList.toggle("is-open", open);
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (persist) {
      try { localStorage.setItem(ACC_KEY, open ? "1" : "0"); } catch (_) {}
    }
  }

  window.toggleAiInsightAccordion = function () {
    const card = document.getElementById("ai-daily-insight-card");
    setAiAccordion(!card?.classList.contains("is-open"), true);
  };

  function initAiAccordion() {
    let open = false;
    try { open = localStorage.getItem(ACC_KEY) === "1"; } catch (_) {}
    setAiAccordion(open, false);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initAiAccordion);
  } else {
    initAiAccordion();
  }

  function renderInsightCard() {
    const card = document.getElementById("ai-daily-insight-card");
    const catBadge = document.getElementById("ai-insight-cat-badge");
    const dateBadge = document.getElementById("ai-insight-date-badge");
    const titleEl = document.getElementById("ai-insight-title");
    const summaryEl = document.getElementById("ai-insight-summary");
    const tipEl = document.getElementById("ai-insight-tip");
    const fbRow = document.getElementById("ai-insight-feedback-row");
    const upBtn = document.getElementById("btn-ai-fb-up");
    const downBtn = document.getElementById("btn-ai-fb-down");
    const fbStatus = document.getElementById("ai-insight-fb-status");

    if (!card || !titleEl || !summaryEl) return;
    const shortEl = document.getElementById("ai-insight-short");
    const setText = (txt) => {
      summaryEl.textContent = txt;
      if (shortEl) shortEl.textContent = shortSummary(txt);
    };

    if (moduleState.prefs.ai_insights_enabled === false) {
      if (catBadge) {
        catBadge.textContent = "Kapalı";
        catBadge.className = "badge badge-warn";
      }
      if (dateBadge) dateBadge.textContent = "Pasif";
      titleEl.textContent = "Günlük Analizler Devre Dışı";
      setText("Ayarlar sekmesindeki 'Günlük Analizler' anahtarını açtığınızda uyku, toparlanma ve antrenman yükünüzün günlük özeti burada görünür.");
      if (tipEl) tipEl.classList.add("hidden");
      if (fbRow) fbRow.classList.add("hidden");
      return;
    }

    if (moduleState.loading && !moduleState.insight) {
      if (catBadge) {
        catBadge.textContent = "Hazırlanıyor";
        catBadge.className = "badge badge-info";
      }
      titleEl.textContent = "Günlük özet hazırlanıyor...";
      setText("Bugünkü biyometrik verileriniz ve son 14 günlük trendiniz analiz ediliyor.");
      if (tipEl) tipEl.classList.add("hidden");
      if (fbRow) fbRow.classList.add("hidden");
      return;
    }

    const ins = moduleState.insight;
    if (!ins) {
      if (catBadge) {
        catBadge.textContent = "Veri Bekleniyor";
        catBadge.className = "badge badge-info";
      }
      if (dateBadge) dateBadge.textContent = "--";
      // v168 — Health Connect (Samsung / Fitbit) hesaplarında Garmin'e özgü metin gösterilmez.
      const isHcBrand = document.documentElement.dataset.vaBrand === "hc";
      titleEl.textContent = isHcBrand ? "Henüz Saat Verisi Bulunmuyor" : "Henüz Garmin Verisi Bulunmuyor";
      setText(
        isHcBrand
          ? "Ayarlar → Android Health Connect'ten saatini bağlayıp ilk verini eşitlediğinde günlük özet otomatik olarak oluşturulacaktır."
          : "Garmin API bağlantınızı yapıp ilk verinizi senkronize ettiğinizde günlük özet otomatik olarak oluşturulacaktır."
      );
      if (tipEl) tipEl.classList.add("hidden");
      if (fbRow) fbRow.classList.add("hidden");
      return;
    }

    const meta = CAT_LABELS[ins.category] || CAT_LABELS.genel;
    if (catBadge) {
      catBadge.textContent = meta.text;
      catBadge.className = `badge ${meta.cls}`;
    }
    if (dateBadge) {
      const m = String(ins.date || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      dateBadge.textContent = m ? `${m[3]}.${m[2]}.${m[1]}` : (ins.date || "--.--.----");
    }
    titleEl.textContent = ins.title || "Günlük Özet";
    setText(ins.summary || "--");

    if (tipEl) {
      tipEl.classList.remove("hidden");
      tipEl.innerHTML = `<strong>Günün Önerisi:</strong> ${esc(ins.action_tip || "--")}`;
    }

    const alreadyVoted = ins.feedback === 1 || ins.feedback === -1;
    if (fbRow) fbRow.classList.toggle("hidden", alreadyVoted);
    if (upBtn) upBtn.classList.remove("active-up");
    if (downBtn) downBtn.classList.remove("active-down");
    if (fbStatus && !alreadyVoted) {
      fbStatus.textContent = "Bu öneri nasıldı?";
    }
  }

  async function initForUser(settings, auth, sbClient) {
    moduleState.auth = auth || null;
    moduleState.sbClient = sbClient || null;
    moduleState.prefs = {
      ai_insights_enabled: settings?.ai_insights_enabled !== false,
      daily_notification_enabled: settings?.daily_notification_enabled !== false,
      notification_time: settings?.notification_time || "09:00",
    };

    renderSettingsControls();

    if (!auth?.authenticated || moduleState.loading) return;

    if (window.VitalArcPlan && !window.VitalArcPlan.can("daily_ai")) {
      moduleState.insight = null;
      renderInsightCard();
      return;
    }

    if (moduleState.prefs.ai_insights_enabled === false) {
      moduleState.insight = null;
      renderInsightCard();
      await syncLocalDailyNotification(null);
      if (!moduleState.actionTokenSynced && window.GarminNativeNotif?.saveActionToken) {
        aiApiCall({ action: "getLatestInsight" }).catch(() => {});
      }
      return;
    }

    let todayIso = "";
    try {
      todayIso = ISTANBUL_ISO_FMT.format(new Date());
    } catch (_) {
      todayIso = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
    }
    if (moduleState.insight && moduleState.insight.date === todayIso) {
      renderInsightCard();
      await syncLocalDailyNotification(moduleState.insight);
      if (!moduleState.actionTokenSynced && window.GarminNativeNotif?.saveActionToken) {
        aiApiCall({ action: "getLatestInsight" }).catch(() => {});
      }
      return;
    }

    moduleState.loading = true;
    renderInsightCard();

    try {
      const json = await aiApiCall({ action: "generateInsight", force: false });
      if (json.preferences) {
        moduleState.prefs = { ...moduleState.prefs, ...json.preferences };
        renderSettingsControls();
      }
      moduleState.insight = json.insight || null;
    } catch (err) {
      try {
        const fbJson = await aiApiCall({ action: "getLatestInsight" });
        moduleState.insight = fbJson.insight || null;
      } catch (_) {}
    } finally {
      moduleState.loading = false;
      renderInsightCard();
      await syncLocalDailyNotification(moduleState.insight);
    }
  }

  function reset() {
    moduleState.auth = null;
    moduleState.insight = null;
    moduleState.loading = false;
    moduleState.voting = false;
    moduleState.actionTokenSynced = false;
    moduleState.prefs = {
      ai_insights_enabled: false,
      daily_notification_enabled: false,
      notification_time: "09:00",
    };
    renderSettingsControls();
    renderInsightCard();
    syncLocalDailyNotification(null);
  }

  const hostObj = typeof window !== "undefined" ? window : globalThis;

  hostObj.refreshAiInsight = async function (force = true) {
    if (!moduleState.auth?.authenticated) return;
    if (window.VitalArcPlan && !window.VitalArcPlan.can("daily_ai")) {
      window.VitalArcPlan.openUpgradeModal("daily_ai");
      return;
    }
    if (moduleState.prefs.ai_insights_enabled === false) {
      toast("Önce Ayarlar'dan AI Günlük Analizleri açın.");
      return;
    }
    const btn = document.getElementById("btn-ai-refresh");
    if (btn) btn.disabled = true;
    moduleState.loading = true;
    renderInsightCard();

    try {
      const json = await aiApiCall({ action: "generateInsight", force: Boolean(force) });
      moduleState.insight = json.insight || null;
      renderInsightCard();
      await syncLocalDailyNotification(moduleState.insight);
      toast(json.cached ? "Bugünün AI özeti güncel." : "Yeni Günlük AI Özeti oluşturuldu!");
    } catch (err) {
      toast(`AI özet hatası: ${err.message}`);
    } finally {
      moduleState.loading = false;
      if (btn) btn.disabled = false;
      renderInsightCard();
    }
  };

  hostObj.rateAiInsight = async function (vote) {
    const ins = moduleState.insight;
    if (
      !ins?.id ||
      !moduleState.auth?.authenticated ||
      ins.feedback === 1 ||
      ins.feedback === -1 ||
      moduleState.voting ||
      (vote !== 1 && vote !== -1)
    ) {
      return;
    }

    moduleState.voting = true;
    ins.feedback = vote;
    renderInsightCard();

    try {
      const json = await aiApiCall({
        action: "submitFeedback",
        insight_id: ins.id,
        feedback: vote,
      });
      if (json.insight) moduleState.insight = json.insight;
      renderInsightCard();
      toast(
        vote === 1
          ? "Faydalı olarak kaydedildi 👍 Sonraki öneriler buna göre şekillenecek."
          : "Geliştir notu alındı 👎 Sonraki öneriler buna göre iyileştirilecek."
      );
    } catch (err) {
      ins.feedback = null;
      renderInsightCard();
      toast(`Geri bildirim kaydedilemedi: ${err.message}`);
    } finally {
      moduleState.voting = false;
    }
  };

  hostObj.saveAiInsightPreferences = async function () {
    const aiEl = document.getElementById("toggle-ai-insights");
    const notifEl = document.getElementById("toggle-daily-notif");
    const timeEl = document.getElementById("inp-notif-time");

    const aiEnabled = aiEl ? Boolean(aiEl.checked) : true;
    const notifEnabled = notifEl ? Boolean(notifEl.checked) : true;
    const notifTime = timeEl?.value && /^([01]\d|2[0-3]):[0-5]\d$/.test(timeEl.value) ? timeEl.value : "09:00";

    moduleState.prefs = {
      ai_insights_enabled: aiEnabled,
      daily_notification_enabled: notifEnabled,
      notification_time: notifTime,
    };
    renderSettingsControls();

    if (!moduleState.auth?.authenticated) return;

    try {
      const json = await aiApiCall({
        action: "updatePreferences",
        ai_insights_enabled: aiEnabled,
        daily_notification_enabled: notifEnabled,
        notification_time: notifTime,
      });
      if (json.preferences) {
        moduleState.prefs = { ...moduleState.prefs, ...json.preferences };
      }
      if (window.state?.settings) {
        window.state.settings.ai_insights_enabled = moduleState.prefs.ai_insights_enabled;
        window.state.settings.daily_notification_enabled = moduleState.prefs.daily_notification_enabled;
        window.state.settings.notification_time = moduleState.prefs.notification_time;
      }

      if (aiEnabled && !moduleState.insight) {
        await hostObj.refreshAiInsight(false);
      } else {
        renderInsightCard();
        await syncLocalDailyNotification(moduleState.insight);
      }

      toast(
        !notifEnabled
          ? "Günlük bildirimler kapatıldı ve zamanlama iptal edildi."
          : `AI ve bildirim ayarları kaydedildi (${notifTime}).`
      );
    } catch (err) {
      toast(`Tercih güncelleme hatası: ${err.message}`);
    }
  };

  hostObj.focusAiInsightCard = function () {
    const repBtn = document.querySelector('[data-tab="weekly"]');
    if (repBtn) repBtn.click();
    window.switchCeoMode?.("daily");
    setTimeout(() => {
      const card = document.getElementById("ai-daily-insight-card");
      if (!card) return;
      setAiAccordion(true, false);
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("ai-card-pulse");
      setTimeout(() => card.classList.remove("ai-card-pulse"), 2200);
    }, 150);
  };

  async function refreshFromServerSilent() {
    if (!moduleState.auth?.authenticated) return;
    try {
      const json = await aiApiCall({ action: "getLatestInsight" });
      if (json.insight) {
        moduleState.insight = json.insight;
        renderInsightCard();
      }
    } catch (_) {}
  }

  hostObj.sendTestAiNotification = async function () {
    if (!moduleState.auth?.authenticated) {
      toast("Önce giriş yapın.");
      return;
    }
    const btn = document.getElementById("btn-test-ai-push");
    if (btn) btn.disabled = true;
    try {
      const json = await aiApiCall({ action: "sendTestPush" });
      if (!json.fcm_configured) {
        toast("⚠️ Sunucuda FIREBASE_SERVICE_ACCOUNT_JSON henüz tanımlı değil.");
      } else if (!json.token_count) {
        toast("⚠️ Kayıtlı Android bildirim token'ı yok. APK'yı açıp bildirim izni verin.");
      } else if (json.sent_count > 0) {
        toast(`🔔 Test AI bildirimi gönderildi (${json.sent_count} cihaz). Bildirim panelini aşağı çekip deneyin!`);
      } else {
        toast("⚠️ Bildirim gönderilemedi; cihaz token'ını yenilemek için APK'yı yeniden başlatın.");
      }
    } catch (err) {
      toast(`Test bildirimi hatası: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  async function revokeTokens() {
    if (!moduleState.auth?.authenticated) return false;
    try {
      await aiApiCall({ action: "revokeNotifActionTokens" });
      return true;
    } catch (_) {
      return false;
    }
  }

  hostObj.GarminAiInsights = {
    initForUser,
    reset,
    revokeTokens,
    refresh: () => hostObj.refreshAiInsight(true),
    refreshFromServerSilent,
    syncLocalDailyNotification,
    getState: () => moduleState,
  };
})();
