(function () {
  "use strict";

  const OVERRIDE_KEY = "garmincoach_theme_override_v1";
  const CALM_KEY = "garmincoach_theme_calm_v1";
  const BANNER_DISMISS_KEY = "garmincoach_theme_banner_dismiss_v1";
  const WEATHER_CACHE_KEY = "garmincoach_weather_theme_cache_v2";
  const WEATHER_TTL_MS = 20 * 60 * 1000;
  // v239 — Uygulama zemini: "auto" (telefonun açık/koyu ayarı), "dark", "light". Üst şerit her modda aynı kalır.
  const APPEARANCE_KEY = "vitalarc_appearance_v1";
  const LIGHT_SKY_ATMOS = new Set(["classic", "weather_sunny", "weather_cloudy", "weather_fog", "weather_rain", "weather_wind"]);
  const LIGHT_MQ = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

  // Resmi Diyanet İşleri Başkanlığı takvim tarihleri (1. gün başlangıç tarihleri; birden fazla Ramazan içeren yıllar dahil)
  const DIYANET_HOLIDAYS = {
    2025: { ramazan: ["2025-03-30"], kurban: ["2025-06-06"] },
    2026: { ramazan: ["2026-03-20"], kurban: ["2026-05-27"] },
    2027: { ramazan: ["2027-03-09"], kurban: ["2027-05-16"] },
    2028: { ramazan: ["2028-02-26"], kurban: ["2028-05-05"] },
    2029: { ramazan: ["2029-02-14"], kurban: ["2029-04-24"] },
    2030: { ramazan: ["2030-02-04"], kurban: ["2030-04-13"] },
    2031: { ramazan: ["2031-01-24"], kurban: ["2031-04-02"] },
    2032: { ramazan: ["2032-01-14"], kurban: ["2032-03-22"] },
    2033: { ramazan: ["2033-01-02", "2033-12-23"], kurban: ["2033-03-11"] },
    2034: { ramazan: ["2034-12-12"], kurban: ["2034-03-01"] },
    2035: { ramazan: ["2035-12-01"], kurban: ["2035-02-18"] },
  };

  const HIJRI_YEAR_CACHE = {};
  let HIJRI_FORMATTER = null;
  try {
    HIJRI_FORMATTER = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
      timeZone: "Europe/Istanbul",
      month: "numeric",
      day: "numeric",
    });
  } catch (_) {}

  const THEME_CATALOG = {
    classic: {
      id: "classic",
      category: "base",
      name: "Klasik Garmin Koyu",
      shortLabel: "Klasik Koyu",
      icon: "⚡",
      themeColor: "#131412",
      particles: "none",
      bannerTitle: "Klasik Performans Kokpiti",
      bannerDesc: "Yüksek kontrastlı standart gece kokpiti.",
    },
    ramazan: {
      id: "ramazan",
      category: "holiday",
      group: "Dini Bayram",
      name: "Ramazan Bayramı",
      shortLabel: "Ramazan Bayramı",
      icon: "🍬",
      themeColor: "#140b24",
      particles: "confetti",
      durationDays: 3,
      bannerTitle: "Ramazan Bayramınız Mübarek Olsun!",
      bannerDesc: "Şekerleme tadında, birlik ve beraberlik dolu huzurlu bir bayram dileriz.",
    },
    kurban: {
      id: "kurban",
      category: "holiday",
      group: "Dini Bayram",
      name: "Kurban Bayramı",
      shortLabel: "Kurban Bayramı",
      icon: "🌙",
      themeColor: "#061612",
      particles: "twinkle",
      durationDays: 4,
      bannerTitle: "Kurban Bayramınız Mübarek Olsun!",
      bannerDesc: "Paylaşma, dayanışma ve birlik beraberlik içinde bereketli bir bayram dileriz.",
    },
    cumhuriyet: {
      id: "cumhuriyet",
      category: "holiday",
      group: "Resmi Bayram",
      name: "Cumhuriyet Bayramı",
      shortLabel: "29 Ekim Cumhuriyet",
      icon: "🇹🇷",
      themeColor: "#16060b",
      particles: "confetti_red",
      durationDays: 1.5,
      bannerTitle: "29 Ekim Cumhuriyet Bayramı Kutlu Olsun!",
      bannerDesc: "Cumhuriyetimizin aydınlık ışığı ve büyük coşkusuyla nice yıllara.",
    },
    nisan23: {
      id: "nisan23",
      category: "holiday",
      group: "Resmi Bayram",
      name: "23 Nisan Çocuk Bayramı",
      shortLabel: "23 Nisan",
      icon: "🎈",
      themeColor: "#071529",
      particles: "confetti",
      durationDays: 1,
      bannerTitle: "23 Nisan Ulusal Egemenlik ve Çocuk Bayramı Kutlu Olsun!",
      bannerDesc: "Neşe, umut ve çocuk coşkusuyla dolu aydınlık bir gün.",
    },
    mayis19: {
      id: "mayis19",
      category: "holiday",
      group: "Resmi Bayram",
      name: "19 Mayıs Gençlik & Spor",
      shortLabel: "19 Mayıs Spor",
      icon: "🔥",
      themeColor: "#091128",
      particles: "spark",
      durationDays: 1,
      bannerTitle: "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı Kutlu Olsun!",
      bannerDesc: "Bugün gençlik enerjisi ve spor azmiyle sahalardayız!",
    },
    agustos30: {
      id: "agustos30",
      category: "holiday",
      group: "Resmi Bayram",
      name: "30 Ağustos Zafer Bayramı",
      shortLabel: "30 Ağustos Zafer",
      icon: "🏅",
      themeColor: "#14090d",
      particles: "confetti_gold",
      durationDays: 1,
      bannerTitle: "30 Ağustos Zafer Bayramı Kutlu Olsun!",
      bannerDesc: "Büyük zaferin gururu, azmi ve kararlılığıyla.",
    },
    kasim10: {
      id: "kasim10",
      category: "holiday",
      group: "Anma Günü",
      name: "10 Kasım Atatürk'ü Anma",
      shortLabel: "10 Kasım",
      icon: "🕯️",
      themeColor: "#0a0c10",
      particles: "none",
      durationDays: 1,
      bannerTitle: "10 Kasım Atatürk'ü Anma Günü",
      bannerDesc: "Gazi Mustafa Kemal Atatürk'ü derin saygı, sevgi ve özlemle anıyoruz.",
    },
    yilbasi: {
      id: "yilbasi",
      category: "holiday",
      group: "Özel Gün",
      name: "Yılbaşı Kış Huzuru",
      shortLabel: "Yılbaşı",
      icon: "❄️",
      themeColor: "#061224",
      particles: "snow",
      durationDays: 3,
      bannerTitle: "Mutlu ve Huzurlu Yıllar!",
      bannerDesc: "Karlı kış gecesinin sakinliğinde sağlıklı, güçlü bir yeni yıl dileriz.",
    },
    dogum_gunu: {
      id: "dogum_gunu",
      category: "holiday",
      group: "Kişisel",
      name: "Doğum Günü",
      shortLabel: "Doğum Günü",
      icon: "🎂",
      themeColor: "#1a130a",
      particles: "none",
      durationDays: 1,
      bannerTitle: "İyi ki doğdun!",
      bannerDesc: "Yeni yaşın sağlık, güç ve huzur getirsin.",
    },
    halloween: {
      id: "halloween",
      category: "holiday",
      group: "Özel Gün",
      name: "Cadılar Bayramı",
      shortLabel: "Cadılar Bayramı",
      icon: "🎃",
      themeColor: "#12071f",
      particles: "halloween",
      durationDays: 2,
      bannerTitle: "Mutlu Cadılar Bayramı!",
      bannerDesc: "Eğlenceli gece koşularında nabzı koruyup balkabaklarını geride bırak!",
    },
    weather_sunny: {
      id: "weather_sunny",
      category: "weather",
      name: "Güneşli · Gün Işığı Modu",
      shortLabel: "Güneşli (Yüksek Kontrast)",
      icon: "☀️",
      themeColor: "#f1f2ee",
      particles: "none",
    },
    weather_night: {
      id: "weather_night",
      category: "weather",
      name: "Açık Yıldızlı Gece",
      shortLabel: "Açık Gece",
      icon: "✨",
      themeColor: "#030714",
      particles: "twinkle",
    },
    weather_cloudy: {
      id: "weather_cloudy",
      category: "weather",
      name: "Kapalı & Bulutlu Mat",
      shortLabel: "Bulutlu",
      icon: "☁️",
      themeColor: "#121822",
      particles: "none",
    },
    weather_fog: {
      id: "weather_fog",
      category: "weather",
      name: "Sisli & Puslu",
      shortLabel: "Sisli",
      icon: "🌫️",
      themeColor: "#141920",
      particles: "none",
    },
    weather_rain: {
      id: "weather_rain",
      category: "weather",
      name: "Yağmurlu Petrol",
      shortLabel: "Yağmurlu",
      icon: "🌧️",
      themeColor: "#04121c",
      particles: "rain",
    },
    weather_storm: {
      id: "weather_storm",
      category: "weather",
      name: "Sağanak & Fırtına",
      shortLabel: "Fırtına",
      icon: "⛈️",
      themeColor: "#0a101c",
      particles: "rain",
    },
    weather_snow: {
      id: "weather_snow",
      category: "weather",
      name: "Karlı Buz Kristali",
      shortLabel: "Karlı",
      icon: "🌨️",
      themeColor: "#081526",
      particles: "snow",
    },
    weather_wind: {
      id: "weather_wind",
      category: "weather",
      name: "Rüzgarlı Dinamik",
      shortLabel: "Rüzgarlı",
      icon: "💨",
      themeColor: "#071821",
      particles: "wind",
    },
  };

  const RIBBON_ATMO_ICONS = {
    weather_snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="4.2" y1="7.5" x2="19.8" y2="16.5"/><line x1="19.8" y1="7.5" x2="4.2" y2="16.5"/><polyline points="9.5 5 12 7.5 14.5 5"/><polyline points="9.5 19 12 16.5 14.5 19"/></svg>',
    weather_rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 15H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 8a3.5 3.5 0 0 1 .3 7z"/><line x1="9" y1="18" x2="8" y2="21"/><line x1="13" y1="18" x2="12" y2="21"/><line x1="17" y1="18" x2="16" y2="21"/></svg>',
    weather_storm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 15H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 8a3.5 3.5 0 0 1 .3 7z"/><polyline points="13 15 10.5 19 13.5 19 11.5 22.5"/></svg>',
    weather_cloudy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 18H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 11a3.5 3.5 0 0 1 .3 7z"/></svg>',
    weather_fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 13H7.5a3.5 3.5 0 0 1-.4-6.98 4.8 4.8 0 0 1 9.35.98A3 3 0 0 1 17 13z"/><line x1="5" y1="16.5" x2="19" y2="16.5"/><line x1="7" y1="20" x2="17" y2="20"/></svg>',
    weather_wind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M12.59 19.41A2 2 0 1 0 14 16H2"/><path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"/></svg>',
    weather_sunny: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.5"/><line x1="4.9" y1="4.9" x2="6.7" y2="6.7"/><line x1="17.3" y1="17.3" x2="19.1" y2="19.1"/><line x1="2.5" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.5" y2="12"/><line x1="4.9" y1="19.1" x2="6.7" y2="17.3"/><line x1="17.3" y1="6.7" x2="19.1" y2="4.9"/></svg>',
    weather_night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/><path d="M17.5 4.5v2"/><path d="M16.5 5.5h2"/></svg>',
    dogum_gunu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21h16M5 21v-7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7"/><path d="M5 16c1.2 1 2.4 1 3.5 0s2.3-1 3.5 0 2.3 1 3.5 0 2.3-1 3.5 0"/><path d="M12 12V8.5"/><path d="M12 6.5c-.9-.8-.9-2 0-3.5.9 1.5.9 2.7 0 3.5Z"/></svg>',
    holiday: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 14.6 8.5 20.6 9.3 16.2 13.5 17.3 19.5 12 16.6 6.7 19.5 7.8 13.5 3.4 9.3 9.4 8.5 12 3"/></svg>',
    classic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 20 9 4 6 12 2 12"/></svg>',
  };

  const PREVIEW_WEATHER_LABELS = {
    weather_snow: "Kar yağışlı",
    weather_rain: "Yağmurlu",
    weather_storm: "Sağanak & Fırtına",
    weather_cloudy: "Bulutlu",
    weather_fog: "Sisli",
    weather_wind: "Rüzgarlı",
    weather_sunny: "Açık güneşli",
    weather_night: "Açık gece",
  };

  function getRibbonAtmoIconSvg(themeId, fallbackWeatherThemeId) {
    if (RIBBON_ATMO_ICONS[themeId]) return RIBBON_ATMO_ICONS[themeId];
    if (fallbackWeatherThemeId && RIBBON_ATMO_ICONS[fallbackWeatherThemeId]) {
      return RIBBON_ATMO_ICONS[fallbackWeatherThemeId];
    }
    if (themeId && themeId !== "classic") return RIBBON_ATMO_ICONS.holiday;
    return RIBBON_ATMO_ICONS.classic;
  }

  function updateRibbonAtmosphere(active, overrideMode, weather) {
    if (typeof document === "undefined") return;
    const ribbon = document.getElementById("telemetry-ribbon");
    if (ribbon) {
      ribbon.dataset.atmo = active.id || "classic";
      // v239 — Açık temada gündüz gökyüzleri açık zemine geçer; diğer sahneler koyu kalır.
      ribbon.classList.toggle("va-ribbon-dark", !LIGHT_SKY_ATMOS.has(active.id || "classic"));
    }

    const liveWeather = resolveWeatherTheme(weather);
    const isManualWeather = typeof overrideMode === "string" && overrideMode.startsWith("weather_");
    const isHoliday = active.category === "holiday";

    const icEl = document.getElementById("ribbon-weather-ic");
    if (icEl) {
      icEl.innerHTML = getRibbonAtmoIconSvg(active.id, liveWeather ? liveWeather.id : null);
    }

    const condEl = document.getElementById("ribbon-weather-cond");
    if (condEl) {
      let condText = "";
      if (isManualWeather) {
        condText = PREVIEW_WEATHER_LABELS[overrideMode] || active.shortLabel;
      } else if (weather && weather.weather_code != null) {
        const wCode = Number(weather.weather_code);
        const isDay = weather.is_day != null ? Number(weather.is_day) === 1 : true;
        const wind = Number(weather.wind_kmh ?? weather.wind_speed_10m ?? 0);
        const wmo = describeWmoCodeTr(wCode, isDay);
        if (wind >= 25 && !((wCode >= 51 && wCode <= 86) || wCode >= 95)) {
          condText = `${wmo} · Rüzgarlı`;
        } else {
          condText = wmo;
        }
      } else if (overrideMode === "classic") {
        condText = "Sade görünüm";
      } else if (condEl.dataset.garminCond) {
        condText = condEl.dataset.garminCond;
      } else {
        condText = isHoliday ? "Canlı hava bekleniyor" : "Açık";
      }
      condEl.textContent = condText;
    }

    const tempEl = document.getElementById("ribbon-weather-temp");
    if (tempEl && weather?.temp_c != null) {
      const hasGarmin = tempEl.dataset.source === "garmin";
      const curText = tempEl.textContent;
      if (!hasGarmin || curText === "--°" || !curText) {
        tempEl.textContent = `${Math.round(Number(weather.temp_c))}°`;
        if (!hasGarmin) tempEl.dataset.source = "live";
      }
    }

    const metaEl = document.getElementById("ribbon-weather-meta");
    if (metaEl && weather) {
      const hasGarmin = metaEl.dataset.source === "garmin";
      const curMeta = metaEl.textContent;
      if (!hasGarmin || curMeta === "--" || !curMeta) {
        const parts = [];
        if (weather.feels_like_c != null) parts.push(`Hiss. ${Math.round(Number(weather.feels_like_c))}°`);
        if (weather.wind_kmh != null) parts.push(`${Math.round(Number(weather.wind_kmh))} km/s`);
        if (weather.humidity != null) parts.push(`%${Math.round(Number(weather.humidity))} nem`);
        if (parts.length > 0) {
          metaEl.textContent = parts.join(" · ");
          if (!hasGarmin) metaEl.dataset.source = "live";
        }
      }
    }

    const holEl = document.getElementById("ribbon-holiday-tag");
    if (holEl) {
      if (isHoliday) {
        holEl.textContent = active.badgeLabel || active.shortLabel;
        holEl.classList.remove("hidden");
      } else {
        holEl.textContent = "";
        holEl.classList.add("hidden");
      }
    }
  }

  class RibbonAtmoStage {
    constructor(canvasId = "ribbon-weather-canvas") {
      this.canvasId = canvasId;
      this.canvas = null;
      this.ctx = null;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.mode = "classic";
      this.atmoId = "classic";
      this.calm = false;
      this.light = false;
      this.weatherCtx = { weather_code: null, is_day: 1, wind_kmh: 0 };
      this.sprites = null;
      this.rafId = null;
      this.lastTs = 0;
      this.elapsed = 0;
      this.entities = [];
      this.splashes = [];
      this.ripples = [];
      this.stormClouds = [];
      this.flashAlpha = 0;
      this.flashDouble = false;
      this.nextFlashAt = 7;
      this.shootingStar = null;
      this.nextShootAt = 8;
      this.resizeObs = null;
      this.bound = false;
    }

    makeOffscreen(w, h, drawFn) {
      if (typeof document === "undefined") return null;
      const c = document.createElement("canvas");
      const scale = Math.min(this.dpr || 1, 2);
      c.width = Math.max(1, Math.round(w * scale));
      c.height = Math.max(1, Math.round(h * scale));
      const g = c.getContext("2d");
      if (g) {
        g.setTransform(scale, 0, 0, scale, 0, 0);
        drawFn(g, w, h);
      }
      return c;
    }

    ensureSprites() {
      if (this.sprites || typeof document === "undefined") return;
      const buildSnowOrb = (rgb) =>
        this.makeOffscreen(32, 32, (g) => {
          const rad = g.createRadialGradient(16, 16, 0, 16, 16, 15);
          rad.addColorStop(0, `rgba(${rgb}, 0.98)`);
          rad.addColorStop(0.32, `rgba(${rgb}, 0.72)`);
          rad.addColorStop(0.7, `rgba(${rgb}, 0.18)`);
          rad.addColorStop(1, `rgba(${rgb}, 0)`);
          g.fillStyle = rad;
          g.beginPath();
          g.arc(16, 16, 15, 0, Math.PI * 2);
          g.fill();
        });

      const buildSnowCrystal = (rgb) =>
        this.makeOffscreen(40, 40, (g) => {
          const halo = g.createRadialGradient(20, 20, 0, 20, 20, 19);
          halo.addColorStop(0, `rgba(${rgb}, 0.42)`);
          halo.addColorStop(0.45, `rgba(${rgb}, 0.12)`);
          halo.addColorStop(1, `rgba(${rgb}, 0)`);
          g.fillStyle = halo;
          g.beginPath();
          g.arc(20, 20, 19, 0, Math.PI * 2);
          g.fill();

          g.save();
          g.translate(20, 20);
          g.strokeStyle = `rgba(${rgb}, 0.95)`;
          g.lineCap = "round";
          g.lineWidth = 1.25;
          for (let i = 0; i < 6; i++) {
            g.save();
            g.rotate((i * Math.PI) / 3);
            g.beginPath();
            g.moveTo(0, 0);
            g.lineTo(0, -13);
            g.moveTo(0, -7);
            g.lineTo(-3.2, -10.2);
            g.moveTo(0, -7);
            g.lineTo(3.2, -10.2);
            g.stroke();
            g.restore();
          }
          g.fillStyle = `rgba(255,255,255,0.98)`;
          g.beginPath();
          g.arc(0, 0, 1.6, 0, Math.PI * 2);
          g.fill();
          g.restore();
        });

      const buildCloud = (coreRgb, edgeRgb) =>
        this.makeOffscreen(128, 72, (g) => {
          const rad = g.createRadialGradient(64, 34, 4, 64, 36, 58);
          rad.addColorStop(0, `rgba(${coreRgb}, 0.92)`);
          rad.addColorStop(0.48, `rgba(${edgeRgb}, 0.56)`);
          rad.addColorStop(0.82, `rgba(${edgeRgb}, 0.16)`);
          rad.addColorStop(1, `rgba(${edgeRgb}, 0)`);
          g.save();
          g.translate(64, 36);
          g.scale(1, 0.56);
          g.translate(-64, -36);
          g.fillStyle = rad;
          g.beginPath();
          g.arc(64, 36, 58, 0, Math.PI * 2);
          g.fill();
          g.restore();
        });

      const buildMist = (rgb) =>
        this.makeOffscreen(160, 48, (g) => {
          const hg = g.createLinearGradient(0, 24, 160, 24);
          hg.addColorStop(0, `rgba(${rgb}, 0)`);
          hg.addColorStop(0.28, `rgba(${rgb}, 0.72)`);
          hg.addColorStop(0.5, `rgba(${rgb}, 0.95)`);
          hg.addColorStop(0.72, `rgba(${rgb}, 0.72)`);
          hg.addColorStop(1, `rgba(${rgb}, 0)`);
          g.fillStyle = hg;
          g.fillRect(0, 8, 160, 32);

          const vg = g.createLinearGradient(0, 0, 0, 48);
          vg.addColorStop(0, "rgba(0,0,0,1)");
          vg.addColorStop(0.32, "rgba(0,0,0,0)");
          vg.addColorStop(0.68, "rgba(0,0,0,0)");
          vg.addColorStop(1, "rgba(0,0,0,1)");
          g.globalCompositeOperation = "destination-out";
          g.fillStyle = vg;
          g.fillRect(0, 0, 160, 48);
          g.globalCompositeOperation = "source-over";
        });

      const buildBokeh = (rgb) =>
        this.makeOffscreen(24, 24, (g) => {
          const rad = g.createRadialGradient(12, 12, 0, 12, 12, 11);
          rad.addColorStop(0, `rgba(${rgb}, 0.96)`);
          rad.addColorStop(0.35, `rgba(${rgb}, 0.55)`);
          rad.addColorStop(1, `rgba(${rgb}, 0)`);
          g.fillStyle = rad;
          g.beginPath();
          g.arc(12, 12, 11, 0, Math.PI * 2);
          g.fill();
        });

      this.sprites = {
        snowOrb: buildSnowOrb("238,247,255"),
        snowOrbGold: buildSnowOrb("246,214,142"),
        snowCrystal: buildSnowCrystal("232,245,255"),
        snowCrystalGold: buildSnowCrystal("246,214,142"),
        cloudLight: buildCloud("232,239,246", "196,208,220"),
        cloudDark: buildCloud("154,168,184", "114,128,146"),
        mistBand: buildMist("216,226,232"),
        mistViolet: buildMist("174,142,216"),
        bokehAmber: buildBokeh("238,184,96"),
        bokehCrimson: buildBokeh("226,96,90"),
        bokehViolet: buildBokeh("182,142,232"),
        bokehStar: buildBokeh("244,246,240"),
      };
    }

    isOvercast() {
      const code = this.weatherCtx ? this.weatherCtx.weather_code : null;
      return code == null || !Number.isFinite(code) || code >= 3;
    }

    getCumulusSprites(overcast) {
      const key = `${overcast ? "o" : "p"}-${this.dpr || 1}`;
      if (!this.cumulusCache) this.cumulusCache = {};
      if (this.cumulusCache[key]) return this.cumulusCache[key];
      const core = overcast ? "182,193,208" : "226,233,242";
      const base = overcast ? "46,54,68" : "70,82,100";
      const list = [];
      for (let v = 0; v < 6; v++) {
        let seed = 17 + v * 131 + (overcast ? 7 : 0);
        const rnd = () => {
          seed = (seed * 9301 + 49297) % 233280;
          return seed / 233280;
        };
        const sw = 220;
        const sh = 110;
        const img = this.makeOffscreen(sw, sh, (g) => {
          const baseY = sh * 0.74;
          const puffs = [];
          const baseCount = 7 + Math.floor(rnd() * 3);
          for (let i = 0; i < baseCount; i++) {
            const r = 24 + rnd() * 10;
            puffs.push({ x: 36 + (i / (baseCount - 1)) * (sw - 72) + (rnd() - 0.5) * 12, y: baseY - r * 0.42, r });
          }
          const topCount = 4 + Math.floor(rnd() * 3);
          for (let i = 0; i < topCount; i++) {
            const r = 26 + rnd() * 14;
            puffs.push({ x: sw * 0.22 + rnd() * sw * 0.56, y: baseY - r * 0.78 - rnd() * 8, r });
          }
          for (const p of puffs) {
            const rad = g.createRadialGradient(p.x - p.r * 0.22, p.y - p.r * 0.3, p.r * 0.08, p.x, p.y, p.r);
            rad.addColorStop(0, `rgba(${core}, 0.72)`);
            rad.addColorStop(0.45, `rgba(${core}, 0.48)`);
            rad.addColorStop(0.8, `rgba(${core}, 0.14)`);
            rad.addColorStop(1, `rgba(${core}, 0)`);
            g.fillStyle = rad;
            g.beginPath();
            g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            g.fill();
          }
          // Hacim: üstte ışık, altta koyu taban
          g.globalCompositeOperation = "source-atop";
          const shade = g.createLinearGradient(0, 0, 0, sh);
          shade.addColorStop(0, "rgba(255,255,255,0.30)");
          shade.addColorStop(0.42, "rgba(255,255,255,0)");
          shade.addColorStop(0.62, `rgba(${base}, 0.10)`);
          shade.addColorStop(0.9, `rgba(${base}, ${overcast ? 0.62 : 0.48})`);
          g.fillStyle = shade;
          g.fillRect(0, 0, sw, sh);
          // Düz bulut tabanı
          g.globalCompositeOperation = "destination-out";
          const cut = g.createLinearGradient(0, baseY - 2, 0, baseY + 16);
          cut.addColorStop(0, "rgba(0,0,0,0)");
          cut.addColorStop(1, "rgba(0,0,0,1)");
          g.fillStyle = cut;
          g.fillRect(0, baseY - 2, sw, sh - baseY + 2);
          g.globalCompositeOperation = "source-over";
        });
        if (img) list.push(img);
      }
      this.cumulusCache[key] = list;
      return list;
    }

    bind() {
      if (this.bound || typeof document === "undefined") return;
      this.canvas = document.getElementById(this.canvasId);
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext("2d");
      this.bound = true;
      this.isVisible = true;

      const stage = this.canvas.parentElement;
      const onResize = () => this.measure();
      if (typeof ResizeObserver !== "undefined" && stage) {
        this.resizeObs = new ResizeObserver(onResize);
        this.resizeObs.observe(stage);
      } else if (typeof window !== "undefined") {
        window.addEventListener("resize", onResize);
      }
      if (typeof IntersectionObserver !== "undefined" && (stage || this.canvas)) {
        this.visObs = new IntersectionObserver(
          (entries) => {
            const entry = entries && entries[0];
            this.isVisible = Boolean(entry ? entry.isIntersecting : true);
            if (!this.isVisible) {
              this.stop();
            } else {
              this.syncPlayState();
            }
          },
          { threshold: 0.05 }
        );
        this.visObs.observe(stage || this.canvas);
      }
      document.addEventListener("visibilitychange", () => {
        if (document.hidden || !this.isVisible) {
          this.stop();
        } else {
          this.syncPlayState();
        }
      });
      this.measure();
    }

    measure() {
      if (!this.canvas) return;
      const stage = this.canvas.parentElement;
      const rect = stage ? stage.getBoundingClientRect() : this.canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width || 360));
      const h = Math.max(1, Math.round(rect.height || 112));
      const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
      if (w === this.width && h === this.height && dpr === this.dpr) return;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ensureSprites();
      this.seedEntities();
      this.drawFrame(0);
    }

    resolveAtmoEffect(atmoId) {
      if (atmoId === "weather_snow" || atmoId === "yilbasi") return "snow";
      if (atmoId === "weather_rain") return "rain";
      if (atmoId === "weather_storm") return "storm";
      if (atmoId === "weather_cloudy") return "cloudy";
      if (atmoId === "weather_fog") return "fog";
      if (atmoId === "weather_wind") return "wind";
      if (atmoId === "weather_sunny") return "sunny";
      if (atmoId === "weather_night") return "night";
      if (atmoId === "kasim10") return "memorial";
      if (atmoId === "dogum_gunu") return "birthday";
      if (atmoId && atmoId !== "classic") return "holiday";
      return "none";
    }

    setMode(atmoId, calm, weather) {
      this.bind();
      const nextLight =
        typeof document !== "undefined" &&
        document.documentElement?.dataset?.family === "fresh" &&
        document.documentElement?.dataset?.theme === "weather_sunny";
      const lightChanged = nextLight !== this.light;
      if (lightChanged) {
        this.light = nextLight;
        this.sprites = null;
        this.cumulusCache = {};
      }
      this.ensureSprites();
      if (weather && typeof weather === "object") {
        this.weatherCtx = {
          weather_code: weather.weather_code != null ? Number(weather.weather_code) : null,
          is_day: weather.is_day != null ? Number(weather.is_day) : 1,
          wind_kmh: Number(weather.wind_kmh ?? weather.wind_speed_10m ?? 0),
        };
      }
      const nextEffect = this.resolveAtmoEffect(atmoId);
      const changed =
        lightChanged ||
        nextEffect !== this.mode ||
        atmoId !== this.atmoId ||
        (nextEffect === "cloudy" && this.cloudOvercast !== this.isOvercast());
      this.atmoId = atmoId || "classic";
      this.mode = nextEffect;
      this.calm = Boolean(calm);
      if (changed) {
        this.splashes = [];
        this.ripples = [];
        this.stormClouds = [];
        this.flashAlpha = 0;
        this.flashDouble = false;
        this.nextFlashAt = this.elapsed + 5 + Math.random() * 6;
        this.shootingStar = null;
        this.nextShootAt = this.elapsed + 6 + Math.random() * 6;
        this.seedEntities();
      }
      this.syncPlayState();
    }

    syncPlayState() {
      this.stop();
      if (!this.canvas || !this.ctx) return;
      if (this.mode === "none") {
        this.ctx.clearRect(0, 0, this.width, this.height);
        return;
      }
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      this.drawFrame(0);
      if (
        prefersReduced ||
        this.calm ||
        this.mode === "memorial" ||
        this.isVisible === false ||
        (typeof document !== "undefined" && document.hidden)
      ) {
        return;
      }
      this.lastTs = performance.now();
      const loop = (now) => {
        if (now - this.lastTs < 32) {
          this.rafId = requestAnimationFrame(loop);
          return;
        }
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
        this.lastTs = now;
        this.elapsed += dt;
        this.drawFrame(dt);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      if (this.rafId != null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    seedEntities() {
      const W = Math.max(240, this.width || 360);
      const H = Math.max(96, this.height || 112);
      const list = [];
      this.stormClouds = [];

      if (this.mode === "snow") {
        const isYilbasi = this.atmoId === "yilbasi";
        const count = Math.max(56, Math.min(88, Math.round(W * 0.16)));
        for (let i = 0; i < count; i++) {
          const ratio = i / count;
          const tier = ratio < 0.44 ? 0 : ratio < 0.80 ? 1 : 2;
          list.push({
            tier,
            x: Math.random() * W,
            y: Math.random() * H,
            r: tier === 0 ? 0.8 + Math.random() * 0.55 : tier === 1 ? 5 + Math.random() * 3.5 : 9 + Math.random() * 5,
            vy: tier === 0 ? 14 + Math.random() * 8 : tier === 1 ? 22 + Math.random() * 11 : 30 + Math.random() * 13,
            windFactor: tier === 0 ? 0.5 : tier === 1 ? 0.9 : 1.25,
            amp: tier === 0 ? 4 : tier === 1 ? 9 : 14,
            freq: 0.75 + Math.random() * 0.85,
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 0.9,
            alpha: tier === 0 ? 0.42 + Math.random() * 0.26 : tier === 1 ? 0.68 + Math.random() * 0.22 : 0.80 + Math.random() * 0.16,
            gold: isYilbasi && i % 5 === 0,
          });
        }
      } else if (this.mode === "rain" || this.mode === "storm") {
        const isStorm = this.mode === "storm";
        const count = isStorm ? 94 : 68;
        for (let i = 0; i < count; i++) {
          const near = i >= Math.round(count * 0.58);
          list.push({
            near,
            x: Math.random() * (W + 70) - 20,
            y: Math.random() * H,
            len: near ? (isStorm ? 22 : 16) + Math.random() * 9 : 10 + Math.random() * 6,
            vy: near ? (isStorm ? 410 : 320) + Math.random() * 95 : (isStorm ? 270 : 215) + Math.random() * 60,
            vx: near ? (isStorm ? -105 : -62) : isStorm ? -74 : -42,
            lw: near ? (isStorm ? 1.35 : 1.15) : 0.78,
            alpha: near ? 0.42 + Math.random() * 0.22 : 0.20 + Math.random() * 0.14,
          });
        }
        if (isStorm) {
          for (let i = 0; i < 6; i++) {
            this.stormClouds.push({
              x: (i / 6) * (W + 140) - 70,
              y: 12 + (i % 2) * 14,
              w: 118 + (i % 3) * 26,
              h: 52 + (i % 2) * 14,
              vx: 9 + (i % 3) * 3.5,
              alpha: 0.28 + (i % 2) * 0.08,
            });
          }
        }
      } else if (this.mode === "cloudy") {
        const overcast = this.isOvercast();
        this.cloudOvercast = overcast;
        const sprites = this.getCumulusSprites(overcast);
        // 3 katmanlı parallax: uzak (küçük/soluk/yavaş) → yakın (büyük/belirgin/hızlı)
        const layers = overcast
          ? [
              { depth: 0, hRatio: 0.62, yMin: 0.06, yMax: 0.36, alpha: 0.34, vx: 3.2, spacing: 230 },
              { depth: 1, hRatio: 0.84, yMin: 0.26, yMax: 0.62, alpha: 0.46, vx: 5.6, spacing: 300 },
              { depth: 2, hRatio: 1.05, yMin: 0.56, yMax: 0.96, alpha: 0.56, vx: 8.8, spacing: 380 },
            ]
          : [
              { depth: 0, hRatio: 0.58, yMin: 0.08, yMax: 0.40, alpha: 0.28, vx: 3.4, spacing: 360 },
              { depth: 1, hRatio: 0.80, yMin: 0.28, yMax: 0.66, alpha: 0.40, vx: 6.0, spacing: 460 },
              { depth: 2, hRatio: 1.0, yMin: 0.56, yMax: 0.94, alpha: 0.50, vx: 9.4, spacing: 580 },
            ];
        layers.forEach((L, li) => {
          const dh = H * L.hRatio;
          const dw = dh * 2;
          const span = W + dw;
          const count = Math.max(3, Math.ceil(span / L.spacing));
          for (let i = 0; i < count; i++) {
            list.push({
              depth: L.depth,
              sprite: sprites[(i * 3 + li * 2) % sprites.length],
              x: (i / count) * span - dw * 0.5 + (Math.random() - 0.5) * L.spacing * 0.5,
              y: H * (L.yMin + Math.random() * (L.yMax - L.yMin)),
              w: dw * (0.86 + Math.random() * 0.28),
              h: dh * (0.86 + Math.random() * 0.24),
              span,
              vx: L.vx * (0.85 + Math.random() * 0.3),
              alpha: L.alpha * (0.85 + Math.random() * 0.25),
              phase: Math.random() * Math.PI * 2,
            });
          }
        });
        list.sort((a, b) => a.depth - b.depth);
      } else if (this.mode === "fog") {
        for (let i = 0; i < 7; i++) {
          list.push({
            kind: "band",
            x: (i * 0.19) * W,
            y: 10 + (i / 6) * (H - 22),
            w: W * (0.58 + (i % 3) * 0.18),
            h: 26 + (i % 3) * 9,
            dir: i % 2 === 0 ? 1 : -1,
            speed: 5.5 + (i % 3) * 2.2,
            phase: i * 1.15,
            alpha: 0.16 + (i % 3) * 0.04,
          });
        }
        for (let i = 0; i < 24; i++) {
          list.push({
            kind: "mote",
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.9 + Math.random() * 1.3,
            vx: 6 + Math.random() * 8,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.22 + Math.random() * 0.20,
          });
        }
      } else if (this.mode === "wind") {
        for (let i = 0; i < 10; i++) {
          list.push({
            kind: "streak",
            x: Math.random() * (W + 160) - 160,
            y: 12 + ((i * 17) % Math.max(26, H - 24)),
            len: 64 + Math.random() * 88,
            vx: 130 + Math.random() * 95,
            curve: (Math.random() - 0.5) * 16,
            alpha: 0.18 + Math.random() * 0.16,
          });
        }
        for (let i = 0; i < 28; i++) {
          list.push({
            kind: "dust",
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.8 + Math.random() * 1.1,
            vx: 85 + Math.random() * 95,
            vy: (Math.random() - 0.5) * 14,
            alpha: 0.28 + Math.random() * 0.24,
          });
        }
      } else if (this.mode === "sunny") {
        for (let i = 0; i < 5; i++) {
          list.push({
            kind: "ray",
            angle: 2.08 + i * 0.14,
            width: 32 + i * 11,
            phase: i * 1.25,
            alpha: 0.08 + (i % 2) * 0.03,
          });
        }
        for (let i = 0; i < 24; i++) {
          list.push({
            kind: "mote",
            x: W * (0.22 + Math.random() * 0.78),
            y: Math.random() * H,
            size: 5 + Math.random() * 5,
            vx: -4 - Math.random() * 6,
            vy: 3 + Math.random() * 5,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.34 + Math.random() * 0.30,
          });
        }
      } else if (this.mode === "night") {
        for (let i = 0; i < 56; i++) {
          list.push({
            x: Math.random() * W,
            y: Math.random() * (H * 0.86),
            r: i % 8 === 0 ? 1.55 : 0.65 + Math.random() * 0.7,
            sparkle: i % 11 === 0,
            phase: Math.random() * Math.PI * 2,
            speed: 1.0 + Math.random() * 2.2,
            warm: i % 4 === 0,
            alpha: 0.42 + Math.random() * 0.52,
          });
        }
      } else if (this.mode === "birthday") {
        const palette = ["#f6d594", "#e3a94e", "#c9843a", "#eceae2", "#d98a74", "#b9c4cf"];
        const count = Math.max(40, Math.min(84, Math.round(W * 0.1)));
        for (let i = 0; i < count; i++) {
          list.push({
            kind: "confetti",
            x: Math.random() * W,
            y: Math.random() * H,
            w: 3.4 + Math.random() * 3,
            h: 6.5 + Math.random() * 5.5,
            vy: 16 + Math.random() * 22,
            sway: 6 + Math.random() * 10,
            freq: 0.8 + Math.random() * 1.2,
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI * 2,
            vrot: (Math.random() - 0.5) * 3.2,
            flip: 2 + Math.random() * 3,
            color: palette[i % palette.length],
            alpha: 0.55 + Math.random() * 0.35,
          });
        }
        for (let i = 0; i < 12; i++) {
          list.push({
            kind: "glint",
            x: Math.random() * W,
            y: Math.random() * H,
            size: 5 + Math.random() * 6,
            vy: -(6 + Math.random() * 8),
            phase: Math.random() * Math.PI * 2,
            alpha: 0.35 + Math.random() * 0.3,
          });
        }
      } else if (this.mode === "holiday") {
        const isReligious = this.atmoId === "ramazan" || this.atmoId === "kurban";
        const isHalloween = this.atmoId === "halloween";
        const count = 34;
        for (let i = 0; i < count; i++) {
          list.push({
            kind: isHalloween && i < 3 ? "mist" : "bokeh",
            x: Math.random() * W,
            y: Math.random() * H,
            w: W * 0.65,
            h: 28,
            dir: i % 2 === 0 ? 1 : -1,
            size: 5.5 + Math.random() * 6.5,
            vy: -(7 + Math.random() * 11),
            vx: 5 + Math.random() * 4,
            sway: 6 + Math.random() * 8,
            phase: Math.random() * Math.PI * 2,
            alpha: isHalloween && i < 3 ? 0.14 : 0.42 + Math.random() * 0.36,
            tone: isReligious
              ? i % 3 === 0
                ? "bokehStar"
                : "bokehAmber"
              : isHalloween
              ? i % 3 === 0
                ? "bokehAmber"
                : "bokehViolet"
              : i % 3 === 0
              ? "bokehCrimson"
              : "bokehAmber",
          });
        }
      }
      this.entities = list;
    }

    drawFrame(dt) {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const W = this.width;
      const H = this.height;
      ctx.clearRect(0, 0, W, H);
      if (this.mode === "none") return;

      this.ensureSprites();
      const sp = this.sprites || {};
      const t = this.elapsed;

      if (this.mode === "snow") {
        const globalWind = Math.sin(t * 0.45) * 18 + Math.sin(t * 0.21) * 9;
        for (const p of this.entities) {
          if (dt > 0) {
            p.y += p.vy * dt;
            p.x += globalWind * p.windFactor * dt;
            p.rot += p.vrot * dt;
            if (p.y > H + 12) {
              p.y = -12;
              p.x = Math.random() * W;
            }
            if (p.x < -14) p.x += W + 28;
            if (p.x > W + 14) p.x -= W + 28;
          }
          const swayX = p.x + Math.sin(t * p.freq + p.phase) * p.amp;
          const drawX = ((swayX % (W + 24)) + (W + 24)) % (W + 24) - 12;
          const edgeFade = p.y > H * 0.80 ? Math.max(0.18, 1 - (p.y - H * 0.80) / (H * 0.22)) : 1;
          const a = p.alpha * edgeFade * (0.86 + 0.14 * Math.sin(t * 2.1 + p.phase)) * (this.light ? 1.38 : 1);
          ctx.globalAlpha = Math.max(0, Math.min(1, a));

          if (p.tier === 0) {
            ctx.fillStyle = p.gold ? (this.light ? "#d48b1a" : "#f6d68e") : (this.light ? "#ffffff" : "#eef7ff");
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          } else if (p.tier === 1 && sp.snowOrb) {
            const img = p.gold && sp.snowOrbGold ? sp.snowOrbGold : sp.snowOrb;
            ctx.drawImage(img, drawX - p.r * 0.5, p.y - p.r * 0.5, p.r, p.r);
          } else if (sp.snowCrystal) {
            const img = p.gold && sp.snowCrystalGold ? sp.snowCrystalGold : sp.snowCrystal;
            ctx.save();
            ctx.translate(drawX, p.y);
            ctx.rotate(p.rot);
            ctx.drawImage(img, -p.r * 0.5, -p.r * 0.5, p.r, p.r);
            ctx.restore();
          }
        }
        ctx.globalAlpha = 1;

        const frostGrad = ctx.createLinearGradient(0, H - 3, 0, H);
        frostGrad.addColorStop(0, "rgba(214,236,255,0)");
        frostGrad.addColorStop(1, "rgba(214,236,255,0.16)");
        ctx.fillStyle = frostGrad;
        ctx.fillRect(0, H - 3, W, 3);
      } else if (this.mode === "rain" || this.mode === "storm") {
        const isStorm = this.mode === "storm";
        if (isStorm && sp.cloudDark) {
          for (const sc of this.stormClouds) {
            if (dt > 0) {
              sc.x += sc.vx * dt;
              if (sc.x > W + 90) sc.x = -sc.w - 40;
            }
            ctx.globalAlpha = sc.alpha;
            ctx.drawImage(sp.cloudDark, sc.x, sc.y - sc.h * 0.5, sc.w, sc.h);
          }
          ctx.globalAlpha = 1;
        }

        ctx.lineCap = "round";
        const nearDrops = [];
        const farDrops = [];
        for (const p of this.entities) {
          if (dt > 0) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.y >= H - 2) {
              if (p.near && this.splashes.length < 22 && Math.random() < (isStorm ? 0.6 : 0.45)) {
                this.splashes.push({ x: p.x, y: H - 2, vx: -15 + Math.random() * 30, vy: -(22 + Math.random() * 22), life: 0.25, max: 0.25 });
                this.splashes.push({ x: p.x, y: H - 2, vx: -20 + Math.random() * 40, vy: -(16 + Math.random() * 18), life: 0.22, max: 0.22 });
                if (this.ripples.length < 10) {
                  this.ripples.push({ x: p.x, y: H - 2, r: 1.5, maxR: 8 + Math.random() * 5, life: 0.28, max: 0.28 });
                }
              }
              p.y = -p.len - Math.random() * 16;
              p.x = Math.random() * (W + 75);
            }
          }
          if (p.near) nearDrops.push(p);
          else farDrops.push(p);
        }

        const strokeBatch = (drops, lw, alphaMul) => {
          if (!drops.length) return;
          const strokeRgb = isStorm
            ? (this.light ? "52,82,155" : "198,220,248")
            : (this.light ? "15,108,150" : "196,226,244");
          const dropRgb = isStorm
            ? (this.light ? "33,64,134" : "226,238,255")
            : (this.light ? "13,94,137" : "222,240,252");
          ctx.strokeStyle = `rgba(${strokeRgb},${(alphaMul * (isStorm ? 0.72 : 0.68)).toFixed(3)})`;
          ctx.lineWidth = lw;
          ctx.beginPath();
          for (const p of drops) {
            const dx = (p.vx / p.vy) * p.len;
            ctx.moveTo(p.x - dx, p.y - p.len);
            ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();

          ctx.fillStyle = `rgba(${dropRgb},${Math.min(1, alphaMul * (isStorm ? 1.15 : 1.1)).toFixed(3)})`;
          ctx.beginPath();
          const rad = drops[0].near ? 0.9 : 0.6;
          for (const p of drops) {
            ctx.moveTo(p.x + rad, p.y);
            ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
          }
          ctx.fill();
        };
        strokeBatch(farDrops, 0.85, 0.48);
        strokeBatch(nearDrops, 1.2, 0.82);

        const splashRgb = this.light ? "29,104,147" : "216,236,250";
        for (let i = this.splashes.length - 1; i >= 0; i--) {
          const s = this.splashes[i];
          if (dt > 0) {
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            s.vy += 135 * dt;
            s.life -= dt;
          }
          if (s.life <= 0) {
            this.splashes.splice(i, 1);
            continue;
          }
          const a = (s.life / s.max) * 0.56;
          ctx.fillStyle = `rgba(${splashRgb},${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, 1.05, 0, Math.PI * 2);
          ctx.fill();
        }

        const rippleRgb = this.light ? "26,107,158" : "212,234,250";
        for (let i = this.ripples.length - 1; i >= 0; i--) {
          const rp = this.ripples[i];
          if (dt > 0) rp.life -= dt;
          if (rp.life <= 0) {
            this.ripples.splice(i, 1);
            continue;
          }
          const prog = 1 - rp.life / rp.max;
          const rad = rp.r + (rp.maxR - rp.r) * prog;
          const a = (rp.life / rp.max) * 0.38;
          ctx.strokeStyle = `rgba(${rippleRgb},${a.toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, rad, Math.max(1, rad * 0.24), 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (isStorm && dt > 0) {
          if (t >= this.nextFlashAt) {
            this.flashAlpha = 0.18;
            this.flashDouble = true;
            this.nextFlashAt = t + 6 + Math.random() * 7;
          }
          if (this.flashAlpha > 0) {
            ctx.fillStyle = `rgba(216,232,255,${this.flashAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, W, H);
            this.flashAlpha -= dt * 0.85;
            if (this.flashAlpha <= 0.02 && this.flashDouble) {
              this.flashDouble = false;
              this.flashAlpha = 0.12;
            } else if (this.flashAlpha <= 0) {
              this.flashAlpha = 0;
            }
          }
        }
      } else if (this.mode === "cloudy") {
        const overcast = this.cloudOvercast;
        const isDay = this.weatherCtx.is_day === 1;
        if (overcast) {
          // Kapalı gökyüzü: üstte gri bulut tavanı + yavaş kayan stratus bantları
          const ceil = ctx.createLinearGradient(0, 0, 0, H);
          ceil.addColorStop(0, isDay ? "rgba(168,180,196,0.26)" : "rgba(128,140,160,0.22)");
          ceil.addColorStop(0.55, "rgba(140,152,170,0.08)");
          ceil.addColorStop(1, "rgba(140,152,170,0)");
          ctx.fillStyle = ceil;
          ctx.fillRect(0, 0, W, H);
          if (sp.mistBand) {
            for (let k = 0; k < 3; k++) {
              const bw = W * 0.9;
              const bx = ((t * (4 + k * 2.2) + k * W * 0.37) % (W + bw)) - bw;
              ctx.globalAlpha = 0.10 + 0.03 * Math.sin(t * 0.4 + k);
              ctx.drawImage(sp.mistBand, bx, H * (0.04 + k * 0.16), bw, H * 0.34);
            }
            ctx.globalAlpha = 1;
          }
        } else {
          // Parçalı bulutlu: bulutların arkasında güneş/ay hâlesi
          const haloX = W * 0.86;
          const haloY = H * 0.22;
          const r = Math.max(70, H * 0.9);
          const halo = ctx.createRadialGradient(haloX, haloY, 2, haloX, haloY, r);
          halo.addColorStop(0, isDay ? "rgba(244,204,126,0.30)" : "rgba(202,220,248,0.22)");
          halo.addColorStop(0.4, isDay ? "rgba(244,204,126,0.10)" : "rgba(202,220,248,0.08)");
          halo.addColorStop(1, "rgba(202,220,248,0)");
          ctx.fillStyle = halo;
          ctx.fillRect(haloX - r, 0, r * 2, H);
        }

        for (const c of this.entities) {
          if (dt > 0) {
            c.x += c.vx * dt;
            if (c.x > W + c.w * 0.5) c.x -= c.span;
          }
          if (!c.sprite) continue;
          const bob = Math.sin(t * 0.18 + c.phase) * 1.4;
          ctx.globalAlpha = c.alpha;
          ctx.drawImage(c.sprite, c.x - c.w * 0.5, c.y - c.h * 0.5 + bob, c.w, c.h);
        }
        ctx.globalAlpha = 1;
      } else if (this.mode === "fog") {
        const horiz = ctx.createLinearGradient(0, H * 0.5, 0, H);
        horiz.addColorStop(0, "rgba(210,220,224,0)");
        horiz.addColorStop(1, "rgba(210,220,224,0.12)");
        ctx.fillStyle = horiz;
        ctx.fillRect(0, H * 0.5, W, H * 0.5);

        for (const e of this.entities) {
          if (e.kind === "band" && sp.mistBand) {
            if (dt > 0) {
              e.x += e.dir * e.speed * dt;
              if (e.dir > 0 && e.x > W + 40) e.x = -e.w - 40;
              if (e.dir < 0 && e.x + e.w < -40) e.x = W + 40;
            }
            const breathe = 0.78 + 0.22 * Math.sin(t * 0.55 + e.phase);
            ctx.globalAlpha = e.alpha * breathe;
            ctx.drawImage(sp.mistBand, e.x, e.y - e.h * 0.5, e.w, e.h);
          } else if (e.kind === "mote") {
            if (dt > 0) {
              e.x += e.vx * dt;
              if (e.x > W + 8) e.x = -8;
            }
            const y = e.y + Math.sin(t * 0.8 + e.phase) * 3;
            ctx.globalAlpha = 1;
            ctx.fillStyle = `rgba(${this.light ? "49,109,119" : "226,232,234"},${e.alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(e.x, y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      } else if (this.mode === "wind") {
        const gust = 0.85 + 0.35 * Math.sin(t * 0.6);
        const streakRgb = this.light ? "17,109,130" : "214,232,238";
        const dustRgb = this.light ? "14,104,131" : "224,238,242";
        for (const e of this.entities) {
          if (e.kind === "streak") {
            if (dt > 0) {
              e.x += e.vx * gust * dt;
              if (e.x > W + 40) {
                e.x = -e.len - 20;
                e.y = 10 + Math.random() * Math.max(20, H - 20);
              }
            }
            const g = ctx.createLinearGradient(e.x, e.y, e.x + e.len, e.y);
            g.addColorStop(0, `rgba(${streakRgb},0)`);
            g.addColorStop(0.5, `rgba(${streakRgb},${e.alpha.toFixed(3)})`);
            g.addColorStop(1, `rgba(${streakRgb},0)`);
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.quadraticCurveTo(e.x + e.len * 0.5, e.y + e.curve, e.x + e.len, e.y);
            ctx.stroke();
          } else {
            if (dt > 0) {
              e.x += e.vx * gust * dt;
              e.y += e.vy * dt;
              if (e.x > W + 8) e.x = -8;
              if (e.y < 4 || e.y > H - 4) e.vy *= -1;
            }
            ctx.fillStyle = `rgba(${dustRgb},${e.alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.mode === "sunny") {
        const sunX = W * 0.90;
        const sunY = -H * 0.14;
        const rayRgb = this.light ? "240,145,28" : "246,204,118";
        const glow = ctx.createRadialGradient(sunX, H * 0.08, 4, sunX, H * 0.08, Math.max(W * 0.44, 175));
        glow.addColorStop(0, "rgba(244,196,104,0.28)");
        glow.addColorStop(0.45, "rgba(218,154,60,0.10)");
        glow.addColorStop(1, "rgba(218,154,60,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        for (const e of this.entities) {
          if (e.kind === "ray") {
            const breathe = 0.72 + 0.28 * Math.sin(t * 0.7 + e.phase);
            const len = Math.max(W, H) * 1.1;
            const ex = sunX + Math.cos(e.angle) * len;
            const ey = sunY + Math.sin(e.angle) * len;
            const g = ctx.createLinearGradient(sunX, sunY, ex, ey);
            g.addColorStop(0, `rgba(${rayRgb},${(e.alpha * breathe).toFixed(3)})`);
            g.addColorStop(1, `rgba(${rayRgb},0)`);
            ctx.strokeStyle = g;
            ctx.lineWidth = e.width;
            ctx.beginPath();
            ctx.moveTo(sunX, sunY);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          } else if (sp.bokehAmber) {
            if (dt > 0) {
              e.x += e.vx * dt;
              e.y += e.vy * dt;
              if (e.y > H + 8 || e.x < W * 0.15) {
                e.x = W * (0.42 + Math.random() * 0.58);
                e.y = -6;
              }
            }
            ctx.globalAlpha = e.alpha * (0.62 + 0.38 * Math.sin(t * 1.8 + e.phase));
            ctx.drawImage(sp.bokehAmber, e.x - e.size * 0.5, e.y - e.size * 0.5, e.size, e.size);
          }
        }
        ctx.globalAlpha = 1;
      } else if (this.mode === "night") {
        const moonX = W * (this.light ? 0.69 : 0.87);
        const moonY = H * (this.light ? 0.44 : 0.24);
        const mHalo = ctx.createRadialGradient(moonX, moonY, 2, moonX, moonY, 36);
        mHalo.addColorStop(0, "rgba(216,228,250,0.22)");
        mHalo.addColorStop(1, "rgba(216,228,250,0)");
        ctx.fillStyle = mHalo;
        ctx.beginPath();
        ctx.arc(moonX, moonY, 36, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.fillStyle = this.light ? "rgba(48,68,133,0.65)" : "rgba(232,240,255,0.42)";
        ctx.beginPath();
        ctx.arc(moonX, moonY, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(moonX + 3.6, moonY - 2.2, 6.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        for (const s of this.entities) {
          const a = s.alpha * (0.48 + 0.52 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)));
          const col = s.warm
            ? `rgba(${this.light ? "150,83,15" : "246,230,198"},${a.toFixed(3)})`
            : `rgba(${this.light ? "38,61,132" : "222,232,250"},${a.toFixed(3)})`;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
          if (s.sparkle) {
            ctx.strokeStyle = col;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(s.x - 4, s.y);
            ctx.lineTo(s.x + 4, s.y);
            ctx.moveTo(s.x, s.y - 4);
            ctx.lineTo(s.x, s.y + 4);
            ctx.stroke();
          }
        }
        if (dt > 0 && !this.shootingStar && t >= this.nextShootAt) {
          this.shootingStar = {
            x: W * (0.55 + Math.random() * 0.35),
            y: 8 + Math.random() * (H * 0.28),
            vx: -250,
            vy: 88,
            life: 0.45,
            max: 0.45,
          };
          this.nextShootAt = t + 7 + Math.random() * 6;
        }
        if (this.shootingStar) {
          const sh = this.shootingStar;
          if (dt > 0) {
            sh.x += sh.vx * dt;
            sh.y += sh.vy * dt;
            sh.life -= dt;
          }
          if (sh.life <= 0) {
            this.shootingStar = null;
          } else {
            const a = (sh.life / sh.max) * 0.80;
            const shootRgb = this.light ? "60,80,140" : "244,244,238";
            const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
            g.addColorStop(0, `rgba(${shootRgb},${a.toFixed(3)})`);
            g.addColorStop(1, `rgba(${shootRgb},0)`);
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.35;
            ctx.beginPath();
            ctx.moveTo(sh.x, sh.y);
            ctx.lineTo(sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
            ctx.stroke();
          }
        }
      } else if (this.mode === "memorial") {
        const g = ctx.createRadialGradient(W * 0.86, H * 0.48, 2, W * 0.86, H * 0.48, 46);
        g.addColorStop(0, "rgba(218,154,60,0.26)");
        g.addColorStop(1, "rgba(218,154,60,0)");
        ctx.fillStyle = g;
        ctx.fillRect(W * 0.62, 0, W * 0.38, H);
      } else if (this.mode === "birthday") {
        const gx = W * 0.82;
        const gy = H * 0.35;
        const gr = Math.max(80, H * 1.1);
        const glow = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
        glow.addColorStop(0, "rgba(240,190,104,0.26)");
        glow.addColorStop(0.5, "rgba(240,190,104,0.08)");
        glow.addColorStop(1, "rgba(240,190,104,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(gx - gr, 0, gr * 2, H);
        for (const p of this.entities) {
          if (p.kind === "glint") {
            if (dt > 0) {
              p.y += p.vy * dt;
              if (p.y < -8) {
                p.y = H + 8;
                p.x = Math.random() * W;
              }
            }
            const img = sp.bokehAmber;
            if (!img) continue;
            ctx.globalAlpha = p.alpha * (0.55 + 0.45 * Math.sin(t * 2.2 + p.phase));
            ctx.drawImage(img, p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
            continue;
          }
          if (dt > 0) {
            p.y += p.vy * dt;
            p.rot += p.vrot * dt;
            if (p.y > H + 10) {
              p.y = -10;
              p.x = Math.random() * W;
            }
          }
          const dx = p.x + Math.sin(t * p.freq + p.phase) * p.sway;
          const flipScale = Math.cos(t * p.flip + p.phase);
          ctx.save();
          ctx.translate(dx, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.12, Math.abs(flipScale)));
          ctx.globalAlpha = p.alpha * (flipScale < 0 ? 0.7 : 1);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
      } else if (this.mode === "holiday") {
        if (this.atmoId === "ramazan" || this.atmoId === "kurban") {
          const hx = W * 0.88;
          const hy = H * 0.24;
          const hGlow = ctx.createRadialGradient(hx, hy, 2, hx, hy, 38);
          hGlow.addColorStop(0, "rgba(232,184,96,0.24)");
          hGlow.addColorStop(1, "rgba(232,184,96,0)");
          ctx.fillStyle = hGlow;
          ctx.beginPath();
          ctx.arc(hx, hy, 38, 0, Math.PI * 2);
          ctx.fill();
        }
        for (const p of this.entities) {
          if (p.kind === "mist" && sp.mistViolet) {
            if (dt > 0) {
              p.x += p.dir * p.vx * dt;
              if (p.dir > 0 && p.x > W + 40) p.x = -p.w - 40;
              if (p.dir < 0 && p.x + p.w < -40) p.x = W + 40;
            }
            ctx.globalAlpha = p.alpha * (0.78 + 0.22 * Math.sin(t * 0.6 + p.phase));
            ctx.drawImage(sp.mistViolet, p.x, p.y - p.h * 0.5, p.w, p.h);
            continue;
          }
          if (dt > 0) {
            p.y += p.vy * dt;
            if (p.y < -8) {
              p.y = H + 8;
              p.x = Math.random() * W;
            }
          }
          const dx = p.x + Math.sin(t * 1.1 + p.phase) * p.sway;
          const img = sp[p.tone] || sp.bokehAmber;
          if (!img) continue;
          ctx.globalAlpha = p.alpha * (0.62 + 0.38 * Math.sin(t * 2 + p.phase));
          ctx.drawImage(img, dx - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }
    }
  }

  const ribbonAtmoStage = new RibbonAtmoStage();

  let lastSettings = null;
  let lastWeather = null;
  let hourlyTimer = null;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  const ISTANBUL_PARTS_FMT = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  function getIstanbulParts(dateInput) {
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
    try {
      const parts = {};
      ISTANBUL_PARTS_FMT.formatToParts(dt).forEach((p) => {
        if (p.type !== "literal") parts[p.type] = p.value;
      });
      const year = Number(parts.year);
      const month = Number(parts.month);
      const day = Number(parts.day);
      const hour = Number(parts.hour) % 24;
      const minute = Number(parts.minute);
      return {
        year,
        month,
        day,
        hour,
        minute,
        dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
      };
    } catch (_) {
      const utcMs = dt.getTime() + 3 * 3600 * 1000;
      const d = new Date(utcMs);
      const year = d.getUTCFullYear();
      const month = d.getUTCMonth() + 1;
      const day = d.getUTCDate();
      return {
        year,
        month,
        day,
        hour: d.getUTCHours(),
        minute: d.getUTCMinutes(),
        dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
      };
    }
  }

  function addDaysIso(isoStr, days) {
    const dt = new Date(`${isoStr}T12:00:00Z`);
    dt.setUTCDate(dt.getUTCDate() + days);
    return dt.toISOString().slice(0, 10);
  }

  function diffDaysIso(targetIso, fromIso) {
    const a = Date.parse(`${targetIso}T12:00:00Z`);
    const b = Date.parse(`${fromIso}T12:00:00Z`);
    return Math.round((a - b) / 86400000);
  }

  function computeHijriStartDatesForYear(year) {
    if (HIJRI_YEAR_CACHE[year]) return HIJRI_YEAR_CACHE[year];
    const ramazan = [];
    const kurban = [];
    if (HIJRI_FORMATTER) {
      let cur = `${year}-01-01`;
      const end = `${year + 1}-01-01`;
      while (cur < end) {
        const parts = {};
        HIJRI_FORMATTER.formatToParts(new Date(`${cur}T12:00:00Z`)).forEach((p) => {
          if (p.type !== "literal") parts[p.type] = p.value;
        });
        if (parts.month === "10" && parts.day === "1") ramazan.push(cur);
        if (parts.month === "12" && parts.day === "10") kurban.push(cur);
        cur = addDaysIso(cur, 1);
      }
    }
    HIJRI_YEAR_CACHE[year] = { ramazan, kurban };
    return HIJRI_YEAR_CACHE[year];
  }

  function getReligiousHolidaysForYear(year) {
    const src = DIYANET_HOLIDAYS[year] || computeHijriStartDatesForYear(year);
    const events = [];
    (src.ramazan || []).forEach((start) => {
      events.push({ id: "ramazan", startDate: start, totalDays: 3 });
    });
    (src.kurban || []).forEach((start) => {
      events.push({ id: "kurban", startDate: start, totalDays: 4 });
    });
    return events;
  }

  function getReligiousMatch(ist) {
    const yearsToCheck = [ist.year - 1, ist.year];
    for (const yr of yearsToCheck) {
      const list = getReligiousHolidaysForYear(yr);
      for (const ev of list) {
        const delta = diffDaysIso(ist.dateStr, ev.startDate);
        if (delta >= 0 && delta < ev.totalDays) {
          const dayIndex = delta + 1;
          const theme = THEME_CATALOG[ev.id];
          return {
            ...theme,
            dayIndex,
            totalDays: ev.totalDays,
            startDate: ev.startDate,
            endDate: addDaysIso(ev.startDate, ev.totalDays - 1),
            badgeLabel: `${theme.shortLabel} · ${dayIndex}/${ev.totalDays}. Gün`,
            bannerSubtitle: `${dayIndex}/${ev.totalDays}. Gün · ${theme.bannerDesc}`,
            reason: `${theme.name} (${dayIndex}/${ev.totalDays}. gün, resmi dini takvim)`,
          };
        }
      }
    }
    return null;
  }

  function getNationalOrExtraMatch(ist) {
    const mmdd = `${pad2(ist.month)}-${pad2(ist.day)}`;

    // 29 Ekim Cumhuriyet Bayramı: 28 Ekim 13:00'dan itibaren resmi tatil + 29 Ekim tam gün (1.5 gün)
    if (mmdd === "10-28" && ist.hour >= 13) {
      const t = THEME_CATALOG.cumhuriyet;
      return {
        ...t,
        dayIndex: 1,
        totalDays: 2,
        startDate: `${ist.year}-10-28`,
        endDate: `${ist.year}-10-29`,
        badgeLabel: `${t.shortLabel} · Arifesi`,
        bannerSubtitle: `28 Ekim Arifesi · ${t.bannerDesc}`,
        reason: "29 Ekim Cumhuriyet Bayramı (28 Ekim 13:00 resmi başlangıç)",
      };
    }
    if (mmdd === "10-29") {
      const t = THEME_CATALOG.cumhuriyet;
      return {
        ...t,
        dayIndex: 2,
        totalDays: 2,
        startDate: `${ist.year}-10-28`,
        endDate: `${ist.year}-10-29`,
        badgeLabel: `${t.shortLabel} · 29 Ekim`,
        bannerSubtitle: `29 Ekim · ${t.bannerDesc}`,
        reason: "29 Ekim Cumhuriyet Bayramı (resmi takvim)",
      };
    }

    const fixedOneDay = {
      "04-23": "nisan23",
      "05-19": "mayis19",
      "08-30": "agustos30",
      "11-10": "kasim10",
    };
    if (fixedOneDay[mmdd]) {
      const t = THEME_CATALOG[fixedOneDay[mmdd]];
      return {
        ...t,
        dayIndex: 1,
        totalDays: 1,
        startDate: ist.dateStr,
        endDate: ist.dateStr,
        badgeLabel: t.shortLabel,
        bannerSubtitle: t.bannerDesc,
        reason: `${t.name} (resmi takvim)`,
      };
    }

    return null;
  }

  function getExtraSeasonMatch(ist) {
    const mmdd = `${pad2(ist.month)}-${pad2(ist.day)}`;

    // Yılbaşı: 31 Aralık – 2 Ocak (3 gün)
    if (mmdd === "12-31" || mmdd === "01-01" || mmdd === "01-02") {
      const t = THEME_CATALOG.yilbasi;
      const dayIndex = mmdd === "12-31" ? 1 : mmdd === "01-01" ? 2 : 3;
      const startYear = mmdd === "12-31" ? ist.year : ist.year - 1;
      return {
        ...t,
        dayIndex,
        totalDays: 3,
        startDate: `${startYear}-12-31`,
        endDate: `${startYear + 1}-01-02`,
        badgeLabel: `${t.shortLabel} · ${dayIndex}/3. Gün`,
        bannerSubtitle: `${dayIndex}/3. Gün · ${t.bannerDesc}`,
        reason: `Yılbaşı Kış Teması (${dayIndex}/3. gün)`,
      };
    }

    // Cadılar Bayramı: 30–31 Ekim (2 gün; 28-29 Ekim Cumhuriyet'i asla ezmez)
    if (mmdd === "10-30" || mmdd === "10-31") {
      const t = THEME_CATALOG.halloween;
      const dayIndex = mmdd === "10-30" ? 1 : 2;
      return {
        ...t,
        dayIndex,
        totalDays: 2,
        startDate: `${ist.year}-10-30`,
        endDate: `${ist.year}-10-31`,
        badgeLabel: `${t.shortLabel} · ${dayIndex}/2. Gün`,
        bannerSubtitle: `${dayIndex}/2. Gün · ${t.bannerDesc}`,
        reason: `Cadılar Bayramı (${dayIndex}/2. gün)`,
      };
    }

    return null;
  }

  function resolveHolidayTheme(dateInput) {
    const ist = getIstanbulParts(dateInput || new Date());
    const religious = getReligiousMatch(ist);
    const national = getNationalOrExtraMatch(ist);
    // Dini bayramın 1. günü öncelikli; diğer çakışmalarda resmi bayram günü kendi gününde öne çıkar
    if (national && (!religious || religious.dayIndex > 1)) return national;
    if (religious) return religious;
    return getExtraSeasonMatch(ist);
  }

  function getNextUpcomingHoliday(dateInput) {
    const ist = getIstanbulParts(dateInput || new Date());
    const candidates = [];

    [ist.year, ist.year + 1].forEach((yr) => {
      getReligiousHolidaysForYear(yr).forEach((ev) => {
        candidates.push({ id: ev.id, startDate: ev.startDate });
      });
      candidates.push({ id: "nisan23", startDate: `${yr}-04-23` });
      candidates.push({ id: "mayis19", startDate: `${yr}-05-19` });
      candidates.push({ id: "agustos30", startDate: `${yr}-08-30` });
      candidates.push({ id: "cumhuriyet", startDate: `${yr}-10-28` });
      candidates.push({ id: "halloween", startDate: `${yr}-10-30` });
      candidates.push({ id: "kasim10", startDate: `${yr}-11-10` });
      candidates.push({ id: "yilbasi", startDate: `${yr}-12-31` });
    });

    let best = null;
    for (const c of candidates) {
      const d = diffDaysIso(c.startDate, ist.dateStr);
      if (d > 0 && (!best || d < best.daysLeft)) {
        best = { theme: THEME_CATALOG[c.id], daysLeft: d, startDateStr: c.startDate };
      }
    }
    return best;
  }

  function describeWmoCodeTr(code, isDay) {
    if (code === 0 || code === 1) return isDay ? "Açık & Güneşli" : "Açık Gece";
    if (code === 2) return "Parçalı Bulutlu";
    if (code === 3) return "Kapalı & Bulutlu";
    if (code === 45 || code === 48) return "Sisli / Puslu";
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "Yağmurlu";
    if (code >= 71 && code <= 77 || code === 85 || code === 86) return "Kar Yağışlı";
    if (code >= 95) return "Sağanak & Fırtına";
    return "Değişken";
  }

  function resolveWeatherTheme(weather) {
    if (!weather || weather.weather_code == null) return null;
    const code = Number(weather.weather_code);
    const wind = Number(weather.wind_kmh ?? weather.wind_speed_10m ?? 0);
    const isDay = weather.is_day != null ? Number(weather.is_day) === 1 : true;
    const temp = weather.temp_c != null ? `${Math.round(Number(weather.temp_c))}°C` : null;
    const wmoText = describeWmoCodeTr(code, isDay);

    let themeId = "weather_cloudy";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
      themeId = "weather_snow";
    } else if (code >= 95) {
      themeId = "weather_storm";
    } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
      themeId = "weather_rain";
    } else if (code === 45 || code === 48) {
      themeId = "weather_fog";
    } else if (wind >= 25) {
      themeId = "weather_wind";
    } else if (code === 2 || code === 3) {
      themeId = "weather_cloudy";
    } else {
      themeId = isDay ? "weather_sunny" : "weather_night";
    }

    const t = THEME_CATALOG[themeId];
    const cityLabel = weather.city ? `${weather.city} · ` : "";
    const tempLabel = temp ? `${temp} · ` : "";
    const windLabel = wind >= 25 ? ` · ${Math.round(wind)} km/sa rüzgar` : "";
    return {
      ...t,
      badgeLabel: `${t.shortLabel}${temp ? ` · ${temp}` : ""}`,
      reason: `Canlı Hava (${cityLabel}${tempLabel}${wmoText}${windLabel})`,
    };
  }

  function readJsonStorage(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeJsonStorage(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function buildFallbackWeatherFromSettings(settings) {
    const f0 = settings?.weather_cache?.forecast7d?.[0] || settings?.weather_cache?.forecast_7d?.[0];
    if (!f0) return null;
    const ist = getIstanbulParts(new Date());
    const isDay = ist.hour >= 7 && ist.hour < 18 ? 1 : 0;
    const wCode = f0.weather_code ?? (f0.precip_prob >= 55 || f0.precip_max >= 55 ? 61 : 2);
    return {
      city: settings?.active_city || settings?.default_city || null,
      weather_code: wCode,
      wind_kmh: f0.wind_kmh ?? f0.wind_max ?? 10,
      temp_c: f0.temp_max ?? null,
      is_day: isDay,
      source: "settings_cache",
    };
  }

  async function fetchLiveWeatherForTheme(settings) {
    const hasCoords = settings?.active_lat != null && settings?.active_lat !== "" && settings?.active_lon != null && settings?.active_lon !== "";
    const lat = hasCoords ? Number(settings.active_lat) : NaN;
    const lon = hasCoords ? Number(settings.active_lon) : NaN;
    const city = settings?.active_city || settings?.default_city || null;

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return buildFallbackWeatherFromSettings(settings);
    }

    const coordKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = readJsonStorage(WEATHER_CACHE_KEY);
    if (
      cached &&
      cached.coordKey === coordKey &&
      Date.now() - Number(cached.ts || 0) < WEATHER_TTL_MS &&
      cached.weather
    ) {
      return { ...cached.weather, city: city || cached.weather.city };
    }

    let timeoutId = null;
    try {
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day,cloud_cover&timezone=Europe%2FIstanbul`;
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      if (ctrl) timeoutId = setTimeout(() => ctrl.abort(), 5500);
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (timeoutId) clearTimeout(timeoutId);
      if (res.ok) {
        const json = await res.json();
        const cur = json?.current;
        if (cur && cur.weather_code != null) {
          const weather = {
            city,
            temp_c: cur.temperature_2m != null ? Number(cur.temperature_2m) : null,
            feels_like_c: cur.apparent_temperature != null ? Number(cur.apparent_temperature) : null,
            humidity: cur.relative_humidity_2m != null ? Number(cur.relative_humidity_2m) : null,
            weather_code: Number(cur.weather_code),
            wind_kmh: Number(cur.wind_speed_10m ?? 0),
            is_day: Number(cur.is_day ?? 1),
            cloud_cover: cur.cloud_cover != null ? Number(cur.cloud_cover) : null,
            source: "open_meteo_live",
          };
          writeJsonStorage(WEATHER_CACHE_KEY, { coordKey, ts: Date.now(), weather });
          return weather;
        }
      }
    } catch (_) {}

    return buildFallbackWeatherFromSettings(settings);
  }

  function getOverride() {
    try {
      return localStorage.getItem(OVERRIDE_KEY) || "auto";
    } catch (_) {
      return "auto";
    }
  }

  function setOverride(mode) {
    if (preview && !preview.hidden) dismissPreview();
    const valid = mode === "auto" || Boolean(THEME_CATALOG[mode]);
    const clean = valid ? mode : "auto";
    try {
      localStorage.setItem(OVERRIDE_KEY, clean);
    } catch (_) {}
    applyCurrentTheme();
    return clean;
  }

  function isCalmMode() {
    try {
      return localStorage.getItem(CALM_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setCalmMode(calm) {
    try {
      localStorage.setItem(CALM_KEY, calm ? "1" : "0");
    } catch (_) {}
    applyCurrentTheme();
    return calm;
  }

  function renderAmbientParticles() {
    const layer = document.getElementById("theme-ambient-layer");
    if (layer) {
      layer.innerHTML = "";
      layer.dataset.mode = "none";
    }
  }

  function updateBannerAndSettingsUi(active, overrideMode) {
    const ist = getIstanbulParts(new Date());
    const pillEl = document.getElementById("pill-theme");
    if (pillEl) {
      pillEl.textContent = active.badgeLabel || active.shortLabel;
    }

    const bannerEl = document.getElementById("theme-holiday-banner");
    if (bannerEl) {
      bannerEl.classList.add("hidden");
    }

    const badgeEl = document.getElementById("settings-theme-badge");
    if (badgeEl) {
      badgeEl.textContent =
        overrideMode === "auto"
          ? `Canlı · ${active.shortLabel}`
          : `Önizleme · ${active.shortLabel}`;
      badgeEl.className = `badge ${overrideMode === "auto" ? "badge-ok" : "badge-info"}`;
    }

    const summaryEl = document.getElementById("theme-active-summary");
    if (summaryEl) {
      summaryEl.innerHTML =
        overrideMode === "auto"
          ? `<strong>Canlı atmosfer:</strong> ${escapeStr(active.reason || active.name)}`
          : `<strong>Manuel önizleme:</strong> ${escapeStr(active.name)} · Canlı moda dönmek için Canlı atmosfer seçin`;
    }

    const upcomingEl = document.getElementById("theme-upcoming-info");
    if (upcomingEl) {
      const nextHol = getNextUpcomingHoliday(new Date());
      if (nextHol) {
        upcomingEl.textContent = `Sıradaki özel gün: ${nextHol.theme.name} · ${nextHol.daysLeft} gün sonra (${nextHol.startDateStr})`;
      }
    }

    const autoBtn = document.getElementById("btn-theme-auto");
    const classicBtn = document.getElementById("btn-theme-classic");
    const calmBtn = document.getElementById("btn-theme-calm");
    const calmOn = isCalmMode();
    const effects = document.getElementById("ufuk-effects");
    if (effects) effects.checked = !calmOn;
    if (autoBtn) autoBtn.classList.toggle("btn-primary", overrideMode === "auto");
    if (classicBtn) classicBtn.classList.toggle("btn-primary", overrideMode === "classic");
    if (calmBtn) {
      calmBtn.classList.toggle("btn-cyan", calmOn);
      calmBtn.textContent = calmOn ? "Efektler: Kapalı" : "Efektler: Açık";
    }

    renderPreviewGrids(overrideMode);
  }

  function escapeStr(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let previewStage;
  const preview = globalThis.document?.getElementById("fresh-preview");
  function dismissPreview() {
    preview.hidden = true;
    delete preview.dataset.scene;
    previewStage?.stop();
  }
  globalThis.document?.getElementById("fresh-dismiss")?.addEventListener("click", dismissPreview);
  globalThis.document?.getElementById("fresh-pin")?.addEventListener("click", () => {
    if (window.VitalArcFresh?.active() && preview.dataset.scene) setOverride(preview.dataset.scene);
    dismissPreview();
  });
  globalThis.document?.getElementById("st-theme-preview-acc")?.addEventListener("toggle", (ev) => {
    if (!ev.target.open) dismissPreview();
  });

  function bindThemeGridDelegation(gridEl) {
    if (!gridEl || gridEl.dataset.delegated === "1") return;
    gridEl.dataset.delegated = "1";
    gridEl.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("[data-theme-id]");
      if (!btn) return;
      const scene = btn.dataset.themeId;
      if (!window.VitalArcFresh?.active()) return setOverride(scene || "auto");
      preview.hidden = false;
      preview.dataset.scene = scene;
      preview.querySelector("p").textContent = THEME_CATALOG[scene].name + " · Önizleme";
      previewStage ||= new RibbonAtmoStage("fresh-scene");
      previewStage.setMode(scene, isCalmMode(), lastWeather);
      preview.scrollIntoView({ block: "nearest" });
    });
  }

  function renderPreviewGrids(overrideMode) {
    const holGrid = document.getElementById("theme-preview-holidays");
    const wGrid = document.getElementById("theme-preview-weather");
    const holidayIds = ["dogum_gunu", "ramazan", "kurban", "cumhuriyet", "nisan23", "mayis19", "agustos30", "kasim10", "yilbasi", "halloween"];
    const weatherIds = ["weather_sunny", "weather_night", "weather_cloudy", "weather_fog", "weather_rain", "weather_storm", "weather_snow", "weather_wind"];

    if (holGrid) {
      bindThemeGridDelegation(holGrid);
      holGrid.innerHTML = holidayIds
        .map((id) => {
          const t = THEME_CATALOG[id];
          const activeCls = overrideMode === id ? "active" : "";
          return `<button type="button" class="theme-chip ${activeCls}" data-theme-id="${escapeStr(id)}">
            <span>${escapeStr(t.shortLabel)}</span>
          </button>`;
        })
        .join("");
    }

    if (wGrid) {
      bindThemeGridDelegation(wGrid);
      wGrid.innerHTML = weatherIds
        .map((id) => {
          const t = THEME_CATALOG[id];
          const activeCls = overrideMode === id ? "active" : "";
          return `<button type="button" class="theme-chip ${activeCls}" data-theme-id="${escapeStr(id)}">
            <span>${escapeStr(t.shortLabel)}</span>
          </button>`;
        })
        .join("");
    }
  }

  function resolveCurrentTheme(nowInput, weatherInput) {
    const override = getOverride();
    if (override !== "auto" && THEME_CATALOG[override]) {
      const chosen = THEME_CATALOG[override];
      return {
        ...chosen,
        badgeLabel: chosen.shortLabel,
        bannerSubtitle: chosen.bannerDesc || "Önizleme modu aktif.",
        reason: `Manuel Önizleme (${chosen.name})`,
      };
    }

    if (lastSettings && typeof window !== "undefined" && window.GarminProfile?.isBirthdayToday?.(lastSettings)) {
      const b = THEME_CATALOG.dogum_gunu;
      return { ...b, badgeLabel: b.shortLabel, bannerSubtitle: b.bannerDesc, reason: "Kişisel özel gün: Doğum günün" };
    }

    const holiday = resolveHolidayTheme(nowInput || new Date());
    if (holiday) return holiday;

    const weatherTheme = resolveWeatherTheme(weatherInput);
    if (weatherTheme) return weatherTheme;

    return {
      ...THEME_CATALOG.classic,
      badgeLabel: "Otomatik",
      reason: "Varsayılan Performans Teması",
    };
  }

  function applyCurrentTheme() {
    if (typeof document === "undefined") return null;
    const overrideMode = getOverride();
    const active = resolveCurrentTheme(new Date(), lastWeather);

    // Zemin: Ayarlar › Görünüm › Tema (Otomatik/Koyu/Açık). Atmosfer yalnızca üst başlıkta çalışır.
    const light = isLightAppearance();
    document.documentElement.dataset.theme = light ? "weather_sunny" : "classic";
    const isFresh = document.documentElement.dataset.family === "fresh";
    if (typeof window.applyChartDesignDefaults === "function") {
      window.applyChartDesignDefaults();
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        "content",
        isFresh ? getComputedStyle(document.documentElement).getPropertyValue("--sea-bg").trim() : (light ? "#f1f2ee" : "#131412")
      );
    }
    syncAppearanceUi();

    renderAmbientParticles();
    updateRibbonAtmosphere(active, overrideMode, lastWeather);
    ribbonAtmoStage.setMode(active.id, isCalmMode(), lastWeather);
    window.VitalArcUfuk?.update();
    if (preview && !preview.hidden && preview.dataset.scene && previewStage) {
      previewStage.setMode(preview.dataset.scene, isCalmMode(), lastWeather);
    }
    updateBannerAndSettingsUi(active, overrideMode);
    return active;
  }

  function getAppearance() {
    try {
      const v = localStorage.getItem(APPEARANCE_KEY);
      return v === "auto" || v === "light" ? v : "dark";
    } catch (_) {
      return "dark";
    }
  }

  function isLightAppearance() {
    const mode = getAppearance();
    return mode === "light" || (mode === "auto" && Boolean(LIGHT_MQ?.matches));
  }

  function syncAppearanceUi() {
    const mode = getAppearance();
    document.querySelectorAll("[data-appearance]").forEach((btn) => {
      const on = btn.getAttribute("data-appearance") === mode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function setAppearance(mode) {
    const wasLight = document.documentElement.dataset.theme === "weather_sunny";
    try {
      localStorage.setItem(APPEARANCE_KEY, mode);
    } catch (_) {}
    applyCurrentTheme();
    // Grafik renkleri çizimde sabitlenir; zemin değiştiyse yeniden çiz.
    if (wasLight !== isLightAppearance() && typeof window.renderAll === "function") window.renderAll();
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (ev) => {
      const btn = ev.target?.closest?.("[data-appearance]");
      if (btn) setAppearance(btn.getAttribute("data-appearance"));
    });
  }
  LIGHT_MQ?.addEventListener?.("change", () => {
    if (getAppearance() === "auto") setAppearance("auto");
  });

  function syncRibbonDisplay() {
    if (typeof document === "undefined") return;
    const overrideMode = getOverride();
    const active = resolveCurrentTheme(new Date(), lastWeather);
    updateRibbonAtmosphere(active, overrideMode, lastWeather);
  }

  async function refreshFromSettings(settings) {
    if (settings === null) {
      lastSettings = null;
      lastWeather = null;
      applyCurrentTheme();
      return;
    }
    lastSettings = settings || lastSettings;
    applyCurrentTheme();
    const fetched = await fetchLiveWeatherForTheme(lastSettings);
    if (fetched) {
      lastWeather = fetched;
      applyCurrentTheme();
      try {
        window.VitalArcUfuk?.hydration?.();
        window.VitalArcWidgets?.refresh?.();
        if (window.VitalArcFresh?.active?.()) window.FreshReminders?.sync?.();
      } catch (_) {}
    }
  }

  function init() {
    applyCurrentTheme();
    if (!hourlyTimer && typeof setInterval === "function") {
      hourlyTimer = setInterval(() => {
        if ((typeof document !== "undefined" && document.hidden) || !lastSettings) return;
        refreshFromSettings(lastSettings);
      }, 15 * 60 * 1000);
    }
  }

  const hostObj = typeof window !== "undefined" ? window : globalThis;

  hostObj.setAppThemeOverride = function (mode) {
    setOverride(mode);
  };

  hostObj.toggleCalmThemeMode = function () {
    setCalmMode(!isCalmMode());
  };

  hostObj.dismissHolidayBanner = function () {
    const ist = getIstanbulParts(new Date());
    const active = resolveCurrentTheme(new Date(), lastWeather);
    try {
      sessionStorage.setItem(BANNER_DISMISS_KEY, `${ist.dateStr}:${active.id}`);
    } catch (_) {}
    if (typeof document !== "undefined") {
      document.getElementById("theme-holiday-banner")?.classList.add("hidden");
    }
  };

  hostObj.openThemeSettings = function () {
    if (typeof document === "undefined") return;
    const btn = document.querySelector('[data-tab="settings"]');
    if (btn) btn.click();
    if (typeof window.switchSettingsSubTab === "function") {
      window.switchSettingsSubTab("general");
    }
    setTimeout(() => {
      document.getElementById("theme-settings-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 140);
  };

  hostObj.GarminThemeEngine = {
    init,
    refreshFromSettings,
    resolveHolidayTheme,
    resolveWeatherTheme,
    getNextUpcomingHoliday,
    resolveCurrentTheme,
    applyCurrentTheme,
    syncRibbonDisplay,
    getLiveWeather: () => lastWeather,
    setOverride,
    setCalmMode,
    isCalmMode,
    getAppearance,
    setAppearance,
    getCatalog: () => THEME_CATALOG,
  };
})();
