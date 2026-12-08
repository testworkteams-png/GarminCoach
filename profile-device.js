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
    // [id, ad, başlangıç ay, gün, aralık etiketi, SVG figür path (keçi, aslan, balık…)]
    ["capricorn", "Oğlak", 12, 22, "22 Ara – 19 Oca", "M10 7.6C9.4 4.6 7.4 2.8 4.4 2.8M14 7.6c.6-3 2.6-4.8 5.6-4.8M9.6 7.8c1.5-.8 3.3-.8 4.8 0l-.6 7.4c-.3 2.1-1 3.2-1.8 3.2s-1.5-1.1-1.8-3.2ZM9.7 9.2l-3.9 1.2 3.7 1.3M14.3 9.2l3.9 1.2-3.7 1.3M11 18.2l1 3.2 1-3.2M10.9 11.4h.01M13.1 11.4h.01"],
    ["sagittarius", "Yay", 11, 22, "22 Kas – 21 Ara", "M7 3c8 4 8 14 0 18M7 3 4 12l3 9M4 12h17M18 9.5l3 2.5-3 2.5M4 12l-1.6-1.6M4 12l-1.6 1.6"],
    ["scorpio", "Akrep", 10, 23, "23 Eki – 21 Kas", "M14.4 16c0 1.3-2 2.4-4.4 2.4S5.6 17.3 5.6 16s2-2.4 4.4-2.4 4.4 1.1 4.4 2.4ZM14.2 15.2c3.6-1 5.6-4 4.8-7.6-.6-2.6-3.4-3.2-4.6-1.2M14.4 6.4l-1.6 1M5.8 15.4l-2.2-1.8M3.6 13.6c-1-1.8.4-2.8 1.4-2.4M3.6 13.6c.8-1.4 2-1.2 2.4-.2M7.2 18l-1.4 2M10 18.4l-.6 2.1M12.6 18l.8 2"],
    ["libra", "Terazi", 9, 23, "23 Eyl – 22 Eki", "M12 5v14.5M8.5 20h7M5 7h14M13 4.2a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM5 7l-2.3 6M5 7l2.3 6M2.4 13c.6 2 4.6 2 5.2 0ZM19 7l-2.3 6M19 7l2.3 6M16.4 13c.6 2 4.6 2 5.2 0Z"],
    ["virgo", "Başak", 8, 23, "23 Ağu – 22 Eyl", "M12 21.5V7.5M12 7.5c-1.3-1.6-1.3-3.4 0-5 1.3 1.6 1.3 3.4 0 5ZM12 11c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3ZM12 14.8c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3ZM12 18.6c-2.4.4-3.8-.8-4-3 2.4-.4 3.8.8 4 3Zm0 0c2.4.4 3.8-.8 4-3-2.4-.4-3.8.8-4 3Z"],
    ["leo", "Aslan", 7, 23, "23 Tem – 22 Ağu", "M12.0 4.9Q14.9 2.5 16.0 6.1Q19.7 5.6 18.7 9.2Q22.1 10.8 19.3 13.4Q21.3 16.5 17.6 17.1Q17.5 20.9 14.1 19.4Q12.0 22.5 9.9 19.4Q6.5 20.9 6.4 17.1Q2.7 16.5 4.7 13.4Q1.9 10.8 5.3 9.2Q4.3 5.6 8.0 6.1Q9.1 2.5 12.0 4.9ZM16.4 12.8a4.4 4.4 0 1 1-8.8 0a4.4 4.4 0 1 1 8.8 0ZM10.4 11.6h.01M13.6 11.6h.01M11.2 13.7h1.6l-.8.9ZM12 14.6v.7M10.9 15.9c.7.5 1.5.5 2.2 0"],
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
    DEVICE_CATALOG,
    getModelCapabilities,
    resolveEffectiveCapabilities,
    getFocusProfile,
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
