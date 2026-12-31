// HQ panelinin (hq.alidincerozdemir.com) Pulvenia üye işlemleri. Üye verisi maskeli çıkar.
// GET  ?view=members | feedback     → anahtar HQ_ADMIN_READ_KEY
// POST { action, ... }              → anahtar HQ_ADMIN_WRITE_KEY
// İki anahtar en az 32 karakterdir ve birbirinden farklıdır, yoksa uç 503 döner. Tarayıcıdan çağrılmaz, CORS başlığı yoktur.
import { createClient } from "@supabase/supabase-js";
import { all, json, listAccounts, sameKey } from "../_shared/hq-common.ts";
import { feedbackRow, inviteRow, manageable, memberRef, memberRow, planPatch, RESET_TTL_MS, resetRow } from "../_shared/hq-admin.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OPEN_RESET = ["pending", "code_issued"];
const BRANDS = ["garmin", "samsung", "fitbit", "other"];
const HQ_STATUS = ["new", "in_progress", "resolved"];
const SETTINGS = "user_id,display_name,role,is_active,adult_confirmed,plan_tier,plan_expires_at,trial_ends_at,store_tier,store_expires_at,last_app_open_at,deletion_requested_at,client_info,feature_flags";
const secret = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const fail = (error: string, status = 400) => json({ ok: false, error }, status);

function must<T>(res: { data: T; error: any }): T {
  if (res.error) throw res.error;
  return res.data;
}

const members = async (db: any) =>
  (await all((a, b) => db.from("athlete_settings").select(SETTINGS).order("user_id").range(a, b))).filter(manageable);

async function membersView(db: any, now: number) {
  const [settings, accounts, integrations, resets, invites] = await Promise.all([
    members(db),
    listAccounts(db),
    all((a, b) => db.from("user_integrations").select("user_id,connection_status").order("user_id").range(a, b)),
    all((a, b) => db.from("password_reset_requests").select("id,user_id,status,requested_at,code_expires_at")
      .in("status", OPEN_RESET).order("requested_at", { ascending: false }).order("id").range(a, b)),
    db.from("invite_codes").select("id,code,max_uses,used_count,assigned_tier,is_active,expires_at,created_at")
      .order("created_at", { ascending: false }).limit(50).then(must) as Promise<any[]>,
  ]);
  const email = new Map(accounts.map((a) => [a.id, a.email]));
  const status = new Map(integrations.map((i) => [i.user_id, i.connection_status]));
  const byId = new Map<string, any>();
  for (const s of settings) {
    byId.set(s.user_id, memberRow(s, { ref: await memberRef(s.user_id, secret()), email: email.get(s.user_id), connection: status.get(s.user_id) }, now));
  }
  return {
    members: [...byId.values()].sort((a, b) => String(b.last_open_at || "").localeCompare(String(a.last_open_at || ""))),
    resets: resets.filter((r) => byId.has(r.user_id)).map((r) => resetRow(r, byId.get(r.user_id), now)),
    invites: invites.map((i) => inviteRow(i, now)),
  };
}

async function feedbackView(db: any) {
  const [settings, rows] = await Promise.all([
    members(db),
    all((a, b) => db.from("app_feedback").select("id,user_id,body,app_version,status,kind,ai_summary,created_at,hq_status")
      .order("created_at", { ascending: false }).order("id").range(a, b)),
  ]);
  const name = new Map(settings.map((s) => [s.user_id, s.display_name]));
  return { items: rows.filter((r) => name.has(r.user_id)).slice(0, 200).map((r) => feedbackRow(r, name.get(r.user_id))) };
}

/** Takma kimliği yalnız yönetilebilen Pulvenia üyelerinde arar. */
async function findMember(db: any, ref: unknown): Promise<any | null> {
  if (!/^[0-9a-f]{16}$/.test(String(ref))) return null;
  for (const s of await members(db)) if (await memberRef(s.user_id, secret()) === ref) return s;
  return null;
}

/** Şifre talebi veya geri bildirim satırı. Sahibi yönetilebilen bir üye değilse bulunamadı sayılır. */
async function ownedRow(db: any, table: string, id: unknown): Promise<any | null> {
  if (!UUID.test(String(id))) return null;
  const row = must<any>(await db.from(table).select("id,user_id").eq("id", id).maybeSingle());
  if (!row) return null;
  const s = must<any>(await db.from("athlete_settings").select(SETTINGS).eq("user_id", row.user_id).maybeSingle());
  return s && manageable(s) ? row : null;
}

