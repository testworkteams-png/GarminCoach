import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import {
  callAiJson,
  recordPersonalAiStatus,
  isAiOff,
  resolveUserAiConfig,
  testPoolProviders,
  type UserAiConfig,
  withPlanTier,
} from "../_shared/ai-client.ts";
import { buildSurveyPromptNote, isPulvenia, pulveniaRule, shownFlags } from "../_shared/goal-templates.ts";
import {
  DAILY_PUSH_CAP,
  cappedPushesToday,
  pruneNotifications,
  describedCopy,
  lockCopySupported,
  privatePushCopy,
  privateTokenData,
  pushCopy,
  retireOlder,
} from "../_shared/notif-rules.ts";

const ALLOWED_ORIGINS = new Set([
  "https://vitalarc.alidincerozdemir.com",
  "capacitor://localhost",
  "http://localhost",
  "https://localhost",
]);

function getCorsHeaders(req?: Request) {
  const origin = req?.headers?.get("Origin") || "";
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  const allowOrigin = ALLOWED_ORIGINS.has(origin) || isLocal ? origin : "https://vitalarc.alidincerozdemir.com";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-notif-action-token",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
}

const SYSTEM_PROMPT =
  "Ham sayıları tekrar etme; uyku, HRV, aktivite ve antrenman yükü arasındaki ilişkileri yorumla. Tıbbi teşhis koyma. Maksimum 2-3 cümlelik net, motive edici ve somut bir özet ile tek bir aksiyon önerisi içeren geçerli JSON döndür.";

const OWNER_UUID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";

function resolveEffectiveTier(settings: any, userId?: string): "free" | "plus" | "pro" {
  // v166 — Etkin plan = şu an geçerli en yüksek hak: yönetici planı (plan_tier/plan_expires_at),
  // 7 günlük Pro deneme (trial_ends_at) ve mağaza aboneliği (store_tier/store_expires_at).
  if (settings?.role === "admin" || (userId && userId === OWNER_UUID)) return "pro";
  const now = Date.now();
  const rankOf = (t: string) => (t === "pro" ? 2 : t === "plus" ? 1 : 0);
  let best = 0;
  const raw = String(settings?.plan_tier || "free").toLowerCase();
  if (raw === "pro" || raw === "plus") {
    const expMs = settings?.plan_expires_at ? Date.parse(String(settings.plan_expires_at)) : NaN;
    if (!settings?.plan_expires_at || !Number.isFinite(expMs) || expMs >= now) best = Math.max(best, rankOf(raw));
  }
  const trialMs = settings?.trial_ends_at ? Date.parse(String(settings.trial_ends_at)) : NaN;
  if (Number.isFinite(trialMs) && trialMs > now) best = Math.max(best, 2);
  const st = String(settings?.store_tier || "").toLowerCase();
  if (st === "pro" || st === "plus") {
    const sMs = settings?.store_expires_at ? Date.parse(String(settings.store_expires_at)) : NaN;
    if (!settings?.store_expires_at || (Number.isFinite(sMs) && sMs > now)) best = Math.max(best, rankOf(st));
  }
  return best >= 2 ? "pro" : best === 1 ? "plus" : "free";
}

const VALID_CATEGORIES = new Set(["uyku", "antrenman", "toparlanma", "genel"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_NOTIF_TYPES = new Set([
  "MORNING_REPORT",
  "WORKOUT_REPORT",
  "WEEKLY_CEO",
  "MONTHLY_CEO",
  "HEALTH_ALERT",
  "AI_INSIGHT",
]);


async function markNotificationReadSafe(
  supabase: any,
  userId: string,
  notificationId?: unknown,
  fallbackType?: unknown
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const rawId = String(notificationId || "").trim();
  if (UUID_RE.test(rawId)) {
    const { data, error } = await supabase
      .from("notifications")
      .update({ read_at: nowIso })
      .eq("id", rawId)
      .eq("user_id", userId)
      .is("read_at", null)
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  }

  const rawType = String(fallbackType || "").trim();
  if (!VALID_NOTIF_TYPES.has(rawType)) return false;

  const { data: latestUnread } = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("type", rawType)
    .is("read_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!latestUnread?.id) return false;
  const { data, error } = await supabase
    .from("notifications")
    .update({ read_at: nowIso })
    .eq("id", latestUnread.id)
    .eq("user_id", userId)
    .is("read_at", null)
    .select("id");
  return !error && Array.isArray(data) && data.length > 0;
}

function jsonResp(payload: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

function toIstanbulDateStr(input: string | number | Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Istanbul",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(input));
  } catch (_) {
    return String(input || "").slice(0, 10);
  }
}

async function verifyCronSecret(req: Request, supabase: any): Promise<boolean> {
  const provided = String(req.headers.get("x-cron-secret") || "").trim();
  if (provided.length < 16) return false;
  const envSecret = String(Deno.env.get("CRON_SECRET") || "").trim();
  if (envSecret && constantTimeEq(provided, envSecret)) {
    return true;
  }
  const { data, error } = await supabase.rpc("verify_cron_secret", { provided });
  if (error) {
    console.warn("verify_cron_secret rpc err:", error.message || error);
    return false;
  }
  return data === true;
}

function getIstanbulNow() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const hour = Number(map.hour === "24" ? 0 : map.hour);
  const minute = Number(map.minute);
  return { dateStr, hour, minute, minuteOfDay: hour * 60 + minute };
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function formatFirstName(displayName?: string | null): string | null {
  const clean = String(displayName || "").trim();
  if (!clean || clean.toLowerCase() === "sporcu") return null;
  const first = clean.split(/\s+/)[0];
  return first ? first.charAt(0).toUpperCase() + first.slice(1) : null;
}

async function getAuthenticatedUser(req: Request, supabase: any) {
  const authHeader = req.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const jwt = match[1].trim();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!jwt || jwt === anonKey || jwt.startsWith("sb_publishable_") || jwt.split(".").length !== 3) {
    return null;
  }
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data?.user) return null;
  return data.user;
}

function b64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64UrlDecodeToStr(b64: string): string | null {
  try {
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const std = b64.replace(/-/g, "+").replace(/_/g, "/") + pad;
    const bin = atob(std);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (_) {
    return null;
  }
}

let cachedActionHmacKey: { key: CryptoKey; expMs: number } | null = null;

async function getActionHmacKey(supabase: any): Promise<CryptoKey | null> {
  if (cachedActionHmacKey && Date.now() < cachedActionHmacKey.expMs) {
    return cachedActionHmacKey.key;
  }
  let secret = String(Deno.env.get("NOTIF_ACTION_HMAC_SECRET") || "").trim();
  if (!secret && supabase) {
    try {
      const { data } = await supabase.rpc("get_vault_secret", { p_name: "notif_action_hmac_secret" });
      if (data) secret = String(data).trim();
    } catch (_) {}
  }
  if (!secret || secret.length < 32) return null;
  const raw = new TextEncoder().encode(`${secret}:garmincoach-notif-action-v2`);
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  cachedActionHmacKey = { key, expMs: Date.now() + 10 * 60 * 1000 };
  return key;
}

async function signNotifActionToken(supabase: any, userId: string, tokenVersion = 1): Promise<string | null> {
  const key = await getActionHmacKey(supabase);
  if (!key || !userId) return null;
  const payload = {
    u: userId,
    v: Number(tokenVersion) || 1,
    exp: Math.floor(Date.now() / 1000) + 30 * 86400,
  };
  const payloadB64 = b64UrlEncode(JSON.stringify(payload));
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v2.${payloadB64}`));
  return `v2.${payloadB64}.${b64UrlEncode(new Uint8Array(sig))}`;
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyNotifActionToken(supabase: any, token: string): Promise<string | null> {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3 || parts[0] !== "v2") return null;
  const key = await getActionHmacKey(supabase);
  if (!key) return null;
  const expectedSig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`v2.${parts[1]}`));
  const expectedSigB64 = b64UrlEncode(new Uint8Array(expectedSig));
  if (!constantTimeEq(parts[2], expectedSigB64)) return null;

  const decoded = b64UrlDecodeToStr(parts[1]);
  if (!decoded) return null;
  let parsed: any = null;
  try {
    parsed = JSON.parse(decoded);
  } catch (_) {
    return null;
  }
  const userId = String(parsed?.u || "");
  const ver = Number(parsed?.v);
  const exp = Number(parsed?.exp);
  if (!UUID_RE.test(userId)) return null;
  if (!Number.isInteger(ver) || ver < 1) return null;
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return null;

  const { data: settingsRow } = await supabase
    .from("athlete_settings")
    .select("notif_token_version")
    .eq("user_id", userId)
    .maybeSingle();
  const currentVer = Number(settingsRow?.notif_token_version ?? 1);
  return currentVer === ver ? userId : null;
}

function deterministicNotifId(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  return String(202600 + (Math.abs(h) % 900));
}

let cachedFcmToken: { token: string; projectId: string; expMs: number } | null = null;

async function getFcmAccessToken(serviceAccountJson: string): Promise<{ token: string; projectId: string } | null> {
  if (cachedFcmToken && Date.now() < cachedFcmToken.expMs) {
    return { token: cachedFcmToken.token, projectId: cachedFcmToken.projectId };
  }
  try {
    const sa = JSON.parse(serviceAccountJson);
    if (!sa?.client_email || !sa?.private_key || !sa?.project_id) return null;
    const pem = String(sa.private_key)
      .replace(/-----BEGIN PRIVATE KEY-----/g, "")
      .replace(/-----END PRIVATE KEY-----/g, "")
      .replace(/\s+/g, "");
    const binStr = atob(pem);
    const der = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) der[i] = binStr.charCodeAt(i);

    const key = await crypto.subtle.importKey(
      "pkcs8",
      der.buffer,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const nowSec = Math.floor(Date.now() / 1000);
    const header = b64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = b64UrlEncode(
      JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: nowSec,
        exp: nowSec + 3600,
      })
    );
    const signingInput = `${header}.${claims}`;
    const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
    const jwt = `${signingInput}.${b64UrlEncode(new Uint8Array(sigBuf))}`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(jwt)}`,
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) return null;
    const tokenJson = await tokenRes.json();
    if (!tokenJson?.access_token) return null;
    cachedFcmToken = {
      token: tokenJson.access_token,
      projectId: sa.project_id,
      expMs: Date.now() + 50 * 60 * 1000,
    };
    return { token: tokenJson.access_token, projectId: sa.project_id };
  } catch (_) {
    return null;
  }
}

