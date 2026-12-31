// Yerel Chrome, geçici profil ve örnek oturumlar. Harici istek veya gerçek hesap yok.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const _iconSvg = fs.readFileSync("icon.svg", "utf8");
assert.ok(_iconSvg.includes("M 97 148 L 193 364 L 301 142 L 410 364") && _iconSvg.includes("#7ce0c6") && _iconSvg.includes('width="512" height="512"'), "v451 icon.svg Kinetik VA");
const _manifest = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
assert.equal(_manifest.background_color, "#081117", "v451 manifest background_color");
assert.equal(_manifest.theme_color, "#081117", "v451 manifest theme_color");

(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce", serviceWorkers: "block", timezoneId: "Europe/Istanbul", viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      const file = url.pathname.slice(1);
      if (url.origin !== "https://local.test" || !/^(vendor\/)?[\w.-]+\.(js|css|html|svg|json|webp)$/.test(file) || !fs.existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto("https://local.test/index.html");
    const owner = () => page.evaluate(async () => {
      state.auth = { userId: SCALE_EXPORT_OWNER_UID, authenticated: true, accessToken: "test" };
      sb.auth.getUser = async () => ({ data: { user: { id: SCALE_EXPORT_OWNER_UID } } });
      localStorage.removeItem("va_owner_family");
      await VitalArcFresh.authenticate(state.auth);
      return VitalArcFresh.active();
    });
    // v471 — Ufuk ağdan bağımsız: oturumsuz ekranda, çevrimdışı açılışta ve her üyede Ufuk. Tasarım seçici yok (v534), beta satırı yalnız doğrulanmış sahipte.
    assert.equal(await page.evaluate(async () => {
      const root = document.documentElement;
      const ufuk = () => root.dataset.family === "fresh" && root.hasAttribute("data-ufuk");
      const rowsHidden = () => !document.querySelector("#fresh-design-row, #fresh-picker [data-family]") && document.querySelector("#va-beta-channel-row").hidden;
      if (!ufuk() || VitalArcFresh.active()) return "oturumsuz";
      for (const role of ["admin", "basic", "plus", "pro"]) {
        state.auth = { authenticated: true, userId: role, accessToken: "test" };
        sb.auth.getUser = async () => ({ data: { user: { id: role } } });
        state.settings = { role };
        await VitalArcFresh.authenticate(state.auth);
        if (!VitalArcFresh.active() || !ufuk() || !rowsHidden() || document.querySelector("#fresh-picker").hidden) return "üye " + role;
      }
      state.auth = { authenticated: true, userId: SCALE_EXPORT_OWNER_UID, accessToken: "test" };
      sb.auth.getUser = async () => { throw Error("offline"); };
      await VitalArcFresh.authenticate(state.auth);
      if (!VitalArcFresh.active() || !ufuk() || !document.querySelector("#va-beta-channel-row").hidden) return "çevrimdışı sahip";
      sb.auth.getUser = async () => ({ data: { user: { id: "other" } } });
      await VitalArcFresh.authenticate(state.auth);
      if (!ufuk() || !document.querySelector("#va-beta-channel-row").hidden) return "eşleşmeyen kimlik";
      state.auth = { authenticated: false, userId: null, accessToken: null };
      await VitalArcFresh.authenticate(state.auth);
      VitalArcFresh.reset();
      if (VitalArcFresh.active() || !ufuk()) return "çıkış";
      state.settings = null;
      return "ok";
    }), "ok");
    assert(await owner());
    assert.equal(await page.evaluate(() => document.querySelector("#va-beta-channel-row").hidden), false);
    assert(await page.evaluate(async () => {
      localStorage.setItem(VitalArcFresh.preference("family"), "professional");
      await VitalArcFresh.authenticate(state.auth);
      return VitalArcFresh.active() && document.documentElement.hasAttribute("data-ufuk");
    }));
    await page.evaluate(() => {
      document.querySelector("#auth-gate-overlay").style.display = "none";
      const sp = document.querySelector("#app-boot-splash");
      if (!sp?.querySelector(".boot-va-main") || !sp?.querySelector(".boot-va-arc") || !sp?.querySelector(".boot-progress-bar") || !sp?.querySelector("#boot-splash-text") || sp?.querySelector(".boot-dial-svg")) {
        throw Error("v451 açılış ekranı DOM eksik veya eski kadran kaldı");
      }
      if (!document.querySelector("#auth-gate-overlay .auth-logo-va") || !document.querySelector("#auth-gate-overlay .auth-logo-arc")) {
        throw Error("v451 giriş logosu VA eksik");
      }
      sp.remove();
      state.settings = { birth_date: "1990-01-01", gender: "other", height_cm: 175, weight_kg: 70, device_model: "Örnek saat", home_layout: { order: ["readiness", "biometrics"], vitals: ["today_live", "sleep", "hr", "resp_spo2"] } };
      state.biometrics = [0,1,2,4,5,6].map((i) => ({
        log_date: shiftIsoDate(getIstanbulTodayIso(), -i), readiness_score: 82 - i * 5, steps: 6400,
        sleep_seconds: 26640 + Math.sin(i * 2) * 1800, rhr: 56 + (i % 3), spo2_avg: 97 + i % 2,
      }));
      renderDashboard();
    });
    assert.equal(await page.locator(".fresh-bars i").count(), 7);
    assert.equal(await page.locator(".fresh-bars .gap").count(), 1);
    assert.equal(await page.locator("#home-vitals-strip button").count(), 4);
    await page.evaluate(() => {
      window.testPulseRows = state.biometrics;
      state.biometrics = Array.from({length:30},(_,i)=>({
        log_date:shiftIsoDate(getIstanbulTodayIso(),-i),
        rhr:[52,57,54,66,58,55,61][i%7],hrv_nightly_avg:i===3?null:[78,67,73,48,62,68,59][i%7]
      }));
      document.querySelector('[data-vital="hr"]').click();
      const slider = document.querySelector("#measure-chart input");
      slider.value = "2";
      slider.dispatchEvent(new Event("input"));
    });
    const pulse = page.locator("#measure-detail");
    assert.equal(await pulse.locator("#measure-value").textContent(),"58 bpm");
    await pulse.locator('[data-measure-row="pair"]').click();
    assert.equal(await pulse.locator(".mp-band").count(),2);
    const plot = await pulse.locator("#measure-pair input").boundingBox();
    await page.mouse.move(plot.x + plot.width*2.5/7,plot.y+30);
    await page.mouse.down();
    await page.mouse.move(plot.x+plot.width/2,plot.y+30,{steps:5});
    await page.mouse.up();
    assert.deepEqual(await pulse.locator("#measure-value, #measure-pair .mp-head span").allTextContents(),["66 bpm","—"]);
    assert.deepEqual(await pulse.locator(".mp-plot input").evaluateAll(list=>list.map(el=>el.value)),["3","3"]);
    await page.keyboard.press("Escape");
    await pulse.waitFor({state:"hidden"});
    assert.equal(await page.locator("dialog[open]").count(),0);
    await page.emulateMedia({reducedMotion:"no-preference"});
    await page.evaluate(async ()=>{
      state.biometrics = state.biometrics.slice(0,7);
      state.settings.home_layout.ufuk_vitals = ["sleep","hrv","hr","today_live"];
      renderDashboard();
      const sheet = document.getElementById("measure-detail"), tile = document.querySelector('[data-vital="hrv"]');
      tile.scrollIntoView({block:"center"});
      tile.click();
      await Promise.resolve();
      if (sheet.dataset.vaOrigin !== "1" || !sheet.getAnimations().length) throw Error("Ölçüm genişlemesi");
    });
    assert.equal(await pulse.locator("#measure-value").textContent(),"78 ms");
    await pulse.locator(".mp-back").click();
    await page.evaluate(()=>{
      // Kişisel aralık için yeterli kayıt yoksa bant çizilmez.
      document.querySelector('[data-vital="hr"]').click();
      const chart = document.getElementById("measure-chart");
      if (chart.querySelector(".mp-band") || chart.querySelectorAll(".mp-grid b").length !== 7) throw Error("Yetersiz kayıtta kişisel aralık");
      document.getElementById("measure-detail").close();
      state.biometrics=window.testPulseRows;
      delete window.testPulseRows;
      delete state.settings.home_layout.ufuk_vitals;
      renderDashboard();
    });
    await page.emulateMedia({reducedMotion:"reduce"});
    await page.evaluate(async () => {
      const sleep = document.getElementById("ufuk-sleep");
      const check = (ok,msg) => { if (!ok) throw Error("Ufuk · "+msg); };
      // Manzara kontrolleri normal günü varsayar. Özel günler aşağıda ayrıca denenir.
      GarminThemeEngine.resolveHolidayTheme = () => null;
      localStorage.setItem(VitalArcFresh.preference("family"), "denge");
      await VitalArcFresh.authenticate(state.auth);
      check(document.documentElement.hasAttribute("data-ufuk"), "eski tercih Ufuk açar");
      await VitalArcFresh.authenticate(state.auth);
      check(document.documentElement.hasAttribute("data-ufuk") && !sleep.hidden, "kayıtlı tercih");
      // v500 — Tek seçim: Canlı, Sabit, Sade. Efektleri eskiden kapatmış olan Sabit görür.
      const calm = GarminThemeEngine.isCalmMode();
      const motion = mode => document.querySelector(`[data-ufuk-motion="${mode}"]`);
      const ribbon = document.getElementById("telemetry-ribbon");
      GarminThemeEngine.setCalmMode(true);
      check(VitalArcUfuk.getMotion() === "still", "v500 eski kapalı tercih Sabit olur");
      motion("plain").click();
      check(GarminThemeEngine.isCalmMode() && ribbon.hasAttribute("data-plain") && !ribbon.dataset.glass && !document.querySelector("#ufuk-scene > *") && document.getElementById("ufuk-custom").hidden, "v500 Sade düz zemin");
      motion("live").click();
      check(!GarminThemeEngine.isCalmMode() && !ribbon.hasAttribute("data-plain") && document.querySelector("#ufuk-scene > *") && motion("live").getAttribute("aria-checked") === "true", "v500 Canlı geri döner");
      GarminThemeEngine.setCalmMode(calm);
      check(document.documentElement.hasAttribute("data-ufuk") && GarminThemeEngine.isCalmMode() === calm, "efekt sonrası tema");
      check(!sleep.textContent.includes("ortalama"), "eksik gece");
      // v436/v443: Horizon üst halkadaki veriyi Ölçümlerim'den otomatik hariç tutar; sleep halkadan çıkarıldığında eksik gece boşluğu korunmalı.
      const prevHomeLayout = state.settings.home_layout;
      state.settings.home_layout = { ufuk_rings: ["today_live", "bb"], ufuk_vitals: ["today_live", "sleep", "hr", "resp_spo2"] };
      renderDashboard();
      const bars = document.querySelectorAll('#home-vitals-strip [data-vital="sleep"] rect');
      check(bars.length === 6 && bars[3].getAttribute("x") === "62.4%", "uyku grafiğinde eksik gece boş kalır");
      // v516 — Halka ve sade ekran, profildeki adım hedefini kullanır.
      const goalWas = state.settings.goals, stepRow = state.biometrics[0], stepsWas = stepRow.steps, simpleWas = VitalArcUfuk.isSimpleHome();
      try {
        stepRow.steps = 3000;
        for (const [goal, pct, left] of [[4000, 75, "1.000 adım kaldı"], [12000, 25, "9.000 adım kaldı"], [3000, 100, "Günlük adım hedefine ulaştın"], [2000, 150, "Günlük adım hedefine ulaştın"]]) {
          state.settings.goals = { steps_daily: goal };
          renderDashboard();
          check([...document.querySelectorAll(".ufuk-ring")].some((r) => r.closest("button, a, div").textContent.includes("Hedef %" + pct)) || document.getElementById("ufuk-horizon").textContent.includes("Hedef %" + pct), "v516 adım halkası hedefi " + goal);
          const stepRing = document.querySelector('[data-ufuk-ring="today_live"]');
          check(stepRing.textContent.includes("Hedef %" + pct) && stepRing.querySelector("circle[pathLength]").getAttribute("stroke-dasharray") === Math.min(100, pct) + " 100", "v519 aşılan adım hedefi " + goal);
          VitalArcUfuk.setSimpleHome(true); renderDashboard();
          check(document.querySelector(".ufuk-simple-card").textContent.includes(left), "v516 sade ekran hedefi " + goal);
          VitalArcUfuk.setSimpleHome(false);
        }
        const sleepWas = [stepRow.sleep_seconds, stepRow.sleep_score, state.settings.home_layout];
        try {
          stepRow.sleep_seconds = 6 * 3600; stepRow.sleep_score = null;
          state.settings.home_layout = { ufuk_rings: ["sleep", "readiness"], ufuk_vitals: ["hr", "hrv", "stress", "bp"] };
          for (const [hours, text, line] of [[8.5, "8,5", "8 sa 30 dk"], [null, "7,5", "7 sa 30 dk"]]) {
            state.settings.goals = hours ? { sleep_target_hours: hours } : {};
            renderDashboard();
            check(document.querySelector('[data-ufuk-ring="sleep"]').textContent.includes("Hedef " + text + " sa"), "v516 uyku halkası hedefi " + text);
            openMeasureDetail("sleep");
            document.querySelector('#measure-period [data-period="7"]').click();
            check(document.querySelector("#measure-chart .mp-goal") && document.querySelector("#measure-chart .mp-legend").textContent.includes("hedef " + line), "v516 haftalık uyku çizgisi " + text);
            document.getElementById("measure-detail").close();
          }
          const nights = Array.from({ length: 7 }, (_, i) => ({ ...stepRow, log_date: shiftIsoDate(getIstanbulTodayIso(), -i), sleep_seconds: 7.5 * 3600 }));
          const debt = (goals) => computeImmunityRadar(nights, [], { ...state.settings, goals }).sleepDebtH;
          check(debt({}) === 0 && debt({ sleep_target_hours: 8 }) === 3.5 && debt({ sleep_target_hours: 7 }) === 0, "v518 radar uyku borcu hedefi izler " + debt({ sleep_target_hours: 8 }));
          const radar = computeImmunityRadar(nights.map((n) => ({ ...n, sleep_respiration_avg: 18 })), [], { ...state.settings, goals: { sleep_target_hours: 8 } });
          const radarText = [...radar.cards.map((c) => c.val + c.sub), ...radar.metricRows.map((r) => r.val + " " + r.delta)].join("|");
          check(radarText.includes("uyku borcu 3 sa 30 dk") && radarText.includes("18,0/dk") && !/\d\.\d/.test(radarText), "v519 radar sayı yazımı " + radarText);
          state.settings.goals = { smart: true, sleep_target_hours: 9 };
          state._recoveryCache = null;
          check(getUserGoals().sleepH === 9, "v518 akıllı hedef ve radar döngüye girmez");
          state.settings.goals = { active_week_min: 300 };
          check(getUserGoals().activeMin === 300 && getUserGoals().sleepH === 7.5, "v516 hedef varsayılanları");
        } finally { [stepRow.sleep_seconds, stepRow.sleep_score, state.settings.home_layout] = sleepWas; }
      } finally { state.settings.goals = goalWas; stepRow.steps = stepsWas; VitalArcUfuk.setSimpleHome(simpleWas); }
      renderDashboard();
      state.settings.home_layout = prevHomeLayout;
      renderDashboard();
      const scene = document.getElementById("ufuk-scene"), horizon = document.getElementById("ufuk-horizon");
      const header = document.getElementById("telemetry-ribbon");
      const oldWeather = GarminThemeEngine.getLiveWeather, oldHour = getIstanbulHour;
      const oldCalm = GarminThemeEngine.isCalmMode;
      try {
        for (const [hour,phase,code,weather,score,energy] of [
          [6,"morning",0,"clear",81,"high"], [12,"day",3,"cloudy",63,"balanced"],
          [17,"evening",61,"rain",44,"low"], [20,"night",71,"snow",null,"neutral"]
        ]) {
          getIstanbulHour = () => hour;
          GarminThemeEngine.getLiveWeather = () => ({weather_code:code});
          VitalArcFresh.week([{...state.biometrics[0],readiness_score:score}]);
          check(header.dataset.phase===phase && scene.dataset.weather===weather && scene.dataset.energy===energy, "sahne "+phase);
          check(VitalArcGlass && header.dataset.glass && (score!==null || !document.querySelector(".ufuk-ring")), "eksik puan");
        }
        // v491 — Cam sahneleri: kod, gece ve rüzgâr eşlemesi; tema değişince yeniden çizim; damla yazıya girmez.
        const painted = () => new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)));
        const glassTheme = document.documentElement.dataset.theme;
        const visible = scene.getBoundingClientRect().width > 0;
        for (const [hour,code,wind,theme,kind,tone] of [
          [12,95,5,"classic","storm","dark"], [12,45,5,"classic","fog","dark"], [12,1,30,"classic","wind","dark"], [12,61,30,"classic","rain","dark"],
          [22,63,5,"weather_sunny","nrain","dark"], [22,0,5,"classic","night","dark"], [12,63,5,"classic","rain","dark"], [12,63,5,"weather_sunny","rain","light"]
        ]) {
          document.documentElement.dataset.theme = theme;
          getIstanbulHour = () => hour;
          GarminThemeEngine.getLiveWeather = () => ({ weather_code: code, wind_kmh: wind });
          const before = scene.querySelector("canvas");
          VitalArcUfuk.update();
          await painted();
          check(header.dataset.glass === tone, "cam tonu " + kind);
          // v494 — Sahneyi taşıyan kutu kendi katmanını kurarsa tarih satırını örter.
          check(getComputedStyle(horizon).zIndex === "auto" && getComputedStyle(document.getElementById("ufuk-context")).zIndex > getComputedStyle(scene).zIndex, "tarih satırı sahnenin üstünde " + kind);
          if (!visible) continue;
          const now = scene.querySelector("canvas");
          check(now?.dataset.glass === kind && now.dataset.season === scene.dataset.season && now !== before && scene.querySelectorAll("canvas").length === 1, "cam sahnesi " + kind);
          VitalArcUfuk.update();
          await painted();
          check(scene.querySelector("canvas") === now, "aynı sahne yeniden çizilmez " + kind);
        }
        GarminThemeEngine.getLiveWeather = () => null;
        VitalArcUfuk.update();
        check(!header.dataset.glass && scene.querySelector("svg") && !scene.querySelector("canvas"), "hava verisi yokken görsel manzara");
        document.documentElement.dataset.theme = glassTheme;
        GarminThemeEngine.isCalmMode = () => true;
        VitalArcUfuk.update();
        check(scene.classList.contains("still"), "efektler kapalı");
        // v423 — Koyu temada gündüz bulutlu/yağmurlu ve Sade üst şerit (ribbon-compact) koyu kalmalı.
        const oldTheme = document.documentElement.dataset.theme;
        const hadCompact = header.classList.contains("ribbon-compact");
        document.documentElement.dataset.theme = "classic";
        header.classList.add("ribbon-compact");
        for (const [code, bd] of [[3, "cloudy"], [61, "rain"]]) {
          getIstanbulHour = () => 12;
          GarminThemeEngine.getLiveWeather = () => ({ weather_code: code });
          VitalArcUfuk.update();
          check(header.dataset.backdrop === bd, "backdrop " + bd);
          const bg = getComputedStyle(header).backgroundColor.match(/\d+/g).map(Number);
          const fg = getComputedStyle(document.getElementById("ufuk-today")).color.match(/\d+/g).map(Number);
          check(bg[0] < 60 && bg[1] < 70 && bg[2] < 85, "koyu üst kart zemini " + bd + " " + bg);
          check(fg[0] > 200 && fg[1] > 200 && fg[2] > 200, "koyu üst kart yazısı " + bd + " " + fg);
        }
        // v492 — Sade üst panelde cam sahnesi görünür; görsel manzarada gizli kalır.
        check(getComputedStyle(scene).display !== "none", "Sade panelde cam sahnesi");
        GarminThemeEngine.getLiveWeather = () => null;
        VitalArcUfuk.update();
        check(getComputedStyle(scene).display === "none", "Sade panelde görsel manzara katmanı gizli");
        if (!hadCompact) header.classList.remove("ribbon-compact");
        document.documentElement.dataset.theme = oldTheme;
      } finally {
        getIstanbulHour = oldHour;
        GarminThemeEngine.getLiveWeather = oldWeather;
        GarminThemeEngine.isCalmMode = oldCalm;
      }
      const rows = Array.from({length:8},(_,i)=>({
        log_date:shiftIsoDate(getIstanbulTodayIso(),-i),sleep_seconds:i ? 24000 : 25920
      }));
      rows[0].raw_payload = { telemetry_extra: { source_app: "Garmin", sleep_insights: { sleep_end_gmt: "2026-12-18T04:12:00Z" } } };
      VitalArcFresh.week(rows);
      check(sleep.textContent.includes("Garmin · 07:12"), "uyku kaynağı ve uyanış");
      check(sleep.textContent.includes("32 dk daha uzun"), "önceki yedi gece");
      document.getElementById("fresh-week").click();
      check(sleep.offsetWidth, "hazırlıktan uykuya erişim");
      sleep.click();
      const dialog = document.getElementById("measure-detail");
      check(dialog.open && dialog.dataset.key==="sleep" && !document.getElementById("fresh-week-detail").open && document.getElementById("measure-from").textContent==="Bugün", "uyku ayrıntısı");
      dialog.close();
      VitalArcFresh.week(rows.slice(1));
      check(sleep.hidden && !sleep.textContent, "eski ölçüm temizlendi");
      check(scene.dataset.energy==="neutral" && !document.querySelector(".ufuk-ring"), "eski puan temizlendi");
      check(!document.getElementById("ufuk-coach-card"), "v440 koç özet kartı kaldırıldı");
      const originalAdd = VitalArcHydration.add;
      let added = 0;
      try {
        VitalArcHydration.add = async ml => { added += ml; };
        document.getElementById("ufuk-water-add").click();
        check(added===250, "hızlı su kaydı");
      } finally { VitalArcHydration.add = originalAdd; }
      renderDashboard();
    });
    for (const width of [320,390,430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ["weather_sunny","classic"]) {
        await page.evaluate(t => document.documentElement.dataset.theme = t, theme);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width);
        assert.equal(await page.locator("#home-vitals-strip").evaluate(el=>getComputedStyle(el).display),"grid");
        assert.equal(await page.locator("#ufuk-sleep").evaluate(el=>getComputedStyle(el).backgroundColor),
          theme==="classic" ? "rgb(32, 42, 64)" : "rgb(228, 234, 248)");
        await page.evaluate(async () => {
          const q = selector => document.querySelector(selector);
          function fits(name, el) {
            if (!el?.offsetWidth || el.scrollWidth > el.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1)
              throw Error("Ufuk · " + name + " · " + innerWidth + " · " + document.documentElement.dataset.theme);
          }
          const context = q("#ufuk-context");
          fits("tarih ve hava",context);
          fits("Bugün",q("#ufuk-today"));
          const addLabel = q(".mobile-nav-fab span");
          if (getComputedStyle(addLabel).color === getComputedStyle(q(".mobile-nav")).backgroundColor)
            throw Error("Ufuk · Ekle etiketi zeminle aynı renkte");
          fits("hazırlık",q("#fresh-week"));
          if (q(".ufuk-rings") && qAllCount(".ufuk-ring") !== 3) throw Error("Horizon · 3 halka eksik");
          function qAllCount(sel) { return document.querySelectorAll(sel).length; }
          for (const tile of document.querySelectorAll("#home-vitals-strip button")) fits("ölçüm",tile);
          const setup = q("#garmin-setup-banner");
          const hidden = setup.classList.contains("hidden");
          setup.classList.remove("hidden");
          assertRibbon(false);
          context.click();
          assertRibbon(true);
          function assertRibbon(open) {
            if (context.getAttribute("aria-expanded") !== String(open) || !!setup.offsetWidth !== open ||
                !!q("#ribbon-weather-bar").offsetWidth !== open) throw Error("Ufuk üst bölüm");
            if (!!q("#ufuk-horizon").offsetHeight === open) throw Error("Ufuk ayrıntılarla çakışıyor");
            fits("bildirim",q("#btn-notif-bell"));
            fits("profil",q("#btn-profile-menu"));
          }
          setup.classList.toggle("hidden",hidden);
          const savedRows = state.biometrics;
          state.biometrics = [
            {...savedRows[0],log_date:getIstanbulTodayIso(),red_flags:[{metric:"RHR",severity:"WARN",value:60,threshold:55}]},
            {log_date:shiftIsoDate(getIstanbulTodayIso(),-1),red_flags:[{metric:"HRV",value:44,threshold:49},{metric:"SLEEP_STRESS",severity:"CRITICAL",value:40,threshold:23}]},
            {log_date:shiftIsoDate(getIstanbulTodayIso(),-2),red_flags:[{metric:"RHR",value:51,threshold:51},{metric:"SLEEP_STRESS",value:30,threshold:23}]}
          ];
          renderDashboard();
          q("#btn-alerts-toggle").click();
          fits("ikazlar",q("#alerts-drawer"));
          q(".ufuk-past-alerts summary").click();
          fits("önceki ikazlar",q(".ufuk-past-alerts"));
          if (!q(".ufuk-past-alerts").innerText.includes("HRV") || q("#alerts-count-badge").textContent!=="1")
            throw Error("Ufuk · geçmiş ikaz ayrımı");
          const paChips = [...q(".ufuk-past-alerts").querySelectorAll(".ufuk-pa-chip[data-pa-filter]")];
          if (!paChips.length || paChips[1]?.dataset.paFilter !== "SLEEP_STRESS" || !paChips[1]?.innerText.includes("×2"))
            throw Error("v445 · tekrarlayan örüntü çipleri");
          q('.ufuk-past-alerts [data-pa-filter="HRV"]').click();
          const visDays = [...q(".ufuk-past-alerts").querySelectorAll(".ufuk-pa-day")].filter(el => !el.hidden);
          const dimmed = visDays.length === 1 ? visDays[0].querySelectorAll('.ufuk-pa-pill[data-pa-dim="1"]').length : -1;
          if (visDays.length !== 1 || dimmed !== 1) throw Error("v445 · önceki ikaz filtresi");
          q('.ufuk-past-alerts [data-pa-filter="ALL"]').click();
          if ([...q(".ufuk-past-alerts").querySelectorAll(".ufuk-pa-day")].filter(el => !el.hidden).length !== 2)
            throw Error("v445 · önceki ikaz filtre sıfırlama");
          const paPills = q(".ufuk-past-alerts").querySelectorAll(".ufuk-pa-pill");
          const paSparks = q(".ufuk-past-alerts").querySelectorAll(".ufuk-pa-pill svg.ufuk-pa-ic");
          if (!paPills.length || paSparks.length !== paPills.length)
            throw Error("v446 · her geçmiş ikaz kutusunda ölçüm simgesi olmalı");
          const mobNav = q(".mobile-nav");
          const bellBtn = q("#btn-notif-bell");
          await new Promise((r) => setTimeout(r, 240));
          const drRect = q("#alerts-drawer").getBoundingClientRect();
          if (innerWidth <= 760 && bellBtn && bellBtn.offsetHeight > 0) {
            const bellRect = bellBtn.getBoundingClientRect();
            if (drRect.top < bellRect.bottom - 1) throw Error(`v447 · ikaz çekmecesi üst simgelerle çakışıyor (${Math.round(drRect.top)} < ${Math.round(bellRect.bottom)})`);
          }
          if (innerWidth <= 760 && mobNav && mobNav.offsetHeight > 0) {
            const navRect = mobNav.getBoundingClientRect();
            if (drRect.bottom > navRect.top + 1) throw Error("v446 · ikaz çekmecesi alt menünün arkasında kalıyor");
          }
          // v447 · Anladım tıklanınca Apple ikona küçültme animasyonuyla #btn-alerts-toggle'a uçar
          const firstAck = q("#alerts-drawer [data-ack]");
          if (firstAck && !firstAck.textContent.includes("Geri al")) {
            firstAck.click();
            await new Promise((r) => setTimeout(r, 460));
            if (!q("#alerts-drawer").classList.contains("hidden"))
              throw Error("v447 · Anladım sonrası ikaz çekmecesi gizlenmedi");
            q("#btn-alerts-toggle").click();
            q("#alerts-drawer [data-ack]")?.click(); // sonraki döngü için geri al
          }
          q("#alerts-drawer [data-ufuk-target]").click();
          if (q("#alerts-drawer").offsetWidth || !q("#st-thresholds-acc").open) throw Error("Ufuk · ikazdan eşiklere");
          // v448 · Yönetim paneli ve .adm-modal-backdrop:not(.hidden) modalları Horizon'da görünür olmalı
          const admModal = q("#admin-user-modal");
          const admCard = admModal?.querySelector(".modal-card");
          if (admModal && admCard) {
            admModal.classList.remove("hidden");
            await new Promise((r) => setTimeout(r, 260));
            const ms = getComputedStyle(admModal);
            const cs = getComputedStyle(admCard);
            const disp = ms.display, bgOp = Number(ms.opacity), cardOp = Number(cs.opacity);
            admModal.classList.add("hidden");
            if (disp !== "grid" || bgOp < 0.99 || cardOp < 0.99)
              throw Error(`v448 · yönetim kullanıcı modalı görünür değil (display=${disp}, bgOp=${bgOp}, cardOp=${cardOp})`);
          }
          state.biometrics = savedRows;
          renderDashboard();
          for (const tab of ["workouts","weekly","body","bp","me","health"]) {
            openProfileTab(tab);
            fits(tab,q("#tab-"+tab));
            if (context.getAttribute("aria-expanded") !== "false") throw Error("Açık kalan üst bölüm");
            fits("başlık",q("#page-title"));
          }
          const sleep = q('#fh-grid [data-fh="sleep"]');
          fits("uyku satırı",sleep);
          if (!sleep.querySelector(".fresh-line")) throw Error("Ufuk · uyku grafiği");
          sleep.click();
          fits("uyku ayrıntısı",q("#measure-detail"));
          if (q("#measure-from").textContent!=="Sağlık") throw Error("Ufuk · Sağlık dönüş adı");
          q('#measure-period [data-period="7"]').click();
          fits("son yedi gece",q("#measure-chart"));
          const night = (day,start,end,hours)=>({log_date:day,sleep_seconds:hours*3600,
            raw_payload:{telemetry_extra:{sleep_insights:{sleep_start_gmt:start,sleep_end_gmt:end}}}});
          state.biometrics = [
            night("2025-01-04","2025-01-04T00:30:00+03:00","2025-01-04T08:30:00+03:00",8),
            night("2025-01-03","2025-01-02T23:30:00+03:00","2025-01-03T06:30:00+03:00",7),
            night("2024-12-25",null,null,6)
          ];
          VitalArcHealthDetail.open("sleep","2025-01-04");
          q('[data-measure-row="why"]').click();
          q('#fh-detail [data-fh="tab:1"]').click();
          fits("ritim",q("#fh-detail"));
          const rhythm = q("#fh-detail").innerText;
          for (const value of ["7 sa 30 dk","00:00","07:30","Hafta sonu · 1 gece","Hafta içi · 1 gece"])
            if (!rhythm.includes(value)) throw Error("Ufuk ritim "+value);
          q('[data-fh="range:30"]').click();
          if (!q("#fh-detail").innerText.includes("3 gece") || !q("#fh-detail").innerText.includes("yatış · 2 gece"))
            throw Error("Ufuk eksik saat");
          state.biometrics = savedRows;
          q("#fh-detail").close();
          q("#measure-detail").close();
          VitalArcHealthDetail.open("bp");
          q('[data-bpdoc-act="open-start"]').click();
          fits("plan saatleri",q(".bpdoc-times"));
          q('[data-bpdoc-act="start"]').click();
          await new Promise(resolve=>requestAnimationFrame(resolve));
          fits("haftalık takip",q(".bpdoc-grid"));
          if (!q("#cardio-detail").open || document.querySelectorAll("#cardio-bp .bpdoc-cell").length!==14)
            throw Error("Ufuk doktor planı");
          q('[data-bpdoc-act="stop"]').click();
          await Promise.resolve();
          q("#cardio-detail").close();
          openMeSettings("notifications");
          q("#btn-notif-bell").click();
          fits("bildirim merkezi",q("#notif-drawer"));
          toggleNotifDrawer();
          for (const target of ["st-location-card","st-thresholds-acc"]) {
            openProfileTab("me");
            openSettingsTarget(target);
            fits(target,q("#"+target));
          }
          openProfileTab("health");
          openQuickAddSheet();
          const tiles = document.querySelectorAll("#qa-menu-view .qa-tile");
          if (q("#qa-title").textContent !== "Hızlı ekle") throw Error("Ufuk · Ekle başlığı");
          if (tiles.length !== 7) throw Error("Ufuk · Ekle işlemleri");
          for (const tile of tiles) fits(tile.innerText,tile);
          tiles[0].click();
          q("#qa-choice-bp button").click();
          fits("tansiyon girişi",q("#qa-bp-view"));
          closeQuickAddSheet();
          openProfileTab("dashboard");
        });
      }
    }
    await page.setViewportSize({ width:390, height:844 });
    await page.evaluate(() => {
      const find = (sel) => document.querySelector(sel);
      const check = (v, label) => { if (!v) throw Error(label); };
      const prior = state.biometrics;
      const plan = window.VitalArcPlan;
      const layoutWas = state.settings.home_layout;
      state.settings.home_layout = { ufuk_rings: ["bb", "stress"], ufuk_vitals: ["today_live", "sleep", "hr", "resp_spo2"] };
      renderDashboard();
      window.openProfileTab("dashboard");
      check(!find("#home-finding-card").offsetHeight, "Bulgu başlangıçta kapalı");
      find('[data-plan="finding"]').click();
      check(find("#home-finding-card").offsetHeight, "Bulgu açıldı");
      find('[data-plan="finding"]').click();
      const slotsWas = GarminMeds.todaySlots;
      GarminMeds.todaySlots = () => [{ med: { id: "x", name: "Örnek", dose: "1 tablet" }, slot: "08:00", taken: true }];
      VitalArcTodaySteps.render();
      check(!find(".ts-step.is-done").offsetHeight, "Tamamlanan görev gizlendi");
      find('[data-plan="list"]').click();
      find('[data-plan="done"]').click();
      check(find(".ts-step.is-done").offsetHeight, "Planım tamamlananı gösterdi");
      find('[data-plan="done"]').click();
      find('[data-plan="list"]').click();
      GarminMeds.todaySlots = slotsWas;
      VitalArcTodaySteps.render();
      state.biometrics = prior.slice(1);
      renderDashboard();
      check(find("#fresh-measures").textContent === "Dünkü ölçümler" && !find("#fresh-connect").hidden, "Gecikmiş veri");
      check(!find('[data-plan="finding"]') && !find("#home-finding-card").offsetHeight, "Eski bulgu kapalı");
      check(!find(".fresh-track") && find('[data-vital="today_live"]').textContent.includes("6.400"), "Dünkü adım");
      check(!find('[data-vital="sleep"]').textContent.includes("dünden"), "Gecikmiş uyku farkı");
      state.biometrics = prior;
      renderDashboard();
      check(find("#fresh-values").textContent.includes("80–100") && find("#fresh-connect").hidden, "Hazırlık ayrıntısı");
      plan.initForUser({ plan_tier: "pro" }, state.auth);
      plan.setZodiac(GarminProfile.getZodiacBadge(state.settings));
      window.VitalArcTodaySteps.render();
      find('[data-plan="ai"]').click();
      check(find("#tab-weekly.active") && find("#rep-details").open && find("#ai-acc-toggle").getAttribute("aria-expanded") === "true", "YZ erişimi");
      window.openProfileTab("dashboard");
      find("#fresh-report").click();
      check(find("#tab-weekly.active") && find("#ceo-btn-weekly.active"), "Haftalık rapor");
      window.openProfileTab("me");
      check(find("#fresh-medal svg"), "Üyelik rozeti");
      plan.resetSession();
      state.settings.home_layout = layoutWas;
      window.openProfileTab("dashboard");
      renderDashboard();
    });
    await require("./fresh-boot.cjs")(page);
    await require("./fresh-finding.cjs")(page);
    await require("./fresh-sport.cjs")(page);
    await require("./fresh-health.cjs")(page);
    await page.evaluate(async () => {
      const check = (v, msg) => { if (!v) throw Error(msg); };
      const db = {from(){return {
        select(){return this;},eq(){return this;},order(){return this;},gte(){return this;},
        limit(){return {data:[]};}
      };}};
      await GarminMeds.initForUser({authenticated:true, userId:SCALE_EXPORT_OWNER_UID}, db);
      GarminMeds.openModal();
      const input = document.getElementById("med-name");
      const box = document.getElementById("med-catalog-suggest");
      const dose = document.getElementById("med-dose");
      dose.value = "1 tablet";
      input.value = "arveles";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      for (let i = 0; i < 40 && box.classList.contains("hidden"); i++) await new Promise((r) => setTimeout(r, 25));
      const items = box.querySelectorAll("[data-med-cat-pick]");
      check(items.length >= 1 && box.textContent.includes("TİTCK"), "İlaç kataloğu önerileri");
      items[0].click();
      check(input.value !== "arveles" && input.value.toUpperCase().includes("ARVELES") && dose.value === "1 tablet", "İlaç kataloğu ad doldurma");
      const undo = box.querySelector("[data-med-cat-undo]");
      check(undo, "İlaç kataloğu geri al");
      undo.click();
      check(input.value === "arveles", "İlaç kataloğu geri alma");
      GarminMeds.closeModal();
      GarminMeds.reset();
    });
    await require("./fresh-measurements.cjs")(page);
    await require("./fresh-account.cjs")(page);
    for (const width of [320,390,430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ["weather_sunny", "classic"]) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        await page.evaluate(() => {
          const css = id => getComputedStyle(document.getElementById(id));
          const temp = css("ribbon-weather-temp");
          if (temp.fontSize !== "16px" || temp.textShadow !== "none" || !temp.fontFamily.includes("IBM Plex Sans")) throw Error("Fresh sıcaklık");
          const barBg = getComputedStyle(document.querySelector("#telemetry-ribbon .ribbon-weather-bar")).backgroundColor;
          if (css("telemetry-ribbon").boxShadow !== "none" || css("ribbon-plan-badge").borderRadius !== "999px" || barBg !== "rgba(0, 0, 0, 0)") throw Error("Fresh şerit rozet ve hava çubuğu");
        });
        if (process.env.FRESH_SHOTS) await page.screenshot({ animations: "disabled", path: "/private/tmp/va-" + width + theme + ".png" });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
    }
    await page.evaluate(() => {
      window.openProfileTab("me");
      const menu = document.querySelector("#fresh-menu");
      assertMenu();
      function assertMenu() {
        if (!menu.offsetHeight || menu.querySelectorAll("strong").length !== 8 || document.querySelector("#st-logout").offsetHeight) throw Error("Sen ana menü");
      }
      for (const item of menu.querySelectorAll("[data-me-page]")) {
        item.click();
        if (menu.offsetHeight || !document.querySelector(".me-current")?.offsetHeight) throw Error(item.dataset.mePage);
        document.querySelector("#me-back").click();
        assertMenu();
      }
      document.querySelector("#fresh-needs button").click();
      document.querySelector("[data-me-hit]").click();
    });
    await page.locator("#fresh-search-back").waitFor({ state: "visible", timeout: 3000 });
    await page.locator("#fresh-search-back").click();
    assert.equal(await page.locator("#me-settings-search").inputValue(), "Temayı değiştir");
    // Gerçek dokunuş: kutu odağı kaybederken kısayollar kapanmamalı.
    await page.locator("#me-settings-search").fill("");
    await page.locator("#me-settings-search").click();
    await page.locator("#fresh-needs button").first().click({ timeout: 3000 });
    assert.equal(await page.locator("#me-settings-search").inputValue(), "Temayı değiştir");
    await page.waitForFunction(() => {
      const hit = document.querySelector("[data-me-hit]")?.getBoundingClientRect();
      return hit && hit.top > 0 && hit.bottom < document.querySelector(".mobile-nav").getBoundingClientRect().top;
    }, null, { timeout: 3000 });
    await page.locator("[data-me-hit]").first().click();
    await page.locator("#fresh-picker").waitFor({ state: "visible", timeout: 3000 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 430);
    // v538 — Ayar sayfaları: hepsine Sen'den dokunarak ulaşılır, geri üst sayfaya döner, sahipsiz ayar kalmaz.
    await page.evaluate(() => {
      const tab = document.querySelector("#tab-settings"), me = document.querySelector("#tab-me"), seen = new Set();
      const visible = (el) => el.getBoundingClientRect().height > 0;
      const links = (root) => [...root.querySelectorAll('[data-on-click^="openMeSettings("]')].filter(visible).map((el) => el.dataset.onClick.match(/'(.*)'/)[1]);
      const visit = (key, from) => {
        if (seen.has(key)) return;
        seen.add(key);
        (from ? tab : me).querySelector(`[data-on-click="openMeSettings('${key}')"]`).click();
        const controls = [...tab.querySelectorAll(".st-sub-panel :is(button,input,select,summary)")].filter(visible);
        if (state.settingsSubTab !== key || !tab.classList.contains("active") || (!controls.length && !["add-device", "reports"].includes(key))) throw Error("v538 sayfa " + key);
        for (const el of controls) if (!el.closest("[data-st-page]").dataset.stPage.split(" ").includes(key)) throw Error("v538 yanlış sayfa " + key + " " + el.id);
        if (document.documentElement.scrollWidth > innerWidth) throw Error("v538 taşma " + key);
        for (const sub of links(tab)) visit(sub, key);
        document.querySelector("#st-page-back").click();
        if (from ? state.settingsSubTab !== from : state._activeTab !== "me") throw Error("v538 geri " + key);
      };
      openProfileTab("me");
      const search = document.querySelector("#me-settings-search");
      search.value = "";
      search.dispatchEvent(new Event("input", { bubbles: true }));
      for (const key of links(me)) visit(key, null);
      const missing = Object.keys(getSettingsPages()).filter((key) => !seen.has(key) && key !== "sync-help"); // yalnız Health Connect
      if (missing.length) throw Error("v538 ulaşılamayan " + missing);
      const orphan = [...tab.querySelectorAll(".st-sub-panel :is(button,input,select,summary,textarea)")].find((el) => !el.closest("[data-st-page]"));
      if (orphan) throw Error("v538 sahipsiz " + (orphan.id || orphan.textContent));
      // Kaydedilmemiş değişiklik sayfadan çıkarken sorulur.
      openMeSettings("location");
      const city = document.querySelector("#inp-city"), before = city.value;
      city.value = "Ankara";
      city.dispatchEvent(new Event("input", { bubbles: true }));
      openMeSettings("health-alerts");
      if (state.settingsSubTab !== "location") throw Error("v538 kaydedilmemiş değişiklik sorulmadı");
      document.querySelector("#va-confirm-cancel").click();
      city.value = before;
      city.dispatchEvent(new Event("input", { bubbles: true }));
      openMeSettings("health-alerts");
      if (state.settingsSubTab !== "health-alerts") throw Error("v538 temiz form geçişi");
    });
    await page.evaluate(() => window.openProfileTab("dashboard"));
    if (process.env.FRESH_SHOTS) {
      await page.evaluate(() => document.querySelector("#home-bars-card").scrollIntoView({ block: "center", behavior: "instant" }));
      await page.locator("#home-bars-card").screenshot({ path: "/private/tmp/va-matrix.png" });
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "20px";
      window.Capacitor = { Plugins: { App: { addListener(event, cb) { if (event === "backButton") window.testBack = cb; } } } };
      initCapacitorBackButton();
      const click = (sel) => document.querySelector(sel).click();
      const check = (v, name) => { if (!v) throw Error(name); };
      click("#fresh-week");
      check(!document.querySelector("#fresh-week-detail").hidden && document.querySelectorAll(".fresh-days b").length === 7, "Hafta");
      check(document.documentElement.scrollWidth === 320, "Büyük yazı");
      window.testBack();
      check(document.querySelector("#fresh-week-detail").hidden, "Hafta geri");
      const original = state.biometrics[0].readiness_score;
      state.biometrics[0].readiness_score = 25;
      renderDashboard();
      click(".ts-rest");
      check(document.querySelector("#fresh-week-detail").open && state._activeTab === "dashboard", "Dinlen ayrıntısı");
      click("#fresh-week-detail header button");
      state.biometrics[0].readiness_score = original;
      renderDashboard();
      const layout = JSON.stringify(state.settings.home_layout);
      const ribbon = document.querySelector("#telemetry-ribbon");
      const before = ribbon.getBoundingClientRect().height;
      click("#fresh-show-signature");
      check(document.querySelector("#fresh-signature").hidden && ribbon.getBoundingClientRect().height === before, "İmza");
      check(VitalArcFresh.active() && JSON.stringify(state.settings.home_layout) === layout, "Düzen");
      click('[data-hl-act="edit"]');
      check(document.querySelector("#hle-overlay.open"), "Düzenle");
      click('[data-hle-act="toggle"][data-hle-key="biometrics"]');
      check(document.querySelector(".hle-strip.is-off[data-hle-key=biometrics]"), "Gizlenen kart");
      check(!document.querySelector('.hle-fresh [data-hle-key="widgets"],.hle-fresh [data-hle-key="lab"]'), "Eski bölümler kaldırıldı");
      click('[data-pane="metrics"]');
      check(document.querySelector('.hle-fresh [data-hl-act="vital"]'), "Favoriler");
      click('[data-pane="presets"]');
      click('.hle-fresh [data-hl-act="preset"]');
      click('[data-pane="cards"]');
      check(document.querySelector("#hle-list .ufuk-card-row"), "Kart listesi");
      window.testBack();
      check(!document.querySelector("#hle-overlay.open") && JSON.stringify(state.settings.home_layout) === layout, "Düzen geri");
      openProfileTab("me");
      openMeSettings("notifications");
      openMeSettings("rem-water");
      window.testBack();
      check(state.settingsSubTab === "notifications" && state._activeTab === "settings", "v538 telefon geri tuşu üst sayfa");
      window.testBack();
      check(state._activeTab === "me", "v538 telefon geri tuşu Sen");
      openMeSettings("rem-water");
      openProfileTab("dashboard");
      window.testBack();
      check(state._activeTab !== "settings", "v538 Bugün'de geri ayarlara atlamaz");
      openProfileTab("me");
      for (const btn of document.querySelectorAll("#fresh-needs button")) {
        btn.click();
        check(document.querySelector("[data-me-hit]"), btn.textContent);
      }
      const input = document.querySelector("#me-settings-search");
      input.value = "duzenle kartlari";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      check(document.querySelector("[data-me-hit]"), "Türkçe arama");
      const key = "garmincoach_theme_override_v1";
      const prior = localStorage.getItem(key);
      const scenes = document.querySelectorAll("[data-theme-id]");
      check(scenes.length === 18, "Galeri");
      scenes.forEach((btn) => {
        btn.click();
        if (btn.closest("#theme-preview-holidays")) {
          // Özel günler gerçek gökyüzünde önizlenir; kutu yalnız hava sahnelerinde açılır.
          check(document.querySelector("#ufuk-scene").dataset.day === btn.dataset.themeId && document.querySelector("#fresh-preview").hidden, btn.dataset.themeId);
          return;
        }
        const stage = getComputedStyle(document.querySelector("#fresh-preview > div"));
        check(stage.getPropertyValue("--fresh-sky") && stage.getPropertyValue("--fresh-day") && stage.backgroundImage.includes("gradient"), btn.dataset.themeId);
      });
      VitalArcUfuk.setSeason(VitalArcUfuk.getSeason());
      check(!document.querySelector("#ufuk-scene").dataset.day, "Gün önizlemesi kapandı");
      check(localStorage.getItem(key) === prior && !document.querySelector("#fresh-preview").hidden, "Önizleme");
      click("#fresh-dismiss");
      check(document.querySelector("#fresh-preview").hidden, "Vazgeç");
      click('[data-theme-id="weather_rain"]');
      click("#fresh-pin");
      check(localStorage.getItem(key) === "weather_rain", "Sabitle");
      click("#btn-theme-auto");
      check(localStorage.getItem(key) === "auto", "Canlı");

      // v344 kontrolleri: Body Battery sıfır sızıntı, Şerit açık/koyu, Vücut/VE detay, Hızlı Ekle simgeleri, tüm sekmeler Fresh Deniz
      const visibleNoPro = (root) => {
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let out = "", n;
        while ((n = w.nextNode())) {
          const el = n.parentElement;
          if (!el || el.closest(".pro-only, [hidden], .hidden")) continue;
          const st = getComputedStyle(el);
          if (st.display === "none" || st.visibility === "hidden") continue;
          out += " " + n.nodeValue;
        }
        return out;
      };
      window.openProfileTab("dashboard");
      check(!visibleNoPro(document.querySelector("#tab-dashboard")).includes("Body Battery"), "Bugün ekranında Body Battery olmamalı");
      check(document.querySelector('option[value="body_battery_max"]').textContent.trim() === "Vital Enerji Maks", "Select Vital Enerji");
      check([...document.querySelectorAll("#quick-add-sheet .qa-tile")].every((t) => t.querySelector(".qa-tile-ic svg")), "Hızlı ekle SVG simgeleri");

      // Vücut analizi (r6) ve Vital Enerji (r30) ayrıntı pencereleri
      const origGetRecords = GarminBodyScale.getRecords;
      GarminBodyScale.getRecords = () => [
        { measured_at: new Date().toISOString(), weight_kg: 76.4, body_fat_pct: 18.2, muscle_mass_kg: 34.1, body_water_pct: 58.4, visceral_fat: 6, bmi: 23.8, bmr_kcal: 1710, protein_pct: 19.2, bone_mass_kg: 3.1, metabolic_age: 31, body_score: 84 },
        { measured_at: new Date(Date.now() - 86400000 * 3).toISOString(), weight_kg: 76.9, body_fat_pct: 18.6, muscle_mass_kg: 33.9, body_water_pct: 58.0, visceral_fat: 7, bmi: 24.0, bmr_kcal: 1705 }
      ];
      try {
        VitalArcHealthDetail.open("body");
        check(document.querySelector("#fh-detail .fh-body-grid") && document.querySelector("#fh-detail .fh-mass-bar") && document.querySelector('#fh-detail [data-fh="addScale"]'), "Vücut analizi r6 düzeni");
        document.querySelector("#fh-detail").close();
        VitalArcHealthDetail.open("bb");
        const sheet = document.querySelector("#measure-detail");
        check(sheet.open && sheet.dataset.key === "bb" && !document.querySelector("#fh-detail").open, "Vital Enerji ayrıntısı");
        click('#measure-period [data-period="7"]');
        check(document.querySelector('#measure-period [aria-pressed="true"]').dataset.period === "7" && document.querySelector("#measure-chart").offsetWidth, "Vital Enerji 7 gün seçimi");
        sheet.close();
      } finally {
        GarminBodyScale.getRecords = origGetRecords;
      }

      // Sağlık özetinde tekrar yok (#fh-grid ile çakışmamalı)
      window.openProfileTab("health");
      VitalArcHealthHub.render();
      check(!document.querySelector("#hh-root")?.textContent.includes("Tansiyon"), "Sağlık özetinde tekrar yok");

      // Şerit koyu -> açık dönüş kontrolü
      GarminThemeEngine.setAppearance("dark");
      check(getComputedStyle(ribbon).backgroundColor === "rgba(0, 0, 0, 0)", "Fresh koyu şerit zemini");
      check(getComputedStyle(document.querySelector("#btn-profile-menu")).color === "rgb(124, 224, 198)", "Fresh koyu avatar rengi");
      check(getComputedStyle(ribbon).boxShadow === "none", "Fresh koyu şerit gölgesiz");
    });
    await page.evaluate(() => GarminThemeEngine.setAppearance("light"));
    await page.evaluate(async () => {
      getComputedStyle(document.body).backgroundColor;
      await Promise.all(document.body.getAnimations().map(a => a.finished.catch(() => {})));
    });
    await page.evaluate(() => {
      const check = (v, msg) => { if (!v) throw Error(msg); };
      check(getComputedStyle(document.querySelector("#telemetry-ribbon .ribbon-title")).color === "rgb(18, 38, 48)", "Fresh açık şerit başlık rengi");
      check(getComputedStyle(document.querySelector("#btn-profile-menu")).color === "rgb(15, 107, 99)", "Fresh açık avatar rengi");
      check(getComputedStyle(document.querySelector("#telemetry-ribbon")).boxShadow === "none", "Fresh açık şerit gölgesiz");
      check(getComputedStyle(document.body).backgroundColor === "rgb(238, 244, 246)", "Horizon açık zemin #eef4f6");
      for (const tabName of ["body", "workouts", "weekly", "bp", "challenge"]) {
        window.openProfileTab(tabName);
        check(getComputedStyle(document.body).backgroundColor === "rgb(238, 244, 246)", tabName + " Fresh açık arka plan");
      }
    });
    await page.evaluate(() => GarminThemeEngine.setAppearance("dark"));
    await page.evaluate(async () => {
      getComputedStyle(document.body).backgroundColor;
      await Promise.all(document.body.getAnimations().map(a => a.finished.catch(() => {})));
    });
    await page.evaluate(() => {
      const check = (v, msg) => { if (!v) throw Error(msg); };
      const click = (sel) => document.querySelector(sel).click();
      window.openProfileTab("body");
      check(getComputedStyle(document.body).backgroundColor === "rgb(12, 23, 29)", "Kilo sekmesi Fresh koyu arka plan");
      check(getComputedStyle(document.querySelector("#body-structure-card")).backgroundColor === "rgb(22, 38, 47)", "Kilo altı Fresh kart rengi");

      // v345: Bugün alt kartları ve çipler Fresh Sea olmalı, Profesyonel korunmalı
      window.openProfileTab("dashboard");
      const imm = document.querySelector("#immunity-radar-card");
      imm.classList.add("is-elevated");
      check(getComputedStyle(imm).backgroundColor === "rgb(22, 38, 47)", "Bağışıklık radarı Fresh Sea");
      check(getComputedStyle(document.querySelector("#evening-weather-card")).backgroundColor === "rgb(22, 38, 47)", "Yürüyüş ve hava Fresh Sea");
      check(!document.querySelector("#tab-dashboard #lab-carousel-section") && !document.querySelector("#home-widgets-card").offsetHeight,"Sade Bugün");
      imm.classList.remove("is-elevated");
      imm.classList.add("is-compact");
      toggleImmunityAccordion(false);
      toggleWeatherAccordion(false);
      toggleHomeBarsAccordion(false);
      check(!imm.querySelector(".immunity-gauge-box").offsetWidth && imm.querySelector(".immunity-action-note").offsetHeight && imm.querySelector(".immunity-compact-score").offsetHeight,"Kapalı radar");
      const prevWeather = state.settings.weather_cache;
      state.settings.weather_cache = { temp_c: 16, feels_like_c: 15, aqi_max: 28, pm25_max: 8, wind_kmh: 14, precip_prob: 20, sunrise: "07:48", sunset: "17:32", humidity: 64, uv_index: 2, hourly: [{ hour: "12:00", temp_c: 16, aqi: 28, precip_prob: 20, wind_kmh: 14 }] };
      renderDashboard();
      const checkFreshTypo = (phase) => {
        for (const sel of [".immunity-panel-title", ".weather-acc-title", "#immunity-action-note", "#weather-sum-inline", "#weather-sum-aqi"]) {
          const ff = getComputedStyle(document.querySelector(sel)).fontFamily;
          check(ff.includes("IBM Plex Sans") && !ff.includes("IBM Plex Mono"), `Fresh tipografi (${phase}) ${sel}`);
        }
        for (const sel of [".immunity-panel-title", ".weather-acc-title"]) {
          const cs = getComputedStyle(document.querySelector(sel));
          check(cs.fontSize === "15.5px" && cs.fontWeight === "600", `Fresh başlık boyutu (${phase}) ${sel}`);
        }
        check(getComputedStyle(document.querySelector("#immunity-inner-badge"), "::before").width === "7px", `Fresh bağışıklık renkli nokta (${phase})`);
        check(getComputedStyle(document.querySelector("#weather-sum-aqi"), "::before").width === "7px", `Fresh hava AQI renkli nokta (${phase})`);
      };
      checkFreshTypo("kapalı");
      toggleImmunityAccordion(true);
      toggleWeatherAccordion(true);
      toggleHomeBarsAccordion(true);
      checkFreshTypo("açık");
      check(getComputedStyle(document.querySelector("#home-bars-acc-body .acc-smooth-pad")).backgroundColor === "rgb(22, 38, 47)", "Fresh Ölçümler Tümü kart rengi");
      {
        const row = document.querySelector('#home-bars-acc-body .home-bar-row[data-metric="today_live"]'), meta = row.querySelector(".home-bar-meta"), was = meta.textContent;
        meta.textContent = "(1.526 kcal · 186 aktif · Toparlanma günü · Hedef %111)";
        const mid = (el) => { const b = el.getBoundingClientRect(); return b.top + b.height / 2; };
        const gap = Math.abs(mid(row.querySelector(".home-bar-chevron")) - mid(row.querySelector(".home-bar-value strong")));
        check(gap < 3, "v520 uzun satırda ok değerin yanında kalır " + gap);
        meta.textContent = was;
      }
      {
        const day = state.biometrics[1], rawWas = day.raw_payload;
        day.raw_payload = { ...rawWas, telemetry_extra: { ...rawWas?.telemetry_extra, floors: { ascended: 1.6, goal: 10 } } };
        renderDashboard();
        const closing = document.querySelector('#home-bars-acc-body .home-bar-row[data-metric="steps"]')?.textContent || "";
        check(/^\d{2}\.\d{2} · Bugün/.test(document.getElementById("home-live-meta")?.textContent.trim() || ""), "v523 liste başlığı tarihi gün.ay");
        check(closing.includes("1,6 kat"), "v521 dünün kat sayısı virgüllü " + closing);
        day.raw_payload = rawWas; renderDashboard();
      }
      const hbVal = document.querySelector("#home-bars-acc-body .home-bar-value strong");
      if (hbVal) {
        const hbf = getComputedStyle(hbVal).fontFamily;
        check(hbf.includes("IBM Plex Sans") && !hbf.includes("IBM Plex Mono"), "Fresh Ölçümler Tümü fontu");
      }
      check(getComputedStyle(imm.querySelector(".imm-fresh-needle")).display !== "none" && getComputedStyle(imm.querySelector(".dial-needle-blade")).display === "none", "Fresh ibre");
      check(imm.querySelectorAll("#immunity-level-legend span").length === 4, "Bağışıklık 4 seviye");
      const wCard = document.querySelector("#evening-weather-card");
      check(wCard.querySelectorAll(".wm-mini").length === 4 && getComputedStyle(wCard.querySelector(".wm-mini")).display !== "none", "Fresh hava mikro satırlar");
      check(document.querySelector("#evening-weather-stats").offsetHeight <= 145, "Hava 4 alanı kompakt yükseklik");
      check(getComputedStyle(wCard.querySelector(".weather-hero-temp")).fontFamily.includes("IBM Plex Sans"), "Fresh hava fontu");
      focusHomeMetric("hr");
      check(document.querySelector("#measure-detail[open] [data-measure=hr]:not([hidden])"), "Nabız grafiği");
      window.testBack();
      check(!document.querySelector("#measure-detail").open,"Grafik geri");

      imm.classList.remove("is-elevated");
      GarminThemeEngine.setAppearance("auto");
      window.openProfileTab("dashboard");
      state._prevWeatherForTest = prevWeather;
    });
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => GarminThemeEngine.setAppearance(t), theme);
        for (const tabName of ["dashboard", "body", "workouts", "weekly", "bp", "challenge"]) {
          await page.evaluate((name) => {
            window.openProfileTab(name);
            if (name === "dashboard") {
              const imm = document.querySelector("#immunity-radar-card");
              const wc = document.querySelector("#evening-weather-card");
              if (imm.scrollWidth > imm.clientWidth + 1 || wc.scrollWidth > wc.clientWidth + 1) {
                throw Error("v366 card overflow: " + window.innerWidth + " " + document.documentElement.dataset.theme);
              }
            }
            if (document.documentElement.scrollWidth > window.innerWidth + 1) {
              throw Error("v344 overflow: " + name + " " + window.innerWidth + " " + document.documentElement.dataset.theme + " " + document.documentElement.scrollWidth);
            }
          }, tabName);
        }
      }
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => {
      toggleImmunityAccordion(false);
      toggleWeatherAccordion(false);
      toggleHomeBarsAccordion(false);
      const immClosed = document.querySelector("#immunity-radar-card");
      const wClosed = document.querySelector("#evening-weather-card");
      if (immClosed.scrollWidth > immClosed.clientWidth + 1 || wClosed.scrollWidth > wClosed.clientWidth + 1) {
        throw Error("v367 closed card overflow: 320 " + document.documentElement.dataset.theme);
      }
      state.settings.weather_cache = state._prevWeatherForTest;
      delete state._prevWeatherForTest;
      renderDashboard();
      const check = (v, msg) => { if (!v) throw Error(msg); };
      GarminThemeEngine.setAppearance("auto");
      window.openProfileTab("dashboard");

      state.biometrics[0].readiness_score = null;
      state.biometrics[0].steps = 0;
      renderDashboard();
      check(document.querySelector("#fresh-week").textContent.includes("Veri bekleniyor"), "Eksik hazırlık");
      const stepsText = () => document.querySelector('[data-vital="today_live"] .vital-tile-val').textContent.trim();
      check(stepsText() === "0 adım", "Sıfır " + stepsText());
      state.biometrics[0].steps = null;
      renderDashboard();
      check(!stepsText().includes("0"), "Eksik adım " + stepsText());
      VitalArcFresh.reset();
      check(document.querySelector("#fresh-picker").hidden && document.documentElement.hasAttribute("data-ufuk"), "Çıkış");
    });
    await page.evaluate(async () => {
      let finish;
      sb.auth.getUser = () => new Promise((resolve) => { finish = resolve; });
      const pending = VitalArcFresh.authenticate(state.auth);
      VitalArcFresh.reset();
      state.auth = { userId: "other", authenticated: true };
      finish({ data: { user: { id: SCALE_EXPORT_OWNER_UID } } });
      await pending;
      if (!document.querySelector("#fresh-picker").hidden || VitalArcFresh.active()) throw Error("Hesap değişimi");
    });
    await page.evaluate(async () => {
      const check = (v,msg) => { if (!v) throw Error(msg); };
      const member = { user_id:"example", is_active:true, feature_flags:{}, display_name:"Örnek" };
      const rpc = async () => ({data:{}});
      await window.loadAdminPanel();
      GarminAdmin.initForUser({role:"admin"},{userId:"manager"},async()=>Response.json({ok:true,users:[member]}),{rpc});
      await GarminAdmin.loadOverview();
      GarminAdmin.openUserModal(member.user_id);
      await new Promise(r=>setTimeout(r,20));
      check(!document.getElementById("admin-user-modal").classList.contains("hidden") && !document.querySelector("[id^=adm-fresh]"),"Üye penceresinde Fresh betası yok");
      GarminAdmin.closeUserModal();
      GarminAdmin.initForUser(null,null,null,null);
      state.auth={userId:member.user_id,authenticated:true,accessToken:"test"};
      state.settings=member;
      sb.auth.getUser=async()=>({data:{user:{id:member.user_id}}});
      sb.from=()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:member})});
      const login=()=>VitalArcFresh.authenticate(state.auth);
      member.is_active=false;
      await login();
      // v471 — Profesyonel görünüm kalktı: pasif üye de Ufuk görür (oturum kapatma ayrı akışta).
      check(VitalArcFresh.active() && document.documentElement.hasAttribute("data-ufuk"),"Pasif hesap");
      member.is_active=true;
      member.feature_flags={};
      const memberPref = "va_fresh_" + member.user_id + "_family";
      for (const previous of ["professional","fresh","denge","ufuk"]) {
        localStorage.setItem(memberPref,previous);
        await login();
        check(VitalArcFresh.active() && document.documentElement.hasAttribute("data-ufuk"),"Aktif üye Ufuk alır");
        check(getComputedStyle(document.getElementById("va-beta-channel-row")).display==="none","Üyede Beta kanalı gizli");
      }
      check(typeof VitalArcFresh.checkAccess === "undefined","Pasif yetki kapısı kaldırıldı");
    });
    if (!(await owner())) throw Error("Yönetim Ufuk oturumu");
    await page.evaluate(async () => {
      const check = (v, msg) => { if (!v) throw Error(msg); };
      check(!document.querySelector("#fresh-design-row, #fresh-picker [data-family]"),"Sahipte de tasarım seçici yok");
      check(!document.getElementById("va-beta-channel-row").hidden && document.getElementById("va-beta-channel-btn").textContent==="Beta'ya geç","Sahipte Beta kanalı görünür");
      const swSrc = await fetch("./sw.js").then(r=>r.text());
      check(swSrc.includes("IS_BETA_SCOPE") && swSrc.includes("vitalarc-beta-"),"SW beta önbellek izolasyonu");
      const member = { user_id:"example", is_active:true, feature_flags:{}, display_name:"Örnek" };
      const rpc = async (name) => ({ data: name === "admin_feature_flags" ? [member] : {} });
      GarminAdmin.initForUser({role:"admin"},{userId:SCALE_EXPORT_OWNER_UID},async()=>Response.json({ok:true,users:[member]}),{rpc});
      await GarminAdmin.loadOverview();
      window.openProfileTab("admin");
      for (const mode of ["weather_sunny", "classic"]) {
        document.documentElement.dataset.theme = mode;
        for (const tabId of ["overview", "users", "invites", "database", "ai", "feedback", "system"]) {
          GarminAdmin.switchTab(tabId);
          await new Promise((r) => setTimeout(r, 15));
          const active = document.querySelector("#adm-tabs .adm-tab.is-active");
          check(active && getComputedStyle(active).borderRadius === "999px", "Ufuk yönetim sekmesi " + tabId + " " + mode);
          check(document.documentElement.scrollWidth <= innerWidth, "Ufuk yönetim taşma " + tabId + " " + mode);
        }
        GarminAdmin.openUserModal(member.user_id);
        await new Promise((r) => setTimeout(r, 15));
        check(document.querySelector(".adm-modal-card") && document.documentElement.scrollWidth <= innerWidth, "Ufuk hesap ayrıntısı " + mode);
        GarminAdmin.closeUserModal();
      }
      window.openProfileTab("dashboard");
      GarminAdmin.initForUser(null,null,null,null);
    });
    if (!(await owner())) throw Error("Ufuk v420 oturumu");
    await page.evaluate(async () => {
      const check = (v, msg) => { if (!v) throw Error(msg); };
      window.openProfileTab("dashboard");
      const savedRows = state.biometrics;
      const savedBrand = state.settings?.watch_brand;
      const savedConnected = state.settings?.garmin_connected;
      try {
        // 110 · İlk eşitleme
        state.settings.watch_brand = "garmin";
        state.settings.garmin_connected = true;
        VitalArcFresh.week([]);
        for (const mode of ["weather_sunny", "classic"]) {
          document.documentElement.dataset.theme = mode;
          const syncCard = document.querySelector('[data-ufuk-prop="110"]');
          check(syncCard && syncCard.offsetWidth > 0, "110 kartı görünür " + mode);
          check(syncCard.textContent.includes("Saatinden veri bekliyoruz"), "110 başlık " + mode);
          check(syncCard.querySelectorAll(".ufuk-sync-steps li").length === 3, "110 3 adım " + mode);
          check(document.documentElement.scrollWidth <= innerWidth, "110 taşma " + mode);
        }
        // 111 · Çevrimdışı
        const sampleRows = savedRows.length ? savedRows : [{
          log_date: getIstanbulTodayIso(),
          sleep_seconds: 26100,
          steps: 8420
        }];
        VitalArcFresh.week(sampleRows);
        check(!document.querySelector('[data-ufuk-prop="110"]'), "110 veri gelince gizlenir");
        VitalArcUfuk.renderStatusCards({ offline: true, rows: sampleRows });
        for (const mode of ["weather_sunny", "classic"]) {
          document.documentElement.dataset.theme = mode;
          const offCard = document.querySelector('[data-ufuk-prop="111"]');
          check(offCard && offCard.offsetWidth > 0, "111 kartı görünür " + mode);
          check(offCard.textContent.includes("Son verilerin burada") && offCard.textContent.includes("Uyku") && offCard.textContent.includes("Adım"), "111 içerik " + mode);
          check(document.documentElement.scrollWidth <= innerWidth, "111 taşma " + mode);
        }
        VitalArcUfuk.renderStatusCards({ offline: false, rows: sampleRows });
        check(!document.querySelector('[data-ufuk-prop="111"]'), "111 çevrimiçi olunca gizlenir");

        // 118 · Manzara seçimi
        openMeSettings("look-more");
        const picker = document.getElementById("ufuk-scene-picker");
        const scene = document.getElementById("ufuk-scene");
        const header = document.getElementById("telemetry-ribbon");
        check(document.getElementById("ufuk-custom").open === false, "v500 manzara seçenekleri kapalı başlar");
        document.querySelector("#ufuk-custom summary").click();
        check(picker && picker.offsetWidth > 0, "118 seçici Ufukta görünür");
        picker.querySelector('[data-ufuk-preset="rain"]').click();
        check(scene.dataset.land === "forest" && scene.dataset.weather === "rain" && header.dataset.phase === "evening", "118 yağmur sahnesi");
        check(localStorage.getItem("va_ufuk_scene_preset") === "rain", "118 yağmur kayıtlı");
        for (const kind of ["snow","storm","fog","wind"]) {
          picker.querySelector(`[data-ufuk-preset="${kind}"]`).click();
          check(scene.dataset.weather === kind && header.dataset.glass, "118 " + kind + " sahnesi");
          check(getComputedStyle(document.getElementById("btn-profile-menu")).boxShadow.includes("inset"), "v498 profil halkası " + kind);
        }
        // v497 — Mevsim havadan ayrı seçilir; Otomatik tarihe göre değişir.
        const today = getIstanbulTodayIso;
        for (const season of ["spring", "summer", "autumn", "winter"]) {
          picker.querySelector(`[data-ufuk-season="${season}"]`).click();
          check(localStorage.getItem("va_ufuk_season") === season && scene.dataset.season === season, "v497 mevsim " + season);
        }
        picker.querySelector('[data-ufuk-season="auto"]').click();
        for (const [date, season, label] of [["2026-02-28", "winter", "Kış"], ["2026-03-01", "spring", "İlkbahar"], ["2026-06-01", "summer", "Yaz"], ["2026-09-01", "autumn", "Sonbahar"], ["2026-12-01", "winter", "Kış"]]) {
          getIstanbulTodayIso = () => date;
          VitalArcUfuk.setSeason("auto");
          check(scene.dataset.season === season && document.getElementById("ufuk-season-note").textContent.endsWith(label), "v497 otomatik mevsim " + date);
        }
        // v499 — Kışın karı ve buzu gerçek sıcaklığa bağlı (son tarih 1 Aralık).
        const liveWeather = GarminThemeEngine.getLiveWeather;
        const chillOf = (preset, season, temp) => {
          GarminThemeEngine.getLiveWeather = () => ({ weather_code: 0, temp_c: temp });
          VitalArcUfuk.setPreset(preset);
          VitalArcUfuk.setSeason(season);
          return scene.dataset.chill;
        };
        for (const [preset, season, temp, want] of [["auto", "auto", 11, "bare"], ["auto", "auto", 4, "bare"], ["auto", "auto", 3, "frost"], ["auto", "auto", -5, "frost"], ["auto", "auto", null, "bare"], ["snow", "auto", 1, "winter"], ["auto", "winter", 11, "winter"], ["auto", "autumn", -5, ""]])
          check(chillOf(preset, season, temp) === want, `v499 kış ${preset} ${season} ${temp}`);
        GarminThemeEngine.getLiveWeather = liveWeather;
        getIstanbulTodayIso = today;
        VitalArcUfuk.setPreset("auto");
        VitalArcUfuk.setSeason("auto");
        // v500 — Özel gün: manzaraya dokunuş, tarihin yanında adı; ayarla kapanır, Cadılar Bayramı yalnız 31 Ekim.
        const holiday = GarminThemeEngine.resolveHolidayTheme, days = document.getElementById("ufuk-days"), label = document.getElementById("ufuk-context-label");
        const dayOf = day => { GarminThemeEngine.resolveHolidayTheme = () => day; VitalArcUfuk.update(); VitalArcFresh.syncContext(); return scene.dataset.day; };
        check(dayOf({ id: "cumhuriyet", dayIndex: 2 }) === "cumhuriyet" && label.textContent.includes("Cumhuriyet Bayramı"), "v500 özel gün");
        check(dayOf({ id: "ramazan", dayIndex: 2 }) === "ramazan" && label.textContent.includes("2. gün"), "v500 bayram günü");
        check(dayOf({ id: "halloween", dayIndex: 1 }) === "", "v505 30 Ekim normal gün");
        check(dayOf({ id: "halloween", dayIndex: 2 }) === "halloween" && label.textContent.includes("Cadılar Bayramı"), "v505 31 Ekim Cadılar Bayramı");
        check(dayOf({ id: "kasim10", dayIndex: 1 }) === "kasim10" && scene.classList.contains("still"), "v500 10 Kasım hareketsiz");
        days.click();
        check(scene.dataset.day === "" && !label.textContent.includes("anıyoruz"), "v500 özel günler kapalı");
        days.click();
        dayOf(null);
        document.getElementById("ufuk-day-preview").click();
        check(scene.dataset.day && label.textContent.includes("Önizleme") && document.getElementById("tab-dashboard").classList.contains("active"), "v500 önizleme");
        GarminThemeEngine.resolveHolidayTheme = holiday;
        openMeSettings("look-more");
        picker.querySelector('[data-ufuk-preset="dark_lake"]').click();
        check(!header.dataset.glass, "118 göl görsel manzara");
        check(scene.dataset.land === "lake" && header.dataset.phase === "night", "118 koyu göl sahnesi");
        picker.querySelector('[data-ufuk-preset="auto"]').click();
        check(localStorage.getItem("va_ufuk_scene_preset") === "auto", "118 otomatik sıfırlandı");
        for (const mode of ["weather_sunny", "classic"]) {
          document.documentElement.dataset.theme = mode;
          check(getComputedStyle(picker.querySelector(".is-active")).boxShadow !== "none", "v534 seçili manzara çerçevesi " + mode);
          check(document.documentElement.scrollWidth <= innerWidth, "118 taşma " + mode);
        }
        // 109 · Sade başlangıç & 112 · Akıllı bildirimler
        window.openProfileTab("dashboard");
        VitalArcFresh.week(sampleRows);
        VitalArcUfuk.setSimpleHome(true);
        check(document.documentElement.getAttribute("data-ufuk-simple") === "1", "109 data-ufuk-simple açık");
        for (const mode of ["weather_sunny", "classic"]) {
          document.documentElement.dataset.theme = mode;
          const simpleCard = document.querySelector('[data-ufuk-prop="109"]');
          check(simpleCard && simpleCard.offsetWidth > 0, "109 kartı görünür " + mode);
          check(simpleCard.textContent.includes("Bugün tek hedef") && simpleCard.textContent.includes("Önceliklerin") && simpleCard.textContent.includes("Uyku"), "109 içerik " + mode);
          check(getComputedStyle(document.getElementById("immunity-radar-card")).display === "none", "109 ikincil kart gizli " + mode);
          check(document.documentElement.scrollWidth <= innerWidth, "109 taşma " + mode);
        }
        document.querySelector('[data-ufuk-simple-off]').click();
        check(!document.documentElement.hasAttribute("data-ufuk-simple"), "109 kapatıldı");
        openMeSettings("quiet");
        const smartCard = document.getElementById("ufuk-smart-notif");
        check(smartCard && smartCard.offsetWidth > 0, "112 kartı görünür");
        document.getElementById("ufuk-sn-important").click();
        check(VitalArcUfuk.getSmartNotif().importantOnly === true, "112 önemli uyarılar kaydedildi");
        document.getElementById("ufuk-sn-quiet").click();
        check(document.getElementById("ufuk-sn-quiet-badge").textContent === "Kapalı" && document.getElementById("ufuk-sn-times").hidden, "112 sessiz saatler kapandı");
        for (const mode of ["weather_sunny", "classic"]) {
          document.documentElement.dataset.theme = mode;
          check(document.documentElement.scrollWidth <= innerWidth, "112 taşma " + mode);
        }

        // v426 · Ufuk Ölçümlerim 4/6 özelleştirici + 2×3 mini grafikler
        window.openProfileTab("dashboard");
        const savedLayout = state.settings.home_layout ?? null;
        const savedFrom = sb.from;
        sb.from = (tbl) => tbl === "athlete_settings"
          ? { update: () => ({ eq: async () => ({ error: null }) }) }
          : savedFrom.call(sb, tbl);
        try {
          document.getElementById("ufuk-edit").click();
          check(document.querySelector("#hle-overlay.open .ufuk-vm-seg"), "v426 özelleştirici açıldı");
          document.querySelector('.ufuk-vm-seg [data-hl-key="6"]').click();
          check(document.querySelectorAll(".ufuk-vm-mini-item").length === 6, "v426 6 önizleme kutucuğu");
          check(document.querySelectorAll("#ufuk-vm-list .ufuk-vm-row").length === 6, "v426 6 seçili satır");
          const firstKey = document.querySelector("#ufuk-vm-list .ufuk-vm-row").dataset.vmKey;
          document.querySelector('#ufuk-vm-list [data-hl-act="vital-down"]').click();
          check(document.querySelectorAll("#ufuk-vm-list .ufuk-vm-row")[1].dataset.vmKey === firstKey, "v426 aşağı sıralama");
          document.querySelector('#ufuk-vm-list [data-hl-act="vital"][aria-pressed="true"]').click();
          check(document.querySelectorAll("#ufuk-vm-list .ufuk-vm-row").length === 5, "v426 çıkarma");
          document.querySelector('.ufuk-vm-avail [data-hl-act="vital"][aria-pressed="false"]').click();
          check(document.querySelectorAll("#ufuk-vm-list .ufuk-vm-row").length === 6, "v426 geri ekleme");
          check(document.querySelector('[data-hle-act="done"]').textContent.includes("Kaydet ve Bugün'e dön"), "v426 kaydet etiketi");
          for (const mode of ["weather_sunny", "classic"]) {
            document.documentElement.dataset.theme = mode;
            const listEl = document.querySelector("#hle-overlay .hle-list");
            check(listEl.scrollWidth <= listEl.clientWidth + 1, "v426 özelleştirici taşma " + mode);
          }
          document.querySelector('[data-hle-act="done"]').click();
          await new Promise((r) => setTimeout(r, 40));
          const strip = document.getElementById("home-vitals-strip");
          check(strip.getAttribute("data-count") === "6" && strip.querySelectorAll(".vital-tile").length === 6, "v426 ana ekranda 6 kart");
          check(document.getElementById("ufuk-measures-count").textContent === "6/6", "v426 6/6 rozeti");
          const lines = [...strip.querySelectorAll(".fresh-line")];
          check(lines.length >= 1 && lines.every((l) => getComputedStyle(l).display !== "none"), "v426 6 kartta mini grafik görünür");
          const inks = [...strip.querySelectorAll(".vital-tile")].map((t) => getComputedStyle(t.querySelector(".vital-tile-lbl svg")).color);
          check(new Set(inks).size === 6 && lines.every((l) => getComputedStyle(l).color === getComputedStyle(l.closest(".vital-tile").querySelector(".vital-tile-lbl svg")).color), "v490 her ölçümün kendi rengi");
          const shape = (key, now) => { const d = document.createElement("div"); d.innerHTML = VitalArcFresh.shape(key, [{ log_date: getIstanbulTodayIso(), steps: 0 }], now); return d; };
          check(shape("today_live", { stepPct: 0 }).querySelectorAll('circle[opacity="0.2"]').length === 10 && !shape("bb", { bb: null }).innerHTML && !shape("ecg", { ecg: null }).innerHTML, "v490 sıfır ve eksik veri");
          check(!VitalArcFresh.value({ key:"ecg", val:"Düzensiz ritim" }).includes("<small>") && VitalArcFresh.value({ key:"sleep", val:"7s 20dk" }).includes("<small>dk"), "v490 EKG adı bölünmez");
          const beats = shape("ecg", { ecg: ["danger", "muted", "optimal"], ecgSlots: 5 }).querySelectorAll("path");
          check(beats.length === 5 && beats[4].getAttribute("d").includes("L10 3") && beats[4].parentNode.getAttribute("style").includes("--f-lvl-4") && beats[3].hasAttribute("stroke-dasharray") && beats[0].hasAttribute("stroke-dasharray"), "v512 EKG atımları kayıtları gösterir");
          const svgIcons = ["sleep", "hrv", "hr", "bb", "stress", "today_live", "resp_spo2", "bp", "ecg"].map((k) => VitalArcFresh.icon(k));
          check(VitalArcFresh.icon("meds") !== VitalArcFresh.icon("tanimsiz") && !svgIcons.includes(VitalArcFresh.icon("meds")), "v513 ilaç simgesi hap");
          const pathOf = (html) => html.match(/ d="([^"]+)"/)?.[1];
          check(["sleep", "hrv", "hr", "bb", "stress", "today_live", "resp_spo2", "bp", "ecg"].every((k) => pathOf(renderDashIcon(k)) === pathOf(VitalArcFresh.icon(k))), "v514 Tümü listesi aynı simgeler");
          check([["bp", "bp"], ["ecg", "ecg"], ["med", "meds"]].every(([qa, k]) => pathOf(document.querySelector(`[data-qa="${qa}"]`).innerHTML) === pathOf(VitalArcFresh.icon(k))), "v514 Ekle penceresi aynı simgeler");
          check([...document.querySelectorAll('.nav-btn[data-tab="workouts"], .mobile-nav [data-tab="workouts"]')].every((b) => pathOf(b.innerHTML) === pathOf(document.querySelector('[data-qa="workout"]').innerHTML)), "v515 Antrenman sekmesi halter");
          check(new Set(svgIcons).size === 9 && !VitalArcFresh.icon("bp").includes("M12 21"), "v512 her ölçümün kendi simgesi");
          check(!strip.querySelector('[data-tone="good"] .vital-tone-dot'), "v490 iyi durumda nokta yok");
          const rootFont = document.documentElement.style.fontSize;
          document.documentElement.style.fontSize = "16px";
          strip.style.width = "352px";
          check(strip.offsetHeight <= 240, "v511 6'lı görünüm 4'lü kadar yer kaplar " + strip.offsetHeight);
          strip.style.width = "";
          document.documentElement.style.fontSize = rootFont;
          check([...strip.querySelectorAll(".vital-shape")].every((s) => s.getBoundingClientRect().right <= s.closest(".vital-tile").getBoundingClientRect().right), "v511 şekil kartta kalır");
          check([...document.querySelectorAll("#home-today-steps:not(.plan-open) .plan-tools button")].every((b) => parseFloat(getComputedStyle(b, "::after").height) >= 44), "v511 Planım dokunma alanı 44px");
          for (const mode of ["weather_sunny", "classic"]) {
            document.documentElement.dataset.theme = mode;
            check(document.documentElement.scrollWidth <= innerWidth, "v426 2×3 taşma " + mode);
          }
          document.getElementById("ufuk-edit").click();
          document.querySelector('.ufuk-vm-seg [data-hl-key="4"]').click();
          document.querySelector('[data-hle-act="done"]').click();
          await new Promise((r) => setTimeout(r, 40));
          check(strip.getAttribute("data-count") === "4" && document.getElementById("ufuk-measures-count").textContent === "4/6", "v426 4 değere dönüş");
          VitalArcHomeLayout.closeEdit();
        } finally {
          VitalArcHomeLayout.closeEdit();
          sb.from = savedFrom;
          state.settings.home_layout = savedLayout;
        }

        // v427 · Ufuk Bugünün planı: bekleyenler önde + katlanır tamamlananlar + 3/3 kartı
        window.openProfileTab("dashboard");
        const stepCard = document.getElementById("home-today-steps");
        const origRenderDash = () => VitalArcTodaySteps.render();
        const savedSlots = GarminMeds.todaySlots;
        const savedData = window.getTodayStepsData;
        window.getTodayStepsData = () => ({ ...savedData(), readiness: 82, radar: null, steps: 0, activityMinToday: 0, activityToday: false });
        localStorage.removeItem(`va_plan:${state.auth.userId || "anon"}`);
        GarminMeds.todaySlots = () => [{ med: { id: "x", name: "Örnek", dose: "1 tablet" }, slot: "08:00", taken: true }];
        try {
          stepCard.classList.remove("plan-open");
          origRenderDash();
          const listBtn = stepCard.querySelector('[data-plan="list"]');
          listBtn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
          check(stepCard.classList.contains("plan-open"), "v427 plan açıldı");
          check(document.activeElement !== stepCard.querySelector('[data-plan="list"]'), "v427 fare tıklamasında odak kutusu yok");
          check(stepCard.querySelector(".ufuk-ts-title")?.textContent === "Bugünün planı", "v427 Ufuk başlığı");
          {
            const toggle = stepCard.querySelector(".ufuk-ts-done-toggle");
            const drawer = stepCard.querySelector(".ufuk-ts-done-list");
            check(toggle && toggle.textContent.includes("tamamlandı"), "v427 tamamlanan şerit var");
            check(drawer && drawer.hidden, "v427 çekmece başlangıçta kapalı");
            check(!stepCard.querySelectorAll(":scope > .ts-step.is-done").length, "v427 tamamlanan ana listede yok");
            toggle.click();
            check(!stepCard.querySelector(".ufuk-ts-done-list").hidden, "v427 çekmece açıldı");
            check(stepCard.querySelector(".ufuk-ts-done-list .ts-step.is-done"), "v427 tamamlanan çekmece içinde");
            for (const mode of ["weather_sunny", "classic"]) {
              document.documentElement.dataset.theme = mode;
              check(document.documentElement.scrollWidth <= innerWidth, "v427 plan taşma " + mode);
            }
          }
          stepCard.classList.remove("plan-open");
        } finally {
          GarminMeds.todaySlots = savedSlots;
          window.getTodayStepsData = savedData;
          stepCard.classList.remove("plan-open");
          origRenderDash();
        }
        // v528 · İki bölümlü plan: takip kuralları, sıradaki adım ve kapalı kart yüksekliği
        await (async () => {
          const day = getIstanbulTodayIso();
          const saved = {
            now: Date.now, meds: GarminMeds.todaySlots, logs: VitalArcCardio.getBpLogs, care: VitalArcReminders.care,
            recs: GarminBodyScale.getRecords, set: GarminBodyScale.reminderSettings, data: window.getTodayStepsData, vit: window.getHealthHubVitals, err: state.bpLoadError,
          };
          const at = (d, t) => new Date(`${d}T${t}:00+03:00`).toISOString();
          const ago = (n) => shiftIsoDate(day, -n);
          let logs = [], recs = [], slots = [], care = {}, set = { weigh_in_reminder_enabled: false }, extra = {};
          const clock = (t) => { const ms = Date.parse(at(day, t)); Date.now = () => ms; };
          const rows = (sel = ".ts-step") => [...stepCard.querySelectorAll(sel)].map((el) => el.textContent.replace(/\s+/g, " "));
          const lockKey = `va_plan:${state.auth.userId || "anon"}`;
          const show = (t, open = true, keep = false) => { clock(t); if (!keep) localStorage.removeItem(lockKey); stepCard.classList.toggle("plan-open", open); VitalArcTodaySteps.render(); return rows().join(" | "); };
          const bp = (n, t) => ({ measured_at: at(ago(n), t), systolic: 118, diastolic: 76 });
          const med = (name, slot, taken = false) => ({ med: { id: name, name, dose: "1 tablet" }, slot, taken });
          try {
            state.bpLoadError = false;
            GarminMeds.todaySlots = () => slots;
            VitalArcCardio.getBpLogs = () => logs;
            VitalArcReminders.care = () => care;
            GarminBodyScale.getRecords = () => recs;
            GarminBodyScale.reminderSettings = () => set;
            window.getTodayStepsData = () => ({ ...saved.data(), today: day, readiness: 82, radar: null, steps: 0, activityMinToday: 0, activityToday: false, bestWalk: null, ...extra });
            window.getHealthHubVitals = () => ({ sleepScore: 85 });

            const alone = show("10:00");
            check(rows().length === 1 && !/su iç|ansiyon|Tartıl/.test(alone), "v528 takip yoksa yalnız öneri: " + alone);
            logs = [bp(40, "09:00")];
            check(!/ansiyon/.test(show("10:00")), "v528 tek eski ölçüm adım çıkarmaz");
            logs = [bp(3, "09:00"), bp(8, "09:00")];
            check(!/ansiyon/.test(show("10:00")), "v528 3 gün önce ölçen beklemede");
            logs = [bp(4, "09:00"), bp(8, "09:00")];
            check(/Son ölçüm 4 gün önce/.test(show("10:00")), "v528 düzenli ölçüm 4 günde bir");
            care = { bp: { on: true, days: "daily", m: "08:00", e: "21:00" } };
            check(/Sabah tansiyonunu ölç/.test(show("08:00")) && /Akşam tansiyonunu ölç.*21:00/.test(show("13:00")), "v528 hatırlatma dilimleri");
            care = { plan: { start: ago(2), m: "07:30", e: "21:00" }, bp: { on: false } };
            logs = [bp(0, "07:40")];
            check(/Sabah tansiyonunu ölç.*Doktor planı 3\/7 · 1\/2 ölçüm/.test(show("08:00")), "v528 doktor planı ikinci ölçümü bekler");
            logs = [bp(0, "21:02"), bp(0, "21:00"), bp(0, "07:41"), bp(0, "07:40")];
            check(/Tansiyon bugün ölçüldü/.test(show("22:00")), "v528 doktor planı günü tamam");
            care = { plan: { start: ago(7), m: "07:30", e: "21:00" } }; logs = [];
            check(!/ansiyon/.test(show("08:00")), "v528 biten plan adım çıkarmaz");

            slots = [med("Örnek A", "08:00"), med("Örnek B", "21:00")];
            check(/08:00 dozu işaretlenmedi · 1 doz sonra/.test(show("12:00")) && !/Örnek A al/.test(show("12:00")), "v528 geçen doz nötr");
            check(stepCard.querySelectorAll(".ts-dose.is-later").length === 1, "v528 sonraki doz ayrı");
            check(/Örnek A al/.test(show("08:05")), "v528 saati gelen doz");

            set = { weigh_in_reminder_enabled: true, weigh_in_interval_days: 3, weigh_in_reminder_time: "08:00" };
            recs = [{ weight_kg: 70.4, measured_at: at(ago(3), "08:00") }];
            check(/Tartıl.*70,4 kg · 3 gün önce/.test(show("09:00")), "v528 tartı günü");
            recs = [{ weight_kg: 70.4, measured_at: at(ago(2), "08:00") }];
            check(!/Tartıl/.test(show("09:00")), "v528 tartı günü değil");
            care = { scale: { scale: "days", days: [new Date(day).getUTCDay()], start: ago(9) } };
            check(/Tartıl/.test(show("09:00")), "v528 haftanın günü takvimi");
            recs = [{ weight_kg: 70, measured_at: at(day, "08:00") }, ...recs];
            check(/Bugün tartıldın.*70,0 kg · öncekine göre −0,4 kg/.test(show("09:00")), "v528 tartı kendiliğinden tamam");
            set = { weigh_in_reminder_enabled: false }; care = {};
            recs = [7, 14, 21].map((n) => ({ weight_kg: 70, measured_at: at(ago(n), "08:00") }));
            check(/Tartıl/.test(show("09:00")), "v528 düzenli tartılan haftada bir");
            recs = recs.slice(0, 2);
            check(!/Tartıl/.test(show("09:00")), "v528 ara sıra tartılana adım yok");

            show("12:00");
            check([...stepCard.querySelectorAll(".plan-sec")].map((e) => e.textContent).join() === "Bugünün hedefi,Takiplerin", "v528 iki bölüm");
            const visible = () => [...stepCard.querySelectorAll(".ts-step,.plan-sec")].filter((e) => e.offsetHeight);
            show("12:00", false);
            check(visible().length === 1 && /Örnek/.test(visible()[0].textContent), "v528 kapalı kartta saati gelen doz");
            const closed = stepCard.offsetHeight;
            const oneLine = stepCard.querySelector(".is-focus .plan-dose");
            check(oneLine.offsetHeight <= 24, "v528 kapalı kartta alt yazı tek satır");
            slots = [med("Örnek A", "08:00"), med("Örnek C", "12:00"), med("Örnek D", "12:00"), med("Örnek B", "21:00")];
            show("12:00", false);
            check(stepCard.offsetHeight <= closed, `v528 çok dozda kapalı kart büyümez ${stepCard.offsetHeight}/${closed}`);
            slots = [med("Örnek B", "21:00")];
            show("12:00", false);
            check(visible().length === 1 && !/Örnek/.test(visible()[0].textContent), "v528 kapalı kartta öneri ileri dozdan önce");
            check(closed <= stepCard.offsetHeight, `v528 ilaç adımı kapalı kartı büyütmez ${closed}/${stepCard.offsetHeight}`);
            check(stepCard.querySelector(".is-focus .ts-body > span").offsetHeight && stepCard.querySelectorAll(".is-focus button:not(.ts-add)").length === 2, "v552 sıradaki adım açıklamasıyla tek satır, ayrı düğme yok");
            slots = [med("Örnek B", "21:00", true)];
            const walk = { bestWalk: { hour: "18:00", temp: 12, aqi: 40, day }, profile: { freq: "4-5", activities: ["run"], activeDays14: 8, activeDays28: 16 }, wk: null };
            extra = walk;
            check(/30 dk koşu.*Vaktin yoksa 15 dk yürüyüş yeter · en uygun saat 18:00/.test(show("10:00")) && rows().length === 2, "v531 tek hedef, küçük seçenek ve saat " + show("10:00"));
            extra = { ...walk, wk: { bestRot: { id: "core_legs", title: "Core & Bacak" } } };
            check(/Core & Bacak · 30 dk.*Bu bölge en az iki gündür dinleniyor, hazırlık puanın 82\/100/.test(show("10:00")) && !/%/.test(show("10:00")), "v563 kuvvet bölgesi planda " + show("10:00"));
            extra = { ...extra, readiness: 65 };
            check(!/Core/.test(show("10:00")), "v563 kolay günde kuvvet bölgesi önerilmez");
            extra = { ...walk, activityMinToday: 60, activityToday: true };
            check(!/Yürüyüş/.test(show("17:30")), "v529 antrenman tamamsa yeni yürüyüş eklenmez");
            extra = walk;
            check(/en uygun saat/.test(show("17:59")) && !/en uygun/.test(show("18:01")), "v530 geçmiş saat önerilmez");
            // v531 · Sabah sabitlenen hedef: gün içinde büyümez, yalnız hafifler; uyku tiksiz satırdır
            const locked = () => JSON.parse(localStorage.getItem(lockKey) || "null");
            extra = { ...walk, briefed: false };
            show("07:00");
            check(!locked(), "v531 gece verisi kesinleşmeden sabitlenmez");
            extra = { ...walk, briefed: true, readiness: 65 };
            check(/20 dk hafif antrenman/.test(show("07:00")) && locked().goal === 20, "v531 sabah raporuyla sabitlenir");
            extra = { ...walk, briefed: true, readiness: 90 };
            check(/20 dk hafif antrenman/.test(show("12:00", true, true)), "v531 gün içinde büyümez");
            extra = { ...walk, briefed: true, readiness: 40 };
            check(/Dinlen/.test(show("13:00", true, true)) && locked().goal === 0, "v531 hafifleyebilir");
            extra = { ...walk, profile: { ...walk.profile, typicalMin: 42 } };
            check(/40 dk koşu.*Vaktin yoksa 20 dk yürüyüş yeter/.test(show("10:00")), "v531 süre alışkanlığa göre");
            const doneText = (weekMin) => { extra = { ...walk, activityMinToday: 15, activityToday: true, weekMinBefore: 45, weekMin, weekDays: 3 }; show("15:00", false); return stepCard.querySelector(".ufuk-ts-celebrate-body")?.textContent; };
            check(doneText(0) === "Planın tamam3. gün" && doneText(150) === "Planın tamamHaftalık hedefin tamam · 3. gün", "v588 nabız yükselmediyse %0 yazılmaz " + doneText(0));
            check(doneText(48) === "Planın tamamHaftalık hedef %32 · 3. gün", "v531 küçük seçenek tamam sayılır, v588 yüzde aktif dakikadan " + stepCard.textContent.replace(/\s+/g, " "));
            check(stepCard.offsetHeight <= closed, "v531 tamam kartı büyümez");
            stepCard.querySelector('[data-plan="done"]').click();
            check([...stepCard.querySelectorAll(".is-all .ts-step.is-done strong")].filter((e) => e.offsetHeight).length === 2, "v532 tamamlanan planda Gör adımları listeler");
            stepCard.querySelector('[data-plan="done"]').click();
            // v533 · Sabah raporundaki YZ hedefi yalnız kuralların sınırı içinde kullanılır
            const ai = (kind, minutes, more = {}) => { extra = { ...walk, briefed: true, aiPlan: { kind, minutes, why: "Kişisel neden <b>x</b>" }, ...more }; return show("08:00"); };
            check(/25 dk yüzme.*Kişisel neden <b>x<\/b>/.test(ai("swim", 25)) && !stepCard.querySelector(".ts-body b"), "v533 YZ türü, süresi ve kaçışlı nedeni");
            check(/30 dk koşu/.test(ai("run", 60)), "v533 YZ süreyi uzatamaz");
            check(/20 dk hafif antrenman/.test(ai("run", 20, { readiness: 60 })) && !/Kişisel/.test(rows().join()), "v533 kolay günde ağır tür kullanılmaz");
            check(/15 dk kolay yürüyüş/.test(ai("walk", 15, { readiness: 60 })), "v533 kolay günde hafif tür");
            check(/tempolu yürüyüş/.test(ai("run", 20, { profile: { freq: "0-1" } })), "v533 yeni başlayan yürüyüşte kalır");
            check(/Dinlen/.test(ai("run", 30, { readiness: 40 })) && !/koşu/.test(rows().join()), "v533 YZ dinlenme gününü değiştiremez");
            check(/Dinlen/.test(ai("run", 30, { radar: { score: 60, level: "Dikkat" } })), "v533 radar YZ hedefinden önce");
            check(/Dinlen/.test(ai("rest", 0)) && locked().goal === 0, "v533 YZ dinlenme önerebilir");
            check(/30 dk koşu/.test(ai("toString", 25)) && /30 dk koşu/.test(ai("swim", null)), "v533 geçersiz öneride kurallı hedef");
            extra = { ...walk, briefed: true }; show("08:00");
            extra.aiPlan = { kind: "yoga", minutes: 15, why: "Geç geldi" };
            check(/30 dk koşu/.test(show("11:00", true, true)), "v533 sabitlenen hedef geç gelen YZ ile değişmez");
            const sleep = { targetH: 7.5, lastH: 7, debtH: 3, bedtime: "22:45", fmt: (h) => sleepDurShort(h * 3600) };
            extra = { ...walk, sleep };
            const note = () => stepCard.querySelector(".plan-sleep");
            show("09:00");
            check(note()?.textContent === "Dün gece 7 sa uyudun · hedefine 30 dk kaldı" && rows().length === 2, "v531 sabah uyku satırı");
            show("14:00");
            check(!note(), "v531 gündüz uyku satırı yok");
            show("20:00");
            check(note()?.textContent === "Bu gece en geç yatış 22:45 · uyku borcun 3 sa", "v531 akşam uyku satırı");
            check(!note().closest(".ts-step") && !note().querySelector("button"), "v531 uyku tiklenmez");
            show("20:00", false);
            check(!note().offsetHeight, "v531 kapalı kartta uyku satırı yer kaplamaz");
            // v576 · Gece (22:00–06:00) antrenman önerilmez; günün hedefi ve sayım aynı kalır
            const RealDate = Date, weather = state.biometrics[0].evening_weather, bioDay = state.biometrics[0].log_date;
            // Antrenman › Özet saati new Date() ile okur
            const sport = (t) => {
              show(t);
              const ms = Date.now();
              window.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [ms])); } static now() { return ms; } };
              try { switchWorkoutSubTab("overview"); } finally { window.Date = RealDate; }
              return document.getElementById("fs-workouts").textContent.replace(/\s+/g, " ");
            };
            const count = () => stepCard.querySelector('[data-plan="list"]').textContent;
            const label = () => { const c = getComputedStyle(stepCard.querySelector(".is-focus .ts-body"), "::before"); return c.display !== "none" && c.content.includes("Sırada"); };
            try {
              Object.assign(state.biometrics[0], { log_date: day, evening_weather: { hourly_slots: [{ hour: "23:00", temp_c: 12 }] } });
              slots = [med("Örnek B", "08:00", true)];
              extra = walk;
              check(/Akşam 15 dk yürüyüş/.test(show("21:59", false)) && label() && count() === "Planım · 1/2", "v576 22:00 öncesi " + show("21:59", false));
              check(/30 dk koşu/.test(show("06:00")) && /Saat 23:00/.test(sport("21:59")), "v576 gece dışında hedef ve hava satırı");
              for (const t of ["22:00", "23:59", "00:00", "05:59"]) {
                show(t, false);
                const goal = VitalArcTodaySteps.goal();
                check(/^\s*Dinlen\s*Yeni hedefin sabah hazır olur ›/.test(rows(".is-focus")[0]) && !/koşu|yürüyüş/i.test(rows().join()) && !label(), `v576 ${t} ${rows().join(" | ")}`);
                check(goal.goal === 30 && !goal.done && !goal.easy && count() === "Planım · 1/2", `v576 ${t} hedef ve sayım ${goal.goal} ${count()}`);
                check(stepCard.offsetHeight <= closed, `v576 ${t} gece kartı büyümez ${stepCard.offsetHeight}/${closed}`);
              }
              check(/Bugün\s*Dinlen\s*Yeni hedefin sabah hazır olur/.test(sport("22:00")) && !/Saat 23:00/.test(sport("22:00")), "v576 Antrenman aynı satırı yazar, giyim önermez " + sport("22:00").slice(0, 200));
              slots = [med("Örnek B", "23:30")];
              show("22:00", false);
              check(/Örnek B/.test(rows(".is-focus")[0]), "v576 gece bekleyen doz önce " + rows(".is-focus")[0]);
              slots = [];
              extra = { ...walk, activityMinToday: 5, activityToday: true };
              show("22:00", false);
              check(/^\s*5 dk hareket ettin\s*Kısmen tamamlandı/.test(rows(".is-focus.is-partial")[0]) && !/koşu/.test(rows().join()) && !label() && count() === "Planım · 0,5/1", "v576 kısmen " + rows().join() + count());
              check(stepCard.offsetHeight <= closed, `v576 kısmen kartı büyümez ${stepCard.offsetHeight}/${closed}`);
              check(!/Saat 23:00/.test(sport("22:00")), "v576 kısmen tamamda da giyim önermez");
              slots = [med("Örnek B", "23:30")];
              show("22:00", false);
              check(/Örnek B/.test(rows(".is-focus")[0]), "v576 kısmen tamamda da bekleyen doz önce " + rows(".is-focus")[0]);
              slots = [];
              extra = { ...walk, activityMinToday: 15, activityToday: true };
              show("22:00", false);
              check(/Planın tamam/.test(stepCard.textContent), "v576 tamamlanan plan gece de tamam");
              extra = { ...walk, readiness: 40 };
              check(/Dinlen\s*Hazırlık puanını incele/.test(show("22:00", false)) && count() === "Planım", "v576 dinlenme günü değişmez " + show("22:00", false));
              extra = { ...walk, briefed: true };
              check(/30 dk koşu/.test(show("05:00")), "v576 erken kalkıp sabah raporu gelen hedefini görür");
            } finally {
              Object.assign(state.biometrics[0], { log_date: bioDay, evening_weather: weather });
              slots = [med("Örnek B", "21:00", true)];
            }
            const goalsWas = window.getUserGoals;
            const goalSteps = (n) => { window.getUserGoals = () => ({ ...goalsWas(), stepsBase: n }); };
            try {
              const none = () => { const t = show("10:00"); return /Dinlen/.test(t) && !/Yürüyüş|yürüyüş|koşu|Saatsiz/.test(t); };
              goalSteps(10000);
              extra = { ...walk, steps: 14900 };
              check(!none(), "v530 1,5 katın altında öneri sürer");
              extra = { ...walk, steps: 15000 };
              check(none() && /15\.000 adım/.test(show("10:00")), "v530 aşırı adımda antrenman ve yürüyüş yok");
              goalSteps(4000);
              extra = { ...walk, steps: 7000 };
              check(!none(), "v530 küçük hedefte 10.000 altı aşırı sayılmaz");
              extra = { ...walk, radar: { score: 49, level: "Hafif sinyal" } };
              check(!none(), "v530 hafif radar sinyali öneriyi kesmez");
              extra = { ...walk, radar: { score: 50, level: "Dikkat" } };
              check(none() && /Bağışıklık radarı: Dikkat/.test(show("10:00")), "v530 radar kötüyse antrenman ve yürüyüş yok");
              check(!/yürüyüş/i.test(show("19:00")), "v530 radar kötüyse akşam yürüyüşü yok");
              extra = { ...extra, alert: true };
              check(none() && /Kritik sağlık uyarısı var/.test(show("10:00")) && !/yürüyüş/i.test(show("19:00")), "v571 kritik uyarı günü dinlenme, neden olarak radardan önce");
              extra = { ...walk, radar: { score: 50, level: "Dikkat" } };
              switchWorkoutSubTab("overview");
              check(/Bugün\s*Dinlen\s*Bağışıklık radarı: Dikkat/.test(document.getElementById("fs-workouts").textContent) && !/yağış|mont/.test(document.getElementById("fs-workouts").textContent), "v564 Antrenman aynı hedefi yazar, dinlenme gününde giyim önermez");
              slots = [med("Örnek B", "21:00", true)];
              show("10:00", false);
              const total = (stepCard.querySelector('[data-plan="list"]').textContent.match(/\d+\/(\d+)/) || [])[1];
              check(Number(total) === rows().length - 1, "v530 dinlenme sayıma girmez " + total + "/" + rows().length);
              check(stepCard.offsetHeight <= closed, "v530 dinlenme kartı büyümez " + stepCard.offsetHeight + "/" + closed);
            } finally { window.getUserGoals = goalsWas; }
            extra = { activityMinToday: 60, activityToday: true };
            show("22:30", false);
            check(stepCard.querySelector(".ufuk-ts-celebrate") && !stepCard.querySelector(".ufuk-ts-prog"), "v528 tamamlanan kart sade");
            check(stepCard.offsetHeight <= closed, `v528 tamamlanan kart kapalı karttan yüksek değil ${stepCard.offsetHeight}/${closed}`);
          } finally {
            Date.now = saved.now;
            GarminMeds.todaySlots = saved.meds; VitalArcCardio.getBpLogs = saved.logs; VitalArcReminders.care = saved.care;
            GarminBodyScale.getRecords = saved.recs; GarminBodyScale.reminderSettings = saved.set;
            window.getTodayStepsData = saved.data; window.getHealthHubVitals = saved.vit; state.bpLoadError = saved.err;
            stepCard.classList.remove("plan-open");
            VitalArcTodaySteps.render();
          }
        })();
        // v528 · Takip takvimi eşitlemesi: yeni olan geçerli, başka cihazın tercihleri korunur, gelen plan alarm kurmaz
        await (async () => {
          const uid = state.auth.userId;
          const keys = [`vitalarc_care_${uid}`, `vitalarc_bp_plan_${uid}`, `vitalarc_reminders_${uid}`, `va_fresh_reminders_${uid}`];
          const kept = keys.map((k) => localStorage.getItem(k));
          const from = sb.from, prefs = state.settings.notif_prefs, getAuth = VitalArcCardio.getAuth;
          let row = { notif_prefs: { workout: false } };
          sb.from = () => ({
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: structuredClone(row), error: null }) }) }),
            update: (v) => ({ eq: async () => { row = { ...row, ...structuredClone(v) }; return { error: null }; } }),
          });
          const deps = { sb, getAuth: () => state.auth, getSettings: () => state.settings, getBiometrics: () => state.biometrics, todayIso: getIstanbulTodayIso, toast: () => {} };
          const settle = () => new Promise((r) => setTimeout(r, 30));
          VitalArcCardio.getAuth = () => state.auth;
          try {
            keys.forEach((k) => localStorage.removeItem(k));
            localStorage.setItem(keys[1], JSON.stringify({ start: getIstanbulTodayIso(), m: "07:30", e: "21:00", created: "x" }));
            state.settings.notif_prefs = {};
            VitalArcReminders.init(deps);
            await settle();
            check(row.notif_prefs.care?.plan?.v?.m === "07:30" && row.notif_prefs.workout === false, "v528 yerel plan hesaba yazıldı, tercih korundu");
            // İkinci cihaz: yerel kayıt yok, plan hesaptan gelir
            keys.forEach((k) => localStorage.removeItem(k));
            state.settings.notif_prefs = structuredClone(row.notif_prefs);
            VitalArcReminders.init(deps);
            await settle();
            check(VitalArcBpDoctor.loadPlan()?.remote === true && VitalArcReminders.care().plan.m === "07:30", "v528 ikinci cihaz planı gördü");
            check(!FreshReminders.groups(Date.now()).some((g) => g.extra.type === "FRESH_BP"), "v528 ikinci cihazda yeni alarm yok");
            // Plan ikinci cihazda bitirildi: birinci cihazda da kalkar
            row.notif_prefs.care.plan = { at: Date.now() + 1000, v: null };
            state.settings.notif_prefs = structuredClone(row.notif_prefs);
            VitalArcReminders.init(deps);
            await settle();
            check(!VitalArcBpDoctor.loadPlan() && VitalArcReminders.care().plan === null, "v528 biten plan her cihazda kalktı");
            // v541 · Tek kayıt: bildirim, ayar ekranı ve kart care() okur; v540'ın depolarına kopya yazılır
            const el = (id) => document.getElementById(id);
            const change = (id, v) => { el(id).value = v; el(id).dispatchEvent(new Event("change", { bubbles: true })); };
            const local = (i) => JSON.parse(localStorage.getItem(keys[i]) || "{}");
            const bpAlarms = () => FreshReminders.groups(Date.now()).flatMap((g) => g.extra.keys.map((k) => JSON.parse(k))).filter((k) => k[0] === "bp");
            const boot = async (server) => {
              row = { notif_prefs: { workout: false, ...(server ? { care: server } : {}) } };
              state.settings.notif_prefs = structuredClone(row.notif_prefs);
              VitalArcReminders.init(deps);
              await settle();
            };
            const today = getIstanbulTodayIso(), before = shiftIsoDate(today, -1);
            keys.forEach((k) => localStorage.removeItem(k));
            localStorage.setItem(keys[2], JSON.stringify({ bp_on: true, bp_m: "06:10", bp_e: "20:40", bp_days: "3pw" }));
            localStorage.setItem(keys[3], JSON.stringify({ interval: "3", anchor: before, scale: "days", days: [2, 6], start: before, period: "3" }));
            await boot();
            check(el("bp-freq").value === "3" && el("inp-bp-rem-m").value === "06:10" && VitalArcReminders.care().scale.days.join() === "2,6", "v541 eski seçimler korundu");
            const old = bpAlarms();
            check(old.length && old.every((k) => JSON.stringify(k[3]) === JSON.stringify(["3", "3pw", before])), "v541 eski bildirim anahtarı aynı");
            change("fr-clock", "19:30");
            check(local(3).interval === "3" && local(3).scale === "days" && VitalArcReminders.care().scale.scale === "days", "v541 su ve hareket diğer planları ezmez");
            change("bp-freq", "daily");
            await settle();
            check(VitalArcReminders.care().bp.interval === 0 && local(2).bp_days === "daily" && local(3).interval === "0" && row.notif_prefs.care.bp.v.days === "daily" && row.notif_prefs.workout === false, "v541 seçim hesaba ve eski kopyaya yazıldı");
            // İkinci telefon: saatler hesaptan gelir, tansiyon anahtarı bu telefonda kapalı kalır
            keys.forEach((k) => localStorage.removeItem(k));
            await boot({ bp: { at: Date.now() - 1000, v: { on: true, m: "06:15", e: "20:45", days: "3pw", interval: 0, anchor: null } } });
            check(!bpAlarms().length && !el("toggle-bp-reminder").checked && el("inp-bp-rem-m").value === "06:15", "v541 ikinci telefonda tansiyon alarmı kendiliğinden kurulmaz");
            el("toggle-bp-reminder").click();
            await settle();
            check(bpAlarms().length && row.notif_prefs.care.bp.v.m === "06:15" && row.notif_prefs.care.bp.v.days === "3pw", "v541 açmak saatleri ezmez");
            // Saati ileri başka cihazın kaydı, burada yapılan yeni seçimi geri almaz
            row.notif_prefs.care.bp.at = Date.now() + 864e5;
            await boot(row.notif_prefs.care);
            change("bp-freq", "5");
            await settle();
            check(el("bp-freq").value === "5" && row.notif_prefs.care.bp.v.interval === 5, "v542 yeni seçim ileri saatli kayda yenilmez");
          } finally {
            sb.from = from; state.settings.notif_prefs = prefs; VitalArcCardio.getAuth = getAuth;
            keys.forEach((k, i) => kept[i] == null ? localStorage.removeItem(k) : localStorage.setItem(k, kept[i]));
            VitalArcReminders.renderForm();
            VitalArcTodaySteps.render();
          }
        })();
        // v434 · Horizon Faz C: F306 stres dağılımı ve F113 mini çubuklar
        const savedActs = state.activities;
        try {
          const base = getIstanbulTodayIso();
          const stressRows = Array.from({ length: 16 }, (_, i) => ({
            log_date: shiftIsoDate(base, -i),
            sleep_seconds: i % 2 === 0 ? 27600 : 24000,
            steps: i % 2 ? 12000 : 3000,
            rhr: i % 2 === 0 ? 55 : 59,
            stress_avg: i < 2 ? 22 : i < 4 ? 34 : 52,
            raw_payload: i === 0 ? { telemetry_extra: { stress_breakdown: { rest_pct: 60, low_pct: 25, med_pct: 10, high_pct: 5 } } } : {}
          }));
          state.biometrics = stressRows;
          state.activities = [
            { activity_id: "c1", start_time_local: shiftIsoDate(base, -1) + " 08:00:00", activity_type: "walking", duration_seconds: 1800 },
            { activity_id: "c2", start_time_local: shiftIsoDate(base, -3) + " 08:00:00", activity_type: "walking", duration_seconds: 1800 },
            { activity_id: "c3", start_time_local: shiftIsoDate(base, -5) + " 08:00:00", activity_type: "walking", duration_seconds: 1800 },
          ];
          window.VitalArcHealthDetail.open("stress", base);
          const sCard = document.querySelector('#measure-lab [data-measure="stress"]');
          check(!sCard.hidden && sCard.querySelector("#stress-breakdown-bar").childElementCount && sCard.textContent.includes("Gün içi dağılım"), "v434 F306 stres dağılımı");
          document.getElementById("measure-detail").close();
          window.openProfileTab("weekly");
          window.VitalArcSport.report("daily");
          const evCard = document.querySelector('#rep-summary [data-ufuk-prop="113"]');
          check(evCard && evCard.querySelectorAll(".ufuk-ev-bars").length === 2, "v434 F113 mini çubuklar");
          check(evCard.querySelector(".ufuk-ev-cross")?.textContent.includes("Dinlenik nabız"), "v434 F113 çapraz nabız");
          check(document.querySelectorAll("#fr-days button").length === 7, "v435 F305 7 gün çipi");
        } finally {
          state.activities = savedActs;
          if (document.getElementById("measure-detail").open) document.getElementById("measure-detail").close();
        }
        // v436 · Horizon Bugün: tekrarsız Ölçümlerim varsayılanı ve ayrı tıklanabilir 3 halka
        const savedLayout436 = state.settings.home_layout ?? null;
        const savedFrom436 = sb.from;
        let persisted436 = null;
        sb.from = (tbl) => tbl === "athlete_settings"
          ? { update: (patch) => { persisted436 = patch?.home_layout ?? null; return { eq: async () => ({ error: null }) }; } }
          : savedFrom436.call(sb, tbl);
        try {
          state.settings.home_layout = null;
          window.openProfileTab("dashboard");
          renderDashboard();
          const defKeys = [...document.querySelectorAll("#home-vitals-strip [data-vital]")].map((el) => el.dataset.vital);
          check(!defKeys.includes("sleep") && !defKeys.includes("bb"), "v436 Ölçümlerim'de sleep/bb tekrarlanmaz: " + defKeys.join());
          check(defKeys.includes("today_live") && defKeys.includes("hr") && defKeys.includes("hrv"), "v436 varsayılan vitaller: " + defKeys.join());

          const dDay = getIstanbulTodayIso();
          VitalArcFresh.week([{ log_date: dDay, readiness_score: 84, sleep_seconds: 26640, body_battery_max: 92, rhr: 55, steps: 6400 }]);
          const rLbls = [...document.querySelectorAll("#fresh-week .ufuk-ring-lbl")].map((el) => el.textContent);
          check(rLbls.join("|") === "Hazırlık ›|Uyku ›|Vital Enerji ›", "v436 3 halka etiketi: " + rLbls.join("|"));
          const sleepRing = document.querySelector('#fresh-week [data-ufuk-ring="sleep"]');
          const bbRing = document.querySelector('#fresh-week [data-ufuk-ring="bb"]');
          const rdyRing = document.querySelector('#fresh-week [data-ufuk-ring="readiness"]');
          check(sleepRing.querySelector("strong").textContent === "7s 24d" && sleepRing.querySelector(".ufuk-ring-sub").textContent === "Hedef 7,5 sa", "v436 uyku süresi halkası");
          check(bbRing.querySelector(".ufuk-ring-sub").textContent === "Sabah 92", "v436 enerji sabah alt yazısı");
          check(rdyRing.querySelector(".ufuk-ring-sub").textContent.length > 0, "v436 hazırlık alt yazısı");

          // sleep_score varsa puan + süre alt yazısı
          VitalArcFresh.week([{ log_date: dDay, readiness_score: 84, sleep_score: 85, sleep_seconds: 26640, body_battery_max: 92 }]);
          check(document.querySelector('#fresh-week [data-ufuk-ring="sleep"] strong').textContent === "85", "v436 uyku puanı");
          check(document.querySelector('#fresh-week [data-ufuk-ring="sleep"] .ufuk-ring-sub').textContent === "7 sa 24 dk", "v436 uyku puanı alt süresi");

          // Ayrı tıklama hedefleri
          const wkDlg = document.getElementById("fresh-week-detail");
          const msDlg = document.getElementById("measure-detail"), msTitle = document.getElementById("measure-title");
          document.querySelector('#fresh-week [data-ufuk-ring="sleep"]').click();
          check(msDlg.open && !wkDlg.open && msTitle.textContent.includes("Uyku"), "v436 uyku halkası detay açar");
          msDlg.close();
          document.querySelector('#fresh-week [data-ufuk-ring="bb"]').click();
          check(msDlg.open && !wkDlg.open && msTitle.textContent.includes("Vital Enerji"), "v436 enerji halkası detay açar");
          msDlg.close();
          document.querySelector('#fresh-week [data-ufuk-ring="readiness"]').click();
          check(wkDlg.open, "v436 hazırlık halkası haftalık detayı açar");
          wkDlg.close();

          // v443 · Yeni Ana sayfam düzenleyici: Kartlar tek satır toggle, Hazır düzen 2x2 wire, Üst 3 Halka seçici & sıfır tekrar
          document.getElementById("ufuk-edit").click();
          const hlePanel = document.querySelector("#hle-overlay .hle-panel");
          check(Boolean(hlePanel?.querySelector(".ufuk-ring-picker")), "v443 Üst 3 Halka seçici görünür");
          check(hlePanel.scrollWidth <= innerWidth + 1, "v443 Ölçümler sekmesi taşmaz");
          const sleepTag = document.querySelector('#hle-overlay .ufuk-vm-locked-row[data-vm-key="sleep"] .ufuk-vm-top-tag');
          const bbTag = document.querySelector('#hle-overlay .ufuk-vm-locked-row[data-vm-key="bb"] .ufuk-vm-top-tag');
          check(sleepTag?.textContent === "Üst halkada" && bbTag?.textContent === "Üst halkada", "v443 Üst halkada kilitli rozet");
          check(!document.querySelector('#hle-overlay .ufuk-vm-avail-row[data-vm-key="sleep"]'), "v443 sleep + Ekle olarak görünmez");
          // v444 · 6 veya 4 seçiliyken halkaya alınan veri aşağıdan çıkan halkayla yer değiştirir, sayı korunur
          document.querySelector('#hle-overlay [data-hl-act="vital-count"][data-hl-key="6"]').click();
          const vmKeys = () => [...document.querySelectorAll("#hle-overlay #ufuk-vm-list .ufuk-vm-row")].map((el) => el.getAttribute("data-vm-key"));
          const sixBefore = vmKeys();
          check(sixBefore.length === 6 && sixBefore.includes("today_live"), "v444 6 ölçüm seçili ve today_live listede");
          const stepSlot = sixBefore.indexOf("today_live");
          document.querySelector('#hle-overlay [data-hl-act="ring"][data-hl-key="today_live"]').click();
          const sixAfter = vmKeys();
          check(sixAfter.length === 6, "v444 6 ölçüm sayısı korunur (5'e düşmez)");
          check(!sixAfter.includes("today_live") && sixAfter[stepSlot] === "sleep", "v444 halkadan çıkan sleep tam Adım yerine geçer");
          // 4 seçiliyken de sayı korunur ve halkayla çakışmaz
          document.querySelector('#hle-overlay [data-hl-act="vital-count"][data-hl-key="4"]').click();
          const fourBefore = vmKeys();
          check(fourBefore.length === 4, "v444 4 ölçüm seçili");
          const swapTarget = fourBefore.find((k) => ["hrv", "stress", "sleep", "bb"].includes(k));
          check(Boolean(swapTarget), "v444 4 ölçümde takas adayı var");
          document.querySelector(`#hle-overlay [data-hl-act="ring"][data-hl-key="${swapTarget}"]`).click();
          const fourAfter = vmKeys();
          const activeRingKeys = [...document.querySelectorAll('#hle-overlay .ufuk-ring-chip.is-on[data-hl-key]')].map((el) => el.getAttribute("data-hl-key"));
          check(fourAfter.length === 4 && !fourAfter.some((k) => activeRingKeys.includes(k)), "v444 4 ölçüm sayısı korunur ve tekrar yok");
          // Kartlar sekmesi tek satır switch
          document.querySelector('#hle-overlay [data-pane="cards"]').click();
          check(document.querySelectorAll("#hle-overlay .ufuk-card-row .ufuk-switch").length >= 3, "v443 Kartlar aç/kapa anahtarları");
          // Hazır düzen sekmesi 2x2 kartlar
          document.querySelector('#hle-overlay [data-pane="presets"]').click();
          check(document.querySelectorAll("#hle-overlay .ufuk-presets-grid .ufuk-preset-card").length === 4, "v443 4 hazır düzen kartı");
          document.querySelector('#hle-overlay [data-hl-act="preset"][data-hl-key="athlete"]').click();
          // Sporcu seçilince Adım+HRV halkada, Ölçümlerim'de tekrar yok
          document.querySelector('[data-hle-act="done"]').click();
          await new Promise((r) => setTimeout(r, 40));
          check(Array.isArray(persisted436?.ufuk_rings) && persisted436.ufuk_rings.join(",") === "today_live,hrv", "v443 ufuk_rings Sporcu kaydedildi");
          check(Array.isArray(persisted436?.ufuk_vitals) && !persisted436.ufuk_vitals.includes("today_live") && !persisted436.ufuk_vitals.includes("hrv"), "v443 halkadaki veriler Ölçümlerim'den otomatik çıkar");
          VitalArcHomeLayout.closeEdit();
        } finally {
          sb.from = savedFrom436;
          state.settings.home_layout = savedLayout436;
          if (document.getElementById("measure-detail").open) document.getElementById("measure-detail").close();
          if (document.getElementById("fresh-week-detail").open) document.getElementById("fresh-week-detail").close();
        }
        // v437 · Horizon Bağışıklık Radarı ve Yürüyüş & Hava (Alternatif A: Bevel + komoot)
        const savedBio437 = state.biometrics;
        const savedHour437 = getIstanbulHour;
        try {
          getIstanbulHour = () => 12;
          const d437 = getIstanbulTodayIso();
          state.biometrics = Array.from({ length: 7 }, (_, i) => ({
            log_date: shiftIsoDate(d437, -i),
            readiness_score: 82,
            steps: 6400,
            sleep_seconds: 26640,
            rhr: 56,
            hrv_nightly_avg: 48,
            spo2_avg: 97,
            skin_temp_deviation: 0.1,
            sleep_respiration_avg: 14.2,
            sleep_stress_avg: 18,
            evening_weather: i === 0 ? {
              city: "İstanbul",
              temp_c: 12,
              feels_like_c: 10,
              humidity: 62,
              uv_index: 1.4,
              wind_kmh: 11,
              precip_prob: 10,
              aqi_max: 28,
              pm25_max: 6.4,
              sunrise: "07.52",
              sunset: "17.44",
              clothing_advice: "İnce rüzgârlık ve tek katman yeterli.",
              hourly_slots: [12, 13, 14, 15, 16].map((hh) => ({
                hour: `${hh}:00`, day_offset: 0, temp_c: hh === 15 ? 12 : 11, feels_like_c: 10,
                humidity: 62, uv_index: 1.4, wind_kmh: 11, precip_prob: 10, aqi: hh === 15 ? 24 : 30, pm25: 6.4
              }))
            } : undefined
          }));
          renderDashboard();
          const immCard = document.getElementById("immunity-radar-card");
          const wCard = document.getElementById("evening-weather-card");
          check(immCard && !immCard.classList.contains("hidden"), "v437 bağışıklık kartı görünür");
          check(getComputedStyle(immCard.querySelector(".immunity-gauge-box")).display === "none", "v437 Horizon'da kadran gizli");
          const chips = document.querySelectorAll("#ufuk-imm-chips .ufuk-imm-chip");
          check(chips.length >= 3 && getComputedStyle(document.getElementById("ufuk-imm-chips")).display !== "none", "v437 Horizon sinyal çipleri görünür");
          check(getComputedStyle(document.getElementById("ufuk-weather-closed-note")).display !== "none" && document.getElementById("ufuk-weather-closed-note").textContent.includes("İnce rüzgârlık"), "v437 kapalı hava notu");
          check(!document.getElementById("ufuk-weather-best-pill").hidden && document.getElementById("ufuk-weather-best-pill").textContent.includes("En iyi"), "v437 en iyi saat hapı");
          check(state._bestWalk.hour === "15:00", "v530 en iyi saat ileride");
          getIstanbulHour = () => 15;
          renderDashboard();
          check(new Date().getMinutes() === 0 || state._bestWalk.hour === "16:00", "v530 başlamış saat önerilmez " + state._bestWalk.hour);
          getIstanbulHour = () => 12;
          renderDashboard();
          window.toggleImmunityAccordion(true);
          window.toggleWeatherAccordion(true);
          const immList = document.getElementById("ufuk-imm-list");
          check(immList && getComputedStyle(immList).display !== "none" && immList.querySelectorAll(".ufuk-imm-row").length >= 3 && Boolean(immList.querySelector(".ufuk-imm-verdict")), "v441 kompakt 14G liste görünür");
          check(getComputedStyle(document.getElementById("immunity-cards-grid")).display === "none", "v441 Horizon'da 2x2 grid gizli");
          const wRuler = wCard.querySelector(".weather-aqi-ruler-wrap");
          check(getComputedStyle(document.getElementById("ufuk-weather-closed-note")).display === "none", "v442 açıkken tekrarlı giyim notu gizli");
          check(wRuler && getComputedStyle(wRuler).display === "none", "v442 açıkken 2. AQI cetveli gizli");
          for (const mode of ["weather_sunny", "classic"]) {
            document.documentElement.dataset.theme = mode;
            check(document.documentElement.scrollWidth <= innerWidth, "v437 açık taşma " + mode);
          }
          window.toggleImmunityAccordion(false);
          window.toggleWeatherAccordion(false);
          check(getComputedStyle(document.getElementById("ufuk-weather-closed-note")).display !== "none", "v442 kapalıyken giyim notu görünür");
        } finally {
          getIstanbulHour = savedHour437;
          state.biometrics = savedBio437;
          window.toggleImmunityAccordion(false);
          window.toggleWeatherAccordion(false);
        }
        // v439 · Horizon mobil hareket & karusel sistemi
        {
          const rootStyle = getComputedStyle(document.documentElement);
          check(rootStyle.getPropertyValue("--ufuk-ease-drawer").includes("0.32"), "v439 drawer easing token tanımlı");
          check(!document.getElementById("fresh-graphs") && !document.getElementById("lab-carousel-track"), "Eski grafik penceresi kaldırıldı");
          const fhDlg = document.getElementById("fh-detail");
          window.VitalArcHealthDetail?.open?.("findings");
          check(fhDlg.open, "v439 dialog reduced-motion modunda açıldı");
          check(getComputedStyle(fhDlg, "::before").height === "4px", "v439 dialog ::before tutamaç Horizon'da görünür");
          check(parseFloat(getComputedStyle(fhDlg).transitionDuration) <= 0.01, "v439 reduced-motion transitionDuration <= 0.01s");
          fhDlg.close();
        }
        // v449 · Fotoğraf çekim zamanı yedek doldurma (EXIF → dosya adı → file.lastModified)
        {
          const PT = window.VitalArcPhotoTime;
          check(Boolean(PT && typeof PT.extract === "function"), "v449 VitalArcPhotoTime yüklü");
          // 1) Sentetik minimal JPEG + EXIF DateTimeOriginal ("2026:12:15 08:42:10")
          const dtBytes = [...new TextEncoder().encode("2026:12:15 08:42:10\0")];
          const app1Len = 2 + 6 + 8 + 2 + 12 + 4 + 2 + 12 + 4 + dtBytes.length;
          const bytes = new Uint8Array(2 + 2 + app1Len);
          const dv = new DataView(bytes.buffer);
          let p = 0;
          dv.setUint16(p, 0xFFD8, false); p += 2;
          dv.setUint16(p, 0xFFE1, false); p += 2;
          dv.setUint16(p, app1Len, false); p += 2;
          for (const ch of "Exif\0\0") bytes[p++] = ch.charCodeAt(0);
          const tiff = p;
          dv.setUint16(p, 0x4949, false); p += 2; // little-endian
          dv.setUint16(p, 42, true); p += 2;
          dv.setUint32(p, 8, true); p += 4;
          // IFD0 at tiff+8: 1 entry (0x8769 ExifIFD pointer → 26)
          dv.setUint16(p, 1, true); p += 2;
          dv.setUint16(p, 0x8769, true); p += 2;
          dv.setUint16(p, 4, true); p += 2;
          dv.setUint32(p, 1, true); p += 4;
          dv.setUint32(p, 26, true); p += 4;
          dv.setUint32(p, 0, true); p += 4;
          // ExifIFD at tiff+26: 1 entry (0x9003 DateTimeOriginal → 44)
          dv.setUint16(p, 1, true); p += 2;
          dv.setUint16(p, 0x9003, true); p += 2;
          dv.setUint16(p, 2, true); p += 2;
          dv.setUint32(p, dtBytes.length, true); p += 4;
          dv.setUint32(p, 44, true); p += 4;
          dv.setUint32(p, 0, true); p += 4;
          bytes.set(dtBytes, tiff + 44);
          const exifRes = PT.extractFromBuffer(bytes.buffer);
          check(exifRes?.date === "2026-12-15" && exifRes?.time === "08:42" && exifRes?.source === "exif", "v449 EXIF DateTimeOriginal");
          // 2) Dosya adı zamanı
          const fnRes = PT.parseFilenameTime("Screenshot_20261218_142500.png");
          check(fnRes?.date === "2026-12-18" && fnRes?.time === "14:25" && fnRes?.source === "filename", "v449 dosya adı zamanı");
          // 3) file.lastModified → İstanbul UTC+3
          const modFile = new File([new Uint8Array([1, 2, 3])], "photo.png", { type: "image/png", lastModified: Date.parse("2026-12-19T06:30:00Z") });
          const modRes = await PT.extract(modFile);
          check(modRes?.date === "2026-12-19" && modRes?.time === "09:30" && modRes?.source === "file", "v449 lastModified İstanbul saati");
          // 4) openScaleModal önceliği: YZ saati varsa onu korur; yoksa fotoğraf zamanını doldurup not gösterir
          window.GarminBodyScale.openScaleModal({ weight_kg: 75.2 }, "screenshot_ai", exifRes);
          check(document.getElementById("sc-measured-at").value.startsWith("2026-12-15T08:42"), "v449 tartı boşsa fotoğraf zamanı dolar");
          check(document.getElementById("scale-diff").textContent.includes("değiştirebilirsin"), "v449 tartı değiştirme notu");
          window.GarminBodyScale.openScaleModal({ weight_kg: 75.2, measured_at: "2026-12-10T07:15:00+03:00" }, "screenshot_ai", exifRes);
          check(document.getElementById("sc-measured-at").value.startsWith("2026-12-10T07:15"), "v449 tartı YZ zamanı öncelikli");
          window.GarminBodyScale.closeScaleModal();
        }
        // v450 — Dinamik su hedefi (aktivite, adım, hava, ilaç/takviye, diüretik güvenliği), Horizon #ufuk-water satırı ve FreshReminders
        {
          const todayIso = getIstanbulTodayIso();
          const savedBio = state.biometrics;
          const savedActs = state.activities;
          const savedWt = state.settings.weight_kg;
          const savedWater = state.hydrationTodayMl;
          const savedDay = state.hydrationDay;
          const savedLoaded = state.waterLoaded;
          const savedLast = state.lastWaterAt;
          const savedRecs = window.GarminBodyScale.getRecords;
          const savedMedsLoaded = window.GarminMeds.loaded;
          const savedMedsSlots = window.GarminMeds.slotsForDate;
          const savedMedToday = window.GarminMeds.todaySlots;
          const frKey = "va_fresh_reminders_" + state.auth.userId;
          const savedFr = localStorage.getItem(frKey);
          try {
            window.GarminBodyScale.getRecords = () => [];
            state.settings.weight_kg = 80;
            // 1) Koşu + meditasyon (sayılmaz) + 12.000 adım → çift sayım önlenir (steps: 0)
            const gRun = VitalArcWidgets.waterGoal({
              settings: { weight_kg: 80 },
              activities: [
                { start_time_local: todayIso + " 08:00:00", activity_type: "running", activity_name: "Sabah Koşusu", distance_meters: 5000, session_comparison: { rehyd_ml: 450 } },
                { start_time_local: todayIso + " 09:00:00", activity_type: "meditation", activity_name: "Meditasyon", duration_seconds: 1200 },
              ],
              biometrics: [{ log_date: todayIso, steps: 12000 }],
              liveWeather: { feels_like_c: 30, humidity: 75 },
              todayMedSlots: [{ med: { id: "m1", name: "Kreatin" } }, { med: { id: "m2", name: "D3 Vitamini" } }],
            });
            check(gRun.base === 2650, "v450 baz kilo 80 -> 2650");
            check(gRun.sport === 450, "v450 antrenman telafisi 450 (meditasyon hariç)");
            check(gRun.steps === 0, "v450 koşu sonrası adım çift sayım yok");
            check(gRun.weather === 550, "v450 sıcak+nemli hava +550");
            check(gRun.meds === 350 && gRun.medLabels.includes("Kreatin") && !gRun.medLabels.includes("D3 Vitamini"), "v450 Kreatin +350, D3 hariç");
            check(gRun.total === 4000, "v450 toplam 4000");

            // 2) Koşusuz 12.000 adım + ilaç tavanı (500 ml) + diüretik güvenliği
            const gSteps = VitalArcWidgets.waterGoal({
              settings: { weight_kg: 80 },
              activities: [],
              biometrics: [{ log_date: todayIso, steps: 12000 }],
              liveWeather: { temp_c: 15, humidity: 50 },
              todayMedSlots: [
                { med: { id: "c1", name: "Kreatin" } },
                { med: { id: "c2", name: "Magnezyum Glisinat" } },
                { med: { id: "c3", name: "Forxiga", purpose: "SGLT2" } },
              ],
            });
            check(gSteps.steps === 300, "v450 koşusuz 12000 adım +300");
            check(gSteps.meds === 500, "v450 ilaç tavanı 500");

            const gDiur = VitalArcWidgets.waterGoal({
              settings: { weight_kg: 80 },
              activities: [],
              biometrics: [],
              liveWeather: { temp_c: 15, humidity: 50 },
              todayMedSlots: [{ med: { id: "d1", name: "Lasix 40mg" } }, { med: { id: "c1", name: "Kreatin" } }],
            });
            check(gDiur.medCaution === true && gDiur.meds === 0, "v450 diüretik güvenlik kilidi");

            const gCap = VitalArcWidgets.waterGoal({
              settings: { weight_kg: 120 },
              activities: [{ start_time_local: todayIso + " 07:00:00", activity_type: "running", duration_seconds: 7200, session_comparison: { rehyd_ml: 2000 } }],
              biometrics: [{ log_date: todayIso, steps: 25000 }],
              liveWeather: { feels_like_c: 38, humidity: 80 },
              todayMedSlots: [{ med: { id: "c1", name: "Kreatin" } }, { med: { id: "c2", name: "Forxiga" } }],
            });
            check(gCap.total <= 4800, "v450 üst sınır 4800");

            // 3) Horizon #ufuk-water logo, ilerleme çubuğu, done durumu ve yükseklik (<= 64px)
            state.biometrics = [{ log_date: todayIso, steps: 4000 }];
            state.activities = [];
            state.waterLoaded = true;
            state.hydrationDay = todayIso;
            window.GarminMeds.todaySlots = () => [];
            const baseGoal = VitalArcWidgets.waterGoal(state).total;
            state.hydrationTodayMl = Math.round(baseGoal / 2);
            VitalArcUfuk.hydration();
            const wEl = document.getElementById("ufuk-water");
            const wVal = document.getElementById("ufuk-water-val");
            const wFill = document.getElementById("ufuk-water-fill");
            const wDrop = document.getElementById("ufuk-water-drop-fill");
            check(!wEl.hidden && wVal.textContent.includes("/") && wVal.textContent.includes("ml"), "v450 ufuk-water metni");
            check(parseFloat(wFill.style.width) >= 45 && parseFloat(wDrop.getAttribute("height")) > 5, "v450 ufuk-water bar ve damla doluluğu");
            check(!wEl.classList.contains("is-done"), "v450 yarıda is-done kapalı");
            check(wEl.offsetHeight > 0 && wEl.offsetHeight <= 64, "v450 ufuk-water yüksekliği <= 64px");
            check(document.getElementById("ufuk-water-add").offsetHeight >= 44, "v552 su düğmesi dokunma alanı");
            state.hydrationTodayMl = baseGoal;
            VitalArcUfuk.hydration();
            check(wEl.classList.contains("is-done") && wVal.textContent.includes("✓"), "v450 hedef dolunca is-done ve onay");

            // 4) FreshReminders: aç/kapa, çoklu auto slot, sessiz saat ve ±20 dk ilaç çakışması
            state.hydrationTodayMl = 0;
            state.lastWaterAt = 0;
            window.GarminMeds.loaded = () => true;
            window.GarminMeds.slotsForDate = () => [{ slot: "12:00", taken: false, med: { id: "m9", name: "Test İlaç", reminder_enabled: true } }];
            localStorage.setItem(frKey, JSON.stringify({ water: "0", waterLast: "auto", time: "10:00" }));
            const wOn = document.getElementById("fr-water-on");
            wOn.checked = true;
            wOn.dispatchEvent(new Event("change", { bubbles: true }));
            const savedAfterOn = JSON.parse(localStorage.getItem(frKey) || "{}");
            check(savedAfterOn.water === "auto" && !document.getElementById("fr-water-cfg").hidden, "v450 su bildirimi açma");
            const baseMs = Date.parse(todayIso + "T06:00:00+03:00");
            const autoGroups = FreshReminders.groups(baseMs).filter(g => g.extra?.type === "FRESH_WATER");
            const autoTimes = autoGroups.map(g => getIstanbulClockStr(new Date(g.schedule.at).toISOString()));
            check(autoGroups.length >= 2, "v450 auto modda çoklu bildirim");
            check(!autoTimes.includes("12:00"), "v450 ilaç saati ±20 dk çakışma önlendi");
            check(autoGroups.every(g => {
              const t = getIstanbulClockStr(new Date(g.schedule.at).toISOString());
              return t >= "07:30" && t < "22:30";
            }), "v450 sessiz saatlere uyumlu");
            check(autoGroups[0].body.includes("Kalan"), "v450 bildirim gövdesinde kalan miktar");
            state.hydrationTodayMl = baseGoal;
            const doneGroups = FreshReminders.groups(baseMs).filter(g => g.extra?.type === "FRESH_WATER");
            check(doneGroups.length === 0, "v450 hedef dolunca su bildirimleri temizlenir");
            wOn.checked = false;
            wOn.dispatchEvent(new Event("change", { bubbles: true }));
            check(JSON.parse(localStorage.getItem(frKey) || "{}").water === "0" && document.getElementById("fr-water-cfg").hidden, "v450 su bildirimi kapatma");
          } finally {
            state.biometrics = savedBio;
            state.activities = savedActs;
            state.settings.weight_kg = savedWt;
            state.hydrationTodayMl = savedWater;
            state.hydrationDay = savedDay;
            state.waterLoaded = savedLoaded;
            state.lastWaterAt = savedLast;
            window.GarminBodyScale.getRecords = savedRecs;
            window.GarminMeds.loaded = savedMedsLoaded;
            window.GarminMeds.slotsForDate = savedMedsSlots;
            window.GarminMeds.todaySlots = savedMedToday;
            if (savedFr == null) localStorage.removeItem(frKey);
            else localStorage.setItem(frKey, savedFr);
            VitalArcUfuk.hydration();
          }
        }
      } finally {
        state.settings.watch_brand = savedBrand;
        state.settings.garmin_connected = savedConnected;
        localStorage.setItem("va_ufuk_scene_preset", "auto");
        localStorage.setItem("va_ufuk_simple_home", "0");
        localStorage.removeItem("va_ufuk_smart_notif");
        VitalArcUfuk.setSimpleHome(false);
        VitalArcFresh.week(savedRows);
        window.openProfileTab("dashboard");
      }
    });
    await require("./fresh-mobile.cjs")(page,owner);
    await require("./fresh-activity.cjs")(page,owner);
    await require("./fresh-sleep.cjs")(page,owner);
    await require("./fresh-energy.cjs")(page,owner);
    await require("./fresh-goal.cjs")(page,owner);
    await require("./fresh-permission.cjs")(page,owner);
    await require("./fresh-reports.cjs")(page,owner);
    await require("./fresh-annual.cjs")(page,owner);
    await require("./fresh-cardio.cjs")(page,owner);
    await require("./fresh-wide.cjs")(page,owner);
    assert.deepEqual(errors, []);
    console.log("Fresh görünüm kontrolleri geçti.");
  } finally {
    await browser.close();
  }
})().catch((err) => { console.error(err); process.exitCode = 1; });
