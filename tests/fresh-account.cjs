// tests/fresh.cjs içindeki yalıtılmış Chrome oturumu ve sahte servis yanıtları.
module.exports = async function checkAccount(page) {
  await page.evaluate(async () => {
    const check = (value, title) => { if (!value) throw Error(title); };
    const $ = (id) => document.getElementById(id);
    const plan = window.VitalArcPlan;
    const trial = (ms) => new Date(Date.now() + ms).toISOString();
    const sample = { userId: "example" };
    const showPlan = (s) => plan.initForUser(s, sample);
    const allowed = (tier) => plan.getTier() === tier;
    const previousFetch = window.fetch;
    try {
      window.fetch = async () => { throw Error("offline"); };
      $("auth-gate-overlay").style.display = "";
      $("auth-gate-overlay").classList.remove("hidden");
      switchAuthMode("register");
      const code = $("reg-invite-code");
      check(!$("reg-name").getClientRects().length, "Davet önce");
      code.value = "OLD";
      let complete;
      window.fetch = () => new Promise((r) => { complete = r; });
      const pending = validateInviteCodeInput();
      code.value = "NEW";
      code.dispatchEvent(new Event("input", { bubbles: true }));
      complete(Response.json({ valid: true }));
      await pending;
      check(!code.form.dataset.verified, "Eski kod yanıtı");
      window.fetch = async () => Response.json({ valid: false });
      check(!await validateInviteCodeInput(), "Geçersiz davet");
      window.fetch = async () => Response.json({ valid: true });
      check(await validateInviteCodeInput() && $("reg-name").getClientRects().length, "Yeni davet");
      switchAuthMode("login");
      document.querySelector('[data-pwreset="open"]').click();
      check(!$("auth-reset-form").classList.contains("hidden"), "Şifre sıfırlama");
      document.querySelector('[data-pwreset="back"]').click();
      for (const t of ["weather_sunny", "classic"]) {
        document.documentElement.dataset.theme = t;
        switchAuthMode("login");
        check(document.documentElement.hasAttribute("data-ufuk") && !$("auth-login-form").classList.contains("hidden"), "Ufuk 93 Giriş " + t);
        check($("auth-gate-overlay").scrollWidth <= innerWidth, "Ufuk 93 taşma " + t);
        switchAuthMode("register");
        delete code.form.dataset.verified;
        code.value = "NEW";
        check(!$("reg-name").getClientRects().length, "Ufuk 94 davet kilidi " + t);
        window.fetch = async () => Response.json({ valid: true });
        check(await validateInviteCodeInput() && $("reg-name").getClientRects().length, "Ufuk 94 doğrulanmış alanlar " + t);
        check($("auth-gate-overlay").scrollWidth <= innerWidth, "Ufuk 94 taşma " + t);
        switchAuthMode("login");
        document.querySelector('[data-pwreset="open"]').click();
        check(!$("pw-reset-step-1").classList.contains("hidden") && $("auth-default-hint").textContent === "Hesabına yeniden eriş", "Ufuk 95 Parolamı unuttum " + t);
        check($("auth-gate-overlay").scrollWidth <= innerWidth, "Ufuk 95 taşma " + t);
        document.querySelector('[data-pwreset="have-code"]').click();
        check(!$("pw-reset-step-2").classList.contains("hidden") && $("auth-default-hint").textContent === "Güvenliğini koru", "Ufuk 96 Yeni parola " + t);
        check($("auth-gate-overlay").scrollWidth <= innerWidth, "Ufuk 96 taşma " + t);
        document.querySelector('[data-pwreset="back"]').click();
      }
      $("auth-gate-overlay").classList.add("hidden");
      window.fetch = async () => Response.json({ ok: true, latest_version_code: 123, release_notes: "<b>Örnek</b>" });
      await VitalArcUpdater.checkNow();
      check(document.querySelector(".fa-update p")?.textContent === "<b>Örnek</b>", "Sürüm notu");
      window.fetch = async () => { throw Error("offline"); };
      await VitalArcUpdater.checkNow();
      check(document.querySelector(".fa-update").textContent.includes("doğrulanamadı"), "Çevrimdışı sürüm");
    } finally {
      window.fetch = previousFetch;
    }
    showPlan({ plan_tier: "plus", trial_ends_at: trial(60000) });
    check(allowed("pro") && plan.sourceLine().includes("Plus"), "Deneme sonrası Plus");
    showPlan({ store_tier: "plus", store_expires_at: trial(5000), trial_ends_at: trial(60000) });
    check(plan.sourceLine().includes("Temel"), "Önce mağaza bitiyor");
    showPlan({ store_tier: "plus", trial_ends_at: trial(-100) });
    check(allowed("plus") && plan.can("daily_ai") && !plan.can("ai_coach"), "Mağaza Plus");
    showPlan({ plan_tier: "plus", trial_ends_at: trial(100) });
    await new Promise((r) => setTimeout(r, 240));
    check(allowed("plus"), "Oturum açıkken deneme sonu");
    showPlan({ plan_tier: "free" });
    check(!plan.can("daily_ai") && !plan.can("ai_coach"), "Temel");
    document.querySelector('[data-need="plus"]').click();
    check(document.querySelector(".fa-compare output").textContent.includes("Plus"), "İhtiyaç Plus");
    document.querySelector('[data-need="pro"]').click();
    check(document.querySelector(".fa-compare output").textContent.includes("Pro"), "İhtiyaç Pro");
    for (const tier of ["free", "plus", "pro"]) {
      showPlan({ plan_tier: tier });
      VitalArcFresh.renderAccount();
      check($("fa-coach").textContent.includes(plan.tierLabel(tier)), "Koç paketi");
    }
    let obSaved = null;
    const mockObSb = { from: () => ({ update: (p) => ({ eq: async () => { obSaved = p; return { error: null }; } }) }) };
    for (const t of ["weather_sunny", "classic"]) {
      document.documentElement.dataset.theme = t;
      obSaved = null;
      VitalArcOnboarding.attach({ sb: mockObSb, userId: "ufuk-ob-" + t, getSettings: () => ({}), onSaved() {} });
      VitalArcOnboarding.open();
      check(document.querySelector('[data-ufuk-ob="u_goals"]') && document.querySelector(".ufuk-ob-sub").textContent.includes("1 / 5"), "Ufuk 97 İlk hedefler " + t);
      check(document.querySelector("#va-onboarding").scrollWidth <= innerWidth, "Ufuk 97 taşma " + t);
      document.querySelector('[data-ob-pick="goals"]').click();
      document.querySelector("[data-ob-next]").click();
      check(document.querySelector('[data-ufuk-ob="u_routine"]') && document.querySelector(".ufuk-ob-sub").textContent.includes("2 / 5"), "Ufuk 98 Günlük düzen " + t);
      check(document.querySelector("#va-onboarding").scrollWidth <= innerWidth, "Ufuk 98 taşma " + t);
      document.querySelector('[data-ob-u-steps="8000"]').click();
      document.querySelector('[data-ob-u-sleep="8"]').click();
      document.querySelector('[data-ob-u-freq="4-5"]').click();
      document.querySelector("[data-ob-next]").click();
      check(document.querySelector('[data-ufuk-ob="u_tone"]') && document.querySelector(".ufuk-ob-sub").textContent.includes("3 / 5") && document.querySelectorAll("[data-ob-u-tone]").length === 3, "v535 Koç üslubu " + t);
      check(document.querySelector("#va-onboarding").scrollWidth <= innerWidth, "v535 üslup taşma " + t);
      document.querySelector('[data-ob-u-tone="detailed"]').click();
      check(document.querySelectorAll('[data-ob-u-tone][aria-checked="true"]').length === 1, "v535 tek üslup " + t);
      document.querySelector("[data-ob-next]").click();
      check(document.querySelector('[data-ufuk-ob="u_watch"]') && document.querySelector(".ufuk-ob-sub").textContent.includes("4 / 5"), "Ufuk 99 Saatini bağla " + t);
      check(document.querySelector("#va-onboarding").scrollWidth <= innerWidth, "Ufuk 99 taşma " + t);
      document.querySelector('[data-ob-u-watch="samsung"]').click();
      document.querySelector("[data-ob-next]").click();
      check(document.querySelector('[data-ufuk-ob="u_perms"]') && document.querySelector(".ufuk-ob-sub").textContent.includes("5 / 5"), "Ufuk 100 İzinler " + t);
      check(document.querySelector("#va-onboarding").scrollWidth <= innerWidth, "Ufuk 100 taşma " + t);
      document.querySelector('[data-ob-u-perm="challenge"]').click();
      document.querySelector("[data-ob-finish]").click();
      await new Promise((r) => setTimeout(r, 20));
      check(obSaved?.goals?.steps_daily === 8000 && obSaved?.goals?.sleep_target_hours === 8 && obSaved?.device_brand === "samsung" && obSaved?.notif_prefs?.challenge === true && obSaved?.onboarding_survey?.tone === "detailed", "Ufuk kurulum kaydı " + t);
      VitalArcOnboarding.close();
    }
    // v535 — "Koç üslubunu düzenle" yalnız üslubu değiştirir; YZ özeti olmayan üyede soru çıkmaz.
    {
      const survey = { v: 1, goals: ["sleep"], tone: "brief", at: "2026-01-01T00:00:00Z" };
      const own = state.settings;
      state.settings = { ...own, onboarding_survey: survey };
      obSaved = null;
      VitalArcOnboarding.attach({ sb: mockObSb, userId: "ton", getSettings: () => state.settings, onSaved: (p) => Object.assign(state.settings, p) });
      VitalArcFresh.renderAccount();
      const openTone = () => document.querySelector('#fa-coach [data-ob-open="tone"]').click();
      openTone();
      check(document.querySelector('[data-ob-u-tone="brief"][aria-checked="true"]') && !document.querySelector("#va-onboarding [data-ob-next]"), "v535 yalnız üslup sorusu");
      document.querySelector('[data-ob-u-tone="motivating"]').click();
      document.querySelector("[data-ob-skip]").click();
      check(!obSaved && $("va-onboarding").classList.contains("hidden"), "v535 vazgeçince kayıt yok");
      openTone();
      document.querySelector('[data-ob-u-tone="motivating"]').click();
      document.querySelector("[data-ob-tone-save]").click();
      await new Promise((r) => setTimeout(r, 20));
      check(JSON.stringify(obSaved) === JSON.stringify({ onboarding_survey: { ...survey, tone: "motivating" } }), "v535 yalnız üslup kaydı");
      check($("va-onboarding").classList.contains("hidden") && $("fa-coach").textContent.includes("Motive edici"), "v535 kart güncellendi");
      showPlan({ plan_tier: "free" });
      VitalArcOnboarding.open();
      check(document.querySelector(".ufuk-ob-sub").textContent.includes("1 / 4"), "v535 Temel üyelikte üslup yok");
      VitalArcOnboarding.close();
      state.settings = own;
      showPlan({ plan_tier: "pro" });
    }
    VitalArcOnboarding.attach({ userId: sample.userId, getSettings: () => ({}) });
    renderArchiveNow();
    check($("fm-day").options.length && $("fm-day-values").querySelector(".ar-dl"),"Günlük arşiv");
    document.querySelector(".fm-card [data-fa-target=fm-export]").click();
    check($("fm-export").open,"Gizlilik özeti");
    $("fm-export").open=false;
    renderGoogleLinkRow(null);
    check($("st-password-acc").classList.contains("hidden"), "Yöntem bilinmiyor");
    renderGoogleLinkRow(["google"]);
    check($("st-password-acc").classList.contains("hidden") && $("st-google-link-btn").classList.contains("hidden"), "Yalnız Google");
    renderGoogleLinkRow(["google", "email"]);
    check(!$("st-password-acc").classList.contains("hidden") && $("fa-logins").textContent.includes("Bağlı"), "İki yöntem");
    $("fa-edit").click();
    $("inp-auth-username").value = "<svg> Test";
    $("inp-auth-username").dispatchEvent(new Event("input", { bubbles: true }));
    check(!$("fa-label").querySelector("svg"), "Ad önizleme");
    $("fa-cancel").click();
    check(!$("auth-settings-form").classList.contains("fresh-editing"), "Vazgeç");
    const oldGender = state.settings.gender;
    state.settings.gender = "unspecified";
    VitalArcPickers.render();
    check($("pk-row-gender").classList.contains("fa-empty"), "Eksik bilgi");
    {
      const goalsWas = state.settings.goals, saveWas = window.saveGoalPatch, saved = [];
      state.settings.goals = {}; VitalArcPickers.render();
      check($("pk-val-sleep").textContent === "7,5 sa" && $("pk-sub-sleep").textContent.startsWith("Varsayılan"), "Uyku hedefi varsayılanı");
      window.saveGoalPatch = async (k, v) => { saved.push([k, v]); state.settings.goals = { [k]: v }; return true; };
      $("pk-row-sleep").click();
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      check($("vp-val").textContent === "7,5", "Uyku cetveli başlangıcı " + $("vp-val").textContent);
      document.querySelector('[data-vp-nudge="1"]').click();
      document.querySelector('[data-vp="save"]').click();
      await new Promise(r => setTimeout(r));
      check(saved.length === 1 && saved[0][0] === "sleep_target_hours" && saved[0][1] === 8 && $("pk-val-sleep").textContent === "8,0 sa", "Uyku hedefi kaydı " + JSON.stringify(saved) + $("pk-val-sleep").textContent);
      window.saveGoalPatch = saveWas; state.settings.goals = goalsWas; VitalArcPickers.render();
    }
    VitalArcPickers.open("gender");
    document.querySelector('[data-vp-gender="unspecified"]').click();
    check(VitalArcFresh.genderSkipped() && !$("pk-row-gender").classList.contains("fa-empty"), "Paylaşmama");
    state.settings.gender = oldGender;
    let clears = 0;
    window.VitalArcLocation = { getStatusJson: () => '{"configured":true}', clear: () => { clears++; } };
    VitalArcBgLocation.onSettings({ manual_city_override: "Ankara", bg_location_enabled: true });
    check(clears === 1 && $("toggle-bg-location").disabled && !$("toggle-bg-location").checked, "Sabit şehir");
    delete window.VitalArcLocation;
    VitalArcBgLocation.onSettings(state.settings);
    const weather = { hourly_slots: [{hour: "23:00", temp_c: 11}] };
    state.biometrics[0].evening_weather = weather;
    VitalArcFresh.renderAccount();
    check($("fa-hours").textContent.includes("11°"), "Saatlik tahmin");
    delete state.biometrics[0].evening_weather;
    let owner = true;
    let success = false;
    let calls = 0;
    const settings = {};
    window.__vaHasPassword = true;
    VitalArcAccountDelete.init({
      isOwner: () => owner, getSettings: () => settings, toast() {}, reload() {},
      apiCall: async ({ action }) => {
        check(action === "cancelAccountDeletion", "Yalnız iptal");
        calls++;
        return Response.json({ ok: success });
      },
    });
    VitalArcAccountDelete.checkPending();
    VitalArcAccountDelete.open();
    check($("fa-delete-row").classList.contains("hidden") && $("ufuk-delete-options").classList.contains("hidden") && !$("account-delete-modal").classList.contains("open"), "Sahip korunuyor");
    owner = false;
    settings.role = "admin";
    VitalArcAccountDelete.checkPending();
    check($("fa-delete-row").classList.contains("hidden") && $("ufuk-delete-options").classList.contains("hidden"), "Yönetici korunuyor");
    settings.role = "user";
    VitalArcAccountDelete.checkPending();
    check(!$("ufuk-delete-options").classList.contains("hidden"), "Üye silme seçenekleri");
    $("ufuk-delete-options").click();
    check($("account-delete-modal").classList.contains("open") && $("acct-del-submit").disabled &&
      $("fa-grace").querySelectorAll("span").length===7, "Silme öncesi onay ve takvim");
    document.querySelector(".acct-del-actions [data-acct-del=close]").click();
    check(!$("account-delete-modal").classList.contains("open") && !calls, "Talep göndermeden vazgeç");
    settings.deletion_requested_at = trial(-8 * 86400000);
    VitalArcAccountDelete.checkPending();
    check($("acct-pending-cancel").disabled, "Yedi gün geçti");
    settings.deletion_requested_at = trial(-86400000);
    VitalArcAccountDelete.checkPending();
    check($("fa-pending-grace").querySelectorAll("span").length === 7 && $("fa-pending-grace").querySelector(".past"), "İptal takvimi");
    VitalArcAccountDelete.checkPending();
    check($("acct-pending-requested").textContent.includes("TSİ") && $("acct-pending-planned").textContent.includes("TSİ"), "Ufuk 116 tarih alanları");
    document.querySelector('[data-acct-del="pending-export"]').click();
    check(!$("account-pending-modal").classList.contains("open") && $("fm-export").open, "Ufuk 116 Verilerimi indir");
    $("fm-export").open = false;
    VitalArcAccountDelete.checkPending();
    window.openMeSettings("account");
    plan.renderAccountPlanCard();
    for (const t of ["weather_sunny", "classic"]) {
      document.documentElement.dataset.theme = t;
      document.querySelector('[data-ufuk-plan-tab="plus"]').click();
      check(document.querySelector('[data-ufuk-plan-panel="plus"]'), "Ufuk 117 Plus sekmesi " + t);
      document.querySelector('[data-ufuk-plan-tab="pro"]').click();
      check(document.querySelector('[data-ufuk-plan-panel="pro"]'), "Ufuk 117 Pro sekmesi " + t);
      check(document.documentElement.scrollWidth <= innerWidth, "Ufuk 117 taşma " + t);
    }
    VitalArcAccountDelete.checkPending();
    $("acct-pending-cancel").click();
    await new Promise((r) => setTimeout(r, 20));
    check($("account-pending-modal").classList.contains("open") && $("fa-cancel-error").textContent, "İptal hatası");
    success = true;
    $("acct-pending-cancel").click();
    await new Promise((r) => setTimeout(r, 20));
    check(!$("account-pending-modal").classList.contains("open") && calls === 2, "İptal");
    plan.initForUser(state.settings, state.auth);
    VitalArcAccountDelete.init({ isOwner: () => true, getSettings: () => state.settings });
    VitalArcAccountDelete.checkPending();
    window.openMeSettings("account");
    document.querySelector('[data-fa-target="fm-export"]').click();
    check($("fm-export").open && $("fm-export").querySelector("summary").textContent.includes("bölüm"),"Arşiv özeti");
    $("fm-export").open=false;
    document.querySelector("#st-plan-section .fa-compare").open = true;
  });
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 850 });
    for (const theme of ["classic", "weather_sunny"]) {
      await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, theme);
      if (process.env.FRESH_SHOTS) await page.screenshot({ animations: "disabled", path: "/private/tmp/va-acct" + width + theme + ".png" });
      await page.evaluate(() => {
        if (document.documentElement.scrollWidth > innerWidth) throw Error("Hesap taşması " + innerWidth);
        const table = document.querySelector("#st-plan-section table");
        if (table.getBoundingClientRect().right > innerWidth) throw Error("Karşılaştırma taşması " + innerWidth);
      });
    }
  }
  await page.evaluate(() => window.openProfileTab("dashboard"));
  console.log("Fresh hesap ve üyelik kontrolleri geçti.");
};
