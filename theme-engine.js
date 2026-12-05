(function () {
  "use strict";

  const OVERRIDE_KEY = "garmincoach_theme_override_v1";
  const CALM_KEY = "garmincoach_theme_calm_v1";
  const BANNER_DISMISS_KEY = "garmincoach_theme_banner_dismiss_v1";
  const WEATHER_CACHE_KEY = "garmincoach_weather_theme_cache_v1";
  const WEATHER_TTL_MS = 20 * 60 * 1000;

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
    weather_cloudy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 18H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 11a3.5 3.5 0 0 1 .3 7z"/></svg>',
    weather_fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M17 13H7.5a3.5 3.5 0 0 1-.4-6.98 4.8 4.8 0 0 1 9.35.98A3 3 0 0 1 17 13z"/><line x1="5" y1="16.5" x2="19" y2="16.5"/><line x1="7" y1="20" x2="17" y2="20"/></svg>',
    weather_wind: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.59 4.59A2 2 0 1 1 11 8H2"/><path d="M12.59 19.41A2 2 0 1 0 14 16H2"/><path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"/></svg>',
    weather_sunny: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2.5" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.5"/><line x1="4.9" y1="4.9" x2="6.7" y2="6.7"/><line x1="17.3" y1="17.3" x2="19.1" y2="19.1"/><line x1="2.5" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.5" y2="12"/><line x1="4.9" y1="19.1" x2="6.7" y2="17.3"/><line x1="17.3" y1="6.7" x2="19.1" y2="4.9"/></svg>',
    weather_night: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/><path d="M17.5 4.5v2"/><path d="M16.5 5.5h2"/></svg>',
    holiday: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 14.6 8.5 20.6 9.3 16.2 13.5 17.3 19.5 12 16.6 6.7 19.5 7.8 13.5 3.4 9.3 9.4 8.5 12 3"/></svg>',
    classic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 20 9 4 6 12 2 12"/></svg>',
  };

  const PREVIEW_WEATHER_LABELS = {
    weather_snow: "Kar yağışlı",
    weather_rain: "Yağmurlu",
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
    if (ribbon) ribbon.dataset.atmo = active.id || "classic";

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
      } else if (!isHoliday && overrideMode === "classic") {
        condText = "Sade mod";
      }
      if (condText) {
        condEl.textContent = condText;
      } else if (!condEl.textContent || condEl.textContent === "Hava yükleniyor") {
        condEl.textContent = isHoliday ? "Canlı hava bekleniyor" : "Açık";
      }
    }

    const tempEl = document.getElementById("ribbon-weather-temp");
    if (tempEl && (tempEl.textContent === "--°" || !tempEl.textContent) && weather?.temp_c != null) {
      tempEl.textContent = `${Math.round(Number(weather.temp_c))}°`;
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
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.mode = "classic";
      this.atmoId = "classic";
      this.calm = false;
      this.rafId = null;
      this.lastTs = 0;
      this.elapsed = 0;
      this.entities = [];
      this.splashes = [];
      this.shootingStar = null;
      this.nextShootAt = 8;
      this.resizeObs = null;
      this.bound = false;
    }

    bind() {
      if (this.bound || typeof document === "undefined") return;
      this.canvas = document.getElementById("ribbon-weather-canvas");
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext("2d");
      this.bound = true;

      const stage = this.canvas.parentElement;
      const onResize = () => this.measure();
      if (typeof ResizeObserver !== "undefined" && stage) {
        this.resizeObs = new ResizeObserver(onResize);
        this.resizeObs.observe(stage);
      } else if (typeof window !== "undefined") {
        window.addEventListener("resize", onResize);
      }
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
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
      const h = Math.max(1, Math.round(rect.height || 104));
      const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 2);
      if (w === this.width && h === this.height && dpr === this.dpr) return;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.seedEntities();
      this.drawFrame(0);
    }

    resolveAtmoEffect(atmoId) {
      if (atmoId === "weather_snow" || atmoId === "yilbasi") return "snow";
      if (atmoId === "weather_rain") return "rain";
      if (atmoId === "weather_cloudy") return "cloudy";
      if (atmoId === "weather_fog") return "fog";
      if (atmoId === "weather_wind") return "wind";
      if (atmoId === "weather_sunny") return "sunny";
      if (atmoId === "weather_night") return "night";
      if (atmoId === "kasim10") return "memorial";
      if (atmoId && atmoId !== "classic") return "holiday";
      return "none";
    }

    setMode(atmoId, calm) {
      this.bind();
      const nextEffect = this.resolveAtmoEffect(atmoId);
      const changed = nextEffect !== this.mode || atmoId !== this.atmoId;
      this.atmoId = atmoId || "classic";
      this.mode = nextEffect;
      this.calm = Boolean(calm);
      if (changed) {
        this.splashes = [];
        this.shootingStar = null;
        this.nextShootAt = 6 + Math.random() * 6;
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
      if (prefersReduced || this.calm || this.mode === "memorial" || (typeof document !== "undefined" && document.hidden)) {
        return;
      }
      this.lastTs = performance.now();
      const loop = (now) => {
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
      const H = Math.max(88, this.height || 104);
      const list = [];

      if (this.mode === "snow") {
        const isYilbasi = this.atmoId === "yilbasi";
        const count = 64;
        for (let i = 0; i < count; i++) {
          const tier = i < 24 ? 0 : i < 48 ? 1 : 2;
          const r = tier === 0 ? 0.75 + Math.random() * 0.45 : tier === 1 ? 1.4 + Math.random() * 0.8 : 2.5 + Math.random() * 1.1;
          list.push({
            tier,
            x: Math.random() * W,
            y: Math.random() * H,
            r,
            vy: tier === 0 ? 11 + Math.random() * 7 : tier === 1 ? 18 + Math.random() * 11 : 28 + Math.random() * 14,
            amp: tier === 0 ? 5 : tier === 1 ? 11 : 17,
            freq1: 0.7 + Math.random() * 0.7,
            freq2: 1.5 + Math.random() * 0.9,
            phase: Math.random() * Math.PI * 2,
            alpha: tier === 0 ? 0.34 + Math.random() * 0.2 : tier === 1 ? 0.56 + Math.random() * 0.24 : 0.78 + Math.random() * 0.18,
            gold: isYilbasi && i % 5 === 0,
          });
        }
      } else if (this.mode === "rain") {
        const count = 56;
        for (let i = 0; i < count; i++) {
          const near = i >= 36;
          list.push({
            near,
            x: Math.random() * (W + 40) - 20,
            y: Math.random() * H,
            len: near ? 15 + Math.random() * 8 : 9 + Math.random() * 6,
            vy: near ? 290 + Math.random() * 90 : 190 + Math.random() * 60,
            vx: near ? -56 : -38,
            lw: near ? 1.15 : 0.75,
            alpha: near ? 0.34 + Math.random() * 0.2 : 0.16 + Math.random() * 0.12,
          });
        }
      } else if (this.mode === "cloudy") {
        const count = 7;
        for (let i = 0; i < count; i++) {
          const near = i >= 4;
          const lobes = [];
          const lobeCount = 4 + (i % 3);
          for (let j = 0; j < lobeCount; j++) {
            lobes.push({
              ox: (j - (lobeCount - 1) / 2) * (near ? 24 : 18) + (Math.random() - 0.5) * 10,
              oy: (Math.random() - 0.5) * 10,
              rx: near ? 36 + Math.random() * 20 : 28 + Math.random() * 16,
              ry: near ? 16 + Math.random() * 7 : 13 + Math.random() * 6,
            });
          }
          list.push({
            near,
            x: (i / count) * (W + 180) - 90,
            y: 16 + ((i * 29) % Math.max(26, H - 44)),
            vx: near ? 7 + Math.random() * 4 : 3.5 + Math.random() * 2.5,
            alpha: near ? 0.095 : 0.058,
            lobes,
          });
        }
      } else if (this.mode === "fog") {
        for (let i = 0; i < 5; i++) {
          list.push({
            kind: "band",
            x: (i * 0.23) * W,
            y: 14 + (i / 4) * (H - 28),
            w: W * (0.65 + (i % 2) * 0.25),
            h: 22 + (i % 3) * 8,
            dir: i % 2 === 0 ? 1 : -1,
            speed: 5 + i * 1.4,
            phase: i * 1.3,
            alpha: 0.055 + (i % 3) * 0.018,
          });
        }
        for (let i = 0; i < 22; i++) {
          list.push({
            kind: "mote",
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.9 + Math.random() * 1.3,
            vx: 6 + Math.random() * 8,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.16 + Math.random() * 0.18,
          });
        }
      } else if (this.mode === "wind") {
        for (let i = 0; i < 8; i++) {
          list.push({
            kind: "streak",
            x: Math.random() * (W + 140) - 140,
            y: 12 + ((i * 19) % Math.max(24, H - 24)),
            len: 55 + Math.random() * 75,
            vx: 110 + Math.random() * 90,
            curve: (Math.random() - 0.5) * 14,
            alpha: 0.14 + Math.random() * 0.14,
          });
        }
        for (let i = 0; i < 22; i++) {
          list.push({
            kind: "dust",
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.7 + Math.random() * 1.0,
            vx: 75 + Math.random() * 85,
            vy: (Math.random() - 0.5) * 12,
            alpha: 0.22 + Math.random() * 0.22,
          });
        }
      } else if (this.mode === "sunny") {
        for (let i = 0; i < 4; i++) {
          list.push({
            kind: "ray",
            angle: 2.15 + i * 0.16,
            width: 34 + i * 12,
            phase: i * 1.4,
            alpha: 0.065 + (i % 2) * 0.025,
          });
        }
        for (let i = 0; i < 20; i++) {
          list.push({
            kind: "mote",
            x: W * (0.28 + Math.random() * 0.72),
            y: Math.random() * H,
            r: 0.75 + Math.random() * 1.15,
            vx: -4 - Math.random() * 6,
            vy: 3 + Math.random() * 5,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.22 + Math.random() * 0.28,
          });
        }
      } else if (this.mode === "night") {
        for (let i = 0; i < 48; i++) {
          list.push({
            x: Math.random() * W,
            y: Math.random() * (H * 0.84),
            r: i % 7 === 0 ? 1.35 : 0.65 + Math.random() * 0.6,
            phase: Math.random() * Math.PI * 2,
            speed: 1.1 + Math.random() * 2.2,
            warm: i % 4 === 0,
            alpha: 0.35 + Math.random() * 0.55,
          });
        }
      } else if (this.mode === "holiday") {
        const isReligious = this.atmoId === "ramazan" || this.atmoId === "kurban";
        const isHalloween = this.atmoId === "halloween";
        const count = 30;
        for (let i = 0; i < count; i++) {
          list.push({
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.9 + Math.random() * 1.5,
            vy: -(7 + Math.random() * 11),
            sway: 6 + Math.random() * 8,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.28 + Math.random() * 0.42,
            tone: isReligious ? (i % 3 === 0 ? "star" : "amber") : isHalloween ? (i % 3 === 0 ? "amber" : "violet") : i % 3 === 0 ? "crimson" : "amber",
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

      const t = this.elapsed;

      if (this.mode === "snow") {
        for (const p of this.entities) {
          if (dt > 0) {
            p.y += p.vy * dt;
            if (p.y > H + 6) {
              p.y = -6;
              p.x = Math.random() * W;
            }
          }
          const swayX = p.x + Math.sin(t * p.freq1 + p.phase) * p.amp + Math.sin(t * p.freq2 + p.phase * 1.7) * (p.amp * 0.35);
          const drawX = ((swayX % (W + 12)) + (W + 12)) % (W + 12) - 6;
          const edgeFade = p.y > H * 0.78 ? Math.max(0.15, 1 - (p.y - H * 0.78) / (H * 0.24)) : 1;
          const a = p.alpha * edgeFade * (0.85 + 0.15 * Math.sin(t * 2.2 + p.phase));

          if (p.tier === 2) {
            const g = ctx.createRadialGradient(drawX, p.y, 0, drawX, p.y, p.r * 1.5);
            const col = p.gold ? `232,190,118` : `244,244,240`;
            g.addColorStop(0, `rgba(${col},${a.toFixed(3)})`);
            g.addColorStop(0.55, `rgba(${col},${(a * 0.52).toFixed(3)})`);
            g.addColorStop(1, `rgba(${col},0)`);
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.r * 1.5, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = p.gold ? `rgba(232,190,118,${a.toFixed(3)})` : `rgba(238,242,246,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(drawX, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.mode === "rain") {
        for (const p of this.entities) {
          if (dt > 0) {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.y >= H - 2) {
              if (p.near && this.splashes.length < 18 && Math.random() < 0.45) {
                this.splashes.push({ x: p.x, y: H - 2, vx: -12 + Math.random() * 24, vy: -(18 + Math.random() * 20), life: 0.24, max: 0.24 });
                this.splashes.push({ x: p.x, y: H - 2, vx: -18 + Math.random() * 36, vy: -(14 + Math.random() * 16), life: 0.22, max: 0.22 });
              }
              p.y = -p.len - Math.random() * 14;
              p.x = Math.random() * (W + 50);
            }
          }
          const dx = (p.vx / p.vy) * p.len;
          const grad = ctx.createLinearGradient(p.x - dx, p.y - p.len, p.x, p.y);
          grad.addColorStop(0, "rgba(186,214,232,0)");
          grad.addColorStop(1, `rgba(202,226,240,${p.alpha.toFixed(3)})`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = p.lw;
          ctx.beginPath();
          ctx.moveTo(p.x - dx, p.y - p.len);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
        }
        for (let i = this.splashes.length - 1; i >= 0; i--) {
          const sp = this.splashes[i];
          if (dt > 0) {
            sp.x += sp.vx * dt;
            sp.y += sp.vy * dt;
            sp.vy += 120 * dt;
            sp.life -= dt;
          }
          if (sp.life <= 0) {
            this.splashes.splice(i, 1);
            continue;
          }
          const a = (sp.life / sp.max) * 0.42;
          ctx.fillStyle = `rgba(206,228,242,${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 1, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (this.mode === "cloudy") {
        for (const c of this.entities) {
          if (dt > 0) {
            c.x += c.vx * dt;
            if (c.x > W + 110) c.x = -110;
          }
          for (const l of c.lobes) {
            const cx = c.x + l.ox;
            const cy = c.y + l.oy;
            ctx.save();
            ctx.translate(cx, cy);
            ctx.scale(1, l.ry / l.rx);
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, l.rx);
            g.addColorStop(0, `rgba(220,226,232,${c.alpha.toFixed(3)})`);
            g.addColorStop(0.55, `rgba(200,208,216,${(c.alpha * 0.55).toFixed(3)})`);
            g.addColorStop(1, "rgba(200,208,216,0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(0, 0, l.rx, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      } else if (this.mode === "fog") {
        for (const e of this.entities) {
          if (e.kind === "band") {
            if (dt > 0) {
              e.x += e.dir * e.speed * dt;
              if (e.dir > 0 && e.x > W + 40) e.x = -e.w - 40;
              if (e.dir < 0 && e.x + e.w < -40) e.x = W + 40;
            }
            const breathe = 0.78 + 0.22 * Math.sin(t * 0.55 + e.phase);
            const g = ctx.createLinearGradient(e.x, e.y, e.x + e.w, e.y);
            g.addColorStop(0, "rgba(218,224,226,0)");
            g.addColorStop(0.5, `rgba(218,224,226,${(e.alpha * breathe).toFixed(3)})`);
            g.addColorStop(1, "rgba(218,224,226,0)");
            ctx.fillStyle = g;
            ctx.fillRect(e.x, e.y - e.h / 2, e.w, e.h);
          } else {
            if (dt > 0) {
              e.x += e.vx * dt;
              if (e.x > W + 8) e.x = -8;
            }
            const y = e.y + Math.sin(t * 0.8 + e.phase) * 3;
            ctx.fillStyle = `rgba(226,230,228,${e.alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(e.x, y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.mode === "wind") {
        for (const e of this.entities) {
          if (e.kind === "streak") {
            if (dt > 0) {
              e.x += e.vx * dt;
              if (e.x > W + 40) {
                e.x = -e.len - 20;
                e.y = 10 + Math.random() * Math.max(20, H - 20);
              }
            }
            const g = ctx.createLinearGradient(e.x, e.y, e.x + e.len, e.y);
            g.addColorStop(0, "rgba(214,226,232,0)");
            g.addColorStop(0.5, `rgba(214,226,232,${e.alpha.toFixed(3)})`);
            g.addColorStop(1, "rgba(214,226,232,0)");
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(e.x, e.y);
            ctx.quadraticCurveTo(e.x + e.len * 0.5, e.y + e.curve, e.x + e.len, e.y);
            ctx.stroke();
          } else {
            if (dt > 0) {
              e.x += e.vx * dt;
              e.y += e.vy * dt;
              if (e.x > W + 8) e.x = -8;
              if (e.y < 4 || e.y > H - 4) e.vy *= -1;
            }
            ctx.fillStyle = `rgba(220,232,236,${e.alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.mode === "sunny") {
        const sunX = W * 0.92;
        const sunY = -H * 0.15;
        const glow = ctx.createRadialGradient(sunX, H * 0.08, 4, sunX, H * 0.08, Math.max(W * 0.42, 160));
        glow.addColorStop(0, "rgba(235,184,96,0.22)");
        glow.addColorStop(0.45, "rgba(212,148,58,0.08)");
        glow.addColorStop(1, "rgba(212,148,58,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        for (const e of this.entities) {
          if (e.kind === "ray") {
            const breathe = 0.72 + 0.28 * Math.sin(t * 0.7 + e.phase);
            const len = Math.max(W, H) * 1.1;
            const ex = sunX + Math.cos(e.angle) * len;
            const ey = sunY + Math.sin(e.angle) * len;
            const g = ctx.createLinearGradient(sunX, sunY, ex, ey);
            g.addColorStop(0, `rgba(240,196,112,${(e.alpha * breathe).toFixed(3)})`);
            g.addColorStop(1, "rgba(240,196,112,0)");
            ctx.strokeStyle = g;
            ctx.lineWidth = e.width;
            ctx.beginPath();
            ctx.moveTo(sunX, sunY);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          } else {
            if (dt > 0) {
              e.x += e.vx * dt;
              e.y += e.vy * dt;
              if (e.y > H + 6 || e.x < W * 0.2) {
                e.x = W * (0.45 + Math.random() * 0.55);
                e.y = -4;
              }
            }
            const a = e.alpha * (0.6 + 0.4 * Math.sin(t * 1.8 + e.phase));
            ctx.fillStyle = `rgba(244,210,138,${a.toFixed(3)})`;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (this.mode === "night") {
        for (const s of this.entities) {
          const a = s.alpha * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase)));
          ctx.fillStyle = s.warm ? `rgba(242,226,196,${a.toFixed(3)})` : `rgba(218,228,244,${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        if (dt > 0 && !this.shootingStar && t >= this.nextShootAt) {
          this.shootingStar = {
            x: W * (0.55 + Math.random() * 0.35),
            y: 8 + Math.random() * (H * 0.28),
            vx: -240,
            vy: 85,
            life: 0.45,
            max: 0.45,
          };
          this.nextShootAt = t + 9 + Math.random() * 6;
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
            const a = (sh.life / sh.max) * 0.72;
            const g = ctx.createLinearGradient(sh.x, sh.y, sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
            g.addColorStop(0, `rgba(244,242,235,${a.toFixed(3)})`);
            g.addColorStop(1, "rgba(244,242,235,0)");
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(sh.x, sh.y);
            ctx.lineTo(sh.x - sh.vx * 0.14, sh.y - sh.vy * 0.14);
            ctx.stroke();
          }
        }
      } else if (this.mode === "memorial") {
        const g = ctx.createRadialGradient(W * 0.86, H * 0.48, 2, W * 0.86, H * 0.48, 42);
        g.addColorStop(0, "rgba(212,148,58,0.22)");
        g.addColorStop(1, "rgba(212,148,58,0)");
        ctx.fillStyle = g;
        ctx.fillRect(W * 0.65, 0, W * 0.35, H);
      } else if (this.mode === "holiday") {
        for (const p of this.entities) {
          if (dt > 0) {
            p.y += p.vy * dt;
            if (p.y < -6) {
              p.y = H + 6;
              p.x = Math.random() * W;
            }
          }
          const dx = p.x + Math.sin(t * 1.1 + p.phase) * p.sway;
          const a = p.alpha * (0.6 + 0.4 * Math.sin(t * 2 + p.phase));
          const col =
            p.tone === "crimson"
              ? `216,96,88`
              : p.tone === "violet"
              ? `176,136,226`
              : p.tone === "star"
              ? `238,240,234`
              : `228,174,88`;
          ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(dx, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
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

  function getIstanbulParts(dateInput) {
    const dt = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
    try {
      const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Europe/Istanbul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const parts = {};
      fmt.formatToParts(dt).forEach((p) => {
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
    } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95) {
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
        `&current=temperature_2m,weather_code,wind_speed_10m,is_day,cloud_cover&timezone=Europe%2FIstanbul`;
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
          ? `Otomatik · ${active.shortLabel}`
          : `Önizleme · ${active.shortLabel}`;
      badgeEl.className = `badge ${overrideMode === "auto" ? "badge-ok" : "badge-info"}`;
    }

    const summaryEl = document.getElementById("theme-active-summary");
    if (summaryEl) {
      summaryEl.innerHTML =
        overrideMode === "auto"
          ? `<strong>Otomatik Üst Başlık Atmosferi:</strong> ${escapeStr(active.reason || active.name)}`
          : `<strong>Manuel Başlık Önizlemesi:</strong> ${escapeStr(active.name)} (Canlı hava/takvim moduna dönmek için <em>Otomatik</em> butonuna basın)`;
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
      .replace(/"/g, "&quot;");
  }

  function renderPreviewGrids(overrideMode) {
    const holGrid = document.getElementById("theme-preview-holidays");
    const wGrid = document.getElementById("theme-preview-weather");
    const holidayIds = ["ramazan", "kurban", "cumhuriyet", "nisan23", "mayis19", "agustos30", "kasim10", "yilbasi", "halloween"];
    const weatherIds = ["weather_sunny", "weather_night", "weather_cloudy", "weather_fog", "weather_rain", "weather_snow", "weather_wind"];

    if (holGrid) {
      holGrid.innerHTML = holidayIds
        .map((id) => {
          const t = THEME_CATALOG[id];
          const activeCls = overrideMode === id ? "active" : "";
          return `<button type="button" class="theme-chip ${activeCls}" onclick="setAppThemeOverride('${id}')">
            <span>${escapeStr(t.shortLabel)}</span>
          </button>`;
        })
        .join("");
    }

    if (wGrid) {
      wGrid.innerHTML = weatherIds
        .map((id) => {
          const t = THEME_CATALOG[id];
          const activeCls = overrideMode === id ? "active" : "";
          return `<button type="button" class="theme-chip ${activeCls}" onclick="setAppThemeOverride('${id}')">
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

    // Ana tema her zaman Karbon-Titanyum olarak kalır; atmosfer yalnızca üst başlıkta çalışır
    document.documentElement.dataset.theme = "classic";
    if (typeof window.applyChartDesignDefaults === "function") {
      window.applyChartDesignDefaults();
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", "#131412");
    }

    renderAmbientParticles();
    updateRibbonAtmosphere(active, overrideMode, lastWeather);
    ribbonAtmoStage.setMode(active.id, isCalmMode());
    updateBannerAndSettingsUi(active, overrideMode);
    return active;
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
    }
  }

  function init() {
    applyCurrentTheme();
    if (!hourlyTimer && typeof setInterval === "function") {
      hourlyTimer = setInterval(() => {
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
    setOverride,
    setCalmMode,
    isCalmMode,
    getCatalog: () => THEME_CATALOG,
  };
})();
