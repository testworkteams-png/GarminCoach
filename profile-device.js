(function () {
  const CAPS_PRO = {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: true, fitness_age: true, floors: true,
    training_readiness: true, gps: true,
  };
  const CAPS_LIFESTYLE = {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: true,
    training_readiness: false, gps: true,
  };
  const CAPS_FORERUNNER_MID = {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: true,
    training_readiness: true, gps: true,
  };
  const CAPS_LILY = {
    body_battery: true, hrv: false, skin_temp: false, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: false,
    training_readiness: false, gps: false,
  };
  const CAPS_SAMSUNG = {
    body_battery: false, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: false, floors: true,
    training_readiness: false, gps: true,
  };
  const CAPS_FITBIT = {
    body_battery: false, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: false, floors: true,
    training_readiness: false, gps: true,
  };

  const DEVICE_CATALOG = {
    garmin: [
      { id: "Garmin Fenix 7 Pro", label: "Fenix 7 / 7 Pro / 8", note: "Tam sensör · Dayanıklılık + Hazırlık", caps: CAPS_PRO },
      { id: "Garmin Epix Pro", label: "Epix / Epix Pro", note: "Tam sensör · Dayanıklılık + Hazırlık", caps: CAPS_PRO },
      { id: "Garmin Forerunner 965", label: "Forerunner 965 / 955", note: "Tam sensör · Koşu + Dayanıklılık", caps: CAPS_PRO },
      { id: "Garmin Forerunner 265", label: "Forerunner 265 / 255", note: "HRV + Antrenman Hazırlığı", caps: CAPS_FORERUNNER_MID },
      { id: "Garmin Forerunner 165", label: "Forerunner 165", note: "HRV + Uyku + Nabız + VO₂", caps: CAPS_LIFESTYLE },
      { id: "Garmin Venu 4", label: "Venu 4 / 4S", note: "HRV + Deri Isısı + Uyku + Kat + Hazırlık", caps: CAPS_FORERUNNER_MID },
      { id: "Garmin Venu 3", label: "Venu 3 / 3S", note: "HRV + Deri Isısı + Uyku + Kat", caps: CAPS_LIFESTYLE },
      { id: "Garmin Venu 2", label: "Venu 2 / Venu Sq 2", note: "Body Battery + Uyku + SpO₂ + Stres", caps: CAPS_LIFESTYLE },
      { id: "Garmin Vivoactive 5", label: "Vivoactive 5 / 4", note: "HRV + Uyku + Body Battery", caps: CAPS_LIFESTYLE },
      { id: "Garmin Lily 2", label: "Lily 2 / Lily", note: "Zarif tasarım · Uyku + Stres + Döngü", caps: CAPS_LILY },
      { id: "Garmin Instinct 2", label: "Instinct 2 / 3", note: "Outdoor · HRV + Kat + SpO₂", caps: CAPS_LIFESTYLE },
      { id: "Garmin Saat", label: "Diğer Garmin Saati", note: "Otomatik sensör algılama", caps: CAPS_LIFESTYLE },
    ],
    samsung: [
      { id: "Samsung Galaxy Watch 8", label: "Galaxy Watch 8 / Ultra", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Watch 7", label: "Galaxy Watch 7 / Ultra", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Watch 6", label: "Galaxy Watch 6 / 5 / 4", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Fit 3", label: "Galaxy Fit 3 / Diğer Samsung", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
    ],
    fitbit: [
      { id: "Google Pixel Watch 3", label: "Pixel Watch 3 / 2", note: "Yakında — Fitbit / Google Health", caps: CAPS_FITBIT },
      { id: "Fitbit Charge 6", label: "Fitbit Charge 6 / Versa 4 / Sense 2", note: "Yakında — Fitbit bağlantısı", caps: CAPS_FITBIT },
    ],
  };

  function getModelCapabilities(brand, modelName) {
    const b = String(brand || "garmin").toLowerCase();
    const m = String(modelName || "").toLowerCase();
    const list = DEVICE_CATALOG[b] || DEVICE_CATALOG.garmin;
    const exact = list.find((item) => item.id.toLowerCase() === m || item.label.toLowerCase() === m);
    if (exact) return { ...exact.caps };

    if (b === "samsung") return { ...CAPS_SAMSUNG };
    if (b === "fitbit") return { ...CAPS_FITBIT };
    if (/fenix|fēnix|epix|forerunner\s*(955|965|970)|marq|enduro|tactix|descent/i.test(m)) return { ...CAPS_PRO };
    if (/forerunner\s*(255|265|570)|venu\s*4/i.test(m)) return { ...CAPS_FORERUNNER_MID };
    if (/lily/i.test(m)) return { ...CAPS_LILY };
    return { ...CAPS_LIFESTYLE };
  }

  function resolveEffectiveCapabilities(settings, biometrics) {
    const brand = String(settings?.device_brand || "garmin").toLowerCase();
    const modelName = settings?.device_model || settings?.weather_cache?.garmin_device?.name || "";
    const preset = getModelCapabilities(brand, modelName);
    const saved = settings?.device_capabilities && typeof settings.device_capabilities === "object"
      ? settings.device_capabilities
      : {};
    const caps = { ...preset, ...saved };

    // Auto-discovery over recent biometrics: show secondary metrics when real data exists, hide if 3+ days have zero data
    const bios = Array.isArray(biometrics) ? biometrics.slice(0, 14) : [];
    if (bios.length > 0) {
      const hasAny = (fn) => bios.some(fn);
      if (hasAny((b) => b?.endurance_score != null)) caps.endurance_score = true;
      else if (bios.length >= 3 && !saved.endurance_score) caps.endurance_score = false;

      if (hasAny((b) => b?.raw_payload?.telemetry_extra?.floors?.ascended != null)) caps.floors = true;
      else if (bios.length >= 3 && saved.floors === false) caps.floors = false;

      if (hasAny((b) => b?.hrv_nightly_avg != null)) caps.hrv = true;
      if (hasAny((b) => b?.skin_temp_deviation != null)) caps.skin_temp = true;
      if (hasAny((b) => b?.spo2_avg != null || b?.spo2_min != null)) caps.spo2 = true;
      if (hasAny((b) => b?.fitness_age != null || b?.raw_payload?.telemetry_extra?.fitness_age_detail?.current_age != null)) {
        caps.fitness_age = true;
      }
      if (hasAny((b) => b?.body_battery_max != null || b?.raw_payload?.telemetry_extra?.bb_current != null)) {
        caps.body_battery = true;
      }
    }
    return caps;
  }

  function getFocusProfile(focusMode) {
    const mode = ["sport", "health", "daily"].includes(String(focusMode)) ? String(focusMode) : "sport";
    if (mode === "health") {
      return {
        mode: "health",
        label: "Sağlık & Toparlanma",
        shortLabel: "Sağlık",
        vitalKeys: ["sleep", "hrv", "hr", "bb"],
        orders: {
          readiness: 1,
          cycle: 2,
          immunity: 3,
          biometrics: 4,
          weather: 5,
          lab: 6,
        },
      };
    }
    if (mode === "daily") {
      return {
        mode: "daily",
        label: "Günlük Yaşam & Form",
        shortLabel: "Günlük",
        vitalKeys: ["today_live", "sleep", "bb", "stress"],
        orders: {
          readiness: 1,
          weather: 2,
          biometrics: 3,
          cycle: 4,
          immunity: 5,
          lab: 6,
        },
      };
    }
    return {
      mode: "sport",
      label: "Spor & Performans",
      shortLabel: "Spor",
      vitalKeys: ["sleep", "hrv", "bb", "today_live"],
      orders: {
        readiness: 1,
        biometrics: 2,
        immunity: 3,
        cycle: 4,
        weather: 5,
        lab: 6,
      },
    };
  }

  function getGenderBadge(settings) {
    if (!settings || settings.show_gender_badge === false) {
      return { show: false, symbol: "", label: "", cls: "" };
    }
    if (settings.gender === "female") {
      return { show: true, symbol: "♀", label: "Kadın", cls: "is-female" };
    }
    if (settings.gender === "male") {
      return { show: true, symbol: "♂", label: "Erkek", cls: "is-male" };
    }
    return { show: false, symbol: "", label: "", cls: "" };
  }

  // ── Burç (Zodyak) yardımcıları — Pro şerit rozetinde ✦ yerine kullanılır ──
  const ZODIAC_SIGNS = [
    // [id, ad, başlangıç ay, gün, aralık etiketi, SVG path]
    ["capricorn", "Oğlak", 12, 22, "22 Ara – 19 Oca", "M3.5 6.5c1.6-1.4 3.2-.4 3.8 1.6L9.6 17l2.6-9.4c.6-2 2.6-2.2 3 .2V15m0-.5c0-3 4.9-3.6 4.9-.2 0 3.3-4.3 4.2-6.4 2.4"],
    ["sagittarius", "Yay", 11, 22, "22 Kas – 21 Ara", "M5 19 19 5m-6.5 0H19v6.5M7.5 11.5l5 5"],
    ["scorpio", "Akrep", 10, 23, "23 Eki – 21 Kas", "M3.5 8c.8-1.4 2.5-1.2 2.5.8V17m0-8c.6-2.6 4-2.6 4 0v8m0-8c.6-2.6 4-2.6 4 0v8.2c0 1.3.8 2 2 2H20m-2.2-2.2L20 19.2 17.8 21.4"],
    ["libra", "Terazi", 9, 23, "23 Eyl – 22 Eki", "M4 19.5h16M4 15.5h4.6C6.7 10 8.6 6 12 6s5.3 4 3.4 9.5H20"],
    ["virgo", "Başak", 8, 23, "23 Ağu – 22 Eyl", "M3.5 8c.8-1.4 2.5-1.2 2.5.8V17m0-8c.6-2.6 4-2.6 4 0v8m0-8c.6-2.6 4-2.6 4 0v6.5c0 2.8 1.6 4.6 4 5.3M14 13.5c1.3-2.4 5.6-2.4 5.6.6 0 2.4-2.6 4-6.1 4.6"],
    ["leo", "Aslan", 7, 23, "23 Tem – 22 Ağu", "M10.8 14.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm0 0c0-4.5-2.6-6-1.5-8.6 1-2.4 6-2.4 7 .4 1 2.9-2.6 5-2.6 8.8 0 2.6 1.9 4.3 4.6 3.2"],
    ["cancer", "Yengeç", 6, 21, "21 Haz – 22 Tem", "M9.8 9.2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm-2.5-2.5C11.5 4.3 16.8 4.6 20 8M19.2 14.8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm-2.5 2.5C12.5 19.7 7.2 19.4 4 16"],
    ["gemini", "İkizler", 5, 21, "21 May – 20 Haz", "M5 4.5c4.6 2 9.4 2 14 0M5 19.5c4.6-2 9.4-2 14 0M9 5.8v12.4m6-12.4v12.4"],
    ["taurus", "Boğa", 4, 20, "20 Nis – 20 May", "M17 15a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM4 4c1.6 4.6 4.4 6 8 6s6.4-1.4 8-6"],
    ["aries", "Koç", 3, 21, "21 Mar – 19 Nis", "M12 20V8.5C12 5.5 10 4 7.8 4 5.6 4 4 5.7 4 7.8c0 1.3.6 2.4 1.5 3M12 8.5C12 5.5 14 4 16.2 4 18.4 4 20 5.7 20 7.8c0 1.3-.6 2.4-1.5 3"],
    ["pisces", "Balık", 2, 19, "19 Şub – 20 Mar", "M6 4c3.4 4 3.4 12 0 16M18 4c-3.4 4-3.4 12 0 16M6.5 12h11"],
    ["aquarius", "Kova", 1, 20, "20 Oca – 18 Şub", "M3 10.2 6 7.6l3 2.6 3-2.6 3 2.6 3-2.6 3 2.6M3 16.4l3-2.6 3 2.6 3-2.6 3 2.6 3-2.6 3 2.6"],
  ];

  function parseBirthDate(raw) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || ""));
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  }

  function getZodiacSign(birthDate) {
    const bd = parseBirthDate(birthDate);
    if (!bd) return null;
    const key = bd.m * 100 + bd.d;
    for (const [id, name, sm, sd, range, path] of ZODIAC_SIGNS) {
      if (key >= sm * 100 + sd) return { id, name, range, path };
    }
    // 1 Ocak – 19 Ocak arası Oğlak
    const cap = ZODIAC_SIGNS[0];
    return { id: cap[0], name: cap[1], range: cap[4], path: cap[5] };
  }

  function zodiacSvg(sign, cls) {
    if (!sign) return "";
    return `<svg class="${cls || "zodiac-glyph"}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${sign.path}"/></svg>`;
  }

  function getZodiacBadge(settings) {
    if (!settings || settings.show_zodiac_badge === false) return null;
    return getZodiacSign(settings.birth_date);
  }

  // gg.aa.yyyy ↔ yyyy-aa-gg dönüşümleri ve doğrulama
  function formatBirthDateTr(iso) {
    const bd = parseBirthDate(iso);
    if (!bd) return "";
    return `${String(bd.d).padStart(2, "0")}.${String(bd.m).padStart(2, "0")}.${bd.y}`;
  }

  function parseBirthDateTr(text) {
    const m = /^\s*(\d{1,2})[./-](\d{1,2})[./-](\d{4})\s*$/.exec(String(text || ""));
    if (!m) return { ok: false, err: "Doğum tarihini gg.aa.yyyy biçiminde gir (ör. 05.01.1990)." };
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return { ok: false, err: "Girilen doğum tarihi takvimde yok. Gün ve ayı kontrol et." };
    }
    const nowYear = new Date().getFullYear();
    if (y < 1920 || y > nowYear - 8) {
      return { ok: false, err: `Doğum yılı 1920–${nowYear - 8} aralığında olmalıdır.` };
    }
    return { ok: true, iso: `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, year: y };
  }

  // Yazarken otomatik nokta ekleyen gg.aa.yyyy maskesi
  function attachBirthDateMask(input) {
    if (!input || input.dataset.bdMask === "1") return;
    input.dataset.bdMask = "1";
    input.addEventListener("input", (e) => {
      if (e.inputType && e.inputType.startsWith("delete")) return;
      const digits = input.value.replace(/\D/g, "").slice(0, 8);
      let out = digits.slice(0, 2);
      if (digits.length >= 2) out += "." + digits.slice(2, 4);
      if (digits.length >= 4) out += "." + digits.slice(4, 8);
      input.value = out;
    });
  }

  window.GarminProfile = {
    DEVICE_CATALOG,
    getModelCapabilities,
    resolveEffectiveCapabilities,
    getFocusProfile,
    getGenderBadge,
    getZodiacSign,
    getZodiacBadge,
    zodiacSvg,
    formatBirthDateTr,
    parseBirthDateTr,
    attachBirthDateMask,
  };

  const attachMasks = () => {
    ["reg-birth-date", "inp-birth-date"].forEach((id) => attachBirthDateMask(document.getElementById(id)));
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", attachMasks);
  } else {
    attachMasks();
  }
})();