async function sendFcmAndInAppNotification(
  supabase: any,
  userId: string,
  settings: any,
  insight: any,
  dateStr: string,
  forceTest = false
) {
  if (!forceTest && (!settings?.daily_notification_enabled || !settings?.ai_insights_enabled)) {
    return { sent: false, reason: "DISABLED_BY_USER" };
  }

  if (!forceTest) {
    const { data: existingNotifs } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("report_date", dateStr)
      .contains("payload", { source: "ai_insights_engine" })
      .limit(1);

    if (existingNotifs && existingNotifs.length > 0) {
      return { sent: false, reason: "ALREADY_SENT_TODAY" };
    }
  }

  const firstName = formatFirstName(settings?.display_name);
  const rawTitle = String(insight.title || "Günlük AI Özeti").trim();
  const hasNameInTitle = Boolean(
    firstName && rawTitle.toLocaleLowerCase("tr-TR").includes(firstName.toLocaleLowerCase("tr-TR"))
  );
  const title = `✨ ${firstName && !hasNameInTitle ? `${firstName}, ` : ""}${rawTitle}`;
  // v370 — Telefona kısa kopya (başlık ≤40, en çok 2 satır); tam metin kutuda ve uygulamadaki kartta.
  const copy = describedCopy(pushCopy(title, "", {
    title: `✨ ${rawTitle}`,
    line1: String(insight.summary || "").trim(),
    line2: insight.action_tip ? `💡 ${String(insight.action_tip).trim()}` : "",
  }), "AI_INSIGHT");
  const privCopy = privatePushCopy("AI_INSIGHT");
  const shortBody = copy.short;
  const fullBody = copy.full;
  const inAppBody = `${insight.summary} Öneri: ${insight.action_tip}`.slice(0, 320);

  // v370 — Sabah raporu bugün telefona gittiyse özet ayrı push olmaz (kayıt okunmuş olarak kutuya düşer);
  // günlük sınır dolduysa da push gitmez. Sessiz saat uygulanmaz: gönderim saatini kullanıcı kendisi seçer.
  let skipPush = false;
  let preRead = false;
  if (!forceTest) {
    const { data: morning } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", userId)
      .eq("type", "MORNING_REPORT")
      .eq("report_date", dateStr)
      .eq("push_status", "SENT")
      .limit(1);
    if (morning && morning.length > 0) {
      skipPush = true;
      preRead = true;
    } else if ((await cappedPushesToday(supabase, userId)) >= DAILY_PUSH_CAP) {
      skipPush = true;
    }
  }

  let pushStatus: "IN_APP_ONLY" | "SENT" | "FAILED" = "IN_APP_ONLY";
  let pushSentAt: string | null = null;
  let sentCount = 0;
  let failedCount = 0;

  let inserted: any = null;
  if (!forceTest) {
    const { data: preInserted } = await supabase
      .from("notifications")
      .insert({
        user_id: userId,
        type: "AI_INSIGHT",
        title,
        body: inAppBody,
        report_date: dateStr,
        push_status: "IN_APP_ONLY",
        push_sent_at: null,
        ...(preRead ? { read_at: new Date().toISOString() } : {}),
        payload: {
          tab: "weekly",
          mode: "daily",
          focus_card: "ai-daily-insight-card",
          insight_id: insight.id,
          source: "ai_insights_engine",
        },
      })
      .select("*")
      .single();
    inserted = preInserted || null;
    try {
      if (!preRead) await retireOlder(supabase, userId, "AI_INSIGHT", inserted?.id ?? null);
      await pruneNotifications(supabase, userId);
    } catch (e) {
      console.error("notif hygiene failed", e);
    }
    if (skipPush) {
      return { sent: false, reason: preRead ? "MERGED_INTO_MORNING" : "DAILY_CAP", notification: inserted };
    }
  }

  const notificationIdStr = !forceTest && inserted?.id ? String(inserted.id) : "";

  const { data: pushRows } = await supabase
    .from("user_push_tokens")
    .select("id, fcm_token, private_preview")
    .eq("user_id", userId)
    .eq("enabled", true);

  const tokenSet = new Set<string>();
  const visiblePreviews = new Set<string>();
  if (settings?.fcm_token) tokenSet.add(String(settings.fcm_token));
  for (const pr of pushRows || []) {
    if (pr?.fcm_token) tokenSet.add(String(pr.fcm_token));
    if (pr?.private_preview === false) visiblePreviews.add(String(pr.fcm_token));
  }

  const fcmSa = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  const fcmConfigured = Boolean(fcmSa);
  if (fcmSa && tokenSet.size > 0) {
    const auth = await getFcmAccessToken(fcmSa);
    if (auth) {
      const notifIdStr = deterministicNotifId(`ai:${dateStr}:${insight.id}`);
      const lockOk = visiblePreviews.size < tokenSet.size ? await lockCopySupported(supabase, userId) : false;
      const results = await Promise.allSettled(
        Array.from(tokenSet).map(async (tk) => {
          const visible = visiblePreviews.has(tk);
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${auth.projectId}/messages:send`, {
            method: "POST",
            headers: { Authorization: `Bearer ${auth.token}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              message: {
                token: tk,
                // v384 — Telefonda tam metin; gizli önizlemede kilit ekranı için değersiz public_* (v390: eski APK'da tümüyle değersiz).
                data: ((d: Record<string, string>) => visible ? d : privateTokenData(d, privCopy, lockOk))({
                  type: "AI_INSIGHT",
                  channel: "ai_insights",
                  title: copy.title,
                  short_body: shortBody,
                  full_body: fullBody,
                  summary_text: forceTest ? "AI Özeti (Test)" : "AI Özeti",
                  tab: "weekly",
                  mode: "daily",
                  focus_card: "ai-daily-insight-card",
                  insight_id: String(insight.id || ""),
                  notification_id: notificationIdStr,
                  notif_id: notifIdStr,
                }),
                android: { priority: "high" },
              },
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (r.ok) {
            return true;
          }
          const errTxt = await r.text();
          if (errTxt.includes("UNREGISTERED") || errTxt.includes("INVALID_ARGUMENT")) {
            await supabase.from("user_push_tokens").update({ enabled: false }).eq("user_id", userId).eq("fcm_token", tk);
            if (settings?.fcm_token === tk) {
              await supabase.from("athlete_settings").update({ fcm_token: null }).eq("user_id", userId);
            }
          }
          return false;
        })
      );
      for (const res of results) {
        if (res.status === "fulfilled" && res.value === true) sentCount++;
        else failedCount++;
      }
      pushStatus = sentCount > 0 ? "SENT" : "FAILED";
      if (sentCount > 0) pushSentAt = new Date().toISOString();
    } else {
      pushStatus = "FAILED";
      failedCount = tokenSet.size;
    }
  }

  if (forceTest) {
    return {
      sent: sentCount > 0,
      sent_count: sentCount,
      failed_count: failedCount,
      token_count: tokenSet.size,
      fcm_configured: fcmConfigured,
    };
  }

  if (inserted?.id) {
    const { data: updatedNotif } = await supabase
      .from("notifications")
      .update({
        push_status: pushStatus,
        push_sent_at: pushSentAt,
      })
      .eq("id", inserted.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (updatedNotif) inserted = updatedNotif;
  }

  return {
    sent: true,
    sent_count: sentCount,
    failed_count: failedCount,
    token_count: tokenSet.size,
    fcm_configured: fcmConfigured,
    notification: inserted,
  };
}

function avgNums(arr: any[], key: string): number | null {
  const nums = arr.map((x) => Number(x?.[key])).filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1));
}

