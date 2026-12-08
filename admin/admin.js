/* v152 — VitalArc yönetim paneli · Unikit arayüz denemesi (/admin/)
   Klasik panel (admin-panel.js, ana uygulamadaki "Yönetim" sekmesi) DEĞİŞTİRİLMEDİ; bu sayfa ondan bağımsızdır.
   Veri ve aksiyonlar aynı uç noktaları kullanır: garmin-coach-engine (admin* eylemleri) ve admin_db_health RPC.
   Yetki sunucuda denetlenir; buradaki kontrol yalnızca arayüzü gizler.
   Olaylar data-act delegasyonuyla bağlanır; tüm kullanıcı verisi esc() ile kaçışlanır. */
(function () {
  "use strict";

  const SUPABASE_URL = "https://htooqswstuuzslvrgxsx.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_5_1RDXV8unnW9ttkHEA_HQ_n8fJrt4I";
  const ENGINE_URL = `${SUPABASE_URL}/functions/v1/garmin-coach-engine`;
  const OWNER_UUID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";
  const DASHBOARD_URL = "https://supabase.com/dashboard/project/htooqswstuuzslvrgxsx";
  const INVITE_BASE = "https://vitalarc.alidincerozdemir.com/?invite=";
  const REMEMBER_PREF_KEY = "garmincoach_remember_pref_v1";
  const THEME_KEY = "vitalarc-admin-theme";
  const PLAN = { label: "Free", db_bytes: 500 * 1024 * 1024, storage_bytes: 1024 * 1024 * 1024, egress_label: "5 GB", mau: 50000, edge_invocations_label: "500K" };
  const TABS = [
    { id: "overview", label: "Genel Bakış", icon: "grid" },
    { id: "users", label: "Kullanıcılar", icon: "users" },
    { id: "invites", label: "Davetler", icon: "ticket" },
    { id: "database", label: "Veritabanı", icon: "db" },
    { id: "system", label: "Sistem", icon: "cog" },
  ];

  // Ana uygulamayla aynı oturum deposu → aynı tarayıcı/APK'da yeniden giriş gerekmez.
  const authStorageAdapter = {
    getItem(key) {
      try {
        if (localStorage.getItem(REMEMBER_PREF_KEY) === "0") return sessionStorage.getItem(key);
        return localStorage.getItem(key) ?? sessionStorage.getItem(key);
      } catch (_) {
        return null;
      }
    },
    setItem(key, value) {
      try {
        if (localStorage.getItem(REMEMBER_PREF_KEY) === "0") {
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
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { storage: authStorageAdapter } });

  const S = {
    ready: false,
    tab: "overview",
    overview: null,
    overviewErr: null,
    db: null,
    dbErr: null,
    dbLatency: null,
    dbLoading: false,
    loadedAt: null,
    webVer: null,
    userQuery: "",
    userFilter: "all",
    inviteFilter: "active",
    showAllTables: false,
    openFlags: {},
    issuedCodes: {},
    lastInvite: null,
    charts: [],
  };
  const $ = (id) => document.getElementById(id);

  /* ---------- Biçimlendirme ---------- */
  function esc(v) {
    return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  const nf = new Intl.NumberFormat("tr-TR");
  const fmtNum = (n) => (Number.isFinite(Number(n)) ? nf.format(Number(n)) : "--");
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
  const fmtPct = (p, d = 1) => (Number.isFinite(Number(p)) ? `%${Number(p).toFixed(d).replace(".", ",")}` : "--");
  function fmtDateShort(iso) {
    if (!iso) return "--";
    try {
      return new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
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
    const m = Math.round(Math.abs(ms) / 60000);
    let txt;
    if (m < 1) return fut ? "birazdan" : "az önce";
    if (m < 60) txt = `${m} dk`;
    else if (m < 1440) txt = `${Math.round(m / 60)} sa`;
    else if (m < 43200) txt = `${Math.round(m / 1440)} gün`;
    else txt = `${Math.round(m / 43200)} ay`;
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
  function daysUntil(iso) {
    if (!iso) return null;
    const ms = new Date(iso).getTime() - Date.now();
    return Number.isFinite(ms) ? Math.ceil(ms / 86400000) : null;
  }
  const levelFor = (pct, warn = 70, crit = 90) => (!Number.isFinite(pct) ? "ok" : pct >= crit ? "crit" : pct >= warn ? "warn" : "ok");
  function hoursSince(iso) {
    if (!iso) return Infinity;
    const t = new Date(iso).getTime();
    return Number.isFinite(t) ? (Date.now() - t) / 3600000 : Infinity;
  }

  /* ---------- Unikit yapı taşları ---------- */
  const ICONS = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    ticket: '<path d="M3 9a3 3 0 0 0 0 6v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3a3 3 0 0 0 0-6V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M13 5v2M13 11v2M13 17v2"/>',
    db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/><path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    watch: '<rect x="6" y="6" width="12" height="12" rx="3"/><path d="M9 6l1-4h4l1 4M9 18l1 4h4l1-4"/><path d="M12 9.5V12l1.5 1.5"/>',
    pulse: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  };
  const ic = (name, cls = "uk-ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
  const LVL = { ok: "success", warn: "warning", crit: "danger", info: "info", muted: "secondary" };
  const badge = (lvl, txt, extra = "") => `<span class="badge badge-soft-${LVL[lvl] || "secondary"} ${extra}">${esc(txt)}</span>`;
  const tierLabels = { free: "Temel", plus: "Plus", pro: "Pro" };
  const tierLvl = { free: "secondary", plus: "success", pro: "warning" };
  function tierBadge(t) {
    const c = ["free", "plus", "pro"].includes(String(t)) ? String(t) : "free";
    return `<span class="badge badge-soft-${tierLvl[c]}">${tierLabels[c]}</span>`;
  }
  const focusLabels = { sport: "Spor", health: "Sağlık", daily: "Günlük" };
  const statusLabels = { CONNECTED: "Bağlı", ERROR: "Hata", NOT_CONFIGURED: "Kurulum bekliyor" };
  const statusLevel = (s) => (s === "CONNECTED" ? "ok" : s === "ERROR" ? "crit" : "warn");
  function progress(pct, lvl) {
    const w = Math.max(Number.isFinite(pct) ? Math.min(100, pct) : 0, pct > 0 ? 1.5 : 0);
    return `<div class="progress" style="height:6px"><div class="progress-bar bg-${LVL[lvl] || "primary"}" style="width:${w}%"></div></div>`;
  }
  function card(title, sub, body, actions = "", cls = "") {
    return `<div class="card ${cls}">
      <div class="card-header">
        <div class="row align-items-center g-2">
          <div class="col"><h4 class="card-title">${title}</h4>${sub ? `<p class="text-muted mb-0 font-12">${sub}</p>` : ""}</div>
          ${actions ? `<div class="col-auto d-flex flex-wrap gap-1">${actions}</div>` : ""}
        </div>
      </div>
      <div class="card-body">${body}</div>
    </div>`;
  }
  function emptyState(icon, title, text, lvl = "muted") {
    return `<div class="text-center py-4 ${lvl === "crit" ? "text-danger" : "text-muted"}">${ic(icon, "uk-ic lg")}<h6 class="mt-2 mb-1">${esc(title)}</h6><p class="mb-0 font-13">${esc(text)}</p></div>`;
  }

  /* ---------- Türetilmiş veriler (klasik panelle aynı kurallar) ---------- */
  const getUsers = () => (Array.isArray(S.overview?.users) ? S.overview.users : []);
  const getInvites = () => (Array.isArray(S.overview?.invites) ? S.overview.invites : []);
  const getResets = () => (Array.isArray(S.overview?.password_resets) ? S.overview.password_resets : []);
  const lastDataAt = (u) => u.data_health?.last_data_at || u.last_tested_at || u.updated_at || null;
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
  function inviteState(inv) {
    const exhausted = Number(inv.used_count || 0) >= Number(inv.max_uses || 1);
    const expired = inv.expires_at && new Date(inv.expires_at).getTime() < Date.now();
    return { active: Boolean(inv.is_active && !exhausted && !expired), exhausted, expired };
  }
  function getSummary() {
    const users = getUsers();
    const raw = S.overview?.summary || {};
    return {
      total: raw.total_users ?? users.length,
      active: raw.active_users ?? users.filter((u) => u.is_active !== false).length,
      connected: raw.connected_devices ?? users.filter((u) => u.connection_status === "CONNECTED").length,
      invites: raw.active_invites ?? getInvites().filter((i) => inviteState(i).active).length,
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
      if (u.connection_status === "ERROR") out.push({ level: "crit", uid: u.user_id, title: `${name} · saat bağlantı hatası`, sub: u.last_error || "Garmin bağlantısı hata veriyor." });
      else if (u.is_active && u.connection_status === "NOT_CONFIGURED") out.push({ level: "warn", uid: u.user_id, title: `${name} · saat bağlı değil`, sub: "Garmin anahtarı tanımlanmamış; veri akışı yok." });
      else if (u.is_active && u.connection_status === "CONNECTED" && hoursSince(lastDataAt(u)) > 24) out.push({ level: "warn", uid: u.user_id, title: `${name} · 24 saattir veri gelmedi`, sub: `Son veri ${fmtRel(lastDataAt(u))}.` });
      const dh = u.data_health || {};
      if (u.is_active && Number(dh.no_sleep_nights) >= 3) out.push({ level: "warn", uid: u.user_id, title: `${name} · 3 gecedir uyku verisi yok`, sub: "Saat gece takılmıyor olabilir veya uyku senkronu düşüyor." });
      if (u.is_active && Array.isArray(dh.critical_flags_today) && dh.critical_flags_today.length) out.push({ level: "crit", uid: u.user_id, title: `${name} · bugün kritik sağlık işareti`, sub: dh.critical_flags_today.join(" · ") });
      const d = daysUntil(u.plan_expires_at);
      if (d != null && d <= 7) out.push({ level: d < 0 ? "crit" : "warn", uid: u.user_id, title: d < 0 ? `${name} · plan süresi doldu` : `${name} · plan ${d} gün içinde bitiyor`, sub: `${tierLabels[u.plan_tier] || u.plan_tier} plan · bitiş ${String(u.plan_expires_at).slice(0, 10)}` });
      if (!u.is_active) out.push({ level: "info", uid: u.user_id, title: `${name} · pasif hesap`, sub: "Giriş ve zamanlanmış görevler kapalı." });
    }
    for (const r of getResets()) {
      if (r.status === "pending") out.push({ level: "warn", uid: r.user_id, title: `${r.display_name} · şifre sıfırlama bekliyor`, sub: `Talep ${fmtRel(r.requested_at)}. Kullanıcılar bölümünden kod üretin.` });
    }
    const rank = { crit: 0, warn: 1, info: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }
  function dbChecks() {
    const h = S.db;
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
    for (const c of (h.cron || []).filter((c) => Number(c.fails_24h) > 0 || c.last_status === "failed")) {
      out.push({ level: "crit", title: `Zamanlayıcı hatası: ${c.name}`, sub: `Son 24 saatte ${c.fails_24h} başarısız çalıştırma.` });
    }
    const net = h.net || {};
    if (Number(net.total) > 0) {
      const bad = Number(net.timeouts || 0) + Number(net.server_err || 0);
      const badPct = (bad / Number(net.total)) * 100;
      const win = net.oldest ? `son ${fmtRel(net.oldest).replace(" önce", "")}` : "pencere yok";
      if (badPct >= 5) out.push({ level: badPct >= 20 ? "crit" : "warn", title: `Edge Function çağrılarının ${fmtPct(badPct, 0)} zaman aşımı/hata`, sub: `pg_net ${win}: ${net.timeouts || 0} zaman aşımı, ${net.server_err || 0} sunucu hatası.` });
    }
    const syncErr = (h.sync_jobs_24h || []).reduce((a, j) => a + Number(j.err || 0), 0);
    if (syncErr > 0) out.push({ level: "warn", title: `Son 24 saatte ${syncErr} senkron hatası`, sub: "Kullanıcılar bölümünden ilgili bağlantıları kontrol edin." });
    return out;
  }
  function systemStatus() {
    const issues = [...dbChecks(), ...userIssues().filter((i) => i.level !== "info")];
    if (S.dbErr) return { level: "warn", label: "DB durumu alınamadı" };
    if (issues.some((i) => i.level === "crit")) return { level: "crit", label: "Müdahale gerekli" };
    if (issues.length) return { level: "warn", label: `${issues.length} uyarı` };
    return { level: "ok", label: "Tüm sistemler normal" };
  }

  /* ---------- API ---------- */
  async function callApi(payload) {
    const { data } = await sb.auth.getSession();
    const token = data?.session?.access_token;
    const res = await fetch(ENGINE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    });
    let json = {};
    try {
      json = await res.json();
    } catch (_) {}
    if (!res.ok || !json.ok) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  }
  async function fetchDbHealth() {
    const t0 = performance.now();
    const { data, error } = await sb.rpc("admin_db_health");
    S.dbLatency = Math.round(performance.now() - t0);
    if (error) throw new Error(error.message || "Veritabanı durumu alınamadı.");
    return data;
  }
  async function loadWebVersion() {
    try {
      const res = await fetch("../sw.js", { cache: "no-store" });
      const m = (await res.text()).match(/vitalarc-shell-(v\d+)/);
      if (m) S.webVer = m[1];
    } catch (_) {}
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $("uk-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 3200);
  }

  /* ---------- Yükleme ---------- */
  async function loadAll() {
    $("uk-refresh")?.classList.add("is-spinning");
    S.dbLoading = true;
    if (!S.overview) renderView();
    const [ov, db] = await Promise.allSettled([callApi({ action: "adminListOverview" }), fetchDbHealth()]);
    S.dbLoading = false;
    if (ov.status === "fulfilled") {
      S.overview = ov.value;
      S.overviewErr = null;
    } else S.overviewErr = ov.reason?.message || "Bilinmeyen hata";
    if (db.status === "fulfilled") {
      S.db = db.value;
      S.dbErr = null;
    } else S.dbErr = db.reason?.message || "Bilinmeyen hata";
    S.loadedAt = new Date();
    $("uk-refresh")?.classList.remove("is-spinning");
    renderChrome();
    renderView();
  }
  async function refreshDb() {
    S.dbLoading = true;
    renderView();
    try {
      S.db = await fetchDbHealth();
      S.dbErr = null;
    } catch (err) {
      S.dbErr = err.message;
    }
    S.dbLoading = false;
    S.loadedAt = new Date();
    renderChrome();
    renderView();
  }

  /* ---------- Çerçeve: menü, durum, başlık ---------- */
  function renderChrome() {
    const counts = { users: getUsers().length, invites: getInvites().filter((i) => inviteState(i).active).length };
    const checks = dbChecks();
    const dbFlag = S.dbErr ? "warn" : checks.some((c) => c.level === "crit") ? "crit" : checks.length ? "warn" : null;
    $("uk-nav").innerHTML =
      `<li class="menu-label mt-0 text-primary font-12 fw-semibold">Yönetim<br><span class="font-10 text-secondary fw-normal">VitalArc kontrol merkezi</span></li>` +
      TABS.map((t) => {
        const cnt = counts[t.id] != null && S.overview ? `<span class="badge rounded-pill bg-soft-primary">${counts[t.id]}</span>` : "";
        const flag = t.id === "database" && dbFlag ? `<span class="uk-flag is-${dbFlag}" aria-label="Uyarı var"></span>` : "";
        return `<li class="nav-item"><a class="nav-link${t.id === S.tab ? " active" : ""}" href="#${t.id}" data-act="tab" data-arg="${t.id}"${t.id === S.tab ? ' aria-current="page"' : ""}>${ic(t.icon, "menu-icon")}<span>${esc(t.label)}</span>${flag}${cnt}</a></li>`;
      }).join("");
    if (S.overview) {
      const st = systemStatus();
      $("uk-status").innerHTML = `<span class="uk-status-pill badge-soft-${LVL[st.level]}">${esc(st.label)}</span>`;
    }
    const tab = TABS.find((t) => t.id === S.tab);
    $("uk-page-title").textContent = tab.label;
    $("uk-crumb").textContent = tab.label;
    $("uk-updated").textContent = S.loadedAt ? `Güncellendi ${fmtTime(S.loadedAt)}` : "";
    document.title = `${tab.label} · VitalArc Yönetim`;
  }

  function destroyCharts() {
    for (const c of S.charts) {
      try {
        c.destroy();
      } catch (_) {}
    }
    S.charts = [];
  }
  function renderView() {
    destroyCharts();
    const el = $("uk-view");
    if (!S.overview) {
      el.innerHTML = S.overviewErr
        ? card("Yönetim verisi alınamadı", "", `${emptyState("alert", "Bağlantı hatası", S.overviewErr, "crit")}<div class="text-center"><button type="button" class="btn btn-primary btn-sm" data-act="refresh">Tekrar dene</button></div>`)
        : `<div class="uk-loading"><div class="spinner-border text-primary" role="status"></div><span>Yükleniyor…</span></div>`;
      return;
    }
    const map = { overview: viewOverview, users: viewUsers, invites: viewInvites, database: viewDatabase, system: viewSystem };
    el.innerHTML = (map[S.tab] || viewOverview)();
    requestAnimationFrame(drawCharts);
  }

  function switchTab(id, push = true) {
    if (!TABS.some((t) => t.id === id)) id = "overview";
    S.tab = id;
    if (push) {
      try {
        history.replaceState(null, "", `#${id}`);
      } catch (_) {}
    }
    closeMenu();
    renderChrome();
    renderView();
    window.scrollTo({ top: 0 });
  }

  /* ---------- Görünüm: Genel Bakış ---------- */
  function kpiCard(icon, lvl, label, value, sub, extra = "") {
    return `<div class="col-md-6 col-xl-3"><div class="card uk-kpi"><div class="card-body">
      <div class="d-flex align-items-center gap-3">
        <div class="uk-kpi-ic bg-soft-${LVL[lvl]} text-${LVL[lvl]}">${ic(icon, "uk-ic lg")}</div>
        <div class="flex-grow-1 min-w-0">
          <p class="text-muted mb-1 font-13">${label}</p>
          <div class="uk-kpi-val">${value}</div>
        </div>
      </div>
      <p class="text-muted mb-0 mt-2 font-12">${sub}</p>${extra}
    </div></div></div>`;
  }
  function issueList(items, okText) {
    if (!items.length) return `<div class="uk-allgood">${ic("check")}<span>${esc(okText)}</span></div>`;
    return items
      .map(
        (i) => `<div class="uk-list-item">
          <span class="uk-dot-lvl is-${i.level}"></span>
          <div class="uk-grow"><strong>${esc(i.title)}</strong><span>${esc(i.sub || "")}</span></div>
          ${i.uid ? `<button type="button" class="btn btn-soft-primary btn-sm" data-act="open-user" data-arg="${esc(i.uid)}">Yönet</button>` : ""}
        </div>`
      )
      .join("");
  }
  function viewOverview() {
    const s = getSummary();
    const total = Math.max(1, Number(s.total || 0));
    const tb = s.tiers;
    const seg = ["pro", "plus", "free"].map((t) => (Number(tb[t] || 0) ? `<span class="is-${t}" style="flex:${Number(tb[t])}" title="${tierLabels[t]}: ${Number(tb[t])}"></span>` : "")).join("");
    const kpis = `<div class="row">
      ${kpiCard("users", "info", "Toplam kullanıcı", fmtNum(s.total), `Pro ${tb.pro || 0} · Plus ${tb.plus || 0} · Temel ${tb.free || 0}`, `<div class="uk-segbar">${seg}</div>`)}
      ${kpiCard("pulse", "ok", "Aktif hesap", `${fmtNum(s.active)}<small>/${fmtNum(s.total)}</small>`, `Son 7 günde giriş: ${s.signins7d}`)}
      ${kpiCard("watch", "warn", "Bağlı saat", `${fmtNum(s.connected)}<small>/${fmtNum(s.total)}</small>`, `%${Math.round((s.connected / total) * 100)} bağlantı oranı`)}
      ${kpiCard("ticket", "muted", "Aktif davet", fmtNum(s.invites), `${getInvites().length} toplam kod`)}
    </div>`;

    const issues = [...userIssues(), ...dbChecks()];
    const attention = card(
      "Dikkat gerektirenler",
      issues.length ? `${issues.length} kayıt · önce kritik olanlar` : "Bağlantılar, planlar ve veritabanı kontrolleri",
      issueList(issues.slice(0, 8), "Her şey yolunda — bekleyen bir aksiyon yok."),
      issues.length > 8 ? `<span class="badge badge-soft-secondary">+${issues.length - 8}</span>` : ""
    );

    const recent = getUsers()
      .slice()
      .sort((a, b) => new Date(lastAppOpenAt(b) || 0) - new Date(lastAppOpenAt(a) || 0))
      .slice(0, 6);
    const recentHtml = recent.length
      ? recent
          .map(
            (u) => `<div class="uk-list-item">
              <span class="uk-avatar sm">${esc(initials(u.display_name))}</span>
              <div class="uk-grow"><strong>${esc(u.display_name)}</strong><span>Açtı ${esc(fmtRel(lastAppOpenAt(u)))} · Veri ${esc(fmtRel(lastDataAt(u)))}</span></div>
              ${badge(statusLevel(u.connection_status), statusLabels[u.connection_status] || u.connection_status)}
            </div>`
          )
          .join("")
      : `<p class="text-muted mb-0">Henüz kullanıcı yok.</p>`;
    const activity = card("Son aktivite", "Uygulamayı en son açanlar", recentHtml, `<button type="button" class="btn btn-soft-primary btn-sm" data-act="tab" data-arg="users">Tümü</button>`);

    const tierCard = card("Üyelik dağılımı", "Etkin plan segmentleri", `<div class="uk-chart-box sm"><canvas id="uk-chart-tiers" aria-label="Üyelik dağılımı grafiği" role="img"></canvas></div>`);

    let dbBody;
    if (S.db) {
      const h = S.db;
      const dbPct = (Number(h.database?.size_bytes) / PLAN.db_bytes) * 100;
      const conn = h.connections || {};
      const connPct = conn.max ? (conn.total / conn.max) * 100 : 0;
      const sync24 = (h.sync_jobs_24h || []).reduce((a, j) => a + Number(j.total || 0), 0);
      dbBody = `
        <div class="d-flex justify-content-between font-13 mb-1"><span class="text-muted">Veritabanı alanı</span><strong class="uk-mono">${fmtBytes(h.database?.size_bytes)} <small class="text-muted">/ 500 MB</small></strong></div>
        ${progress(dbPct, levelFor(dbPct, 70, 90))}
        <div class="d-flex justify-content-between font-13 mb-1 mt-3"><span class="text-muted">Bağlantılar</span><strong class="uk-mono">${fmtNum(conn.total)} <small class="text-muted">/ ${fmtNum(conn.max)}</small></strong></div>
        ${progress(connPct, levelFor(connPct, 75, 90))}
        <div class="uk-metric-grid mt-3">
          <div><span>Önbellek isabeti</span><strong class="uk-mono">${fmtPct(h.database?.cache_hit_ratio)}</strong></div>
          <div><span>Senkron (24 sa)</span><strong class="uk-mono">${fmtNum(sync24)}</strong></div>
          <div><span>Yanıt süresi</span><strong class="uk-mono">${S.dbLatency != null ? `${S.dbLatency} ms` : "--"}</strong></div>
        </div>`;
    } else {
      dbBody = S.dbErr ? `<p class="text-muted mb-0">DB durumu alınamadı: ${esc(S.dbErr)}</p>` : `<p class="text-muted mb-0">Yükleniyor…</p>`;
    }
    const dbCard = card("Veritabanı özeti", `Supabase ${PLAN.label} plan`, dbBody, `<button type="button" class="btn btn-soft-primary btn-sm" data-act="tab" data-arg="database">Detay</button>`);

    const traffic = S.db && Array.isArray(S.db.sync_daily) && S.db.sync_daily.length
      ? card("Senkron trafiği", "Son 14 gün · başarılı / atlandı / hata", `<div class="uk-chart-box"><canvas id="uk-chart-sync" aria-label="Son 14 gün senkron trafiği" role="img"></canvas></div>`)
      : "";

    return `${kpis}
      <div class="row">
        <div class="col-lg-7">${attention}${traffic}</div>
        <div class="col-lg-5">${tierCard}${dbCard}${activity}</div>
      </div>`;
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
    const q = S.userQuery.trim().toLocaleLowerCase("tr-TR");
    const f = USER_FILTERS.find((x) => x.id === S.userFilter) || USER_FILTERS[0];
    return getUsers().filter((u) => f.fn(u) && (!q || [u.display_name, u.email, u.device_model, u.active_city].some((v) => String(v || "").toLocaleLowerCase("tr-TR").includes(q))));
  }
  const GPS_ERR_LABELS = { denied: "konum izni kapalı", timeout: "GPS zaman aşımı", unavailable: "cihaz konumu alınamadı", unsupported: "tarayıcı GPS desteklemiyor", api_error: "konum gönderilemedi" };
  const LOC_SRC_LABELS = { LIVE_GPS: "Canlı GPS", MANUAL: "Manuel", GARMIN_GPS: "Garmin GPS", DEFAULT: "Varsayılan" };
  function locationCell(u) {
    if (!u.active_city) return `<span class="text-muted">—</span>`;
    const isLive = u.location_source === "LIVE_GPS";
    const src = isLive ? (u.location_live_source === "background" ? "Telefon GPS · arka plan" : "Telefon GPS · uygulama") : LOC_SRC_LABELS[u.location_source] || u.location_source || "";
    const ageMs = isLive && u.location_updated_at ? Date.now() - new Date(u.location_updated_at).getTime() : NaN;
    const stale = isLive && (!Number.isFinite(ageMs) || ageMs > 6 * 3600000);
    const ageCls = !isLive || stale ? "" : ageMs <= 2 * 3600000 ? " is-ok" : "";
    const canRefresh = u.bg_location_enabled && (u.client_info?.platform === "android_apk" || u.client_info_apk?.platform === "android_apk");
    const err = u.location_error && u.location_error.code ? u.location_error : null;
    const errNewer = err && (!u.location_updated_at || new Date(err.at) > new Date(u.location_updated_at));
    const sub = isLive ? `${src} · ${fmtRel(u.location_updated_at)}` : src;
    const reason = stale ? (errNewer ? `Neden: ${GPS_ERR_LABELS[err.code] || err.code} (${fmtRel(err.at)})` : u.bg_location_enabled ? "Neden: telefon arka planda konum göndermedi (izin/pil tasarrufu)" : "Neden: uygulama açılmadı ve arka plan konumu kapalı") : "";
    return `<strong class="${stale ? "uk-stale" : ""}" title="${esc([u.active_city, sub, reason].filter(Boolean).join(" · "))}">${esc(u.active_city)}</strong>
      <span class="uk-sub${stale ? " is-warn" : ageCls}">${esc(stale && errNewer ? `${sub} · ${GPS_ERR_LABELS[err.code] || err.code}` : sub)}</span>
      ${canRefresh ? `<button type="button" class="btn btn-link btn-xs p-0 mt-1" data-act="request-loc" data-arg="${esc(u.user_id)}">Konumu şimdi yenile</button>` : ""}`;
  }
  function phoneDisplayName(model) {
    const m = String(model || "").trim();
    if (!m) return "";
    const up = m.toUpperCase();
    const sfx = { 1: "", 2: "", 6: "+", 8: " Ultra" };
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
  const PLATFORM_LABELS = { android_apk: "APK", pwa: "PWA", browser: "Tarayıcı" };
  const verNum = (v) => {
    const n = Number(String(v || "").replace(/^v/i, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  function clientCell(u) {
    const ci = u.client_info;
    if (!ci || !ci.web) return `<strong class="uk-mono text-muted">—</strong><span class="uk-sub">Sürüm bildirilmedi</span>`;
    const cur = verNum(S.webVer);
    const mine = verNum(ci.web);
    const behind = cur != null && mine != null ? cur - mine : 0;
    const latestApk = String(S.overview?.app_release?.latest?.latest_version_name || "").replace(/^v/i, "");
    const apkOld = ci.platform === "android_apk" && ci.apk_name && latestApk && ci.apk_name.replace(/^v/i, "") !== latestApk;
    const parts = [phoneDisplayName(ci.device?.model) || null, ci.device?.os || null, ci.platform === "android_apk" ? `APK ${ci.apk_name || "?"}${apkOld ? ` (güncel ${latestApk})` : ""}` : PLATFORM_LABELS[ci.platform] || null].filter(Boolean);
    if (ci.at && Date.now() - new Date(ci.at).getTime() > 3 * 86400000) parts.push(`görüldü ${fmtRel(ci.at)}`);
    const apk = ci.platform !== "android_apk" && u.client_info_apk?.platform === "android_apk" ? u.client_info_apk : null;
    const apkOld2 = apk && apk.apk_name && latestApk && apk.apk_name.replace(/^v/i, "") !== latestApk;
    const title = [`Son açılışta web ${ci.web}${cur ? ` (güncel v${cur}${behind > 0 ? `, ${behind} sürüm geride; bir sonraki açılışta otomatik güncellenir` : ""})` : ""}`, ci.device?.model ? `Model kodu ${ci.device.model}` : null, `Bildirim ${fmtDateShort(ci.at)}`].filter(Boolean).join(" · ");
    return `<strong class="uk-mono${behind > 0 ? " uk-stale" : ""}" title="${esc(title)}">${esc(behind > 0 ? `son açılış ${ci.web}` : ci.web)}</strong>
      <span class="uk-sub${apkOld ? " is-warn" : ""}">${esc(parts.join(" · ") || "Cihaz bilinmiyor")}</span>
      ${apk ? `<span class="uk-sub${apkOld2 ? " is-warn" : ""}">${esc([phoneDisplayName(apk.device?.model) || "Telefon", `APK ${apk.apk_name || "?"}${apkOld2 ? ` (güncel ${latestApk})` : ""}`, fmtRel(apk.at)].join(" · "))}</span>` : ""}`;
  }
  function healthTags(u) {
    if (!u.is_active) return "";
    const dh = u.data_health || {};
    const tags = [];
    if (u.connection_status === "CONNECTED" && hoursSince(lastDataAt(u)) > 24) tags.push(badge("warn", "24 saattir veri yok"));
    if (Number(dh.no_sleep_nights) >= 3) tags.push(badge("warn", "3 gecedir uyku yok"));
    else if (Number(dh.no_sleep_nights) >= 1) tags.push(badge("muted", "Dün gece uyku yok"));
    const msgs = Array.isArray(dh.flag_messages_today) && dh.flag_messages_today.length ? dh.flag_messages_today : Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today : [];
    const critN = Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today.length : 0;
    const flagN = Number(dh.red_flags_today) || critN;
    let detail = "";
    if (flagN > 0) {
      const open = Boolean(S.openFlags[u.user_id]);
      tags.push(`<button type="button" class="btn btn-xs btn-soft-${critN ? "danger" : "warning"}" data-act="toggle-flags" data-arg="${esc(u.user_id)}" aria-expanded="${open}">${esc(critN ? `${critN} kritik işaret` : `${flagN} uyarı işareti`)} ${open ? "▴" : "▾"}</button>`);
      if (open) {
        const crit = new Set(Array.isArray(dh.critical_flags_today) ? dh.critical_flags_today : []);
        const items = msgs.length ? msgs.map((m) => `<li class="${crit.has(m) ? "is-crit" : ""}">${esc(m)}</li>`).join("") : "<li>Ayrıntı için sayfayı yenileyin.</li>";
        detail = `<div class="uk-flags-detail"><strong>Bugünkü gece verisi · eşik aşımları</strong><ul>${items}</ul></div>`;
      }
    }
    if (getResets().some((r) => r.user_id === u.user_id && r.status === "pending")) tags.push(badge("warn", "Şifre talebi"));
    return tags.length ? `<div class="uk-tag-row mt-2">${tags.join("")}</div>${detail}` : "";
  }
  function userRows() {
    const list = filteredUsers();
    if (!list.length) return `<tr><td colspan="6">${emptyState("search", "Eşleşen kullanıcı yok", "Arama veya filtreyi değiştirin.")}</td></tr>`;
    return list
      .map((u) => {
        const effTier = u.effective_tier || u.plan_tier || "free";
        const lvl = statusLevel(u.connection_status);
        const aiTxt = u.has_personal_gemini_key ? "Kişisel AI" : u.allow_system_gemini ? "Sistem AI" : "AI kapalı";
        const d = daysUntil(u.plan_expires_at);
        const gSym = u.gender === "female" ? " ♀" : u.gender === "male" ? " ♂" : "";
        const dataStale = hoursSince(lastDataAt(u)) > 24;
        return `<tr class="${u.is_active ? "" : "opacity-50"}">
          <td data-label="Kullanıcı">
            <div class="uk-user-cell">
              <span class="uk-avatar lg">${esc(initials(u.display_name))}<span class="uk-dot uk-dot-lvl is-${lvl}"></span></span>
              <div class="min-w-0"><strong>${esc(u.display_name)}${gSym}</strong> ${tierBadge(effTier)} ${u.role === "admin" ? badge("info", "Admin") : ""} ${!u.is_active ? badge("crit", "Pasif") : ""}
                <small>${esc(u.email || u.user_id)}</small></div>
            </div>
            ${healthTags(u)}
            ${u.last_error ? `<div class="uk-err-line">${ic("alert")} ${esc(u.last_error)}</div>` : ""}
          </td>
          <td data-label="Saat · mod">
            ${badge(lvl, statusLabels[u.connection_status] || u.connection_status)}
            <span class="uk-sub mt-1">${esc(u.device_model || u.device_brand || "Saat")}</span>
            <span class="uk-sub">${esc(focusLabels[u.focus_mode] || "Spor")} · ${esc(aiTxt)}${u.plan_expires_at ? ` · <span class="${d != null && d <= 7 ? "uk-stale" : ""}">bitiş ${esc(String(u.plan_expires_at).slice(0, 10))}</span>` : ""}</span>
          </td>
          <td data-label="Saat verisi · açılış">
            <strong class="${dataStale ? "uk-stale" : ""}" title="Saatten gelen son günlük veri · ${esc(fmtDateShort(lastDataAt(u)))}">${esc(fmtRel(lastDataAt(u)))}</strong>
            <span class="uk-sub" title="Uygulamayı en son kullandığı an · ${esc(fmtDateShort(lastAppOpenAt(u)))}">Açtı ${esc(fmtRel(lastAppOpenAt(u)))}</span>
          </td>
          <td data-label="Konum">${locationCell(u)}</td>
          <td data-label="Uygulama">${clientCell(u)}</td>
          <td class="text-end uk-td-actions"><button type="button" class="btn btn-soft-primary btn-sm" data-act="open-user" data-arg="${esc(u.user_id)}">Yönet</button></td>
        </tr>`;
      })
      .join("");
  }
  function resetBlock() {
    const list = getResets();
    if (!list.length) return "";
    const rows = list
      .map((r) => {
        const issued = S.issuedCodes[r.id];
        const stTxt = r.status === "pending" ? `Talep ${fmtRel(r.requested_at)}` : r.status === "expired" ? "Kodun süresi doldu" : `Kod üretildi ${fmtRel(r.issued_at)}${r.attempts ? ` · ${r.attempts} hatalı deneme` : ""}`;
        return `<div class="uk-list-item flex-wrap">
          <span class="uk-dot-lvl is-${r.status === "pending" ? "warn" : "muted"}"></span>
          <div class="uk-grow"><strong>${esc(r.display_name)}</strong><span class="uk-mono">${esc(r.email || "")} · ${esc(stTxt)}</span></div>
          ${issued ? `<div><span class="uk-sub">Kullanıcıya ilet (30 dk, tek kullanımlık)</span><span class="uk-reset-code">${esc(issued.code)}</span></div>` : ""}
          <div class="d-flex gap-1">
            ${issued ? `<button type="button" class="btn btn-soft-secondary btn-sm" data-act="copy-reset" data-arg="${esc(r.id)}">Kopyala</button>` : ""}
            <button type="button" class="btn btn-primary btn-sm" data-act="issue-reset" data-arg="${esc(r.id)}">${r.status === "pending" ? "Kod üret" : "Yeni kod"}</button>
            <button type="button" class="btn btn-soft-secondary btn-sm" data-act="cancel-reset" data-arg="${esc(r.id)}">Kapat</button>
          </div>
        </div>`;
      })
      .join("");
    return card("Şifre sıfırlama talepleri", "Kod üret ve kullanıcıya güvenli bir kanaldan ilet", rows, "", "border-warning");
  }
  function viewUsers() {
    const users = getUsers();
    const chips = USER_FILTERS.map((f) => {
      const n = users.filter(f.fn).length;
      if (f.id !== "all" && n === 0) return "";
      const on = S.userFilter === f.id;
      return `<button type="button" class="btn btn-sm ${on ? "btn-primary" : "btn-soft-secondary"}" data-act="user-filter" data-arg="${f.id}" aria-pressed="${on}">${esc(f.label)}<span class="badge ${on ? "bg-light text-dark" : "bg-soft-secondary"}">${n}</span></button>`;
    }).join("");
    const body = `
      <div class="uk-toolbar">
        <input type="search" class="form-control form-control-sm" placeholder="İsim, e-posta, cihaz veya şehir ara" value="${esc(S.userQuery)}" data-act="user-search" aria-label="Kullanıcı ara" />
        <div class="uk-chips">${chips}</div>
      </div>
      <div class="table-responsive">
        <table class="table table-hover align-middle mb-0 uk-users-table">
          <thead class="thead-light"><tr><th>Kullanıcı</th><th>Saat · mod</th><th>Veri · açılış</th><th>Konum</th><th>Uygulama</th><th></th></tr></thead>
          <tbody id="uk-user-rows">${userRows()}</tbody>
        </table>
      </div>`;
    return resetBlock() + card("Kayıtlı kullanıcılar", "Saat bağlantısını uzaktan kur, üyelik segmentini ve yetkileri yönet", body);
  }

  /* ---------- Görünüm: Davetler ---------- */
  function viewInvites() {
    const invites = getInvites();
    const activeList = invites.filter((i) => inviteState(i).active);
    const pastList = invites.filter((i) => !inviteState(i).active);
    const list = S.inviteFilter === "active" ? activeList : pastList;
    const rows = list.length
      ? `<div class="table-responsive"><table class="table align-middle mb-0">
          <thead class="thead-light"><tr><th>Kod</th><th>Ayrıntı</th><th style="min-width:110px">Kullanım</th><th class="text-end">İşlem</th></tr></thead>
          <tbody>${list
            .map((inv) => {
              const st = inviteState(inv);
              const url = `${INVITE_BASE}${inv.code}`;
              const used = Number(inv.used_count || 0);
              const max = Number(inv.max_uses || 1);
              const stLabel = st.active ? "Aktif" : st.exhausted ? "Kullanıldı" : st.expired ? "Süresi doldu" : "İptal";
              const stLvl = st.active ? "ok" : st.exhausted ? "info" : "muted";
              return `<tr>
                <td><span class="uk-code">${esc(inv.code)}</span><div class="mt-1">${tierBadge(inv.assigned_tier || "free")} ${badge(stLvl, stLabel)}</div></td>
                <td><span class="font-13">${inv.label ? esc(inv.label) : '<span class="text-muted">Etiketsiz</span>'}</span><span class="uk-sub">${inv.allow_system_gemini ? "Sistem AI" : "BYOK AI"} · ${esc(fmtDateShort(inv.created_at))}${inv.expires_at ? ` · son ${esc(String(inv.expires_at).slice(0, 10))}` : ""}</span></td>
                <td><span class="uk-mono font-13">${used}/${max}</span>${progress((used / max) * 100, used >= max ? "info" : "ok")}</td>
                <td class="text-end"><div class="d-inline-flex flex-wrap gap-1 justify-content-end">
                  ${st.active ? `<button type="button" class="btn btn-soft-primary btn-sm" data-act="copy-invite" data-arg="${esc(url)}" data-code="${esc(inv.code)}">Kopyala</button><button type="button" class="btn btn-soft-success btn-sm" data-act="share-invite" data-arg="${esc(url)}" data-code="${esc(inv.code)}">Paylaş</button>` : ""}
                  ${inv.is_active ? `<button type="button" class="btn btn-soft-danger btn-sm" data-act="revoke-invite" data-arg="${esc(inv.id)}">İptal et</button>` : ""}
                </div></td>
              </tr>`;
            })
            .join("")}</tbody></table></div>`
      : emptyState("ticket", S.inviteFilter === "active" ? "Aktif davet yok" : "Geçmiş davet yok", S.inviteFilter === "active" ? "Soldaki formdan yeni bir davet linki üretebilirsin." : "Kullanılan veya iptal edilen kodlar burada listelenir.");

    const li = S.lastInvite;
    const lastBox = li
      ? `<div class="uk-new-invite mt-3"><strong>Davet linki hazır · <span class="uk-code">${esc(li.code)}</span></strong><span class="uk-mono font-13">${esc(li.url)}</span>
          <div class="d-flex flex-wrap gap-1"><button type="button" class="btn btn-primary btn-sm" data-act="copy-invite" data-arg="${esc(li.url)}" data-code="${esc(li.code)}">Linki kopyala</button><button type="button" class="btn btn-soft-success btn-sm" data-act="share-invite" data-arg="${esc(li.url)}" data-code="${esc(li.code)}">WhatsApp / Paylaş</button></div></div>`
      : "";
    const form = `<form id="uk-invite-form" class="row g-3" autocomplete="off">
        <div class="col-12"><label class="form-label" for="uk-inv-label">Etiket</label><input class="form-control" id="uk-inv-label" type="text" maxlength="60" placeholder="Örn. Ahmet - Galaxy Watch" /></div>
        <div class="col-sm-4"><label class="form-label" for="uk-inv-tier">Paket</label><select class="form-select" id="uk-inv-tier"><option value="free">Temel</option><option value="plus">Plus</option><option value="pro" selected>Pro</option></select></div>
        <div class="col-sm-4"><label class="form-label" for="uk-inv-uses">Kullanım limiti</label><select class="form-select" id="uk-inv-uses"><option value="1" selected>1 kişi</option><option value="3">3 kişi</option><option value="10">10 kişi</option></select></div>
        <div class="col-sm-4"><label class="form-label" for="uk-inv-exp">Geçerlilik</label><select class="form-select" id="uk-inv-exp"><option value="">Süresiz</option><option value="7" selected>7 gün</option><option value="30">30 gün</option></select></div>
        <div class="col-12"><div class="form-check form-switch"><input class="form-check-input" type="checkbox" id="uk-inv-gemini" checked /><label class="form-check-label" for="uk-inv-gemini">Sistem AI havuzunu kullanabilsin</label></div></div>
        <div class="col-12"><button type="submit" class="btn btn-primary w-100" id="uk-btn-create-inv">Davet linki üret</button></div>
      </form>${lastBox}`;
    const seg = `<div class="btn-group btn-group-sm" role="group" aria-label="Davet filtresi">
      <button type="button" class="btn ${S.inviteFilter === "active" ? "btn-primary" : "btn-soft-secondary"}" data-act="invite-filter" data-arg="active">Aktif ${activeList.length}</button>
      <button type="button" class="btn ${S.inviteFilter === "past" ? "btn-primary" : "btn-soft-secondary"}" data-act="invite-filter" data-arg="past">Geçmiş ${pastList.length}</button>
    </div>`;
    return `<div class="row">
      <div class="col-lg-4">${card("Yeni davet", "Link açıldığında seçtiğin paketle kolay kayıt ekranı gelir", form)}</div>
      <div class="col-lg-8">${card("Davet kodları", "Kullanım durumu ve paylaşım", rows, seg)}</div>
    </div>`;
  }

  /* ---------- Görünüm: Veritabanı ---------- */
  function humanCron(expr) {
    const p = String(expr || "").trim().split(/\s+/);
    if (p.length !== 5) return expr;
    const [mi, hr, dom, mon, dow] = p;
    const toTr = (h, m) => `${String((Number(h) + 3) % 24).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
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
    const h = S.db;
    const actions = `<button type="button" class="btn btn-soft-primary btn-sm" data-act="refresh-db" ${S.dbLoading ? "disabled" : ""}>${S.dbLoading ? "Yükleniyor…" : "Yenile"}</button><a class="btn btn-soft-secondary btn-sm" href="${DASHBOARD_URL}" target="_blank" rel="noopener">Supabase ${ic("external")}</a>`;
    if (!h) {
      return card("Veritabanı durumu", "", S.dbErr ? emptyState("alert", "Durum alınamadı", S.dbErr, "crit") : `<div class="uk-loading"><div class="spinner-border text-primary"></div></div>`, actions);
    }
    const db = h.database || {};
    const conn = h.connections || {};
    const stg = h.storage || {};
    const auth = h.auth || {};
    const net = h.net || {};
    const ai = h.ai_usage || {};
    const quota = (label, used, limit, pct, sub, warn = 70, crit = 90) => {
      const lvl = levelFor(pct, warn, crit);
      return `<div class="col-md-6 col-xl-3"><div class="card"><div class="card-body">
        <div class="d-flex justify-content-between align-items-center"><span class="text-muted font-13">${label}</span>${badge(lvl, fmtPct(pct, pct < 10 ? 1 : 0))}</div>
        <h4 class="my-2 uk-mono">${used} <small class="text-muted font-13">/ ${limit}</small></h4>
        ${progress(pct, lvl)}
        <p class="text-muted font-12 mb-0 mt-2">${sub}</p>
      </div></div></div>`;
    };
    const dbPct = (Number(db.size_bytes) / PLAN.db_bytes) * 100;
    const stPct = (Number(stg.bytes) / PLAN.storage_bytes) * 100;
    const connPct = conn.max ? (conn.total / conn.max) * 100 : 0;
    const mauPct = (Number(auth.signins_30d || 0) / PLAN.mau) * 100;
    const quotas = `<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
        <p class="text-muted mb-0 font-13">Supabase ${PLAN.label} plan · oluşturuldu ${esc(fmtDateShort(h.generated_at))}</p>
        <div class="d-flex gap-1">${actions}</div>
      </div>
      <div class="row">
        ${quota("Veritabanı alanı", fmtBytes(db.size_bytes), "500 MB", dbPct, `PostgreSQL ${esc(db.version || "")} · ${(h.tables || []).length} tablo`)}
        ${quota("Dosya depolama", fmtBytes(stg.bytes), "1 GB", stPct, `${fmtNum(stg.buckets)} bucket · ${fmtNum(stg.objects)} nesne`)}
        ${quota("Bağlantılar", fmtNum(conn.total), fmtNum(conn.max), connPct, `${fmtNum(conn.active)} aktif · ${fmtNum(conn.idle)} boşta`, 75, 90)}
        ${quota("Aylık aktif kullanıcı", fmtNum(auth.signins_30d), "50.000", mauPct, `${fmtNum(auth.sessions)} açık oturum`)}
      </div>
      <div class="alert alert-outline-info font-13 py-2">${ic("alert")} Ağ çıkışı (egress, ${PLAN.egress_label}) ve Edge Function çağrı kotası (${PLAN.edge_invocations_label}/ay) SQL ile ölçülemez; güncel değerler <a href="${DASHBOARD_URL}/usage" target="_blank" rel="noopener">Supabase Usage</a> sayfasında.</div>`;

    const checks = card("Sağlık kontrolleri", "Otomatik eşik denetimi", issueList(dbChecks(), "Tüm kontroller başarılı — kota, bağlantı, önbellek ve zamanlayıcılar normal."));
    const totalTx = Number(db.xact_commit || 0) + Number(db.xact_rollback || 0);
    const statsDays = db.stats_reset ? Math.max(1, (Date.now() - new Date(db.stats_reset).getTime()) / 86400000) : null;
    const byRole = Array.isArray(conn.by_role) && conn.by_role.length ? `<div class="uk-tag-row mt-3"><span class="text-muted font-12 me-1">Bağlantı dağılımı:</span>${conn.by_role.map((r) => `<span class="badge badge-soft-secondary uk-mono">${esc(r.role)} · ${fmtNum(r.count)}</span>`).join("")}</div>` : "";
    const perf = card(
      "Performans",
      "PostgreSQL istatistikleri",
      `<div class="uk-metric-grid">
        <div><span>Önbellek isabeti</span><strong class="uk-mono">${fmtPct(db.cache_hit_ratio, 2)}</strong></div>
        <div><span>İndeks isabeti</span><strong class="uk-mono">${fmtPct(db.index_hit_ratio, 2)}</strong></div>
        <div><span>Yanıt süresi</span><strong class="uk-mono">${S.dbLatency != null ? `${S.dbLatency} ms` : "--"}</strong></div>
        <div><span>Çalışma süresi</span><strong class="uk-mono">${esc(fmtDuration(db.started_at))}</strong></div>
        <div><span>İşlem (commit)</span><strong class="uk-mono">${fmtCompact(db.xact_commit)}</strong></div>
        <div><span>Geri alınan</span><strong class="uk-mono">${fmtNum(db.xact_rollback)}</strong><em>${totalTx ? fmtPct((db.xact_rollback / totalTx) * 100, 2) : ""}</em></div>
        <div><span>Deadlock</span><strong class="uk-mono">${fmtNum(db.deadlocks)}</strong></div>
        <div><span>Geçici dosya</span><strong class="uk-mono">${fmtBytes(db.temp_bytes)}</strong></div>
      </div>${byRole}
      <p class="text-muted font-12 mb-0 mt-3 uk-mono">Sayaçlar ${esc(fmtDateShort(db.stats_reset))} tarihinden beri${statsDays ? ` (~${fmtCompact(Math.round(totalTx / statsDays))} işlem/gün)` : ""}</p>`
    );

    const netTotal = Number(net.total || 0);
    const netBad = Number(net.timeouts || 0) + Number(net.server_err || 0);
    const jobs = Array.isArray(h.sync_jobs_24h) ? h.sync_jobs_24h : [];
    const jobsTable = jobs.length
      ? `<div class="table-responsive mt-3"><table class="table table-sm mb-0"><thead class="thead-light"><tr><th>İş tipi (24 sa)</th><th class="text-end">Toplam</th><th class="text-end">Atlandı</th><th class="text-end">Hata</th><th class="text-end">Son</th></tr></thead>
          <tbody>${jobs.map((j) => `<tr><td class="uk-mono">${esc(j.job)}</td><td class="text-end uk-mono">${fmtNum(j.total)}</td><td class="text-end uk-mono">${fmtNum(j.skip)}</td><td class="text-end uk-mono${Number(j.err) ? " text-danger" : ""}">${fmtNum(j.err)}</td><td class="text-end">${esc(fmtRel(j.last_at))}</td></tr>`).join("")}</tbody></table></div>`
      : "";
    const aiActs = (ai.by_action || []).length ? `<h6 class="mt-3 mb-2 font-13">AI kullanımı · son 7 gün</h6><div class="uk-tag-row">${ai.by_action.map((a) => `<span class="badge badge-soft-primary uk-mono">${esc(a.action)} · ${fmtNum(a.count)}</span>`).join("")}</div>` : "";
    const traffic = card(
      "Trafik",
      "Senkron, API ve kimlik doğrulama hareketi",
      `<div class="uk-chart-box"><canvas id="uk-chart-sync" aria-label="Son 14 gün senkron trafiği" role="img"></canvas></div>
      <div class="uk-metric-grid mt-3">
        <div><span>Edge çağrısı (pg_net)</span><strong class="uk-mono">${fmtNum(netTotal)}</strong><em>${esc(net.oldest ? `son ${fmtRel(net.oldest).replace(" önce", "")}` : "pencere yok")}</em></div>
        <div><span>Zaman aşımı / hata</span><strong class="uk-mono${netBad > 0 ? " text-warning" : ""}">${fmtNum(netBad)}</strong><em>${netTotal ? fmtPct((netBad / netTotal) * 100, 0) : "--"}</em></div>
        <div><span>Giriş (24 sa / 7 g)</span><strong class="uk-mono">${fmtNum(auth.signins_24h)} / ${fmtNum(auth.signins_7d)}</strong></div>
        <div><span>Token yenileme (24 sa)</span><strong class="uk-mono">${fmtNum(auth.refresh_tokens_24h)}</strong></div>
        <div><span>AI isteği (bugün / 7 g)</span><strong class="uk-mono">${fmtNum(ai.today)} / ${fmtNum(ai.last_7d)}</strong></div>
        <div><span>Satır okuma</span><strong class="uk-mono">${fmtCompact(db.tup_fetched)}</strong></div>
        <div><span>Satır yazma</span><strong class="uk-mono">${fmtCompact(Number(db.tup_inserted || 0) + Number(db.tup_updated || 0))}</strong></div>
        <div><span>Satır silme</span><strong class="uk-mono">${fmtCompact(db.tup_deleted)}</strong></div>
      </div>${jobsTable}${aiActs}`
    );

    const tables = Array.isArray(h.tables) ? h.tables : [];
    const maxT = Math.max(1, ...tables.map((t) => Number(t.total_bytes || 0)));
    const shown = S.showAllTables ? tables : tables.slice(0, 8);
    const tablesCard = card(
      "Tablolar",
      "public şeması · en büyükten küçüğe",
      `<div class="table-responsive"><table class="table table-sm align-middle mb-0">
        <thead class="thead-light"><tr><th>Tablo</th><th class="text-end">Satır</th><th style="min-width:140px">Boyut</th><th class="text-end">İndeks</th><th class="text-end">Ölü satır</th><th class="text-end">Son vacuum</th></tr></thead>
        <tbody>${shown
          .map((t) => {
            const live = Number(t.rows || 0);
            const dead = Number(t.dead_rows || 0);
            const deadPct = live + dead ? (dead / (live + dead)) * 100 : 0;
            return `<tr><td class="uk-mono">${esc(t.name)}</td><td class="text-end uk-mono">${fmtNum(live)}</td>
              <td><span class="uk-mono font-12">${fmtBytes(t.total_bytes)}</span>${progress((Number(t.total_bytes) / maxT) * 100, "info")}</td>
              <td class="text-end uk-mono">${fmtBytes(t.index_bytes)}</td><td class="text-end uk-mono${deadPct > 20 && dead > 500 ? " text-warning" : ""}">${fmtNum(dead)}</td>
              <td class="text-end">${esc(t.last_vacuum ? fmtRel(t.last_vacuum) : "—")}</td></tr>`;
          })
          .join("")}</tbody></table></div>
      ${tables.length > 8 ? `<button type="button" class="btn btn-soft-secondary btn-sm mt-3" data-act="toggle-tables">${S.showAllTables ? "Daha az göster" : `Tüm ${tables.length} tabloyu göster`}</button>` : ""}`
    );

    const cron = Array.isArray(h.cron) ? h.cron : [];
    const cronCard = card(
      "Zamanlayıcılar",
      "pg_cron · salt okunur, son 24 saat",
      cron.length
        ? cron
            .map((c) => {
              const lvl = !c.active ? "muted" : c.last_status === "failed" || Number(c.fails_24h) > 0 ? "crit" : c.last_status === "succeeded" ? "ok" : "warn";
              return `<div class="uk-list-item"><span class="uk-dot-lvl is-${lvl}"></span>
                <div class="uk-grow"><strong class="uk-mono">${esc(c.name)}</strong><span>${esc(humanCron(c.schedule))} · <span class="uk-mono">${esc(c.schedule)}</span></span></div>
                <div class="text-end font-12 text-muted">Son ${esc(fmtRel(c.last_start))}${c.last_ms != null ? ` · ${fmtNum(c.last_ms)} ms` : ""}<br><span class="uk-mono">${fmtNum(c.runs_24h)} çalışma</span>${Number(c.fails_24h) ? ` · <b class="text-danger">${c.fails_24h} hata</b>` : ""}</div></div>`;
            })
            .join("")
        : `<p class="text-muted mb-0">Zamanlayıcı bulunamadı.</p>`
    );
    const slow = Array.isArray(h.slow_queries) ? h.slow_queries : [];
    const slowCard = card(
      "En maliyetli sorgular",
      "Toplam çalışma süresine göre (pg_stat_statements)",
      slow.length
        ? slow
            .map((q) => {
              const totMs = Number(q.total_ms || 0);
              const tot = totMs >= 1000 ? `${(totMs / 1000).toFixed(1).replace(".", ",")} sn` : `${Math.round(totMs)} ms`;
              return `<div class="uk-list-item uk-slow"><div class="uk-grow"><code>${esc(q.query)}</code><span class="uk-mono">${fmtNum(q.calls)} çağrı · ort. ${String(q.mean_ms).replace(".", ",")} ms · toplam ${tot}</span></div></div>`;
            })
            .join("")
        : `<p class="text-muted mb-0">pg_stat_statements verisi yok.</p>`
    );
    return `${quotas}
      <div class="row"><div class="col-lg-6">${checks}</div><div class="col-lg-6">${perf}</div></div>
      ${traffic}${tablesCard}
      <div class="row"><div class="col-lg-6">${cronCard}</div><div class="col-lg-6">${slowCard}</div></div>`;
  }

  /* ---------- Görünüm: Sistem ---------- */
  function viewSystem() {
    const data = S.overview || {};
    const cfg = data.app_release?.config || {};
    const latest = data.app_release?.latest || null;
    const minOn = Number(cfg.min_required_version_code || 0) > 0;
    const form = `<div class="uk-metric-grid mb-3">
        <div><span>GitHub son APK</span><strong class="uk-mono">${esc(latest?.latest_version_name ? `v${latest.latest_version_name}` : "Yayın yok")}</strong><em>${esc(latest?.latest_version_code ? `Kod ${latest.latest_version_code}` : "")}</em></div>
        <div><span>Zorunlu minimum</span><strong class="uk-mono">${minOn ? esc(cfg.min_required_version_name || `Kod ${cfg.min_required_version_code}`) : "Kapalı"}</strong><em>${minOn ? `Kod ${esc(cfg.min_required_version_code)}` : "Yalnızca öneri bandı"}</em></div>
        ${S.webVer ? `<div><span>Web sürümü</span><strong class="uk-mono">${esc(S.webVer)}</strong></div>` : ""}
      </div>
      <form id="uk-release-form" class="row g-3" autocomplete="off">
        <div class="col-md-6"><label class="form-label" for="uk-min-ver-code">Zorunlu minimum version code</label><input class="form-control" id="uk-min-ver-code" type="number" min="0" max="999999" value="${esc(cfg.min_required_version_code ?? 0)}" /><small class="text-muted">0 = zorunlu güncelleme kapalı</small></div>
        <div class="col-md-6"><label class="form-label" for="uk-min-ver-name">Minimum sürüm etiketi</label><input class="form-control" id="uk-min-ver-name" type="text" maxlength="20" placeholder="Örn. 1.0.28" value="${esc(cfg.min_required_version_name || "")}" /></div>
        <div class="col-12"><label class="form-label" for="uk-force-msg">Zorunlu güncelleme mesajı</label><input class="form-control" id="uk-force-msg" type="text" maxlength="250" placeholder="Güvenlik ve uyumluluk için lütfen uygulamayı en güncel sürüme yükseltin." value="${esc(cfg.force_update_message || "")}" /></div>
        <div class="col-12 d-flex flex-wrap gap-2">
          <button type="submit" class="btn btn-primary btn-sm" id="uk-btn-save-release">Sürüm kuralını kaydet</button>
          <button type="button" class="btn btn-soft-secondary btn-sm" data-act="test-update" id="uk-btn-test-update">Güncelleme bildirimini test et</button>
        </div>
        <small class="text-muted col-12">Test bildirimi yalnızca senin cihazına gider: İndir · Ertele · Atla (telefon ve Garmin saat).</small>
      </form>`;
    const link = (href, icon, txt) => `<a href="${href}" target="_blank" rel="noopener">${ic(icon)}<span>${txt}</span>${ic("external")}</a>`;
    const links = `<div class="uk-links">
      ${link(DASHBOARD_URL, "db", "Supabase projesi")}
      ${link(`${DASHBOARD_URL}/functions`, "cog", "Edge Functions ve loglar")}
      ${link(`${DASHBOARD_URL}/usage`, "grid", "Kullanım ve faturalama")}
      ${link("https://github.com/testworkteams-png/GarminCoach/releases", "ticket", "GitHub sürümleri")}
    </div>`;
    const back = `<p class="font-13 mb-3">Bu panel bir denemedir. Eski görünüme her an dönebilirsin; veriler ve işlemler iki panelde de aynıdır.</p>
      <a class="btn btn-soft-warning btn-sm" href="../?open=admin">Klasik panele dön</a>`;
    return `<div class="row">
      <div class="col-lg-7">${card("Android APK güncelleme", "Uygulama içi güncelleyicinin zorunlu sürüm kuralı", form)}</div>
      <div class="col-lg-5">${card("Hızlı bağlantılar", "Harici yönetim konsolları", links)}${card("Panel görünümü", "Unikit arayüz denemesi", back)}</div>
    </div>`;
  }

  /* ---------- Grafikler (Chart.js, mevcut vendor) ---------- */
  function chartColors() {
    const dark = document.documentElement.getAttribute("data-uk-theme") === "dark";
    return { text: dark ? "#a6b0cf" : "#7081b9", grid: dark ? "rgba(166,176,207,.12)" : "rgba(112,129,185,.12)" };
  }
  function drawCharts() {
    if (!window.Chart) return;
    const col = chartColors();
    const tiersEl = $("uk-chart-tiers");
    if (tiersEl) {
      const tb = getSummary().tiers;
      S.charts.push(
        new window.Chart(tiersEl, {
          type: "doughnut",
          data: { labels: ["Pro", "Plus", "Temel"], datasets: [{ data: [tb.pro || 0, tb.plus || 0, tb.free || 0], backgroundColor: ["#d4943a", "#22b783", "#8997bd"], borderWidth: 0 }] },
          options: { maintainAspectRatio: false, cutout: "68%", plugins: { legend: { position: "right", labels: { color: col.text, boxWidth: 10, boxHeight: 10 } } } },
        })
      );
    }
    const syncEl = $("uk-chart-sync");
    const days = Array.isArray(S.db?.sync_daily) ? S.db.sync_daily : [];
    if (syncEl && days.length) {
      const lab = days.map((d) => String(d.day).slice(8, 10) + "." + String(d.day).slice(5, 7));
      const ds = (label, key, color) => ({ label, data: days.map((d) => Number(d[key] || 0)), backgroundColor: color, borderRadius: 3, maxBarThickness: 26 });
      S.charts.push(
        new window.Chart(syncEl, {
          type: "bar",
          data: { labels: lab, datasets: [ds("Başarılı", "ok", "#4d79f6"), ds("Atlandı (gece)", "skip", "#b6c2e4"), ds("Hata", "err", "#f5325c")] },
          options: {
            maintainAspectRatio: false,
            scales: {
              x: { stacked: true, grid: { display: false }, ticks: { color: col.text, font: { size: 11 } } },
              y: { stacked: true, grid: { color: col.grid }, ticks: { color: col.text, precision: 0 } },
            },
            plugins: { legend: { position: "bottom", labels: { color: col.text, boxWidth: 10, boxHeight: 10 } } },
          },
        })
      );
    }
  }

  /* ---------- Aksiyonlar ---------- */
  async function withBtn(btn, fn) {
    if (btn) btn.disabled = true;
    try {
      await fn();
    } catch (err) {
      toast(`Hata: ${err.message}`);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }
  async function copyText(text, okMsg, promptMsg) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMsg);
    } catch (_) {
      window.prompt(promptMsg, text);
    }
  }
  async function shareInvite(url, code) {
    if (navigator.share) {
      try {
        await navigator.share({ title: "VitalArc Davetiyesi", text: `Uygulamaya kayıt olmak için bu davet linkini kullanabilirsin (Kod: ${code}):`, url });
        return;
      } catch (_) {}
    }
    copyText(url, `Davet linki kopyalandı (${code})`, "Davet linkini kopyalayın:");
  }
  async function createInvite(form) {
    const btn = $("uk-btn-create-inv");
    await withBtn(btn, async () => {
      const data = await callApi({
        action: "adminCreateInvite",
        label: $("uk-inv-label")?.value?.trim() || "",
        max_uses: Number($("uk-inv-uses")?.value || 1),
        assigned_tier: $("uk-inv-tier")?.value || "free",
        allow_system_gemini: Boolean($("uk-inv-gemini")?.checked),
        expires_days: $("uk-inv-exp")?.value || "",
      });
      S.inviteFilter = "active";
      if (data.invite_url && data.invite?.code) S.lastInvite = { url: data.invite_url, code: data.invite.code };
      form.reset();
      await loadAll();
      toast(`Davet kodu üretildi: ${data.invite?.code || ""}`);
    });
  }
  async function revokeInvite(id) {
    if (!window.confirm("Bu davet kodu iptal edilsin mi? Link artık çalışmayacak.")) return;
    await withBtn(null, async () => {
      await callApi({ action: "adminRevokeInvite", invite_id: id });
      await loadAll();
      toast("Davet kodu iptal edildi.");
    });
  }
  async function issueReset(id, btn) {
    await withBtn(btn, async () => {
      const json = await callApi({ action: "adminIssueResetCode", request_id: id });
      S.issuedCodes[id] = { code: json.code, expires_at: json.expires_at };
      await loadAll();
      toast("Kod üretildi. Kullanıcıya güvenli bir kanaldan ilet.");
    });
  }
  async function cancelReset(id, btn) {
    await withBtn(btn, async () => {
      await callApi({ action: "adminCancelReset", request_id: id });
      delete S.issuedCodes[id];
      await loadAll();
    });
  }
  async function requestLocation(uid, btn) {
    if (btn) btn.textContent = "İstendi…";
    await withBtn(btn, async () => {
      try {
        await callApi({ action: "adminRequestLocation", target_user_id: uid });
      } catch (err) {
        if (btn) btn.textContent = "Konumu şimdi yenile";
        throw err;
      }
      toast("Konum isteği telefona gönderildi; birkaç dakika içinde güncellenir.");
      setTimeout(() => loadAll(), 45000);
    });
  }
  async function saveRelease() {
    await withBtn($("uk-btn-save-release"), async () => {
      await callApi({
        action: "adminUpdateAppReleaseConfig",
        min_required_version_code: Number($("uk-min-ver-code")?.value || 0),
        min_required_version_name: $("uk-min-ver-name")?.value?.trim() || "",
        force_update_message: $("uk-force-msg")?.value?.trim() || "",
      });
      await loadAll();
      toast("Android APK sürüm kuralı güncellendi.");
    });
  }
  async function testUpdate(btn) {
    await withBtn(btn, async () => {
      const res = await callApi({ action: "adminTestAppUpdate" });
      toast(res?.push_status === "SENT" ? "Test güncelleme bildirimi gönderildi. Telefonu ve saati kontrol et." : "Bildirim kaydedildi ama cihaza iletilemedi (push kaydı yok veya başarısız).");
    });
  }

  /* ---------- Kullanıcı modalı ---------- */
  let modalReturnFocus = null;
  function openUser(uid) {
    const u = getUsers().find((x) => x.user_id === uid);
    if (!u) return;
    modalReturnFocus = document.activeElement;
    $("uk-edit-uid").value = u.user_id;
    $("uk-edit-title").textContent = `${u.display_name || "Kullanıcı"}${u.email ? ` (${u.email})` : ""}`;
    $("uk-edit-name").value = u.display_name || "";
    $("uk-edit-gender").value = u.gender || "unspecified";
    $("uk-edit-focus").value = u.focus_mode || "sport";
    $("uk-edit-brand").value = u.device_brand || "garmin";
    $("uk-edit-model").value = u.device_model || "";
    $("uk-edit-tier").value = u.plan_tier || "free";
    $("uk-edit-plan-expires").value = u.plan_expires_at ? String(u.plan_expires_at).slice(0, 10) : "";
    $("uk-edit-active").checked = Boolean(u.is_active);
    $("uk-edit-sys-gemini").checked = Boolean(u.allow_system_gemini);
    $("uk-edit-adaptive").checked = Boolean(u.adaptive_baselines);
    $("uk-edit-garmin-key").value = "";
    $("uk-edit-gemini-key").value = "";
    $("uk-edit-garmin-hint").textContent = u.has_garmin_key
      ? `Mevcut anahtar: ${u.garmin_key_hint || "Kayıtlı"} · Durum: ${statusLabels[u.connection_status] || u.connection_status}`
      : "Henüz Garmin anahtarı girilmemiş — aşağıdan uzaktan tanımlayıp eşitleyebilirsin.";
    $("uk-user-modal").hidden = false;
    $("uk-modal-backdrop").hidden = false;
    document.body.classList.add("uk-modal-open");
    setTimeout(() => $("uk-edit-name")?.focus(), 30);
  }
  function closeUser() {
    if ($("uk-user-modal").hidden) return;
    $("uk-user-modal").hidden = true;
    $("uk-modal-backdrop").hidden = true;
    document.body.classList.remove("uk-modal-open");
    $("uk-edit-garmin-key").value = "";
    $("uk-edit-gemini-key").value = "";
    modalReturnFocus?.focus?.();
  }
  async function saveProfile(btn) {
    const target_user_id = $("uk-edit-uid").value;
    if (!target_user_id) return;
    await withBtn(btn, async () => {
      await callApi({
        action: "adminUpdateUser",
        target_user_id,
        display_name: $("uk-edit-name").value.trim(),
        gender: $("uk-edit-gender").value,
        focus_mode: $("uk-edit-focus").value,
        device_brand: $("uk-edit-brand").value,
        device_model: $("uk-edit-model").value.trim(),
        plan_tier: $("uk-edit-tier").value || "free",
        plan_expires_at: $("uk-edit-plan-expires").value.trim() || "",
        is_active: $("uk-edit-active").checked,
        allow_system_gemini: $("uk-edit-sys-gemini").checked,
        adaptive_baselines: $("uk-edit-adaptive").checked,
      });
      closeUser();
      await loadAll();
      toast("Kullanıcı profili güncellendi.");
    });
  }
  async function saveGarmin(btn) {
    const target_user_id = $("uk-edit-uid").value;
    const garmin_api_key = $("uk-edit-garmin-key").value.trim();
    const gemini = $("uk-edit-gemini-key").value.trim();
    if (!target_user_id || !garmin_api_key) {
      toast("Lütfen Garmin API anahtarı girin.");
      return;
    }
    await withBtn(btn, async () => {
      const payload = { action: "adminSetUserIntegration", target_user_id, garmin_api_key, allow_system_gemini: $("uk-edit-sys-gemini").checked, sync_now: true };
      if (gemini) payload.gemini_api_key = gemini;
      await callApi(payload);
      closeUser();
      await loadAll();
      toast("Kullanıcının Garmin saati uzaktan bağlandı ve senkronize edildi.");
    });
  }

  /* ---------- Menü & tema ---------- */
  function closeMenu() {
    document.body.classList.remove("uk-menu-open");
  }
  // Unikit eşikleri: <1025 menü gizli (☰ ile açılır), <1340 yalnızca ikonlar.
  const mqSmall = window.matchMedia("(max-width: 1024.98px)");
  const mqMid = window.matchMedia("(max-width: 1339.98px)");
  function applyResponsiveMenu() {
    document.body.classList.toggle("enlarge-menu", mqMid.matches);
    document.body.classList.toggle("enlarge-menu-all", mqSmall.matches);
    if (!mqSmall.matches) closeMenu();
  }
  function toggleTheme() {
    const dark = document.documentElement.getAttribute("data-uk-theme") !== "dark";
    $("uk-bootstrap").href = dark ? "unikit/bootstrap-dark.min.css?v=152" : "unikit/bootstrap.min.css?v=152";
    $("uk-app").href = dark ? "unikit/app-dark.min.css?v=152" : "unikit/app.min.css?v=152";
    if (dark) document.documentElement.setAttribute("data-uk-theme", "dark");
    else document.documentElement.removeAttribute("data-uk-theme");
    try {
      localStorage.setItem(THEME_KEY, dark ? "dark" : "light");
    } catch (_) {}
    setTimeout(renderView, 120);
  }

  /* ---------- Olay delegasyonu ---------- */
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || el.tagName === "INPUT") return;
    const act = el.getAttribute("data-act");
    const arg = el.getAttribute("data-arg") || "";
    switch (act) {
      case "tab":
        e.preventDefault();
        switchTab(arg);
        break;
      case "refresh":
        if (S.ready) loadAll();
        else location.reload();
        break;
      case "refresh-db":
        if (S.ready) refreshDb();
        break;
      case "theme":
        toggleTheme();
        break;
      case "menu-toggle":
        if (mqSmall.matches) document.body.classList.toggle("uk-menu-open");
        else document.body.classList.toggle("enlarge-menu");
        break;
      case "menu-close":
        closeMenu();
        break;
      case "modal-close":
        closeUser();
        break;
      case "open-user":
        openUser(arg);
        break;
      case "user-filter":
        S.userFilter = arg;
        renderView();
        break;
      case "invite-filter":
        S.inviteFilter = arg === "past" ? "past" : "active";
        renderView();
        break;
      case "toggle-tables":
        S.showAllTables = !S.showAllTables;
        renderView();
        break;
      case "toggle-flags":
        S.openFlags[arg] = !S.openFlags[arg];
        if ($("uk-user-rows")) $("uk-user-rows").innerHTML = userRows();
        break;
      case "issue-reset":
        issueReset(arg, el);
        break;
      case "copy-reset": {
        const c = S.issuedCodes[arg]?.code;
        if (c) copyText(c, "Kod kopyalandı.", "Kodu kopyalayın:");
        break;
      }
      case "cancel-reset":
        cancelReset(arg, el);
        break;
      case "request-loc":
        requestLocation(arg, el);
        break;
      case "copy-invite":
        copyText(arg, `Davet linki kopyalandı (${el.getAttribute("data-code") || ""})`, "Davet linkini kopyalayın:");
        break;
      case "share-invite":
        shareInvite(arg, el.getAttribute("data-code") || "");
        break;
      case "revoke-invite":
        revokeInvite(arg);
        break;
      case "test-update":
        testUpdate(el);
        break;
      case "save-profile":
        saveProfile(el);
        break;
      case "save-garmin":
        saveGarmin(el);
        break;
      default:
        break;
    }
  });
  document.addEventListener("input", (e) => {
    if (e.target.matches?.('[data-act="user-search"]')) {
      S.userQuery = e.target.value || "";
      const rows = $("uk-user-rows");
      if (rows) rows.innerHTML = userRows();
    }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target;
    if (f.id === "uk-invite-form") {
      e.preventDefault();
      createInvite(f);
    } else if (f.id === "uk-release-form") {
      e.preventDefault();
      saveRelease();
    } else if (f.id === "uk-user-form") {
      e.preventDefault();
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeUser();
      closeMenu();
    }
  });
  for (const mq of [mqSmall, mqMid]) {
    if (mq.addEventListener) mq.addEventListener("change", applyResponsiveMenu);
    else if (mq.addListener) mq.addListener(applyResponsiveMenu);
  }
  window.addEventListener("hashchange", () => {
    const id = location.hash.replace("#", "");
    if (S.ready && id !== S.tab && TABS.some((t) => t.id === id)) switchTab(id, false);
  });

  /* ---------- Giriş kapısı ---------- */
  function renderGate(kind, detail = "") {
    const text =
      kind === "login"
        ? { t: "Oturum bulunamadı", p: "Yönetim paneline girmek için önce VitalArc uygulamasında giriş yap.", b: "Uygulamaya git" }
        : kind === "forbidden"
          ? { t: "Yetki yok", p: "Bu sayfa yalnızca yöneticiler içindir.", b: "Uygulamaya dön" }
          : { t: "Panel açılamadı", p: detail || "Bilinmeyen hata.", b: "Uygulamaya dön" };
    $("uk-nav").innerHTML = "";
    $("uk-view").innerHTML = `<div class="row justify-content-center"><div class="col-md-7 col-lg-5"><div class="card"><div class="card-body text-center py-5">
      ${ic("lock", "uk-ic lg")}<h4 class="mt-3">${esc(text.t)}</h4><p class="text-muted">${esc(text.p)}</p>
      <a class="btn btn-primary" href="../">${esc(text.b)}</a></div></div></div></div>`;
    $("uk-page-title").textContent = text.t;
  }

  async function boot() {
    applyResponsiveMenu();
    const hashTab = location.hash.replace("#", "");
    if (TABS.some((t) => t.id === hashTab)) S.tab = hashTab;
    try {
      const { data } = await sb.auth.getSession();
      const session = data?.session;
      if (!session) return renderGate("login");
      const uid = session.user.id;
      const { data: me } = await sb.from("athlete_settings").select("role,display_name").eq("user_id", uid).maybeSingle();
      if (!(me?.role === "admin" || uid === OWNER_UUID)) return renderGate("forbidden");
      const name = me?.display_name || session.user.email || "Yönetici";
      $("uk-me-name").textContent = name;
      $("uk-me-email").textContent = session.user.email || "";
      $("uk-me-avatar").textContent = initials(name);
      S.ready = true;
      renderChrome();
      await loadWebVersion();
      await loadAll();
    } catch (err) {
      renderGate("error", err?.message);
    }
  }
  boot();
})();
