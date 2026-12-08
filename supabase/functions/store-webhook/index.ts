// VitalArc — Mağaza abonelik webhook'u (v166)
//
// Google Play ve App Store abonelikleri RevenueCat üzerinden doğrulanır; RevenueCat her olayı (ilk satın alma,
// yenileme, iptal, süre bitişi, ödeme sorunu, iade, transfer) bu uca POST eder. Olay ham olarak store_events'e
// yazılır (event_id ile idempotent), ardından plan_entitlements defteri güncellenir; veritabanı tetikleyicisi
// athlete_settings.store_tier / store_expires_at alanlarını yeniden hesaplar ve etkin plan otomatik değişir.
//
// Kurulum (mağazaya çıkarken):
//   1) RevenueCat projesi: Play Store + App Store uygulamaları, ürünler (store_products.product_id ile aynı),
//      "plus" ve "pro" entitlement'ları.
//   2) Supabase secret: REVENUECAT_WEBHOOK_AUTH = RevenueCat webhook "Authorization header" değeri.
//   3) RevenueCat webhook URL: https://<proje>.supabase.co/functions/v1/store-webhook
//   4) Uygulamada Purchases.logIn(<supabase user id>) — app_user_id bizim kullanıcı UUID'imiz olmalı.
// Secret tanımlı değilse uç 503 döner ve hiçbir şey yazmaz.
import { createClient } from "@supabase/supabase-js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  const len = Math.max(ea.length, eb.length);
  for (let i = 0; i < len; i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

function msToIso(v: unknown): string | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? new Date(n).toISOString() : null;
}

function mapStore(store: unknown): "google_play" | "app_store" | "stripe" | "promo" | null {
  switch (String(store || "").toUpperCase()) {
    case "PLAY_STORE":
      return "google_play";
    case "APP_STORE":
    case "MAC_APP_STORE":
      return "app_store";
    case "STRIPE":
      return "stripe";
    case "PROMOTIONAL":
      return "promo";
    default:
      return null;
  }
}