function buildDeterministicInsight(
  firstName: string | null,
  todayBio: any,
  trendSummary: any,
  latestAct: any,
  critical: boolean,
  shortNight: boolean
) {
  const namePrefix = firstName ? `${firstName}, ` : "";
  if (critical) {
    return {
      category: "toparlanma",
      title: "Önce Uyarına Bak",
      summary: `${namePrefix}son ölçümlerinden biri kritik uyarı verdi. Günü sakin geçirip değerlerini izlemek en doğrusu.`,
      action_tip: "Bugün dinlen ve uyarının ayrıntısını aç; kendini kötü hissediyorsan bir hekime danış.",
    };
  }
  const hasNewActToday = Boolean(latestAct?.start_time_local && toIstanbulDateStr(latestAct.start_time_local) === todayBio?.log_date);

  const hrvDiff =
    todayBio?.hrv_nightly_avg != null && trendSummary.hrv_14d != null
      ? Number(todayBio.hrv_nightly_avg) - trendSummary.hrv_14d
      : 0;
  const rhrDiff =
    todayBio?.rhr != null && trendSummary.rhr_14d != null
      ? Number(todayBio.rhr) - trendSummary.rhr_14d
      : 0;
  const sleepLow = shortNight || todayBio?.sleep_score != null && Number(todayBio.sleep_score) < 68;

  if (hasNewActToday && latestAct) {
    return {
      category: "antrenman",
      title: "Antrenman Yükü & Toparlanma Dengesi",
      summary: `${namePrefix}tamamladığın son ${latestAct.activity_name} seansının ardından otonom toparlanma kapasitenle mevcut yükün arasındaki denge önem kazandı. Son iki haftalık ritmin vücudunun bu tempoya uyum sağladığını gösteriyor.`,
      action_tip: "Seans sonrası kaybettiğin sıvıyı yerine koy ve sonraki öğününe protein ekle.",
    };
  }

  if (sleepLow || hrvDiff <= -4 || rhrDiff >= 3) {
    return {
      category: "uyku",
      title: "Toparlanma Önceliği",
      summary: `${namePrefix}son gece toparlanma işaretlerin iki haftalık normal ritmine göre vücudunun ek dinlenmeye ihtiyaç duyduğunu gösteriyor. Gün içinde vereceğin kısa molalar yarınki enerjini toplamana yardım eder.`,
      action_tip: "Öğleden sonra kafeini azalt ve yatmadan önce ekranı erken kapat.",
    };
  }

  if (hrvDiff >= 3 && rhrDiff <= 0) {
    return {
      category: "toparlanma",
      title: "Yükselen Toparlanma İvmesi",
      summary: `${namePrefix}uyku kaliten ve sinir sistemi dengen son iki haftalık ortalamanın üzerinde seyrederek antrenman yükünü verimli sindirdiğini gösteriyor. Son haftalardaki düzenin işe yarıyor.`,
      action_tip: "Bu düzeni sürdür: öğünlerini ve su içmeyi atlama.",
    };
  }

  return {
    category: "genel",
    title: "Dengeli Ritim & İstikrarlı İlerleme",
    summary: `${namePrefix}uyku düzenin, dinlenme nabzın ve günlük hareket hacmin son iki haftalık baz çizginle uyumlu bir denge içinde ilerliyor. İstikrarlı küçük adımlar uzun vadeli kondisyon temelini güçlendirmeye devam ediyor.`,
    action_tip: "Akşam birkaç dakika esneyip günü sakin kapat.",
  };
}

const AI_RETRY_MAX = 3;
const AI_RETRY_DELAY_MS = 20 * 60 * 1000;

