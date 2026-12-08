(function () {
  const CAPABILITY_PRESET_VERSION = 2;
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
  // v169 — Galaxy Watch Ultra doğrulaması: Energy Score/stres/HRV/solunum/cilt ısısı/kat yazılmaz,
  // SpO₂ ve VO₂ Max gelir (RHR yoksa uyku nabzı/min_hr yedeği üretilir); eksik kalanlar veri gelince otomatik açılır.
  const CAPS_SAMSUNG = {
    body_battery: false, hrv: false, skin_temp: false, spo2: true, respiration: false,
    stress: false, vo2_max: true, endurance_score: false, fitness_age: false, floors: false,
    training_readiness: false, gps: true,
  };
  // v161 — Google Health (Fitbit) Health Connect'e kesin olarak adım, nabız, dinlenik nabız, uyku evreleri,
  // egzersiz ve kilo yazar; HRV / SpO₂ / cilt ısısı / solunum / VO₂ yazımı belirsiz → kapalı başlar,
  // veri gelince resolveEffectiveCapabilities otomatik açar (Samsung ile aynı yaklaşım).
  const CAPS_FITBIT = {
    body_battery: false, hrv: false, skin_temp: false, spo2: false, respiration: false,
    stress: false, vo2_max: false, endurance_score: false, fitness_age: false, floors: false,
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
      { id: "Samsung Galaxy Watch Ultra", label: "Galaxy Watch Ultra (SM-L705)", note: "Health Connect · Aktif · BIA vücut analizi", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Watch 8", label: "Galaxy Watch 8 / Ultra", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Watch 7", label: "Galaxy Watch 7 / Ultra", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Watch 6", label: "Galaxy Watch 6 / 5 / 4", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
      { id: "Samsung Galaxy Fit 3", label: "Galaxy Fit 3 / Diğer Samsung", note: "Health Connect · Aktif", caps: CAPS_SAMSUNG },
    ],
    fitbit: [
      { id: "Google Pixel Watch 3", label: "Pixel Watch 4 / 3 / 2", note: "Health Connect · Aktif (Google Health)", caps: CAPS_FITBIT },
      { id: "Fitbit Charge 6", label: "Fitbit Charge 6 / Versa 4 / Sense 2", note: "Health Connect · Aktif (Google Health)", caps: CAPS_FITBIT },
      { id: "Fitbit", label: "Diğer Fitbit", note: "Health Connect · Aktif (Google Health)", caps: CAPS_FITBIT },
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
    const savedPresetV = Number(saved._preset_v || 0);
    const overrides = saved._overrides && typeof saved._overrides === "object" ? saved._overrides : {};
    const caps = savedPresetV >= CAPABILITY_PRESET_VERSION
      ? { ...preset, ...saved, ...overrides }
      : { ...preset, ...overrides };
    delete caps._preset_v;
    delete caps._overrides;

    // Auto-discovery over recent biometrics: show secondary metrics when real data exists, hide if missing on HC devices
    const bios = Array.isArray(biometrics) ? biometrics.slice(0, 14) : [];
    if (bios.length > 0) {
      const hasAny = (fn) => bios.some(fn);
      const isHcBrand = brand === "samsung" || brand === "fitbit";
      const hasFloors = hasAny((b) => b?.raw_payload?.telemetry_extra?.floors?.ascended != null);
      const hasHrv = hasAny((b) => b?.hrv_nightly_avg != null);
      const hasSkinTemp = hasAny((b) => b?.skin_temp_deviation != null);
      const hasSpo2 = hasAny((b) => b?.spo2_avg != null || b?.spo2_min != null);
      const hasResp = hasAny((b) => b?.sleep_respiration_avg != null);
      const hasStress = hasAny((b) => b?.stress_avg != null);
      const hasVo2 = hasAny((b) => b?.vo2_max != null);
      const hasBb = hasAny((b) => b?.body_battery_max != null || b?.raw_payload?.telemetry_extra?.bb_current != null);

      if (hasAny((b) => b?.endurance_score != null)) caps.endurance_score = true;
      else if (bios.length >= 3 && !saved.endurance_score) caps.endurance_score = false;

      if (hasFloors) caps.floors = true;
      else if (bios.length >= 3 && saved.floors === false) caps.floors = false;

      if (hasHrv) caps.hrv = true;
      if (hasSkinTemp) caps.skin_temp = true;
      if (hasSpo2) caps.spo2 = true;
      if (hasVo2) caps.vo2_max = true;
      if (hasResp) caps.respiration = true;
      if (hasStress) caps.stress = true;
      if (hasAny((b) => b?.fitness_age != null || b?.raw_payload?.telemetry_extra?.fitness_age_detail?.current_age != null)) {
        caps.fitness_age = true;
      }
      if (hasBb) caps.body_battery = true;

      if (isHcBrand && bios.length >= 5) {
        if (!hasFloors && overrides.floors !== true) caps.floors = false;
        if (!hasHrv && overrides.hrv !== true) caps.hrv = false;
        if (!hasSkinTemp && overrides.skin_temp !== true) caps.skin_temp = false;
        if (!hasSpo2 && overrides.spo2 !== true) caps.spo2 = false;
        if (!hasResp && overrides.respiration !== true) caps.respiration = false;
        if (!hasStress && overrides.stress !== true) caps.stress = false;
        if (!hasBb && overrides.body_battery !== true) caps.body_battery = false;
      }
      if (isHcBrand && bios.length >= 10 && !hasVo2 && overrides.vo2_max !== true) {
        caps.vo2_max = false;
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

  // v151 — İlk giriş anketinden ana ekran düzeni. Anket yoksa odak moduna göre eski davranış.
  // Dönüş: { mode, label, shortLabel, vitalKeys, orders, goals, survey } (orders: 10'un katları; hedef kartı 15)
  const SURVEY_GOALS = ["fitness", "running", "weight", "sleep", "stress", "health"];
  function deriveFocusFromSurvey(sv) {
    const goals = Array.isArray(sv?.goals) ? sv.goals.filter((g) => SURVEY_GOALS.includes(g)) : [];
    const first = goals[0];
    const lowFreq = sv?.freq === "0-1";
    if (first === "running") return "sport";
    if (first === "fitness") return lowFreq ? "daily" : "sport";
    if (first === "weight") return sv?.freq === "4-5" || sv?.freq === "6+" ? "sport" : "daily";
    if (first === "sleep" || first === "stress" || first === "health") return "health";
    return null;
  }

  function getHomeProfile(settings) {
    const sv = settings?.onboarding_survey && typeof settings.onboarding_survey === "object" ? settings.onboarding_survey : null;
    const base = getFocusProfile(settings?.focus_mode);
    const goals = sv && Array.isArray(sv.goals) ? sv.goals.filter((g) => SURVEY_GOALS.includes(g)).slice(0, 2) : [];
    if (!goals.length) {
      const o = base.orders;
      return {
        ...base,
        goals: [],
        survey: sv,
        orders: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v * 10])),
      };
    }
    const LAYOUTS = {
      running: { vitals: ["hrv", "sleep", "hr", "bb"], order: ["readiness", "biometrics", "weather", "immunity", "cycle", "lab"] },
      fitness: { vitals: ["sleep", "bb", "hrv", "today_live"], order: ["readiness", "biometrics", "weather", "immunity", "cycle", "lab"] },
      weight: { vitals: ["today_live", "sleep", "hr", "stress"], order: ["readiness", "biometrics", "weather", "cycle", "immunity", "lab"] },
      sleep: { vitals: ["sleep", "hrv", "hr", "bb"], order: ["readiness", "biometrics", "immunity", "cycle", "weather", "lab"] },
      stress: { vitals: ["stress", "hrv", "sleep", "bb"], order: ["readiness", "biometrics", "immunity", "cycle", "weather", "lab"] },
      health: { vitals: ["hr", "sleep", "hrv", "resp_spo2"], order: ["readiness", "immunity", "cycle", "biometrics", "lab", "weather"] },
    };
    const primary = LAYOUTS[goals[0]];
    const secondary = goals[1] ? LAYOUTS[goals[1]] : null;
    // Metrikler: birincil hedefin ilk 3'ü + ikincil hedeften eksik kalanlar
    const vitalKeys = [];
    [...primary.vitals.slice(0, 3), ...(secondary ? secondary.vitals : []), ...primary.vitals].forEach((k) => {
      if (!vitalKeys.includes(k)) vitalKeys.push(k);
    });
    const orders = {};
    primary.order.forEach((key, i) => (orders[key] = (i + 1) * 10));
    const tracking = Array.isArray(sv.tracking) ? sv.tracking : [];
    if (settings?.gender === "female" && tracking.includes("cycle")) orders.cycle = 12;
    if (tracking.includes("labs") && orders.lab > 40) orders.lab = 40;
    // Anket kaydı focus_mode'u türetilen değere yazar; kullanıcı Ayarlar'dan değiştirirse o geçerli olur
    const mode = settings?.focus_mode || deriveFocusFromSurvey(sv) || base.mode;
    const prof = getFocusProfile(mode);
    return { ...prof, vitalKeys, orders, goals, survey: sv };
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
    // [id, ad, başlangıç ay, gün, aralık etiketi, SVG figür path (keçi, aslan, balık…)]
    ["capricorn", "Oğlak", 12, 22, "22 Ara – 19 Oca", "M10 7.6C9.4 4.6 7.4 2.8 4.4 2.8M14 7.6c.6-3 2.6-4.8 5.6-4.8M9.6 7.8c1.5-.8 3.3-.8 4.8 0l-.6 7.4c-.3 2.1-1 3.2-1.8 3.2s-1.5-1.1-1.8-3.2ZM9.7 9.2l-3.9 1.2 3.7 1.3M14.3 9.2l3.9 1.2-3.7 1.3M11 18.2l1 3.2 1-3.2M10.9 11.4h.01M13.1 11.4h.01"],
    ["sagittarius", "Yay", 11, 22, "22 Kas – 21 Ara", "M7 3c8 4 8 14 0 18M7 3 4 12l3 9M4 12h17M18 9.5l3 2.5-3 2.5M4 12l-1.6-1.6M4 12l-1.6 1.6"],
    ["scorpio", "Akrep", 10, 23, "23 Eki – 21 Kas", "M14.4 16c0 1.3-2 2.4-4.4 2.4S5.6 17.3 5.6 16s2-2.4 4.4-2.4 4.4 1.1 4.4 2.4ZM14.2 15.2c3.6-1 5.6-4 4.8-7.6-.6-2.6-3.4-3.2-4.6-1.2M14.4 6.4l-1.6 1M5.8 15.4l-2.2-1.8M3.6 13.6c-1-1.8.4-2.8 1.4-2.4M3.6 13.6c.8-1.4 2-1.2 2.4-.2M7.2 18l-1.4 2M10 18.4l-.6 2.1M12.6 18l.8 2"],
    ["libra", "Terazi", 9, 23, "23 Eyl – 22 Eki", "M12 5v14.5M8.5 20h7M5 7h14M13 4.2a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM5 7l-2.3 6M5 7l2.3 6M2.4 13c.6 2 4.6 2 5.2 0ZM19 7l-2.3 6M19 7l2.3 6M16.4 13c.6 2 4.6 2 5.2 0Z"],
    ["virgo", "Başak", 8, 23, "23 Ağu – 22 Eyl", "M12 21.5V7.5M12 7.5c-1.3-1.6-1.3-3.4 0-5 1.3 1.6 1.3 3.4 0 5ZM12 11c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3ZM12 14.8c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3ZM12 18.6c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3Z"],
    ["leo", "Aslan", 7, 23, "23 Tem – 22 Ağu", "M13.64 3.8C12.82 1.91 10.36 1.26 8.31 2.16C9.79 2.49 10.52 3.31 10.77 4.37M11.18 5.03C8.72 3.8 5.69 4.37 4.21 6.67C5.77 6.34 7.08 6.59 8.06 7.49M10.36 7.65C7.49 7.08 4.46 8.47 3.39 11.26C4.87 10.52 6.26 10.44 7.57 10.93M10.2 10.61C7.33 10.85 4.87 12.82 4.46 15.69C5.69 14.62 7.08 14.13 8.47 14.21M10.61 13.39C8.15 14.62 6.67 16.92 6.92 19.71C7.82 18.31 9.13 17.41 10.61 17.17M12 16.1C10.61 17.9 10.2 20.2 11.02 22.5C11.59 21.02 12.57 19.95 13.89 19.46M14.46 16.92C14.3 18.89 15.2 20.69 16.92 21.76C16.84 20.28 16.35 19.13 15.44 18.31M11.18 6.42C12.82 4.99 15.28 4.78 16.92 5.81C18.15 6.59 19.22 8.06 20.04 9.54M20.04 9.54C20.61 10.52 20.36 11.34 19.54 11.59L18.4 11.84M18.4 11.84C18.72 12.66 18.4 13.56 17.49 13.8M17.49 13.8C17.49 15.03 16.76 16.1 15.44 16.51M15.44 16.51C14.05 16.92 12.66 16.67 11.59 15.85M11.84 6.18C11.51 4.62 12.41 3.72 13.56 3.96C13.89 4.95 13.56 5.77 12.82 6.26M15.77 8.15L15.78 8.15"],
    ["cancer", "Yengeç", 6, 21, "21 Haz – 22 Tem", "M17 14.6c0 1.9-2.2 3.3-5 3.3s-5-1.4-5-3.3 2.2-3.3 5-3.3 5 1.4 5 3.3ZM8.2 12.4c-1.8-.6-2.4-1.8-2.2-3.4M6 9c-2-.4-2.4-2.4-1.6-4M6 9c1.4-1 1.6-2.4.6-3.6M15.8 12.4c1.8-.6 2.4-1.8 2.2-3.4M18 9c2-.4 2.4-2.4 1.6-4M18 9c-1.4-1-1.6-2.4-.6-3.6M10.6 11.4V9.6M13.4 11.4V9.6M7.6 16l-3 1.8M8.4 17.4l-2 2.4M16.4 16l3 1.8M15.6 17.4l2 2.4"],
    ["gemini", "İkizler", 5, 21, "21 May – 20 Haz", "M10.7 6a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0ZM17.7 6a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0ZM5 20.5V14c0-2.4 1.6-3.8 3.5-3.8S12 11.6 12 14v6.5M12 14c0-2.4 1.6-3.8 3.5-3.8S19 11.6 19 14v6.5"],
    ["taurus", "Boğa", 4, 20, "20 Nis – 20 May", "M8.2 9.2c2.5-1.3 5.1-1.3 7.6 0L15 15c-.4 3.4-1.2 4.4-3 4.4S9.4 18.4 9 15ZM8.2 9.2C5.6 8.7 4 6.6 4.6 3.8M15.8 9.2c2.6-.5 4.2-2.6 3.6-5.4M8.4 10.8l-3 1 3.1 1.1M15.6 10.8l3 1-3.1 1.1M10.3 16.6c1.1-.8 2.3-.8 3.4 0M10.6 12.4h.01M13.4 12.4h.01"],
    ["aries", "Koç", 3, 21, "21 Mar – 19 Nis", "M9.4 9.6c1.6-1 3.6-1 5.2 0l-.7 6.4c-.4 2.6-3.4 2.6-3.8 0ZM9.4 9.6C7.4 6 3 6.6 3.4 10.2c.4 2.8 4 2.6 3.7.4M14.6 9.6c2-3.6 6.4-3 6 .6-.4 2.8-4 2.6-3.7.4M10.6 12.2h.01M13.4 12.2h.01M11.3 16.6h1.4"],
    ["pisces", "Balık", 2, 19, "19 Şub – 20 Mar", "M3.5 8c3.6-4.4 8.4-4.4 11.5 0-3.1 4.4-7.9 4.4-11.5 0ZM15 8l4.5-2.7v5.4ZM20.5 16c-3.6-4.4-8.4-4.4-11.5 0 3.1 4.4 7.9 4.4 11.5 0ZM9 16l-4.5-2.7v5.4ZM6.4 7.6h.01M17.6 15.6h.01"],
    ["aquarius", "Kova", 1, 20, "20 Oca – 18 Şub", "M7.4 4h4.4M8.2 4v2.4C6 7.6 5.1 10 5.5 12.8c.4 2.8 2 4.4 4.1 4.4s3.7-1.6 4.1-4.4c.4-2.8-.5-5.2-2.7-6.4V4M13.9 10.6c1.1-1 2.2-1 3.2 0s2.2 1 3.2 0M13.9 14.4c1.1-1 2.2-1 3.2 0s2.2 1 3.2 0M4 20.6c1.2-1.1 2.4-1.1 3.6 0s2.4 1.1 3.6 0 2.4-1.1 3.6 0 2.4 1.1 3.6 0"],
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

  // ── Metal paletleri: Pro = altın, Plus = gümüş (Temel planda burç gösterilmez) ──
  const ZODIAC_METALS = {
    gold: { hi: "#fff3cc", light: "#f3cf82", mid: "#d49a3f", dark: "#8a5618", deep: "#2e1c07", shade: "rgba(38,20,4,0.62)", sheen: "rgba(255,248,224,0.62)" },
    silver: { hi: "#ffffff", light: "#e9edf2", mid: "#b7c0cb", dark: "#6c7683", deep: "#1d2228", shade: "rgba(8,12,18,0.62)", sheen: "rgba(255,255,255,0.7)" },
  };

  function metalForTier(tier) {
    if (tier === "pro") return "gold";
    if (tier === "plus") return "silver";
    return null;
  }

  function ensureMetalDefs() {
    if (typeof document === "undefined" || document.getElementById("va-metal-defs")) return;
    const stops = (m) => {
      const c = ZODIAC_METALS[m];
      return {
        line: `<stop offset="0" stop-color="${c.hi}"/><stop offset="0.38" stop-color="${c.light}"/><stop offset="0.7" stop-color="${c.mid}"/><stop offset="1" stop-color="${c.dark}"/>`,
        rim: `<stop offset="0" stop-color="${c.hi}"/><stop offset="0.25" stop-color="${c.mid}"/><stop offset="0.5" stop-color="${c.dark}"/><stop offset="0.75" stop-color="${c.light}"/><stop offset="1" stop-color="${c.dark}"/>`,
        face: `<stop offset="0" stop-color="${c.mid}"/><stop offset="0.62" stop-color="${c.dark}"/><stop offset="1" stop-color="${c.deep}"/>`,
      };
    };
    let defs = "";
    Object.keys(ZODIAC_METALS).forEach((m) => {
      const st = stops(m);
      defs +=
        `<linearGradient id="va-${m}-line" gradientUnits="userSpaceOnUse" x1="0" y1="3" x2="0" y2="21">${st.line}</linearGradient>` +
        `<linearGradient id="va-${m}-line-lg" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="60">${st.line}</linearGradient>` +
        `<linearGradient id="va-${m}-rim" x1="0" y1="0" x2="1" y2="1">${st.rim}</linearGradient>` +
        `<radialGradient id="va-${m}-face" cx="0.38" cy="0.32" r="0.78">${st.face}</radialGradient>`;
    });
    const holder = document.createElement("div");
    holder.innerHTML = `<svg id="va-metal-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>${defs}<filter id="va-emboss" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0.6" dy="0.9" stdDeviation="0.5" flood-color="#000" flood-opacity="0.55"/></filter></defs></svg>`;
    document.body.appendChild(holder.firstChild);
  }

  // Rozet ikonu: gölge + metal gövde + parlama (dökme metal hissi)
  function zodiacSvg(sign, cls, metal) {
    if (!sign) return "";
    const m = ZODIAC_METALS[metal] ? metal : null;
    if (!m) {
      return `<svg class="${cls || "zodiac-glyph"}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${sign.path}"/></svg>`;
    }
    ensureMetalDefs();
    const c = ZODIAC_METALS[m];
    return `<svg class="${cls || "zodiac-glyph"} is-${m}" viewBox="0 0 24 24" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="${sign.path}" stroke="${c.shade}" stroke-width="2.5" transform="translate(0.45 0.65)"/><path d="${sign.path}" stroke="url(#va-${m}-line)" stroke-width="2"/><path d="${sign.path}" stroke="${c.sheen}" stroke-width="0.6" transform="translate(-0.3 -0.35)"/></svg>`;
  }

  // Kart için ayrıntılı mitolojik figürler (64 birimlik ızgara)
  const ZODIAC_DETAILED = {
    capricorn:
      "M22 14C20 8 23 3 30 3M25 15c0-5 3-8.5 8-9.5M22 14c-4 1-8 4-11 8-1 1.5 0 3 1.6 2.6l5-1.2 3 4M22 14c3 1.5 5 4.5 5 8M14 24.5l-1 5 3-2M26.5 17l5 1-4.5 2.2M19.5 19h.01M20.5 27c-1 4 0 7 3 9M27 22c4 2 8 6 10 11M23.5 36l-4 6-5 1M27 37l-1 7-4 3M23.5 36c4 4 10 5 15 4 8-1.6 14 2 15 8 1 5-3 9-8 8M37 33c6 1 12 3 16 8M45 56l-7 3 2-5-6-2 7-2M40 42c1 2 3 2 4 0M46 45c1 2 3 2 4 0M43 50c1 2 3 2 4 0",
    sagittarius:
      "M16 36c0-5 5-8 12-8h12c5 0 8 3 8 8 0 3-2 5-5 5H21c-3 0-5-2-5-5ZM42 41l2 8-2 6M38 41l-1 8 2 6M22 41l-3 8 2 6M26 41l1 8-2 6M16 34c-4 0-7 3-8 9M42 29l-1-11M44.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0ZM41.5 20l12-2M41.5 20l-4.5 1.5 2-4M55 5c5 6 5 18 0 25M55 5 39 17.5 55 30M39 17.5h21M57 15l3 2.5-3 2.5",
    aquarius:
      "M26.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM14 52l4-25c.6-4 2.4-7 4-7s3.6 3 4.2 7L30 52ZM25 25l7-8M30 10l8-4 6 6c2 3 1 7-2 9l-4 2c-3 1-6-1-7-4ZM44 12l3 2M46.5 16c2 6 3 12 2 20M50 16c3 7 4 14 3 21M28 56c2-2 4-2 6 0s4 2 6 0 4-2 6 0 4 2 6 0M32 61c2-2 4-2 6 0s4 2 6 0 4-2 6 0",
    virgo:
      "M34 11a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM26 10c-1 6-3 9-5 11M27 16c-3 3-4 8-4 12l-5 30h24l-5-30c0-4-1-9-4-12M24 28h12M28 33l-2 25M32 33l2 25M33 19l8 6M43 31l9-24M50 12c-2 0-3-2-3-4 2 0 3 2 3 4Zm0 0c1.5-1 3-.5 3.5 1.5-1.5 1-3 .5-3.5-1.5ZM48 17c-2 0-3-2-3-4 2 0 3 2 3 4Zm0 0c1.5-1 3-.5 3.5 1.5-1.5 1-3 .5-3.5-1.5ZM46 22c-2 0-3-2-3-4 2 0 3 2 3 4Zm0 0c1.5-1 3-.5 3.5 1.5-1.5 1-3 .5-3.5-1.5Z",
    gemini:
      "M28.5 11a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM44.5 11a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM17 50V28c0-5 3-9 7-9s7 4 7 9v22M33 50V28c0-5 3-9 7-9s7 4 7 9v22M21 50v10M27 50v10M37 50v10M43 50v10M17 29l-5 10M47 29l5 10M29 31h6",
    aries:
      "M29.0 24.5Q32.4 22.3 34.6 25.2Q38.7 24.2 39.2 27.3Q43.0 27.7 41.7 30.3Q44.5 32.0 41.7 33.7Q43.0 36.3 39.2 36.7Q38.7 39.8 34.6 38.8Q32.4 41.7 29.0 39.5Q25.6 41.7 23.4 38.8Q19.3 39.8 18.8 36.7Q15.0 36.3 16.3 33.7Q13.5 32.0 16.3 30.3Q15.0 27.7 18.8 27.3Q19.3 24.2 23.4 25.2Q25.6 22.3 29.0 24.5ZM41 27l4.5-6M45 20c1-3.5 5-5 8-3.5l4 5.5c1 1.8-.2 3.6-2 3.4l-5-.6-4.5-3ZM51 20h.01M47 18c-1-6.5-9-8-12-3-2.6 4.4.8 9.6 5.6 8.6 3.6-.8 4.4-4.8 1.8-6.6M39 38.5l5 3 3 5M35.5 39.5l3 6-1 5M20 38.5l-3 8 1 9M25.5 39.5l1 8-2 8M16.5 55.5h3M21.5 55.5h3M15.5 30c-2.5-.5-4 1-3.5 3M8 58.5h24",
    taurus:
      "M24 14C18 13 14 9 14 3M40 14c6-1 10-5 10-11M24 13c5-2 11-2 16 0l-1.5 11c-.5 4-3 6-6.5 6s-6-2-6.5-6ZM24 15l-5 1.5 4.5 2M40 15l5 1.5-4.5 2M28 19h.01M36 19h.01M28.5 26c2-1 5-1 7 0M30.5 29.5c0 2 3 2 3 0M26 29c-6 1-14 4-16 10l-1 10M38 29c6 1 14 4 16 10l1 10M21 38c3 3 7 3 11 0 4 3 8 3 11 0M32 41v14M27 45h10M27 50h10M14 41l2 14M50 41l-2 14M8 58h48",
    cancer:
      "M20 32c0-6 5-10 12-10s12 4 12 10c0 5-5 8-12 8s-12-3-12-8ZM24 29c2 2 4 2 6 0M34 29c2 2 4 2 6 0M28 34c2 1.5 6 1.5 8 0M29 22v-4M35 22v-4M29 17.5h.01M35 17.5h.01M21 28c-4-2-6-5-6-9M15 19c-5-1-7-6-5-11 3 2 5 5 5 8M15 19c2-3 2-7 0-10M43 28c4-2 6-5 6-9M49 19c5-1 7-6 5-11-3 2-5 5-5 8M49 19c-2-3-2-7 0-10M21 34l-7 3-3 5M22 37l-5 5-1 6M25 39l-3 6v6M43 34l7 3 3 5M42 37l5 5 1 6M39 39l3 6v6M12 57c8-3 32-3 40 0",
    leo:
      "M60.60 31.00L63.20 31.00M60.05 36.58L61.42 36.85M58.42 41.94L60.83 42.94M55.78 46.89L56.94 47.67M52.22 51.22L54.06 53.06M47.89 54.78L48.67 55.94M42.94 57.42L43.94 59.83M37.58 59.05L37.85 60.42M32.00 59.60L32.00 62.20M26.42 59.05L26.15 60.42M21.06 57.42L20.06 59.83M16.11 54.78L15.33 55.94M11.78 51.22L9.94 53.06M8.22 46.89L7.06 47.67M5.58 41.94L3.17 42.94M3.95 36.58L2.58 36.85M3.40 31.00L0.80 31.00M3.95 25.42L2.58 25.15M5.58 20.06L3.17 19.06M8.22 15.11L7.06 14.33M11.78 10.78L9.94 8.94M16.11 7.22L15.33 6.06M21.06 4.58L20.06 2.17M26.42 2.95L26.15 1.58M32.00 2.40L32.00 -0.20M37.58 2.95L37.85 1.58M42.94 4.58L43.94 2.17M47.89 7.22L48.67 6.06M52.22 10.78L54.06 8.94M55.78 15.11L56.94 14.33M58.42 20.06L60.83 19.06M60.05 25.42L61.42 25.15M36 10.6C34 6 28 4.4 23 6.6C26.6 7.4 28.4 9.4 29 12M30 13.6C24 10.6 16.6 12 13 17.6C16.8 16.8 20 17.4 22.4 19.6M28 20C21 18.6 13.6 22 11 28.8C14.6 27 18 26.8 21.2 28M27.6 27.2C20.6 27.8 14.6 32.6 13.6 39.6C16.6 37 20 35.8 23.4 36M28.6 34C22.6 37 19 42.6 19.6 49.4C21.8 46 25 43.8 28.6 43.2M32 40.6C28.6 45 27.6 50.6 29.6 56.2C31 52.6 33.4 50 36.6 48.8M38 42.6C37.6 47.4 39.8 51.8 44 54.4C43.8 50.8 42.6 48 40.4 46M31.6 18C27.8 18.2 24.6 20 22.8 23M30.4 25.6C26.6 27 24 29.8 23.2 33.4M31.4 33.4C28.4 35.8 26.8 39 27 42.6M35.6 42C34.4 44.6 34.4 47.4 35.6 50M30 17C34 13.5 40 13 44 15.5C47 17.4 49.6 21 51.6 24.6M51.6 24.6C53 27 52.4 29 50.4 29.6L47.6 30.2M49.2 26.8L50.8 27.6M47.6 30.2C48.4 32.2 47.6 34.4 45.4 35M45.4 35C43.6 35.2 42 34.6 41 33.4M45.4 35C45.4 38 43.6 40.6 40.4 41.6M40.4 41.6C37 42.6 33.6 42 31 40M41 33.4C38.6 31 38 28 39 25M38 18.6C40.4 17.4 43 17.4 45 18.4M31.6 16.4C30.8 12.6 33 10.4 35.8 11C36.6 13.4 35.8 15.4 34 16.6M38.6 21.4C40 20 42.4 19.8 43.8 21C42.4 22.2 40 22.4 38.6 21.4ZM41.4 21.1L41.41 21.1M46 31.6L46.01 31.6M48.2 31.2L48.21 31.2M44.6 33L44.61 33",
    libra:
      "M32 12v38M30 18l4 3M30 24l4 3M30 30l4 3M30 36l4 3M30 42l4 3M35 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM12 16c6-2 14-3 20-3s14 1 20 3M13 16 7 31M13 16l6 15M5 31c1 4.5 15 4.5 16 0ZM51 16l-6 15M51 16l6 15M43 31c1 4.5 15 4.5 16 0ZM24 50h16l4 6H20ZM16 58h32",
    scorpio:
      "M14 40c0-3 2-5 5-5h4v10h-4c-3 0-5-2-5-5ZM23 35h15v10H23ZM28 35v10M33 35v10M38 38c6-1 10-4 11-9 1-4 0-9-3-12-3-3-8-3-10 0M47 32l2 1M48.5 26h2M46.5 20l1.5-1.5M36 17c-2 1-2 4 0 5l-3 2M15 37l-5-4M15 43l-5 4M10 33c-3-1-4-4-2-6 2 1 3 3 2 6ZM10 33c-1-2 0-5 2-6M10 47c-3 1-4 4-2 6 2-1 3-3 2-6ZM10 47c-1 2 0 5 2 6M24 35l-2-5-3-2M28 35l-1-6-3-2M32 35l1-6-2-3M36 35l2-5 2-2M24 45l-2 5-3 2M28 45l-1 6-3 2M32 45l1 6-2 3M36 45l2 5 2 2M17.5 38.5h.01M17.5 41.5h.01",
    pisces:
      "M10 20C16 13 28 11 38 16C41 17.5 43 19.5 44 21C38 25 26 27 16 23C13 22 11 21 10 20ZM44 21L51 15L51 29ZM15 19.5L15.01 19.5M19 16C18 18 18 21 19 23M25 17C26 19 26 21 25 23M31 17C32 19 32 21 31 23M37 18C38 19.5 38 21 37 22.5M27 14L31 9L34 14.5M28 25.5L30 29L33 26M54 44C48 37 36 35 26 40C23 41.5 21 43.5 20 45C26 49 38 51 48 47C51 46 53 45 54 44ZM20 45L13 39L13 53ZM49 43.5L48.99 43.5M45 40C46 42 46 45 45 47M39 41C38 43 38 45 39 47M33 41C32 43 32 45 33 47M27 42C26 43.5 26 45 27 46.5M37 38L33 33L30 38.5M36 49.5L34 53L31 50M10 21c-4 8 2 12 10 12h24c8 0 14 4 10 11M12 59c3-2 6-2 9 0s6 2 9 0 6-2 9 0 6 2 9 0 6-2 9 0",
  };

  // Kart madalyonu: kenar halkası, kabartma zemin, metal figür ve çevre yazısı
  function zodiacMedallionSvg(sign, metal, opts) {
    if (!sign) return "";
    const m = ZODIAC_METALS[metal] ? metal : "gold";
    ensureMetalDefs();
    const c = ZODIAC_METALS[m];
    const uid = `vam-${Math.random().toString(36).slice(2, 8)}`;
    const detailed = ZODIAC_DETAILED[sign.id];
    const figPath = detailed || sign.path;
    // 64'lük ızgarayı 56 birime, 24'lük ızgarayı 50 birime oturt
    const scale = detailed ? 60 / 64 : 54 / 24;
    const off = detailed ? 20 : 23;
    const sw = detailed ? 2.1 : 1.35;
    const label = String((opts && opts.label) || sign.name).toLocaleUpperCase("tr-TR");
    const dots = Array.from({ length: 48 }, (_, i) => {
      const a = (i / 48) * Math.PI * 2;
      return `<circle cx="${(50 + Math.cos(a) * 40.5).toFixed(2)}" cy="${(50 + Math.sin(a) * 40.5).toFixed(2)}" r="0.55"/>`;
    }).join("");
    return `<svg class="zodiac-medallion is-${m}" viewBox="0 0 100 100" role="img" aria-label="${sign.name} madalyonu">
      <defs><path id="${uid}-arc" d="M 50 50 m -37 0 a 37 37 0 1 1 74 0"/></defs>
      <circle cx="50" cy="50" r="48.5" fill="url(#va-${m}-rim)"/>
      <circle cx="50" cy="50" r="48.5" fill="none" stroke="${c.deep}" stroke-opacity="0.6" stroke-width="0.8"/>
      <circle cx="50" cy="50" r="44" fill="url(#va-${m}-face)" stroke="${c.hi}" stroke-opacity="0.35" stroke-width="0.6"/>
      <g fill="${c.light}" fill-opacity="0.55">${dots}</g>
      <circle cx="50" cy="50" r="31.5" fill="none" stroke="${c.light}" stroke-opacity="0.28" stroke-width="0.5"/>
      <text font-family="'Barlow Condensed', sans-serif" font-size="6.2" font-weight="700" letter-spacing="1.6" fill="${c.hi}" fill-opacity="0.82"><textPath href="#${uid}-arc" startOffset="50%" text-anchor="middle">${label}</textPath></text>
      <g transform="translate(${off} ${off}) scale(${scale})" fill="none" stroke-linecap="round" stroke-linejoin="round" filter="url(#va-emboss)">
        <path d="${figPath}" stroke="url(#va-${m}-line${detailed ? "-lg" : ""})" stroke-width="${sw}"/>
        <path d="${figPath}" stroke="${c.sheen}" stroke-width="${(sw * 0.3).toFixed(2)}" transform="translate(-0.3 -0.35)"/>
      </g>
      <path d="M18 26a38 38 0 0 1 30-17" fill="none" stroke="#fff" stroke-opacity="0.32" stroke-width="1.2" stroke-linecap="round"/>
    </svg>`;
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

  // ── Doğum günü & yaş yardımcıları (İstanbul takvimi; 29 Şubat → artık olmayan yıllarda 28 Şubat) ──
  function istanbulTodayParts() {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const get = (t) => Number(parts.find((p) => p.type === t)?.value);
      return { y: get("year"), m: get("month"), d: get("day") };
    } catch (_) {
      const n = new Date();
      return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() };
    }
  }

  function birthdayInYear(bd, year) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const d = bd.m === 2 && bd.d === 29 && !leap ? 28 : bd.d;
    return { y: year, m: bd.m, d };
  }

  function isBirthdayToday(settings) {
    const bd = parseBirthDate(settings && settings.birth_date);
    if (!bd) return false;
    const t = istanbulTodayParts();
    const b = birthdayInYear(bd, t.y);
    return b.m === t.m && b.d === t.d;
  }

  function getAgeInfo(settings) {
    const bd = parseBirthDate(settings && settings.birth_date);
    if (!bd) return null;
    const t = istanbulTodayParts();
    const thisYear = birthdayInYear(bd, t.y);
    const passed = t.m > thisYear.m || (t.m === thisYear.m && t.d >= thisYear.d);
    const age = t.y - bd.y - (passed ? 0 : 1);
    const next = passed ? birthdayInYear(bd, t.y + 1) : thisYear;
    const toUtc = (p) => Date.UTC(p.y, p.m - 1, p.d);
    const isBirthday = thisYear.m === t.m && thisYear.d === t.d;
    const daysToNext = isBirthday ? 0 : Math.round((toUtc(next) - toUtc(t)) / 86400000);
    return { age, daysToNext, isBirthday };
  }

  window.GarminProfile = {
    CAPABILITY_PRESET_VERSION,
    DEVICE_CATALOG,
    getModelCapabilities,
    resolveEffectiveCapabilities,
    getFocusProfile,
    getHomeProfile,
    deriveFocusFromSurvey,
    getGenderBadge,
    getZodiacSign,
    getZodiacBadge,
    zodiacSvg,
    zodiacMedallionSvg,
    metalForTier,
    isBirthdayToday,
    getAgeInfo,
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
