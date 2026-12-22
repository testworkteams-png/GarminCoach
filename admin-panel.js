(function () {
  const OWNER_UUID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";
  const DASHBOARD_URL = "https://supabase.com/dashboard/project/htooqswstuuzslvrgxsx";
  const INVITE_BASE = "https://vitalarc.alidincerozdemir.com/?invite=";
  // Supabase Free plan kotaları (org planı: free)
  const PLAN = {
    label: "Free",
    db_bytes: 500 * 1024 * 1024,
    storage_bytes: 1024 * 1024 * 1024,
    egress_label: "5 GB",
    mau: 50000,
    edge_invocations_label: "500K",
  };
  const TABS = [
    { id: "overview", label: "Genel Bakış", icon: "grid" },
    { id: "users", label: "Kullanıcılar", icon: "users" },
    { id: "invites", label: "Davetler", icon: "ticket" },
    { id: "database", label: "Veritabanı", icon: "db" },
    { id: "ai", label: "Yapay Zekâ", icon: "spark" },
    { id: "feedback", label: "Geri bildirim", icon: "chat" },
    { id: "system", label: "Sistem", icon: "cog" },
  ];
  const TAB_KEY = "vitalarc-admin-tab";

  const _state = {
    isAdmin: false,
    apiCall: null,
    sb: null,
    overview: null,
    overviewErr: null,
    db: null,
    dbErr: null,
    dbLatency: null,
    dbLoading: false,
    loadedAt: null,
    uid: null,
    overviewAt: 0,
    prefetchScheduled: false,
    editingUser: null,
    tab: "overview",
    userQuery: "",
    userFilter: "all",
    inviteFilter: "active",
    showAllTables: false,
  };
  try {
    const saved = sessionStorage.getItem(TAB_KEY);
    if (saved && TABS.some((t) => t.id === saved)) _state.tab = saved;
  } catch (_) {}

  /* ---------- Yardımcılar ---------- */
  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
  const nf = new Intl.NumberFormat("tr-TR");
  function fmtNum(n) {
    const v = Number(n);
    return Number.isFinite(v) ? nf.format(v) : "--";
  }
  function fmtCompact(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "--";
    if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(1).replace(".", ",")} Mr`;
    if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1).replace(".", ",")} Mn`;
    if (Math.abs(v) >= 1e4) return `${(v / 1e3).toFixed(1).replace(".", ",")} B`;
    return nf.format(v);
  }
  function fmtBytes(b) {
    const v = Number(b);
    if (!Number.isFinite(v)) return "--";
    if (v < 1024) return `${v} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let x = v / 1024;
    let i = 0;
    while (x >= 1024 && i < units.length - 1) {
      x /= 1024;
      i++;
    }
    return `${x >= 100 ? Math.round(x) : x.toFixed(1).replace(".", ",")} ${units[i]}`;
  }
  function fmtPct(p, digits = 1) {
    const v = Number(p);
    return Number.isFinite(v) ? `%${v.toFixed(digits).replace(".", ",")}` : "--";
  }
  function fmtDateShort(iso) {
    if (!iso) return "--";
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        timeZone: "Europe/Istanbul",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch (_) {
      return String(iso).slice(0, 16);
    }
  }
  function fmtTime(d) {
    try {
      return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(d);
    } catch (_) {
      return "";
    }
  }
  function fmtRel(iso) {
    if (!iso) return "hiç";
    const ms = Date.now() - new Date(iso).getTime();
    if (!Number.isFinite(ms)) return "--";
    const fut = ms < 0;
    const a = Math.abs(ms);
    const m = Math.round(a / 60000);
    let txt;
    if (m < 1) txt = "az";
    else if (m < 60) txt = `${m} dk`;
    else if (m < 60 * 24) txt = `${Math.round(m / 60)} sa`;
    else if (m < 60 * 24 * 30) txt = `${Math.round(m / 1440)} gün`;
    else txt = `${Math.round(m / 43200)} ay`;
    if (txt === "az") return fut ? "birazdan" : "az önce";
    return fut ? `${txt} sonra` : `${txt} önce`;
  }
  function fmtDuration(fromIso) {
    if (!fromIso) return "--";
    const ms = Date.now() - new Date(fromIso).getTime();
    const d = Math.floor(ms / 86400000);
    const h = Math.floor((ms % 86400000) / 3600000);
    return d > 0 ? `${d} g ${h} sa` : `${h} sa`;
  }
  function initials(name) {
    const parts = String(name || "?").trim().split(/\s+/).slice(0, 2);
    return parts.map((p) => p.charAt(0).toLocaleUpperCase("tr-TR")).join("") || "?";
  }
  function todayIstanbul() {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 10);
    }
  }
  function daysUntil(iso) {
    if (!iso) return null;
    const ms = new Date(iso).getTime() - Date.now();
    return Number.isFinite(ms) ? Math.ceil(ms / 86400000) : null;
  }
  function levelFor(pct, warn = 70, crit = 90) {
    if (!Number.isFinite(pct)) return "ok";
    return pct >= crit ? "crit" : pct >= warn ? "warn" : "ok";
  }

  const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    ticket: '<path d="M3 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
    db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    chevron: '<polyline points="9 18 15 12 9 6"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    spark: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/><path d="M19 3v4M17 5h4"/>',
  };
  function ic(name, cls = "adm-ic") {
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  }

  const tierLabels = { free: "Temel", plus: "Plus", pro: "Pro" };
  function tierBadge(t) {
    const clean = ["free", "plus", "pro"].includes(String(t)) ? String(t) : "free";
    return `<span class="plan-badge is-${clean}">${esc(tierLabels[clean])}</span>`;
  }
  const focusLabels = { sport: "Spor", health: "Sağlık", daily: "Günlük" };
  const statusLabels = { CONNECTED: "Bağlı", ERROR: "Hata", NOT_CONFIGURED: "Kurulum bekliyor" };
  function statusLevel(s) {
    return s === "CONNECTED" ? "ok" : s === "ERROR" ? "crit" : "warn";
  }
  function usageBar(pct, level) {
    const w = Math.max(Number.isFinite(pct) ? Math.min(100, pct) : 0, pct > 0 ? 1.5 : 0);
    return `<div class="adm-bar"><span class="adm-bar-fill is-${level}" style="width:${w}%"></span></div>`;
  }

  /* ---------- Başlatma & API ---------- */
  function initForUser(settings, auth, apiCallFn, sbClient) {
    _state.apiCall = apiCallFn || null;
    if (sbClient) _state.sb = sbClient;
    const isAdmin = settings?.role === "admin" || auth?.userId === OWNER_UUID;
    _state.isAdmin = Boolean(isAdmin);
    // v155 — Kullanıcı değiştiyse önceki oturumun bellekteki panel verisini bırak.
    const uid = auth?.userId || null;
    if (uid !== _state.uid || !_state.isAdmin) {
      closeUserModal();
      _state.uid = uid;
      _state.overview = null;
      _state.overviewAt = 0;
      _state.db = null;
      _state.loadedAt = null;
      _state.prefetchScheduled = false;
    }
    document.getElementById("nav-btn-admin")?.classList.toggle("hidden", !_state.isAdmin);
    document.getElementById("profile-menu-admin")?.classList.toggle("hidden", !_state.isAdmin);
    document.getElementById("me-row-admin")?.classList.toggle("hidden", !_state.isAdmin);
    document.getElementById("st-sys-admin-tasks")?.classList.toggle("hidden", !_state.isAdmin);
    if (_state.isAdmin && !_state.prefetchScheduled) {
      _state.prefetchScheduled = true;
      setTimeout(() => {
        const run = () => prefetch();
        if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 4000 });
        else run();
      }, 2500);
    }
  }

  // v155 — Yönetici için panel verisi uygulama boştayken arka planda çekilir; yalnızca bellekte tutulur.
  function prefetch() {
    if (!_state.isAdmin || _state.overview) return;
    startOverview();
    startDb();
  }

  // v156 — Yönetim düğmesine dokunulduğu an (pointerdown) istek başlar; tıklama bitene kadar ~100–200 ms kazanılır.
  // Veri yoksa ya da 60 sn'den eskiyse çeker; eşzamanlı istekler startOverview/startDb içinde paylaşılır.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!_state.isAdmin || !e.target?.closest?.('[data-tab="admin"], [data-profile-tab="admin"]')) return;
      if (_state.overview && Date.now() - (_state.overviewAt || 0) < 60000) return;
      startOverview();
      startDb();
    },
    { capture: true, passive: true }
  );

  let _ovPromise = null;
  let _dbPromise = null;

  function startOverview() {
    if (!_ovPromise) {
      _ovPromise = callApi({ action: "adminListOverview" })
        .then(
          (v) => {
            _state.overview = v;
            _state.overviewErr = null;
            _state.overviewAt = Date.now();
            _state.loadedAt = new Date();
          },
          (err) => {
            _state.overviewErr = err?.message || "Bilinmeyen hata";
          }
        )
        .finally(() => {
          _ovPromise = null;
        });
    }
    return _ovPromise;
  }

  function startDb() {
    if (!_dbPromise) {
      _state.dbLoading = true;
      _dbPromise = fetchDbHealth()
        .then(
          (v) => {
            _state.db = v;
            _state.dbErr = null;
          },
          (err) => {
            _state.dbErr = err?.message || "Bilinmeyen hata";
          }
        )
        .finally(() => {
          _state.dbLoading = false;
          _dbPromise = null;
        });
    }
    return _dbPromise;
  }

  async function callApi(payload) {
    if (!_state.apiCall) throw new Error("API istemcisi hazır değil.");
    const res = await _state.apiCall(payload);
    const json = await res.json();
    if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  }

  async function fetchDbHealth() {
    if (!_state.sb) throw new Error("Veritabanı istemcisi hazır değil.");
    const t0 = performance.now();
    const { data, error } = await _state.sb.rpc("admin_db_health");
    _state.dbLatency = Math.round(performance.now() - t0);
    if (error) throw new Error(error.message || "Veritabanı durumu alınamadı.");
    return data;
  }

  // v155 — Önce bellekteki veri anında gösterilir, yenisi arka planda gelir (stale-while-revalidate).
  // Genel bakış ve DB sağlığı birbirini beklemeden ayrı ayrı çizilir.
  // force=false (sekmeye giriş): veri 60 sn'den tazeyse yeniden çekilmez.
  async function loadOverview(force = true) {
    if (!_state.isAdmin) return;
    const root = document.getElementById("admin-panel-root");
    if (!root) return;
    if (_state.overview) {
      if (!document.getElementById("adm-view")) render();
    } else {
      root.innerHTML = renderSkeleton();
    }
    const fresh = _state.overview && Date.now() - (_state.overviewAt || 0) < 60000;
    if (!force && fresh && !_ovPromise && !_dbPromise) return;

    setRefreshing(true);
    const ovP = startOverview().then(() => {
      if (!_state.overview) {
        root.innerHTML = `<div class="adm-shell"><div class="adm-empty is-crit">${ic("alert")}<div><strong>Yönetim verisi alınamadı</strong><p>${esc(_state.overviewErr)}</p></div><button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadOverview()">Tekrar dene</button></div></div>`;
        return;
      }
      render();
    });
    const dbP = startDb().then(() => {
      if (!_state.overview || !document.getElementById("adm-view")) return;
      renderHeader();
      renderTabs();
      if (_state.tab === "overview" || _state.tab === "database") renderView();
    });
    await Promise.allSettled([ovP, dbP]);
    setRefreshing(false);
  }

  async function refreshDb() {
    _state.dbLoading = true;
    renderView();
    await startDb();
    renderHeader();
    renderTabs();
    renderView();
  }

  function setRefreshing(on) {
    document.getElementById("adm-refresh-btn")?.classList.toggle("is-spinning", on);
  }

  /* ---------- Türetilmiş veriler ---------- */
  function getUsers() {
    return Array.isArray(_state.overview?.users) ? _state.overview.users : [];
  }
  function getInvites() {
    return Array.isArray(_state.overview?.invites) ? _state.overview.invites : [];
  }
  function getResets() {
    return Array.isArray(_state.overview?.password_resets) ? _state.overview.password_resets : [];
  }
  // v141 — Garmin/HC son veri: daily_biometrics güncellemesi (athlete_settings.updated_at konum vb. ile de değişir, yanıltıcıdır)
  function lastDataAt(u) {
    return u.data_health?.last_data_at || u.last_tested_at || u.updated_at || null;
  }
  // v142 — "Uygulama açtı": last_app_open_at yoksa/eskiyse uygulamanın bıraktığı diğer izlerden (sürüm bildirimi,
  // uygulamadan gelen canlı konum) en yenisi kullanılır; şifreli giriş yalnızca son çare.
  function lastAppOpenAt(u) {
    const cands = [u.last_app_open_at, u.client_info?.at];
    if (u.location_source === "LIVE_GPS" && u.location_live_source !== "background") cands.push(u.location_updated_at);
    let best = null;
    for (const c of cands) {
      const t = c ? new Date(c).getTime() : NaN;
      if (Number.isFinite(t) && (!best || t > best.t)) best = { iso: c, t };
    }
    return best ? best.iso : u.last_sign_in_at || null;
  }
  function hoursSince(iso) {
    if (!iso) return Infinity;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) ? (Date.now() - t) / 3600000 : Infinity;
  }
  function inviteState(inv) {
    const exhausted = Number(inv.used_count || 0) >= Number(inv.max_uses || 1);
    const expired = inv.expires_at && new Date(inv.expires_at).getTime() < Date.now();
    const active = Boolean(inv.is_active && !exhausted && !expired);
    return { active, exhausted, expired };
  }
  function getSummary() {
    const users = getUsers();
    const invites = getInvites();
    const raw = _state.overview?.summary || {};
    return {
      total: raw.total_users ?? users.length,
      active: raw.active_users ?? users.filter((u) => u.is_active !== false).length,
      connected: raw.connected_devices ?? users.filter((u) => u.connection_status === "CONNECTED").length,
      invites: raw.active_invites ?? invites.filter((i) => inviteState(i).active).length,
      tiers: raw.tier_breakdown || {
        free: users.filter((u) => (u.effective_tier || "free") === "free").length,
        plus: users.filter((u) => u.effective_tier === "plus").length,
        pro: users.filter((u) => u.effective_tier === "pro").length,
      },
      signins7d: users.filter((u) => u.last_sign_in_at && Date.now() - new Date(u.last_sign_in_at).getTime() < 7 * 86400000).length,
    };
  }

  function userIssues() {
    const out = [];
    for (const u of getUsers()) {
      const name = u.display_name || u.email || "Kullanıcı";
      if (u.connection_status === "ERROR") {
        out.push({ level: "crit", uid: u.user_id, title: `${name} · saat bağlantı hatası`, sub: u.last_error || "Garmin bağlantısı hata veriyor." });
      } else if (u.is_active && u.connection_status === "NOT_CONFIGURED") {
        out.push({ level: "warn", uid: u.user_id, title: `${name} · saat bağlı değil`, sub: "Garmin anahtarı tanımlanmamış; veri akışı yok." });
      } else if (u.is_active && u.connection_status === "CONNECTED" && hoursSince(lastDataAt(u)) > 24) {
        out.push({ level: "warn", uid: u.user_id, title: `${name} · 24 saattir veri gelmedi`, sub: `Son veri ${fmtRel(lastDataAt(u))}.` });
      }
      const dh = u.data_health || {};
      if (u.is_active && Number(dh.no_sleep_nights) >= 3) {
        out.push({ level: "warn", uid: u.user_id, title: `${name} · 3 gecedir uyku verisi yok`, sub: "Saat gece takılmıyor olabilir veya uyku senkronu düşüyor." });
      }
      if (u.is_active && Array.isArray(dh.critical_flags_today) && dh.critical_flags_today.length) {
        out.push({ level: "crit", uid: u.user_id, title: `${name} · bugün kritik sağlık işareti`, sub: dh.critical_flags_today.join(" · ") });
      }
      const d = daysUntil(u.plan_expires_at);
      if (d != null && d <= 7) {
        out.push({
          level: d < 0 ? "crit" : "warn",
          uid: u.user_id,
          title: d < 0 ? `${name} · plan süresi doldu` : `${name} · plan ${d} gün içinde bitiyor`,
          sub: `${tierLabels[u.plan_tier] || u.plan_tier} plan · bitiş ${String(u.plan_expires_at).slice(0, 10)}`,
        });
      }
      if (!u.is_active) {
        out.push({ level: "info", uid: u.user_id, title: `${name} · pasif hesap`, sub: "Giriş ve zamanlanmış görevler kapalı." });
      }
    }
    for (const r of getResets()) {
      if (r.status === "pending") {
        out.push({ level: "warn", uid: r.user_id, title: `${r.display_name} · şifre sıfırlama bekliyor`, sub: `Talep ${fmtRel(r.requested_at)}. Kullanıcılar sekmesinden kod üretin.` });
      }
    }
    const rank = { crit: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  // Zamanlayıcı yalnız son çalışması başarısızsa veya son 24 saatin en az %5'i hatalıysa kritiktir; düzelen tek aksama sayılmaz.
  function cronFailing(c) {
    const fails = Number(c.fails_24h) || 0;
    return c.last_status === "failed" || (fails > 0 && fails / Math.max(1, Number(c.runs_24h) || 0) >= 0.05);
  }

  function dbChecks() {
    const h = _state.db;
    if (!h) return [];
    const out = [];
    const db = h.database || {};
    const conn = h.connections || {};
    const dbPct = (Number(db.size_bytes) / PLAN.db_bytes) * 100;
    if (dbPct >= 80) out.push({ level: dbPct >= 95 ? "crit" : "warn", title: `Veritabanı kotasının ${fmtPct(dbPct, 0)} kullanılıyor`, sub: "Eski sync_logs / bildirim kayıtlarını temizlemeyi veya planı yükseltmeyi düşünün." });
    const connPct = conn.max ? (Number(conn.total) / Number(conn.max)) * 100 : 0;
    if (connPct >= 75) out.push({ level: connPct >= 90 ? "crit" : "warn", title: `Bağlantı havuzu ${fmtPct(connPct, 0)} dolu`, sub: `${conn.total}/${conn.max} bağlantı açık.` });
    if (Number(conn.idle_in_tx) > 0) out.push({ level: "warn", title: `${conn.idle_in_tx} bağlantı işlem içinde boşta`, sub: "Açık kalan transaction'lar kilit ve şişme yaratabilir." });
    if (Number.isFinite(Number(db.cache_hit_ratio)) && Number(db.cache_hit_ratio) < 99) out.push({ level: "warn", title: `Önbellek isabeti düşük (${fmtPct(db.cache_hit_ratio)})`, sub: "Sorguların bir kısmı diskten okunuyor; indeksleri gözden geçirin." });
    if (Number(db.deadlocks) > 0) out.push({ level: "warn", title: `${db.deadlocks} deadlock kaydı`, sub: `İstatistikler ${fmtDateShort(db.stats_reset)} tarihinden beri.` });
    for (const t of h.tables || []) {
      const live = Number(t.rows) || 0;
      const dead = Number(t.dead_rows) || 0;
      if (dead > 500 && dead / Math.max(1, live + dead) > 0.2) out.push({ level: "warn", title: `${t.name} tablosunda %${Math.round((dead / (live + dead)) * 100)} ölü satır`, sub: "Autovacuum gecikmiş olabilir." });
    }
    const failingCron = (h.cron || []).filter(cronFailing);
    for (const c of failingCron) out.push({ level: "crit", title: `Zamanlayıcı hatası: ${c.name}`, sub: `Son 24 saatte ${c.fails_24h} başarısız çalıştırma.` });
    const net = h.net || {};
    if (Number(net.total) > 0) {
      const bad = Number(net.timeouts || 0) + Number(net.server_err || 0);
      const badPct = (bad / Number(net.total)) * 100;
      const netWindow = net.oldest ? `son ${fmtRel(net.oldest).replace(" önce", "")}` : "pencere yok";
      if (badPct >= 5) out.push({ level: badPct >= 20 ? "crit" : "warn", title: `Edge Function çağrılarının ${fmtPct(badPct, 0)} zaman aşımı/hata`, sub: `pg_net ${netWindow}: ${net.timeouts || 0} zaman aşımı, ${net.server_err || 0} sunucu hatası. Cron çağrıları yanıt beklemeden kesiliyor olabilir.` });
    }
    const syncErr = (h.sync_jobs_24h || []).reduce((a, j) => a + Number(j.err || 0), 0);
    if (syncErr > 0) out.push({ level: "warn", title: `Son 24 saatte ${syncErr} senkron hatası`, sub: "Kullanıcılar sekmesinden ilgili bağlantıları kontrol edin." });
    return out;
  }

  function systemStatus() {
    const issues = [...dbChecks(), ...userIssues().filter((i) => i.level !== "info")];
    if (_state.dbErr) return { level: "warn", label: "DB durumu alınamadı" };
    if (issues.some((i) => i.level === "crit")) return { level: "crit", label: "Müdahale gerekli" };
    if (issues.length) return { level: "warn", label: `${issues.length} uyarı` };
    return { level: "ok", label: "Tüm sistemler normal" };
  }

  /* ---------- Render: iskelet ---------- */
  function renderSkeleton() {
    return `<div class="adm-shell">
      <div class="adm-skel adm-skel-head"></div>
      <div class="adm-skel adm-skel-tabs"></div>
      <div class="adm-kpis">${'<div class="adm-skel adm-skel-kpi"></div>'.repeat(4)}</div>
      <div class="adm-skel adm-skel-block"></div>
    </div>`;
  }

  function render() {
    const root = document.getElementById("admin-panel-root");
    if (!root) return;
    root.innerHTML = `<div class="adm-shell">
      <header class="adm-header" id="adm-header"></header>
      <nav class="adm-tabs" id="adm-tabs" role="tablist" aria-label="Yönetim bölümleri"></nav>
      <div class="adm-view" id="adm-view" role="tabpanel"></div>
    </div>`;
    renderHeader();
    renderTabs();
    renderView();
  }

  function renderHeader() {
    const el = document.getElementById("adm-header");
    if (!el) return;
    const st = systemStatus();
    el.innerHTML = `
      <div class="adm-header-main">
        <h2 class="adm-title">Yönetim Paneli</h2>
        <p class="adm-subtitle">Kullanıcılar, davetler, veritabanı ve uygulama sürümü tek yerde</p>
      </div>
      <div class="adm-header-side">
        <span class="adm-status is-${st.level}"><span class="adm-dot"></span>${esc(st.label)}</span>
        <span class="adm-updated mono">${_state.loadedAt ? `Güncellendi ${esc(fmtTime(_state.loadedAt))}` : ""}</span>
        <button type="button" id="adm-refresh-btn" class="btn btn-sm adm-icon-btn${_ovPromise || _dbPromise ? " is-spinning" : ""}" data-on-click="window.GarminAdmin.loadOverview()" aria-label="Verileri yenile" title="Yenile">${ic("refresh")}</button>
      </div>`;
  }

  function renderTabs() {
    const el = document.getElementById("adm-tabs");
    if (!el) return;
    const counts = {
      users: getUsers().length,
      invites: getInvites().filter((i) => inviteState(i).active).length,
    };
    const dbLevel = _state.dbErr ? "warn" : dbChecks().some((c) => c.level === "crit") ? "crit" : dbChecks().length ? "warn" : null;
    el.innerHTML = TABS.map((t) => {
      const active = t.id === _state.tab;
      const count = counts[t.id] != null ? `<span class="adm-tab-count">${counts[t.id]}</span>` : "";
      const flag = t.id === "database" && dbLevel ? `<span class="adm-tab-flag is-${dbLevel}"></span>` : "";
      return `<button type="button" role="tab" aria-selected="${active}" class="adm-tab${active ? " is-active" : ""}" data-on-click="window.GarminAdmin.switchTab('${t.id}')">${ic(t.icon)}<span>${esc(t.label)}</span>${count}${flag}</button>`;
    }).join("");
  }

  function switchTab(id) {
    if (!TABS.some((t) => t.id === id)) return;
    _state.tab = id;
    try {
      sessionStorage.setItem(TAB_KEY, id);
    } catch (_) {}
    renderTabs();
    renderView();
    document.getElementById("adm-tabs")?.querySelector(".is-active")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  function renderView() {
    const el = document.getElementById("adm-view");
    if (!el) return;
    const map = { overview: viewOverview, users: viewUsers, invites: viewInvites, database: viewDatabase, ai: viewAi, feedback: viewFeedback, system: viewSystem };
    el.innerHTML = (map[_state.tab] || viewOverview)();
  }

  function section(title, sub, body, actions = "", extraCls = "") {
    return `<section class="adm-card ${extraCls}">
      <header class="adm-card-head">
        <div><h3 class="adm-card-title">${title}</h3>${sub ? `<p class="adm-card-sub">${sub}</p>` : ""}</div>
        ${actions ? `<div class="adm-card-actions">${actions}</div>` : ""}
      </header>
      <div class="adm-card-body">${body}</div>
    </section>`;
  }

  function kpi(label, value, sub = "", extra = "") {
    return `<div class="adm-kpi"><span class="adm-kpi-label">${label}</span><strong class="adm-kpi-value mono">${value}</strong>${sub ? `<span class="adm-kpi-sub">${sub}</span>` : ""}${extra}</div>`;
  }

  function issueList(items, emptyText) {
    if (!items.length) return `<div class="adm-allgood">${ic("check")}<span>${esc(emptyText)}</span></div>`;
    return `<ul class="adm-issues">${items
      .map(
        (i) => `<li class="adm-issue is-${i.level}">
          <span class="adm-issue-dot"></span>
          <div class="adm-issue-copy"><strong>${esc(i.title)}</strong><span>${esc(i.sub || "")}</span></div>
          ${i.uid ? `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.openUserModal('${esc(i.uid)}')">Yönet</button>` : ""}
        </li>`
      )
      .join("")}</ul>`;
  }

  /* ---------- Görünüm: Genel Bakış ---------- */
  function viewOverview() {
    const s = getSummary();
    const total = Math.max(1, Number(s.total || 0));
    const tb = s.tiers;
    const tierSeg = ["pro", "plus", "free"]
      .map((t) => {
        const n = Number(tb[t] || 0);
        return n ? `<span class="adm-seg is-${t}" style="flex:${n}" title="${tierLabels[t]}: ${n}"></span>` : "";
      })
      .join("");
    const kpis = `<div class="adm-kpis">
      ${kpi("Toplam kullanıcı", fmtNum(s.total), `Pro ${tb.pro || 0} · Plus ${tb.plus || 0} · Temel ${tb.free || 0}`, `<div class="adm-segbar">${tierSeg}</div>`)}
      ${kpi("Aktif hesap", `${fmtNum(s.active)}<small>/${fmtNum(s.total)}</small>`, `Son 7 günde giriş: ${s.signins7d}`)}
      ${kpi("Bağlı saat", `${fmtNum(s.connected)}<small>/${fmtNum(s.total)}</small>`, `${Math.round((s.connected / total) * 100)}% bağlantı oranı`)}
      ${kpi("Aktif davet", fmtNum(s.invites), `${getInvites().length} toplam kod`)}
    </div>`;

    const issues = [...userIssues(), ...dbChecks()];
    const attention = section(
      "Dikkat gerektirenler",
      issues.length ? `${issues.length} kayıt · önce kritik olanlar` : "Kullanıcı bağlantıları, planlar ve veritabanı kontrolleri",
      issueList(issues.slice(0, 8), "Her şey yolunda — bekleyen bir aksiyon yok.")
    );

    const recent = getUsers()
      .slice()
      .sort((a, b) => new Date(lastAppOpenAt(b) || 0) - new Date(lastAppOpenAt(a) || 0))
      .slice(0, 5);
    const recentHtml = recent.length
      ? `<ul class="adm-mini-list">${recent
          .map(
            (u) => `<li>
              <span class="adm-avatar sm">${esc(initials(u.display_name))}</span>
              <div class="adm-mini-copy"><strong>${esc(u.display_name)}</strong><span>Açtı ${esc(fmtRel(lastAppOpenAt(u)))} · Veri ${esc(fmtRel(lastDataAt(u)))}</span></div>
              <span class="adm-pill is-${statusLevel(u.connection_status)}">${esc(statusLabels[u.connection_status] || u.connection_status)}</span>
            </li>`
          )
          .join("")}</ul>`
      : `<p class="adm-muted">Henüz kullanıcı yok.</p>`;
    const activity = section("Son aktivite", "Son giriş yapan kullanıcılar", recentHtml, `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.switchTab('users')">Tümü</button>`);

    let dbSnap;
    if (_state.db) {
      const h = _state.db;
      const dbPct = (Number(h.database?.size_bytes) / PLAN.db_bytes) * 100;
      const conn = h.connections || {};
      const connPct = conn.max ? (conn.total / conn.max) * 100 : 0;
      const sync24 = (h.sync_jobs_24h || []).reduce((a, j) => a + Number(j.total || 0), 0);
      dbSnap = `<div class="adm-snap">
        <div class="adm-snap-row"><span>Veritabanı alanı</span><strong class="mono">${fmtBytes(h.database?.size_bytes)} <small>/ 500 MB</small></strong></div>
        ${usageBar(dbPct, levelFor(dbPct, 70, 90))}
        <div class="adm-snap-row"><span>Bağlantılar</span><strong class="mono">${fmtNum(conn.total)} <small>/ ${fmtNum(conn.max)}</small></strong></div>
        ${usageBar(connPct, levelFor(connPct, 75, 90))}
        <div class="adm-snap-grid">
          <div><span>Önbellek isabeti</span><strong class="mono">${fmtPct(h.database?.cache_hit_ratio)}</strong></div>
          <div><span>Senkron (24 sa)</span><strong class="mono">${fmtNum(sync24)}</strong></div>
          <div><span>Yanıt süresi</span><strong class="mono">${_state.dbLatency != null ? `${_state.dbLatency} ms` : "--"}</strong></div>
        </div>
      </div>`;
    } else {
      dbSnap = _state.dbErr ? `<p class="adm-muted">DB durumu alınamadı: ${esc(_state.dbErr)}</p>` : `<p class="adm-muted">Yükleniyor…</p>`;
    }
    const dbCard = section("Veritabanı özeti", `Supabase ${PLAN.label} plan`, dbSnap, `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.switchTab('database')">Detay</button>`);

    return `${kpis}<div class="adm-grid-2">${attention}<div class="adm-stack">${dbCard}${activity}</div></div>${viewFunnel()}${viewGoals()}`;
  }

  /* ---------- S1 (v203) — Kayıt hunisi: sadeleştirme öncesi / sonrası ---------- */
  // Tek ekran kayıt (5 alan) + 2 soruluk anket yayına girdiği an. Bu andan önce kayıt olanlar "Önce" grubudur.
  const S1_RELEASE_AT = "2026-12-09T18:00:00Z";
  const FUNNEL_STEPS = [
    ["registered", "Kayıt"],
    ["opened", "Uygulamaya girdi"],
    ["connected", "Saat bağlandı"],
    ["first_data", "İlk veri"],
    ["profile_full", "Profil %100"],
  ];
  function funnelCol(title, g) {
    const reg = Number(g?.registered || 0);
    if (!reg) return `<div class="adm-funnel-col"><h4>${esc(title)}</h4><p class="adm-muted">Bu dönemde kayıt yok.</p></div>`;
    const rows = FUNNEL_STEPS.map(([k, lbl]) => {
      const n = Number(g[k] || 0);
      const pct = Math.round((n / reg) * 100);
      return `<div class="adm-funnel-row"><span>${esc(lbl)}</span><strong class="mono">${fmtNum(n)} <small>%${pct}</small></strong></div>${usageBar(pct, "ok")}`;
    }).join("");
    const med = g.median_min_to_data != null ? Number(g.median_min_to_data) : null;
    const medTxt = med == null ? "--" : med < 90 ? `${Math.round(med)} dk` : `${(med / 60).toFixed(1).replace(".", ",")} sa`;
    return `<div class="adm-funnel-col"><h4>${esc(title)}</h4>${rows}
      <div class="adm-snap-grid"><div><span>Kayıt → ilk veri (medyan)</span><strong class="mono">${medTxt}</strong></div>
      <div><span>Anketi yaptı</span><strong class="mono">${fmtNum(g.surveyed || 0)}/${fmtNum(reg)}</strong></div></div></div>`;
  }
  function viewFunnel() {
    if (_state.funnel == null && !_state.funnelLoading && !_state.funnelErr) loadFunnel();
    const f = _state.funnel;
    const body = _state.funnelErr
      ? `<p class="adm-muted">Huni alınamadı: ${esc(_state.funnelErr)}</p>`
      : !f
        ? `<p class="adm-muted">Yükleniyor…</p>`
        : `<div class="adm-funnel">${funnelCol("Önce · eski kayıt (15 alan + 6 soru)", f.before)}${funnelCol("Sonra · tek ekran (5 alan + 2 soru)", f.after)}</div>`;
    return section(
      "Kayıt hunisi",
      `Kayıt → uygulamaya girdi → saat bağlandı → ilk veri → profil %100 · ayrım: v203 yayını (9 Ara 2026)`,
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadFunnel(true)">Yenile</button>`
    );
  }
  async function loadFunnel(force) {
    if (!_state.sb || (_state.funnelLoading && !force)) return;
    _state.funnelLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_signup_funnel", { p_cutoff: S1_RELEASE_AT });
      if (error) throw new Error(error.message);
      _state.funnel = data || {};
      _state.funnelErr = null;
    } catch (e) {
      _state.funnelErr = String(e?.message || e);
    } finally {
      _state.funnelLoading = false;
    }
    if (_state.tab === "overview" && document.getElementById("adm-view")) renderView();
  }

  /* ---------- Faz 4 (v205) — Kullanıcı hedefleri + 14. gün memnuniyeti ---------- */
  const GOAL_TR = {
    fitness: "Kondisyon", running: "Koşu", weight: "Kilo", sleep: "Uyku", stress: "Stres", health: "Sağlık",
  };
  const RATING_TR = ["", "Hiç", "Az", "Kısmen", "Çok", "Tam olarak"];
  function viewGoals() {
    if (_state.goals == null && !_state.goalsLoading && !_state.goalsErr) loadGoals();
    const g = _state.goals;
    let body;
    if (_state.goalsErr) body = `<p class="adm-muted">Hedef özeti alınamadı: ${esc(_state.goalsErr)}</p>`;
    else if (!g) body = `<p class="adm-muted">Yükleniyor…</p>`;
    else {
      const avg = g.avg_rating != null ? Number(g.avg_rating).toFixed(1).replace(".", ",") : "--";
      const snap = `<div class="adm-snap-grid">
        <div><span>Anketi yaptı</span><strong class="mono">${fmtNum(g.surveyed || 0)}/${fmtNum(g.users_total || 0)}</strong></div>
        <div><span>Hedef seçti</span><strong class="mono">${fmtNum(g.with_goals || 0)}</strong></div>
        <div><span>14 günü doldu</span><strong class="mono">${fmtNum(g.due || 0)}</strong></div>
        <div><span>Memnuniyet (1–5)</span><strong class="mono">${avg} <small>· ${fmtNum(g.answered || 0)} cevap</small></strong></div>
      </div>`;
      const per = Array.isArray(g.per_goal) ? g.per_goal : [];
      const perTable = per.length
        ? `<div class="adm-table-wrap"><table class="adm-table">
            <thead><tr><th>Hedef</th><th class="num">Kullanıcı</th><th class="num">Ana hedef</th><th class="num">Ort. puan</th><th class="num">Cevap</th></tr></thead>
            <tbody>${per
              .map((r) => `<tr><td>${esc(GOAL_TR[r.goal] || r.goal)}</td><td class="num mono">${fmtNum(r.users)}</td><td class="num mono">${fmtNum(r.primary_users)}</td><td class="num mono">${r.avg_rating != null ? esc(Number(r.avg_rating).toFixed(1).replace(".", ",")) : "--"}</td><td class="num mono">${fmtNum(r.ratings)}</td></tr>`)
              .join("")}</tbody></table></div>`
        : `<p class="adm-muted">Henüz hedef seçen kullanıcı yok.</p>`;
      const users = Array.isArray(g.users) ? g.users : [];
      const userTable = users.length
        ? `<h4 class="adm-sub-h">Kullanıcı hedefleri</h4><div class="adm-table-wrap"><table class="adm-table">
            <thead><tr><th>Kullanıcı</th><th>Hedefler (ilk = ana)</th><th class="num">Anket</th><th class="num">Puan</th><th>Yorum</th></tr></thead>
            <tbody>${users
              .map((u) => {
                const goals = (Array.isArray(u.goals) ? u.goals : []).map((x) => GOAL_TR[x] || x).join(" · ") || "—";
                const rating = u.rating != null ? `${fmtNum(u.rating)} <small>${esc(RATING_TR[u.rating] || "")}</small>` : `<span class="adm-muted">—</span>`;
                return `<tr><td>${esc(u.name)}</td><td>${esc(goals)}</td><td class="num">${esc(fmtRel(u.survey_at))}</td><td class="num mono">${rating}</td><td>${u.comment ? esc(u.comment) : `<span class="adm-muted">—</span>`}</td></tr>`;
              })
              .join("")}</tbody></table></div>`
        : "";
      body = `${snap}<h4 class="adm-sub-h">Hedef dağılımı</h4>${perTable}${userTable}`;
    }
    return section(
      "Hedefler & memnuniyet",
      "Anket hedefleri · 14. günde sorulan \"Öneriler hedefine yardımcı oldu mu?\" (1–5)",
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadGoals(true)">Yenile</button>`
    );
  }
  async function loadGoals(force) {
    if (!_state.sb || (_state.goalsLoading && !force)) return;
    _state.goalsLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_goal_overview");
      if (error) throw new Error(error.message);
      _state.goals = data || {};
      _state.goalsErr = null;
    } catch (e) {
      _state.goalsErr = String(e?.message || e);
    } finally {
      _state.goalsLoading = false;
    }
    if (_state.tab === "overview" && document.getElementById("adm-view")) renderView();
  }

  /* ---------- Görünüm: Kullanıcılar ---------- */
  const USER_FILTERS = [
    { id: "all", label: "Tümü", fn: () => true },
    { id: "connected", label: "Bağlı", fn: (u) => u.connection_status === "CONNECTED" },
    { id: "issue", label: "Sorunlu", fn: (u) => u.connection_status !== "CONNECTED" },
    { id: "pro", label: "Pro", fn: (u) => (u.effective_tier || u.plan_tier) === "pro" },
    { id: "plus", label: "Plus", fn: (u) => (u.effective_tier || u.plan_tier) === "plus" },
    { id: "free", label: "Temel", fn: (u) => (u.effective_tier || u.plan_tier || "free") === "free" },
    { id: "inactive", label: "Pasif", fn: (u) => !u.is_active },
  ];

  function filteredUsers() {
    const q = _state.userQuery.trim().toLocaleLowerCase("tr-TR");
    const f = USER_FILTERS.find((x) => x.id === _state.userFilter) || USER_FILTERS[0];
    return getUsers().filter((u) => {
      if (!f.fn(u)) return false;
      if (!q) return true;
      return [u.display_name, u.email, u.device_model, u.active_city].some((v) => String(v || "").toLocaleLowerCase("tr-TR").includes(q));
    });
  }

  // Konum: şehir + kaynak/yaş; canlı GPS 6 saatten eskiyse amber ve (varsa) cihazın bildirdiği neden
  const GPS_ERR_LABELS = {
    denied: "konum izni kapalı",
    timeout: "GPS zaman aşımı",
    unavailable: "cihaz konumu alınamadı",
    unsupported: "tarayıcı GPS desteklemiyor",
    api_error: "konum gönderilemedi",
  };
  const LOC_SRC_LABELS = { LIVE_GPS: "Canlı GPS", MANUAL: "Manuel", GARMIN_GPS: "Garmin GPS", DEFAULT: "Varsayılan" };
  // v174 — Sunucu semt adını bulamayınca "GPS (41.025, 29.115)" yazar; panel bunu tarayıcıda semt adına çevirir.
  const _geoNameCache = new Map();
  const GPS_LABEL_RE = /^GPS \((-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)\)$/;
  function resolveGpsLabel(label) {
    const m = String(label || "").match(GPS_LABEL_RE);
    if (!m) return null;
    const key = `${m[1]},${m[2]}`;
    if (_geoNameCache.has(key)) return { key, name: _geoNameCache.get(key) };
    _geoNameCache.set(key, null);
    const geocode = window.VitalArcReverseGeocode;
    if (typeof geocode === "function") {
      Promise.resolve(geocode(Number(m[1]), Number(m[2])))
        .then((name) => {
          if (!name) return;
          _geoNameCache.set(key, name);
          document.querySelectorAll(`[data-adm-geo="${key}"]`).forEach((el) => {
            el.textContent = name;
          });
        })
        .catch(() => {});
    }
    return { key, name: null };
  }
  function userLocationCellHtml(u) {
    if (!u.active_city) return "";
    const geo = resolveGpsLabel(u.active_city);
    const cityText = geo?.name || u.active_city;
    const isLive = u.location_source === "LIVE_GPS";
    const src = isLive
      ? u.location_live_source === "background"
        ? "Telefon GPS · arka plan"
        : "Telefon GPS · uygulama"
      : LOC_SRC_LABELS[u.location_source] || u.location_source || "";
    const ageMs = isLive && u.location_updated_at ? Date.now() - new Date(u.location_updated_at).getTime() : NaN;
    const stale = isLive && (!Number.isFinite(ageMs) || ageMs > 6 * 60 * 60 * 1000);
    const ageCls = !isLive || stale ? "" : ageMs <= 2 * 3600000 ? " is-ok" : " is-mid";
    const canRefresh = u.bg_location_enabled && (u.client_info?.platform === "android_apk" || u.client_info_apk?.platform === "android_apk");
    const refreshBtn = canRefresh
      ? `<button type="button" class="adm-loc-btn" data-adm-loc="${esc(u.user_id)}" data-on-click="window.GarminAdmin.requestLocation('${esc(u.user_id)}', this)">Konumu şimdi yenile</button>`
      : "";
    const err = u.location_error && u.location_error.code ? u.location_error : null;
    const errNewer = err && (!u.location_updated_at || new Date(err.at) > new Date(u.location_updated_at));
    const sub = isLive ? `${src} · ${fmtRel(u.location_updated_at)}` : src;
    const reason = stale
      ? errNewer
        ? `Neden: ${GPS_ERR_LABELS[err.code] || err.code} (${fmtRel(err.at)})`
        : u.bg_location_enabled
          ? "Neden: telefon arka planda konum göndermedi (izin/pil tasarrufu)"
          : "Neden: uygulama açılmadı ve arka plan konumu kapalı"
      : "";
    const title = [geo ? `${cityText} · ${u.active_city}` : u.active_city, sub, reason].filter(Boolean).join(" · ");
    const geoAttr = geo ? ` data-adm-geo="${esc(geo.key)}"` : "";
    return `<div><span>Konum</span><strong class="${stale ? "adm-loc-stale" : ""}"${geoAttr} title="${esc(title)}">${esc(cityText)}</strong><em class="adm-loc-sub${stale ? " is-warn" : ageCls}">${esc(stale && errNewer ? `${sub} · ${GPS_ERR_LABELS[err.code] || err.code}` : sub)}</em>${refreshBtn}</div>`;
  }

  // v126 — Uygulama sürümü & telefon (istemci reportClientInfo ile bildirir)
  const PLATFORM_LABELS = { android_apk: "APK", pwa: "PWA", browser: "Tarayıcı" };

  // Model kodundan okunur ad: Samsung amiral/A/Z serileri formülle, diğer markalar önekle tanınır; bilinmezse ham kod.
  function phoneDisplayName(model) {
    const m = String(model || "").trim();
    if (!m) return "";
    const up = m.toUpperCase();
    const sfx = { 1: "", 2: "", 6: "+", 8: " Ultra" };
    // Amiral seri: SM-S9{nesil}{varyant} → S22 (90x) … S26 (94x) ve sonrası; 937 = S25 Edge.
    // Varyant hanesi bilinmiyorsa nesil adı + ham kod gösterilir (yanlış ad yerine).
    let x = up.match(/^SM-S9(\d)(\d)/);
    if (x) {
      const gen = 22 + Number(x[1]);
      if (x[1] === "3" && x[2] === "7") return "Galaxy S25 Edge";
      return x[2] in sfx ? `Galaxy S${gen}${sfx[x[2]]}` : `Galaxy S${gen} (${m})`;
    }
    x = up.match(/^SM-G9([89])([168])/);
    if (x) return `Galaxy S${x[1] === "8" ? 20 : 21}${sfx[x[2]]}`;
    x = up.match(/^SM-S7([1-3])1/);
    if (x) return `Galaxy S${22 + Number(x[1])} FE`;
    x = up.match(/^SM-A(\d)(\d)\d/);
    if (x) return `Galaxy A${x[1]}${x[2]}`;
    x = up.match(/^SM-M(\d)(\d)\d/);
    if (x) return `Galaxy M${x[1]}${x[2]}`;
    x = up.match(/^SM-F9([0-6])6/);
    if (x) return `Galaxy Z Fold${Number(x[1]) + 1}`;
    x = up.match(/^SM-F7([0-4])1/);
    if (x) return `Galaxy Z Flip${Number(x[1]) + 2}`;
    if (up.startsWith("SM-")) return `Samsung ${m}`;
    if (/^PIXEL/i.test(m)) return `Google ${m}`;
    if (/^CPH\d/.test(up)) return `OPPO ${m}`;
    if (/^RMX\d/.test(up)) return `realme ${m}`;
    if (/^V2\d{3}/.test(up)) return `vivo ${m}`;
    if (/^(NE|LE|GM|HD|KB|IN|PJ|PH)\d{4}/.test(up)) return `OnePlus ${m}`;
    if (/^(M2\d{3}|2\d{4}[0-9A-Z]{3,6}$|REDMI|POCO|MI )/.test(up)) return `Xiaomi ${m}`;
    if (/^[A-Z]{3}-[A-Z]{1,3}\d/.test(up)) return `Huawei/Honor ${m}`;
    return m;
  }

  function webVersionNum(v) {
    const n = Number(String(v || "").replace(/^v/i, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function userClientCellHtml(u) {
    const ci = u.client_info;
    if (!ci || !ci.web) {
      return `<div><span>Uygulama</span><strong class="mono adm-ver is-unknown">—</strong><em class="adm-loc-sub">Sürüm bildirilmedi</em></div>`;
    }
    const cur = webVersionNum(window.__VITALARC_SW_VERSION);
    const mine = webVersionNum(ci.web);
    const behind = cur != null && mine != null ? cur - mine : 0;
    const latestApk = String(_state.overview?.app_release?.latest?.latest_version_name || "").replace(/^v/i, "");
    const apkOld = ci.platform === "android_apk" && ci.apk_name && latestApk && ci.apk_name.replace(/^v/i, "") !== latestApk;

    // v150 — Sürüm yalnızca açılışta bildirilir; "geride" kalıcı bir takılma değil, son açılıştaki sürümdür.
    const verTxt = behind > 0 ? `son açılış ${ci.web}` : ci.web;
    const verCls = behind > 0 ? " is-warn" : "";
    const phone = phoneDisplayName(ci.device?.model);
    const parts = [
      phone || null,
      ci.device?.os || null,
      ci.platform === "android_apk" ? `APK ${ci.apk_name || "?"}${apkOld ? ` (güncel ${latestApk})` : ""}` : PLATFORM_LABELS[ci.platform] || null,
    ].filter(Boolean);
    const seenOld = ci.at && Date.now() - new Date(ci.at).getTime() > 3 * 86400000;
    if (seenOld) parts.push(`görüldü ${fmtRel(ci.at)}`);
    // v143 — Son açılış tarayıcıysa telefondaki APK ayrıca gösterilir
    const apk = ci.platform !== "android_apk" && u.client_info_apk?.platform === "android_apk" ? u.client_info_apk : null;
    const apkOld2 = apk && apk.apk_name && latestApk && apk.apk_name.replace(/^v/i, "") !== latestApk;
    const apkLine = apk
      ? `<em class="adm-loc-sub${apkOld2 ? " is-warn" : ""}" title="Telefon son görülme ${esc(fmtDateShort(apk.at))}">${esc(
          [phoneDisplayName(apk.device?.model) || "Telefon", `APK ${apk.apk_name || "?"}${apkOld2 ? ` (güncel ${latestApk})` : ""}`, fmtRel(apk.at)].join(" · ")
        )}</em>`
      : "";
    const title = [
      `Son açılışta web ${ci.web}${cur ? ` (güncel v${cur}${behind > 0 ? `, ${behind} sürüm geride; bir sonraki açılışta otomatik güncellenir` : ""})` : ""}`,
      ci.device?.model ? `Model kodu ${ci.device.model}` : null,
      `Bildirim ${fmtDateShort(ci.at)}`,
    ]
      .filter(Boolean)
      .join(" · ");
    return `<div><span>Uygulama</span><strong class="mono adm-ver${verCls}" title="${esc(title)}">${esc(verTxt)}</strong><em class="adm-loc-sub${apkOld ? " is-warn" : ""}" title="${esc(title)}">${esc(parts.join(" · ") || "Cihaz bilinmiyor")}</em>${apkLine}</div>`;
  }

  // v141 — Veri sağlığı rozetleri
  function healthBadgesHtml(u) {
    if (!u.is_active) return "";
    const dh = u.data_health || {};
    const tags = [];
    if (u.connection_status === "CONNECTED" && hoursSince(lastDataAt(u)) > 24) tags.push(`<span class="adm-tag is-warn">24 saattir veri yok</span>`);
    if (Number(dh.no_sleep_nights) >= 3) tags.push(`<span class="adm-tag is-warn">3 gecedir uyku yok</span>`);
    else if (Number(dh.no_sleep_nights) >= 1) tags.push(`<span class="adm-tag">Dün gece uyku yok</span>`);
    // v145 — Sağlık işaretleri: dokununca/tıklayınca bugünkü mesajlar satırın altında açılır (dokunmatikte title çalışmaz)
    const msgs = Array.isArray(dh.flag_messages_today) && dh.flag_messages_today.length
      ? dh.flag_messages_today
      : Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today : [];
    const critN = Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today.length : 0;
    const flagN = Number(dh.red_flags_today) || critN;
    let detail = "";
    if (flagN > 0) {
      const open = Boolean(_state.openFlags?.[u.user_id]);
      const label = critN ? `${critN} kritik işaret` : `${flagN} uyarı işareti`;
      tags.push(`<button type="button" class="adm-tag adm-tag-btn ${critN ? "is-crit" : "is-warn"}" aria-expanded="${open}" data-on-click="window.GarminAdmin.toggleFlags('${esc(u.user_id)}')"><span>${esc(label)}</span><svg class="adm-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`);
      if (open) {
        const crit = new Set(Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today : []);
        const items = msgs.length
          ? msgs.map((m) => `<li class="${crit.has(m) ? "is-crit" : ""}">${esc(m)}</li>`).join("")
          : `<li>Ayrıntı için sayfayı yenileyin.</li>`;
        detail = `<div class="adm-flag-detail"><strong>Bugünkü gece verisi · eşik aşımları</strong><ul>${items}</ul></div>`;
      }
    }
    if (getResets().some((r) => r.user_id === u.user_id && r.status === "pending")) tags.push(`<span class="adm-tag is-warn">Şifre talebi</span>`);
    return tags.length ? `<div class="adm-health">${tags.join("")}</div>${detail}` : "";
  }

  function toggleFlags(uid) {
    _state.openFlags = { ...(_state.openFlags || {}), [uid]: !_state.openFlags?.[uid] };
    const el = document.getElementById("adm-urows");
    if (el) el.innerHTML = userRowsHtml();
  }

  // v141 — Şifre sıfırlama talepleri
  function resetRowsHtml() {
    const list = getResets();
    if (!list.length) return "";
    const rows = list
      .map((r) => {
        const issued = _state.issuedCodes?.[r.id];
        const stTxt =
          r.status === "pending"
            ? `Talep ${fmtRel(r.requested_at)}`
            : r.status === "expired"
              ? "Kodun süresi doldu"
              : `Kod üretildi ${fmtRel(r.issued_at)}${r.attempts ? ` · ${r.attempts} hatalı deneme` : ""}`;
        const codeHtml = issued
          ? `<div class="adm-reset-copy"><span>Kullanıcıya ilet (30 dk geçerli, tek kullanımlık)</span><strong class="adm-reset-code">${esc(issued.code)}</strong></div>`
          : "";
        return `<div class="adm-reset-row">
          <div class="adm-reset-copy"><strong>${esc(r.display_name)}</strong><span class="mono">${esc(r.email || "")} · ${esc(stTxt)}</span></div>
          ${codeHtml}
          <div class="adm-reset-actions">
            ${issued ? `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.copyResetCode('${esc(r.id)}')">Kopyala</button>` : ""}
            <button type="button" class="btn btn-sm btn-primary" data-on-click="window.GarminAdmin.issueResetCode('${esc(r.id)}', this)">${r.status === "pending" ? "Kod üret" : "Yeni kod"}</button>
            <button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.cancelReset('${esc(r.id)}', this)">Kapat</button>
          </div>
        </div>`;
      })
      .join("");
    return `<div class="adm-resets" aria-label="Şifre sıfırlama talepleri">${rows}</div>`;
  }

  async function issueResetCode(id, btn) {
    if (btn) btn.disabled = true;
    try {
      const json = await callApi({ action: "adminIssueResetCode", request_id: id });
      _state.issuedCodes = { ...(_state.issuedCodes || {}), [id]: { code: json.code, expires_at: json.expires_at } };
      await loadOverview();
      window.showToast?.("Kod üretildi. Kullanıcıya güvenli bir kanaldan ilet.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function copyResetCode(id) {
    const c = _state.issuedCodes?.[id]?.code;
    if (!c) return;
    try {
      await navigator.clipboard.writeText(c);
      window.showToast?.("Kod kopyalandı.");
    } catch (_) {
      VitalArcConfirm({ title: "Kodu kopyalayın", action: "Kapat", cancel: "", input: { value: c, readonly: true } });
    }
  }

  async function cancelReset(id, btn) {
    if (btn) btn.disabled = true;
    try {
      await callApi({ action: "adminCancelReset", request_id: id });
      if (_state.issuedCodes) delete _state.issuedCodes[id];
      await loadOverview();
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // v204 — Kullanıcıya tek seferlik yönetici bildirimi (telefon push + uygulama içi kayıt).
  async function sendUserNotice() {
    const target_user_id = document.getElementById("adm-edit-uid")?.value;
    const title = (document.getElementById("adm-notice-title")?.value || "").trim();
    const text = (document.getElementById("adm-notice-body")?.value || "").trim();
    if (!target_user_id || !title || !text) {
      window.showToast?.("Başlık ve metin gerekli.");
      return;
    }
    const who = _state.editingUser?.display_name || "kullanıcı";
    if (!(await VitalArcConfirm({ title: "Bildirim gönderilsin mi?", body: `"${title}" bildirimi ${who} adlı kullanıcıya gönderilir.`, action: "Gönder" }))) return;
    const btn = document.getElementById("btn-adm-send-notice");
    if (btn) btn.disabled = true;
    try {
      const json = await callApi({ action: "adminSendUserNotice", target_user_id, title, body: text });
      window.showToast?.(json.push_status === "SENT" ? "Bildirim telefona gönderildi." : "Bildirim uygulama içine kaydedildi (push iletilemedi).");
      document.getElementById("adm-notice-title").value = "";
      document.getElementById("adm-notice-body").value = "";
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }
  document.addEventListener("click", (ev) => {
    if (ev.target?.closest?.("[data-adm-send-notice]")) {
      ev.preventDefault();
      sendUserNotice();
    }
  });

  async function requestLocation(uid, btn) {
    if (btn) {
      btn.disabled = true;
      btn.textContent = "İstendi…";
    }
    try {
      await callApi({ action: "adminRequestLocation", target_user_id: uid });
      window.showToast?.("Konum isteği telefona gönderildi; birkaç dakika içinde güncellenir.");
      setTimeout(() => loadOverview(), 45000);
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Konumu şimdi yenile";
      }
    }
  }

  function userRowsHtml() {
    const list = filteredUsers();
    if (!list.length) return `<div class="adm-empty">${ic("search")}<div><strong>Eşleşen kullanıcı yok</strong><p>Arama veya filtreyi değiştirin.</p></div></div>`;
    return list
      .map((u) => {
        const effTier = u.effective_tier || u.plan_tier || "free";
        const lvl = statusLevel(u.connection_status);
        const aiProvMap = { gemini: "Gemini", openai: "OpenAI", anthropic: "Claude" };
        const aiTxt =
          u.has_personal_ai_key || u.has_personal_gemini_key
            ? `Kişisel AI (${aiProvMap[u.ai_provider] || "Gemini"})`
            : u.allow_system_gemini
            ? "Sistem AI"
            : "AI kapalı";
        const d = daysUntil(u.plan_expires_at);
        const exp = u.plan_expires_at
          ? d != null && d <= 0 && (u.plan_tier || "free") !== "free"
            ? `<span class="adm-tag is-warn">Plan süresi doldu ${esc(String(u.plan_expires_at).slice(0, 10))}${effTier === "free" ? " · Temel'e düştü" : ""}</span>`
            : `<span class="adm-tag${d != null && d <= 7 ? " is-warn" : ""}">Bitiş ${esc(String(u.plan_expires_at).slice(0, 10))}</span>`
          : "";
        // v166 — Pro deneme ve mağaza aboneliği etiketleri
        const td = daysUntil(u.trial_ends_at);
        const trialTag = u.trial_ends_at
          ? td != null && td > 0
            ? `<span class="adm-tag${td <= 2 ? " is-warn" : ""}">Pro deneme · ${esc(td)}G</span>`
            : `<span class="adm-tag">Deneme bitti ${esc(String(u.trial_ends_at).slice(0, 10))}</span>`
          : "";
        const sd = daysUntil(u.store_expires_at);
        const storeName = u.store_source === "app_store" ? "App Store" : u.store_source === "google_play" ? "Google Play" : u.store_source ? "Mağaza" : "";
        const storeTag =
          u.store_tier && (sd == null || sd > 0)
            ? `<span class="adm-tag">${esc(storeName)} ${esc(String(u.store_tier).toUpperCase())}${u.store_will_renew === false ? " · yenilenmeyecek" : ""}</span>`
            : "";
        const gSym = u.gender === "female" ? "♀" : u.gender === "male" ? "♂" : "";
        return `<div class="adm-urow${u.is_active ? "" : " is-disabled"}">
          <div class="adm-urow-id">
            <span class="adm-avatar">${esc(initials(u.display_name))}<span class="adm-avatar-dot is-${lvl}"></span></span>
            <div class="adm-urow-name">
              <div class="adm-urow-line"><strong>${esc(u.display_name)}</strong>${gSym ? `<span class="adm-gender">${gSym}</span>` : ""}${tierBadge(effTier)}${u.role === "admin" ? `<span class="adm-tag is-info">Admin</span>` : ""}${!u.is_active ? `<span class="adm-tag is-crit">Pasif</span>` : ""}</div>
              <span class="adm-urow-email mono">${esc(u.email || u.user_id)}</span>
            </div>
          </div>
          <div class="adm-urow-meta">
            <span class="adm-pill is-${lvl}">${esc(statusLabels[u.connection_status] || u.connection_status)}</span>
            <span class="adm-tag">${esc(u.device_model || u.device_brand || "Saat")}</span>
            <span class="adm-tag">${esc(focusLabels[u.focus_mode] || "Spor")}</span>
            <span class="adm-tag">${esc(aiTxt)}</span>
            ${exp}${trialTag}${storeTag}
          </div>
          <div class="adm-urow-stats">
            <div><span>Saat verisi</span><strong class="${hoursSince(lastDataAt(u)) > 24 ? "adm-loc-stale" : ""}" title="Garmin/Health Connect'ten gelen son günlük veri · ${esc(fmtDateShort(lastDataAt(u)))}">${esc(fmtRel(lastDataAt(u)))}</strong></div>
            <div><span>Uygulama açtı</span><strong title="Uygulamayı en son kullandığı an · ${esc(fmtDateShort(lastAppOpenAt(u)))} · Son şifreli giriş ${esc(fmtDateShort(u.last_sign_in_at))}">${esc(fmtRel(lastAppOpenAt(u)))}</strong></div>
            ${userLocationCellHtml(u)}
            ${userClientCellHtml(u)}
          </div>
          <button type="button" class="btn btn-sm adm-urow-btn" data-on-click="window.GarminAdmin.openUserModal('${esc(u.user_id)}')">Yönet</button>
          ${healthBadgesHtml(u)}
          ${u.last_error ? `<div class="adm-urow-err">${ic("alert")}<span>${esc(u.last_error)}</span></div>` : ""}
        </div>`;
      })
      .join("");
  }

  function viewUsers() {
    const users = getUsers();
    const chips = USER_FILTERS.map((f) => {
      const n = users.filter(f.fn).length;
      if (f.id !== "all" && n === 0) return "";
      return `<button type="button" class="adm-chip${_state.userFilter === f.id ? " is-active" : ""}" data-on-click="window.GarminAdmin.setUserFilter('${f.id}')">${esc(f.label)} <span>${n}</span></button>`;
    }).join("");
    const body = `
      <div class="adm-toolbar">
        <label class="adm-search">${ic("search")}<input type="search" placeholder="İsim, e-posta, cihaz veya şehir ara" value="${esc(_state.userQuery)}" data-on-input="window.GarminAdmin.setUserQuery(this.value)" aria-label="Kullanıcı ara" /></label>
        <div class="adm-chips">${chips}</div>
      </div>
      ${resetRowsHtml()}
      <div class="adm-urows" id="adm-urows">${userRowsHtml()}</div>`;
    return section("Kayıtlı kullanıcılar", "Saat bağlantısını uzaktan kur, üyelik segmentini ve yetkileri yönet", body);
  }

  function setUserQuery(v) {
    _state.userQuery = String(v || "");
    const el = document.getElementById("adm-urows");
    if (el) el.innerHTML = userRowsHtml();
  }
  function setUserFilter(id) {
    _state.userFilter = id;
    renderView();
  }

  /* ---------- Görünüm: Davetler ---------- */
  function viewInvites() {
    const invites = getInvites();
    const activeList = invites.filter((i) => inviteState(i).active);
    const pastList = invites.filter((i) => !inviteState(i).active);
    const list = _state.inviteFilter === "active" ? activeList : pastList;
    const rows = list.length
      ? list
          .map((inv) => {
            const st = inviteState(inv);
            const url = `${INVITE_BASE}${inv.code}`;
            const used = Number(inv.used_count || 0);
            const max = Number(inv.max_uses || 1);
            const stLabel = st.active ? "Aktif" : st.exhausted ? "Kullanıldı" : st.expired ? "Süresi doldu" : "İptal";
            const stLvl = st.active ? "ok" : st.exhausted ? "info" : "muted";
            return `<div class="adm-inv${st.active ? "" : " is-past"}">
              <div class="adm-inv-main">
                <div class="adm-urow-line"><strong class="mono adm-inv-code">${esc(inv.code)}</strong>${tierBadge(inv.assigned_tier || "free")}<span class="adm-pill is-${stLvl}">${stLabel}</span></div>
                <span class="adm-inv-sub">${inv.label ? `${esc(inv.label)} · ` : ""}${inv.allow_system_gemini ? "Sistem AI" : "BYOK AI"} · ${esc(fmtDateShort(inv.created_at))}${inv.expires_at ? ` · Son ${esc(String(inv.expires_at).slice(0, 10))}` : ""}</span>
              </div>
              <div class="adm-inv-usage">
                <span class="mono">${used}/${max}</span>
                ${usageBar((used / max) * 100, used >= max ? "info" : "ok")}
              </div>
              <div class="adm-inv-actions">
                ${st.active ? `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.copyInvite('${esc(url)}', '${esc(inv.code)}')">Kopyala</button><button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.shareInvite('${esc(url)}', '${esc(inv.code)}')">Paylaş</button>` : ""}
                ${inv.is_active ? `<button type="button" class="btn btn-sm adm-btn-danger" data-on-click="window.GarminAdmin.revokeInvite('${esc(inv.id)}')">İptal et</button>` : ""}
              </div>
            </div>`;
          })
          .join("")
      : `<div class="adm-empty">${ic("ticket")}<div><strong>${_state.inviteFilter === "active" ? "Aktif davet yok" : "Geçmiş davet yok"}</strong><p>${_state.inviteFilter === "active" ? "Yukarıdaki formdan yeni bir davet linki üretebilirsin." : "Kullanılan veya iptal edilen kodlar burada listelenir."}</p></div></div>`;

    const form = `
      <form class="adm-inv-form" data-on-submit="window.GarminAdmin.createInvite(event)">
        <div class="field">
          <label for="adm-inv-label">Etiket</label>
          <input id="adm-inv-label" type="text" placeholder="Örn. Eşim - Garmin" maxlength="60" />
        </div>
        <div class="field">
          <label for="adm-inv-tier">Paket</label>
          <select id="adm-inv-tier">
            <option value="free">Temel</option>
            <option value="plus">Plus</option>
            <option value="pro" selected>Pro</option>
          </select>
        </div>
        <div class="field">
          <label for="adm-inv-uses">Kullanım limiti</label>
          <select id="adm-inv-uses">
            <option value="1" selected>1 kişi</option>
            <option value="3">3 kişi</option>
            <option value="10">10 kişi</option>
          </select>
        </div>
        <div class="field">
          <label for="adm-inv-exp">Geçerlilik</label>
          <select id="adm-inv-exp">
            <option value="">Süresiz</option>
            <option value="7" selected>7 gün</option>
            <option value="30">30 gün</option>
          </select>
        </div>
        <label class="adm-check">
          <input id="adm-inv-gemini" type="checkbox" checked />
          <span>Sistem AI havuzunu kullanabilsin</span>
        </label>
        <button type="submit" class="btn btn-primary" id="btn-adm-create-inv">Davet linki üret</button>
      </form>
      <div id="adm-last-invite-box" class="admin-last-invite hidden"></div>`;

    const seg = `<div class="adm-seg-ctl" role="tablist">
      <button type="button" class="${_state.inviteFilter === "active" ? "is-active" : ""}" data-on-click="window.GarminAdmin.setInviteFilter('active')">Aktif <span>${activeList.length}</span></button>
      <button type="button" class="${_state.inviteFilter === "past" ? "is-active" : ""}" data-on-click="window.GarminAdmin.setInviteFilter('past')">Geçmiş <span>${pastList.length}</span></button>
    </div>`;

    return (
      section("Yeni davet", "Link açıldığında seçtiğin paketle kolay kayıt ekranı gelir", form) +
      section("Davet kodları", "Kullanım durumu ve paylaşım", `<div class="adm-invs">${rows}</div>`, seg)
    );
  }
  function setInviteFilter(f) {
    _state.inviteFilter = f === "past" ? "past" : "active";
    renderView();
  }

  /* ---------- Görünüm: Veritabanı ---------- */
  function humanCron(expr) {
    const p = String(expr || "").trim().split(/\s+/);
    if (p.length !== 5) return expr;
    const [mi, hr, dom, mon, dow] = p;
    const toTr = (h, m) => {
      const hh = (Number(h) + 3) % 24;
      return `${String(hh).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    };
    const days = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
    let m;
    if ((m = mi.match(/^\*\/(\d+)$/)) && hr === "*" && dom === "*" && mon === "*" && dow === "*") return `Her ${m[1]} dakikada`;
    if (/^\d+$/.test(mi) && hr === "*" && dom === "*" && dow === "*") return `Her saat :${mi.padStart(2, "0")}`;
    if (/^\d+$/.test(mi) && /^\d+$/.test(hr)) {
      const t = toTr(hr, mi);
      if (dom === "*" && mon === "*" && dow === "*") return `Her gün ${t}`;
      if (dom === "*" && mon === "*" && /^\d$/.test(dow)) return `Her ${days[Number(dow) % 7]} ${t}`;
      if (/^\d+$/.test(dom) && mon === "*" && dow === "*") return `Ayın ${dom}. günü ${t}`;
    }
    return expr;
  }

  function viewDatabase() {
    const h = _state.db;
    const refreshBtn = `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.refreshDb()" ${_state.dbLoading ? "disabled" : ""}>${_state.dbLoading ? "Yükleniyor…" : "Yenile"}</button><a class="btn btn-sm" href="${DASHBOARD_URL}" target="_blank" rel="noopener">Supabase ${ic("external", "adm-ic sm")}</a>`;
    if (!h) {
      return section(
        "Veritabanı durumu",
        "",
        _state.dbErr
          ? `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Durum alınamadı</strong><p>${esc(_state.dbErr)}</p></div></div>`
          : `<div class="adm-skel adm-skel-block"></div>`,
        refreshBtn
      );
    }
    const db = h.database || {};
    const conn = h.connections || {};
    const stg = h.storage || {};
    const auth = h.auth || {};
    const net = h.net || {};
    const ai = h.ai_usage || {};

    // 1) Kota kartları
    const dbPct = (Number(db.size_bytes) / PLAN.db_bytes) * 100;
    const stPct = (Number(stg.bytes) / PLAN.storage_bytes) * 100;
    const connPct = conn.max ? (conn.total / conn.max) * 100 : 0;
    const mauPct = (Number(auth.signins_30d || 0) / PLAN.mau) * 100;
    const quota = (label, used, limit, pct, sub, warn = 70, crit = 90) => {
      const lvl = levelFor(pct, warn, crit);
      return `<div class="adm-quota">
        <div class="adm-quota-head"><span>${label}</span><span class="adm-quota-pct is-${lvl} mono">${fmtPct(pct, pct < 10 ? 1 : 0)}</span></div>
        <strong class="mono">${used} <small>/ ${limit}</small></strong>
        ${usageBar(pct, lvl)}
        <span class="adm-quota-sub">${sub}</span>
      </div>`;
    };
    const quotas = `<div class="adm-quotas">
      ${quota("Veritabanı alanı", fmtBytes(db.size_bytes), "500 MB", dbPct, `PostgreSQL ${esc(db.version || "")} · ${(h.tables || []).length} tablo`)}
      ${quota("Dosya depolama", fmtBytes(stg.bytes), "1 GB", stPct, `${fmtNum(stg.buckets)} bucket · ${fmtNum(stg.objects)} nesne`)}
      ${quota("Bağlantılar", fmtNum(conn.total), fmtNum(conn.max), connPct, `${fmtNum(conn.active)} aktif · ${fmtNum(conn.idle)} boşta`, 75, 90)}
      ${quota("Aylık aktif kullanıcı", fmtNum(auth.signins_30d), "50.000", mauPct, `${fmtNum(auth.sessions)} açık oturum`)}
    </div>
    <p class="adm-note">${ic("alert", "adm-ic sm")}<span>Ağ çıkışı (egress, ${PLAN.egress_label}) ve Edge Function çağrı kotası (${PLAN.edge_invocations_label}/ay) SQL ile ölçülemez; güncel değerleri <a href="${DASHBOARD_URL}/usage" target="_blank" rel="noopener">Supabase Usage</a> sayfasında görebilirsin.</span></p>`;

    // 2) Sağlık kontrolleri
    const checks = dbChecks();
    const checksCard = section("Sağlık kontrolleri", "Otomatik eşik denetimi", issueList(checks, "Tüm kontroller başarılı — kota, bağlantı, önbellek ve zamanlayıcılar normal."));

    // 3) Performans
    const totalTx = Number(db.xact_commit || 0) + Number(db.xact_rollback || 0);
    const statsDays = db.stats_reset ? Math.max(1, (Date.now() - new Date(db.stats_reset).getTime()) / 86400000) : null;
    const connByRole = Array.isArray(conn.by_role) && conn.by_role.length
      ? `<div class="adm-tags-row" style="margin-top:10px;"><span class="adm-muted" style="font-size:11.5px;align-self:center;">Bağlantı dağılımı:</span>${conn.by_role.map((r) => `<span class="adm-tag mono">${esc(r.role)} · ${fmtNum(r.count)}</span>`).join("")}</div>`
      : "";
    const perf = `<div class="adm-metrics">
      <div><span>Önbellek isabeti</span><strong class="mono">${fmtPct(db.cache_hit_ratio, 2)}</strong></div>
      <div><span>İndeks isabeti</span><strong class="mono">${fmtPct(db.index_hit_ratio, 2)}</strong></div>
      <div><span>Yanıt süresi</span><strong class="mono">${_state.dbLatency != null ? `${_state.dbLatency} ms` : "--"}</strong></div>
      <div><span>Çalışma süresi</span><strong class="mono">${esc(fmtDuration(db.started_at))}</strong></div>
      <div><span>İşlem (commit)</span><strong class="mono">${fmtCompact(db.xact_commit)}</strong></div>
      <div><span>Geri alınan</span><strong class="mono">${fmtNum(db.xact_rollback)} <small>${totalTx ? fmtPct((db.xact_rollback / totalTx) * 100, 2) : ""}</small></strong></div>
      <div><span>Deadlock</span><strong class="mono">${fmtNum(db.deadlocks)}</strong></div>
      <div><span>Geçici dosya</span><strong class="mono">${fmtBytes(db.temp_bytes)}</strong></div>
    </div>
    ${connByRole}
    <p class="adm-foot-note mono">Kümülatif sayaçlar ${esc(fmtDateShort(db.stats_reset))} tarihinden beri${statsDays ? ` (~${fmtCompact(Math.round(totalTx / statsDays))} işlem/gün)` : ""}</p>`;
    const perfCard = section("Performans", "PostgreSQL istatistikleri", perf);

    // 4) Trafik
    const days = Array.isArray(h.sync_daily) ? h.sync_daily : [];
    const maxDay = Math.max(1, ...days.map((d) => Number(d.ok || 0) + Number(d.skip || 0) + Number(d.err || 0)));
    const totals = days.reduce((a, d) => ({ ok: a.ok + Number(d.ok || 0), skip: a.skip + Number(d.skip || 0), err: a.err + Number(d.err || 0) }), { ok: 0, skip: 0, err: 0 });
    const chart = `<div class="adm-chart" role="img" aria-label="Son 14 gün senkron trafiği">
      ${days
        .map((d) => {
          const ok = Number(d.ok || 0), sk = Number(d.skip || 0), er = Number(d.err || 0);
          const tot = ok + sk + er;
          const label = String(d.day).slice(8, 10);
          return `<div class="adm-chart-col" title="${esc(d.day)} · ${ok} başarılı, ${sk} atlandı, ${er} hata">
            <div class="adm-chart-stack" style="height:${(tot / maxDay) * 100}%">
              ${er ? `<span class="is-err" style="flex:${er}"></span>` : ""}${sk ? `<span class="is-skip" style="flex:${sk}"></span>` : ""}${ok ? `<span class="is-ok" style="flex:${ok}"></span>` : ""}
            </div>
            <span class="adm-chart-x mono">${label}</span>
          </div>`;
        })
        .join("")}
    </div>
    <div class="adm-legend"><span><i class="is-ok"></i>Başarılı ${fmtNum(totals.ok)}</span><span><i class="is-skip"></i>Atlandı (gece) ${fmtNum(totals.skip)}</span><span><i class="is-err"></i>Hata ${fmtNum(totals.err)}</span></div>`;

    const netTotal = Number(net.total || 0);
    const netWindow = net.oldest ? `son ${fmtRel(net.oldest).replace(" önce", "")}` : "pencere yok";
    const traffic = `<div class="adm-metrics">
      <div><span>Edge çağrısı (pg_net)</span><strong class="mono">${fmtNum(netTotal)}</strong><em>${esc(netWindow)}</em></div>
      <div><span>Zaman aşımı / hata</span><strong class="mono${Number(net.timeouts || 0) + Number(net.server_err || 0) > 0 ? " is-warn" : ""}">${fmtNum(Number(net.timeouts || 0) + Number(net.server_err || 0))}</strong><em>${netTotal ? fmtPct(((Number(net.timeouts || 0) + Number(net.server_err || 0)) / netTotal) * 100, 0) : "--"}</em></div>
      <div><span>Giriş (24 sa / 7 g)</span><strong class="mono">${fmtNum(auth.signins_24h)} / ${fmtNum(auth.signins_7d)}</strong></div>
      <div><span>Token yenileme (24 sa)</span><strong class="mono">${fmtNum(auth.refresh_tokens_24h)}</strong></div>
      <div><span>AI isteği (bugün / 7 g)</span><strong class="mono">${fmtNum(ai.today)} / ${fmtNum(ai.last_7d)}</strong></div>
      <div><span>Satır okuma</span><strong class="mono">${fmtCompact(db.tup_fetched)}</strong></div>
      <div><span>Satır yazma</span><strong class="mono">${fmtCompact(Number(db.tup_inserted || 0) + Number(db.tup_updated || 0))}</strong></div>
      <div><span>Satır silme</span><strong class="mono">${fmtCompact(db.tup_deleted)}</strong></div>
    </div>`;

    const jobs = Array.isArray(h.sync_jobs_24h) ? h.sync_jobs_24h : [];
    const jobsTable = jobs.length
      ? `<div class="adm-table-wrap"><table class="adm-table">
          <thead><tr><th>İş tipi (24 sa)</th><th class="num">Toplam</th><th class="num">Atlandı</th><th class="num">Hata</th><th class="num">Son</th></tr></thead>
          <tbody>${jobs
            .map((j) => `<tr><td class="mono">${esc(j.job)}</td><td class="num mono">${fmtNum(j.total)}</td><td class="num mono">${fmtNum(j.skip)}</td><td class="num mono${Number(j.err) ? " is-crit" : ""}">${fmtNum(j.err)}</td><td class="num">${esc(fmtRel(j.last_at))}</td></tr>`)
            .join("")}</tbody></table></div>`
      : "";
    const aiActs = (ai.by_action || []).length
      ? `<div class="adm-tags-row">${ai.by_action.map((a) => `<span class="adm-tag mono">${esc(a.action)} · ${fmtNum(a.count)}</span>`).join("")}</div>`
      : "";
    const trafficCard = section("Trafik", "Senkron, API ve kimlik doğrulama hareketi", `<h4 class="adm-sub-h">Senkron trafiği · son 14 gün</h4>${chart}${traffic}${jobsTable}${aiActs ? `<h4 class="adm-sub-h">AI kullanımı · son 7 gün</h4>${aiActs}` : ""}`);

    // 5) Tablolar
    const tables = Array.isArray(h.tables) ? h.tables : [];
    const maxT = Math.max(1, ...tables.map((t) => Number(t.total_bytes || 0)));
    const shown = _state.showAllTables ? tables : tables.slice(0, 8);
    const tablesHtml = `<div class="adm-table-wrap"><table class="adm-table">
      <thead><tr><th>Tablo</th><th class="num">Satır</th><th>Boyut</th><th class="num">İndeks</th><th class="num">Ölü satır</th><th class="num">Son vacuum</th></tr></thead>
      <tbody>${shown
        .map((t) => {
          const live = Number(t.rows || 0), dead = Number(t.dead_rows || 0);
          const deadPct = live + dead ? (dead / (live + dead)) * 100 : 0;
          return `<tr>
            <td class="mono">${esc(t.name)}</td>
            <td class="num mono">${fmtNum(live)}</td>
            <td><div class="adm-cell-bar"><span class="mono">${fmtBytes(t.total_bytes)}</span><div class="adm-bar sm"><span class="adm-bar-fill is-ok" style="width:${(Number(t.total_bytes) / maxT) * 100}%"></span></div></div></td>
            <td class="num mono">${fmtBytes(t.index_bytes)}</td>
            <td class="num mono${deadPct > 20 && dead > 500 ? " is-warn" : ""}">${fmtNum(dead)}</td>
            <td class="num">${esc(t.last_vacuum ? fmtRel(t.last_vacuum) : "—")}</td>
          </tr>`;
        })
        .join("")}</tbody></table></div>
      ${tables.length > 8 ? `<button type="button" class="btn btn-sm adm-more" data-on-click="window.GarminAdmin.toggleTables()">${_state.showAllTables ? "Daha az göster" : `Tüm ${tables.length} tabloyu göster`}</button>` : ""}`;
    const tablesCard = section("Tablolar", `public şeması · en büyükten küçüğe`, tablesHtml);

    // 6) Zamanlayıcılar (salt okunur)
    const cron = Array.isArray(h.cron) ? h.cron : [];
    const cronHtml = cron.length
      ? `<ul class="adm-cron">${cron
          .map((c) => {
            const lvl = !c.active ? "muted" : cronFailing(c) ? "crit" : c.last_status === "succeeded" ? "ok" : "warn";
            return `<li>
              <span class="adm-issue-dot is-${lvl}"></span>
              <div class="adm-cron-copy"><strong class="mono">${esc(c.name)}</strong><span>${esc(humanCron(c.schedule))} · <span class="mono">${esc(c.schedule)}</span></span></div>
              <div class="adm-cron-stats"><span>Son: ${esc(fmtRel(c.last_start))}${c.last_ms != null ? ` · ${fmtNum(c.last_ms)} ms` : ""}</span><span class="mono">${fmtNum(c.runs_24h)} çalışma${Number(c.fails_24h) ? ` · <b${cronFailing(c) ? ' class="is-crit"' : ""}>${c.fails_24h} hata</b>` : ""}</span></div>
            </li>`;
          })
          .join("")}</ul>`
      : `<p class="adm-muted">Zamanlayıcı bulunamadı.</p>`;
    const cronCard = section("Zamanlayıcılar", "pg_cron · salt okunur, son 24 saat", cronHtml);

    // 7) Yavaş sorgular
    const slow = Array.isArray(h.slow_queries) ? h.slow_queries : [];
    const slowHtml = slow.length
      ? `<ul class="adm-slow">${slow
          .map((q) => {
            const totMs = Number(q.total_ms || 0);
            const totTxt = totMs >= 1000 ? `${(totMs / 1000).toFixed(1).replace(".", ",")} sn` : `${Math.round(totMs)} ms`;
            return `<li><code>${esc(q.query)}</code><div class="adm-slow-stats mono"><span>${fmtNum(q.calls)} çağrı</span><span>ort. ${String(q.mean_ms).replace(".", ",")} ms</span><span>toplam ${totTxt}</span></div></li>`;
          })
          .join("")}</ul>`
      : `<p class="adm-muted">pg_stat_statements verisi yok.</p>`;
    const slowCard = section("En maliyetli sorgular", "Toplam çalışma süresine göre (pg_stat_statements)", slowHtml);

    return `
      ${section("Kota kullanımı", `Supabase ${PLAN.label} plan · oluşturuldu ${esc(fmtDateShort(h.generated_at))}`, quotas, refreshBtn)}
      <div class="adm-grid-2">${checksCard}${perfCard}</div>
      ${trafficCard}
      ${tablesCard}
      <div class="adm-grid-2">${cronCard}${slowCard}</div>`;
  }
  function toggleTables() {
    _state.showAllTables = !_state.showAllTables;
    renderView();
  }

  /* ---------- Görünüm: Sistem ---------- */
  function viewSystem() {
    const data = _state.overview || {};
    const cfg = data.app_release?.config || {};
    const latest = data.app_release?.latest || null;
    const swVer = window.__VITALARC_SW_VERSION || null;
    const info = `<div class="adm-metrics">
      <div><span>GitHub son APK</span><strong class="mono">${esc(latest?.latest_version_name ? `v${latest.latest_version_name}` : "Yayın yok")}</strong><em>${esc(latest?.latest_version_code ? `Kod ${latest.latest_version_code}` : "")}</em></div>
      <div><span>Zorunlu minimum</span><strong class="mono">${Number(cfg.min_required_version_code || 0) > 0 ? esc(cfg.min_required_version_name || `Kod ${cfg.min_required_version_code}`) : "Kapalı"}</strong><em>${Number(cfg.min_required_version_code || 0) > 0 ? `Kod ${esc(cfg.min_required_version_code)}` : "Yalnızca öneri banner'ı"}</em></div>
      ${swVer ? `<div><span>Web önbellek sürümü</span><strong class="mono">${esc(swVer)}</strong></div>` : ""}
    </div>`;
    const form = `${info}
      <form class="st-form-2col adm-release-form" data-on-submit="window.GarminAdmin.saveAppReleaseConfig(event)">
        <div class="field">
          <label for="adm-min-ver-code">Zorunlu minimum version code</label>
          <input id="adm-min-ver-code" type="number" min="0" max="999999" value="${esc(cfg.min_required_version_code ?? 0)}" />
          <small class="st-field-hint">0 = zorunlu güncelleme kapalı</small>
        </div>
        <div class="field">
          <label for="adm-min-ver-name">Minimum sürüm etiketi</label>
          <input id="adm-min-ver-name" type="text" placeholder="Örn. 1.0.28" value="${esc(cfg.min_required_version_name || "")}" />
        </div>
        <div class="field st-col-span-2">
          <label for="adm-force-msg">Zorunlu güncelleme mesajı</label>
          <input id="adm-force-msg" type="text" maxlength="250" placeholder="Güvenlik ve uyumluluk için lütfen uygulamayı en güncel sürüme yükseltin." value="${esc(cfg.force_update_message || "")}" />
        </div>
        <div class="st-col-span-2 st-form-actions">
          <button type="submit" class="btn btn-primary btn-sm" id="btn-adm-save-release">Sürüm kuralını kaydet</button>
          <button type="button" class="btn btn-sm" id="btn-adm-test-update" data-on-click="window.GarminAdmin.testAppUpdateNotif()">Güncelleme bildirimini test et</button>
        </div>
        <small class="st-field-hint st-col-span-2">Test bildirimi yalnızca senin cihazına gider: İndir · Ertele · Atla (telefon ve Garmin saat).</small>
      </form>`;
    const links = `<div class="adm-links">
      <a href="${DASHBOARD_URL}" target="_blank" rel="noopener">${ic("db")}<span>Supabase projesi</span>${ic("external", "adm-ic sm")}</a>
      <a href="${DASHBOARD_URL}/functions" target="_blank" rel="noopener">${ic("cog")}<span>Edge Functions & loglar</span>${ic("external", "adm-ic sm")}</a>
      <a href="${DASHBOARD_URL}/usage" target="_blank" rel="noopener">${ic("grid")}<span>Kullanım & faturalama</span>${ic("external", "adm-ic sm")}</a>
      <a href="https://github.com/testworkteams-png/GarminCoach/releases" target="_blank" rel="noopener">${ic("ticket")}<span>GitHub sürümleri</span>${ic("external", "adm-ic sm")}</a>
    </div>`;
    return (
      section("Android APK güncelleme", "Uygulama içi güncelleyicinin zorunlu sürüm kuralı", form) +
      viewDeviceSources() +
      viewHcDiag() +
      viewLayoutStats() +
      section("Hızlı bağlantılar", "Harici yönetim konsolları", links)
    );
  }

  // v191 — Cihaz kataloğunda karşılığı olmayan tansiyon kaynakları (Health Connect paketi / ekran görüntüsü uygulaması).
  // Yönetici marka + cihaz türü verip tanıtır; tüm kullanıcılarda rozet, grafik, bulgu ve rapor hemen düzelir.
  const DEV_TYPES = [
    ["cuff", "Kol tansiyon aleti"],
    ["wrist", "Bilek tansiyon aleti"],
    ["watch", "Akıllı saat"],
    ["manual", "Elle giriş"],
    ["other", "Diğer"],
  ];
  function viewDeviceSources() {
    if (_state.devSources == null && !_state.devSourcesLoading) loadDeviceSources();
    const list = _state.devSources;
    let body;
    if (_state.devSourcesErr) body = `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Liste alınamadı</strong><p>${esc(_state.devSourcesErr)}</p></div></div>`;
    else if (list == null) body = `<div class="adm-allgood"><span>Yükleniyor…</span></div>`;
    else if (!list.length) body = `<div class="adm-allgood">${ic("check")}<span>Tüm tansiyon kaynakları katalogda tanımlı.</span></div>`;
    else
      body = `<ul class="adm-issues">${list
        .map((x) => {
          const loc = /wrist/.test(String(x.location || "")) ? "wrist" : /arm/.test(String(x.location || "")) ? "cuff" : "cuff";
          return `<li class="adm-issue is-warn adm-devsrc" data-origin="${esc(x.origin_app)}">
            <span class="adm-issue-dot"></span>
            <div class="adm-issue-copy"><strong class="mono">${esc(x.origin_app)}</strong><span>${esc(x.n)} ölçüm · ${esc(x.users)} kullanıcı · son ${esc(fmtShort(x.last_at))}${x.location ? ` · ölçüm yeri: ${esc(x.location)}` : ""}</span></div>
            <div class="adm-devsrc-form">
              <input type="text" class="adm-devsrc-brand" placeholder="Marka (ör. Withings)" maxlength="60" aria-label="Marka" />
              <select class="adm-devsrc-type" aria-label="Cihaz türü">${DEV_TYPES.map(([v, l]) => `<option value="${v}"${v === loc ? " selected" : ""}>${l}</option>`).join("")}</select>
              <button type="button" class="btn btn-sm btn-primary" data-on-click="window.GarminAdmin.addDeviceSource(this)">Tanıt</button>
            </div>
          </li>`;
        })
        .join("")}</ul>`;
    return section(
      "Tanınmayan ölçüm kaynakları",
      "Tansiyon ölçümü gelen ama cihaz kataloğunda olmayan uygulamalar. Marka ve tür verince tüm kullanıcılarda doğru rozetle görünür.",
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadDeviceSources(true)">Yenile</button>`
    );
  }
  // v192 — Health Connect bağlantı kontrolü sonuçları (APK v1.0.39+ kullanıcıların telefonundan, 12 saatte bir).
  function viewHcDiag() {
    if (_state.hcDiag == null && !_state.hcDiagLoading) loadHcDiag();
    const list = _state.hcDiag;
    const A = window.VitalArcHcDiag;
    let body;
    if (_state.hcDiagErr) body = `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Liste alınamadı</strong><p>${esc(_state.hcDiagErr)}</p></div></div>`;
    else if (list == null) body = `<div class="adm-allgood"><span>Yükleniyor…</span></div>`;
    else if (!list.length) body = `<div class="adm-allgood"><span>Henüz kontrol sonucu yok. Kullanıcılar APK v1.0.39'a geçince ilk açılışta gelir.</span></div>`;
    else
      body = `<ul class="adm-issues">${list
        .map((u) => {
          const a = A?.analyze ? A.analyze(u.diag, { gender: u.gender, device_brand: u.device_brand, device_capabilities: null }) : { rows: [], problems: [] };
          const probs = a.problems;
          const opt = a.rows.filter((r) => r.group === "opt" && r.state === "nodata").map((r) => r.label);
          const chips = probs.length
            ? probs.map((r) => `<span class="adm-hcd-chip is-warn">${esc(r.label)}: ${esc(r.state === "perm" ? "izin yok" : r.state === "nodata" ? "HC'de veri yok" : r.state === "notsynced" ? "gelmedi" : "hata")}</span>`).join("")
            : `<span class="adm-hcd-chip is-ok">Temel veriler geliyor</span>`;
          const when = u.at ? new Date(Number(u.at)).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
          return `<li class="adm-issue is-${probs.length ? "warn" : "ok"}">
            <span class="adm-issue-dot"></span>
            <div class="adm-issue-copy"><strong>${esc(u.display_name || "Kullanıcı")}</strong><span>${esc(u.device_brand || "—")} · APK ${esc(u.diag?.apk || u.apk_name || "?")} · kontrol ${esc(when)} · izin ${esc(u.diag?.granted_count ?? "?")}/${esc(u.diag?.total_permissions ?? "?")}${opt.length ? ` · HC'de olmayan isteğe bağlı: ${esc(opt.join(", "))}` : ""}</span>
              <div class="adm-hcd-chips">${chips}</div></div>
            <button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.openUserModal('${esc(u.user_id)}')">Yönet</button>
          </li>`;
        })
        .join("")}</ul>`;
    return section(
      "Health Connect bağlantı durumu",
      "Her kullanıcının telefonundaki veri türü başına izin ve Health Connect'teki veri (son 30 gün). \"HC'de veri yok\": kaynak uygulama Health Connect'e yazmıyor.",
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadHcDiag(true)">Yenile</button>`
    );
  }
  // v194 — Pakete göre YZ kullanımı (son 30 gün, kullanıcının bugünkü etkin paketi). Temel'de istek olmamalı.
  const AI_TIER_LABEL = { free: "Temel", plus: "Plus", pro: "Pro" };
  function viewAiTier() {
    if (_state.aiTier == null && !_state.aiTierLoading) loadAiTier();
    const list = _state.aiTier;
    let body;
    if (_state.aiTierErr) body = `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Liste alınamadı</strong><p>${esc(_state.aiTierErr)}</p></div></div>`;
    else if (list == null) body = `<div class="adm-allgood"><span>Yükleniyor…</span></div>`;
    else {
      const byTier = Object.fromEntries(list.map((r) => [r.tier, r]));
      body = `<ul class="adm-issues">${["free", "plus", "pro"]
        .map((t) => {
          const r = byTier[t] || { members: 0, ai_users: 0, requests: 0, actions: {} };
          const leak = t === "free" && Number(r.requests) > 0;
          const acts = Object.entries(r.actions || {})
            .map(([k, n]) => `<span class="adm-hcd-chip">${esc(k)} · ${esc(n)}</span>`)
            .join("");
          const tone = leak ? "crit" : t === "free" ? "ok" : "info";
          return `<li class="adm-issue is-${tone}">
            <span class="adm-issue-dot"></span>
            <div class="adm-issue-copy"><strong>${esc(AI_TIER_LABEL[t])}</strong><span>${esc(r.members)} üye · ${esc(r.ai_users)} kişi YZ kullandı · ${esc(r.requests)} istek${
              t === "free" ? (leak ? " — Temel pakette YZ isteği olmamalı, incele" : " — YZ kapalı (beklenen)") : ""
            }</span>${acts ? `<div class="adm-hcd-chips">${acts}</div>` : ""}</div>
          </li>`;
        })
        .join("")}</ul>`;
    }
    return section(
      "Yapay zekâ kullanımı (paket bazında)",
      `Son ${_state.aiDays || 30} gün, kullanıcıların bugünkü paketine göre. Temel pakette YZ kapalıdır: ortak havuz da kişisel anahtar da kullanılamaz.`,
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadAiTier(true)">Yenile</button>`
    );
  }
  async function loadAiTier(force) {
    if (!_state.sb || (_state.aiTierLoading && !force)) return;
    _state.aiTierLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_ai_usage_by_tier", { p_days: _state.aiDays || 30 });
      if (error) throw new Error(error.message);
      _state.aiTier = Array.isArray(data) ? data : [];
      _state.aiTierErr = null;
    } catch (e) {
      _state.aiTierErr = String(e?.message || e);
      _state.aiTier = [];
    } finally {
      _state.aiTierLoading = false;
    }
    if (_state.tab === "ai") renderView();
  }

  // v381 — "Geri bildirim" sekmesi: YZ sınıfına göre gruplar. Silme yalnız yönetici onayıyla; saçma işaretliler toplu temizlenir.
  const FB_GROUPS = [
    { id: "fits", title: "Uygun", sub: "Uygulamayla ilgili, anlaşılır", tone: "ok" },
    { id: "unclear", title: "Belirsiz", sub: "İlgili olabilir ama net değil", tone: "info" },
    { id: "pending", title: "Beklemede", sub: "YZ henüz sınıflamadı", tone: "warn" },
    { id: "nonsense", title: "Saçma veya tutarsız", sub: "YZ ya da kural işaretledi; onayınla silinir", tone: "crit" },
  ];
  const FB_KIND = { hata: "Hata", ozellik: "Özellik isteği", tasarim: "Tasarım", veri: "Veri / eşitleme", diger: "Diğer" };
  const FB_FEASIBLE = { yes: "Yapılabilir", partly: "Kısmen yapılabilir", no: "Yapılamaz" };

  async function loadFeedback(force) {
    if (_state.fbLoading && !force) return;
    _state.fbLoading = true;
    try {
      _state.fb = (await callApi({ action: "adminListFeedback" })).items || [];
      _state.fbErr = null;
    } catch (e) {
      _state.fbErr = String(e?.message || e);
      _state.fb = [];
    } finally {
      _state.fbLoading = false;
    }
    if (_state.tab === "feedback") renderView();
  }

  async function fbReclassify(id) {
    try {
      const { item } = await callApi({ action: "adminReclassifyFeedback", feedback_id: id });
      const row = (_state.fb || []).find((r) => r.id === id);
      if (row) Object.assign(row, item);
    } catch (e) {
      VitalArcConfirm({ title: "Sınıflanamadı", body: e?.message || "", action: "Kapat", cancel: "" });
    }
    if (_state.tab === "feedback") renderView();
  }

  async function fbDelete(ids, question) {
    if (!ids.length || !(await VitalArcConfirm({ title: question, action: "Sil", danger: true }))) return;
    try {
      await callApi({ action: "adminDeleteFeedback", feedback_ids: ids });
      _state.fb = (_state.fb || []).filter((r) => !ids.includes(r.id));
    } catch (e) {
      VitalArcConfirm({ title: "Silinemedi", body: e?.message || "", action: "Kapat", cancel: "" });
    }
    if (_state.tab === "feedback") renderView();
  }

  function viewFeedback() {
    if (_state.fb == null && !_state.fbLoading) loadFeedback();
    const refresh = `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadFeedback(true)">Yenile</button>`;
    if (_state.fbErr) return section("Geri bildirimler", "", `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Liste alınamadı</strong><p>${esc(_state.fbErr)}</p></div></div>`, refresh);
    const list = _state.fb;
    if (list == null) return section("Geri bildirimler", "", `<div class="adm-skel adm-skel-block"></div>`, refresh);
    if (!list.length) return section("Geri bildirimler", "Sen → Geri bildirim ekranından gelenler", `<div class="adm-allgood">${ic("check")}<span>Henüz geri bildirim yok.</span></div>`, refresh);
    let first = true;
    return FB_GROUPS.map((g) => {
      const rows = list.filter((r) => r.status === g.id);
      if (!rows.length) return "";
      const lead = first ? refresh : "";
      first = false;
      const items = rows
        .map((r) => {
          const meta = [r.display_name || "Kullanıcı", fmtRel(r.created_at), r.app_version, FB_KIND[r.kind], FB_FEASIBLE[r.feasible]]
            .filter(Boolean)
            .map(esc)
            .join(" · ");
          const id = esc(r.id);
          return `<li class="adm-issue is-${g.tone}">
            <span class="adm-issue-dot"></span>
            <div class="adm-issue-copy">${r.ai_summary ? `<strong>${esc(r.ai_summary)}</strong>` : ""}<span>${meta}</span>
              <p class="adm-fb-body">${esc(r.body)}</p>${r.ai_reason ? `<span>${r.classified_by === "rule" ? "Kural" : "YZ"}: ${esc(r.ai_reason)}</span>` : ""}</div>
            ${g.id === "pending" ? `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.fbReclassify('${id}')">Sınıfla</button>` : ""}
            <button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.fbDeleteOne('${id}')">Sil</button>
          </li>`;
        })
        .join("");
      const purge = g.id === "nonsense" ? `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.fbPurgeFlagged()">İşaretlileri temizle (${rows.length})</button>` : "";
      return section(`${esc(g.title)} · ${rows.length}`, esc(g.sub), `<ul class="adm-issues">${items}</ul>`, purge + lead);
    }).join("");
  }

  // v200 — "Yapay Zekâ" sekmesi: ai_usage_events özetleri (model, özellik, kullanıcı, hata, maliyet) + model fiyatları.
  const AI_FEATURE_LABELS = {
    daily_insight: "Günlük YZ içgörüsü",
    feedback_triage: "Geri bildirim sınıflama",
    daily_coach: "Sabah koç notu",
    workout_analysis: "Antrenman analizi",
    weekly_report: "Haftalık strateji",
    monthly_report: "Aylık rapor",
    age_year_report: "Yeni yaş raporu",
    coach_chat: "Koç sohbeti",
    ecg_comment: "EKG yorumu",
    ecg_ocr: "EKG belge okuma",
    bp_ocr: "Tansiyon görseli okuma",
    scale_analyze: "Vücut analizi yorumu",
    scale_ocr: "Tartı görseli okuma",
    lab_summary: "Tahlil özeti",
    lab_ocr: "Tahlil belgesi okuma",
    med_ocr: "İlaç etiketi okuma",
    ai_test: "Anahtar bağlantı testi",
    pool_selftest: "Havuz sağlayıcı testi (haftalık)",
    coach_other: "Diğer (motor)",
    unknown: "Bilinmeyen",
  };
  const AI_PROVIDER_LABELS = { system: "VitalArc havuzu", gemini: "Gemini (kişisel)", openai: "OpenAI (kişisel)", anthropic: "Claude (kişisel)" };
  const AI_ERROR_LABELS = {
    QUOTA_EXCEEDED: "Kota / kredi doldu",
    INVALID_KEY: "Geçersiz anahtar",
    MODEL_NOT_FOUND: "Model bulunamadı",
    TIMEOUT: "Zaman aşımı",
    EMPTY_OR_BAD_JSON: "Boş / bozuk yanıt",
    PROVIDER_ERROR: "Sağlayıcı hatası",
    UNSUPPORTED_MEDIA: "Desteklenmeyen dosya",
  };
  // v206 — Fiyatlandırma kaldırıldı: sekme yalnız kullanımı gösterir. 90 günden eski ham kayıtlar ai_usage_daily
  // özetine katlanır; uzun aralıklar (365 gün) özetten okunur.
  const AI_DAY_OPTIONS = [7, 30, 90, 365];
  const AI_METRICS = [
    { id: "requests", label: "İstek" },
    { id: "tokens", label: "Token" },
    { id: "errors", label: "Hata" },
  ];
  function fmtDay(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ""));
    return m ? `${m[3]}.${m[2]}` : "--";
  }
  function aiFeatureLabel(k) {
    return AI_FEATURE_LABELS[k] || k || "—";
  }
  function aiErrLabel(k) {
    return AI_ERROR_LABELS[k] || k || "Bilinmeyen";
  }
  // v208 — Deneme özeti ("models/gemini-3.6-flash:HTTP_429:mesaj | …") → "3.6-flash 429 kota doldu… → 3.5-flash-lite …"
  function aiErrDetail(raw) {
    const parts = String(raw || "")
      .split(" | ")
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const m = /^(?:models\/)?(?:gemini-)?([^:]+):(.*)$/.exec(p);
        if (!m) return p.slice(0, 60);
        const rest = m[2].replace(/^HTTP_(\d+):?/, "$1 ").replace(/SKIP_QUOTA_COOLDOWN/, "atlandı (kota beklemesi)").replace(/SKIP_COOLDOWN/, "atlandı (bekleme)");
        return `${m[1]} ${rest.slice(0, 60)}`.trim();
      });
    return parts.length ? ` · ${parts.join(" → ")}` : "";
  }
  function aiDaysBetween(fromIso, toIso) {
    const out = [];
    const d = new Date(`${fromIso}T00:00:00Z`);
    const end = new Date(`${toIso}T00:00:00Z`);
    while (d <= end && out.length < 400) {
      out.push(d.toISOString().slice(0, 10));
      d.setUTCDate(d.getUTCDate() + 1);
    }
    return out;
  }

  function viewAi() {
    if (_state.aiDash == null && !_state.aiDashLoading) loadAiDash();
    const days = _state.aiDays || 30;
    const metric = AI_METRICS.some((m) => m.id === _state.aiMetric) ? _state.aiMetric : "requests";
    const seg = `<div class="adm-seg-ctl" role="tablist">${AI_DAY_OPTIONS.map(
      (d) => `<button type="button" class="${d === days ? "is-active" : ""}" data-adm-ai-days="${d}">${d} gün</button>`
    ).join("")}</div>
      <button type="button" class="btn btn-sm" data-adm-ai-refresh="1">Yenile</button>`;

    if (_state.aiDashErr) {
      return (
        section("Yapay zekâ kullanımı", "", `<div class="adm-empty is-crit">${ic("alert")}<div><strong>Veri alınamadı</strong><p>${esc(_state.aiDashErr)}</p></div></div>`, seg) +
        viewAiTier()
      );
    }
    const D = _state.aiDash;
    if (!D) return section("Yapay zekâ kullanımı", "", `<div class="adm-skel adm-skel-block"></div>`, seg);

    const t = D.totals || {};
    const errRate = Number(t.requests) ? (Number(t.errors) / Number(t.requests)) * 100 : 0;
    const since = D.tracking_since ? `Ölçüm ${fmtDateShort(D.tracking_since)} tarihinde başladı` : "Henüz kayıt yok — ilk YZ çağrısından sonra dolmaya başlar";
    const kpis = `<div class="adm-kpis">
      ${kpi("Toplam istek", fmtNum(t.requests), `Bugün ${fmtNum(t.today_requests)} · 7 gün ${fmtNum(t.last7_requests)}`)}
      ${kpi("Kullanıcı", fmtNum(t.users), `Havuz ${fmtNum(t.pool_requests)} · kişisel anahtar ${fmtNum(t.personal_requests)} istek`)}
      ${kpi("Token", fmtCompact(Number(t.input_tokens || 0) + Number(t.output_tokens || 0)), `Giriş ${fmtCompact(t.input_tokens)} · Çıkış ${fmtCompact(t.output_tokens)} · bugün ${fmtCompact(t.today_tokens)}`)}
      ${kpi("Hata oranı", fmtPct(errRate, 1), `${fmtNum(t.errors)} hata · ort. ${fmtNum(t.avg_latency_ms)} ms`)}
    </div>
    <p class="adm-foot-note">${esc(since)}. Ham kayıt 90 gün tutulur, daha eskisi günlük özete katlanır (${fmtNum(D.raw_rows)} ham · ${fmtNum(D.daily_rows)} özet satırı). Hata ayrıntısı yalnız son 90 günde.</p>`;

    // Günlük trend (tek seri: seçilen ölçü). Model kırılımı ipucunda.
    const daysList = aiDaysBetween(D.from, D.to);
    const byDay = {};
    for (const r of D.daily || []) {
      const k = String(r.d);
      const o = (byDay[k] = byDay[k] || { requests: 0, tokens: 0, errors: 0, models: [] });
      o.errors += Number(r.errors) || 0;
      o.requests += Number(r.requests) || 0;
      o.tokens += Number(r.tokens) || 0;
      o.models.push(r);
    }
    const fmtMetric = (v) => (metric === "tokens" ? fmtCompact(v) : fmtNum(v));
    const max = Math.max(0, ...daysList.map((d) => byDay[d]?.[metric] || 0));
    const bars = daysList
      .map((d) => {
        const o = byDay[d];
        const v = o?.[metric] || 0;
        const h = max > 0 ? Math.max(v > 0 ? 3 : 0, (v / max) * 100) : 0;
        const tip = `${fmtDay(d)} · ${fmtMetric(v)}${
          o ? "\n" + o.models.map((m) => `${m.model}: ${fmtMetric(m[metric])}`).join("\n") : ""
        }`;
        return `<div class="adm-ai-bar" title="${esc(tip)}"><span style="height:${h.toFixed(1)}%"></span></div>`;
      })
      .join("");
    const metricSeg = `<div class="adm-seg-ctl" role="tablist">${AI_METRICS.map(
      (m) => `<button type="button" class="${m.id === metric ? "is-active" : ""}" data-adm-ai-metric="${m.id}">${m.label}</button>`
    ).join("")}</div>`;
    const chart = `<div class="adm-ai-chart-head"><span class="adm-muted">En yüksek gün: <strong class="mono">${fmtMetric(max)}</strong></span>${metricSeg}</div>
      <div class="adm-ai-chart" role="img" aria-label="Günlük ${esc(AI_METRICS.find((m) => m.id === metric)?.label || "")}">${bars}</div>
      <div class="adm-ai-chart-axis mono"><span>${esc(fmtDay(D.from))}</span><span>${esc(fmtDay(D.to))}</span></div>`;

    const table = (head, rows, empty) =>
      rows.length
        ? `<div class="adm-table-wrap"><table class="adm-table"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`
        : `<div class="adm-allgood"><span>${esc(empty)}</span></div>`;

    const totalReq = Math.max(1, Number(t.requests) || 0);
    const modelRows = (D.by_model || []).map((m) => {
      const er = Number(m.requests) ? (Number(m.errors) / Number(m.requests)) * 100 : 0;
      const share = (Number(m.requests) / totalReq) * 100;
      return `<tr>
        <td class="mono">${esc(m.model === "—" ? "— (tüm modeller başarısız)" : m.model)}</td>
        <td>${esc(m.is_personal ? AI_PROVIDER_LABELS[m.provider] || m.provider : "VitalArc havuzu")}</td>
        <td><div class="adm-cell-bar"><span class="mono">${fmtNum(m.requests)}</span>${usageBar(share, "ok")}</div></td>
        <td class="num">${fmtCompact(m.input_tokens)}</td>
        <td class="num">${fmtCompact(m.output_tokens)}</td>
        <td class="num${er >= 20 ? " is-crit" : er >= 5 ? " is-warn" : ""}">${fmtPct(er, 1)}</td>
        <td class="num">${fmtNum(m.avg_latency_ms)} ms</td>
      </tr>`;
    });
    const models = section(
      "Model dağılımı",
      "Hangi model ne kadar kullanıldı · çubuk: isteklerin payı",
      table(
        `<th>Model</th><th>Kaynak</th><th>İstek</th><th class="num">Giriş tok.</th><th class="num">Çıkış tok.</th><th class="num">Hata</th><th class="num">Ort. süre</th>`,
        modelRows,
        "Bu dönemde YZ çağrısı yok."
      )
    );

    const featRows = (D.by_feature || []).map(
      (f) => `<tr>
        <td>${esc(aiFeatureLabel(f.feature))}</td>
        <td class="num">${fmtNum(f.users)}</td>
        <td class="num">${fmtNum(f.requests)}</td>
        <td class="num">${fmtCompact(f.tokens)}</td>
        <td class="num mono">${Number(f.requests) ? fmtCompact(Number(f.tokens) / Number(f.requests)) : "--"}</td>
        <td class="num${Number(f.errors) ? " is-warn" : ""}">${fmtNum(f.errors)}</td>
      </tr>`
    );
    const features = section(
      "Özellik bazında",
      "Hangi YZ özelliği ne kadar kullanılıyor · istek başı token",
      table(
        `<th>Özellik</th><th class="num">Kişi</th><th class="num">İstek</th><th class="num">Token</th><th class="num">İstek başı tok.</th><th class="num">Hata</th>`,
        featRows,
        "Bu dönemde YZ çağrısı yok."
      )
    );

    const userRows = (D.top_users || []).map(
      (u) => `<tr>
        <td><button type="button" class="adm-linkbtn" data-adm-ai-user="${esc(u.user_id)}">${esc(u.display_name || String(u.user_id).slice(0, 8))}</button></td>
        <td>${tierBadge(u.plan_tier)}${u.uses_personal ? ` <span class="adm-tag is-info">kişisel anahtar</span>` : ""}</td>
        <td class="num">${fmtNum(u.requests)}</td>
        <td class="num">${fmtCompact(u.tokens)}</td>
        <td class="num${Number(u.errors) ? " is-warn" : ""}">${fmtNum(u.errors)}</td>
      </tr>`
    );
    const users = section(
      "En çok kullananlar",
      "İlk 10 kullanıcı · istek sayısına göre",
      table(`<th>Kullanıcı</th><th>Paket</th><th class="num">İstek</th><th class="num">Token</th><th class="num">Hata</th>`, userRows, "Bu dönemde YZ kullanan yok.")
    );

    const tierRows = (D.by_tier || [])
      .filter((r) => r.plan_tier === "plus" || r.plan_tier === "pro")
      .map((r) => {
        const per = Number(r.users) ? Number(r.requests) / Number(r.users) : 0;
        const perTok = Number(r.users) ? Number(r.tokens) / Number(r.users) : 0;
        return `<div><span>${esc(tierLabels[r.plan_tier] || r.plan_tier)} · kişi başı istek</span><strong class="mono">${fmtNum(Math.round(per))}</strong><em>${fmtNum(r.users)} kişi · ${fmtNum(r.requests)} istek · kişi başı ${fmtCompact(perTok)} token · ${days} gün</em></div>`;
      })
      .join("");
    const tiers = tierRows
      ? section("Paket bazında kullanım", "YZ kullanan kişi başına ortalama istek ve token", `<div class="adm-metrics">${tierRows}</div>`)
      : "";

    const codes = Object.entries(D.error_codes || {}).sort((a, b) => b[1] - a[1]);
    const codeChips = codes.length
      ? `<div class="adm-tags-row">${codes.map(([k, n]) => `<span class="adm-tag ${k === "QUOTA_EXCEEDED" || k === "INVALID_KEY" ? "is-crit" : "is-warn"}">${esc(aiErrLabel(k))} · ${fmtNum(n)}</span>`).join("")}</div>`
      : "";
    const errItems = (D.errors || []).slice(0, 12).map((e) => ({
      level: e.error_code === "QUOTA_EXCEEDED" && !e.is_personal ? "crit" : "warn",
      title: `${aiErrLabel(e.error_code)} · ${aiFeatureLabel(e.feature)}`,
      sub: `${fmtRel(e.created_at)} · ${e.display_name || "—"} · ${e.is_personal ? AI_PROVIDER_LABELS[e.provider] || e.provider : "VitalArc havuzu"}${e.model ? ` · ${e.model}` : ""}${e.http_status ? ` · HTTP ${e.http_status}` : ""}${aiErrDetail(e.error_detail)}`,
      uid: e.user_id || null,
    }));
    const errors = section(
      "Hata akışı",
      "Son hatalar · havuzda kota dolması kırmızı",
      codeChips + issueList(errItems, "Bu dönemde YZ hatası yok.")
    );

    return section("Yapay zekâ kullanımı", `Son ${days} gün · İstanbul saatiyle`, kpis + chart, seg) + models + features + users + tiers + errors + viewAiTier();
  }

  async function loadAiDash(force) {
    if (!_state.sb || (_state.aiDashLoading && !force)) return;
    _state.aiDashLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_ai_usage_dashboard", { p_days: _state.aiDays || 30 });
      if (error) throw new Error(error.message);
      _state.aiDash = data || {};
      _state.aiDashErr = null;
    } catch (e) {
      _state.aiDashErr = String(e?.message || e);
      _state.aiDash = null;
    } finally {
      _state.aiDashLoading = false;
    }
    if (_state.tab === "ai") renderView();
  }

  document.addEventListener("click", async (ev) => {
    const el = ev.target?.closest?.("[data-adm-ai-days],[data-adm-ai-metric],[data-adm-ai-refresh],[data-adm-ai-user]");
    if (!el || !_state.isAdmin) return;
    if (el.hasAttribute("data-adm-ai-days")) {
      const d = Number(el.getAttribute("data-adm-ai-days"));
      if (!AI_DAY_OPTIONS.includes(d)) return;
      _state.aiDays = d;
      _state.aiDash = null;
      renderView();
      loadAiDash(true);
      loadAiTier(true);
    } else if (el.hasAttribute("data-adm-ai-metric")) {
      const m = el.getAttribute("data-adm-ai-metric");
      if (!AI_METRICS.some((x) => x.id === m)) return;
      _state.aiMetric = m;
      renderView();
    } else if (el.hasAttribute("data-adm-ai-refresh")) {
      loadAiDash(true);
      loadAiTier(true);
    } else if (el.hasAttribute("data-adm-ai-user")) {
      openUserModal(el.getAttribute("data-adm-ai-user"));
    }
  });

  // v231 — "Ana sayfamı düzenle" betadan çıktı (v230): beta anahtarı kaldırıldı; yalnız tüm kullanıcıların kayıtlı
  // ana sayfa düzenlerinden özet istatistik kalır (hangi kart gizleniyor / küçültülüyor).
  function viewLayoutStats() {
    if (_state.layoutStats === undefined && !_state.layoutStatsLoading) loadLayoutStats();
    const st = _state.layoutStats;
    let body;
    if (_state.layoutStatsErr) body = `<div class="adm-empty is-crit">${ic("alert")}<div><strong>İstatistik alınamadı</strong><p>${esc(_state.layoutStatsErr)}</p></div></div>`;
    else if (!st) body = `<div class="adm-allgood"><span>Yükleniyor…</span></div>`;
    else {
      const NAME = { readiness: "Hazırlık", steps: "3 adım", finding: "Bulgu", goal: "Hedefim", biometrics: "Biyometri", widgets: "Kısayollar", cycle: "Döngü", immunity: "Bağışıklık", weather: "Hava", lab: "Grafikler" };
      const PRESET = { simple: "Sade", athlete: "Sporcu", health: "Sağlık takibi", all: "Hepsi", "kişisel": "Kişisel" };
      const chips = (obj, map, tone) =>
        Object.entries(obj || {})
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => `<span class="adm-hcd-chip${tone ? ` is-${tone}` : ""}">${esc(map[k] || k)} · ${esc(n)}</span>`)
          .join("") || `<span class="adm-hcd-chip">—</span>`;
      body = `<div class="adm-beta-stats"><strong>Kişisel düzen</strong> <span>${esc(st.with_layout)}/${esc(st.users)} kullanıcı kendi düzenini kaydetti</span>
        <div class="adm-beta-stat-row"><em>Gizlenen</em><div class="adm-hcd-chips">${chips(st.hidden, NAME, "warn")}</div></div>
        <div class="adm-beta-stat-row"><em>Küçültülen</em><div class="adm-hcd-chips">${chips(st.small, NAME)}</div></div>
        <div class="adm-beta-stat-row"><em>Büyütülen</em><div class="adm-hcd-chips">${chips(st.large, NAME)}</div></div>
        <div class="adm-beta-stat-row"><em>Hazır düzen</em><div class="adm-hcd-chips">${chips(st.presets, PRESET)}</div></div>
      </div>`;
    }
    return section(
      "Ana sayfa düzeni",
      "Kullanıcıların ana sayfada hangi kartları gizlediği, küçülttüğü ya da büyüttüğü.",
      body,
      `<button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadLayoutStats(true)">Yenile</button>`
    );
  }
  async function loadLayoutStats(force) {
    if (!_state.sb || (_state.layoutStatsLoading && !force)) return;
    _state.layoutStatsLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_home_layout_stats");
      if (error) throw new Error(error.message);
      _state.layoutStats = data || null;
      _state.layoutStatsErr = null;
    } catch (e) {
      _state.layoutStatsErr = String(e?.message || e);
      _state.layoutStats = null;
    } finally {
      _state.layoutStatsLoading = false;
    }
    if (_state.tab === "system") renderView();
  }

  async function loadHcDiag(force) {
    if (!_state.sb || (_state.hcDiagLoading && !force)) return;
    _state.hcDiagLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_hc_diagnostics");
      if (error) throw new Error(error.message);
      _state.hcDiag = Array.isArray(data) ? data : [];
      _state.hcDiagErr = null;
    } catch (e) {
      _state.hcDiagErr = String(e?.message || e);
      _state.hcDiag = [];
    } finally {
      _state.hcDiagLoading = false;
    }
    if (_state.tab === "system") renderView();
  }

  function fmtShort(iso) {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
  }
  async function loadDeviceSources(force) {
    if (!_state.sb || (_state.devSourcesLoading && !force)) return;
    _state.devSourcesLoading = true;
    try {
      const { data, error } = await _state.sb.rpc("admin_unknown_device_sources");
      if (error) throw new Error(error.message);
      _state.devSources = Array.isArray(data) ? data : [];
      _state.devSourcesErr = null;
    } catch (e) {
      _state.devSourcesErr = String(e?.message || e);
      _state.devSources = [];
    } finally {
      _state.devSourcesLoading = false;
    }
    if (_state.tab === "system") renderView();
  }
  async function addDeviceSource(btn) {
    const row = btn?.closest?.(".adm-devsrc");
    if (!row || !_state.sb) return;
    const origin = row.getAttribute("data-origin") || "";
    const brand = String(row.querySelector(".adm-devsrc-brand")?.value || "").trim();
    const type = String(row.querySelector(".adm-devsrc-type")?.value || "other");
    if (!brand) {
      window.showToast?.("Marka adını yaz.");
      return;
    }
    btn.disabled = true;
    try {
      const { error } = await _state.sb.rpc("admin_upsert_device_source", {
        p_match_key: origin.toLowerCase(),
        p_brand: brand,
        p_device_type: type,
        p_writes_hc: !/\.screenshot$/.test(origin),
        p_hc_hint: null,
      });
      if (error) throw new Error(error.message);
      window.showToast?.(`${brand} kataloğa eklendi.`);
      try {
        localStorage.removeItem("vitalarc_dev_catalog_v1");
      } catch (_) {}
      await loadDeviceSources(true);
    } catch (e) {
      btn.disabled = false;
      window.showToast?.(`Hata: ${e.message}`);
    }
  }

  /* ---------- Aksiyonlar ---------- */
  async function createInvite(ev) {
    ev.preventDefault();
    const label = document.getElementById("adm-inv-label")?.value?.trim() || "";
    const maxUses = Number(document.getElementById("adm-inv-uses")?.value || 1);
    const assignedTier = document.getElementById("adm-inv-tier")?.value || "free";
    const expDays = document.getElementById("adm-inv-exp")?.value || "";
    const allowSys = Boolean(document.getElementById("adm-inv-gemini")?.checked);
    const btn = document.getElementById("btn-adm-create-inv");
    if (btn) btn.disabled = true;
    try {
      const data = await callApi({
        action: "adminCreateInvite",
        label,
        max_uses: maxUses,
        assigned_tier: assignedTier,
        allow_system_gemini: allowSys,
        expires_days: expDays,
      });
      _state.inviteFilter = "active";
      await loadOverview();
      const box = document.getElementById("adm-last-invite-box");
      if (box && data.invite_url) {
        box.classList.remove("hidden");
        box.innerHTML = `
          <div><strong>Davet linki hazır · ${esc(data.invite.code)}</strong></div>
          <div class="mono admin-invite-url">${esc(data.invite_url)}</div>
          <div class="adm-inv-actions">
            <button type="button" class="btn btn-primary btn-sm" data-on-click="window.GarminAdmin.copyInvite('${esc(data.invite_url)}', '${esc(data.invite.code)}')">Linki kopyala</button>
            <button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.shareInvite('${esc(data.invite_url)}', '${esc(data.invite.code)}')">WhatsApp / Paylaş</button>
          </div>`;
      }
      window.showToast?.(`Davet kodu üretildi: ${data.invite?.code}`);
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function revokeInvite(inviteId) {
    if (!(await VitalArcConfirm({ title: "Davet kodu iptal edilsin mi?", body: "Link artık çalışmayacak.", action: "Kodu iptal et", danger: true }))) return;
    try {
      await callApi({ action: "adminRevokeInvite", invite_id: inviteId });
      await loadOverview();
      window.showToast?.("Davet kodu iptal edildi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    }
  }

  async function copyInvite(url, code) {
    try {
      await navigator.clipboard.writeText(url);
      window.showToast?.(`Davet linki kopyalandı (${code})`);
    } catch (_) {
      VitalArcConfirm({ title: "Davet linkini kopyalayın", action: "Kapat", cancel: "", input: { value: url, readonly: true } });
    }
  }

  async function shareInvite(url, code) {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "VitalArc Davetiyesi",
          text: `Uygulamaya kayıt olmak için bu davet linkini kullanabilirsin (Kod: ${code}):`,
          url,
        });
        return;
      } catch (_) {}
    }
    copyInvite(url, code);
  }

  let betaRequest = 0;
  async function betaControl(user, next) {
    const row = document.getElementById("adm-fresh-row");
    const status = document.getElementById("adm-fresh-status");
    const btn = document.getElementById("adm-fresh-toggle");
    const request = ++betaRequest;
    const uid = user.user_id;
    row.hidden = !_state.isAdmin;
    if (row.hidden) return;
    btn.disabled = true;
    btn.onclick = null;
    if (uid === OWNER_UUID) {
      status.textContent = "Sahip hesabında her zaman açık.";
      btn.textContent = "Açık";
      return;
    }
    btn.textContent = "Bekle";
    status.textContent = next == null ? "Yetki kontrol ediliyor…" : "Kaydediliyor…";
    const current = () => request === betaRequest && _state.isAdmin && user === _state.editingUser;
    try {
      if (next != null) {
        const result = await _state.sb.rpc("admin_set_feature_flag", { p_user_id:uid, p_flag:"fresh_beta", p_on:next });
        if (result.error) throw result.error;
        // v374 — Kullanıcıya haber ver (açılınca kısa bildirim, kapanınca yalnız kutuda); hata yönetimi akışı durdurmaz.
        callApi({ action: "adminNotifyBeta", target_user_id: uid }).catch(() => {});
        if (!current()) return;
      }
      const {data,error} = await _state.sb.rpc("admin_feature_flags");
      if (!current()) return;
      const target = data?.find(r => r.user_id === uid);
      if (error || !target) throw new Error("Yetki doğrulanamadı");
      const on = target.feature_flags?.fresh_beta === true;
      if (next != null && on !== next) throw new Error("Değişiklik doğrulanamadı");
      status.textContent = (on ? "Açık" : "Kapalı") + " · Web ve Android. Ayrı kaydedilir. Yeni erişim bir sonraki oturumda etkinleşir.";
      btn.textContent = on ? "Betayı kapat" : "Betayı aç";
      btn.onclick = () => betaControl(user, !on);
    } catch (_) {
      if (!current()) return;
      status.textContent = "Erişim doğrulanamadı. Durumu tekrar oku.";
      btn.textContent = "Yenile";
      btn.onclick = () => betaControl(user);
    }
    btn.disabled = false;
  }

  function openUserModal(uid) {
    const user = getUsers().find((u) => u.user_id === uid);
    if (!user) return;
    _state.editingUser = user;
    betaControl(user);
    const modal = document.getElementById("admin-user-modal");
    if (!modal) return;
    document.getElementById("adm-edit-uid").value = user.user_id;
    document.getElementById("adm-edit-title").textContent = `${user.display_name} (${user.email || ""})`;
    document.getElementById("adm-edit-name").value = user.display_name || "";
    document.getElementById("adm-edit-gender").value = user.gender || "unspecified";
    document.getElementById("adm-edit-focus").value = user.focus_mode || "sport";
    document.getElementById("adm-edit-brand").value = user.device_brand || "garmin";
    document.getElementById("adm-edit-model").value = user.device_model || "";
    const tierEl = document.getElementById("adm-edit-tier");
    if (tierEl) tierEl.value = user.plan_tier || "free";
    const expEl = document.getElementById("adm-edit-plan-expires");
    if (expEl) {
      // v165 — Geçmiş tarih seçilemez (mobil tarih seçicide doğum tarihi seçilip plan anında düşüyordu).
      expEl.min = todayIstanbul();
      expEl.value = user.plan_expires_at ? String(user.plan_expires_at).slice(0, 10) : "";
    }
    document.getElementById("adm-edit-active").checked = Boolean(user.is_active);
    document.getElementById("adm-edit-sys-gemini").checked = Boolean(user.allow_system_gemini);
    document.getElementById("adm-edit-adaptive").checked = Boolean(user.adaptive_baselines);
    document.getElementById("adm-edit-garmin-key").value = "";
    document.getElementById("adm-edit-gemini-key").value = "";
    const gHint = document.getElementById("adm-edit-garmin-hint");
    if (gHint) {
      gHint.textContent = user.has_garmin_key
        ? `Mevcut anahtar: ${user.garmin_key_hint || "Kayıtlı"} · Durum: ${statusLabels[user.connection_status] || user.connection_status}`
        : "Henüz Garmin anahtarı girilmemiş — aşağıdan uzaktan tanımlayıp eşitleyebilirsin.";
    }
    modal.classList.remove("hidden");
    loadUserDebug(user.user_id);
  }

  // v266 — Kullanıcı teşhisi. Veri türü başına zincir: VitalArc izni → Health Connect'te kayıt → VitalArc veritabanında
  // son 30 günde dolu gün. Zincirin koptuğu adım tek satırlık tanı olarak yazılır. Ham sağlık değeri gösterilmez.
  const DBG_TYPES = [
    ["sleep", "Uyku", "core"],
    ["heart_rate", "Nabız", "core"],
    ["resting_hr", "Dinlenik nabız", "core"],
    ["steps", "Adım", "core"],
    ["exercise", "Antrenman", "core"],
    ["hrv", "HRV", "watch", "hrv"],
    ["spo2", "SpO₂", "watch", "spo2"],
    ["respiration", "Solunum", "watch", "respiration"],
    ["vo2max", "VO₂ maks", "watch", "vo2_max"],
    ["skin_temp", "Cilt ısısı", "watch", "skin_temp"],
    ["blood_pressure", "Tansiyon", "opt"],
    ["weight", "Kilo", "opt"],
    ["body_fat", "Yağ oranı", "opt"],
    ["menstruation", "Regl", "opt"],
    ["ecg", "EKG", "opt"],
    ["hydration", "Su", "opt"],
  ];

  // "2026-12-09 19:14:20.442+00" ve "2026-12-11" biçimlerini Safari dahil güvenle çözer.
  function dbgTs(s) {
    if (!s) return null;
    const t = String(s).replace(" ", "T");
    const ms = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T12:00:00+03:00` : t.replace(/(T.*[+-]\d{2})$/, "$1:00"));
    return Number.isFinite(ms) ? ms : null;
  }
  function dbgDaysAgo(s) {
    const ms = dbgTs(s);
    return ms == null ? null : Math.floor((Date.now() - ms) / 86400000);
  }
  function dbgSrc(list) {
    const A = window.VitalArcHC?.sourceLabel;
    return (Array.isArray(list) ? list : []).map((p) => {
      const l = A ? A(p) : p;
      return l && l !== p ? l : p === "manual" ? "Elle" : p;
    });
  }

  // Dönen: { tone: ok|warn|crit|muted, text }
  function dbgDiagnose(key, group, cov, t, hasDiag, brand, capOff) {
    const days = Number(cov?.days30) || 0;
    if (hasDiag && t && !t.granted) {
      if (capOff && !(t.count > 0) && !days) return { tone: "muted", text: "Saat bu veriyi sağlamıyor" };
      return {
        tone: group === "opt" ? "warn" : "crit",
        text: days > 0 ? "İzin kaldırılmış (eskiden geliyordu)" : "İzin verilmemiş",
      };
    }
    if (days > 0) {
      const ago = dbgDaysAgo(cov.last_at);
      if (group === "core" && key !== "exercise" && ago != null && ago >= 3) return { tone: "warn", text: `${ago} gündür gelmiyor` };
      return { tone: "ok", text: "Geliyor" };
    }
    if (capOff && !(t?.count > 0)) return { tone: "muted", text: "Saat bu veriyi sağlamıyor" };
    if (hasDiag && t) {
      if (t.error) return { tone: "warn", text: `Okuma hatası: ${t.error}` };
      if (!t.granted) return { tone: group === "opt" ? "warn" : "crit", text: "İzin verilmemiş" };
      if (t.count > 0) return { tone: "crit", text: "Health Connect'te var, VitalArc'a gelmedi → eşitleme" };
      if (group === "opt") return { tone: "muted", text: "Kullanmıyor (Health Connect'te de yok)" };
      return { tone: "warn", text: "Kaynak uygulama Health Connect'e yazmıyor / saat ölçmüyor" };
    }
    if (group === "opt") return { tone: "muted", text: cov?.last_at ? "30 gündür yok" : "Hiç kayıt yok" };
    if (brand !== "garmin" && !hasDiag) return { tone: "warn", text: "Veri yok · telefon kontrolü hiç gelmedi" };
    return { tone: group === "core" ? "warn" : "muted", text: cov?.last_at ? "30 gündür gelmiyor" : "Hiç gelmedi" };
  }

  async function loadUserDebug(uid) {
    _state.userDebug = { uid, data: null, err: null, loading: true };
    renderUserDebug();
    try {
      const { data, error } = await _state.sb.rpc("admin_user_debug", { p_user_id: uid });
      if (_state.userDebug?.uid !== uid) return;
      if (error) throw error;
      _state.userDebug = { uid, data: data || {}, err: null, loading: false };
    } catch (e) {
      if (_state.userDebug?.uid !== uid) return;
      _state.userDebug = { uid, data: null, err: e?.message || String(e), loading: false };
    }
    renderUserDebug();
  }

  function renderUserDebug() {
    const el = document.getElementById("adm-user-debug");
    const st = _state.userDebug;
    if (!el || !st) return;
    const head = (sub) => `<div class="adm-dbg-head"><div><strong>Teşhis</strong><span>${sub}</span></div>
      <button type="button" class="btn btn-sm" data-on-click="window.GarminAdmin.loadUserDebug('${esc(st.uid)}')"${st.loading ? " disabled" : ""}>${st.loading ? "Yükleniyor…" : "Yenile"}</button></div>`;
    if (st.loading && !st.data) return void (el.innerHTML = head("İzin → Health Connect → VitalArc zinciri"));
    if (st.err) return void (el.innerHTML = `${head("Alınamadı")}<div class="adm-urow-err">${ic("alert")}<span>${esc(st.err)}</span></div>`);
    const d = st.data || {};
    const cl = d.client || {};
    const ci = cl.client_info || {};
    const apk = cl.client_info_apk || {};
    const diag = d.hc_diagnostics || null;
    const types = diag?.types || {};
    const integ = d.integration || {};
    const brand = String(cl.device_brand || "").toLowerCase();
    const female = String(cl.gender || "").toLowerCase() === "female";
    const covMap = Object.fromEntries((d.coverage || []).map((c) => [c.key, c]));
    const accScope = diag?.scope === "accessory";
    const accKinds = Array.isArray(diag?.kinds) ? diag.kinds : ["blood_pressure", "body"];
    const accKeys = [...(accKinds.includes("blood_pressure") ? ["blood_pressure"] : []), ...(accKinds.includes("body") ? ["weight", "body_fat"] : [])];

    // 1) Veri zinciri
    const rows = DBG_TYPES.filter(([k]) => k !== "menstruation" || female || covMap[k]?.last_at || types[k]?.count > 0).map(([k, label, group, cap]) => {
      const c = covMap[k] || {};
      const t = accScope && !accKeys.includes(k) ? null : types[k];
      const dx = dbgDiagnose(k, group, c, t, Boolean(diag), brand, Boolean(cap) && (cl.device_capabilities || {})[cap] === false);
      const perm = !diag || !t ? `<span class="adm-dbg-na">—</span>` : t.granted ? `<span class="adm-dbg-yes">✓</span>` : `<span class="adm-dbg-no">✗</span>`;
      const hc = !diag || !t || !t.granted ? `<span class="adm-dbg-na">—</span>` : `${esc(t.count || 0)}${t.more ? "+" : ""}`;
      const ago = dbgDaysAgo(c.last_at);
      const db = c.last_at ? `${esc(c.days30 || 0)}/30 · ${ago != null && ago <= 0 ? "bugün" : `${esc(ago)} g önce`}` : `<span class="adm-dbg-na">hiç</span>`;
      const hcSrc = t?.origins ? dbgSrc(Object.keys(t.origins)) : [];
      const src = [...new Set([...dbgSrc(c.sources), ...hcSrc])].join(", ");
      return `<tr class="is-${dx.tone}"><th scope="row">${esc(label)}</th><td>${perm}</td><td>${hc}</td><td>${db}</td>
        <td class="adm-dbg-dx">${esc(dx.text)}${src ? `<small>${esc(src)}</small>` : ""}</td></tr>`;
    });
    const probN = rows.filter((r) => /class="is-(crit|warn)"/.test(r)).length;

    // 2) Telefon / istemci
    const webV = ci.web || "";
    const curV = window.__VITALARC_SW_VERSION || "";
    const webOld = webV && curV && Number(String(webV).replace(/\D/g, "")) < Number(String(curV).replace(/\D/g, ""));
    const upd = ci.update || {};
    const pushOn = (d.push || []).filter((p) => p.enabled).length;
    const facts = [
      ["Platform", ci.platform === "android_apk" ? `Android APK ${apk.apk_name || ci.apk_name || "?"}` : ci.platform || "—"],
      ["Web sürümü", webV ? `${webV}${webOld ? ` (güncel ${curV})` : ""}` : "—", webOld ? "warn" : ""],
      ["Telefon", [ci.device?.model, ci.device?.os].filter(Boolean).join(" · ") || "—"],
      ["Saat", [cl.device_brand, cl.device_model].filter(Boolean).join(" · ") || "—"],
      ["Son açılış", fmtRel(cl.last_app_open_at)],
      ["Sessiz güncelleme", upd.last_at ? `${upd.silent ? "açık" : "kapalı"} · ${upd.last_msg || upd.last_status} · ${fmtRel(upd.last_at)}` : "—"],
      ["HC izinleri", diag ? `${diag.granted_count ?? "?"}/${diag.total_permissions ?? "?"} · arka plan ${diag.background_granted ? "✓" : "✗"} · geçmiş ${diag.history_granted ? "✓" : "✗"}` : "kontrol yok", diag && (!diag.background_granted || !diag.history_granted) ? "warn" : ""],
      ["HC kontrolü", diag?.at ? `${fmtRel(new Date(Number(diag.at)).toISOString())} · APK ${diag.apk || "?"}` : "—"],
      ["Bildirim", `${pushOn ? `${pushOn} cihaz kayıtlı` : "kayıtlı cihaz yok"} · sabah özeti ${cl.daily_notification_enabled === false ? "kapalı" : "açık"}`, pushOn ? "" : "warn"],
      ["Konum", `${cl.location_source || "—"} · arka plan ${cl.bg_location_enabled ? "açık" : "kapalı"}`],
      ["Bağlantı", `${statusLabels[integ.connection_status] || integ.connection_status || "—"}${integ.auto_sync_last_full_at ? ` · tam eşitleme ${fmtRel(integ.auto_sync_last_full_at)}` : ""}${integ.garmin_last_device_sync_at ? ` · saat eşitlemesi ${fmtRel(integ.garmin_last_device_sync_at)}` : ""}`, integ.connection_status === "ERROR" ? "crit" : ""],
    ];
    // v267 — Android sistem izinleri (client_info.sys; APK v1.0.57+ tam, eski APK'da pil + konum)
    const sys = apk.sys || ci.sys || null;
    const BUCKET = { 5: "Etkin", 10: "Çalışma kümesi", 20: "Sık", 30: "Seyrek", 40: "Kısıtlı", 45: "Kısıtlı", 50: "Hiç" };
    const yn = (v, okTxt, noTxt, badTone = "warn") => (v == null ? null : v ? [okTxt, "ok"] : [noTxt, badTone]);
    const sysRows = sys
      ? [
          ["Bildirimler", yn(sys.notif, "Açık", "Kapalı", "crit")],
          ["Tam zamanlı alarm", yn(sys.exact_alarm, "İzinli", "İzin yok · hatırlatmalar gecikir")],
          ["Pil optimizasyonu", yn(sys.battery_unrestricted, "Kısıtlamasız", "Optimize · arka plan ertelenir")],
          ["Arka plan kısıtı", sys.bg_restricted == null ? null : sys.bg_restricted ? ["Kısıtlı · eşitleme çalışmaz", "crit"] : ["Yok", "ok"]],
          ["Uygulama grubu", sys.standby_bucket == null ? null : [`${BUCKET[sys.standby_bucket] || sys.standby_bucket}`, sys.standby_bucket >= 30 ? "warn" : "ok"]],
          ["Veri tasarrufu", sys.data_saver == null ? null : sys.data_saver ? ["Açık · arka planda veri yok", "warn"] : ["Kapalı", "ok"]],
          ["Güç tasarrufu", sys.power_save == null ? null : sys.power_save ? ["Açık", "warn"] : ["Kapalı", "ok"]],
          ["Konum", sys.loc_fg == null ? null : sys.loc_fg ? [`İzinli${sys.loc_precise ? " · hassas" : " · yaklaşık"}`, "ok"] : ["İzin yok", "muted"]],
          ["Arka plan konum", yn(sys.loc_bg, "İzinli", "İzin yok", "muted")],
          ["Bilinmeyen kaynak", yn(sys.install_unknown, "İzinli", "İzin yok", "muted")],
        ].filter((r) => r[1])
      : [];
    const sysProb = sysRows.filter((r) => r[1][1] === "warn" || r[1][1] === "crit").length;
    const sysHtml = sys
      ? `<div class="adm-dbg-sys"><div class="adm-dbg-sub">Android sistem izinleri${sys.src === "legacy" ? " · eski APK, yalnız pil ve konum (v1.0.57+ tam)" : sys.sdk ? ` · API ${esc(sys.sdk)}${sys.maker ? ` · ${esc(sys.maker)}` : ""}` : ""}</div>
          <dl class="adm-dbg-facts">${sysRows.map(([k, [v, tone]]) => `<div class="is-${tone}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div>`
      : ci.platform === "android_apk" || apk.platform === "android_apk"
      ? `<div class="adm-dbg-sub">Android sistem izinleri · henüz bilgi gelmedi (uygulama bir kez açılınca gelir)</div>`
      : "";
    const errs = [integ.last_error && `Bağlantı: ${integ.last_error}`, integ.ai_last_error && `Kişisel YZ: ${integ.ai_last_error}`].filter(Boolean);

    // 3) Eşitleme kayıtları ve YZ hataları
    const syncTone = (s) => (s === "OK" ? "ok" : /^SKIPPED|CANCELLED/.test(s) ? "muted" : "crit");
    const sync = (d.sync || [])
      .map((l) => {
        const det = l.details ? JSON.stringify(l.details) : "";
        return `<li class="is-${syncTone(l.status)}"><span class="mono">${esc(fmtDateShort(l.created_at))}</span><strong>${esc(l.job_type)}</strong><span>${esc(l.status)}</span>${det && det !== "{}" ? `<code>${esc(det.length > 240 ? `${det.slice(0, 240)}…` : det)}</code>` : ""}</li>`;
      })
      .join("");
    const ai = (d.ai_errors || [])
      .map((e) => `<li class="is-crit"><span class="mono">${esc(fmtDateShort(e.created_at))}</span><strong>${esc(aiFeatureLabel(e.feature))}</strong><span>${esc([e.provider, e.error_code, e.http_status].filter(Boolean).join(" · "))}</span>${e.error_detail ? `<code>${esc(String(e.error_detail).slice(0, 240))}</code>` : ""}</li>`)
      .join("");

    const headTxt = [probN ? `${probN} veri türünde sorun` : "Veri zinciri sağlam", sysProb ? `${sysProb} sistem izni uyarısı` : ""].filter(Boolean).join(" · ");
    el.innerHTML = `${head(headTxt)}
      ${errs.map((t) => `<div class="adm-urow-err">${ic("alert")}<span>${esc(t)}</span></div>`).join("")}
      <div class="adm-dbg-scroll"><table class="adm-dbg-table">
        <thead><tr><th>Veri</th><th title="VitalArc'ın Health Connect okuma izni">İzin</th><th title="Son 30 günde Health Connect'teki kayıt">HC</th><th title="VitalArc veritabanı: son 30 günde dolu gün · son kayıt">VitalArc</th><th>Tanı · kaynak</th></tr></thead>
        <tbody>${rows.join("")}</tbody></table></div>
      ${sysHtml}
      <dl class="adm-dbg-facts">${facts.map(([k, v, tone]) => `<div class="${tone ? `is-${tone}` : ""}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <details class="adm-dbg-more"${Number(d.sync_fail_7d) ? " open" : ""}><summary>Son eşitlemeler (${esc((d.sync || []).length)})${Number(d.sync_fail_7d) ? ` · 7 günde ${esc(d.sync_fail_7d)} hata` : ""}</summary><ul class="adm-dbg-log">${sync || "<li>Kayıt yok</li>"}</ul></details>
      ${ai ? `<details class="adm-dbg-more"><summary>YZ hataları (${esc((d.ai_errors || []).length)})</summary><ul class="adm-dbg-log">${ai}</ul></details>` : ""}`;
  }

  function closeUserModal() {
    betaRequest++;
    const toggle = document.getElementById("adm-fresh-toggle");
    if (toggle) toggle.onclick = null;
    document.getElementById("admin-user-modal")?.classList.add("hidden");
  }

  async function saveUserProfile(ev) {
    ev?.preventDefault?.();
    const target_user_id = document.getElementById("adm-edit-uid")?.value;
    if (!target_user_id) return;
    const tierVal = document.getElementById("adm-edit-tier")?.value || "free";
    const expVal = document.getElementById("adm-edit-plan-expires")?.value?.trim() || "";
    if (tierVal !== "free" && expVal && expVal < todayIstanbul()) {
      window.showToast?.(`Plan bitiş tarihi (${expVal}) geçmişte — bu kullanıcı hemen Temel plana düşer. Bugünden sonraki bir tarih seç ya da süresiz için alanı boş bırak.`);
      document.getElementById("adm-edit-plan-expires")?.focus?.();
      return;
    }
    try {
      await callApi({
        action: "adminUpdateUser",
        target_user_id,
        display_name: document.getElementById("adm-edit-name")?.value?.trim(),
        gender: document.getElementById("adm-edit-gender")?.value,
        focus_mode: document.getElementById("adm-edit-focus")?.value,
        device_brand: document.getElementById("adm-edit-brand")?.value,
        device_model: document.getElementById("adm-edit-model")?.value?.trim(),
        plan_tier: document.getElementById("adm-edit-tier")?.value || "free",
        plan_expires_at: document.getElementById("adm-edit-plan-expires")?.value?.trim() || "",
        is_active: Boolean(document.getElementById("adm-edit-active")?.checked),
        allow_system_gemini: Boolean(document.getElementById("adm-edit-sys-gemini")?.checked),
        adaptive_baselines: Boolean(document.getElementById("adm-edit-adaptive")?.checked),
      });
      closeUserModal();
      await loadOverview();
      window.showToast?.("Kullanıcı profili güncellendi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    }
  }

  async function saveUserGarmin(ev) {
    ev?.preventDefault?.();
    const target_user_id = document.getElementById("adm-edit-uid")?.value;
    const garmin_api_key = document.getElementById("adm-edit-garmin-key")?.value?.trim();
    const gemini_raw = document.getElementById("adm-edit-gemini-key")?.value;
    if (!target_user_id || !garmin_api_key) {
      window.showToast?.("Lütfen Garmin API anahtarı girin.");
      return;
    }
    const btn = document.getElementById("btn-adm-save-garmin");
    if (btn) btn.disabled = true;
    try {
      const payload = {
        action: "adminSetUserIntegration",
        target_user_id,
        garmin_api_key,
        allow_system_gemini: Boolean(document.getElementById("adm-edit-sys-gemini")?.checked),
        sync_now: true,
      };
      if (gemini_raw !== undefined && gemini_raw.trim().length > 0) payload.gemini_api_key = gemini_raw.trim();
      await callApi(payload);
      closeUserModal();
      await loadOverview();
      window.showToast?.("Kullanıcının Garmin saati uzaktan bağlandı ve senkronize edildi!");
    } catch (err) {
      window.showToast?.(`Bağlantı hatası: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function saveAppReleaseConfig(ev) {
    ev?.preventDefault?.();
    const minCode = Number(document.getElementById("adm-min-ver-code")?.value || 0);
    const minName = document.getElementById("adm-min-ver-name")?.value?.trim() || "";
    const forceMsg = document.getElementById("adm-force-msg")?.value?.trim() || "";
    const btn = document.getElementById("btn-adm-save-release");
    if (btn) btn.disabled = true;
    try {
      await callApi({
        action: "adminUpdateAppReleaseConfig",
        min_required_version_code: minCode,
        min_required_version_name: minName,
        force_update_message: forceMsg,
      });
      await loadOverview();
      window.showToast?.("Android APK sürüm kuralı güncellendi.");
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function testAppUpdateNotif() {
    const btn = document.getElementById("btn-adm-test-update");
    if (btn) btn.disabled = true;
    try {
      const res = await callApi({ action: "adminTestAppUpdate" });
      const st = res?.push_status;
      window.showToast?.(
        st === "SENT"
          ? "Test güncelleme bildirimi gönderildi. Telefonu ve saati kontrol et."
          : "Bildirim kaydedildi ama cihaza iletilemedi (push kaydı yok veya başarısız)."
      );
    } catch (err) {
      window.showToast?.(`Hata: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  window.GarminAdmin = {
    initForUser,
    loadOverview,
    refreshDb,
    switchTab,
    setUserQuery,
    setUserFilter,
    setInviteFilter,
    toggleTables,
    createInvite,
    revokeInvite,
    copyInvite,
    shareInvite,
    openUserModal,
    closeUserModal,
    issueResetCode,
    copyResetCode,
    cancelReset,
    requestLocation,
    toggleFlags,
    saveUserProfile,
    saveUserGarmin,
    saveAppReleaseConfig,
    testAppUpdateNotif,
    loadDeviceSources,
    addDeviceSource,
    loadHcDiag,
    loadUserDebug,
    loadAiTier,
    loadFeedback,
    fbReclassify,
    fbDeleteOne: (id) => fbDelete([id], "Bu geri bildirim silinsin mi? Geri alınamaz."),
    fbPurgeFlagged: () => {
      const ids = (_state.fb || []).filter((r) => r.status === "nonsense").map((r) => r.id);
      fbDelete(ids, `YZ'nin saçma veya tutarsız işaretlediği ${ids.length} geri bildirim silinsin mi? Geri alınamaz.`);
    },
    loadAiDash,
    loadLayoutStats,
    loadFunnel,
    loadGoals,
    isAdmin: () => _state.isAdmin,
  };
})();