function pickUserId(ev: any): string | null {
  const cands = [ev?.app_user_id, ev?.original_app_user_id, ...(Array.isArray(ev?.aliases) ? ev.aliases : [])];
  for (const c of cands) {
    if (typeof c === "string" && UUID_RE.test(c)) return c.toLowerCase();
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  const secret = Deno.env.get("REVENUECAT_WEBHOOK_AUTH") || "";
  if (!secret) return json({ ok: false, error: "store_webhook_not_configured" }, 503);

  const authHeader = (req.headers.get("authorization") || "").trim();
  const provided = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : authHeader;
  if (!provided || !(timingSafeEqual(provided, secret) || timingSafeEqual(authHeader, secret))) {
    return json({ ok: false, error: "unauthorized" }, 401);
  }

  const raw = await req.text();
  if (raw.length > 256 * 1024) return json({ ok: false, error: "payload_too_large" }, 413);
  let body: any;
  try {
    body = JSON.parse(raw);
  } catch (_) {
    return json({ ok: false, error: "invalid_json" }, 400);
  }
  const ev = body?.event;
  if (!ev || typeof ev !== "object" || !ev.id) return json({ ok: false, error: "missing_event" }, 400);

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const eventType = String(ev.type || "").toUpperCase();
  const environment = String(ev.environment || "").toUpperCase() || null;
  const { error: insErr } = await supabase.from("store_events").insert({
    provider: "revenuecat",
    event_id: String(ev.id),
    event_type: eventType,
    app_user_id: typeof ev.app_user_id === "string" ? ev.app_user_id.slice(0, 120) : null,
    environment,
    payload: body,
  });
  if (insErr) {
    // 23505 = aynı olay daha önce alındı → başarı dön (RevenueCat yeniden denemesin)
    if (String(insErr.code) === "23505") return json({ ok: true, duplicate: true });
    return json({ ok: false, error: "event_log_failed" }, 500);
  }

  const finish = async (error: string | null, extra: Record<string, unknown> = {}) => {
    await supabase
      .from("store_events")
      .update({ processed_at: new Date().toISOString(), error })
      .eq("event_id", String(ev.id));
    return json({ ok: true, processed: !error, note: error, ...extra });
  };

  if (eventType === "TEST") return finish(null, { test: true });

  if (environment === "SANDBOX" && Deno.env.get("REVENUECAT_ALLOW_SANDBOX") !== "1") {
    return finish("sandbox_ignored");
  }

  // Transfer: satın alma başka hesaba taşındı → eski hesap(lar)daki mağaza haklarını kapat.
  if (eventType === "TRANSFER") {
    const fromIds = (Array.isArray(ev.transferred_from) ? ev.transferred_from : []).filter(
      (x: unknown) => typeof x === "string" && UUID_RE.test(x)
    );
    for (const uid of fromIds) {
      await supabase
        .from("plan_entitlements")
        .update({ status: "expired", will_renew: false })
        .eq("user_id", uid)
        .in("source", ["google_play", "app_store", "stripe", "promo"])
        .in("status", ["active", "grace", "canceled", "paused"]);
    }
    return finish(null, { transferred_from: fromIds.length });
  }

  const userId = pickUserId(ev);
  if (!userId) return finish("no_uuid_app_user_id");

  const { data: userRow } = await supabase.from("athlete_settings").select("user_id").eq("user_id", userId).maybeSingle();
  if (!userRow) return finish("unknown_user");

  const source = mapStore(ev.store);
  if (!source) return finish(`unsupported_store:${String(ev.store || "")}`);

  // Kademe: entitlement kimliğinden ("pro" / "plus"), yoksa ürün kataloğundan.
  const entIds: string[] = (Array.isArray(ev.entitlement_ids) ? ev.entitlement_ids : ev.entitlement_id ? [ev.entitlement_id] : [])
    .map((x: unknown) => String(x).toLowerCase());
  let tier: "plus" | "pro" | null = entIds.some((x) => x.includes("pro")) ? "pro" : entIds.some((x) => x.includes("plus")) ? "plus" : null;
  const productId = ev.new_product_id && eventType === "PRODUCT_CHANGE" ? String(ev.new_product_id) : String(ev.product_id || "");
  if (!tier && productId) {
    const { data: prod } = await supabase.from("store_products").select("tier").eq("product_id", productId).maybeSingle();
    if (prod?.tier === "pro" || prod?.tier === "plus") tier = prod.tier;
  }
  if (!tier) return finish(`unknown_tier:${productId}`);

  let status: "active" | "grace" | "canceled" | "expired" | "refunded" | "paused";
  let willRenew: boolean | null = true;
  switch (eventType) {
    case "INITIAL_PURCHASE":
    case "RENEWAL":
    case "PRODUCT_CHANGE":
    case "UNCANCELLATION":
    case "SUBSCRIPTION_EXTENDED":
    case "TEMPORARY_ENTITLEMENT_GRANT":
      status = "active";
      break;
    case "NON_RENEWING_PURCHASE":
      status = "active";
      willRenew = false;
      break;
    case "CANCELLATION":
      // Otomatik yenileme kapandı; süre bitene kadar hak devam eder. İade ise hak hemen kalkar.
      status = String(ev.cancel_reason || "").toUpperCase() === "CUSTOMER_SUPPORT" ? "refunded" : "canceled";
      willRenew = false;
      break;
    case "BILLING_ISSUE":
      status = "grace";
      break;
    case "SUBSCRIPTION_PAUSED":
      status = "paused";
      break;
    case "EXPIRATION":
      status = "expired";
      willRenew = false;
      break;
    default:
      return finish(`ignored_type:${eventType}`);
  }

  const txnId = String(ev.original_transaction_id || ev.transaction_id || "") || null;
  const row = {
    user_id: userId,
    source,
    tier,
    status,
    period_type: ev.period_type ? String(ev.period_type).toLowerCase() : null,
    product_id: productId || null,
    store_transaction_id: txnId,
    starts_at: msToIso(ev.purchased_at_ms) || new Date().toISOString(),
    expires_at: msToIso(ev.expiration_at_ms),
    will_renew: willRenew,
    environment,
    raw: ev,
  };

  const { error: upErr } = txnId
    ? await supabase.from("plan_entitlements").upsert(row, { onConflict: "source,store_transaction_id" })
    : await supabase.from("plan_entitlements").insert(row);
  if (upErr) return finish(`entitlement_write_failed:${upErr.message}`.slice(0, 300));

  return finish(null, { user_id: userId, tier, status });
});