async function generateOrFetchInsightForUser(
  supabase: any,
  userId: string,
  settings: any,
  aiConfig: UserAiConfig,
  dateStr: string,
  force = false,
  prevAiError: string | null = null,
  isCron = false
) {
  if (!settings?.ai_insights_enabled) {
    return { disabled: true, cached: false, insight: null };
  }

  const [{ data: pastInsights }, { data: latestActOnly }] = await Promise.all([
    supabase
      .from("ai_insights")
      .select("id, date, category, title, summary, action_tip, feedback, last_activity_id, created_at, ai_retry_at, ai_retry_count")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("activities")
      .select("activity_id")
      .eq("user_id", userId)
      .order("start_time_local", { ascending: false })
      .limit(1),
  ]);

  const latestActivityId = latestActOnly?.[0]?.activity_id != null ? Number(latestActOnly[0].activity_id) : null;
  const existingToday = (pastInsights || []).find((x: any) => x.date === dateStr) || null;

  // ai-insights-engine v30 — Bugünkü içgörü YZ geçici hatasıyla yedek metne düştüyse, yalnız zamanlayıcı (cronDispatch) çağrısında,
  // ai_retry_at geldiyse ve günde 3'ten az denendiyse YZ yeniden denenir; kullanıcı açılışı önbelleği beklemeden alır.
  const retryDue = Boolean(
    isCron &&
      !force &&
      existingToday?.ai_retry_at &&
      Date.parse(existingToday.ai_retry_at) <= Date.now() &&
      Number(existingToday.ai_retry_count || 0) < AI_RETRY_MAX
  );

  // Fast-exit deduplication: same day + no new workout added -> reuse existing insight without heavy queries or LLM calls
  if (
    !force &&
    !retryDue &&
    existingToday &&
    (existingToday.last_activity_id ?? null) === latestActivityId
  ) {
    return { disabled: false, cached: true, insight: existingToday };
  }

  const cutoff14 = shiftDateStr(dateStr, -13);
  const cutoff48hIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const pulvenia = isPulvenia(settings);
  const [{ data: bios14 }, { data: acts14 }, { data: bpRecent }, { data: ecgRecent }] = await Promise.all([
    supabase
      .from("daily_biometrics")
      .select("log_date, readiness_score, body_battery_max, sleep_score, sleep_seconds, deep_sleep_seconds, rem_sleep_seconds, sleep_stress_avg, hrv_nightly_avg, rhr, steps, stress_avg, active_kilocalories, red_flags")
      .eq("user_id", userId)
      .gte("log_date", cutoff14)
      .order("log_date", { ascending: false }),
    supabase
      .from("activities")
      .select("activity_id, activity_name, activity_type, start_time_local, duration_seconds, distance_meters, avg_hr, training_load, aerobic_te, anaerobic_te")
      .eq("user_id", userId)
      .gte("start_time_local", `${cutoff14}T00:00:00+03:00`)
      .order("start_time_local", { ascending: false })
      .limit(60),
    pulvenia ? { data: [] } : supabase
      .from("blood_pressure_logs")
      .select("measured_at, systolic, diastolic, pulse_bpm")
      .eq("user_id", userId)
      .gte("measured_at", cutoff48hIso)
      .order("measured_at", { ascending: false })
      .limit(1),
    pulvenia ? { data: [] } : supabase
      .from("ecg_records")
      .select("recorded_at, classification, avg_hr, symptoms")
      .eq("user_id", userId)
      .gte("recorded_at", cutoff48hIso)
      .order("recorded_at", { ascending: false })
      .limit(1),
  ]);

  const recentActs = acts14 || [];

  const recentBios = bios14 || [];
  const todayBio = recentBios.find((b: any) => b.log_date === dateStr) || recentBios[0] || null;
  const firstName = formatFirstName(settings?.display_name);

  if (!todayBio && recentActs.length === 0) {
    return { disabled: false, cached: false, insight: null, needs_garmin_data: true };
  }

  const cutoff7 = shiftDateStr(dateStr, -6);
  const last7Acts = recentActs.filter((a: any) => a.start_time_local && toIstanbulDateStr(a.start_time_local) >= cutoff7);
  const prev7Acts = recentActs.filter((a: any) => {
    if (!a.start_time_local) return false;
    const d = toIstanbulDateStr(a.start_time_local);
    return d < cutoff7 && d >= cutoff14;
  });

  const load7 = Number(last7Acts.reduce((s: number, a: any) => s + Number(a.training_load || 0), 0).toFixed(1));
  const loadPrev7 = Number(prev7Acts.reduce((s: number, a: any) => s + Number(a.training_load || 0), 0).toFixed(1));

  const trendSummary = {
    days_recorded_14d: recentBios.length,
    readiness_14d: avgNums(recentBios, "readiness_score"),
    sleep_14d: avgNums(recentBios, "sleep_score"),
    hrv_14d: avgNums(recentBios, "hrv_nightly_avg"),
    rhr_14d: avgNums(recentBios, "rhr"),
    steps_14d: avgNums(recentBios, "steps"),
    workouts_7d_count: last7Acts.length,
    training_load_7d: load7,
    training_load_prev_7d: loadPrev7,
  };

  const likedTopics = (pastInsights || [])
    .filter((i: any) => i.feedback === 1)
    .map((i: any) => i.category);
  const dislikedTopics = (pastInsights || [])
    .filter((i: any) => i.feedback === -1)
    .map((i: any) => i.category);

  // Kısa gece ölçüsü sabah raporuyla aynı (garmin-coach-engine): süre, hedefin ya da son 7 kaydın ortalamasının en az 1 saat altında.
  const sleepGoalH = Number(settings?.goals?.sleep_target_hours) || 7.5;
  const nightMin = Math.round(Number(todayBio?.sleep_seconds || 0) / 60);
  const usualMin = Number(avgNums(recentBios.slice(0, 7), "sleep_seconds") || 0) / 60;
  const shortNight = nightMin > 0 && Math.max(sleepGoalH * 60, usualMin) - nightMin >= 60;
  const lowHrv = todayBio?.hrv_nightly_avg != null && trendSummary.hrv_14d != null && Number(todayBio.hrv_nightly_avg) - trendSummary.hrv_14d <= -4;
  const nightNote = [
    shortNight ? "Son gece kısa uyudu: hiçbir alanda uykuyu övme, uykuyu olumlu bir neden olarak yazma." : "",
    lowHrv ? "HRV kendi 14 günlük ortalamasının altında: yüksek, iyi ya da yükseliyor diye anlatma." : "",
  ].filter(Boolean).join(" ");

  const todaySnapshot = todayBio
    ? {
        date: todayBio.log_date,
        is_today: todayBio.log_date === dateStr,
        readiness_score: todayBio.readiness_score,
        body_battery_max: todayBio.body_battery_max,
        sleep_score: todayBio.sleep_score,
        sleep_hours: todayBio.sleep_seconds ? Number((Number(todayBio.sleep_seconds) / 3600).toFixed(1)) : null,
        sleep_goal_hours: sleepGoalH,
        sleep_stress: todayBio.sleep_stress_avg,
        hrv: todayBio.hrv_nightly_avg,
        rhr: todayBio.rhr,
        steps: todayBio.steps,
      }
    : null;

  const latestActSummary = recentActs[0]
    ? {
        type: recentActs[0].activity_type,
        date: recentActs[0].start_time_local ? toIstanbulDateStr(recentActs[0].start_time_local) : null,
        duration_min: Math.round(Number(recentActs[0].duration_seconds || 0) / 60),
        training_load: recentActs[0].training_load,
        aerobic_te: recentActs[0].aerobic_te,
        anaerobic_te: recentActs[0].anaerobic_te,
      }
    : null;

  const focusLabels: Record<string, string> = {
    sport: "Spor & Performans",
    health: "Sağlık & Toparlanma",
    daily: "Günlük Yaşam & Form",
  };
  let cycleSummaryNote = pulveniaRule(settings);
  if (settings?.gender === "female" && !pulvenia) {
    try {
      const { data: cycRows } = await supabase
        .from("menstrual_cycles")
        .select("start_date")
        .eq("user_id", userId)
        .order("start_date", { ascending: false })
        .limit(2);
      const latestStart = cycRows?.[0]?.start_date ? String(cycRows[0].start_date).slice(0, 10) : null;
      if (latestStart) {
        const cLen = Number(settings?.cycle_length_days || 28);
        const pLen = Number(settings?.period_length_days || 5);
        const diffD = Math.floor((Date.parse(`${dateStr}T12:00:00Z`) - Date.parse(`${latestStart}T12:00:00Z`)) / 86400000);
        if (Number.isFinite(diffD) && diffD >= 0 && diffD <= 50) {
          const dayNum = diffD + 1;
          const ovul = Math.max(pLen + 3, cLen - 14);
          const ph = dayNum <= pLen ? "Regl Dönemi" : dayNum < ovul - 1 ? "Foliküler Faz" : dayNum <= ovul + 1 ? "Yumurtlama Penceresi" : "Luteal Faz";
          cycleSummaryNote = `Döngü Bağlamı: ${ph}.`;
        }
      }
    } catch (_) {}
  }

  const cardioNotes: string[] = [];
  const latestBp = bpRecent?.[0] || null;
  if (latestBp) {
    const sys = Number(latestBp.systolic);
    const dia = Number(latestBp.diastolic);
    const isHigh = sys >= 140 || dia >= 90;
    cardioNotes.push(
      isHigh
        ? `YÜKSEK TANSİYON UYARISI (son 48s): ${sys}/${dia} mmHg${latestBp.pulse_bpm ? ` (nabız ${latestBp.pulse_bpm})` : ""} — bugün yüksek yoğunluklu yükten kaçın, sakin toparlanma öner.`
        : `Son Tansiyon (48s): ${sys}/${dia} mmHg${latestBp.pulse_bpm ? ` (nabız ${latestBp.pulse_bpm})` : ""}.`
    );
  }
  const latestEcg = ecgRecent?.[0] || null;
  if (latestEcg) {
    const cls = String(latestEcg.classification || "");
    const clsLabels: Record<string, string> = {
      sinus_rhythm: "Sinüs Ritmi",
      afib: "AFib (Atriyal Fibrilasyon)",
      high_hr: "Yüksek Nabız",
      low_hr: "Düşük Nabız",
      inconclusive: "Sonuçsuz",
      poor_recording: "Zayıf Kayıt",
    };
    const clsTr = clsLabels[cls] || cls;
    cardioNotes.push(
      cls === "afib"
        ? `AFib UYARISI (son 48s EKG${latestEcg.avg_hr ? `, ort. ${latestEcg.avg_hr} bpm` : ""}) — kesinlikle yüksek yoğunluk önerme, dinlenme ve doktor takibi hatırlat.`
        : `Son EKG (48s): ${clsTr}${latestEcg.avg_hr ? `, ort. ${latestEcg.avg_hr} bpm` : ""}.`
    );
  }
  // Bugünün ölçüm uyarıları. "Kritik" ölçütü uygulamadaki "Kritik ikaz" gibi: bugünün ölçümü, son 24 saatin tansiyonu ve EKG'si.
  // Uygulamadan farkı: metin gün boyu kaldığı için dünkü ölçümün uyarısı sayılmaz.
  const flags = todayBio?.log_date === dateStr && Array.isArray(todayBio.red_flags) ? shownFlags(todayBio.red_flags, settings) : [];
  const criticalFlag = flags.some((f: any) => f?.severity === "CRITICAL");
  if (flags.length) {
    cardioNotes.push(`${criticalFlag ? "KRİTİK SAĞLIK UYARISI" : "Dikkat isteyen ölçümler"} (bugün): ${flags.map((f: any) => f?.message).filter(Boolean).join("; ")}${criticalFlag ? " — iyi bir gün gibi anlatma, dinlenmeyi öner" : ""}.`);
  }
  const within24h = (iso: unknown) => Date.parse(String(iso)) >= Date.now() - 24 * 3600 * 1000;
  const critical = criticalFlag ||
    Boolean(latestBp && within24h(latestBp.measured_at) && (Number(latestBp.systolic) >= 160 || Number(latestBp.diastolic) >= 100)) ||
    Boolean(latestEcg && within24h(latestEcg.recorded_at) && latestEcg.classification === "afib");
  const cardioSummaryNote = cardioNotes.join(" ");

  const userPrompt = `Bugünün tarihi: ${dateStr}
Kullanıcı Odağı: ${focusLabels[String(settings?.focus_mode || "sport")] || "Spor & Performans"}
${cycleSummaryNote}
${cardioSummaryNote}
${buildSurveyPromptNote(settings)}
Kural: günün antrenmanını ve yatış saatini uygulamadaki "Bugünün planı" gösterir ve gün içinde günceller. Bu yüzden başlıkta, özette ve öneride antrenman türü, süresi ya da yoğunluğu, adım hedefi ve yatış saati verme; "bugün yüklenmeye hazırsın" gibi yönlendirme yapma. Dinlenmeyi yalnız yukarıda bir UYARI varsa öner.
Güncel Biyometrik Durum: ${JSON.stringify(todaySnapshot)}
${nightNote}
Son 14 Günlük Ortalamalar ve Yük Trendi: ${JSON.stringify(trendSummary)}
En Son Aktivite: ${JSON.stringify(latestActSummary)}
Kullanıcının Geçmiş İçgörü Tercihleri (Beğenilenler): ${JSON.stringify(likedTopics)}
Kullanıcının Beğenmediği İçgörüler (bu tarz yaklaşım/tekrardan kaçın): ${JSON.stringify(dislikedTopics)}

Tam olarak şu geçerli JSON şemasını döndür:
{
  "category": "uyku | antrenman | toparlanma | genel",
  "title": "En fazla 5-6 kelimelik kısa dikkat çekici konu başlığı (başlık içine sporcunun adını yazma)",
  "summary": "Sayıları listeleyip tekrar etmeden uyku, HRV, aktivite ve antrenman yükü ilişkilerini yorumlayan en fazla 2-3 cümlelik net, motive edici özet; antrenman önerisi içermez",
  "action_tip": "Bugün uygulanabilecek tek cümlelik somut öneri; antrenman, adım hedefi ve yatış saati dışında (su, öğün, kafein, ekran, kısa mola, nefes, esneme gibi)"
}`;

  // v194 — Merkezi paket kuralı: plan çağrı anında bildirilir (Temel → PLAN_REQUIRED, sağlayıcıya gidilmez).
  const aiRes = await callAiJson(withPlanTier(aiConfig, resolveEffectiveTier(settings, userId), settings), {
    prompt: userPrompt,
    systemPrompt: SYSTEM_PROMPT,
    temperature: 0.35,
    maxOutputTokens: 800,
    timeoutMs: 22000,
    totalDeadlineMs: 45000,
    usage: { userId, feature: "daily_insight" },
  }, supabase);
  await recordPersonalAiStatus(supabase, userId, prevAiError, aiRes);

  const aiParsed = aiRes.ok ? aiRes.data : null;
  const aiOut =
    aiParsed && typeof aiParsed === "object" && aiParsed.title && aiParsed.summary && aiParsed.action_tip
      ? aiParsed
      : null;

  if (aiConfig.isPersonal && !isAiOff(aiRes.errorCode) && (!aiRes.ok || !aiOut)) {
    const errMsg = aiRes.errorMessage || "Kişisel YZ anahtarınız geçerli bir yanıt döndürmedi.";
    if (isCron) {
      throw new Error(errMsg);
    }
    throw Object.assign(new Error(errMsg), { code: "PERSONAL_AI_ERROR", httpStatus: 502 });
  }

  const fallback = buildDeterministicInsight(firstName, todayBio, trendSummary, recentActs[0], critical, shortNight);

  const rawCat = String(aiOut?.category || fallback.category).toLowerCase().trim();
  const category = VALID_CATEGORIES.has(rawCat) ? rawCat : "genel";
  const title = String(aiOut?.title || fallback.title).trim().slice(0, 110);
  const summary = String(aiOut?.summary || fallback.summary).trim();
  const action_tip = String(aiOut?.action_tip || fallback.action_tip).trim();

  // ai-insights-engine v30 — Ortak havuzda YZ denendi ama yanıt alınamadıysa (geçici hata) yedek metin yeniden denenmek üzere işaretlenir.
  const retryable =
    !aiOut &&
    !aiConfig.isPersonal &&
    (aiRes.attempts ?? 0) > 0 &&
    aiRes.errorCode !== "INVALID_KEY" &&
    aiRes.errorCode !== "MODEL_NOT_FOUND";
  const nextRetryAt = retryable ? new Date(Date.now() + AI_RETRY_DELAY_MS).toISOString() : null;

  if (retryDue && existingToday && (existingToday.last_activity_id ?? null) === latestActivityId) {
    // Yeniden deneme aynı satırı günceller: başarıda içerik YZ'ninkiyle değişir, başarısızlıkta yalnız sayaç ilerler.
    const patch = aiOut
      ? { category, title, summary, action_tip, ai_retry_at: null }
      : { ai_retry_at: nextRetryAt, ai_retry_count: Number(existingToday.ai_retry_count || 0) + 1 };
    const { data: updated, error: updErr } = await supabase
      .from("ai_insights")
      .update(patch)
      .eq("id", existingToday.id)
      .select("*")
      .single();
    if (updErr) throw new Error(updErr.message);
    return { disabled: false, cached: !aiOut, insight: updated };
  }

  const { data: inserted, error: insErr } = await supabase
    .from("ai_insights")
    .insert({
      user_id: userId,
      date: dateStr,
      category,
      title,
      summary,
      action_tip,
      last_activity_id: latestActivityId,
      ai_retry_at: nextRetryAt,
    })
    .select("*")
    .single();

  if (insErr) throw new Error(insErr.message);

  return { disabled: false, cached: false, insight: inserted };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let body: any = {};
    if (req.method === "POST") {
      try {
        body = await req.json();
      } catch (_) {}
    } else {
      const url = new URL(req.url);
      body.action = url.searchParams.get("action") || "health";
    }

    const action = String(body.action || "getLatestInsight");
    const ist = getIstanbulNow();

    if (action === "health") {
      return jsonResp({
        ok: true,
        service: "ai-insights-engine",
        timezone: "Europe/Istanbul",
        local_now: ist,
      }, 200, req);
    }

    if (action === "nativeQuickAction") {
      const actionToken = String(req.headers.get("x-notif-action-token") || body.action_token || "").trim();
      const verifiedUserId = await verifyNotifActionToken(supabase, actionToken);
      if (!verifiedUserId) {
        return jsonResp({ ok: false, error: "Geçersiz veya eksik bildirim aksiyon anahtarı." }, 401, req);
      }

      const kind = String(body.kind || "").trim();
      if (kind === "mark_read") {
        const marked = await markNotificationReadSafe(
          supabase,
          verifiedUserId,
          body.notification_id,
          body.type
        );
        return jsonResp({ ok: true, kind: "mark_read", marked }, 200, req);
      }

      // v372 — Sağlık uyarısında "Anladım": okundu + onaylandı (İkazlar paneli bunu okur).
      if (kind === "ack_alert") {
        const rawId = String(body.notification_id || "").trim();
        if (!UUID_RE.test(rawId)) return jsonResp({ ok: false, error: "Geçersiz bildirim." }, 400, req);
        const { data: row } = await supabase.from("notifications").select("payload")
          .eq("id", rawId).eq("user_id", verifiedUserId).eq("type", "HEALTH_ALERT").maybeSingle();
        if (!row) return jsonResp({ ok: false, error: "Bildirim bulunamadı." }, 404, req);
        const { error: ackErr } = await supabase.from("notifications")
          .update({ read_at: new Date().toISOString(), payload: { ...(row.payload || {}), acknowledged: true } })
          .eq("id", rawId).eq("user_id", verifiedUserId);
        if (ackErr) console.error("nativeQuickAction ack_alert err:", ackErr);
        return jsonResp({ ok: !ackErr, kind: "ack_alert" }, ackErr ? 400 : 200, req);
      }

      if (kind === "ai_feedback") {
        const insightId = String(body.insight_id || "").trim();
        const fb = Number(body.feedback);
        if (!insightId || (fb !== 1 && fb !== -1)) {
          return jsonResp({ ok: false, error: "Geçersiz insight_id veya feedback." }, 400, req);
        }
        if (insightId.startsWith("test-")) {
          return jsonResp({ ok: true, kind: "ai_feedback", feedback: fb, test: true }, 200, req);
        }
        if (!UUID_RE.test(insightId)) {
          return jsonResp({ ok: false, error: "Geçersiz insight_id formatı." }, 400, req);
        }
        const { data: existing, error: fetchErr } = await supabase
          .from("ai_insights")
          .select("id, feedback")
          .eq("id", insightId)
          .eq("user_id", verifiedUserId)
          .maybeSingle();
        if (fetchErr || !existing) {
          return jsonResp({ ok: false, error: "Öneri kaydı bulunamadı." }, 404, req);
        }
        if (existing.feedback !== null) {
          if (body.notification_id) {
            await markNotificationReadSafe(supabase, verifiedUserId, body.notification_id, "AI_INSIGHT");
          }
          return jsonResp({ ok: true, kind: "ai_feedback", already_voted: true, feedback: existing.feedback }, 200, req);
        }
        const { error: updErr } = await supabase
          .from("ai_insights")
          .update({ feedback: fb })
          .eq("id", insightId)
          .eq("user_id", verifiedUserId);
        if (updErr) {
          console.error("nativeQuickAction ai_feedback err:", updErr);
          return jsonResp({ ok: false, error: "Geri bildirim kaydedilemedi." }, 400, req);
        }
        if (body.notification_id) {
          await markNotificationReadSafe(supabase, verifiedUserId, body.notification_id, "AI_INSIGHT");
        }
        return jsonResp({ ok: true, kind: "ai_feedback", feedback: fb }, 200, req);
      }

      if (kind === "med_taken") {
        const medicationId = String(body.medication_id || "").trim();
        const logDate = String(body.log_date || ist.dateStr).trim();
        const timeSlot = String(body.time_slot || "").trim();
        if (
          !UUID_RE.test(medicationId) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(logDate) ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(timeSlot)
        ) {
          return jsonResp({ ok: false, error: "Geçersiz ilaç dozu parametreleri." }, 400, req);
        }

        const { data: medRow } = await supabase
          .from("medications")
          .select("id")
          .eq("id", medicationId)
          .eq("user_id", verifiedUserId)
          .maybeSingle();
        if (!medRow) {
          return jsonResp({ ok: false, error: "İlaç kaydı bulunamadı." }, 404, req);
        }

        const { error: logErr } = await supabase
          .from("medication_logs")
          .upsert(
            {
              user_id: verifiedUserId,
              medication_id: medicationId,
              log_date: logDate,
              time_slot: timeSlot,
              taken_at: new Date().toISOString(),
            },
            { onConflict: "medication_id,log_date,time_slot", ignoreDuplicates: true }
          );
        if (logErr) return jsonResp({ ok: false, error: logErr.message }, 400, req);
        return jsonResp({ ok: true, kind: "med_taken", medication_id: medicationId, log_date: logDate, time_slot: timeSlot }, 200, req);
      }

      if (kind === "add_water") {
        const amountMl = Math.round(Number(body.amount_ml || 250));
        if (!Number.isFinite(amountMl) || amountMl < 50 || amountMl > 2000) {
          return jsonResp({ ok: false, error: "Geçersiz su miktarı." }, 400, req);
        }
        const logDate = String(body.log_date || ist.dateStr).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
          return jsonResp({ ok: false, error: "Geçersiz tarih formatı." }, 400, req);
        }
        const rawActId = body.activity_id != null && String(body.activity_id).trim() !== "" ? Number(body.activity_id) : null;
        const activityId = rawActId != null && Number.isFinite(rawActId) && rawActId > 0 ? Math.trunc(rawActId) : null;

        const { error: insErr } = await supabase
          .from("hydration_logs")
          .insert({
            user_id: verifiedUserId,
            log_date: logDate,
            amount_ml: amountMl,
            activity_id: activityId,
            source: "notif_action",
          });
        if (insErr) return jsonResp({ ok: false, error: insErr.message }, 400, req);

        const { data: dayRows, error: sumErr } = await supabase
          .from("hydration_logs")
          .select("amount_ml")
          .eq("user_id", verifiedUserId)
          .eq("log_date", logDate);
        if (sumErr) return jsonResp({ ok: false, error: sumErr.message }, 400, req);

        const todayTotalMl = (dayRows || []).reduce((acc: number, r: any) => acc + (Number(r.amount_ml) || 0), 0);
        if (body.notification_id) {
          await markNotificationReadSafe(supabase, verifiedUserId, body.notification_id);
        }
        return jsonResp({ ok: true, kind: "add_water", amount_ml: amountMl, log_date: logDate, today_total_ml: todayTotalMl }, 200, req);
      }

      return jsonResp({ ok: false, error: `Bilinmeyen quick action türü: ${kind}` }, 400, req);
    }

    const authUser = await getAuthenticatedUser(req, supabase);

    // 2026-12-11 — Ortak havuz sağlayıcı öz-testi (Gemini modelleri + Groq + Cloudflare); yalnız zamanlayıcı kimliğiyle.
    if (action === "poolSelfTest") {
      if (authUser || !(await verifyCronSecret(req, supabase))) {
        return jsonResp({ ok: false, error: "Yetkisiz." }, 401, req);
      }
      return jsonResp({ ok: true, action: "poolSelfTest", results: await testPoolProviders() }, 200, req);
    }

    if (action === "cronDispatch") {
      if (authUser) {
        return jsonResp({ ok: false, error: "cronDispatch yalnızca sistem zamanlayıcısı içindir." }, 403, req);
      }
      const cronAllowed = await verifyCronSecret(req, supabase);
      if (!cronAllowed) {
        return jsonResp({ ok: false, error: "Yetkisiz cron çağrısı." }, 401, req);
      }

      const { data: allSettings } = await supabase
        .from("athlete_settings")
        .select("user_id, display_name, ai_insights_enabled, daily_notification_enabled, notification_time, fcm_token, focus_mode, gender, is_active, role, plan_tier, plan_expires_at, trial_ends_at, store_tier, store_expires_at, ai_consent, adult_confirmed, birth_date, birth_year, client_info, cycle_length_days, period_length_days, goals, onboarding_survey, deletion_requested_at")
        .not("user_id", "is", null)
        .eq("ai_insights_enabled", true)
        .eq("daily_notification_enabled", true);

      const eligibleSettings = (allSettings || []).filter((s: any) => {
        if (s.is_active === false) return false;
        if (s.deletion_requested_at) return false; // silinmeyi bekleyen hesap
        if (resolveEffectiveTier(s, s.user_id) === "free") return false;
        const m = String(s.notification_time || "09:00").match(/^(\d{2}):(\d{2})$/);
        const targetH = m ? Number(m[1]) : 9;
        const targetM = m ? Number(m[2]) : 0;
        const targetMin = targetH * 60 + targetM;
        const diff = (ist.minuteOfDay - targetMin + 1440) % 1440;
        return diff >= 0 && diff < 25;
      });

      // ai-insights-engine v30 — Bildirim penceresi dışında olup bugünkü içgörüsü yeniden denenmeyi bekleyenler (yedek metin); bunlara
      // bildirim gönderilmez, yalnız içgörü yenilenir.
      const windowIds = new Set(eligibleSettings.map((s: any) => s.user_id));
      const { data: dueRows } = await supabase
        .from("ai_insights")
        .select("user_id")
        .eq("date", ist.dateStr)
        .lte("ai_retry_at", new Date().toISOString())
        .lt("ai_retry_count", AI_RETRY_MAX);
      const dueIds = new Set((dueRows || []).map((r: any) => r.user_id));
      const retryOnlySettings = (allSettings || []).filter(
        (s: any) =>
          dueIds.has(s.user_id) &&
          !windowIds.has(s.user_id) &&
          s.is_active !== false &&
          !s.deletion_requested_at &&
          resolveEffectiveTier(s, s.user_id) !== "free"
      );
      const runSettings = [...eligibleSettings, ...retryOnlySettings];

      if (runSettings.length === 0) {
        return jsonResp(
          {
            ok: true,
            action: "cronDispatch",
            processed: 0,
            skipped_outside_window: (allSettings || []).length,
            sent_count: 0,
            failed_count: 0,
          },
          200,
          req
        );
      }

      const { data: allInts } = await supabase.rpc("get_user_integration_secrets", { p_user_id: null });
      const intMap = new Map<string, { aiConfig: UserAiConfig; prevAiError: string | null }>();
      for (const item of allInts || []) {
        intMap.set(item.user_id, {
          aiConfig: resolveUserAiConfig(item),
          prevAiError: item.ai_last_error || null,
        });
      }

      let processed = 0;
      let sentCount = 0;
      let failedCount = 0;
      for (const s of runSettings) {
        const uid = s.user_id;
        processed++;
        try {
          const uInt = intMap.get(uid) || {
            aiConfig: resolveUserAiConfig(null),
            prevAiError: null,
          };
          const gen = await generateOrFetchInsightForUser(
            supabase,
            uid,
            s,
            uInt.aiConfig,
            ist.dateStr,
            false,
            uInt.prevAiError,
            true
          );

          if (gen.insight && s.daily_notification_enabled && windowIds.has(uid)) {
            const notifResult = await sendFcmAndInAppNotification(supabase, uid, s, gen.insight, ist.dateStr);
            if (notifResult?.sent) sentCount++;
          }
        } catch (err) {
          failedCount++;
          console.error("ai-insights cronDispatch err:", err);
        }
      }

      return jsonResp({ ok: true, action: "cronDispatch", processed, sent_count: sentCount, failed_count: failedCount }, 200, req);
    }

    if (!authUser) {
      return jsonResp({ ok: false, error: "Bu işlem için oturum açmanız gerekiyor." }, 401, req);
    }

    const userId = authUser.id;
    const [{ data: settings }, { data: integRows }] = await Promise.all([
      supabase
        .from("athlete_settings")
        .select("user_id, display_name, ai_insights_enabled, daily_notification_enabled, notification_time, fcm_token, notif_token_version, focus_mode, gender, is_active, role, plan_tier, plan_expires_at, trial_ends_at, store_tier, store_expires_at, ai_consent, adult_confirmed, birth_date, birth_year, client_info, cycle_length_days, period_length_days, goals, onboarding_survey, deletion_requested_at")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase.rpc("get_user_integration_secrets", { p_user_id: userId }),
    ]);
    const integ = Array.isArray(integRows) ? integRows[0] || null : integRows || null;
    const userAiConfig = resolveUserAiConfig(integ);
    const prevAiError = integ?.ai_last_error || null;

    let activeSettings = settings;
    if (!activeSettings) {
      const { data: inserted } = await supabase
        .from("athlete_settings")
        .insert({
          user_id: userId,
          display_name: authUser.user_metadata?.display_name || String(authUser.email || "Sporcu").split("@")[0],
        })
        .select("*")
        .single();
      activeSettings = inserted;
    }

    if (activeSettings?.is_active === false) {
      return jsonResp({ ok: false, error: "Hesabınız yönetici tarafından pasife alınmıştır." }, 403, req);
    }

    const tokenVer = Number(activeSettings?.notif_token_version ?? 1) || 1;

    if (action === "revokeNotifActionTokens") {
      const nextVer = tokenVer + 1;
      const { error: revErr } = await supabase
        .from("athlete_settings")
        .update({ notif_token_version: nextVer, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
      if (revErr) {
        return jsonResp({ ok: false, error: "Aksiyon anahtarı iptal edilemedi." }, 500, req);
      }
      return jsonResp({ ok: true, notif_token_version: nextVer }, 200, req);
    }

    if (action === "getLatestInsight") {
      const [{ data: list }, nativeActionToken] = await Promise.all([
        supabase
          .from("ai_insights")
          .select("*")
          .eq("user_id", userId)
          .order("date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(5),
        signNotifActionToken(supabase, userId, tokenVer),
      ]);

      return jsonResp({
        ok: true,
        today: ist.dateStr,
        native_action_token: nativeActionToken,
        preferences: {
          ai_insights_enabled: activeSettings?.ai_insights_enabled !== false,
          daily_notification_enabled: activeSettings?.daily_notification_enabled !== false,
          notification_time: activeSettings?.notification_time || "09:00",
        },
        insight: (list || []).find((x: any) => x.date === ist.dateStr) || list?.[0] || null,
        history: list || [],
      }, 200, req);
    }

    if (action === "generateInsight") {
      if (resolveEffectiveTier(activeSettings, userId) === "free") {
        return jsonResp(
          {
            ok: false,
            code: "UPGRADE_REQUIRED",
            required_tier: "plus",
            error: "Günlük Akıllı Özet için Plus veya Pro plan gereklidir.",
          },
          403,
          req
        );
      }
      const forceGen = Boolean(body.force);
      if (forceGen && !userAiConfig.isPersonal) {
        const { data: qData } = await supabase.rpc("consume_ai_quota", {
          p_user_id: userId,
          p_action: "generateInsight_force",
          p_limit: 10,
        });
        if (qData && qData.allowed === false) {
          return jsonResp({ ok: false, error: "Günlük AI özeti yenileme sınırına (10) ulaşıldı." }, 429, req);
        }
      }
      try {
        const [res, nativeActionToken] = await Promise.all([
          generateOrFetchInsightForUser(
            supabase,
            userId,
            activeSettings,
            userAiConfig,
            ist.dateStr,
            forceGen,
            prevAiError,
            false
          ),
          signNotifActionToken(supabase, userId, tokenVer),
        ]);
        return jsonResp({
          ok: true,
          today: ist.dateStr,
          native_action_token: nativeActionToken,
          preferences: {
            ai_insights_enabled: activeSettings?.ai_insights_enabled !== false,
            daily_notification_enabled: activeSettings?.daily_notification_enabled !== false,
            notification_time: activeSettings?.notification_time || "09:00",
          },
          ...res,
        }, 200, req);
      } catch (aiErr: any) {
        if (aiErr?.code === "PERSONAL_AI_ERROR") {
          return jsonResp(
            { ok: false, code: "PERSONAL_AI_ERROR", error: aiErr.message },
            aiErr.httpStatus || 502,
            req
          );
        }
        throw aiErr;
      }
    }

    if (action === "submitFeedback") {
      const insightId = String(body.insight_id || "").trim();
      const fb = Number(body.feedback);
      if (!UUID_RE.test(insightId)) {
        return jsonResp({ ok: false, error: "Geçersiz insight_id formatı." }, 400, req);
      }
      if (fb !== 1 && fb !== -1) {
        return jsonResp({ ok: false, error: "feedback yalnızca 1 veya -1 olabilir." }, 400, req);
      }

      const { data: existing, error: fetchErr } = await supabase
        .from("ai_insights")
        .select("*")
        .eq("id", insightId)
        .eq("user_id", userId)
        .single();

      if (fetchErr || !existing) {
        return jsonResp({ ok: false, error: fetchErr?.message || "Öneri bulunamadı." }, 404, req);
      }

      if (existing.feedback !== null) {
        return jsonResp({ ok: true, already_voted: true, insight: existing }, 200, req);
      }

      const { data: updated, error: updErr } = await supabase
        .from("ai_insights")
        .update({ feedback: fb })
        .eq("id", insightId)
        .eq("user_id", userId)
        .select("*")
        .single();

      if (updErr) return jsonResp({ ok: false, error: updErr.message }, 400, req);
      return jsonResp({ ok: true, insight: updated }, 200, req);
    }

    if (action === "updatePreferences") {
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (typeof body.ai_insights_enabled === "boolean") {
        patch.ai_insights_enabled = body.ai_insights_enabled;
      }
      if (typeof body.daily_notification_enabled === "boolean") {
        patch.daily_notification_enabled = body.daily_notification_enabled;
      }
      if (body.notification_time != null) {
        const timeStr = String(body.notification_time).trim();
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr)) {
          return jsonResp({ ok: false, error: "Geçersiz bildirim saati formatı (HH:MM)." }, 400, req);
        }
        patch.notification_time = timeStr;
      }
      if (body.fcm_token !== undefined) {
        patch.fcm_token = body.fcm_token ? String(body.fcm_token).trim() : null;
      }

      const { data: updatedSet, error: setErr } = await supabase
        .from("athlete_settings")
        .update(patch)
        .eq("user_id", userId)
        .select("*")
        .single();

      if (setErr) return jsonResp({ ok: false, error: setErr.message }, 400, req);

      if (body.fcm_token) {
        await supabase.from("user_push_tokens").upsert(
          {
            user_id: userId,
            platform: "android",
            fcm_token: String(body.fcm_token).trim(),
            enabled: true,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,fcm_token" }
        );
      }

      const nativeActionToken = await signNotifActionToken(supabase, userId, updatedSet?.notif_token_version ?? tokenVer);
      return jsonResp({
        ok: true,
        native_action_token: nativeActionToken,
        preferences: {
          ai_insights_enabled: updatedSet.ai_insights_enabled !== false,
          daily_notification_enabled: updatedSet.daily_notification_enabled !== false,
          notification_time: updatedSet.notification_time || "09:00",
          has_fcm_token: Boolean(updatedSet.fcm_token),
        },
      }, 200, req);
    }

    if (action === "sendTestPush") {
      // Deneme bildirimi özet üretmez, kayıt yazmaz: bugünün hazır özeti, yoksa örnek metin gider.
      const { data: todays } = await supabase
        .from("ai_insights")
        .select("id, title, summary, action_tip")
        .eq("user_id", userId)
        .eq("date", ist.dateStr)
        .order("created_at", { ascending: false })
        .limit(1);
      const insightObj = todays?.[0] || {
        id: `test-${ist.dateStr}`,
        title: "Deneme Bildirimi",
        summary: "Günün özeti hazır olduğunda buna benzer bir bildirim gelir.",
        action_tip: "Bildirime dokununca uygulamadaki özet kartı açılır.",
      };
      const pushRes = await sendFcmAndInAppNotification(
        supabase,
        userId,
        activeSettings,
        insightObj,
        ist.dateStr,
        true
      );
      return jsonResp({
        ok: true,
        ...pushRes,
      }, 200, req);
    }

    return jsonResp({ ok: false, error: `Bilinmeyen action: ${action}` }, 400, req);
  } catch (err) {
    console.error("ai-insights-engine err:", err);
    return jsonResp({ ok: false, error: "Sunucu hatası oluştu." }, 500, req);
  }
});
