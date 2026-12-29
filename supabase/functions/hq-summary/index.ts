// HQ paneline (hq.alidincerozdemir.com) Pulvenia'nın toplu sayılarını verir. Yalnız okur.
// Kurulum: Supabase secret HQ_SUMMARY_KEY (en az 32 karakter) ve HQ sunucusunda aynı değer.
// Secret yoksa uç 503 döner. Tarayıcıdan çağrılmaz, bu yüzden CORS başlığı yoktur.
import { createClient } from "@supabase/supabase-js";
import { buildHqSummary } from "../_shared/hq-summary.ts";

const PAGE = 1000;

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function sameKey(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

// PostgREST bir istekte en çok 1000 satır verir.
async function all(page: (from: number, to: number) => any): Promise<any[]> {
  const rows: any[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);
  const key = Deno.env.get("HQ_SUMMARY_KEY") || "";
  if (key.length < 32) return json({ ok: false, error: "not_configured" }, 503);
  if (!(await sameKey(req.headers.get("x-hq-key") || "", key))) return json({ ok: false, error: "unauthorized" }, 401);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const now = Date.now();
    const weekAgo = new Date(now - 7 * 86400000).toISOString();
    const [settings, integrations, usage, feedback, accounts] = await Promise.all([
      all((a, b) => db.from("athlete_settings")
        .select("user_id,role,is_active,plan_tier,plan_expires_at,trial_ends_at,store_tier,store_expires_at,device_brand,last_app_open_at,deletion_requested_at,client_info,feature_flags")
        .order("user_id").range(a, b)),
      all((a, b) => db.from("user_integrations").select("user_id,connection_status").order("user_id").range(a, b)),
      all((a, b) => db.from("ai_usage_events").select("user_id,provider,ok,input_tokens,output_tokens")
        .gte("created_at", weekAgo).order("id").range(a, b)),
      all((a, b) => db.from("app_feedback").select("user_id,kind,created_at").order("id").range(a, b)),
      (async () => {
        const list: any[] = [];
        for (let page = 1; ; page++) {
          const { data, error } = await db.auth.admin.listUsers({ page, perPage: PAGE });
          if (error) throw error;
          list.push(...data.users.map((u) => ({ id: u.id, created_at: u.created_at })));
          if (data.users.length < PAGE) return list;
        }
      })(),
    ]);
    return json({ ok: true, app_id: "pulvenia", ...buildHqSummary({ settings, accounts, integrations, usage, feedback }, now) });
  } catch (e) {
    console.error("hq-summary:", (e as any)?.message || e);
    return json({ ok: false, error: "summary_failed" }, 500);
  }
});
