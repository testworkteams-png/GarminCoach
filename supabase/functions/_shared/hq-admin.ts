// HQ panelinin Pulvenia üye işlemleri için saf yardımcılar: maskeleme, metin temizliği ve satır biçimi.
// Kural: HQ deposu, AGENTS.md "Üye verisi". Buraya alan eklemek sahibin onayını ister.
import { inFunnel, tier } from "./hq-summary.ts";
import { isCoachReport } from "./feedback-triage.ts";

export const DELETION_GRACE_DAYS = 7; // garmin-coach-engine → ACCOUNT_DELETION_GRACE_DAYS ile aynı
export const RESET_TTL_MS = 30 * 60 * 1000; // garmin-coach-engine → PW_RESET_CODE_TTL_MS ile aynı
const OPEN_DOMAINS = new Set(["gmail.com", "hotmail.com", "outlook.com", "icloud.com", "yahoo.com", "yandex.com"]);
const PLANS = new Set(["free", "plus", "pro"]);
const lower = (s: string) => s.toLocaleLowerCase("tr");

export function maskEmail(raw: unknown): string {
  const [local, domain] = String(raw || "").toLowerCase().split("@");
  if (!local || !domain) return "–";
  const shown = local.length > 3 ? local.slice(0, 2) : local.slice(0, 1);
  return `${shown}***@${OPEN_DOMAINS.has(domain) ? domain : `***.${domain.split(".").pop()}`}`;
}

export function maskName(raw: unknown): string {
  const words = String(raw || "").match(/[\p{L}\p{N}][^\s]*/gu) || [];
  return words.slice(0, 3).map((w) => `${[...w][0]}***`).join(" ") || "–";
}

/** Geri bildirim metninden iletişim bilgisini, ölçümleri ve üyenin kendi adını çıkarır. */
export function cleanText(raw: unknown, ownName: unknown): string | null {
  if (raw == null || raw === "") return null;
  const names = (lower(String(ownName || "")).match(/\p{L}{3,}/gu) || []);
  return String(raw)
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "[e-posta]")
    .replace(/(?:https?:\/\/|www\.)\S+/gi, "[bağlantı]")
    .replace(/(^|\s)@[\w.]{2,}/g, "$1[hesap]")
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "[kimlik]")
    .replace(/\+?\d(?:[\s().-]*\d){6,}/g, "[numara]")
    .replace(/\d{2,3}\s*[/\\]\s*\d{2,3}/g, "[değer]")
    .replace(/\d+(?:[.,]\d+)?\s*(?:kg|kilo|cm|bpm|mmhg|mg|ms|kcal|kalori|nabız|atım)(?!\p{L})/giu, "[değer]")
    .replace(/((?:nabı?z|tansiyon|kilo|şeker|hrv|spo2|oksijen|ateş)\p{L}*[^\d\n]{0,15})\d+(?:[.,]\d+)?/giu, "$1[değer]")
    .replace(/\p{L}+/gu, (w) => names.some((n) => lower(w) === n || (n.length > 3 && lower(w).startsWith(n))) ? "[ad]" : w);
}

/** Üyenin gerçek kimliği yerine geçen takma kimlik. Sunucu anahtarı olmadan geri çözülemez. */
export async function memberRef(userId: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`hq-admin:${userId}`)));
  return Array.from(sig.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** HQ'dan yönetilebilen hesap: Pulvenia üyesi. Yönetici ve mağaza inceleme hesabı değildir. */
export const manageable = (s: any): boolean => inFunnel(s);

function planSource(s: any, now: number): "deneme" | "magaza" | "panel" | "yok" {
  const t = tier(s, now);
  if (t === "free") return "yok";
  if (Date.parse(String(s.trial_ends_at || "")) > now) return "deneme";
  const live = (v: unknown) => !v || Date.parse(String(v)) >= now;
  return s.plan_tier === t && live(s.plan_expires_at) ? "panel" : "magaza";
}

export function memberRow(s: any, d: { ref: string; email: unknown; connection: unknown }, now: number) {
  const requested = Date.parse(String(s.deletion_requested_at || ""));
  return {
    ref: d.ref,
    name: maskName(s.display_name),
    email: maskEmail(d.email),
    active: s.is_active !== false,
    tier: tier(s, now),
    tier_source: planSource(s, now),
    plan_tier: PLANS.has(s.plan_tier) ? s.plan_tier : "free",
    plan_expires_at: s.plan_expires_at || null,
    version: s.client_info?.app === "pulvenia" && s.client_info.apk_name ? String(s.client_info.apk_name).slice(0, 24) : null,
    last_open_at: s.last_app_open_at || null,
    connection: String(d.connection || "NOT_CONFIGURED"),
    deletion_requested_at: s.deletion_requested_at || null,
    deletion_due_at: Number.isFinite(requested) ? new Date(requested + DELETION_GRACE_DAYS * 86400000).toISOString() : null,
  };
}

export function resetRow(r: any, member: { ref: string; name: string; email: string }, now: number) {
  const expired = r.status === "code_issued" && Date.parse(String(r.code_expires_at || "")) < now;
  return {
    id: r.id, ref: member.ref, name: member.name, email: member.email,
    status: expired ? "expired" : r.status, requested_at: r.requested_at, code_expires_at: r.code_expires_at || null,
  };
}

// Davet notu kişi adı içerebilir, kod ise tek başına hesap açtırır: ikisi de listede çıkmaz.
export function inviteRow(i: any, now: number) {
  const state = !i.is_active ? "iptal" : Number(i.used_count) >= Number(i.max_uses) ? "bitti"
    : i.expires_at && Date.parse(i.expires_at) < now ? "suresi_doldu" : "acik";
  return {
    id: i.id, code_end: String(i.code || "").slice(-2), state, tier: i.assigned_tier,
    used: Number(i.used_count || 0), max: Number(i.max_uses || 1), created_at: i.created_at, expires_at: i.expires_at || null,
  };
}

export function feedbackRow(f: any, ownName: unknown) {
  const coach = isCoachReport(String(f.body || ""));
  return {
    id: f.id, created_at: f.created_at, version: f.app_version || null, kind: f.kind || null, triage: f.status, hq_status: f.hq_status,
    coach_report: coach,
    text: coach ? null : cleanText(f.body, ownName),
    summary: coach ? null : cleanText(f.ai_summary, ownName),
  };
}

/** Motorun adminUpdateUser kuralı: ücretli pakette geçmiş tarih olmaz, boş tarih süresizdir. */
export function planPatch(plan: unknown, expires: unknown, now: number): { plan_tier: string; plan_expires_at: string | null } | null {
  if (!PLANS.has(String(plan))) return null;
  const raw = String(expires ?? "").trim();
  if (plan === "free" || !raw) return { plan_tier: String(plan), plan_expires_at: null };
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? Date.parse(`${raw}T23:59:59+03:00`) : NaN;
  return ms >= now ? { plan_tier: String(plan), plan_expires_at: new Date(ms).toISOString() } : null;
}
