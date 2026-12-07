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

  window.GarminProfile = {
    DEVICE_CATALOG,
    getModelCapabilities,
    resolveEffectiveCapabilities,
    getFocusProfile,
    getGenderBadge,
  };
})();
