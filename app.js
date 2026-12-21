const SUPABASE_URL = "https://htooqswstuuzslvrgxsx.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5_1RDXV8unnW9ttkHEA_HQ_n8fJrt4I";
const ENGINE_URL = `${SUPABASE_URL}/functions/v1/garmin-coach-engine`;
const AUTH_STORAGE_KEY = "garmincoach_sb_session_v1";
const REMEMBER_PREF_KEY = "garmincoach_remember_pref_v1";
const PUBLIC_REGISTRATION_ENABLED = false;
const INVITE_REGISTRATION_ENABLED = true;
// v246 — Google ile giriş. Google Cloud OAuth istemcisi + Supabase Google sağlayıcısı açılınca true yapılır.
// GOOGLE_WEB_CLIENT_ID: Google Cloud "Web application" istemci kimliği (gizli değildir; APK'daki yerel giriş için).
const GOOGLE_LOGIN_ENABLED = true;
const GOOGLE_WEB_CLIENT_ID = "159414861506-1t35uh1p8d9mg3bopk4g3hdmfelrrs6s.apps.googleusercontent.com";
const ALERT_ACK_STORAGE_KEY = "garmincoach_ack_alerts_v1";
const ALLOWED_GARMIN_HOSTS = new Set(["personal.connectapi.garmin.com", "connectapi.garmin.com"]);
const ACTIVITY_LIST_COLS =
  "activity_id,activity_name,activity_type,start_time_local,duration_seconds,distance_meters,calories,avg_hr,max_hr,avg_speed,avg_cadence,elevation_gain,aerobic_te,anaerobic_te,training_load,start_lat,start_lon,location_name,hr_zones,exercise_sets,muscle_heatmap,session_comparison,ai_post_workout_analysis,created_at,user_id,post_workout_notified_at,auto_detected,source_app,route_preview";

const authStorageAdapter = {
  getItem(key) {
    try {
      const pref = localStorage.getItem(REMEMBER_PREF_KEY);
      if (pref === "0") return sessionStorage.getItem(key);
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch (_) {
      return null;
    }
  },
  setItem(key, value) {
    try {
      const pref = localStorage.getItem(REMEMBER_PREF_KEY);
      if (pref === "0") {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      } else {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      }
    } catch (_) {}
  },
  removeItem(key) {
    try { localStorage.removeItem(key); } catch (_) {}
    try { sessionStorage.removeItem(key); } catch (_) {}
  },
};

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { storage: authStorageAdapter },
});

const TAB_TITLES = {
  dashboard: "Ana Ekran",
  body: "Vücut",
  health: "Sağlık",
  workouts: "Antrenman",
  weekly: "Raporlar",
  archive: "Tüm kayıtlar",
  settings: "Ayarlar",
  admin: "Yönetim",
  me: "Sen",
  bp: "Tansiyon",
  challenge: "Mücadele",
};
const VALID_TABS = new Set(Object.keys(TAB_TITLES));

const IST_DT_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const IST_DATE_TR_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const IST_HOUR_EN_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  hour12: false,
});
const IST_DASH_TITLE_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "numeric",
  month: "long",
  weekday: "long",
});
const IST_ISO_EN_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Istanbul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const IST_CLOCK_TR_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const IST_WEEKDAY_LONG_TR_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  weekday: "long",
});
const IST_SYNC_LOG_FMT = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const state = {
  settings: null,
  biometrics: [],
  activities: [],
  weekly: null,
  monthly: null,
  notifications: [],
  hydrationTodayMl: 0,
  integration: null,
  syncLogs: [],
  selectedActivityId: null,
  workoutViewMode: "list",
  workoutSubTab: "overview",
  settingsSubTab: "general",
  workoutAiExpanded: false,
  activityFilter: "ALL",
  activityMixMode: "count",
  trendMode: "hrv",
  hrvChartMode: "night",
  hrChartMode: "intraday",
  bbChartMode: "intraday",
  stressChartMode: "trend14",
  moveDayMode: "today",
  moveChartMode: "steps",
  ceoMode: "daily",
  _activeAlertSig: null,
  _labSlideIndex: 0,
  _activeTab: "dashboard",
  _dirtyTabs: new Set(),
  _loadAllPromise: null,
  _pushListenersBound: false,
  charts: {
    trend: null,
    activitySeries: null,
    activityElev: null,
    customCompare: null,
    weekPair: null,
    weeklyZones: null,
    yearlyTrend: null,
    bbIntraday: null,
    hrvNight: null,
    intradayHr: null,
    labSleep: null,
    labStress: null,
    labVo2: null,
    labEndurance: null,
    labFitAge: null,
    labRespSpo2: null,
    labMove: null,
  },
  map: null,
  tileLayer: null,
  mapLayerMode: "dark",
  routeLayer: null,
  auth: {
    authenticated: false,
    userId: null,
    email: null,
    username: "Sporcu",
    accessToken: null,
    refreshToken: null,
  },
};

let _sessionLostHandled = false; // v291 — oturum kaybında giriş ekranına bir kez dönülür
async function apiCall(payload, retried = false) {
  let token = state.auth.accessToken;
  try {
    const { data } = await sb.auth.getSession();
    if (data?.session?.access_token) {
      token = data.session.access_token;
      state.auth.accessToken = data.session.access_token;
      state.auth.refreshToken = data.session.refresh_token || state.auth.refreshToken;
    }
  } catch (_) {}

  const res = await fetch(ENGINE_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_PUBLISHABLE_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  // v291 — 401: oturum sunucuda kapatılmış olabilir (başka cihazdan çıkış, şifre değişikliği). Bir kez yenilenip tekrar
  // denenir; yenileme kimlik hatasıyla reddedilirse oturum ölüdür → giriş ekranı (aksi halde uygulama girişli görünüp
  // her istekte sessizce hata alıyordu). Ağ hatasında çıkış yapılmaz.
  if (res.status === 401 && token && !retried) {
    const { data, error } = await sb.auth.refreshSession().catch((e) => ({ data: null, error: e }));
    if (data?.session?.access_token) {
      state.auth.accessToken = data.session.access_token;
      state.auth.refreshToken = data.session.refresh_token || state.auth.refreshToken;
      return apiCall(payload, true);
    }
    const st = Number(error?.status || 0);
    if (st >= 400 && st < 500 && !_sessionLostHandled) {
      _sessionLostHandled = true;
      showToast("Oturumun kapanmış; lütfen yeniden giriş yap.");
      window.logoutApp?.();
    }
  }
  // v246 — Profilsiz oturum (davet kodu girilmemiş Google hesabı) → "Kaydı tamamla" ekranı.
  if (res.status === 403) {
    res
      .clone()
      .json()
      .then((j) => {
        if (j?.code === "PROFILE_REQUIRED") showOAuthSignup();
      })
      .catch(() => {});
  }
  return res;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3600);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDuration(sec) {
  if (!sec) return "--";
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h > 0 ? `${h}s ${m}dk` : `${m} dk`;
}

function fmtIstanbulDateTime(isoStr) {
  if (!isoStr) return "--";
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return String(isoStr).slice(0, 16).replace("T", " ");
  return IST_DT_FMT.format(dt).replace(",", "");
}

function fmtDateDmy(val) {
  if (!val) return "--.--.----";
  if (val instanceof Date) {
    return IST_DATE_TR_FMT.format(val);
  }
  const m = String(val).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(val);
}

// v449 — Fotoğraf çekim zamanı yedek okuyucu (JPEG EXIF → dosya adı → file.lastModified).
window.VitalArcPhotoTime = (function () {
  const MIN_MS = Date.parse("2010-01-01T00:00:00Z");
  function buildLocal(y, mo, d, hh, mm, ss, source) {
    if (y < 2010 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) return null;
    const pad = (n) => String(n).padStart(2, "0");
    const date = `${y}-${pad(mo)}-${pad(d)}`;
    const time = `${pad(hh)}:${pad(mm)}`;
    const iso = `${date}T${time}:${pad(ss)}+03:00`;
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms) || ms < MIN_MS || ms > Date.now() + 86400000) return null;
    return { date, time, local: `${date}T${time}`, iso: new Date(ms).toISOString(), source };
  }
  function parseExifDateStr(s) {
    const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(String(s || "").trim());
    if (!m) return null;
    return buildLocal(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6], "exif");
  }
  function readAscii(view, offset, len) {
    let out = "";
    const end = Math.min(view.byteLength, offset + len);
    for (let i = offset; i < end; i++) {
      const ch = view.getUint8(i);
      if (ch === 0) break;
      out += String.fromCharCode(ch);
    }
    return out;
  }
  function scanIfd(view, tiff, ifdOff, le) {
    if (ifdOff <= 0 || tiff + ifdOff + 2 > view.byteLength) return {};
    const count = view.getUint16(tiff + ifdOff, le);
    const out = {};
    for (let i = 0; i < count; i++) {
      const e = tiff + ifdOff + 2 + i * 12;
      if (e + 12 > view.byteLength) break;
      const tag = view.getUint16(e, le);
      const type = view.getUint16(e + 2, le);
      const num = view.getUint32(e + 4, le);
      if (tag === 0x8769) {
        out.exifPtr = view.getUint32(e + 8, le);
      } else if ((tag === 0x9003 || tag === 0x9004 || tag === 0x0132) && type === 2 && num >= 19 && num <= 32) {
        const valOff = tiff + view.getUint32(e + 8, le);
        if (valOff + 19 <= view.byteLength) out[tag] = readAscii(view, valOff, num);
      }
    }
    return out;
  }
  function extractFromBuffer(buf) {
    try {
      const view = buf instanceof DataView ? buf : new DataView(buf);
      if (view.byteLength < 12 || view.getUint16(0, false) !== 0xFFD8) return null;
      let off = 2;
      while (off + 4 < view.byteLength) {
        const marker = view.getUint16(off, false);
        off += 2;
        if (marker === 0xFFDA || marker === 0xFFD9) break;
        const segLen = view.getUint16(off, false);
        if (segLen < 2 || off + segLen > view.byteLength) break;
        if (marker === 0xFFE1 && segLen >= 16 && readAscii(view, off + 2, 6) === "Exif") {
          const tiff = off + 8;
          const bo = view.getUint16(tiff, false);
          if (bo !== 0x4949 && bo !== 0x4D4D) return null;
          const le = bo === 0x4949;
          if (view.getUint16(tiff + 2, le) !== 42) return null;
          const ifd0Off = view.getUint32(tiff + 4, le);
          const ifd0 = scanIfd(view, tiff, ifd0Off, le);
          if (ifd0.exifPtr) {
            const ex = scanIfd(view, tiff, ifd0.exifPtr, le);
            const dt = parseExifDateStr(ex[0x9003]) || parseExifDateStr(ex[0x9004]);
            if (dt) return dt;
          }
          const dt0 = parseExifDateStr(ifd0[0x0132]);
          if (dt0) return dt0;
          return null;
        }
        off += segLen;
      }
    } catch (_) {}
    return null;
  }
  function parseFilenameTime(name) {
    const m = /(20\d{2})[-_]?([01]\d)[-_]?([0-3]\d)[-_ T.]([0-2]\d)[-_. ]?([0-5]\d)(?:[-_. ]?([0-5]\d))?/.exec(String(name || ""));
    if (!m) return null;
    return buildLocal(+m[1], +m[2], +m[3], +m[4], +m[5], m[6] ? +m[6] : 0, "filename");
  }
  function fromEpochMs(ms, source) {
    if (!Number.isFinite(ms) || ms < MIN_MS || ms > Date.now() + 300000) return null;
    const d = new Date(ms + 3 * 3600000);
    const iso = d.toISOString();
    const date = iso.slice(0, 10);
    const time = iso.slice(11, 16);
    return { date, time, local: `${date}T${time}`, iso: new Date(ms).toISOString(), source };
  }
  async function extract(file) {
    if (!file) return null;
    try {
      const name = String(file.name || "");
      const type = String(file.type || "");
      if ((/jpe?g/i.test(type) || /\.jpe?g$/i.test(name)) && typeof file.slice === "function") {
        const buf = await file.slice(0, 131072).arrayBuffer();
        const ex = extractFromBuffer(buf);
        if (ex) return ex;
      }
      const fn = parseFilenameTime(name);
      if (fn) return fn;
      return fromEpochMs(Number(file.lastModified), "file");
    } catch (_) {
      return null;
    }
  }
  function label(pt) {
    if (pt?.source === "exif") return "Fotoğraf çekim zamanından alındı";
    if (pt?.source === "filename") return "Dosya adındaki zamandan alındı";
    return "Dosya zamanından alındı";
  }
  return { extract, extractFromBuffer, parseFilenameTime, fromEpochMs, label };
})();

function startIstanbulClock() {
  // #pill-clock is hidden in header; kept as no-op for compatibility without background timer.
}

function getUserFirstName() {
  const raw = String(state.settings?.display_name || state.auth?.username || "").trim();
  if (!raw || raw.toLowerCase() === "sporcu") return "";
  const first = raw.split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : "";
}

function getUserInitials() {
  const raw = String(state.settings?.display_name || state.auth?.username || "").trim();
  if (!raw || raw.toLowerCase() === "sporcu") return "S";
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toLocaleUpperCase("tr-TR");
  }
  return parts[0].charAt(0).toLocaleUpperCase("tr-TR") || "S";
}

function getTimeGreeting(name) {
  let hr = new Date().getHours();
  try {
    const p = IST_HOUR_EN_FMT.formatToParts(new Date());
    const hObj = p.find((x) => x.type === "hour");
    if (hObj) hr = Number(hObj.value) % 24;
  } catch (_) {}
  const base =
    hr >= 5 && hr < 12 ? "Günaydın" :
    hr >= 12 && hr < 18 ? "Tünaydın" :
    hr >= 18 && hr < 23 ? "İyi akşamlar" :
    "İyi geceler";
  return name ? `${base}, ${name}` : "Ana Ekran";
}

function getDashboardDateTitle() {
  if (window.GarminProfile?.isBirthdayToday?.(state.settings)) {
    const fn = getUserFirstName();
    return fn ? `İyi ki doğdun, ${fn}` : "İyi ki doğdun";
  }
  try {
    const parts = IST_DASH_TITLE_FMT.formatToParts(new Date());
    const day = parts.find((p) => p.type === "day")?.value || "";
    const month = parts.find((p) => p.type === "month")?.value || "";
    const weekday = parts.find((p) => p.type === "weekday")?.value || "";
    const cap = (s) => (s ? s.charAt(0).toLocaleUpperCase("tr-TR") + s.slice(1) : "");
    if (day && month && weekday) {
      return `${day} ${cap(month)}, ${cap(weekday)}`;
    }
  } catch (_) {}
  return "Günlük özet";
}

// v125 — Sekme başına kaydırma hafızası (iOS / Material 3 alt menü davranışı).
// Tüm sekmeler tek pencere kaydırmasını paylaştığı için yeni sekme önceki sekmenin konumunda açılıyordu.
// Artık: her sekme kendi konumuna döner, ilk ziyaret en üstten başlar; aktif sekmeye tekrar dokununca en üste yumuşak kaydırır.
const tabScrollMemory = {};

// Senkron konumlanır: kodla yapılan sekme geçişlerinde (ör. tartı kaydına git) çağıran taraf
// click() sonrası kendi scrollIntoView'unu yapar ve o kazanır.
function restoreTabScroll(target, y) {
  window.scrollTo(0, y);
  if (!y) return;
  const applied = window.scrollY;
  if (applied >= y - 1) return;
  // İçerik henüz kısa olduğu için kırpıldıysa, arada kimse kaydırmadıysa bir kez daha dene
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (state._activeTab === target && Math.abs(window.scrollY - applied) < 2) window.scrollTo(0, y);
    })
  );
}

// v157 — Sekme geçiş yönü için sıra: alt menü sırası, ardından profil menüsü sekmeleri.
const TAB_VT_ORDER = ["dashboard", "workouts", "health", "bp", "body", "challenge", "me", "weekly", "archive", "settings", "admin"];
let tabVtSeq = 0;
function tabOrderIndex(tab) {
  const i = TAB_VT_ORDER.indexOf(tab);
  return i < 0 ? TAB_VT_ORDER.length : i;
}

function setupTabs() {
  document.querySelectorAll("[data-tab]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const target = btn.getAttribute("data-tab");
      if (!VALID_TABS.has(target)) return;
      const prevTab = state._activeTab;
      if (prevTab === "settings" && target !== "settings" && (state.settingsSubTab || "general") === "general" && !confirmLeaveSettingsForm()) return;
      // v221 — Sağlık'tayken Sağlık'a yeniden dokunmak Özet'e döndürür (alt sekmelerin "ana sayfası").
      if (prevTab === "health" && target === "health" && e.isTrusted &&
          document.getElementById("health-panel-overview")?.classList.contains("hidden")) {
        window.switchHealthSubTab?.("overview");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      // v222 — Antrenman'da da aynı: yeniden dokunmak (detay açıksa kapatıp) Özet'e döndürür.
      if (prevTab === "workouts" && target === "workouts" && e.isTrusted &&
          (state.workoutViewMode === "detail" || document.getElementById("wk-panel-overview")?.classList.contains("hidden"))) {
        state.workoutSubTab = "overview";
        if (state.workoutViewMode === "detail") window.closeWorkoutDetail?.();
        else window.switchWorkoutSubTab?.("overview");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      if (prevTab === target) {
        // Aktif sekmeye kullanıcı tekrar dokundu → en üste
        if (e.isTrusted && window.scrollY > 4 && !(target === "workouts" && state.workoutViewMode === "detail")) {
          triggerHapticTap(6);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }
      } else if (prevTab) {
        tabScrollMemory[prevTab] = window.scrollY;
      }
      state._activeTab = target;
      const applyTab = (viaVt = false) => {
        document.querySelectorAll("[data-tab]").forEach((b) =>
          b.classList.toggle("active", b.getAttribute("data-tab") === target)
        );
        // v159 — View Transition kullanılınca panelin kendi giriş animasyonu satır içi kapatılır; böylece
        // geçiş bitip html[data-vt-tab] kalktığında animasyon yeniden başlayıp içeriği bir kare boşaltmaz.
        document.querySelectorAll(".tab-panel").forEach((p) => {
          const on = p.id === `tab-${target}`;
          p.classList.toggle("active", on);
          p.style.animation = on && viaVt ? "none" : "";
        });
        // v229 — Mobil alt menü 5 öğe (Bugün · Antrenman · + · Sağlık · Mücadele): Vücut, Sağlık altında vurgulanır;
        // Sen ve Raporlar / Tüm kayıtlar / Ayarlar / Yönetim alt menüde yok, üst şeritteki profil düğmesi vurgulanır.
        const mobileOwner = target === "body" || target === "bp" ? "health" : null;
        if (mobileOwner) {
          document.querySelector(`.mobile-nav [data-tab="${mobileOwner}"]`)?.classList.add("active");
        }
        document.querySelectorAll(".mobile-nav [data-tab]").forEach((b) =>
          b.classList.contains("active") ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")
        );
        if (target === "me") window.renderMeHub?.();
        if (target === "challenge") window.VitalArcChallenge?.open?.();
        if (target === "bp") window.VitalArcBpScreen?.render?.();
        if (target === "body") {
          document.getElementById("body-sub-btn-cycle")?.classList.toggle(
            "hidden",
            document.getElementById("health-sub-btn-cycle")?.classList.contains("hidden") !== false
          );
        }
        const isProfileTab = target === "weekly" || target === "archive" || target === "settings" || target === "admin" || target === "me";
        document.getElementById("btn-profile-menu")?.classList.toggle("is-active-section", isProfileTab);
        document.querySelectorAll("[data-profile-tab]").forEach((el) =>
          el.classList.toggle("active", el.getAttribute("data-profile-tab") === target)
        );
        window.closeProfileMenu?.();
        const titleEl = document.getElementById("page-title");
        if (titleEl && TAB_TITLES[target]) {
          titleEl.textContent = target === "dashboard" ? getDashboardDateTitle() : TAB_TITLES[target];
        }
        document.getElementById("ufuk-context").setAttribute("aria-expanded", "false");
        renderTabIfDirty(target);
        if (target === "admin") {
          requestAnimationFrame(() => window.GarminAdmin?.loadOverview?.(false));
        }
        if (target === "dashboard") {
          requestAnimationFrame(syncLabCarouselHeight);
        }
        if (target === "weekly") {
          requestAnimationFrame(() => window.switchCeoMode(state.ceoMode || "daily"));
        }
        if (target === "body") {
          requestAnimationFrame(() => window.GarminBodyScale?.onTabShown?.());
        }
        if (target === "health") {
          requestAnimationFrame(() => window.GarminLabs?.onTabShown?.());
          requestAnimationFrame(() => window.VitalArcHealthHub?.render?.());
        }
        if (target === "settings") {
          requestAnimationFrame(() => window.switchSettingsSubTab?.(state.settingsSubTab || "general"));
        }
        if (target === "workouts") {
          if (state.workoutViewMode === "detail") {
            state.workoutViewMode = "list";
            renderWorkouts();
            tabScrollMemory.workouts = 0; // detaydan listeye dönüş: içerik değişti, baştan başla
            if (prevTab === target) window.scrollTo(0, 0);
          } else {
            window.switchWorkoutSubTab?.(state.workoutSubTab || "overview");
          }
          if (state.map) {
            setTimeout(() => state.map.invalidateSize(), 160);
          }
        }
        if (prevTab !== target) {
          // Kullanıcı dokunuşu → sekmenin kaldığı yer; kodla geçiş (derin bağlantı) → en üst, hedefe çağıran kaydırır
          restoreTabScroll(target, e.isTrusted ? tabScrollMemory[target] || 0 : 0);
        }
      };
      // v157 — Hareket katmanı: kullanıcı dokunuşuyla sekme değişince yönlü View Transition (sıraya göre sağa/sola).
      // Desteklemeyen tarayıcıda ya da "hareketi azalt" açıkken eskisi gibi anında geçer.
      const canVt =
        e.isTrusted &&
        prevTab &&
        prevTab !== target &&
        typeof document.startViewTransition === "function" &&
        !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      if (!canVt) {
        applyTab();
        return;
      }
      const rootEl = document.documentElement;
      const token = String(++tabVtSeq);
      rootEl.dataset.vtTab = tabOrderIndex(target) >= tabOrderIndex(prevTab) ? "fwd" : "back";
      rootEl.dataset.vtSeq = token;
      try {
        const vt = document.startViewTransition(() => applyTab(true));
        vt.ready.catch(() => {}); // art arda dokunuşta önceki geçiş atlanır; reddi sessizce yut
        vt.finished
          .catch(() => {})
          .finally(() => {
            if (rootEl.dataset.vtSeq === token) {
              delete rootEl.dataset.vtTab;
              delete rootEl.dataset.vtSeq;
            }
          });
      } catch (_) {
        delete rootEl.dataset.vtTab;
        delete rootEl.dataset.vtSeq;
        applyTab();
      }
    });
  });
}

function getIstanbulTodayIso() {
  try {
    return IST_ISO_EN_FMT.format(new Date());
  } catch (_) {
    return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

function getIstanbulHour() {
  try {
    const h = Number(IST_HOUR_EN_FMT.format(new Date()));
    return Number.isFinite(h) ? h % 24 : new Date().getHours();
  } catch (_) {
    return new Date().getHours();
  }
}

async function autoSyncGarminOnLaunch() {
  if (!state.auth.authenticated || !state.auth.userId) return;
  if (state._autoSyncInFlight) return;

  const isHc = Boolean(window.VitalArcHC?.isHealthConnectUser?.());
  if (isHc && !window.VitalArcHC?.isNativeAvailable?.()) {
    return;
  }

  const COOLDOWN_MS = 10 * 60 * 1000;
  const MIN_RETRY_MS = 60 * 1000;
  const uid = state.auth.userId;
  const storageKey = `garmin_auto_sync_${uid}`;
  const todayStr = getIstanbulTodayIso();
  const latestDate = state.biometrics?.[0]?.log_date || "";
  const needsToday = latestDate !== todayStr;

  let lastSyncTs = 0;
  try {
    if (typeof sessionStorage !== "undefined") {
      lastSyncTs = Number(sessionStorage.getItem(storageKey) || 0);
    }
  } catch (_) {}

  const elapsed = Number.isFinite(lastSyncTs) && lastSyncTs > 0 ? Date.now() - lastSyncTs : Infinity;
  if (elapsed < MIN_RETRY_MS) return;
  if (!needsToday && elapsed < COOLDOWN_MS) return;

  const latestUpdatedMs = state.biometrics?.[0]?.updated_at ? Date.parse(state.biometrics[0].updated_at) : 0;
  if (!needsToday && Number.isFinite(latestUpdatedMs) && Date.now() - latestUpdatedMs < 15 * 60 * 1000) {
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(storageKey, String(Date.now()));
      }
    } catch (_) {}
    return;
  }

  if (isHc) {
    const hcStatus = window.VitalArcHC?.getStatus?.();
    if (!hcStatus?.has_core_permissions && !(hcStatus?.granted_count > 0)) return;
    state._autoSyncInFlight = true;
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.setItem(storageKey, String(Date.now()));
      }
    } catch (_) {}
    try {
      await window.VitalArcHC.syncNow({ days: 7, silent: true });
    } catch (_) {
    } finally {
      state._autoSyncInFlight = false;
    }
    return;
  }

  state._autoSyncInFlight = true;
  const metaEl = typeof document !== "undefined" ? document.getElementById("home-live-meta") : null;
  const prevMeta = metaEl ? metaEl.textContent : "";
  if (metaEl) metaEl.textContent = "↻ Saat verileri güncelleniyor...";

  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(storageKey, String(Date.now()));
    }
  } catch (_) {}

  try {
    const res = await apiCall({ action: "gunlukGarminAnalizi", silent: true });
    if (!state.auth.authenticated || state.auth.userId !== uid) return;
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok !== false) {
      const [bioRes, actRes] = await Promise.all([
        sb.from("daily_biometrics").select("*").eq("user_id", uid).order("log_date", { ascending: false }).limit(365),
        sb.from("activities").select(ACTIVITY_LIST_COLS).eq("user_id", uid).order("start_time_local", { ascending: false }).limit(200),
      ]);
      if (!state.auth.authenticated || state.auth.userId !== uid) return;
      if (Array.isArray(bioRes.data)) state.biometrics = bioRes.data;
      if (Array.isArray(actRes.data)) {
        const prevTsMap = new Map(
          (state.activities || [])
            .filter((a) => a.time_series !== undefined || (Array.isArray(a.route_preview) && a.route_preview.length >= 2))
            .map((a) => [a.activity_id, { time_series: a.time_series, splits: a.splits, route_preview: a.route_preview }])
        );
        state.activities = actRes.data.map((a) => {
          const prev = prevTsMap.get(a.activity_id);
          if (!prev) return a;
          const next = { ...a };
          if (prev.time_series !== undefined) next.time_series = prev.time_series;
          if (prev.splits !== undefined) next.splits = prev.splits;
          if (!(Array.isArray(a.route_preview) && a.route_preview.length >= 2) && Array.isArray(prev.route_preview) && prev.route_preview.length >= 2) {
            next.route_preview = prev.route_preview;
          }
          return next;
        });
      }
      renderAll();
    } else if (metaEl && prevMeta) {
      metaEl.textContent = prevMeta;
    }
  } catch (_) {
    if (metaEl && prevMeta) metaEl.textContent = prevMeta;
  } finally {
    state._autoSyncInFlight = false;
  }
}

async function loadRemainingBiometrics(uid) {
  if (!uid || !state.auth.authenticated || state.auth.userId !== uid) return;
  if (window.VitalArcPlan && !window.VitalArcPlan.can("history_extended")) return;
  try {
    const { data, error } = await sb
      .from("daily_biometrics")
      .select("*")
      .eq("user_id", uid)
      .order("log_date", { ascending: false })
      .range(14, 364);
    if (error || !Array.isArray(data) || data.length === 0) return;
    if (!state.auth.authenticated || state.auth.userId !== uid) return;
    const seen = new Set((state.biometrics || []).map((b) => b.log_date));
    const extra = data.filter((b) => b?.log_date && !seen.has(b.log_date));
    if (!extra.length) return;
    state.biometrics = [...(state.biometrics || []), ...extra].sort((a, b) =>
      String(b.log_date || "").localeCompare(String(a.log_date || ""))
    );
    if (window.VitalArcFresh?.active()) state._dirtyTabs.add("workouts");
    ["dashboard", "weekly", "archive"].forEach((t) => state._dirtyTabs.add(t));
    const curTab = state._activeTab || "dashboard";
    if (curTab === "weekly" || curTab === "archive" || (curTab === "workouts" && window.VitalArcFresh?.active())) {
      renderTabContent(curTab);
    } else if (curTab === "dashboard" && document.getElementById("lab-carousel-section")?.classList.contains("is-open")) {
      renderDashboard();
    }
  } catch (_) {}
}

async function loadAllData() {
  if (!state.auth.authenticated || !state.auth.userId) return;
  if (state._loadAllPromise) return state._loadAllPromise;
  const uid = state.auth.userId;

  const task = (async () => {
    const [settingsRes, bioRes, actRes, weekRes, monthRes, notifRes, logsRes, intRes, hydRes, bpRes, ecgRes, manualRes, transferRes] = await Promise.all([
      sb.from("athlete_settings").select("*").eq("user_id", uid).maybeSingle(),
      sb.from("daily_biometrics").select("*").eq("user_id", uid).order("log_date", { ascending: false }).limit(14),
      sb.from("activities").select(ACTIVITY_LIST_COLS).eq("user_id", uid).order("start_time_local", { ascending: false }).limit(200),
      sb.from("weekly_strategies").select("*").eq("user_id", uid).order("week_start_date", { ascending: false }).limit(1),
      sb.from("monthly_reports").select("*").eq("user_id", uid).order("month_key", { ascending: false }).limit(1),
      sb.from("notifications").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(25),
      sb.from("sync_logs").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(20),
      apiCall({ action: "getIntegrationStatus" }).then((r) => r.json()).catch(() => null),
      sb.from("hydration_logs").select("id,amount_ml,log_date,created_at,activity_id").eq("user_id", uid).gte("log_date", hydrationWindowStart()).then((r) => r, () => ({ data: null, error: true })),
      sb.from("blood_pressure_logs").select("*").eq("user_id", uid).order("measured_at", { ascending: false }).limit(60).then((r) => r, () => ({ data: null, error: true })),
      sb.from("ecg_records").select("*").eq("user_id", uid).order("recorded_at", { ascending: false }).limit(40).then((r) => r, () => ({ data: null, error: true })),
      sb.from("manual_biometrics").select("*").eq("user_id", uid).order("log_date", { ascending: false }).limit(365),
      window.VitalArcFresh?.active() ? sb.from("sync_logs").select("job_type,created_at,status,details").eq("user_id",uid)
        .in("job_type",transferJobs).eq("status","OK").order("created_at",{ascending:false}).limit(1) : null,
    ]);

    if (!state.auth.authenticated || state.auth.userId !== uid) return;

    const prevTsMap = new Map(
      (state.activities || [])
        .filter((a) => a.time_series !== undefined || (Array.isArray(a.route_preview) && a.route_preview.length >= 2))
        .map((a) => [a.activity_id, { time_series: a.time_series, splits: a.splits, route_preview: a.route_preview }])
    );
    state.settings = settingsRes.data || null;
    VitalArcFresh.checkAccess(state.settings);
    state.biometrics = bioRes.data || [];
    state.manualBiometrics = manualRes.data || [];
    state.activities = (actRes.data || []).map((a) => {
      const prev = prevTsMap.get(a.activity_id);
      if (!prev) return a;
      const next = { ...a };
      if (prev.time_series !== undefined) next.time_series = prev.time_series;
      if (prev.splits !== undefined) next.splits = prev.splits;
      if (!(Array.isArray(a.route_preview) && a.route_preview.length >= 2) && Array.isArray(prev.route_preview) && prev.route_preview.length >= 2) {
        next.route_preview = prev.route_preview;
      }
      return next;
    });
    if (state.activities.length > 0 && !state.activities.some((a) => a.activity_id === state.selectedActivityId)) {
      if (window.VitalArcFresh?.active()) state.workoutViewMode = "list";
      state.selectedActivityId = state.activities[0].activity_id;
    }
    state.weekly = weekRes.data?.[0] || null;
    state.monthly = monthRes.data?.[0] || null;
    state.notifications = dropStaleUpdateNotifs(notifRes.data || []);
    state.syncLogs = logsRes.data || [];
    state.syncLogsError = Boolean(logsRes.error || transferRes?.error);
    state.latestTransfer = transferRes?.data?.[0];
    state.ecgLoadError = !Array.isArray(ecgRes?.data) || !!ecgRes.error;
    state.bpLoadError = !Array.isArray(bpRes?.data) || !!bpRes.error;
    applyHydrationRows(hydRes?.data);
    if (intRes?.ok) state.integration = intRes;

    window.GarminThemeEngine?.refreshFromSettings(state.settings);
    // v240 — "Hesabımı sil": bekleyen silme varsa tam ekran iptal penceresi
    window.VitalArcAccountDelete?.init?.({
      isOwner: () => state.auth.userId === SCALE_EXPORT_OWNER_UID,
      apiCall,
      getSettings: () => state.settings,
      logout: () => window.logoutApp(),
      reload: () => loadAllData(),
      toast: showToast,
    });
    window.VitalArcAccountDelete?.checkPending?.();
    window.VitalArcHC?.init?.({
      getSettings: () => state.settings,
      getIntegration: () => state.integration,
      getAuth: () => state.auth,
      apiCall,
      loadAllData,
      toast: showToast,
      escapeHtml,
      engineUrl: ENGINE_URL,
    });
    window.VitalArcAiSettings?.init?.({
      apiCall,
      getIntegration: () => state.integration,
      loadAllData,
      toast: showToast,
    });
    // v166 — Pro deneme / mağaza: plan modülüne API, yeniden yükleme ve Supabase istemcisi verilir.
    window.VitalArcPlan?.configure?.({ apiCall, reload: () => loadAllData(), toast: showToast, sb });
    window.VitalArcPlan?.initForUser?.(state.settings, state.auth);
    window.VitalArcBilling?.init?.(state.auth.userId);
    window.GarminAiInsights?.initForUser(state.settings, state.auth, sb);
    const scaleReady = window.GarminBodyScale?.initForUser(state.auth, sb);
    const medsReady = window.GarminMeds?.initForUser(state.auth, sb);
    if (VitalArcFresh.active()) {
      await Promise.all([scaleReady,medsReady]);
      if (state.auth.userId !== uid) return;
    }
    window.VitalArcChallenge?.initForUser?.(state.auth, sb);
    window.GarminLabs?.initForUser(state.auth, sb);
    window.VitalArcCardio?.init?.({
      sb,
      getAuth: () => state.auth,
      apiCall,
      toast: showToast,
      escapeHtml,
      onChanged: (reloadDash) => {
        if (reloadDash) renderDashboard();
        window.VitalArcReminders?.sync?.();
      },
    });
    window.VitalArcCardio?.setData?.(bpRes?.data || [], ecgRes?.data || []);
    window.GarminAdmin?.initForUser?.(state.settings, state.auth, apiCall, sb);
    try {
      await window.GarminCycle?.initForUser?.(state.settings, state.auth, sb);
    } catch (_) {}
    if (!state.auth.authenticated || state.auth.userId !== uid) return;
    renderAll();
    updateGarminOnboardingBanner();
    loadRemainingBiometrics(uid);
    // v235 — Tansiyon ve Erken yat hatırlatıcıları (her yüklemede yeniden kurulur; HC eşitlemesi de buradan geçer)
    window.VitalArcReminders?.init?.({
      getAuth: () => state.auth,
      getBiometrics: () => state.biometrics,
      todayIso: getIstanbulTodayIso,
      getSettings: () => state.settings,
      sb,
      toast: showToast,
    });

    if (!state._autoGpsChecked && shouldAutoRefreshLiveGps(state.settings)) {
      state._autoGpsChecked = true;
      detectLiveBrowserGps(true);
    }

    autoSyncGarminOnLaunch();
    // v199 — Health Connect tansiyon izleyici: açılışta yeni ölçümü hemen sor (APK v1.0.41+)
    setTimeout(() => window.VitalArcHC?.bpQuickCheck?.(), 2500);
    // Yönetim paneli sürüm/telefon rozeti için istemci bilgisini bildir (değiştiyse veya günde bir)
    window.VitalArcUpdater?.syncUserPrefs?.(apiCall, state.settings);
    // v151 — İlk giriş anketi (yeni hesapta bir kez otomatik açılır) ve Ayarlar → Hedeflerim
    window.VitalArcOnboarding?.attach?.({
      sb,
      userId: uid,
      getSettings: () => state.settings || {},
      onSaved: (patch) => {
        if (state.settings) Object.assign(state.settings, patch);
        renderDashboard();
        if (patch.focus_mode) renderSettings();
      },
    });
    setTimeout(() => window.VitalArcUpdater?.reportClientInfo?.(apiCall, state.settings?.client_info), 4000);
  })();

  state._loadAllPromise = task;
  try {
    await task;
  } finally {
    if (state._loadAllPromise === task) state._loadAllPromise = null;
  }
}

function shouldAutoRefreshLiveGps(settings) {
  if (!settings || String(settings.manual_city_override || "").trim().length > 0) return false;
  if (settings.location_source === "DEFAULT") return true;
  const gpsIso = settings.weather_cache?.live_gps?.updated_at;
  const gpsMs = gpsIso ? Date.parse(gpsIso) : NaN;
  return !Number.isFinite(gpsMs) || Date.now() - gpsMs > 30 * 60 * 1000;
}

function renderTabContent(tab) {
  state._dirtyTabs.delete(tab);
  if (tab === "dashboard") renderDashboard();
  else if (tab === "workouts") renderWorkouts();
  else if (tab === "weekly") {
    renderWeekly();
    if (state.ceoMode === "monthly") renderMonthly();
    else if (state.ceoMode === "yearly") renderYearly();
    else if (state.ceoMode === "daily") {
      try { renderCustomCompareChart(); } catch (_) {}
    }
    renderReportSummary();
  } else if (tab === "archive") renderArchive(true);
  else if (tab === "settings") renderSettings();
}

function renderTabIfDirty(tab) {
  if (state._dirtyTabs.has(tab)) {
    renderTabContent(tab);
  }
}

function renderAll() {
  renderTopbar();
  renderNotifications();
  ["dashboard", "workouts", "weekly", "archive", "settings"].forEach((t) => state._dirtyTabs.add(t));
  renderTabContent(state._activeTab || "dashboard");
  window.VitalArcPlan?.applyUiLocks?.();
  window.VitalArcPickers?.smartTick?.();
}

window.openWatchSettings = function () {
  document.querySelector('.nav-btn[data-tab="settings"]')?.click();
  window.switchSettingsSubTab?.("connections");
  setTimeout(() => {
    const inp = document.getElementById("inp-watch-model");
    if (inp) {
      inp.scrollIntoView({ behavior: "smooth", block: "center" });
      inp.focus();
    }
  }, 140);
};

function renderTopbar() {
  const s = state.settings;
  const latest = state.biometrics[0];
  const firstName = getUserFirstName();
  window.__GC_FIRST_NAME = firstName;

  const sideNameEl = document.getElementById("side-athlete-name");
  if (sideNameEl) sideNameEl.textContent = firstName ? `Merhaba, ${firstName}` : "Sporcu Profili";
  window.__VA_SETTINGS = s || null;
  window.VitalArcBgLocation?.onSettings?.(s || null);
  window.VitalArcPlan?.setZodiac?.(window.GarminProfile?.getZodiacBadge?.(s) || null);
  const ribbonBadgeEl = document.getElementById("ribbon-plan-badge");
  if (ribbonBadgeEl) ribbonBadgeEl.classList.toggle("is-birthday", Boolean(window.GarminProfile?.isBirthdayToday?.(s)));
  const gInfo = window.GarminProfile?.getGenderBadge?.(s) || { show: false };
  ["side-gender-badge", "ribbon-gender-badge"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (gInfo.show) {
      el.textContent = gInfo.symbol;
      el.title = `Cinsiyet: ${gInfo.label}`;
      el.className = `gender-mini-badge ${gInfo.cls}`;
    } else {
      el.textContent = "";
      el.className = "gender-mini-badge hidden";
    }
  });
  const fullDisplayName = String(state.settings?.display_name || "").trim();
  const authPillEl = document.getElementById("pill-auth-user");
  if (authPillEl) {
    authPillEl.textContent = fullDisplayName && fullDisplayName.toLowerCase() !== "sporcu" ? fullDisplayName : firstName || "Hesabım";
  }
  const initials = getUserInitials();
  const avatarInitEl = document.getElementById("profile-avatar-initials");
  if (avatarInitEl) avatarInitEl.textContent = initials;
  const headInitEl = document.getElementById("profile-head-initials");
  if (headInitEl) headInitEl.textContent = initials;

  const dev = s?.weather_cache?.garmin_device || null;
  const watchName = s?.device_model || dev?.name || null;
  const brandLabel = s?.device_brand === "samsung" ? "Samsung Saat" : s?.device_brand === "fitbit" ? "Fitbit Saat" : "Garmin Saat";
  applyBrandScope();
  const watchTxt = watchName ? watchName : `${brandLabel} (Ayarla)`;
  const brandWatchEl = document.getElementById("brand-watch-label");
  if (brandWatchEl) brandWatchEl.textContent = watchTxt;
  const mobileWatchEl = document.getElementById("mobile-watch-pill");
  if (mobileWatchEl) mobileWatchEl.textContent = watchTxt;
  const profileSubEl = document.getElementById("profile-head-sub");
  if (profileSubEl) {
    profileSubEl.textContent = `${watchName || brandLabel} · Hazırlık ${latest?.readiness_score ?? "--"}/100`;
  }

  // v392 — Başlık açık sekmeye göre: hesap değişiminde çıkış "Ana Ekran" yazar, sekme ise yerinde kalabilir.
  const activeTab = document.querySelector(".tab-panel.active")?.id?.replace(/^tab-/, "");
  const titleEl = document.getElementById("page-title");
  if (titleEl && TAB_TITLES[activeTab]) {
    titleEl.textContent = activeTab === "dashboard" ? getDashboardDateTitle() : TAB_TITLES[activeTab];
  }

  if (s) {
    // S1 — doğum tarihi boş olabilir: yaş bilinmiyorsa yazılmaz (sahte 1990 yok).
    const age = window.GarminProfile?.getAgeInfo?.(s)?.age ?? (s.birth_year ? new Date().getFullYear() - Number(s.birth_year) : null);
    const focusShort = window.GarminProfile?.getFocusProfile?.(s.focus_mode)?.shortLabel || "Spor";
    document.getElementById("side-athlete-sub").textContent =
      `${age != null ? `${age} yaş · ` : ""}${s.base_rhr ?? 60} RHR · ${s.base_hrv_min ?? 45}–${s.base_hrv_max ?? 75} HRV · ${focusShort}`;
    const srcMap = {
      LIVE_GPS: "Canlı GPS",
      GARMIN_GPS: "Garmin GPS",
      GPS_ACTIVITY: "Garmin GPS",
      MANUAL: "Manuel",
      DEFAULT: "Varsayılan",
    };
    const srcLabel = srcMap[s.location_source] || "Varsayılan";
    const locEl = document.getElementById("pill-location");
    if (locEl) {
      locEl.textContent = s.active_city || s.default_city || "--";
      locEl.title = `Konum Kaynağı: ${srcLabel} · Yenilemek için tıklayın`;
    }
  }
  const shortDate = (d) => fmtDateDmy(d).slice(0, 5);
  const dateEl = document.getElementById("pill-date");
  if (latest) {
    if (dateEl) dateEl.textContent = shortDate(latest.log_date);
    document.getElementById("side-readiness-chip").textContent = `${latest.readiness_score ?? "--"}/100`;
  } else {
    if (dateEl) dateEl.textContent = shortDate(new Date());
    document.getElementById("side-readiness-chip").textContent = "--/100";
  }

  const weatherPill = document.getElementById("pill-weather");
  const sepWeather = document.getElementById("ribbon-sep-weather");
  if (weatherPill) weatherPill.classList.add("hidden");
  if (sepWeather) sepWeather.classList.add("hidden");

  const w = latest?.evening_weather || null;
  const nowHr = getIstanbulHour();
  const liveSlot = Array.isArray(w?.hourly_slots)
    ? w.hourly_slots.find((sl) => (sl?.day_offset ?? 0) === 0 && parseInt(String(sl?.hour || "").slice(0, 2), 10) === nowHr)
    : null;
  const liveThemeWeather = window.GarminThemeEngine?.getLiveWeather?.() || null;
  const effTemp = liveSlot?.temp_c ?? w?.temp_c ?? liveThemeWeather?.temp_c;
  const effFeels = liveSlot?.feels_like_c ?? w?.feels_like_c ?? liveThemeWeather?.feels_like_c;
  const effWind = liveSlot?.wind_kmh ?? w?.wind_kmh ?? liveThemeWeather?.wind_kmh;
  const effProb = Number(liveSlot?.precip_prob ?? w?.precip_prob ?? 0);
  const effAqi = liveSlot?.aqi ?? w?.aqi_max;
  const hasGarminTemp = (liveSlot?.temp_c ?? w?.temp_c) != null;
  const sourceTag = hasGarminTemp ? "garmin" : liveThemeWeather ? "live" : "";

  const ribbonTempEl = document.getElementById("ribbon-weather-temp");
  const ribbonCondEl = document.getElementById("ribbon-weather-cond");
  const ribbonMetaEl = document.getElementById("ribbon-weather-meta");

  if (effTemp != null) {
    const tempVal = Math.round(Number(effTemp));
    const feelsVal = effFeels != null ? Math.round(Number(effFeels)) : null;
    if (ribbonTempEl) {
      ribbonTempEl.textContent = `${tempVal}°`;
      if (sourceTag) ribbonTempEl.dataset.source = sourceTag;
    }

    if (ribbonCondEl) {
      const garminCond = effProb >= 55 ? "Yağışlı" : Number(effWind) >= 24 ? "Rüzgarlı" : "Açık";
      ribbonCondEl.dataset.garminCond = garminCond;
      if (!ribbonCondEl.textContent || ribbonCondEl.textContent === "Hava yükleniyor") {
        ribbonCondEl.textContent = garminCond;
      }
    }

    if (ribbonMetaEl) {
      const metaParts = [];
      if (feelsVal != null && Number.isFinite(feelsVal)) metaParts.push(`Hiss. ${feelsVal}°`);
      if (Number.isFinite(effProb) && effProb >= 30) metaParts.push(`%${Math.round(effProb)} yağış`);
      else if (effWind != null && Number.isFinite(Number(effWind))) metaParts.push(`${Math.round(Number(effWind))} km/s`);
      if (effAqi != null && Number.isFinite(Number(effAqi))) metaParts.push(`AQI ${Math.round(Number(effAqi))}`);
      ribbonMetaEl.textContent = metaParts.join(" · ") || "--";
      if (sourceTag) ribbonMetaEl.dataset.source = sourceTag;
    }
  } else {
    if (ribbonTempEl) {
      ribbonTempEl.textContent = "--°";
      delete ribbonTempEl.dataset.source;
    }
    if (ribbonMetaEl) {
      ribbonMetaEl.textContent = "--";
      delete ribbonMetaEl.dataset.source;
    }
  }

  window.GarminThemeEngine?.syncRibbonDisplay?.();

  const syncEl = document.getElementById("pill-sync-time");
  const sepSync = document.getElementById("ribbon-sep-sync");
  if (syncEl) {
    const rawUpdated = latest?.updated_at;
    const ms = rawUpdated ? Date.parse(rawUpdated) : NaN;
    if (Number.isFinite(ms)) {
      const diffMs = Date.now() - ms;
      let stampText = "";
      if (diffMs >= 0 && diffMs < 120000) {
        stampText = "Az önce";
      } else {
        const dt = new Date(ms);
        const hm = dt.toLocaleTimeString("tr-TR", {
          timeZone: "Europe/Istanbul",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        const istDay = (d) =>
          d.toLocaleDateString("en-CA", {
            timeZone: "Europe/Istanbul",
          });
        if (istDay(dt) === istDay(new Date())) {
          stampText = hm;
        } else {
          const dm = dt.toLocaleDateString("tr-TR", {
            timeZone: "Europe/Istanbul",
            day: "2-digit",
            month: "2-digit",
          });
          stampText = `${dm} ${hm}`;
        }
      }
      syncEl.textContent = stampText;
      syncEl.title = `Son saat senkronu: ${new Date(ms).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`;
      syncEl.classList.remove("hidden");
      sepSync?.classList.remove("hidden");
    } else {
      syncEl.classList.add("hidden");
      sepSync?.classList.add("hidden");
    }
  }
}

window.scrollToWeatherCard = function () {
  const dashBtn = document.querySelector('[data-tab="dashboard"]');
  if (dashBtn && !document.getElementById("tab-dashboard")?.classList.contains("active")) {
    dashBtn.click();
  }
  window.toggleWeatherAccordion?.(true);
  setTimeout(() => {
    const el = document.getElementById("evening-weather-card") || document.getElementById("evening-weather-stats") || document.getElementById("weather-source-label");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 120);
};

function computeClientReadinessComponents(bio) {
  const s = state.settings || {};
  const bb = Math.min(100, Math.max(0, bio.body_battery_max ?? 0));
  const slp = Math.min(100, Math.max(0, bio.sleep_score ?? 0));

  const hrvVal = bio.hrv_nightly_avg ?? 62;
  const baseMin = Number(s.base_hrv_min ?? 59);
  const baseMax = Number(s.base_hrv_max ?? 74);
  const hrvWarn = Number(s.hrv_warn_threshold ?? 48);
  const hrvExt = Number(s.hrv_extreme_threshold ?? 40);
  const peak = Math.round((baseMin + baseMax) / 2);
  let hrvScore = 85;
  if (hrvVal >= peak) hrvScore = 100;
  else if (hrvVal >= baseMin) hrvScore = Math.round(85 + ((hrvVal - baseMin) / Math.max(1, peak - baseMin)) * 15);
  else if (hrvVal >= hrvWarn) hrvScore = Math.round(60 + ((hrvVal - hrvWarn) / Math.max(1, baseMin - hrvWarn)) * 25);
  else if (hrvVal >= hrvExt) hrvScore = Math.round(30 + ((hrvVal - hrvExt) / Math.max(1, hrvWarn - hrvExt)) * 30);
  else hrvScore = Math.max(10, 30 - (hrvExt - hrvVal) * 2);

  const rhrVal = bio.rhr ?? 46;
  const baseRhr = Number(s.base_rhr ?? 46);
  const rhrWarn = Number(s.rhr_warn_threshold ?? 51);
  const rhrExt = Number(s.rhr_extreme_threshold ?? 55);
  let rhrScore = 100;
  if (rhrVal <= baseRhr) rhrScore = 100;
  else if (rhrVal <= rhrWarn) rhrScore = Math.round(100 - ((rhrVal - baseRhr) / Math.max(1, rhrWarn - baseRhr)) * 35);
  else if (rhrVal <= rhrExt) rhrScore = Math.round(65 - ((rhrVal - rhrWarn) / Math.max(1, rhrExt - rhrWarn)) * 35);
  else rhrScore = Math.max(10, 30 - (rhrVal - rhrExt) * 4);

  return [
    { label: window.VitalArcFresh?.active?.() ? "Vital Enerji Maks (%30)" : "Body Battery Maks (%30)", raw: `${bb}/100`, score: bb, color: "#5b9bd5" },
    { label: "Uyku Skoru (%30)", raw: `${slp}/100`, score: slp, color: "#8f88d6" },
    { label: "Kalp Dengesi · HRV (%25)", raw: `${hrvVal} puan`, score: hrvScore, color: "#5ba87d" },
    { label: "Dinlenik Nabız (%15)", raw: `${rhrVal} atım/dk`, score: rhrScore, color: "#d4943a" },
  ];
}

// v378 — Hazırlık başlığı "sen" diliyle (kullanıcı kararı) ve en çok 3 rozet: puanı en çok taşıyan ve en çok düşüren
// ölçüm (yalnız gerçekten gelen değerler) + 7 günlük eğilim. Ton: good ≥80, warn ≥55, bad.
function readinessLabel(score) {
  return score >= 80 ? "Formdasın" : score >= 60 ? "Dengedesin" : score >= 45 ? "Toparlanıyorsun" : "Dinlenme zamanı";
}
window.readinessLabel = readinessLabel;
window.readinessBadges = (bio, scores) => {
  if (!bio) return [];
  const c = computeClientReadinessComponents(bio);
  const base = Number(state.settings?.base_rhr ?? 46);
  const items = [
    bio.body_battery_max != null && { s: c[0].score, t: `Enerji ${c[0].score}` },
    bio.sleep_score != null && { s: c[1].score, t: `Uyku ${c[1].score}` },
    bio.hrv_nightly_avg != null && { s: c[2].score, t: c[2].score >= 85 ? "HRV dengeli" : c[2].score >= 60 ? "HRV biraz düşük" : "HRV düşük" },
    bio.rhr != null && { s: c[3].score, t: Number(bio.rhr) <= base ? "Nabız sakin" : `Nabız +${Math.round(Number(bio.rhr) - base)}` },
  ].filter(Boolean).sort((a, b) => b.s - a.s);
  const tone = (n) => (n >= 80 ? "good" : n >= 55 ? "warn" : "bad");
  const out = items.length ? [items[0]] : [];
  if (items.length > 1) out.push(items[items.length - 1]);
  const res = out.map((x) => ({ tone: tone(x.s), text: x.t }));
  const v = (scores || []).map((n) => (n == null ? null : Math.round(Number(n))));
  const today = v[v.length - 1];
  if (today != null) {
    const prev = v.slice(0, -1).filter((n) => n != null);
    let up = 1, down = 1;
    for (let i = v.length - 1; i > 0 && v[i] != null && v[i - 1] != null && v[i] > v[i - 1]; i--) up++;
    for (let i = v.length - 1; i > 0 && v[i] != null && v[i - 1] != null && v[i] < v[i - 1]; i--) down++;
    const y = v[v.length - 2];
    let t = "";
    if (prev.length >= 3 && today > Math.max(...prev)) t = "↑ 7 günün en iyisi";
    else if (up >= 3) t = `↑ ${up} gündür yükseliyor`;
    else if (down >= 3) t = `↓ ${down} gündür düşüyor`;
    else if (y != null && Math.abs(today - y) >= 5) t = today > y ? `↑ dünden +${today - y}` : `↓ dünden −${y - today}`;
    if (t) res.push({ tone: "trend", text: t });
  }
  return res;
};

function renderSleepDebtAndBedtime(targetId = "sleep-debt-box", variant = "") {
  const box = document.getElementById(targetId);
  if (!box) return;
  const recentSleep = state.biometrics.slice(0, 7).filter((d) => Number(d.sleep_seconds || 0) > 0);
  if (!recentSleep.length) {
    box.innerHTML = `<span class="card-sub">Uyku borcu hesabı için veri bekleniyor.</span>`;
    return;
  }
  const targetH = 7.5;
  const avgH = recentSleep.reduce((s, d) => s + Number(d.sleep_seconds) / 3600, 0) / recentSleep.length;
  const netDebtH = Math.max(
    0,
    recentSleep.reduce((s, d) => s + (targetH - Number(d.sleep_seconds) / 3600), 0)
  );
  const bedtime = netDebtH >= 4 ? "22:15" : netDebtH >= 2 ? "22:45" : "23:15";
  const statusClr = netDebtH >= 4 ? "#f59e0b" : netDebtH >= 2 ? "#38bdf8" : "#34c78a";
  if (variant === "lab") {
    box.innerHTML = `<div><span>Haftalık uyku borcu</span><b class="mono" style="color:${netDebtH >= 2 ? "var(--accent)" : "var(--text)"}">${netDebtH.toFixed(1).replace(".", ",")} sa</b></div>
      <div><span>En geç yatış önerisi</span><b class="mono">${bedtime}</b></div>`;
    return;
  }
  box.innerHTML = `
    <div>
      😴 <strong>7G Uyku Ort:</strong> <span class="mono">${avgH.toFixed(1)} sa</span> ·
      <strong>Uyku Borcu:</strong> <span class="mono" style="color:${statusClr};">${netDebtH.toFixed(1)} sa</span>
      <span class="card-sub">(Hedef ${targetH} sa/gece)</span>
    </div>
    <span class="badge ${netDebtH >= 4 ? "badge-warn" : "badge-ok"} mono">🌙 En Geç Yatış: ${bedtime}</span>
  `;
}

function describeRedFlag(f) {
  const val = f?.value != null ? f.value : "--";
  const thr = f?.threshold != null ? f.threshold : "--";
  const m = String(f?.metric || "").toUpperCase();
  if (m === "SLEEP_STRESS") {
    return `Uyku Stresi ${val} (Eşik ≥${thr}): Gece sinir sistemi tam gevşeyememiş (geç akşam yemeği, kafein veya birikmiş yorgunluk etkisi olabilir). Bugün zorlayıcı setlerden kaçınıp Z2 yürüyüş ve erken uyku hedefle.`;
  }
  if (m === "RHR") {
    return `Dinlenik Nabız ${val} atım/dk (Sınır ≥${thr} atım/dk): Kalp normal seviyesinin üzerinde çalışıyor; yorgunluk veya başlangıç aşamasında stres/enfeksiyon göstergesi olabilir. Yüksek nabızlı yüklenmeyi ertele.`;
  }
  if (m === "HRV") {
    return `Kalp Dengesi ${val} puan (Sınır ≤${thr} puan): Vücut tam dinlenememiş ve stres altında. Ağırlık/sprint yükünü düşürüp hafif esneme ve ek dinlenmeye odaklan.`;
  }
  if (m === "RESP") {
    return `Gece Solunumu ${val} nefes/dk (Sınır ≥${thr} nefes/dk): Solunum hızı normalin üstünde seyretmiş; uyku kalitesi ve toparlanma verimi düşmüş olabilir. Kontrollü tempoda kal.`;
  }
  if (m === "SKIN_TEMP") {
    return `Deri Sıcaklığı +${val}°C (Eşik ≥+${thr}°C): Vücut ısısı sapması normalden yüksek; olası inflamasyon veya hastalık sinyali olabilir. Ağırlık yükünü hafifletip sıvı alımını artır.`;
  }
  if (m === "SPO2") {
    return `Gece SpO2 %${val} (Eşik ≤%${thr}): Oksijen satürasyonu kişisel eşiğin altında kalmış; oda havalandırması veya yorgunluk etkili olabilir. Açık havada Z2 tempoyu aşma.`;
  }
  return `${f?.message || "Fizyolojik eşik aşıldı"}: Bugün antrenman şiddetini vücut sinyaline göre bir kademe düşür.`;
}

// v387 — İkaz sayacı ölçü değil sorun sayar: aynı kökten gelen eşik aşımları (ör. nabız, HRV, solunum, uyku stresi =
// toparlanma) tek grupta toplanır. Kardiyo ikazları ve kritik bilinmeyen ikazlar ayrı, kalan bilinmeyenler tek grupta.
const ALERT_CLUSTER = { RHR: "rec", HRV: "rec", RESP: "rec", SLEEP_STRESS: "rec", SKIN_TEMP: "temp", SPO2: "spo2" };
function groupAlertItems(items) {
  const groups = new Map();
  items.forEach((x, i) => {
    const key = ALERT_CLUSTER[String(x.flag?.metric || "").toUpperCase()] || (x.cardio || x.itemCrit ? `i${i}` : "other");
    if (!groups.has(key)) groups.set(key, { key, items: [] });
    groups.get(key).items.push(x);
  });
  return [...groups.values()].map((g) => ({ ...g, crit: g.items.some((x) => x.itemCrit) })).sort((a, b) => b.crit - a.crit);
}

// v167 — İkazların hangi günün verisine ait olduğu (geri bildirim: "ikazlarda tarih olmalı").
// İkazlar en son eşitlenen günün kaydından gelir; o gün bugün değilse açıkça yazılır.
function alertDayInfo(logDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(logDate || ""));
  if (!m) return { diff: 0, text: "" };
  let todayStr;
  try {
    todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
  } catch (_) {
    todayStr = new Date().toISOString().slice(0, 10);
  }
  const diff = Math.round((Date.parse(`${todayStr}T00:00:00Z`) - Date.parse(`${m[0]}T00:00:00Z`)) / 86400000);
  let dateTxt = m[0];
  try {
    dateTxt = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: "UTC" }).format(
      new Date(`${m[0]}T12:00:00Z`)
    );
  } catch (_) {}
  const rel = diff <= 0 ? "Bugün" : diff === 1 ? "Dün" : `${diff} gün önce`;
  const note = diff <= 0 ? "bugünkü ölçüm" : "bugün için henüz yeni veri yok";
  return { diff, text: `${rel} · ${dateTxt} — ${note}` };
}

// v168 — Garmin kullanmayan (Samsung / Fitbit · Health Connect) hesaplarda Garmin'e özgü öğeler gizlenir:
// html[data-va-brand="hc"] .garmin-only, html:not([data-va-brand="hc"]) .hc-only. Tartı → Garmin aktarımı
// yalnızca hesap sahibinin Garmin hesabına yapıldığından ilgili durum öğeleri .scale-export-only ile sahipte görünür.
const SCALE_EXPORT_OWNER_UID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";
function isHcAccount() {
  const brand = String(state.settings?.device_brand || "garmin").toLowerCase();
  return Boolean(window.VitalArcHC?.isHealthConnectUser?.()) || (brand !== "" && brand !== "garmin") || state.integration?.provider === "health_connect";
}
function applyBrandScope() {
  const root = document.documentElement;
  const next = isHcAccount() ? "hc" : "garmin";
  if (root.dataset.vaBrand !== next) root.dataset.vaBrand = next;
  root.classList.toggle("va-scale-export", state.auth?.userId === SCALE_EXPORT_OWNER_UID);
}

function getRedFlagsSignature(logDate, flags) {
  const parts = (flags || [])
    .map((f) => `${f?.metric || ""}:${f?.value ?? ""}:${f?.severity || ""}`)
    .sort()
    .join(",");
  return `${logDate || ""}|${parts}`;
}

function clearRedAlertUi() {
  state._activeAlertSig = null;
  document.getElementById("red-alert-banner")?.classList.add("hidden");
  document.getElementById("fresh-alert").hidden = true;
  document.getElementById("red-alert-banner")?.classList.remove("alert-warn");
  document.getElementById("btn-alerts-toggle")?.classList.add("hidden");
  document.getElementById("alerts-drawer")?.classList.add("hidden");
}

function fmtSleepHoursCompact(sec) {
  if (!sec || !Number.isFinite(Number(sec))) return "--";
  const mins = Math.round(Number(sec) / 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}s ${m}dk`;
}

const DASH_METRIC_ICONS = {
  sleep: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  hrv: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  hr: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  hr_live: '<polyline points="2 12 6 12 8 6 12 18 15 9 17 12 22 12"/>',
  bp: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  ecg: '<polyline points="2 13 7 13 9 7 12 19 15 10 17 13 22 13"/>',
  bb: '<rect x="2" y="7" width="16" height="10" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/>',
  stress: '<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5-2 4-2 4 2 4 2"/>',
  vo2: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
  endurance: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  fitness_age: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
  resp_spo2: '<path d="M12 3v9"/><path d="M6 12c-2 0-3 1.5-3 4s1.5 5 3.5 5S10 19.5 10 16v-2"/><path d="M18 12c2 0 3 1.5 3 4s-1.5 5-3.5 5S14 19.5 14 16v-2"/>',
  today_live: '<path d="M4 17v-5l4-4 4 4 4-4 4 4v5"/><line x1="2" y1="20" x2="22" y2="20"/>',
  floors: '<polyline points="3 17 9 17 9 11 15 11 15 5 21 5"/>',
  steps: '<circle cx="12" cy="12" r="9"/><polyline points="9 12 11 14 15 10"/>',
};

function renderDashIcon(key) {
  const path = DASH_METRIC_ICONS[key] || DASH_METRIC_ICONS.hrv;
  return `<svg class="dash-row-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function triggerHapticTap(ms = 8) {
  try {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch (_) {}
}

function renderReadinessHero(latest) {
  const scoreEl = document.getElementById("hero-readiness-score");
  const badgeEl = document.getElementById("hero-readiness-badge");
  const verdictEl = document.getElementById("hero-readiness-verdict");
  const chipsEl = document.getElementById("hero-readiness-chips");
  const rulerEl = document.getElementById("hero-readiness-ruler");
  if (!scoreEl || !badgeEl || !verdictEl || !rulerEl) return;

  const totalTicks = 25;
  const renderRuler = (activeCount, color) => {
    const html = [];
    for (let i = 0; i < totalTicks; i++) {
      const isMajor = i % 6 === 0;
      const isFilled = i < activeCount;
      const isPointer = activeCount > 0 && i === activeCount - 1;
      const cls = `rtick${isMajor ? " is-major" : ""}${isFilled ? " is-filled" : ""}${isPointer ? " is-pointer" : ""}`;
      const st = isFilled ? ` style="background:${color};"` : "";
      html.push(`<span class="${cls}"${st}></span>`);
    }
    rulerEl.innerHTML = html.join("");
  };

  if (!latest) {
    scoreEl.textContent = "--";
    badgeEl.innerHTML = `<span class="readiness-dot" style="background:#6e6c64"></span><span>Veri bekleniyor</span>`;
    verdictEl.textContent = "Saat senkronlandığında günlük hazırlık ve öneri burada görünür";
    if (chipsEl) chipsEl.innerHTML = "";
    renderRuler(0, "#6e6c64");
    return;
  }

  const score = Math.max(0, Math.min(100, Math.round(Number(latest.readiness_score ?? 0))));
  const toneColor = score >= 80 ? "#5ba87d" : score >= 45 ? "#d4943a" : "#cc584c";
  const badgeLabel = readinessLabel(score);

  scoreEl.textContent = String(score);
  badgeEl.innerHTML = `<span class="readiness-dot" style="background:${toneColor}"></span><span>${badgeLabel}</span>`;
  renderRuler(Math.round((score / 100) * totalTicks), toneColor);

  const s = state.settings || {};
  const te = latest.raw_payload?.telemetry_extra || {};
  const flags = Array.isArray(latest.red_flags) ? latest.red_flags : [];
  const hrvVal = latest.hrv_nightly_avg != null ? Number(latest.hrv_nightly_avg) : null;
  const baseLow = Number(s.base_hrv_min ?? te.hrv_baseline?.balancedLow ?? 59);
  const hrvRaw = String(latest.hrv_status || "").toUpperCase();
  const hrvStatusMap = { BALANCED: "Dengeli", UNBALANCED: "Dengesiz", LOW: "Düşük", POOR: "Zayıf" };
  const hrvStatus = hrvStatusMap[hrvRaw] || (hrvVal == null ? "" : hrvVal >= baseLow ? "Dengeli" : "Dengesiz");

  let verdict = "";
  if (flags.length > 0 && flags[0]?.message) {
    const rawMsg = String(flags[0].message).replace(/\s+/g, " ").trim().replace(/\.$/, "");
    const shortMsg = rawMsg.length > 74 ? `${rawMsg.slice(0, 71).trim()}...` : rawMsg;
    verdict = `${shortMsg} · Tempoyu kontrollü tut`;
  } else if (score >= 80) {
    verdict = "Toparlanma ve sinir sistemi dengeli; tempolu antrenmana uygun";
  } else if (score >= 65 && hrvStatus === "Dengesiz") {
    verdict = "Hazırlık iyi ancak HRV dengesiz; Z2 tempo ve erken uyku önerilir";
  } else if (score >= 60) {
    verdict = "Orta düzey toparlanma; planlı antrenmanda kontrollü şiddet koru";
  } else if (score >= 45) {
    verdict = "Vücut toparlanma istiyor; hafif yürüyüş ve esneme daha verimli";
  } else {
    verdict = "Düşük toparlanma; ağır yüklenmeden kaçınıp dinlenmeye odaklan";
  }
  verdictEl.textContent = verdict;

  if (chipsEl) {
    const cols = [];
    if (latest.rhr != null) cols.push({ lbl: "RHR", val: `${latest.rhr}` });
    if (latest.stress_avg != null) cols.push({ lbl: "Stres", val: `${latest.stress_avg}` });
    const recMin = te.recovery_time_min ?? te.training_readiness?.recoveryTime ?? null;
    if (recMin != null && Number(recMin) > 0) {
      cols.push({ lbl: "Toparl.", val: `${Math.max(1, Math.round(Number(recMin) / 60))}s` });
    } else if (latest.body_battery_max != null) {
      cols.push({ lbl: window.VitalArcFresh?.active?.() ? "Enerji maks" : "BB maks", val: `${latest.body_battery_max}` });
    }
    chipsEl.innerHTML = cols
      .slice(0, 3)
      .map((c) => `<div class="readiness-stat-col"><span>${escapeHtml(c.lbl)}</span><strong>${escapeHtml(c.val)}</strong></div>`)
      .join("");
  }
}

function renderHomeLiveCockpit(latest) {
  const liveGridEl = document.getElementById("home-live-grid");
  const vitalsStripEl = document.getElementById("home-vitals-strip");
  const metaEl = document.getElementById("home-live-meta");
  const s = state.settings || {};

  if (!latest) {
    if (vitalsStripEl) vitalsStripEl.innerHTML = "";
    if (window.VitalArcFresh?.active()) document.getElementById("home-today-steps").classList.add("hidden");
    if (metaEl) metaEl.textContent = "İlk saat verisi bekleniyor";
    if (liveGridEl) {
      liveGridEl.innerHTML = `<p class="card-sub">Henüz biyometri verisi yok. Ayarlar → Bağlantılar bölümünden saat bağlantını yap; veriler bağlantıdan sonra birkaç dakika içinde otomatik gelir.</p>`;
    }
    return;
  }

  const prev = state.biometrics[1]?.log_date === shiftIsoDate(getIstanbulTodayIso(), -1) ? state.biometrics[1] : null;
  const te = latest.raw_payload?.telemetry_extra || {};
  const met = te.metabolism || {};
  const fa = te.fitness_age_detail || {};
  const clampPct = (v, min = 8, max = 100) => Math.max(min, Math.min(max, Math.round(v)));

  if (metaEl) {
    const todaySteps = Number(latest.steps || 0).toLocaleString("tr-TR");
    const activeKcal = latest.active_kilocalories ?? met.active_kcal;
    const kcalPart = activeKcal != null ? ` · ${Number(activeKcal).toLocaleString("tr-TR")} aktif kcal` : "";
    const rScore = latest.readiness_score != null ? ` · Hazırlık ${latest.readiness_score}/100` : "";
    metaEl.textContent = `${latest.log_date} · Bugün ${todaySteps} adım${kcalPart}${rScore}`;
  }

  if (!liveGridEl) return;

  const fmtShortDm = (dStr) => (String(dStr || "").length >= 10 ? `${String(dStr).slice(8, 10)}.${String(dStr).slice(5, 7)}` : "--");
  const allBio = Array.isArray(state.biometrics) && state.biometrics.length ? state.biometrics : [latest];
  // v208 — Çoklu saat (Faz A): değerin hangi saatten geldiği (sunucu `telemetry_extra.field_sources`). Yalnız gün iki saatten
  // birleştirildiyse gösterilir; tek saatli kullanıcıda rozet çıkmaz. "2 saat ort." = iki saat yakın ölçtü, ortalaması alındı.
  const WATCH_SHORT = {
    "com.fitbit.FitbitMobile": "Fitbit",
    "com.sec.android.app.shealth": "Samsung",
    "com.samsung.android.shealth": "Samsung",
    "com.google.android.apps.healthdata": "Pixel",
    "com.garmin.android.apps.connectmobile": "Garmin",
    "com.huawei.health": "Huawei",
    "com.xiaomi.wearable": "Xiaomi",
    "com.mi.health": "Xiaomi",
  };
  const watchShort = (pkg) => WATCH_SHORT[pkg] || String(pkg || "").split(".").pop() || "Saat";
  const fieldSrc = (row, field) => {
    const fs = row?.raw_payload?.telemetry_extra?.field_sources?.[field];
    if (!fs || !Array.isArray(fs.s) || !fs.s.length) return null;
    const names = fs.s.map(watchShort);
    return fs.m === "avg"
      ? { tag: "2 saat ort.", title: `${names.join(" + ")} ortalaması (iki saat yakın ölçtü)` }
      : { tag: names[0], title: `${names[0]} ölçümü (iki saatin değeri farklıydı, güvenilir olan seçildi)` };
  };
  const withSrc = (tile, row, field) => {
    const f = fieldSrc(row, field);
    return f ? { ...tile, sub: `${tile.sub} · ${f.tag}`, title: f.title } : tile;
  };

  const nightRec =
    allBio.find(
      (r) =>
        r &&
        (r.sleep_seconds != null ||
          r.sleep_score != null ||
          r.hrv_nightly_avg != null ||
          r.spo2_avg != null ||
          r.sleep_respiration_avg != null)
    ) || latest;
  const nightIsToday = nightRec.log_date === latest.log_date;
  const nightDateShort = fmtShortDm(nightRec.log_date);
  const todayDateShort = fmtShortDm(latest.log_date);
  const nightTe = nightRec.raw_payload?.telemetry_extra || {};
  const nightPrevIdx = allBio.indexOf(nightRec) + 1;
  const nightPrev = nightPrevIdx > 0 && allBio[nightPrevIdx] ? allBio[nightPrevIdx] : null;

  const sleepScore = nightRec.sleep_score != null ? Number(nightRec.sleep_score) : null;
  const hrvVal = nightRec.hrv_nightly_avg != null ? Number(nightRec.hrv_nightly_avg) : null;
  const baseLow = Number(s.base_hrv_min ?? nightTe.hrv_baseline?.balancedLow ?? 59);
  const baseHigh = Number(s.base_hrv_max ?? nightTe.hrv_baseline?.balancedUpper ?? 74);
  const hrvStatusMap = { BALANCED: "Dengeli", UNBALANCED: "Dengesiz", LOW: "Düşük", POOR: "Zayıf" };
  const hrvRaw = String(nightRec.hrv_status || "").toUpperCase();
  const hrvStatus = hrvStatusMap[hrvRaw] || (hrvVal == null ? "Veri yok" : hrvVal >= baseLow ? "Dengeli" : hrvVal >= (s.hrv_warn_threshold ?? 48) ? "Sınırda" : "Düşük");

  const rhrVal = nightRec.rhr != null ? Number(nightRec.rhr) : latest.rhr != null ? Number(latest.rhr) : null;
  const rhrEstimated = Boolean(nightRec.rhr != null ? nightTe.rhr_estimated : te.rhr_estimated);
  const bbCur = te.bb_current ?? latest.body_battery_max ?? null;
  const bbNum = bbCur != null ? Number(bbCur) : null;

  const stressVal = latest.stress_avg != null ? Number(latest.stress_avg) : null;
  const stressStatus = stressVal == null ? "Veri yok" : stressVal <= 25 ? "Düşük" : stressVal <= 50 ? "Orta" : "Yüksek";

  const vo2Rec = allBio.find((r) => r && r.vo2_max != null) || latest;
  const vo2Val = vo2Rec.vo2_max != null ? Number(vo2Rec.vo2_max) : null;
  const vo2Status = vo2Val == null ? "Veri yok" : vo2Val >= 50 ? "Üstün" : vo2Val >= 42 ? "İyi" : "Orta";
  const shortVo2Date = fmtShortDm(vo2Rec.log_date);

  const endRec = allBio.find((r) => r && r.endurance_score != null) || latest;
  const endVal = endRec.endurance_score != null ? Number(endRec.endurance_score) : null;
  const shortEndDate = fmtShortDm(endRec.log_date);
  const endTierText = endVal == null
    ? "Veri yok"
    : endVal >= 6600
      ? `Üstün (6.600+) · ${shortEndDate}`
      : endVal >= 5800
        ? `İyi (5.800 – 6.599) · ${shortEndDate}`
        : endVal >= 5100
          ? `Ara (5.100 – 5.799) · ${shortEndDate}`
          : `Başlangıç (<5.100) · ${shortEndDate}`;

  const fitAgeRec =
    allBio.find(
      (r) =>
        r &&
        (r.raw_payload?.telemetry_extra?.fitness_age_detail?.current_age != null ||
          r.raw_payload?.telemetry_extra?.fitness_age?.current_age != null ||
          r.fitness_age != null)
    ) || latest;
  const fitFa =
    fitAgeRec.raw_payload?.telemetry_extra?.fitness_age_detail ||
    fitAgeRec.raw_payload?.telemetry_extra?.fitness_age ||
    fa;
  const fitAge = fitFa.current_age ?? fitAgeRec.fitness_age ?? null;
  const chronoAge = Number(fitFa.chronological_age ?? fa.chronological_age ?? (s.birth_year ? new Date().getFullYear() - Number(s.birth_year) : NaN));
  const ageDiff = fitAge != null && Number.isFinite(chronoAge) ? Number((chronoAge - Number(fitAge)).toFixed(1)) : null;
  const ageDiffText = ageDiff != null && Math.abs(ageDiff) > 0
    ? ` (${String(Math.abs(ageDiff)).replace(".", ",")} yaş ${ageDiff >= 0 ? "genç" : "yüksek"})`
    : "";

  const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, state.biometrics) || {};
  const spo2Val = nightRec.spo2_avg != null ? Number(nightRec.spo2_avg) : null;
  const spo2MinVal = nightRec.spo2_min != null ? Number(nightRec.spo2_min) : null;
  const respNightVal = nightRec.sleep_respiration_avg != null ? Number(nightRec.sleep_respiration_avg) : null;
  const spo2Warn = Number(s.spo2_warn_threshold ?? 91);
  const spo2Status = spo2Val == null && respNightVal == null
    ? "Veri yok"
    : spo2Val == null || spo2Val >= 94
      ? "Normal"
      : spo2Val > spo2Warn
        ? "İyi"
        : "Dikkat";
  const respSubParts =
    caps.respiration === false
      ? [
          spo2Val != null ? `SpO₂ %${Math.round(spo2Val)}` : "Gece verisi bekleniyor",
          spo2MinVal != null ? `Min %${Math.round(spo2MinVal)}` : null,
          !nightIsToday ? nightDateShort : null,
        ].filter(Boolean)
      : [
          respNightVal != null ? `${String(respNightVal).replace(".", ",")} dk⁻¹` : "Gece Takibi",
          spo2Val != null ? `SpO₂ %${Math.round(spo2Val)}` : null,
          !nightIsToday ? nightDateShort : null,
        ].filter(Boolean);

  const todayRec = latest;
  const todayTe = todayRec.raw_payload?.telemetry_extra || {};
  const todayMet = todayTe.metabolism || {};
  const todayFl = todayTe.floors || {};
  const todaySteps = Number(todayRec.steps || 0);
  const todayStepPct = Math.min(100, Math.round((todaySteps / getUserGoals().steps) * 100));
  const todayActiveKcal = todayRec.active_kilocalories ?? todayMet.active_kcal ?? null;
  const todayTotalKcal =
    todayMet.total_kcal ??
    (todayActiveKcal != null && !window.VitalArcFresh?.active() ? Number(todayActiveKcal) + Number(todayMet.bmr_kcal || 1680) : null);
  const todayFloorGoal = Number(todayFl.goal ?? 10);
  const todayFloorsNum = todayFl.ascended != null ? Number(todayFl.ascended) : null;
  const todayFloorPct = todayFloorsNum != null ? Math.round((todayFloorsNum / Math.max(1, todayFloorGoal)) * 100) : 0;
  const todayFloorMetaParts = [
    todayFl.meters_up != null ? `+${String(todayFl.meters_up).replace(".", ",")} m` : null,
    todayFl.descended != null ? `İniş ${String(todayFl.descended).replace(".", ",")}` : null,
    todayFloorsNum != null ? `Hedef %${todayFloorPct}` : "Veri bekleniyor",
  ].filter(Boolean);
  const todayCalText = todayTotalKcal != null
    ? `${Number(todayTotalKcal).toLocaleString("tr-TR")} kcal${todayActiveKcal != null ? ` · ${Number(todayActiveKcal).toLocaleString("tr-TR")} aktif` : ""}`
    : todayActiveKcal != null
      ? `${Number(todayActiveKcal).toLocaleString("tr-TR")} aktif kcal`
      : "-- kcal";

  const closingRec = prev || latest;
  const closingTe = closingRec.raw_payload?.telemetry_extra || {};
  const closingMet = closingTe.metabolism || {};
  const closingFl = closingTe.floors || {};
  const closingSteps = prev?.steps == null ? null : Number(prev.steps);
  const closingStepPct = closingSteps == null ? null : Math.min(100, Math.round((closingSteps / getUserGoals().stepsBase) * 100));
  const closingActive = closingRec.active_kilocalories ?? closingMet.active_kcal ?? null;
  const closingTotalKcal =
    closingMet.total_kcal ??
    (closingActive != null && !window.VitalArcFresh?.active() ? Number(closingActive) + Number(closingMet.bmr_kcal || 1680) : null);
  const closingFloors = closingFl.ascended;

  const renderBarRow = (row) => `
    <button type="button" class="home-bar-row" data-on-click="focusHomeMetric('${escapeHtml(row.key)}',this)">
      <div class="home-bar-head">
        <span class="home-bar-label">${renderDashIcon(row.key)}${escapeHtml(row.label)}</span>
        <span class="home-bar-value">
          <strong class="mono">${escapeHtml(row.val)}</strong>
          ${row.meta ? ` <span class="home-bar-meta">(${escapeHtml(row.meta)})</span>` : ""}
          <span class="home-bar-chevron" aria-hidden="true">›</span>
        </span>
      </div>
      <div class="home-bar-track">
        <div class="home-bar-fill" style="width:${row.pct}%; background:${row.color};"></div>
      </div>
    </button>`;

  const sleepColor =
    sleepScore == null
      ? "#6e6c64"
      : sleepScore >= 80
        ? "#5ba87d"
        : sleepScore >= 45
          ? "#d4943a"
          : "#cc584c";
  const hrvColor =
    hrvVal == null
      ? "#6e6c64"
      : hrvStatus === "Dengeli"
        ? "#5ba87d"
        : hrvStatus === "Dengesiz" || hrvStatus === "Sınırda"
          ? "#d4943a"
          : "#cc584c";
  const bbColor =
    bbNum == null ? "#6e6c64" : bbNum >= 60 ? "#5ba87d" : bbNum >= 30 ? "#d4943a" : "#cc584c";
  const stepColor = todayStepPct >= 80 ? "#5ba87d" : todayStepPct >= 35 ? "#d4943a" : "#6e6c64";

  const hrvPrev = nightPrev?.hrv_nightly_avg != null ? Number(nightPrev.hrv_nightly_avg) : null;
  const hrvDiff = hrvVal != null && hrvPrev != null ? Math.round(hrvVal - hrvPrev) : 0;
  const hrvDeltaTxt = hrvDiff !== 0 ? ` · ${hrvDiff > 0 ? "+" : ""}${hrvDiff} ms` : "";
  const sleepPrevSec = nightPrev?.sleep_seconds != null ? Number(nightPrev.sleep_seconds) : null;
  const sleepNowSec = nightRec.sleep_seconds != null ? Number(nightRec.sleep_seconds) : null;
  const sleepDiffMin = sleepNowSec != null && sleepPrevSec != null ? Math.round((sleepNowSec - sleepPrevSec) / 60) : 0;
  const sleepDeltaTxt = Math.abs(sleepDiffMin) >= 10 ? ` · ${sleepDiffMin > 0 ? "+" : ""}${sleepDiffMin}dk dün` : "";

  const focusProfBase = window.GarminProfile?.getHomeProfile?.(s) || window.GarminProfile?.getFocusProfile?.(s.focus_mode) || { vitalKeys: ["sleep", "hrv", "bb", "today_live"] };
  // v195 — Beta: kullanıcının ana sayfa düzeni (öne çıkan metrikler) — home-layout.js
  const focusProf = window.VitalArcHomeLayout?.apply?.(focusProfBase, s) || focusProfBase;
  const isBarSupported = (key) => {
    if (key === "hrv") return caps.hrv !== false;
    if (key === "bb") return caps.body_battery !== false;
    if (key === "stress") return caps.stress !== false;
    if (key === "vo2") return caps.vo2_max !== false;
    if (key === "endurance") return caps.endurance_score !== false;
    if (key === "fitness_age") return caps.fitness_age !== false;
    if (key === "floors") return caps.floors !== false;
    if (key === "resp_spo2") return caps.respiration !== false || caps.spo2 !== false;
    if (key === "hr_live") return latest.min_hr != null && latest.max_hr != null;
    return true;
  };

  const cardioSum = window.VitalArcCardio?.getLatestSummary?.() || {};
  const bpSum = cardioSum.bp || { hasData: false };
  const ecgSum = cardioSum.ecg || { hasData: false };

  if (vitalsStripEl) {
    const nightSuffix = !nightIsToday && nightDateShort !== "--" ? ` · ${nightDateShort}` : "";
    const fresh = VitalArcFresh.active();
    const vitalCatalog = {
      sleep: withSrc({
        key: "sleep",
        label: "Uyku",
        val: fmtSleepHoursCompact(nightRec.sleep_seconds),
        sub: `Skor ${sleepScore ?? "--"}${fresh && nightPrev?.log_date !== shiftIsoDate(getIstanbulTodayIso(), -1) ? "" : sleepDeltaTxt}${nightSuffix}`,
        subColor: sleepScore != null && sleepScore < 60 ? toneText(sleepColor) : "var(--text-secondary)",
      }, nightRec, "sleep"),
      hrv: withSrc({
        key: "hrv",
        label: "HRV",
        val: hrvVal != null ? `${hrvVal} ms` : "--",
        sub: `${hrvStatus}${hrvDeltaTxt}${nightSuffix}`,
        subColor: hrvStatus !== "Dengeli" && hrvStatus !== "Veri yok" ? toneText(hrvColor) : "var(--text-secondary)",
      }, nightRec, "hrv"),
      hr: withSrc({
        key: "hr",
        label: "Dinlenik Nabız",
        val: rhrVal != null ? `${rhrVal} bpm` : "--",
        sub: `${rhrEstimated ? "Uyku tabanı" : "Dinlenik"}${nightSuffix}`,
        subColor: "var(--text-secondary)",
      }, nightRec, "rhr"),
      bb: {
        key: "bb",
        label: fresh ? "Vital Enerji" : "Body Battery",
        val: bbNum != null ? `${bbNum}` : "--",
        sub: `Sabah maks ${latest.body_battery_max ?? "--"}`,
        subColor: bbNum != null && bbNum < 30 ? toneText(bbColor) : "var(--text-secondary)",
      },
      stress: {
        key: "stress",
        label: "Stres",
        val: stressVal != null ? `${stressVal}` : "--",
        sub: stressStatus,
        subColor: "var(--text-secondary)",
      },
      resp_spo2: withSrc({
        key: "resp_spo2",
        label: caps.respiration === false ? "Pulse Ox" : "SpO₂",
        val: spo2Val != null ? `%${Math.round(spo2Val)}` : "--",
        sub: `${spo2Status}${nightSuffix}`,
        subColor: "var(--text-secondary)",
      }, nightRec, "spo2"),
      today_live: withSrc({
        key: "today_live",
        label: "Adım",
        val: todaySteps.toLocaleString("tr-TR"),
        sub: `${getUserGoals().recovery ? "Toparlanma günü · " : getUserGoals().changes.steps ? `${getUserGoals().changes.steps > 0 ? "↑" : "↓"} ${getUserGoals().stepsBase.toLocaleString("tr-TR")} · ` : ""}Hedef %${todayStepPct}`,
        subColor: "var(--text-secondary)",
      }, todayRec, "steps"),
    };
    // v220 — Sağlık merkezi (health-hub.js) aynı hesaplanmış değerleri kullanır; ayrı hesap yapılmaz.
    state._hubVitals = {
      sleep: vitalCatalog.sleep,
      hrv: vitalCatalog.hrv,
      hr: vitalCatalog.hr,
      resp_spo2: vitalCatalog.resp_spo2,
      sleepScore,
      hrvStatus,
      watch: fresh ? nightRec?.raw_payload?.telemetry_extra?.source_app || null :
        (document.getElementById("mobile-watch-pill")?.textContent || "").trim() || null,
    };
    window.VitalArcHealthHub?.render?.();
    window.VitalArcTodaySteps?.render?.();
    if (fresh) {
      vitalCatalog.bp = {key:"bp", label:"Tansiyon", val:bpSum.hasData ? `${bpSum.systolic}/${bpSum.diastolic}` : "—",
        sub:bpSum.hasData ? bpSum.dateShort : "Veri bekleniyor", subColor:"var(--sea-muted)"};
      if (bpSum.hasData && document.documentElement.hasAttribute("data-ufuk")) {
        const device = VitalArcCardio.bpDevice(VitalArcCardio.getBpLogs()[0]).short;
        vitalCatalog.bp.sub = [device, bpSum.dateShort].filter(Boolean).join(" · ");
      }
      vitalCatalog.ecg = {key:"ecg", label:"EKG", val:ecgSum.hasData ? ecgSum.statusLabel : "—",
        sub:ecgSum.hasData ? ecgSum.dateShort : "Veri bekleniyor", subColor:"var(--sea-muted)"};
    }
    const limit = fresh ? Math.min(6,Math.max(4,focusProf.vitalKeys?.length || 4)) : 4;
    const orderedKeys = [...(focusProf.vitalKeys || ["sleep", "hrv", "bb", "today_live"]), "sleep", "hr", "resp_spo2", "today_live", "stress"];
    const picked = [];
    for (const k of orderedKeys) {
      if (picked.length >= limit) break;
      if (!vitalCatalog[k] || !isBarSupported(k)) continue;
      if (!picked.some((p) => p.key === k)) picked.push(vitalCatalog[k]);
    }
    // v180 — Tansiyon ve EKG kaydı olan kullanıcıda kapalı Biyometri görünümüne iki kutu daha eklenir (3. satır).
    if (!fresh && bpSum.hasData) {
      picked.push({
        key: "bp",
        label: "Tansiyon",
        val: `${bpSum.systolic}/${bpSum.diastolic}`,
        sub: `${bpSum.statusLabel}${bpSum.pulse_bpm != null ? ` · ${bpSum.pulse_bpm} bpm` : ""} · ${bpSum.dateShort}`,
        subColor: toneText(bpSum.color) || "var(--text-secondary)",
      });
    }
    if (!fresh && ecgSum.hasData) {
      picked.push({
        key: "ecg",
        label: "EKG",
        val: ecgSum.statusLabel,
        sub: `${ecgSum.avg_hr != null ? `${ecgSum.avg_hr} bpm · ` : ""}${ecgSum.dateShort}`,
        subColor: toneText(ecgSum.color) || "var(--text-secondary)",
      });
    }
    vitalsStripEl.setAttribute("data-count", String(picked.length));
    const ufukCountEl = document.getElementById("ufuk-measures-count");
    if (ufukCountEl) {
      const showCount = document.documentElement.hasAttribute("data-ufuk") && picked.length > 0;
      ufukCountEl.hidden = !showCount;
      ufukCountEl.textContent = showCount ? `${picked.length}/6` : "";
    }
    // v209 — Çoklu saat kaynak satırı: kutular arasında olmasa da iki saatten birleşen alanlar kart başlığında gösterilir.
    const bioSrcEl = document.getElementById("home-bio-sources");
    if (bioSrcEl) {
      const FIELD_TR = { steps: "Adım", sleep: "Uyku", rhr: "Nabız", hrv: "HRV", spo2: "SpO₂", respiration: "Solunum" };
      const merged = {};
      const watches = new Set();
      for (const row of [todayRec, nightRec]) {
        const ex = row?.raw_payload?.telemetry_extra || {};
        (Array.isArray(ex.multi_watch) ? ex.multi_watch : []).forEach((p) => watches.add(p));
        for (const [f, v] of Object.entries(ex.field_sources || {})) {
          if (!merged[f] && v && Array.isArray(v.s) && v.s.length) merged[f] = v;
        }
      }
      Object.values(merged).forEach((v) => v.s.forEach((p) => watches.add(p)));
      state._meWatches = [...watches]; // v225 — Sen › Cihazlarım'daki ikinci saat satırı
      const fields = Object.keys(FIELD_TR).filter((f) => merged[f]);
      if (fields.length) {
        const avg = fields.filter((f) => merged[f].m === "avg").map((f) => FIELD_TR[f]);
        const byPick = {};
        fields
          .filter((f) => merged[f].m !== "avg")
          .forEach((f) => {
            const n = watchShort(merged[f].s[0]);
            (byPick[n] = byPick[n] || []).push(FIELD_TR[f]);
          });
        const parts = [];
        if (avg.length) parts.push(`${avg.join(", ")}: 2 saat ortalaması`);
        for (const [n, list] of Object.entries(byPick)) parts.push(`${list.join(", ")}: ${n}`);
        const names = [...new Set([...watches].map(watchShort))];
        // v217 — "Karşılaştır ›" → saat karşılaştırma (watch-compare.js, `data-wc-open` olay delegasyonu).
        bioSrcEl.innerHTML = `⌚ <strong>${escapeHtml(names.join(" + "))}</strong> · ${escapeHtml(parts.join(" · "))}${
          window.VitalArcWatchCompare ? ` <button type="button" class="home-bio-src-link" data-wc-open="1">Karşılaştır ›</button>` : ""
        }`;
        bioSrcEl.title = "İki saat yakın ölçtüğünde ortalaması alınır; farklı ölçtüğünde güvenilir olan seçilir. HRV ve uyku evreleri tek saatten gelir.";
        bioSrcEl.classList.remove("hidden");
      } else {
        bioSrcEl.classList.add("hidden");
        bioSrcEl.textContent = "";
      }
    }
    if (fresh && (todayRec.steps == null || todayRec.log_date !== getIstanbulTodayIso())) {
      const steps = picked.find((v) => v.key === "today_live");
      if (steps && todayRec.steps == null) Object.assign(steps, { val: "—", sub: "Veri bekleniyor" });
      else if (steps) Object.assign(steps, { val: Number(todayRec.steps).toLocaleString("tr-TR"), sub: todayDateShort });
    }
    // v375 — Ölçüye göre yön rengi (iyi / dikkat / zayıf): yüksek iyi (uyku, HRV, enerji, SpO₂, adım),
    // düşük iyi (dinlenik nabız — son 7 gecenin ortancasına göre, stres), tansiyon/EKG kendi sınıfından.
    const rhrPrev = allBio.filter((r) => r && r !== nightRec && r.rhr != null).slice(0, 7).map((r) => Number(r.rhr)).sort((x, y) => x - y);
    const rhrBase = rhrPrev.length >= 3 ? rhrPrev[Math.floor(rhrPrev.length / 2)] : null;
    const hexTone = (c) => ({ "#5ba87d": "good", "#d4943a": "warn", "#d4783a": "warn", "#cc584c": "bad" })[String(c || "").toLowerCase()] || null;
    const band = (x, goodMin, warnMin) => (x == null ? null : x >= goodMin ? "good" : x >= warnMin ? "warn" : "bad");
    const stepTone = () => {
      if (todayRec.log_date !== getIstanbulTodayIso() || todayRec.steps == null) return null;
      if (todayStepPct >= 100) return "good";
      const [hh, mm] = getIstanbulClockStr(new Date().toISOString()).split(":").map(Number); // v390 — İstanbul saati
      const h = hh + mm / 60;
      if (h < 10) return null; // sabah erken: yorum yok
      const pace = Math.min(100, Math.max(0, ((h - 8) / 14) * 100));
      return band(todayStepPct, pace, pace * 0.6);
    };
    const TONES = {
      sleep: () => (sleepScore != null ? band(sleepScore, 80, 60) : nightRec.sleep_seconds != null ? band(nightRec.sleep_seconds / 3600, 7, 6) : null),
      hrv: () => ({ Dengeli: "good", Sınırda: "warn", Dengesiz: "warn", Düşük: "bad", Zayıf: "bad" })[hrvStatus] || null,
      hr: () => (rhrVal == null || rhrBase == null ? null : rhrVal - rhrBase <= 2 ? "good" : rhrVal - rhrBase <= 6 ? "warn" : "bad"),
      bb: () => band(bbNum, 60, 30),
      stress: () => (stressVal == null ? null : stressVal <= 25 ? "good" : stressVal <= 50 ? "warn" : "bad"),
      resp_spo2: () => (spo2Val == null ? null : spo2Val >= 95 ? "good" : spo2Val > spo2Warn ? "warn" : "bad"),
      today_live: stepTone,
      bp: () => (bpSum.hasData ? hexTone(bpSum.color) : null),
      ecg: () => (ecgSum.hasData ? hexTone(ecgSum.color) : null),
    };
    const TONE_WORD = { good: "İyi", warn: "Dikkat", bad: "Zayıf" };
    picked.forEach((v) => { v.tone = TONES[v.key]?.() || null; });
    // Bugünün fırsatı: en zayıf ölçü (tansiyon/EKG ikaz sistemine bırakılır), tek satır öneri.
    // v390 — Hazırlık ≥70 iken "Bugün için" adımı orta yoğunluk önerir; nabız/HRV satırı onunla çelişmesin.
    const readyOk = latest?.log_date === getIstanbulTodayIso() && Number(latest?.readiness_score) >= 70;
    const OPP_TIP = {
      sleep: "Bu gece 30 dk erken yatmayı dene.",
      hr: readyOk ? "Nabzın her zamankinden yüksek; antrenmanda zorlanırsan tempoyu düşür." : "Nabzın her zamankinden yüksek; bugün yüklenmeyi hafif tut.",
      hrv: readyOk ? "Toparlanma biraz düşük; antrenmanda zorlanırsan tempoyu düşür." : "Toparlanma düşük; yoğun antrenman yerine hafif hareket seç.",
      bb: "Enerjin düşük; gün içinde kısa bir mola ver.",
      stress: "Stres yüksek; 2 dakikalık sakin nefes dene.",
      resp_spo2: "Gece oksijeni düşük göründü; saatin bileğe tam oturduğundan emin ol.",
      today_live: "Hedefin gerisindesin; kısa bir yürüyüş açığı kapatır.",
    };
    const oppEl = document.getElementById("home-vitals-opp");
    if (oppEl) {
      const opp = ["bad", "warn"].map((t) => picked.find((v) => v.tone === t && OPP_TIP[v.key])).find(Boolean);
      oppEl.hidden = !opp;
      oppEl.innerHTML = opp
        ? `<button type="button" class="home-vitals-opp-btn" data-tone="${opp.tone}" data-on-click="focusHomeMetric('${escapeHtml(opp.key)}')"><strong>Bugünün fırsatı · ${escapeHtml(opp.label)}</strong> <span>${escapeHtml(OPP_TIP[opp.key])}</span></button>`
        : "";
    }
    vitalsStripEl.innerHTML = picked
      .map(
        (v) => `
      <button type="button" class="vital-tile"${fresh ? ` data-vital="${escapeHtml(v.key)}"` : ""}${v.tone ? ` data-tone="${v.tone}"` : ""} data-on-click="focusHomeMetric('${escapeHtml(v.key)}')"${v.title || v.tone ? ` title="${escapeHtml([v.title, v.tone ? `Durum: ${TONE_WORD[v.tone]}` : ""].filter(Boolean).join(" · "))}"` : ""}>
        <span class="vital-tile-lbl">${fresh ? VitalArcFresh.icon(v.key) : ""}${escapeHtml(v.label)}${v.tone ? `<i class="vital-tone-dot" aria-hidden="true"></i><span class="sr-only">, ${TONE_WORD[v.tone]}</span>` : ""}</span>
        <strong class="vital-tile-val">${fresh ? VitalArcFresh.value(v) : escapeHtml(v.val)}</strong>
        ${fresh ? VitalArcFresh.trend(v.key, allBio, todayStepPct) : ""}
        <span class="vital-tile-sub" style="color:${v.subColor};">${escapeHtml(v.sub)}</span>
      </button>`
      )
      .join("");
  }


  const groupNight = [
    {
      key: "sleep",
      label: "Uyku",
      val: fmtSleepHoursCompact(nightRec.sleep_seconds),
      meta: `Skor: ${sleepScore ?? "--"}${!nightIsToday ? ` · ${nightDateShort}` : ""}`,
      pct: sleepScore != null ? clampPct(sleepScore, 8, 100) : 12,
      color: sleepColor,
    },
    {
      key: "hrv",
      label: "HRV",
      val: hrvVal != null ? `${hrvVal} ms` : "--",
      meta: `${hrvStatus} · Baz: ${baseLow}–${baseHigh}`,
      pct: hrvVal != null ? clampPct((hrvVal / 95) * 100, 12, 100) : 12,
      color: hrvColor,
    },
    {
      key: "hr",
      label: "Dinlenik Nabız",
      val: rhrVal != null ? `${rhrVal} bpm` : "--",
      meta: [
        rhrEstimated ? "Uyku tabanı (tahmini)" : "Dinlenik",
        nightRec.min_hr && nightRec.max_hr ? `${nightRec.min_hr}–${nightRec.max_hr} aralık` : null,
        !nightIsToday ? nightDateShort : null,
      ].filter(Boolean).join(" · "),
      pct: rhrVal != null ? clampPct(((95 - rhrVal) / 55) * 100, 18, 100) : 15,
      color: "#38bdf8",
    },
    {
      key: "resp_spo2",
      label: caps.respiration === false ? "Pulse Ox (SpO₂)" : "Solunum & Pulse Ox",
      val: spo2Status,
      meta: respSubParts.join(" · "),
      pct: spo2Val != null ? clampPct(spo2Val, 20, 100) : 10,
      color: "#38bdf8",
    },
  ];

  const groupDaily = [
    {
      key: "today_live",
      label: "Bugün (Anlık)",
      val: todayRec.steps == null ? "Adım verisi yok" : `${todaySteps.toLocaleString("tr-TR")} adım`,
      meta: todayRec.steps == null ? todayCalText : `${todayCalText} · ${getUserGoals().recovery ? "Toparlanma günü · " : ""}Hedef %${todayStepPct}`,
      pct: todayRec.steps == null ? 0 : clampPct(todayStepPct, 8, 100),
      color: "#10b981",
    },
    {
      key: "hr_live",
      label: "Gün İçi Nabız",
      val: latest.min_hr != null && latest.max_hr != null ? `${latest.min_hr}–${latest.max_hr} bpm` : "--",
      meta: `Anlık aralık · ${todayDateShort}`,
      pct: latest.max_hr != null ? clampPct(((Number(latest.max_hr) - 45) / 140) * 100, 18, 100) : 12,
      color: "#f43f5e",
    },
    {
      key: "bb",
      label: window.VitalArcFresh?.active?.() ? "Vital Enerji" : "Body Battery",
      val: bbNum != null ? `${bbNum} / 100` : "--",
      meta: `Sabah Maks: ${latest.body_battery_max ?? "--"}`,
      pct: bbNum != null ? clampPct(bbNum, 8, 100) : 10,
      color: "#38bdf8",
    },
    {
      key: "stress",
      label: "Stres Seviyesi",
      val: stressVal != null ? `${stressVal} / 100` : "--",
      meta: stressStatus,
      pct: stressVal != null ? clampPct(stressVal, 8, 100) : 10,
      color: "#f59e0b",
    },
    {
      key: "floors",
      label: "Çıkılan Kat",
      val: todayFloorsNum != null ? `${String(todayFloorsNum).replace(".", ",")} / ${todayFloorGoal} kat` : "--",
      meta: todayFloorMetaParts.join(" · "),
      pct: todayFloorsNum != null ? clampPct((todayFloorsNum / Math.max(1, todayFloorGoal)) * 100, 8, 100) : 10,
      color: "#818cf8",
    },
    ...(prev
      ? [
          {
            key: "steps",
            label: "Dünün Kapanışı",
            val: closingSteps == null ? "Adım verisi yok" : `${closingSteps.toLocaleString("tr-TR")} adım`,
            meta: [
              closingTotalKcal != null ? `${Number(closingTotalKcal).toLocaleString("tr-TR")} kcal` : "-- kcal",
              caps.floors !== false && closingFloors != null ? `${closingFloors} kat` : null,
              closingStepPct == null ? null : `Hedef %${closingStepPct}`,
            ].filter(Boolean).join(" · "),
            pct: closingStepPct == null ? 0 : clampPct(closingStepPct, 8, 100),
            color: "#14b8a6",
          },
        ]
      : []),
  ];

  const groupCond = [
    {
      key: "vo2",
      label: "VO₂ Maks",
      val: vo2Val != null ? String(vo2Val).replace(".", ",") : "--",
      meta: `${vo2Status} · ${shortVo2Date}`,
      pct: vo2Val != null ? clampPct(((vo2Val - 25) / 40) * 100, 18, 100) : 15,
      color: "#10b981",
    },
    {
      key: "endurance",
      label: "Dayanıklılık Puanı",
      val: endVal != null ? endVal.toLocaleString("tr-TR") : "--",
      meta: endTierText,
      pct: endVal != null ? clampPct(((endVal - 3000) / 5500) * 100, 16, 100) : 15,
      color: "#f59e0b",
    },
    {
      key: "fitness_age",
      label: "Sağlık Yaşı",
      val: fitAge != null ? `${String(fitAge).replace(".", ",")} Yaş` : "--",
      meta: `Gerçek Yaş: ${chronoAge}${ageDiffText}`,
      pct: fitAge != null ? clampPct(((chronoAge + 10 - Number(fitAge)) / 20) * 100, 22, 100) : 20,
      color: "#14b8a6",
    },
    {
      key: "bp",
      label: "Tansiyon",
      val: bpSum.hasData ? `${bpSum.systolic}/${bpSum.diastolic} mmHg` : "Ölçüm yok",
      meta: bpSum.hasData
        ? `${bpSum.statusLabel}${bpSum.pulse_bpm != null ? ` · ${bpSum.pulse_bpm} bpm` : ""} · ${bpSum.dateShort}`
        : "Dokunup ölçüm ekle / eşitle",
      pct: bpSum.hasData ? clampPct(((bpSum.systolic - 70) / 110) * 100, 18, 100) : 8,
      color: bpSum.hasData ? bpSum.color : "#6e6c64",
    },
    {
      key: "ecg",
      label: "EKG",
      val: ecgSum.hasData ? ecgSum.statusLabel : "Kayıt yok",
      meta: ecgSum.hasData
        ? `${ecgSum.avg_hr != null ? `${ecgSum.avg_hr} bpm · ` : ""}${ecgSum.dateShort}`
        : "PDF / görsel yükle veya ekle",
      pct: ecgSum.hasData ? clampPct(ecgSum.avg_hr || 70, 20, 100) : 8,
      color: ecgSum.hasData ? ecgSum.color : "#6e6c64",
    },
  ];

  const visNight = groupNight.filter((r) => isBarSupported(r.key));
  const visDaily = groupDaily.filter((r) => isBarSupported(r.key));
  const visCond = groupCond.filter((r) => isBarSupported(r.key));
  const countPill = document.querySelector("#home-bars-card .home-bars-count-pill");
  if (countPill) countPill.textContent = `${visNight.length + visDaily.length + visCond.length} metrik`;

  const secParts = [];
  if (visNight.length) {
    secParts.push(
      `<div class="home-bars-section-title">Gece Takibi · ${nightIsToday ? "Bugün" : "Son Gece"} (${nightDateShort})</div>${visNight.map(renderBarRow).join("")}`
    );
  }
  if (visDaily.length) {
    secParts.push(
      `<div class="home-bars-section-title">Anlık &amp; Günlük · Bugün (${todayDateShort})</div>${visDaily.map(renderBarRow).join("")}`
    );
  }
  if (visCond.length) {
    secParts.push(
      `<div class="home-bars-section-title">Kondisyon &amp; Kardiyovasküler</div>${visCond.map(renderBarRow).join("")}`
    );
  }
  liveGridEl.innerHTML = secParts.join('<div class="home-bars-divider"></div>');
}

window.toggleHomeBarsAccordion = function (forceOpen) {
  const card = document.getElementById("home-bars-card");
  const btn = document.getElementById("home-bars-acc-toggle");
  if (!card) return;
  triggerHapticTap(8);
  const nextOpen = typeof forceOpen === "boolean" ? forceOpen : !card.classList.contains("is-open");
  card.classList.toggle("is-open", nextOpen);
  if (btn) btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
};

window.toggleImmunityAccordion = function (forceOpen) {
  const card = document.getElementById("immunity-radar-card");
  const btn = document.getElementById("immunity-acc-toggle");
  if (!card) return;
  triggerHapticTap(8);
  const nextOpen = typeof forceOpen === "boolean" ? forceOpen : !card.classList.contains("is-open");
  card.classList.toggle("is-open", nextOpen);
  if (btn) btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
};

function computeImmunityRadar(bios, acts, settings) {
  const list = Array.isArray(bios) ? bios : [];
  const latest = list[0] || null;
  if (!latest) return null;

  const medianOf = (arr) => {
    const nums = arr.map(Number).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    if (!nums.length) return null;
    const mid = Math.floor(nums.length / 2);
    return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
  };

  const hist = list.slice(1, 15);
  const baseRhr = medianOf(hist.map((d) => d?.rhr).filter((v) => v > 0)) ?? Number(settings?.base_rhr ?? 46);
  const baseHrv =
    medianOf(hist.map((d) => d?.hrv_nightly_avg).filter((v) => v > 0)) ??
    Math.round((Number(settings?.base_hrv_min ?? 59) + Number(settings?.base_hrv_max ?? 74)) / 2);
  const baseResp = medianOf(hist.map((d) => d?.sleep_respiration_avg).filter((v) => v > 0)) ?? 15.5;
  const baseStress = medianOf(hist.map((d) => d?.sleep_stress_avg).filter((v) => v > 0)) ?? 16;
  const baseSpo2 = medianOf(hist.map((d) => d?.spo2_avg).filter((v) => v > 0)) ?? 96;
  const baseBbCharge =
    medianOf(
      hist
        .map((d) => d?.raw_payload?.telemetry_extra?.bb_during_sleep ?? d?.body_battery_charged)
        .filter((v) => v > 0)
    ) ?? 55;

  const respWarn = Number(settings?.resp_warn_threshold ?? 18.0);
  const stressWarn = Number(settings?.sleep_stress_threshold ?? 23);

  const curTemp = latest.skin_temp_deviation != null ? Number(latest.skin_temp_deviation) : null;
  const curResp = latest.sleep_respiration_avg != null ? Number(latest.sleep_respiration_avg) : null;
  const curSpo2 = latest.spo2_avg != null ? Number(latest.spo2_avg) : null;
  const curRhr = latest.rhr != null ? Number(latest.rhr) : null;
  const curHrv = latest.hrv_nightly_avg != null ? Number(latest.hrv_nightly_avg) : null;
  const curStress = latest.sleep_stress_avg != null ? Number(latest.sleep_stress_avg) : null;
  const curBbCharge =
    latest?.raw_payload?.telemetry_extra?.bb_during_sleep ??
    (latest.body_battery_charged != null ? Number(latest.body_battery_charged) : null);

  // 7-day sleep debt
  const sleep7 = list.slice(0, 7).filter((d) => Number(d?.sleep_seconds || 0) > 0);
  const sleepDebtH = sleep7.length
    ? Math.max(0, sleep7.reduce((sum, d) => sum + (7.5 - Number(d.sleep_seconds) / 3600), 0))
    : 0;

  const cycleInfo = window.GarminCycle?.getActivePhase?.() || null;
  const isLuteal = Boolean(cycleInfo?.isLuteal);
  const lutealTempOffset = isLuteal ? 0.35 : 0;

  // System A: Infection-specific (Skin temp, Respiration, SpO2)
  let sysAPts = 0;
  let highTempAlone = false;
  const signals = [];

  if (curTemp != null) {
    if (curTemp >= 0.7 + lutealTempOffset) {
      sysAPts += 34;
      highTempAlone = true;
      signals.push({ label: `Deri Isısı +${curTemp.toFixed(1)}°C`, crit: true });
    } else if (curTemp >= 0.45 + lutealTempOffset) {
      sysAPts += 22;
      if (curTemp >= 0.6 + lutealTempOffset) highTempAlone = true;
      signals.push({ label: `Deri Isısı +${curTemp.toFixed(1)}°C`, crit: false });
    } else if (curTemp >= 0.3 + lutealTempOffset) {
      sysAPts += 10;
      signals.push({ label: `Deri Isısı +${curTemp.toFixed(1)}°C`, crit: false });
    }
  }

  const respDelta = curResp != null ? curResp - baseResp : 0;
  if (curResp != null) {
    if (respDelta >= 2.0 || curResp >= respWarn + 1.0) {
      sysAPts += 22;
      signals.push({ label: `Solunum ${curResp.toFixed(1)}/dk (+${respDelta.toFixed(1)})`, crit: true });
    } else if (respDelta >= 1.2 || curResp >= respWarn) {
      sysAPts += 12;
      signals.push({ label: `Solunum ${curResp.toFixed(1)}/dk`, crit: false });
    }
  }

  const spo2Drop = curSpo2 != null ? baseSpo2 - curSpo2 : 0;
  if (curSpo2 != null) {
    if (curSpo2 <= 91 || spo2Drop >= 3.0) {
      sysAPts += 18;
      signals.push({ label: `SpO₂ %${curSpo2.toFixed(0)}`, crit: true });
    } else if (curSpo2 <= 93 || spo2Drop >= 2.0) {
      sysAPts += 9;
      signals.push({ label: `SpO₂ %${curSpo2.toFixed(0)}`, crit: false });
    }
  }

  // System B: Autonomic / Cardiac (RHR, HRV vs 14d median)
  let sysBPts = 0;
  const rhrDelta = curRhr != null ? curRhr - baseRhr : 0;
  const effectiveRhrDelta = curRhr != null ? Math.max(0, rhrDelta - (isLuteal ? 2 : 0)) : 0;
  if (curRhr != null) {
    if (effectiveRhrDelta >= 6) {
      sysBPts += 24;
      signals.push({ label: `RHR ${curRhr} (+${Math.round(rhrDelta)})`, crit: true });
    } else if (effectiveRhrDelta >= 4) {
      sysBPts += 14;
      signals.push({ label: `RHR ${curRhr} (+${Math.round(rhrDelta)})`, crit: false });
    } else if (effectiveRhrDelta >= 2.5) {
      sysBPts += 6;
    }
  }

  const hrvDropPct = curHrv != null && baseHrv > 0 ? ((baseHrv - curHrv) / baseHrv) * 100 : 0;
  if (curHrv != null) {
    if (hrvDropPct >= 22) {
      sysBPts += 22;
      signals.push({ label: `HRV ${curHrv} (-%${Math.round(hrvDropPct)})`, crit: true });
    } else if (hrvDropPct >= 14) {
      sysBPts += 13;
      signals.push({ label: `HRV ${curHrv} (-%${Math.round(hrvDropPct)})`, crit: false });
    } else if (hrvDropPct >= 9) {
      sysBPts += 5;
    }
  }

  // System C: Nightly Recovery & Resistance (Sleep stress, BB sleep charge, 7d sleep debt)
  let sysCPts = 0;
  const stressDelta = curStress != null ? curStress - baseStress : 0;
  if (curStress != null) {
    if (curStress >= stressWarn + 7 || stressDelta >= 9) {
      sysCPts += 16;
      signals.push({ label: `Uyku Stresi ${curStress}`, crit: true });
    } else if (curStress >= stressWarn || stressDelta >= 5) {
      sysCPts += 8;
      signals.push({ label: `Uyku Stresi ${curStress}`, crit: false });
    }
  }
  if (curBbCharge != null && curBbCharge < baseBbCharge * 0.65 && curBbCharge < 40) {
    sysCPts += 8;
    signals.push({ label: `Düşük Gece Şarjı +${curBbCharge}`, crit: false });
  }
  if (sleepDebtH >= 5.0) {
    sysCPts += 6;
  }

  // Heavy workout filter (last 36 hours)
  const latestMs = latest.log_date ? new Date(`${latest.log_date}T23:59:59+03:00`).getTime() : Date.now();
  const recentHeavyActs = (Array.isArray(acts) ? acts : []).filter((a) => {
    const tMs = new Date(a?.start_time_local || 0).getTime();
    if (!Number.isFinite(tMs)) return false;
    const diffH = (latestMs - tMs) / 3600000;
    if (diffH < -2 || diffH > 40) return false;
    return Number(a?.training_load || 0) >= 75 || Number(a?.duration_seconds || 0) >= 3600 || Number(a?.anaerobic_te || 0) >= 2.5;
  });
  const hasHeavyWorkout = recentHeavyActs.length > 0;
  const workoutDampened = hasHeavyWorkout && sysAPts === 0 && (sysBPts > 0 || sysCPts > 0);

  // Consecutive-day persistence check (yesterday also had >= 2 metric deviations)
  const prev = list[1] || null;
  let prevDeviations = 0;
  if (prev) {
    if (prev.skin_temp_deviation != null && Number(prev.skin_temp_deviation) >= 0.35) prevDeviations++;
    if (prev.rhr != null && Number(prev.rhr) - baseRhr >= 3) prevDeviations++;
    if (prev.hrv_nightly_avg != null && baseHrv > 0 && ((baseHrv - Number(prev.hrv_nightly_avg)) / baseHrv) * 100 >= 12) prevDeviations++;
    if (prev.sleep_respiration_avg != null && Number(prev.sleep_respiration_avg) - baseResp >= 1.2) prevDeviations++;
    if (prev.sleep_stress_avg != null && Number(prev.sleep_stress_avg) >= stressWarn) prevDeviations++;
  }
  const multiDayTrend = prevDeviations >= 2;

  const activeSystems = [sysAPts >= 10, sysBPts >= 12, sysCPts >= 8].filter(Boolean).length;

  let rawScore = sysAPts + (workoutDampened ? (sysBPts + sysCPts) * 0.62 : sysBPts + sysCPts);
  if (multiDayTrend && activeSystems >= 2) {
    rawScore *= 1.18;
  }

  // Conservative false-positive caps
  let score = Math.round(Math.min(98, Math.max(4, rawScore)));
  if (activeSystems === 0) {
    score = Math.min(12, Math.max(4, Math.round(rawScore * 0.7) + 4));
  } else if (activeSystems === 1) {
    const cap = highTempAlone ? 44 : 24;
    score = Math.min(cap, score);
  } else if (activeSystems === 2 && !multiDayTrend && sysAPts < 22) {
    score = Math.min(68, score);
  }

  let level = "Güvende";
  let badgeCls = "badge-ok";
  if (score >= 75) {
    level = "Yüksek risk";
    badgeCls = "badge-crit";
  } else if (score >= 50) {
    level = "Dikkat";
    badgeCls = "badge-orange";
  } else if (score >= 25) {
    level = "Hafif sinyal";
    badgeCls = "badge-warn";
  }

  const cardStatus = (pts, warnTh, orangeTh, critTh) =>
    pts >= critTh ? "crit" : pts >= orangeTh ? "orange" : pts >= warnTh ? "warn" : "ok";

  const stA = cardStatus(sysAPts, 10, 22, 34);
  const stB = cardStatus(sysBPts, 12, 22, 34);
  const stC = cardStatus(sysCPts, 8, 16, 22);
  const stD = score >= 75 ? "crit" : score >= 50 ? "orange" : score >= 25 ? "warn" : "ok";

  let verdictTitle = "Hastalık sinyali yok";
  let verdictSub = "Tüm sistemler 14G kişisel bazınızla uyumlu. Normal antrenman ve rutine devam edebilirsiniz.";
  if (score >= 75) {
    verdictTitle = multiDayTrend ? "Ardışık çoklu bağışıklık yükü" : "Yüksek enfeksiyon / hastalık riski";
    verdictSub = "Birden fazla fizyolojik sistemde belirgin sapma var. Ağır antrenmanı iptal edip dinlenme, sıvı ve semptom (ateş/boğaz) takibi yapın.";
  } else if (score >= 50) {
    verdictTitle = multiDayTrend ? "2+ günlük bağışıklık sinyali" : "Orta-yüksek bağışıklık yükü";
    verdictSub = "En az iki sistemde baz dışı sinyal mevcut. Bugün yoğun yüklenmeyi erteleyip Z2 hafif yürüyüş ve erken uyku seçin.";
  } else if (score >= 25) {
    verdictTitle = highTempAlone ? "Deri ısısı yükseldi — izle" : workoutDampened ? "Antrenman yorgunluğu + hafif sinyal" : "Hafif erken sinyal";
    verdictSub = workoutDampened
      ? "Son antrenman yükü toparlanmayı zorlamış; yine de yarın sabah ısı/RHR trendini kontrol edin."
      : "Kesin hastalık tablosu yok, ancak bugün ekstra su, kaliteli uyku ve kontrollü tempo önerilir.";
  } else if (workoutDampened) {
    verdictTitle = "Antrenman yorgunluğu ağırlıklı";
    verdictSub = `Son 36 saatteki yüksek yük (${recentHeavyActs[0]?.activity_name || "antrenman"}) kaynaklı normal toparlanma tepkisi; ısı ve solunum temiz.`;
  }

  const tempStr = curTemp != null ? `${curTemp >= 0 ? "+" : ""}${curTemp.toFixed(1)}°C` : "--";
  const respStr = curResp != null ? `${curResp.toFixed(1)}/dk` : "--";
  const spo2Str = curSpo2 != null ? `%${Math.round(curSpo2)}` : "--";
  const rhrDiffStr = curRhr != null ? `${rhrDelta >= 0 ? "+" : ""}${Math.round(rhrDelta)}` : "--";
  const hrvDiffStr = curHrv != null && baseHrv > 0 ? `${Math.round(curHrv - baseHrv) >= 0 ? "+" : ""}${Math.round(curHrv - baseHrv)}` : "--";

  const cards = [
    {
      title: "Isı & Solunum",
      status: stA,
      val: `${tempStr} · ${respStr}`,
      sub: `SpO₂ ${spo2Str} · Baz solunum ${baseResp.toFixed(1)}/dk`,
    },
    {
      title: "Kalp & Otonom",
      status: stB,
      val: `RHR ${curRhr ?? "--"} · HRV ${curHrv ?? "--"}`,
      sub: `14G baz: RHR ${Math.round(baseRhr)} (${rhrDiffStr}) · HRV ${Math.round(baseHrv)} (${hrvDiffStr})`,
    },
    {
      title: "Gece Onarım",
      status: stC,
      val: `Stres ${curStress ?? "--"} · Şarj +${curBbCharge ?? "--"}`,
      sub: `7G uyku borcu ${sleepDebtH.toFixed(1)} sa · Baz stres ${Math.round(baseStress)}`,
    },
    {
      title: "Ayırıcı Karar",
      status: stD,
      val: verdictTitle,
      sub: verdictSub,
    },
  ];

  const tempWarn = Number(settings?.skin_temp_deviation_threshold ?? 0.4);
  const spo2Warn = Number(settings?.spo2_warn_threshold ?? 91);
  const signalChips = [];
  if (curRhr != null) signalChips.push({ label: "Nabız", ok: !(rhrDelta >= 3) });
  if (curHrv != null && baseHrv > 0) signalChips.push({ label: "HRV", ok: !(((baseHrv - curHrv) / baseHrv) * 100 >= 12) });
  if (curSpo2 != null) signalChips.push({ label: "SpO₂", ok: curSpo2 >= spo2Warn });
  if (curTemp != null) signalChips.push({ label: "Isı", ok: !(curTemp >= tempWarn) });
  if (curResp != null) signalChips.push({ label: "Solunum", ok: !(curResp - baseResp >= 1.2) });

  const clampPos = (v) => Math.max(10, Math.min(90, Math.round(v)));
  const metricRows = [];
  if (curTemp != null) {
    const tSt = curTemp >= 0.8 + lutealTempOffset ? "crit" : curTemp >= 0.45 + lutealTempOffset ? "orange" : curTemp >= tempWarn + lutealTempOffset ? "warn" : "ok";
    const tDelta = curTemp >= 0.45 + lutealTempOffset ? "Yüksek" : curTemp >= tempWarn + lutealTempOffset ? "Artış" : "Normal";
    metricRows.push({ label: "Cilt ısısı", val: tempStr, delta: tDelta, st: tSt, pos: clampPos(50 + (curTemp / 0.8) * 38) });
  }
  if (curRhr != null) {
    const rSt = rhrDelta >= 6 ? "crit" : rhrDelta >= 4 ? "orange" : rhrDelta >= 3 ? "warn" : "ok";
    metricRows.push({ label: "Dinlenik nabız", val: `${Math.round(curRhr)} bpm`, delta: Math.round(rhrDelta) === 0 ? "aynı" : rhrDiffStr, st: rSt, pos: clampPos(50 + (rhrDelta / 6) * 38) });
  }
  if (curHrv != null) {
    const hDiff = baseHrv > 0 ? Math.round(curHrv - baseHrv) : 0;
    const hSt = hrvDropPct >= 22 ? "crit" : hrvDropPct >= 14 ? "orange" : hrvDropPct >= 12 ? "warn" : "ok";
    metricRows.push({ label: "HRV", val: `${Math.round(curHrv)} ms`, delta: baseHrv > 0 ? (hDiff === 0 ? "aynı" : hrvDiffStr) : "", st: hSt, pos: baseHrv > 0 ? clampPos(50 + ((curHrv - baseHrv) / Math.max(10, baseHrv * 0.25)) * 38) : 50 });
  }
  if (curResp != null) {
    const rDiff = curResp - baseResp;
    const pSt = rDiff >= 2.0 ? "crit" : rDiff >= 1.6 ? "orange" : rDiff >= 1.2 ? "warn" : "ok";
    metricRows.push({ label: "Solunum", val: respStr, delta: Math.abs(rDiff) < 0.15 ? "aynı" : `${rDiff > 0 ? "+" : ""}${rDiff.toFixed(1)}`, st: pSt, pos: clampPos(50 + (rDiff / 2.2) * 38) });
  }
  if (curSpo2 != null) {
    const sSt = curSpo2 < 90 ? "crit" : curSpo2 <= spo2Warn + 1 ? "warn" : "ok";
    metricRows.push({ label: "SpO₂", val: spo2Str, delta: curSpo2 <= spo2Warn ? "Düşük" : "Normal", st: sSt, pos: clampPos(50 + ((curSpo2 - 96) / 6) * 32) });
  }
  if (curStress != null) {
    const stDiff = Math.round(curStress - baseStress);
    const nSt = curStress >= stressWarn + 7 ? "orange" : curStress >= stressWarn ? "warn" : "ok";
    metricRows.push({ label: "Gece stresi", val: `${Math.round(curStress)}`, delta: stDiff === 0 ? "aynı" : `${stDiff > 0 ? "+" : ""}${stDiff}`, st: nSt, pos: clampPos(50 + ((curStress - baseStress) / 14) * 38) });
  }

  return {
    score,
    level,
    badgeCls,
    verdictTitle,
    verdictSub,
    signals,
    signalChips,
    metricRows,
    sleepDebtH,
    cards,
    baseDays: hist.length,
    multiDayTrend,
    workoutDampened,
    lutealAdjusted: isLuteal,
  };
}

let _immunitySweepState = "idle"; // "idle" | "pending" | "running" | "done"
let _immunitySweepTarget = { score: 0, angle: -82, color: "#34c78a" };
let _immunitySweepRaf = null;

// Denetim U-02 — koyu tema tonlarının sabit kodları metin renginde temaya duyarlı değişkene çevrilir (açık temada kontrast).
const TONE_TEXT_VAR = { "#5ba87d": "var(--emerald)", "#d4943a": "var(--amber)", "#d4783a": "var(--orange)", "#cc584c": "var(--red)", "#6e6c64": "var(--text-muted)" };
function toneText(color) {
  return TONE_TEXT_VAR[String(color || "").toLowerCase()] || color;
}

function getImmunityDotColor(score) {
  return score >= 75 ? "#cc584c" : score >= 50 ? "#d4783a" : score >= 25 ? "#d4943a" : "#5ba87d";
}

function applyImmunityDialFrame(scoreVal) {
  const clamped = Math.min(100, Math.max(0, Number(scoreVal) || 0));
  const angle = -82 + (clamped / 100) * 164;
  const dialVal = document.getElementById("immunity-dial-val");
  if (dialVal) dialVal.textContent = `%${Math.round(clamped)}`;
  const needle = document.getElementById("immunity-needle");
  if (needle) needle.setAttribute("transform", `rotate(${angle.toFixed(1)} 75 70)`);
  const needleDot = document.getElementById("immunity-needle-dot");
  if (needleDot) needleDot.setAttribute("fill", getImmunityDotColor(clamped));
}

function startImmunityGaugeSweep() {
  if (_immunitySweepState === "running" || _immunitySweepState === "done") return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    _immunitySweepState = "done";
    applyImmunityDialFrame(_immunitySweepTarget.score);
    return;
  }
  _immunitySweepState = "running";
  if (_immunitySweepRaf) cancelAnimationFrame(_immunitySweepRaf);
  const upMs = 460;
  const holdMs = 80;
  const downMs = 580;
  const totalMs = upMs + holdMs + downMs;
  const startTs = performance.now();

  const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

  const tick = (now) => {
    const elapsed = now - startTs;
    if (elapsed < upMs) {
      applyImmunityDialFrame(100 * easeInOutCubic(elapsed / upMs));
      _immunitySweepRaf = requestAnimationFrame(tick);
      return;
    }
    if (elapsed < upMs + holdMs) {
      applyImmunityDialFrame(100);
      _immunitySweepRaf = requestAnimationFrame(tick);
      return;
    }
    if (elapsed < totalMs) {
      const p = (elapsed - upMs - holdMs) / downMs;
      const target = _immunitySweepTarget.score;
      applyImmunityDialFrame(100 + (target - 100) * easeOutCubic(p));
      _immunitySweepRaf = requestAnimationFrame(tick);
      return;
    }
    _immunitySweepRaf = null;
    _immunitySweepState = "done";
    applyImmunityDialFrame(_immunitySweepTarget.score);
  };

  applyImmunityDialFrame(0);
  _immunitySweepRaf = requestAnimationFrame(tick);
}

function renderImmunityRadar(s) {
  const card = document.getElementById("immunity-radar-card");
  if (!card) return;
  const radar = computeImmunityRadar(state.biometrics, state.activities, s);
  if (!radar) {
    card.classList.add("hidden");
    return;
  }
  card.classList.remove("hidden");
  const isElevated = radar.score >= 25;
  card.classList.toggle("is-elevated", isElevated);
  card.classList.toggle("is-compact", !isElevated);
  card.dataset.immLevel = radar.score >= 75 ? "4" : radar.score >= 50 ? "3" : radar.score >= 25 ? "2" : "1";
  card.style.setProperty("--imm-tone", getImmunityDotColor(radar.score));
  card.style.setProperty("--imm-score", String(Math.min(100, Math.max(0, radar.score))));

  const compactScore = document.getElementById("immunity-compact-score");
  if (compactScore) {
    compactScore.textContent = `%${radar.score}`;
    compactScore.style.color = toneText(getImmunityDotColor(radar.score));
  }

  const innerBadge = document.getElementById("immunity-inner-badge");
  if (innerBadge) {
    innerBadge.textContent = radar.level;
    innerBadge.className = `badge ${radar.badgeCls}`;
  }
  const actionNote = document.getElementById("immunity-action-note");
  if (actionNote) {
    let shortReq = "Rutin antrenman ve normal tempoya uygun";
    if (radar.score >= 75) shortReq = "Ağır antrenmanı iptal et; dinlenme ve sıvı takibi yap";
    else if (radar.score >= 50) shortReq = "Yoğun yükü ertele; Z2 hafif yürüyüş ve erken uyku seç";
    else if (radar.score >= 25) shortReq = "Kontrollü tempo, ekstra su ve kaliteli uyku önerilir";
    else if (radar.workoutDampened) shortReq = "Antrenman yorgunluğu normal; uyku ve sıvı ile toparlan";
    actionNote.textContent = shortReq;
  }
  const clampedScore = Math.min(100, Math.max(0, radar.score));
  const angle = -82 + (clampedScore / 100) * 164;
  const dotColor = getImmunityDotColor(radar.score);
  _immunitySweepTarget = { score: clampedScore, angle, color: dotColor };

  if (_immunitySweepState === "idle") {
    const splash = document.getElementById("app-boot-splash");
    const splashVisible = Boolean(splash && !splash.classList.contains("hidden"));
    if (splashVisible && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      _immunitySweepState = "pending";
      applyImmunityDialFrame(0);
    } else {
      startImmunityGaugeSweep();
    }
  } else if (_immunitySweepState === "done") {
    applyImmunityDialFrame(clampedScore);
  }
  const metaSub = document.getElementById("immunity-meta-sub");
  if (metaSub) {
    const baseTxt = radar.baseDays >= 3 ? `Son ${radar.baseDays}G kişisel medyan bazına göre` : "Kişisel eşik bazına göre";
    metaSub.textContent = `${baseTxt}${radar.multiDayTrend ? " · 2G süreklilik aktif" : ""}${radar.lutealAdjusted ? " · 🌸 Luteal faz ısı/RHR düzeltmesi aktif" : ""}`;
  }

  const sigRow = document.getElementById("immunity-signals-row");
  if (sigRow) {
    if (radar.signals.length > 0 && radar.score >= 25) {
      sigRow.classList.remove("hidden");
      sigRow.innerHTML = radar.signals
        .map((sg) => `<span class="immunity-signal-chip ${sg.crit ? "crit" : ""}"><span class="immunity-signal-dot" aria-hidden="true"></span>${escapeHtml(sg.label)}</span>`)
        .join("");
    } else {
      sigRow.classList.add("hidden");
      sigRow.innerHTML = "";
    }
  }

  const immChipsEl = document.getElementById("ufuk-imm-chips");
  if (immChipsEl) {
    const list = Array.isArray(radar.signalChips) ? radar.signalChips.slice(0, 4) : [];
    immChipsEl.hidden = list.length === 0;
    immChipsEl.innerHTML = list
      .map((ch) => `<span class="ufuk-imm-chip ${ch.ok ? "is-ok" : "is-warn"}">${escapeHtml(ch.label)} ${ch.ok ? "✓" : "!"}</span>`)
      .join("");
  }

  const grid = document.getElementById("immunity-cards-grid");
  if (grid) {
    grid.innerHTML = radar.cards
      .map(
        (c) => `
      <div class="immunity-card st-${c.status}">
        <div class="immunity-card-head">
          <span class="immunity-card-title">${escapeHtml(c.title)}</span>
          <span class="immunity-card-dot ${c.status}"></span>
        </div>
        <div class="immunity-card-val mono">${escapeHtml(c.val)}</div>
        <div class="immunity-card-sub">${escapeHtml(c.sub)}</div>
      </div>`
      )
      .join("");
  }

  const compactList = document.getElementById("ufuk-imm-list");
  if (compactList) {
    const vSt = radar.score >= 75 ? "crit" : radar.score >= 50 ? "orange" : radar.score >= 25 ? "warn" : "ok";
    const rowsHtml = (Array.isArray(radar.metricRows) ? radar.metricRows : [])
      .map(
        (r) => `<div class="ufuk-imm-row st-${r.st}"><span class="ufuk-imm-lbl">${escapeHtml(r.label)}</span><strong class="ufuk-imm-val mono">${escapeHtml(r.val)}</strong><span class="ufuk-imm-delta">${escapeHtml(r.delta)}</span><span class="ufuk-imm-bar" aria-hidden="true"><i></i><b style="left:${r.pos}%"></b></span></div>`
      )
      .join("");
    const debtNote = Number(radar.sleepDebtH || 0) > 0.05 ? `Uyku borcu ${radar.sleepDebtH.toFixed(1)} sa` : "Uyku borcu yok";
    compactList.innerHTML = `${rowsHtml}<div class="ufuk-imm-verdict st-${vSt}"><span>${radar.score >= 25 ? "!" : "✓"}</span><strong>${escapeHtml(radar.verdictTitle)}</strong><span>· ${escapeHtml(debtNote)}</span></div>`;
  }
}

window.toggleWeatherAccordion = function (forceOpen) {
  const card = document.getElementById("evening-weather-card");
  const btn = document.getElementById("weather-acc-toggle");
  if (!card) return;
  triggerHapticTap(8);
  const nextOpen = typeof forceOpen === "boolean" ? forceOpen : !card.classList.contains("is-open");
  card.classList.toggle("is-open", nextOpen);
  if (btn) btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
};

window.toggleLabCarouselAccordion = function (forceOpen) {
  const section = document.getElementById("lab-carousel-section");
  const btn = document.getElementById("lab-acc-toggle");
  if (!section) return;
  triggerHapticTap(8);
  const nextOpen = typeof forceOpen === "boolean" ? forceOpen : !section.classList.contains("is-open");
  if (VitalArcFresh.active()) {
    const graphs = document.getElementById("fresh-graphs");
    if (!nextOpen) return graphs.close();
    if (!graphs.open) graphs.showModal();
    graphs.scrollTop = 0;
  }
  section.classList.toggle("is-open", nextOpen);
  if (btn) btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
  if (nextOpen) {
    // Yükseklik hemen ayarlanır; grafik yeniden çizimi açılış animasyonu bittikten sonra yapılır (açılırken sıçrama olmasın)
    requestAnimationFrame(syncLabCarouselHeight);
    clearTimeout(section._accSettleTimer);
    section._accSettleTimer = setTimeout(() => {
      syncLabCarouselHeight();
      resizeActiveLabSlideChart(state._labSlideIndex || 0);
    }, 440);
  }
};

window.openDailyReportView = function () {
  document.querySelector('[data-tab="weekly"]')?.click();
  window.switchCeoMode?.("daily");
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// v123 — Açılmakta olan akordeona kaydırma.
// Karusel kapalıyken sayfa kısa olduğu için scrollIntoView hedefi açılış başında kırpılıyor ve
// kaydırma birkaç piksel sonra duruyordu. Bu yardımcı her karede hedefi ve sayfanın o anki
// azami kaydırma değerini yeniden hesaplar; içerik uzadıkça hedefe kadar yumuşakça ilerler.
function scrollToGrowingElement(el, { offset = 12, duration = 560 } = {}) {
  if (!el) return;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const targetY = () => Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset);
  const maxY = () => Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  if (scrollToGrowingElement._cancel) scrollToGrowingElement._cancel();
  if (reduce) {
    window.scrollTo(0, targetY());
    setTimeout(() => window.scrollTo(0, targetY()), 460);
    return;
  }
  const startY = window.scrollY;
  const t0 = performance.now();
  let rafId = 0;
  const cancel = () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener("touchstart", cancel, { passive: true });
    window.removeEventListener("wheel", cancel, { passive: true });
    scrollToGrowingElement._cancel = null;
  };
  window.addEventListener("touchstart", cancel, { passive: true });
  window.addEventListener("wheel", cancel, { passive: true });
  scrollToGrowingElement._cancel = cancel;
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const goal = targetY();
    const y = Math.min(maxY(), startY + (goal - startY) * ease(p));
    window.scrollTo(0, y);
    if (p < 1) {
      rafId = requestAnimationFrame(step);
    } else if (Math.abs(window.scrollY - goal) > 2 && now - t0 < duration + 400) {
      // İçerik hâlâ uzuyorsa kalan farkı kısa sürede kapat
      rafId = requestAnimationFrame(step);
    } else {
      cancel();
    }
  };
  rafId = requestAnimationFrame(step);
}

window.openLabDirectSlide = function (slideIndex) {
  const carousel = document.getElementById("lab-carousel-section");
  if (!carousel) return;
  triggerHapticTap(8);
  window.toggleLabCarouselAccordion?.(true);
  window.goToLabSlide?.(slideIndex);
  if (!VitalArcFresh.active()) scrollToGrowingElement(carousel);
  const targetCard = carousel.querySelector(`.lab-carousel-slide[data-slide="${slideIndex}"] > .card`);
  if (targetCard) {
    targetCard.classList.remove("lab-slide-pulse");
    void targetCard.offsetWidth;
    targetCard.classList.add("lab-slide-pulse");
    clearTimeout(targetCard._pulseTimer);
    targetCard._pulseTimer = setTimeout(() => {
      targetCard.classList.remove("lab-slide-pulse");
    }, 980);
  }
};

const measureViews = {
  hr: renderLabHrSlide,
  move: renderLabMoveSlide,
  vo2: renderLabVo2Slide,
  endurance: renderLabEnduranceSlide,
  fitness_age: renderLabFitAgeSlide,
};

function openMeasureDetail(key, date = "") {
  const view = key === "hr_live" ? "hr"
    : ["today_live", "steps", "floors", "calories", "intensity"].includes(key) ? "move" : key;
  if (!Object.hasOwn(measureViews, view)) return false;
  const dialog = document.getElementById("measure-detail");
  dialog.dataset.view = view;
  dialog.dataset.date = date;
  if (view === "hr") state.hrChartMode = key === "hr_live" ? "intraday" : "rhr14";
  if (view === "move") {
    state.moveDayMode = key === "steps" ? "yesterday" : "today";
    state.moveChartMode = key === "floors" ? "floors" : "steps";
  }
  if (!dialog.open) dialog.showModal();
  renderMeasureDetail();
  dialog.scrollTop = 0;
  return true;
}

function renderMeasureDetail() {
  const dialog = document.getElementById("measure-detail");
  if (!dialog.open) return;
  const { view, date } = dialog.dataset;
  const rows = date ? state.biometrics.filter(r => r.log_date <= date) : state.biometrics;
  const latest = rows[0];
  const missing = !latest || (date && latest.log_date !== date);
  for (const panel of dialog.querySelectorAll("[data-measure]")) {
    const active = panel.dataset.measure === view;
    panel.hidden = !active || missing;
    if (active) document.getElementById("measure-title").textContent = panel.dataset.title;
  }
  const label = document.getElementById("measure-date");
  label.textContent = missing ? (date ? fmtDateDmy(date) + " · " : "") + "Ölçüm bulunamadı."
    : view === "hr" && latest.log_date ? fmtDateDmy(latest.log_date) : "";
  label.hidden = !label.textContent;
  if (!missing) measureViews[view](latest, rows);
}

window.focusHomeMetric = function (key, row) {
  triggerHapticTap(8);
  if (row && VitalArcFresh.healthGraph(key, getIstanbulTodayIso(), row.getBoundingClientRect(), true)) return;
  if (key === "bp" || key === "ecg") return VitalArcCardio.openDetail(key);
  if (openMeasureDetail(key)) return;
  const carousel = document.getElementById("lab-carousel-section");
  if (!carousel) return;
  const map = { sleep: 0, hrv: 1, bb: 3, stress: 4, resp_spo2: 8 };
  const slide = map[key] ?? 0;
  window.toggleLabCarouselAccordion?.(true);
  window.goToLabSlide?.(slide);
  if (!VitalArcFresh.active()) scrollToGrowingElement(carousel);

  const targetCard = carousel.querySelector(`.lab-carousel-slide[data-slide="${slide}"] > .card`);
  if (targetCard) {
    targetCard.classList.remove("lab-slide-pulse");
    void targetCard.offsetWidth;
    targetCard.classList.add("lab-slide-pulse");
    clearTimeout(targetCard._pulseTimer);
    targetCard._pulseTimer = setTimeout(() => {
      targetCard.classList.remove("lab-slide-pulse");
    }, 980);
  }
};

function clearLabCarouselEmpty() {
  const labChartKeys = [
    "bbIntraday",
    "hrvNight",
    "intradayHr",
    "labSleep",
    "labStress",
    "labVo2",
    "labEndurance",
    "labFitAge",
    "labRespSpo2",
    "labMove",
  ];
  for (const k of labChartKeys) {
    if (state.charts[k]) {
      state.charts[k].destroy();
      state.charts[k] = null;
    }
  }
  const setHtml = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const setText = (id, txt) => {
    const el = document.getElementById(id);
    if (el) el.textContent = txt;
  };
  setHtml("lab-sleep-dial", "");
  setHtml("lab-sleep-kpis", "");
  setHtml("lab-sleep-detail", "");
  setHtml("lab-sleep-week", "");
  setText("lab-sleep-week-avg", "--");
  setText("lab-sleep-total-label", "--");
  setHtml("lab-sleep-hypnogram", "");
  setHtml("lab-sleep-legend", "");
  setHtml("lab-sleep-debt-box", "");
  const sleepIns = document.getElementById("lab-sleep-insight-box");
  if (sleepIns) { sleepIns.textContent = ""; sleepIns.classList.add("hidden"); }

  setText("hrv-peak-badge", "Tepe -- ms");
  setHtml("lab-hrv-kpis", "");
  setHtml("lab-hrv-corridor", "");

  setText("intraday-rhr-badge", "7G RHR: --");
  setHtml("lab-hr-kpis", "");

  setText("bb-current-badge", "--");
  setHtml("bb-events-list", `<p class="card-sub">Henüz ${window.VitalArcFresh?.active?.() ? "Vital Enerji" : "Body Battery"} verisi yok.</p>`);

  setText("lab-stress-badge", "--");
  setHtml("lab-stress-kpis", "");
  setText("stress-max-label", "Maks --");
  setHtml("stress-breakdown-bar", "");
  setHtml("stress-breakdown-legend", "");

  setText("lab-vo2-badge", "--");
  setHtml("lab-vo2-scale", "");
  setHtml("lab-vo2-kpis", "");

  setText("lab-endurance-badge", "--");
  setHtml("lab-endurance-scale", "");
  setHtml("lab-endurance-kpis", "");
  setHtml("lab-endurance-contributors", "");

  setText("lab-fitage-badge", "--");
  setHtml("lab-fitage-trio", "");
  setHtml("lab-fitage-factors", "");

  setText("lab-resp-badge", "--");
  setHtml("lab-resp-kpis", "");
  const tempNote = document.getElementById("lab-resp-temp-note");
  if (tempNote) { tempNote.textContent = ""; tempNote.classList.add("hidden"); }

  setText("lab-move-badge", "--");
  setHtml("lab-move-compare", "");
  setHtml("lab-move-kpis", "");

  setHtml("active-intel-3x", `<p class="card-sub">Günlük veriler geldikçe özet kartlar burada görünür.</p>`);
  setHtml("correlation-matrix-grid", `<p class="card-sub">Etki analizi için en az 3 günlük kayıt gerekir.</p>`);
}

function evaluateOutdoorWalk({ aqi, dialLevel, precipProb, windKmh, feelsC, tempC, uvIndex } = {}) {
  const numOrNull = (v) => {
    if (v === null || v === undefined || v === "" || v === "--") return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const aqiN = numOrNull(aqi);
  const precipN = numOrNull(precipProb);
  const windN = numOrNull(windKmh);
  const uvN = numOrNull(uvIndex);
  const effTemp = numOrNull(feelsC) ?? numOrNull(tempC);

  if (aqiN == null && effTemp == null && precipN == null && windN == null) return null;

  const hardReasons = [];
  if ((aqiN != null && aqiN > 75) || dialLevel === "KIRMIZI") {
    hardReasons.push(`Hava kalitesi yüksek (AQI ${aqiN ?? "--"})`);
  }
  if (precipN != null && precipN >= 60) {
    hardReasons.push(`Yüksek yağış riski (%${Math.round(precipN)})`);
  }
  if (windN != null && windN >= 35) {
    hardReasons.push(`Şiddetli rüzgar (${Math.round(windN)} km/s)`);
  }
  if (effTemp != null && effTemp <= 0) {
    hardReasons.push(`Donma soğuğu (${Math.round(effTemp)}°)`);
  }
  if (effTemp != null && effTemp >= 34) {
    hardReasons.push(`Aşırı sıcak (${Math.round(effTemp)}°)`);
  }

  const warnReasons = [];
  if ((aqiN != null && aqiN > 50 && aqiN <= 75) || (dialLevel === "TURUNCU" && !(aqiN != null && aqiN > 75))) {
    warnReasons.push(`Hassas hava (AQI ${aqiN ?? "--"})`);
  }
  if (precipN != null && precipN >= 40 && precipN < 60) {
    warnReasons.push(`Yağış olasılığı (%${Math.round(precipN)})`);
  }
  if (windN != null && windN >= 22 && windN < 35) {
    warnReasons.push(`Kuvvetli rüzgar (${Math.round(windN)} km/s)`);
  }
  if (effTemp != null && effTemp > 0 && effTemp < 6) {
    warnReasons.push(`Soğuk hava (${Math.round(effTemp)}°)`);
  }
  if (effTemp != null && effTemp >= 30 && effTemp < 34) {
    warnReasons.push(`Yüksek sıcaklık (${Math.round(effTemp)}°)`);
  }
  if (uvN != null && uvN >= 8) {
    warnReasons.push(`Yüksek UV (${Number(uvN).toFixed(1).replace(/\.0$/, "")})`);
  }

  if (hardReasons.length > 0 || warnReasons.length >= 2) {
    return {
      status: "no",
      cls: "is-no",
      label: "Dış yürüyüş önerilmez",
      reason: [...hardReasons, ...warnReasons].join(" · "),
    };
  }
  if (warnReasons.length === 1) {
    return {
      status: "caution",
      cls: "is-caution",
      label: "Koşullu önerilir",
      reason: warnReasons[0],
    };
  }
  return {
    status: "yes",
    cls: "is-yes",
    label: "Dış yürüyüş önerilir",
    reason: "Hava ve AQI açık hava yürüyüşü için uygun",
  };
}

function renderDashboard() {
  const latest = state.biometrics[0];
  const s = state.settings || {};

  // Odak modu / v151 ilk giriş anketine göre Ana Ekran kart sırasını ayarla
  const focusProfBase = window.GarminProfile?.getHomeProfile?.(s) || window.GarminProfile?.getFocusProfile?.(s.focus_mode);
  // v195 — Beta: kullanıcının ana sayfa düzeni (sıra) — home-layout.js
  const focusProf = window.VitalArcHomeLayout?.apply?.(focusProfBase, s) || focusProfBase;
  window.VitalArcOnboarding?.renderGoalCard?.(focusProf, s, state);
  window.VitalArcOnboarding?.renderProfileCard?.(s, state);
  // v210 — Bugünün bulgusu (daily-finding.js); varsayılan sıra hazırlık kartının hemen altı.
  try {
    window.VitalArcFinding?.render?.(state);
    window.VitalArcWidgets?.render?.(state);
  } catch (e) {
    console.warn("daily finding render failed", e);
  }
  if (focusProf?.orders) {
    const orderTargets = [
      ["home-profile-card", document.documentElement.hasAttribute("data-ufuk") ? Math.max(focusProf.orders.biometrics ?? 30, focusProf.orders.steps ?? 11) + 1 : 14],
      ["home-finding-card", focusProf.orders.finding ?? (focusProf.orders.readiness ?? 10) + 2],
      ["home-goal-card", 15],
      ["home-readiness-hero", focusProf.orders.readiness],
      // v230 — "Bugün için 3 adım" sırasız kalınca (order 0) hazırlık kartının üstüne çıkıyordu.
      ["home-today-steps", focusProf.orders.steps ?? (focusProf.orders.readiness ?? 10) + 1],
      ["cycle-dashboard-card", focusProf.orders.cycle],
      ["immunity-radar-card", focusProf.orders.immunity],
      ["home-bars-card", focusProf.orders.biometrics],
      ["home-widgets-card", focusProf.orders.widgets ?? (focusProf.orders.biometrics ?? 30) + 5],
      ["evening-weather-card", focusProf.orders.weather],
      ["lab-carousel-section", focusProf.orders.lab],
    ];
    orderTargets.forEach(([id, ord]) => {
      const el = document.getElementById(id);
      if (el && ord != null) el.style.order = String(ord);
    });
  }
  window.VitalArcHomeLayout?.init?.({ getSettings: () => state.settings });
  window.VitalArcHomeLayout?.applyDom?.(s);

  // Cihaz yeteneklerine göre karusel slaytlarını & kısayol çiplerini filtrele
  const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, state.biometrics) || {};
  const slideCapMap = {
    1: caps.hrv !== false,
    3: caps.body_battery !== false,
    4: caps.stress !== false,
    8: caps.respiration !== false || caps.spo2 !== false,
  };
  let visibleTabCount = 0;
  document.querySelectorAll("#lab-carousel-nav .lab-carousel-tab").forEach((btn) => {
    const idx = Number(btn.getAttribute("data-slide"));
    const allowed = Object.prototype.hasOwnProperty.call(slideCapMap, idx) ? slideCapMap[idx] : true;
    btn.classList.toggle("hidden", !allowed);
    if (allowed) visibleTabCount++;
  });
  document.querySelectorAll("#lab-carousel-track .lab-carousel-slide, #lab-carousel-dots .lab-carousel-dot").forEach((el) => {
    const idx = Number(el.getAttribute("data-slide"));
    const allowed = Object.prototype.hasOwnProperty.call(slideCapMap, idx) ? slideCapMap[idx] : true;
    el.classList.toggle("hidden", !allowed);
  });
  const respTab = document.querySelector('#lab-carousel-nav .lab-carousel-tab[data-slide="8"]');
  if (respTab) respTab.textContent = caps.respiration === false ? "Pulse Ox" : "Solunum & SpO₂";
  const countBadge = document.getElementById("lab-carousel-count-badge");
  if (countBadge && visibleTabCount > 0) countBadge.textContent = String(visibleTabCount);
  syncTrendModeChips(caps);
  const visibleIds = getVisibleLabSlides().map((el) => Number(el.getAttribute("data-slide")));
  if (visibleIds.length && !visibleIds.includes(Number(state._labSlideIndex))) {
    updateLabCarouselUi(visibleIds[0]);
  } else {
    updateLabCarouselUi(Number(state._labSlideIndex) || visibleIds[0] || 0);
  }
  window.VitalArcCardio?.renderSlides?.();
  const chipMetricMap = {
    hrv: caps.hrv !== false,
    bb: caps.body_battery !== false,
    stress: caps.stress !== false,
    vo2: caps.vo2_max !== false,
    endurance: caps.endurance_score !== false,
    fitness_age: caps.fitness_age !== false,
  };
  document.querySelectorAll("#lab-quick-jump .lab-quick-chip").forEach((btn) => {
    const oc = btn.getAttribute("data-on-click") || "";
    const m = oc.match(/focusHomeMetric\('([^']+)'\)/);
    if (m && Object.prototype.hasOwnProperty.call(chipMetricMap, m[1])) {
      btn.classList.toggle("hidden", !chipMetricMap[m[1]]);
    }
  });

  window.GarminCycle?.renderDashboardCard?.();
  renderReadinessHero(latest);
  if (VitalArcFresh.active()) VitalArcFresh.week(state.biometrics);
  renderImmunityRadar(s);
  renderHomeLiveCockpit(latest);
  if (!latest) {
    clearRedAlertUi();
    document.getElementById("readiness-score").textContent = "--";
    document.getElementById("readiness-status-label").textContent = "VERİ BEKLENİYOR";
    document.getElementById("bb-ring-label").textContent = "Enerji --";
    const legReadVal = document.getElementById("ring-legend-val-readiness");
    if (legReadVal) legReadVal.textContent = "--/100";
    const legBbVal = document.getElementById("ring-legend-val-bb");
    if (legBbVal) legBbVal.textContent = "--/100";
    document.getElementById("readiness-badge").textContent = "--";
    document.getElementById("readiness-breakdown").innerHTML = isHcAccount()
      ? `<p class="card-sub">İlk verini görmek için Ayarlar → Android Health Connect'ten saatini bağla veya "+ Günlük Veri Ekle" butonunu kullan.</p>`
      : `<p class="card-sub">İlk verinizi görmek için Ayarlar'dan Garmin API bağlayın veya "+ Günlük Veri Ekle" butonunu kullanın.</p>`;
    document.getElementById("sleep-total-label").textContent = "--";
    document.getElementById("sleep-hypnogram").innerHTML = "";
    document.getElementById("sleep-legend").innerHTML = "";
    document.getElementById("sleep-debt-box").innerHTML = "";
    document.getElementById("ai-daily-blocks").innerHTML = `<p class="card-sub">Henüz günlük rapor oluşmadı.</p>`;
    clearLabCarouselEmpty();
    renderMeasureDetail();
    return;
  }

  // Red / Warn Alert Banner + Header "İkazlar" Drawer
  const banner = document.getElementById("red-alert-banner");
  const iconEl = document.getElementById("red-alert-icon");
  const titleEl = document.getElementById("red-alert-title");
  const textEl = document.getElementById("red-alert-text");
  const badgeEl = document.getElementById("red-alert-badge");
  const alertsBtn = document.getElementById("btn-alerts-toggle");
  const alertsBtnIcon = document.getElementById("alerts-btn-icon");
  const alertsCountBadge = document.getElementById("alerts-count-badge");
  const alertsDrawerTitle = document.getElementById("alerts-drawer-title");
  const alertsDrawerList = document.getElementById("alerts-drawer-list");
  const alertsDrawerAckBtn = document.getElementById("btn-alerts-drawer-ack");
  const flags = Array.isArray(latest.red_flags) ? latest.red_flags : [];
  const cardioAlerts = window.VitalArcCardio?.getActiveAlerts?.() || [];

  if (flags.length > 0 || cardioAlerts.length > 0) {
    const isCritical = flags.some((f) => f.severity === "CRITICAL") || cardioAlerts.some((a) => a.level === "critical");
    const sig = `${getRedFlagsSignature(latest.log_date, flags)}|${cardioAlerts.map((a) => VitalArcFresh.active() ? JSON.stringify(a) : a.title).join(",")}`;
    state._activeAlertSig = sig;
    let isAcked = false;
    // v372 — Telefon bildiriminde "Anladım" dendiyse (bu günlüğe ait sağlık uyarısı) panel onaylı açılır.
    const phoneAcked = !cardioAlerts.length && (state.notifications || []).some((n) =>
      n.type === "HEALTH_ALERT" && n.payload?.kind === "red_flags" && n.payload?.acknowledged && String(n.report_date || "") >= String(latest.log_date || ""));
    try {
      if (phoneAcked && VitalArcFresh.active()) VitalArcHealthDetail.markAll(sig);
      isAcked = VitalArcFresh.active() ? VitalArcHealthDetail.acknowledged(sig) : localStorage.getItem(ALERT_ACK_STORAGE_KEY) === sig;
    } catch (_) {}
    if (phoneAcked && !VitalArcFresh.active()) isAcked = true;

    const itemsHtml = [
      ...flags.map((f) => {
        const full = describeRedFlag(f);
        const idx = full.indexOf(":");
        const head = idx > 0 ? full.slice(0, idx + 1) : "";
        const body = idx > 0 ? full.slice(idx + 1) : full;
        return { head, body, itemCrit: f?.severity === "CRITICAL", flag: f };
      }),
      ...cardioAlerts.map((a) => ({
        head: `${a.title}: `,
        body: a.msg,
        itemCrit: a.level === "critical",
        cardio: true,
      })),
    ];

    // 2+ gün önceki veriden gelen ikaz artık "aktif" sayılmaz: büyük banner gizlenir, İkazlar menüsünde tarihiyle kalır.
    const dayInfo = flags.length > 0 ? alertDayInfo(latest.log_date) : { diff: 0, text: "Son 24 saat · Kardiyovasküler izlem" };
    const isStaleAlert = flags.length > 0 && cardioAlerts.length === 0 && dayInfo.diff >= 2;
    const totalAlertsCount = flags.length + cardioAlerts.length;
    if (banner) {
      banner.classList.toggle("hidden", isAcked || isStaleAlert);
      banner.classList.toggle("alert-warn", !isCritical);
    }
    const compactAlert = document.getElementById("fresh-alert");
    compactAlert.hidden = !VitalArcFresh.active() || isAcked || isStaleAlert;
    compactAlert.classList.toggle("alert-warn", !isCritical);
    compactAlert.querySelector("strong").textContent = isCritical ? "Kritik ikaz" : "Eşik uyarısı";
    const bannerDateEl = document.getElementById("red-alert-date");
    if (bannerDateEl) {
      bannerDateEl.textContent = dayInfo.text;
      bannerDateEl.classList.toggle("is-stale", dayInfo.diff >= 1);
    }
    const drawerDateEl = document.getElementById("alerts-drawer-date");
    if (drawerDateEl) {
      drawerDateEl.textContent = dayInfo.text;
      drawerDateEl.classList.toggle("is-stale", dayInfo.diff >= 1);
    }
    if (iconEl) iconEl.classList.toggle("is-critical", isCritical);
    if (titleEl) {
      titleEl.textContent = isCritical
        ? `Kritik Toparlanma Alarmı · ${totalAlertsCount} Eşik Aşıldı`
        : `Fizyolojik Dikkat Uyarısı · ${totalAlertsCount} Metrik Eşik Dışında`;
    }
    if (badgeEl) {
      badgeEl.className = `badge ${isCritical ? "badge-crit" : "badge-warn"}`;
      badgeEl.textContent = isCritical
        ? "Aktif Dinlenme Günü"
        : totalAlertsCount === 1
          ? "Kontrollü Tempo"
          : "Hafif Antrenman";
    }
    if (textEl) {
      textEl.innerHTML = itemsHtml
        .map(({ head, body }) => `<div class="alert-flag-item">${head ? `<strong>${escapeHtml(head)}</strong>` : ""}${escapeHtml(body)}</div>`)
        .join("");
    }

    if (alertsBtn) {
      alertsBtn.classList.remove("hidden");
      alertsBtn.classList.toggle("alerts-critical", isCritical);
      alertsBtn.classList.toggle("alerts-acked", isAcked);
    }
    if (alertsBtnIcon) alertsBtnIcon.classList.toggle("is-critical", isCritical);
    if (alertsCountBadge) {
      alertsCountBadge.className = `badge ${isCritical ? "badge-crit" : "badge-warn"}`;
      alertsCountBadge.textContent = String(groupAlertItems(itemsHtml).length);
    }
    if (alertsDrawerTitle) {
      alertsDrawerTitle.textContent = isCritical ? "Kritik İkazlar" : "İkazlar";
    }
    if (alertsDrawerAckBtn) {
      alertsDrawerAckBtn.classList.toggle("hidden", isAcked);
    }
    const review = document.getElementById("btn-red-alert-ack");
    review.textContent = VitalArcFresh.active() ? "İkazları incele" : "Anladım";
    review.title = VitalArcFresh.active() ? "İkazları incele" : "Uyarıyı kapat ve üstteki İkazlar menüsüne al";
    if (alertsDrawerList && VitalArcFresh.active()) {
      alertsDrawerAckBtn?.classList.add("hidden");
      VitalArcHealthDetail.alerts(alertsDrawerList,itemsHtml,sig);
    } else if (alertsDrawerList) {
      alertsDrawerList.innerHTML =
        itemsHtml
          .map(
            ({ head, body, itemCrit }) =>
              `<div class="alerts-drawer-item${itemCrit || isCritical ? " critical" : ""}">${head ? `<strong>${escapeHtml(head)}</strong>` : ""}${escapeHtml(body)}</div>`
          )
          .join("") +
        (isAcked
          ? `<div class="card-sub" style="padding:2px 4px;">✓ Bu uyarıları inceledin; gün içinde buradan tekrar bakabilirsin.</div>`
          : "");
    }
  } else {
    clearRedAlertUi();
  }

  // Dual Ring Readiness & Body Battery
  const score = latest.readiness_score ?? 0;
  const bbMax = latest.body_battery_max ?? 0;
  const ringR = document.getElementById("ring-readiness");
  const ringBB = document.getElementById("ring-bb");
  const c1 = 2 * Math.PI * 72;
  const c2 = 2 * Math.PI * 54;
  ringR.style.strokeDashoffset = String(c1 * (1 - score / 100));
  ringBB.style.strokeDashoffset = String(c2 * (1 - bbMax / 100));

  const ringColor = score >= 80 ? "#5ba87d" : score >= 60 ? "#d4943a" : score >= 45 ? "#d4783a" : "#cc584c";
  const bbColor = "#5b9bd5";
  ringR.style.stroke = ringColor;
  ringBB.style.stroke = bbColor;

  const legReadCard = document.getElementById("ring-legend-card-readiness");
  if (legReadCard) legReadCard.style.borderLeftColor = ringColor;
  const arrowReadGroup = document.getElementById("ring-arrow-readiness");
  if (arrowReadGroup) {
    arrowReadGroup.setAttribute("stroke", ringColor);
    const arrowDot = arrowReadGroup.querySelector("circle");
    if (arrowDot) arrowDot.setAttribute("fill", ringColor);
  }
  const legBbCard = document.getElementById("ring-legend-card-bb");
  if (legBbCard) legBbCard.style.borderLeftColor = bbColor;
  const arrowBbGroup = document.getElementById("ring-arrow-bb");
  if (arrowBbGroup) {
    arrowBbGroup.setAttribute("stroke", bbColor);
    const arrowBbDot = arrowBbGroup.querySelector("circle");
    if (arrowBbDot) arrowBbDot.setAttribute("fill", bbColor);
  }
  const legReadDot = document.getElementById("ring-legend-dot-readiness");
  if (legReadDot) legReadDot.style.background = ringColor;
  const legReadVal = document.getElementById("ring-legend-val-readiness");
  if (legReadVal) {
    legReadVal.textContent = `${score}/100`;
    legReadVal.style.color = ringColor;
  }
  const legBbDot = document.getElementById("ring-legend-dot-bb");
  if (legBbDot) legBbDot.style.background = bbColor;
  const legBbVal = document.getElementById("ring-legend-val-bb");
  if (legBbVal) {
    legBbVal.textContent = `${bbMax}/100`;
    legBbVal.style.color = bbColor;
  }

  const readinessTrMap = { OPTIMAL: "Optimal", MODERATE: "Orta", LOW: "Düşük", CRITICAL: "Kritik" };
  const rawStatus = latest.readiness_status || (score >= 80 ? "OPTIMAL" : score >= 60 ? "MODERATE" : score >= 45 ? "LOW" : "CRITICAL");
  document.getElementById("readiness-score").textContent = score;
  const stLbl = document.getElementById("readiness-status-label");
  stLbl.textContent = readinessTrMap[rawStatus] || rawStatus;
  stLbl.style.color = ringColor;
  const bbRingLbl = document.getElementById("bb-ring-label");
  if (bbRingLbl) {
    bbRingLbl.textContent = `${window.VitalArcFresh?.active?.() ? "VE" : "BB"} ${bbMax}`;
    bbRingLbl.style.color = bbColor;
  }

  const badge = document.getElementById("readiness-badge");
  badge.textContent = readinessLabel(score);
  badge.className = `badge ${score >= 80 ? "badge-ok" : score >= 60 ? "badge-info" : "badge-warn"}`;

  const components = computeClientReadinessComponents(latest);
  document.getElementById("readiness-breakdown").innerHTML = components
    .map(
      (c) => `
      <div>
        <div class="bar-row-head"><span>${escapeHtml(c.label)}</span><strong class="mono" style="color:${c.color}">${escapeHtml(c.raw)}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${c.score}%; background:${c.color}"></div></div>
      </div>`
    )
    .join("");

  // Sleep Architecture Strip
  const deep = latest.deep_sleep_seconds || 5800;
  const light = latest.light_sleep_seconds || 14200;
  const rem = latest.rem_sleep_seconds || 6200;
  const awake = latest.awake_seconds || 420;
  const totalS = deep + light + rem + awake;
  document.getElementById("sleep-total-label").textContent = fmtDuration(latest.sleep_seconds || totalS);
  document.getElementById("sleep-hypnogram").innerHTML = `
    <div style="width:${(deep / totalS) * 100}%; background:#6366f1;" title="Derin"></div>
    <div style="width:${(light / totalS) * 100}%; background:#38bdf8;" title="Hafif"></div>
    <div style="width:${(rem / totalS) * 100}%; background:#34c78a;" title="REM"></div>
    <div style="width:${(awake / totalS) * 100}%; background:#f59e0b;" title="Uyanık"></div>
  `;
  document.getElementById("sleep-legend").innerHTML = `
    <span>🟣 Derin ${fmtDuration(deep)}</span>
    <span>🔵 Hafif ${fmtDuration(light)}</span>
    <span>🟢 REM ${fmtDuration(rem)}</span>
    <span>🟠 Uyanık ${Math.round(awake / 60)} dk</span>
  `;
  renderSleepDebtAndBedtime();

  // All-Day Live AQI Calibrated Ruler & Forward-Looking 6-Hour Rail (Now + 5h)
  const w = latest.evening_weather || {};
  const nowHour = getIstanbulHour();
  const dialByAqi = (val) => (val > 75 ? "KIRMIZI" : val > 50 ? "TURUNCU" : val > 25 ? "SARI" : "YEŞİL");
  const aqiLevelMeta = (aqiVal, rawLvl) => {
    const n = Number(aqiVal);
    if ((Number.isFinite(n) && n > 75) || rawLvl === "KIRMIZI") return { label: "Yüksek", color: "#cc584c", cls: "badge-crit" };
    if ((Number.isFinite(n) && n > 50) || rawLvl === "TURUNCU") return { label: "Hassas", color: "#d4783a", cls: "badge-orange" };
    if ((Number.isFinite(n) && n > 25) || rawLvl === "SARI") return { label: "Orta", color: "#d4943a", cls: "badge-warn" };
    return { label: "İyi", color: "#5ba87d", cls: "badge-ok" };
  };

  const rawSlots = Array.isArray(w.hourly_slots) ? w.hourly_slots : [];
  const slotByAbsHour = new Map();
  for (const sl of rawSlots) {
    const hr = parseInt(String(sl?.hour || "").slice(0, 2), 10);
    if (!Number.isFinite(hr)) continue;
    const dayOffset = Number(sl?.day_offset || 0);
    const absHr = dayOffset * 24 + hr;
    if (!slotByAbsHour.has(absHr)) slotByAbsHour.set(absHr, sl);
  }

  const fbTemp = w.temp_c ?? 13;
  const fbFeels = w.feels_like_c ?? fbTemp;
  const fbHumidity = w.humidity ?? null;
  const fbUv = w.uv_index ?? null;
  const fbWind = w.wind_kmh ?? 12;
  const fbPrecip = w.precip_prob ?? 10;
  const rawFbAqi = Number(w.aqi_max);
  const fbAqi = Number.isFinite(rawFbAqi) ? rawFbAqi : 25;
  const fbPm25 = w.pm25_max ?? null;

  const slots = [];
  let lastKnown = slotByAbsHour.get(nowHour) || null;
  for (let step = 0; step < 6; step++) {
    const absHr = nowHour + step;
    const h = absHr % 24;
    const dayOffset = absHr >= 24 ? 1 : 0;
    const found = slotByAbsHour.get(absHr);
    if (found) {
      lastKnown = found;
      const foundAqiNum = Number(found.aqi);
      slots.push({
        ...found,
        aqi: Number.isFinite(foundAqiNum) ? foundAqiNum : fbAqi,
        day_offset: dayOffset,
      });
    } else {
      const ref = lastKnown || {};
      const rawRefAqi = Number(ref.aqi);
      const refAqi = Number.isFinite(rawRefAqi) ? rawRefAqi : fbAqi;
      slots.push({
        hour: `${String(h).padStart(2, "0")}:00`,
        day_offset: dayOffset,
        temp_c: ref.temp_c ?? fbTemp,
        feels_like_c: ref.feels_like_c ?? fbFeels,
        humidity: ref.humidity ?? fbHumidity,
        uv_index: ref.uv_index ?? fbUv,
        wind_kmh: ref.wind_kmh ?? fbWind,
        precip_prob: ref.precip_prob ?? fbPrecip,
        aqi: refAqi,
        pm25: ref.pm25 ?? fbPm25,
        dial_level: ref.dial_level || dialByAqi(refAqi),
      });
    }
  }

  const currentSlot = slots[0];
  const rawCurAqi = Number(currentSlot?.aqi ?? w.aqi_max);
  const curAqi = Number.isFinite(rawCurAqi) ? rawCurAqi : 25;
  const curPm25 = currentSlot?.pm25 ?? w.pm25_max ?? "--";
  const curTemp = currentSlot?.temp_c ?? w.temp_c ?? "--";
  const curFeels = currentSlot?.feels_like_c ?? w.feels_like_c ?? curTemp;
  const curHumidity = currentSlot?.humidity ?? w.humidity ?? null;
  const curUv = currentSlot?.uv_index ?? w.uv_index ?? null;
  const curWind = currentSlot?.wind_kmh ?? w.wind_kmh ?? "--";
  const curPrecip = currentSlot?.precip_prob ?? w.precip_prob ?? 0;
  const curDialLbl = currentSlot?.dial_level || w.dial_level || dialByAqi(curAqi);
  const curAqiMeta = aqiLevelMeta(curAqi, curDialLbl);

  const humText = curHumidity != null && Number.isFinite(Number(curHumidity)) ? `%${Math.round(Number(curHumidity))}` : "--";
  const uvText = curUv != null && Number.isFinite(Number(curUv)) ? Number(curUv).toFixed(1).replace(/\.0$/, "") : "--";

  const sumAqiEl = document.getElementById("weather-sum-aqi");
  if (sumAqiEl) {
    sumAqiEl.textContent = `${Number.isFinite(curAqi) ? curAqi : "--"} AQI · ${curAqiMeta.label}`;
    sumAqiEl.className = `badge mono weather-aqi-bar-val ${curAqiMeta.cls}`;
  }
  const sumAqiMarkerEl = document.getElementById("weather-sum-aqi-marker");
  if (sumAqiMarkerEl) {
    const markerPct = Number.isFinite(curAqi) ? Math.min(97, Math.max(3, curAqi)) : 25;
    sumAqiMarkerEl.style.left = `${markerPct}%`;
  }

  const sourceEl = document.getElementById("weather-source-label");
  if (sourceEl) {
    sourceEl.textContent = `${w.city || s.active_city || s.default_city || "--"} · ${w.source || "MET Norway · Open-Meteo AQI"}`;
  }

  const heroTempEl = document.getElementById("weather-hero-temp");
  if (heroTempEl) heroTempEl.textContent = curTemp !== "--" ? `${curTemp}°` : "--°";
  const heroFeelsEl = document.getElementById("weather-hero-feels");
  if (heroFeelsEl) heroFeelsEl.textContent = `Hissedilen ${curFeels !== "--" ? `${curFeels}°` : "--°"}`;

  const dialValEl = document.getElementById("aqi-dial-val");
  if (dialValEl) dialValEl.textContent = Number.isFinite(curAqi) ? String(curAqi) : "--";

  const dialBadge = document.getElementById("aqi-dial-badge");
  if (dialBadge) {
    dialBadge.className = "weather-aqi-status-inline";
    dialBadge.innerHTML = `<span class="readiness-dot" style="background:${curAqiMeta.color}"></span><span>${curAqiMeta.label}</span>`;
  }

  const heroPmEl = document.getElementById("weather-hero-pm");
  if (heroPmEl) heroPmEl.textContent = `PM2.5 ${curPm25}`;

  const aqiRulerEl = document.getElementById("weather-aqi-ruler");
  if (aqiRulerEl) {
    const totalAqiTicks = 25;
    const clampedAqi = Math.min(100, Math.max(0, Number.isFinite(curAqi) ? curAqi : 0));
    const activeCount = Math.max(1, Math.min(totalAqiTicks, Math.round((clampedAqi / 100) * totalAqiTicks)));
    const tickHtml = [];
    for (let i = 0; i < totalAqiTicks; i++) {
      const isMajor = i % 6 === 0;
      const isFilled = i < activeCount;
      const isPointer = i === activeCount - 1;
      const zoneNum = i < 6 ? 1 : i < 12 ? 2 : i < 18 ? 3 : 4;
      const zoneColor = zoneNum === 1 ? "#5ba87d" : zoneNum === 2 ? "#d4943a" : zoneNum === 3 ? "#d4783a" : "#cc584c";
      const cls = `wtick${isMajor ? " is-major" : ""}${isFilled ? " is-filled" : ""}${isPointer ? " is-pointer" : ""}`;
      const st = isFilled ? ` style="background:${zoneColor};"` : "";
      tickHtml.push(`<span class="${cls}" data-zone="${zoneNum}"${st}></span>`);
    }
    aqiRulerEl.innerHTML = tickHtml.join("");
  }

  const statsEl = document.getElementById("evening-weather-stats");
  if (statsEl) {
    const sunPair = `${w.sunrise ?? "--"}–${w.sunset ?? "--"}`;
    const humUv = `${humText} · UV ${uvText}`;
    statsEl.innerHTML = `
      <div class="weather-metric-cell" data-wm="wind">
        <span class="weather-metric-lbl">Rüzgar</span>
        <strong class="weather-metric-val">${escapeHtml(curWind)}</strong>
        <span class="weather-metric-sub mono">km/s</span>
        <div class="fresh-only wm-mini">
          <span class="wm-k"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9.59 4.59A2 2 0 1 1 11 8H2m10.59 11.41A2 2 0 1 0 14 16H2m15.73-8.27A2.5 2.5 0 1 1 19.5 12H2"/></svg>Rüzgar</span>
          <strong class="wm-v mono">${escapeHtml(curWind)} km/s</strong>
        </div>
      </div>
      <div class="weather-metric-cell" data-wm="precip">
        <span class="weather-metric-lbl">Yağış olasılığı</span>
        <strong class="weather-metric-val">%${curPrecip}</strong>
        <span class="weather-metric-sub mono">Anlık saat</span>
        <div class="fresh-only wm-mini">
          <span class="wm-k"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>Yağış</span>
          <strong class="wm-v mono">%${escapeHtml(curPrecip)}</strong>
        </div>
      </div>
      <div class="weather-metric-cell" data-wm="sun">
        <span class="weather-metric-lbl">Gün doğumu / batımı</span>
        <strong class="weather-metric-val">${w.sunrise ?? "--"}</strong>
        <span class="weather-metric-sub mono">Batım ${w.sunset ?? "--"}</span>
        <div class="fresh-only wm-mini">
          <span class="wm-k"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2"/></svg>Gün ışığı</span>
          <strong class="wm-v mono">${escapeHtml(sunPair)}</strong>
        </div>
      </div>
      <div class="weather-metric-cell" data-wm="hum">
        <span class="weather-metric-lbl">Nem ve UV</span>
        <strong class="weather-metric-val">${humText}</strong>
        <span class="weather-metric-sub mono">UV ${uvText}</span>
        <div class="fresh-only wm-mini">
          <span class="wm-k"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v3m0 12v3M5.6 5.6l2.1 2.1m8.6 8.6l2.1 2.1M3 12h3m12 0h3M5.6 18.4l2.1-2.1m8.6-8.6l2.1-2.1"/></svg>Nem · UV</span>
          <strong class="wm-v mono">${escapeHtml(humUv)}</strong>
        </div>
      </div>
    `;
  }

  const scoreSlot = (sl) =>
    (sl.aqi ?? 30) * 1.2 +
    (sl.precip_prob ?? 10) * 0.65 +
    (sl.wind_kmh ?? 12) * 0.9 +
    Math.abs((sl.temp_c ?? 15) - 16) * 1.5;
  // v279/v280 — en uygun yürüyüş penceresi yalnız bugünün 06:00–21:00 arası saatlerinden seçilir (gece / ertesi gün önerilmez);
  // hava kartı şeridi, "En iyi" etiketi, üst özet ve "Bugün için 3 adım" aynı saati kullanır.
  let bestSlot = null;
  let bestPenalty = Infinity;
  for (const sl of slots) {
    const hh = parseInt(String(sl.hour), 10);
    if (sl.day_offset || !(hh >= 6 && hh <= 21)) continue;
    const p = scoreSlot(sl);
    if (p < bestPenalty) { bestPenalty = p; bestSlot = sl; }
  }
  const sumInlineEl = document.getElementById("weather-sum-inline");
  if (sumInlineEl) {
    const roundedCurTemp = Number.isFinite(Number(curTemp)) ? Math.round(Number(curTemp)) : curTemp;
    sumInlineEl.innerHTML = `${escapeHtml(roundedCurTemp)}°C<span class="ufuk-sum-extra"> · ${escapeHtml(bestSlot ? `En iyi ${bestSlot.hour}` : curAqiMeta.label)}</span>`;
  }
  const ufukBestPill = document.getElementById("ufuk-weather-best-pill");
  if (ufukBestPill) {
    if (bestSlot) {
      ufukBestPill.textContent = `En iyi ${bestSlot.hour}`;
      ufukBestPill.hidden = false;
    } else {
      ufukBestPill.textContent = "";
      ufukBestPill.hidden = true;
    }
  }
  const ufukClosedNote = document.getElementById("ufuk-weather-closed-note");
  if (ufukClosedNote) {
    ufukClosedNote.textContent = w.clothing_advice || "Hafif katmanlı yürüyüş kıyafeti";
  }
  const bestBanner = document.getElementById("best-walk-slot-banner");
  // v226 — Bugün için 3 adım; v279: gün etiketiyle saklanır (geçen saat gösterilmez).
  state._bestWalk = bestSlot ? { hour: bestSlot.hour, temp: bestSlot.temp_c, aqi: bestSlot.aqi, day: getIstanbulTodayIso() } : null;
  if (bestBanner && !bestSlot) {
    bestBanner.innerHTML = `<span class="weather-best-lbl">Bugün yürüyüş için uygun saat kalmadı</span>`;
  } else if (bestBanner) {
    const bestMeta = aqiLevelMeta(bestSlot.aqi, bestSlot.dial_level || curDialLbl);
    bestBanner.innerHTML = `<span class="weather-best-dot" style="background:${bestMeta.color}"></span><span class="weather-best-lbl">En uygun pencere</span><strong class="weather-best-time mono">${escapeHtml(bestSlot.hour)}</strong><span class="weather-best-meta mono">${escapeHtml(bestSlot.temp_c)}° · AQI ${escapeHtml(bestSlot.aqi)} · %${escapeHtml(bestSlot.precip_prob)} yağış</span>`;
  }
  const stripEl = document.getElementById("hourly-walk-strip");
  if (stripEl) {
    // v281 — saatlik liste yalnız bugünün saatleri (gece yarısından sonrası gösterilmez)
    stripEl.innerHTML = slots
      .filter((slot) => !slot.day_offset)
      .map((slot, idx) => {
        const isCurrent = idx === 0;
        const isBest = slot === bestSlot;
        const slotMeta = aqiLevelMeta(slot.aqi, slot.dial_level);
        let flagText = "&nbsp;";
        let flagCls = "";
        if (isCurrent && isBest) {
          flagText = "Şimdi · En iyi";
          flagCls = "is-best";
        } else if (isBest) {
          flagText = "En iyi";
          flagCls = "is-best";
        } else if (isCurrent) {
          flagText = "Şimdi";
          flagCls = "is-now";
        }
        const windShort = slot.wind_kmh != null && Number.isFinite(Number(slot.wind_kmh)) ? Math.round(Number(slot.wind_kmh)) : "--";
        return `
        <div class="hour-col ${isCurrent ? "is-current" : ""} ${isBest ? "best" : ""}">
          <span class="hour-col-flag ${flagCls}">${flagText}</span>
          <span class="hour-col-time mono">${escapeHtml(slot.hour)}</span>
          <strong class="hour-col-temp">${escapeHtml(slot.temp_c)}°</strong>
          <span class="hour-col-meta mono">%${escapeHtml(slot.precip_prob)} · ${escapeHtml(windShort)} km/s</span>
          <span class="hour-col-aqi mono"><span class="hour-aqi-dot" style="background:${slotMeta.color}"></span>${escapeHtml(slot.aqi)}</span>
        </div>`;
      })
      .join("");
  }

  const adviceEl = document.getElementById("evening-clothing-advice");
  if (adviceEl) {
    const hasWeatherData = rawSlots.length > 0 || w.temp_c != null || w.aqi_max != null;
    const walkEval = hasWeatherData
      ? evaluateOutdoorWalk({
          aqi: curAqi,
          dialLevel: curDialLbl,
          precipProb: curPrecip,
          windKmh: curWind,
          feelsC: curFeels,
          tempC: curTemp,
          uvIndex: curUv,
        })
      : null;
    const flagHtml = walkEval
      ? `<span class="weather-walk-flag ${walkEval.cls}" id="outdoor-walk-flag" title="${escapeHtml(walkEval.reason)}" aria-label="${escapeHtml(`${walkEval.label}: ${walkEval.reason}`)}"><span class="weather-walk-flag-dot" aria-hidden="true"></span><span>${escapeHtml(walkEval.label)}</span></span>`
      : `<span class="weather-walk-flag" id="outdoor-walk-flag" hidden></span>`;
    adviceEl.innerHTML =
      `<div class="weather-clothing-head"><div class="weather-clothing-label">Giyim önerisi</div>${flagHtml}</div><div class="weather-clothing-text" id="weather-clothing-text">${escapeHtml(w.clothing_advice || "Hafif katmanlı yürüyüş kıyafeti")}</div>`;
  }

  // 6 Baseline Corridors (Compact Mobile-First)
  const rhrWarn = s.rhr_warn_threshold ?? 51;
  const hrvWarn = s.hrv_warn_threshold ?? 48;
  const respWarn = Number(s.resp_warn_threshold ?? 18.0);
  const stressWarn = s.sleep_stress_threshold ?? 23;
  const tempWarn = Number(s.skin_temp_deviation_threshold ?? 0.4);
  const spo2Warn = s.spo2_warn_threshold ?? 91;

  const pctClamp = (v) => Math.min(95, Math.max(5, Math.round(v)));
  const corridors = [
    {
      title: "Dinlenik Nabız",
      val: `${latest.rhr ?? "--"} atım/dk`,
      meta: `Normal ${s.base_rhr ?? 46} · Sınır ≥${rhrWarn}`,
      pos: pctClamp((((latest.rhr ?? 46) - 40) / 20) * 100),
      ok: (latest.rhr ?? 46) < rhrWarn,
    },
    {
      title: "Kalp Dengesi (HRV)",
      val: `${latest.hrv_nightly_avg ?? "--"} puan`,
      meta: `Normal ${s.base_hrv_min ?? 59}–${s.base_hrv_max ?? 74} · Sınır ≤${hrvWarn}`,
      pos: pctClamp(((80 - (latest.hrv_nightly_avg ?? 62)) / 45) * 100),
      ok: (latest.hrv_nightly_avg ?? 62) > hrvWarn,
    },
    {
      title: "Solunum Hızı",
      val: `${latest.sleep_respiration_avg ?? "--"} nefes/dk`,
      meta: `Normal <${respWarn} nefes/dk`,
      pos: pctClamp((((latest.sleep_respiration_avg ?? 15.5) - 12) / 8) * 100),
      ok: Number(latest.sleep_respiration_avg ?? 15.5) < respWarn,
    },
    {
      title: "Uyku Stresi",
      val: `${latest.sleep_stress_avg ?? "--"} puan`,
      meta: `Normal <${stressWarn} puan`,
      pos: pctClamp((((latest.sleep_stress_avg ?? 17) - 10) / 20) * 100),
      ok: Number(latest.sleep_stress_avg ?? 17) < stressWarn,
    },
    {
      title: "Deri Sıcaklığı",
      val: `${Number(latest.skin_temp_deviation ?? 0) >= 0 ? "+" : ""}${latest.skin_temp_deviation ?? "0.0"}°C`,
      meta: `Normal <+${tempWarn}°C`,
      pos: pctClamp((((Number(latest.skin_temp_deviation ?? 0) + 0.3) / 1.0)) * 100),
      ok: Number(latest.skin_temp_deviation ?? 0) < tempWarn,
    },
    {
      title: "Oksijen · Kondisyon",
      val: `%${latest.spo2_avg ?? "--"} · ${latest.vo2_max ?? "--"}`,
      meta: `En Düşük %${latest.spo2_min ?? "--"} · Yaş ${latest.fitness_age ?? "--"}`,
      pos: pctClamp(((100 - Number(latest.spo2_avg ?? 96)) / 12) * 100),
      ok: Number(latest.spo2_avg ?? 96) > spo2Warn,
    },
  ];

  document.getElementById("baseline-cards").innerHTML = corridors
    .map(
      (c) => `
      <div class="corridor-card">
        <div class="corridor-top">
          <span class="corridor-title">${escapeHtml(c.title)}</span>
          <span class="badge ${c.ok ? "badge-ok" : "badge-warn"}">${c.ok ? "Normal" : "Uyarı"}</span>
        </div>
        <div class="corridor-val mono">${escapeHtml(c.val)}</div>
        <div class="corridor-track">
          <div class="corridor-marker" style="left:${c.pos}%; border-color:${c.ok ? "#34c78a" : "#f59e0b"}"></div>
        </div>
        <div class="corridor-meta">${escapeHtml(c.meta)}</div>
      </div>`
    )
    .join("");

  // AI Daily Brief
  const brief = latest.ai_daily_brief || {};
  document.getElementById("ai-headline").textContent = brief.headline || "Günün Performans Koçu Reçetesi";
  document.getElementById("ai-source-tag").textContent =
    brief.source && brief.source !== "LOCAL_DETERMINISTIC"
      ? window.VitalArcAiSettings?.formatModelLabel?.(brief.source) ||
        `YZ Koçu (${String(brief.source).replace("models/", "")})`
      : "Yerel Deterministik Performans Koçu";
  const trDays = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  const dIdx = new Date(`${latest.log_date}T12:00:00Z`).getUTCDay();
  document.getElementById("today-weekday-badge").textContent = trDays[dIdx] || "Bugün";

  document.getElementById("ai-daily-blocks").innerHTML = `
    <div class="coach-block"><h4>Fizyolojik Durum</h4><p>${escapeHtml(brief.morning_coach_note || "--")}</p></div>
    <div class="coach-block" style="border-left-color:var(--cyan);"><h4>Antrenman Önerisi</h4><p>${escapeHtml(brief.strength_prescription || "--")}</p></div>
    <div class="coach-block" style="border-left-color:var(--amber);"><h4>Akşam Planı</h4><p>${escapeHtml(brief.evening_walk_plan || "--")}</p></div>
  `;

  renderTrendChart();
  renderDeepTelemetry(latest);
  renderActiveIntelligence3x(latest);
  renderCorrelationMatrix();
  renderAcwrAndEf();
  renderCustomCompareChart();
  requestAnimationFrame(syncLabCarouselHeight);
}

function computeAvg(arr) {
  const vals = arr.filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function computePearsonCorr(pairs) {
  const clean = pairs.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const n = clean.length;
  if (n < 3) return { r: null, n };
  let sx = 0, sy = 0;
  for (const [x, y] of clean) { sx += x; sy += y; }
  const mx = sx / n;
  const my = sy / n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (const [x, y] of clean) {
    const dx = x - mx;
    const dy = y - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const denom = Math.sqrt(dx2 * dy2);
  return { r: denom < 1e-9 ? 0 : num / denom, n };
}

function renderActiveIntelligence3x(latest) {
  const box = document.getElementById("active-intel-3x");
  if (!box || !latest) return;

  const recent7 = state.biometrics.slice(0, 7);
  const hrv7 = computeAvg(recent7.map((d) => d.hrv_nightly_avg));
  const hrvDelta = hrv7 != null && latest.hrv_nightly_avg != null ? (latest.hrv_nightly_avg - hrv7).toFixed(1) : null;
  const flags = Array.isArray(latest.red_flags) ? latest.red_flags : [];

  const morningMsg = flags.length
    ? `⚠️ ${flags[0].message}. Hazırlık puanın ${latest.readiness_score ?? "--"}/100; bugün ağır ağırlık yerine hafif tempolu yürüyüş ve bol su tüketimi daha uygun.`
    : `Gece toparlanman (kalp dengesi) ${latest.hrv_nightly_avg ?? "--"} puan${hrvDelta != null ? ` (son 7 güne göre ${Number(hrvDelta) >= 0 ? "+" : ""}${hrvDelta})` : ""}, dinlenik nabzın ${latest.rhr ?? "--"} atım/dk. ${Number(latest.readiness_score) >= 80 ? "Bugün güçlü bir antrenman için hazırsın." : "Bugün orta ve kontrollü tempoda kalman iyi olur."}`;

  const lastAct = state.activities[0];
  let workoutMsg = "Henüz kaydedilmiş antrenman bulunamadı.";
  let workoutBadge = "Beklemede";
  if (lastAct) {
    const rawSweatMl = Number(lastAct.session_comparison?.water_ml || 250);
    const rawRehydMl = Number(lastAct.session_comparison?.rehyd_ml);
    const waterMl = rawRehydMl > 0
      ? Math.max(200, Math.round(rawRehydMl / 50) * 50)
      : Math.max(200, Math.round((rawSweatMl * 1.5) / 50) * 50);
    const waterCups = Math.max(1, Math.round((waterMl / 250) * 2) / 2);
    const dist = Number(lastAct.distance_meters || 0);
    const durMin = Math.max(1, Number(lastAct.duration_seconds || 0) / 60);
    const ef = dist > 500 && lastAct.avg_hr ? ((dist / durMin) / Number(lastAct.avg_hr)).toFixed(2) : null;
    const efNote = ef
      ? ` Kalp-tempo uyumu: ${ef} (${Number(ef) >= 0.85 ? "iyi" : "normal"}).`
      : lastAct.training_load != null
        ? ` Antrenman yükü: ${lastAct.training_load}.`
        : "";
    workoutBadge = fmtIstanbulDateTime(lastAct.start_time_local);
    workoutMsg = `${lastAct.activity_name} (${fmtDuration(lastAct.duration_seconds)}, ort. ${lastAct.avg_hr ?? "--"} atım/dk). Toparlanma için ~${waterMl} ml (${waterCups} bardak) su içmen yeterli.${efNote}`;
    if (window.VitalArcFresh?.active()) {
      workoutMsg = lastAct.activity_name + " · " + fmtDuration(lastAct.duration_seconds) +
        (rawRehydMl > 0 ? " · Tahmini ek su " + rawRehydMl + " ml" : "");
    }
  }

  const te = latest.raw_payload?.telemetry_extra || {};
  const w = latest.evening_weather || {};
  const bbCur = te.bb_current ?? latest.body_battery_min ?? "--";
  const highStressPct = Math.round((te.stress_breakdown?.high_pct || 0) + (te.stress_breakdown?.med_pct || 0));
  const targetSteps = getUserGoals().steps;
  const remSteps = Math.max(0, targetSteps - Number(latest.steps || 0));
  const dialMapTr = {
    "YEŞİL": "hava temiz",
    "SARI": "hava orta",
    "TURUNCU": "hava biraz kirli",
    "KIRMIZI": "hava sağlıksız",
  };
  const aqiPlainTr = dialMapTr[String(w.dial_level || "").toLocaleUpperCase("tr-TR")] || "hava orta";
  const nightMsg = `Kalan enerjin ${bbCur}/100 · Bugün zamanının %${highStressPct}'i stresli geçti. ${remSteps > 0 ? `${targetSteps.toLocaleString("tr-TR")} adım hedefine ${remSteps.toLocaleString("tr-TR")} adım kaldı (dışarısı ${w.temp_c ?? "--"}°C, ${aqiPlainTr}). ` : `Günlük ${targetSteps.toLocaleString("tr-TR")} adım hedefini tamamladın! `}22:30 öncesi ekranı bırakıp 7,5+ saat uykuya hazırlan.`;

  box.innerHTML = `
    <div class="intel-card" style="border-top:3px solid #34c78a;">
      <div class="intel-card-head">
        <div class="intel-card-title">🌅 Sabah Durumu</div>
        <span class="badge badge-ok mono">Hazırlık ${latest.readiness_score ?? "--"}/100</span>
      </div>
      <p class="card-sub" style="color:var(--text); line-height:1.5;">${escapeHtml(morningMsg)}</p>
      <div class="card-sub mono">En Yüksek Enerji: ${latest.body_battery_max ?? "--"}/100 · Uyku Puanı: ${latest.sleep_score ?? "--"}/100</div>
    </div>
    <div class="intel-card" style="border-top:3px solid #38bdf8;">
      <div class="intel-card-head">
        <div class="intel-card-title">🏃 Son Antrenman Özeti</div>
        <span class="badge badge-info mono">${escapeHtml(workoutBadge)}</span>
      </div>
      <p class="card-sub" style="color:var(--text); line-height:1.5;">${escapeHtml(workoutMsg)}</p>
      <div class="card-sub mono">Dayanıklılık etkisi: ${lastAct?.aerobic_te ?? "-"} · Güç etkisi: ${lastAct?.anaerobic_te ?? "-"} · Harcanan enerji: ${lastAct?.session_comparison?.bb_impact ?? "--"} puan</div>
    </div>
    <div class="intel-card" style="border-top:3px solid #a78bfa;">
      <div class="intel-card-head">
        <div class="intel-card-title">🌙 Akşam &amp; Uyku Hazırlığı</div>
        <span class="badge badge-warn mono">Akşam Planı</span>
      </div>
      <p class="card-sub" style="color:var(--text); line-height:1.5;">${escapeHtml(nightMsg)}</p>
      <div class="card-sub mono">Bugünkü Adım: ${(latest.steps || 0).toLocaleString("tr-TR")} · Gece Uyku Stresi: ${latest.sleep_stress_avg ?? "--"}</div>
    </div>
  `;
}

function renderCorrelationMatrix() {
  const grid = document.getElementById("correlation-matrix-grid");
  const badge = document.getElementById("corr-sample-badge");
  if (grid && window.VitalArcFresh?.active()) {
    if (badge) badge.textContent = "Son 14 gün";
    grid.innerHTML = VitalArcSport.finding();
    return;
  }
  if (!grid || !state.biometrics.length) return;

  const rows = [...state.biometrics].reverse(); // oldest -> newest
  if (badge) badge.textContent = `${rows.length} günlük veri`;
  const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(state.settings || {}, state.biometrics) || {};

  const legacyPairs = [
    {
      title: "Gece Stresi → Gece Toparlanması",
      res: computePearsonCorr(
        rows.map((d) => [
          d.sleep_stress_avg != null ? Number(d.sleep_stress_avg) : NaN,
          d.hrv_nightly_avg != null ? Number(d.hrv_nightly_avg) : NaN,
        ])
      ),
      goodSign: -1,
      getInsight: (r) => {
        if (r <= -0.35) return "Gece stresin düştükçe vücudun gece daha iyi toparlanıyor. Akşam sakinliği doğrudan fayda sağlıyor.";
        if (r >= 0.35) return "Stresli gecelerde toparlanma puanın beklenmedik şekilde yüksek kalmış veya veri karışık görünüyor.";
        return "Gece stresi ile uyku toparlanması arasında şu an belirgin bir bağ görünmüyor.";
      },
    },
    {
      title: "Gece Enerji Şarjı → Sabah Zindeliği",
      res: computePearsonCorr(
        rows.map((d) => {
          const bbVal = d.body_battery_charged ?? d.body_battery_max;
          return [bbVal != null ? Number(bbVal) : NaN, d.readiness_score != null ? Number(d.readiness_score) : NaN];
        })
      ),
      goodSign: 1,
      getInsight: (r) => {
        if (r >= 0.35) return "Gece enerjin ne kadar iyi dolarsa sabah zindeliğin de o kadar yüksek oluyor.";
        if (r <= -0.35) return "Gece enerji şarjın artmasına rağmen sabah zindeliğin düşmüş görünüyor; uyku kalitesi etkili olabilir.";
        return "Gece enerji şarjı ile sabah zindeliği arasında şu an net bir bağ görünmüyor.";
      },
    },
  ];
  const hcPairs = [
    {
      title: "Uyku Süresi → Gece Oksijeni (SpO₂)",
      res: computePearsonCorr(
        rows.map((d) => [d.sleep_seconds != null ? d.sleep_seconds / 3600 : NaN, d.spo2_avg != null ? Number(d.spo2_avg) : NaN])
      ),
      goodSign: 1,
      getInsight: (r) => {
        if (r >= 0.35) return "Daha uzun uyuduğun gecelerde ortalama kan oksijeni (SpO₂) de daha yüksek seyrediyor.";
        if (r <= -0.35) return "Uzun uyuduğun bazı gecelerde SpO₂ hafif düşmüş; yatak odası havalandırmasına dikkat edebilirsin.";
        return "Uyku süresi ile gece SpO₂ değeri arasında şu an belirgin bir doğrusal bağ yok.";
      },
    },
    {
      title: "Uyku Süresi → Dinlenik Nabız",
      res: computePearsonCorr(
        rows.map((d) => [d.sleep_seconds != null ? d.sleep_seconds / 3600 : NaN, d.rhr != null ? Number(d.rhr) : NaN])
      ),
      goodSign: -1,
      getInsight: (r) => {
        if (r <= -0.35) return "Uyku süren uzadıkça gece dinlenik nabzın düşüyor; uzun uyku kalp yükünü azaltıyor.";
        if (r >= 0.35) return "Uzun uykulara rağmen dinlenik nabzın yüksek kalmış; gün içi yük veya stres etkili olabilir.";
        return "Uyku süresi ile gece dinlenik nabzın arasında şu an belirgin bir fark görünmüyor.";
      },
    },
  ];

  const pairsList = [
    ...(caps.hrv === false || caps.body_battery === false ? hcPairs : legacyPairs),
    {
      title: "Uyku Süresi → Sabah Zindeliği",
      res: computePearsonCorr(
        rows.map((d) => [d.sleep_seconds != null ? d.sleep_seconds / 3600 : NaN, d.readiness_score != null ? Number(d.readiness_score) : NaN])
      ),
      goodSign: 1,
      getInsight: (r) => {
        if (r >= 0.35) return "Uyku süren uzadıkça sabah kendini daha zinde ve hazır hissediyorsun.";
        if (r <= -0.35) return "Uzun uyuduğun günlerde bile sabah yorgun kalkabiliyorsun; uyku kalitesi süreden daha önemli olabilir.";
        return "Uyku süresi tek başına sabah zindeliğini belirgin şekilde değiştirmiyor.";
      },
    },
    {
      title: "Günlük Adım → Ertesi Sabah Nabzı",
      res: computePearsonCorr(
        rows.slice(0, -1).map((d, i) => [
          d.steps != null ? Number(d.steps) : NaN,
          rows[i + 1]?.rhr != null ? Number(rows[i + 1].rhr) : NaN,
        ])
      ),
      goodSign: -1,
      getInsight: (r) => {
        if (r <= -0.35) return "Daha çok yürüdüğün günlerin ertesi sabahı nabzın düşüyor; hareket vücudunu iyi destekliyor.";
        if (r >= 0.35) return "Yoğun adım attığın günlerin ertesi sabahı nabzın biraz yükseliyor; vücut ekstra dinlenme istiyor olabilir.";
        if (r >= 0.2) return "Adım arttığında ertesi sabah nabzın hafif yükselebiliyor ama belirgin bir yorgunluk işareti yok.";
        return "Günlük adım sayısı ertesi sabah dinlenik nabzını belirgin şekilde değiştirmiyor.";
      },
    },
  ];

  grid.innerHTML = pairsList
    .map((item) => {
      const r = item.res.r;
      if (r == null) {
        return `<div class="corr-card"><div class="corr-head"><strong>${escapeHtml(item.title)}</strong><span class="mono">--</span></div><p class="card-sub">Yeterli veri yok (en az 3 günlük kayıt gerekir).</p></div>`;
      }
      const absR = Math.abs(r);
      const strength = absR >= 0.6 ? "Güçlü Etki" : absR >= 0.35 ? "Orta Etki" : absR >= 0.2 ? "Zayıf Etki" : "Belirgin Etki Yok";
      const aligned = r * item.goodSign > 0;
      const color = absR < 0.2 ? "#94a3b8" : aligned ? "#34c78a" : "#f59e0b";
      return `
        <div class="corr-card">
          <div class="corr-head">
            <strong style="font-size:13px;">${escapeHtml(item.title)}</strong>
            <span class="corr-r mono" style="color:${color}; white-space:nowrap;">Etki: %${Math.round(absR * 100)}</span>
          </div>
          <div class="bar-track" style="margin-bottom:6px;">
            <div class="bar-fill" style="width:${Math.round(absR * 100)}%; background:${color};"></div>
          </div>
          <div style="display:flex; justify-content:space-between; font-size:11.5px; margin-bottom:4px;">
            <span style="color:${color}; font-weight:600;">${strength}</span>
            <span class="card-sub mono">${item.res.n} günlük veri</span>
          </div>
          <p class="card-sub" style="color:var(--text-secondary); line-height:1.45;">${escapeHtml(item.getInsight(r))}</p>
        </div>
      `;
    })
    .join("");
}

function renderAcwrAndEf() {
  const strip = document.getElementById("acwr-ef-strip");
  const acwrBadge = document.getElementById("perf-acwr-badge");
  if (!strip) return;

  const refDateStr = state.biometrics[0]?.log_date;
  const refMs = refDateStr ? new Date(`${refDateStr}T23:59:59Z`).getTime() : Date.now();
  const dayMs = 86400000;

  let acute7 = 0;
  let load28 = 0;
  let earliest28Ms = refMs;
  let count14 = 0;
  let kcal14 = 0;

  for (const a of state.activities) {
    const tMs = new Date(a.start_time_local).getTime();
    if (!Number.isFinite(tMs)) continue;
    const diffDays = (refMs - tMs) / dayMs;
    const trLoad = Number(a.training_load) || Math.round((Number(a.duration_seconds || 0) / 60) * ((Number(a.avg_hr || 105)) / 95));
    if (diffDays >= -1 && diffDays <= 7) acute7 += trLoad;
    if (diffDays >= -1 && diffDays <= 14) {
      count14 += 1;
      kcal14 += Number(a.calories || 0);
    }
    if (diffDays >= -1 && diffDays <= 28) {
      load28 += trLoad;
      if (tMs < earliest28Ms) earliest28Ms = tMs;
    }
  }

  const observedDays = Math.max(7, Math.min(28, Math.ceil((refMs - earliest28Ms) / dayMs) + 1));
  const weeksInWindow = Math.max(1, observedDays / 7);
  const chronicWeekly = load28 / weeksInWindow;
  const acwr = chronicWeekly > 0 ? acute7 / chronicWeekly : 1.0;

  let acwrStatus = "Sweet Spot (Optimal)";
  let acwrCls = "badge-ok";
  let acwrColor = "#34c78a";
  if (acwr < 0.8) {
    acwrStatus = "Düşük Yüklenme (<0.80)";
    acwrCls = "badge-info";
    acwrColor = "#38bdf8";
  } else if (acwr > 1.5) {
    acwrStatus = "Aşırı Yük Riski (>1.50)";
    acwrCls = "badge-crit";
    acwrColor = "#ef4444";
  } else if (acwr > 1.3) {
    acwrStatus = "Hızlı Yük Artışı (1.31–1.50)";
    acwrCls = "badge-warn";
    acwrColor = "#f59e0b";
  }

  if (acwrBadge) {
    acwrBadge.textContent = `ACWR ${acwr.toFixed(2)} · ${acwrStatus}`;
    acwrBadge.className = `badge ${acwrCls} mono`;
  }

  // Aerobic Efficiency Factor: Ef = (speed m/min) / avg_hr
  const cardioActs = state.activities.filter(
    (a) => Number(a.distance_meters || 0) > 500 && Number(a.duration_seconds || 0) > 300 && Number(a.avg_hr || 0) > 50
  );
  const calcEf = (a) => (Number(a.distance_meters) / (Number(a.duration_seconds) / 60)) / Number(a.avg_hr);
  const curEf = cardioActs[0] ? calcEf(cardioActs[0]) : null;
  const prevEf = cardioActs[1] ? calcEf(cardioActs[1]) : null;
  const efDelta = curEf != null && prevEf != null ? curEf - prevEf : null;

  strip.innerHTML = `
    <div class="card">
      <div class="kpi-label">ACWR (Akut : Kronik Yük Oranı)</div>
      <div class="kpi-value mono" style="color:${acwrColor};">${acwr.toFixed(2)}</div>
      <div class="card-sub">7G Akut Yük: <strong class="mono">${Math.round(acute7)}</strong> · Haftalık Baz: <strong class="mono">${Math.round(chronicWeekly)}</strong> (${observedDays}G)</div>
      <div class="bar-track mt-16"><div class="bar-fill" style="width:${Math.min(100, Math.round((acwr / 1.8) * 100))}%; background:${acwrColor};"></div></div>
      <div class="card-sub" style="margin-top:6px;">Hedef bölge: <strong>0.80 – 1.30</strong></div>
    </div>
    <div class="card">
      <div class="kpi-label">Aerobik Verimlilik (Ef = Hız/Nabız)</div>
      <div class="kpi-value mono" style="color:var(--cyan);">${curEf != null ? curEf.toFixed(2) : "--"}</div>
      <div class="card-sub">${
        cardioActs[0]
          ? `Son: ${escapeHtml(cardioActs[0].activity_name)} (${cardioActs[0].avg_hr} atım/dk)`
          : "Kardiyo yürüyüş/koşu verisi bekleniyor"
      }</div>
      <div class="card-sub mono" style="margin-top:8px; color:${efDelta != null && efDelta >= 0 ? "#34c78a" : "#f59e0b"};">
        ${efDelta != null ? `Önceki seansa göre: ${efDelta >= 0 ? "+" : ""}${efDelta.toFixed(3)} ${efDelta >= 0 ? "↑ Form artışı" : "↓"}` : "Kıyaslama için 2+ kardiyo seansı gerekli"}
      </div>
    </div>
    <div class="card">
      <div class="kpi-label">14 Günlük Antrenman Hacmi</div>
      <div class="kpi-value mono" style="color:var(--purple);">${count14} Seans</div>
      <div class="card-sub">Aktif Seans Kalorisi: <strong class="mono">${kcal14.toLocaleString("tr-TR")} kcal</strong></div>
      <div class="card-sub" style="margin-top:8px;">Toplam senkronize aktivite: <strong class="mono">${state.activities.length}</strong></div>
    </div>
  `;
}

const CUSTOM_METRIC_META = {
  hrv_nightly_avg: { label: "Kalp Dengesi · HRV (puan)", color: "#34c78a", get: (d) => d.hrv_nightly_avg },
  readiness_score: { label: "Sabah Hazırlık Skoru", color: "#38bdf8", get: (d) => d.readiness_score },
  body_battery_max: { label: "Body Battery Maks", color: "#22d3ee", get: (d) => d.body_battery_max },
  sleep_score: { label: "Uyku Skoru", color: "#a78bfa", get: (d) => d.sleep_score },
  sleep_hours: { label: "Uyku Süresi (saat)", color: "#818cf8", get: (d) => (d.sleep_seconds != null ? Number((d.sleep_seconds / 3600).toFixed(2)) : null) },
  steps: { label: "Günlük Adım", color: "#0ea5e9", get: (d) => d.steps },
  active_kilocalories: { label: "Aktif Kalori (kcal)", color: "#f97316", get: (d) => d.active_kilocalories },
  rhr: { label: "Dinlenik Nabız (atım/dk)", color: "#f43f5e", get: (d) => d.rhr },
  sleep_stress_avg: { label: "Uyku Stresi", color: "#f59e0b", get: (d) => d.sleep_stress_avg },
  vo2_max: { label: "VO2 Max", color: "#10b981", get: (d) => d.vo2_max },
};

window.applyCustomPreset = function (x1, x2, btn) {
  const s1 = document.getElementById("custom-x1");
  const s2 = document.getElementById("custom-x2");
  if (s1) s1.value = x1;
  if (s2) s2.value = x2;
  if (btn && btn.parentElement) {
    btn.parentElement.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
  }
  renderCustomCompareChart();
};

window.renderCustomCompareChart = function () {
  const ctx = document.getElementById("customCompareChart");
  if (!ctx || !state.biometrics.length) return;
  const x1Key = document.getElementById("custom-x1")?.value || "hrv_nightly_avg";
  const x2Key = document.getElementById("custom-x2")?.value || "sleep_stress_avg";
  const chartType = document.getElementById("custom-chart-type")?.value || "line";
  drawComparison(ctx, "customCompare", [...state.biometrics].slice(0, 14).reverse(), x1Key, x2Key, chartType);
};

function drawComparison(ctx, key, rows, x1Key, x2Key, chartType) {
  const weekly = key === "weekPair";
  const palette = weekly ? getComputedStyle(ctx) : null;
  const ink = palette?.getPropertyValue("--sea-muted").trim();
  const freshActive = Boolean(window.VitalArcFresh?.active?.());
  const metric = (id, color) => {
    const meta = CUSTOM_METRIC_META[id];
    return { ...meta, color: palette?.getPropertyValue(color).trim() || meta.color,
      label: freshActive && id === "body_battery_max" ? "Vital Enerji Maks" : meta.label };
  };
  const m1 = metric(x1Key, "--sea-blue");
  const m2 = metric(x2Key, "--ufuk-heart");

  if (state.charts[key]) {
    state.charts[key].destroy();
    state.charts[key] = null;
  }
  if (typeof Chart === "undefined") return;

  state.charts[key] = new Chart(ctx, {
    type: chartType,
    data: {
      labels: rows.map((d) => weekly ? fmtDateDmy(d.log_date).slice(0,5) : String(d.log_date).slice(5)),
      datasets: [
        {
          label: m1.label,
          data: rows.map((d) => m1.get(d)),
          borderColor: m1.color,
          backgroundColor: chartType === "bar" ? `${m1.color}99` : `${m1.color}22`,
          fill: chartType === "line",
          tension: weekly ? 0 : 0.35,
          yAxisID: "y",
        },
        {
          label: m2.label,
          data: rows.map((d) => m2.get(d)),
          borderColor: m2.color,
          backgroundColor: chartType === "bar" ? `${m2.color}99` : `${m2.color}22`,
          fill: false,
          tension: weekly ? 0 : 0.35,
          yAxisID: "y1",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: ink || "#cbd5e1" } } },
      scales: {
        x: { ticks: { color: ink || "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { position: "left", ticks: { color: m1.color }, grid: { color: "rgba(148,163,184,0.08)" } },
        y1: { position: "right", ticks: { color: m2.color }, grid: { drawOnChartArea: false } },
      },
    },
  });
}

function renderWeeklyPair() {
  const panel = document.getElementById("ufuk-week-pair");
  const start = state.weekly?.week_start_date;
  const visible = document.documentElement.hasAttribute("data-ufuk") && start;
  panel.classList.toggle("hidden", !visible);
  if (!visible) {
    state.charts.weekPair?.destroy();
    state.charts.weekPair = null;
    return;
  }
  const [first, second] = panel.querySelectorAll("select");
  if (!first.options.length) {
    for (const select of [first, second]) {
      for (const [key, metric] of Object.entries(CUSTOM_METRIC_META)) {
        select.add(new Option(key === "body_battery_max" ? "Vital Enerji Maks" : metric.label, key));
      }
    }
    first.value = "sleep_hours";
    second.value = "rhr";
    panel.addEventListener("change", renderWeeklyPair);
  }
  const today = getIstanbulTodayIso();
  const days = Array.from({length:7}, (_,i) => shiftIsoDate(start,i)).filter(d => d <= today);
  const rows = days.map(log_date => state.biometrics.find(r => r.log_date === log_date) || {log_date});
  const pairs = rows.filter(r => [first,second].every(s => Number.isFinite(CUSTOM_METRIC_META[s.value].get(r))));
  const same = first.value === second.value;
  panel.querySelector("p").textContent = same ? "İki farklı ölçüm seç." : pairs.length < 2 ?
    "Birlikte değişim için en az iki ortak gün gerekiyor." : pairs.length+" ortak gün · Sol ve sağ eksenler farklı ölçeklerde.";
  panel.querySelector(".chart-wrap").hidden = same || pairs.length < 2;
  if (!same && pairs.length >= 2) {
    drawComparison(document.getElementById("ufuk-pair-chart"), "weekPair", rows, first.value, second.value, "line");
  }
}

function formatBbEventLabel(ev) {
  const raw = String(ev?.label || "").trim();
  const upper = raw.toUpperCase();
  const evType = String(ev?.type || "").trim().toUpperCase();
  const isEmptyOrNone = !raw || upper === "NONE" || upper === "UNKNOWN" || upper === "NULL";

  if (upper === "STRESSFUL_PERIOD" || upper === "STRESS" || (isEmptyOrNone && evType === "STRESS")) return "Yüksek stres";
  if (upper === "RESTFUL_PERIOD" || upper === "RECOVERY" || (isEmptyOrNone && evType === "RECOVERY")) return "Dinlenme";
  if (evType === "NAP" || upper === "NAP") return "Kısa uyku";
  if (evType === "SLEEP" || upper === "SLEEP") return "Gece uykusu";
  if (evType === "ACTIVITY") {
    return !isEmptyOrNone && upper !== "ACTIVITY" && upper !== "EXERCISE" ? raw : "Antrenman";
  }
  if (isEmptyOrNone) return "Türü belirtilmeyen kayıt";
  return raw.includes("_") ? raw.replace(/_/g, " ") : raw;
}

function formatBbDurationTr(mins) {
  const m = Number(mins);
  if (!Number.isFinite(m) || m <= 0) return "-- dk";
  if (m < 60) return `${Math.round(m)} dk`;
  const h = Math.floor(m / 60);
  const rem = Math.round(m % 60);
  return rem > 0 ? `${h} sa ${rem} dk` : `${h} sa`;
}

function translateStressQualifier(q) {
  const key = String(q || "").trim().toUpperCase();
  const map = {
    BALANCED: "Dengeli",
    CALM: "Sakin",
    STRESSFUL: "Stresli",
    VERY_STRESSFUL: "Çok Stresli",
    MODERATE: "Orta",
    RESTFUL: "Dinlendirici",
    LOW: "Düşük",
    HIGH: "Yüksek",
  };
  return map[key] || "Normal";
}

function translateSleepInsight(feedback, insight) {
  const fbMap = {
    POSITIVE_LONG_AND_RECOVERING: "Uzun ve toparlayıcı uyku — sinir sistemi iyi dinlendi",
    POSITIVE_LONG_AND_DEEP: "Uzun ve derin uyku — fiziksel onarım güçlü gerçekleşti",
    POSITIVE_LONG_AND_CONTINUOUS: "Uzun ve kesintisiz uyku — uyku bütünlüğü yüksek",
    POSITIVE_REFRESHING: "Dinlendirici uyku — sabah taze uyanma sağladı",
    POSITIVE_OPTIMAL_STRUCTURE: "Dengeli uyku evresi dağılımı (Derin + REM uyumlu)",
    POSITIVE_GOOD_SLEEP: "Kaliteli ve dengeli bir gece uykusu",
    POSITIVE_RECOVERY: "Gece boyunca toparlanma odaklı uyku",
    NEGATIVE_SHORT: "Uyku süresi hedefin altında kaldı — erken yatış faydalı olur",
    NEGATIVE_RESTLESS: "Gece uykusu yer yer bölünmüş — uyku öncesi ekranı azalt",
    NEGATIVE_LOW_REM: "REM uykusu düşük kaldı — zihinsel toparlanma sınırlı",
    NEGATIVE_LOW_DEEP: "Derin uyku oranı düşük — akşam kafein ve geç öğünü sınırla",
    NEGATIVE_HIGH_STRESS: "Gece uyku stresi yüksek — dinlenme kalitesi düşmüş",
    NEGATIVE_POOR: "Yetersiz uyku kalitesi — bugün temponu kontrollü tut",
  };
  const inMap = {
    POSITIVE_STRESSFUL_DAY: "Stresli bir günü iyi bir gece uykusuyla dengeledin.",
    POSITIVE_ACTIVE_DAY: "Aktif bir günün ardından vücut güzel toparlandı.",
    POSITIVE_EXERCISE: "Antrenman sonrası onarım uykusu verimli geçti.",
    NEGATIVE_STRESSFUL_DAY: "Gün içi yoğun stres gece uykusuna da bir miktar yansıdı.",
    NEGATIVE_LATE_BEDTIME: "Geç yatış uyku derinliğini sınırlamış olabilir.",
    NEGATIVE_ALCOHOL_OR_LATE_MEAL: "Akşam geç saat yükü gece dinlenmesini zorlaştırdı.",
  };
  const fbKey = String(feedback || "").trim().toUpperCase();
  const inKey = String(insight || "").trim().toUpperCase();
  const fbText =
    fbMap[fbKey] ||
    (fbKey.startsWith("POSITIVE") ? "İyi ve toparlayıcı gece uykusu" : fbKey.startsWith("NEGATIVE") ? "Uyku kalitesi gelişime açık" : "");
  const inText = inMap[inKey] || "";
  if (!fbText && !inText) return "";
  return inText ? `${fbText}. ${inText}` : fbText;
}

function translateBbFeedback(fb) {
  const key = String(fb || "").trim().toUpperCase();
  if (!key || key === "NONE") return "";
  const map = {
    GOOD_RECOVERY: "İyi gece toparlanması sağlandı",
    HIGH_DRAIN: "Gün içinde enerji tüketimi yüksekti",
    LOW_CHARGE: "Gece şarjı sınırlı kaldı",
    BALANCED_DAY: "Gün içi enerji kullanımı dengeli",
    EXERCISE_DRAIN: "Antrenman belirgin enerji harcaması yaptı",
    STRESS_DRAIN: "Stres kaynaklı enerji düşüşü gözlendi",
  };
  return map[key] || "";
}

function renderMiniKpiBoxes(items) {
  return (items || [])
    .map(
      (it) => `
      <div class="mini-box">
        <div class="mini-box-lbl">${escapeHtml(it.label)}</div>
        <div class="mini-box-val mono"${it.color ? ` style="color:${it.color};"` : ""}>${escapeHtml(it.val)}</div>
        ${it.sub ? `<div class="card-sub">${escapeHtml(it.sub)}</div>` : ""}
      </div>`
    )
    .join("");
}

function renderLabChart(chartKey, canvasId, config) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  if (state.charts[chartKey]) {
    state.charts[chartKey].destroy();
    state.charts[chartKey] = null;
  }
  if (typeof Chart === "undefined") return;
  if (ctx.closest("#measure-content")) {
    const ink = getComputedStyle(ctx).getPropertyValue("--text-secondary").trim();
    const { scales, plugins } = config.options;
    for (const axis of Object.values(scales)) axis.ticks.color = ink;
    if (plugins.legend.labels) plugins.legend.labels.color = ink;
  }
  state.charts[chartKey] = new Chart(ctx, config);
}

function computePaddedBounds(values, minPad = 2, hardMin = null, hardMax = null) {
  const nums = (values || []).map(Number).filter((n) => Number.isFinite(n));
  if (!nums.length) return {};
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const pad = Math.max(minPad, (hi - lo) * 0.25);
  let sMin = Number((lo - pad).toFixed(1));
  let sMax = Number((hi + pad).toFixed(1));
  if (hardMin != null) sMin = Math.max(hardMin, sMin);
  if (hardMax != null) sMax = Math.min(hardMax, sMax);
  return { suggestedMin: sMin, suggestedMax: sMax };
}

function setActiveChipGroup(attr, val) {
  document.querySelectorAll(`:is(#lab-carousel-section, #measure-content) [${attr}]`).forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute(attr) === val);
  });
}

function renderSegmentedScale({ title, currentLabel, bands, value, nextTargetText }) {
  if (!bands?.length) return "";
  const totalMin = bands[0].min;
  const totalMax = bands[bands.length - 1].max;
  const span = Math.max(1, totalMax - totalMin);
  const hasVal = value != null && Number.isFinite(Number(value));
  const clampedPct = hasVal ? Math.max(2, Math.min(98, ((Number(value) - totalMin) / span) * 100)) : 50;
  const activeBand = hasVal
    ? bands.find((b, i) => (i === bands.length - 1 ? Number(value) >= b.min : Number(value) >= b.min && Number(value) < b.max)) ||
      (Number(value) < totalMin ? bands[0] : bands[bands.length - 1])
    : null;

  return `
    <div class="lab-scale-wrap">
      <div class="lab-scale-head">
        <span style="color:var(--text-secondary); font-weight:600;">${escapeHtml(title)}</span>
        <strong class="mono" style="color:${activeBand?.color || "var(--text)"};">${escapeHtml(currentLabel)}</strong>
      </div>
      <div class="lab-scale-bar">
        ${bands
          .map((b) => {
            const w = ((b.max - b.min) / span) * 100;
            const isAct = activeBand && activeBand.label === b.label;
            return `<div class="lab-scale-seg${isAct ? " active" : ""}" style="width:${w.toFixed(2)}%; background:${b.color};" title="${escapeHtml(b.label)}"></div>`;
          })
          .join("")}
        ${hasVal ? `<div class="lab-scale-marker" style="left:${clampedPct.toFixed(1)}%; border-color:${activeBand?.color || "var(--emerald)"};"></div>` : ""}
      </div>
      <div class="lab-scale-labels">
        ${bands.map((b) => `<span>${escapeHtml(b.label)}</span>`).join("")}
      </div>
      ${nextTargetText ? `<div class="lab-scale-foot">${escapeHtml(nextTargetText)}</div>` : ""}
    </div>`;
}

// v303 — Evre çubukları: her evrenin süresi/yüzdesi ve tipik aralığı (yaklaşık rehber). Derin/REM/Hafif uykuya, Uyanık yatakta geçen süreye oranlanır.
function sleepStageRows(deep, light, rem, awake) {
  const asleep = deep + light + rem;
  const inBed = asleep + awake;
  return [
    ["Derin", deep, asleep, 13, 23, "var(--accent)"],
    ["REM", rem, asleep, 20, 25, "var(--text)"],
    ["Hafif", light, asleep, 45, 55, "var(--text-muted)"],
    ["Uyanık", awake, inBed, 0, 15, "var(--border-strong)"],
  ];
}

function sleepStageBarsHtml(deep, light, rem, awake) {
  const rows = sleepStageRows(deep, light, rem, awake);
  const body = rows
    .map(([name, v, base, lo, hi, color]) => {
      const pct = base > 0 ? (v / base) * 100 : 0;
      const ok = Math.round(pct) >= lo && Math.round(pct) <= hi; // ekranda yuvarlanmış yüzdeyle aynı karar
      return `<div class="sl-row">
        <div class="sl-head"><span><i class="sl-dot" style="background:${color}"></i>${name}</span><span class="mono">${fmtDuration(v)} · %${Math.round(pct)}</span></div>
        <div class="sl-track"><div class="sl-band" style="left:${(lo / 70) * 100}%;width:${((hi - lo) / 70) * 100}%"></div><div class="sl-fill" style="width:${Math.min(100, (pct / 70) * 100).toFixed(1)}%;background:${ok ? "var(--emerald)" : "var(--accent)"}"></div></div>
      </div>`;
    })
    .join("");
  return `<div class="sl-bars">${body}<div class="card-sub">Gölgeli bölge tipik aralık (yaklaşık rehber). Yeşil: aralıkta, kehribar: dışında.</div></div>`;
}

// v304 — Hipnogram: gece boyu evre basamakları. `stages` = [kod, başlangıç sn, bitiş sn] (kod 0 uyanık, 1 hafif, 2 derin, 3 REM; sn = uyku başlangıcından ofset).
// Evre toplamı kayıtla uyuşmuyorsa (ör. iki saatli gün) çizilmez; çubuklar yine görünür.
function sleepStageTimeline(stages, startIso, deep, light, rem) {
  if (!Array.isArray(stages) || stages.length < 2) return null;
  const t0 = Date.parse(String(startIso || ""));
  if (!Number.isFinite(t0)) return null;
  const segs = stages.filter((s) => Array.isArray(s) && [0,1,2,3].includes(s[0]) && Number.isFinite(s[1]) && Number.isFinite(s[2]) && s[1]>=0 && s[2]>s[1] && s[2]<=129600).sort((a, b) => a[1] - b[1]);
  if (segs.length < 2) return null;
  const T = Math.max(...segs.map((s) => s[2]));
  const asleepSt = segs.filter((s) => s[0] > 0).reduce((a, s) => a + (s[2] - s[1]), 0);
  const asleepRec = deep + light + rem;
  if (asleepRec > 0 && Math.abs(asleepSt - asleepRec) / asleepRec > 0.15) return null;
  // Her evrenin toplamı da kayıtla uyuşmalı (evre kodları karışırsa yanlış grafik çizilmesin): ±%25 ya da 10 dk.
  const stSum = (c) => segs.filter((s) => s[0] === c).reduce((a, s) => a + (s[2] - s[1]), 0);
  for (const [c, rec] of [[2, deep], [1, light], [3, rem]]) {
    if (rec > 0 && Math.abs(stSum(c) - rec) > Math.max(600, rec * 0.25)) return null;
  }
  return {segs,t0,T};
}

function sleepHypnogramHtml(stages, startIso, deep, light, rem) {
  const night = sleepStageTimeline(stages,startIso,deep,light,rem);
  if (!night) return "";
  const {segs,t0,T} = night;
  const W = 340;
  const H = 22;
  const rowY = { 0: 8, 3: 46, 1: 84, 2: 122 };
  const color = { 0: "var(--border-strong)", 3: "var(--text)", 1: "var(--text-muted)", 2: "var(--accent)" };
  const names = { 0: "Uyanık", 3: "REM", 1: "Hafif", 2: "Derin" };
  const rows = [0, 3, 1, 2]
    .map((c) => `<rect x="0" y="${rowY[c]}" width="${W}" height="${H}" rx="6" fill="rgba(148,163,184,0.1)"/><text x="5" y="${rowY[c] + 15}" font-size="10" fill="currentColor" opacity="0.45">${names[c]}</text>`)
    .join("");
  const blocks = segs
    .map((s, i) => {
      const x = (s[1] / T) * W;
      const w = Math.max(((s[2] - s[1]) / T) * W, 2);
      const prev = segs[i - 1];
      const link =
        prev && Math.abs(s[1] - prev[2]) < 120
          ? `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${Math.min(rowY[prev[0]], rowY[s[0]]) + H / 2}" y2="${Math.max(rowY[prev[0]], rowY[s[0]]) + H / 2}" stroke="rgba(148,163,184,0.5)" stroke-width="1.2"/>`
          : "";
      return `${link}<rect x="${x.toFixed(1)}" y="${rowY[s[0]]}" width="${w.toFixed(1)}" height="${H}" rx="6" style="fill:${color[s[0]]}"/>`;
    })
    .join("");
  const tm = (sec) => new Date(t0 + sec * 1000).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
  return `<svg viewBox="0 0 ${W} 150" width="100%" role="img" aria-label="Gece boyu uyku evreleri">${rows}${blocks}</svg>
    <div class="sl-hyp-axis mono"><span>${tm(0)}</span><span>${tm(T / 2)}</span><span>${tm(T)}</span></div>`;
}

// v307 — Uyku kartı (Titanyum Kronometre): kadran skor, üç gösterge (Süre/Kalite/Rutin), evre bandı, haftalık register.
const SLEEP_GOAL_H = 7.5;
function sleepTsMs(v) {
  if (v == null || v === "") return NaN;
  if (typeof v === "number") return v;
  const n = Number(v);
  return Number.isFinite(n) ? n : Date.parse(String(v));
}
function sleepClock(ms) {
  return Number.isFinite(ms)
    ? new Date(ms).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })
    : null;
}
function sleepBedMinutes(rec) {
  return sleepClockMinutes(rec?.raw_payload?.telemetry_extra?.sleep_insights?.sleep_start_gmt);
}
function sleepClockMinutes(timestamp) {
  const c = sleepClock(sleepTsMs(timestamp));
  if (!c) return null;
  const [h, m] = c.split(":").map(Number);
  return (h < 18 ? h + 24 : h) * 60 + m; // gece yarısını aşan yatışlar aynı eksende
}
function sleepWordForScore(sc) {
  return sc == null ? "Skor yok" : sc >= 85 ? "Çok iyi gece" : sc >= 70 ? "İyi gece" : sc >= 50 ? "Orta gece" : "Zayıf gece";
}
function sleepTicksHtml(on, attention) {
  let h = "";
  for (let i = 0; i < 12; i++) h += `<i class="${i < on ? (attention ? "ac" : "on") : ""}"></i>`;
  return `<div class="sl-tk">${h}</div>`;
}
function sleepDialHtml(score, word, total, sub) {
  const N = 41;
  let lines = "";
  for (let i = 0; i < N; i++) {
    const a = Math.PI * (1 - i / (N - 1));
    const major = i % 5 === 0;
    const r1 = 88;
    const r2 = major ? 74 : 79;
    const on = score != null && i / (N - 1) <= score / 100;
    lines += `<line x1="${(100 + r1 * Math.cos(a)).toFixed(1)}" y1="${(108 - r1 * Math.sin(a)).toFixed(1)}" x2="${(100 + r2 * Math.cos(a)).toFixed(1)}" y2="${(108 - r2 * Math.sin(a)).toFixed(1)}" class="${on ? "on" : ""}" stroke-width="${major ? 2.2 : 1.4}" stroke-linecap="round"/>`;
  }
  return `<div class="sl-dial"><svg viewBox="0 0 200 118" width="200" height="118" aria-hidden="true">${lines}</svg>
    <div class="sl-dial-n"><b>${score != null ? score : "--"}</b><span>${escapeHtml(word)}</span></div></div>
    <div class="sl-total"><span class="sl-l">Toplam uyku</span><b>${escapeHtml(total)}</b><div class="sl-dial-sub mono">${escapeHtml(sub)}</div></div>`;
}
function sleepRegisterHtml(sleepSec, restorativePct, bedSdMin) {
  const durPct = sleepSec > 0 ? Math.round((sleepSec / 3600 / SLEEP_GOAL_H) * 100) : null;
  const cell = (label, val, sub, on, attention) =>
    `<div><div class="sl-l">${label}</div><div class="sl-v${attention ? " ac" : ""}">${val}</div><div class="sl-s mono">${sub}</div>${sleepTicksHtml(on, attention)}</div>`;
  return (
    cell("Süre", durPct != null ? `%${durPct}` : "--", `hedef ${String(SLEEP_GOAL_H).replace(".", ",")} sa`, durPct != null ? Math.round(Math.min(durPct, 100) / 100 * 12) : 0, durPct != null && durPct < 90) +
    cell("Kalite", restorativePct != null ? `%${restorativePct}` : "--", "derin + REM", restorativePct != null ? Math.round(Math.min(restorativePct / 45, 1) * 12) : 0, restorativePct != null && restorativePct < 33) +
    cell("Rutin", bedSdMin != null ? `±${bedSdMin}dk` : "--", bedSdMin != null ? "yatış sapması" : "veri birikiyor", bedSdMin != null ? Math.round((1 - Math.min(bedSdMin, 90) / 90) * 12) : 0, bedSdMin != null && bedSdMin > 45)
  );
}
function sleepDurShort(sec) {
  const mins = Math.round(Number(sec || 0) / 60);
  const h = Math.floor(mins / 60);
  return h > 0 ? `${h}s${String(mins % 60).padStart(2, "0")}` : `${mins}dk`;
}
function sleepBandHtml(deep, light, rem, awake) {
  const total = deep + light + rem + awake;
  const parts = [
    ["Derin", deep, "var(--accent)"],
    ["REM", rem, "var(--text)"],
    ["Hafif", light, "var(--text-muted)"],
    ["Uyanık", awake, "var(--border-strong)"],
  ];
  return `<div class="sl-band-flat">${parts.map(([, v, c]) => `<div style="width:${((v / total) * 100).toFixed(2)}%;background:${c}"></div>`).join("")}</div>
    <div class="sl-legend">${parts.map(([n, v, c]) => `<div><i style="background:${c}"></i>${n}<b class="mono">${sleepDurShort(v)}</b></div>`).join("")}</div>`;
}
function sleepWeekHtml(nights, viewDate) {
  const days = nights.filter((r) => Number(r.sleep_seconds || 0) > 0).slice(0, 7).reverse();
  if (!days.length) return `<span class="card-sub">Haftalık özet için uyku verisi bekleniyor.</span>`;
  const mx = 9;
  const dn = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];
  const cols = days
    .map((r) => {
      const h = Number(r.sleep_seconds) / 3600;
      const cls = r.log_date === viewDate ? "me" : h >= SLEEP_GOAL_H ? "hit" : "";
      return `<div class="c ${cls}"><u style="height:${Math.min(100, (h / mx) * 100).toFixed(1)}%"></u></div>`;
    })
    .join("");
  const lbls = days
    .map((r) => `<span class="${r.log_date === viewDate ? "me" : ""}">${dn[new Date(`${r.log_date}T12:00:00Z`).getUTCDay()]}</span>`)
    .join("");
  return `<div class="sl-wk">${cols}<div class="goal" style="bottom:${(SLEEP_GOAL_H / mx) * 100}%"><em class="mono">${String(SLEEP_GOAL_H).replace(".", ",")}</em></div></div><div class="sl-dl">${lbls}</div>`;
}

let sleepViewDate = null;
function sleepNightList() {
  return (state.biometrics || []).filter((r) => r && (r.sleep_seconds != null || r.sleep_score != null));
}
document.addEventListener("click", (ev) => {
  const btn = ev.target.closest?.("[data-sleep-nav]");
  if (!btn) return;
  const nights = sleepNightList();
  if (!nights.length) return;
  const cur = Math.max(0, nights.findIndex((r) => r.log_date === sleepViewDate));
  const next = nights[Math.min(nights.length - 1, Math.max(0, cur + Number(btn.dataset.sleepNav)))];
  sleepViewDate = next.log_date;
  renderLabSleepSlide((state.biometrics || [])[0]);
});

function renderLabSleepSlide(latest) {
  const nights = sleepNightList();
  const viewIdx = Math.max(0, nights.findIndex((r) => r.log_date === sleepViewDate));
  const sleepRec = nights[viewIdx] || latest;
  const dayLbl = document.getElementById("lab-sleep-date");
  if (dayLbl) dayLbl.textContent = sleepRec?.log_date ? fmtDateDmy(sleepRec.log_date) : "--";
  document.querySelectorAll("[data-sleep-nav]").forEach((b) => {
    b.disabled = Number(b.dataset.sleepNav) > 0 ? viewIdx >= nights.length - 1 : viewIdx <= 0;
  });
  const isLatestDay = sleepRec?.log_date === latest?.log_date;
  const dateTag = !isLatestDay && sleepRec?.log_date ? ` · ${fmtDateDmy(sleepRec.log_date).slice(0, 5)}` : "";
  const te = sleepRec?.raw_payload?.telemetry_extra || {};
  const si = te.sleep_insights || {};
  const sleepScore = sleepRec?.sleep_score != null ? Number(sleepRec.sleep_score) : null;
  // Garmin dışı saatlerde puan Health Connect'ten gelmez; sunucu süre/evre/uyanıklıktan tahmin eder.
  const scoreEst = sleepScore != null && String(state.settings?.device_brand || "garmin").toLowerCase() !== "garmin";
  const scoreTilde = scoreEst ? "~" : "";

  const deep = Number(sleepRec?.deep_sleep_seconds || 0);
  const light = Number(sleepRec?.light_sleep_seconds || 0);
  const rem = Number(sleepRec?.rem_sleep_seconds || 0);
  const awake = Number(sleepRec?.awake_seconds || 0);
  const totalStages = deep + light + rem + awake;
  const restorativePct = totalStages > 0 ? Math.round(((deep + rem) / totalStages) * 100) : null;
  const sleepSec = Number(sleepRec?.sleep_seconds || totalStages || 0);

  // Kadran: skor, tek kelime ve süre · yatış–kalkış (tahmini skor etiketli)
  const bedC = sleepClock(sleepTsMs(si.sleep_start_gmt));
  const wakeC = sleepClock(sleepTsMs(si.sleep_end_gmt));
  const dialSub = [bedC && wakeC ? `${bedC} – ${wakeC}` : null, scoreEst ? "tahmini skor" : null]
    .filter(Boolean)
    .join(" · ");
  const dialEl = document.getElementById("lab-sleep-dial");
  if (dialEl) {
    dialEl.title = scoreEst ? "Saatin kendi uyku puanı Health Connect'e yazılmıyor; bu puan süre, evre ve uyanıklıktan hesaplanan bir tahmindir." : "";
    dialEl.innerHTML = sleepDialHtml(sleepScore, sleepWordForScore(sleepScore), sleepSec > 0 ? fmtSleepHoursCompact(sleepSec) : "--", dialSub || dateTag.replace(" · ", ""));
  }

  // Rutin: görüntülenen geceden geriye en çok 7 gecenin yatış saati sapması
  const bedMins = nights.slice(viewIdx, viewIdx + 7).map(sleepBedMinutes).filter((v) => v != null);
  let bedSd = null;
  if (bedMins.length >= 3) {
    const mean = bedMins.reduce((a, v) => a + v, 0) / bedMins.length;
    bedSd = Math.round(Math.sqrt(bedMins.reduce((a, v) => a + (v - mean) ** 2, 0) / bedMins.length));
  }
  const kpisEl = document.getElementById("lab-sleep-kpis");
  if (kpisEl) kpisEl.innerHTML = sleepRegisterHtml(sleepSec, restorativePct, bedSd);

  const totalLbl = document.getElementById("lab-sleep-total-label");
  if (totalLbl) totalLbl.textContent = totalStages > 0 ? `${fmtDuration(totalStages)} yatakta${dateTag}` : "--";

  const hypEl = document.getElementById("lab-sleep-hypnogram");
  const legEl = document.getElementById("lab-sleep-legend");
  const detEl = document.getElementById("lab-sleep-detail");
  const moreEl = document.getElementById("lab-sleep-more");
  if (totalStages > 0) {
    const hypHtml = sleepHypnogramHtml(si.stages, si.stages_start, deep, light, rem);
    if (hypEl) {
      hypEl.className = hypHtml ? "sleep-strip sl-hyp" : "sleep-strip";
      hypEl.innerHTML = hypHtml;
    }
    if (legEl) legEl.innerHTML = sleepBandHtml(deep, light, rem, awake);
    if (detEl) detEl.innerHTML = sleepStageBarsHtml(deep, light, rem, awake);
    if (moreEl) moreEl.classList.remove("hidden");
  } else {
    if (hypEl) {
      hypEl.className = "sleep-strip";
      hypEl.innerHTML = "";
    }
    if (detEl) detEl.innerHTML = "";
    if (moreEl) moreEl.classList.add("hidden");
    if (legEl) legEl.innerHTML = `<span class="card-sub">Bu gün için detaylı uyku evresi kaydı bulunamadı.</span>`;
  }

  const weekEl = document.getElementById("lab-sleep-week");
  const weekNights = nights.slice(viewIdx);
  if (weekEl) weekEl.innerHTML = sleepWeekHtml(weekNights, sleepRec?.log_date);
  const weekAvgEl = document.getElementById("lab-sleep-week-avg");
  if (weekAvgEl) {
    const wk = weekNights.filter((r) => Number(r.sleep_seconds || 0) > 0).slice(0, 7);
    weekAvgEl.textContent = wk.length ? `ort. ${(wk.reduce((a, r) => a + Number(r.sleep_seconds) / 3600, 0) / wk.length).toFixed(1).replace(".", ",")} sa` : "--";
  }

  renderSleepDebtAndBedtime("lab-sleep-debt-box", "lab");

  const insightEl = document.getElementById("lab-sleep-insight-box");
  if (insightEl) {
    const insText = translateSleepInsight(si.feedback, si.insight);
    if (insText) {
      insightEl.textContent = `💡 ${insText}`;
      insightEl.classList.remove("hidden");
    } else {
      insightEl.textContent = "";
      insightEl.classList.add("hidden");
    }
  }
}

window.switchHrvChartMode = function (mode, btn) {
  state.hrvChartMode = mode === "trend" ? "trend" : "night";
  setActiveChipGroup("data-hrv-mode", state.hrvChartMode);
  if (state.biometrics[0]) renderLabHrvSlide(state.biometrics[0]);
  requestAnimationFrame(syncLabCarouselHeight);
};

function renderLabHrvSlide(latest) {
  const te = latest?.raw_payload?.telemetry_extra || {};
  const s = state.settings || {};
  const baseHrv = te.hrv_baseline || {};
  const lowBand = Number(baseHrv.balancedLow ?? s.base_hrv_min ?? 59);
  const highBand = Number(baseHrv.balancedUpper ?? s.base_hrv_max ?? 74);
  const hrvVal = latest.hrv_nightly_avg != null ? Number(latest.hrv_nightly_avg) : null;
  const weekly7 = latest.hrv_weekly_avg ?? computeAvg(state.biometrics.slice(0, 7).map((d) => d.hrv_nightly_avg));
  const hrvStatusMap = { BALANCED: "Dengeli", UNBALANCED: "Dengesiz", LOW: "Düşük", POOR: "Zayıf" };
  const hrvRaw = String(latest.hrv_status || "").toUpperCase();
  const hrvStatusTr = hrvStatusMap[hrvRaw] || (hrvVal == null ? "Veri yok" : hrvVal >= lowBand ? "Dengeli" : "Sınırda");

  const peakBadge = document.getElementById("hrv-peak-badge");
  if (peakBadge) {
    peakBadge.textContent = `5-Dk Tepe: ${te.hrv_5min_high ?? "--"} ms · ${hrvStatusTr}`;
    peakBadge.className = `badge ${hrvStatusTr === "Dengeli" ? "badge-ok" : "badge-warn"}`;
  }

  const kpisEl = document.getElementById("lab-hrv-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: "Dün Gece",
        val: hrvVal != null ? `${hrvVal} ms` : "--",
        sub: hrvStatusTr,
        color: "#34c78a",
      },
      {
        label: "7G Ort",
        val: weekly7 != null ? `${Math.round(Number(weekly7))} ms` : "--",
        sub: hrvVal != null && weekly7 != null ? `Fark ${hrvVal - Math.round(Number(weekly7)) >= 0 ? "+" : ""}${Math.round(hrvVal - Number(weekly7))} ms` : "Haftalık denge",
        color: "#38bdf8",
      },
      {
        label: "5-Dk Tepe",
        val: te.hrv_5min_high != null ? `${te.hrv_5min_high} ms` : "--",
        sub: `Baz ${lowBand}–${highBand}`,
        color: "#a78bfa",
      },
    ]);
  }

  const corrEl = document.getElementById("lab-hrv-corridor");
  if (corrEl) {
    const minScale = Math.max(25, Math.min(lowBand - 22, hrvVal != null ? hrvVal - 8 : lowBand - 20));
    const maxScale = Math.max(highBand + 20, hrvVal != null ? hrvVal + 8 : highBand + 20);
    const lowUpper = Number(baseHrv.lowUpper ?? s.hrv_warn_threshold ?? 48);
    corrEl.innerHTML = renderSegmentedScale({
      title: `Kişisel Baz Koridoru (${lowBand}–${highBand} ms)`,
      currentLabel: hrvVal != null ? `${hrvVal} ms · ${hrvStatusTr}` : "--",
      value: hrvVal,
      bands: [
        { label: `Düşük <${lowUpper}`, min: minScale, max: lowUpper, color: "#ef4444" },
        { label: `Sınırda`, min: lowUpper, max: lowBand, color: "#f59e0b" },
        { label: `Dengeli ${lowBand}–${highBand}`, min: lowBand, max: highBand, color: "#34c78a" },
        { label: "Yüksek", min: highBand, max: maxScale, color: "#38bdf8" },
      ],
      nextTargetText:
        hrvVal != null && hrvVal < lowBand
          ? `Dengeli baz (${lowBand} ms) sınırına +${Math.round(lowBand - hrvVal)} ms uzaklıkta.`
          : "Otonom sinir sistemi kişisel denge aralığında.",
    });
  }

  setActiveChipGroup("data-hrv-mode", state.hrvChartMode);
  if (state.hrvChartMode === "trend") {
    const last14 = [...state.biometrics].slice(0, 14).reverse();
    renderLabChart("hrvNight", "hrvNightChart", {
      type: "line",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            label: "Gece HRV (ms)",
            data: last14.map((d) => d.hrv_nightly_avg),
            borderColor: "#34c78a",
            backgroundColor: "rgba(52, 199, 138,0.14)",
            fill: true,
            tension: 0.35,
            pointRadius: 2.5,
            spanGaps: true,
          },
          {
            label: "7G Ortalama",
            data: last14.map((d) => d.hrv_weekly_avg),
            borderColor: "#38bdf8",
            borderDash: [4, 3],
            tension: 0.35,
            pointRadius: 0,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { ticks: { color: "#34c78a" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  } else {
    const hrvReadings = Array.isArray(te.hrv_readings) ? te.hrv_readings : [];
    renderLabChart("hrvNight", "hrvNightChart", {
      type: "line",
      data: {
        labels: hrvReadings.map((r) => r.time),
        datasets: [
          {
            label: "5-Dk HRV (ms)",
            data: hrvReadings.map((r) => r.val),
            borderColor: "#34c78a",
            backgroundColor: "rgba(52, 199, 138,0.14)",
            fill: true,
            tension: 0.35,
            pointRadius: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { ticks: { color: "#34c78a" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  }
}

window.switchHrChartMode = function (mode, btn) {
  state.hrChartMode = mode === "rhr14" ? "rhr14" : "intraday";
  setActiveChipGroup("data-hr-mode", state.hrChartMode);
  renderMeasureDetail();
};

function renderLabHrSlide(latest, rows) {
  const te = latest?.raw_payload?.telemetry_extra || {};
  const s = state.settings || {};
  const baseRhr = Number(s.base_rhr ?? 46);
  const rhrRec = rows.find((d) => d && d.rhr != null) || latest;
  const rhrDate = rhrRec !== latest ? fmtDateDmy(rhrRec.log_date) + " · " : "";
  const rhrVal = rhrRec?.rhr != null ? Number(rhrRec.rhr) : null;
  const rhr7 = te.rhr_7d_avg ?? computeAvg(rows.slice(0, 7).map((d) => d.rhr));
  const hasIntraday = Array.isArray(te.intraday_hr) && te.intraday_hr.length > 0;
  const intradayBtn = document.querySelector('#measure-content [data-hr-mode="intraday"]');
  if (intradayBtn) intradayBtn.classList.toggle("hidden", !hasIntraday);
  if (!hasIntraday && state.hrChartMode === "intraday") {
    state.hrChartMode = "rhr14";
  }

  const rhrBadge = document.getElementById("intraday-rhr-badge");
  if (rhrBadge) {
    rhrBadge.textContent = `7G Ort: ${rhr7 != null ? Math.round(Number(rhr7)) : "--"} bpm`;
  }

  const kpisEl = document.getElementById("lab-hr-kpis");
  if (kpisEl) {
    const diff = rhrVal != null ? rhrVal - baseRhr : null;
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: rhrRec.raw_payload?.telemetry_extra?.rhr_estimated ? "Tahmini dinlenik nabız" : "Dinlenik Nabız",
        val: rhrVal != null ? `${rhrVal} bpm` : "--",
        sub: rhrDate + (diff != null ? `Baz ${baseRhr} (${diff > 0 ? `+${diff}` : diff})` : `Baz ${baseRhr}`),
        color: rhrVal != null && rhrVal <= baseRhr + 2 ? "#34c78a" : "#f59e0b",
      },
      {
        label: "7G Ortalama",
        val: rhr7 != null ? `${Math.round(Number(rhr7))} bpm` : "--",
        sub: `Uyarı ≥${s.rhr_warn_threshold ?? 51} bpm`,
        color: "#38bdf8",
      },
      {
        label: "Günlük Min–Maks",
        val: latest.min_hr != null && latest.max_hr != null ? `${latest.min_hr}–${latest.max_hr}` : "--",
        sub: "bpm aralık",
        color: "#f43f5e",
      },
    ]);
  }

  setActiveChipGroup("data-hr-mode", state.hrChartMode);
  if (state.hrChartMode === "rhr14") {
    const last14 = rows.slice(0, 14).reverse();
    const minVals = last14.map((d) => d.min_hr).filter((v) => v != null);
    const maxVals = last14.map((d) => d.max_hr).filter((v) => v != null);
    const vals = [...last14.map((d) => d.rhr).filter((v) => v != null), ...(hasIntraday ? [] : minVals)];
    const bounds = computePaddedBounds([...vals, baseRhr], 4, 35, hasIntraday ? 90 : 185);
    if (!hasIntraday && maxVals.length) {
      bounds.max = Math.max(bounds.max || 140, Math.max(...maxVals.map(Number)) + 8);
    }
    const ds = [
      {
        label: "Dinlenik Nabız (bpm)",
        data: last14.map((d) => d.rhr),
        borderColor: "#f43f5e",
        backgroundColor: "rgba(244,63,94,0.12)",
        fill: hasIntraday,
        tension: 0.35,
        pointRadius: 3,
        spanGaps: true,
      },
      {
        label: `Kişisel Baz (${baseRhr})`,
        data: last14.map(() => baseRhr),
        borderColor: "#38bdf8",
        borderDash: [4, 4],
        pointRadius: 0,
      },
    ];
    if (!hasIntraday && minVals.length && maxVals.length) {
      ds.push(
        {
          label: "Gün İçi Min",
          data: last14.map((d) => d.min_hr),
          borderColor: "rgba(56,189,248,0.65)",
          borderDash: [2, 3],
          tension: 0.3,
          pointRadius: 2,
          spanGaps: true,
        },
        {
          label: "Gün İçi Maks",
          data: last14.map((d) => d.max_hr),
          borderColor: "rgba(212,148,58,0.8)",
          tension: 0.3,
          pointRadius: 2,
          spanGaps: true,
        }
      );
    }
    renderLabChart("intradayHr", "intradayHrChart", {
      type: "line",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: ds,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { ...bounds, ticks: { color: "#f43f5e" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  } else {
    const hrPts = Array.isArray(te.intraday_hr) ? te.intraday_hr : [];
    renderLabChart("intradayHr", "intradayHrChart", {
      type: "line",
      data: {
        labels: hrPts.map((p) => p.time),
        datasets: [
          {
            label: "Nabız (atım/dk)",
            data: hrPts.map((p) => p.hr),
            borderColor: "#f43f5e",
            backgroundColor: "rgba(244,63,94,0.12)",
            fill: true,
            tension: 0.3,
            pointRadius: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 9 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { ticks: { color: "#f43f5e" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  }
}

window.switchBbChartMode = function (mode, btn) {
  state.bbChartMode = mode === "trend14" ? "trend14" : "intraday";
  setActiveChipGroup("data-bb-mode", state.bbChartMode);
  if (state.biometrics[0]) renderLabBbSlide(state.biometrics[0]);
  requestAnimationFrame(syncLabCarouselHeight);
};

function renderBbBreakdown(day) {
  if (!day) return "";
  const te = day.raw_payload?.telemetry_extra || {};
  const events = (Array.isArray(te.bb_events) ? te.bb_events : []).filter(Boolean);
  const charged = day.body_battery_charged;
  const drained = Number.isFinite(day.body_battery_drained) ? Math.abs(day.body_battery_drained) : null;
  const points = n => !Number.isFinite(n) ? "—" : n > 0 ? "+" + n : n < 0 ? "−" + Math.abs(n) : "0";
  const levels = [
    ["Uyanış", te.bb_at_wake], ["En düşük", te.bb_min ?? day.body_battery_min],
    ["En yüksek", day.body_battery_max], ["Uykuda şarj", te.bb_during_sleep]
  ].filter(([,v]) => Number.isFinite(v)).map(([label,v]) => label + " " + v);
  const group = (title, rows, total, tone) => {
    if (!rows.length && tone !== "drain") return "";
    const items = rows.map(ev => {
      const time = [ev.start_tr !== "--:--" && ev.start_tr, ev.duration_min > 0 && formatBbDurationTr(ev.duration_min)].filter(Boolean).join(" · ");
      return `<div class="bb-entry"><div>${escapeHtml(formatBbEventLabel(ev))}<small>${escapeHtml(time)}</small></div>
        <b>${points(ev.impact)}${Number.isFinite(ev.impact) ? " puan" : ""}</b></div>`;
    }).join("");
    const sum = rows.reduce((s,ev) => s + Math.abs(ev.impact), 0);
    const note = !rows.length ? (total === 0 ? "Harcama yok." : "Cihaz harcama ayrıntısı bildirmedi.")
      : !Number.isFinite(total) || sum === total ? ""
      : sum < total ? `${total - sum} puan için olay ayrıntısı yok.` : "Olayların toplamı günlük değeri aşıyor.";
    return `<section class="bb-${tone}"><h4>${title}</h4>${items}${note ? "<small>"+note+"</small>" : ""}</section>`;
  };
  const stress = te.stress_breakdown || {};
  const stressPct = Math.round((stress.med_pct || 0) + (stress.high_pct || 0));
  const active = Math.round((te.metabolism?.active_min || 0) + (te.metabolism?.highly_active_min || 0));
  const activities = (state.activities || [])
    .filter(a => a.start_time_local?.slice(0, 10) === day.log_date && a.activity_name &&
      !events.some(ev => ev.label === a.activity_name))
    .map(a => {
      const impact = a.session_comparison?.bb_impact;
      return a.activity_name + (Number.isFinite(impact) ? " (" + points(impact) + " puan)" : "");
    });
  const context = [
    ...activities, translateBbFeedback(te.bb_feedback), stressPct > 0 && "Orta ve yüksek stres %" + stressPct,
    stress.activity_pct > 0 && "Hareket %" + Math.round(stress.activity_pct),
    active > 0 && active + " dk hareket", day.steps > 0 && Number(day.steps).toLocaleString("tr-TR") + " adım"
  ].filter(Boolean);
  return `<div class="bb-day">
    <div class="bb-totals">
      <div>Kalan pil<b>${Number.isFinite(te.bb_current) ? te.bb_current+"/100" : "—"}</b></div>
      <div class="bb-charge">Toplam şarj<b>${points(charged)}</b></div>
      <div class="bb-drain">Harcanan<b>${points(drained == null ? null : -drained)}</b></div>
    </div>
    <small>${levels.join(" · ")}</small>
    ${group("Neye harcandı?", events.filter(ev => Number.isFinite(ev.impact) && ev.impact < 0), drained, "drain")}
    ${group("Şarj kaynakları", events.filter(ev => Number.isFinite(ev.impact) && ev.impact > 0), charged, "charge")}
    ${group("Diğer kayıtlar", events.filter(ev => !Number.isFinite(ev.impact) || !ev.impact), null, "other")}
    ${context.length ? "<h4>Gün özeti</h4><small>"+escapeHtml(context.join(" · "))+"</small>" : ""}
  </div>`;
}

function renderLabBbSlide(latest) {
  const te = latest?.raw_payload?.telemetry_extra || {};
  const bbCur = te.bb_current;
  const hasBbCur = Number.isFinite(bbCur);

  const bbBadge = document.getElementById("bb-current-badge");
  if (bbBadge) {
    bbBadge.textContent = `Kalan: ${hasBbCur ? bbCur+"/100" : "—"} · Uyku ${Number.isFinite(te.bb_during_sleep) ? "+"+te.bb_during_sleep : "—"}`;
    bbBadge.className = `badge ${hasBbCur && bbCur >= 40 ? "badge-ok" : hasBbCur && bbCur >= 20 ? "badge-warn" : "badge-crit"}`;
  }

  setActiveChipGroup("data-bb-mode", state.bbChartMode);
  if (state.bbChartMode === "trend14") {
    const last14 = [...state.biometrics].slice(0, 14).reverse();
    renderLabChart("bbIntraday", "bbIntradayChart", {
      type: "bar",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            type: "line",
            label: "Sabah Maks",
            order: 0,
            data: last14.map((d) => (d.body_battery_max != null ? Number(d.body_battery_max) : null)),
            borderColor: "#38bdf8",
            backgroundColor: "rgba(56,189,248,0.16)",
            fill: true,
            tension: 0.35,
            pointRadius: 2.5,
            spanGaps: true,
          },
          {
            type: "bar",
            label: "Gece Şarjı (+)",
            order: 1,
            data: last14.map((d) => (d.body_battery_charged != null ? Number(d.body_battery_charged) : null)),
            backgroundColor: "rgba(52, 199, 138,0.42)",
            borderColor: "#34c78a",
            borderWidth: 1,
            borderRadius: 5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { min: 0, max: 100, ticks: { color: "#38bdf8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  } else {
    const bbSeries = Array.isArray(te.bb_series) ? te.bb_series : [];
    renderLabChart("bbIntraday", "bbIntradayChart", {
      type: "line",
      data: {
        labels: bbSeries.map((p) => p.time),
        datasets: [
          {
            label: window.VitalArcFresh?.active?.() ? "Vital Enerji" : "Body Battery",
            data: bbSeries.map((p) => p.bb),
            borderColor: "#38bdf8",
            backgroundColor: "rgba(56,189,248,0.16)",
            fill: true,
            tension: 0.35,
            pointRadius: 1.5,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { min: 0, max: 100, ticks: { color: "#38bdf8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  }

  const bbListEl = document.getElementById("bb-events-list");
  if (bbListEl) bbListEl.innerHTML = renderBbBreakdown(latest);
}

window.switchStressChartMode = function (mode, btn) {
  const te = state.biometrics[0]?.raw_payload?.telemetry_extra || {};
  const hasIntraday = Array.isArray(te.stress_series) && te.stress_series.length > 0;
  state.stressChartMode =
    mode === "breakdown7" ? "breakdown7" : mode === "intraday" && hasIntraday ? "intraday" : "trend14";
  setActiveChipGroup("data-stress-mode", state.stressChartMode);
  if (state.biometrics[0]) renderLabStressSlide(state.biometrics[0]);
  requestAnimationFrame(syncLabCarouselHeight);
};

function renderLabStressSlide(latest) {
  const te = latest?.raw_payload?.telemetry_extra || {};
  const sbData = te.stress_breakdown || {};
  const qualTr = translateStressQualifier(sbData.qualifier);
  const stressVal = latest.stress_avg != null ? Number(latest.stress_avg) : null;
  const sleepStress = latest.sleep_stress_avg != null ? Number(latest.sleep_stress_avg) : null;
  const stressStatus = stressVal == null ? "Veri yok" : stressVal <= 25 ? "Düşük" : stressVal <= 50 ? "Orta" : "Yüksek";

  const badge = document.getElementById("lab-stress-badge");
  if (badge) {
    badge.textContent = stressVal != null ? `${stressVal}/100 · ${qualTr}` : qualTr;
    badge.className = `badge mono ${stressVal == null ? "badge-info" : stressVal <= 35 ? "badge-ok" : stressVal <= 55 ? "badge-warn" : "badge-crit"}`;
  }

  const kpisEl = document.getElementById("lab-stress-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: "Günlük Ort",
        val: stressVal != null ? `${stressVal} / 100` : "--",
        sub: stressStatus,
        color: "#f59e0b",
      },
      {
        label: "Gece Uyku Stresi",
        val: sleepStress != null ? `${Math.round(sleepStress)} puan` : "--",
        sub: `Normal <${state.settings?.sleep_stress_threshold ?? 23}`,
        color: "#38bdf8",
      },
      {
        label: "Maks Stres",
        val: sbData.max_stress != null ? `${sbData.max_stress}` : "--",
        sub: qualTr,
        color: "#ef4444",
      },
    ]);
  }

  const maxLbl = document.getElementById("stress-max-label");
  if (maxLbl) maxLbl.textContent = `Maks Stres: ${sbData.max_stress ?? "--"} · ${qualTr}`;

  const rPct = sbData.rest_pct || 0;
  const lPct = sbData.low_pct || 0;
  const mPct = sbData.med_pct || 0;
  const hPct = sbData.high_pct || 0;
  const aPct = sbData.activity_pct || 0;
  const barEl = document.getElementById("stress-breakdown-bar");
  if (barEl) {
    barEl.innerHTML = `
      <div style="width:${rPct}%; background:#38bdf8;" title="Dinlenme"></div>
      <div style="width:${lPct}%; background:#34c78a;" title="Düşük Stres"></div>
      <div style="width:${mPct}%; background:#f59e0b;" title="Orta Stres"></div>
      <div style="width:${hPct}%; background:#ef4444;" title="Yüksek Stres"></div>
      <div style="width:${aPct}%; background:#a78bfa;" title="Aktivite"></div>
    `;
  }
  const legEl = document.getElementById("stress-breakdown-legend");
  if (legEl) {
    legEl.innerHTML = `
      <span>🔵 Dinlenme %${Math.round(rPct)}</span>
      <span>🟢 Düşük %${Math.round(lPct)}</span>
      <span>🟠 Orta %${Math.round(mPct)}</span>
      <span>🔴 Yüksek %${Math.round(hPct)}</span>
      <span>🟣 Aktivite %${Math.round(aPct)}</span>
    `;
  }

  const stressSeries = Array.isArray(te.stress_series) ? te.stress_series : [];
  const intradayBtn = document.getElementById("btn-stress-intraday");
  if (intradayBtn) intradayBtn.classList.toggle("hidden", stressSeries.length === 0);
  if (stressSeries.length === 0 && state.stressChartMode === "intraday") {
    state.stressChartMode = "trend14";
  }
  setActiveChipGroup("data-stress-mode", state.stressChartMode);

  if (state.stressChartMode === "intraday" && stressSeries.length > 0) {
    renderLabChart("labStress", "labStressChart", {
      type: "line",
      data: {
        labels: stressSeries.map((p) => p.time),
        datasets: [
          {
            label: "Canlı Stres",
            data: stressSeries.map((p) => p.stress),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245,158,11,0.16)",
            fill: true,
            tension: 0.3,
            pointRadius: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 9 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { min: 0, max: 100, ticks: { color: "#f59e0b" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  } else if (state.stressChartMode === "breakdown7") {
    const sbDays = [...state.biometrics]
      .filter((d) => d?.raw_payload?.telemetry_extra?.stress_breakdown?.rest_pct != null)
      .slice(0, 7)
      .reverse();
    const chartDays = sbDays.length ? sbDays : [...state.biometrics].slice(0, 7).reverse();
    renderLabChart("labStress", "labStressChart", {
      type: "bar",
      data: {
        labels: chartDays.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            label: "Dinlenme %",
            data: chartDays.map((d) => Math.round(Number(d?.raw_payload?.telemetry_extra?.stress_breakdown?.rest_pct ?? 0))),
            backgroundColor: "rgba(56,189,248,0.82)",
          },
          {
            label: "Düşük %",
            data: chartDays.map((d) => Math.round(Number(d?.raw_payload?.telemetry_extra?.stress_breakdown?.low_pct ?? 0))),
            backgroundColor: "rgba(52, 199, 138,0.82)",
          },
          {
            label: "Orta %",
            data: chartDays.map((d) => Math.round(Number(d?.raw_payload?.telemetry_extra?.stress_breakdown?.med_pct ?? 0))),
            backgroundColor: "rgba(245,158,11,0.85)",
          },
          {
            label: "Yüksek %",
            data: chartDays.map((d) => Math.round(Number(d?.raw_payload?.telemetry_extra?.stress_breakdown?.high_pct ?? 0))),
            backgroundColor: "rgba(239,68,68,0.85)",
          },
          {
            label: "Aktivite %",
            data: chartDays.map((d) => Math.round(Number(d?.raw_payload?.telemetry_extra?.stress_breakdown?.activity_pct ?? 0))),
            backgroundColor: "rgba(167,139,250,0.85)",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 10 } } },
        scales: {
          x: { stacked: true, ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { stacked: true, min: 0, max: 100, ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  } else {
    const last14 = [...state.biometrics].slice(0, 14).reverse();
    renderLabChart("labStress", "labStressChart", {
      type: "line",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            label: "Günlük Ort Stres",
            data: last14.map((d) => (d.stress_avg != null ? Number(d.stress_avg) : null)),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245,158,11,0.14)",
            fill: true,
            tension: 0.35,
            pointRadius: 2.5,
            spanGaps: true,
          },
          {
            label: "Gece Uyku Stresi",
            data: last14.map((d) => (d.sleep_stress_avg != null ? Number(d.sleep_stress_avg) : null)),
            borderColor: "#38bdf8",
            tension: 0.35,
            pointRadius: 2,
            spanGaps: true,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { min: 0, max: 100, ticks: { color: "#f59e0b" }, grid: { color: "rgba(148,163,184,0.08)" } },
        },
      },
    });
  }
}

function renderLabVo2Slide(latest) {
  const allBio = state.biometrics.length ? state.biometrics : [latest];
  const vo2Rec = allBio.find((r) => r && r.vo2_max != null) || latest;
  const vo2Val = vo2Rec?.vo2_max != null ? Number(vo2Rec.vo2_max) : null;
  const vo2Status = vo2Val == null ? "Veri yok" : vo2Val >= 52 ? "Üstün" : vo2Val >= 47 ? "Mükemmel" : vo2Val >= 42 ? "İyi" : vo2Val >= 35 ? "Orta" : "Zayıf";

  const badge = document.getElementById("lab-vo2-badge");
  if (badge) {
    badge.textContent = vo2Val != null ? `${String(vo2Val).replace(".", ",")} · ${vo2Status}` : "--";
    badge.className = `badge mono ${vo2Val == null ? "badge-info" : vo2Val >= 42 ? "badge-ok" : "badge-warn"}`;
  }

  const vo2Bands = [
    { label: "Zayıf", min: 25, max: 35, color: "#ef4444" },
    { label: "Orta", min: 35, max: 42, color: "#f59e0b" },
    { label: "İyi", min: 42, max: 47, color: "#34c78a" },
    { label: "Mükemmel", min: 47, max: 52, color: "#38bdf8" },
    { label: "Üstün", min: 52, max: 62, color: "#a78bfa" },
  ];
  let nextText = "";
  if (vo2Val != null) {
    const nextBand = vo2Bands.find((b) => vo2Val < b.max && b.max < 62);
    if (nextBand) {
      const targetBand = vo2Bands[vo2Bands.indexOf(nextBand) + 1];
      if (targetBand) {
        const diff = (targetBand.min - vo2Val).toFixed(1).replace(".", ",");
        nextText = `${targetBand.label} (${String(targetBand.min).replace(".", ",")}) seviyesine +${diff} puan kaldı.`;
      }
    } else {
      nextText = "En üst aerobik kapasite katmanındasın.";
    }
  }

  const scaleEl = document.getElementById("lab-vo2-scale");
  if (scaleEl) {
    scaleEl.innerHTML = renderSegmentedScale({
      title: "Aerobik kapasite · Sabit eşikler",
      currentLabel: vo2Val != null ? `${String(vo2Val).replace(".", ",")} ml/kg/dk · ${vo2Status}` : "--",
      bands: vo2Bands,
      value: vo2Val,
      nextTargetText: nextText,
    });
  }

  const cardioActs = (state.activities || []).filter(
    (a) => Number(a.distance_meters || 0) > 500 && Number(a.duration_seconds || 0) > 300 && Number(a.avg_hr || 0) > 50
  );
  const lastEf = cardioActs[0]
    ? (Number(cardioActs[0].distance_meters) / (Number(cardioActs[0].duration_seconds) / 60)) / Number(cardioActs[0].avg_hr)
    : null;

  const kpisEl = document.getElementById("lab-vo2-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: "Güncel VO₂",
        val: vo2Val != null ? String(vo2Val).replace(".", ",") : "--",
        sub: vo2Status,
        color: "#34c78a",
      },
      {
        label: "Son Güncelleme",
        val: vo2Val != null && vo2Rec?.log_date ? fmtDateDmy(vo2Rec.log_date) : "--",
        sub: isHcAccount() ? "Saat VO₂ max" : "Garmin MaxMet",
        color: "#38bdf8",
      },
      {
        label: "Aerobik Verimlilik",
        val: lastEf != null ? lastEf.toFixed(2) : "--",
        sub: cardioActs[0] ? cardioActs[0].activity_name : "Kardiyo bekleniyor",
        color: "#a78bfa",
      },
    ]);
  }

  const last30 = [...state.biometrics].slice(0, 30).reverse();
  const vo2Bounds = computePaddedBounds(last30.map((d) => d.vo2_max), 2, 20, 75);
  renderLabChart("labVo2", "labVo2Chart", {
    type: "line",
    data: {
      labels: last30.map((d) => String(d.log_date || "").slice(5)),
      datasets: [
        {
          label: "VO₂ Maks",
          data: last30.map((d) => (d.vo2_max != null ? Number(d.vo2_max) : null)),
          borderColor: "#10b981",
          backgroundColor: "rgba(16,185,129,0.14)",
          fill: true,
          tension: 0.3,
          pointRadius: 2.5,
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { ...vo2Bounds, ticks: { color: "#10b981" }, grid: { color: "rgba(148,163,184,0.08)" } },
      },
    },
  });
}

function renderLabEnduranceSlide(latest) {
  const allBio = state.biometrics.length ? state.biometrics : [latest];
  const endRec = allBio.find((r) => r && r.endurance_score != null) || latest;
  const endDetail =
    endRec?.raw_payload?.telemetry_extra?.endurance_detail ||
    latest?.raw_payload?.telemetry_extra?.endurance_detail ||
    null;
  const endVal = endRec?.endurance_score != null ? Number(endRec.endurance_score) : null;
  const limits = ["intermediate", "trained", "well_trained", "superior"].map(key => Number(endDetail?.limits?.[key]));
  const validLimits = limits.every((v, i) => Number.isFinite(v) && v > (i ? limits[i - 1] : 0));
  const [t1, t2, t3, t4] = validLimits ? limits : [5100, 5800, 6600, 7500];

  const endTier =
    endVal == null
      ? "Veri yok"
      : endVal >= t4
        ? "Elit"
        : endVal >= t3
          ? "Üstün"
          : endVal >= t2
            ? "İyi"
            : endVal >= t1
              ? "Ara"
              : "Başlangıç";

  const badge = document.getElementById("lab-endurance-badge");
  if (badge) {
    badge.textContent = endVal != null ? `${endVal.toLocaleString("tr-TR")} · ${endTier}` : "--";
    badge.className = `badge mono ${endVal == null ? "badge-info" : endVal >= t2 ? "badge-ok" : "badge-warn"}`;
  }

  const endBands = [
    { label: "Başlangıç", min: Math.max(0, t1 - 1600), max: t1, color: "#94a3b8" },
    { label: "Ara", min: t1, max: t2, color: "#38bdf8" },
    { label: "İyi", min: t2, max: t3, color: "#f97316" },
    { label: "Üstün", min: t3, max: t4, color: "#34c78a" },
    { label: "Elit", min: t4, max: t4 + 1300, color: "#a78bfa" },
  ];
  let nextText = "";
  if (endVal != null) {
    const idx = endBands.findIndex((b) => endVal < b.max);
    if (idx >= 0 && idx < endBands.length - 1) {
      const nextB = endBands[idx + 1];
      nextText = `${nextB.label} (${nextB.min.toLocaleString("tr-TR")}) seviyesine +${(nextB.min - endVal).toLocaleString("tr-TR")} puan kaldı.`;
    } else {
      nextText = "En yüksek dayanıklılık katmanındasın.";
    }
  }

  const scaleEl = document.getElementById("lab-endurance-scale");
  if (scaleEl) {
    scaleEl.innerHTML = renderSegmentedScale({
      title: validLimits ? "Cihaz eşikleri" : "Varsayılan eşikler",
      currentLabel: endVal != null ? `${endVal.toLocaleString("tr-TR")} · ${endTier}` : "--",
      bands: endBands,
      value: endVal,
      nextTargetText: nextText,
    });
  }

  const refMs = latest?.log_date ? new Date(`${latest.log_date}T23:59:59Z`).getTime() : Date.now();
  const acts14 = (state.activities || []).filter((a) => {
    const t = new Date(a.start_time_local).getTime();
    return Number.isFinite(t) && (refMs - t) / 86400000 <= 14;
  });
  const dist14Km = acts14.reduce((s, a) => s + Number(a.distance_meters || 0) / 1000, 0);
  const dur14Min = Math.round(acts14.reduce((s, a) => s + Number(a.duration_seconds || 0) / 60, 0));
  const teVals = acts14.map((a) => a.aerobic_te).filter((v) => v != null && Number(v) > 0).map(Number);
  const avgTe = teVals.length ? teVals.reduce((a, b) => a + b, 0) / teVals.length : null;

  const kpisEl = document.getElementById("lab-endurance-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: "Dayanıklılık",
        val: endVal != null ? endVal.toLocaleString("tr-TR") : "--",
        sub: endRec?.log_date ? `${endTier} · ${fmtDateDmy(endRec.log_date).slice(0, 5)}` : endTier,
        color: "#f97316",
      },
      {
        label: "14G Mesafe",
        val: `${dist14Km.toFixed(1).replace(".", ",")} km`,
        sub: `${acts14.length} seans · ${dur14Min} dk`,
        color: "#38bdf8",
      },
      {
        label: "Ort Aerobik TE",
        val: avgTe != null ? avgTe.toFixed(1) : "--",
        sub: "Son 14 gün seansları",
        color: "#34c78a",
      },
    ]);
  }

  const contribEl = document.getElementById("lab-endurance-contributors");
  if (contribEl) {
    let contribList = Array.isArray(endDetail?.contributors) && endDetail.contributors.length > 0 ? endDetail.contributors : null;
    let contribNote = "Garmin Endurance Score katkıları";

    if (!contribList && Array.isArray(state.activities) && state.activities.length > 0) {
      const actsWindow = state.activities.filter((a) => {
        const t = new Date(a.start_time_local).getTime();
        return Number.isFinite(t) && (refMs - t) / 86400000 <= 30;
      });
      const pool = actsWindow.length ? actsWindow : state.activities;
      const typeLabels = {
        walking: "Yürüyüş",
        running: "Koşu",
        strength_training: "Kuvvet / Dambıl",
        cycling: "Bisiklet",
        hiking: "Doğa Yürüyüşü",
      };
      const buckets = {};
      let totalW = 0;
      for (const a of pool) {
        const lbl = typeLabels[a.activity_type] || "Diğer Aktiviteler";
        const w = Number(a.training_load) > 0 ? Number(a.training_load) : Math.max(10, Math.round(Number(a.duration_seconds || 0) / 60));
        buckets[lbl] = (buckets[lbl] || 0) + w;
        totalW += w;
      }
      if (totalW > 0) {
        contribList = Object.entries(buckets)
          .map(([label, w]) => ({ label, pct: Number(((w / totalW) * 100).toFixed(1)) }))
          .sort((a, b) => b.pct - a.pct);
        contribNote = `Son ${actsWindow.length ? "30 günlük" : "kayıtlı"} antrenmanlardan tahmin · Yük yoksa süre kullanılır`;
      }
    }

    if (contribList?.length) {
      const barColors = ["#f97316", "#38bdf8", "#34c78a", "#a78bfa", "#f59e0b"];
      contribEl.innerHTML = `
        <div class="lab-contrib-box">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <strong style="font-size:12.5px;">Aktivite Katkı Dağılımı</strong>
            <span class="card-sub">${escapeHtml(contribNote)}</span>
          </div>
          ${contribList
            .map((c, idx) => {
              const col = barColors[idx % barColors.length];
              return `
              <div>
                <div class="bar-row-head"><span>${escapeHtml(c.label)}</span><strong class="mono" style="color:${col};">%${Math.round(Number(c.pct))}</strong></div>
                <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, Math.max(4, Math.round(Number(c.pct))))}%; background:${col};"></div></div>
              </div>`;
            })
            .join("")}
        </div>`;
    } else {
      contribEl.innerHTML = "";
    }
  }

  const last30 = [...state.biometrics].slice(0, 30).reverse();
  const endBounds = computePaddedBounds(last30.map((d) => d.endurance_score), 250, 2500, 10000);
  renderLabChart("labEndurance", "labEnduranceChart", {
    type: "line",
    data: {
      labels: last30.map((d) => String(d.log_date || "").slice(5)),
      datasets: [
        {
          label: "Dayanıklılık Puanı",
          data: last30.map((d) => d.endurance_score),
          borderColor: "#f97316",
          backgroundColor: "rgba(249,115,22,0.14)",
          fill: true,
          tension: 0.3,
          pointRadius: 2.5,
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { ...endBounds, ticks: { color: "#f97316" }, grid: { color: "rgba(148,163,184,0.08)" } },
      },
    },
  });
}

function renderLabFitAgeSlide(latest) {
  const s = state.settings || {};
  const allBio = state.biometrics.length ? state.biometrics : [latest];
  const fitRec =
    allBio.find(
      (r) =>
        r &&
        (r.raw_payload?.telemetry_extra?.fitness_age_detail?.current_age != null ||
          r.raw_payload?.telemetry_extra?.fitness_age?.current_age != null ||
          r.fitness_age != null)
    ) || latest;
  const fa = fitRec?.raw_payload?.telemetry_extra?.fitness_age_detail || fitRec?.raw_payload?.telemetry_extra?.fitness_age || {};
  const fitAge = fa.current_age ?? fitRec?.fitness_age ?? null;
  const chronoAge = Number(fa.chronological_age ?? (s.birth_year ? new Date().getFullYear() - Number(s.birth_year) : NaN));
  const chronoKnown = Number.isFinite(chronoAge);
  const achAge = fa.achievable_age ?? null;
  const diff = fitAge != null && chronoKnown ? Number((chronoAge - Number(fitAge)).toFixed(1)) : null;

  const badge = document.getElementById("lab-fitage-badge");
  if (badge) {
    badge.textContent =
      diff != null
        ? `${String(Math.abs(diff)).replace(".", ",")} yaş ${diff >= 0 ? "genç" : "yüksek"}`
        : "--";
    badge.className = `badge mono ${diff != null && diff >= 0 ? "badge-ok" : "badge-warn"}`;
  }

  const trioEl = document.getElementById("lab-fitage-trio");
  if (trioEl) {
    trioEl.innerHTML = renderMiniKpiBoxes([
      {
        label: "Gerçek Yaş",
        val: chronoKnown ? `${chronoAge} Yaş` : "—",
        sub: s.birth_year ? `Doğum ${s.birth_year}` : "Doğum tarihini ekle",
        color: "var(--text)",
      },
      {
        label: "Sağlık Yaşı",
        val: fitAge != null ? `${String(fitAge).replace(".", ",")} Yaş` : "--",
        sub: diff != null ? `${diff >= 0 ? "-" : "+"}${String(Math.abs(diff)).replace(".", ",")} yaş fark` : "--",
        color: "#34c78a",
      },
      {
        label: "Ulaşılabilir Hedef",
        val: achAge != null ? `${String(achAge).replace(".", ",")} Yaş` : "--",
        sub: achAge != null && fitAge != null ? `${String((Number(fitAge) - Number(achAge)).toFixed(1)).replace(".", ",")} yaş potansiyel` : "Hedef yaş",
        color: "#a78bfa",
      },
    ]);
  }

  const vigDays = fa.vigorous_days != null ? Number(fa.vigorous_days) : null;
  const vigTarget = Number(fa.vigorous_target ?? 3);
  const vigPct = vigDays != null ? Math.min(100, Math.round((vigDays / Math.max(1, vigTarget)) * 100)) : 0;
  const vigDaysPot = fa.components?.vigorousDaysAvg?.potential_age;

  const vigMin = fa.vigorous_minutes != null ? Number(fa.vigorous_minutes) : null;
  const vigMinTarget = Number(fa.vigorous_minutes_target ?? 75);
  const vigMinPot = fa.components?.vigorousMinutesAvg?.potential_age;
  const weeklyIntMin = state.biometrics
    .slice(0, 7)
    .reduce((sum, d) => sum + Number(d.moderate_intensity_minutes || 0) + 2 * Number(d.vigorous_intensity_minutes || 0), 0);
  const activeMinVal = vigMin != null ? vigMin : weeklyIntMin;
  const activeMinTarget = vigMin != null ? vigMinTarget : 150;
  const activeMinPct = Math.min(100, Math.round((activeMinVal / Math.max(1, activeMinTarget)) * 100));

  const rhrVal = fa.rhr_value != null ? Number(fa.rhr_value) : (latest.rhr != null ? Number(latest.rhr) : null);
  const baseRhr = Number(s.base_rhr ?? 46);
  const rhrTarget = fa.rhr_target != null ? Number(fa.rhr_target) : baseRhr;
  const rhrPct = rhrVal != null ? Math.max(25, Math.min(100, Math.round(((70 - rhrVal) / Math.max(10, 70 - rhrTarget)) * 100))) : 50;

  const factorRows = [
    {
      label: "Yoğun Gün Ortalaması",
      right: `${vigDays != null ? String(vigDays).replace(".", ",") : "--"} / ${vigTarget} gün${vigDaysPot != null ? ` · Potansiyel ${String(Number(vigDaysPot).toFixed(1)).replace(".", ",")}` : ""}`,
      pct: vigPct,
      color: "#a78bfa",
    },
    {
      label: vigMin != null ? "Haftalık Yoğun Dakika" : "Son 7 kayıtta yoğunluk dakikası",
      right: `${activeMinVal} / ${activeMinTarget} dk${vigMinPot != null ? ` · Potansiyel ${String(Number(vigMinPot).toFixed(1)).replace(".", ",")}` : ""}`,
      pct: activeMinPct,
      color: "#38bdf8",
    },
    {
      label: "Dinlenik Nabız Katkısı",
      right: `${rhrVal != null ? `${rhrVal} bpm` : "--"} (${fa.rhr_target != null ? `Hedef ≤${rhrTarget}` : `Baz ${baseRhr}`})`,
      pct: rhrPct,
      color: "#34c78a",
    },
  ];

  if (fa.body_fat_value != null) {
    const bfVal = Number(fa.body_fat_value);
    const bfTarget = fa.body_fat_target != null ? Number(fa.body_fat_target) : 17;
    const bfPot = fa.components?.bodyFat?.potential_age;
    const bfPct = Math.max(18, Math.min(100, Math.round((bfTarget / Math.max(5, bfVal)) * 100)));
    factorRows.push({
      label: "Vücut Yağ Oranı",
      right: `%${String(bfVal).replace(".", ",")} → Hedef %${String(bfTarget).replace(".", ",")}${bfPot != null ? ` · Potansiyel ${String(Number(bfPot).toFixed(1)).replace(".", ",")}` : ""}`,
      pct: bfPct,
      color: "#f59e0b",
    });
  }

  if (fa.bmi_value != null) {
    const bmiVal = Number(fa.bmi_value);
    const bmiTarget = fa.bmi_target != null ? Number(fa.bmi_target) : 22.5;
    const bmiPot = fa.components?.bmi?.potential_age;
    const bmiPct = Math.max(20, Math.min(100, Math.round((bmiTarget / Math.max(12, bmiVal)) * 100)));
    factorRows.push({
      label: "Vücut Kitle İndeksi (VKİ)",
      right: `${String(bmiVal).replace(".", ",")} → Hedef ${String(bmiTarget).replace(".", ",")}${bmiPot != null ? ` · Potansiyel ${String(Number(bmiPot).toFixed(1)).replace(".", ",")}` : ""}`,
      pct: bmiPct,
      color: "#06b6d4",
    });
  }

  const factorsEl = document.getElementById("lab-fitage-factors");
  if (factorsEl) {
    factorsEl.innerHTML = factorRows
      .map(
        (fr) => `
      <div>
        <div class="bar-row-head"><span>${escapeHtml(fr.label)}</span><strong class="mono" style="color:${fr.color};">${escapeHtml(fr.right)}</strong></div>
        <div class="bar-track"><div class="bar-fill" style="width:${fr.pct}%; background:${fr.color};"></div></div>
      </div>`
      )
      .join("");
  }

  const last30 = [...state.biometrics].slice(0, 30).reverse();
  const ageSeries = last30.map((d) => {
    const raw =
      d.raw_payload?.telemetry_extra?.fitness_age_detail?.current_age ??
      d.raw_payload?.telemetry_extra?.fitness_age?.current_age ??
      d.fitness_age ??
      null;
    return raw != null ? Number(raw) : null;
  });
  const ageBounds = computePaddedBounds(ageSeries, 1.5, 18, 80);
  renderLabChart("labFitAge", "labFitAgeChart", {
    type: "line",
    data: {
      labels: last30.map((d) => String(d.log_date || "").slice(5)),
      datasets: [
        {
          label: "Sağlık Yaşı",
          data: ageSeries,
          borderColor: "#0d9488",
          backgroundColor: "rgba(13,148,136,0.16)",
          fill: true,
          tension: 0.3,
          pointRadius: 2.5,
          spanGaps: true,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { ...ageBounds, ticks: { color: "#2dd4bf" }, grid: { color: "rgba(148,163,184,0.08)" } },
      },
    },
  });
}

function renderLabRespSpo2Slide(latest) {
  const s = state.settings || {};
  const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(s, state.biometrics) || {};
  const hasResp = caps.respiration !== false;
  const allBio = Array.isArray(state.biometrics) && state.biometrics.length ? state.biometrics : [latest];
  const spo2Rec =
    latest && (latest.spo2_avg != null || latest.sleep_respiration_avg != null)
      ? latest
      : allBio.find((r) => r && (r.spo2_avg != null || r.sleep_respiration_avg != null)) || latest;
  const dateTag = spo2Rec?.log_date && spo2Rec.log_date !== latest?.log_date ? ` · ${fmtDateDmy(spo2Rec.log_date).slice(0, 5)}` : "";

  const titleEl = document.getElementById("lab-resp-title");
  const subEl = document.getElementById("lab-resp-sub");
  if (titleEl) titleEl.textContent = hasResp ? "Solunum Hızı & Pulse Ox (SpO₂)" : "Gece Pulse Ox (SpO₂)";
  if (subEl) {
    subEl.textContent = hasResp
      ? "Gece/gündüz solunum hızı, kan oksijeni ve deri sıcaklığı sapması"
      : "14 günlük gece kan oksijeni (SpO₂) ortalaması ve en düşük değer";
  }

  const te = spo2Rec?.raw_payload?.telemetry_extra || {};
  const wr = te.waking_respiration || {};
  const spo2Avg = spo2Rec?.spo2_avg != null ? Number(spo2Rec.spo2_avg) : null;
  const spo2Min = spo2Rec?.spo2_min != null ? Number(spo2Rec.spo2_min) : null;
  const spo2Warn = Number(s.spo2_warn_threshold ?? 91);
  const respWarn = Number(s.resp_warn_threshold ?? 18);
  const spo2Status = spo2Avg == null ? "Veri yok" : spo2Avg >= 94 ? "Normal" : spo2Avg > spo2Warn ? "İyi" : "Dikkat";

  const badge = document.getElementById("lab-resp-badge");
  if (badge) {
    badge.textContent = spo2Avg != null ? `SpO₂ %${Math.round(spo2Avg)} · ${spo2Status}${dateTag}` : spo2Status;
    badge.className = `badge mono ${spo2Status === "Normal" || spo2Status === "İyi" ? "badge-ok" : "badge-warn"}`;
  }

  const kpisEl = document.getElementById("lab-resp-kpis");
  if (kpisEl) {
    const boxes = [
      {
        label: "Ort SpO₂ (Oksijen)",
        val: spo2Avg != null ? `%${Math.round(spo2Avg)}` : "--",
        sub: `${spo2Status}${dateTag}`,
        color: "#06b6d4",
      },
      {
        label: "En Düşük SpO₂",
        val: spo2Min != null ? `%${Math.round(spo2Min)}` : "--",
        sub: `Eşik >%${spo2Warn}`,
        color: spo2Min != null && spo2Min <= spo2Warn ? "#f59e0b" : "#38bdf8",
      },
    ];
    if (hasResp) {
      boxes.push(
        {
          label: "Gece Solunumu",
          val: spo2Rec?.sleep_respiration_avg != null ? `${String(spo2Rec.sleep_respiration_avg).replace(".", ",")} dk⁻¹` : "--",
          sub: `Normal <${respWarn} nefes/dk`,
          color: "#34c78a",
        },
        {
          label: "Gündüz Solunumu",
          val: wr.avg != null ? `${wr.avg} nefes/dk` : "--",
          sub: wr.min != null && wr.max != null ? `Aralık ${wr.min}–${wr.max} · Son ${wr.latest ?? "--"}` : "Gün içi ölçüm",
          color: "#a78bfa",
        }
      );
    }
    kpisEl.innerHTML = renderMiniKpiBoxes(boxes);
  }

  const tempEl = document.getElementById("lab-resp-temp-note");
  if (tempEl) {
    const tempRec = caps.skin_temp === false ? null : (state.biometrics || []).find((d) => d && d.skin_temp_deviation != null);
    if (tempRec) {
      const tv = Number(tempRec.skin_temp_deviation);
      const isToday = tempRec.log_date === latest.log_date;
      tempEl.textContent = `🌡️ Gece Deri Sıcaklığı Sapması: ${tv >= 0 ? "+" : ""}${String(tv).replace(".", ",")}°C${isToday ? "" : ` (${fmtDateDmy(tempRec.log_date).slice(0, 5)} kaydı)`}`;
      tempEl.classList.remove("hidden");
    } else {
      tempEl.textContent = "";
      tempEl.classList.add("hidden");
    }
  }

  const last14 = [...state.biometrics].slice(0, 14).reverse();
  const datasets = [
    {
      label: "Ort SpO₂ (%)",
      data: last14.map((d) => (d.spo2_avg != null ? Number(d.spo2_avg) : null)),
      borderColor: "#06b6d4",
      backgroundColor: "rgba(6,182,212,0.14)",
      fill: true,
      tension: 0.35,
      pointRadius: 2.5,
      spanGaps: true,
      yAxisID: "y",
    },
  ];
  if (hasResp) {
    datasets.push({
      label: "Gece Solunum (dk⁻¹)",
      data: last14.map((d) => (d.sleep_respiration_avg != null ? Number(d.sleep_respiration_avg) : null)),
      borderColor: "#a78bfa",
      tension: 0.35,
      pointRadius: 2.5,
      spanGaps: true,
      yAxisID: "y1",
    });
  } else {
    datasets.push(
      {
        label: "En Düşük SpO₂ (%)",
        data: last14.map((d) => (d.spo2_min != null ? Number(d.spo2_min) : null)),
        borderColor: "#d4943a",
        borderDash: [3, 3],
        tension: 0.3,
        pointRadius: 2.5,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: `Uyarı Eşiği (%${spo2Warn})`,
        data: last14.map(() => spo2Warn),
        borderColor: "rgba(204,88,76,0.5)",
        borderDash: [4, 4],
        pointRadius: 0,
        borderWidth: 1,
        yAxisID: "y",
      }
    );
  }
  renderLabChart("labRespSpo2", "labRespSpo2Chart", {
    type: "line",
    data: {
      labels: last14.map((d) => String(d.log_date || "").slice(5)),
      datasets,
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
      scales: {
        x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { position: "left", min: 85, max: 100, ticks: { color: "#06b6d4" }, grid: { color: "rgba(148,163,184,0.08)" } },
        y1: { display: hasResp, position: "right", min: 11, max: 22, ticks: { color: "#a78bfa" }, grid: { drawOnChartArea: false } },
      },
    },
  });
}

window.switchMoveDay = function (dayMode, btn) {
  state.moveDayMode = dayMode === "yesterday" ? "yesterday" : "today";
  setActiveChipGroup("data-move-day", state.moveDayMode);
  renderMeasureDetail();
};

window.switchMoveChartMode = function (mode, btn) {
  state.moveChartMode = mode === "floors" ? "floors" : "steps";
  setActiveChipGroup("data-move-chart", state.moveChartMode);
  renderMeasureDetail();
};

function renderLabMoveSlide(latest, rows) {
  const todayRec = latest;
  const yesterday = shiftIsoDate(latest.log_date || getIstanbulTodayIso(), -1);
  const yestRec = rows.find(r => r.log_date === yesterday);
  const live = !latest.log_date || latest.log_date === getIstanbulTodayIso();
  const todayLabel = live ? "Bugün" : fmtDateDmy(latest.log_date);
  const prevLabel = live ? "Dün" : fmtDateDmy(yesterday);
  document.querySelector('#measure-content [data-move-day="today"]').textContent = live ? "Bugün (Anlık)" : todayLabel;
  if (!yestRec && state.moveDayMode === "yesterday") {
    state.moveDayMode = "today";
  }
  const yestChip = document.querySelector('#measure-content [data-move-day="yesterday"]');
  if (yestChip) {
    yestChip.textContent = live ? "Dünün Kapanışı" : prevLabel;
    yestChip.disabled = !yestRec;
    yestChip.style.opacity = yestRec ? "" : "0.45";
  }
  setActiveChipGroup("data-move-day", state.moveDayMode);

  const rec = state.moveDayMode === "yesterday" && yestRec ? yestRec : todayRec;
  const te = rec?.raw_payload?.telemetry_extra || {};
  const met = te.metabolism || {};
  const fl = te.floors || {};

  const steps = rec.steps == null ? null : Number(rec.steps);
  const stepGoal = live && rec === todayRec ? getUserGoals().steps : getUserGoals().stepsBase;
  const stepPct = Math.round((steps / stepGoal) * 100);
  const remSteps = Math.max(0, stepGoal - steps);
  const activeKcal = rec.active_kilocalories ?? met.active_kcal ?? null;
  const totalKcal =
    met.total_kcal ??
    (activeKcal != null && !window.VitalArcFresh?.active() ? Number(activeKcal) + Number(met.bmr_kcal || 1680) : null);

  const badge = document.getElementById("lab-move-badge");
  if (badge) {
    badge.textContent = `${rec.log_date ? fmtDateDmy(rec.log_date).slice(0, 5) : "--"} · ${steps == null ? "Adım yok" : "%"+stepPct}`;
    badge.className = `badge mono ${stepPct >= 100 ? "badge-ok" : "badge-info"}`;
  }

  const cmpEl = document.getElementById("lab-move-compare");
  if (cmpEl) {
    if (yestRec) {
      const tSteps = todayRec.steps == null ? null : Number(todayRec.steps);
      const ySteps = yestRec.steps == null ? null : Number(yestRec.steps);
      const vsPct = tSteps != null && ySteps > 0 ? Math.round((tSteps / ySteps) * 100) : null;
      const tMet = todayRec.raw_payload?.telemetry_extra?.metabolism || {};
      const yMet = yestRec.raw_payload?.telemetry_extra?.metabolism || {};
      const tKcal = tMet.total_kcal ?? "--";
      const yKcal = yMet.total_kcal ?? "--";
      cmpEl.innerHTML = `
        <span>⚡ ${todayLabel}: <strong class="mono">${tSteps?.toLocaleString("tr-TR") ?? "--"}</strong> adım (${tKcal} kcal)</span>
        <span>👣 ${prevLabel}: <strong class="mono">${ySteps?.toLocaleString("tr-TR") ?? "--"}</strong> adım (${yKcal} kcal)${vsPct != null ? ` · ${live ? "Dünün" : "Önceki günün"} <strong class="mono">%${vsPct}</strong>'i` : ""}</span>`;
    } else {
      cmpEl.innerHTML = `<span>⚡ ${todayLabel}: <strong class="mono">${steps?.toLocaleString("tr-TR") ?? "--"}</strong> adım</span><span>${prevLabel} için kapanış verisi yok.</span>`;
    }
  }

  const activeMin = Number(met.active_min || 0);
  const highActMin = Number(met.highly_active_min || 0);
  const sedH = met.sedentary_min != null ? (Number(met.sedentary_min) / 60).toFixed(1).replace(".", ",") : "--";
  const modInt = Number(rec.moderate_intensity_minutes || 0);
  const vigInt = Number(rec.vigorous_intensity_minutes || 0);

  const caps = window.GarminProfile?.resolveEffectiveCapabilities?.(state.settings || {}, state.biometrics) || {};
  const hasFloors = caps.floors !== false;
  const floorsChartChip = document.querySelector('#measure-content [data-move-chart="floors"]');
  if (floorsChartChip) floorsChartChip.classList.toggle("hidden", !hasFloors);
  if (!hasFloors && state.moveChartMode === "floors") {
    state.moveChartMode = "steps";
  }

  const kpisEl = document.getElementById("lab-move-kpis");
  if (kpisEl) {
    kpisEl.innerHTML = renderMiniKpiBoxes([
      {
        label: `Adım & ${stepGoal.toLocaleString("tr-TR")} Hedef`,
        val: steps == null ? "--" : `${steps.toLocaleString("tr-TR")} (%${stepPct})`,
        sub: steps == null ? "Adım verisi yok" : remSteps > 0 ? `Hedefe ${remSteps.toLocaleString("tr-TR")} adım kaldı` : "Günlük hedef tamamlandı!",
        color: "#38bdf8",
      },
      {
        label: "Toplam Metabolizma",
        val: totalKcal != null ? `${Number(totalKcal).toLocaleString("tr-TR")} kcal` : "--",
        sub: `BMR ${met.bmr_kcal ?? "--"} + Aktif ${activeKcal ?? "--"} kcal`,
        color: "#34c78a",
      },
      ...(hasFloors
        ? [
            {
              label: "Çıkılan Kat & Rakım",
              val: `${fl.ascended ?? 0} / ${fl.goal ?? 10} Kat`,
              sub: `İniş ${fl.descended ?? 0} · +${fl.meters_up ?? 0} m · Rakım ${fl.altitude_m ?? "--"} m`,
              color: "#a78bfa",
            },
          ]
        : []),
      {
        label: "Hareket & Yoğunluk",
        val: `${activeMin} dk aktif`,
        sub: `Çok yoğun ${highActMin} dk · Sedanter ${sedH} sa · Yoğunluk ${modInt}+${vigInt} dk`,
        color: "#f59e0b",
      },
    ]);
  }

  const last14 = rows.slice(0, 14).reverse();
  const selDate = rec.log_date;
  setActiveChipGroup("data-move-chart", state.moveChartMode);

  if (state.moveChartMode === "floors") {
    renderLabChart("labMove", "labMoveChart", {
      type: "bar",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            type: "line",
            label: "Tırmanış (m)",
            order: 0,
            data: last14.map((d) => {
              const m = d.raw_payload?.telemetry_extra?.floors?.meters_up ?? null;
              return m != null ? Number(m) : null;
            }),
            borderColor: "#38bdf8",
            tension: 0.35,
            pointRadius: 2.5,
            spanGaps: true,
            yAxisID: "y1",
          },
          {
            type: "bar",
            label: "Çıkılan Kat",
            order: 1,
            data: last14.map((d) => {
              const asc = d.raw_payload?.telemetry_extra?.floors?.ascended ?? null;
              return asc != null ? Number(asc) : null;
            }),
            backgroundColor: last14.map((d) => (d.log_date === selDate ? "rgba(52, 199, 138,0.75)" : "rgba(167,139,250,0.52)")),
            borderColor: last14.map((d) => (d.log_date === selDate ? "#34c78a" : "#a78bfa")),
            borderWidth: 1,
            borderRadius: 5,
            yAxisID: "y",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { position: "left", beginAtZero: true, ticks: { color: "#a78bfa" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y1: { position: "right", beginAtZero: true, ticks: { color: "#38bdf8" }, grid: { drawOnChartArea: false } },
        },
      },
    });
  } else {
    renderLabChart("labMove", "labMoveChart", {
      type: "bar",
      data: {
        labels: last14.map((d) => String(d.log_date || "").slice(5)),
        datasets: [
          {
            type: "line",
            label: "Aktif kcal",
            order: 0,
            data: last14.map((d) => {
              const k = d.active_kilocalories ?? d.raw_payload?.telemetry_extra?.metabolism?.active_kcal ?? null;
              return k != null ? Number(k) : null;
            }),
            borderColor: "#f97316",
            tension: 0.35,
            pointRadius: 2.5,
            spanGaps: true,
            yAxisID: "y1",
          },
          {
            type: "bar",
            label: "Adım",
            order: 1,
            data: last14.map((d) => (d.steps != null ? Number(d.steps) : null)),
            backgroundColor: last14.map((d) => (d.log_date === selDate ? "rgba(52, 199, 138,0.75)" : "rgba(56,189,248,0.4)")),
            borderColor: last14.map((d) => (d.log_date === selDate ? "#34c78a" : "#38bdf8")),
            borderWidth: 1,
            borderRadius: 5,
            yAxisID: "y",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#cbd5e1", boxWidth: 12 } } },
        scales: {
          x: { ticks: { color: "#94a3b8", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.08)" } },
          y: { position: "left", ticks: { color: "#38bdf8" }, grid: { color: "rgba(148,163,184,0.08)" } },
          y1: { position: "right", ticks: { color: "#f97316" }, grid: { drawOnChartArea: false } },
        },
      },
    });
  }
}

function renderDeepTelemetry(latest) {
  if (!latest) return;
  renderLabSleepSlide(latest);
  renderLabHrvSlide(latest);
  renderLabBbSlide(latest);
  renderLabStressSlide(latest);
  renderLabRespSpo2Slide(latest);
  renderMeasureDetail();
}

function syncTrendModeChips(caps) {
  const wrap = document.getElementById("lab-trend-chips");
  if (!wrap) return;
  const hcMode = caps && caps.hrv === false && caps.stress === false;
  const defs = hcMode
    ? [
        { mode: "readiness", label: "Hazırlık & Uyku" },
        { mode: "rhr_spo2", label: "RHR & SpO₂" },
        { mode: "steps_kcal", label: "Adım & Kalori" },
      ]
    : [
        { mode: "hrv", label: "HRV & RHR" },
        { mode: "readiness", label: "Hazırlık & Uyku" },
        { mode: "steps", label: "Adım & Stres" },
      ];
  if (!defs.some((d) => d.mode === state.trendMode)) {
    state.trendMode = defs[0].mode;
  }
  wrap.innerHTML = defs
    .map(
      (d) =>
        `<button class="chip${state.trendMode === d.mode ? " active" : ""}" data-trend-mode="${d.mode}" data-on-click="switchTrendMode('${d.mode}', this)">${d.label}</button>`
    )
    .join("");
}

window.switchTrendMode = function (mode, btn) {
  state.trendMode = mode;
  if (btn?.parentElement) {
    btn.parentElement.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
  }
  renderTrendChart();
  requestAnimationFrame(syncLabCarouselHeight);
};

function renderTrendChart() {
  const fresh = window.VitalArcFresh?.active();
  const last14 = fresh ? Array.from({length:14},(_,i)=>{
    const log_date = shiftIsoDate(getIstanbulTodayIso(),i-13);
    return state.biometrics.find(r=>r.log_date===log_date) || {log_date};
  }) : [...state.biometrics].slice(0, 14).reverse();
  const ctx = document.getElementById("hrvRhrChart");
  if (state.charts.trend) {
    state.charts.trend.destroy();
    state.charts.trend = null;
  }
  if (!ctx || typeof Chart === "undefined") return;

  let datasets = [];
  if (state.trendMode === "hrv") {
    datasets = [
      {
        label: "Kalp Dengesi · HRV (puan)",
        data: last14.map((d) => d.hrv_nightly_avg),
        borderColor: "#34c78a",
        backgroundColor: "rgba(52, 199, 138,0.14)",
        tension: 0.35,
        fill: true,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: "Dinlenik Nabız (atım/dk)",
        data: last14.map((d) => d.rhr),
        borderColor: "#38bdf8",
        tension: 0.35,
        spanGaps: true,
        yAxisID: "y1",
      },
    ];
  } else if (state.trendMode === "rhr_spo2") {
    datasets = [
      {
        label: "Dinlenik Nabız (bpm)",
        data: last14.map((d) => d.rhr),
        borderColor: "#f43f5e",
        backgroundColor: "rgba(244, 63, 94,0.12)",
        tension: 0.35,
        fill: true,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: "Gece SpO₂ (%)",
        data: last14.map((d) => d.spo2_avg),
        borderColor: "#38bdf8",
        tension: 0.35,
        spanGaps: true,
        yAxisID: "y1",
      },
    ];
  } else if (state.trendMode === "steps_kcal") {
    datasets = [
      {
        label: "Günlük Adım",
        data: last14.map((d) => d.steps),
        borderColor: "#38bdf8",
        backgroundColor: "rgba(56,189,248,0.14)",
        tension: 0.35,
        fill: true,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: "Aktif Kalori (kcal)",
        data: last14.map((d) => d.active_kilocalories),
        borderColor: "#d4943a",
        tension: 0.35,
        spanGaps: true,
        yAxisID: "y1",
      },
    ];
  } else if (state.trendMode === "readiness") {
    datasets = [
      {
        label: "Sabah Hazırlık",
        data: last14.map((d) => d.readiness_score),
        borderColor: "#34c78a",
        backgroundColor: "rgba(52, 199, 138,0.14)",
        tension: 0.35,
        fill: true,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: "Uyku Skoru",
        data: last14.map((d) => d.sleep_score),
        borderColor: "#a78bfa",
        tension: 0.35,
        spanGaps: true,
        yAxisID: "y",
      },
    ];
  } else {
    datasets = [
      {
        label: "Günlük Adım",
        data: last14.map((d) => d.steps),
        borderColor: "#38bdf8",
        backgroundColor: "rgba(56,189,248,0.14)",
        tension: 0.35,
        fill: true,
        spanGaps: true,
        yAxisID: "y",
      },
      {
        label: "Uyku Stresi",
        data: last14.map((d) => d.sleep_stress_avg),
        borderColor: "#f59e0b",
        tension: 0.35,
        spanGaps: true,
        yAxisID: "y1",
      },
    ];
  }

  if (fresh) datasets.forEach(dataset => {
    dataset.spanGaps = false;
    dataset.label = dataset.label.replace("HRV (puan)", "HRV (ms)");
  });
  state.charts.trend = new Chart(ctx, {
    type: "line",
    data: { labels: last14.map((d) => String(d.log_date || "").slice(5)), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#cbd5e1" } } },
      scales: {
        x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } },
        y: { position: "left", ticks: { color: "#34c78a" }, grid: { color: "rgba(148,163,184,0.08)" } },
        y1: {
          display: state.trendMode !== "readiness",
          position: "right",
          ticks: { color: "#38bdf8" },
          grid: { drawOnChartArea: false },
        },
      },
    },
  });
}

function renderDualAnatomySvg(heatmap, mode = "load") {
  const hm = heatmap || {};
  const isRecovery = mode === "recovery";
  const col = (v) => {
    const n = Number(v);
    if (isRecovery) {
      if (!Number.isFinite(n)) return "#252722";
      if (n >= 85) return "#5ba87d";
      if (n >= 55) return "#d4943a";
      return "#cc584c";
    }
    if (!n) return "#252722";
    if (n >= 85) return "#cc584c";
    if (n >= 60) return "#d4943a";
    return "#5ba87d";
  };
  const clickAttr = (name) => `data-on-click="selectMuscle('${escapeHtml(name)}', ${Number(hm[name]) || 0}, '${isRecovery ? "recovery" : "load"}')"`;
  if (window.VitalArcFresh?.active()) {
    const part = (name,d) => `<path class="muscle-part" ${clickAttr(name)} fill="${col(hm[name])}" d="${d}"><title>${name}</title></path>`;
    const half = back =>
      part("Omuz","M52 46 Q36 45 34 64 L45 61 Q48 52 52 46Z")+
      part("Ön Kol","M34 65 L45 62 Q44 78 35 89 Q33 102 22 118 L17 116 Q20 99 27 87Z")+
      (back ? part("Sırt","M69 40 L54 46 Q42 60 50 72 L58 93 L69 84Z")+
        part("Core","M69 86 L57 95 L53 110 Q62 108 69 115Z") :
        part("Göğüs","M54 47 L69 51 L69 69 Q58 76 48 65 Q48 55 54 47Z")+
        part("Core","M50 69 Q57 75 69 72 L69 116 L54 109 Q58 96 50 69Z"))+
      part("Bacak","M54 111 Q46 128 52 149 L55 161 Q49 174 59 199 L64 199 L65 164 L69 119 Q62 110 54 111Z");
    const side = back => {
      const paths = half(back);
      return `<svg width="128" height="202" viewBox="0 0 140 220" aria-label="${back?"Arka":"Ön"} anatomi">
        <text x="70" y="12" text-anchor="middle" fill="currentColor" font-size="10">${back?"ARKA":"ÖN"}</text>
        <path fill="currentColor" opacity=".35" d="M60 29Q58 16 70 16Q82 16 80 29L76 40L81 45L70 49L59 45L64 40Z M58 201H65V211H48Z M82 201H75V211H92Z"/>
        ${paths}<g transform="translate(140 0) scale(-1 1)">${paths}</g>
        <path stroke="currentColor" opacity=".35" fill="none" pointer-events="none" d="M55 161H65M75 161H85${back?"M55 52L68 65M85 52L72 65":"M60 74V104M80 74V104M60 83H80M60 94H80"}"/>
      </svg>`;
    };
    return '<div class="anatomy-svgs">'+side(false)+side(true)+'</div>';
  }
  return `
  <div class="anatomy-svgs">
    <svg width="128" height="202" viewBox="0 0 140 220" aria-label="Ön Anatomi">
      <text x="70" y="13" text-anchor="middle" fill="#7a7870" font-size="10" font-weight="600" letter-spacing="0.06em">ÖN</text>
      <circle cx="70" cy="30" r="11" fill="#2c2e29"/>
      <ellipse class="muscle-part" ${clickAttr("Omuz")} cx="38" cy="58" rx="13" ry="10" fill="${col(hm["Omuz"])}"/>
      <ellipse class="muscle-part" ${clickAttr("Omuz")} cx="102" cy="58" rx="13" ry="10" fill="${col(hm["Omuz"])}"/>
      <rect class="muscle-part" ${clickAttr("Göğüs")} x="49" y="50" width="20" height="24" rx="6" fill="${col(hm["Göğüs"])}"/>
      <rect class="muscle-part" ${clickAttr("Göğüs")} x="71" y="50" width="20" height="24" rx="6" fill="${col(hm["Göğüs"])}"/>
      <rect class="muscle-part" ${clickAttr("Ön Kol")} x="22" y="71" width="13" height="44" rx="6" fill="${col(hm["Ön Kol"])}"/>
      <rect class="muscle-part" ${clickAttr("Ön Kol")} x="105" y="71" width="13" height="44" rx="6" fill="${col(hm["Ön Kol"])}"/>
      <rect class="muscle-part" ${clickAttr("Core")} x="51" y="78" width="38" height="40" rx="8" fill="${col(hm["Core"])}"/>
      <rect class="muscle-part" ${clickAttr("Bacak")} x="48" y="123" width="19" height="82" rx="8" fill="${col(hm["Bacak"])}"/>
      <rect class="muscle-part" ${clickAttr("Bacak")} x="73" y="123" width="19" height="82" rx="8" fill="${col(hm["Bacak"])}"/>
    </svg>
    <svg width="128" height="202" viewBox="0 0 140 220" aria-label="Arka Anatomi">
      <text x="70" y="13" text-anchor="middle" fill="#7a7870" font-size="10" font-weight="600" letter-spacing="0.06em">ARKA</text>
      <circle cx="70" cy="30" r="11" fill="#2c2e29"/>
      <ellipse class="muscle-part" ${clickAttr("Omuz")} cx="38" cy="58" rx="13" ry="10" fill="${col(hm["Omuz"])}"/>
      <ellipse class="muscle-part" ${clickAttr("Omuz")} cx="102" cy="58" rx="13" ry="10" fill="${col(hm["Omuz"])}"/>
      <polygon class="muscle-part" ${clickAttr("Sırt")} points="48,50 92,50 84,92 56,92" fill="${col(hm["Sırt"])}"/>
      <rect class="muscle-part" ${clickAttr("Ön Kol")} x="22" y="71" width="13" height="44" rx="6" fill="${col(hm["Ön Kol"])}"/>
      <rect class="muscle-part" ${clickAttr("Ön Kol")} x="105" y="71" width="13" height="44" rx="6" fill="${col(hm["Ön Kol"])}"/>
      <rect class="muscle-part" ${clickAttr("Core")} x="54" y="95" width="32" height="24" rx="6" fill="${col(hm["Core"])}"/>
      <rect class="muscle-part" ${clickAttr("Bacak")} x="48" y="123" width="19" height="82" rx="8" fill="${col(hm["Bacak"])}"/>
      <rect class="muscle-part" ${clickAttr("Bacak")} x="73" y="123" width="19" height="82" rx="8" fill="${col(hm["Bacak"])}"/>
    </svg>
  </div>`;
}

window.selectMuscle = function (name, val, mode = "load") {
  if (mode === "recovery") {
    const target = document.querySelector(".fs-plan-map output");
    if (window.VitalArcFresh?.active() && target) {
      target.textContent = name + " · " + (target.dataset.known.split("|").includes(name) ? "%" + val : "Kayıt yok");
      return;
    }
    const el = document.getElementById("wk-plan-recovery-badge");
    if (el) el.textContent = `${name}: %${val} hazır`;
    return;
  }
  const badge = document.getElementById("selected-muscle-badge");
  if (badge) badge.textContent = `${name}: %${val} yük`;
};

const ACTIVITY_FALLBACK_COLORS = ["#5b9bd5", "#5ba87d", "#d4943a", "#968fd8", "#cc584c", "#4ea8b8"];

const ACTIVITY_TYPE_META = {
  strength_training: { group: "strength", label: "Kuvvet", color: "#5ba87d" },
  walking: { group: "walk", label: "Yürüyüş", color: "#5b9bd5" },
  running: { group: "run", label: "Koşu", color: "#5ba87d" },
  indoor_rowing: { group: "rowing", label: "Kürek", color: "#d4943a" },
  rowing: { group: "rowing", label: "Kürek", color: "#d4943a" },
  meditation: { group: "mindful", label: "Meditasyon", color: "#968fd8" },
  breathwork: { group: "mindful", label: "Nefes", color: "#968fd8" },
  yoga: { group: "mindful", label: "Yoga", color: "#968fd8" },
  cycling: { group: "cycling", label: "Bisiklet", color: "#cc584c" },
  indoor_cycling: { group: "cycling", label: "Bisiklet", color: "#cc584c" },
  swimming: { group: "swim", label: "Yüzme", color: "#4ea8b8" },
  lap_swimming: { group: "swim", label: "Yüzme", color: "#4ea8b8" },
  open_water_swimming: { group: "swim", label: "Yüzme", color: "#4ea8b8" },
  hiking: { group: "walk", label: "Doğa Yürüyüşü", color: "#7cc49b" },
  elliptical: { group: "run", label: "Eliptik", color: "#d4943a" },
  hiit: { group: "strength", label: "HIIT", color: "#cc584c" },
  cardio: { group: "run", label: "Kardiyo", color: "#d4943a" },
};

// v223 — Antrenmanın geldiği cihaz/uygulama rozeti (activities.source_app). Boşsa rozet gösterilmez.
const ACTIVITY_SOURCE_LABELS = {
  garmin: "Garmin",
  manual: "Elle",
  "com.garmin.android.apps.connectmobile": "Garmin",
  "com.sec.android.app.shealth": "Samsung",
  "com.samsung.android.shealth": "Samsung",
  "com.fitbit.FitbitMobile": "Fitbit",
  "com.google.android.apps.fitness": "Google Fit",
  "com.google.android.apps.healthdata": "Pixel",
  "com.huawei.health": "Huawei",
  "com.xiaomi.wearable": "Xiaomi",
  "com.mi.health": "Xiaomi",
  "com.strava": "Strava",
  "Health Connect": "Health Connect",
};
function activitySourceLabel(src) {
  const key = String(src || "").trim();
  if (!key) return null;
  if (ACTIVITY_SOURCE_LABELS[key]) return ACTIVITY_SOURCE_LABELS[key];
  const last = key.split(".").pop() || key;
  return last.charAt(0).toUpperCase() + last.slice(1, 20);
}
function activitySourceBadgeHtml(a) {
  const lbl = activitySourceLabel(a?.source_app);
  return lbl ? `<span class="wk-src-badge mono" title="Kaynak: ${escapeHtml(String(a.source_app))}">${escapeHtml(lbl)}</span>` : "";
}

function getActivityTypeMeta(type) {
  const key = String(type || "other").toLowerCase();
  if (ACTIVITY_TYPE_META[key]) return ACTIVITY_TYPE_META[key];
  const fallback = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return {
    group: "other",
    label: fallback || "Diğer",
    color: ACTIVITY_FALLBACK_COLORS[hash % ACTIVITY_FALLBACK_COLORS.length],
  };
}

function getActivityTypeSvg(type) {
  const grp = getActivityTypeMeta(type).group;
  if (grp === "strength") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M3 9v6"/><path d="M21 9v6"/><path d="M6.5 12h11"/></svg>`;
  }
  if (grp === "rowing") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 17c2.5-1.5 5-1.5 7.5 0s5 1.5 7.5 0 4-1.5 5 0"/><path d="m7 14 7-9"/><path d="m12 6 3 2"/><circle cx="16.5" cy="4.5" r="1.5"/></svg>`;
  }
  if (grp === "mindful") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20c4.4 0 8-3.6 8-8 0-3.2-2-6.2-5-7.4-.9 1.6-2.4 2.8-3 5.4-.6-2.6-2.1-3.8-3-5.4-3 1.2-5 4.2-5 7.4 0 4.4 3.6 8 8 8Z"/></svg>`;
  }
  if (grp === "cycling") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="18.5" cy="17.5" r="3.5"/><path d="M15 6a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm-3 11.5V14l-3-3 4-3 2 3h2"/></svg>`;
  }
  if (grp === "swim") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"/><path d="m7 14 3.5-4.5L15 12l2.5-2.5"/><circle cx="16" cy="6" r="1.5"/></svg>`;
  }
  if (grp === "walk" || grp === "run") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="13" cy="5" r="1.8"/><path d="m9 20 2-6 3 2v4"/><path d="m7 12 3-3 3 1 3 3"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
}

function isMindfulActivity(type) {
  const key = String(type || "").toLowerCase();
  return key === "meditation" || key === "breathwork" || key === "yoga";
}

function getWorkoutSportMode(act) {
  const key = String(act?.activity_type || "").toLowerCase();
  if (isMindfulActivity(key)) return "mindful";
  if (key === "strength_training") return "strength";
  if (key === "indoor_rowing" || key === "rowing") return "rowing";
  return "cardio";
}

function fmtRowingSplit500(durSec, distM) {
  const sec = Number(durSec || 0);
  const meters = Number(distM || 0);
  if (sec <= 0 || meters < 100) return null;
  const splitSec = Math.round(sec / (meters / 500));
  const m = Math.floor(splitSec / 60);
  const s = splitSec % 60;
  return `${m}:${String(s).padStart(2, "0")} /500m`;
}

function fmtPaceMinKm(durSec, distM) {
  const sec = Number(durSec || 0);
  const meters = Number(distM || 0);
  if (sec <= 0 || meters < 200) return null;
  const paceSec = Math.round(sec / (meters / 1000));
  const m = Math.floor(paceSec / 60);
  const s = paceSec % 60;
  return `${m}:${String(s).padStart(2, "0")} /km`;
}

function getActivityTotalVolumeKg(act) {
  const sets = Array.isArray(act?.exercise_sets) ? act.exercise_sets : [];
  return Math.round(sets.reduce((sum, s) => sum + Number(s?.volume_kg || 0), 0));
}

function computeActiveZoneMinutes(act) {
  const zones = Array.isArray(act?.hr_zones) ? act.hr_zones : [];
  let sec = 0;
  for (const z of zones) {
    if (z?.zone === "Z2" || z?.zone === "Z3" || z?.zone === "Z4" || z?.zone === "Z5") {
      sec += Number(z.seconds || 0);
    }
  }
  if (sec > 0) return Math.round(sec / 60);
  if (!isMindfulActivity(act?.activity_type) && Number(act?.avg_hr || 0) >= 112) {
    return Math.round(Number(act?.duration_seconds || 0) / 60);
  }
  return 0;
}

function getIstanbulIsoForDate(isoStr) {
  if (!isoStr) return "";
  try {
    return IST_ISO_EN_FMT.format(new Date(isoStr));
  } catch (_) {
    return String(isoStr).slice(0, 10);
  }
}

function getIstanbulClockStr(isoStr) {
  if (!isoStr) return "--:--";
  try {
    return IST_CLOCK_TR_FMT.format(new Date(isoStr));
  } catch (_) {
    return String(isoStr).slice(11, 16) || "--:--";
  }
}

function shiftIsoDate(isoDate, deltaDays) {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function getMondayOfWeekIso(isoDate) {
  const dt = new Date(`${isoDate}T12:00:00Z`);
  const day = dt.getUTCDay();
  const offset = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + offset);
  return dt.toISOString().slice(0, 10);
}

function getIstanbulDateGroupLabel(isoStr, todayIso) {
  const d = getIstanbulIsoForDate(isoStr);
  if (!d) return "Daha önce";
  if (d === todayIso) return "Bugün";
  if (d === shiftIsoDate(todayIso, -1)) return "Dün";
  const weekStart = getMondayOfWeekIso(todayIso);
  if (d >= weekStart) return "Bu hafta";
  if (d >= shiftIsoDate(weekStart, -7)) return "Geçen hafta";
  return "Daha önce";
}

function getActivityCardMetrics(act, prevSame) {
  const mode = getWorkoutSportMode(act);
  const durMin = Math.max(1, Math.round(Number(act?.duration_seconds || 0) / 60));
  const distM = Number(act?.distance_meters || 0);
  const hrTxt = act?.avg_hr != null ? `${Math.round(Number(act.avg_hr))} bpm` : null;
  const loadTxt = act?.training_load != null ? `Yük ${Math.round(Number(act.training_load))}` : null;

  let primary = `${durMin} dk`;
  const subParts = [];
  let deltaText = "";
  let deltaGood = true;

  if (mode === "rowing") {
    primary = distM > 0 ? `${(distM / 1000).toFixed(2)} km` : `${durMin} dk`;
    const split = fmtRowingSplit500(act?.duration_seconds, distM);
    if (split) subParts.push(split);
    else subParts.push(`${durMin} dk`);
    if (hrTxt) subParts.push(hrTxt);
    if (prevSame && act?.duration_seconds && distM >= 100 && prevSame.distance_meters >= 100) {
      const curSp = Number(act.duration_seconds) / (distM / 500);
      const prevSp = Number(prevSame.duration_seconds) / (Number(prevSame.distance_meters) / 500);
      const diff = Math.round(curSp - prevSp);
      if (Math.abs(diff) >= 2) {
        deltaText = `${diff < 0 ? "↓" : "↑"} ${Math.abs(diff)} sn/500m`;
        deltaGood = diff < 0;
      }
    }
  } else if (mode === "strength") {
    const volKg = getActivityTotalVolumeKg(act);
    primary = volKg > 0 ? `${volKg.toLocaleString("tr-TR")} kg` : `${durMin} dk`;
    if (volKg > 0) subParts.push(`${durMin} dk`);
    if (hrTxt) subParts.push(hrTxt);
    if (loadTxt) subParts.push(loadTxt);
    if (prevSame && act?.avg_hr != null && prevSame.avg_hr != null) {
      const hrDiff = Math.round(Number(act.avg_hr) - Number(prevSame.avg_hr));
      if (Math.abs(hrDiff) >= 3) {
        deltaText = `${hrDiff < 0 ? "↓" : "↑"} ${Math.abs(hrDiff)} bpm`;
        deltaGood = hrDiff <= 0;
      }
    }
  } else if (mode === "mindful") {
    primary = `${durMin} dk`;
    if (hrTxt) subParts.push(`Ort. ${hrTxt}`);
    subParts.push("Zihin & nefes");
  } else {
    primary = distM > 0 ? `${(distM / 1000).toFixed(2)} km` : `${durMin} dk`;
    const pace = fmtPaceMinKm(act?.duration_seconds, distM);
    if (pace) subParts.push(pace);
    else subParts.push(`${durMin} dk`);
    if (hrTxt) subParts.push(hrTxt);
    if (prevSame && act?.avg_hr != null && prevSame.avg_hr != null) {
      const hrDiff = Math.round(Number(act.avg_hr) - Number(prevSame.avg_hr));
      if (Math.abs(hrDiff) >= 3) {
        deltaText = `${hrDiff < 0 ? "↓" : "↑"} ${Math.abs(hrDiff)} bpm`;
        deltaGood = hrDiff <= 0;
      }
    }
  }

  return {
    primary,
    sub: subParts.join(" · ") || `${durMin} dk`,
    deltaText,
    deltaGood,
  };
}

function getTrainingEffectLabel(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return "Veri yok";
  if (n < 1.0) return "Etki yok";
  if (n < 2.0) return "Hafif";
  if (n < 3.0) return "Koruyucu";
  if (n < 4.0) return "Geliştirici";
  return "Yüksek";
}

window.switchWorkoutSubTab = function (sub) {
  const valid = sub === "plan" || sub === "records" || sub === "history" ? sub : "overview";
  state.workoutSubTab = valid;
  document.querySelectorAll("#wk-sub-nav .wk-sub-btn").forEach((btn) => {
    const active = btn.getAttribute("data-wk-sub") === valid;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  ["overview", "history", "plan", "records"].forEach((key) => {
    document.getElementById(`wk-panel-${key}`)?.classList.toggle("hidden", key !== valid);
  });
  if (window.VitalArcFresh?.active()) return VitalArcSport.list(valid);
  if (valid === "overview") window.VitalArcWorkoutHub?.render?.();
};

window.toggleWorkoutAiExpand = function () {
  state.workoutAiExpanded = !state.workoutAiExpanded;
  const sumEl = document.getElementById("wk-ai-summary-text");
  const extraEl = document.getElementById("wk-ai-extra");
  const btn = document.getElementById("btn-wk-ai-expand");
  if (sumEl) sumEl.classList.toggle("is-clamped", !state.workoutAiExpanded);
  if (extraEl) extraEl.classList.toggle("hidden", !state.workoutAiExpanded);
  if (btn) btn.textContent = state.workoutAiExpanded ? "Daha az" : "Devamını gör";
};

window.filterActivities = function (mode, btn) {
  state.activityFilter = mode;
  if (btn?.parentElement) {
    btn.parentElement.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
  }
  renderWorkouts();
};

window.toggleActivityFilter = function (mode) {
  state.activityFilter = state.activityFilter === mode ? "ALL" : mode;
  renderWorkouts();
};

window.toggleActivityMixMode = function () {
  state.activityMixMode = state.activityMixMode === "duration" ? "count" : "duration";
  renderWorkouts();
};

function renderActivityFilterChips() {
  const wrap = document.getElementById("activity-filter-chips");
  if (!wrap) return;
  const counts = new Map();
  state.activities.forEach((a) => {
    const key = String(a.activity_type || "other");
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  if (state.activityFilter !== "ALL" && !counts.has(state.activityFilter)) {
    state.activityFilter = "ALL";
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const chips = [
    `<button type="button" class="chip ${state.activityFilter === "ALL" ? "active" : ""}" data-filter="ALL" data-on-click="filterActivities(this.dataset.filter, this)"><span>Tümü</span> <span class="chip-count mono">${state.activities.length}</span></button>`,
    ...sorted.map(([key, cnt]) => {
      const meta = getActivityTypeMeta(key);
      const active = state.activityFilter === key ? "active" : "";
      return `<button type="button" class="chip ${active}" data-filter="${escapeHtml(key)}" data-on-click="filterActivities(this.dataset.filter, this)"><span class="act-type-dot" style="background:${meta.color};"></span><span>${escapeHtml(meta.label)}</span> <span class="chip-count mono">${cnt}</span></button>`;
    }),
  ];
  wrap.innerHTML = chips.join("");
}

function renderWorkoutMixBar() {
  const bar = document.getElementById("wk-mix-bar");
  if (!bar) return;
  if (!state.activities.length) {
    bar.innerHTML = "";
    return;
  }
  const counts = new Map();
  state.activities.forEach((a) => {
    const key = String(a.activity_type || "other");
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const total = state.activities.length;
  const hasFilter = state.activityFilter !== "ALL" && counts.has(state.activityFilter);
  const segments = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([key, cnt]) => {
      const meta = getActivityTypeMeta(key);
      const pct = Math.max(4, (cnt / total) * 100);
      const muted = hasFilter && state.activityFilter !== key ? "is-muted" : "";
      const active = hasFilter && state.activityFilter === key ? "is-active" : "";
      return `<button type="button" class="wk-mix-seg ${muted} ${active}" style="width:${pct.toFixed(1)}%; background:${meta.color};" data-filter="${escapeHtml(key)}" data-on-click="toggleActivityFilter(this.dataset.filter)" title="${escapeHtml(meta.label)}: ${cnt} seans"></button>`;
    });
  bar.innerHTML = segments.join("");
}

function renderWorkoutWeeklyHero(recoveryInfo) {
  const todayIso = getIstanbulTodayIso();
  const mondayIso = getMondayOfWeekIso(todayIso);
  const sundayIso = shiftIsoDate(mondayIso, 6);

  const weekActs = state.activities.filter((a) => {
    const d = getIstanbulIsoForDate(a.start_time_local);
    return d >= mondayIso && d <= sundayIso;
  });
  const sportActs = weekActs.filter((a) => !isMindfulActivity(a.activity_type));
  const totalSec = sportActs.reduce((s, a) => s + Number(a.duration_seconds || 0), 0);
  const totalLoad = Math.round(sportActs.reduce((s, a) => s + Number(a.training_load || 0), 0));
  const activeZoneMin = sportActs.reduce((s, a) => s + computeActiveZoneMinutes(a), 0);

  const rangeEl = document.getElementById("wk-hero-range");
  if (rangeEl) rangeEl.textContent = `${fmtDateDmy(mondayIso).slice(0, 5)} – ${fmtDateDmy(sundayIso).slice(0, 5)}`;

  const timeEl = document.getElementById("wk-hero-time");
  if (timeEl) timeEl.textContent = totalSec > 0 ? fmtDuration(totalSec) : "0 dk";

  const sesEl = document.getElementById("wk-hero-sessions");
  if (sesEl) {
    const mindCnt = weekActs.length - sportActs.length;
    sesEl.textContent = mindCnt > 0 ? `${sportActs.length} seans · ${mindCnt} zihin` : `${sportActs.length} seans`;
  }

  const loadEl = document.getElementById("wk-hero-load");
  if (loadEl) loadEl.textContent = String(totalLoad);

  const azmEl = document.getElementById("wk-hero-azm");
  if (azmEl) azmEl.textContent = String(activeZoneMin);

  const azmFill = document.getElementById("wk-azm-bar-fill");
  const activeGoal = getUserGoals().activeMin;
  if (azmFill) azmFill.style.width = `${Math.min(100, Math.round((activeZoneMin / activeGoal) * 100))}%`;

  const azmMeta = document.getElementById("wk-azm-meta");
  if (azmMeta) azmMeta.textContent = `${activeZoneMin} / ${activeGoal} dk aktif bölge`;
  // v283 — akıllı hedefte Bugün kartının günlük dakikası antrenman süresiyle hesaplanır; aynı ölçü burada da yazılır
  const azmNote = document.getElementById("wk-azm-note");
  if (azmNote) {
    const smart = getUserGoals().smart;
    azmNote.classList.toggle("hidden", !smart);
    if (smart) azmNote.textContent = `Süreye göre ${Math.round(totalSec / 60)} / ${activeGoal} dk · Bugün kartı bunu kullanır`;
  }

  const dayNames = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  const stripEl = document.getElementById("wk-week-strip");
  if (stripEl) {
    const cols = [];
    for (let i = 0; i < 7; i++) {
      const dIso = shiftIsoDate(mondayIso, i);
      const dayActs = weekActs.filter((a) => getIstanbulIsoForDate(a.start_time_local) === dIso);
      const dayMin = Math.round(dayActs.reduce((s, a) => s + Number(a.duration_seconds || 0), 0) / 60);
      const isToday = dIso === todayIso;
      const dots = dayActs.slice(0, 3).map((a) => `<span class="wk-day-dot" style="background:${getActivityTypeMeta(a.activity_type).color};"></span>`).join("");
      cols.push(`
        <div class="wk-day-cell ${isToday ? "is-today" : ""} ${dayActs.length ? "has-act" : ""}">
          <span class="wk-day-lbl">${dayNames[i]}</span>
          <div class="wk-day-dots">${dots || `<span class="wk-day-empty"></span>`}</div>
          <span class="wk-day-min mono">${dayMin > 0 ? `${dayMin}d` : "–"}</span>
        </div>`);
    }
    stripEl.innerHTML = cols.join("");
  }

  // v222 — Antrenman merkezi (workout-hub.js) aynı haftalık değerleri kullanır.
  state._wkHub = {
    ...(state._wkHub || {}),
    weekAzm: activeZoneMin,
    weekDurMin: Math.round(totalSec / 60), // v283 — akıllı hedef notu (süreye göre)
    weekSessions: sportActs.length,
    weekDays: dayNames.map((l, i) => {
      const dIso = shiftIsoDate(mondayIso, i);
      const sec = weekActs
        .filter((a) => getIstanbulIsoForDate(a.start_time_local) === dIso)
        .reduce((s, a) => s + Number(a.duration_seconds || 0), 0);
      return { l, min: Math.round(sec / 60), today: dIso === todayIso };
    }),
    readiness: state.biometrics?.[0]?.readiness_score != null ? Number(state.biometrics[0].readiness_score) : null,
    bestRot: recoveryInfo?.bestRot ? { title: recoveryInfo.bestRot.title, score: recoveryInfo.bestScore } : null,
    muscles: recoveryInfo?.recoveryMap || null,
  };

  const nextTextEl = document.getElementById("wk-next-text");
  if (nextTextEl) {
    const latestBio = state.biometrics?.[0];
    const readiness = latestBio?.readiness_score != null ? Number(latestBio.readiness_score) : null;
    if (readiness != null && readiness < 55) {
      nextTextEl.innerHTML = `Hazırlık <strong>${readiness}/100</strong> · Bugün hafif yürüyüş veya esneme önerilir`;
    } else if (recoveryInfo?.bestRot) {
      nextTextEl.innerHTML = `Sıradaki öneri: <strong>${escapeHtml(recoveryInfo.bestRot.title)}</strong> · %${recoveryInfo.bestScore} hazır`;
    } else {
      nextTextEl.textContent = "Kas toparlanma planını incele";
    }
  }
}

function renderWorkoutLoadBalance() {
  const box = document.getElementById("wk-load-balance");
  if (!box) return;
  const todayIso = getIstanbulTodayIso();
  const cut7 = shiftIsoDate(todayIso, -6);
  const cut35 = shiftIsoDate(todayIso, -34);

  const sportActs = state.activities.filter((a) => !isMindfulActivity(a.activity_type) && Number(a.training_load || 0) > 0);
  const load7 = Math.round(
    sportActs
      .filter((a) => getIstanbulIsoForDate(a.start_time_local) >= cut7)
      .reduce((s, a) => s + Number(a.training_load || 0), 0)
  );
  const prev28Acts = sportActs.filter((a) => {
    const d = getIstanbulIsoForDate(a.start_time_local);
    return d < cut7 && d >= cut35;
  });
  const avgWeekly28 = prev28Acts.length
    ? Math.round(prev28Acts.reduce((s, a) => s + Number(a.training_load || 0), 0) / 4)
    : load7;

  const ratio = avgWeekly28 > 0 ? Number((load7 / avgWeekly28).toFixed(2)) : 1.0;
  let statusTxt = "Optimal denge";
  let statusCls = "is-ok";
  let descTxt = "Son 7 günlük yükün 4 haftalık tabanla uyumlu; gelişim için ideal bölgedesin.";
  if (sportActs.length < 3) {
    statusTxt = "Veri toplanıyor";
    statusCls = "";
    descTxt = "Yük oranı için son birkaç haftadan spor aktivitesi verisi birikiyor.";
  } else if (ratio < 0.75) {
    statusTxt = "Düşük yük";
    statusCls = "is-warn";
    descTxt = "Son 7 gün normal haftalık yükünün altında; bugün tempolu bir seans ekleyebilirsin.";
  } else if (ratio > 1.35) {
    statusTxt = "Yüksek yük";
    statusCls = "is-high";
    descTxt = "Haftalık yükün tabanın üzerine çıktı; dinlenme veya hafif yürüyüşle sindirmek iyi olur.";
  }

  state._wkHub = { ...(state._wkHub || {}), load: { statusTxt, statusCls, descTxt } };
  const markerPct = Math.min(96, Math.max(4, (ratio / 1.8) * 100));
  box.innerHTML = `
    <div class="wk-load-top">
      <div>
        <div class="wk-section-title">7G / 28G yük dengesi</div>
        <div class="wk-section-sub">${escapeHtml(descTxt)}</div>
      </div>
      <span class="wk-load-pill ${statusCls}">${escapeHtml(statusTxt)}</span>
    </div>
    <div class="wk-load-nums">
      <div><span>Son 7 gün</span><strong class="mono">${load7}</strong></div>
      <div><span>4H haftalık ort.</span><strong class="mono">${avgWeekly28}</strong></div>
      <div><span>Yük oranı</span><strong class="mono">${ratio.toFixed(2)}×</strong></div>
    </div>
    <div class="wk-load-scale" aria-hidden="true">
      <span class="wk-ls-low" style="width:41.5%"></span>
      <span class="wk-ls-opt" style="width:33.5%"></span>
      <span class="wk-ls-high" style="width:25%"></span>
      <span class="wk-ls-dot" style="left:${markerPct.toFixed(1)}%"></span>
    </div>
  `;
}

function renderWorkouts() {
  const listView = document.getElementById("workouts-list-view");
  const detailView = document.getElementById("workouts-detail-view");
  const isDetail = state.workoutViewMode === "detail";
  if (listView) listView.classList.toggle("hidden", isDetail);
  if (detailView) detailView.classList.toggle("hidden", !isDetail);

  const histBadge = document.getElementById("wk-seg-history-badge");
  if (histBadge) histBadge.textContent = String(state.activities.length);

  if (window.VitalArcFresh?.active()) {
    window.switchWorkoutSubTab(state.workoutSubTab);
    if (!isDetail) return;
    const selected = state.activities.find(a => Number(a.activity_id) === Number(state.selectedActivityId));
    if (!selected) return window.closeWorkoutDetail();
    return renderWorkoutDetail(selected, true);
  }
  const recoveryInfo = renderKochlerRotationAndPRs();
  renderWorkoutWeeklyHero(recoveryInfo);
  renderWorkoutLoadBalance();
  renderWorkoutMixBar();
  renderActivityFilterChips();
  const todayIsoHub = getIstanbulTodayIso();
  state._wkHub = {
    ...(state._wkHub || {}),
    recent: state.activities.slice(0, 3).map((a, i, arr) => {
      const prevSame = state.activities.slice(i + 1).find((x) => String(x.activity_type || "") === String(a.activity_type || ""));
      const m = getActivityCardMetrics(a, prevSame);
      return {
        id: Number(a.activity_id),
        name: a.activity_name,
        label: getActivityTypeMeta(a.activity_type).label,
        when: (() => {
          const g = getIstanbulDateGroupLabel(a.start_time_local, todayIsoHub);
          const day = g === "Bugün" || g === "Dün" ? g : fmtDateDmy(getIstanbulIsoForDate(a.start_time_local)).slice(0, 5);
          return `${day} · ${getIstanbulClockStr(a.start_time_local)}`;
        })(),
        primary: m.primary,
        sub: m.sub,
        auto: !!a.auto_detected,
        src: activitySourceLabel(a.source_app),
        route: window.getActivityRoutePoints(a),
      };
    }),
  };
  window.switchWorkoutSubTab(state.workoutSubTab || "overview");

  const listEl = document.getElementById("activity-list");
  const filtered = state.activities.filter((a) => {
    if (state.activityFilter === "ALL") return true;
    return String(a.activity_type || "other") === state.activityFilter;
  });

  if (!filtered.length) {
    if (listEl) {
      listEl.innerHTML = `<div class="wk-empty-state">Bu filtrede antrenman kaydı yok. Sağ üstteki <strong>+ Ekle</strong> ile yeni seans kaydedebilirsin.</div>`;
    }
    if (listView) listView.classList.remove("hidden");
    if (detailView) detailView.classList.add("hidden");
    state.workoutViewMode = "list";
    return;
  }

  if (!filtered.some((a) => a.activity_id === state.selectedActivityId)) {
    state.selectedActivityId = filtered[0].activity_id;
  }

  const todayIso = getIstanbulTodayIso();
  const fallbackCity = state.settings?.default_city || state.settings?.active_city || "--";
  const allByDate = state.activities;

  let lastGroup = "";
  listEl.innerHTML = filtered
    .map((a) => {
      const selected = a.activity_id === state.selectedActivityId;
      const meta = getActivityTypeMeta(a.activity_type);
      const prevSame = allByDate.find(
        (x) => x.activity_id !== a.activity_id &&
               String(x.activity_type || "") === String(a.activity_type || "") &&
               new Date(x.start_time_local).getTime() < new Date(a.start_time_local).getTime()
      );
      const m = getActivityCardMetrics(a, prevSame);
      const grp = getIstanbulDateGroupLabel(a.start_time_local, todayIso);
      const grpHead = grp !== lastGroup ? `<div class="wk-group-head">${escapeHtml(grp)}</div>` : "";
      lastGroup = grp;
      const clock = getIstanbulClockStr(a.start_time_local);
      const dStr = fmtDateDmy(getIstanbulIsoForDate(a.start_time_local)).slice(0, 5);
      const locTxt = !isMindfulActivity(a.activity_type) && a.location_name ? ` · ${escapeHtml(a.location_name)}` : (!isMindfulActivity(a.activity_type) && fallbackCity !== "--" ? ` · ${escapeHtml(fallbackCity)}` : "");

      const safeId = Number.isFinite(Number(a.activity_id)) ? Number(a.activity_id) : 0;
      const miniRoute = window.renderMiniRouteSvg?.(window.getActivityRoutePoints(a)) || "";
      return `${grpHead}
      <button type="button" class="wk-row ${selected ? "is-selected" : ""}" data-on-click="selectActivity(${safeId})">
        <span class="wk-row-ic" style="color:${meta.color};">${getActivityTypeSvg(a.activity_type)}</span>
        <div class="wk-row-main">
          <div class="wk-row-title">${escapeHtml(a.activity_name)}${activitySourceBadgeHtml(a)}</div>
          <div class="wk-row-meta">${escapeHtml(dStr)} · ${escapeHtml(clock)}${locTxt}${a.auto_detected ? ` · <span class="wk-row-auto" title="Saatin ya da telefonun kendiliğinden algıladığı hareket; antrenman raporu gönderilmez">Otomatik algılandı</span>` : ""}</div>
        </div>
        ${miniRoute}
        <div class="wk-row-right">
          <div class="wk-row-val mono">${escapeHtml(m.primary)}</div>
          <div class="wk-row-sub mono">${escapeHtml(m.sub)}</div>
          ${m.deltaText ? `<div class="wk-row-delta ${m.deltaGood ? "is-good" : "is-warn"} mono">${escapeHtml(m.deltaText)}</div>` : ""}
        </div>
      </button>`;
    })
    .join("");

  const act = state.activities.find((a) => a.activity_id === state.selectedActivityId) || filtered[0];
  if (act) renderWorkoutDetail(act, isDetail);
}

function renderWorkoutDetail(act, isDetail) {
  const actMeta = getActivityTypeMeta(act.activity_type);
  const sportMode = getWorkoutSportMode(act);
  const adaptiveEl = document.getElementById("wk-detail-adaptive-sections");
  if (adaptiveEl) adaptiveEl.setAttribute("data-sport-mode", sportMode);

  const prevSameAct = state.activities.find(
    (x) => x.activity_id !== act.activity_id &&
           String(x.activity_type || "") === String(act.activity_type || "") &&
           new Date(x.start_time_local).getTime() < new Date(act.start_time_local).getTime()
  );

  const typeRowEl = document.getElementById("wk-detail-type-row");
  if (typeRowEl) {
    typeRowEl.innerHTML = `<span class="wk-detail-badge" style="color:${actMeta.color};">${getActivityTypeSvg(act.activity_type)}<span>${escapeHtml(actMeta.label)}</span></span><span class="wk-detail-stamp mono">${escapeHtml(fmtIstanbulDateTime(act.start_time_local))}</span>${activitySourceBadgeHtml(act)}`;
  }
  document.getElementById("selected-act-title").textContent = act.activity_name;
  document.getElementById("selected-act-sub").textContent = act.location_name
    ? `${act.location_name} · Seans özeti`
    : "Seans özeti";

  // Delta banner vs previous same-type session
  const deltaEl = document.getElementById("wk-detail-delta");
  if (deltaEl) {
    const cmpVerdict = act.session_comparison?.verdict || "";
    if (prevSameAct) {
      const hrD = act.avg_hr != null && prevSameAct.avg_hr != null ? Math.round(Number(act.avg_hr) - Number(prevSameAct.avg_hr)) : null;
      const durD = Math.round((Number(act.duration_seconds || 0) - Number(prevSameAct.duration_seconds || 0)) / 60);
      const parts = [];
      if (hrD != null && hrD !== 0) parts.push(`Nabız ${hrD > 0 ? `+${hrD}` : hrD} bpm`);
      if (durD !== 0) parts.push(`Süre ${durD > 0 ? `+${durD}` : durD} dk`);
      if (sportMode === "rowing" && act.distance_meters >= 100 && prevSameAct.distance_meters >= 100) {
        const spD = Math.round(Number(act.duration_seconds) / (Number(act.distance_meters) / 500) - Number(prevSameAct.duration_seconds) / (Number(prevSameAct.distance_meters) / 500));
        if (spD !== 0) parts.push(`500m Split ${spD > 0 ? `+${spD}` : spD} sn`);
      }
      if (parts.length || cmpVerdict) {
        deltaEl.classList.remove("hidden");
        deltaEl.textContent = `Önceki ${actMeta.label} seansına göre: ${parts.join(" · ") || cmpVerdict}`;
      } else {
        deltaEl.classList.add("hidden");
      }
    } else {
      deltaEl.classList.add("hidden");
    }
  }

  // Sport-adaptive 4-cell KPI Matrix
  const distKmVal = act.distance_meters && Number(act.distance_meters) > 0 ? `${(Number(act.distance_meters) / 1000).toFixed(2)} km` : null;
  const volKgVal = getActivityTotalVolumeKg(act);
  const rowSplit = fmtRowingSplit500(act.duration_seconds, act.distance_meters);
  const walkPace = fmtPaceMinKm(act.duration_seconds, act.distance_meters);
  const azmAct = computeActiveZoneMinutes(act);

  let kpiCells = [];
  if (sportMode === "rowing") {
    kpiCells = [
      { lbl: "Mesafe", val: distKmVal || "--" },
      { lbl: "Ort. 500m", val: rowSplit || fmtDuration(act.duration_seconds) },
      { lbl: "Süre", val: fmtDuration(act.duration_seconds) },
      { lbl: "Ort / Maks Nabız", val: `${act.avg_hr ?? "--"} / ${act.max_hr ?? "--"}` },
    ];
  } else if (sportMode === "strength") {
    kpiCells = [
      { lbl: "Süre", val: fmtDuration(act.duration_seconds) },
      { lbl: "Toplam Hacim", val: volKgVal > 0 ? `${volKgVal.toLocaleString("tr-TR")} kg` : `${act.calories ?? "--"} kcal` },
      { lbl: "Ort / Maks Nabız", val: `${act.avg_hr ?? "--"} / ${act.max_hr ?? "--"}` },
      { lbl: "Kalori / Yük", val: `${act.calories ?? "--"} · ${act.training_load ?? "--"}` },
    ];
  } else if (sportMode === "mindful") {
    kpiCells = [
      { lbl: "Süre", val: fmtDuration(act.duration_seconds) },
      { lbl: "Ort. Nabız", val: act.avg_hr != null ? `${act.avg_hr} bpm` : "--" },
      { lbl: "Maks Nabız", val: act.max_hr != null ? `${act.max_hr} bpm` : "--" },
      { lbl: "Yük Etkisi", val: act.training_load != null ? String(act.training_load) : "Dinlendirici" },
    ];
  } else {
    kpiCells = [
      { lbl: "Mesafe", val: distKmVal || "--" },
      { lbl: "Tempo", val: walkPace || fmtDuration(act.duration_seconds) },
      { lbl: "Süre · Aktif dk", val: `${fmtDuration(act.duration_seconds)}${azmAct > 0 ? ` · ${azmAct}d` : ""}` },
      { lbl: "Ort / Maks Nabız", val: `${act.avg_hr ?? "--"} / ${act.max_hr ?? "--"}` },
    ];
  }

  document.getElementById("selected-act-kpis").innerHTML = kpiCells
    .map((c) => `<div class="wk-kpi-cell"><div class="wk-kpi-lbl">${escapeHtml(c.lbl)}</div><div class="wk-kpi-val mono">${escapeHtml(c.val)}</div></div>`)
    .join("");

  // Training Effect (Aerobic / Anaerobic + Load)
  const teBand = document.getElementById("wk-te-band");
  if (teBand) {
    const aer = act.aerobic_te != null ? Number(act.aerobic_te) : null;
    const ana = act.anaerobic_te != null ? Number(act.anaerobic_te) : null;
    const loadVal = act.training_load != null ? Number(act.training_load) : null;
    if (sportMode !== "mindful" && (aer != null || ana != null || loadVal != null)) {
      teBand.classList.remove("hidden");
      const aerPct = aer != null ? Math.min(100, Math.round((aer / 5) * 100)) : 0;
      const anaPct = ana != null ? Math.min(100, Math.round((ana / 5) * 100)) : 0;
      teBand.innerHTML = `
        <div class="wk-section-head">
          <div>
            <div class="wk-section-title">Antrenman etkisi</div>
            <div class="wk-section-sub">Aerobik ve anaerobik yüklenme (0.0–5.0)</div>
          </div>
          ${loadVal != null ? `<span class="badge badge-info mono">Yük ${loadVal}</span>` : ""}
        </div>
        <div class="wk-te-grid">
          <div class="wk-te-item">
            <div class="wk-te-head"><span>Aerobik</span><strong class="mono">${aer != null ? aer.toFixed(1) : "--"} · ${getTrainingEffectLabel(aer)}</strong></div>
            <div class="bar-track"><div class="bar-fill" style="width:${aerPct}%; background:#5ba87d;"></div></div>
          </div>
          <div class="wk-te-item">
            <div class="wk-te-head"><span>Anaerobik</span><strong class="mono">${ana != null ? ana.toFixed(1) : "--"} · ${getTrainingEffectLabel(ana)}</strong></div>
            <div class="bar-track"><div class="bar-fill" style="width:${anaPct}%; background:#d4943a;"></div></div>
          </div>
        </div>
      `;
    } else {
      teBand.classList.add("hidden");
      teBand.innerHTML = "";
    }
  }

  // Rehydration (hidden for mindful sessions)
  const rehydSec = document.getElementById("rehydration-section");
  if (rehydSec) {
    if (sportMode === "mindful") {
      rehydSec.classList.add("hidden");
    } else {
      rehydSec.classList.remove("hidden");
      renderRehydrationCard(act);
    }
  }

  // Editorial AI Coach Summary (clamped + expandable)
  const aiSec = document.getElementById("wk-ai-section");
  const aiBox = document.getElementById("selected-act-ai");
  const ai = act.ai_post_workout_analysis || {};
  const cmp = act.session_comparison || {};
  const bbInfo = cmp.bb_impact != null ? ` Enerji etkisi: ${cmp.bb_impact}.` : "";
  const summaryFull = [ai.summary, bbInfo.trim()].filter(Boolean).join(" ").trim();
  const hasExtra = Boolean(ai.highlight || ai.recovery_plan || ai.next_step);
  if (aiSec && aiBox) {
    if (summaryFull || hasExtra) {
      aiSec.classList.remove("hidden");
      state.workoutAiExpanded = false;
      aiBox.innerHTML = `
        <div class="wk-ai-head">
          <span class="wk-ai-title">Seans değerlendirmesi</span>
        </div>
        <p class="wk-ai-text is-clamped" id="wk-ai-summary-text">${escapeHtml(summaryFull || ai.highlight || "--")}</p>
        <div class="wk-ai-extra hidden" id="wk-ai-extra">
          ${ai.highlight && ai.highlight !== summaryFull ? `<div class="wk-ai-note"><strong>Öne çıkan:</strong> ${escapeHtml(ai.highlight)}</div>` : ""}
          ${ai.recovery_plan ? `<div class="wk-ai-note"><strong>Toparlanma:</strong> ${escapeHtml(ai.recovery_plan)}</div>` : ""}
          ${ai.next_step ? `<div class="wk-ai-note"><strong>Sonraki adım:</strong> ${escapeHtml(ai.next_step)}</div>` : ""}
        </div>
        ${hasExtra ? `<button type="button" class="lab-ai-expand-btn" id="btn-wk-ai-expand" data-on-click="toggleWorkoutAiExpand()">Devamını gör</button>` : ""}
      `;
    } else {
      aiSec.classList.add("hidden");
    }
  }

  // Muscle Heatmap (hidden for mindful sessions)
  const muscleCard = document.getElementById("wk-muscle-card");
  const hm = act.muscle_heatmap || {};
  const entries = Object.entries(hm);
  if (muscleCard) {
    if (sportMode === "mindful" || !entries.length) {
      muscleCard.classList.add("hidden");
    } else {
      muscleCard.classList.remove("hidden");
      document.getElementById("muscle-heatmap-box").innerHTML = `
        ${renderDualAnatomySvg(hm, "load")}
        <div class="formula-bars">
          ${entries
            .map(
              ([m, val]) => `
            <div>
              <div class="bar-row-head"><span>${escapeHtml(m)}</span><strong class="mono">%${val}</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${val}%; background:${val >= 85 ? "#cc584c" : val >= 60 ? "#d4943a" : "#5ba87d"}"></div></div>
            </div>`
            )
            .join("")}
        </div>`;
    }
  }

  // HR Zones (standalone section, independent of GPS map)
  const zones = Array.isArray(act.hr_zones) ? act.hr_zones : [];
  const zonesCard = document.getElementById("wk-zones-card");
  const zonesStrip = document.getElementById("wk-zones-strip");
  const zonesBars = document.getElementById("hr-zones-bars");
  const zoneColor = (z) => (z === "Z2" ? "#5ba87d" : z === "Z3" ? "#d4943a" : z === "Z4" || z === "Z5" ? "#cc584c" : "#5b9bd5");
  const clampPct = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0;
  };
  if (zonesCard) {
    if (zones.length > 0 && zones.some((z) => Number(z.pct || 0) > 0)) {
      zonesCard.classList.remove("hidden");
      if (zonesStrip) {
        zonesStrip.innerHTML = zones
          .filter((z) => Number(z.pct || 0) > 0)
          .map((z) => {
            const p = clampPct(z.pct);
            return `<span class="wk-zone-seg" style="width:${p}%; background:${zoneColor(z.zone)};" title="${escapeHtml(z.zone)} %${p}"></span>`;
          })
          .join("");
      }
      if (zonesBars) {
        zonesBars.innerHTML = zones
          .map(
            (z) => {
              const p = clampPct(z.pct);
              const min = Math.round((Number(z.seconds) || 0) / 60);
              return `
            <div class="wk-zone-row">
              <div class="bar-row-head"><span>${escapeHtml(z.zone)} · ${escapeHtml(z.label)}</span><strong class="mono">%${p} (${min} dk)</strong></div>
              <div class="bar-track"><div class="bar-fill" style="width:${p}%; background:${zoneColor(z.zone)}"></div></div>
            </div>`;
            }
          )
          .join("");
      }
    } else {
      zonesCard.classList.add("hidden");
    }
  }

  // GPS Map & Time Series (lazy-fetch time_series and Leaflet only when viewing detail)
  if (isDetail) {
    ensureActivityTimeSeries(act.activity_id);
  }
  if (isDetail) renderActivitySplits(act, sportMode);
  const route = window.normalizeRoutePoints?.(act.time_series?.route) || window.normalizeRoutePoints?.(act.route_preview) || null;
  const ts = act.time_series || {};
  const hrSeries = Array.isArray(ts.hr) ? ts.hr : [];
  const mapCard = document.getElementById("wk-map-card");
  const hasRealRoute = Array.isArray(route) && route.length > 1 && sportMode === "cardio";
  if (mapCard) {
    mapCard.classList.toggle("hidden", !hasRealRoute);
  }
  if (isDetail && hasRealRoute && document.getElementById("activity-map")) {
    if (typeof L === "undefined") {
      ensureLeafletLoaded()
        .then(() => {
          if (state.workoutViewMode === "detail" && Number(state.selectedActivityId) === Number(act.activity_id)) {
            renderWorkouts();
          }
        })
        .catch(() => {});
    } else {
      if (!state.map) {
        state.map = L.map("activity-map").setView([act.start_lat || 41.0256, act.start_lon || 29.0963], 14);
        applyMapTileLayer();
      }
      if (state.map) {
        if (state.routeLayer) state.map.removeLayer(state.routeLayer);
        state._pendingRouteBounds = null;
        const fg = L.featureGroup();
        const totalPts = route.length;
        const colorForHr = (hr) => {
          if (window.VitalArcFresh?.active() && !(hr > 0)) return "#248b99";
          const v = Number(hr ?? act.avg_hr ?? 120);
          if (v >= 152) return "#cc584c";
          if (v >= 135) return "#d4943a";
          if (v >= 115) return "#5ba87d";
          return "#5b9bd5";
        };
        const hrAtPointIdx = (ptIdx) => {
          if (!hrSeries.length) return window.VitalArcFresh?.active() ? null : act.avg_hr ?? 120;
          const hIdx = Math.min(hrSeries.length - 1, Math.floor((ptIdx / Math.max(1, totalPts - 1)) * hrSeries.length));
          return hrSeries[hIdx];
        };

        let curColor = colorForHr(hrAtPointIdx(0));
        let segCoords = [route[0], route[1]];
        for (let i = 1; i < totalPts - 1; i++) {
          const nextColor = colorForHr(hrAtPointIdx(i));
          if (nextColor === curColor) {
            segCoords.push(route[i + 1]);
          } else {
            L.polyline(segCoords, { color: curColor, weight: 5, opacity: 0.92 }).addTo(fg);
            curColor = nextColor;
            segCoords = [route[i], route[i + 1]];
          }
        }
        if (segCoords.length > 1) {
          L.polyline(segCoords, { color: curColor, weight: 5, opacity: 0.92 }).addTo(fg);
        }

        L.circleMarker(route[0], { radius: 6, color: "#5ba87d", fillColor: "#5ba87d", fillOpacity: 1 })
          .bindTooltip("Başlangıç")
          .addTo(fg);
        L.circleMarker(route[totalPts - 1], { radius: 6, color: "#131412", fillColor: "#eceae2", fillOpacity: 1 })
          .bindTooltip("Bitiş")
          .addTo(fg);

        if (hrSeries.length) {
          let peakVal = -1;
          let peakIdx = 0;
          hrSeries.forEach((v, idx) => {
            if (Number(v) > peakVal) { peakVal = Number(v); peakIdx = idx; }
          });
          if (peakVal > 0) {
            const rIdx = Math.min(totalPts - 1, Math.round((peakIdx / Math.max(1, hrSeries.length - 1)) * (totalPts - 1)));
            L.circleMarker(route[rIdx], { radius: 6, color: "#fff", weight: 2, fillColor: "#cc584c", fillOpacity: 1 })
              .bindTooltip(`Tepe Nabız: ${peakVal} atım/dk`)
              .addTo(fg);
          }
        }

        state.routeLayer = fg.addTo(state.map);
        state._pendingRouteBounds = fg.getBounds();
        requestAnimationFrame(() => {
          setTimeout(() => {
            try {
              state.map?.invalidateSize?.(true);
              if (state._pendingRouteBounds) state.map.fitBounds(state._pendingRouteBounds, { padding: [24, 24] });
            } catch (_) {}
          }, 60);
        });
      }
    }
  }

  // Time Series Chart (HR & Cadence)
  const seriesCard = document.getElementById("wk-series-card");
  const sCtx = document.getElementById("activitySeriesChart");
  if (state.charts.activitySeries) {
    state.charts.activitySeries.destroy();
    state.charts.activitySeries = null;
  }
  const datasets = [];
  if (Array.isArray(ts.hr) && ts.hr.some(Number.isFinite)) datasets.push({ label: "Nabız (atım/dk)", data: ts.hr, borderColor: "#cc584c", tension: 0.3 });
  if (Array.isArray(ts.cadence) && ts.cadence.some(Number.isFinite)) datasets.push({ label: "Kadans (spm)", data: ts.cadence, borderColor: "#5b9bd5", tension: 0.3 });

  if (seriesCard) seriesCard.classList.toggle("hidden", datasets.length === 0);
  if (datasets.length && sCtx && typeof Chart !== "undefined") {
    state.charts.activitySeries = new Chart(sCtx, {
      type: "line",
      data: { labels: ts.labels || [], datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: "#9e9c93" } } },
        scales: {
          x: { ticks: { color: "#7a7870" }, grid: { color: "rgba(236,234,226,0.06)" } },
          y: { ticks: { color: "#7a7870" }, grid: { color: "rgba(236,234,226,0.06)" } },
        },
      },
    });
  }

  // Elevation & HR Cross-Section Chart
  const elevArr = Array.isArray(ts.elevation_m) ? ts.elevation_m : [];
  const elevCard = document.getElementById("elev-profile-card");
  const elevBadge = document.getElementById("elev-gain-badge");
  const eCtx = document.getElementById("activityElevChart");
  if (elevCard && eCtx) {
    const validElev = elevArr.filter((v) => v != null && Number.isFinite(Number(v)));
    const elevSpread = validElev.length > 1 ? Math.max(...validElev) - Math.min(...validElev) : 0;
    if (elevArr.length > 1 && (elevSpread > 0.5 || Number(act.elevation_gain || 0) > 0) && sportMode === "cardio") {
      elevCard.classList.remove("hidden");
      let gain = act.elevation_gain != null ? Number(act.elevation_gain) : 0;
      if (!gain) {
        for (let i = 1; i < elevArr.length; i++) {
          if (elevArr[i] == null || elevArr[i - 1] == null) continue;
          const d = Number(elevArr[i]) - Number(elevArr[i - 1]);
          if (d > 0) gain += d;
        }
      }
      if (elevBadge) elevBadge.textContent = `+${Math.round(gain)} m Tırmanış`;
      if (state.charts.activityElev) {
        state.charts.activityElev.destroy();
        state.charts.activityElev = null;
      }
      const elevDatasets = [
        {
          label: "Rakım (m)",
          data: elevArr,
          borderColor: "#968fd8",
          backgroundColor: "rgba(150,143,216,0.16)",
          fill: true,
          tension: 0.35,
          pointRadius: 0,
          yAxisID: "y",
        },
      ];
      if (hrSeries.length) {
        elevDatasets.push({
          label: "Nabız (atım/dk)",
          data: hrSeries,
          borderColor: "#cc584c",
          borderDash: [4, 3],
          tension: 0.35,
          pointRadius: 0,
          yAxisID: "y1",
        });
      }
      if (typeof Chart !== "undefined") {
        state.charts.activityElev = new Chart(eCtx, {
          type: "line",
          data: { labels: ts.labels || elevArr.map((_, i) => `#${i + 1}`), datasets: elevDatasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: "#9e9c93" } } },
            scales: {
              x: { ticks: { color: "#7a7870", maxTicksLimit: 8 }, grid: { color: "rgba(236,234,226,0.06)" } },
              y: { position: "left", ticks: { color: "#968fd8" }, grid: { color: "rgba(236,234,226,0.06)" } },
              y1: { position: "right", display: hrSeries.length > 0, ticks: { color: "#cc584c" }, grid: { drawOnChartArea: false } },
            },
          },
        });
      }
      renderCardiacDriftAndClimb(act, hrSeries, elevArr, gain);
    } else {
      if (state.charts.activityElev) {
        state.charts.activityElev.destroy();
        state.charts.activityElev = null;
      }
      elevCard.classList.add("hidden");
      const driftBox = document.getElementById("cardiac-drift-strip");
      if (driftBox) driftBox.innerHTML = "";
    }
  }

  // Exercise Sets (mobile-safe stacked rows)
  const sets = Array.isArray(act.exercise_sets) ? act.exercise_sets : [];
  const setsCard = document.getElementById("strength-sets-card");
  if (setsCard) {
    if (sets.length > 0) {
      setsCard.classList.remove("hidden");
      document.getElementById("strength-sets-table").innerHTML = sets
        .map((s) => {
          const sc = Math.max(1, Number(s.sets || 1));
          const rawR = Number(s.reps || 15);
          const perSet = sc > 1 && rawR >= sc * 4 ? Math.round(rawR / sc) : rawR;
          const totR = s.total_reps || (rawR >= sc * 4 ? rawR : sc * perSet);
          return `
          <div class="wk-set-row">
            <div class="wk-set-left">
              <div class="wk-set-name">${escapeHtml(s.exercise)}</div>
              <div class="wk-set-sub">${escapeHtml(s.muscle)} · ${sc} × ${perSet} (${totR} tekrar)</div>
            </div>
            <div class="wk-set-right">
              <div class="wk-set-vol mono">${s.volume_kg > 0 ? `${s.volume_kg} kg` : `${totR} tek.`}</div>
              <div class="wk-set-wt mono">${s.weight_kg > 0 ? `${s.weight_kg} kg` : "Vücut ağ."}</div>
            </div>
          </div>`;
        })
        .join("");
    } else {
      setsCard.classList.add("hidden");
    }
  }
  if (window.VitalArcFresh?.active()) VitalArcSport.detail(act, prevSameAct);
}

function renderCardiacDriftAndClimb(act, hrSeries, elevArr, gainM) {
  const box = document.getElementById("cardiac-drift-strip");
  if (!box) return;
  const hrNums = hrSeries.filter((v) => typeof v === "number" && v > 40);
  if (hrNums.length < 8) {
    box.innerHTML = "";
    return;
  }

  const mid = Math.floor(hrNums.length / 2);
  const avg1 = hrNums.slice(0, mid).reduce((s, v) => s + v, 0) / mid;
  const avg2 = hrNums.slice(mid).reduce((s, v) => s + v, 0) / (hrNums.length - mid);
  const driftPct = ((avg2 - avg1) / Math.max(1, avg1)) * 100;
  const driftGood = Math.abs(driftPct) <= 5.5;

  const climbHrs = [];
  const flatHrs = [];
  const minLen = Math.min(hrSeries.length, elevArr.length);
  for (let i = 1; i < minLen; i++) {
    const h = hrSeries[i];
    const de = Number(elevArr[i]) - Number(elevArr[i - 1]);
    if (typeof h === "number" && h > 40) {
      if (de >= 0.6) climbHrs.push(h);
      else flatHrs.push(h);
    }
  }
  const avgClimb = climbHrs.length ? climbHrs.reduce((s, v) => s + v, 0) / climbHrs.length : null;
  const avgFlat = flatHrs.length ? flatHrs.reduce((s, v) => s + v, 0) / flatHrs.length : null;
  const climbDelta = avgClimb != null && avgFlat != null ? avgClimb - avgFlat : null;
  const distKm = Math.max(0.1, Number(act.distance_meters || 0) / 1000);
  const paceMinKm = Number(act.duration_seconds || 0) / 60 / distKm;

  box.innerHTML = `
    <div class="wk-drift-cell">
      <div class="wk-kpi-lbl">Kardiyak sürüklenme</div>
      <div class="wk-kpi-val mono" style="color:${driftGood ? "#5ba87d" : "#d4943a"};">${driftPct >= 0 ? "+" : ""}${driftPct.toFixed(1)}%</div>
      <div class="card-sub">İlk ${Math.round(avg1)} → Son ${Math.round(avg2)} bpm</div>
    </div>
    <div class="wk-drift-cell">
      <div class="wk-kpi-lbl">Yokuş nabız maliyeti</div>
      <div class="wk-kpi-val mono" style="color:var(--cyan);">${climbDelta != null ? `${climbDelta >= 0 ? "+" : ""}${Math.round(climbDelta)} bpm` : "--"}</div>
      <div class="card-sub">Yokuş ${avgClimb ? Math.round(avgClimb) : "--"} · Düz ${avgFlat ? Math.round(avgFlat) : "--"}</div>
    </div>
    <div class="wk-drift-cell">
      <div class="wk-kpi-lbl">Tempo &amp; tırmanış</div>
      <div class="wk-kpi-val mono">${paceMinKm.toFixed(1)} dk/km</div>
      <div class="card-sub">+${Math.round(gainM || 0)} m toplam tırmanış</div>
    </div>
  `;
}

// v244 — Kuvvet planı kullanıcıya özel veridir (athlete_settings.strength_plan). Plan girmemiş kullanıcı
// hareket adı/kilo içermeyen genel kas grubu bloklarını görür; kimsenin kişisel planı koda yazılmaz.
const STRENGTH_MUSCLES = ["Göğüs", "Ön Kol", "Omuz", "Sırt", "Core", "Bacak"];
const GENERIC_STRENGTH_BLOCKS = [
  { id: "chest_arms", title: "Göğüs & Kol", muscles: ["Göğüs", "Ön Kol"], note: "Göğüs ve kol kaslarına odaklı kuvvet seansı" },
  { id: "shoulders_back", title: "Omuz & Sırt", muscles: ["Omuz", "Sırt"], note: "Omuz ve sırt kaslarına odaklı kuvvet seansı" },
  { id: "core_legs", title: "Core & Bacak", muscles: ["Core", "Bacak"], note: "Karın, gövde ve bacak kaslarına odaklı kuvvet seansı" },
];

function getStrengthPlan() {
  const raw = Array.isArray(state.settings?.strength_plan) ? state.settings.strength_plan : [];
  const plan = raw
    .map((r, i) => ({
      ...r,
      id: String(r?.id || `block_${i}`),
      title: String(r?.title || "").trim(),
      muscles: (Array.isArray(r?.muscles) ? r.muscles : []).filter((m) => STRENGTH_MUSCLES.includes(m)),
      note: String(r?.note || ""),
    }))
    .filter((r) => r.title && r.muscles.length);
  return plan.length ? plan : GENERIC_STRENGTH_BLOCKS;
}

window.openWorkoutModalPreset = function (rotId) {
  if (window.VitalArcFresh?.active()) return VitalArcSport.entry(rotId);
  const rot = getStrengthPlan().find((r) => r.id === rotId);
  const typeEl = document.getElementById("w-type");
  if (typeEl) typeEl.value = "strength_training";
  window.toggleWorkoutFields?.();
  if (rot) {
    const wEl = document.getElementById("w-weight");
    const sEl = document.getElementById("w-sets");
    const rEl = document.getElementById("w-reps");
    if (wEl && rot.weight != null) wEl.value = String(rot.weight);
    if (sEl && rot.sets != null) sEl.value = String(rot.sets);
    if (rEl && rot.reps != null) rEl.value = String(rot.reps);
  }
  window.openWorkoutModal?.();
  state._wkPresetRot = rot || null;
};

function renderKochlerRotationAndPRs() {
  const panel = document.getElementById("kochler-rotation-panel");
  const nextBadge = document.getElementById("kochler-next-badge");
  const prBox = document.getElementById("pr-overload-table");
  const anatomyBox = document.getElementById("wk-plan-anatomy");
  const planBadge = document.getElementById("wk-seg-plan-badge");
  const recBadge = document.getElementById("wk-plan-recovery-badge");
  const cardioPrBox = document.getElementById("wk-cardio-prs");
  const recSegBadge = document.getElementById("wk-seg-records-badge");

  const nowMs = Date.now();
  const muscleLastMs = {};
  const muscles6 = ["Göğüs", "Ön Kol", "Omuz", "Sırt", "Core", "Bacak"];

  for (const a of state.activities) {
    const tMs = new Date(a.start_time_local).getTime();
    if (!Number.isFinite(tMs)) continue;
    const hm = a.muscle_heatmap || {};
    for (const m of muscles6) {
      const score = Number(hm[m] || 0);
      const isStr = a.activity_type === "strength_training";
      if ((isStr && score >= 60) || (!isStr && m === "Bacak" && score >= 75)) {
        if (!muscleLastMs[m] || tMs > muscleLastMs[m]) muscleLastMs[m] = tMs;
      }
    }
  }

  const recoveryMap = {};
  const recoveryPctMap = {};
  for (const m of muscles6) {
    if (!muscleLastMs[m]) {
      recoveryMap[m] = { pct: 100, hrs: null };
      recoveryPctMap[m] = 100;
    } else {
      const hrs = Math.max(0, (nowMs - muscleLastMs[m]) / 3600000);
      const pct = Math.min(100, Math.round((hrs / 48) * 100));
      recoveryMap[m] = { pct, hrs: Math.round(hrs) };
      recoveryPctMap[m] = pct;
    }
  }

  const strengthPlan = getStrengthPlan();
  let bestRot = strengthPlan[0];
  let bestScore = -1;
  const rotData = strengthPlan.map((r) => {
    const avgRec = Math.round(r.muscles.reduce((s, m) => s + (recoveryMap[m]?.pct ?? 100), 0) / r.muscles.length);
    const minRec = Math.min(...r.muscles.map((m) => recoveryMap[m]?.pct ?? 100));
    if (avgRec > bestScore) { bestScore = avgRec; bestRot = r; }
    return { ...r, avgRec, minRec };
  }).sort((a, b) => (a.id === bestRot.id ? -1 : b.id === bestRot.id ? 1 : b.avgRec - a.avgRec));

  if (nextBadge) {
    nextBadge.textContent = `%${bestScore} hazır`;
    nextBadge.className = `badge ${bestScore >= 85 ? "badge-ok" : "badge-warn"} mono`;
  }
  if (planBadge) planBadge.textContent = `%${bestScore}`;
  if (recBadge) {
    const readyCount = muscles6.filter((m) => recoveryMap[m].pct >= 85).length;
    recBadge.textContent = `${readyCount}/6 kas hazır`;
    recBadge.className = `badge ${readyCount >= 4 ? "badge-ok" : "badge-warn"} mono`;
  }

  if (anatomyBox) {
    anatomyBox.innerHTML = `
      ${renderDualAnatomySvg(recoveryPctMap, "recovery")}
      <div class="wk-plan-bars">
        ${muscles6
          .map((m) => {
            const rec = recoveryMap[m];
            const col = rec.pct >= 85 ? "#5ba87d" : rec.pct >= 55 ? "#d4943a" : "#cc584c";
            return `
            <div class="wk-plan-bar-row">
              <div class="bar-row-head">
                <span>${escapeHtml(m)}</span>
                <span class="mono" style="color:${col};">%${rec.pct} <small style="color:var(--text-muted);">(${rec.hrs != null ? `${rec.hrs} sa` : "Hazır"})</small></span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${rec.pct}%; background:${col};"></div></div>
            </div>`;
          })
          .join("")}
      </div>
    `;
  }

  if (panel) {
    panel.innerHTML = rotData
      .map((r) => {
        const isBest = r.id === bestRot.id;
        return `
        <div class="wk-rot-row ${isBest ? "is-recommended" : ""}">
          <div class="wk-rot-main">
            <div class="wk-rot-title-line">
              <strong class="wk-rot-title">${escapeHtml(r.title)}</strong>
              ${isBest ? `<span class="wk-rot-rec-tag">Sıradaki</span>` : ""}
            </div>
            <div class="wk-rot-sub">${escapeHtml(r.note)}</div>
          </div>
          <div class="wk-rot-right">
            <span class="wk-rot-pct mono ${r.minRec >= 85 ? "is-ok" : "is-warn"}">%${r.avgRec}</span>
            <button type="button" class="btn btn-sm ${isBest ? "btn-primary" : ""}" data-on-click="openWorkoutModalPreset('${escapeHtml(r.id)}')">Kaydet</button>
          </div>
        </div>`;
      })
      .join("");
  }

  // Sport-specific branch records (Rowing, Walking/Running, Load)
  const rowingActs = state.activities.filter((a) => getWorkoutSportMode(a) === "rowing");
  const walkRunActs = state.activities.filter((a) => {
    const k = String(a.activity_type || "").toLowerCase();
    return k === "walking" || k === "running" || k === "hiking";
  });
  const sportActs = state.activities.filter((a) => !isMindfulActivity(a.activity_type));

  const bestRowSplitAct = rowingActs
    .filter((a) => Number(a.distance_meters || 0) >= 300 && Number(a.duration_seconds || 0) > 0)
    .sort((a, b) => (Number(a.duration_seconds) / Number(a.distance_meters)) - (Number(b.duration_seconds) / Number(b.distance_meters)))[0] || null;
  const longestRowAct = [...rowingActs].sort((a, b) => Number(b.distance_meters || 0) - Number(a.distance_meters || 0))[0] || null;
  const longestWalkAct = [...walkRunActs].sort((a, b) => Number(b.distance_meters || 0) - Number(a.distance_meters || 0))[0] || null;
  const peakLoadAct = [...sportActs].sort((a, b) => Number(b.training_load || 0) - Number(a.training_load || 0))[0] || null;

  const branchRecords = [];
  if (bestRowSplitAct) {
    branchRecords.push({
      id: bestRowSplitAct.activity_id,
      lbl: "En hızlı 500m kürek",
      val: fmtRowingSplit500(bestRowSplitAct.duration_seconds, bestRowSplitAct.distance_meters) || "--",
      sub: `${(Number(bestRowSplitAct.distance_meters) / 1000).toFixed(2)} km · ${fmtDateDmy(getIstanbulIsoForDate(bestRowSplitAct.start_time_local))}`,
    });
  }
  if (longestRowAct && Number(longestRowAct.distance_meters || 0) > 0) {
    branchRecords.push({
      id: longestRowAct.activity_id,
      lbl: "En uzun kürek",
      val: `${(Number(longestRowAct.distance_meters) / 1000).toFixed(2)} km`,
      sub: `${fmtDuration(longestRowAct.duration_seconds)} · ${fmtDateDmy(getIstanbulIsoForDate(longestRowAct.start_time_local))}`,
    });
  }
  if (longestWalkAct && Number(longestWalkAct.distance_meters || 0) > 0) {
    branchRecords.push({
      id: longestWalkAct.activity_id,
      lbl: "En uzun yürüyüş",
      val: `${(Number(longestWalkAct.distance_meters) / 1000).toFixed(2)} km`,
      sub: `${fmtPaceMinKm(longestWalkAct.duration_seconds, longestWalkAct.distance_meters) || fmtDuration(longestWalkAct.duration_seconds)} · ${fmtDateDmy(getIstanbulIsoForDate(longestWalkAct.start_time_local))}`,
    });
  }
  if (peakLoadAct && Number(peakLoadAct.training_load || 0) > 0) {
    branchRecords.push({
      id: peakLoadAct.activity_id,
      lbl: "En yüksek seans yükü",
      val: String(Math.round(Number(peakLoadAct.training_load))),
      sub: `${peakLoadAct.activity_name} · ${fmtDateDmy(getIstanbulIsoForDate(peakLoadAct.start_time_local))}`,
    });
  }

  if (cardioPrBox) {
    cardioPrBox.innerHTML = branchRecords.length
      ? branchRecords
          .map((r) => {
            const safePrId = Number.isFinite(Number(r.id)) ? Number(r.id) : 0;
            return `
          <button type="button" class="wk-pr-cell" data-on-click="selectActivity(${safePrId})">
            <div class="wk-kpi-lbl">${escapeHtml(r.lbl)}</div>
            <div class="wk-pr-cell-val mono">${escapeHtml(r.val)}</div>
            <div class="wk-pr-cell-sub">${escapeHtml(r.sub)}</div>
          </button>`;
          })
          .join("")
      : `<div class="wk-empty-state">Branş rekorları aktivite eklendikçe otomatik oluşur.</div>`;
  }

  // Strength Exercise PRs
  const prMap = new Map();
  for (const a of state.activities) {
    const sets = Array.isArray(a.exercise_sets) ? a.exercise_sets : [];
    for (const s of sets) {
      const name = String(s.exercise || "").trim();
      if (!name || name.toUpperCase() === "CARDIO") continue;
      const sc = Math.max(1, Number(s.sets || 1));
      const rawR = Number(s.reps || 15);
      const perSet = sc > 1 && rawR >= sc * 4 ? Math.round(rawR / sc) : rawR;
      const totR = s.total_reps || (rawR >= sc * 4 ? rawR : sc * perSet);
      const wt = Number(s.weight_kg || 0);
      const vol = Number(s.volume_kg || 0);
      const prev = prMap.get(name);
      if (!prev || vol > prev.bestVol || (vol === prev.bestVol && totR > prev.bestTotReps)) {
        prMap.set(name, {
          name,
          muscle: s.muscle || "Core",
          bestWeight: wt,
          bestSets: sc,
          bestPerSet: perSet,
          bestTotReps: totR,
          bestVol: vol,
          lastDate: fmtDateDmy(getIstanbulIsoForDate(a.start_time_local)),
        });
      }
    }
  }

  const prs = Array.from(prMap.values()).sort((a, b) => b.bestVol - a.bestVol || b.bestTotReps - a.bestTotReps);
  if (recSegBadge) recSegBadge.textContent = String(prs.length + branchRecords.length);

  if (prBox) {
    prBox.innerHTML = prs.length
      ? prs
          .map(
            (p) => `
          <div class="wk-pr-row">
            <div class="wk-pr-left">
              <div class="wk-pr-name">${escapeHtml(p.name)}</div>
              <div class="wk-pr-sub">${escapeHtml(p.muscle)} · ${p.bestSets} × ${p.bestPerSet} (${p.bestWeight > 0 ? `${p.bestWeight} kg` : "Vücut ağ."}) · ${escapeHtml(p.lastDate)}</div>
            </div>
            <div class="wk-pr-right">
              <div class="wk-pr-vol mono">${p.bestVol > 0 ? `${p.bestVol} kg` : `${p.bestTotReps} tek.`}</div>
              <div class="wk-pr-next mono">${p.bestVol > 0 ? `Hedef ${p.bestVol + 30} kg` : `Hedef ${p.bestTotReps + 4} tek.`}</div>
            </div>
          </div>`
          )
          .join("")
      : `<div class="wk-empty-state">Kuvvet seti geçmişi eklendikçe PR ve sıradaki yük hedefi otomatik oluşur.</div>`;
  }

  return { bestRot, bestScore, recoveryMap };
}

function applyMapTileLayer() {
  if (!state.map || typeof L === "undefined") return;
  if (state.tileLayer) state.map.removeLayer(state.tileLayer);
  const mode = state.mapLayerMode || "dark";
  const cfg =
    mode === "topo"
      ? {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
          attr: "&copy; Esri Topographic",
          className: "",
          nextBtn: "Uydu",
        }
      : mode === "sat"
      ? {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          attr: "&copy; Esri World Imagery",
          className: "",
          nextBtn: "Koyu Harita",
        }
      : {
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
          attr: "&copy; Esri · OpenStreetMap",
          className: "map-tiles-dark",
          nextBtn: "Topo 3D",
        };
  state.tileLayer = L.tileLayer(cfg.url, {
    attribution: cfg.attr,
    maxZoom: 19,
    className: cfg.className,
  }).addTo(state.map);
  const btn = document.getElementById("btn-map-layer");
  if (btn) btn.textContent = cfg.nextBtn;
}

window.toggleMapLayer = function () {
  const order = ["dark", "topo", "sat"];
  const idx = order.indexOf(state.mapLayerMode || "dark");
  state.mapLayerMode = order[(idx + 1) % order.length];
  applyMapTileLayer();
};

function renderRehydrationCard(act) {
  if (window.VitalArcFresh?.active()) return VitalArcSport.water(act);
  const panel = document.getElementById("rehydration-panel");
  const dailyBadge = document.getElementById("rehydration-daily-badge");
  if (!panel || !act) return;

  const rawSweat = Number(act.session_comparison?.water_ml);
  const rawRehyd = Number(act.session_comparison?.rehyd_ml);
  const durMin = Math.max(1, Math.round(Number(act.duration_seconds || 1800) / 60));
  const avgHr = Number(act.avg_hr || 105);
  const sweatMl = rawSweat > 0 ? Math.round(rawSweat) : Math.max(150, Math.round(durMin * (avgHr >= 135 ? 8 : 5.5)));
  const targetMl = rawRehyd > 0
    ? Math.max(200, Math.round(rawRehyd / 50) * 50)
    : Math.max(200, Math.round((sweatMl * 1.5) / 50) * 50);
  const glasses = Math.max(1, Math.round((targetMl / 250) * 2) / 2);

  if (dailyBadge) {
    dailyBadge.textContent = `~${targetMl} ml (${glasses} bardak)`;
  }

  const todayHydrationMl = Number(state.hydrationTodayMl || 0);
  const actIdLiteral = act.activity_id != null && Number.isFinite(Number(act.activity_id)) ? Number(act.activity_id) : "null";

  panel.innerHTML = `
    <div class="wk-rehyd-strip">
      <div class="wk-rehyd-copy">
        <div class="wk-rehyd-main"><strong class="mono">~${targetMl} ml</strong> <span class="card-sub">· ${glasses} bardak öneri</span></div>
        <div class="card-sub">Ter kaybı ~${sweatMl} ml · Bugün içilen: <strong class="mono">${todayHydrationMl} ml</strong></div>
      </div>
      <button type="button" class="btn btn-sm" data-on-click="window.addHydrationFromUi(${actIdLiteral})">+250 ml</button>
    </div>
  `;
}

let _leafletLoadPromise = null;
function ensureLeafletLoaded() {
  if (typeof L !== "undefined") return Promise.resolve();
  if (_leafletLoadPromise) return _leafletLoadPromise;
  _leafletLoadPromise = new Promise((resolve, reject) => {
    if (!document.querySelector('link[href*="leaflet.min.css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "./vendor/leaflet.min.css";
      link.integrity = "sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H";
      link.crossOrigin = "anonymous";
      document.head.appendChild(link);
    }
    const existingScript = document.querySelector('script[src*="leaflet.min.js"]');
    if (existingScript) {
      if (typeof L !== "undefined") { resolve(); return; }
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("Leaflet yüklenemedi.")), { once: true });
      return;
    }
    const sc = document.createElement("script");
    sc.src = "./vendor/leaflet.min.js";
    sc.integrity = "sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH";
    sc.crossOrigin = "anonymous";
    sc.async = true;
    sc.onload = () => resolve();
    sc.onerror = () => {
      _leafletLoadPromise = null;
      reject(new Error("Leaflet yüklenemedi."));
    };
    document.head.appendChild(sc);
  });
  return _leafletLoadPromise;
}

const _tsLoadingIds = new Set();
const seriesAttempted = new WeakSet();
async function ensureActivityTimeSeries(activityId) {
  const numId = Number(activityId);
  const session = state.auth;
  if (!Number.isFinite(numId) || !session.authenticated || !session.userId) return;
  const act = (state.activities || []).find((a) => Number(a.activity_id) === numId);
  if (!act || _tsLoadingIds.has(numId) || seriesAttempted.has(act)) return;
  _tsLoadingIds.add(numId);
  try {
    const loadFromDb = act.time_series === undefined || act.splits === undefined;
    if (loadFromDb) {
      const { data, error } = await sb
        .from("activities")
        .select("time_series,splits")
        .eq("user_id", session.userId)
        .eq("activity_id", numId)
        .maybeSingle();
      if (error || state.auth !== session) return;
      act.time_series = data?.time_series || null;
      if (!act.splits?.items?.length) act.splits = data?.splits || null;
      if (!window.getActivityRoutePoints({ route_preview: act.route_preview }) && act.time_series?.route) {
        const preview = window.downsampleRoutePoints(act.time_series.route, 28);
        if (preview) act.route_preview = preview;
      }
    }
    const ts = act.time_series;
    const missing = values => !Array.isArray(values) || values.filter(Number.isFinite).length < 2;
    const repair = act.source_app === "garmin" && !ts?.fit_checked && (missing(ts?.hr) ||
        (act.avg_cadence > 0 && missing(ts?.cadence)) || (act.elevation_gain > 0 && missing(ts?.elevation_m)));
    if (!loadFromDb && !repair) return;
    seriesAttempted.add(act);
    if (repair) {
      const res = await apiCall({ action: "backfillActivityRoutes", activity_ids: [numId], include_series: true });
      const json = await res.json().catch(() => null);
      if (state.auth !== session) return;
      const patch = json?.recovered?.[numId];
      if (patch?.time_series) {
        act.time_series = patch.time_series;
        if (patch.splits) act.splits = patch.splits;
        if (patch.route_preview) act.route_preview = patch.route_preview;
      }
    }
  } catch (_) {
  } finally {
    _tsLoadingIds.delete(numId);
    if (state.auth === session && seriesAttempted.has(act) &&
        state.workoutViewMode === "detail" && Number(state.selectedActivityId) === numId) renderWorkouts();
  }
}

const _routeHydrateTried = new Set();
const _routeHydrateQueue = new Set();
let _routeHydrateAuth = null;
let _routeHydrateTimer = null;
let _routeHydrateInFlight = false;
let _routeHydrateRounds = 0;
let _routeBackfillSupported = true;
const _INDOOR_ROUTE_RE = /indoor|treadmill|strength|weight|meditat|breath|yoga|pilates|elliptical|stair|virtual|swim.*lap/i;

function isOutdoorGpsRouteCandidate(a) {
  if (!a || !Number.isFinite(Number(a.activity_id))) return false;
  if (window.getActivityRoutePoints(a)) return false;
  if (String(a.source_app || "").toLowerCase() === "manual") return false;
  if (_INDOOR_ROUTE_RE.test(String(a.activity_type || ""))) return false;
  const hasStart =
    a.start_lat != null &&
    a.start_lon != null &&
    Number.isFinite(Number(a.start_lat)) &&
    Number.isFinite(Number(a.start_lon)) &&
    (Number(a.start_lat) !== 0 || Number(a.start_lon) !== 0);
  if (hasStart) return true;
  return Number(a.distance_meters || 0) >= 200 && getWorkoutSportMode(a) === "cardio";
}

function resetRouteHydrateStateIfAuthChanged() {
  if (_routeHydrateAuth !== state.auth) {
    _routeHydrateAuth = state.auth;
    _routeHydrateTried.clear();
    _routeHydrateQueue.clear();
    _routeHydrateRounds = 0;
    _routeBackfillSupported = true;
    if (_routeHydrateTimer) {
      clearTimeout(_routeHydrateTimer);
      _routeHydrateTimer = null;
    }
  }
}

async function flushMissingRoutePreviews() {
  _routeHydrateTimer = null;
  resetRouteHydrateStateIfAuthChanged();
  if (_routeHydrateInFlight || _routeHydrateRounds >= 3) return;
  if (!state.auth?.authenticated || !state.auth?.userId) return;
  if (!window.VitalArcFresh?.active?.() || !document.documentElement.hasAttribute("data-ufuk")) return;
  const batchIds = [..._routeHydrateQueue].slice(0, 8);
  if (!batchIds.length) return;
  for (const id of batchIds) {
    _routeHydrateQueue.delete(id);
    _routeHydrateTried.add(id);
  }
  const session = state.auth;
  const uid = session.userId;
  _routeHydrateInFlight = true;
  _routeHydrateRounds++;
  let updated = 0;
  try {
    const byId = new Map((state.activities || []).map((a) => [Number(a.activity_id), a]));
    const dbIds = batchIds.filter((id) => {
      const a = byId.get(id);
      return a && a.time_series === undefined;
    });
    if (dbIds.length && typeof sb !== "undefined" && sb?.from) {
      try {
        const { data, error } = await sb
          .from("activities")
          .select("activity_id,time_series")
          .eq("user_id", uid)
          .in("activity_id", dbIds);
        if (state.auth !== session) return;
        if (!error && Array.isArray(data)) {
          for (const row of data) {
            const act = byId.get(Number(row.activity_id));
            if (!act) continue;
            if (act.time_series === undefined) act.time_series = row.time_series || null;
            const preview = window.downsampleRoutePoints(row.time_series?.route, 28);
            if (preview && !window.getActivityRoutePoints({ route_preview: act.route_preview })) {
              act.route_preview = preview;
              updated++;
            }
          }
        }
      } catch (_) {}
    }

    const garminIds = batchIds.filter((id) => {
      const a = byId.get(id);
      if (!a || window.getActivityRoutePoints(a)) return false;
      const src = String(a.source_app || "").toLowerCase();
      return src === "garmin" || (!src && !isHcAccount());
    });
    if (garminIds.length && _routeBackfillSupported && typeof apiCall === "function") {
      try {
        const res = await apiCall({ action: "backfillActivityRoutes", activity_ids: garminIds });
        if (state.auth !== session) return;
        if (res && res.status === 400) {
          _routeBackfillSupported = false;
        } else if (res && res.ok) {
          const json = await res.json().catch(() => null);
          if (state.auth !== session) return;
          if (json?.ok && json.routes && typeof json.routes === "object") {
            for (const [k, pts] of Object.entries(json.routes)) {
              const act = byId.get(Number(k));
              const norm = window.normalizeRoutePoints(pts);
              if (act && norm) {
                act.route_preview = norm;
                if (!window.normalizeRoutePoints?.(act.time_series?.route)) {
                  seriesAttempted.delete(act);
                  delete act.time_series;
                }
                updated++;
              }
            }
          }
        }
      } catch (_) {
        _routeBackfillSupported = false;
      }
    }

    if (
      updated > 0 &&
      state.auth === session &&
      window.VitalArcFresh?.active?.() &&
      document.documentElement.hasAttribute("data-ufuk") &&
      state._activeTab === "workouts"
    ) {
      renderWorkouts();
    }
  } finally {
    _routeHydrateInFlight = false;
    if (
      state.auth === session &&
      _routeHydrateQueue.size > 0 &&
      _routeHydrateRounds < 3 &&
      !_routeHydrateTimer
    ) {
      _routeHydrateTimer = setTimeout(flushMissingRoutePreviews, 0);
    }
  }
}

window.ensureMissingRoutePreviews = function (items) {
  resetRouteHydrateStateIfAuthChanged();
  if (!Array.isArray(items) || !items.length) return;
  if (!state.auth?.authenticated || !state.auth?.userId) return;
  if (!window.VitalArcFresh?.active?.() || !document.documentElement.hasAttribute("data-ufuk")) return;
  if (_routeHydrateRounds >= 3) return;
  let added = false;
  for (const a of items) {
    if (!isOutdoorGpsRouteCandidate(a)) continue;
    const id = Number(a.activity_id);
    if (_routeHydrateTried.has(id) || _routeHydrateQueue.has(id)) continue;
    _routeHydrateQueue.add(id);
    added = true;
  }
  if (added && !_routeHydrateInFlight && !_routeHydrateTimer) {
    _routeHydrateTimer = setTimeout(flushMissingRoutePreviews, 0);
  }
};

// Km bölümleri: DB'de yoksa motor Garmin'den bir kez çekip activities.splits'e önbelleğe alır
const _splitsLoadingIds = new Set();
async function ensureActivitySplits(act) {
  const numId = Number(act?.activity_id);
  if (!Number.isFinite(numId) || !state.auth.authenticated) return;
  if (act.splits != null || _splitsLoadingIds.has(numId)) return;
  const session = state.auth;
  _splitsLoadingIds.add(numId);
  let result;
  try {
    const res = await apiCall({ action: "activitySplits", activity_id: numId });
    const json = await res.json().catch(() => null);
    result = json?.ok && json.splits ? json.splits : { source: "none", items: [], unavailable: true };
  } catch (_) {
    result = { source: "none", items: [], unavailable: true };
  } finally {
    _splitsLoadingIds.delete(numId);
  }
  if (state.auth !== session) return;
  // İstek sürerken liste yenilenmiş olabilir: güncel nesneye de yaz
  const cur = (state.activities || []).find((a) => Number(a.activity_id) === numId);
  if (!act.splits?.items?.length) act.splits = result;
  if (cur && cur !== act && cur.splits == null) cur.splits = result;
  if (state.workoutViewMode === "detail" && Number(state.selectedActivityId) === numId) {
    renderActivitySplits(cur || act, getWorkoutSportMode(cur || act));
  }
}

function isCyclingActivity(act) {
  return /cycl|bik|ride/.test(String(act?.activity_type || "").toLowerCase());
}

function fmtSplitPace(paceSec) {
  const s = Math.round(Number(paceSec || 0));
  if (!(s > 0)) return "--";
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function renderActivitySplits(act, sportMode) {
  if (window.VitalArcFresh?.active()) return VitalArcSport.splits(act);
  const card = document.getElementById("wk-splits-card");
  const list = document.getElementById("wk-splits-list");
  const badge = document.getElementById("wk-splits-badge");
  const sub = document.getElementById("wk-splits-sub");
  if (!card || !list) return;
  const typeKey = String(act?.activity_type || "").toLowerCase();
  const eligible = sportMode === "cardio" && Number(act?.distance_meters || 0) >= 500 && !/swim/.test(typeKey);
  if (!eligible) {
    card.classList.add("hidden");
    return;
  }
  card.classList.remove("hidden");
  const cycling = isCyclingActivity(act);
  if (sub) sub.textContent = cycling ? "Her kilometrede hız, nabız ve rakım" : "Her kilometrede tempo, nabız ve rakım";

  if (act.splits == null) {
    if (badge) badge.textContent = "--";
    list.innerHTML = `<div class="wk-splits-note">Km bölümleri yükleniyor…</div>`;
    // time_series okunduysa (DB satırı geldi ya da yenilemede korundu) bölümleri motordan iste;
    // okunmadıysa ensureActivityTimeSeries splits'i de getirip yeniden çizer
    if (act.time_series !== undefined) ensureActivitySplits(act);
    return;
  }
  const items = Array.isArray(act.splits?.items) ? act.splits.items.filter((x) => Number(x?.pace_s_km) > 0) : [];
  if (!items.length) {
    if (badge) badge.textContent = "--";
    list.innerHTML = `<div class="wk-splits-note">${act.splits?.unavailable && !isHcAccount() ? "Km bölümleri şu an alınamadı; Garmin bağlantısı yenilenince tekrar denenecek." : "Bu aktivite için km bölümü verisi yok."}</div>`;
    return;
  }

  const full = items.filter((x) => Number(x.dist_m) >= 950);
  const ranked = full.length >= 2 ? full : [];
  const fastest = ranked.length ? ranked.reduce((a, b) => (b.pace_s_km < a.pace_s_km ? b : a)) : null;
  const slowest = ranked.length ? ranked.reduce((a, b) => (b.pace_s_km > a.pace_s_km ? b : a)) : null;
  const paces = items.map((x) => Number(x.pace_s_km));
  const minP = Math.min(...paces);
  const maxP = Math.max(...paces);
  const speedOf = (p) => 3600 / p;
  const fmtVal = (p) => (cycling ? speedOf(p).toFixed(1) : fmtSplitPace(p));

  if (badge) {
    badge.textContent = fastest
      ? `En hızlı ${fastest.idx}. km · ${fmtVal(fastest.pace_s_km)}${cycling ? " km/sa" : "/km"}`
      : `${items.length} bölüm`;
  }

  const head = `<div class="wk-split-head"><span>Km</span><span>${cycling ? "km/sa" : "Tempo"}</span><span></span><span>Nabız</span><span>Rakım</span></div>`;
  const rows = items
    .map((x) => {
      const p = Number(x.pace_s_km);
      // Hızlı bölüm daha uzun bar: en yavaş %28, en hızlı %100
      const ratio = maxP > minP ? (maxP - p) / (maxP - minP) : 1;
      const w = Math.round(28 + ratio * 72);
      const cls = [
        fastest && x.idx === fastest.idx && fastest.pace_s_km !== slowest?.pace_s_km ? "is-fast" : "",
        slowest && x.idx === slowest.idx && fastest?.pace_s_km !== slowest.pace_s_km ? "is-slow" : "",
        Number(x.dist_m) < 950 ? "wk-split-partial" : "",
      ].filter(Boolean).join(" ");
      const kmLbl = Number(x.dist_m) < 950 ? (Number(x.dist_m) / 1000).toFixed(2) : String(x.idx);
      const g = Number(x.elev_gain || 0);
      const l = Number(x.elev_loss || 0);
      const elTxt = x.elev_gain == null && x.elev_loss == null ? "--" : g >= l ? `+${g}` : `−${l}`;
      return `<div class="wk-split-row ${cls}">
        <span class="wk-split-km mono">${escapeHtml(kmLbl)}</span>
        <span class="wk-split-pace mono">${escapeHtml(fmtVal(p))}</span>
        <span class="wk-split-bar"><i style="width:${w}%;"></i></span>
        <span class="wk-split-hr mono">${x.avg_hr ? Number(x.avg_hr) : "--"}</span>
        <span class="wk-split-el mono">${escapeHtml(elTxt)}${elTxt !== "--" ? " m" : ""}</span>
      </div>`;
    })
    .join("");
  const note = act.splits?.source === "laps" ? `<div class="wk-splits-note">Saat tur (lap) kayıtlarından gösteriliyor.</div>` : "";
  list.innerHTML = head + rows + note;
}

window.selectActivity = function (id) {
  const numId = Number(id);
  if (!Number.isFinite(numId)) return;
  state.selectedActivityId = numId;
  state.workoutViewMode = "detail";
  renderWorkouts();
  ensureActivityTimeSeries(numId);
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.closeWorkoutDetail = function () {
  state.workoutViewMode = "list";
  renderWorkouts();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// v232 — Raporlar: her dönem (Gün/Hafta/Ay/Yıl) aynı yapı: 3 özet sayı → bulgular → ne yapmalı.
// Yalnız raporda gerçekten olan alanlar gösterilir; ayrıntılı kartlar "Ayrıntılar" (#rep-details) altında durur.
const REP_DAY_FMT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", timeZone: "UTC" });
const REP_SHORT_FMT = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
function repDate(iso, fmt = REP_DAY_FMT) {
  const d = new Date(`${String(iso || "").slice(0, 10)}T12:00:00Z`);
  return Number.isFinite(d.getTime()) ? fmt.format(d) : "";
}
function repDelta(v, unit = "", inverse = false, digits = 0) {
  if (v == null || !Number.isFinite(Number(v))) return { d: "", tone: "" };
  const n = Number(v);
  const abs = Math.abs(n);
  const body =
    unit === "dk" && abs >= 90
      ? `${Math.floor(abs / 60)} sa ${abs % 60} dk`
      : `${abs.toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit ? ` ${unit}` : ""}`;
  const txt = n === 0 ? "değişmedi" : `${n > 0 ? "+" : "−"}${body}`;
  return { d: txt, tone: n === 0 ? "" : (n > 0) !== inverse ? "good" : "warn" };
}
function repHm(sec) {
  if (sec == null || !Number.isFinite(Number(sec))) return "--";
  const m = Math.round(Number(sec) / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function buildReportSummary(mode) {
  if (mode === "weekly") {
    const w = state.weekly;
    if (!w) return { empty: "Henüz haftalık rapor yok. Haftalık rapor her pazartesi sabahı hazırlanır." };
    const d = w.wow_deltas || {};
    const mf = w.mvp_and_flags || {};
    const start = String(w.week_start_date || "");
    const endD = new Date(`${start}T12:00:00Z`);
    endD.setUTCDate(endD.getUTCDate() + 6);
    const end = endD.toISOString().slice(0, 10);
    const r = repDelta(d.readiness_delta, "", false);
    const sl = repDelta(d.sleep_delta_score, "", false);
    const km = repDelta(d.distance_delta_km, "km", false, 1);
    const today = getIstanbulTodayIso();
    let acts = [];
    if (today >= start && today <= end) {
      const todayName = IST_WEEKDAY_LONG_TR_FMT.format(new Date()).toLocaleLowerCase("tr-TR");
      const rows = Array.isArray(w.weekly_schedule) ? w.weekly_schedule : [];
      const i = rows.findIndex((x) => String(x?.day || "").toLocaleLowerCase("tr-TR") === todayName);
      if (i >= 0) acts = rows.slice(i, i + 3).map((x) => `${x.day}: ${[x.focus, x.plan].filter(Boolean).join(" — ")}`);
    }
    return {
      range: `${repDate(start, REP_SHORT_FMT)} – ${repDate(end, REP_SHORT_FMT)} · önceki haftaya göre`,
      kpis: [
        { l: "Hazırlık ort.", v: d.readiness_avg ?? "--", ...r },
        { l: "Uyku puanı", v: d.sleep_avg_score ?? "--", ...sl },
        { l: "Mesafe", v: d.distance_km != null ? `${String(d.distance_km).replace(".", ",")} km` : "--", ...km },
      ],
      finds: [
        mf.mvp && { t: mf.mvp, tone: "good" },
        mf.attention_flag && { t: mf.attention_flag, tone: "warn" },
      ].filter(Boolean),
      acts,
    };
  }
  if (mode === "monthly") {
    const m = state.monthly;
    if (!m) return { empty: "Henüz aylık rapor yok. Aylık rapor ayın ilk günü hazırlanır." };
    const mom = m.mom_deltas || {};
    const b = m.ceo_brief || {};
    const kpi = (l, it, fmt, unit) => {
      const dd = it?.previous != null ? repDelta(it.delta, unit) : { d: it?.current != null ? "ilk ay" : "", tone: "" };
      return { l, v: it?.current != null ? fmt(it.current) : "--", ...dd };
    };
    const [y, mo] = String(m.month_key || "").split("-");
    return {
      range: `${TR_MONTHS_LONG[Number(mo) - 1] || m.month_key} ${y || ""} · son 30 gün, önceki 30 güne göre`,
      kpis: [
        kpi("Hazırlık ort.", mom.readiness, (v) => v, ""),
        kpi("Uyku puanı", mom.sleep, (v) => v, ""),
        kpi("Günlük adım", mom.steps, (v) => Number(v).toLocaleString("tr-TR"), "adım"),
      ],
      finds: [
        b.biggest_win && { t: b.biggest_win, tone: "good" },
        b.biggest_risk && { t: b.biggest_risk, tone: "warn" },
      ].filter(Boolean),
      acts: Array.isArray(b.ceo_actions) ? b.ceo_actions.filter(Boolean).slice(0, 3) : [],
    };
  }
  if (mode === "yearly") {
    const days = Array.isArray(state.biometrics) ? state.biometrics : [];
    if (!days.length) return { empty: "Yıllık özet için henüz yeterli günlük veri yok." };
    const acts = Array.isArray(state.activities) ? state.activities : [];
    const byMonth = new Map();
    for (const d of days) {
      const ym = String(d.log_date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      if (!byMonth.has(ym)) byMonth.set(ym, []);
      byMonth.get(ym).push(d);
    }
    const months = [...byMonth.entries()]
      .map(([ym, ds]) => ({ ym, n: ds.length, r: computeAvg(ds.map((d) => d.readiness_score)), rhr: computeAvg(ds.map((d) => d.rhr)) }))
      .sort((a, b) => a.ym.localeCompare(b.ym));
    const rated = months.filter((x) => x.r != null && x.n >= 7);
    const best = rated.slice().sort((a, b) => b.r - a.r)[0];
    const worst = rated.slice().sort((a, b) => a.r - b.r)[0];
    const finds = [];
    if (best && worst && best.ym !== worst.ym) {
      finds.push({ t: `En yüksek hazırlık ${fmtMonthLabel(best.ym, true)} ayında (${Math.round(best.r)}), en düşük ${fmtMonthLabel(worst.ym, true)} ayında (${Math.round(worst.r)}).`, tone: "good" });
    }
    const rhrMonths = months.filter((x) => x.rhr != null && x.n >= 7);
    if (rhrMonths.length >= 2) {
      const first = rhrMonths[0];
      const last = rhrMonths[rhrMonths.length - 1];
      const diff = Math.round(last.rhr - first.rhr);
      if (diff !== 0) {
        finds.push({
          t: `Dinlenik nabzın ${fmtMonthLabel(first.ym, true)} ayından bu yana ${Math.abs(diff)} atım/dk ${diff < 0 ? "düştü (kondisyon iyileşiyor)" : "yükseldi"}.`,
          tone: diff < 0 ? "good" : "warn",
        });
      }
    }
    const avgR = computeAvg(days.map((d) => d.readiness_score));
    const avgRhr = computeAvg(days.map((d) => d.rhr));
    return {
      range: `Son ${months.length} ay · ${days.length} kayıtlı gün`,
      kpis: [
        { l: "Hazırlık ort.", v: avgR != null ? Math.round(avgR) : "--", d: "", tone: "" },
        { l: "Antrenman", v: acts.length, d: "", tone: "" },
        { l: "Dinlenik nabız", v: avgRhr != null ? Math.round(avgRhr) : "--", d: "atım/dk", tone: "" },
      ],
      finds,
      acts: [],
    };
  }
  // daily
  const days = Array.isArray(state.biometrics) ? state.biometrics : [];
  const latest = days[0];
  if (!latest) return { empty: "Henüz günlük veri yok. Saatin eşitlendiğinde günün özeti burada görünür." };
  const prev = days[1] || {};
  const brief = latest.ai_daily_brief || {};
  const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
  const diff = (a, b) => (num(a) != null && num(b) != null ? num(a) - num(b) : null);
  const sleepMin = diff(latest.sleep_seconds, prev.sleep_seconds);
  const stepDiff = diff(latest.steps, prev.steps);
  const isToday = String(latest.log_date || "") === getIstanbulTodayIso();
  return {
    range: `${isToday ? "Bugün, " : ""}${repDate(latest.log_date)} · bir önceki güne göre`,
    kpis: [
      { l: "Hazırlık", v: latest.readiness_score ?? "--", ...repDelta(diff(latest.readiness_score, prev.readiness_score)) },
      { l: "Uyku", v: repHm(latest.sleep_seconds), ...repDelta(sleepMin != null ? Math.round(sleepMin / 60) : null, "dk") },
      { l: "Adım", v: num(latest.steps) != null ? num(latest.steps).toLocaleString("tr-TR") : "--", ...repDelta(stepDiff) },
    ],
    finds: [
      brief.headline && { t: brief.headline, tone: Number(latest.readiness_score) >= 70 ? "good" : "warn" },
      brief.morning_coach_note && { t: brief.morning_coach_note, tone: "" },
    ].filter(Boolean),
    acts: [brief.strength_prescription, brief.evening_walk_plan].filter(Boolean),
  };
}

function renderReportSummary() {
  if (window.VitalArcFresh?.active()) return VitalArcSport.report();
  const box = document.getElementById("rep-summary");
  if (!box) return;
  const s = buildReportSummary(state.ceoMode || "daily");
  if (s.empty) {
    box.innerHTML = `<div class="card rep-empty">${escapeHtml(s.empty)}</div>`;
    return;
  }
  const kpis = s.kpis
    .map(
      (k) => `<div class="card rep-kpi"><span class="rep-kpi-l">${escapeHtml(k.l)}</span><strong class="rep-kpi-v">${escapeHtml(k.v)}</strong>${
        k.d ? `<span class="rep-kpi-d mono${k.tone ? ` is-${k.tone}` : ""}">${escapeHtml(k.d)}</span>` : ""
      }</div>`
    )
    .join("");
  const finds = s.finds.length
    ? `<h3 class="rep-h">Bu dönemin bulguları</h3><div class="card rep-list">${s.finds
        .map((f) => `<div class="rep-row"><span class="rep-dot${f.tone ? ` is-${f.tone}` : ""}" aria-hidden="true"></span><span>${escapeHtml(f.t)}</span></div>`)
        .join("")}</div>`
    : "";
  const acts = s.acts.length
    ? `<h3 class="rep-h">Ne yapmalı</h3><div class="card rep-list">${s.acts
        .map((a, i) => `<div class="rep-row"><span class="rep-num" aria-hidden="true">${i + 1}</span><span>${escapeHtml(a)}</span></div>`)
        .join("")}</div>`
    : "";
  box.innerHTML = `<div class="rep-range mono">${escapeHtml(s.range)}</div><div class="rep-kpis">${kpis}</div>${finds}${acts}`;
}

document.addEventListener(
  "toggle",
  (ev) => {
    if (ev.target?.id !== "rep-details" || !ev.target.open) return;
    // Kapalı <details> içindeki grafikler 0×0 çizilir; açılınca geçerli dönemi yeniden çiz.
    requestAnimationFrame(() => {
      window.switchCeoMode(state.ceoMode || "daily");
      Object.values(state.charts || {}).forEach((c) => {
        try {
          c?.resize?.();
        } catch (_) {}
      });
    });
  },
  true
);

window.switchCeoMode = function (mode) {
  const validModes = ["daily", "weekly", "monthly", "yearly"];
  state.ceoMode = validModes.includes(mode) ? mode : "daily";
  for (const m of validModes) {
    document.getElementById(`ceo-btn-${m}`)?.classList.toggle("active", state.ceoMode === m);
    document.getElementById(`ceo-${m}-view`)?.classList.toggle("hidden", state.ceoMode !== m);
  }
  if (state.ceoMode === "daily") {
    try {
      renderCustomCompareChart();
    } catch (_) {}
  } else if (state.ceoMode === "weekly") {
    renderWeekly();
  } else if (state.ceoMode === "monthly") {
    renderMonthly();
  } else if (state.ceoMode === "yearly") {
    renderYearly();
  }
  renderReportSummary();
};

function renderWeekly() {
  renderWeeklyPair();
  const w = state.weekly;
  if (!w) {
    document.getElementById("weekly-date-label").textContent = "Henüz haftalık rapor oluşturulmadı";
    document.getElementById("weekly-exec-summary").textContent = "Haftalık yönetici özetini görmek için sağ üstteki 'Bülteni Yenile' butonuna basın.";
    document.getElementById("weekly-wow-grid").innerHTML = "";
    document.getElementById("weekly-scorecard").innerHTML = "";
    document.getElementById("weekly-mvp-flags").innerHTML = "";
    document.getElementById("weekly-cardio-strength").innerHTML = "";
    document.getElementById("weekly-schedule-cards").innerHTML = "";
    return;
  }

  document.getElementById("weekly-date-label").textContent = `Hafta başlangıcı: ${w.week_start_date}`;
  document.getElementById("weekly-exec-summary").textContent = w.ai_executive_summary || "";

  const d = w.wow_deltas || {};
  const deltaBadge = (val, unit, inverse = false) => {
    const good = inverse ? val <= 0 : val >= 0;
    const sign = val > 0 ? "+" : "";
    return `<span class="badge ${good ? "badge-ok" : "badge-warn"}">${sign}${val} ${unit}</span>`;
  };

  const kpis = [
    { label: "Haftalık Ort. Toparlanma", val: `${d.hrv_avg_ms ?? "--"} puan`, badge: deltaBadge(d.hrv_delta_ms ?? 0, "puan") },
    { label: "Dinlenik Nabız", val: `${d.rhr_avg_bpm ?? "--"} atım/dk`, badge: deltaBadge(d.rhr_delta_bpm ?? 0, "atım/dk", true) },
    { label: "Uyku / Hazırlık", val: `${d.sleep_avg_score ?? "--"} / ${d.readiness_avg ?? "--"}`, badge: deltaBadge(d.readiness_delta ?? 0, "puan") },
    { label: "Kardiyo Mesafesi", val: `${d.distance_km ?? "--"} km`, badge: deltaBadge(d.distance_delta_km ?? 0, "km") },
    { label: "Kuvvet Seansı", val: `${d.strength_sessions ?? "--"} seans`, badge: deltaBadge(d.strength_delta ?? 0, "seans") },
    { label: "Toplam Dambıl Hacmi", val: `${w.cardio_vs_strength?.strength_volume_kg ?? 0} kg`, badge: `<span class="badge badge-info">Kuvvet</span>` },
  ];

  document.getElementById("weekly-wow-grid").innerHTML = kpis
    .map(
      (k) => `
      <div class="corridor-card">
        <div class="corridor-top"><span class="card-sub">${escapeHtml(k.label)}</span>${k.badge}</div>
        <div class="corridor-val mono">${escapeHtml(k.val)}</div>
      </div>`
    )
    .join("");

  const goals = w.cardio_vs_strength?.goal_scorecard || [];
  document.getElementById("weekly-scorecard").innerHTML = `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Hedef</th><th>Beklenen</th><th>Gerçekleşen</th><th>Durum</th></tr></thead>
        <tbody>
          ${goals
            .map(
              (g) => `<tr>
                <td>${escapeHtml(g.goal)}</td>
                <td class="mono">${escapeHtml(g.target)}</td>
                <td class="mono">${escapeHtml(g.actual)}</td>
                <td><span class="badge ${g.status === "PASS" ? "badge-ok" : "badge-warn"}">${g.status === "PASS" ? "TAMAM" : "DİKKAT"}</span></td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>`;

  const mf = w.mvp_and_flags || {};
  document.getElementById("weekly-mvp-flags").innerHTML = `
    <div class="coach-block"><h4>🏆 Haftanın En Güçlü Değeri</h4><p>${escapeHtml(mf.mvp || "--")}</p></div>
    <div class="coach-block" style="border-left-color:var(--amber);"><h4>⚠️ Dikkat Edilmesi Gerekenler</h4><p>${escapeHtml(mf.attention_flag || "--")}</p></div>
  `;

  const zList = w.zone_distribution || [];
  const zCtx = document.getElementById("weeklyZonesChart");
  if (zCtx) {
    const ink = document.documentElement.hasAttribute("data-ufuk") ? getComputedStyle(zCtx).getPropertyValue("--sea-muted").trim() : "";
    if (state.charts.weeklyZones) {
      state.charts.weeklyZones.destroy();
      state.charts.weeklyZones = null;
    }
    if (typeof Chart !== "undefined") {
      state.charts.weeklyZones = new Chart(zCtx, {
        type: "bar",
        data: {
          labels: zList.map((z) => z.zone),
          datasets: [{ label: "Dakika", data: zList.map((z) => z.minutes), backgroundColor: ["#64748b", "#34c78a", "#38bdf8", "#f59e0b", "#ef4444"], borderRadius: 8 }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: { x: { ticks: { color: ink || "#cbd5e1" }, grid: { display: false } }, y: { ticks: { color: ink || "#94a3b8" }, grid: { color: "rgba(148,163,184,0.08)" } } },
        },
      });
    }
  }

  const cs = w.cardio_vs_strength || {};
  document.getElementById("weekly-cardio-strength").innerHTML = `
    <div class="weather-kpis">
      <div class="mini-box"><div class="mini-box-lbl">Kardiyo</div><div class="mini-box-val mono">${escapeHtml(cs.cardio_sessions ?? 0)} seans · ${escapeHtml(cs.cardio_minutes ?? 0)} dk</div></div>
      <div class="mini-box"><div class="mini-box-lbl">Kuvvet (Dambıl)</div><div class="mini-box-val mono">${escapeHtml(cs.strength_sessions ?? 0)} seans · ${escapeHtml(cs.strength_minutes ?? 0)} dk</div></div>
    </div>
  `;

  const sched = w.weekly_schedule || [];
  const fc = w.weather_forecast_7d || [];
  const todayDayTr = IST_WEEKDAY_LONG_TR_FMT.format(new Date());
  document.getElementById("weekly-schedule-cards").innerHTML = sched
    .map((row, i) => {
      const wDay = fc[i] || {};
      const isToday = String(row?.day || "").toLocaleLowerCase("tr-TR") === todayDayTr.toLocaleLowerCase("tr-TR");
      return `
      <div class="day-card ${isToday ? "today-card" : ""}">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>${escapeHtml(row.day)}</strong>
          <span class="badge badge-info">${escapeHtml(row.intensity)}</span>
        </div>
        <div style="font-size:11.5px; color:var(--emerald); font-weight:700;">${escapeHtml(row.focus)}</div>
        <div style="font-size:12px; color:var(--text-secondary); flex:1;">${escapeHtml(row.plan)}</div>
        <div class="mono" style="font-size:11px; color:var(--text-muted); border-top:1px solid var(--border); padding-top:6px;">
          ${wDay.temp_max != null ? `${escapeHtml(wDay.temp_min)}–${escapeHtml(wDay.temp_max)}°C · 💧%${escapeHtml(wDay.precip_prob)}` : "--"}
        </div>
      </div>`;
    })
    .join("");
}

function renderMonthly() {
  const m = state.monthly;
  const periodEl = document.getElementById("monthly-period-label");
  const trajBadge = document.getElementById("monthly-trajectory-badge");
  const headlineEl = document.getElementById("monthly-ceo-headline");
  const whereEl = document.getElementById("monthly-where-boxes");
  const kpiGrid = document.getElementById("monthly-kpi-grid");
  const calGrid = document.getElementById("monthly-consistency-grid");
  const actBox = document.getElementById("monthly-actions-box");
  if (!headlineEl || !kpiGrid) return;

  if (!m) {
    if (periodEl) periodEl.textContent = "Henüz aylık yönetici raporu üretilmedi";
    if (trajBadge) {
      trajBadge.textContent = "Hazır Bekliyor";
      trajBadge.className = "badge badge-info";
    }
    headlineEl.textContent = "Son 30 günün özetini görmek için sağ üstteki 'Aylık CEO Raporunu Oluştur' butonuna tıklayın.";
    if (whereEl) whereEl.innerHTML = "";
    kpiGrid.innerHTML = "";
    if (calGrid) calGrid.innerHTML = `<p class="card-sub" style="grid-column:1/-1;">Veri oluşturulduğunda 30 günlük takvim burada görünür.</p>`;
    if (actBox) actBox.innerHTML = "";
    return;
  }

  const k = m.kpis || {};
  const mom = m.mom_deltas || {};
  const brief = m.ceo_brief || {};
  const traj = brief.trajectory || "Dengede";
  if (periodEl) periodEl.textContent = `Dönem: ${m.month_key} · Son 30 günde ${k.days_recorded ?? 0} kayıtlı gün, ${k.workouts_count ?? 0} antrenman (${k.total_km ?? 0} km)`;
  if (trajBadge) {
    trajBadge.textContent = traj;
    trajBadge.className = `badge ${traj === "Yükselişte" ? "badge-ok" : traj === "Dikkat Gerektiriyor" ? "badge-warn" : "badge-info"}`;
  }
  headlineEl.textContent = brief.verdict_headline || "--";

  if (whereEl) {
    whereEl.innerHTML = `
      <div class="coach-block"><h4>📍 Neredeyiz?</h4><p>${escapeHtml(brief.where_we_are || "--")}</p></div>
      <div class="coach-block" style="border-left-color:var(--cyan);"><h4>🧭 Nereye Gidiyoruz?</h4><p>${escapeHtml(brief.where_we_are_going || "--")}</p></div>
    `;
  }

  const trendBadge = (item, unit) => {
    if (!item || item.current == null) return `<span class="badge badge-info">Veri Bekleniyor</span>`;
    if (item.previous == null) return `<span class="badge badge-info">İlk 30G Baz</span>`;
    const st = item.status || "STABLE";
    const sign = item.delta > 0 ? "+" : "";
    const arrow = st === "IMPROVING" ? "↑ Gelişiyor" : st === "DECLINING" ? "↓ Geriliyor" : "→ Stabil";
    const cls = st === "IMPROVING" ? "badge-ok" : st === "DECLINING" ? "badge-warn" : "badge-info";
    return `<span class="badge ${cls}">${arrow} (${escapeHtml(sign)}${escapeHtml(item.delta)} ${escapeHtml(unit)})</span>`;
  };

  const kpiCards = [
    { label: "Ortalama Hazırlık", val: mom.readiness?.current != null ? `${mom.readiness.current}/100` : "--", item: mom.readiness, unit: "puan" },
    { label: "Ortalama Uyku Puanı", val: mom.sleep?.current != null ? `${mom.sleep.current}/100` : "--", item: mom.sleep, unit: "puan" },
    { label: "Gece Toparlanması", val: mom.hrv?.current != null ? `${mom.hrv.current} puan` : "--", item: mom.hrv, unit: "puan" },
    { label: "Dinlenik Nabız", val: mom.rhr?.current != null ? `${mom.rhr.current} atım/dk` : "--", item: mom.rhr, unit: "atım" },
    { label: "Kondisyon (VO2 Max)", val: mom.vo2_max?.current != null ? `${mom.vo2_max.current}` : "--", item: mom.vo2_max, unit: "" },
    { label: "Günlük Ort. Adım", val: mom.steps?.current != null ? Number(mom.steps.current).toLocaleString("tr-TR") : "--", item: mom.steps, unit: "adım" },
  ];

  kpiGrid.innerHTML = kpiCards
    .map(
      (c) => `
      <div class="corridor-card">
        <div class="corridor-top"><span class="card-sub">${escapeHtml(c.label)}</span>${trendBadge(c.item, c.unit)}</div>
        <div class="corridor-val mono">${escapeHtml(c.val)}</div>
        <div class="card-sub">Önceki 30 gün: ${c.item?.previous != null ? escapeHtml(String(c.item.previous)) : "--"}</div>
      </div>`
    )
    .join("");

  const cal = Array.isArray(m.consistency_calendar) ? m.consistency_calendar : [];
  if (calGrid) {
    calGrid.innerHTML = cal.length
      ? cal
          .map((d) => {
            const cls = d.level === "peak" ? "hm-peak" : d.level === "good" ? "hm-good" : d.level === "moderate" ? "hm-moderate" : d.level === "low" ? "hm-low" : "hm-empty";
            const tooltip = `${d.date}: Hazırlık ${d.readiness_score ?? "--"}, ${d.workouts_count || 0} antrenman${d.workout_names?.length ? ` (${d.workout_names.join(", ")})` : ""}`;
            return `
            <div class="heatmap-cell ${cls}" title="${escapeHtml(tooltip)}">
              <strong class="mono">${escapeHtml(d.day_num)}</strong>
              <span style="font-size:10px; opacity:0.9;">${d.workouts_count > 0 ? `🏃${escapeHtml(d.workouts_count)}` : d.readiness_score != null ? `${escapeHtml(d.readiness_score)}` : "·"}</span>
            </div>`;
          })
          .join("")
      : `<p class="card-sub" style="grid-column:1/-1;">Takvim verisi henüz yok.</p>`;
  }

  if (actBox) {
    const actions = Array.isArray(brief.ceo_actions) ? brief.ceo_actions : [];
    actBox.innerHTML = `
      <div class="coach-block"><h4>🏆 Ayın En Büyük Kazanımı</h4><p>${escapeHtml(brief.biggest_win || "--")}</p></div>
      <div class="coach-block" style="border-left-color:var(--amber);"><h4>⚠️ En Büyük Risk</h4><p>${escapeHtml(brief.biggest_risk || "--")}</p></div>
      <div class="coach-block" style="border-left-color:var(--purple);">
        <h4>🎯 Gelecek Ay İçin 3 CEO Aksiyonu</h4>
        <ul style="margin:6px 0 0 18px; color:var(--text-secondary); font-size:13px;">
          ${actions.map((a) => `<li>${escapeHtml(a)}</li>`).join("") || "<li>Düzenli uyku ve antrenman ritmini koru.</li>"}
        </ul>
      </div>
    `;
  }
}

const TR_MONTHS_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const TR_MONTHS_LONG = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

function fmtMonthLabel(ymKey, longForm = false) {
  const [y, m] = String(ymKey || "").split("-");
  const idx = Number(m) - 1;
  const list = longForm ? TR_MONTHS_LONG : TR_MONTHS_SHORT;
  return idx >= 0 && idx < 12 ? `${list[idx]} ${longForm ? y : y.slice(2)}` : ymKey;
}

function renderYearly() {
  const periodEl = document.getElementById("yearly-period-label");
  const sampleBadge = document.getElementById("yearly-sample-badge");
  const summaryEl = document.getElementById("yearly-exec-summary");
  const kpiGrid = document.getElementById("yearly-kpi-grid");
  const monthsGrid = document.getElementById("yearly-months-grid");
  const chartCanvas = document.getElementById("yearlyTrendChart");
  if (!kpiGrid || !monthsGrid) return;

  const days = Array.isArray(state.biometrics) ? state.biometrics : [];
  const acts = Array.isArray(state.activities) ? state.activities : [];

  if (!days.length) {
    if (sampleBadge) sampleBadge.textContent = "0 gün";
    if (periodEl) periodEl.textContent = "Henüz yıllık veri bulunmuyor";
    if (summaryEl) summaryEl.textContent = "Yıllık performans ve biyometri bilançosu için günlük veriler biriktikçe burada ay-ay özetler ve grafikler oluşur.";
    kpiGrid.innerHTML = "";
    monthsGrid.innerHTML = "";
    if (state.charts.yearlyTrend) {
      state.charts.yearlyTrend.destroy();
      state.charts.yearlyTrend = null;
    }
    return;
  }

  const byMonth = new Map();
  const ensureBucket = (ym) => {
    if (!byMonth.has(ym)) {
      byMonth.set(ym, { days: [], acts: [] });
    }
    return byMonth.get(ym);
  };

  for (const d of days) {
    const ym = String(d.log_date || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) ensureBucket(ym).days.push(d);
  }
  for (const a of acts) {
    const ym = String(a.start_time_local || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && byMonth.has(ym)) ensureBucket(ym).acts.push(a);
  }

  const monthKeysAsc = [...byMonth.keys()].sort();
  const monthlyStats = monthKeysAsc.map((ym) => {
    const b = byMonth.get(ym);
    const totalSteps = b.days.reduce((acc, d) => acc + Number(d.steps || 0), 0);
    const totalActiveKcal = b.days.reduce((acc, d) => acc + Number(d.active_kilocalories || 0), 0);
    const avgReadiness = computeAvg(b.days.map((d) => d.readiness_score));
    const avgSleepScore = computeAvg(b.days.map((d) => d.sleep_score));
    const avgSleepHrs = computeAvg(b.days.map((d) => (d.sleep_seconds != null ? Number(d.sleep_seconds) / 3600 : null)));
    const avgHrv = computeAvg(b.days.map((d) => d.hrv_nightly_avg));
    const avgRhr = computeAvg(b.days.map((d) => d.rhr));
    const vo2s = b.days.map((d) => Number(d.vo2_max)).filter((v) => Number.isFinite(v) && v > 0);
    const peakVo2 = vo2s.length ? Math.max(...vo2s) : null;
    return {
      ym,
      daysCount: b.days.length,
      workoutsCount: b.acts.length,
      totalSteps,
      totalActiveKcal,
      avgReadiness,
      avgSleepScore,
      avgSleepHrs,
      avgHrv,
      avgRhr,
      peakVo2,
    };
  });

  const totalDays = days.length;
  const totalSteps = days.reduce((acc, d) => acc + Number(d.steps || 0), 0);
  const estStepKm = Math.round(totalSteps * 0.00075);
  const totalWorkouts = acts.length;
  const totalActiveKcal = days.reduce((acc, d) => acc + Number(d.active_kilocalories || 0), 0);
  const avgReadiness = computeAvg(days.map((d) => d.readiness_score));
  const avgSleepScore = computeAvg(days.map((d) => d.sleep_score));
  const avgSleepHrs = computeAvg(days.map((d) => (d.sleep_seconds != null ? Number(d.sleep_seconds) / 3600 : null)));
  const avgHrv = computeAvg(days.map((d) => d.hrv_nightly_avg));
  const avgRhr = computeAvg(days.map((d) => d.rhr));
  const allVo2 = days.map((d) => Number(d.vo2_max)).filter((v) => Number.isFinite(v) && v > 0);
  const peakVo2 = allVo2.length ? Math.max(...allVo2) : null;

  const bestMonth = monthlyStats
    .filter((m) => m.avgReadiness != null)
    .sort((a, b) => Number(b.avgReadiness) - Number(a.avgReadiness))[0] || null;

  const oldestDate = String(days[days.length - 1]?.log_date || "");
  const newestDate = String(days[0]?.log_date || "");
  if (sampleBadge) sampleBadge.textContent = `${totalDays} gün · ${monthKeysAsc.length} ay`;
  if (periodEl) periodEl.textContent = `Dönem: ${oldestDate} → ${newestDate} (Son 12 ay)`;
  if (summaryEl) {
    const bestPart = bestMonth ? ` En zinde ay: ${fmtMonthLabel(bestMonth.ym, true)} (Ort. ${Math.round(bestMonth.avgReadiness)}/100).` : "";
    summaryEl.textContent = `${monthKeysAsc.length} aylık dönemde ${totalDays} gün ve ${totalWorkouts} antrenman kaydedildi. Günlük ortalama ${(Math.round(totalSteps / Math.max(1, totalDays))).toLocaleString("tr-TR")} adım ile toplam ~${estStepKm.toLocaleString("tr-TR")} km mesafe kat edildi.${bestPart}`;
  }

  const cards = [
    {
      lbl: "Ort. Hazırlık Skoru",
      val: avgReadiness != null ? `${Math.round(avgReadiness)}/100` : "--",
      sub: bestMonth ? `En iyi: ${fmtMonthLabel(bestMonth.ym)} (${Math.round(bestMonth.avgReadiness)})` : `${totalDays} kayıtlı gün`,
      color: "var(--emerald)",
    },
    {
      lbl: "Ort. Uyku & Süre",
      val: avgSleepScore != null ? `${Math.round(avgSleepScore)}/100` : "--",
      sub: avgSleepHrs != null ? `Ort. ${avgSleepHrs.toFixed(1).replace(".", ",")} sa/gece` : "Uyku süresi",
      color: "var(--purple)",
    },
    {
      lbl: "Gece HRV & RHR",
      val: avgHrv != null ? `${Math.round(avgHrv)} ms` : "--",
      sub: `Dinlenik Nabız: ${avgRhr != null ? `${Math.round(avgRhr)} bpm` : "--"}`,
      color: "var(--cyan)",
    },
    {
      lbl: "Toplam Adım & Mesafe",
      val: totalSteps.toLocaleString("tr-TR"),
      sub: `~${estStepKm.toLocaleString("tr-TR")} km · ${(Math.round(totalSteps / Math.max(1, totalDays))).toLocaleString("tr-TR")}/gün`,
      color: "var(--text)",
    },
    {
      lbl: "Antrenman & Efor",
      val: `${totalWorkouts} seans`,
      sub: `${totalActiveKcal.toLocaleString("tr-TR")} aktif kcal`,
      color: "var(--amber)",
    },
    {
      lbl: "Zirve VO2 Max",
      val: peakVo2 != null ? peakVo2.toFixed(1).replace(".", ",") : "--",
      sub: `${monthKeysAsc.length} aylık kapsama`,
      color: "var(--emerald)",
    },
  ];

  kpiGrid.innerHTML = cards
    .map(
      (c) => `
    <div class="corridor-card">
      <div class="corridor-top"><span class="card-sub">${escapeHtml(c.lbl)}</span></div>
      <div class="corridor-val mono" style="color:${c.color};">${escapeHtml(c.val)}</div>
      <div class="card-sub">${escapeHtml(c.sub)}</div>
    </div>`
    )
    .join("");

  const monthlyDesc = [...monthlyStats].reverse();
  monthsGrid.innerHTML = monthlyDesc
    .map((m) => {
      const rVal = m.avgReadiness != null ? Math.round(m.avgReadiness) : null;
      const rCls = rVal == null ? "badge-info" : rVal >= 75 ? "badge-ok" : rVal >= 58 ? "badge-warn" : "badge-crit";
      return `
      <div class="yearly-month-card">
        <div class="yearly-month-head">
          <strong>${escapeHtml(fmtMonthLabel(m.ym, true))}</strong>
          <span class="badge ${rCls} mono">${rVal != null ? `Hazırlık ${rVal}` : `${m.daysCount} gün`}</span>
        </div>
        <div class="yearly-month-metrics">
          <span>😴 Uyku <strong>${m.avgSleepScore != null ? Math.round(m.avgSleepScore) : "--"}</strong> (${m.avgSleepHrs != null ? `${m.avgSleepHrs.toFixed(1).replace(".", ",")}sa` : "--"})</span>
          <span>💓 HRV <strong>${m.avgHrv != null ? Math.round(m.avgHrv) : "--"}</strong> · ❤️ <strong>${m.avgRhr != null ? Math.round(m.avgRhr) : "--"}</strong></span>
          <span>👣 ${m.totalSteps.toLocaleString("tr-TR")} adım · 🏋️ ${m.workoutsCount} antrenman</span>
        </div>
      </div>`;
    })
    .join("");

  if (chartCanvas && typeof Chart !== "undefined") {
    if (state.charts.yearlyTrend) {
      state.charts.yearlyTrend.destroy();
      state.charts.yearlyTrend = null;
    }
    const isSunny = document.documentElement.getAttribute("data-theme") === "weather_sunny";
    const tickColor = isSunny ? "#334155" : "#94a3b8";
    const gridColor = isSunny ? "rgba(15,23,42,0.10)" : "rgba(148,163,184,0.10)";
    const legColor = isSunny ? "#0b1220" : "#cbd5e1";

    state.charts.yearlyTrend = new Chart(chartCanvas, {
      type: "line",
      data: {
        labels: monthlyStats.map((m) => fmtMonthLabel(m.ym, false)),
        datasets: [
          {
            label: "Ort. Hazırlık",
            data: monthlyStats.map((m) => (m.avgReadiness != null ? Math.round(m.avgReadiness) : null)),
            borderColor: "#34c78a",
            backgroundColor: "rgba(52, 199, 138,0.12)",
            fill: true,
            tension: 0.3,
            spanGaps: true,
            yAxisID: "y",
          },
          {
            label: "Ort. Uyku Puanı",
            data: monthlyStats.map((m) => (m.avgSleepScore != null ? Math.round(m.avgSleepScore) : null)),
            borderColor: "#a78bfa",
            tension: 0.3,
            spanGaps: true,
            yAxisID: "y",
          },
          {
            label: "Ort. HRV (ms)",
            data: monthlyStats.map((m) => (m.avgHrv != null ? Math.round(m.avgHrv) : null)),
            borderColor: "#38bdf8",
            tension: 0.3,
            spanGaps: true,
            yAxisID: "y1",
          },
          {
            label: "Ort. Nabız (bpm)",
            data: monthlyStats.map((m) => (m.avgRhr != null ? Math.round(m.avgRhr) : null)),
            borderColor: "#f59e0b",
            borderDash: [4, 4],
            tension: 0.3,
            spanGaps: true,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        plugins: { legend: { labels: { color: legColor, boxWidth: 12, font: { size: 11 } } } },
        scales: {
          x: { ticks: { color: tickColor }, grid: { color: gridColor } },
          y: { position: "left", min: 30, max: 100, ticks: { color: tickColor }, grid: { color: gridColor } },
          y1: { position: "right", ticks: { color: tickColor }, grid: { drawOnChartArea: false } },
        },
      },
    });
  }
}

function renderNotifications() {
  const listEl = document.getElementById("notif-list");
  const badgeEl = document.getElementById("notif-unread-badge");
  const readAllBtn = document.getElementById("btn-notif-read-all");
  const clearAllBtn = document.getElementById("btn-notif-clear-all");
  const cutoffMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const rawList = Array.isArray(state.notifications) ? state.notifications : [];
  const list = rawList.filter((n) => !n.read_at || new Date(n.created_at).getTime() >= cutoffMs);
  const unread = list.filter((n) => !n.read_at).length;

  if (badgeEl) {
    badgeEl.textContent = String(unread);
    badgeEl.classList.toggle("hidden", unread === 0);
  }
  if (readAllBtn) readAllBtn.classList.toggle("hidden", unread === 0);
  if (clearAllBtn) clearAllBtn.classList.toggle("hidden", list.length === 0);
  if (!listEl) return;

  const fresh = VitalArcFresh.active();
  if (!fresh || !list.length) delete listEl.dataset.unread;
  const onlyUnread = fresh && listEl.dataset.unread==="1";
  const due = fresh && !onlyUnread ? FreshReminders.inbox() : "";
  const filters = fresh ? `<div class="fh-tabs"><button type="button" class="btn" data-read-filter="0" aria-pressed="${!onlyUnread}">Tümü</button>
    <button type="button" class="btn" data-read-filter="1" aria-pressed="${onlyUnread}">Okunmamış · ${unread}</button></div>` : "";
  if (!list.length) {
    listEl.innerHTML = due || `<p class="card-sub">Bildirim kutun temiz. Yeni uyku raporu veya antrenman geldiğinde burada görünecek.</p>`;
    return;
  }

  if (listEl.dataset.delegated !== "1") {
    listEl.dataset.delegated = "1";
    listEl.addEventListener("click", (ev) => {
      const filter = ev.target.closest("[data-read-filter]");
      if (filter) {
        listEl.dataset.unread = filter.dataset.readFilter;
        renderNotifications();
        return;
      }
      const delBtn = ev.target?.closest?.("[data-notif-del]");
      if (delBtn) {
        window.deleteNotificationItem?.(ev, delBtn.getAttribute("data-notif-del") || "");
        return;
      }
      const item = ev.target?.closest?.("[data-notif-id]");
      if (item) {
        window.openNotificationItem?.(item.getAttribute("data-notif-id") || "");
      }
    });
  }

  const firstName = fresh ? state.settings?.display_name?.trim().split(/\s+/)[0] : "";
  const copy = text => {
    if (!firstName) return escapeHtml(text);
    const name = firstName.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
    return escapeHtml(String(text || "").replace(new RegExp("(^|\\s)"+name+"[,!]+\\s*","giu"),"$1"));
  };
  let priorDay;
  listEl.innerHTML = filters + due + (onlyUnread && !unread ? "<p>Okunmamış bildirim yok.</p>" : "") +
    (fresh ? list.filter(n=>!onlyUnread || !n.read_at).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)) : list)
    .map((n) => {
      const timeStr = fmtIstanbulDateTime(n.created_at);
      const day = getIstanbulIsoForDate(n.created_at);
      const header = fresh && priorDay !== day ? `<h3 class="fh-day">${day === getIstanbulTodayIso() ? "Bugün" : escapeHtml(day)}</h3>` : "";
      priorDay = day;
      return `${header}
      <div class="notif-item ${n.read_at ? "" : "unread"}" data-notif-id="${escapeHtml(n.id)}">
        <div class="notif-item-head">
          <strong class="notif-item-title">${copy(n.title)}</strong>
          <div class="notif-item-meta">
            <span class="card-sub mono" style="font-size:10px; white-space:nowrap;">${escapeHtml(timeStr)}</span>
            <button type="button" class="notif-del-btn" data-notif-del="${escapeHtml(n.id)}" title="Bildirimi sil" aria-label="Bildirimi sil">×</button>
          </div>
        </div>
        <div class="card-sub notif-item-body" style="color:var(--text-secondary); line-height:1.4;">${copy(n.body)}</div>
      </div>`;
    })
    .join("");
}

window.closeProfileMenu = function () {
  const panel = document.getElementById("profile-menu-panel");
  const backdrop = document.getElementById("profile-menu-backdrop");
  const btn = document.getElementById("btn-profile-menu");
  panel?.classList.add("hidden");
  backdrop?.classList.add("hidden");
  btn?.setAttribute("aria-expanded", "false");
  document.body.classList.remove("profile-menu-open");
};

window.openProfileTab = function (tabName) {
  window.closeProfileMenu();
  triggerHapticTap(8);
  const btn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`) || document.querySelector(`[data-tab="${tabName}"]`);
  btn?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// v219 — "Sen" merkezi: profil başlığı, raporlar/kayıtlar ve ayar gruplarına tek dokunuşla geçiş.
window.renderMeHub = function () {
  const txt = (id) => (document.getElementById(id)?.textContent || "").trim();
  const nameEl = document.getElementById("me-name");
  const subEl = document.getElementById("me-sub");
  const iniEl = document.getElementById("me-initials");
  if (nameEl) nameEl.textContent = txt("pill-auth-user") || "Hesabım";
  if (subEl) subEl.textContent = txt("profile-head-sub") || "";
  if (iniEl) iniEl.textContent = txt("profile-head-initials") || "A";
  applyAvatarPhotos();
  const adminHidden = document.getElementById("nav-btn-admin")?.classList.contains("hidden") !== false;
  document.getElementById("me-row-admin")?.classList.toggle("hidden", adminHidden);
  window.VitalArcMeHub?.render?.();
};
// v225 — Sen › Cihazlarım için: son günlerde veri gönderen saat paketleri ve paket → ad eşlemesi.
window.getMeDevicesData = () => {
  const dates = new Map();
  if (window.VitalArcFresh?.active()) {
    for (const r of state.biometrics || []) {
      if (r.log_date<shiftIsoDate(getIstanbulTodayIso(),-29)) continue;
      const ex = r.raw_payload?.telemetry_extra || {};
      const apps = [...(Array.isArray(ex.multi_watch)?ex.multi_watch:[]),...Object.values(ex.field_sources || {}).flatMap(v=>v?.s || [])];
      for (const pkg of apps) if (pkg && (!dates.has(pkg) || dates.get(pkg)<r.log_date)) dates.set(pkg,r.log_date);
    }
  }
  return { watches: [...new Set([...(state._meWatches || []),...dates.keys()])], dates, label:activitySourceLabel };
};

window.openMeSettings = function (sub) {
  triggerHapticTap(8);
  window.switchSettingsSubTab?.(sub);
  document.querySelector('.nav-btn[data-tab="settings"]')?.click();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

// v238 — Kişisel hedefler (athlete_settings.goals): boşsa 10.000 adım / haftada 150 dk; kilo hedefi isteğe bağlı.
// v275 — Akıllı hedeflerde toparlanma günü: hazırlık <40, uyku <5 sa ya da (yalnız bugün) bağışıklık radarı ≥50
// ise o günün adım hedefi %20 iner (en az 3.000). Haftalık temel hedef (goals.steps_daily) değişmez.
function getRecoveryReason(row, withRadar) {
  if (!row) return null;
  if (row.readiness_score != null && Number(row.readiness_score) < 40) return `Hazırlık ${Math.round(Number(row.readiness_score))}`;
  if (row.sleep_seconds != null && Number(row.sleep_seconds) > 0 && Number(row.sleep_seconds) < 5 * 3600) {
    const h = Number(row.sleep_seconds) / 3600;
    return `Uyku ${String(h.toFixed(1)).replace(".", ",")} sa`;
  }
  if (withRadar) {
    const radar = computeImmunityRadar(state.biometrics, state.activities, state.settings || {});
    if (radar && radar.score >= 50) return "Bağışıklık radarı yüksek";
  }
  return null;
}
window.__vaRecoveryReason = (row) => getRecoveryReason(row, false);
function getTodayRecovery() {
  const row = state.biometrics?.[0];
  if (!row || row.log_date !== getIstanbulTodayIso()) return null;
  const key = `${row.log_date}|${row.readiness_score}|${row.sleep_seconds}|${state.biometrics.length}|${state.activities?.length || 0}`;
  if (state._recoveryCache?.key !== key) state._recoveryCache = { key, val: getRecoveryReason(row, true) };
  return state._recoveryCache.val;
}
function getUserGoals() {
  const g = state.settings?.goals || {};
  const num = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) || Number(v) <= 0 ? null : Number(v));
  const stepsBase = num(g.steps_daily) || 10000;
  const recovery = g.smart === true ? getTodayRecovery() : null;
  const steps = recovery ? Math.max(3000, Math.round((stepsBase * 0.8) / 500) * 500) : stepsBase;
  // v276 — Sessiz hedefler: değişim yalnız o gün hedefin yanında etiketle gösterilir (mesaj/bildirim yok).
  const meta = g.smart === true ? g.smart_meta || {} : {};
  const today = getIstanbulTodayIso();
  const changes = meta.changedOn === today ? meta.chg || {} : {};
  const stepDone = meta.stepDoneOn === today;
  return { smart: g.smart === true, steps, stepsBase, recovery, changes, stepDone, activeMin: num(g.active_week_min) || 150, weightKg: num(g.weight_kg) };
}
window.getUserGoals = getUserGoals;

// v273 — Profil/Hedeflerim seçicileri (profile-pickers.js) her alanı ayrı ve anında doğrudan athlete_settings'e yazar.
window.__vaSettings = () => state.settings || {};
// v274 — Akıllı hedefler için veri: günlük biyometri + son 4 tam haftanın aktif dakikası
// (antrenmanların aktif bölge dakikası ile saatin yoğunluk dakikasından hangisi büyükse; tüm markalarda çalışır).
window.__vaGoalData = () => {
  const today = getIstanbulTodayIso();
  const monday = getMondayOfWeekIso(today);
  const bio = state.biometrics || [];
  const weeks = [];
  for (let w = 1; w <= 4; w++) {
    const from = shiftIsoDate(monday, -7 * w);
    const to = shiftIsoDate(from, 6);
    const azm = (state.activities || [])
      .filter((a) => {
        const d = getIstanbulIsoForDate(a.start_time_local);
        return d >= from && d <= to && !isMindfulActivity(a.activity_type);
      })
      .reduce((t, a) => t + computeActiveZoneMinutes(a), 0);
    const days = bio.filter((b) => b.log_date >= from && b.log_date <= to);
    const im = days.reduce((t, b) => t + Number(b.moderate_intensity_minutes || 0) + 2 * Number(b.vigorous_intensity_minutes || 0), 0);
    weeks.push({ from, to, min: Math.round(Math.max(azm, im)), worn: days.filter((b) => Number(b.steps) >= 500).length });
  }
  return { today, monday, bio, weeks };
};
window.saveProfilePatch = async function (patch, okMsg) {
  if (!state.auth.userId) {
    showToast("Oturum bulunamadı, yeniden giriş yap.");
    return false;
  }
  const auth = state.auth;
  const { error } = await sb
    .from("athlete_settings")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("user_id", auth.userId);
  if (auth !== state.auth) return false;
  if (error) {
    showToast(`Kaydedilemedi: ${error.message}`);
    return false;
  }
  if (state.settings) Object.assign(state.settings, patch);
  await loadAllData();
  if (okMsg !== false) showToast(okMsg || "Kaydedildi"); // v276 — akıllı hedeflerin otomatik güncellemesi sessizdir
  return true;
};
window.saveGoalPatch = function (key, value, okMsg) {
  const goals = { ...(state.settings?.goals || {}) };
  if (value == null) delete goals[key];
  else goals[key] = value;
  return window.saveProfilePatch({ goals }, okMsg);
};

// v219 — Sağlık alanı: Vücut sekmesi Sağlık alt menüsünün ilk öğesi gibi davranır.
window.getHealthHubVitals = () => state._hubVitals || null;
window.normalizeRoutePoints = function (pts) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const valid = [];
  for (const p of pts) {
    let rawLat = NaN;
    let rawLon = NaN;
    if (Array.isArray(p) && p.length >= 2) {
      rawLat = Number(p[0]);
      rawLon = Number(p[1]);
    } else if (p && typeof p === "object") {
      rawLat = Number(p.lat ?? p.latitude);
      rawLon = Number(p.lon ?? p.lng ?? p.longitude);
    } else {
      continue;
    }
    if (!Number.isFinite(rawLat) || !Number.isFinite(rawLon)) continue;
    if (Math.abs(rawLat) > 90 || Math.abs(rawLon) > 180) continue;
    if (rawLat === 0 && rawLon === 0) continue;
    valid.push([rawLat, rawLon]);
  }
  return valid.length >= 2 ? valid : null;
};

window.downsampleRoutePoints = function (pts, maxPts = 28) {
  const valid = window.normalizeRoutePoints(pts);
  if (!valid) return null;
  const rounded = valid.map(([lat, lon]) => [Number(lat.toFixed(4)), Number(lon.toFixed(4))]);
  if (rounded.length <= maxPts) return rounded;
  const out = [];
  const last = rounded.length - 1;
  for (let i = 0; i < maxPts; i++) {
    out.push(rounded[Math.round((i * last) / (maxPts - 1))]);
  }
  return out;
};

window.getActivityRoutePoints = function (act) {
  if (!act || typeof act !== "object") return null;
  const preview = window.normalizeRoutePoints(act.route_preview);
  if (preview) return preview;
  return window.normalizeRoutePoints(act.time_series?.route);
};

window.renderMiniRouteSvg = function (pts, opts = null) {
  const valid = window.normalizeRoutePoints(pts);
  if (!valid) return "";
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const [lat, lon] of valid) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  const midLat = (minLat + maxLat) / 2;
  const lonCos = Math.max(0.2, Math.cos((midLat * Math.PI) / 180));
  const spanX = (maxLon - minLon) * lonCos;
  const spanY = maxLat - minLat;
  if (spanX < 1e-6 && spanY < 1e-6) return "";
  const edge = Boolean(opts && opts.edge);
  const W = edge ? 136 : 56;
  const H = edge ? 92 : 40;
  const padL = edge ? 26 : 5;
  const padR = edge ? 14 : 5;
  const padT = edge ? 14 : 5;
  const padB = edge ? 14 : 5;
  const boxW = W - padL - padR;
  const boxH = H - padT - padB;
  const scale = Math.min(boxW / Math.max(spanX, 1e-6), boxH / Math.max(spanY, 1e-6));
  const offX = padL + (boxW - spanX * scale) / 2;
  const offY = padT + (boxH - spanY * scale) / 2;
  const coords = valid.map(([lat, lon]) => [
    Number((offX + (lon - minLon) * lonCos * scale).toFixed(1)),
    Number((offY + (maxLat - lat) * scale).toFixed(1)),
  ]);
  const ptStr = coords.map(([x, y]) => `${x},${y}`).join(" ");
  const [sx, sy] = coords[0];
  const [ex, ey] = coords[coords.length - 1];
  if (edge) {
    return `<span class="va-mini-route ufuk-route-edge" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet"><g class="ufuk-mr-map" fill="none"><path class="ufuk-mr-grid" d="M44,0 L30,92 M98,0 L86,92 M0,36 L136,30" /><path class="ufuk-mr-topo" d="M8,22 C36,12 58,34 88,24 C108,18 122,26 136,18" /><path class="ufuk-mr-topo" d="M4,54 C30,44 64,62 96,50 C114,43 124,52 136,46" /><path class="ufuk-mr-topo" d="M16,82 C46,72 78,86 108,74 C122,68 130,72 136,70" /></g><polyline class="ufuk-mr-glow" points="${ptStr}" fill="none" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" /><polyline class="va-mr-line" points="${ptStr}" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /><circle class="va-mr-start" cx="${sx}" cy="${sy}" r="3.2" /><circle class="va-mr-end" cx="${ex}" cy="${ey}" r="3.5" /></svg></span>`;
  }
  return `<span class="va-mini-route" aria-hidden="true"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline class="va-mr-line" points="${ptStr}" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /><circle class="va-mr-start" cx="${sx}" cy="${sy}" r="2.2" /><circle class="va-mr-end" cx="${ex}" cy="${ey}" r="2.2" /></svg></span>`;
};

window.getWorkoutHubData = () => state._wkHub || null;
// v226 — Ana Ekran "Bugün için 3 adım" (today-steps.js) için bugünün özet verisi.
window.getTodayStepsData = () => {
  const today = getIstanbulTodayIso();
  const bio = state.biometrics?.[0] || null;
  return {
    today,
    readiness: bio?.log_date === today && bio?.readiness_score != null ? Number(bio.readiness_score) : null,
    activityToday: (state.activities || []).some((a) => getIstanbulIsoForDate(a.start_time_local) === today && !isMindfulActivity(a.activity_type)),
    // v263 — antrenman adımının ilerleme çubuğu için bugünkü toplam antrenman dakikası
    activityMinToday: Math.round(
      (state.activities || [])
        .filter((a) => getIstanbulIsoForDate(a.start_time_local) === today && !isMindfulActivity(a.activity_type))
        .reduce((t, a) => t + Number(a.duration_seconds || 0), 0) / 60
    ),
    // v277 — saatsiz (elle) eklenen antrenman dakikası; adımda "ELLE" rozeti için
    manualMinToday: Math.round(
      (state.activities || [])
        .filter((a) => a.source_app === "manual" && getIstanbulIsoForDate(a.start_time_local) === today && !isMindfulActivity(a.activity_type))
        .reduce((t, a) => t + Number(a.duration_seconds || 0), 0) / 60
    ),
    // v282 — akıllı hedefte günlük antrenman dakikası: bu hafta pazartesiden düne kadarki antrenman süresi ve bugün dahil kalan gün
    weekMinBefore: Math.round(
      (state.activities || [])
        .filter((a) => {
          const d = getIstanbulIsoForDate(a.start_time_local);
          return d >= getMondayOfWeekIso(today) && d < today && !isMindfulActivity(a.activity_type);
        })
        .reduce((t, a) => t + Number(a.duration_seconds || 0), 0) / 60
    ),
    daysLeft: 7 - Math.round((Date.parse(today) - Date.parse(getMondayOfWeekIso(today))) / 86400000),
    bestWalk: state._bestWalk || null,
    wk: state._wkHub || null,
    userId: state.auth?.userId || "",
    // v378 — antrenman adımı profile göre: anketteki hareket sıklığı + seçilen aktiviteler ve son 14/28 günde
    // antrenman yapılan gün sayısı (yürüyüş dahil; bugün hariç).
    profile: (() => {
      const sv = state.settings?.onboarding_survey;
      const days = (n) => new Set((state.activities || [])
        .filter((a) => !isMindfulActivity(a.activity_type))
        .map((a) => getIstanbulIsoForDate(a.start_time_local))
        .filter((d) => d && d < today && d >= shiftIsoDate(today, -n))).size;
      return {
        freq: sv && typeof sv === "object" ? sv.freq || null : null,
        activities: sv && Array.isArray(sv.activities) ? sv.activities : [],
        activeDays14: days(14),
        activeDays28: days(28),
      };
    })(),
  };
};
// v285 — "Bugün için 3 adım" günlük sonucu (today-steps.js). Sessiz: hata olursa yalnız false döner, sonraki çizimde yeniden denenir.
window.saveDailyStepOutcome = async (row) => {
  if (!state.auth?.userId) return false;
  const { error } = await sb
    .from("daily_step_outcomes")
    .upsert({ ...row, user_id: state.auth.userId, updated_at: new Date().toISOString() }, { onConflict: "user_id,log_date" });
  return !error;
};
// v291 — "Bugün için 3 adım": elle işaretlenen adımlar cihazlar arası bu satırdan okunur (null = okunamadı).
window.loadDailyStepOutcome = async (logDate) => {
  if (!state.auth?.userId) return null;
  const { data, error } = await sb
    .from("daily_step_outcomes")
    .select("steps,updated_at")
    .eq("user_id", state.auth.userId)
    .eq("log_date", logDate)
    .maybeSingle();
  if (error) return null;
  return data || { steps: [], updated_at: null };
};
// v222 — Antrenman Özeti'nden bir antrenmanı açar (filtre takılı kalmasın diye Tümü'ne döner).
window.openWorkoutFromHub = function (id) {
  state.activityFilter = "ALL";
  window.selectActivity(id);
};

window.openHealthSection = function (sub) {
  triggerHapticTap(6);
  if (sub === "body" || sub === "bp") {
    document.querySelector(`.nav-btn[data-tab="${sub}"]`)?.click();
  } else {
    window.switchHealthSubTab?.(sub);
    document.querySelector('.nav-btn[data-tab="health"]')?.click();
  }
  window.scrollTo({ top: 0 });
};

// v219 — Tek kapılı Hızlı Ekle. Dosya seçiciler kullanıcı dokunuşu içinde, eşzamanlı açılır.
function quickAddSetView(view) {
  // v375 — "bp_pick" / "scale_pick": Tansiyon ve Tartı tek kutu → Elle gir · Cihaz ekranından oku.
  const isBp = view === "bp";
  const pick = view === "bp_pick" || view === "scale_pick";
  const isEcg = view === "ecg_pick";
  const isLab = view === "lab_pick";
  document.getElementById("qa-menu-view")?.classList.toggle("hidden", isBp || pick || isEcg || isLab);
  document.getElementById("qa-bp-view")?.classList.toggle("hidden", !isBp);
  document.getElementById("qa-choice-view")?.classList.toggle("hidden", !pick);
  document.getElementById("qa-ecg-view")?.classList.toggle("hidden", !isEcg);
  document.getElementById("qa-lab-view")?.classList.toggle("hidden", !isLab);
  document.getElementById("qa-choice-bp")?.classList.toggle("hidden", view !== "bp_pick");
  document.getElementById("qa-choice-scale")?.classList.toggle("hidden", view !== "scale_pick");
  const t = document.getElementById("qa-title");
  const st = document.getElementById("qa-sub");
  const menuTitle = document.documentElement.hasAttribute("data-ufuk") ? "Hızlı ekle" : "Ne eklemek istiyorsun?";
  if (t) t.textContent = isBp || view === "bp_pick" ? "Tansiyon ekle" : view === "scale_pick" ? "Tartı ölçümü ekle" : isEcg ? "EKG ekle" : isLab ? "Tahlil ekle" : menuTitle;
  if (st) st.textContent = isBp ? "Büyük ve küçük değer zorunlu; nabız isteğe bağlı" : pick ? "Elle gir ya da cihazın ekran görüntüsünden oku" : isEcg ? "Saat uygulamasından dışa aktardığın EKG belgesini seç" : isLab ? "E-Nabız PDF'i, fotoğraf yükle veya elle gir" : "Ölçüm, antrenman, ilaç veya tahlil: hepsi buradan";
  if (isEcg) {
    const devEl = document.getElementById("qa-ecg-device");
    const lastEl = document.getElementById("qa-ecg-last");
    if (devEl) {
      const brand = state.settings?.device_brand ? String(state.settings.device_brand).replace(/^\w/, (c) => c.toUpperCase()) : "";
      devEl.textContent = state.settings?.device_model || brand || "Saat";
    }
    if (lastEl) {
      const latest = window.VitalArcCardio?.getEcgHistory?.()?.[0];
      lastEl.textContent = latest ? `${fmtIstanbulDateTime(latest.date)} · ${latest.label}` : "Belgeden otomatik okunur";
    }
  }
  if (isLab) {
    const dateEl = document.getElementById("qa-lab-date");
    if (dateEl) {
      const latestDate = window.GarminLabs?.getSummary?.()?.latestDate;
      dateEl.textContent = latestDate ? `Son rapor · ${fmtDateDmy(latestDate)}` : "Belgeden otomatik okunur";
    }
  }
}

window.quickAddBack = function () {
  quickAddSetView("menu");
};

window.quickAdd = function (kind) {
  triggerHapticTap(8);
  const closeSheet = () => window.closeQuickAddSheet?.();
  const cardio = window.VitalArcCardio;
  switch (kind) {
    case "bp_pick":
    case "scale_pick":
      quickAddSetView(kind);
      return;
    case "water":
      waterPanel.open = true;
      waterPanel.scrollIntoView({block:"start"});
      return;
    case "bp": {
      quickAddSetView("bp");
      const dt = document.getElementById("qa-bp-dt");
      if (dt) {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        dt.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
      }
      setTimeout(() => document.getElementById("qa-bp-sys")?.focus(), 60);
      return;
    }
    case "bp_photo":
      cardio?.openBpScreenshotPicker?.();
      closeSheet();
      return;
    case "ecg":
      if (document.documentElement.hasAttribute("data-ufuk")) {
        quickAddSetView("ecg_pick");
        return;
      }
      cardio?.openEcgPicker?.();
      closeSheet();
      return;
    case "ecg_pdf":
      cardio?.openEcgPicker?.("pdf");
      closeSheet();
      return;
    case "ecg_image":
      cardio?.openEcgPicker?.("image");
      closeSheet();
      return;
    case "ecg_file":
      cardio?.openEcgPicker?.();
      closeSheet();
      return;
    case "ecg_manual":
      closeSheet();
      cardio?.openDetail("ecg");
      cardio?.toggleEcgForm?.(true);
      return;
    case "scale":
      window.openManualScaleModal?.();
      return;
    case "scale_photo":
      window.triggerScaleScreenshotUpload?.();
      return;
    case "lab":
      if (document.documentElement.hasAttribute("data-ufuk")) {
        quickAddSetView("lab_pick");
        return;
      }
      window.triggerLabUpload?.();
      return;
    case "lab_pdf":
      window.triggerLabUpload?.("pdf");
      return;
    case "lab_image":
      window.triggerLabUpload?.("image");
      return;
    case "lab_file":
      window.triggerLabUpload?.();
      return;
    case "lab_manual":
      window.openLabModal?.();
      return;
    case "workout":
      closeSheet();
      window.openWorkoutModal?.();
      return;
    case "med":
      closeSheet();
      window.openMedModal?.();
      return;
    default:
      return;
  }
};

window.quickAddSaveBp = async function (ev) {
  ev?.preventDefault?.();
  const cardio = window.VitalArcCardio;
  if (!cardio?.saveBpForm) return;
  const btn = document.getElementById("qa-bp-save");
  if (btn) btn.disabled = true;
  try {
    const ok = await cardio.saveBpForm(ev, true);
    if (ok) {
      ["qa-bp-sys", "qa-bp-dia", "qa-bp-pulse"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      quickAddSetView("menu");
      window.closeQuickAddSheet?.();
    }
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.toggleNotifDrawer = function () {
  if (VitalArcFresh.active()) renderNotifications();
  window.closeProfileMenu?.();
  document.getElementById("alerts-drawer")?.classList.add("hidden");
  const drawer = document.getElementById("notif-drawer");
  if (!drawer) return;
  drawer.classList.toggle("hidden");
};

function alignAlertsDrawerOrigin(drawer) {
  if (!drawer || !document.documentElement.hasAttribute("data-ufuk")) return;
  if (drawer._vaMinAnim) {
    drawer._vaMinAnim.cancel();
    drawer._vaMinAnim = null;
    delete drawer.dataset.vaMinimizing;
  }
  if (drawer.classList.contains("hidden")) return;
  const target = document.getElementById("btn-alerts-toggle");
  const tr = target?.getBoundingClientRect?.();
  const dr = drawer.getBoundingClientRect?.();
  if (tr && dr && tr.width > 4 && dr.width > 4) {
    const ox = Math.max(24, Math.min(dr.width - 24, Math.round(tr.left + tr.width / 2 - dr.left)));
    drawer.style.transformOrigin = `${ox}px top`;
  }
}

window.toggleAlertsDrawer = function () {
  window.closeProfileMenu?.();
  document.getElementById("notif-drawer")?.classList.add("hidden");
  const drawer = document.getElementById("alerts-drawer");
  if (!drawer) return;
  const wasMin = drawer.dataset.vaMinimizing === "1";
  if (wasMin) {
    drawer._vaMinAnim?.cancel?.();
    drawer._vaMinAnim = null;
    delete drawer.dataset.vaMinimizing;
    drawer.classList.remove("hidden");
  } else {
    drawer.classList.toggle("hidden");
  }
  alignAlertsDrawerOrigin(drawer);
};

window.acknowledgeRedFlags = function () {
  if (VitalArcFresh.active()) {
    document.getElementById("notif-drawer").classList.add("hidden");
    const drawer = document.getElementById("alerts-drawer");
    drawer.classList.remove("hidden");
    alignAlertsDrawerOrigin(drawer);
    return;
  }
  if (state._activeAlertSig) {
    try {
      localStorage.setItem(ALERT_ACK_STORAGE_KEY, state._activeAlertSig);
    } catch (_) {}
  }
  document.getElementById("red-alert-banner")?.classList.add("hidden");
  document.getElementById("alerts-drawer")?.classList.add("hidden");
  document.getElementById("btn-alerts-toggle")?.classList.add("alerts-acked");
  document.getElementById("btn-alerts-drawer-ack")?.classList.add("hidden");
  const listEl = document.getElementById("alerts-drawer-list");
  if (listEl && !listEl.querySelector(".ack-note-done")) {
    const note = document.createElement("div");
    note.className = "card-sub ack-note-done";
    note.style.padding = "2px 4px";
    note.textContent = "✓ Bu uyarıları inceledin; gün içinde buradan tekrar bakabilirsin.";
    listEl.appendChild(note);
  }
  showToast("İkaz onaylandı — üstteki İkazlar menüsünden tekrar inceleyebilirsin.");
};

window.markAllNotifsRead = async function () {
  try {
    await apiCall({ action: "markNotificationsRead" });
    state.notifications = (state.notifications || []).map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() }));
    renderNotifications();
  } catch (_) {}
};

window.deleteNotificationItem = async function (ev, id) {
  if (ev) ev.stopPropagation();
  if (!id || !state.auth?.userId) return;
  const prev = state.notifications || [];
  state.notifications = prev.filter((n) => String(n.id) !== String(id));
  renderNotifications();
  try {
    const { error } = await sb.from("notifications").delete().eq("id", id).eq("user_id", state.auth.userId);
    if (error) throw error;
  } catch (_) {
    state.notifications = prev;
    renderNotifications();
    showToast("Bildirim silinemedi, tekrar dene.");
  }
};

window.clearAllNotifications = async function () {
  if (!state.auth?.userId) return;
  const prev = state.notifications || [];
  if (!prev.length) return;
  state.notifications = [];
  renderNotifications();
  try {
    const { error } = await sb.from("notifications").delete().eq("user_id", state.auth.userId);
    if (error) throw error;
    showToast("Bildirimler temizlendi.");
  } catch (_) {
    state.notifications = prev;
    renderNotifications();
    showToast("Bildirimler temizlenemedi, tekrar dene.");
  }
};

// v183 — Yüklü APK zaten o sürümde (veya yenisinde) ise "VitalArc vX hazır" bildirimi listede gösterilmez ve silinir.
// Sunucu da reportClientInfo sırasında aynı temizliği yapar; bu istemci tarafı anında gizler.
function dropStaleUpdateNotifs(list) {
  const installed = Number(window.VitalArcUpdater?.getInstalledInfo?.()?.versionCode || 0);
  if (!(installed > 0) || !Array.isArray(list)) return list;
  const stale = list.filter(
    (n) => n?.type === "APP_UPDATE" && n?.payload?.kind !== "app_update_test" && Number(n?.payload?.version_code || 0) > 0 && Number(n.payload.version_code) <= installed
  );
  if (!stale.length) return list;
  if (sb && state.auth?.userId) {
    sb.from("notifications")
      .delete()
      .in("id", stale.map((n) => n.id))
      .eq("user_id", state.auth.userId)
      .then(() => {}, () => {});
  }
  const staleIds = new Set(stale.map((n) => String(n.id)));
  return list.filter((n) => !staleIds.has(String(n.id)));
}

window.refreshNotifications = async function () {
  if (!state.auth?.userId || !sb) return;
  try {
    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .eq("user_id", state.auth.userId)
      .order("created_at", { ascending: false })
      .limit(25);
    if (!error && Array.isArray(data)) {
      state.notifications = dropStaleUpdateNotifs(data);
      renderNotifications();
    }
  } catch (_) {}
};

window.openNotificationItem = async function (id) {
  const n = (state.notifications || []).find((x) => x.id === id);
  if (!n) return;
  if (!n.read_at) {
    n.read_at = new Date().toISOString();
    renderNotifications();
    apiCall({ action: "markNotificationsRead", notification_id: id }).catch(() => {});
  }
  document.getElementById("notif-drawer")?.classList.add("hidden");

  if (VitalArcFresh.active() && n.type === "BP_READING") return VitalArcHealthDetail.open("bp");
  if (n.type === "APP_UPDATE") {
    window.VitalArcUpdater?.openVersionSettings?.();
    return;
  }

  const isDailyReport = n.type === "MORNING_REPORT" || n.payload?.focus_card === "ai-daily-insight-card";
  const rawTab = isDailyReport
    ? "weekly"
    : n.payload?.tab || (n.type === "WORKOUT_REPORT" ? "workouts" : n.type === "WEEKLY_CEO" || n.type === "MONTHLY_CEO" ? "weekly" : "dashboard");
  const targetTab = VALID_TABS.has(rawTab) ? rawTab : "dashboard";
  const tabBtn = document.querySelector(`[data-tab="${targetTab}"]`);
  if (tabBtn) tabBtn.click();

  if (n.activity_id) {
    state.activityFilter = "ALL";
    state.selectedActivityId = Number(n.activity_id);
    state.workoutViewMode = "detail";
    renderWorkouts();
    ensureActivityTimeSeries(n.activity_id);
  }
  if (n.type === "MONTHLY_CEO" || n.payload?.mode === "monthly") {
    switchCeoMode("monthly");
  } else if (n.type === "WEEKLY_CEO" || n.payload?.mode === "weekly") {
    switchCeoMode("weekly");
  } else if (isDailyReport || n.payload?.mode === "daily") {
    switchCeoMode("daily");
  }
  if (n.payload?.kind === "body_ai_commentary" && typeof window.openSavedBodyAiCommentary === "function") {
    window.openSavedBodyAiCommentary(n);
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (n.payload?.focus_card === "ai-daily-insight-card") {
    window.focusAiInsightCard?.();
  }
  if (targetTab === "workouts" && state.map) {
    setTimeout(() => state.map.invalidateSize(), 200);
  }
};

window.openDeviceBrandSetting = function () {
  const settingsBtn = document.querySelector('[data-tab="settings"]');
  if (settingsBtn) settingsBtn.click();
  window.switchSettingsSubTab?.("connections");
  setTimeout(() => {
    const sel = document.getElementById("inp-device-brand");
    sel?.scrollIntoView({ behavior: "smooth", block: "center" });
    sel?.focus();
  }, 220);
};

window.openGarminSetupTab = function () {
  const settingsBtn = document.querySelector('[data-tab="settings"]');
  if (settingsBtn) settingsBtn.click();
  window.switchSettingsSubTab?.("connections");
  const isHc = Boolean(window.VitalArcHC?.isHealthConnectUser?.());
  setTimeout(() => {
    document
      .getElementById(isHc ? "hc-integration-card" : "garmin-integration-card")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 150);
};

function updateGarminOnboardingBanner() {
  const banner = document.getElementById("garmin-setup-banner");
  if (!banner) return;
  const titleEl = document.getElementById("garmin-setup-banner-title");
  const subEl = document.getElementById("garmin-setup-banner-sub");
  const brand = String(state.settings?.device_brand || "garmin").toLowerCase();
  const integ = state.integration;
  const isHc = brand === "samsung" || brand === "fitbit" || integ?.provider === "health_connect";
  // v393 — Yanlış marka düğmesi seçili markayı söyler (önce yalnız Garmin dalında ayarlanıyordu, HC kartında "Garmin" kalıyordu).
  const notMineBtn = document.getElementById("garmin-setup-not-garmin");
  if (notMineBtn) notMineBtn.textContent = `Saatim ${isHc ? (brand === "fitbit" ? "Fitbit" : "Samsung") : "Garmin"} değil`;

  if (isHc) {
    const nativeOk = Boolean(window.VitalArcHC?.isNativeAvailable?.());
    const hcStatus = nativeOk ? window.VitalArcHC?.getStatus?.() : null;
    const isConnected = integ?.connection_status === "CONNECTED" && (!nativeOk || hcStatus?.has_core_permissions);
    banner.classList.toggle("hidden", isConnected);
    notMineBtn?.classList.remove("hidden");
    if (!isConnected) {
      if (titleEl) titleEl.textContent = brand === "fitbit" ? "Fitbit / Health Connect Bağlantısı Bekleniyor" : "Samsung / Health Connect Bağlantısı Bekleniyor";
      if (subEl) {
        subEl.textContent = nativeOk
          ? `${brand === "fitbit" ? "Fitbit / Pixel Watch" : "Galaxy Watch"} uyku, nabız, adım ve antrenman verilerini çekmek için Health Connect okuma izni verin.`
          : "Health Connect verileri yalnızca telefon içinde saklanır. Senkron için VitalArc Android APK üzerinden giriş yapıp izin verin.";
      }
    }
    return;
  }

  if (brand !== "garmin") {
    banner.classList.add("hidden");
    return;
  }
  if (titleEl) titleEl.textContent = "Garmin Saat Bağlantısı Bekleniyor";
  // v162 — Yanlış marka ile kayıt olan kullanıcı tek dokunuşla marka ayarına gidebilsin.
  notMineBtn?.classList.toggle("hidden", Boolean(integ?.has_garmin_key));
  if (subEl) {
    subEl.textContent =
      "Kendi Garmin API anahtarınızı bağladığınızda sabah uyku özetiniz, antrenman sonrası raporunuz ve aylık CEO bilançonuz otomatik akmaya başlar.";
  }
  const needsSetup = Boolean(integ && !integ.has_garmin_key && integ.connection_status !== "CONNECTED");
  banner.classList.toggle("hidden", !needsSetup);
}

// v233 — Tüm kayıtlar: günlük tablo (değer türü + dönem filtresi), güne dokununca cihaz kaynaklı ayrıntı.
const archiveSource = document.getElementById("fm-archive-source");
archiveSource.addEventListener("change", () => {
  AR_STATE.open = null;
  renderArchiveNow();
});
const selectedSource = () => window.VitalArcFresh?.active() ? archiveSource.value : "all";
const AR_STATE = { metric: "all", range: 30, open: null };
const AR_IST_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
const AR_IST_HM = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });
const AR_WD = new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: "UTC" });
const AR_DM = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const AR_HRV_TR = { BALANCED: "Dengeli", UNBALANCED: "Dengesiz", LOW: "Düşük", POOR: "Zayıf" };
const AR_BODY_SRC = { manual: "Elle", screenshot_ai: "Ekran görüntüsü", health_connect: "Health Connect (tartı)" };

function arNum(v, digits = 0) {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n.toLocaleString("tr-TR", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
function arHm(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return null;
  const m = Math.round(n / 60);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
function arDayLabel(iso, todayIso, yIso) {
  if (iso === todayIso) return "Bugün";
  if (iso === yIso) return "Dün";
  const d = new Date(`${iso}T12:00:00Z`);
  const ageDays = (Date.parse(`${todayIso}T12:00:00Z`) - d.getTime()) / 864e5;
  if (ageDays < 7) return `${AR_WD.format(d)} ${d.getUTCDate()}`;
  return AR_DM.format(d);
}
function arGroupByIstDay(list) {
  const map = new Map();
  (list || []).forEach((r) => {
    const ms = Date.parse(r?.measured_at);
    if (!Number.isFinite(ms)) return;
    const k = AR_IST_DAY.format(new Date(ms));
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  });
  map.forEach((arr) => arr.sort((a, b) => Date.parse(a.measured_at) - Date.parse(b.measured_at)));
  return map;
}
function arBpAvg(arr) {
  const ok = (arr || []).filter((r) => Number(r.systolic) > 0 && Number(r.diastolic) > 0);
  if (!ok.length) return null;
  const avg = (k) => Math.round(ok.reduce((s, r) => s + Number(r[k]), 0) / ok.length);
  const pulses = ok.filter((r) => Number(r.pulse_bpm) > 0);
  return {
    s: avg("systolic"),
    d: avg("diastolic"),
    n: ok.length,
    p: pulses.length ? Math.round(pulses.reduce((s, r) => s + Number(r.pulse_bpm), 0) / pulses.length) : null,
  };
}

// Her değer türü: başlık + hücre okuyucu (b: günlük biyometri, bp: günün ölçümleri, w: günün tartıları).
const AR_COLS = {
  all: [
    ["Haz.", (b) => arNum(b?.readiness_score)],
    ["Uyku", (b) => arHm(b?.sleep_seconds)],
    ["HRV", (b) => arNum(b?.hrv_nightly_avg)],
    ["Nabız", (b) => arNum(b?.rhr)],
    ["Adım", (b) => arNum(b?.steps)],
    ["Tansiyon", (b, bp) => { const a = arBpAvg(bp); return a ? `${a.s}/${a.d}` : null; }],
  ],
  sleep: [
    ["Süre", (b) => arHm(b?.sleep_seconds)],
    ["Puan", (b) => arNum(b?.sleep_score)],
    ["Derin", (b) => arHm(b?.deep_sleep_seconds)],
    ["REM", (b) => arHm(b?.rem_sleep_seconds)],
  ],
  hr: [
    ["Dinlenik", (b) => arNum(b?.rhr)],
    ["En düşük", (b) => arNum(b?.min_hr)],
    ["En yüksek", (b) => arNum(b?.max_hr)],
    ["Stres", (b) => arNum(b?.stress_avg)],
  ],
  hrv: [
    ["Gece", (b) => arNum(b?.hrv_nightly_avg)],
    ["7 gün", (b) => arNum(b?.hrv_weekly_avg)],
    ["Durum", (b) => AR_HRV_TR[String(b?.hrv_status || "").toUpperCase()] || null],
  ],
  steps: [
    ["Adım", (b) => arNum(b?.steps)],
    ["Aktif kcal", (b) => arNum(b?.active_kilocalories)],
    ["Yoğun dk", (b) => (b?.moderate_intensity_minutes == null && b?.vigorous_intensity_minutes == null ? null : arNum(Number(b?.moderate_intensity_minutes || 0) + Number(b?.vigorous_intensity_minutes || 0)))],
  ],
  bp: [
    ["Ortalama", (b, bp) => { const a = arBpAvg(bp); return a ? `${a.s}/${a.d}` : null; }],
    ["Ölçüm", (b, bp) => { const a = arBpAvg(bp); return a ? String(a.n) : null; }],
    ["Nabız", (b, bp) => { const a = arBpAvg(bp); return a?.p ? String(a.p) : null; }],
  ],
  weight: [
    ["Kilo", (b, bp, w) => arNum(w?.[w.length - 1]?.weight_kg, 1)],
    ["Yağ %", (b, bp, w) => arNum(w?.[w.length - 1]?.body_fat_pct, 1)],
    ["Kas kg", (b, bp, w) => arNum(w?.[w.length - 1]?.muscle_mass_kg, 1)],
  ],
};

function arDetailHtml(iso, b, bp, w) {
  const line = (k, v, src) =>
    v == null ? "" : `<div class="ar-dl"><span>${escapeHtml(k)}</span><strong class="mono">${escapeHtml(v)}</strong>${src ? `<em>${escapeHtml(src)}</em>` : ""}</div>`;
  const extra = b?.raw_payload?.telemetry_extra;
  const watch = extra?.source_app || b?.raw_payload?.source_app || "Kaynak belirtilmemiş";
  const source = key => {
    if (key === "steps" && b?.manual?.steps == null && extra?.steps_sources?.used)
      return extra.steps_sources.used === "all" ? "Health Connect toplamı" : extra.steps_sources.used;
    if (b?.manual?.[key] == null) return extra?.field_sources?.[key]?.s?.join(" + ") || watch;
    const original = b.original?.[key];
    return original == null ? "Elle girildi" : `Elle · önceki ${arNum(original)}`;
  };
  let html = "";
  if (b) {
    const sleep = arHm(b.sleep_seconds);
    html += `<div class="ar-dgroup">${[
      line("Hazırlık", arNum(b.readiness_score), watch),
      line("Uyku", sleep, watch),
      line("Uyku puanı", arNum(b.sleep_score), source("sleep_score")),
      line("HRV", b.hrv_nightly_avg != null ? `${arNum(b.hrv_nightly_avg)} ms` : null, source("hrv_nightly_avg")),
      line("Dinlenik nabız", b.rhr != null ? `${arNum(b.rhr)} atım/dk` : null, source("rhr")),
      line("Adım", arNum(b.steps), b.steps_manual === true ? "Elle girildi" : source("steps")),
      line("Vücut pili", b.body_battery_max != null ? `en yüksek ${arNum(b.body_battery_max)}` : null, source("body_battery_max")),
      line("SpO2", b.spo2_avg != null ? `%${arNum(b.spo2_avg)}` : null, watch),
      line("Solunum", b.sleep_respiration_avg != null ? `${arNum(b.sleep_respiration_avg, 1)} /dk` : null, watch),
    ].join("")}</div>`;
  }
  (bp || []).forEach((r) => {
    const dev = window.VitalArcCardio?.bpDevice?.(r);
    const t = AR_IST_HM.format(new Date(Date.parse(r.measured_at)));
    html += line(`Tansiyon ${t}`, `${r.systolic}/${r.diastolic}${r.pulse_bpm ? ` · ${r.pulse_bpm} nabız` : ""}`, dev?.long || "");
  });
  (w || []).forEach((r) => {
    const t = AR_IST_HM.format(new Date(Date.parse(r.measured_at)));
    const v = arNum(r.weight_kg, 1);
    if (v) html += line(`Kilo ${t}`, `${v} kg${r.body_fat_pct != null ? ` · yağ %${arNum(r.body_fat_pct, 1)}` : ""}`, AR_BODY_SRC[r.source] || "Diğer");
  });
  const head = b?.ai_daily_brief?.headline;
  if (head) html += `<div class="ar-dnote">${escapeHtml(head)}</div>`;
  return `<div class="ar-detail" id="ar-detail-${escapeHtml(iso)}">${html || '<div class="ar-dnote">Bu gün için kayıt yok.</div>'}</div>`;
}

// v241 — Ekrandaki tablo ve PDF aynı veriyi kullanır (seçili değer türü + dönem).
function arCollect(data = state, bp = window.VitalArcCardio?.getBpLogs?.(), weight = window.GarminBodyScale?.getRecords?.(), source = selectedSource()) {
  const todayIso = getIstanbulTodayIso();
  const fromIso = new Date(Date.parse(`${todayIso}T12:00:00Z`) - (AR_STATE.range - 1) * 864e5).toISOString().slice(0, 10);
  const include = r => source === "all" || (source === "manual") === (r.source === "manual");
  const bioMap = new Map((source === "manual" ? [] : data.biometrics || []).map((b) => [String(b.log_date || "").slice(0, 10), b]));
  for (const manual of source === "original" ? [] : data.manualBiometrics || []) {
    if (manual.user_id !== state.auth.userId) continue;
    bioMap.set(manual.log_date, archiveBiometrics(bioMap.get(manual.log_date), manual));
  }
  const bpMap = arGroupByIstDay(bp?.filter(include));
  const wMap = arGroupByIstDay(weight?.filter(include));
  const cols = AR_COLS[AR_STATE.metric] || AR_COLS.all;
  const days = [...new Set([...bioMap.keys(), ...bpMap.keys(), ...wMap.keys()])]
    .filter((d) => d && d >= fromIso && d <= todayIso)
    .sort((a, b) => (a < b ? 1 : -1));
  return { todayIso, fromIso, bioMap, bpMap, wMap, cols, days };
}

function renderArchiveNow() {
  const host = document.getElementById("archive-table");
  if (!host) return;
  const { todayIso, bioMap, bpMap, wMap, cols, days } = arCollect();
  const yIso = new Date(Date.parse(`${todayIso}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

  const tpl = AR_STATE.metric === "all"
    ? "grid-template-columns: 50px 30px 38px 30px 36px 50px minmax(0,1fr);"
    : `grid-template-columns: 56px repeat(${cols.length}, minmax(0,1fr));`;
  const rows = days
    .map((iso) => {
      const b = bioMap.get(iso);
      const bp = bpMap.get(iso);
      const w = wMap.get(iso);
      const cells = cols.map(([, get]) => get(b, bp, w));
      if (cells.every((c) => c == null)) {
        if (AR_STATE.metric !== "all" || (b?.manual?.sleep_score == null && b?.manual?.body_battery_max == null)) return "";
        return `<button type="button" class="ar-row" data-ar-day="${escapeHtml(iso)}" aria-expanded="${AR_STATE.open === iso}">
          <span class="ar-day">${escapeHtml(arDayLabel(iso, todayIso, yIso))}</span>
          <span style="grid-column:2/-1">Elle girilen ölçümler</span>
        </button>${AR_STATE.open === iso ? arDetailHtml(iso, b, bp, w) : ""}`;
      }
      const open = AR_STATE.open === iso;
      return `<button type="button" class="ar-row${open ? " is-open" : ""}" style="${tpl}" data-ar-day="${escapeHtml(iso)}" aria-expanded="${open}">
          <span class="ar-day">${escapeHtml(arDayLabel(iso, todayIso, yIso))}</span>
          ${cells.map((c) => `<span class="ar-cell mono">${c == null ? "—" : escapeHtml(c)}</span>`).join("")}
        </button>${open ? arDetailHtml(iso, b, bp, w) : ""}`;
    })
    .filter(Boolean);

  host.innerHTML = rows.length
    ? `<div class="ar-row ar-thead" style="${tpl}"><span class="ar-day">Gün</span>${cols.map(([h]) => `<span class="ar-cell">${escapeHtml(h)}</span>`).join("")}</div>${rows.join("")}`
    : `<div class="ar-empty">Bu dönemde ${AR_STATE.metric === "all" ? "" : "bu değer için "}kayıt yok.</div>`;

  if (window.VitalArcFresh?.active()) {
    const dayPicker = document.getElementById("fm-day");
    const previous = dayPicker.value;
    const available = days.filter(d => cols.some(([,get])=>get(bioMap.get(d),bpMap.get(d),wMap.get(d))!=null) ||
      AR_STATE.metric==="all" && bioMap.get(d)?.manual);
    dayPicker.replaceChildren(...available.map(d=>new Option(fmtDateDmy(d),d)));
    if (available.includes(previous)) dayPicker.value=previous;
    dayPicker.onchange=()=>{
      const d=dayPicker.value;
      const panel=document.getElementById("fm-day-values");
      panel.innerHTML=d ? arDetailHtml(d,bioMap.get(d),bpMap.get(d),wMap.get(d)) : "Seçimde kayıt yok.";
      panel.querySelector(".ar-detail")?.removeAttribute("id");
    };
    dayPicker.onchange();
    const coverage = new Map();
    const byMetric = new Map();
    const record = (src,day) => {
      if (!coverage.has(src)) coverage.set(src,new Set());
      coverage.get(src).add(day);
    };
    for (const day of days) {
      const b = bioMap.get(day);
      if (b?.manual) record("Elle düzeltme",day);
      if (b && (!b.manual || b.original)) {
        const extra = b.raw_payload?.telemetry_extra;
        for (const [key,label] of [["steps","Adım"],["sleep","Uyku"],["rhr","Dinlenik nabız"],["hrv","HRV"],["spo2","SpO₂"]]) {
          const origins = extra?.field_sources?.[key]?.s;
          if (!Array.isArray(origins)) continue;
          if (!byMetric.has(label)) byMetric.set(label,new Map());
          const counts = byMetric.get(label);
          for (const src of new Set(origins)) counts.set(src,(counts.get(src)||0)+1);
        }
        const apps = Object.values(extra?.field_sources || {}).flatMap(f => f.s || []);
        if (!apps.length) record(extra?.source_app || b.raw_payload?.source_app || "Günlük · kaynak belirtilmemiş",day);
        apps.forEach(app => record(app,day));
      }
      for (const r of bpMap.get(day) || []) record(window.VitalArcCardio?.bpDevice?.(r)?.long || r.source,day);
      for (const r of wMap.get(day) || []) record(AR_BODY_SRC[r.source] || "Tartı",day);
    }
    const stepPairs = new Map();
    for (const day of days) {
      const raw = bioMap.get(day)?.raw_payload?.telemetry_extra?.steps_sources?.by_origin || {};
      const apps = Object.keys(raw).sort();
      apps.forEach((app,i) => {
        record(app,day);
        for (const other of apps.slice(i+1)) {
          const key = app + " / " + other;
          if (!stepPairs.has(key)) stepPairs.set(key,[]);
          stepPairs.get(key).push({day,a:raw[app],b:raw[other]});
        }
      });
    }
    const compare = [...stepPairs].map(([name,list]) => {
      const avg = list.reduce((n,r) => n + Number(r.a) - Number(r.b),0)/list.length;
      return `<details><summary>Adım · ${escapeHtml(name)} · ${list.length} ortak gün${list.length > 1 ? " · ortalama fark "+arNum(avg) : ""}</summary>
        ${list.map(r => `<p>${escapeHtml(r.day)} · ${arNum(r.a)} / ${arNum(r.b)}</p>`).join("")}</details>`;
    }).join("");
    const paired = days.filter(day => bioMap.get(day)?.manual && bioMap.get(day)?.original);
    const diffs = Object.entries(biometricFields).map(([key,id]) => {
      const common = paired.map(d => bioMap.get(d)).filter(b => b.manual[key] != null && b.original[key] != null);
      if (!common.length) return "";
      const label = document.querySelector('label[for="'+id+'"]').textContent;
      const mean = common.reduce((sum,b) => sum+b[key]-b.original[key],0)/common.length;
      return `<details><summary>${escapeHtml(label)} · ${common.length} ortak gün${common.length > 1 ? " · ortalama fark "+arNum(mean,1) : ""}</summary>${common.map(b =>
        `<p>${escapeHtml(b.log_date)} · ${arNum(b.original[key])} → ${arNum(b[key])}</p>`).join("")}</details>`;
    });
    document.getElementById("fm-sources").innerHTML = `Son ${AR_STATE.range} gün · yüklenen kayıtlar` +
      [...byMetric].map(([label,counts])=>`<div class="fh-row"><span>${label}</span><strong>${[...counts].map(([src,n])=>escapeHtml(src)+" · "+n+" gün").join(" / ")}</strong></div>`).join("")+
      [...coverage].map(([name,set]) => `<details><summary>${escapeHtml(name)} · ${set.size} gün</summary>${[...set].map(escapeHtml).join(" · ")}</details>`).join("") + compare + diffs.join("");
  }

  const docEl = document.getElementById("archive-doc-workouts");
  if (docEl) {
    const cutoff = Date.now() - 30 * 864e5;
    const n = (state.activities || []).filter((a) => {
      const ai = a.ai_post_workout_analysis;
      return ai && typeof ai === "object" && Object.keys(ai).length && Date.parse(a.start_time_local) >= cutoff;
    }).length;
    docEl.textContent = n ? `Son 30 gün · ${n} rapor` : "Son 30 günde rapor yok";
  }
}

document.addEventListener("click", (ev) => {
  const chip = ev.target.closest("[data-ar-metric],[data-ar-range],[data-ar-day]");
  if (!chip || !chip.closest("#tab-archive")) return;
  if (chip.dataset.arMetric) {
    AR_STATE.metric = chip.dataset.arMetric;
    document.querySelectorAll("[data-ar-metric]").forEach((el) => el.classList.toggle("active", el === chip));
  } else if (chip.dataset.arRange) {
    AR_STATE.range = Number(chip.dataset.arRange) || 30;
    document.querySelectorAll("[data-ar-range]").forEach((el) => el.classList.toggle("active", el === chip));
  } else {
    AR_STATE.open = AR_STATE.open === chip.dataset.arDay ? null : chip.dataset.arDay;
  }
  renderArchiveNow();
});

window.renderArchive = function () {
  renderArchiveNow();
};

// v241 — Tüm kayıtlar › PDF paylaş: seçili görünümün tablosu A4 sayfalara (canvas → JPEG) çizilir, çok sayfalı PDF olur.
const AR_METRIC_TR = { all: "Hepsi", sleep: "Uyku", hr: "Nabız", hrv: "HRV", steps: "Adım", bp: "Tansiyon", weight: "Kilo" };
const AR_PDF_W = 1240; // A4, 150 dpi
const AR_PDF_H = 1754;
const AR_PDF_FULL_DAY = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", weekday: "short", timeZone: "UTC" });

function arPdfFromJpegs(pages,title = "VitalArc Tum Kayitlar") {
  const enc = new TextEncoder();
  const chunks = [];
  const offs = [];
  let len = 0;
  const add = (x) => {
    const b = typeof x === "string" ? enc.encode(x) : x;
    chunks.push(b);
    len += b.length;
  };
  const W = 595.28;
  const H = 841.89;
  const n = pages.length;
  // 1 katalog, 2 sayfalar, 3 bilgi; her sayfa için: sayfa, görsel, içerik
  const pageId = (i) => 4 + i * 3;
  add("%PDF-1.4\n");
  offs[1] = len;
  add("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offs[2] = len;
  add(`2 0 obj\n<< /Type /Pages /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] /Count ${n} >>\nendobj\n`);
  offs[3] = len;
  add(`3 0 obj\n<< /Title (${title}) /Producer (VitalArc) >>\nendobj\n`);
  pages.forEach((pg, i) => {
    const p = pageId(i);
    offs[p] = len;
    add(`${p} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${p + 1} 0 R >> >> /Contents ${p + 2} 0 R >>\nendobj\n`);
    offs[p + 1] = len;
    add(`${p + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${pg.w} /Height ${pg.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.bytes.length} >>\nstream\n`);
    add(pg.bytes);
    add("\nendstream\nendobj\n");
    const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    offs[p + 2] = len;
    add(`${p + 2} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`);
  });
  const total = 4 + n * 3;
  const xref = len;
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`;
  for (let i = 1; i < total; i++) x += `${String(offs[i]).padStart(10, "0")} 00000 n \n`;
  add(x);
  add(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}

function arDrawPdfPages(data) {
  const { cols, fromIso, todayIso, rows } = data;
  const M = 80;
  const ROW_H = 36;
  const FONT = "'IBM Plex Sans', -apple-system, sans-serif";
  const MONO = "'IBM Plex Mono', ui-monospace, monospace";
  const dayW = 260;
  const colW = (AR_PDF_W - 2 * M - dayW) / cols.length;
  const fmt = (iso) => AR_PDF_FULL_DAY.format(new Date(`${iso}T12:00:00Z`));
  const name = String(state.settings?.display_name || "").trim();
  const headerH = 250;
  const footerH = 90;
  const perFirst = Math.floor((AR_PDF_H - headerH - footerH - ROW_H) / ROW_H);
  const perNext = Math.floor((AR_PDF_H - M - footerH - ROW_H) / ROW_H);
  const chunks = [];
  for (let i = 0; i < rows.length || !chunks.length; ) {
    const per = chunks.length ? perNext : perFirst;
    chunks.push(rows.slice(i, i + per));
    i += per;
    if (!rows.length) break;
  }
  return chunks.map((chunk, pi) => {
    const cv = document.createElement("canvas");
    cv.width = AR_PDF_W;
    cv.height = AR_PDF_H;
    const g = cv.getContext("2d");
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, AR_PDF_W, AR_PDF_H);
    g.textBaseline = "middle";
    let y = M;
    if (pi === 0) {
      g.fillStyle = "#a86d1c";
      g.font = `600 22px ${MONO}`;
      g.fillText("VITALARC · TÜM KAYITLAR", M, y);
      g.fillStyle = "#161714";
      g.font = `600 46px ${FONT}`;
      g.fillText(`${AR_METRIC_TR[AR_STATE.metric] || "Hepsi"} · ${fmt(fromIso)} – ${fmt(todayIso)}`, M, y + 58);
      g.fillStyle = "#52544d";
      g.font = `400 24px ${FONT}`;
      g.fillText(`${name ? `${name} · ` : ""}${rows.length} gün · ${selectedSource() === "all" ? "Tüm kayıtlar ve düzeltmeler" : archiveSource.selectedOptions[0].textContent}`, M, y + 108);
      g.fillText(`Oluşturma: ${new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" })}`, M, y + 142);
      y = headerH;
    }
    // tablo başlığı
    g.fillStyle = "#f1f2ee";
    g.fillRect(M, y, AR_PDF_W - 2 * M, ROW_H);
    g.fillStyle = "#52544d";
    g.font = `600 21px ${FONT}`;
    g.fillText("Gün", M + 12, y + ROW_H / 2);
    cols.forEach(([h], ci) => {
      g.textAlign = "right";
      g.fillText(h, M + dayW + colW * (ci + 1) - 12, y + ROW_H / 2);
      g.textAlign = "left";
    });
    y += ROW_H;
    chunk.forEach((r, ri) => {
      if (ri % 2 === 1) {
        g.fillStyle = "#f8f8f5";
        g.fillRect(M, y, AR_PDF_W - 2 * M, ROW_H);
      }
      g.fillStyle = "#161714";
      g.font = `400 21px ${FONT}`;
      g.fillText(fmt(r.iso), M + 12, y + ROW_H / 2);
      g.font = `400 21px ${MONO}`;
      r.cells.forEach((c, ci) => {
        g.textAlign = "right";
        g.fillStyle = c == null ? "#9d9f96" : "#161714";
        g.fillText(c == null ? "—" : c, M + dayW + colW * (ci + 1) - 12, y + ROW_H / 2);
        g.textAlign = "left";
      });
      y += ROW_H;
    });
    if (!rows.length) {
      g.fillStyle = "#52544d";
      g.font = `400 24px ${FONT}`;
      g.fillText("Bu dönemde kayıt yok.", M + 12, y + 30);
    }
    g.strokeStyle = "rgba(22,23,20,0.12)";
    g.beginPath();
    g.moveTo(M, AR_PDF_H - footerH + 20);
    g.lineTo(AR_PDF_W - M, AR_PDF_H - footerH + 20);
    g.stroke();
    g.fillStyle = "#787a72";
    g.font = `400 19px ${FONT}`;
    g.fillText("VitalArc · Kişisel kayıt; tıbbi tanı yerine geçmez.", M, AR_PDF_H - footerH + 50);
    g.textAlign = "right";
    g.fillText(`Sayfa ${pi + 1} / ${chunks.length}`, AR_PDF_W - M, AR_PDF_H - footerH + 50);
    g.textAlign = "left";
    return cv;
  });
}

async function arDeliverPdf(blob, filename) {
  // APK: WebView dosya indiremez → kullanıcının kendi klasörüne yükle, kısa ömürlü bağlantıyla tarayıcıda aç (tansiyon raporuyla aynı yol).
  if (window.VitalArcApp?.openExternalUrl && state.auth.userId) {
    const path = `${state.auth.userId}/${filename}`;
    const up = await sb.storage.from("bp-reports").upload(path, blob, { contentType: "application/pdf", upsert: true });
    if (up.error) throw up.error;
    const sg = await sb.storage.from("bp-reports").createSignedUrl(path, 3600);
    if (sg.error || !sg.data?.signedUrl) throw sg.error || new Error("Bağlantı oluşturulamadı");
    window.VitalArcApp.openExternalUrl(sg.data.signedUrl);
    showToast("PDF tarayıcıda açılıyor · oradan kaydedip paylaşabilirsin");
    return;
  }
  try {
    const file = new File([blob], filename, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: "VitalArc · Tüm kayıtlar" });
      return;
    }
  } catch (e) {
    if (e?.name === "AbortError") return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

let _arPdfBusy = false;
window.exportArchivePdf = async function () {
  if (window.VitalArcPlan && !window.VitalArcPlan.can("archive_export")) {
    window.VitalArcPlan.openUpgradeModal("archive_export");
    return;
  }
  if (_arPdfBusy) return;
  _arPdfBusy = true;
  const btn = document.getElementById("btn-archive-pdf");
  if (btn) btn.disabled = true;
  try {
    const {fromIso,todayIso,cols,rows,uid,metric,source,range} = await archiveReport();
    try {
      await document.fonts?.ready;
    } catch (_) {}
    if (uid !== state.auth.userId || metric !== AR_STATE.metric || source !== selectedSource() || range !== AR_STATE.range) throw Error("Seçim değişti.");
    const pages = arDrawPdfPages({ cols, fromIso, todayIso, rows }).map((cv) => {
      const b64 = cv.toDataURL("image/jpeg", 0.88).split(",")[1] || "";
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      cv.width = 0;
      cv.height = 0;
      return { bytes, w: AR_PDF_W, h: AR_PDF_H };
    });
    const blob = arPdfFromJpegs(pages);
    await arDeliverPdf(blob, `vitalarc-kayitlar-${AR_STATE.metric}-${fromIso}_${todayIso}.pdf`);
  } catch (err) {
    showToast(`PDF hazırlanamadı: ${err?.message || err}`);
  } finally {
    _arPdfBusy = false;
    if (btn) btn.disabled = false;
  }
};

window.switchSettingsSubTab = function (sub) {
  const valid =
    sub === "connections" || sub === "notifications" || sub === "account" ? sub : "general";
  if ((state.settingsSubTab || "general") === "general" && valid !== "general" && !confirmLeaveSettingsForm()) return;
  state.settingsSubTab = valid;
  document.querySelectorAll("#settings-sub-nav .st-sub-btn").forEach((btn) => {
    const active = btn.getAttribute("data-settings-sub") === valid;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", active ? "true" : "false");
  });
  ["general", "connections", "notifications", "account"].forEach((key) => {
    document.getElementById(`st-panel-${key}`)?.classList.toggle("hidden", key !== valid);
  });
  if (valid === "connections") window.VitalArcMeHub?.render?.();
};

const transferJobs = ["SILENT_UPDATE","DAILY_ANALYSIS","HEALTH_CONNECT_SYNC","HEALTH_CONNECT_ACCESSORY_SYNC","HEALTH_CONNECT_BP_WATCH"];
function formatSyncJobLabel(jobType) {
  const map = {
    gunlukGarminAnalizi: "Sabah analizi",
    dokumaniSessizGuncelle: "Sessiz senkron",
    yeniAntrenmanKontrol: "Antrenman kontrolü",
    haftalikStratejiBulteni: "Haftalık bülten",
    aylikCeoRaporu: "Aylık rapor",
    havaVeKonumGuncelle: "Hava ve konum",
    update_settings: "Ayar güncelleme",
    saveGarminIntegration: "Garmin bağlantısı",
    HEALTH_CONNECT_SYNC: "Health Connect",
    HEALTH_CONNECT_ACCESSORY_SYNC: "Health Connect · aksesuar",
    HEALTH_CONNECT_BP_WATCH: "Health Connect · tansiyon",
    SILENT_UPDATE: "Garmin · eşitleme",
    DAILY_ANALYSIS: "Garmin · günlük analiz",
    sonAntrenmaniManuelAnalizEt: "Seans analizi",
  };
  return map[jobType] || String(jobType || "--");
}

function formatSyncLogTime(isoStr) {
  const raw = String(isoStr || "");
  if (!raw) return "--";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16).replace("T", " ");
  try {
    return IST_SYNC_LOG_FMT.format(d);
  } catch (_) {
    return raw.slice(0, 16).replace("T", " ");
  }
}

function populateSettingsWatchSuggestions(brand) {
  const dl = document.getElementById("watch-model-suggestions");
  if (!dl || !window.GarminProfile?.DEVICE_CATALOG) return;
  const b = String(brand || "garmin").toLowerCase();
  const isFresh = Boolean(window.VitalArcFresh?.active?.());
  const list = window.GarminProfile.DEVICE_CATALOG[b] || window.GarminProfile.DEVICE_CATALOG.garmin || [];
  const nextHtml = list
    .filter((m) => m?.id && m.id !== "Garmin Saat")
    .map((m) => {
      const note = isFresh ? String(m.note || "").replace(/Body Battery/g, "Vital Enerji") : (m.note || "");
      return `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)} · ${escapeHtml(note)}</option>`;
    })
    .join("");
  if (dl.dataset.brand !== b || dl.dataset.fresh !== (isFresh ? "1" : "0")) {
    dl.dataset.brand = b;
    dl.dataset.fresh = isFresh ? "1" : "0";
    dl.innerHTML = nextHtml;
  }
}

function isSettingsFormInteracting() {
  if (state._settingsFormDirty) return true;
  const form = document.getElementById("settings-form");
  const active = document.activeElement;
  return Boolean(form && active && form.contains(active));
}

function renderSettings(force = false) {
  const s = state.settings;
  const integ = state.integration;
  const activeUser = s?.display_name || state.auth.username || "Sporcu";
  const segConnDotEl = document.getElementById("st-seg-conn-dot");
  window.VitalArcUpdater?.renderSettingsCard?.();
  window.VitalArcPlan?.applyUiLocks?.();

  const isHc = Boolean(window.VitalArcHC?.isHealthConnectUser?.());
  const hcStatus = isHc && window.VitalArcHC?.isNativeAvailable?.() ? window.VitalArcHC.getStatus() : null;
  let connState;
  let connLabel;
  if (isHc) {
    if (hcStatus && hcStatus.has_core_permissions) {
      connState = "ok";
      connLabel = "Health Connect bağlı";
    } else if (integ?.connection_status === "CONNECTED") {
      connState = "ok";
      connLabel = window.VitalArcHC?.isNativeAvailable?.() ? "Health Connect izni bekliyor" : "Health Connect bağlı (APK)";
    } else if (window.VitalArcHC?.isNativeAvailable?.()) {
      connState = "warn";
      connLabel = "Health Connect izni bekliyor";
    } else {
      connState = "idle";
      connLabel = "Android APK gerekli";
    }
  } else {
    connState =
      integ?.connection_status === "CONNECTED"
        ? "ok"
        : integ?.connection_status === "ERROR"
        ? "error"
        : integ?.has_garmin_key
        ? "warn"
        : "idle";
    connLabel =
      connState === "ok"
        ? "Garmin bağlı"
        : connState === "error"
        ? "Garmin hatası"
        : connState === "warn"
        ? "Doğrulama bekliyor"
        : "Kurulum bekliyor";
  }

  if (segConnDotEl) segConnDotEl.dataset.state = connState;

  if (s) {
    const canOverwriteForm = force || !isSettingsFormInteracting();
    // v270 — Saat markası/modeli Cihazlar'da, profil formunun dışında; yalnız odaktayken üzerine yazılmaz.
    const watchCard = document.getElementById("st-watch-card");
    const watchBusy = Boolean(watchCard && watchCard.contains(document.activeElement));
    if (!watchBusy) {
      const brandEl = document.getElementById("inp-device-brand");
      if (brandEl) brandEl.value = s.device_brand || "garmin";
      const watchEl = document.getElementById("inp-watch-model");
      if (watchEl) watchEl.value = s.device_model || s.weather_cache?.garmin_device?.name || "";
    }
    populateSettingsWatchSuggestions(document.getElementById("inp-device-brand")?.value || s.device_brand || "garmin");
    const rhrBase = s.base_rhr ?? 46;
    const rhrWarn = s.rhr_warn_threshold ?? 51;
    const hrvMin = s.base_hrv_min ?? 59;
    const hrvWarn = s.hrv_warn_threshold ?? 48;
    const respWarn = s.resp_warn_threshold ?? 18.0;
    const stressWarn = s.sleep_stress_threshold ?? 23;
    const tempWarn = s.skin_temp_deviation_threshold ?? 0.4;
    const spo2Warn = s.spo2_warn_threshold ?? 91;

    if (canOverwriteForm) {
      document.getElementById("inp-city").value = s.manual_city_override || "";
      const showGEl = document.getElementById("toggle-show-gender-badge");
      if (showGEl) showGEl.checked = s.show_gender_badge !== false;
      const showZEl = document.getElementById("toggle-show-zodiac-badge");
      if (showZEl) showZEl.checked = s.show_zodiac_badge !== false;
      const adapEl = document.getElementById("toggle-adaptive-baselines");
      if (adapEl) adapEl.checked = Boolean(s.adaptive_baselines);

      document.getElementById("inp-rhr-base").value = rhrBase;
      document.getElementById("inp-rhr-warn").value = rhrWarn;
      document.getElementById("inp-hrv-min").value = hrvMin;
      document.getElementById("inp-hrv-warn").value = hrvWarn;
      document.getElementById("inp-resp-warn").value = respWarn;
      document.getElementById("inp-stress-warn").value = stressWarn;
      document.getElementById("inp-temp-warn").value = tempWarn;
      document.getElementById("inp-spo2-warn").value = spo2Warn;
    }

    applyAdaptiveThresholdLock();
    window.VitalArcPickers?.render?.();
    VitalArcFresh.renderAccount();
    VitalArcHealthDetail.impact();
    // v271 — Ana ekran odağı yalnız "Hedeflerime göre ayarla" anketiyle değişir; güncel odak satırda yazar.
    const focusSubEl = document.getElementById("st-home-focus-sub");
    if (focusSubEl) {
      const focusShort = window.GarminProfile?.getFocusProfile?.(s.focus_mode)?.shortLabel || "Spor";
      focusSubEl.textContent = `Şu anki odak: ${focusShort} · kısa anketle değiştir`;
    }
    const threshSumEl = document.getElementById("st-thresholds-summary");
    if (threshSumEl) {
      threshSumEl.textContent = `RHR ${rhrBase}/${rhrWarn} · HRV ${hrvMin}/${hrvWarn} · SpO₂ %${spo2Warn}`;
    }

    const authUserEl = document.getElementById("inp-auth-username");
    const authBadgeEl = document.getElementById("settings-auth-badge");
    if (authUserEl && document.activeElement !== authUserEl && !authUserEl.form.classList.contains("fresh-editing")) {
      authUserEl.value = activeUser;
    }
    if (authBadgeEl) {
      authBadgeEl.textContent = state.auth.email || activeUser || "Aktif Oturum";
      authBadgeEl.className = "badge badge-ok mono";
    }

    const gpsReadoutEl = document.getElementById("settings-gps-readout");
    if (gpsReadoutEl) {
      const srcMap = {
        LIVE_GPS: "Canlı cihaz GPS",
        GARMIN_GPS: "Son Garmin saat GPS",
        GPS_ACTIVITY: "Garmin GPS",
        MANUAL: "Manuel şehir",
        DEFAULT: "Varsayılan",
      };
      const srcTxt = srcMap[s.location_source] || s.location_source || "Varsayılan";
      const latTxt = s.active_lat != null ? Number(s.active_lat).toFixed(4) : "--";
      const lonTxt = s.active_lon != null ? Number(s.active_lon).toFixed(4) : "--";
      const liveAcc = s.weather_cache?.live_gps?.accuracy ? ` · ±${s.weather_cache.live_gps.accuracy}m` : "";
      gpsReadoutEl.innerHTML = `<div class="st-loc-main"><strong>${escapeHtml(s.active_city || s.default_city || "Belirlenmedi")}</strong><span>${escapeHtml(srcTxt)}${escapeHtml(liveAcc)}</span></div><span class="st-loc-coords mono">${latTxt}, ${lonTxt}</span>`;
    }

  }

  document.getElementById("hc-integration-card")?.classList.toggle("hidden", !isHc);
  document.getElementById("garmin-integration-card")?.classList.toggle("hidden", isHc);
  if (isHc) window.VitalArcHC?.renderConnectionCard?.();
  window.VitalArcAccessory?.render?.();
  window.VitalArcAiSettings?.render?.();

  const baseEl = document.getElementById("inp-garmin-base");
  const gBadge = document.getElementById("settings-garmin-status-badge");
  const gHint = document.getElementById("settings-garmin-hint");
  if (baseEl && document.activeElement !== baseEl) {
    baseEl.value = integ?.garmin_api_base_url || "https://personal.connectapi.garmin.com";
  }
  if (gBadge && integ) {
    const connected = integ.connection_status === "CONNECTED";
    const hasErr = integ.connection_status === "ERROR";
    gBadge.textContent = connected
      ? "Bağlı"
      : hasErr
      ? "Bağlantı Hatası"
      : integ.has_garmin_key
      ? "Anahtar Kayıtlı"
      : "Kurulum Bekliyor";
    gBadge.className = `badge ${connected ? "badge-ok" : hasErr ? "badge-crit" : "badge-warn"} mono`;
  }
  if (gHint && integ) {
    gHint.dataset.state = connState;
    if (integ.connection_status === "CONNECTED") {
      gHint.innerHTML = `Garmin API bağlı (<strong>${escapeHtml(integ.garmin_key_hint || "Anahtar kayıtlı")}</strong>)`;
    } else if (integ.connection_status === "ERROR") {
      gHint.innerHTML = `Son bağlantı denemesi başarısız: <strong>${escapeHtml(integ.last_error || "API yanıt vermedi")}</strong>`;
    } else if (integ.has_garmin_key) {
      gHint.innerHTML = `Anahtar kayıtlı (${escapeHtml(integ.garmin_key_hint || "Kasa")}). Bağlantıyı test edip ilk veriyi çekmek için butona basın.`;
    } else {
      gHint.textContent = "Sabah uyku raporları, anlık nabız/enerji ve otomatik antrenman analizleri için kendi Garmin API bilgilerinizi girin.";
    }
  }

  const logs = Array.isArray(state.syncLogs) ? state.syncLogs : [];
  const logsCountEl = document.getElementById("st-logs-count");
  if (logsCountEl) {
    logsCountEl.textContent = logs.length ? `Son ${logs.length} kayıt` : "Kayıt yok";
  }

  const logsTableEl = document.getElementById("sync-logs-table");
  if (logsTableEl) {
    const transfers = logs.filter(l => transferJobs.includes(l.job_type));
    const latest = state.latestTransfer || transfers.find(l => l.status === "OK");
    logsTableEl.innerHTML = logs.length
      ? `<table>
          <thead><tr><th>Zaman</th><th>Görev</th><th>Durum</th></tr></thead>
          <tbody>
            ${logs
              .map(
                (l) => `<tr>
                  <td class="mono">${escapeHtml(formatSyncLogTime(l.created_at))}</td>
                  <td title="${escapeHtml(l.job_type)}">${escapeHtml(formatSyncJobLabel(l.job_type))}</td>
                  <td><span class="badge ${l.status === "OK" ? "badge-ok" : l.status === "ERROR" ? "badge-crit" : "badge-info"}">${escapeHtml(l.status)}</span></td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>`
      : `<div class="st-logs-empty">Henüz senkronizasyon kaydı bulunmuyor.</div>`;
    if (window.VitalArcFresh?.active()) {
      const summary = state.syncLogsError ? "Günlük okunamadı" : latest ? formatSyncJobLabel(latest.job_type)+" · "+formatSyncLogTime(latest.created_at) : "Bu listede başarılı eşitleme yok";
      const groups = new Map();
      for (const log of transfers) {
        const day = getIstanbulIsoForDate(log.created_at);
        if (!groups.has(day)) groups.set(day,[]);
        groups.get(day).push(log);
      }
      const timeline = [...groups].map(([day,list])=>`<details><summary>${escapeHtml(day)} · ${list.length} aktarım işlemi</summary>${list.map(l=>
        `<p>${escapeHtml(getIstanbulClockStr(l.created_at))} · ${escapeHtml(formatSyncJobLabel(l.job_type))} · ${escapeHtml(l.status)}</p>`).join("")}</details>`).join("");
      const scope = [["syncedDays","gün"],["syncedActivities","antrenman"],["syncedBody","tartı"],["syncedBp","tansiyon"]]
        .filter(([key])=>Number.isInteger(latest?.details?.[key])).map(([key,name])=>latest.details[key]+" "+name);
      logsTableEl.innerHTML = `<div class="fm-card">Son başarılı işlem · ${escapeHtml(summary)}${scope.length?"<p>"+scope.join(" · ")+"</p>":""}<p>Başarılı işlem yeni ölçüm geldiğini göstermez.</p>
        ${timeline}
        <details><summary>Kaynaklar · ${transfers.length} işlem</summary>${transfers.map(l =>
          `<p>${escapeHtml(formatSyncJobLabel(l.job_type))} · ${escapeHtml(formatSyncLogTime(l.created_at))} · ${escapeHtml(l.status)}</p>`).join("")}</details>
        <details><summary>Akış · son ${logs.length} işlem</summary>${logsTableEl.innerHTML}</details></div>`;
    }
  }

  updateSettingsDirtyState();
}

const DEFAULT_BIOMETRIC_THRESHOLDS = {
  base_rhr: 46,
  rhr_warn_threshold: 51,
  base_hrv_min: 59,
  hrv_warn_threshold: 48,
  resp_warn_threshold: 18.0,
  sleep_stress_threshold: 23,
  skin_temp_deviation_threshold: 0.4,
  spo2_warn_threshold: 91,
};

// v269 — Otomatik ayar açıkken nabız/HRV eşiklerini motor yazar (calibrateAdaptiveBaselinesIfNeeded); form bu dört alanı
// salt okunur gösterir, kayıtlı değerle tazeler ve kayıtta göndermez (eski form değeri kalibrasyonu ezmesin).
const ADAPTIVE_THRESHOLD_FIELDS = [
  ["inp-rhr-base", "base_rhr"],
  ["inp-rhr-warn", "rhr_warn_threshold"],
  ["inp-hrv-min", "base_hrv_min"],
  ["inp-hrv-warn", "hrv_warn_threshold"],
];
function applyAdaptiveThresholdLock() {
  const on = Boolean(document.getElementById("toggle-adaptive-baselines")?.checked);
  const s = state.settings || {};
  ADAPTIVE_THRESHOLD_FIELDS.forEach(([id, key]) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.disabled = on;
    if (on) el.value = s[key] ?? DEFAULT_BIOMETRIC_THRESHOLDS[key];
  });
  const adaptive = document.getElementById("fh-adaptive");
  if (adaptive && window.VitalArcFresh?.active()) {
    const waiting = [["rhr","Nabız"],["hrv_nightly_avg","HRV"],["spo2_avg","SpO₂"],["sleep_respiration_avg","Solunum"],["skin_temp_deviation","Sıcaklık"],["sleep_stress_avg","Uyku stresi"]]
      .filter(([key])=>!(state.biometrics||[]).some(r=>r.log_date>=shiftIsoDate(getIstanbulTodayIso(),-13) && Number.isFinite(r[key])));
    adaptive.textContent="Uyum · "+(on?"Nabız ve HRV otomatik, diğer eşikler sabit.":"Tüm eşikler sabit.")+
      (waiting.length?" Son 14 günde veri bekleyenler · "+waiting.map(([,name])=>name).join(", "):"");
  }
  const note = document.getElementById("st-thresholds-note");
  if (note) {
    note.textContent = on
      ? "Nabız ve HRV sınırları verinden otomatik ayarlanıyor; elle değiştirmek için otomatik ayarı kapat"
      : "Uyarılar bu sınırlara göre verilir";
  }
  return on;
}

window.updateSettingsDirtyState = function () {
  const s = state.settings;
  const adaptiveOn = applyAdaptiveThresholdLock();
  const rhrBaseEl = document.getElementById("inp-rhr-base");
  const rhrWarnEl = document.getElementById("inp-rhr-warn");
  const hrvMinEl = document.getElementById("inp-hrv-min");
  const hrvWarnEl = document.getElementById("inp-hrv-warn");
  const spo2WarnEl = document.getElementById("inp-spo2-warn");
  const threshSumEl = document.getElementById("st-thresholds-summary");

  if (threshSumEl && rhrBaseEl && rhrWarnEl && hrvMinEl && hrvWarnEl && spo2WarnEl) {
    threshSumEl.textContent = `RHR ${rhrBaseEl.value || "--"}/${rhrWarnEl.value || "--"} · HRV ${hrvMinEl.value || "--"}/${hrvWarnEl.value || "--"} · SpO₂ %${spo2WarnEl.value || "--"}`;
  }

  const dirtyEl = document.getElementById("st-form-dirty-note");
  if (!dirtyEl || !s) return;

  const curCity = (document.getElementById("inp-city")?.value || "").trim();
  const savedCity = (s.manual_city_override || "").trim();
  const curAdap = document.getElementById("toggle-adaptive-baselines")?.checked;
  const savedAdap = Boolean(s.adaptive_baselines);

  const numPairs = [
    ["inp-rhr-base", s.base_rhr ?? DEFAULT_BIOMETRIC_THRESHOLDS.base_rhr],
    ["inp-rhr-warn", s.rhr_warn_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.rhr_warn_threshold],
    ["inp-hrv-min", s.base_hrv_min ?? DEFAULT_BIOMETRIC_THRESHOLDS.base_hrv_min],
    ["inp-hrv-warn", s.hrv_warn_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.hrv_warn_threshold],
    ["inp-resp-warn", s.resp_warn_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.resp_warn_threshold],
    ["inp-stress-warn", s.sleep_stress_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.sleep_stress_threshold],
    ["inp-temp-warn", s.skin_temp_deviation_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.skin_temp_deviation_threshold],
    ["inp-spo2-warn", s.spo2_warn_threshold ?? DEFAULT_BIOMETRIC_THRESHOLDS.spo2_warn_threshold],
  ];

  const hasNumChange = numPairs.some(([id, savedVal]) => {
    if (adaptiveOn && ADAPTIVE_THRESHOLD_FIELDS.some(([f]) => f === id)) return false;
    const el = document.getElementById(id);
    return el ? Number(el.value) !== Number(savedVal) : false;
  });

  const isDirty =
    curCity !== savedCity ||
    (curAdap != null && curAdap !== savedAdap) ||
    hasNumChange;
  state._settingsFormDirty = isDirty;
  dirtyEl.classList.toggle("hidden", !isDirty);
  // v273 — Formda yalnız elle şehir ve eşikler kaldı; kaydet çubuğu yalnız değişiklik varken görünür.
  document.querySelector("#settings-form .st-save-group")?.classList.toggle("hidden", !isDirty);
};

// v269 — Rozet anahtarları Tema gibi anında kaydedilir ("Değişiklikleri kaydet"i beklemez).
window.saveBadgePrefs = async function () {
  const genderEl = document.getElementById("toggle-show-gender-badge");
  const zodiacEl = document.getElementById("toggle-show-zodiac-badge");
  const patch = { show_gender_badge: genderEl?.checked !== false, show_zodiac_badge: zodiacEl?.checked !== false };
  try {
    if (!state.auth.userId) throw new Error("Oturum bulunamadı");
    const { error } = await sb.from("athlete_settings").update(patch).eq("user_id", state.auth.userId);
    if (error) throw new Error(error.message);
    await loadAllData();
    showToast("Görünüm kaydedildi");
  } catch (err) {
    if (genderEl) genderEl.checked = state.settings?.show_gender_badge !== false;
    if (zodiacEl) zodiacEl.checked = state.settings?.show_zodiac_badge !== false;
    showToast(`Görünüm kaydedilemedi: ${err.message}`);
  }
};

// v269 — Profil formunda kaydedilmemiş değişiklik varken ekrandan çıkılırsa sorulur; "Tamam" değişiklikleri atar.
function confirmLeaveSettingsForm() {
  if (!state._settingsFormDirty) return true;
  if (!window.confirm("Profil ekranında kaydedilmemiş değişiklikler var. Kaydetmeden çıkılsın mı?")) return false;
  state._settingsFormDirty = false;
  renderSettings(true);
  window.updateSettingsDirtyState?.();
  return true;
}

window.resetBiometricThresholds = function () {
  const fieldMap = {
    "inp-rhr-base": DEFAULT_BIOMETRIC_THRESHOLDS.base_rhr,
    "inp-rhr-warn": DEFAULT_BIOMETRIC_THRESHOLDS.rhr_warn_threshold,
    "inp-hrv-min": DEFAULT_BIOMETRIC_THRESHOLDS.base_hrv_min,
    "inp-hrv-warn": DEFAULT_BIOMETRIC_THRESHOLDS.hrv_warn_threshold,
    "inp-resp-warn": DEFAULT_BIOMETRIC_THRESHOLDS.resp_warn_threshold,
    "inp-stress-warn": DEFAULT_BIOMETRIC_THRESHOLDS.sleep_stress_threshold,
    "inp-temp-warn": DEFAULT_BIOMETRIC_THRESHOLDS.skin_temp_deviation_threshold,
    "inp-spo2-warn": DEFAULT_BIOMETRIC_THRESHOLDS.spo2_warn_threshold,
  };
  Object.entries(fieldMap).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el && !el.disabled) el.value = val;
  });
  window.updateSettingsDirtyState();
  showToast("Eşikler varsayılan değerlere çekildi · Uygulamak için kaydedin");
};

function downloadTextBlob(filename, mimeType, content) {
  if (window.VitalArcApp?.saveHealthExport) {
    window.VitalArcApp.saveHealthExport(filename, content);
    return;
  }
  if (window.VitalArcApp?.openExternalUrl) throw Error("Dosyayı kaydetmek için uygulamayı güncelle veya web sürümünü kullan.");
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Sabit sıralama ve kesin sayım ile API sayfa sınırında sessiz kesilmeyi önle.
async function readHealthRows(table, uid, key = "id") {
  if (!uid) throw Error("Oturum gerekli.");
  const rows = [];
  let total;
  do {
    const q = sb.from(table).select("*", { count: "exact" }).eq("user_id", uid).order(key);
    if (key === "measured_at") q.order("id");
    const {data, error, count} = await q.range(rows.length, rows.length + 499);
    if (state.auth.userId !== uid || error || !Array.isArray(data) || !Number.isInteger(count) ||
        (total != null && count !== total) || (!data.length && rows.length < count) ||
        data.some(r => r.user_id !== uid)) throw Error("Kayıtlar eksik veya değişti. Tekrar dene.");
    total = count;
    rows.push(...data);
  } while (rows.length < total);
  if (rows.length !== total || new Set(rows.map(r => r[key === "measured_at" ? "id" : key])).size !== total)
    throw Error("Kayıt sayısı doğrulanamadı.");
  return rows;
}

async function archiveReport() {
  const uid = state.auth.userId, {metric,range} = AR_STATE, source = selectedSource();
  const [biometrics,manualBiometrics,bp,weight] = await Promise.all([
    readHealthRows("daily_biometrics",uid,"log_date"), readHealthRows("manual_biometrics",uid,"log_date"),
    readHealthRows("blood_pressure_logs",uid), readHealthRows("body_composition",uid),
  ]);
  if (source !== selectedSource() || metric !== AR_STATE.metric || range !== AR_STATE.range || uid !== state.auth.userId) throw Error("Seçim değişti.");
  const {fromIso,todayIso,bioMap,bpMap,wMap,cols,days} = arCollect({biometrics,manualBiometrics},bp,weight);
  const rows = days.map(iso => ({iso,cells:cols.map(([,get]) => get(bioMap.get(iso),bpMap.get(iso),wMap.get(iso)))}))
    .filter(r => r.cells.some(c => c != null));
  if (!rows.length) throw Error("Bu seçimde kayıt yok.");
  return {fromIso,todayIso,cols,rows,uid,metric,source,range};
}

window.exportUserHealthData = async function (format) {
  if (window.VitalArcPlan && !window.VitalArcPlan.can("archive_export")) {
    window.VitalArcPlan.openUpgradeModal("archive_export");
    return;
  }
  const isCsv = format === "csv";
  const btn = document.getElementById(isCsv ? "btn-export-csv" : "btn-export-json");
  if (btn) btn.disabled = true;
  const uid = state.auth.userId;
  try {
    if (format === "archive") {
      const {fromIso,todayIso,cols,rows,metric} = await archiveReport();
      const csv = [["Tarih", ...cols.map(([label]) => label)], ...rows.map(r => [r.iso,...r.cells])]
        .map(row => row.map(v => '"' + String(v ?? "").replace(/^([=+@\-\t\r])/,"'$1").replace(/"/g,'""') + '"').join(",")).join("\n");
      downloadTextBlob(`VitalArc-${metric}-${fromIso}_${todayIso}.csv`, "text/csv;charset=utf-8", "\uFEFF"+csv);
      return;
    }
    const sections = [...document.querySelectorAll("#fm-export input:checked")].map(el => el.value);
    if (!sections.length && !isCsv) return showToast("En az bir bölüm seç.");
    const span = window.VitalArcFresh?.active() ? Number(document.getElementById("fm-period").value) : 0;
    const dateTag = getIstanbulTodayIso();
    const start = span && shiftIsoDate(dateTag,1-span);
    const within = day => !span || day>=start && day<=dateTag;
    const [daily,manual] = isCsv || sections.includes("daily") ?
      await Promise.all([readHealthRows("daily_biometrics",uid,"log_date"),readHealthRows("manual_biometrics",uid,"log_date")]) : [[],[]];
    const bios = [...arCollect({biometrics:daily.filter(r=>within(r.log_date)),manualBiometrics:manual.filter(r=>within(r.log_date))},[],[],"all").bioMap.values()]
      .sort((a,b) => b.log_date.localeCompare(a.log_date));
    if (isCsv) {
      if (!bios.length) {
        showToast("Dışa aktarılacak biyometri verisi bulunamadı");
        return;
      }
      const cols = [
        "log_date",
        "readiness_score",
        "sleep_score",
        "sleep_hours",
        "rhr",
        "hrv_nightly_avg",
        "body_battery_max",
        "sleep_stress_avg",
        "spo2_avg",
        "respiration_avg",
        "steps",
        "active_kilocalories",
        "vo2_max",
        "endurance_score",
      ];
      const csvCell = (val) => {
        let str = val == null ? "" : String(val);
        if (/^[=+\-@\t\r]/.test(str)) str = "'" + str;
        return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
      };
      const rows = bios.map((b) =>
        [
          b.log_date,
          b.readiness_score,
          b.sleep_score,
          b.sleep_seconds != null ? Number((b.sleep_seconds / 3600).toFixed(2)) : (b.sleep_hours ?? ""),
          b.rhr,
          b.hrv_nightly_avg,
          b.body_battery_max,
          b.sleep_stress_avg,
          b.spo2_avg,
          b.sleep_respiration_avg ?? b.respiration_avg ?? "",
          b.steps,
          b.active_kilocalories,
          b.vo2_max,
          b.endurance_score,
        ]
          .map(csvCell)
          .join(",")
      );
      const csvContent = "\uFEFF" + [cols.join(","), ...rows].join("\n");
      downloadTextBlob(`garmincoach-biyometri-${dateTag}.csv`, "text/csv;charset=utf-8", csvContent);
      showToast(`${bios.length} günlük ölçüm CSV için hazırlandı`);
      return;
    }

    const tables = {activities:"activity_id", body_composition:"id", blood_pressure_logs:"id", ecg_records:"id",
      hydration_logs:"id", medications:"id", medication_logs:"id", lab_reports:"id", lab_results:"id",
      menstrual_cycles:"start_date", cycle_day_logs:"log_date"};
    const s = state.settings || {};
    const exportPayload = {exported_at:new Date().toISOString(), app:"VitalArc", biometrics:bios, manual_biometrics:manual,
      profile: {
        display_name: s.display_name || state.auth.username || null,
        birth_year: s.birth_year ?? null,
        watch_model: s.weather_cache?.garmin_device?.name || null,
        active_city: s.active_city || s.default_city || null,
        thresholds: {
          base_rhr: s.base_rhr ?? null,
          rhr_warn_threshold: s.rhr_warn_threshold ?? null,
          base_hrv_min: s.base_hrv_min ?? null,
          hrv_warn_threshold: s.hrv_warn_threshold ?? null,
          resp_warn_threshold: s.resp_warn_threshold ?? null,
          sleep_stress_threshold: s.sleep_stress_threshold ?? null,
          skin_temp_deviation_threshold: s.skin_temp_deviation_threshold ?? null,
          spo2_warn_threshold: s.spo2_warn_threshold ?? null,
        },
      },
    };
    if (!sections.includes("profile")) delete exportPayload.profile;
    if (!sections.includes("daily")) {
      delete exportPayload.biometrics;
      delete exportPayload.manual_biometrics;
    }
    for (const [table,key] of Object.entries(tables)) {
      if (sections.some(group => group.split(",").includes(table))) exportPayload[table] = await readHealthRows(table,uid,key);
    }
    if (span) {
      exportPayload.period = {from:start,to:dateTag};
      const dates = {manual_biometrics:"log_date",activities:"start_time_local",body_composition:"measured_at",
        blood_pressure_logs:"measured_at",ecg_records:"recorded_at",hydration_logs:"log_date",medication_logs:"log_date",
        lab_reports:"report_date",menstrual_cycles:"start_date",cycle_day_logs:"log_date"};
      for (const [table,key] of Object.entries(dates)) {
        if (!exportPayload[table]) continue;
        exportPayload[table] = exportPayload[table].filter(r => within(key.endsWith("_date") ? r[key] : getIstanbulIsoForDate(r[key])));
      }
      if (exportPayload.lab_results) {
        const reports = new Set(exportPayload.lab_reports.map(r=>r.id));
        exportPayload.lab_results = exportPayload.lab_results.filter(r=>reports.has(r.report_id));
      }
      if (exportPayload.medications) {
        const meds = new Set(exportPayload.medication_logs.map(r=>r.medication_id));
        exportPayload.medications = exportPayload.medications.filter(r=>within(r.start_date) || meds.has(r.id));
      }
    }
    if (uid !== state.auth.userId) throw Error("Oturum değişti.");
    downloadTextBlob(
      `garmincoach-veriler-${dateTag}.json`,
      "application/json;charset=utf-8",
      JSON.stringify(exportPayload, null, 2)
    );
    showToast("JSON dosyası hazırlandı");
  } catch (err) {
    showToast(`Dışa aktarma hatası: ${err.message}`);
  } finally {
    if (btn) btn.disabled = false;
  }
};

window.saveGarminIntegration = async function (ev) {
  ev.preventDefault();
  const baseUrl = document.getElementById("inp-garmin-base").value.trim();
  const garminKey = document.getElementById("inp-garmin-key").value.trim();
  const btn = document.getElementById("btn-save-garmin");

  if (baseUrl) {
    try {
      const parsed = new URL(baseUrl);
      if (parsed.protocol !== "https:" || !ALLOWED_GARMIN_HOSTS.has(parsed.hostname) || parsed.username || parsed.password || parsed.port) {
        showToast("Geçersiz Garmin API URL'si. Yalnızca resmi garmin.com HTTPS adresi kullanılabilir.");
        return;
      }
    } catch (_) {
      showToast("Geçersiz Garmin API URL biçimi.");
      return;
    }
  }

  if (btn) btn.disabled = true;

  try {
    showToast("Garmin API bağlantısı test ediliyor ve veriler çekiliyor...");
    const payload = {
      action: "saveGarminIntegration",
      garmin_api_base_url: baseUrl,
      sync_now: true,
    };
    if (garminKey) payload.garmin_api_key = garminKey;

    const res = await apiCall(payload);
    const json = await res.json();
    if (!res.ok || json.ok === false) {
      throw new Error(json.error || "Garmin API bağlantısı kurulamadı.");
    }
    document.getElementById("inp-garmin-key").value = "";
    await loadAllData();
    showToast("Garmin API bağlandı ve ilk verileriniz çekildi!");
  } catch (err) {
    await loadAllData().catch(() => {});
    showToast(`Bağlantı hatası: ${err.message}`);
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove("is-loading"); }
  }
};

// v227 — Kullanıcıya iç işlem adı (ör. gunlukGarminAnalizi) gösterilmez; her işlemin Türkçe karşılığı kullanılır.
const ENGINE_ACTION_TEXT = {
  gunlukGarminAnalizi: { run: "Saat verilerin eşitleniyor…", done: "Saat verilerin güncellendi", name: "Eşitleme" },
  dokumaniSessizGuncelle: { run: "Saat verilerin eşitleniyor…", done: "Saat verilerin güncellendi", name: "Eşitleme" },
  havaVeKonumGuncelle: { run: "Hava ve konum güncelleniyor…", done: "Hava ve konum güncellendi", name: "Hava güncellemesi" },
  haftalikStratejiBulteni: { run: "Haftalık rapor hazırlanıyor…", done: "Haftalık rapor hazır", name: "Haftalık rapor" },
  aylikCeoRaporu: { run: "Aylık rapor hazırlanıyor…", done: "Aylık rapor hazır", name: "Aylık rapor" },
  sonAntrenmaniManuelAnalizEt: { run: "Son antrenman analiz ediliyor…", done: "Antrenman analizi hazır", name: "Antrenman analizi" },
  yeniAntrenmanKontrol: { run: "Yeni antrenman aranıyor…", done: "Antrenmanlar güncellendi", name: "Antrenman kontrolü" },
};

// v325 — Satır içi işleyicilerden çağrılabilen motor eylemleri ve sabit argümanları. triggerEngine doğrudan
// izin listesinde değil: enjekte edilmiş bir data-on-* özniteliği başka eylem veya argüman veremez.
const INLINE_ENGINE_ACTIONS = {
  gunlukGarminAnalizi: true,
  yeniAntrenmanKontrol: true,
  haftalikStratejiBulteni: false,
  aylikCeoRaporu: true,
  havaVeKonumGuncelle: false,
};
window.runEngineAction = function (action) {
  if (!Object.prototype.hasOwnProperty.call(INLINE_ENGINE_ACTIONS, action)) return;
  return window.triggerEngine(action, INLINE_ENGINE_ACTIONS[action]);
};

// v323 — Seçili seansı yeniden analiz et (satır içi işleyicide `state` küresel olmadığı için adlandırılmış fonksiyon).
window.reanalyzeSelectedActivity = function () {
  return window.triggerEngine("sonAntrenmaniManuelAnalizEt", { activity_id: state.selectedActivityId });
};

window.triggerEngine = async function (action, extraOrForce = false) {
  const txt = ENGINE_ACTION_TEXT[action] || { run: "İşlem yapılıyor…", done: "Tamamlandı", name: "İşlem" };
  try {
    if ((action === "haftalikStratejiBulteni" || action === "aylikCeoRaporu") && window.VitalArcPlan && !window.VitalArcPlan.can("ceo_reports")) {
      window.VitalArcPlan.openUpgradeModal("ceo_reports");
      return;
    }
    if (action === "sonAntrenmaniManuelAnalizEt" && window.VitalArcPlan && !window.VitalArcPlan.can("workout_ai")) {
      window.VitalArcPlan.openUpgradeModal("workout_ai");
      return;
    }
    if (
      action === "gunlukGarminAnalizi" &&
      window.VitalArcHC?.isHealthConnectUser?.() &&
      window.VitalArcHC?.isNativeAvailable?.()
    ) {
      return await window.VitalArcHC.syncNow({
        days: 14,
        silent: typeof extraOrForce === "object" && extraOrForce !== null ? Boolean(extraOrForce.silent) : false,
      });
    }
    showToast(txt.run);
    const extra = typeof extraOrForce === "object" && extraOrForce !== null ? extraOrForce : { force: Boolean(extraOrForce) };
    const payload = { action, force: extra.force ?? false, ...extra };
    const res = await apiCall(payload);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) {
      if (json.code === "UPGRADE_REQUIRED") {
        window.VitalArcPlan?.openUpgradeModal?.(json.required_tier || "pro");
        return;
      }
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    await loadAllData();
    if (action === "aylikCeoRaporu") switchCeoMode("monthly");
    if (action === "gunlukGarminAnalizi" && json.ai_warning) {
      showToast(json.ai_warning);
    } else if (action === "gunlukGarminAnalizi" && json.wake_ready === false) {
      showToast("Veriler güncellendi · Sabah raporu uyku kaydı kesinleşince hazırlanır");
    } else {
      showToast(txt.done);
    }
  } catch (err) {
    // Sunucunun teknik yetki mesajı (ör. "Yetkisiz cron çağrısı") yerine kullanıcının yapabileceği şey söylenir.
    const msg = /yetkisiz|unauthori[sz]ed|jwt|HTTP 401/i.test(String(err?.message || ""))
      ? "oturumun yenilenmeli, çıkış yapıp tekrar giriş yap"
      : err.message;
    showToast(`${txt.name} yapılamadı: ${msg}`);
  }
};

window.useLatestGarminGps = async function (silent = false) {
  try {
    if (!silent) showToast("Son Garmin GPS koordinatı alınıyor...");
    document.getElementById("inp-city").value = "";
    const res = await apiCall({
      action: "update_settings",
      manual_city_override: null,
      use_garmin_gps: true,
    });
    const json = await res.json();
    if (!res.ok || json.ok === false) throw new Error(json.error || "Garmin GPS hatası");
    await loadAllData();
    if (!silent) showToast(`Garmin GPS konumu: ${json.loc?.active_city || "Güncellendi"}`);
  } catch (err) {
    if (!silent) showToast(`Konum hatası: ${err.message}`);
  }
};

async function reverseGeocodeClientTr(lat, lon) {
  try {
    const r = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=tr`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (r.ok) {
      const g = await r.json();
      const admins = g?.localityInfo?.administrative || [];
      const district = admins.find((x) => x?.adminLevel === 6)?.name || "";
      const city = admins.find((x) => x?.adminLevel === 4)?.name || g?.city || g?.principalSubdivision || "";
      const locality = g?.locality || "";
      if (locality && district && locality !== district) return `${locality}, ${district}`;
      if (district && city && district !== city) return `${district}, ${city}`;
      if (district || locality || city) return String(district || locality || city);
    }
  } catch (_) {}

  try {
    const pr = await fetch(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (pr.ok) {
      const ph = await pr.json();
      const p = ph?.features?.[0]?.properties || {};
      const sub = p.district || p.locality || "";
      const dist = p.city || p.county || p.state || "";
      if (sub && dist && sub !== dist) return `${sub}, ${dist}`;
      if (dist || sub) return String(dist || sub);
    }
  } catch (_) {}

  return null;
}
// v174 — Yönetim paneli "GPS (lat, lon)" etiketlerini tarayıcıda semt adına çevirmek için kullanır.
window.VitalArcReverseGeocode = reverseGeocodeClientTr;

// Sessiz (otomatik) canlı GPS denemesi başarısız olursa nedeni sunucuya bildirir; yönetim paneli "konum neden eski" sorusunu yanıtlayabilsin.
// Aynı kod için en fazla 3 saatte bir gönderilir.
function reportSilentGpsFailure(code) {
  const key = `vitalarc_gps_err_${code}`;
  try {
    const last = Number(localStorage.getItem(key) || 0);
    if (Date.now() - last < 3 * 60 * 60 * 1000) return;
    localStorage.setItem(key, String(Date.now()));
  } catch (_) {}
  apiCall({ action: "reportLiveLocationError", code }).catch(() => {});
}

window.detectLiveBrowserGps = async function (silent = false) {
  const auth = state.auth;
  const city = state.settings?.manual_city_override;
  if (silent && city) return;
  if (!("geolocation" in navigator)) {
    if (!silent) {
      if (state.settings?.manual_city_override || VitalArcFresh.active()) {
        showToast("GPS desteklenmiyor. Önceki konum korundu.");
        return;
      }
      showToast(isHcAccount() ? "Tarayıcı GPS desteklemiyor; son bilinen konum kullanılıyor." : "Tarayıcı GPS desteklemiyor; son Garmin GPS kullanılıyor.");
      await useLatestGarminGps(false);
    } else {
      reportSilentGpsFailure("unsupported");
    }
    return;
  }
  state._lastAutoGpsAttemptAt = Date.now();
  if (silent && navigator.permissions?.query) {
    try {
      const perm = await navigator.permissions.query({ name: "geolocation" });
      if (perm.state === "denied") {
        reportSilentGpsFailure("denied");
        return;
      }
    } catch (_) {}
  }
  if (!silent) showToast("Cihazın canlı GPS konumu alınıyor...");
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        if (auth !== state.auth || city !== state.settings?.manual_city_override) return;
        const live_city = await reverseGeocodeClientTr(pos.coords.latitude, pos.coords.longitude);
        if (auth !== state.auth || city !== state.settings?.manual_city_override) return;
        const res = await apiCall({
          action: "updateLiveLocation",
          live_lat: pos.coords.latitude,
          live_lon: pos.coords.longitude,
          live_city,
          live_accuracy: Math.round(pos.coords.accuracy || 0),
        });
        const json = await res.json();
        if (!res.ok || json.ok === false) throw new Error(json.error || "Konum güncellenemedi");
        if (!silent) document.getElementById("inp-city").value = "";
        await loadAllData();
        if (!silent) showToast(`Canlı GPS konumu: ${json.loc?.active_city || "Güncellendi"}`);
      } catch (err) {
        if (!silent) showToast(`Canlı konum hatası: ${err.message}`);
        else reportSilentGpsFailure("api_error");
      }
    },
    async (geoErr) => {
      if (auth !== state.auth || city !== state.settings?.manual_city_override) return;
      if (!silent) {
        if (state.settings?.manual_city_override || VitalArcFresh.active()) {
          showToast("Konum alınamadı. Önceki konum korundu.");
          return;
        }
        showToast(isHcAccount() ? "Tarayıcı konum izni verilmedi; son bilinen konum kullanılıyor." : "Tarayıcı konum izni verilmedi; son Garmin GPS konumuna geçildi.");
        await useLatestGarminGps(false);
      } else {
        const code = geoErr?.code === 1 ? "denied" : geoErr?.code === 3 ? "timeout" : "unavailable";
        reportSilentGpsFailure(code);
      }
    },
    // Sessiz modda 10 dk'ya kadar önbellekteki konum kabul edilir ve 15 sn beklenir (kapalı alanda ağ konumu yavaş gelebiliyor)
    { enableHighAccuracy: !silent, timeout: silent ? 15000 : 10000, maximumAge: silent ? 10 * 60 * 1000 : 15000 }
  );
};

// v270 — Cihazlar › Saatim: marka (onaylı) ve model anında kaydedilir; profil formundan bağımsız.
const WATCH_BRAND_NAMES = { garmin: "Garmin", samsung: "Samsung Galaxy Watch", fitbit: "Google Fitbit / Pixel Watch" };
function resetWatchFields() {
  const s = state.settings || {};
  const brandEl = document.getElementById("inp-device-brand");
  if (brandEl) brandEl.value = s.device_brand || "garmin";
  const watchEl = document.getElementById("inp-watch-model");
  if (watchEl) watchEl.value = s.device_model || s.weather_cache?.garmin_device?.name || "";
}
async function saveWatchSettings(brand, model, okMsg) {
  const caps = window.GarminProfile?.getModelCapabilities?.(brand, model) || null;
  try {
    const res = await apiCall({
      action: "update_settings",
      device_brand: brand,
      device_model: model || null,
      ...(caps ? { device_capabilities: caps } : {}),
    });
    const json = await res.json();
    if (!res.ok || json.ok === false) throw new Error(json.error || "Kayıt hatası");
    // Motor önbelleğe yalnız model varken yazar; model silinince eski ad önbellekte kalmasın.
    if (!model && state.auth.userId && state.settings?.weather_cache?.garmin_device?.name) {
      const { data: freshRow } = await sb.from("athlete_settings").select("weather_cache").eq("user_id", state.auth.userId).maybeSingle();
      const nextCache = { ...(freshRow?.weather_cache || state.settings?.weather_cache || {}) };
      delete nextCache.garmin_device;
      await sb.from("athlete_settings").update({ weather_cache: nextCache }).eq("user_id", state.auth.userId);
    }
    document.activeElement?.blur?.();
    await loadAllData();
    showToast(okMsg);
  } catch (err) {
    resetWatchFields();
    showToast(`Saat bilgisi kaydedilemedi: ${err.message}`);
  }
}
window.saveWatchBrand = async function () {
  const sel = document.getElementById("inp-device-brand");
  const prev = state.settings?.device_brand || "garmin";
  const next = sel?.value || "garmin";
  if (next === prev) return;
  const how =
    next === "garmin"
      ? "Veriler Garmin Connect API anahtarınla okunur."
      : "Veriler telefondaki VitalArc Android uygulaması ve Health Connect üzerinden okunur.";
  if (!window.confirm(`Saat markası ${WATCH_BRAND_NAMES[next] || next} olarak değişecek. ${how} Saat modeli sıfırlanır. Devam edilsin mi?`)) {
    if (sel) sel.value = prev;
    return;
  }
  populateSettingsWatchSuggestions(next);
  // Eski markanın modeli yeni markaya taşınmaz (ör. Galaxy Watch + Fitbit); kullanıcı yeni modeli seçer.
  const modelEl = document.getElementById("inp-watch-model");
  if (modelEl) modelEl.value = "";
  await saveWatchSettings(next, "", `Saat markası: ${WATCH_BRAND_NAMES[next] || next} · şimdi saat modelini seç`);
  modelEl?.focus();
};
window.saveWatchModel = async function () {
  const s = state.settings || {};
  const model = (document.getElementById("inp-watch-model")?.value || "").trim();
  const saved = (s.device_model || s.weather_cache?.garmin_device?.name || "").trim();
  if (model === saved) return;
  await saveWatchSettings(s.device_brand || "garmin", model, model ? `Saat modeli: ${model}` : "Saat modeli kaldırıldı");
};

window.saveSettings = async function (ev) {
  ev.preventDefault();
  const numField = (id, label, min, max, isInt = true) => {
    const raw = String(document.getElementById(id)?.value || "").trim().replace(",", ".");
    if (!raw) return { ok: true, val: null };
    const n = Number(raw);
    if (!Number.isFinite(n) || n < min || n > max) {
      return { ok: false, err: `${label} alanı ${min}–${max} aralığında olmalıdır.` };
    }
    return { ok: true, val: isInt ? Math.round(n) : Number(n.toFixed(2)) };
  };
  const checks = [
    ["base_rhr", numField("inp-rhr-base", "Normal RHR", 30, 120, true)],
    ["rhr_warn_threshold", numField("inp-rhr-warn", "RHR uyarı eşiği", 35, 150, true)],
    ["base_hrv_min", numField("inp-hrv-min", "HRV alt sınırı", 5, 200, true)],
    ["hrv_warn_threshold", numField("inp-hrv-warn", "HRV uyarı eşiği", 5, 200, true)],
    ["resp_warn_threshold", numField("inp-resp-warn", "Solunum uyarı eşiği", 8, 40, false)],
    ["sleep_stress_threshold", numField("inp-stress-warn", "Uyku stresi eşiği", 5, 100, true)],
    ["skin_temp_deviation_threshold", numField("inp-temp-warn", "Deri sıcaklığı eşiği", 0.1, 5, false)],
    ["spo2_warn_threshold", numField("inp-spo2-warn", "SpO₂ uyarı eşiği", 70, 100, true)],
  ];
  for (const [, r] of checks) {
    if (!r.ok) {
      showToast(r.err);
      return;
    }
  }
  const payload = {
    action: "update_settings",
    manual_city_override: document.getElementById("inp-city").value.trim() || null,
    adaptive_baselines: Boolean(document.getElementById("toggle-adaptive-baselines")?.checked),
  };
  for (const [k, r] of checks) {
    if (r.val !== null) payload[k] = r.val;
  }
  if (payload.adaptive_baselines) ADAPTIVE_THRESHOLD_FIELDS.forEach(([, k]) => delete payload[k]);
  const saveBtn = document.getElementById("btn-save-settings");
  const prevBtnText = saveBtn?.textContent || "Değişiklikleri kaydet";
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = "Kaydediliyor...";
  }
  try {
    showToast("Ayarlar güncelleniyor...");
    const res = await apiCall(payload);
    const json = await res.json();
    if (!res.ok || json.ok === false) throw new Error(json.error || "Kayıt hatası");

    state._settingsFormDirty = false;
    await loadAllData();
    renderSettings(true);
    showToast(`Ayarlar kaydedildi · Konum: ${json.loc?.active_city || payload.manual_city_override || "Güncellendi"}`);
  } catch (err) {
    showToast(`Ayar hatası: ${err.message}`);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = prevBtnText;
    }
  }
};

window.askCoachPreset = function (q) {
  if (window.VitalArcPlan && !window.VitalArcPlan.can("ai_coach")) {
    window.VitalArcPlan.openUpgradeModal("ai_coach");
    return;
  }
  document.getElementById("coach-question-input").value = q;
  submitCoachChat(new Event("submit"));
};

window.applyAiSuggestedRotation = function () {
  const wTabBtn = document.querySelector('[data-tab="workouts"]');
  if (wTabBtn) wTabBtn.click();
  state.workoutViewMode = "list";
  window.switchWorkoutSubTab?.("plan");
  renderWorkouts();
  setTimeout(() => {
    document.getElementById("kochler-rotation-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 150);
};

window.submitCoachChat = async function (ev) {
  ev.preventDefault();
  if (window.VitalArcPlan && !window.VitalArcPlan.can("ai_coach")) {
    window.VitalArcPlan.openUpgradeModal("ai_coach");
    return;
  }
  const inp = document.getElementById("coach-question-input");
  const q = inp.value.trim();
  if (!q) return;
  const replyBox = document.getElementById("coach-chat-reply");
  replyBox.style.display = "block";
  replyBox.innerHTML = `<span class="card-sub">YZ koç verilerini analiz ediyor...</span>`;
  try {
    const res = await apiCall({ action: "askCoach", question: q });
    const json = await res.json();
    if (!res.ok || json.ok === false) {
      if (json.code === "UPGRADE_REQUIRED") {
        window.VitalArcPlan?.openUpgradeModal?.("ai_coach");
      }
      throw new Error(json.error || "Yanıt alınamadı");
    }
    const r = json.reply || {};
    const items = Array.isArray(r.action_items) && r.action_items.length
      ? `<ul style="margin:6px 0 0 18px; color:var(--emerald);">${r.action_items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`
      : "";
    const rawModel = r.model_used || r.source || "";
    const modelLabel = rawModel
      ? window.VitalArcAiSettings?.formatModelLabel?.(rawModel) || String(rawModel).replace("models/", "")
      : "Yapay Zeka";
    const rotNames = Object.fromEntries(getStrengthPlan().map((p) => [p.id, p.title]));
    const rotBtn = r.suggested_rotation && rotNames[r.suggested_rotation]
      ? `<div class="mt-12"><button type="button" class="btn btn-primary btn-sm" data-on-click="applyAiSuggestedRotation()">💪 Önerilen Rotasyonu (${escapeHtml(rotNames[r.suggested_rotation])}) Gör</button></div>`
      : "";
    replyBox.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;"><strong>Koç Yanıtı</strong><span class="badge badge-info mono">${escapeHtml(modelLabel)}</span></div><div>${escapeHtml(r.answer || "")}</div>${items}${rotBtn}`;
  } catch (err) {
    replyBox.innerHTML = `<span style="color:var(--red);">Hata: ${escapeHtml(err.message)}</span>`;
  }
};

window.openWorkoutModal = () => {
  if (window.VitalArcFresh?.active()) return VitalArcSport.entry();
  state._wkPresetRot = null;
  document.getElementById("workout-modal").classList.add("open");
};
const biometricFields = {
  body_battery_max: "b-bb", sleep_score: "b-sleep", hrv_nightly_avg: "b-hrv",
  rhr: "b-rhr", steps: "b-steps",
};

function archiveBiometrics(device, manual) {
  const row = { log_date: manual?.log_date, ...device, manual, original: device };
  for (const key of Object.keys(biometricFields)) {
    if (manual?.[key] != null) row[key] = manual[key];
  }
  return row;
}

const bioDate = document.getElementById("b-date");
const bioForm = bioDate.form;
let bioDraft;
async function loadBiometricDay() {
  const date = bioDate.value;
  const uid = state.auth.userId;
  const draft = bioDraft = { date, uid };
  document.getElementById("fm-missing").textContent="";
  bioForm.querySelector('[type="submit"]').disabled = true;
  for (const id of Object.values(biometricFields)) {
    const input = document.getElementById(id);
    input.value = "";
    input.disabled = true;
    input.placeholder = "—";
  }
  if (!uid || !date || !bioDate.validity.valid) return;
  const read = (table) => sb.from(table).select(table === "daily_biometrics" ? Object.keys(biometricFields).join(",") : "*").eq("user_id", uid).eq("log_date", date).maybeSingle();
  const [device, manual] = await Promise.all([read("daily_biometrics"), read("manual_biometrics")]);
  if (draft !== bioDraft || state.auth.userId !== uid) return;
  if (device.error || manual.error) return showToast("Ölçümler okunamadı. Formu yeniden aç.");
  draft.row = archiveBiometrics(device.data, manual.data);
  const missing = Object.keys(biometricFields).filter(key => draft.row[key] == null);
  document.getElementById("fm-missing").textContent = missing.length ? "Eksikler · " + missing.map(k =>
    document.querySelector('label[for="'+biometricFields[k]+'"]').textContent).join(" · ") : "Tüm alanlar dolu";
  for (const [key, id] of Object.entries(biometricFields)) {
    const input = document.getElementById(id);
    input.disabled = false;
    input.placeholder = String(draft.row[key] ?? "—");
    input.closest(".field").dataset.saved = String(!missing.includes(key));
  }
  bioForm.querySelector('[type="submit"]').disabled = false;
}
bioForm.addEventListener("input",()=>{
  if (!window.VitalArcFresh?.active() || !bioDraft?.row || bioDate.value!==bioDraft.date) return;
  const changes = Object.entries(biometricFields).flatMap(([key,id])=>{
    const el=document.getElementById(id);
    return el.value && el.validity.valid && el.valueAsNumber!==bioDraft.row[key] ?
      [el.labels[0].textContent+" · "+(bioDraft.row[key]??"—")+" → "+el.value] : [];
  });
  document.getElementById("fm-missing").textContent = ["Saat kaydı korunur. Elle giriş ayrı saklanır.",...changes].join(" • ");
});
bioDate.addEventListener("change", loadBiometricDay);
window.openBiometricModal = () => {
  bioDate.disabled = false;
  bioForm.querySelector('[type="button"]').disabled = false;
  bioDate.value = bioDate.max = getIstanbulTodayIso();
  document.getElementById("biometric-modal").classList.add("open");
  loadBiometricDay();
};
window.closeModals = () => {
  document.getElementById("workout-modal")?.classList.remove("open");
  document.getElementById("biometric-modal")?.classList.remove("open");
  window.GarminBodyScale?.closeScaleModal?.();
  window.GarminBodyScale?.closeQuickAddSheet?.();
};

window.toggleWorkoutFields = () => {
  const t = document.getElementById("w-type").value;
  const isStr = t === "strength_training";
  document.querySelectorAll(".strength-only").forEach((el) => (el.style.display = isStr ? "block" : "none"));
  document.querySelectorAll(".cardio-only").forEach((el) => (el.style.display = isStr ? "none" : "block"));
};

window.submitWorkoutModal = async (ev) => {
  ev.preventDefault();
  const payload = {
    action: "logWorkout",
    activity_type: document.getElementById("w-type").value,
    duration_min: Number(document.getElementById("w-dur").value),
    weight_kg: Number(document.getElementById("w-weight").value),
    sets: Number(document.getElementById("w-sets").value),
    reps: Number(document.getElementById("w-reps").value),
    distance_km: Number(document.getElementById("w-dist").value),
    avg_hr: Number(document.getElementById("w-hr").value) || null, // v277 — boşsa nabız uydurulmaz
  };
  // v244 — Plandan açılan kayıt, bloğun kas gruplarını işaretler (toparlanma haritası doğru kası soğutur).
  const presetRot = state._wkPresetRot;
  state._wkPresetRot = null;
  if (presetRot && payload.activity_type === "strength_training") {
    payload.activity_name = presetRot.title;
    payload.custom_sets = presetRot.muscles.map((m) => ({
      exercise: `${presetRot.title} · ${m}`,
      muscle: m,
      sets: payload.sets,
      reps: payload.reps,
      weight_kg: payload.weight_kg,
    }));
  }
  closeModals();
  showToast("Antrenman kaydediliyor...");
  try {
    const res = await apiCall(payload);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false || !json.activity?.activity_id) {
      throw new Error(json.error || `HTTP ${res.status}`);
    }
    state.activityFilter = "ALL";
    state.selectedActivityId = json.activity.activity_id;
    await loadAllData();
    showToast("Antrenman ve kas haritası güncellendi!");
  } catch (err) {
    showToast(`Hata: ${err.message}`);
  }
};

window.submitBiometricModal = async (ev) => {
  ev.preventDefault();
  const draft = bioDraft;
  if (!draft?.row || draft.uid !== state.auth.userId || draft.date !== bioDate.value || draft.saving) return;
  const changes = {}, previous = {}, preview = [];
  for (const [key, id] of Object.entries(biometricFields)) {
    const input = document.getElementById(id);
    if (!input.value || input.valueAsNumber === draft.row[key]) continue;
    previous[key] = draft.row[key] ?? null;
    changes[key] = input.valueAsNumber;
    preview.push(`${input.labels[0].textContent}  ${previous[key] ?? "—"} → ${changes[key]}`);
  }
  if (!preview.length) return showToast("Değişiklik yok.");
  if (!window.confirm([draft.date, ...preview, "Değişiklikler kaydedilsin mi?"].join("\n"))) return;
  draft.saving = true;
  for (const el of bioForm.elements) el.disabled = true;
  try {
    const res = await apiCall({ action: "saveManualBiometrics", log_date: draft.date,
      revision: draft.row.manual?.revision ?? 0, changes, previous });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok || !json.bio) throw new Error(json.error || "Kayıt doğrulanamadı.");
    if (draft.uid !== state.auth.userId) return;
    if (bioDraft === draft) document.getElementById("biometric-modal").classList.remove("open");
    state.manualBiometrics = [...(state.manualBiometrics || []).filter(r => r.log_date !== draft.date), json.bio];
    renderArchiveNow();
    showToast("Günlük ölçüm kaydedildi.");
  } catch (err) {
    showToast(err.message);
  } finally {
    draft.saving = false;
    if (bioDraft === draft) for (const el of bioForm.elements) el.disabled = false;
  }
};

window.exportCsv = () => window.exportUserHealthData("archive");

function getSavedAuthSession() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.access_token && parsed?.refresh_token) {
          return { ...parsed, remembered: store === localStorage };
        }
      }
    } catch (_) {}
  }
  return null;
}

function clearLocalAuthStorage() {
  try { localStorage.removeItem(AUTH_STORAGE_KEY); } catch (_) {}
  try { sessionStorage.removeItem(AUTH_STORAGE_KEY); } catch (_) {}
}

function saveAuthSession(session, remember) {
  clearLocalAuthStorage();
  try { localStorage.setItem(REMEMBER_PREF_KEY, remember ? "1" : "0"); } catch (_) {}
  const store = remember ? localStorage : sessionStorage;
  try {
    store.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch (_) {}
}

function clearAuthSession() {
  clearLocalAuthStorage();
  try { localStorage.removeItem(REMEMBER_PREF_KEY); } catch (_) {}
  try { window.GarminNativeNotif?.clearActionToken?.(); } catch (_) {}
  try { window.VitalArcBgLocation?.clearOnLogout?.(); } catch (_) {}
}

function setAuthError(msg) {
  const errEl = document.getElementById("auth-error-msg");
  if (!errEl) return;
  if (!msg) {
    errEl.textContent = "";
    errEl.classList.add("hidden");
  } else {
    errEl.textContent = msg;
    errEl.classList.remove("hidden");
  }
}

function updateAuthUiLabels() {
  const pillUser = document.getElementById("pill-auth-user");
  if (pillUser) pillUser.textContent = state.auth.username || "Sporcu";
}

async function registerFcmTokenToServer(fcmToken) {
  if (!fcmToken || !state.auth.authenticated) return;
  try {
    const result = await apiCall({
      action: "registerPushToken",
      fcm_token: String(fcmToken).trim(),
      platform: window.Capacitor?.getPlatform?.() || "android",
      device_name: navigator.userAgent.slice(0, 80),
      private_preview: VitalArcFresh.active(),
    });
    if (VitalArcFresh.active() && (!result.ok || !(await result.json()).ok)) throw Error();
  } catch (_) {
    if (VitalArcFresh.active()) showToast("Telefon bildirimi gizlilik ayarı doğrulanamadı.");
  }
}

window.onNativeFcmToken = function (token) {
  if (token) registerFcmTokenToServer(token);
};

const WORKOUT_NOTIF_ACTION_TYPE_ID = "WORKOUT_REPORT_ACTIONS";

// v214 — Su: bugünün toplamı + son 7 günde kayıt olan gün sayısı (Kısayollarım su kartı otomatik görünürlüğü için).
function hydrationWindowStart() {
  return new Date(Date.parse(`${getIstanbulTodayIso()}T12:00:00Z`) - 6 * 86400000).toISOString().slice(0, 10);
}
function applyHydrationRows(rows) {
  const today = getIstanbulTodayIso();
  const list = Array.isArray(rows) ? rows : [];
  state.hydrationTodayMl = list.filter((r) => String(r.log_date || today).slice(0, 10) === today).reduce((s, r) => s + (Number(r.amount_ml) || 0), 0);
  state.hydrationDay = today;
  state.waterLoaded = Array.isArray(rows);
  VitalArcUfuk.hydration();
  state.sessionWater = list.filter(r => r.log_date === today && r.activity_id);
  state.waterSessions = new Set(list.filter(r=>r.log_date===today && r.activity_id).map(r=>String(r.activity_id)));
  state.lastWaterAt = Math.max(0,...list.filter(r=>r.log_date===today).map(r=>Date.parse(r.created_at)||0));
  state.waterDays = list.reduce((days,r) => {
    days[r.log_date] = (days[r.log_date] || 0) + Number(r.amount_ml);
    return days;
  },{});
  state.hydrationRecentDays = new Set(list.map((r) => String(r.log_date || "").slice(0, 10)).filter(Boolean)).size;
}

async function refreshHydrationToday() {
  if (!state.auth.authenticated || !state.auth.userId) return state.hydrationTodayMl || 0;
  try {
    const { data, error } = await sb
      .from("hydration_logs")
      .select("id,amount_ml,log_date,created_at,activity_id")
      .eq("user_id", state.auth.userId)
      .gte("log_date", hydrationWindowStart());
    if (!error && Array.isArray(data)) {
      applyHydrationRows(data);
      if (VitalArcFresh.active()) FreshReminders.sync();
      window.VitalArcWidgets?.refresh?.();
      if (state.workoutViewMode === "detail" && state.selectedActivityId) {
        const activeAct = state.activities.find((a) => a.activity_id === state.selectedActivityId);
        if (activeAct) renderRehydrationCard(activeAct);
      }
    }
  } catch (_) {}
  return state.hydrationTodayMl || 0;
}
window.refreshHydrationSilent = refreshHydrationToday;

async function addHydrationMl(amountMl = 250, activityId = null, source = "app") {
  const ml = Math.max(50, Math.min(2000, Math.round(Number(amountMl) || 250)));
  const logDate = getIstanbulTodayIso();
  const parsedActId = activityId != null && Number.isFinite(Number(activityId)) && Number(activityId) > 0 ? Math.trunc(Number(activityId)) : null;

  if (state.auth.authenticated && state.auth.userId) {
    try {
      const { data, error } = await sb
        .from("hydration_logs")
        .insert({
          user_id: state.auth.userId,
          log_date: logDate,
          amount_ml: ml,
          activity_id: parsedActId,
          source: source === "notif_action" ? "notif_action" : "app",
        })
        .select("id")
        .single();
      if (!error) {
        state.hydrationLastAdd = data?.id ? { id: data.id, ml, at: Date.now(), activityId: parsedActId } : null;
        const total = await refreshHydrationToday();
        showToast(`💧 +${ml} ml su kaydedildi (Bugün: ${total} ml)`);
        return total;
      }
    } catch (_) {}
  }

  if (state.auth.authenticated) {
    showToast("Su kaydı doğrulanamadı. Bağlantını kontrol et.");
    return null;
  }
  const todayKey = `gc_hydration_${logDate}`;
  let total = ml;
  try {
    total = (Number(localStorage.getItem(todayKey)) || 0) + ml;
    localStorage.setItem(todayKey, String(total));
  } catch (_) {}
  showToast(`💧 +${ml} ml su kaydedildi (Bugün: ${total} ml — yerel takip)`);
  return total;
}
window.addHydrationFromUi = (activityId) => addHydrationMl(250, activityId, "app");

// v214 — Son su kaydını geri al (Kısayollarım su kartı; yanlışlıkla dokunmaya karşı).
async function undoLastHydration() {
  const last = state.hydrationLastAdd;
  if (!last?.id || !state.auth.authenticated || !state.auth.userId) return state.hydrationTodayMl || 0;
  state.hydrationLastAdd = null;
  try {
    const { error } = await sb.from("hydration_logs").delete().eq("id", last.id).eq("user_id", state.auth.userId);
    const total = await refreshHydrationToday();
    showToast(error ? "Su kaydı geri alınamadı" : `↩︎ ${last.ml} ml geri alındı (Bugün: ${total} ml)`);
    return total;
  } catch (_) {
    showToast("Su kaydı geri alınamadı");
    return state.hydrationTodayMl || 0;
  }
}
const waterPanel = document.getElementById("fm-water");
function waterSummary() {
  const goal = VitalArcWidgets.waterGoal(state);
  const ml = state.hydrationTodayMl;
  const ready = state.waterLoaded && state.hydrationDay===getIstanbulTodayIso() && Number.isFinite(ml);
  const line = (label,value) => `<div class="fh-row"><span>${escapeHtml(label)}</span><strong>${Number(value)} ml</strong></div>`;
  document.getElementById("fm-water-total").innerHTML = ready ?
    line("Bugün",ml)+line("Temel hedef",goal.base)+
    (goal.sport>0 ? line("Antrenman telafisi",goal.sport) : "")+
    (goal.steps>0 ? line("Günlük adım",goal.steps) : "")+
    (goal.weather>0 ? line("Hava sıcaklığı",goal.weather) : "")+
    (goal.meds>0 ? line("İlaç / takviye"+(goal.medLabels?.length ? " ("+goal.medLabels.join(", ")+")" : ""),goal.meds) : "")+
    line("Toplam hedef",goal.total)+line("Kalan",Math.max(0,goal.total-ml))+
    (goal.medCaution ? `<p class="fm-water-caution">İdrar söktürücü kayıtlı (${escapeHtml((goal.cautionNames || []).join(", "))}) — günlük sıvı sınırın için hekiminin önerisini esas al.</p>` : "") :
    "Bugünkü su kaydı bekleniyor";
  const activity = document.getElementById("fm-activity").value;
  const logs = (state.sessionWater || []).filter(r=>String(r.activity_id)===activity);
  document.getElementById("fm-water-session").innerHTML = activity && ready ?
    line("Günlük toplama dahil",logs.reduce((sum,r)=>sum+Number(r.amount_ml),0))+logs.map(r=>line(getIstanbulClockStr(r.created_at),r.amount_ml)).join("") : "";
  document.getElementById("fm-water-week").innerHTML = ready ? Object.entries(state.waterDays || {}).sort().reverse()
    .map(([d,v])=>line(fmtDateDmy(d),v)).join("") || "Kayıt yok" : "Kayıtlar bekleniyor";
  waterPanel.querySelector('[data-water="undo"]').disabled = !state.hydrationLastAdd;
}
document.getElementById("fm-activity").addEventListener("change",waterSummary);
waterPanel.addEventListener("toggle", () => {
  if (!waterPanel.open) return;
  document.getElementById("fm-activity").innerHTML = '<option value="">Günlük kayıt</option>' + (state.activities || [])
    .filter(a => getIstanbulIsoForDate(a.start_time_local) === getIstanbulTodayIso())
    .map(a => `<option value="${escapeHtml(a.activity_id)}">${escapeHtml(a.activity_name)}</option>`).join("");
  waterSummary();
});
waterPanel.addEventListener("click", async ev => {
  const amount = ev.target.dataset.water;
  if (!amount || waterPanel.inert) return;
  const input = document.getElementById("fm-ml");
  if (amount==="custom" && (!input.value || !input.reportValidity())) return input.focus();
  waterPanel.inert = true;
  try {
    if (amount === "undo") await undoLastHydration();
    else await addHydrationMl(amount==="custom" ? input.valueAsNumber : Number(amount),document.getElementById("fm-activity").value,"app");
    waterSummary();
  } finally { waterPanel.inert = false; }
});

window.VitalArcHydration = {
  add: (ml) => addHydrationMl(ml || 250, null, "app"),
  undo: undoLastHydration,
  refresh: refreshHydrationToday,
};

function openWorkoutDetailFromNotif(activityId) {
  document.querySelector('[data-tab="workouts"]')?.click();
  if (activityId) {
    state.activityFilter = "ALL";
    state.selectedActivityId = Number(activityId);
    state.workoutViewMode = "detail";
    renderWorkouts();
    ensureActivityTimeSeries(activityId);
  }
}

async function registerWorkoutLocalNotificationActions() {
  if (state._workoutLocalNotifReady) return;
  const ln = window.Capacitor?.Plugins?.LocalNotifications;
  if (!ln) return;
  state._workoutLocalNotifReady = true;
  try {
    if (typeof ln.registerActionTypes === "function") {
      await ln.registerActionTypes({
        types: [
          {
            id: WORKOUT_NOTIF_ACTION_TYPE_ID,
            actions: [
              { id: "ADD_WATER_250", title: "+250 ml Su" },
              { id: "ADD_WATER_500", title: "+500 ml Su" },
            ],
          },
        ],
      });
    }
    if (typeof ln.addListener === "function") {
      ln.addListener("localNotificationActionPerformed", (action) => {
        const extra = action?.notification?.extra || {};
        if (extra.type !== "WORKOUT_REPORT" && extra.tab !== "workouts") return;
        const actionId = action?.actionId || "tap";
        if (actionId === "ADD_WATER_250" || actionId === "ADD_WATER_500") {
          addHydrationMl(actionId === "ADD_WATER_500" ? 500 : 250, extra.activity_id || null, "notif_action");
          return;
        }
        if (actionId === "MARK_READ") {
          if (extra.notification_id) {
            apiCall({ action: "markNotificationsRead", notification_id: extra.notification_id }).catch(() => {});
          }
          return;
        }
        const runOpen = () => openWorkoutDetailFromNotif(extra.activity_id);
        if (state.auth.authenticated) {
          loadAllData().then(runOpen).catch(runOpen);
        } else {
          runOpen();
        }
      });
    }
  } catch (_) {}
}

async function showWorkoutReportLocalNotification(data) {
  const ln = window.Capacitor?.Plugins?.LocalNotifications;
  if (!ln || typeof ln.schedule !== "function") return false;
  try {
    let perm = await ln.checkPermissions?.();
    if (perm?.display === "prompt" && !VitalArcFresh.active()) {
      perm = await ln.requestPermissions?.();
    }
    if (perm && perm.display !== "granted") return false;
    await registerWorkoutLocalNotificationActions();
    // v386 — Fresh'te de sunucunun değerli kısa metni (kullanıcı kararı, 16 Aralık).
    const fullBody = String(data?.full_body || data?.body || "").trim();
    const shortBody = String(data?.short_body || fullBody.split("\n")[0] || fullBody).slice(0, 140);
    const notifId = Number(data?.notif_id) || Math.floor(405000 + (Date.now() % 90000));
    await ln.schedule({
      notifications: [
        {
          id: notifId,
          title: String(data?.title || "⚡ Antrenman Raporu"),
          body: shortBody,
          largeBody: fullBody,
          summaryText: String(data?.summary_text || "Antrenman Raporu"),
          iconColor: "#00E5FF",
          actionTypeId: WORKOUT_NOTIF_ACTION_TYPE_ID,
          extra: {
            type: "WORKOUT_REPORT",
            tab: "workouts",
            activity_id: data?.activity_id ? Number(data.activity_id) : null,
            rehyd_ml: data?.rehyd_ml ? Number(data.rehyd_ml) : null,
          },
        },
      ],
    });
    return true;
  } catch (_) {
    return false;
  }
}

// Ölçüm bildirimi doğrudan son kaydı açar.
function focusBpCardFromNotif() {
  setTimeout(() => {
    VitalArcCardio.openDetail("bp");
    const el = document.getElementById("lab-bp-latest");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("card-focus-pulse");
    setTimeout(() => el.classList.remove("card-focus-pulse"), 2200);
  }, 260);
}

// v370 — Telefondaki bildirime dokununca kutudaki kaydı da okundu say (rozet ve kutu temizlenir).
function markNotifReadFromPush(id) {
  if (!id || !state.auth.authenticated) return;
  const n = (state.notifications || []).find((x) => x.id === id);
  if (n && !n.read_at) {
    n.read_at = new Date().toISOString();
    renderNotifications();
  }
  apiCall({ action: "markNotificationsRead", notification_id: id }).catch(() => {});
}

window.handleNativeNotifRoute = function () {
  const raw = window.GarminNativeNotif?.consumePendingNotifRoute?.();
  if (!raw) return;
  let data = {};
  try {
    data = JSON.parse(raw) || {};
  } catch (_) {
    return;
  }
  if (data.action_id === "ADD_WATER_250" || data.action_id === "ADD_WATER_500") {
    addHydrationMl(data.action_id === "ADD_WATER_500" ? 500 : 250, data.activity_id || null, "notif_action");
    return;
  }
  markNotifReadFromPush(data.notification_id);
  if (data.type === "APP_UPDATE") {
    window.VitalArcUpdater?.checkNow?.({ manual: false });
    window.VitalArcUpdater?.openVersionSettings?.();
    return;
  }
  const runRoute = () => {
    // v385 — APK'daki Fresh hatırlatması (Ölç / dokunma): ilgili kayıt ekranı.
    if (data.fr_keys && VitalArcFresh.active()) {
      try { return FreshReminders.route(JSON.parse(data.fr_keys)); } catch (_) { return; }
    }
    if (VitalArcFresh.active() && data.type === "BP_READING") return VitalArcHealthDetail.open("bp");
    const isDailyPush =
      data.type === "MORNING_REPORT" ||
      data.type === "AI_INSIGHT" ||
      data.focus_card === "ai-daily-insight-card";
    const rawTab = isDailyPush ? "weekly" : data.tab;
    const targetTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : null;
    if (targetTab) {
      document.querySelector(`[data-tab="${targetTab}"]`)?.click();
    }
    if (data.activity_id) {
      openWorkoutDetailFromNotif(data.activity_id);
    }
    if (data.mode === "monthly" || data.type === "MONTHLY_CEO") {
      switchCeoMode("monthly");
    } else if (data.mode === "weekly" || data.type === "WEEKLY_CEO") {
      switchCeoMode("weekly");
    } else if (isDailyPush || data.mode === "daily") {
      switchCeoMode("daily");
    }
    if (isDailyPush || data.focus_card === "ai-daily-insight-card") {
      setTimeout(() => window.focusAiInsightCard?.(), 180);
    }
    if (data.type === "BP_READING" || data.focus_card === "bp") focusBpCardFromNotif();
    if (data.cheer_do && data.cheer_ref && data.group_id) {
      window.VitalArcChallenge?.cheerFromNotif?.(String(data.group_id), String(data.cheer_ref), String(data.cheer_kind || ""));
    }
    // v214 — Android ana ekran widget'ı: dokunulan kısayolun ekranını aç.
    if (data.widget) setTimeout(() => window.VitalArcWidgets?.open?.(String(data.widget)), 120);
  };
  if (state.auth.authenticated) {
    loadAllData().then(runRoute).catch(runRoute);
  }
};

// v376 — Ayarlar → Bildirim sesleri: kanalın gerçek sesiyle örnek bildirim (APK v1.0.73+).
window.testNotifSound = function (kind) {
  const ok = window.GarminNativeNotif?.testNotifSound?.(String(kind || ""));
  showToast(ok ? "Örnek bildirim gönderildi" : "Bu özellik uygulamanın güncel Android sürümünde çalışır");
};

async function initNativePushIfAvailable() {
  registerWorkoutLocalNotificationActions();
  const soundsCard = document.getElementById("notif-sounds-card");
  if (soundsCard) soundsCard.hidden = typeof window.GarminNativeNotif?.testNotifSound !== "function";
  if (state._pushInitialized) return;
  if (!state.auth.authenticated) return;

  const nativeNotif = window.GarminNativeNotif;
  if (nativeNotif) {
    state._pushInitialized = true;
    try {
      if (!VitalArcFresh.active()) nativeNotif.requestNotificationPermission?.();
      const tk = nativeNotif.getFcmToken?.();
      if (tk) await registerFcmTokenToServer(tk);
    } catch (_) {}
    window.handleNativeNotifRoute?.();
    return;
  }

  const push = window.Capacitor?.Plugins?.PushNotifications;
  if (!push) return;
  state._pushInitialized = true;
  try {
    let perm = await push.checkPermissions();
    if (perm.receive === "prompt" && !VitalArcFresh.active()) {
      perm = await push.requestPermissions();
    }
    if (perm.receive !== "granted") return;

    if (!state._pushListenersBound) {
      state._pushListenersBound = true;
      push.addListener("registration", async (token) => {
        if (!token?.value) return;
        await registerFcmTokenToServer(token.value);
      });

      push.addListener("pushNotificationReceived", (notification) => {
        const data = notification?.data || {};
        if (data.type === "WORKOUT_REPORT") {
          showWorkoutReportLocalNotification(data);
        }
        loadAllData().catch(() => {});
      });

      push.addListener("pushNotificationActionPerformed", (action) => {
        const data = action?.notification?.data || {};
        markNotifReadFromPush(data.notification_id);
        loadAllData()
          .then(() => {
            if (VitalArcFresh.active() && data.type === "BP_READING") return VitalArcHealthDetail.open("bp");
            const isDailyPush = data.type === "MORNING_REPORT" || data.type === "AI_INSIGHT" || data.focus_card === "ai-daily-insight-card";
            const rawTab = isDailyPush ? "weekly" : data.tab;
            const targetTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : null;
            if (targetTab) {
              document.querySelector(`[data-tab="${targetTab}"]`)?.click();
            }
            if (data.activity_id) {
              state.activityFilter = "ALL";
              state.selectedActivityId = Number(data.activity_id);
              state.workoutViewMode = "detail";
              renderWorkouts();
              ensureActivityTimeSeries(data.activity_id);
            }
            if (data.mode === "monthly" || data.type === "MONTHLY_CEO") {
              switchCeoMode("monthly");
            } else if (data.mode === "weekly" || data.type === "WEEKLY_CEO") {
              switchCeoMode("weekly");
            } else if (isDailyPush || data.mode === "daily") {
              switchCeoMode("daily");
            }
          })
          .catch(() => {});
      });
    }

    await push.register();
  } catch (_) {}
}

async function completeAuthSuccess(sessionData, remember) {
  const rawSess = sessionData?.session || sessionData;
  if (!rawSess?.access_token || !rawSess?.refresh_token) {
    throw new Error("Geçersiz oturum yanıtı.");
  }

  try { localStorage.setItem(REMEMBER_PREF_KEY, remember ? "1" : "0"); } catch (_) {}

  let activeSess = rawSess;
  if (!sessionData?._alreadyLive) {
    const { data: sbData, error: sbErr } = await sb.auth.setSession({
      access_token: rawSess.access_token,
      refresh_token: rawSess.refresh_token,
    });
    if (sbErr || !sbData?.session) {
      throw new Error(sbErr?.message || "Oturum doğrulanamadı.");
    }
    activeSess = sbData.session;
  }

  const u = sessionData?.user || activeSess.user || {};
  const displayName =
    u.display_name ||
    u.user_metadata?.display_name ||
    (u.email ? String(u.email).split("@")[0] : "Sporcu");

  state.auth = {
    authenticated: true,
    userId: u.id || activeSess.user?.id || null,
    email: u.email || activeSess.user?.email || null,
    username: displayName,
    accessToken: activeSess.access_token,
    refreshToken: activeSess.refresh_token,
  };

  const auth = state.auth;
  const freshReady = VitalArcFresh.authenticate(auth);
  saveAuthSession(
    {
      access_token: activeSess.access_token,
      refresh_token: activeSess.refresh_token,
      user: {
        id: state.auth.userId,
        email: state.auth.email,
        display_name: displayName,
      },
    },
    remember
  );

  // v246 — Yalnız Google ile açılmış hesapta şifre yok (hesap silme şifre yerine yeni giriş ister).
  const providers = activeSess.user?.app_metadata?.providers ?? activeSess.user?.identities?.map((item) => item.provider);
  renderGoogleLinkRow(providers);
  setGoogleAvatar(activeSess.user);

  updateAuthUiLabels();
  setAuthError("");
  const overlay = document.getElementById("auth-gate-overlay");
  if (overlay) overlay.classList.add("hidden");
  await freshReady;
  if (state.auth !== auth) return;
  await loadAllData();
  initNativePushIfAvailable();
}

let inviteCheck = 0;
document.getElementById("reg-invite-code").addEventListener("input", () => {
  inviteCheck++;
  document.getElementById("auth-register-form").removeAttribute("data-verified");
  const status = document.getElementById("reg-invite-status");
  status.className = "reg-invite-status";
  status.textContent = "Davet kodunu doğrula.";
});
window.validateInviteCodeInput = async function () {
  const check = ++inviteCheck;
  const inp = document.getElementById("reg-invite-code");
  const statusEl = document.getElementById("reg-invite-status");
  if (!inp || !statusEl) return false;
  const code = inp.value.trim().toUpperCase();
  inp.value = code;
  if (inp.form.dataset.verified !== code) inp.form.removeAttribute("data-verified");
  if (!code) {
    statusEl.textContent = "Uygulama davetiyelidir. Yöneticiden aldığın kodu gir.";
    statusEl.className = "reg-invite-status";
    return false;
  }
  statusEl.textContent = "Davet kodu kontrol ediliyor...";
  statusEl.className = "reg-invite-status is-checking";
  try {
    const res = await fetch(ENGINE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ action: "validateInviteCode", code }),
    });
    const json = await res.json();
    if (check !== inviteCheck || inp.value.trim().toUpperCase() !== code) return false;
    if (res.ok && json.valid) {
      inp.form.dataset.verified = code;
      const tierNames = { free: "Temel", plus: "Plus", pro: "Pro" };
      const tierTxt = json.assigned_tier ? ` · ${tierNames[json.assigned_tier] || json.assigned_tier} Paket` : "";
      const labelTxt = json.label ? ` (${json.label})` : "";
      statusEl.textContent = `✓ Geçerli davetiye${labelTxt}${tierTxt}`;
      statusEl.className = "reg-invite-status is-valid";
      return true;
    }
    inp.form.removeAttribute("data-verified");
    statusEl.textContent = `✕ ${json.error || "Davet kodu geçersiz veya süresi dolmuş."}`;
    statusEl.className = "reg-invite-status is-invalid";
    return false;
  } catch (_) {
    if (check !== inviteCheck) return false;
    inp.form.removeAttribute("data-verified");
    statusEl.textContent = "Kod kontrol edilemedi. Tekrar dene.";
    statusEl.className = "reg-invite-status";
    return false;
  }
};

// S1 (v203) — Kayıt tek ekran: saat markası çiplerle seçilir (data-reg-brand, olay delegasyonu).
const REG_BRAND_NOTES = {
  garmin: "Hesabın açılınca ana ekrandaki kurulum bandından Garmin anahtarını ekleyip verilerini eşitleyebilirsin.",
  samsung: "Galaxy Watch verileri Samsung Health → Android Health Connect üzerinden gelir; hesabın açılınca Android uygulamasında tek dokunuşla bağlarsın.",
  fitbit: "Fitbit / Pixel Watch verileri Google Health → Android Health Connect üzerinden gelir; hesabın açılınca Android uygulamasında tek dokunuşla bağlarsın.",
};
window.selectRegBrand = function (val) {
  const clean = REG_BRAND_NOTES[val] ? val : "";
  const hidden = document.getElementById("reg-device-brand");
  if (hidden) hidden.value = clean;
  document.querySelectorAll("[data-reg-brand]").forEach((btn) => {
    const on = btn.getAttribute("data-reg-brand") === clean;
    btn.classList.toggle("is-selected", on);
    btn.setAttribute("aria-checked", on ? "true" : "false");
  });
  const note = document.getElementById("reg-brand-note");
  if (note) note.textContent = REG_BRAND_NOTES[clean] || "Saatini seç; bağlantıyı hesabın açılınca birlikte yaparız.";
};
document.addEventListener("click", (e) => {
  const chip = e.target.closest?.("[data-reg-brand]");
  if (!chip) return;
  e.preventDefault();
  window.selectRegBrand(chip.getAttribute("data-reg-brand"));
  setAuthError("");
});

window.switchAuthMode = function (mode) {
  const canRegister = PUBLIC_REGISTRATION_ENABLED || INVITE_REGISTRATION_ENABLED;
  const isReg = canRegister && mode === "register";
  const tabLogin = document.getElementById("auth-tab-login");
  const tabReg = document.getElementById("auth-tab-register");
  const formLogin = document.getElementById("auth-login-form");
  const formReg = document.getElementById("auth-register-form");
  const hintEl = document.getElementById("auth-default-hint");

  const tabsWrap = document.getElementById("auth-tabs");
  if (tabsWrap) tabsWrap.classList.toggle("hidden", !canRegister);
  if (tabsWrap) tabsWrap.classList.toggle("is-register", isReg);
  if (tabLogin) tabLogin.classList.toggle("active", !isReg);
  if (tabReg) tabReg.classList.toggle("active", isReg);
  if (formLogin) formLogin.classList.toggle("hidden", isReg);
  document.getElementById("auth-reset-form")?.classList.add("hidden");
  if (formReg) {
    formReg.classList.toggle("hidden", !isReg);
    formReg.setAttribute("novalidate", "novalidate");
  }
  setAuthError("");

  if (hintEl) {
    hintEl.textContent = isReg ? "Davetiye ile yeni hesabını oluştur" : "Tekrar hoş geldin";
  }
};

window.toggleAuthPassword = function (inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  if (btn) {
    btn.textContent = show ? "Gizle" : "Göster";
    btn.setAttribute("aria-label", show ? "Şifreyi gizle" : "Şifreyi göster");
  }
};

// v160 — Soğuk açılışta yeni sürüm bulunduysa açılış ekranı yeni sürüm devreye girip sayfa yenilenene
// kadar açık kalır; kullanıcı eski sürümü bir an görüp ikinci kez açılış ekranı izlemez.
// Yenileme, oturum doğrulaması bitene kadar (hideBootSplash çağrılana dek) bekletilir; böylece jeton
// yenileme yarıda kesilip oturum kaybolmaz.
let _swBootHold = null;
let _bootHideRequested = false;
function isBootSplashVisible() {
  const splash = document.getElementById("app-boot-splash");
  return Boolean(splash && !splash.classList.contains("hidden") && !splash.classList.contains("fade-out"));
}

function hideBootSplash() {
  _bootHideRequested = true;
  if (window.__vaApplySwReload?.()) return; // yeni sürüm hazır: açılış ekranı açıkken yenile
  if (_swBootHold) {
    _swBootHold.then(hideBootSplashNow);
    return;
  }
  hideBootSplashNow();
}

function hideBootSplashNow() {
  const splash = document.getElementById("app-boot-splash");
  if (!splash || splash.classList.contains("hidden")) return;
  splash.classList.add("fade-out");
  setTimeout(() => splash.classList.add("hidden"), 260);
  if (_immunitySweepState === "pending") {
    setTimeout(() => {
      if (_immunitySweepState === "pending") startImmunityGaugeSweep();
    }, 180);
  }
}

/* ---------- v246 — Google ile giriş ----------
 * Web/PWA: Supabase OAuth yönlendirmesi. APK: WebView'de Google girişi yasak olduğundan yerel Credential Manager
 * (VitalArcApp.googleSignInAsync) kimlik belirteci verir → signInWithIdToken. Aynı e-postalı mevcut hesaba Supabase
 * otomatik bağlar. Profili olmayan (davetsiz) Google oturumu "Kaydı tamamla" ekranında davet kodu girer
 * (motor completeOAuthSignup); kod girilmezse uygulama açılmaz. */
let _oauthSignupMode = false;
const PROFILE_OK_PREFIX = "va_profile_ok_";

function isGoogleUser(user) {
  return (user?.app_metadata?.providers || []).includes("google");
}

// v249 — Google hesabı bağlıysa profil fotoğrafı ("Sen" kartı + Ayarlar başlığı; üst şerit korunur).
function setGoogleAvatar(user) {
  const g = (user?.identities || []).find((i) => i.provider === "google")?.identity_data || {};
  const url = String(g.avatar_url || g.picture || "");
  window.__vaGoogleAvatar = /^https:\/\/lh3\.googleusercontent\.com\//.test(url) ? url : "";
  applyAvatarPhotos();
}

function applyAvatarPhotos() {
  const url = window.__vaGoogleAvatar || "";
  ["me-initials"].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.toggle("has-photo", Boolean(url));
    el.querySelector("img.avatar-photo")?.remove();
    if (!url) return;
    const img = document.createElement("img");
    img.className = "avatar-photo";
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.src = url;
    img.onerror = () => { img.remove(); el.classList.remove("has-photo"); };
    el.appendChild(img);
  });
}

function renderGoogleLinkRow(providers) {
  const row = document.getElementById("st-google-link");
  if (!row) return;
  row.classList.toggle("hidden", !GOOGLE_LOGIN_ENABLED);
  const known = Array.isArray(providers) && providers.length > 0;
  const linked = known && providers.includes("google");
  window.__vaHasPassword = known ? providers.includes("email") : null;
  const sub = document.getElementById("st-google-link-sub");
  const btn = document.getElementById("st-google-link-btn");
  if (sub) sub.textContent = !known ? "Giriş yöntemleri doğrulanamadı." : linked ? "Bağlı · Google hesabınla giriş yapabilirsin" : "Bağlı değil · Bir kez bağla, sonra Google ile gir";
  if (btn) btn.classList.toggle("hidden", !known || linked);
  // v270 — Şifre yalnız e-posta/şifre kimliği olan hesapta değiştirilebilir.
  const hasPassword = known && providers.includes("email");
  document.getElementById("fa-logins").innerHTML = [["mail","E-posta",hasPassword],["key","Şifre",hasPassword],["google","Google",linked]]
    .filter(([id])=>id!=="google" || GOOGLE_LOGIN_ENABLED).map(([id,name,on])=>
      `<div class="fh-row"><span>${VitalArcFresh.icon(id)} ${name}</span><strong>${!known?"Doğrulanamadı":on?"Bağlı":"Bağlı değil"}</strong></div>`).join("");
  document.getElementById("st-password-acc")?.classList.toggle("hidden", !hasPassword);
  document.getElementById("st-password-none")?.classList.toggle("hidden", !known || hasPassword);
}

// v270 — Ayarlar › Ana ekran › Ana sayfamı düzenle: Bugün'e geçiş (kaydedilmemiş değişiklik sorusu iptal edilirse açılmaz).
window.openHomeLayoutEditor = function () {
  window.openProfileTab("dashboard");
  if (state._activeTab !== "dashboard") return;
  setTimeout(() => window.VitalArcHomeLayout?.openEdit?.(), 250);
};

window.linkGoogleAccount = async function () {
  if (window.VitalArcApp) {
    if (typeof window.VitalArcApp.googleSignInAsync !== "function") {
      showToast("Google bağlamak için uygulamayı güncelle (yeni sürüm gerekiyor).");
      return;
    }
    // v248 — APK: yerel Google penceresinden gelen kimlik açık oturuma bağlanır (supabase-js 2.49.4'te
    // id token ile linkIdentity yok; aynı uç nokta link_identity ile doğrudan çağrılır).
    const btn = document.getElementById("st-google-link-btn");
    if (btn) btn.disabled = true;
    try {
      const { token, nonce } = await nativeGoogleIdToken();
      const { data: sd } = await sb.auth.getSession();
      const access = sd?.session?.access_token;
      if (!access) throw new Error("Oturum bulunamadı, yeniden giriş yap.");
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=id_token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${access}` },
        body: JSON.stringify({ provider: "google", id_token: token, nonce, link_identity: true }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = out.error_code || out.code || "";
        throw new Error(code === "identity_already_exists"
          ? "Bu Google hesabı başka bir VitalArc hesabına bağlı."
          : (out.msg || out.error_description || out.message || `HTTP ${res.status}`));
      }
      if (out.access_token && out.refresh_token) {
        await sb.auth.setSession({ access_token: out.access_token, refresh_token: out.refresh_token });
      }
      renderGoogleLinkRow(out.user?.app_metadata?.providers || ["email", "google"]);
      if (out.user) setGoogleAvatar(out.user);
      showToast("Google hesabın bağlandı. Artık Google ile de girebilirsin.");
    } catch (err) {
      showToast(`Google bağlanamadı: ${err.message || err}`);
    } finally {
      if (btn) btn.disabled = false;
    }
    return;
  }
  const { error } = await sb.auth.linkIdentity({ provider: "google", options: { redirectTo: `${window.location.origin}/` } });
  if (error) showToast(`Google bağlanamadı: ${error.message}`);
};

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function nativeGoogleIdToken() {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const hashed = await sha256Hex(raw);
  const cbId = `g${Date.now()}`;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Google girişi zaman aşımına uğradı.")), 120000);
    window.__vaGoogleCb = (id, token, err) => {
      if (id !== cbId) return;
      clearTimeout(timer);
      window.__vaGoogleCb = null;
      if (err || !token) reject(new Error(err || "Google girişi iptal edildi."));
      else resolve({ token, nonce: raw });
    };
    try {
      window.VitalArcApp.googleSignInAsync(GOOGLE_WEB_CLIENT_ID, hashed, cbId);
    } catch (e) {
      clearTimeout(timer);
      reject(e);
    }
  });
}

window.startGoogleSignIn = async function () {
  setAuthError("");
  const remember = document.getElementById("login-remember")?.checked !== false;
  try { localStorage.setItem(REMEMBER_PREF_KEY, remember ? "1" : "0"); } catch (_) {}
  const invite = (document.getElementById("reg-invite-code")?.value || "").trim().toUpperCase();
  try { if (invite) sessionStorage.setItem("va_reg_invite", invite); } catch (_) {}
  const btn = document.getElementById("auth-google-btn");
  if (btn) btn.disabled = true;
  try {
    if (window.VitalArcApp) {
      if (typeof window.VitalArcApp.googleSignInAsync !== "function") {
        throw new Error("Google ile giriş için uygulamayı güncelle (yeni sürüm gerekiyor).");
      }
      const { token, nonce } = await nativeGoogleIdToken();
      const { data, error } = await sb.auth.signInWithIdToken({ provider: "google", token, nonce });
      if (error || !data?.session) throw new Error(error?.message || "Google oturumu açılamadı.");
      await finishGoogleSession(data.session, remember);
      return;
    }
    const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/` } });
    if (error) throw error;
  } catch (err) {
    setAuthError(err.message || String(err));
  } finally {
    if (btn) btn.disabled = false;
  }
};

// Profil var mı? Varsa normal açılış; yoksa "Kaydı tamamla". true = uygulama açıldı.
async function finishGoogleSession(session, remember) {
  const res = await apiCall({ action: "oauthStatus" });
  const st = await res.json().catch(() => ({}));
  if (!res.ok || !st.ok) throw new Error(st.error || "Hesap durumu okunamadı.");
  if (st.has_profile && st.is_active === false) {
    await sb.auth.signOut().catch(() => {});
    throw new Error("Hesabınız yönetici tarafından pasife alınmıştır.");
  }
  if (!st.has_profile) {
    await showOAuthSignup(session.user);
    return false;
  }
  try { localStorage.setItem(PROFILE_OK_PREFIX + session.user.id, "1"); } catch (_) {}
  await completeAuthSuccess({ session, user: session.user, _alreadyLive: true }, remember);
  showToast(`Hoş geldin, ${st.display_name || "sporcu"}!`);
  return true;
}

function setOAuthSignupUi(on, user) {
  _oauthSignupMode = on;
  ["reg-email", "reg-password"].forEach((id) => document.getElementById(id)?.closest("label")?.classList.toggle("hidden", on));
  document.getElementById("auth-google-wrap")?.classList.toggle("hidden", on || !GOOGLE_LOGIN_ENABLED);
  document.getElementById("auth-oauth-cancel")?.classList.toggle("hidden", !on);
  const lead = document.querySelector("#auth-register-form .reg-lead");
  if (lead) {
    if (!lead.dataset.defaultText) lead.dataset.defaultText = lead.textContent;
    lead.textContent = on
      ? `Google hesabınla (${user?.email || "e-posta"}) ilk kez giriyorsun. Davet kodunu girip kaydını tamamla. Başka e-postayla hesabın varsa vazgeç, e-posta ve şifreyle gir.`
      : lead.dataset.defaultText;
  }
  if (on) {
    const nameEl = document.getElementById("reg-name");
    const meta = user?.user_metadata || {};
    if (nameEl && !nameEl.value) nameEl.value = meta.full_name || meta.name || "";
    let invite = "";
    try { invite = sessionStorage.getItem("va_reg_invite") || ""; } catch (_) {}
    const invEl = document.getElementById("reg-invite-code");
    if (invEl && invite && !invEl.value) invEl.value = invite;
  }
}

async function showOAuthSignup(user) {
  if (_oauthSignupMode) return;
  if (!user) {
    const { data } = await sb.auth.getSession();
    user = data?.session?.user;
    if (!user) return;
  }
  hideBootSplash();
  document.getElementById("auth-gate-overlay")?.classList.remove("hidden");
  switchAuthMode("register");
  document.getElementById("auth-tabs")?.classList.add("hidden");
  setOAuthSignupUi(true, user);
}

window.cancelOAuthSignup = async function () {
  await sb.auth.signOut({ scope: "local" }).catch(() => {});
  setOAuthSignupUi(false);
  switchAuthMode("login");
};

let _authListenerAttached = false;
function attachAuthStateListener() {
  if (_authListenerAttached || !sb?.auth?.onAuthStateChange) return;
  _authListenerAttached = true;
  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || (session && session.user?.id !== state.auth.userId)) {
      VitalArcFresh.reset();
      window.VitalArcPlan?.resetSession();
      window.VitalArcOnboarding?.close();
      if (event === "TOKEN_REFRESHED") return;
    }
    if (event === "SIGNED_IN") _sessionLostHandled = false;
    if (event === "TOKEN_REFRESHED" && session?.access_token && session?.refresh_token) {
      state.auth.accessToken = session.access_token;
      state.auth.refreshToken = session.refresh_token;
      const saved = getSavedAuthSession();
      const remember = saved ? Boolean(saved.remembered) : true;
      saveAuthSession(
        {
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          user: {
            id: state.auth.userId || session.user?.id || null,
            email: state.auth.email || session.user?.email || null,
            display_name: state.auth.username || session.user?.user_metadata?.display_name || "Sporcu",
          },
        },
        remember
      );
    }
  });
}

async function initAuthGate() {
  attachAuthStateListener();
  const overlay = document.getElementById("auth-gate-overlay");
  const bootSub = document.getElementById("boot-splash-text");
  const saved = getSavedAuthSession();

  try {
    const { data: liveData } = await sb.auth.getSession();
    const liveSess = liveData?.session;
    if (liveSess?.access_token && liveSess?.refresh_token && (saved || localStorage.length > 0)) {
      if (saved || liveSess.user) {
        if (bootSub) bootSub.textContent = "Oturum doğrulanıyor";
        const remember = saved ? Boolean(saved.remembered) : true;
        let profileOk = false;
        try { profileOk = localStorage.getItem(PROFILE_OK_PREFIX + liveSess.user?.id) === "1"; } catch (_) {}
        if (isGoogleUser(liveSess.user) && !profileOk) {
          try {
            await finishGoogleSession(liveSess, remember);
          } catch (gErr) {
            if (overlay) overlay.classList.remove("hidden");
            switchAuthMode("login");
            setAuthError(gErr.message);
          }
          hideBootSplash();
          return;
        }
        await completeAuthSuccess({ session: liveSess, user: liveSess.user, _alreadyLive: true }, remember);
        hideBootSplash();
        return;
      }
    }
  } catch (_) {}

  if (saved?.access_token && saved?.refresh_token) {
    if (bootSub) bootSub.textContent = "Oturum doğrulanıyor";
    try {
      await completeAuthSuccess(saved, Boolean(saved.remembered));
      hideBootSplash();
      return;
    } catch (_) {
      clearAuthSession();
    }
  }

  if (overlay) overlay.classList.remove("hidden");
  let inviteCode = "";
  try {
    inviteCode = (new URLSearchParams(window.location.search).get("invite") || "").trim().toUpperCase();
  } catch (_) {}
  if (inviteCode && INVITE_REGISTRATION_ENABLED) {
    switchAuthMode("register");
    const invEl = document.getElementById("reg-invite-code");
    if (invEl) invEl.value = inviteCode;
    validateInviteCodeInput();
  } else {
    switchAuthMode("login");
  }
  document.getElementById("auth-google-wrap")?.classList.toggle("hidden", !GOOGLE_LOGIN_ENABLED);
  // v246 — Google yönlendirmesi hatayla döndüyse (ör. iptal) mesajı göster.
  try {
    const hp = new URLSearchParams(window.location.hash.replace(/^#/, "") || window.location.search);
    const oErr = hp.get("error_description");
    if (oErr) {
      setAuthError(`Google girişi tamamlanamadı: ${oErr}`);
      window.history.replaceState({}, "", window.location.pathname);
    }
  } catch (_) {}
  hideBootSplash();
}

window.submitAppLogin = async function (ev) {
  ev.preventDefault();
  const identifier = document.getElementById("login-username").value.trim();
  const password = document.getElementById("login-password").value;
  const remember = Boolean(document.getElementById("login-remember")?.checked);
  const btn = document.getElementById("auth-login-btn");
  setAuthError("");
  if (btn) { btn.disabled = true; btn.classList.add("is-loading"); }

  try {
    const res = await fetch(ENGINE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ action: "loginUser", identifier, password }),
    });
    const json = await res.json();
    if (!res.ok || !json.authenticated || !json.session) {
      throw new Error(json.error || "E-posta/kullanıcı adı veya şifre hatalı.");
    }
    document.getElementById("login-password").value = "";
    await completeAuthSuccess(json, remember);
    showToast(`Hoş geldin, ${json.user?.display_name || identifier}!`);
  } catch (err) {
    setAuthError(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove("is-loading"); }
  }
};

window.submitUserRegister = async function (ev) {
  ev.preventDefault();
  if (!PUBLIC_REGISTRATION_ENABLED && !INVITE_REGISTRATION_ENABLED) {
    setAuthError("Yeni hesap kayıtları geçici olarak kapalıdır.");
    return;
  }
  const invite_code = (document.getElementById("reg-invite-code")?.value || "").trim().toUpperCase();
  const display_name = (document.getElementById("reg-name")?.value || "").trim();
  const email = (document.getElementById("reg-email")?.value || "").trim();
  const password = document.getElementById("reg-password")?.value || "";
  if (!invite_code) {
    setAuthError("Önce yöneticiden aldığın davet kodunu gir.");
    document.getElementById("reg-invite-code")?.focus();
    return;
  }
  if (VitalArcFresh.active() && document.getElementById("auth-register-form").dataset.verified !== invite_code) {
    await validateInviteCodeInput();
    return;
  }
  if (!display_name) {
    setAuthError("Adını gir; uygulamada sana böyle hitap edeceğiz.");
    document.getElementById("reg-name")?.focus();
    return;
  }
  if (!_oauthSignupMode && (!email || !email.includes("@"))) {
    setAuthError("Geçerli bir e-posta adresi gir.");
    document.getElementById("reg-email")?.focus();
    return;
  }
  if (!_oauthSignupMode && password.length < 8) {
    setAuthError("Şifren en az 8 karakter olmalıdır.");
    document.getElementById("reg-password")?.focus();
    return;
  }
  const device_brand = document.getElementById("reg-device-brand")?.value || "";
  if (!["garmin", "samsung", "fitbit"].includes(device_brand)) {
    setAuthError("Saatinin markasını seç (Garmin, Samsung veya Fitbit / Pixel).");
    document.querySelector("[data-reg-brand]")?.focus();
    return;
  }
  const remember = Boolean(document.getElementById("reg-remember")?.checked);
  const btn = document.getElementById("auth-reg-btn");
  setAuthError("");
  if (btn) { btn.disabled = true; btn.classList.add("is-loading"); }

  if (_oauthSignupMode) {
    try {
      const res = await apiCall({ action: "completeOAuthSignup", invite_code, display_name, focus_mode: "health", device_brand });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || "Kayıt tamamlanamadı.");
      const { data } = await sb.auth.getSession();
      if (!data?.session) throw new Error("Oturum bulunamadı; Google ile yeniden gir.");
      try {
        localStorage.setItem(PROFILE_OK_PREFIX + data.session.user.id, "1");
        sessionStorage.removeItem("va_reg_invite");
      } catch (_) {}
      setOAuthSignupUi(false);
      await completeAuthSuccess({ session: data.session, user: data.session.user, _alreadyLive: true }, remember);
      if (json.trial_started) {
        setTimeout(() => showToast("🎁 7 günlük Pro deneme hesabında aktif — tüm Pro özellikleri ücretsiz dene."), 4200);
      }
      showToast("Hoş geldin! Kaydın tamamlandı.");
    } catch (err) {
      setAuthError(err.message);
    } finally {
      if (btn) { btn.disabled = false; btn.classList.remove("is-loading"); }
    }
    return;
  }

  try {
    const res = await fetch(ENGINE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({
        action: "registerUser",
        invite_code,
        display_name,
        email,
        password,
        // S1 — profil alanları kayıtta sorulmaz; sunucu boş (null) bırakır, "Profilini tamamla" kartı sonradan ister.
        focus_mode: "health",
        device_brand,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.ok || !json.session) {
      throw new Error(json.error || "Hesap oluşturulamadı.");
    }
    if (document.getElementById("reg-password")) document.getElementById("reg-password").value = "";
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has("invite")) {
        url.searchParams.delete("invite");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      }
    } catch (_) {}
    await completeAuthSuccess(json, remember);
    if (json.trial_started) {
      // v166 — Yeni üyeye 7 günlük Pro deneme: karşılama tostundan sonra ayrı bilgi.
      setTimeout(() => showToast("🎁 7 günlük Pro deneme hesabında aktif — tüm Pro özellikleri ücretsiz dene."), 4200);
    }
    showToast(
      device_brand === "garmin"
        ? "Hoş geldin! Garmin anahtarını ana ekrandaki bantla ekleyince verilerin eşitlenir."
        : "Hoş geldin! Android uygulamasında Health Connect'i bağlayınca verilerin gelir."
    );
  } catch (err) {
    setAuthError(err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.classList.remove("is-loading"); }
  }
};

// v270 — Görünen ad ve şifre ayrı formlar: ad kaydı şifre alanlarını göndermez; şifre kaydı adı göndermez
// (motor kayıtlı adı korur). Google'la açılmış şifresiz hesapta şifre bölümü gizlenir (renderGoogleLinkRow).
window.saveDisplayName = async function (ev) {
  ev.preventDefault();
  const display_name = document.getElementById("inp-auth-username").value.trim();
  if (display_name.length < 2) {
    showToast("Ad en az 2 karakter olmalı.");
    return;
  }
  try {
    const auth = state.auth;
    const res = await apiCall({ action: "updateAppCredentials", display_name });
    const json = await res.json();
    if (state.auth !== auth) return;
    if (!res.ok || json.ok !== true || json.display_name !== display_name) throw new Error(json.error || "Ad kaydedilemedi.");
    await loadAllData();
    if (state.auth !== auth) return;
    if (state.settings?.display_name !== display_name) throw new Error("Kaydedilen ad doğrulanamadı.");
    state.auth.username = display_name;
    saveAuthSession(
      {
        access_token: state.auth.accessToken,
        refresh_token: state.auth.refreshToken,
        user: { id: state.auth.userId, email: state.auth.email, display_name: state.auth.username },
      },
      Boolean(localStorage.getItem(AUTH_STORAGE_KEY))
    );
    updateAuthUiLabels();
    window.VitalArcFresh.finishNameEdit();
    showToast("Ad kaydedildi.");
  } catch (err) {
    showToast(`Güncelleme hatası: ${err.message}`);
  }
};

window.saveAppCredentials = async function (ev) {
  ev.preventDefault();
  const current_password = document.getElementById("inp-auth-current-pass").value;
  const new_password = document.getElementById("inp-auth-new-pass").value;
  const confirmPass = document.getElementById("inp-auth-confirm-pass").value;

  if (!current_password || !new_password) {
    showToast("Mevcut ve yeni şifreyi gir.");
    return;
  }
  if (new_password !== confirmPass) {
    showToast("Yeni şifreler eşleşmiyor!");
    return;
  }

  try {
    showToast("Hesap bilgileri güncelleniyor...");
    const auth = state.auth;
    const res = await apiCall({
      action: "updateAppCredentials",
      current_password,
      new_password,
    });
    const json = await res.json();
    if (state.auth !== auth) return;
    if (!res.ok || json.ok === false) {
      throw new Error(json.error || "Bilgiler güncellenemedi.");
    }

    const wasRemembered = Boolean(localStorage.getItem(AUTH_STORAGE_KEY));
    if (json.session?.access_token && json.session?.refresh_token) {
      await sb.auth.setSession({
        access_token: json.session.access_token,
        refresh_token: json.session.refresh_token,
      });
      state.auth.accessToken = json.session.access_token;
      state.auth.refreshToken = json.session.refresh_token;
    }
    if (json.display_name) state.auth.username = json.display_name;
    saveAuthSession(
      {
        access_token: state.auth.accessToken,
        refresh_token: state.auth.refreshToken,
        user: {
          id: state.auth.userId,
          email: state.auth.email,
          display_name: state.auth.username,
        },
      },
      wasRemembered
    );
    updateAuthUiLabels();
    document.getElementById("inp-auth-current-pass").value = "";
    document.getElementById("inp-auth-new-pass").value = "";
    document.getElementById("inp-auth-confirm-pass").value = "";
    await loadAllData();
    document.getElementById("st-password-acc")?.removeAttribute("open");
    showToast("Şifren değiştirildi");
  } catch (err) {
    showToast(`Güncelleme hatası: ${err.message}`);
  }
};

window.logoutApp = async function () {
  try {
    await window.GarminAiInsights?.revokeTokens?.().catch(() => {});
  } catch (_) {}
  try {
    window.VitalArcHC?.clearOnLogout?.();
  } catch (_) {}
  try {
    // v291 — Yalnız bu cihazın oturumu kapanır; varsayılan (global) çıkış telefondaki oturumu da sunucuda siliyordu
    // (anahtarı süresi dolmadığı için uygulama girişli görünüp her istekte 401 alıyordu).
    await sb.auth.signOut({ scope: "local" }).catch(() => {});
  } catch (_) {}
  clearAuthSession();
  try {
    [localStorage, sessionStorage].forEach((store) => {
      if (!store) return;
      [ALERT_ACK_STORAGE_KEY, "garmincoach_weather_theme_cache_v2", "garmincoach.aiInsightExpanded"].forEach((k) => {
        try { store.removeItem(k); } catch (_) {}
      });
      const toRemove = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && (k.startsWith("gc_hydration_") || k.startsWith("garmin_auto_sync_") || k.startsWith("sb-"))) {
          toRemove.push(k);
        }
      }
      toRemove.forEach((k) => { try { store.removeItem(k); } catch (_) {} });
    });
  } catch (_) {}
  if ("caches" in window) {
    caches.delete("garmincoach-share-temp-v1").catch(() => {});
  }

  Object.keys(state.charts || {}).forEach((k) => {
    const ch = state.charts[k];
    if (ch && typeof ch.destroy === "function") {
      try { ch.destroy(); } catch (_) {}
    }
    state.charts[k] = null;
  });
  if (state.routeLayer && state.map) {
    try { state.map.removeLayer(state.routeLayer); } catch (_) {}
  }
  if (state.map) {
    try { state.map.remove(); } catch (_) {}
  }
  state.routeLayer = null;
  state.tileLayer = null;
  state.map = null;

  VitalArcFresh.reset();
  window.VitalArcCardio?.clearSession();
  window.VitalArcPlan?.resetSession();
  window.VitalArcOnboarding?.close();
  document.getElementById("password-settings-form").reset();
  state.auth = {
    authenticated: false,
    userId: null,
    email: null,
    username: "Sporcu",
    accessToken: null,
    refreshToken: null,
  };
  state.settings = null;
  window.VitalArcAccountDelete?.checkPending?.();
  state.biometrics = [];
  state.manualBiometrics = [];
  bioDraft = null;
  state.activities = [];
  state.weekly = null;
  state.monthly = null;
  state.notifications = [];
  state.hydrationTodayMl = 0;
  state.hydrationDay = null;
  state.hydrationRecentDays = 0;
  state.hydrationLastAdd = null;
  state.integration = null;
  state.syncLogs = [];
  state.latestTransfer = null;
  state._meWatches = [];
  archiveSource.value = "all";
  document.getElementById("fm-day").onchange = null;
  for (const id of ["fm-day","fm-day-values","fm-sources","fa-logins","fh-adaptive"]) document.getElementById(id).replaceChildren();
  state.waterDays = {};
  state.sessionWater = [];
  state.hydrationLastAdd = null;
  waterPanel.open = false;
  state.selectedActivityId = null;
  state.workoutViewMode = "list";
  state._autoGpsChecked = false;
  state._pushInitialized = false;
  state._loadAllPromise = null;
  state._dirtyTabs = new Set(["dashboard", "workouts", "weekly", "archive", "settings"]);

  document.getElementById("notif-drawer")?.classList.add("hidden");
  document.getElementById("alerts-drawer")?.classList.add("hidden");
  document.getElementById("garmin-setup-banner")?.classList.add("hidden");
  ["nav-btn-admin", "profile-menu-admin", "me-row-admin", "st-sys-admin-tasks", "cycle-dashboard-card", "health-sub-btn-cycle", "body-sub-btn-cycle", "ribbon-gender-badge", "side-gender-badge"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  const coachReply = document.getElementById("coach-chat-reply");
  if (coachReply) coachReply.innerHTML = "";
  const coachQ = document.getElementById("coach-question-input");
  if (coachQ) coachQ.value = "";
  ["inp-garmin-key"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  window.VitalArcAiSettings?.resetInputs?.();
  window.VitalArcReminders?.cancelAll?.();
  ["archive-table", "wk-list"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = "";
  });

  clearRedAlertUi();
  window.__GC_FIRST_NAME = "";
  window.__vaGoogleAvatar = "";
  applyAvatarPhotos();
  const brandEl = document.getElementById("brand-watch-label");
  if (brandEl) brandEl.textContent = "Saat Bağlanıyor";
  const mWatchEl = document.getElementById("mobile-watch-pill");
  if (mWatchEl) mWatchEl.textContent = "Saat";
  const sideNameEl = document.getElementById("side-athlete-name");
  if (sideNameEl) sideNameEl.textContent = "Sporcu Profili";
  const titleEl = document.getElementById("page-title");
  if (titleEl) titleEl.textContent = TAB_TITLES.dashboard;
  const subEl = document.getElementById("side-athlete-sub");
  if (subEl) subEl.textContent = "Profil yükleniyor...";
  const locEl = document.getElementById("pill-location");
  if (locEl) locEl.textContent = "Konum...";
  const chipEl = document.getElementById("side-readiness-chip");
  if (chipEl) chipEl.textContent = "--/100";

  window.GarminThemeEngine?.refreshFromSettings(null);
  window.GarminAiInsights?.reset();
  window.GarminBodyScale?.reset();
  window.GarminMeds?.reset();
  window.GarminLabs?.reset();
  renderAll();
  updateAuthUiLabels();

  const pwEl = document.getElementById("login-password");
  if (pwEl) pwEl.value = "";
  setAuthError("");
  initAuthGate();
};

function initPullToRefresh() {
  const ind = document.getElementById("ptr-indicator");
  if (!ind) return;

  let startX = 0;
  let startY = 0;
  let pulling = false;
  let ready = false;
  let reloading = false;

  const getScrollTop = () => window.scrollY || document.documentElement.scrollTop || document.body.scrollTop || 0;

  const resetIndicator = () => {
    pulling = false;
    ready = false;
    ind.classList.remove("ptr-ready");
    if (!reloading) {
      ind.style.opacity = "0";
      ind.style.transform = "translate(-50%, -60px)";
      ind.textContent = "↓ Yenilemek için çek";
    }
  };

  document.addEventListener(
    "touchstart",
    (e) => {
      if (reloading || e.touches.length !== 1 || getScrollTop() > 2) {
        pulling = false;
        return;
      }
      if (e.target.closest("#activity-map, .leaflet-container, .modal-backdrop.open, .bottom-sheet-backdrop.open, .bottom-sheet, #scale-review-modal, #notif-drawer, #alerts-drawer, #profile-menu-panel, #profile-menu-backdrop, #auth-gate-overlay, #app-boot-splash, .ar-chips, .lab-carousel-track, .lab-carousel-nav, .hourly-strip, .table-wrap, input, textarea, select")) {
        pulling = false;
        return;
      }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      pulling = true;
      ready = false;
    },
    { passive: true }
  );

  document.addEventListener(
    "touchmove",
    (e) => {
      if (!pulling || reloading || e.touches.length !== 1) return;
      if (getScrollTop() > 2) {
        resetIndicator();
        return;
      }
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (dy <= 14 || dy <= Math.abs(dx) * 1.4) {
        if (dy < -10) resetIndicator();
        return;
      }

      const clamped = Math.min(80, Math.round(dy * 0.55));
      const opacity = Math.min(1, Number((dy / 65).toFixed(2)));
      ready = dy >= 72;
      ind.style.opacity = String(opacity);
      ind.style.transform = `translate(-50%, ${clamped - 24}px)`;
      ind.classList.toggle("ptr-ready", ready);
      ind.textContent = ready ? "↻ Bırak, yenilensin" : "↓ Yenilemek için çek";
    },
    { passive: true }
  );

  const onEnd = async () => {
    if (!pulling || reloading) return;
    const shouldRefresh = ready;
    if (!shouldRefresh) {
      resetIndicator();
      return;
    }

    reloading = true;
    pulling = false;
    ready = false;
    ind.classList.remove("ptr-ready");
    ind.classList.add("ptr-refreshing");
    ind.style.opacity = "1";
    ind.style.transform = "translate(-50%, 16px)";
    ind.textContent = "↻ Yenileniyor...";
    window.__GC_SW_REG?.update?.().catch(() => {});

    if (!state.auth?.authenticated) {
      setTimeout(() => window.location.reload(), 180);
      return;
    }

    const haversineKm = (lat1, lon1, lat2, lon2) => {
      const toRad = (v) => (v * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

    const refreshLiveLocationOnPullIfNeeded = async () => {
      const manualCity = String(state.settings?.manual_city_override || "").trim();
      if (manualCity || state.settings?.location_source === "GARMIN_GPS" || !("geolocation" in navigator)) return null;
      const pos = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (p) => resolve(p),
          () => resolve(null),
          { enableHighAccuracy: false, timeout: 4500, maximumAge: 30000 }
        );
      });
      if (!pos?.coords) return null;
      const newLat = Number(pos.coords.latitude);
      const newLon = Number(pos.coords.longitude);
      if (!Number.isFinite(newLat) || !Number.isFinite(newLon)) return null;
      const hasCur = state.settings?.active_lat != null && state.settings?.active_lon != null;
      const curLat = hasCur ? Number(state.settings.active_lat) : NaN;
      const curLon = hasCur ? Number(state.settings.active_lon) : NaN;
      const movedKm = Number.isFinite(curLat) && Number.isFinite(curLon) ? haversineKm(curLat, curLon, newLat, newLon) : Infinity;
      if (movedKm < 1.0) return null;
      const live_city = await reverseGeocodeClientTr(newLat, newLon);
      const res = await apiCall({
        action: "havaVeKonumGuncelle",
        live_lat: newLat,
        live_lon: newLon,
        live_city,
        live_accuracy: Math.round(pos.coords.accuracy || 0),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.ok !== false) {
        return { updated: true, city: json?.loc?.active_city || live_city || "Yeni Konum" };
      }
      return null;
    };

    try {
      const [, locRes] = await Promise.all([
        loadAllData(),
        refreshLiveLocationOnPullIfNeeded().catch(() => null),
      ]);
      if (locRes?.updated) {
        await loadAllData();
        showToast(`📍 Konum ve veriler güncellendi: ${locRes.city}`);
      } else {
        showToast("✓ Veriler güncellendi");
      }
    } catch (_) {
      showToast("Yenileme tamamlanamadı.");
    } finally {
      reloading = false;
      ind.classList.remove("ptr-refreshing");
      resetIndicator();
    }
  };

  document.addEventListener("touchend", onEnd, { passive: true });
  document.addEventListener("touchcancel", resetIndicator, { passive: true });
}

let _lastSwUpdateCheckAt = 0;
function triggerThrottledSwUpdate() {
  const now = Date.now();
  if (now - _lastSwUpdateCheckAt < 30 * 60 * 1000) return;
  _lastSwUpdateCheckAt = now;
  window.__GC_SW_REG?.update?.().catch(() => {});
}

let _lastBackExitAt = 0;
function initCapacitorBackButton() {
  const capApp = window.Capacitor?.Plugins?.App;
  if (!capApp || typeof capApp.addListener !== "function") return;

  try {
    capApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) {
        triggerThrottledSwUpdate();
        // v199 — Uygulama öne gelince yeni tansiyon ölçümü anında aranır (yeni ölçüm yoksa ağ isteği yapılmaz).
        if (state.auth.authenticated) window.VitalArcHC?.bpQuickCheck?.();
      }
    });
  } catch (_) {}

  try {
    capApp.addListener("backButton", () => {
      const trace = document.querySelector("#ecg-trace-viewer.open");
      if (trace) return trace.classList.remove("open");
      if (document.querySelector("#ecg-sheet.open")) return window.VitalArcCardio.closeSheet();
      const standalone = document.querySelector("#cardio-detail[open], #measure-detail[open]");
      if (standalone) return standalone.close();
      const detail = document.querySelector("#fs-dialog[open], #fr-list[open], #fh-detail[open], #fm-metric[open], #fresh-graphs[open]");
      const summary = detail?.querySelector(".fm-pulse [data-summary]");
      if (summary) return summary.click();
      if (detail) return detail.close();
      const openModalIds = [
        "workout-modal",
        "biometric-modal",
        "scale-review-modal",
        "quick-add-sheet",
        "body-metric-modal",
        "body-ai-modal",
        "lab-detail-sheet",
        "lab-modal",
        "lab-parse-overlay",
        "med-modal",
        "med-scan-modal",
        "med-scan-source-sheet",
        "va-picker-sheet",
      ];
      const hasOpenModal = openModalIds.some((id) => document.getElementById(id)?.classList.contains("open"));
      if (hasOpenModal) {
        window.closeModals?.();
        window.closeLabDetailSheet?.();
        window.GarminMeds?.closeModal?.();
        window.GarminMeds?.closeScanModal?.();
        window.GarminBodyScale?.closeBodyMetricModal?.();
        window.GarminBodyScale?.closeScaleModal?.();
        window.closeLabModal?.();
        window.closeLabParseOverlay?.();
        openModalIds.forEach((id) => document.getElementById(id)?.classList.remove("open"));
        return;
      }

      const profilePanel = document.getElementById("profile-menu-panel");
      if (profilePanel && !profilePanel.classList.contains("hidden")) {
        window.closeProfileMenu?.();
        return;
      }

      const notifDrawer = document.getElementById("notif-drawer");
      if (notifDrawer && !notifDrawer.classList.contains("hidden")) {
        notifDrawer.classList.add("hidden");
        return;
      }

      const alertsDrawer = document.getElementById("alerts-drawer");
      if (alertsDrawer && !alertsDrawer.classList.contains("hidden")) {
        alertsDrawer.classList.add("hidden");
        return;
      }

      if (VitalArcFresh.active()) {
        if (state._activeTab === "me" && VitalArcMeHub.back()) return;
        if (state._activeTab === "challenge" && window.VitalArcChallenge.back()) return;
        if (document.getElementById("hle-overlay")?.classList.contains("open")) return window.VitalArcHomeLayout.closeEdit();
        if (state._activeTab === "dashboard" && !document.getElementById("fresh-week-detail").hidden) return document.getElementById("fresh-week").click();
        if (state._activeTab === "settings") {
          if (!document.getElementById("fresh-preview").hidden) return document.getElementById("fresh-dismiss").click();
          if (!document.getElementById("fresh-search-back").hidden) return document.getElementById("fresh-search-back").click();
        }
      }
      if (window.VitalArcReturnPill?.goBack?.()) return;
      // v224 — Tansiyon ekranından geri tuşu Sağlık özetine döner.
      if (document.getElementById("tab-bp")?.classList.contains("active")) {
        window.openHealthSection?.("overview");
        return;
      }

      const workoutsActive = document.getElementById("tab-workouts")?.classList.contains("active");
      if (workoutsActive && state.workoutViewMode === "detail") {
        window.closeWorkoutDetail?.();
        return;
      }

      const authOverlay = document.getElementById("auth-gate-overlay");
      const onAuthGate = authOverlay && !authOverlay.classList.contains("hidden");
      const dashActive = document.getElementById("tab-dashboard")?.classList.contains("active");

      if (!onAuthGate && !dashActive) {
        document.querySelector('.nav-btn[data-tab="dashboard"]')?.click();
        return;
      }

      // v302 — Ana ekranda tek geri hareketi çıkarmaz (yanlışlıkla kaydırınca kapanıyordu): ilk harekette uyarı, 2,5 sn içinde ikincisinde çıkış.
      if (Date.now() - _lastBackExitAt < 2500) {
        capApp.exitApp?.();
        return;
      }
      _lastBackExitAt = Date.now();
      window.showToast?.("Çıkmak için tekrar geri git");
    });
  } catch (_) {}
}

const LAB_SLIDE_CHART_KEYS = {
  0: "labSleep",
  1: "hrvNight",
  3: "bbIntraday",
  4: "labStress",
  8: "labRespSpo2",
  10: "trend",
};

function getVisibleLabSlides() {
  const track = document.getElementById("lab-carousel-track");
  if (!track) return [];
  return Array.from(track.querySelectorAll(".lab-carousel-slide")).filter((el) => !el.classList.contains("hidden"));
}

function resizeActiveLabSlideChart(slideId) {
  const sid = Number(slideId);
  const key = LAB_SLIDE_CHART_KEYS[sid];
  if (!key) return;
  try {
    state.charts?.[key]?.resize?.();
  } catch (_) {}
}

function syncLabCarouselHeight() {
  const section = document.getElementById("lab-carousel-section");
  if (!section || !section.classList.contains("is-open")) return;
  const track = document.getElementById("lab-carousel-track");
  if (!track || track.offsetParent === null) return;
  const visible = getVisibleLabSlides();
  if (!visible.length) return;
  const activeSlide =
    visible.find((el) => Number(el.getAttribute("data-slide")) === Number(state._labSlideIndex)) || visible[0];
  const card = activeSlide?.querySelector(".card") || activeSlide;
  if (!card) return;
  const h = Math.round(card.offsetHeight);
  if (h > 40) {
    track.style.height = `${h + 2}px`;
  }
}

function updateLabCarouselUi(slideId) {
  const visible = getVisibleLabSlides();
  const total = visible.length;
  if (!total) return;

  let pos = visible.findIndex((el) => Number(el.getAttribute("data-slide")) === Number(slideId));
  if (pos < 0) pos = 0;
  const activeSlideId = Number(visible[pos].getAttribute("data-slide"));
  state._labSlideIndex = activeSlideId;
  visible.forEach((el) => el.classList.toggle("is-active-slide", Number(el.getAttribute("data-slide")) === activeSlideId));

  const counter = document.getElementById("lab-carousel-counter");
  if (counter) counter.textContent = `${pos + 1} / ${total}`;
  const countBadge = document.getElementById("lab-carousel-count-badge");
  if (countBadge) countBadge.textContent = `${total} Kart`;

  const nav = document.getElementById("lab-carousel-nav");
  if (nav) {
    nav.querySelectorAll(".lab-carousel-tab").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.getAttribute("data-slide")) === activeSlideId);
    });
    const activeTab = nav.querySelector(`.lab-carousel-tab[data-slide="${activeSlideId}"]`);
    if (activeTab) {
      const targetLeft = Math.max(0, activeTab.offsetLeft - (nav.clientWidth - activeTab.offsetWidth) / 2);
      nav.scrollTo({ left: targetLeft, behavior: "smooth" });
    }
  }

  document.querySelectorAll("#lab-carousel-dots .lab-carousel-dot").forEach((dot) => {
    dot.classList.toggle("active", Number(dot.getAttribute("data-slide")) === activeSlideId);
  });

  syncLabCarouselHeight();
}

window.goToLabSlide = function (slideId) {
  const track = document.getElementById("lab-carousel-track");
  if (!track) return;
  const visible = getVisibleLabSlides();
  if (!visible.length) return;
  const target =
    visible.find((el) => Number(el.getAttribute("data-slide")) === Number(slideId)) || visible[0];
  const left = Math.max(0, target.offsetLeft - visible[0].offsetLeft);
  const targetId = Number(target.getAttribute("data-slide"));
  track.scrollTo({ left, behavior: "smooth" });
  updateLabCarouselUi(targetId);
  resizeActiveLabSlideChart(targetId);
};

window.moveLabCarousel = function (delta) {
  const visible = getVisibleLabSlides();
  if (!visible.length) return;
  const curPos = visible.findIndex((el) => Number(el.getAttribute("data-slide")) === Number(state._labSlideIndex));
  const basePos = curPos < 0 ? 0 : curPos;
  const nextPos = (basePos + Number(delta || 0) + visible.length) % visible.length;
  window.goToLabSlide(Number(visible[nextPos].getAttribute("data-slide")));
};

function initLabCarousel() {
  const track = document.getElementById("lab-carousel-track");
  if (!track || track.dataset.bound === "1") return;
  track.dataset.bound = "1";

  let rafId = 0;
  track.addEventListener(
    "scroll",
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const visible = getVisibleLabSlides();
        if (!visible.length) return;
        const baseOffset = visible[0].offsetLeft;
        const curScroll = track.scrollLeft;
        let bestId = Number(visible[0].getAttribute("data-slide"));
        let bestDist = Infinity;
        for (let i = 0; i < visible.length; i++) {
          const dist = Math.abs(visible[i].offsetLeft - baseOffset - curScroll);
          if (dist < bestDist) {
            bestDist = dist;
            bestId = Number(visible[i].getAttribute("data-slide"));
          }
        }
        if (bestId !== state._labSlideIndex) {
          updateLabCarouselUi(bestId);
        }
      });
    },
    { passive: true }
  );

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => syncLabCarouselHeight());
    track.querySelectorAll(".lab-carousel-slide > .card").forEach((card) => ro.observe(card));
  }
  let _resizeDebTimer = null;
  window.addEventListener("resize", () => {
    clearTimeout(_resizeDebTimer);
    _resizeDebTimer = setTimeout(syncLabCarouselHeight, 150);
  });

  updateLabCarouselUi(0);
}

function applyChartDesignDefaults() {
  if (typeof window === "undefined" || !window.Chart || !window.Chart.defaults) return;
  const ChartRef = window.Chart;
  const isLight = document.documentElement?.dataset?.theme === "weather_sunny";
  const isFresh = document.documentElement?.dataset?.family === "fresh";
  if (ChartRef.defaults.font) {
    ChartRef.defaults.font.family = "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, sans-serif";
    ChartRef.defaults.font.size = 11;
    ChartRef.defaults.font.weight = 400;
  }
  ChartRef.defaults.color = isFresh ? (isLight ? "#506a70" : "#a5bfc8") : (isLight ? "#52544d" : "#6e6c64");
  ChartRef.defaults.borderColor = isFresh
    ? (isLight ? "rgba(20, 53, 58, 0.10)" : "rgba(165, 191, 200, 0.12)")
    : (isLight ? "rgba(22, 23, 20, 0.08)" : "rgba(236, 234, 226, 0.06)");
  if (ChartRef.defaults.elements?.line) {
    ChartRef.defaults.elements.line.borderWidth = 1.75;
    ChartRef.defaults.elements.line.tension = 0.3;
  }
  if (ChartRef.defaults.elements?.point) {
    ChartRef.defaults.elements.point.radius = 0;
    ChartRef.defaults.elements.point.hoverRadius = 4;
    ChartRef.defaults.elements.point.hoverBorderWidth = 1.5;
  }
  if (ChartRef.defaults.plugins?.tooltip) {
    Object.assign(ChartRef.defaults.plugins.tooltip, {
      backgroundColor: isFresh ? (isLight ? "#ffffff" : "#12232e") : (isLight ? "#ffffff" : "#181916"),
      titleColor: isFresh ? (isLight ? "#14353a" : "#eaf5f8") : (isLight ? "#161714" : "#eceae2"),
      bodyColor: isFresh ? (isLight ? "#506a70" : "#a5bfc8") : (isLight ? "#52544d" : "#9e9c93"),
      borderColor: isFresh ? (isLight ? "#dcebe8" : "#29434d") : (isLight ? "rgba(22, 23, 20, 0.14)" : "rgba(236, 234, 226, 0.14)"),
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      displayColors: true,
      boxWidth: 8,
      boxHeight: 8,
      boxPadding: 4,
    });
  }
  if (ChartRef.defaults.plugins?.legend?.labels) {
    Object.assign(ChartRef.defaults.plugins.legend.labels, {
      usePointStyle: true,
      pointStyle: "circle",
      boxWidth: 7,
      boxHeight: 7,
      padding: 12,
      color: isFresh ? (isLight ? "#506a70" : "#a5bfc8") : (isLight ? "#52544d" : "#9e9c93"),
    });
  }
}
window.applyChartDesignDefaults = applyChartDesignDefaults;

// v124 — Grafiklerde "basılı tut & kaydır" (scrub) okuma.
// Hızlı kaydırma karusel/sayfa kaydırması olarak kalır; parmak ~260 ms sabit tutulursa scrub modu açılır:
// kaydırma kilitlenir, dikey kılavuz çizgi + tooltip parmağı izler, her yeni veri noktasında hafif titreşim.
// Dinleyiciler yalnızca grafik canvas'larına bağlanır (sayfa genelinde bloklayan touchmove yok).
const VA_SCRUB_HOLD_MS = 260;
const VA_SCRUB_SLOP_PX = 9;
const VA_SCRUB_LINGER_MS = 1500;
const VA_SCRUB_SKIP_TYPES = new Set(["doughnut", "pie", "polarArea", "radar"]);

function vaScrubPoint(chart, touch) {
  const r = chart.canvas.getBoundingClientRect();
  const area = chart.chartArea;
  const x = Math.max(area.left, Math.min(area.right, touch.clientX - r.left));
  const y = Math.max(area.top, Math.min(area.bottom, touch.clientY - r.top));
  return { x, y };
}

function vaScrubShow(chart, touch) {
  if (!chart?.chartArea) return;
  const { x, y } = vaScrubPoint(chart, touch);
  const els = chart.getElementsAtEventForMode({ type: "mousemove", x, y, native: null }, "index", { intersect: false, axis: "x" }, false);
  if (!els.length) return;
  chart.setActiveElements(els);
  chart.tooltip?.setActiveElements(els, { x, y });
  chart.update("none");
  const idx = els[0].index;
  if (chart.$vaScrubIdx !== idx) {
    if (chart.$vaScrubIdx != null) triggerHapticTap(4);
    chart.$vaScrubIdx = idx;
  }
}

function vaScrubClear(chart) {
  if (!chart || chart.$vaScrub) return;
  try {
    chart.setActiveElements([]);
    chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
    vaScrubSetTooltipPosition(chart, false);
    chart.update("none");
  } catch (_) {}
}

// Scrub sırasında tooltip grafiğin üst kenarına sabitlenir; parmak altında kalmaz.
function vaScrubSetTooltipPosition(chart, on) {
  const tt = chart?.options?.plugins?.tooltip;
  if (!tt) return;
  if (on) {
    if (chart.$vaPrevTooltipPos === undefined) chart.$vaPrevTooltipPos = tt.position;
    tt.position = "vaScrubTop";
  } else if (chart.$vaPrevTooltipPos !== undefined) {
    tt.position = chart.$vaPrevTooltipPos;
    chart.$vaPrevTooltipPos = undefined;
  }
}

function bindChartScrub(canvas) {
  if (!canvas || canvas.$vaScrubBound) return;
  canvas.$vaScrubBound = true;
  let hold = null;
  const getChart = () => window.Chart?.getChart?.(canvas);
  const cancelHold = () => {
    if (hold) clearTimeout(hold.timer);
    hold = null;
  };
  const endScrub = () => {
    cancelHold();
    const chart = getChart();
    if (!chart?.$vaScrub) return;
    chart.$vaScrub = false;
    chart.$vaScrubIdx = null;
    canvas.closest(".card")?.classList.remove("is-scrubbing");
    document.documentElement.classList.remove("va-chart-scrubbing");
    clearTimeout(chart.$vaScrubTimer);
    chart.$vaScrubTimer = setTimeout(() => vaScrubClear(chart), VA_SCRUB_LINGER_MS);
    chart.draw();
  };

  canvas.addEventListener(
    "touchstart",
    (e) => {
      cancelHold();
      const chart = getChart();
      if (e.touches.length !== 1 || !chart || VA_SCRUB_SKIP_TYPES.has(chart.config.type)) {
        endScrub();
        return;
      }
      const t = e.touches[0];
      hold = { x0: t.clientX, y0: t.clientY, last: { clientX: t.clientX, clientY: t.clientY } };
      hold.timer = setTimeout(() => {
        const c = getChart();
        if (!hold || !c) return;
        const last = hold.last;
        hold = null;
        c.$vaScrub = true;
        c.$vaScrubIdx = null;
        clearTimeout(c.$vaScrubTimer);
        canvas.closest(".card")?.classList.add("is-scrubbing");
        document.documentElement.classList.add("va-chart-scrubbing");
        triggerHapticTap(10);
        vaScrubSetTooltipPosition(c, true);
        vaScrubShow(c, last);
      }, VA_SCRUB_HOLD_MS);
    },
    { passive: true }
  );

  canvas.addEventListener(
    "touchmove",
    (e) => {
      const chart = getChart();
      if (chart?.$vaScrub) {
        if (e.cancelable) e.preventDefault();
        e.stopPropagation();
        if (e.touches[0]) vaScrubShow(chart, e.touches[0]);
        return;
      }
      if (hold && e.touches[0]) {
        const t = e.touches[0];
        if (Math.hypot(t.clientX - hold.x0, t.clientY - hold.y0) > VA_SCRUB_SLOP_PX) cancelHold();
        else hold.last = { clientX: t.clientX, clientY: t.clientY };
      }
    },
    { passive: false }
  );

  canvas.addEventListener("touchend", endScrub, { passive: true });
  canvas.addEventListener("touchcancel", endScrub, { passive: true });
  canvas.addEventListener("contextmenu", (e) => {
    if (getChart()) e.preventDefault();
  });
}

const vaChartScrubPlugin = {
  id: "vaChartScrub",
  afterInit(chart) {
    if (!VA_SCRUB_SKIP_TYPES.has(chart.config.type)) bindChartScrub(chart.canvas);
  },
  beforeEvent(chart, args) {
    // Scrub sırasında Chart.js'in kendi dokunma/fare işleyişi tooltip'i ezmesin
    if (chart.$vaScrub) return false;
  },
  afterDatasetsDraw(chart) {
    if (!chart.$vaScrub || !chart.chartArea) return;
    const act = chart.getActiveElements();
    if (!act.length) return;
    const x = act[0].element.x;
    const { top, bottom } = chart.chartArea;
    const ctx = chart.ctx;
    ctx.save();
    ctx.strokeStyle = "rgba(212, 148, 58, 0.75)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
    ctx.stroke();
    ctx.restore();
  },
};

function initChartScrub() {
  if (!window.Chart?.register || initChartScrub._done) return;
  initChartScrub._done = true;
  const positioners = window.Chart.Tooltip?.positioners;
  if (positioners && !positioners.vaScrubTop) {
    positioners.vaScrubTop = function (items) {
      if (!items?.length || !this.chart?.chartArea) return false;
      return { x: items[0].element.x, y: this.chart.chartArea.top, yAlign: "top" };
    };
  }
  window.Chart.register(vaChartScrubPlugin);
}

document.addEventListener("DOMContentLoaded", () => {
  window.GarminThemeEngine?.init();
  applyChartDesignDefaults();
  initChartScrub();
  setupTabs();
  initLabCarousel();
  startIstanbulClock();
  initPullToRefresh();
  initCapacitorBackButton();
  initAuthGate();
  window.VitalArcUpdater?.init?.({
    engineUrl: ENGINE_URL,
    publishableKey: SUPABASE_PUBLISHABLE_KEY,
    toast: showToast,
  });
  setTimeout(hideBootSplash, 10000);
  document.addEventListener("click", (e) => {
    const profilePanel = document.getElementById("profile-menu-panel");
    const profileWrap = document.getElementById("profile-menu-wrap");
    if (profilePanel && !profilePanel.classList.contains("hidden") && profileWrap && !profileWrap.contains(e.target)) {
      window.closeProfileMenu?.();
    }
    const notifDrawer = document.getElementById("notif-drawer");
    if (notifDrawer && !notifDrawer.classList.contains("hidden") && !notifDrawer.parentElement?.contains(e.target)) {
      notifDrawer.classList.add("hidden");
    }
    const alertsDrawer = document.getElementById("alerts-drawer");
    if (alertsDrawer && !alertsDrawer.classList.contains("hidden") && !alertsDrawer.parentElement?.contains(e.target) &&
        !(VitalArcFresh.active() && (e.target.closest("#btn-red-alert-ack, #fresh-alert, #rep-summary [data-fs=alerts]") || e.composedPath().includes(alertsDrawer)))) {
      alertsDrawer.classList.add("hidden");
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      window.closeProfileMenu?.();
    }
  });
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;
    let swReloadPending = false;
    // v150 — Yeni sürüm gelince kullanıcı bir modal/sayfa formu kullanıyorsa yeniden yükleme ertelenir.
    const isUserBusy = () => {
      const ae = document.activeElement;
      if (ae && (ae.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && !/^(button|submit|reset|checkbox|radio|range|file)$/i.test(ae.type || "")))) {
        return true;
      }
      const dialogs = document.querySelectorAll('.modal-backdrop, .bottom-sheet-backdrop, [role="dialog"], [aria-modal="true"]');
      for (const el of dialogs) {
        if (el.id === "auth-gate-overlay" || el.closest("#auth-gate-overlay")) continue;
        if (el.getClientRects().length > 0) return true;
      }
      return false;
    };
    // v160 — Görünür yeniden yükleme yok: açılış ekranı açıkken hemen, aksi halde yalnızca uygulama
    // arka plandayken (sekme gizli) uygulanır. Kullanıcı ekrandayken sayfa kendiliğinden yenilenmez.
    const applySwReload = () => {
      if (!swReloadPending || swReloading) return false;
      if (isBootSplashVisible()) {
        if (!_bootHideRequested) return false; // oturum doğrulaması sürüyor; hideBootSplash tekrar çağırır
      } else if (!document.hidden || isUserBusy()) {
        return false;
      }
      swReloading = true;
      window.location.reload();
      return true;
    };
    window.__vaApplySwReload = applySwReload;

    // Soğuk açılış kapısı: güncelleme denetimi en çok 1,5 sn beklenir; yeni sürüm bulunursa açılış
    // ekranı onun devreye girmesini (controllerchange → yenile) en çok 6 sn bekler.
    let releaseBootHold = () => {};
    if (hadController) {
      _swBootHold = new Promise((resolve) => {
        let done = false;
        let timer = null;
        releaseBootHold = () => {
          if (done) return;
          done = true;
          if (timer) clearTimeout(timer);
          _swBootHold = null;
          resolve();
        };
        timer = setTimeout(releaseBootHold, 1500);
        window.__vaHoldBootForUpdate = () => {
          if (done) return;
          if (timer) clearTimeout(timer);
          const sub = document.getElementById("boot-splash-text");
          if (sub) sub.textContent = "Yeni sürüm yükleniyor";
          timer = setTimeout(releaseBootHold, 6000);
        };
      });
    }

    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swReloading) return;
      swReloadPending = true;
      applySwReload();
    });
    document.addEventListener("visibilitychange", applySwReload);
    setInterval(applySwReload, 15000);
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((reg) => {
        window.__GC_SW_REG = reg;
        _lastSwUpdateCheckAt = Date.now();
        return reg.update().then(
          () => {
            if (hadController && (reg.installing || reg.waiting)) window.__vaHoldBootForUpdate?.();
            else releaseBootHold();
          },
          () => releaseBootHold()
        );
      })
      .catch(() => releaseBootHold());
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        triggerThrottledSwUpdate();
        if (
          state.auth.authenticated &&
          shouldAutoRefreshLiveGps(state.settings) &&
          Date.now() - (state._lastAutoGpsAttemptAt || 0) > 15 * 60 * 1000
        ) {
          detectLiveBrowserGps(true);
        }
      }
    });
  }
});
