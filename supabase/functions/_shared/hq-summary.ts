// HQ paneli için Pulvenia özeti. Yalnız sayılar çıkar: ad, e-posta, kimlik, ölçüm ve geri bildirim metni çıkmaz.
const DAY = 86400000;
const at = (v: unknown) => Date.parse(String(v || ""));

/** Pulvenia'yı en az bir kez açmış hesap. Mağaza inceleme hesabı sayılmaz. */
export function usedPulvenia(s: any): boolean {
  if (s?.feature_flags?.review_demo) return false;
  return s?.client_info?.app === "pulvenia" || Number.isFinite(at(s?.client_info?.pulvenia_at));
}

/** garmin-coach-engine → resolveEffectiveTier ile aynı kural, sahip kimliği istisnası dışında. */
function tier(s: any, now: number): "free" | "plus" | "pro" {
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