function randomCode(length: number, chars: string): string {
  // Kalan yanlılığı olmasın diye aralığın dışına düşen bayt atılır.
  const limit = 256 - (256 % chars.length);
  let out = "";
  while (out.length < length) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < limit && out.length < length) out += chars[b % chars.length];
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function act(db: any, body: any, now: number): Promise<Response> {
  const at = new Date(now).toISOString();
  switch (body?.action) {
    case "set_plan":
    case "set_active": {
      const patch = body.action === "set_plan" ? planPatch(body.tier, body.expires, now)
        : typeof body.active === "boolean" ? { is_active: body.active } : null;
      if (!patch) return fail(body.action === "set_plan" ? "invalid_plan" : "invalid_request");
      const s = await findMember(db, body.ref);
      if (!s) return fail("not_found", 404);
      must(await db.from("athlete_settings").update({ ...patch, updated_at: at }).eq("user_id", s.user_id));
      return json({ ok: true });
    }
    // garmin-coach-engine → redeemPasswordReset bu kodu doğrular: sha256(talep:kod), 6 hane, 30 dakika.
    case "issue_reset": {
      const row = await ownedRow(db, "password_reset_requests", body.id);
      if (!row) return fail("not_found", 404);
      const code = randomCode(6, "0123456789");
      const expires_at = new Date(now + RESET_TTL_MS).toISOString();
      const done = must<any[]>(await db.from("password_reset_requests")
        .update({ status: "code_issued", code_hash: await sha256Hex(`${row.id}:${code}`), code_expires_at: expires_at, attempts: 0, issued_at: at })
        .eq("id", row.id).in("status", OPEN_RESET).select("id"));
      return done.length ? json({ ok: true, code, expires_at }) : fail("not_found", 404);
    }
    case "cancel_reset": {
      const row = await ownedRow(db, "password_reset_requests", body.id);
      const done = row && must<any[]>(await db.from("password_reset_requests").update({ status: "cancelled", code_hash: null })
        .eq("id", row.id).in("status", OPEN_RESET).select("id"));
      return done?.length ? json({ ok: true }) : fail("not_found", 404);
    }
    case "create_invite": {
      const max = Number(body.max_uses), days = Number(body.expires_days);
      if (!planPatch(body.tier, "", now) || !BRANDS.includes(body.brand) || !Number.isInteger(max) || max < 1 || max > 100 ||
        !Number.isInteger(days) || days < 1 || days > 365) return fail("invalid_request");
      const owner = must<any[]>(await db.from("athlete_settings").select("user_id").eq("role", "admin").order("user_id").limit(1))[0];
      if (!owner) return fail("no_admin", 409);
      const code = `GC-${randomCode(6, "ABCDEFGHJKLMNPQRSTUVWXYZ23456789")}`;
      const expires_at = new Date(now + days * 86400000).toISOString();
      must(await db.from("invite_codes").insert({ code, created_by: owner.user_id, max_uses: max, assigned_tier: body.tier, default_device_brand: body.brand, expires_at }));
      return json({ ok: true, code, expires_at });
    }
    case "revoke_invite": {
      if (!UUID.test(String(body.id))) return fail("not_found", 404);
      const done = must<any[]>(await db.from("invite_codes").update({ is_active: false }).eq("id", body.id).select("id"));
      return done.length ? json({ ok: true }) : fail("not_found", 404);
    }
    case "set_feedback":
    case "delete_feedback": {
      if (body.action === "set_feedback" && !HQ_STATUS.includes(body.status)) return fail("invalid_request");
      const row = await ownedRow(db, "app_feedback", body.id);
      if (!row) return fail("not_found", 404);
      const table = db.from("app_feedback");
      must(await (body.action === "set_feedback" ? table.update({ hq_status: body.status }) : table.delete()).eq("id", row.id));
      return json({ ok: true });
    }
    default:
      return fail("unknown_action");
  }
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return fail("method_not_allowed", 405);
  const read = Deno.env.get("HQ_ADMIN_READ_KEY") || "", write = Deno.env.get("HQ_ADMIN_WRITE_KEY") || "";
  if (read.length < 32 || write.length < 32 || read === write) return fail("not_configured", 503);
  if (!(await sameKey(req.headers.get("x-hq-key") || "", req.method === "GET" ? read : write))) return fail("unauthorized", 401);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, secret(), { auth: { persistSession: false, autoRefreshToken: false } });
    const now = Date.now();
    if (req.method === "POST") return await act(db, await req.json().catch(() => null), now);
    const view = new URL(req.url).searchParams.get("view");
    if (view !== "members" && view !== "feedback") return fail("unknown_view");
    return json({ ok: true, app_id: "pulvenia", generated_at: new Date(now).toISOString(), ...(view === "members" ? await membersView(db, now) : await feedbackView(db)) });
  } catch (e) {
    console.error("hq-admin:", (e as any)?.message || e);
    return fail("failed", 500);
  }
});
