// HQ paneli için Pulvenia özeti. Yalnız sayılar çıkar: ad, e-posta, kimlik, ölçüm ve geri bildirim metni çıkmaz.
const DAY = 86400000;
const at = (v: unknown) => Date.parse(String(v || ""));

/** Pulvenia'yı en az bir kez açmış hesap. Mağaza inceleme hesabı sayılmaz. */
export function usedPulvenia(s: any): boolean {
  if (s?.feature_flags?.review_demo) return false;
  return s?.client_info?.app === "pulvenia" || Number.isFinite(at(s?.client_info?.pulvenia_at));
}

/** garmin-coach-engine → resolveEffectiveTier ile aynı kural, sahip kimliği istisnası dışında. */
export function tier(s: any, now: number): "free" | "plus" | "pro" {
  const live = (v: unknown) => !v || at(v) >= now;
  if (s.role === "admin" || at(s.trial_ends_at) > now) return "pro";
  const has = (t: string) => (s.plan_tier === t && live(s.plan_expires_at)) || (s.store_tier === t && live(s.store_expires_at));
  return has("pro") ? "pro" : has("plus") ? "plus" : "free";
}

function countBy(rows: any[], key: (r: any) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] || 0) + 1;
  return out;
}

export function buildHqSummary(
  d: { settings: any[]; accounts: any[]; integrations: any[]; usage: any[]; feedback: any[] },
  now: number,
) {
  const users = d.settings.filter(usedPulvenia);
  const ids = new Set(users.map((s) => s.user_id));
  const mine = (rows: any[]) => rows.filter((r) => ids.has(r.user_id));
  const since = (v: unknown, days: number) => at(v) > now - days * DAY;
  const accounts = d.accounts.filter((a) => ids.has(a.id));
  const status = new Map(mine(d.integrations).map((i) => [i.user_id, i.connection_status]));
  const connected = users.filter((s) => status.get(s.user_id) === "CONNECTED").length;
  const missing = users.filter((s) => (status.get(s.user_id) || "NOT_CONFIGURED") === "NOT_CONFIGURED").length;
  const usage = mine(d.usage);
  const feedback = mine(d.feedback);
  const tiers = countBy(users, (s) => tier(s, now));
  return {
    generated_at: new Date(now).toISOString(),
    members: {
      total: users.length,
      new_7d: accounts.filter((a) => since(a.created_at, 7)).length,
      opened_24h: users.filter((s) => since(s.last_app_open_at, 1)).length,
      opened_7d: users.filter((s) => since(s.last_app_open_at, 7)).length,
      inactive: users.filter((s) => s.is_active === false).length,
      deletion_pending: users.filter((s) => s.deletion_requested_at).length,
    },
    tiers: { free: tiers.free || 0, plus: tiers.plus || 0, pro: tiers.pro || 0 },
    devices: countBy(users, (s) => String(s.device_brand || "bilinmiyor")),
    connections: { connected, not_configured: missing, issue: users.length - connected - missing },
    versions: countBy(users, (s) => String(s.client_info?.app === "pulvenia" && s.client_info.apk_name || "bilinmiyor")),
    ai_7d: {
      requests: usage.length,
      errors: usage.filter((u) => !u.ok).length,
      input_tokens: usage.reduce((n, u) => n + Number(u.input_tokens || 0), 0),
      output_tokens: usage.reduce((n, u) => n + Number(u.output_tokens || 0), 0),
      by_provider: countBy(usage, (u) => String(u.provider)),
    },
    feedback: {
      total: feedback.length,
      new_7d: feedback.filter((f) => since(f.created_at, 7)).length,
      by_kind: countBy(feedback, (f) => String(f.kind || "siniflanmadi")),
    },
  };
}

export const MONITOR_DAYS = 30;
const istDay = (ms: number) => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
/** Bugün dahil son 30 İstanbul gününün başlangıcı. */
export const monitorFrom = (now: number) => Date.parse(`${istDay(now - (MONITOR_DAYS - 1) * DAY)}T00:00:00+03:00`);

/** Huniye giren hesap: Pulvenia'dan kaydolan (yaş beyanı yalnız orada var) ya da Pulvenia'yı açan üye. */
export function inFunnel(s: any): boolean {
  if (s?.feature_flags?.review_demo || s?.role === "admin") return false;
  return s?.adult_confirmed === true || usedPulvenia(s);
}

function funnelOf(rows: { s: any; reg: number; first: number; connected: boolean }[]) {
  const mins = rows.filter((r) => r.first >= r.reg).map((r) => (r.first - r.reg) / 60000).sort((a, b) => a - b);
  const mid = mins.length >> 1;
  return {
    registered: rows.length,
    opened: rows.filter((r) => usedPulvenia(r.s)).length,
    connected: rows.filter((r) => r.connected).length,
    first_data: rows.filter((r) => Number.isFinite(r.first)).length,
    profile_full: rows.filter(({ s }) => s.birth_date && ["female", "male", "other"].includes(s.gender) && s.height_cm != null && s.weight_kg != null
      && String(s.device_model || s.garmin_device || "").trim()).length,
    surveyed: rows.filter((r) => r.s.onboarding_survey != null).length,
    median_min_to_data: mins.length ? Math.round(mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2) : null,
  };
}

const pick = (o: any, keys: string[]) => Object.fromEntries(keys.map((k) => [k, o?.[k] ?? null]));
const pickAll = (rows: any, keys: string[]) => (Array.isArray(rows) ? rows : []).map((r) => pick(r, keys));

/** admin_db_health çıktısından yalnız bilinen sayılar geçer. Sorgu metinleri (slow_queries) çıkmaz. */
export function dbView(h: any) {
  if (!h) return null;
  return {
    database: pick(h.database, ["size_bytes", "version", "started_at", "stats_reset", "cache_hit_ratio", "index_hit_ratio", "xact_commit", "xact_rollback", "deadlocks"]),
    connections: pick(h.connections, ["max", "total", "active", "idle", "idle_in_tx"]),
    storage: pick(h.storage, ["buckets", "objects", "bytes"]),
    auth: pick(h.auth, ["users", "signins_24h", "signins_7d", "signins_30d", "sessions"]),
    net: pick(h.net, ["total", "ok", "client_err", "server_err", "timeouts", "oldest"]),
    tables: pickAll(h.tables, ["name", "rows", "dead_rows", "total_bytes", "index_bytes", "last_vacuum"]),
    sync_daily: pickAll(h.sync_daily, ["day", "ok", "skip", "err"]),
    sync_jobs_24h: pickAll(h.sync_jobs_24h, ["job", "total", "err", "skip", "last_at"]),
    cron: pickAll(h.cron, ["name", "schedule", "active", "last_status", "last_start", "last_ms", "runs_24h", "fails_24h"]),
  };
}

/** İzleme ekranları. Yapay zekâ ve huni yalnız Pulvenia üyelerini sayar, veritabanı VitalArc ile ortaktır. */
export function buildHqMonitoring(
  d: { settings: any[]; accounts: any[]; integrations: any[]; usage: any[]; firstData: Map<string, number>; db: any },
  now: number,
) {
  const ids = new Set(d.settings.filter(usedPulvenia).map((s) => s.user_id));
  const usage = d.usage.filter((u) => ids.has(u.user_id));
  const tokens = (u: any) => Number(u.input_tokens || 0) + Number(u.output_tokens || 0);
  const sum = (rows: any[]) => ({ requests: rows.length, errors: rows.filter((u) => !u.ok).length, tokens: rows.reduce((n, u) => n + tokens(u), 0) });
  const latency = (rows: any[]) => {
    const ok = rows.filter((u) => u.ok && u.latency_ms != null);
    return ok.length ? Math.round(ok.reduce((n, u) => n + Number(u.latency_ms), 0) / ok.length) : null;
  };
  const group = (key: (u: any) => string) => {
    const out = new Map<string, any[]>();
    for (const u of usage) out.set(key(u), [...(out.get(key(u)) || []), u]);
    return [...out].sort((a, b) => b[1].length - a[1].length);
  };
  const from = monitorFrom(now);
  const byDay = new Map(group((u) => istDay(at(u.created_at))));
  const registered = new Map(d.accounts.map((a) => [a.id, at(a.created_at)]));
  const connected = new Set(d.integrations.filter((i) => i.connection_status === "CONNECTED").map((i) => i.user_id));
  const people = d.settings.filter((s) => inFunnel(s) && registered.has(s.user_id)).map((s) => ({
    s, reg: registered.get(s.user_id)!, first: d.firstData.get(s.user_id) ?? NaN, connected: connected.has(s.user_id),
  }));
  return {
    generated_at: new Date(now).toISOString(),
    days: MONITOR_DAYS,
    ai: {
      totals: { ...sum(usage), users: new Set(usage.map((u) => u.user_id)).size, personal: usage.filter((u) => u.is_personal).length, avg_latency_ms: latency(usage) },
      daily: Array.from({ length: MONITOR_DAYS }, (_, i) => istDay(from + i * DAY)).map((day) => ({ day, ...sum(byDay.get(day) || []) })),
      by_model: group((u) => JSON.stringify([u.model || null, u.is_personal ? String(u.provider) : null])).map(([k, rows]) => {
        const [model, personal_provider] = JSON.parse(k);
        return { model, personal_provider, ...sum(rows), avg_latency_ms: latency(rows) };
      }),
      by_feature: group((u) => String(u.feature || "unknown")).map(([feature, rows]) => ({ feature, ...sum(rows) })),
      error_codes: countBy(usage.filter((u) => !u.ok), (u) => String(u.error_code || "UNKNOWN")),
    },
    signups: { recent: funnelOf(people.filter((p) => p.reg >= from)), older: funnelOf(people.filter((p) => p.reg < from)) },
    db: dbView(d.db),
  };
}
