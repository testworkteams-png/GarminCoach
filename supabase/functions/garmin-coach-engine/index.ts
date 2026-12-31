import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { readGarminFit } from "../_shared/garmin-fit.ts";
import { createClient } from "@supabase/supabase-js";
import {
  callAiJson,
  normalizeAiProvider,
  recordPersonalAiStatus,
  resolveUserAiConfig,
  testAiProviderConnection,
  validateAiModelId,
  type AiJsonResult,
  type AiProvider,
  type UserAiConfig,
  withPlanTier,
  ageConflicts,
  AI_CONSENT_REQUIRED_MESSAGE,
  aiAllowedForTier,
  hasAiConsent,
  isAiOff,
} from "../_shared/ai-client.ts";
import { buildSurveyPromptNote, coachChatMemory, coachChatStyle, coachHrvLine, isPulvenia, pulveniaMedicalAnswer, pulveniaRule, shownFlags, type GoalFeature } from "../_shared/goal-templates.ts";
import { buildFeedbackPrompt, cleanFeedbackText, isCoachReport, normalizeTriage, ruleVerdict } from "../_shared/feedback-triage.ts";
import {
  CAPPED_TYPES,
  DAILY_PUSH_CAP,
  RETIRE_TYPES,
  cappedPushesToday,
  clipText,
  inQuietHours,
  istanbulNow,
  pruneNotifications,
  describedCopy,
  lockCopySupported,
  privatePushCopy,
  privateTokenData,
  pushCopy,
  quietExempt,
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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret, x-hc-sync-token",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Vary": "Origin",
  };
}

// Konum bilinmiyorsa (DEFAULT) şehir de bilinmez; eski kayıttaki sabit şehir kullanıcının yeri sayılmaz.
const knownCity = (settings: any): string | null =>
  settings?.location_source === "DEFAULT" ? null : settings?.active_city || null;
const DEFAULT_GARMIN_BASE = "https://personal.connectapi.garmin.com";
const OWNER_EMAIL = "ali@garmincoach.local";
const OWNER_UUID = "c4953941-0b4f-42b1-b18c-a3c8693aa32f";
const PUBLIC_REGISTRATION_ENABLED = true;
const SIGNUP_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const DEVICE_CAPABILITY_PRESET_VERSION = 2;

const DEVICE_CAPABILITY_PRESETS: Record<string, Record<string, boolean>> = {
  garmin_pro: {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: true, fitness_age: true, floors: true,
    training_readiness: true, gps: true,
  },
  garmin_lifestyle: {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: true,
    training_readiness: false, gps: true,
  },
  garmin_lily: {
    body_battery: true, hrv: false, skin_temp: false, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: false,
    training_readiness: false, gps: false,
  },
  garmin_forerunner_mid: {
    body_battery: true, hrv: true, skin_temp: true, spo2: true, respiration: true,
    stress: true, vo2_max: true, endurance_score: false, fitness_age: true, floors: true,
    training_readiness: true, gps: true,
  },
  // v66 — Galaxy Watch Ultra doğrulaması: Energy Score/stres/HRV/solunum/cilt ısısı/kat yazılmaz,
  // SpO₂ ve VO₂ Max gelir (RHR yoksa uyku nabzı/min_hr yedeği üretilir); eksik kalanlar veri gelince otomatik açılır.
  samsung: {
    body_battery: false, hrv: false, skin_temp: false, spo2: true, respiration: false,
    stress: false, vo2_max: true, endurance_score: false, fitness_age: false, floors: false,
    training_readiness: false, gps: true,
  },
  // v60 — Fitbit / Pixel Watch verisi Google Health → Health Connect üzerinden gelir; kesin olanlar adım, nabız,
  // uyku, egzersiz, kilo. Diğerleri kapalı başlar, veri gelince istemci otomatik açar.
  fitbit: {
    body_battery: false, hrv: false, skin_temp: false, spo2: false, respiration: false,
    stress: false, vo2_max: false, endurance_score: false, fitness_age: false, floors: false,
    training_readiness: false, gps: true,
  },
};

function inferDeviceCapabilities(brand: string, modelName?: string | null, customCaps?: any): Record<string, any> {
  const b = String(brand || "garmin").toLowerCase();
  const m = String(modelName || "").toLowerCase();
  let base = DEVICE_CAPABILITY_PRESETS.garmin_lifestyle;
  if (b === "samsung") base = DEVICE_CAPABILITY_PRESETS.samsung;
  else if (b === "fitbit" || b === "other") base = DEVICE_CAPABILITY_PRESETS.fitbit;
  else if (/fenix|epix|forerunner\s*(955|965|970)|marq|enduro|tactix|descent/i.test(m)) base = DEVICE_CAPABILITY_PRESETS.garmin_pro;
  else if (/forerunner\s*(255|265|570)/i.test(m)) base = DEVICE_CAPABILITY_PRESETS.garmin_forerunner_mid;
  else if (/lily/i.test(m)) base = DEVICE_CAPABILITY_PRESETS.garmin_lily;
  else if (/venu|vivoactive|instinct/i.test(m)) base = DEVICE_CAPABILITY_PRESETS.garmin_lifestyle;

  const out: Record<string, any> = { ...base, _preset_v: DEVICE_CAPABILITY_PRESET_VERSION };
  const overrides: Record<string, boolean> = {};
  if (customCaps && typeof customCaps === "object" && !Array.isArray(customCaps)) {
    const rawOv = customCaps._overrides && typeof customCaps._overrides === "object" ? customCaps._overrides : null;
    if (rawOv) {
      for (const [k, v] of Object.entries(rawOv)) {
        if (typeof v === "boolean") {
          out[k] = v;
          overrides[k] = v;
        }
      }
    }
    for (const [k, v] of Object.entries(customCaps)) {
      if (k === "_preset_v" || k === "_overrides") continue;
      if (typeof v === "boolean") {
        out[k] = v;
        overrides[k] = v;
      }
    }
  }
  if (Object.keys(overrides).length > 0) out._overrides = overrides;
  return out;
}

function generateInviteCodeString(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += chars[bytes[i] % chars.length];
  return `GC-${suffix}`;
}

function computeMedianNum(nums: number[]): number | null {
  const clean = nums.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2;
}

function computeMenstrualPhaseContext(cycles: any[], settings: any, refDateStr: string) {
  if (settings?.gender !== "female") return null;
  const sorted = (Array.isArray(cycles) ? cycles : [])
    .filter((c) => c?.start_date)
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)));
  if (sorted.length === 0) return null;

  const lengths: number[] = [];
  for (let i = 0; i < Math.min(sorted.length - 1, 6); i++) {
    const d1 = Date.parse(`${sorted[i].start_date}T12:00:00Z`);
    const d2 = Date.parse(`${sorted[i + 1].start_date}T12:00:00Z`);
    const diff = Math.round((d1 - d2) / 86400000);
    if (diff >= 18 && diff <= 45) lengths.push(diff);
  }
  const avgCycleLen = lengths.length > 0
    ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
    : Number(settings?.cycle_length_days || 28);
  const periodLen = Math.max(2, Math.min(10, Number(settings?.period_length_days || 5)));

  const latestStart = String(sorted[0].start_date).slice(0, 10);
  const diffDays = Math.floor((Date.parse(`${refDateStr}T12:00:00Z`) - Date.parse(`${latestStart}T12:00:00Z`)) / 86400000);
  if (!Number.isFinite(diffDays) || diffDays < 0 || diffDays > 60) return null;

  const cycleDay = diffDays + 1;
  const ovulDay = Math.max(periodLen + 3, avgCycleLen - 14);
  let phase: "menstrual" | "follicular" | "ovulation" | "luteal" = "follicular";
  let phaseLabel = "Foliküler Faz";
  if (cycleDay <= periodLen) {
    phase = "menstrual";
    phaseLabel = "Regl Dönemi";
  } else if (cycleDay < ovulDay - 1) {
    phase = "follicular";
    phaseLabel = "Foliküler Faz";
  } else if (cycleDay <= ovulDay + 1) {
    phase = "ovulation";
    phaseLabel = "Yumurtlama Penceresi";
  } else {
    phase = "luteal";
    phaseLabel = "Luteal Faz";
  }

  const isLuteal = phase === "luteal";
  return {
    cycle_day: cycleDay,
    cycle_length: avgCycleLen,
    period_length: periodLen,
    phase,
    phase_label: phaseLabel,
    isLuteal,
    latest_start: latestStart,
    days_until_next: avgCycleLen - cycleDay + 1,
    prompt_note: `Döngü evresi: ${phaseLabel}${isLuteal ? " — luteal fazda vücut ısısı +0.3/+0.5°C ve RHR +2-4 bpm fizyolojik olarak yükselebilir, bunu hastalık değil normal döngü tepkisi olarak değerlendir" : ""}`,
  };
}

// Faz 3 — `feature` hedefe özel şablonu seçer (_shared/goal-templates.ts).
function buildAthletePromptContext(settings: any, cycleCtx?: any, feature?: GoalFeature): string {
  const focusMap: Record<string, string> = {
    sport: "Spor & Performans (antrenman yükü, kondisyon ve toparlanma optimizasyonu)",
    health: "Sağlık & Toparlanma (uyku, kişisel ölçümler ve stres)",
    daily: "Günlük Yaşam & Form (adım, yürüyüş, hareketlilik, uyku ve sade yaşam önerileri — ağır spor jargonundan kaçın)",
  };
  const focusDesc = focusMap[String(settings?.focus_mode || "sport")] || focusMap.sport;
  const parts = [
    `Kullanıcı Odağı: ${focusDesc}`,
    isPulvenia(settings) ? pulveniaRule(settings) : cycleCtx?.prompt_note || null,
    buildSurveyPromptNote(settings, feature) || null,
  ].filter(Boolean);
  return parts.join(" | ");
}

// v141 — Şifre sıfırlama yardımcıları (yönetici onaylı tek kullanımlık kod)
const PW_RESET_CODE_TTL_MS = 30 * 60 * 1000;
const PW_RESET_MAX_ATTEMPTS = 5;

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateResetCode(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 1000000).padStart(6, "0");
}

async function findAuthUserByEmail(supabase: any, email: string): Promise<any | null> {
  const target = String(email || "").trim().toLowerCase();
  if (!target) return null;
  for (let page = 1; page <= 5; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) return null;
    const users = data?.users || [];
    const hit = users.find((u: any) => String(u.email || "").toLowerCase() === target);
    if (hit) return hit;
    if (users.length < 200) break;
  }
  return null;
}

async function listAdminUserIds(supabase: any): Promise<string[]> {
  const ids = new Set<string>([OWNER_UUID]);
  try {
    const { data } = await supabase.from("athlete_settings").select("user_id").eq("role", "admin");
    for (const r of data || []) if (r?.user_id) ids.add(String(r.user_id));
  } catch (_) {}
  return [...ids];
}

// v381 — Geri bildirim sınıflaması: bariz anlamsız metin kuralla, diğerleri ortak YZ havuzuyla (kullanıcının paketi ve
// kişisel anahtarı kullanılmaz). YZ yanıt vermezse kayıt "pending" kalır; yönetici yeniden sınıflayabilir.
async function triageAppFeedback(supabase: any, id: string, text: string, userId: string | null) {
  const rule = ruleVerdict(text);
  let patch: Record<string, unknown> | null = isCoachReport(text)
    ? { status: "fits", kind: "hata", feasible: null, ai_summary: "Koç yanıtı bildirildi", ai_reason: null, classified_by: "rule" }
    : rule
    ? { status: "nonsense", kind: null, feasible: null, ai_summary: null, ai_reason: rule.reason, classified_by: "rule" }
    : null;
  if (!patch) {
    const profile = userId ? (await getAiAccess(supabase, userId)).profile : {};
    const res = await callAiJson(withPlanTier(resolveUserAiConfig(null), "pro", profile), {
      prompt: buildFeedbackPrompt(text),
      temperature: 0,
      maxOutputTokens: 300,
      timeoutMs: 12000,
      totalDeadlineMs: 20000,
      usage: { userId, feature: "feedback_triage" },
    });
    const t = res.ok ? normalizeTriage(res.data) : null;
    if (t) patch = { ...t, classified_by: "ai" };
  }
  if (!patch) return null;
  patch.classified_at = new Date().toISOString();
  const { error } = await supabase.from("app_feedback").update(patch).eq("id", id);
  if (error) throw new Error(error.message);
  return patch;
}

async function isAdminUser(supabase: any, authUser: any): Promise<boolean> {
  if (!authUser) return false;
  if (authUser.id === OWNER_UUID) return true;
  const { data } = await supabase
    .from("athlete_settings")
    .select("role")
    .eq("user_id", authUser.id)
    .maybeSingle();
  return data?.role === "admin";
}

function normalizeRouteCoords(route: unknown, decimals = 4): [number, number][] | null {
  if (!Array.isArray(route)) return null;
  const SEMI_TO_DEG = 180 / 2147483648;
  const pts: [number, number][] = [];
  for (const p of route) {
    let lat = NaN;
    let lon = NaN;
    if (Array.isArray(p) && p.length >= 2) {
      lat = Number(p[0]);
      lon = Number(p[1]);
    } else if (p && typeof p === "object") {
      const obj = p as Record<string, unknown>;
      lat = Number(obj.lat ?? obj.latitude);
      lon = Number(obj.lon ?? obj.lng ?? obj.longitude);
    } else {
      continue;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (Math.abs(lat) > 90 && Math.abs(lat) <= 2147483648 && Math.abs(lon) > 180 && Math.abs(lon) <= 2147483648) {
      lat *= SEMI_TO_DEG;
      lon *= SEMI_TO_DEG;
    }
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    if (lat === 0 && lon === 0) continue;
    pts.push([Number(lat.toFixed(decimals)), Number(lon.toFixed(decimals))]);
  }
  return pts.length >= 2 ? pts : null;
}

function sampleRoutePoints(pts: [number, number][] | null, maxPts: number): [number, number][] | null {
  if (!pts || pts.length < 2) return null;
  if (pts.length <= maxPts) return pts;
  const out: [number, number][] = [];
  const last = pts.length - 1;
  for (let i = 0; i < maxPts; i++) {
    out.push(pts[Math.round((i * last) / (maxPts - 1))]);
  }
  return out;
}

function downsampleRoutePreview(route: unknown, maxPts = 28): [number, number][] | null {
  return sampleRoutePoints(normalizeRouteCoords(route, 4), maxPts);
}

function decodeEncodedPolyline(encoded: string, precision = 5): [number, number][] | null {
  if (typeof encoded !== "string" || encoded.length < 4) return null;
  const factor = Math.pow(10, precision);
  let index = 0;
  let lat = 0;
  let lon = 0;
  const raw: [number, number][] = [];
  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      if (index >= encoded.length) return normalizeRouteCoords(raw, 5);
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return normalizeRouteCoords(raw, 5);
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lon += (result & 1) ? ~(result >> 1) : (result >> 1);
    raw.push([lat / factor, lon / factor]);
  }
  return normalizeRouteCoords(raw, 5);
}

function extractRouteFromGpxXml(xml: string, maxPts = 120): [number, number][] | null {
  if (typeof xml !== "string" || !xml.includes("<trkpt")) return null;
  const raw: [number, number][] = [];
  const tagRe = /<trkpt\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(xml)) !== null) {
    const tag = m[0];
    const latM = tag.match(/\blat\s*=\s*["'](-?\d+(?:\.\d+)?)["']/i);
    const lonM = tag.match(/\blon\s*=\s*["'](-?\d+(?:\.\d+)?)["']/i);
    if (latM && lonM) raw.push([Number(latM[1]), Number(lonM[1])]);
  }
  return sampleRoutePoints(normalizeRouteCoords(raw, 5), maxPts);
}

function extractRouteFromTcxXml(xml: string, maxPts = 120): [number, number][] | null {
  if (typeof xml !== "string" || !xml.includes("<Position>")) return null;
  const raw: [number, number][] = [];
  const posRe = /<Position\b[^>]*>([\s\S]*?)<\/Position>/gi;
  let m: RegExpExecArray | null;
  while ((m = posRe.exec(xml)) !== null) {
    const block = m[1];
    const latM = block.match(/<LatitudeDegrees>\s*(-?\d+(?:\.\d+)?)\s*<\/LatitudeDegrees>/i);
    const lonM = block.match(/<LongitudeDegrees>\s*(-?\d+(?:\.\d+)?)\s*<\/LongitudeDegrees>/i);
    if (latM && lonM) raw.push([Number(latM[1]), Number(lonM[1])]);
  }
  return sampleRoutePoints(normalizeRouteCoords(raw, 5), maxPts);
}

function extractRouteFromGarminDetails(detailsApi: any, maxPts = 120): [number, number][] | null {
  const poly = detailsApi?.geoPolylineDTO?.polyline;
  let pts: [number, number][] | null =
    typeof poly === "string" ? decodeEncodedPolyline(poly, 5) : normalizeRouteCoords(poly, 5);
  if (!pts) {
    const metrics = detailsApi?.activityDetailMetrics;
    const descriptors = Array.isArray(detailsApi?.metricDescriptors) ? detailsApi.metricDescriptors : [];
    const latKeyRe = /directlatitude|(?:^|[^a-z])lat(?:itude)?(?:$|[^a-z])/i;
    const lonKeyRe = /directlongitude|(?:^|[^a-z])lon(?:gitude)?(?:$|[^a-z])/i;
    const badKeyRe = /delta|start|end|elev|speed|pace|min|max|avg/i;
    const findIdx = (re: RegExp) =>
      descriptors.find((d: any) => {
        const k = String(d?.key || "");
        return re.test(k) && !badKeyRe.test(k) && Number.isFinite(Number(d?.metricsIndex));
      })?.metricsIndex;
    const latIdx = descriptors.find((d: any) => d?.key === "directLatitude")?.metricsIndex ?? findIdx(latKeyRe);
    const lonIdx = descriptors.find((d: any) => d?.key === "directLongitude")?.metricsIndex ?? findIdx(lonKeyRe);
    if (Array.isArray(metrics) && latIdx != null && lonIdx != null) {
      const raw: [number, number][] = [];
      for (const m of metrics) {
        const arr = m?.metrics;
        if (!Array.isArray(arr)) continue;
        raw.push([Number(arr[latIdx]), Number(arr[lonIdx])]);
      }
      pts = normalizeRouteCoords(raw, 5);
    }
  }
  return sampleRoutePoints(pts, maxPts);
}

function describePolyField(detailsApi: any): string {
  const p = detailsApi?.geoPolylineDTO?.polyline;
  if (Array.isArray(p)) return `arr:${p.length}`;
  if (typeof p === "string") return `str:${p.length}`;
  if (p == null) return "null";
  return typeof p;
}

async function fetchGarminActivityRoute(
  fetchSt: (path: string, accept?: string) => Promise<{ status: number; data?: any; text?: string }>,
  actId: number,
  firstDetailsRes?: { status: number; data?: any } | null,
  maxPts = 120
): Promise<{ route: [number, number][] | null; detailsData: any; diag: Record<string, any> }> {
  const d1 = firstDetailsRes ?? (await fetchSt(`/activity-service/activity/${actId}/details?maxChartSize=36&maxPolylineSize=4000`));
  const diag: Record<string, any> = {
    d1: d1?.status ?? 0,
    d1k: d1?.data && typeof d1.data === "object" ? Object.keys(d1.data).slice(0, 8) : [],
    poly: describePolyField(d1?.data),
    d2: 0,
    gpx: 0,
    tcx: 0,
    src: null,
  };
  let route = extractRouteFromGarminDetails(d1?.data, maxPts);
  let detailsData = d1?.data ?? null;
  if (route) {
    diag.src = "details1";
    return { route, detailsData, diag };
  }
  const d2 = await fetchSt(`/activity-service/activity/${actId}/details?maxChartSize=2000&maxPolylineSize=4000`);
  diag.d2 = d2?.status ?? 0;
  if (d2?.data) {
    const r2 = extractRouteFromGarminDetails(d2.data, maxPts);
    if (r2) {
      diag.src = "details2";
      return { route: r2, detailsData: detailsData || d2.data, diag };
    }
    if (!detailsData) detailsData = d2.data;
  }
  const xmlAccept = "application/xml, text/xml, */*";
  const gpxRes = await fetchSt(`/download-service/export/gpx/activity/${actId}`, xmlAccept);
  diag.gpx = gpxRes?.status ?? 0;
  if (typeof gpxRes?.text === "string") {
    const rGpx = extractRouteFromGpxXml(gpxRes.text, maxPts);
    if (rGpx) {
      diag.src = "gpx";
      return { route: rGpx, detailsData, diag };
    }
  }
  const tcxRes = await fetchSt(`/download-service/export/tcx/activity/${actId}`, xmlAccept);
  diag.tcx = tcxRes?.status ?? 0;
  if (typeof tcxRes?.text === "string") {
    const rTcx = extractRouteFromTcxXml(tcxRes.text, maxPts);
    if (rTcx) {
      diag.src = "tcx";
      return { route: rTcx, detailsData, diag };
    }
  }
  return { route: null, detailsData, diag };
}

function isOutdoorGpsRouteCandidateRow(row: any): boolean {
  if (!row) return false;
  if (String(row.source_app || "").toLowerCase() === "manual") return false;
  const typeKey = String(row.activity_type || "");
  if (/indoor|treadmill|strength|weight|meditat|breath|yoga|pilates|elliptical|stair|virtual|swim.*lap/i.test(typeKey)) {
    return false;
  }
  const hasStart =
    row.start_lat != null &&
    row.start_lon != null &&
    Number.isFinite(Number(row.start_lat)) &&
    Number.isFinite(Number(row.start_lon)) &&
    (Number(row.start_lat) !== 0 || Number(row.start_lon) !== 0);
  if (hasStart) return true;
  return Number(row.distance_meters || 0) >= 200;
}

const FIT_ACCEPT = "application/octet-stream, application/zip, */*";
const hasSamples = (values: any) => Array.isArray(values) && values.filter(Number.isFinite).length >= 2;

function needsGarminSeries(row: any) {
  const ts = row?.time_series;
  if (ts?.fit_checked) return false;
  return !hasSamples(ts?.hr) || (row.avg_cadence > 0 && !hasSamples(ts?.cadence)) ||
    (row.elevation_gain > 0 && !hasSamples(ts?.elevation_m));
}

function chartFromDetails(details: any, duration: number) {
  const rows = details?.activityDetailMetrics;
  const descriptors = details?.metricDescriptors;
  if (!Array.isArray(rows) || !Array.isArray(descriptors) || !rows.length) return {};
  const index = (...keys: string[]) => descriptors.find((d: any) => keys.includes(d.key))?.metricsIndex;
  const hr = index("directHeartRate");
  const el = index("directElevation");
  const cad = index("directDoubleCadence", "directRunCadence", "directFractionalCadence");
  const time = index("sumDuration");
  const count = Math.min(120, rows.length);
  const samples = Array.from({ length: count }, (_, i) =>
    rows[Math.round(i * (rows.length - 1) / Math.max(1, count - 1))]?.metrics || []);
  const series = (key: number, scale = 1) => samples.map(s =>
    Number.isFinite(s[key]) ? Math.round(s[key] * scale) / scale : null);
  return {
    labels: samples.map((s, i) => {
      const sec = Number.isFinite(s[time]) ? s[time] : i * duration / Math.max(1, count - 1);
      return Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
    }),
    hr: series(hr), elevation_m: series(el, 10), cadence: series(cad),
  };
}

// Eksik alanları tamamla. Farklı örnek sayılarında ölçüm uydurmadan boşluk bırak.
function mergeGarminSeries(previous: any, incoming: any) {
  const out = { ...previous };
  const keys = ["hr", "cadence", "elevation_m"];
  for (const key of keys) {
    if (!hasSamples(out[key]) && hasSamples(incoming[key])) out[key] = incoming[key];
    if (!Array.isArray(out[key])) out[key] = [];
  }
  const n = Math.max(...keys.map(k => out[k].length));
  if (!Array.isArray(out.labels)) out.labels = [];
  if (n && out.labels?.length !== n && incoming.labels?.length === n) out.labels = incoming.labels;
  for (const k of keys) {
    const values = out[k];
    if (!values.length || values.length === n) continue;
    out[k] = Array(n).fill(null);
    values.forEach((v: any, i: number) => {
      out[k][Math.round(i * (n - 1) / Math.max(1, values.length - 1))] = v;
    });
  }
  return out;
}

async function recoverGarminActivity(get: Parameters<typeof fetchGarminActivityRoute>[0], row: any, first: any, wantsRoute: boolean) {
  const id = Number(row.activity_id);
  const prev = row.time_series || {};
  let route = normalizeRouteCoords(prev.route, 5) || extractRouteFromGarminDetails(first?.data, 120);
  let ts = mergeGarminSeries(prev, chartFromDetails(first?.data, row.duration_seconds));
  let diag: Record<string, any> = {};
  let splits = null;
  if ((wantsRoute && !route) || needsGarminSeries({ ...row, time_series: ts })) {
    const res = await get(`/download-service/files/activity/${id}`, FIT_ACCEPT);
    diag.fit = res.status;
    const fit = res.data;
    if (fit?.samples?.length) {
      if (!route) route = sampleRoutePoints(normalizeRouteCoords(fit.route, 5), 120);
      if (route) diag.src = "fit";
      // FIT yürüyüş/koşu kadansı tek ayak çevrimidir.
      const factor = /walk|run|hik|treadmill/i.test(row.activity_type) ? 2 : 1;
      const details = {
        metricDescriptors: ["directHeartRate", "directElevation", "directDoubleCadence", "sumDistance", "sumDuration"]
          .map((key, metricsIndex) => ({ key, metricsIndex })),
        activityDetailMetrics: fit.samples.map(([hr, el, cad, dist, t]: (number | null)[]) =>
          ({ metrics: [hr, el, cad == null ? null : cad * factor, dist, t] })),
      };
      ts = mergeGarminSeries(ts, chartFromDetails(details, row.duration_seconds));
      ts.fit_checked = true;
      if (!row.splits?.items?.length && row.distance_meters >= 500 && !/swim/i.test(row.activity_type) &&
          fit.samples.every((sample: any[]) => sample[3] == null || sample[3] <= 1000000)) {
        const items = computeKmSplitsFromDetails(details);
        if (items.length) splits = { source: "fit", unit_m: 1000, items };
      }
    }
  }
  if (!route && wantsRoute) {
    const fallback = await fetchGarminActivityRoute(get, id, first, 120);
    route = fallback.route;
    diag = { ...diag, ...fallback.diag };
    ts = mergeGarminSeries(ts, chartFromDetails(fallback.detailsData, row.duration_seconds));
  }
  ts.route = route;
  const preview = downsampleRoutePreview(route) || downsampleRoutePreview(row.route_preview);
  return { diag, patch: { time_series: ts, route_preview: preview, ...(splits ? { splits } : {}) } };
}

// v103 — "Hesabımı sil": talepten 7 gün sonra kalıcı silme (günlük cron: purgeDeletedAccounts).
const ACCOUNT_DELETION_GRACE_DAYS = 7;

async function purgeDeletedAccounts(supabase: any) {
  const cutoff = new Date(Date.now() - ACCOUNT_DELETION_GRACE_DAYS * 86400000).toISOString();
  const { data: due, error: dueErr } = await supabase
    .from("athlete_settings")
    .select("user_id, role")
    .not("deletion_requested_at", "is", null)
    .lte("deletion_requested_at", cutoff);
  if (dueErr) return { ok: false, error: dueErr.message };
  const { data: buckets } = await supabase.storage.listBuckets();
  let purged = 0;
  const errors: string[] = [];
  for (const row of due || []) {
    const uid = row.user_id;
    if (!uid || uid === OWNER_UUID || row.role === "admin") continue;
    try {
      // Mücadele: kurucusu olduğu gruplar en eski diğer üyeye devredilir (başka üye yoksa grup CASCADE ile gider).
      const { data: owned } = await supabase.from("challenge_groups").select("id").eq("owner_id", uid);
      for (const g of owned || []) {
        const { data: next } = await supabase
          .from("challenge_members")
          .select("user_id")
          .eq("group_id", g.id)
          .neq("user_id", uid)
          .order("joined_at", { ascending: true })
          .limit(1);
        if (next?.[0]?.user_id) {
          const { error: tErr } = await supabase.from("challenge_groups").update({ owner_id: next[0].user_id }).eq("id", g.id);
          if (tErr) throw new Error(`grup devri: ${tErr.message}`);
        }
      }
      // Depolama: her kovada kullanıcının klasörü (<uid>/...).
      for (const b of buckets || []) {
        const { data: files } = await supabase.storage.from(b.name).list(uid, { limit: 1000 });
        const paths = (files || []).filter((f: any) => f?.name).map((f: any) => `${uid}/${f.name}`);
        if (paths.length) {
          const { error: rmErr } = await supabase.storage.from(b.name).remove(paths);
          if (rmErr) throw new Error(`depolama ${b.name}: ${rmErr.message}`);
        }
      }
      // auth.users'a FK'sı olmayan kullanım kayıtları
      await supabase.from("ai_usage_events").delete().eq("user_id", uid);
      await supabase.from("ai_usage_daily").delete().eq("user_id", uid);
      const { error: delErr } = await supabase.auth.admin.deleteUser(uid);
      if (delErr) throw new Error(`auth: ${delErr.message}`);
      purged++;
    } catch (e) {
      errors.push(`${uid}: ${String((e as any)?.message || e)}`);
    }
  }
  // v106 — Davet kodu girmeden bırakılmış Google hesapları (profil yok, şifre kimliği yok, 7 günden eski) silinir.
  let orphans_purged = 0;
  const { data: orphans, error: orphErr } = await supabase.rpc("oauth_orphan_users", { p_days: ACCOUNT_DELETION_GRACE_DAYS });
  if (orphErr) errors.push(`orphans: ${orphErr.message}`);
  for (const o of orphans || []) {
    const oid = o?.user_id;
    if (!oid || oid === OWNER_UUID) continue;
    const { error: oErr } = await supabase.auth.admin.deleteUser(oid);
    if (oErr) errors.push(`${oid}: auth ${oErr.message}`);
    else orphans_purged++;
  }
  return { ok: errors.length === 0, due: (due || []).length, purged, orphans_purged, errors };
}

// v104 — Mücadele bildirimleri (saatlik cron: challengeTick).
// Pazartesi 09:00 (İstanbul): geçen haftanın sonucu. 09:00–22:59: biri seni geçince (günde en çok bir kez).
// Yalnız kullanıcının ilk grubu (ekranın gösterdiği grup) için gider; tercih anahtarı notif_prefs.challenge.
function challengeIstNow() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false, weekday: "short" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value])
  );
  const today = `${p.year}-${p.month}-${p.day}`;
  const dow = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday); // 0 = Pazartesi
  const shift = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
  return { today, hour: Number(p.hour) % 24, isMonday: dow === 0, weekStart: shift(today, -dow), shift };
}

function challengeRank(rows: any[]) {
  const groups = new Map<string, any[]>();
  for (const r of rows || []) {
    if (!groups.has(r.group_id)) groups.set(r.group_id, []);
    groups.get(r.group_id)!.push({ ...r, steps: Number(r.steps) || 0 });
  }
  groups.forEach((arr) => {
    arr.sort((a: any, b: any) => b.steps - a.steps || Date.parse(a.joined_at) - Date.parse(b.joined_at));
    arr.forEach((r: any, i: number) => (r.rank = i + 1));
  });
  return groups;
}

const trSteps = (n: number) => Math.round(n).toLocaleString("tr-TR");

async function sendChallengeEndNotifications(supabase: any, groupId: string, rows: any[]): Promise<number> {
  let sent = 0;
  for (const me of rows || []) {
    if (!me?.is_first_group || Number(me.total_players) < 2 || Number(me.winner_steps) <= 0) continue;
    const roundNo = Number(me.round_no || 1);
    const { data: dup } = await supabase
      .from("notifications")
      .select("id")
      .eq("user_id", me.user_id)
      .eq("type", "CHALLENGE")
      .contains("payload", { kind: "challenge_round_end", group_id: groupId, round_no: roundNo })
      .limit(1);
    if (dup?.length) continue;
    const body = me.rank === 1
      ? (me.round_mode === "first_to_goal"
        ? `Hedefe ilk ulaşan sensin! ${trSteps(me.steps)} adımla mücadeleyi kazandın.`
        : `Tebrikler, ${trSteps(me.steps)} adımla mücadeleyi 1. bitirdin.`)
      : `Mücadele bitti. Kazanan ${me.winner_name} · ${trSteps(me.winner_steps)} adım. Sen ${me.rank}. oldun (${trSteps(me.steps)} adım).`;
    await sendUserNotification(supabase, me.user_id, {
      type: "CHALLENGE",
      title: me.rank === 1 ? `${me.group_name}: mücadelenin birincisi sensin` : `${me.group_name}: mücadele bitti`,
      body,
      report_date: String(me.round_end || challengeIstNow().today),
      payload: {
        kind: "challenge_round_end",
        tab: "challenge",
        group_id: groupId,
        round_no: roundNo,
        rank: me.rank,
        size: me.total_players,
      },
      color: "#d4943a",
    });
    sent++;
  }
  return sent;
}

// Sessiz saatte kutuya düşen mücadele bildirimleri: okunmamışsa kişi başı tek push ile sabah gönderilir.
async function sendDeferredChallengePushes(supabase: any): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: rows } = await supabase
    .from("notifications")
    .select("id, user_id, title, body, payload, report_date")
    .eq("type", "CHALLENGE")
    .is("read_at", null)
    .contains("payload", { push_deferred: true })
    .gte("created_at", since)
    .order("created_at", { ascending: false });
  const byUser = new Map<string, any[]>();
  for (const r of rows || []) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r]);
  let sent = 0;
  for (const [uid, list] of byUser) {
    for (const r of list) {
      const { push_deferred: _d, ...rest } = r.payload || {};
      r.payload = rest;
      await supabase.from("notifications").update({ payload: rest }).eq("id", r.id).eq("user_id", uid);
    }
    const latest = list[0];
    await sendUserNotification(supabase, uid, {
      type: "CHALLENGE",
      title: latest.title,
      body: latest.body,
      report_date: latest.report_date,
      payload: latest.payload,
      color: "#d4943a",
      ...(list.length > 1 ? { push: { title: `🏁 Gece mücadelede ${list.length} gelişme`, line1: list[0].title, line2: list[1].title } } : {}),
    }, latest);
    sent++;
  }
  return sent;
}

async function challengeTick(supabase: any, opts: { force?: string; hour?: number; isMonday?: boolean } = {}) {
  const now = challengeIstNow();
  const effHour = typeof opts.hour === "number" ? opts.hour : now.hour;
  const effIsMonday = typeof opts.isMonday === "boolean" ? opts.isMonday : now.isMonday;
  const out: Record<string, any> = { ok: true, today: now.today, hour: effHour, weekly: 0, overtake: 0, grace_deferred: 0, reconciled: 0, renewed: 0, morning_pushes: 0 };
  if (effHour >= 9 && effHour <= 22) out.morning_pushes = await sendDeferredChallengePushes(supabase);
  const { data: boardRows, error: bErr } = await supabase.rpc("challenge_active_board");
  if (bErr) throw bErr;

  const canOvertake = (effHour >= 9 && effHour <= 22) || opts.force === "overtake";
  const mem = new Map<string, any>();
  if (canOvertake) {
    const { data: memRows } = await supabase.from("challenge_members").select("group_id, user_id, last_rank, overtake_notified_on, member_ref");
    for (const m of memRows || []) {
      mem.set(`${m.group_id}:${m.user_id}`, m);
    }
  }

  for (const [gid, arr] of challengeRank(boardRows || [])) {
    if (!arr.length) continue;
    const sample = arr[0];
    const expired = now.today > String(sample.round_end || "");
    const goalReached = sample.round_mode === "first_to_goal" && Number(sample.steps) >= Number(sample.weekly_goal || 0);
    const inGrace = expired && !goalReached && opts.force !== "finish" && now.today === now.shift(String(sample.round_end || ""), 1) && effHour < 9;
    if (inGrace) {
      out.grace_deferred++;
      continue;
    }
    if (expired || goalReached || opts.force === "finish") {
      const { data: fin, error: fErr } = await supabase.rpc("challenge_finish_round_record", { p_group: gid });
      if (fErr) throw fErr;
      out.weekly += await sendChallengeEndNotifications(supabase, gid, fin || []);
      continue;
    }

    if (!canOvertake || arr.length < 2) continue;
    const prevRank = new Map<string, number | null>(
      arr.map((r: any) => [r.user_id, mem.get(`${r.group_id}:${r.user_id}`)?.last_rank ?? null] as [string, number | null])
    );
    for (const me of arr) {
      const m = mem.get(`${me.group_id}:${me.user_id}`);
      const before = m?.last_rank ?? null;
      if (before != null && me.rank > before && me.is_first_group && m?.overtake_notified_on !== now.today) {
        // Beni geçen: önceden arkamdaydı, şimdi önümde ve adımı benden fazla.
        const passer = arr.find((o: any) => o.user_id !== me.user_id && o.rank < me.rank && o.steps > me.steps && (prevRank.get(o.user_id) ?? 0) > before);
        if (passer) {
          const gap = passer.steps - me.steps;
          await sendUserNotification(supabase, me.user_id, {
            type: "CHALLENGE",
            title: `${passer.first_name} seni geçti`,
            body: `${me.group_name}: şimdi ${me.rank}. sıradasın, aradaki fark ${trSteps(gap)} adım. Bir yürüyüşle geri alabilirsin.`,
            report_date: now.today,
            payload: { kind: "challenge_overtake", tab: "challenge", group_id: me.group_id, rank: me.rank, from_name: passer.first_name },
            color: "#d4943a",
            merge: { key: "challenge_day", mode: "digest" },
            // v372 — Telefonda "Alkışla" düğmesi: uygulama açılıp seni geçen kişiye alkış gönderilir.
            ...(mem.get(`${me.group_id}:${passer.user_id}`)?.member_ref
              ? { extra_data: { cheer_ref: String(mem.get(`${me.group_id}:${passer.user_id}`).member_ref), cheer_kind: "clap", group_id: String(me.group_id) } }
              : {}),
          });
          await supabase.from("challenge_members").update({ overtake_notified_on: now.today }).eq("group_id", me.group_id).eq("user_id", me.user_id);
          out.overtake++;
        }
      }
      if (before !== me.rank) {
        await supabase.from("challenge_members").update({ last_rank: me.rank }).eq("group_id", me.group_id).eq("user_id", me.user_id);
      }
    }
  }

  // Son 24 saatte biten turlar için sessiz geç eşitleme uzlaştırması.
  const recRes = await supabase.rpc("challenge_reconcile_recent_rounds");
  if (!recRes?.error) out.reconciled = Number(recRes?.data) || 0;

  // Pazartesi 09:00 TSİ sonrası otomatik yeni tur açık olan bitmiş grupları başlat.
  if ((effIsMonday && effHour >= 9) || opts.force === "renew") {
    const { data: renewedRows, error: rErr } = await supabase.rpc("challenge_auto_renew_due");
    if (rErr) throw rErr;
    for (const g of renewedRows || []) {
      const durTxt = Number(g.duration_days) === 3 ? "3 gün" : Number(g.duration_days) === 14 ? "2 hafta" : "1 hafta";
      const modeTxt = g.round_mode === "first_to_goal" ? "Hedefe ilk ulaşan" : "En çok adım";
      const users: string[] = Array.isArray(g.notify_users) ? g.notify_users : [];
      await Promise.allSettled(users.map((uid) => sendUserNotification(supabase, uid, {
        type: "CHALLENGE",
        title: `🏁 ${g.group_name}: yeni tur başladı`,
        body: `${durTxt} · ${modeTxt} (${trSteps(Number(g.goal_steps || 70000))} adım). Katılmak istemezsen bu turu pas geçebilirsin.`,
        report_date: String(g.round_start || now.today),
        payload: { kind: "challenge_round_start", tab: "challenge", group_id: String(g.group_id), round_no: g.round_no, auto: true },
        color: "#d4943a",
      })));
      out.renewed++;
    }
  }
  return out;
}

const TIER_RANK: Record<string, number> = { free: 0, plus: 1, pro: 2 };
const VALID_PLAN_TIERS = new Set(["free", "plus", "pro"]);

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

// Pro deneme: test süresince 30 gün (normali 7). E-posta özeti başına tek deneme (trial_claims); hesap silinip aynı e-postayla
// yeniden açılsa da tekrar verilmez. Deneme defteri (plan_entitlements, source = trial) geçmiş içindir.
const TRIAL_DAYS = 30;

async function grantProTrial(
  supabase: any,
  userId: string,
  email: string | null | undefined
): Promise<{ ok: boolean; code?: string; error?: string; trial_started_at?: string; trial_ends_at?: string }> {
  const emailNorm = String(email || "").trim().toLowerCase();
  if (!emailNorm) return { ok: false, code: "NO_EMAIL", error: "Hesap e-postası bulunamadı." };
  const emailHash = await sha256Hex(`vitalarc-trial:${emailNorm}`);
  const { error: claimErr } = await supabase
    .from("trial_claims")
    .insert({ email_hash: emailHash, user_id: userId, trial_days: TRIAL_DAYS });
  if (claimErr) {
    const dup = String(claimErr.code || "") === "23505";
    return {
      ok: false,
      code: dup ? "TRIAL_USED" : "TRIAL_ERROR",
      error: dup ? "Bu e-posta adresiyle Pro deneme daha önce kullanıldı." : "Deneme başlatılamadı, lütfen tekrar deneyin.",
    };
  }
  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + TRIAL_DAYS * 86400000);
  const { data: upd, error: updErr } = await supabase
    .from("athlete_settings")
    .update({ trial_started_at: startsAt.toISOString(), trial_ends_at: endsAt.toISOString() })
    .eq("user_id", userId)
    .is("trial_started_at", null)
    .select("user_id");
  if (updErr || !Array.isArray(upd) || !upd.length) {
    await supabase.from("trial_claims").delete().eq("email_hash", emailHash);
    return { ok: false, code: "TRIAL_USED", error: "Pro deneme bu hesapta daha önce kullanıldı." };
  }
  try {
    await supabase.from("plan_entitlements").insert({
      user_id: userId,
      source: "trial",
      tier: "pro",
      status: "active",
      period_type: "trial",
      starts_at: startsAt.toISOString(),
      expires_at: endsAt.toISOString(),
      will_renew: false,
    });
  } catch (_) {}
  return { ok: true, trial_started_at: startsAt.toISOString(), trial_ends_at: endsAt.toISOString() };
}

function hasPlanTier(effectiveTier: string, minTier: "free" | "plus" | "pro"): boolean {
  return (TIER_RANK[effectiveTier] ?? 0) >= (TIER_RANK[minTier] ?? 0);
}

function upgradeRequiredResp(
  replyFn: (payload: unknown, status?: number) => Response,
  requiredTier: "plus" | "pro",
  featureName: string
) {
  const tierLabel = requiredTier === "pro" ? "Pro" : "Plus";
  return replyFn(
    {
      ok: false,
      code: "UPGRADE_REQUIRED",
      required_tier: requiredTier,
      error: `${featureName} için ${tierLabel} plan gereklidir.`,
    },
    403
  );
}

const GITHUB_RELEASE_REPO = "testworkteams-png/GarminCoach";

// v98 — Duyuru seviyesi: sürüm notundaki "notify: routine|important" satırı (build-android-apk.yml yazar).
// routine → FCM duyurusu ve uygulama içi şerit yok (sessiz kurulum, APK v1.0.47+); important → duyurulur.
// Satırı olmayan eski sürümler "important" sayılır (önceki davranış).
function parseNotifyLevel(bodyText: string): "routine" | "important" {
  const m = String(bodyText || "").match(/notify\s*:\s*(routine|important)/i);
  return m && m[1].toLowerCase() === "routine" ? "routine" : "important";
}
let cachedGithubRelease: { fetchedAt: number; data: any } | null = null;

function parseVersionCodeFromRelease(tagName: string, bodyText: string): number {
  const bodyMatch = String(bodyText || "").match(/versionCode\s*:\s*(\d+)/i);
  if (bodyMatch) {
    const n = Number(bodyMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const tagParts = String(tagName || "").replace(/^v/i, "").split(".").map((x) => Number(x));
  if (tagParts.length >= 3 && tagParts.every((n) => Number.isFinite(n))) {
    return 100 + tagParts[2];
  }
  return 0;
}

// v132 — Yeni APK sürümü duyurusu: her sürüm bir kez (app_release_announcements kilidi), yalnızca APK'sı eski,
// tercihi açık kullanıcılara FCM + bildirim merkezi. Telefon/Garmin saat butonları: İndir · Ertele · Atla.
const announceCheckedCodes = new Set<number>();
async function announceAppReleaseIfNew(supabase: any, rel: any) {
  const code = Number(rel?.latest_version_code || 0);
  const name = String(rel?.latest_version_name || "").trim();
  if (!code || !name || announceCheckedCodes.has(code)) return;
  const publishedMs = rel?.published_at ? Date.parse(rel.published_at) : NaN;
  if (!Number.isFinite(publishedMs) || Date.now() - publishedMs > 3 * 24 * 3600 * 1000) return;
  const apkUrl = String(rel?.apk_url || "");
  if (!/^https:\/\/github\.com\/testworkteams-png\/GarminCoach\/releases\/download\/[^\s]+\.apk$/i.test(apkUrl)) return;
  // v98 — Rutin sürüm duyurulmaz (kilit de yazılmaz; aynı sürüm sonradan "important" olarak yeniden yayımlanmaz,
  // duyuru için yeni derleme `notify_level=important` ile yapılır).
  if (rel?.notify_level === "routine") {
    announceCheckedCodes.add(code);
    return;
  }

  const { data: lock, error: lockErr } = await supabase
    .from("app_release_announcements")
    .upsert({ version_code: code, version_name: name }, { onConflict: "version_code", ignoreDuplicates: true })
    .select("version_code");
  if (lockErr) {
    console.error("announceAppRelease lock err:", lockErr.message || lockErr);
    return; // bir sonraki checkAppUpdate çağrısında tekrar denenir
  }
  announceCheckedCodes.add(code);
  if (!Array.isArray(lock) || lock.length === 0) return; // zaten duyurulmuş

  const { data: rows } = await supabase
    .from("athlete_settings")
    .select("user_id, client_info, client_info_apk, app_update_notify")
    .not("user_id", "is", null);
  // v143 — Telefon bilgisi client_info_apk'ta ayrı tutulur (son açılış tarayıcı olsa bile APK kullanıcısı atlanmaz).
  const apkInfo = (r: any) => (r?.client_info_apk?.platform === "android_apk" ? r.client_info_apk : r?.client_info?.platform === "android_apk" ? r.client_info : {});
  const targets = (rows || []).filter((r: any) => {
    const ci = apkInfo(r);
    const installed = Number(ci.apk_code || 0);
    return r.app_update_notify !== false && ci.platform === "android_apk" && installed > 0 && installed < code;
  });

  let sent = 0;
  for (const t of targets) {
    try {
      await sendUserNotification(supabase, t.user_id, {
        type: "APP_UPDATE",
        title: `VitalArc v${name} hazır`,
        body: `Yeni Android sürümü yayımlandı (yüklü: v${apkInfo(t)?.apk_name || "?"}).\nİndir'e dokun; indirme bitince telefonda kurulumu onayla.`,
        payload: { kind: "app_update", version_code: code, version_name: name },
        channel: "reminders",
        color: "#D4943A",
        extra_data: { version_code: String(code), version_name: name, apk_url: apkUrl },
      });
      sent++;
    } catch (e) {
      console.error("announceAppRelease err:", e);
    }
  }
  await supabase.from("app_release_announcements").update({ recipients: sent }).eq("version_code", code);
}

async function fetchLatestGithubReleaseCached(forceRefresh = false) {
  if (!forceRefresh && cachedGithubRelease && Date.now() - cachedGithubRelease.fetchedAt < 10 * 60 * 1000) {
    return cachedGithubRelease.data;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_RELEASE_REPO}/releases/latest`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "VitalArcApp/1.0 (https://github.com/testworkteams-png/GarminCoach)",
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) {
      return cachedGithubRelease?.data || null;
    }
    const j = await res.json();
    const tagName = String(j?.tag_name || "").trim();
    const versionName = tagName.replace(/^v/i, "");
    const bodyText = String(j?.body || "");
    const versionCode = parseVersionCodeFromRelease(tagName, bodyText);
    const assets = Array.isArray(j?.assets) ? j.assets : [];
    const apkAsset = assets.find((a: any) => String(a?.name || "").toLowerCase().endsWith(".apk")) || null;
    const parsed = {
      tag_name: tagName || null,
      latest_version_name: versionName || null,
      latest_version_code: versionCode,
      release_notes: bodyText.slice(0, 600),
      notify_level: parseNotifyLevel(bodyText),
      published_at: j?.published_at || null,
      release_url: j?.html_url || `https://github.com/${GITHUB_RELEASE_REPO}/releases/latest`,
      apk_url: apkAsset?.browser_download_url || j?.html_url || `https://github.com/${GITHUB_RELEASE_REPO}/releases/latest`,
    };
    cachedGithubRelease = { fetchedAt: Date.now(), data: parsed };
    return parsed;
  } catch (_) {
    return cachedGithubRelease?.data || null;
  }
}

// v99 — GitHub API kimliksiz isteklerde sınıra takılınca örnek kendi eski önbelleğini dönüyordu (yeni sürüm dakikalarca
// görünmüyordu). Son bilinen sürüm veritabanında tutulur; hangisi yeniyse o döner, GitHub daha yeniyse kayıt güncellenir.
async function resolveLatestRelease(supabase: any, relCfg: any, rel: any) {
  const stored = relCfg?.latest_release && typeof relCfg.latest_release === "object" ? relCfg.latest_release : null;
  const sc = Number(stored?.latest_version_code || 0);
  const rc = Number(rel?.latest_version_code || 0);
  if (sc > rc) return stored;
  if (rc > sc) {
    try {
      await supabase.from("app_runtime_config").update({ latest_release: rel }).eq("id", "android_release");
    } catch (e) {
      console.error("latest_release save err:", e);
    }
  }
  return rel;
}

async function calibrateAdaptiveBaselinesIfNeeded(supabase: any, userId: string, settings: any, recentBios: any[]) {
  if (!settings?.adaptive_baselines) return settings;
  const validRhr = (recentBios || []).map((b: any) => Number(b?.rhr)).filter((n: number) => Number.isFinite(n) && n >= 30 && n <= 120);
  const validHrv = (recentBios || []).map((b: any) => Number(b?.hrv_nightly_avg)).filter((n: number) => Number.isFinite(n) && n >= 10 && n <= 220);
  // v123 — Gece solunumu ve cilt ısısı da kişiye göre (saha testi 2026-12-11: normali 19,4 olan kullanıcı sabit ≥18 eşiğiyle her gün uyarı aldı).
  const validResp = (recentBios || []).map((b: any) => Number(b?.sleep_respiration_avg)).filter((n: number) => Number.isFinite(n) && n >= 5 && n <= 40);
  const validSkin = (recentBios || [])
    .filter((b: any) => b?.skin_temp_deviation != null && b.skin_temp_deviation !== "")
    .map((b: any) => Number(b.skin_temp_deviation))
    .filter((n: number) => Number.isFinite(n) && n >= -6 && n <= 6);
  if (validRhr.length < 5 && validHrv.length < 5 && validResp.length < 5 && validSkin.length < 5) return settings;

  const patch: Record<string, any> = {};
  const medRhr = validRhr.length >= 5 ? computeMedianNum(validRhr) : null;
  if (medRhr != null) {
    const baseRhr = Math.round(medRhr);
    patch.base_rhr = baseRhr;
    patch.rhr_warn_threshold = Math.min(140, baseRhr + 6);
    patch.rhr_extreme_threshold = Math.min(150, baseRhr + 11);
  }
  const medHrv = validHrv.length >= 5 ? computeMedianNum(validHrv) : null;
  if (medHrv != null) {
    const baseMin = Math.max(12, Math.round(medHrv * 0.85));
    const baseMax = Math.max(baseMin + 8, Math.round(medHrv * 1.15));
    patch.base_hrv_min = baseMin;
    patch.base_hrv_max = baseMax;
    patch.hrv_warn_threshold = Math.max(8, Math.round(medHrv * 0.76));
    patch.hrv_extreme_threshold = Math.max(5, Math.round(medHrv * 0.62));
  }
  const medResp = validResp.length >= 5 ? computeMedianNum(validResp) : null;
  if (medResp != null) {
    patch.resp_warn_threshold = Math.min(22, Math.max(14, Math.round((medResp + 2) * 10) / 10));
  }
  if (validSkin.length >= 5) {
    // Saat sapmayı kendi tabanına göre yazar; kişinin olağan sapmasının 0,4 °C üstü uyarıdır (en az +0,4, en çok +1,5).
    const s = [...validSkin].sort((a, b) => a - b);
    const mid = Math.floor(s.length / 2);
    const medSkin = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    patch.skin_temp_deviation_threshold = Math.min(1.5, Math.max(0.4, Math.round((medSkin + 0.4) * 100) / 100));
  }
  if (Object.keys(patch).length === 0) return settings;

  const changed = Object.entries(patch).some(([k, v]) => Number(settings?.[k]) !== Number(v));
  if (!changed) return settings;

  patch.updated_at = new Date().toISOString();
  await supabase.from("athlete_settings").update(patch).eq("user_id", userId);
  return { ...settings, ...patch };
}

interface IstanbulTime {
  dateStr: string;
  hour: number;
  minute: number;
  dayOfWeekTr: string;
  weekStartDate: string;
  monthKey: string;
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

const ALLOWED_GARMIN_HOSTS = new Set([
  "personal.connectapi.garmin.com",
  "connectapi.garmin.com",
]);

function normalizeGarminBaseUrl(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl);
    if (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      (u.pathname === "/" || u.pathname === "") &&
      !u.search &&
      !u.hash &&
      ALLOWED_GARMIN_HOSTS.has(u.hostname.toLowerCase())
    ) {
      return u.origin;
    }
    return null;
  } catch (_) {
    return null;
  }
}

function isAllowedGarminBaseUrl(rawUrl: string): boolean {
  return normalizeGarminBaseUrl(rawUrl) !== null;
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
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

async function getUserIntegrationSecrets(supabase: any, userId: string | null) {
  const { data, error } = await supabase.rpc("get_user_integration_secrets", { p_user_id: userId });
  if (error) {
    console.error("get_user_integration_secrets err:", error.message || error);
    return userId ? null : [];
  }
  if (userId) {
    return Array.isArray(data) ? data[0] || null : data || null;
  }
  return Array.isArray(data) ? data : [];
}

async function saveUserIntegrationKeys(
  supabase: any,
  userId: string,
  opts: { garminKey?: string | null; updateGarmin?: boolean; geminiKey?: string | null; updateGemini?: boolean }
) {
  const { error } = await supabase.rpc("set_user_integration_keys", {
    p_user_id: userId,
    p_garmin_key: opts.garminKey ?? null,
    p_update_garmin: Boolean(opts.updateGarmin),
    p_gemini_key: opts.geminiKey ?? null,
    p_update_gemini: Boolean(opts.updateGemini),
  });
  if (error) {
    throw new Error(`set_user_integration_keys failed: ${error.message || error}`);
  }
}

async function checkAiQuota(supabase: any, userId: string, action: string, limit: number): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("consume_ai_quota", {
      p_user_id: userId,
      p_action: action,
      p_limit: limit,
    });
    if (error) return true;
    return data?.allowed !== false;
  } catch (_) {
    return true;
  }
}

function getIstanbulNow(): IstanbulTime {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;

  const dateStr = `${map.year}-${map.month}-${map.day}`;
  const hour = Number(map.hour === "24" ? 0 : map.hour);
  const minute = Number(map.minute);

  const dayMap: Record<string, { tr: string; offsetFromMon: number }> = {
    Mon: { tr: "Pazartesi", offsetFromMon: 0 },
    Tue: { tr: "Salı", offsetFromMon: 1 },
    Wed: { tr: "Çarşamba", offsetFromMon: 2 },
    Thu: { tr: "Perşembe", offsetFromMon: 3 },
    Fri: { tr: "Cuma", offsetFromMon: 4 },
    Sat: { tr: "Cumartesi", offsetFromMon: 5 },
    Sun: { tr: "Pazar", offsetFromMon: 6 },
  };
  const info = dayMap[map.weekday] ?? { tr: "Pazartesi", offsetFromMon: 0 };

  const baseDate = new Date(`${dateStr}T12:00:00Z`);
  baseDate.setUTCDate(baseDate.getUTCDate() - info.offsetFromMon);
  const weekStartDate = baseDate.toISOString().slice(0, 10);

  return {
    dateStr,
    hour,
    minute,
    dayOfWeekTr: info.tr,
    weekStartDate,
    monthKey: dateStr.slice(0, 7),
  };
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function maskKeyHint(val?: string | null): string | null {
  const s = String(val || "").trim();
  if (!s) return null;
  if (s.length <= 8) return "••••" + s.slice(-2);
  return `${s.slice(0, 5)}••••${s.slice(-4)}`;
}

function calculateReadinessScore(
  bbMax: number | null,
  sleepScore: number | null,
  hrvAvg: number | null,
  rhr: number | null,
  settings?: any
): number {
  let weightSum = 0;
  let total = 0;

  if (bbMax !== null && bbMax !== undefined) {
    const bb = Math.min(100, Math.max(0, bbMax));
    total += bb * 0.30;
    weightSum += 0.30;
  }
  if (sleepScore !== null && sleepScore !== undefined) {
    const slp = Math.min(100, Math.max(0, sleepScore));
    total += slp * 0.30;
    weightSum += 0.30;
  }
  if (hrvAvg !== null && hrvAvg !== undefined) {
    const baseMin = Number(settings?.base_hrv_min ?? 59);
    const baseMax = Number(settings?.base_hrv_max ?? 74);
    const warn = Number(settings?.hrv_warn_threshold ?? 48);
    const ext = Number(settings?.hrv_extreme_threshold ?? 40);
    const peak = Math.round((baseMin + baseMax) / 2);
    let hrvScore = 0;
    if (hrvAvg >= peak) hrvScore = 100;
    else if (hrvAvg >= baseMin) hrvScore = 85 + ((hrvAvg - baseMin) / Math.max(1, peak - baseMin)) * 15;
    else if (hrvAvg >= warn) hrvScore = 60 + ((hrvAvg - warn) / Math.max(1, baseMin - warn)) * 25;
    else if (hrvAvg >= ext) hrvScore = 30 + ((hrvAvg - ext) / Math.max(1, warn - ext)) * 30;
    else hrvScore = Math.max(10, 30 - (ext - hrvAvg) * 2);
    total += hrvScore * 0.25;
    weightSum += 0.25;
  }
  if (rhr !== null && rhr !== undefined) {
    const baseRhr = Number(settings?.base_rhr ?? 46);
    const rhrWarn = Number(settings?.rhr_warn_threshold ?? 51);
    const rhrExt = Number(settings?.rhr_extreme_threshold ?? 55);
    let rhrScore = 0;
    if (rhr <= baseRhr) rhrScore = 100;
    else if (rhr <= rhrWarn) rhrScore = 100 - ((rhr - baseRhr) / Math.max(1, rhrWarn - baseRhr)) * 35;
    else if (rhr <= rhrExt) rhrScore = 65 - ((rhr - rhrWarn) / Math.max(1, rhrExt - rhrWarn)) * 35;
    else rhrScore = Math.max(10, 30 - (rhr - rhrExt) * 4);
    total += rhrScore * 0.15;
    weightSum += 0.15;
  }

  if (weightSum === 0) return 0;
  return Math.min(100, Math.max(0, Math.round(total / weightSum)));
}

// v384 — Saniye/km → "5:38".
function paceLabel(secPerKm: number): string {
  const s = Math.round(secPerKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// v384 — İstemcideki (app.js) hazırlık etiketleriyle aynı eşikler.
const READINESS_LABEL: Record<string, string> = { OPTIMAL: "Formdasın", MODERATE: "Dengedesin", LOW: "Toparlanıyorsun", CRITICAL: "Dinlenme zamanı" };

function getReadinessStatus(score: number): "OPTIMAL" | "MODERATE" | "LOW" | "CRITICAL" {
  if (score >= 80) return "OPTIMAL";
  if (score >= 60) return "MODERATE";
  if (score >= 45) return "LOW";
  return "CRITICAL";
}

function dialForAqi(aqi: number) {
  if (aqi > 75) return { dial_level: "KIRMIZI", dial_index: 4 };
  if (aqi > 50) return { dial_level: "TURUNCU", dial_index: 3 };
  if (aqi > 25) return { dial_level: "SARI", dial_index: 2 };
  return { dial_level: "YEŞİL", dial_index: 1 };
}

function downsamplePairs(pairs: any[], maxPoints: number, valKey: string) {
  if (!Array.isArray(pairs) || pairs.length === 0) return [];
  const valid = pairs.filter((p) => Array.isArray(p) && p[0] != null && p[1] != null);
  if (valid.length === 0) return [];
  // Eşit aralıkla seçilir; ilk ve son ölçüm hep kalır, günün sonu atılmaz.
  const count = Math.min(valid.length, maxPoints);
  const out: any[] = [];
  for (let i = 0; i < count; i++) {
    const [at, value] = valid[Math.round((i * (valid.length - 1)) / Math.max(1, count - 1))];
    const dt = new Date(at);
    const trTime = new Intl.DateTimeFormat("tr-TR", {
      timeZone: "Europe/Istanbul",
      hour: "2-digit",
      minute: "2-digit",
    }).format(dt);
    out.push({ time: trTime, [valKey]: value });
  }
  return out;
}

// Günün nabzı. `hr_2min`: sıra gün başından bu yana geçen 2 dakikalık dilimdir, ölçümsüz dilim null, sonda null yok.
// Garmin bazı dilimleri null gönderir, bazılarını hiç göndermez; bu yüzden yer zaman damgasından bulunur.
// `intraday_hr`: v549 ve öncesi arayüzün okuduğu seyrek dizi.
function heartRateSeries(dailyHr: any, day: string) {
  const values = Array.isArray(dailyHr?.heartRateValues) ? dailyHr.heartRateValues : [];
  const start = Date.parse(parseGarminGmtIso(dailyHr?.startTimestampGMT) || `${day}T00:00:00+03:00`);
  const slots: (number | null)[] = [];
  for (const p of values) {
    const slot = Math.floor((Number(p?.[0]) - start) / 120000);
    if (!(Number(p?.[1]) > 0 && slot >= 0 && slot < 720)) continue;
    while (slots.length < slot) slots.push(null);
    slots[slot] = Number(p[1]);
  }
  return { hr_2min: slots, intraday_hr: downsamplePairs(values, 48, "hr") };
}

function resolveEnduranceContributorLabel(c: any): string {
  const txt = [c?.activityTypeName, c?.typeKey, c?.groupName, typeof c?.group === "string" ? c.group : ""]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();
  if (txt.includes("RUN") || txt.includes("KOŞU")) return "Koşu";
  if (txt.includes("CYCL") || txt.includes("BIK") || txt.includes("BİSİKLET")) return "Bisiklet";
  if (txt.includes("HIKE") || txt.includes("HIKING") || txt.includes("TREK")) return "Doğa Yürüyüşü";
  if (txt.includes("WALK") || txt.includes("YÜRÜYÜŞ")) return "Yürüyüş";
  if (txt.includes("STRENGTH") || txt.includes("FITNESS") || txt.includes("KUVVET")) return "Kuvvet / Fitness";
  if (txt.includes("SWIM") || txt.includes("YÜZME")) return "Yüzme";
  if (txt.includes("CARDIO") || txt.includes("KARDİYO")) return "Kardiyo";
  if (txt.includes("OTHER") || txt.includes("ALL")) return "Diğer Aktiviteler";

  const typeId = Number(c?.activityTypeId);
  const typeMap: Record<number, string> = {
    1: "Koşu",
    2: "Bisiklet",
    3: "Doğa Yürüyüşü",
    4: "Diğer Aktiviteler",
    5: "Bisiklet",
    9: "Yürüyüş",
    10: "Kardiyo",
    13: "Kuvvet / Fitness",
    26: "Yüzme",
    29: "Kuvvet / Fitness",
  };
  if (Number.isFinite(typeId) && typeMap[typeId]) return typeMap[typeId];

  const grp = Number(c?.group);
  const groupMap: Record<number, string> = {
    1: "Koşu",
    2: "Bisiklet",
    3: "Yüzme",
    4: "Yürüyüş & Diğer",
    5: "Kuvvet & Fitness",
  };
  if (Number.isFinite(grp) && groupMap[grp]) return groupMap[grp];
  return "Diğer Aktiviteler";
}

function haversineKmGeo(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

async function reverseGeocodeTr(lat: number, lon: number, fallbackName?: string | null): Promise<string> {
  try {
    const phRes = await fetch(
      `https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}`,
      {
        headers: { "User-Agent": "VitalArcApp/1.0 (https://github.com/testworkteams-png/GarminCoach)" },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (phRes.ok) {
      const ph = await phRes.json();
      const p = ph?.features?.[0]?.properties || {};
      const sub = p.district || p.locality || "";
      const dist = p.city || p.county || p.state || "";
      if (sub && dist && sub !== dist) return `${sub}, ${dist}`;
      if (dist || sub) return String(dist || sub);
    }
  } catch (_) {}

  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=tr`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (res.ok) {
      const g = await res.json();
      const admins: any[] = g?.localityInfo?.administrative || [];
      const district = admins.find((x: any) => x?.adminLevel === 6)?.name || "";
      const city = admins.find((x: any) => x?.adminLevel === 4)?.name || g?.city || g?.principalSubdivision || "";
      const locality = g?.locality || "";
      if (locality && district && locality !== district) return `${locality}, ${district}`;
      if (district && city && district !== city) return `${district}, ${city}`;
      if (district || locality || city) return String(district || locality || city);
    }
  } catch (_) {}

  try {
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=tr`,
      {
        headers: { "User-Agent": "VitalArcApp/1.0 (https://github.com/testworkteams-png/GarminCoach)" },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (nomRes.ok) {
      const nom = await nomRes.json();
      const addr = nom?.address || {};
      const sub = addr.neighbourhood || addr.suburb || addr.quarter || "";
      const dist = addr.town || addr.city_district || addr.county || addr.city || addr.province || "";
      if (sub && dist && sub !== dist) return `${sub}, ${dist}`;
      if (dist || sub) return String(dist || sub);
    }
  } catch (_) {}

  if (fallbackName && String(fallbackName).trim()) return String(fallbackName).trim();
  return `GPS (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
}

async function aktifKonumuBelirle(
  supabase: any,
  userId: string,
  settings: any,
  opts?: { liveLat?: number; liveLon?: number; liveCity?: string; liveAccuracy?: number; clearLiveGps?: boolean; liveSource?: "app" | "background" }
) {
  const manualCity = (settings?.manual_city_override || "").trim();

  if (opts?.clearLiveGps && settings?.weather_cache?.live_gps) {
    const nextCache = { ...(settings?.weather_cache || {}) };
    delete nextCache.live_gps;
    settings.weather_cache = nextCache;
    await supabase
      .from("athlete_settings")
      .update({ weather_cache: nextCache, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  }

  // Priority 1: Manual city override
  if (manualCity.length > 0) {
    try {
      const geoRes = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(manualCity)}&count=1&language=tr&format=json`,
        { signal: AbortSignal.timeout(8000) }
      );
      if (geoRes.ok) {
        const geoJson = await geoRes.json();
        if (geoJson?.results?.length > 0) {
          const r = geoJson.results[0];
          const resolvedCity = r.admin2 || r.name || manualCity;
          const loc = {
            active_city: resolvedCity,
            active_lat: Number(r.latitude),
            active_lon: Number(r.longitude),
            location_source: "MANUAL",
          };
          await supabase.from("athlete_settings").update({ ...loc, updated_at: new Date().toISOString() }).eq("user_id", userId);
          return loc;
        }
      }
    } catch (_) {}
  }

  // Priority 2: Live Device / Browser GPS
  const isValidCoord = (lat: number, lon: number) =>
    Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  const hasNewLive = isValidCoord(Number(opts?.liveLat), Number(opts?.liveLon));
  const savedLive = !opts?.clearLiveGps ? settings?.weather_cache?.live_gps : null;
  const liveLat = hasNewLive ? Number(opts!.liveLat) : Number(savedLive?.lat);
  const liveLon = hasNewLive ? Number(opts!.liveLon) : Number(savedLive?.lon);
  if (isValidCoord(liveLat, liveLon)) {
    // v174 — Arka plan konumunda ad sunucuda bulunur; sağlayıcılar başarısız olursa "GPS (…)" kalıyordu.
    // Önceki konum 1,5 km'den yakınsa ve gerçek bir semt adı varsa o ad kullanılır (API çağrısı da yapılmaz).
    const savedCityName = savedLive?.city && !String(savedLive.city).startsWith("GPS (") ? String(savedLive.city) : null;
    const savedDistKm = savedCityName && isValidCoord(Number(savedLive?.lat), Number(savedLive?.lon))
      ? haversineKmGeo(liveLat, liveLon, Number(savedLive.lat), Number(savedLive.lon))
      : Infinity;
    let resolvedCity: string;
    if (opts?.liveCity && opts.liveCity.trim()) {
      resolvedCity = opts.liveCity.trim();
    } else if (!hasNewLive && savedLive?.city) {
      resolvedCity = String(savedLive.city);
    } else if (savedCityName && savedDistKm < 1.5) {
      resolvedCity = savedCityName;
    } else {
      resolvedCity = await reverseGeocodeTr(liveLat, liveLon);
      if (resolvedCity.startsWith("GPS (") && savedCityName && savedDistKm < 5) resolvedCity = savedCityName;
    }
    const liveEntry = {
      lat: Number(liveLat.toFixed(6)),
      lon: Number(liveLon.toFixed(6)),
      city: resolvedCity,
      accuracy: opts?.liveAccuracy ?? savedLive?.accuracy ?? null,
      updated_at: hasNewLive ? new Date().toISOString() : (savedLive?.updated_at || new Date().toISOString()),
      // v141 — konumun kaynağı: uygulama açıkken (app) veya APK arka plan görevi (background)
      source: hasNewLive ? (opts?.liveSource || "app") : (savedLive?.source || "app"),
    };
    const nextCache: Record<string, any> = { ...(settings?.weather_cache || {}), live_gps: liveEntry };
    if (hasNewLive) delete nextCache.live_gps_error; // yeni konum geldi: önceki cihaz GPS hatasını temizle
    settings.weather_cache = nextCache;
    const loc = {
      active_city: resolvedCity,
      active_lat: liveEntry.lat,
      active_lon: liveEntry.lon,
      location_source: "LIVE_GPS",
    };
    await supabase
      .from("athlete_settings")
      .update({ ...loc, weather_cache: nextCache, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return loc;
  }

  // Priority 3: Latest Real Outdoor Garmin GPS Activity
  const { data: recentActivities } = await supabase
    .from("activities")
    .select("start_lat, start_lon, location_name, start_time_local, activity_type")
    .eq("user_id", userId)
    .neq("activity_type", "strength_training")
    .not("start_lat", "is", null)
    .not("start_lon", "is", null)
    .order("start_time_local", { ascending: false })
    .limit(1);

  if (recentActivities && recentActivities.length > 0) {
    const act = recentActivities[0];
    const resolvedName = await reverseGeocodeTr(Number(act.start_lat), Number(act.start_lon), act.location_name);
    const loc = {
      active_city: resolvedName,
      active_lat: Number(act.start_lat),
      active_lon: Number(act.start_lon),
      location_source: "GARMIN_GPS",
    };
    await supabase.from("athlete_settings").update({ ...loc, updated_at: new Date().toISOString() }).eq("user_id", userId);
    return loc;
  }

  // Priority 4: Konum bilinmiyor
  const unknownLoc = { active_city: null, active_lat: null, active_lon: null, location_source: "DEFAULT" };
  await supabase.from("athlete_settings").update({ ...unknownLoc, updated_at: new Date().toISOString() }).eq("user_id", userId);
  return unknownLoc;
}

function kiyafetOnerisiUret(tempC: number, windKmh: number, precipProb: number): string {
  const parts: string[] = [];
  if (tempC < 6) parts.push("Termal içlik + polar üst + rüzgarlık + bere/eldiven");
  else if (tempC < 12) parts.push("Uzun kollu nefes alan içlik + rüzgarlık ceket");
  else if (tempC < 18) parts.push("İnce uzun kollu teknik üst veya tişört + hafif yelek");
  else parts.push("Hafif nefes alan kısa kollu tişört/şort");
  if (windKmh >= 20) parts.push("Rüzgar kesici dış katman şart");
  if (precipProb >= 40) parts.push("Su itici yağmurluk ve şapka ekle");
  return parts.join(" · ");
}

function wmoCodeToTr(code: number): string {
  if (code === 0) return "Açık";
  if (code <= 3) return "Parçalı bulutlu";
  if (code <= 48) return "Sisli / Puslu";
  if (code <= 57) return "Çisenti";
  if (code <= 67) return "Yağmurlu";
  if (code <= 77) return "Karlı";
  if (code <= 82) return "Sağanak yağış";
  return "Fırtınalı";
}

async function havaMotoruVeAksamKadran(
  supabase: any,
  userId: string,
  settings: any,
  loc: { active_city: string | null; active_lat: number | null; active_lon: number | null },
  todayStr: string
): Promise<{ eveningWeather: any; forecast7d: any[] }> {
  const { active_lat: lat, active_lon: lon } = loc;
  if (lat == null || lon == null) return { eveningWeather: null, forecast7d: [] };
  const tomorrowDt = new Date(`${todayStr}T12:00:00Z`);
  tomorrowDt.setUTCDate(tomorrowDt.getUTCDate() + 1);
  const tomorrowStr = tomorrowDt.toISOString().slice(0, 10);

  const metByKey: Record<string, { temp_c: number; wind_kmh: number; precip_prob: number; humidity: number | null }> = {};
  let primarySource = "MET Norway";
  const omByKey: Record<string, { temp_c: number; feels_like_c: number; humidity: number | null; uv_index: number | null; wind_kmh: number; precip_prob: number }> = {};
  let sunriseStr = "07:45";
  let sunsetStr = "17:45";
  let forecast7d: any[] = [];
  const aqByKey: Record<string, { aqi: number; pm25: number }> = {};

  await Promise.all([
    (async () => {
      try {
        const metRes = await fetch(
          `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`,
          {
            headers: { "User-Agent": "VitalArcApp/1.0 (https://github.com/testworkteams-png/GarminCoach)" },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (metRes.ok) {
          const metJson = await metRes.json();
          const series = metJson?.properties?.timeseries || [];
          const fmtMet = new Intl.DateTimeFormat("en-CA", {
            timeZone: "Europe/Istanbul",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            hour12: false,
          });
          for (const entry of series) {
            const dt = new Date(entry.time);
            const trParts = fmtMet.formatToParts(dt);
            const pm: Record<string, string> = {};
            for (const p of trParts) pm[p.type] = p.value;
            const dStr = `${pm.year}-${pm.month}-${pm.day}`;
            const h = Number(pm.hour === "24" ? 0 : pm.hour);
            const isTarget = dStr === todayStr || (dStr === tomorrowStr && h <= 5);
            if (isTarget && entry?.data?.instant?.details) {
              const d = entry.data.instant.details;
              const next1h = entry.data?.next_1_hours?.details?.precipitation_amount ?? 0;
              metByKey[`${dStr}_${h}`] = {
                temp_c: Number((d.air_temperature ?? 13).toFixed(1)),
                wind_kmh: Number(((d.wind_speed ?? 3) * 3.6).toFixed(1)),
                precip_prob: next1h > 0.2 ? 75 : next1h > 0 ? 35 : 10,
                humidity: d.relative_humidity != null ? Math.round(Number(d.relative_humidity)) : null,
              };
            }
          }
        }
      } catch (_) {
        primarySource = "Open-Meteo";
      }
    })(),
    (async () => {
      try {
        const omRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,wind_speed_10m,uv_index,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset,weather_code&timezone=Europe%2FIstanbul&forecast_days=7`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (omRes.ok) {
          const om = await omRes.json();
          const times: string[] = om?.hourly?.time || [];
          times.forEach((t, idx) => {
            const dStr = t.slice(0, 10);
            const hr = Number(t.slice(11, 13));
            const isTarget = (dStr === todayStr && hr >= 0 && hr <= 23) || (dStr === tomorrowStr && hr >= 0 && hr <= 5);
            if (isTarget) {
              const rawHum = om.hourly.relative_humidity_2m?.[idx];
              const rawUv = om.hourly.uv_index?.[idx];
              omByKey[`${dStr}_${hr}`] = {
                temp_c: Number((om.hourly.temperature_2m[idx] ?? 13).toFixed(1)),
                feels_like_c: Number((om.hourly.apparent_temperature[idx] ?? 12).toFixed(1)),
                humidity: rawHum != null ? Math.round(Number(rawHum)) : null,
                uv_index: rawUv != null ? Number(Number(rawUv).toFixed(1)) : null,
                wind_kmh: Number((om.hourly.wind_speed_10m[idx] ?? 10).toFixed(1)),
                precip_prob: Math.round(om.hourly.precipitation_probability[idx] ?? 10),
              };
            }
          });

          if (om?.daily?.sunrise?.[0]) sunriseStr = om.daily.sunrise[0].slice(11, 16);
          if (om?.daily?.sunset?.[0]) sunsetStr = om.daily.sunset[0].slice(11, 16);

          const dTimes: string[] = om?.daily?.time || [];
          const trDays = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
          forecast7d = dTimes.map((dtStr: string, i: number) => {
            const dayIdx = new Date(`${dtStr}T12:00:00Z`).getUTCDay();
            return {
              date: dtStr,
              day: trDays[dayIdx],
              temp_min: Math.round(om.daily.temperature_2m_min[i] ?? 8),
              temp_max: Math.round(om.daily.temperature_2m_max[i] ?? 15),
              precip_prob: Math.round(om.daily.precipitation_probability_max[i] ?? 15),
              wind_kmh: Math.round(om.daily.wind_speed_10m_max[i] ?? 12),
              weather_code: Number(om.daily.weather_code[i] ?? 1),
              summary: wmoCodeToTr(om.daily.weather_code[i] ?? 1),
            };
          });
        }
      } catch (_) {}
    })(),
    (async () => {
      try {
        const aqRes = await fetch(
          `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=european_aqi,pm2_5&timezone=Europe%2FIstanbul&forecast_days=2`,
          { signal: AbortSignal.timeout(8000) }
        );
        if (aqRes.ok) {
          const aq = await aqRes.json();
          const aqTimes: string[] = aq?.hourly?.time || [];
          aqTimes.forEach((t, idx) => {
            const dStr = t.slice(0, 10);
            const hr = Number(t.slice(11, 13));
            const isTarget = (dStr === todayStr && hr >= 0 && hr <= 23) || (dStr === tomorrowStr && hr >= 0 && hr <= 5);
            if (isTarget) {
              aqByKey[`${dStr}_${hr}`] = {
                aqi: Math.round(aq.hourly.european_aqi[idx] ?? 25),
                pm25: Number((aq.hourly.pm2_5[idx] ?? 8.0).toFixed(1)),
              };
            }
          });
        }
      } catch (_) {}
    })(),
  ]);

  const hasLiveMet = Object.keys(metByKey).length > 0;
  const hasLiveOm = Object.keys(omByKey).length > 0;
  const cache = settings?.weather_cache;
  const cacheFresh = cache?.cached_at && (Date.now() - new Date(cache.cached_at).getTime()) < 6 * 3600 * 1000;

  if (!hasLiveMet && !hasLiveOm && cacheFresh && cache?.evening_weather && cache.evening_weather.city === loc.active_city) {
    return {
      eveningWeather: { ...cache.evening_weather, source: "6 Saatlik Önbellek" },
      forecast7d: cache.forecast7d || [],
    };
  }

  const slotDefs: Array<{ dStr: string; h: number; dayOffset: number }> = [
    ...Array.from({ length: 24 }, (_, h) => ({ dStr: todayStr, h, dayOffset: 0 })),
    ...Array.from({ length: 6 }, (_, h) => ({ dStr: tomorrowStr, h, dayOffset: 1 })),
  ];
  const hourlySlots = slotDefs.map(({ dStr, h, dayOffset }) => {
    const key = `${dStr}_${h}`;
    const m = metByKey[key];
    const o = omByKey[key];
    const aq = aqByKey[key] || { aqi: 28, pm25: 8.5 };
    const temp = m?.temp_c ?? o?.temp_c ?? 13.0;
    const feels = o?.feels_like_c ?? Number((temp - 0.8).toFixed(1));
    const humidity = m?.humidity ?? o?.humidity ?? null;
    const uvIndex = o?.uv_index ?? null;
    const wind = m?.wind_kmh ?? o?.wind_kmh ?? 11.0;
    const precip = o?.precip_prob ?? m?.precip_prob ?? 10;
    const dial = dialForAqi(aq.aqi);
    return {
      hour: `${String(h).padStart(2, "0")}:00`,
      day_offset: dayOffset,
      temp_c: temp,
      feels_like_c: feels,
      humidity,
      uv_index: uvIndex,
      wind_kmh: wind,
      precip_prob: precip,
      aqi: aq.aqi,
      pm25: aq.pm25,
      dial_level: dial.dial_level,
    };
  });

  const istNow = getIstanbulNow();
  const currentSlot = hourlySlots[istNow.hour] || hourlySlots[0];
  const finalTemp = currentSlot.temp_c;
  const finalFeels = currentSlot.feels_like_c;
  const finalHumidity = currentSlot.humidity;
  const finalUv = currentSlot.uv_index;
  const finalWind = currentSlot.wind_kmh;
  const finalPrecip = currentSlot.precip_prob;
  const finalAqi = currentSlot.aqi;
  const finalPm25 = currentSlot.pm25;
  const mainDial = dialForAqi(finalAqi);

  const eveningWeather = {
    city: loc.active_city,
    lat,
    lon,
    source: hasLiveMet ? "MET Norway + Open-Meteo AQI" : primarySource,
    window: "00:00-23:00",
    temp_c: finalTemp,
    feels_like_c: finalFeels,
    humidity: finalHumidity,
    uv_index: finalUv,
    wind_kmh: finalWind,
    precip_prob: finalPrecip,
    sunrise: sunriseStr,
    sunset: sunsetStr,
    aqi_max: finalAqi,
    pm25_max: finalPm25,
    dial_level: mainDial.dial_level,
    dial_index: mainDial.dial_index,
    hourly_slots: hourlySlots,
    clothing_advice: kiyafetOnerisiUret(finalTemp, finalWind, finalPrecip),
    updated_at: new Date().toISOString(),
  };

  const { data: freshWSet } = await supabase
    .from("athlete_settings")
    .select("weather_cache")
    .eq("user_id", userId)
    .maybeSingle();

  const updatedCache = {
    ...(freshWSet?.weather_cache || settings?.weather_cache || {}),
    cached_at: new Date().toISOString(),
    evening_weather: eveningWeather,
    forecast7d,
  };
  if (settings && typeof settings === "object") settings.weather_cache = updatedCache;

  const { error: wcErr } = await supabase
    .from("athlete_settings")
    .update({
      weather_cache: updatedCache,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
  if (wcErr) console.error("weather_cache update err:", wcErr);

  return { eveningWeather, forecast7d };
}

function detectRedFlags(bio: any, settings: any, cycleCtx?: any) {
  const flags: any[] = [];
  if (!bio) return flags;

  const rhrWarn = settings?.rhr_warn_threshold ?? 51;
  const rhrExt = settings?.rhr_extreme_threshold ?? 55;
  if (bio.rhr != null && bio.rhr >= rhrExt) {
    flags.push({ metric: "RHR", value: bio.rhr, threshold: rhrExt, severity: "CRITICAL", message: `Dinlenik nabız ${bio.rhr} atım/dk (yüksek eşik ≥${rhrExt})` });
  } else if (bio.rhr != null && bio.rhr >= rhrWarn) {
    flags.push({ metric: "RHR", value: bio.rhr, threshold: rhrWarn, severity: "WARN", message: `Dinlenik nabız ${bio.rhr} atım/dk (uyarı eşiği ≥${rhrWarn})` });
  }

  const hrvWarn = settings?.hrv_warn_threshold ?? 48;
  const hrvExt = settings?.hrv_extreme_threshold ?? 40;
  if (bio.hrv_nightly_avg != null && bio.hrv_nightly_avg <= hrvExt) {
    flags.push({ metric: "HRV", value: bio.hrv_nightly_avg, threshold: hrvExt, severity: "CRITICAL", message: `Gece HRV ${bio.hrv_nightly_avg} ms (düşük eşik ≤${hrvExt})` });
  } else if (bio.hrv_nightly_avg != null && bio.hrv_nightly_avg <= hrvWarn) {
    flags.push({ metric: "HRV", value: bio.hrv_nightly_avg, threshold: hrvWarn, severity: "WARN", message: `Gece HRV ${bio.hrv_nightly_avg} ms (uyarı eşiği ≤${hrvWarn})` });
  }

  const respWarn = Number(settings?.resp_warn_threshold ?? 18.0);
  if (bio.sleep_respiration_avg != null && Number(bio.sleep_respiration_avg) >= respWarn) {
    flags.push({ metric: "RESP", value: Number(bio.sleep_respiration_avg), threshold: respWarn, severity: "WARN", message: `Gece solunumu ${bio.sleep_respiration_avg} nefes/dk (eşik ≥${respWarn})` });
  }

  const stressWarn = settings?.sleep_stress_threshold ?? 23;
  if (bio.sleep_stress_avg != null && Number(bio.sleep_stress_avg) >= stressWarn) {
    flags.push({ metric: "SLEEP_STRESS", value: Number(bio.sleep_stress_avg), threshold: stressWarn, severity: "WARN", message: `Uyku stresi ${bio.sleep_stress_avg} (eşik ≥${stressWarn})` });
  }

  const baseTempWarn = Number(settings?.skin_temp_deviation_threshold ?? 0.4);
  const tempWarn = cycleCtx?.isLuteal ? Number((baseTempWarn + 0.35).toFixed(2)) : baseTempWarn;
  if (bio.skin_temp_deviation != null && Number(bio.skin_temp_deviation) >= tempWarn) {
    flags.push({ metric: "SKIN_TEMP", value: Number(bio.skin_temp_deviation), threshold: tempWarn, severity: "WARN", message: `Deri sıcaklığı +${bio.skin_temp_deviation}°C (eşik ≥+${tempWarn}°C)` });
  }

  const spo2Warn = settings?.spo2_warn_threshold ?? 91;
  const spo2Ext = settings?.spo2_extreme_threshold ?? 87;
  const spo2AvgVal = bio.spo2_avg != null ? Number(bio.spo2_avg) : null;
  const spo2Val = spo2AvgVal ?? (bio.spo2_min != null ? Number(bio.spo2_min) : null);
  if (spo2Val != null && spo2Val <= spo2Ext) {
    flags.push({ metric: "SPO2", value: spo2Val, threshold: spo2Ext, severity: "CRITICAL", message: `Gece Oksijen %${spo2Val} (kritik ≤%${spo2Ext})` });
  } else if (spo2Val != null && spo2Val <= spo2Warn) {
    flags.push({ metric: "SPO2", value: spo2Val, threshold: spo2Warn, severity: "WARN", message: `Gece Oksijen %${spo2Val} (uyarı ≤%${spo2Warn})` });
  }

  return flags;
}

// v194 — YZ çağrısında etkin plan ve v594 — yapay zekâ izni. İzin geri alınınca bir sonraki çağrıda geçerli olsun diye
// önbelleğe alınmaz. Temel pakette ortak havuz da kişisel anahtar da kullanılmaz (`_shared/ai-client.ts` merkezi kuralı).
async function getAiAccess(supabase: any, userId: string): Promise<{ tier: "free" | "plus" | "pro"; profile: any }> {
  const { data } = await supabase
    .from("athlete_settings")
    .select("role, plan_tier, plan_expires_at, trial_ends_at, store_tier, store_expires_at, ai_consent, adult_confirmed, birth_date, birth_year, deletion_requested_at")
    .eq("user_id", userId)
    .maybeSingle();
  return { tier: resolveEffectiveTier(data, userId), profile: data };
}

async function callUserAiJson(
  supabase: any,
  userId: string,
  integrationOrConfig: { aiConfig?: UserAiConfig; prevAiError?: string | null; integration?: any },
  promptText: string,
  opts?: {
    temperature?: number;
    maxOutputTokens?: number;
    timeoutMs?: number;
    totalDeadlineMs?: number;
    files?: { mimeType: string; dataBase64: string; filename?: string }[];
    preferPdfModels?: boolean;
    feature?: string;
    userQuestion?: string;
  }
): Promise<AiJsonResult> {
  const access = await getAiAccess(supabase, userId);
  const aiConfig = withPlanTier(
    integrationOrConfig.aiConfig || resolveUserAiConfig(integrationOrConfig.integration),
    access.tier,
    access.profile
  );
  const prevErr =
    integrationOrConfig.prevAiError !== undefined
      ? integrationOrConfig.prevAiError
      : integrationOrConfig.integration?.ai_last_error || null;
  const res = await callAiJson(aiConfig, {
    prompt: promptText,
    userQuestion: opts?.userQuestion,
    temperature: opts?.temperature ?? 0.25,
    maxOutputTokens: opts?.maxOutputTokens ?? 1100,
    timeoutMs: opts?.timeoutMs ?? 25000,
    totalDeadlineMs: opts?.totalDeadlineMs ?? 50000,
    files: opts?.files,
    preferPdfModels: opts?.preferPdfModels,
    usage: { userId, feature: opts?.feature || "coach_other" },
  }, supabase);
  await recordPersonalAiStatus(supabase, userId, prevErr, res);
  return res;
}

async function geminiApiCagir(
  promptText: string,
  temperature = 0.25,
  debugOut?: string[],
  customGeminiKey?: string | null,
  allowSystemFallback = true,
  aiConfigOverride?: UserAiConfig
): Promise<any | null> {
  const aiConfig =
    aiConfigOverride ||
    resolveUserAiConfig({
      gemini_api_key: customGeminiKey || null,
      allow_system_gemini: allowSystemFallback,
    });
  const res = await callAiJson(aiConfig, {
    prompt: promptText,
    temperature,
    maxOutputTokens: 1100,
    timeoutMs: 25000,
    totalDeadlineMs: 50000,
  });
  if (debugOut && res.debug.length) {
    debugOut.push(...res.debug);
  }
  if (res.ok && res.data && typeof res.data === "object") {
    res.data.model_used = res.modelUsed;
    return res.data;
  }
  if (debugOut && res.errorCode && !res.debug.length) {
    debugOut.push(res.errorCode);
  }
  console.error("geminiApiCagir exhausted:", debugOut?.join(" | ") || res.errorCode);
  return null;
}

// --- FCM HTTP v1 Push Notification Helper ---
function b64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const HC_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hcB64UrlDecodeToStr(b64: string): string | null {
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

let cachedHcSyncHmacKey: { key: CryptoKey; expMs: number } | null = null;

async function getHcSyncHmacKey(supabase: any): Promise<CryptoKey | null> {
  if (cachedHcSyncHmacKey && Date.now() < cachedHcSyncHmacKey.expMs) {
    return cachedHcSyncHmacKey.key;
  }
  let secret = String(Deno.env.get("NOTIF_ACTION_HMAC_SECRET") || "").trim();
  if (!secret && supabase) {
    try {
      const { data } = await supabase.rpc("get_vault_secret", { p_name: "notif_action_hmac_secret" });
      if (data) secret = String(data).trim();
    } catch (_) {}
  }
  if (!secret || secret.length < 32) return null;
  const raw = new TextEncoder().encode(`${secret}:vitalarc-hc-sync-v1`);
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  cachedHcSyncHmacKey = { key, expMs: Date.now() + 10 * 60 * 1000 };
  return key;
}

async function signHcSyncToken(supabase: any, userId: string, tokenVersion = 1): Promise<string | null> {
  const key = await getHcSyncHmacKey(supabase);
  if (!key || !userId) return null;
  const payload = {
    u: userId,
    v: Number(tokenVersion) || 1,
    exp: Math.floor(Date.now() / 1000) + 30 * 86400,
  };
  const payloadB64 = b64UrlEncode(JSON.stringify(payload));
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`hc1.${payloadB64}`));
  return `hc1.${payloadB64}.${b64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyHcSyncToken(supabase: any, token: string): Promise<string | null> {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3 || parts[0] !== "hc1") return null;
  const key = await getHcSyncHmacKey(supabase);
  if (!key) return null;
  const expectedSig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`hc1.${parts[1]}`));
  const expectedSigB64 = b64UrlEncode(new Uint8Array(expectedSig));
  if (!constantTimeEq(parts[2], expectedSigB64)) return null;

  const decoded = hcB64UrlDecodeToStr(parts[1]);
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
  if (!HC_UUID_RE.test(userId)) return null;
  if (!Number.isInteger(ver) || ver < 1) return null;
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return null;

  const { data: settingsRow } = await supabase
    .from("athlete_settings")
    .select("notif_token_version,is_active")
    .eq("user_id", userId)
    .maybeSingle();
  if (!settingsRow || settingsRow.is_active === false) return null;
  const currentVer = Number(settingsRow?.notif_token_version ?? 1);
  return currentVer === ver ? userId : null;
}

function estimateHealthConnectSleepScore(day: {
  sleep_seconds?: number | null;
  deep_sleep_seconds?: number | null;
  light_sleep_seconds?: number | null;
  rem_sleep_seconds?: number | null;
  awake_seconds?: number | null;
}): number | null {
  const sleepSec = Number(day?.sleep_seconds || 0);
  if (!Number.isFinite(sleepSec) || sleepSec < 1800) return null;
  const deep = Math.max(0, Number(day?.deep_sleep_seconds || 0));
  const rem = Math.max(0, Number(day?.rem_sleep_seconds || 0));
  const light = Math.max(0, Number(day?.light_sleep_seconds || 0));
  const awake = Math.max(0, Number(day?.awake_seconds || 0));

  const durScore = Math.min(60, (Math.min(sleepSec, 30600) / 28800) * 60);
  const stageTotal = deep + rem + light;
  const restorativeScore = stageTotal > 0
    ? Math.min(25, (((deep + rem) / Math.max(1, stageTotal)) / 0.42) * 25)
    : 16;
  const awakeRatio = awake / Math.max(1, sleepSec + awake);
  const continuityScore = awakeRatio <= 0.03
    ? 15
    : Math.max(0, 15 - ((awakeRatio - 0.03) / 0.17) * 15);

  return Math.max(25, Math.min(98, Math.round(durScore + restorativeScore + continuityScore)));
}

// v124 — Hipnogram: APK her gece için [kod, başlangıç sn, bitiş sn] (kod 0 uyanık, 1 hafif, 2 derin, 3 REM;
// sn = `sleep_start_gmt`'den ofset) gönderir. Doğrulanıp `sleep_insights.stages`'e yazılır; geçersizse null.
function sanitizeSleepStages(v: unknown): number[][] | null {
  if (!Array.isArray(v)) return null;
  const out: number[][] = [];
  for (const s of v.slice(0, 600)) {
    if (!Array.isArray(s) || s.length < 3) continue;
    const c = Math.round(Number(s[0]));
    const a = Math.round(Number(s[1]));
    const b = Math.round(Number(s[2]));
    if (![0, 1, 2, 3].includes(c) || !Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || b > 129600) continue;
    out.push([c, a, b]);
  }
  return out.length >= 2 ? out : null;
}

// Gündüz uykusunu geceden ayırır: APK aynı gün biten bütün uykuları tek toplamda gönderir, evreler saatli gelir.
// Bir saatten uzun boşluk yeni uyku sayılır. 10:00–20:59 arasında başlayan ve üç saatten kısa süren ya da günün en uzunu
// olmayan uyku gündüz uykusudur; vardiyalı çalışanın uzun gündüz uykusu ana uyku kalır.
// Evresiz günde `naps` null döner (bilinmiyor). İki saatin uykusu ayrı ayrı geldiyse kaynak toplamları bölünemez, gün aynı kalır.
function splitDaytimeNaps(day: any): { day: any; naps: { start: string; end: string; seconds: number }[] | null } {
  const stages = sanitizeSleepStages(day?.sleep_stages)?.sort((a, b) => a[1] - b[1]);
  const t0 = Date.parse(String(day?.sleep_start_gmt || ""));
  const watches = Object.values(day?.by_source || {}).filter((v: any) => Number(v?.sleep_seconds) >= 1800);
  if (!stages || !Number.isFinite(t0) || watches.length > 1) return { day, naps: null };

  const blocks: number[][][] = [];
  let end = -Infinity;
  for (const seg of stages) {
    if (seg[1] - end > 3600) blocks.push([]);
    blocks[blocks.length - 1].push(seg);
    end = Math.max(end, seg[2]);
  }
  const iso = (sec: number) => new Date(t0 + sec * 1000).toISOString();
  const last = (segs: number[][]) => Math.max(...segs.map((s) => s[2]));
  const total = (segs: number[][], codes: number[]) => segs.reduce((n, [c, a, b]) => n + (codes.includes(c) ? b - a : 0), 0);
  const asleep = (segs: number[][]) => total(segs, [1, 2, 3]);
  const longest = Math.max(...blocks.map(asleep));
  const isNap = (segs: number[][]) => {
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hourCycle: "h23" }).format(t0 + segs[0][1] * 1000));
    return hour >= 10 && hour < 21 && (asleep(segs) < 10800 || asleep(segs) < longest);
  };
  const napBlocks = blocks.filter(isNap);
  if (!napBlocks.length) return { day, naps: [] };

  const naps = napBlocks.map((segs) => ({ start: iso(segs[0][1]), end: iso(last(segs)), seconds: asleep(segs) }));
  const night = blocks.filter((segs) => !napBlocks.includes(segs)).flat();
  const out = { ...day };
  const parts: [string, number[]][] = [["sleep_seconds", [1, 2, 3]], ["light_sleep_seconds", [1]], ["deep_sleep_seconds", [2]], ["rem_sleep_seconds", [3]], ["awake_seconds", [0]]];
  if (!night.length) {
    for (const key of [...parts.map(([k]) => k), "sleep_start_gmt", "sleep_end_gmt", "sleep_stages"]) delete out[key];
    return { day: out, naps };
  }
  for (const [key, codes] of parts) if (day[key] != null) out[key] = Math.max(0, Number(day[key]) - total(napBlocks.flat(), codes));
  const from = night[0][1];
  out.sleep_start_gmt = iso(from);
  out.sleep_end_gmt = iso(last(night));
  out.sleep_stages = night.map(([c, a, b]) => [c, a - from, b - from]);
  return { day: out, naps };
}

function deterministicHcActivityId(seed: string): number {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  const combined = ((BigInt(h1) << 12n) ^ BigInt(h2)) % 999999999999n;
  return Number(8000000000000n + combined);
}

const VALID_HC_ACTIVITY_TYPES = new Set([
  "running",
  "walking",
  "cycling",
  "swimming",
  "strength_training",
  "indoor_rowing",
  "yoga",
  "hiking",
  "hiit",
  "elliptical",
  "pilates",
  "other",
]);

const HC_ACTIVITY_DEFAULT_NAMES: Record<string, string> = {
  running: "Koşu",
  walking: "Yürüyüş",
  cycling: "Bisiklet",
  swimming: "Yüzme",
  strength_training: "Kuvvet Antrenmanı",
  indoor_rowing: "Kürek",
  yoga: "Yoga",
  hiking: "Doğa Yürüyüşü",
  hiit: "HIIT Antrenmanı",
  elliptical: "Eliptik",
  pilates: "Pilates",
  other: "Antrenman",
};

const HC_EN_TITLE_TR: Record<string, string> = {
  walk: "Yürüyüş",
  walking: "Yürüyüş",
  run: "Koşu",
  running: "Koşu",
  treadmill: "Koşu Bandı",
  bike: "Bisiklet",
  biking: "Bisiklet",
  cycling: "Bisiklet",
  "outdoor bike": "Bisiklet",
  swim: "Yüzme",
  swimming: "Yüzme",
  "strength training": "Kuvvet Antrenmanı",
  weights: "Ağırlık",
  workout: "Antrenman",
  "racket sports": "Raket Sporları",
  tennis: "Tenis",
  hike: "Doğa Yürüyüşü",
  hiking: "Doğa Yürüyüşü",
  yoga: "Yoga",
  pilates: "Pilates",
  elliptical: "Eliptik",
  rowing: "Kürek",
  hiit: "HIIT Antrenmanı",
  aerobic: "Aerobik",
  "aerobic workout": "Aerobik",
  sport: "Spor",
};

// Health Connect antrenmanının hız (km/sa) ve güç (watt) serisi. Ölçüm olmayan dilim null kalır, zaman ekseni kaymaz. Ortalama
// ve en yüksek değer APK'da ham örneklerden hesaplanır. Bu eşitlemede gelmeyen tür (eski APK, kapalı izin) kayıtlı hâliyle kalır.
function hcSpeedPower(a: any, prev: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [name, key, unit, max] of [["speed", "speed_kmh", 3.6, 150], ["power", "power_w", 1, 3000]] as [string, string, number, number][]) {
    const clean = (v: any) => {
      const n = v == null || v === "" ? NaN : Number(v) * unit;
      return n >= 0 && n <= max ? Math.round(n * 10) / 10 : null;
    };
    const values = Array.isArray(a?.[`${name}_series`]) ? a[`${name}_series`].slice(0, 240).map(clean) : [];
    if (values.filter((v: number | null) => v != null && v > 0).length >= 2) {
      Object.assign(out, { [key]: values, [`${key}_avg`]: clean(a[`avg_${name}`]), [`${key}_max`]: clean(a[`max_${name}`]) });
    } else if (prev?.[key]) {
      for (const k of [key, `${key}_avg`, `${key}_max`]) out[k] = prev[k] ?? null;
    }
  }
  return out;
}

// v90 — Kullanıcının başlatmadığı (saat/telefonun kendiliğinden algıladığı) oturum mu?
// Health Connect Metadata.recordingMethod: 1 kullanıcı başlattı, 2 otomatik, 3 elle girildi, 0/yok bilinmiyor.
// Bilinmiyorsa (eski APK ya da kaynak uygulama yazmamış): yürüyüş otomatik sayılır — Fitbit, Samsung Health ve
// Google Fit gün içi yürümeyi kendiliğinden oturum olarak yazar; diğer türler (koşu, kuvvet, yüzme…) antrenman kalır.
function isHcAutoDetectedSession(actType: string, recordingMethod: number | null): boolean {
  if (recordingMethod === 2) return true;
  if (recordingMethod === 1 || recordingMethod === 3) return false;
  return actType === "walking";
}

// v90 — Aynı hareket birden çok kaynaktan gelirse hangisi kalır? (yüksek puan kazanır, eşitte ilk gelen kalır)
// 1) Kayıt yöntemi: kullanıcı başlattı > elle girildi > bilinmiyor > otomatik algılandı.
// 2) Kaynak: saatin kendi uygulaması (Fitbit, Samsung Health, Garmin) > telefonun hareket algılaması (Google Fit vb.).
// Böylece etkinlik hangi cihazdan başlatıldıysa o kayıt yazılır; otomatik kopyalar atılır.
const HC_WATCH_SOURCE_APPS = new Set([
  "com.fitbit.FitbitMobile",
  "com.sec.android.app.shealth",
  "com.garmin.android.apps.connectmobile",
  "com.google.android.apps.fitbit",
  "com.withings.wiscale2",
  "com.huawei.health",
  "com.xiaomi.wearable",
  "com.mi.health",
]);
// v96 (web v208, APK v1.0.44) — Çoklu saat akıllı ortalama (Faz A). APK birden çok saat kaynağı gördüğünde her kaynağın
// günlük değerlerini `days[].by_source.<paket>` ile gönderir. Kural (kullanıcı onaylı, 2026-12-09):
//  • İki saat yakın ölçtüyse (ikisi de takılıydı) ortalama: adım ±%15, uyku ±45 dk, dinlenik nabız ±5, SpO₂ / solunum ±2.
//  • Uzak ölçtüyse ortalama alınmaz, güvenilir olan seçilir: adım → yüksek olan; uyku → evreli ve uzun olan;
//    nabız / SpO₂ / solunum → o gece uyku verisi olan saat.
//  • HRV ortalanmaz (saatler farklı yöntemle ölçer): ana saatinki. Uyku evreleri ortalanmaz: seçilen saatinki.
// Telefonun kendisi ve Google Fit saat sayılmaz (başka kaynakların kopyası / telefon sensörü).
const HC_NON_WATCH_RE = /^com\.android\.healthconnect|^com\.google\.android\.apps\.fitness$/;
const WATCH_NUM_KEYS: Record<string, [number, number]> = {
  steps: [0, 200000],
  sleep_seconds: [0, 86400],
  deep_sleep_seconds: [0, 86400],
  light_sleep_seconds: [0, 86400],
  rem_sleep_seconds: [0, 86400],
  awake_seconds: [0, 86400],
  rhr: [25, 220],
  hrv_nightly_avg: [3, 300],
  spo2_avg: [50, 100],
  sleep_respiration_avg: [5, 60],
};
type WatchFieldSource = { m: "avg" | "pick"; s: string[] };
function smartMergeWatchDay(
  day: any,
  primarySource: string | null
): {
  day: any;
  fieldSources: Record<string, WatchFieldSource> | null;
  sources: Record<string, Record<string, any>>;
  watches: string[];
} {
  const raw = day?.by_source && typeof day.by_source === "object" && !Array.isArray(day.by_source) ? day.by_source : null;
  const sources: Record<string, Record<string, any>> = {};
  if (!raw) return { day, fieldSources: null, sources, watches: [] };
  for (const [pkg, v] of Object.entries(raw).slice(0, 4)) {
    if (!pkg || pkg.length > 200 || !v || typeof v !== "object") continue;
    const clean: Record<string, any> = {};
    for (const [k, [lo, hi]] of Object.entries(WATCH_NUM_KEYS)) {
      const n = Number((v as any)[k]);
      if ((v as any)[k] != null && Number.isFinite(n) && n >= lo && n <= hi) clean[k] = n;
    }
    for (const k of ["sleep_start_gmt", "sleep_end_gmt"]) {
      const t = (v as any)[k];
      if (typeof t === "string" && t.length <= 40 && Number.isFinite(Date.parse(t))) clean[k] = t;
    }
    if (Object.keys(clean).length) sources[pkg] = clean;
  }
  const watch = Object.keys(sources)
    .filter((p) => !HC_NON_WATCH_RE.test(p))
    .sort((a, b) => (b === primarySource ? 1 : 0) - (a === primarySource ? 1 : 0));
  if (watch.length < 2) return { day, fieldSources: null, sources, watches: watch };

  const out: any = { ...day };
  const fs: Record<string, WatchFieldSource> = {};
  const has = (k: string) => watch.filter((p) => sources[p][k] != null);
  const night = watch.filter((p) => (sources[p].sleep_seconds ?? 0) >= 1800);
  const pickNight = (list: string[]) => list.find((p) => night.includes(p)) || list[0];
  const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;

  // Adım — v130: APK (v1.0.63+) adımı belirli bir saat kaynağından seçtiyse (`steps_origin` paket adı) ortalama alınmaz;
  // "none" = saatin o gün verisi yok, kayıtlı değer korunur. Aksi halde telefondaki Samsung Health adımsayarı Fitbit'le ortalanıp saatin değerini düşürüyordu.
  const st = has("steps");
  const apkStepPick = typeof day?.steps_origin === "string" && (day.steps_origin.includes(".") || day.steps_origin === "none");
  if (st.length >= 2 && !apkStepPick) {
    const [a, b] = st;
    const va = sources[a].steps, vb = sources[b].steps;
    if (Math.max(va, vb) > 0 && Math.abs(va - vb) / Math.max(va, vb) <= 0.15) {
      out.steps = Math.round((va + vb) / 2);
      fs.steps = { m: "avg", s: [a, b] };
    } else {
      const w = va >= vb ? a : b;
      out.steps = sources[w].steps;
      fs.steps = { m: "pick", s: [w] };
    }
  }

  // Uyku (süre ortalanabilir; evreler ve saatler seçilen saatten)
  const sl = has("sleep_seconds").filter((p) => sources[p].sleep_seconds >= 1800);
  if (sl.length >= 2) {
    const [a, b] = sl;
    const staged = (p: string) =>
      (sources[p].deep_sleep_seconds || 0) + (sources[p].rem_sleep_seconds || 0) > 0 ? 1e6 : 0;
    const chosen = staged(a) + sources[a].sleep_seconds >= staged(b) + sources[b].sleep_seconds ? a : b;
    const c = sources[chosen];
    for (const k of ["deep_sleep_seconds", "light_sleep_seconds", "rem_sleep_seconds", "awake_seconds", "sleep_start_gmt", "sleep_end_gmt"]) {
      out[k] = c[k] ?? null;
    }
    if (near(sources[a].sleep_seconds, sources[b].sleep_seconds, 2700)) {
      out.sleep_seconds = Math.round((sources[a].sleep_seconds + sources[b].sleep_seconds) / 2);
      fs.sleep = { m: "avg", s: [a, b] };
    } else {
      out.sleep_seconds = c.sleep_seconds;
      fs.sleep = { m: "pick", s: [chosen] };
    }
  }

  // Dinlenik nabız, SpO₂, solunum
  const avgOrNight = (key: string, field: string, tol: number, decimals: number) => {
    const list = has(key);
    if (list.length < 2) return;
    const [a, b] = list;
    const va = sources[a][key], vb = sources[b][key];
    if (near(va, vb, tol)) {
      const f = Math.pow(10, decimals);
      out[key] = Math.round(((va + vb) / 2) * f) / f;
      fs[field] = { m: "avg", s: [a, b] };
    } else {
      const w = pickNight([a, b]);
      out[key] = sources[w][key];
      fs[field] = { m: "pick", s: [w] };
    }
  };
  avgOrNight("rhr", "rhr", 5, 0);
  if (fs.rhr) out.rhr_estimated = false;
  avgOrNight("spo2_avg", "spo2", 2, 1);
  avgOrNight("sleep_respiration_avg", "respiration", 2, 1);

  // HRV: ortalanmaz — ana saatinki (yoksa değeri olan ilk saat)
  const hv = has("hrv_nightly_avg");
  if (hv.length >= 2) {
    out.hrv_nightly_avg = sources[hv[0]].hrv_nightly_avg;
    fs.hrv = { m: "pick", s: [hv[0]] };
  }

  return { day: out, fieldSources: Object.keys(fs).length ? fs : null, sources, watches: watch };
}

function hcSessionRank(recordingMethod: number | null, sourceApp: string | null): number {
  const methodRank = recordingMethod === 1 ? 3 : recordingMethod === 3 ? 2 : recordingMethod === 2 ? 0 : 1;
  // v223 — Garmin senkronu ve elle giriş artık "garmin" / "manual" yazar; tekilleştirme sıralaması eskisi gibi (boş = 1) kalır.
  const srcRank = sourceApp == null || sourceApp === "garmin" || sourceApp === "manual" ? 1 : HC_WATCH_SOURCE_APPS.has(sourceApp) ? 2 : 0;
  return methodRank * 10 + srcRank;
}

function resolveHcActivityTypeAndName(rawTypeSlug: any, exerciseTypeNum: any, rawTitle: any): { type: string; name: string } {
  const slug = String(rawTypeSlug || "").trim().toLowerCase();
  let actType = VALID_HC_ACTIVITY_TYPES.has(slug) ? slug : "";
  if (!actType) {
    const code = Number(exerciseTypeNum);
    const numMap: Record<number, string> = {
      8: "cycling",
      9: "cycling",
      24: "elliptical",
      37: "hiking",
      36: "hiit",
      52: "pilates",
      55: "indoor_rowing",
      56: "running",
      57: "running",
      70: "strength_training",
      73: "swimming",
      74: "swimming",
      79: "walking",
      81: "strength_training",
      83: "yoga",
    };
    actType = numMap[code] || "other";
  }
  const cleanTitle = typeof rawTitle === "string" ? rawTitle.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 120) : "";
  // v90 — Fitbit / Google Fit başlıkları İngilizce gelir ("Walk", "Strength training"); genel adlar Türkçeleştirilir.
  const trTitle = HC_EN_TITLE_TR[cleanTitle.toLowerCase()] || "";
  const actName = trTitle || cleanTitle || HC_ACTIVITY_DEFAULT_NAMES[actType] || "Antrenman";
  return { type: actType, name: actName };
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
  } catch (e) {
    console.error("FCM token err:", e);
    return null;
  }
}

function deterministicReportNotifId(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (Math.imul(31, h) + seed.charCodeAt(i)) | 0;
  }
  return String(404000 + (Math.abs(h) % 900));
}

// v85 (web v199) — Yeni tansiyon ölçümü için yorumlu bildirim metni. Saatin/aletin kendi uygulamasından farkı: tek bir
// değer yerine cihaz rozeti + günün saati + 7 günlük kişisel ortalamaya göre fark + uyku/nabız bağlamı + ne yapmalı.
// Yalnız son 6 saatte alınmış ölçüm bildirilir (eski ölçümlerin geriye dönük eşitlemesi bildirim üretmez).
async function buildBpReadingNotice(
  supabase: any,
  userId: string,
  settings: any,
  newRows: Array<{ measured_at: string; systolic: number; diastolic: number; pulse_bpm: number | null; origin_app: string | null; measurement_location: string | null }>,
): Promise<{ title: string; body: string; color: string; measured_at: string; crisis: boolean; push: { title: string; line1: string; line2: string } } | null> {
  const rows = newRows
    .map((r) => ({ ...r, ms: Date.parse(r.measured_at) }))
    .filter((r) => Number.isFinite(r.ms))
    .sort((a, b) => b.ms - a.ms);
  if (!rows.length) return null;
  const latest = rows[0];
  if (Date.now() - latest.ms > 6 * 3600 * 1000 || latest.ms - Date.now() > 10 * 60 * 1000) return null;

  // Aynı oturum: son ölçümden önceki 15 dk içindeki yeni ölçümler (ör. OMRON 3'lü ölçüm) ortalanır.
  const session = rows.filter((r) => latest.ms - r.ms <= 15 * 60 * 1000);
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const sys = Math.round(avg(session.map((r) => r.systolic)));
  const dia = Math.round(avg(session.map((r) => r.diastolic)));
  const pulses = session.map((r) => r.pulse_bpm).filter((v): v is number => Number.isFinite(Number(v)) && v != null);
  const pulse = pulses.length ? Math.round(avg(pulses)) : null;

  const cat =
    sys >= 180 || dia >= 110 ? { key: "crisis", label: "Çok yüksek", color: "#cc584c" }
    : sys >= 160 || dia >= 100 ? { key: "stage2", label: "Evre 2 yüksek", color: "#cc584c" }
    : sys >= 140 || dia >= 90 ? { key: "high", label: "Yüksek", color: "#f59e0b" }
    : sys >= 130 || dia >= 85 ? { key: "highnormal", label: "Yüksek-normal", color: "#d4943a" }
    : sys >= 120 || dia >= 80 ? { key: "normal", label: "Normal", color: "#38bdf8" }
    : { key: "optimal", label: "Optimal", color: "#5ba87d" };
  const elevated = cat.key === "crisis" || cat.key === "stage2" || cat.key === "high";

  // Cihaz rozeti (device_source_catalog: paket → marka + tür)
  let device = "Health Connect";
  let deviceType = "";
  const origin = String(latest.origin_app || "").toLowerCase();
  if (origin) {
    try {
      const { data: cat0 } = await supabase.from("device_source_catalog").select("match_key, brand, device_type");
      const m = (cat0 || [])
        .filter((c: any) => c?.match_key && origin.includes(String(c.match_key).toLowerCase()))
        .sort((a: any, b: any) => String(b.match_key).length - String(a.match_key).length)[0];
      if (m) {
        device = String(m.brand || device);
        deviceType = String(m.device_type || "");
      } else {
        const seg = origin.split(".").filter((x) => x && !/^(com|net|org|io|app|android|co|health|connect)$/.test(x))[0];
        if (seg) device = seg.charAt(0).toLocaleUpperCase("tr") + seg.slice(1);
      }
    } catch (_) {}
  }
  if (!deviceType && /wrist/.test(String(latest.measurement_location || ""))) deviceType = "wrist";

  // Günün saati (İstanbul)
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(new Date(latest.ms));
  const hh = Number(parts.find((p) => p.type === "hour")?.value || 0) % 24;
  const mm = parts.find((p) => p.type === "minute")?.value || "00";
  const period = hh >= 5 && hh < 11 ? "sabah" : hh >= 11 && hh < 17 ? "öğleden sonra" : hh >= 17 && hh < 23 ? "akşam" : "gece";
  const timeTxt = `${period} ${String(hh).padStart(2, "0")}:${mm}`;

  // 7 günlük kişisel ortalama (bu oturum hariç)
  const sinceIso = new Date(latest.ms - 7 * 86400 * 1000).toISOString();
  const sessionStartMs = session[session.length - 1].ms;
  const { data: hist } = await supabase
    .from("blood_pressure_logs")
    .select("measured_at, systolic, diastolic")
    .eq("user_id", userId)
    .gte("measured_at", sinceIso)
    .order("measured_at", { ascending: false })
    .limit(200);
  const prior = (hist || []).filter((h: any) => {
    const t = Date.parse(h.measured_at);
    return Number.isFinite(t) && (t < sessionStartMs - 60 * 1000 || t > latest.ms + 60 * 1000);
  });
  let deltaTxt = "";
  let avgSys: number | null = null;
  let avgDia: number | null = null;
  if (prior.length >= 3) {
    avgSys = Math.round(avg(prior.map((h: any) => Number(h.systolic))));
    avgDia = Math.round(avg(prior.map((h: any) => Number(h.diastolic))));
    const d = sys - avgSys;
    deltaTxt =
      Math.abs(d) < 5
        ? `7 günlük ortalamana (${avgSys}/${avgDia}) yakın`
        : `7 günlük ortalamanın (${avgSys}/${avgDia}) ${Math.abs(d)} mmHg ${d > 0 ? "üstünde" : "altında"}`;
  } else {
    deltaTxt = "kişisel ortalama için birkaç ölçüm daha gerekiyor";
  }

  // Uyku bağlamı (bugünün kaydı = dün gece)
  let sleepTxt = "";
  try {
    const todayIst = getIstanbulNow().dateStr;
    const { data: bio } = await supabase
      .from("daily_biometrics")
      .select("sleep_seconds")
      .eq("user_id", userId)
      .eq("log_date", todayIst)
      .maybeSingle();
    const sl = Number(bio?.sleep_seconds || 0);
    if (sl > 0 && sl < 6 * 3600 && (elevated || cat.key === "highnormal" || (avgSys != null && sys - avgSys >= 5))) {
      sleepTxt = `Dün gece ${Math.floor(sl / 3600)} sa ${Math.round((sl % 3600) / 60)} dk uyudun; kısa uyku ertesi gün tansiyonu yükseltebilir.`;
    }
  } catch (_) {}

  const lines: string[] = [];
  const devTxt = deviceType === "wrist" ? `${device} (bilek)` : deviceType === "cuff" ? `${device} (kol)` : device;
  const head = `${devTxt} · ${timeTxt}${pulse != null ? ` · nabız ${pulse}` : ""}${session.length > 1 ? ` · ${session.length} ölçüm ortalaması` : ""}`;
  lines.push(`${head} — ${deltaTxt}.`);
  if (cat.key === "crisis") {
    lines.push("5 dakika oturup dinlendikten sonra tekrar ölç. Değer yine bu düzeydeyse ve göğüs ağrısı, nefes darlığı, şiddetli baş ağrısı ya da görme bozukluğu varsa 112'yi ara.");
  } else if (elevated) {
    if (avgSys != null && avgDia != null && (avgSys >= 135 || avgDia >= 85)) {
      lines.push("Ev ölçümlerinin 7 günlük ortalaması 135/85'in üstünde; uygulamadaki doktor raporunu hekiminle paylaşmanı öneririz.");
    } else {
      lines.push("Tek ölçüm tanı koymaz: 1-2 dakika arayla bir ölçüm daha al, ortalamaya bak.");
    }
    if (deviceType === "wrist") lines.push("Bilek ölçümünde kolunu kalp hizasında tutmak sonucu daha güvenilir yapar.");
  }
  if (pulse != null && pulse >= 100) lines.push("Nabzın yüksek; ölçümden önce 5 dakika sessizce oturmak sonucu daha güvenilir yapar.");
  if (sleepTxt) lines.push(sleepTxt);

  const firstName = formatAthleteFirstName(settings?.display_name);
  const emoji = elevated ? "⚠️" : "🩺";
  const title = `${emoji} ${firstName ? `${firstName}, t` : "T"}ansiyonun ${sys}/${dia} · ${cat.label}`;
  // v370 — Telefon için kısa kopya: değer + kategori, kişisel ortalamaya göre durum, tek eylem.
  const pushLine2 = cat.key === "crisis"
    ? "5 dk dinlenip tekrar ölç; belirti varsa 112'yi ara."
    : elevated ? "1-2 dk sonra bir ölçüm daha al. Ayrıntı uygulamada." : "Ayrıntı uygulamada.";
  const push = {
    title: `${emoji} Tansiyon ${sys}/${dia} · ${cat.label}`,
    line1: deltaTxt.charAt(0).toLocaleUpperCase("tr") + deltaTxt.slice(1) + ".",
    line2: pushLine2,
  };
  return { title, body: lines.join("\n"), color: cat.color, measured_at: new Date(latest.ms).toISOString(), crisis: cat.key === "crisis", push };
}

async function sendUserNotification(
  supabase: any,
  userId: string,
  notif: {
    type: "MORNING_REPORT" | "WORKOUT_REPORT" | "WEEKLY_CEO" | "MONTHLY_CEO" | "HEALTH_ALERT" | "APP_UPDATE" | "ADMIN_ALERT" | "BP_READING" | "CHALLENGE";
    title: string;
    body: string;
    payload?: Record<string, any>;
    activity_id?: number | null;
    report_date?: string | null;
    channel?: string;
    color?: string;
    extra_data?: Record<string, string>;
    // v370 — Telefona giden kısa metin (başlık + en çok 2 satır); verilmezse başlık/gövdeden kırpılır.
    push?: { title?: string; line1?: string; line2?: string };
    // v370 — Kutu birleştirme: aynı gün, aynı anahtarlı okunmamış kayıt varsa yeni kayıt açılmaz, o güncellenir.
    // "digest" son olayları alt alta toplar (mücadele), "latest" son olayı yazar ve sayar (tansiyon).
    merge?: { key: string; mode: "digest" | "latest" };
  },
  // Sessiz saatte ertelenmiş mevcut kayıt: yeni kayıt açılmaz, yalnız push gönderilir.
  existing?: any
) {
  let pushStatus: "IN_APP_ONLY" | "SENT" | "FAILED" = "IN_APP_ONLY";
  let pushSentAt: string | null = null;
  const nowIst = istanbulNow();
  let push = notif.push;

  let inserted: any = existing || null;
  if (!inserted && notif.merge) {
    const { data: prev } = await supabase
      .from("notifications")
      .select("id, payload, title, body")
      .eq("user_id", userId)
      .eq("type", notif.type)
      .eq("report_date", nowIst.dateStr)
      .is("read_at", null)
      .contains("payload", { merge_key: notif.merge.key })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (prev?.id) {
      const count = Math.max(1, Number(prev.payload?.merge_count) || 1) + 1;
      const events = [{ title: notif.title, body: notif.body }, ...(Array.isArray(prev.payload?.events) ? prev.payload.events : [{ title: prev.title, body: prev.body }])].slice(0, 6);
      const digest = notif.merge.mode === "digest";
      const title = digest ? `🔥 Mücadelede bugün ${count} hareket` : notif.title;
      const body = digest
        ? events.map((e: any) => `• ${e.title}`).join("\n")
        : `Bugünkü ${count}. ölçüm.\n${notif.body}`;
      if (digest) push = { title, line1: events[0]?.title, line2: events[1]?.title };
      const { data: upd } = await supabase
        .from("notifications")
        .update({
          title,
          body,
          payload: { ...(notif.payload || {}), merge_key: notif.merge.key, merge_count: count, push_count: prev.payload?.push_count || 0, ...(digest ? { events } : {}) },
          activity_id: notif.activity_id ?? null,
          created_at: new Date().toISOString(),
        })
        .eq("id", prev.id)
        .eq("user_id", userId)
        .select("*")
        .single();
      inserted = upd || null;
    }
  }
  if (!inserted) {
    const { data: preInserted } = await supabase
      .from("notifications")
      .insert({
        user_id: userId,
        type: notif.type,
        title: notif.title,
        body: notif.body,
        payload: { ...(notif.payload || {}), ...(notif.merge ? { merge_key: notif.merge.key, merge_count: 1 } : {}) },
        activity_id: notif.activity_id ?? null,
        report_date: notif.merge ? nowIst.dateStr : notif.report_date ?? null,
        push_status: "IN_APP_ONLY",
        push_sent_at: null,
      })
      .select("*")
      .single();
    inserted = preInserted || null;
  }

  // v370 — Kutu düzeni: bayatlayan raporlar okundu sayılır, eski kayıtlar silinir (okunmuş 7 g, okunmamış 30 g, en çok 50).
  if (!existing) try {
    if (RETIRE_TYPES.includes(notif.type)) await retireOlder(supabase, userId, notif.type, inserted?.id ?? null);
    else if (notif.type === "HEALTH_ALERT" && notif.payload?.kind === "red_flags") await retireOlder(supabase, userId, notif.type, inserted?.id ?? null, "red_flags");
    await pruneNotifications(supabase, userId);
  } catch (e) {
    console.error("notif hygiene failed", e);
  }

  // v102 — Bildirim türü tercihi (athlete_settings.notif_prefs): kapalı türün push'u gönderilmez, kayıt kutuda kalır.
  // Yönetici duyurusu (payload.kind = admin_notice) ve uygulama güncellemesi bu tercihlerden etkilenmez.
  const prefKey =
    notif.type === "WORKOUT_REPORT"
      ? "workout"
      : notif.type === "WEEKLY_CEO" || notif.type === "MONTHLY_CEO"
        ? "reports"
        : notif.type === "HEALTH_ALERT" && !["admin_notice", "beta_on"].includes(String(notif.payload?.kind || ""))
          ? "health"
          : notif.type === "BP_READING"
            ? "new_reading"
            : notif.type === "CHALLENGE"
              ? "challenge"
              : null;
  if (prefKey) {
    const { data: prefRow } = await supabase.from("athlete_settings").select("notif_prefs").eq("user_id", userId).maybeSingle();
    if (prefRow?.notif_prefs?.[prefKey] === false) {
      return { ...(inserted || {}), push_status: "IN_APP_ONLY", muted_by_pref: prefKey };
    }
  }

  // v370 — Sessiz saat (23:00–08:30) ve günlük sınır (sistem raporları + mücadele günde en çok 5 push): kayıt kutuda kalır.
  if (inQuietHours() && !quietExempt(notif.type, notif.payload)) {
    // Mücadele bildirimi sabah gönderilmek üzere işaretlenir (challengeTick, 09–22 arası ilk çalışma).
    if (notif.type === "CHALLENGE" && inserted?.id && !existing) {
      await supabase.from("notifications").update({ payload: { ...(inserted.payload || {}), push_deferred: true } })
        .eq("id", inserted.id).eq("user_id", userId);
    }
    return { ...(inserted || {}), push_status: "IN_APP_ONLY", muted_by_pref: "quiet_hours" };
  }
  if (CAPPED_TYPES.includes(notif.type) && (await cappedPushesToday(supabase, userId)) >= DAILY_PUSH_CAP) {
    return { ...(inserted || {}), push_status: "IN_APP_ONLY", muted_by_pref: "daily_cap" };
  }

  const { data: tokens } = await supabase
    .from("user_push_tokens")
    .select("id, fcm_token, platform, private_preview")
    .eq("user_id", userId)
    .eq("enabled", true);

  const fcmSa = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (fcmSa && Array.isArray(tokens) && tokens.length > 0) {
    const auth = await getFcmAccessToken(fcmSa);
    if (auth) {
      let anySent = false;
      const summaryLabels: Record<string, string> = {
        MORNING_REPORT: "Sabah Hazırlık Raporu",
        WORKOUT_REPORT: "Antrenman Raporu",
        WEEKLY_CEO: "Haftalık Strateji Bülteni",
        MONTHLY_CEO: "Aylık CEO Raporu",
        HEALTH_ALERT: "Sağlık & Toparlanma Uyarısı",
        APP_UPDATE: "Uygulama Güncellemesi",
        ADMIN_ALERT: "Yönetim",
        BP_READING: "Tansiyon Ölçümü",
        CHALLENGE: "Mücadele",
      };
      // v370 — Telefona tam metin gitmez: başlık ≤40, kapalıda 1 satır, açılınca en çok 2 satır; ayrıntı uygulamada.
      const copy = describedCopy(pushCopy(String(notif.title || "VitalArc"), String(notif.body || ""), push), notif.type, inserted?.payload || notif.payload);
      // v382 — Kilit ekranı için türe göre değersiz açıklama (ad, ölçüm değeri yok).
      const privCopy = privatePushCopy(notif.type, inserted?.payload || notif.payload);
      const lockOk = tokens.some((tk: any) => tk.private_preview) ? await lockCopySupported(supabase, userId) : false;
      const flatData: Record<string, string> = {
        type: notif.type,
        channel: notif.channel || "workouts_reports",
        title: copy.title,
        short_body: copy.short,
        full_body: copy.full,
        color: notif.color || "#00E5FF",
        summary_text: summaryLabels[notif.type] || "VitalArc",
        notification_id: inserted?.id ? String(inserted.id) : "",
        notif_id: deterministicReportNotifId(`${notif.type}:${notif.activity_id ?? notif.report_date ?? notif.title}`),
        ...(notif.activity_id != null ? { activity_id: String(notif.activity_id) } : {}),
        ...(notif.report_date ? { report_date: String(notif.report_date) } : {}),
        ...(notif.payload?.tab ? { tab: String(notif.payload.tab) } : {}),
        ...(notif.payload?.mode ? { mode: String(notif.payload.mode) } : {}),
        ...(notif.payload?.rehyd_ml != null ? { rehyd_ml: String(notif.payload.rehyd_ml) } : {}),
        // v1.0.73 — Ses sınıfı: kriz tansiyonu ve kritik ikaz telefonda ayrı, belirgin sesli kanala gider (eski APK yok sayar).
        ...(notif.payload?.bp_crisis || notif.payload?.critical ? { sound_class: "critical" } : {}),
        ...(notif.type === "WORKOUT_REPORT"
          ? {
              action_type: "WORKOUT_REPORT_ACTIONS",
              actions_json: JSON.stringify([
                { id: "ADD_WATER_250", title: "+250 ml Su", amount_ml: 250 },
                { id: "ADD_WATER_500", title: "+500 ml Su", amount_ml: 500 },
                { id: "MARK_READ", title: "Okundu" },
              ]),
            }
          : {}),
        ...(notif.extra_data || {}),
      };
      const results = await Promise.allSettled(
        tokens.map(async (tk: any) => {
          const r = await fetch(`https://fcm.googleapis.com/v1/projects/${auth.projectId}/messages:send`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${auth.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              message: {
                token: tk.fcm_token,
                // v384 — Gizli önizleme: telefonda tam metin; kilit ekranı için değersiz public_* (APK v1.0.73+ kullanır).
                // v390 — Eski APK'da tümüyle değersiz metin (public_* okunmadığı için kilit ekranında değer görünmesin).
                data: tk.private_preview ? privateTokenData(flatData, privCopy, lockOk) : flatData,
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
            await supabase.from("user_push_tokens").update({ enabled: false }).eq("id", tk.id);
          }
          return false;
        })
      );
      anySent = results.some((res) => res.status === "fulfilled" && res.value === true);
      pushStatus = anySent ? "SENT" : "FAILED";
      if (anySent) pushSentAt = new Date().toISOString();
    } else {
      pushStatus = "FAILED";
    }
  }

  if (inserted?.id && pushStatus !== "IN_APP_ONLY") {
    const { data: updated } = await supabase
      .from("notifications")
      .update({
        push_status: pushStatus,
        push_sent_at: pushSentAt,
        ...(pushStatus === "SENT" ? { payload: { ...(inserted.payload || {}), push_count: (Number(inserted.payload?.push_count) || 0) + 1 } } : {}),
      })
      .eq("id", inserted.id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (updated) inserted = updated;
  }

  return inserted;
}

// --- Multi-Tenant Auth Helpers ---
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

function getAuthAnonClient() {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!anonKey) {
    throw new Error("SUPABASE_ANON_KEY tanımlı değil.");
  }
  return createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Kodsuz kayıt sınırı. Sayaç okunamazsa kayıt açılmaz. IP yalnız gizli değerle alınmış özet olarak tutulur.
async function signupAllowed(supabase: any, kind: string, value: string, limit: number, minutes: number) {
  const key = await sha256Hex(`pulvenia-signup:${kind}:${value}:${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`);
  const { data, error } = await supabase.rpc("signup_attempt", { p_key: key, p_limit: limit, p_minutes: minutes });
  if (error) throw new Error(`Kayıt sınırı okunamadı: ${error.message}`);
  return data === true;
}

// x-forwarded-for istemci tarafından doldurulabilir, bu başlığı Cloudflare yazar.
function signupIp(req: Request) {
  const ip = String(req.headers.get("cf-connecting-ip") || "").trim().toLowerCase();
  if (!ip.includes(":")) return ip;
  // IPv6'da bir ev ya da telefon /64 ağın tamamını kullanır.
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const full = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return full.slice(0, 4).join(":");
}

async function ensureUserSettingsAndIntegration(supabase: any, user: any) {
  const { data: settings } = await supabase
    .from("athlete_settings")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  // v106 — Profil yalnız davetle açılır (registerUser / completeOAuthSignup); profilsiz oturum (ör. davetsiz Google
  // girişi) burada profil kazanmaz, çağıran PROFILE_REQUIRED döner.
  const activeSettings = settings;
  if (!activeSettings) return { settings: null, integration: null };

  let integration = await getUserIntegrationSecrets(supabase, user.id);

  if (!integration) {
    const isOwner = String(user.email || "").toLowerCase() === OWNER_EMAIL;
    await supabase
      .from("user_integrations")
      .upsert(
        {
          user_id: user.id,
          use_owner_default: isOwner,
          garmin_api_base_url: DEFAULT_GARMIN_BASE,
          connection_status: isOwner && Deno.env.get("GARMIN_API_KEY") ? "CONNECTED" : "NOT_CONFIGURED",
        },
        { onConflict: "user_id" }
      );
    integration = await getUserIntegrationSecrets(supabase, user.id);
  }

  return { settings: activeSettings, integration };
}

// v105 — Kuvvet planı kullanıcıya özel veridir (athlete_settings.strength_plan); plan yoksa hareket adı/kilo
// içermeyen genel kas grubu blokları kullanılır. Kimsenin kişisel planı koda yazılmaz.
const STRENGTH_MUSCLES = ["Göğüs", "Ön Kol", "Omuz", "Sırt", "Core", "Bacak"];
const GENERIC_STRENGTH_BLOCKS = [
  { id: "chest_arms", title: "Göğüs & Kol", muscles: ["Göğüs", "Ön Kol"] },
  { id: "shoulders_back", title: "Omuz & Sırt", muscles: ["Omuz", "Sırt"] },
  { id: "core_legs", title: "Core & Bacak", muscles: ["Core", "Bacak"] },
];
function getStrengthPlan(settings: any): { id: string; title: string; muscles: string[] }[] {
  const raw = Array.isArray(settings?.strength_plan) ? settings.strength_plan : [];
  const plan = raw
    .map((r: any, i: number) => ({
      id: String(r?.id || `block_${i}`).slice(0, 40),
      title: String(r?.title || "").trim().slice(0, 80),
      muscles: (Array.isArray(r?.muscles) ? r.muscles : []).filter((m: any) => STRENGTH_MUSCLES.includes(m)),
    }))
    .filter((r: any) => r.title && r.muscles.length);
  return plan.length ? plan : GENERIC_STRENGTH_BLOCKS;
}

// Kas kuralı uygulamadakinin aynısı (fresh-sport.js: generic, worked, recovery); ikisi birlikte değişir,
// tests/measurement-engine.cjs karşılaştırır. Kas son kayıtlı çalışmasından 48 saat sonra hazır sayılır; bu bir tahmindir,
// ölçüm değildir. Yürüyüş bacağı yormuş sayılmaz.
const MUSCLE_REST_MS = 48 * 3600000;
// v152 ve öncesi, bölgesi bilinmeyen seansa hep bu genel haritayı yazdı. Eski kayıtlarda durur, bölge bilinmiyor demektir.
const isGenericHeatmap = (a: any) => a.muscle_heatmap?.["Göğüs"] === 85 && a.muscle_heatmap.Core === 70;
const workedMuscles = (a: any) => STRENGTH_MUSCLES.filter((m) => a.session_comparison?.plan_muscles?.includes(m) ||
  (a.activity_type === "strength_training"
    ? !isGenericHeatmap(a) && a.muscle_heatmap?.[m] >= 60
    : m === "Bacak" && a.activity_type !== "walking" && a.muscle_heatmap?.[m] >= 75));
function strengthRecovery(acts: any[], settings: any) {
  const now = Date.now();
  const at = (a: any) => Date.parse(a.start_time_local);
  const strength = acts.filter((a) => a.activity_type === "strength_training" && now - at(a) < 28 * 86400000);
  const known = strength.filter((a) => workedMuscles(a).length);
  if (!known.length) return null;
  const last: Record<string, number> = {};
  for (const a of acts) for (const m of workedMuscles(a)) last[m] = Math.max(last[m] || 0, at(a));
  // Son iki günde çalıştığı bölge bilinmeyen kuvvet seansı varsa öneri çıkmaz.
  const unclear = strength.some((a) => now - at(a) < MUSCLE_REST_MS && !workedMuscles(a).length);
  // 28 günde bölgesi belli en az 4 seans; hazır bölgelerden en uzun süredir çalışmayanı.
  const ready = unclear || known.length < 4 ? [] : getStrengthPlan(settings)
    .map((plan) => ({ plan, last: Math.max(...plan.muscles.map((m) => last[m] || 0)) }))
    .filter((r) => r.last && now - r.last >= MUSCLE_REST_MS)
    .sort((a, b) => a.last - b.last);
  return { last, unclear, bestRot: ready[0]?.plan || null };
}
// Kuralın baktığı seanslar, uygulamanın yüklediği kadar (son 200). Rapor ve sohbetin 12–15 seanslık listesi 28 güne yetmez.
// Elle kaydedilen seansın bölgesi yalnız session_comparison.plan_muscles içindedir.
const muscleActivities = (supabase: any, userId: string) => supabase.from("activities")
  .select("activity_type,start_time_local,muscle_heatmap,session_comparison")
  .eq("user_id", userId).order("start_time_local", { ascending: false }).limit(200);
// Sabah raporu ve koç sohbeti isteminin ortak kuralı.
const MUSCLE_PROMPT_RULE = `Kas kuralı: muscle_recovery_48h ölçüm değildir, kasın son kayıtlı çalışmasından bu yana geçen saattir. "bilinmiyor" yazan kas hakkında cümle kurma, sorulursa bilinmediğini söyle. Hiçbir alanda kas için "toparlandı" ya da "tam toparlandı" yazma. Kuvvet bölgesi olarak yalnız recommended_rotation önerilir, null ise bölge önerme.`;

function buildDeepAthleteContext(recentBios: any[], recentActs: any[], _settings?: any, muscleActs: any[] = recentActs) {
  const bios = Array.isArray(recentBios) ? recentBios : [];
  const acts = Array.isArray(recentActs) ? recentActs : [];
  const latest = bios[0] || {};

  const sleepDays = bios.slice(0, 7).filter((d: any) => Number(d.sleep_seconds || 0) > 0);
  const avgSleepH = sleepDays.length
    ? Number((sleepDays.reduce((s: number, d: any) => s + Number(d.sleep_seconds) / 3600, 0) / sleepDays.length).toFixed(2))
    : null;
  // Uygulamadaki getUserGoals().sleepH ile aynı kaynak ve varsayılan.
  const sleepGoalH = Number(_settings?.goals?.sleep_target_hours) || 7.5;
  const sleepDebtH = sleepDays.length
    ? Number(Math.max(0, sleepDays.reduce((s: number, d: any) => s + (sleepGoalH - Number(d.sleep_seconds) / 3600), 0)).toFixed(1))
    : 0;

  const strength = strengthRecovery(muscleActs, _settings);
  const muscleRecovery = Object.fromEntries(STRENGTH_MUSCLES.map((m) => {
    const restMs = strength?.last[m] ? Math.max(0, Date.now() - strength.last[m]) : null;
    // Bölgesi bilinmeyen yeni seans, 48 saati dolmuş görünen kası da çalıştırmış olabilir.
    if (restMs == null || (strength?.unclear && restMs >= MUSCLE_REST_MS)) return [m, "bilinmiyor"];
    return [m, { hours_ago: Math.floor(restMs / 3600000), rested_48h: restMs >= MUSCLE_REST_MS }];
  }));

  const prs: Record<string, { muscle: string; sets_x_reps: string; weight_kg: number; volume_kg: number }> = {};
  for (const a of acts) {
    const setsArr = Array.isArray(a.exercise_sets) ? a.exercise_sets : [];
    for (const s of setsArr) {
      const name = String(s.exercise || "").trim();
      if (!name || name.toUpperCase() === "CARDIO") continue;
      const sc = Math.max(1, Number(s.sets || 1));
      const rawR = Number(s.reps || 15);
      const perSet = sc > 1 && rawR >= sc * 4 ? Math.round(rawR / sc) : rawR;
      const wt = Number(s.weight_kg || 0);
      const vol = Number(s.volume_kg || 0);
      if (!prs[name] || vol > prs[name].volume_kg) {
        prs[name] = { muscle: s.muscle || "bilinmiyor", sets_x_reps: `${sc} set x ${perSet} tekrar`, weight_kg: wt, volume_kg: vol };
      }
    }
  }

  const topPrEntries = Object.entries(prs)
    .sort((a, b) => b[1].volume_kg - a[1].volume_kg)
    .slice(0, 6);
  const compactPrs: Record<string, { muscle: string; sets_x_reps: string; weight_kg: number; volume_kg: number }> = {};
  for (const [k, v] of topPrEntries) compactPrs[k] = v;

  const te = latest?.raw_payload?.telemetry_extra || {};
  return {
    sleep_7d_avg_h: avgSleepH,
    sleep_7d_debt_h: sleepDebtH,
    muscle_recovery_48h: muscleRecovery,
    recommended_rotation: strength?.bestRot || null,
    exercise_prs: compactPrs,
    intraday: {
      bb_current: te.bb_current ?? latest?.body_battery_min ?? null,
      hrv_5min_high: te.hrv_5min_high ?? null,
      stress_qualifier: te.stress_breakdown?.qualifier ?? null,
      max_stress: te.stress_breakdown?.max_stress ?? null,
      active_kcal: te.metabolism?.active_kcal ?? latest?.active_kilocalories ?? null,
      total_kcal: te.metabolism?.total_kcal ?? null,
    },
  };
}

// v388 — İkazlar ölçü değil sorun bazında (web `groupAlertItems` ile aynı gruplar): bildirim başlığı ve satırları için.
const ALERT_ISSUES: Record<string, [string, string]> = {
  RHR: ["rec", "Toparlanma eksik"], HRV: ["rec", "Toparlanma eksik"], RESP: ["rec", "Toparlanma eksik"],
  SLEEP_STRESS: ["rec", "Toparlanma eksik"], SKIN_TEMP: ["temp", "Vücut ısısı yüksek"], SPO2: ["spo2", "Gece oksijeni düşük"],
};
function alertIssueSummary(flags: any[]): string {
  const groups = new Map<string, { title: string; n: number }>();
  for (const f of flags) {
    const [key, title] = ALERT_ISSUES[String(f?.metric || "").toUpperCase()] ||
      [String(f?.metric), String(f?.message || "Sağlık uyarısı").split(/[.:(]/)[0].trim()];
    const g = groups.get(key) || { title, n: 0 };
    g.n++;
    groups.set(key, g);
  }
  const list = [...groups.values()];
  if (!list.length) return "";
  return `${list[0].title}${list[0].n > 1 ? ` (${list[0].n} ölçüm)` : ""}${list.length > 1 ? ` · +${list.length - 1} ikaz` : ""}`;
}

function yerelGunlukYorumOlustur(bio: any, weather: any, flags: any[], ist: IstanbulTime, settings: any) {
  const score = bio?.readiness_score ?? 75;
  // S1 (v89) — doğum yılı boş olabilir (kayıtta sorulmuyor); sahte yaş yazılmaz.
  const age = settings?.birth_year ? new Date().getUTCFullYear() - Number(settings.birth_year) : null;
  const hasAlert = flags.length > 0;

  let headline = `${ist.dayOfWeekTr} Hazırlık ${score}/100`;
  if (hasAlert) {
    headline = `${alertIssueSummary(flags)} — Toparlanma Öncelikli Gün`;
  } else if (score >= 80) {
    headline = `${ist.dayOfWeekTr} Optimum Hazırlık (${score}/100) — Güçlü Antrenmana Hazır`;
  }

  const baseRhr = settings?.base_rhr ?? 46;
  const baseHrvMin = settings?.base_hrv_min ?? 59;
  const baseHrvMax = settings?.base_hrv_max ?? 74;
  const morningNote = `${age != null ? `Yaş ${age} profiline göre` : "Kişisel ölçülerine göre"}: Gece HRV ${bio?.hrv_nightly_avg ?? "--"} ms (normal ${baseHrvMin}–${baseHrvMax}), Dinlenik Nabız ${bio?.rhr ?? "--"} atım/dk (normal ${baseRhr}), Uyku Puanı ${bio?.sleep_score ?? "--"}, En Yüksek Enerji ${bio?.body_battery_max ?? "--"}/100.`;

  let strengthRec = "Bugün aktif dinlenme / hafif esneme günü.";
  if (hasAlert || score < 55) {
    strengthRec = "Vücut uyarısı veya düşük enerji nedeniyle ağır setleri bugün ertele; 15 dk hafif esneme yeterli.";
  } else if (score >= 80) {
    // v388 — Sabit gün/dambıl programı kaldırıldı (tek bir kişinin rutiniydi); planlı antrenmana yön verir.
    strengthRec = "Hazırlığın yüksek; planladığın antrenmanı normal yoğunlukta yapabilirsin.";
  }

  const aqiNote = !weather
    ? "5–6 km tempolu yürüyüş uygun; çıkmadan önce havaya bak."
    : weather.dial_level === "KIRMIZI"
    ? "Akşam hava kalitesi düşük — açık hava yerine evde hafif yürüyüş veya esneme seç."
    : `${weather.city} 17:00–21:00 penceresi ${weather?.temp_c ?? 13}°C, hava kalitesi ${weather?.aqi_max ?? 25} (${weather?.dial_level ?? "YEŞİL"}). 5–6 km tempolu yürüyüş uygun.`;

  return {
    headline,
    morning_coach_note: morningNote,
    strength_prescription: strengthRec,
    evening_walk_plan: weather ? `${aqiNote} Öneri: ${weather.clothing_advice ?? "Hafif katmanlı giyim."}` : aqiNote,
    actions: [strengthRec.split(/(?<=[.;])\s+/)[0], weather?.dial_level === "KIRMIZI" ? "Akşam açık hava yerine evde hafif hareket seç."
      : hasAlert || score < 55 ? "Akşam kısa ve hafif bir yürüyüş yeterli." : "Akşam 30–40 dk tempolu yürüyüş yap."],
    source: "LOCAL_DETERMINISTIC",
  };
}

// web v533 — Sabah yorumundaki yapılandırılmış plan ("Bugünün hedefi"). Yalnız biçim burada denetlenir; süre ve tür sınırlarını
// uygulama kendi kurallarıyla uygular (today-steps.js). Geçersiz plan düşer, uygulama kurallı hedefi kullanır.
const DAY_PLAN_KINDS = ["rest", "easy", "walk", "run", "bike", "swim", "strength", "yoga", "row"];
function cleanDayPlan(raw: any): { kind: string; minutes: number; why: string } | null {
  const kind = String(raw?.kind || "").trim().toLowerCase();
  const why = typeof raw?.why === "string" ? raw.why.replace(/\s+/g, " ").trim() : "";
  const minutes = Number(raw?.minutes);
  if (!DAY_PLAN_KINDS.includes(kind) || !why || why.length > 140) return null;
  if (kind === "rest") return { kind, minutes: 0, why };
  if (!Number.isFinite(minutes) || minutes < 10) return null;
  return { kind, minutes: Math.min(60, Math.round(minutes / 5) * 5), why };
}

// Son antrenmanlar (gün önce, tür, dakika, ortalama nabız): süre kişinin gerçekte yaptığına göre seçilsin.
function recentWorkoutsForPlan(acts: any[], todayIso: string) {
  return (acts || []).filter((a: any) => a?.start_time_local && Number(a.duration_seconds) > 0).map((a: any) => ({
    days_ago: Math.round((Date.parse(todayIso) - Date.parse(new Date(Date.parse(a.start_time_local) + 3 * 3600000).toISOString().slice(0, 10))) / 86400000),
    type: a.activity_type,
    min: Math.round(Number(a.duration_seconds) / 60),
    avg_hr: a.avg_hr ?? null,
  }));
}

function yerelHaftalikProgramOlustur(forecast7d: any[], avgReadiness: number) {
  const days = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  return days.map((day, idx) => {
    const fc = forecast7d[idx] || {};
    const rainy = (fc.precip_prob ?? 0) >= 50;
    const isStrength = ["Pazartesi", "Salı", "Cuma"].includes(day);

    if (isStrength) {
      return {
        day,
        focus: rainy ? "Kuvvet + Ev İçi Esneme" : "Kuvvet + 5 km Yürüyüş",
        plan: `Dambıl Kuvvet 4x15${rainy ? " · Yağış nedeniyle açık hava yerine evde 15 dk karın/esneme" : " + 5 km rahat tempo açık hava yürüyüşü"}`,
        intensity: avgReadiness >= 75 ? "Orta-Yüksek" : "Orta",
      };
    }
    if (day === "Çarşamba") {
      return {
        day,
        focus: "Aktif Toparlanma",
        plan: rainy ? "Evde 25 dk omuz/sırt esneme" : "5 km düşük nabızlı toparlanma yürüyüşü",
        intensity: "Düşük",
      };
    }
    if (day === "Cumartesi") {
      return {
        day,
        focus: "Uzun Kardiyo",
        plan: rainy ? "Ev içi kardiyo / 30 dk hareket" : "6 km açık hava yürüyüş/hafif koşu",
        intensity: "Orta-Yüksek",
      };
    }
    return {
      day,
      focus: day === "Pazar" ? "Hafif Yürüyüş & Haftalık Değerlendirme" : "Aerobik Yürüyüş",
      plan: rainy ? "Ev içi hareketlilik + haftalık durum değerlendirmesi" : "5.5 km tempolu akşam yürüyüşü",
      intensity: "Orta",
    };
  });
}

// Garmin hareket sınıfının asıl çalıştırdığı bölge, Garmin'in kendi hareket listesindeki birincil kaslara göre. Tek bölgesi olmayan
// sınıflar (WARM_UP, CARDIO, TOTAL_BODY, OLYMPIC_LIFT, SUSPENSION …) ve UNKNOWN bilerek yoktur: bölgeleri bilinmez.
const GARMIN_MUSCLES: Record<string, string> = {
  BENCH_PRESS: "Göğüs", FLYE: "Göğüs", PUSH_UP: "Göğüs",
  SHOULDER_PRESS: "Omuz", LATERAL_RAISE: "Omuz", SHOULDER_STABILITY: "Omuz",
  ROW: "Sırt", PULL_UP: "Sırt", SHRUG: "Sırt", HYPEREXTENSION: "Sırt",
  CURL: "Ön Kol", TRICEPS_EXTENSION: "Ön Kol", CARRY: "Ön Kol",
  CORE: "Core", PLANK: "Core", CRUNCH: "Core", SIT_UP: "Core", CHOP: "Core",
  SQUAT: "Bacak", LUNGE: "Bacak", DEADLIFT: "Bacak", PLYO: "Bacak", LEG_CURL: "Bacak", LEG_RAISE: "Bacak",
  CALF_RAISE: "Bacak", HIP_RAISE: "Bacak", HIP_STABILITY: "Bacak", HIP_SWING: "Bacak",
};
// Sınıf bölge söylemiyorsa hareketin adına bakılır (ör. SUSPENSION / LUNGE).
function mapGarminMuscle(cat: string, sub: string): string | null {
  return GARMIN_MUSCLES[cat] || GARMIN_MUSCLES[sub] || null;
}

function buildMuscleHeatmapFromActivity(
  actName: string,
  actType: string,
  sets: any[] | null,
  distMeters = 0,
  elevGain = 0
) {
  if (actType !== "strength_training") {
    const km = Number(distMeters || 0) / 1000;
    const elev = Number(elevGain || 0);
    return {
      Bacak: Math.min(98, Math.round(68 + km * 3.2 + elev * 0.08)),
      Core: Math.min(86, Math.round(38 + km * 1.8 + elev * 0.12)),
      Sırt: Math.min(78, Math.round(28 + elev * 0.15)),
    };
  }
  const hm: Record<string, number> = {};
  if (Array.isArray(sets) && sets.length > 0) {
    for (const s of sets) {
      if (!STRENGTH_MUSCLES.includes(s.muscle)) continue;
      hm[s.muscle] = Math.min(98, (hm[s.muscle] || 74) + (Number(s.sets) || 1) * 5);
    }
  }
  const up = actName.toUpperCase();
  // KOL, CORE, KARIN ve AB ayrı sözcük olarak aranır: "Protokol", "Kolay" ya da "Sabah" bölge söylemez.
  if (!hm["Göğüs"] && up.includes("GÖĞÜS")) hm["Göğüs"] = 90;
  if (!hm["Ön Kol"] && /(?<!\p{L})(ÖN)?KOL(LAR\p{L}*)?(?!\p{L})/u.test(up)) hm["Ön Kol"] = 86;
  if (!hm["Omuz"] && up.includes("OMUZ")) hm["Omuz"] = 88;
  if (!hm["Sırt"] && up.includes("SIRT")) hm["Sırt"] = 88;
  if (!hm["Bacak"] && (up.includes("BACAK") || up.includes("SQUAT"))) hm["Bacak"] = 88;
  if (!hm["Core"] && /(?<!\p{L})(CORE|KARIN|ABS?|ABDOM\p{L}*)(?!\p{L})/u.test(up)) hm["Core"] = 86;
  // Bölgesi bilinmeyen seansa harita yazılmaz.
  return Object.keys(hm).length ? hm : null;
}

function resolveGarminCredentials(integration: any) {
  const customKey = (integration?.garmin_api_key || "").trim();
  const useOwnerDefault = Boolean(integration?.use_owner_default);
  const garminKey = customKey || (useOwnerDefault ? (Deno.env.get("GARMIN_API_KEY") || "") : "");
  const rawBase = ((integration?.garmin_api_base_url || "").trim() || (useOwnerDefault ? Deno.env.get("GARMIN_API_BASE_URL") : "") || DEFAULT_GARMIN_BASE).replace(/\/$/, "");
  const base = normalizeGarminBaseUrl(rawBase) || DEFAULT_GARMIN_BASE;
  const aiConfig = resolveUserAiConfig(integration);
  const geminiKey = aiConfig.provider === "gemini" ? aiConfig.apiKey : ((integration?.gemini_api_key || "").trim() || null);
  const allowSystemGemini = aiConfig.allowSystemGemini;
  const provider = String(integration?.provider || "garmin");
  return { garminKey, base, geminiKey, allowSystemGemini, aiConfig, provider };
}

const garminBearerCache = new Map<string, { token: string; exp: number }>();

function setGarminBearerCacheEntry(cacheKey: string, token: string, exp: number) {
  const now = Date.now();
  for (const [k, v] of garminBearerCache.entries()) {
    if (v.exp <= now) garminBearerCache.delete(k);
  }
  if (garminBearerCache.size >= 200 && !garminBearerCache.has(cacheKey)) {
    const oldestKey = garminBearerCache.keys().next().value;
    if (oldestKey) garminBearerCache.delete(oldestKey);
  }
  garminBearerCache.set(cacheKey, { token, exp });
}

function parseJwtExpMs(token: string): number | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload?.exp === "number" && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

async function exchangeGarminBearerToken(
  base: string,
  garminKey: string,
  opts?: { supabase?: any; userId?: string; integration?: any; forceRefresh?: boolean }
) {
  if (!garminKey.startsWith("GCDC_")) return garminKey;

  const cacheKey = `${base}::${garminKey}`;
  if (!opts?.forceRefresh) {
    const cached = garminBearerCache.get(cacheKey);
    if (cached && Date.now() < cached.exp) {
      return cached.token;
    }
    const dbToken = String(opts?.integration?.garmin_bearer_token || "").trim();
    const dbExpMs = opts?.integration?.garmin_bearer_expires_at
      ? Date.parse(opts.integration.garmin_bearer_expires_at)
      : NaN;
    if (dbToken && Number.isFinite(dbExpMs) && dbExpMs > Date.now() + 2 * 60 * 1000) {
      garminBearerCache.set(cacheKey, { token: dbToken, exp: dbExpMs });
      return dbToken;
    }
  }

  const delays = [0, 600, 1400, 2600];
  let lastError: Error | null = null;

  for (let i = 0; i < delays.length; i++) {
    if (delays[i] > 0) {
      await new Promise((resolve) => setTimeout(resolve, delays[i]));
    }
    let tokenRes: Response;
    try {
      tokenRes = await fetch(`${base}/personalapitoken-service/personal-api/personal-api-key/token`, {
        method: "POST",
        headers: {
          Authorization: `ApiKey ${garminKey}`,
          Accept: "text/plain",
          "Content-Length": "0",
        },
        signal: AbortSignal.timeout(10000),
      });
    } catch (fetchErr) {
      lastError = fetchErr instanceof Error ? fetchErr : new Error(String(fetchErr));
      if (i === delays.length - 1) throw lastError;
      continue;
    }

    if (tokenRes.ok) {
      const bearerToken = (await tokenRes.text()).trim();
      if (!bearerToken) {
        throw new Error("Garmin token yanıtı boş döndü.");
      }
      const jwtExpMs = parseJwtExpMs(bearerToken);
      const safeExpMs = Math.max(
        Date.now() + 30 * 60 * 1000,
        Math.min((jwtExpMs ?? Date.now() + 20 * 60 * 60 * 1000) - 10 * 60 * 1000, Date.now() + 22 * 60 * 60 * 1000)
      );
      const expIso = new Date(safeExpMs).toISOString();
      setGarminBearerCacheEntry(cacheKey, bearerToken, safeExpMs);
      if (opts?.integration) {
        opts.integration.garmin_bearer_token = bearerToken;
        opts.integration.garmin_bearer_expires_at = expIso;
      }
      if (opts?.supabase && opts?.userId) {
        try {
          await opts.supabase
            .from("user_integrations")
            .update({ garmin_bearer_token: bearerToken, garmin_bearer_expires_at: expIso })
            .eq("user_id", opts.userId);
        } catch {
          // Best-effort DB token cache write
        }
      }
      return bearerToken;
    }

    const errTxt = (await tokenRes.text()).trim();
    const diag =
      errTxt ||
      `ct=${tokenRes.headers.get("content-type") || "-"}, ray=${tokenRes.headers.get("cf-ray") || "-"}`;
    const err = new Error(`Garmin Token HTTP ${tokenRes.status} (${i + 1}/${delays.length}): ${diag.slice(0, 180)}`);
    lastError = err;
    if (!(tokenRes.status >= 500 || tokenRes.status === 429) || i === delays.length - 1) {
      throw err;
    }
  }

  throw lastError || new Error("Garmin Token exchange failed");
}

// Garmin "2026-12-07T14:40:12.974" (GMT, bölgesiz) veya epoch ms → ISO; geçersizse null
function parseGarminGmtIso(raw: any): string | null {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return new Date(raw).toISOString();
  const s = String(raw).trim();
  const withZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(s) ? s : `${s}Z`;
  const ms = Date.parse(withZone);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

// garmin-coach-engine v112 — Son 36 saatte bildirimi gitmiş ama analizi YZ geçici hatasıyla yerel metinde kalmış
// antrenmanlarda YZ'yi yeniden dener (ai_retry_at geldiyse, en çok 3 kez). Bildirim tekrar gönderilmez; yalnız
// ai_post_workout_analysis güncellenir. ai_retry_at koşullu güncellemeyle talep edilir: eşzamanlı iki çağrı aynı
// antrenmanı iki kez denemez.
async function retryWorkoutAiForUser(
  supabase: any,
  uid: string,
  s: any,
  userGeminiKey: any,
  userAllowSys: any,
  integ: any,
  cutoffIso: string
): Promise<void> {
  const { data: rows } = await supabase
    .from("activities")
    .select("activity_id,activity_name,activity_type,start_time_local,duration_seconds,distance_meters,calories,avg_hr,max_hr,aerobic_te,anaerobic_te,training_load,hr_zones,session_comparison,ai_post_workout_analysis")
    .eq("user_id", uid)
    .not("post_workout_notified_at", "is", null)
    .not("ai_post_workout_analysis->>ai_retry_at", "is", null)
    .gte("start_time_local", cutoffIso)
    .order("start_time_local", { ascending: false })
    .limit(3);
  const due = (rows || []).filter((a: any) => {
    const ai = a.ai_post_workout_analysis;
    return (
      ai?.source === "LOCAL_DETERMINISTIC" &&
      Date.parse(ai.ai_retry_at) <= Date.now() &&
      Number(ai.ai_retry_count || 0) < 3
    );
  });
  if (!due.length || !hasPlanTier(resolveEffectiveTier(s, uid), "pro")) return;

  const { data: prevActs } = await supabase
    .from("activities")
    .select("activity_id,activity_name,activity_type,avg_hr,start_time_local")
    .eq("user_id", uid)
    .order("start_time_local", { ascending: false })
    .limit(10);
  const actCtx = buildAthletePromptContext(s, undefined, "workout");
  for (const act of due) {
    const ai = act.ai_post_workout_analysis;
    const { data: claimed } = await supabase
      .from("activities")
      .update({ ai_post_workout_analysis: { ...ai, ai_retry_at: new Date(Date.now() + 20 * 60 * 1000).toISOString() } })
      .eq("user_id", uid)
      .eq("activity_id", act.activity_id)
      .eq("ai_post_workout_analysis->>ai_retry_at", ai.ai_retry_at)
      .select("activity_id");
    if (!claimed || claimed.length === 0) continue;
    await analyzeAndNotifyWorkout(
      supabase,
      uid,
      act,
      prevActs || [],
      userGeminiKey,
      false,
      s?.display_name,
      userAllowSys,
      actCtx,
      true,
      integ,
      false,
      Number(ai.ai_retry_count || 0) + 1
    );
  }
}

// Son 36 saatte bildirilmemiş antrenmanları bulur ve antrenman sonrası bildirimini gönderir (yalnızca DB + AI)
async function notifyNewWorkoutsForUser(
  supabase: any,
  uid: string,
  s: any,
  userGeminiKey: any,
  userAllowSys: any,
  integ: any = null
): Promise<number> {
  const cutoff36h = new Date(Date.now() - 36 * 3600 * 1000).toISOString();
  try {
    await retryWorkoutAiForUser(supabase, uid, s, userGeminiKey, userAllowSys, integ, cutoff36h);
  } catch (rErr) {
    console.warn("workout ai retry err:", String(rErr).slice(0, 160));
  }
  const { data: unnotified } = await supabase
    .from("activities")
    .select("activity_id,activity_name,activity_type,start_time_local,duration_seconds,distance_meters,calories,avg_hr,max_hr,aerobic_te,anaerobic_te,training_load,hr_zones,session_comparison")
    .eq("user_id", uid)
    .is("post_workout_notified_at", null)
    .eq("auto_detected", false) // v90 — otomatik algılanan hareket antrenman raporu almaz
    .gte("start_time_local", cutoff36h)
    .order("start_time_local", { ascending: false })
    .limit(3);

  if (!unnotified || unnotified.length === 0) return 0;

  const { data: prevActs } = await supabase
    .from("activities")
    .select("activity_id,activity_name,activity_type,avg_hr,start_time_local")
    .eq("user_id", uid)
    .order("start_time_local", { ascending: false })
    .limit(10);

  const actCtx = buildAthletePromptContext(s, undefined, "workout");
  let notified = 0;
  for (const act of unnotified) {
    const claimIso = new Date().toISOString();
    const { data: claimed } = await supabase
      .from("activities")
      .update({ post_workout_notified_at: claimIso })
      .eq("user_id", uid)
      .eq("activity_id", act.activity_id)
      .is("post_workout_notified_at", null)
      .select("activity_id");
    if (!claimed || claimed.length === 0) continue;
    try {
      const userCanWorkoutAi = hasPlanTier(resolveEffectiveTier(s, uid), "pro");
      await analyzeAndNotifyWorkout(supabase, uid, act, prevActs || [], userGeminiKey, true, s?.display_name, userAllowSys, actCtx, userCanWorkoutAi, integ, false);
      notified++;
    } catch (wErr) {
      await supabase
        .from("activities")
        .update({ post_workout_notified_at: null })
        .eq("user_id", uid)
        .eq("activity_id", act.activity_id);
      throw wErr;
    }
  }
  return notified;
}

// v147+: Km bölümleri — yüksek çözünürlüklü aktivite detayından 1 km'lik dilimler
function computeKmSplitsFromDetails(detailsApi: any): any[] {
  const metrics = detailsApi?.activityDetailMetrics;
  const descriptors = Array.isArray(detailsApi?.metricDescriptors) ? detailsApi.metricDescriptors : [];
  if (!Array.isArray(metrics) || metrics.length < 4) return [];
  const idx = (...keys: string[]) => {
    for (const k of keys) {
      const d = descriptors.find((x: any) => x?.key === k);
      if (d && Number.isFinite(Number(d.metricsIndex))) return Number(d.metricsIndex);
    }
    return null;
  };
  const distI = idx("sumDistance");
  const durI = idx("sumDuration", "sumElapsedDuration");
  const tsI = idx("directTimestamp");
  const movI = idx("sumMovingDuration");
  const hrI = idx("directHeartRate");
  const elI = idx("directElevation");
  const cadI = idx("directDoubleCadence", "directRunCadence", "directFractionalCadence");
  if (distI == null || (durI == null && tsI == null)) return [];

  const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  let t0: number | null = null;
  const pts: { d: number; t: number; mv: number | null; hr: number | null; el: number | null; cad: number | null }[] = [];
  for (const m of metrics) {
    const row = m?.metrics;
    if (!Array.isArray(row)) continue;
    const d = num(row[distI]);
    let t: number | null = durI != null ? num(row[durI]) : null;
    if (t == null && tsI != null) {
      const ts = num(row[tsI]);
      if (ts != null) {
        if (t0 == null) t0 = ts;
        t = (ts - t0) / 1000;
      }
    }
    if (d == null || t == null) continue;
    if (pts.length && d < pts[pts.length - 1].d) continue;
    pts.push({
      d,
      t,
      mv: movI != null ? num(row[movI]) : null,
      hr: hrI != null ? num(row[hrI]) : null,
      el: elI != null ? num(row[elI]) : null,
      cad: cadI != null ? num(row[cadI]) : null,
    });
  }
  if (pts.length < 4) return [];
  const totalD = pts[pts.length - 1].d;
  if (totalD < 500) return [];

  const interp = (target: number, key: "t" | "mv") => {
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].d >= target) {
        const a = pts[i - 1];
        const b = pts[i];
        const av = a[key];
        const bv = b[key];
        if (av == null || bv == null) return bv ?? av;
        const span = b.d - a.d;
        return span > 0 ? av + ((target - a.d) / span) * (bv - av) : bv;
      }
    }
    return pts[pts.length - 1][key];
  };

  const out: any[] = [];
  const kmCount = Math.ceil(totalD / 1000);
  for (let k = 0; k < kmCount; k++) {
    const startD = k * 1000;
    const endD = Math.min(totalD, (k + 1) * 1000);
    const distM = endD - startD;
    if (distM < 50) break;
    const tStart = interp(startD, "t");
    const tEnd = interp(endD, "t");
    if (tStart == null || tEnd == null || tEnd <= tStart) continue;
    const mvStart = movI != null ? interp(startD, "mv") : null;
    const mvEnd = movI != null ? interp(endD, "mv") : null;
    const seg = pts.filter((p) => p.d >= startD && p.d <= endD);
    const hrs = seg.map((p) => p.hr).filter((v): v is number => v != null && v > 30);
    const cads = seg.map((p) => p.cad).filter((v): v is number => v != null && v > 0);
    // Gürültüye karşı 1 m eşikli tırmanış / iniş birikimi
    let gain = 0;
    let loss = 0;
    let ref: number | null = null;
    for (const p of seg) {
      if (p.el == null) continue;
      if (ref == null) { ref = p.el; continue; }
      const diff = p.el - ref;
      if (diff >= 1) { gain += diff; ref = p.el; }
      else if (diff <= -1) { loss -= diff; ref = p.el; }
    }
    const durS = tEnd - tStart;
    const movingS = mvStart != null && mvEnd != null && mvEnd > mvStart ? mvEnd - mvStart : null;
    out.push({
      idx: k + 1,
      dist_m: Math.round(distM),
      dur_s: Math.round(durS),
      moving_s: movingS != null ? Math.round(movingS) : null,
      pace_s_km: Math.round(((movingS && movingS > durS * 0.5 ? movingS : durS) / distM) * 1000),
      avg_hr: hrs.length ? Math.round(hrs.reduce((s, v) => s + v, 0) / hrs.length) : null,
      max_hr: hrs.length ? Math.round(Math.max(...hrs)) : null,
      elev_gain: Math.round(gain),
      elev_loss: Math.round(loss),
      cadence: cads.length ? Math.round(cads.reduce((s, v) => s + v, 0) / cads.length) : null,
    });
  }
  return out;
}

function lapsToSplits(splitsApi: any): any[] {
  const laps = Array.isArray(splitsApi?.lapDTOs) ? splitsApi.lapDTOs : [];
  return laps
    .filter((l: any) => Number(l?.distance) >= 50 && Number(l?.duration) > 0)
    .map((l: any, i: number) => {
      const distM = Number(l.distance);
      const durS = Number(l.duration);
      const mv = Number(l.movingDuration);
      const movingS = Number.isFinite(mv) && mv > 0 ? mv : null;
      const cad = Number(l.averageRunCadence ?? l.averageBikeCadence);
      return {
        idx: i + 1,
        dist_m: Math.round(distM),
        dur_s: Math.round(durS),
        moving_s: movingS != null ? Math.round(movingS) : null,
        pace_s_km: Math.round(((movingS && movingS > durS * 0.5 ? movingS : durS) / distM) * 1000),
        avg_hr: Number(l.averageHR) > 0 ? Math.round(Number(l.averageHR)) : null,
        max_hr: Number(l.maxHR) > 0 ? Math.round(Number(l.maxHR)) : null,
        elev_gain: Number.isFinite(Number(l.elevationGain)) ? Math.round(Number(l.elevationGain)) : null,
        elev_loss: Number.isFinite(Number(l.elevationLoss)) ? Math.round(Number(l.elevationLoss)) : null,
        cadence: Number.isFinite(cad) && cad > 0 ? Math.round(cad) : null,
      };
    });
}

async function fetchActivitySplitsFromGarmin(supabase: any, userId: string, integration: any, activityId: number) {
  const { garminKey, base } = resolveGarminCredentials(integration);
  if (!garminKey) return { ok: false, reason: "no_garmin" as const };
  let bearer = "";
  try {
    bearer = await exchangeGarminBearerToken(base, garminKey, { supabase, userId, integration });
  } catch (_) {
    return { ok: false, reason: "auth" as const };
  }
  const get = async (path: string) => {
    try {
      const r = await fetch(`${base}${path}`, {
        headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      return { status: r.status, data: r.ok ? await r.json() : null };
    } catch (_) {
      return { status: 0, data: null };
    }
  };
  const det = await get(`/activity-service/activity/${activityId}/details?maxChartSize=3000&maxPolylineSize=0`);
  if (det.status === 404) return { ok: true, splits: { source: "none", items: [] } };
  let items = det.data ? computeKmSplitsFromDetails(det.data) : [];
  let source = "details";
  if (!items.length) {
    const laps = await get(`/activity-service/activity/${activityId}/splits`);
    items = laps.data ? lapsToSplits(laps.data) : [];
    source = "laps";
    if (!det.data && !laps.data) return { ok: false, reason: "garmin" as const };
  }
  return { ok: true, splits: { source: items.length ? source : "none", items } };
}

async function syncFromGarminForUser(
  supabase: any,
  userId: string,
  todayStr: string,
  settings: any,
  integration: any,
  opts?: { onlyActivities?: boolean; probeOnly?: boolean; stepsCatchUpDays?: string[] }
) {
  const { garminKey, base } = resolveGarminCredentials(integration);
  if (!garminKey) {
    return {
      synced: false,
      base_url: base,
      reason: "Kişisel Garmin API anahtarı henüz tanımlanmadı. Ayarlar → Garmin API Bağlantım bölümünden bağlayabilirsiniz.",
    };
  }

  const hasValidDbBearer =
    Boolean(String(integration?.garmin_bearer_token || "").trim()) &&
    Number.isFinite(Date.parse(integration?.garmin_bearer_expires_at || "")) &&
    Date.parse(integration.garmin_bearer_expires_at) > Date.now() + 2 * 60 * 1000;
  const lastUpdatedMs = integration?.updated_at ? Date.parse(integration.updated_at) : NaN;
  const inToken500Cooldown =
    Boolean(opts?.onlyActivities || opts?.probeOnly) &&
    !hasValidDbBearer &&
    String(integration?.last_error || "").includes("Garmin Token HTTP 500") &&
    Number.isFinite(lastUpdatedMs) &&
    Date.now() - lastUpdatedMs < 15 * 60 * 1000;
  if (inToken500Cooldown) {
    return { synced: false, base_url: base, reason: "Garmin token 500 soğuma penceresi (15 dk)" };
  }

  let bearerToken = "";
  try {
    bearerToken = await exchangeGarminBearerToken(base, garminKey, { supabase, userId, integration });
  } catch (e) {
    await supabase
      .from("user_integrations")
      .update({ connection_status: "ERROR", last_error: String(e), updated_at: new Date().toISOString() })
      .eq("user_id", userId);
    return { synced: false, base_url: base, reason: String(e) };
  }

  let refreshInFlight: Promise<string> | null = null;
  const fetchWithRetry = async (path: string, accept = "application/json") => {
    let r = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${bearerToken}`, Accept: accept },
      signal: AbortSignal.timeout(10000),
    });
    if (r.status === 401 && garminKey.startsWith("GCDC_")) {
      if (!refreshInFlight) {
        garminBearerCache.delete(`${base}::${garminKey}`);
        refreshInFlight = exchangeGarminBearerToken(base, garminKey, {
          supabase,
          userId,
          integration,
          forceRefresh: true,
        })
          .catch(async (refreshErr) => {
            if (integration) {
              integration.garmin_bearer_token = null;
              integration.garmin_bearer_expires_at = null;
            }
            try {
              await supabase
                .from("user_integrations")
                .update({
                  garmin_bearer_token: null,
                  garmin_bearer_expires_at: null,
                  updated_at: new Date().toISOString(),
                })
                .eq("user_id", userId);
            } catch (_) {}
            throw refreshErr;
          })
          .finally(() => {
            refreshInFlight = null;
          });
      }
      bearerToken = await refreshInFlight;
      r = await fetch(`${base}${path}`, {
        headers: { Authorization: `Bearer ${bearerToken}`, Accept: accept },
        signal: AbortSignal.timeout(10000),
      });
    }
    return r;
  };
  const safeGet = async (path: string) => {
    try {
      const r = await fetchWithRetry(path);
      return r.ok ? await r.json() : null;
    } catch (_) {
      return null;
    }
  };
  const safeGetSt = async (path: string, accept = "application/json") => {
    try {
      const r = await fetchWithRetry(path, accept);
      if (!r.ok) return { status: r.status, data: null, text: "" };
      if (accept === FIT_ACCEPT) return { status: r.status, data: await readGarminFit(r), text: "" };
      if (accept.includes("xml")) {
        return { status: r.status, data: null, text: await r.text() };
      }
      return { status: r.status, data: await r.json(), text: "" };
    } catch (_) {
      return { status: 0, data: null, text: "" };
    }
  };

  // Hafif yoklama: yalnızca günlük özetten saatin Garmin'e son yükleme zamanını okur (tek istek)
  if (opts?.probeOnly) {
    const st = await safeGetSt(`/usersummary-service/usersummary/daily?calendarDate=${todayStr}`);
    return {
      synced: false,
      probe: true,
      base_url: base,
      probe_status: st.status,
      last_device_sync_at: parseGarminGmtIso(st.data?.lastSyncTimestampGMT),
    };
  }

  // Kapanmış günlerin adımı ve nabız eğrisi: saat gün bittikten sonra yükleme yaptıysa o günün toplamı yalnız artırılır,
  // eğrisi yalnız uzatılır. Yalnız var olan satır yazılır; elle girilmiş adıma dokunulmaz.
  if (opts?.stepsCatchUpDays) {
    let updated = 0;
    for (const day of opts.stepsCatchUpDays) {
      const dailyHr = await safeGet(`/wellness-service/wellness/dailyHeartRate?date=${day}`);
      const series = heartRateSeries(dailyHr, day);
      const { data: row } = await supabase
        .from("daily_biometrics")
        .select("raw_payload,updated_at")
        .eq("user_id", userId)
        .eq("log_date", day)
        .maybeSingle();
      const extra = row?.raw_payload?.telemetry_extra;
      if (row && series.hr_2min.length > (extra?.hr_2min?.length || 0)) {
        await supabase
          .from("daily_biometrics")
          .update({
            raw_payload: { ...row.raw_payload, telemetry_extra: { ...extra, ...series } },
            ...(dailyHr.minHeartRate != null ? { min_hr: dailyHr.minHeartRate } : {}),
            ...(dailyHr.maxHeartRate != null ? { max_hr: dailyHr.maxHeartRate } : {}),
          })
          .eq("user_id", userId)
          .eq("log_date", day)
          .eq("updated_at", row.updated_at);
      }
      const total = Number((await safeGet(`/usersummary-service/usersummary/daily?calendarDate=${day}`))?.totalSteps);
      if (!Number.isInteger(total) || total <= 0 || total > 200000) continue;
      const { data } = await supabase
        .from("daily_biometrics")
        .update({ steps: total, steps_manual: false })
        .eq("user_id", userId)
        .eq("log_date", day)
        .or(`steps.is.null,steps.lt.${total}`)
        .not("steps_manual", "is", true)
        .select("log_date");
      updated += data?.length || 0;
    }
    return { synced: false, steps_catch_up: updated };
  }

  try {
    const onlyActs = Boolean(opts?.onlyActivities);
    let sleepArr: any = null,
      hrv: any = null,
      summary: any = null,
      acts: any = null,
      vo2: any = null,
      vo2Latest: any = null,
      vo2Range: any = null,
      enduranceRes: any = null,
      fitnessAge: any = null,
      dailyHr: any = null,
      bbReport: any = null,
      dailyStress: any = null,
      trainingStatusRes: any = null;
    let trainingReadinessSt: { status: number; data: any } = { status: 0, data: null };
    let devicesRes: { status: number; data: any } = { status: 0, data: null };
    let lastUsedRes: { status: number; data: any } = { status: 0, data: null };
    let deviceInfoRes: { status: number; data: any } = { status: 0, data: null };
    let sensorsRes: { status: number; data: any } = { status: 0, data: null };

    if (onlyActs) {
      acts = await safeGet(`/activitylist-service/activities/search/activities?limit=6`);
    } else {
      const vo2RangeBase = new Date(`${todayStr}T00:00:00Z`);
      vo2RangeBase.setUTCDate(vo2RangeBase.getUTCDate() - 30);
      const vo2StartStr = vo2RangeBase.toISOString().slice(0, 10);

      [sleepArr, hrv, summary, acts, vo2, vo2Latest, vo2Range, enduranceRes, fitnessAge, dailyHr, bbReport, dailyStress, trainingReadinessSt, trainingStatusRes, devicesRes, lastUsedRes, deviceInfoRes, sensorsRes] = await Promise.all([
        safeGet(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${todayStr}&endDate=${todayStr}`),
        safeGet(`/hrv-service/hrv/${todayStr}`),
        safeGet(`/usersummary-service/usersummary/daily?calendarDate=${todayStr}`),
        safeGet(`/activitylist-service/activities/search/activities?limit=6`),
        safeGet(`/metrics-service/metrics/maxmet/daily/${todayStr}/${todayStr}`),
        safeGet(`/metrics-service/metrics/maxmet/latest/${todayStr}`),
        safeGet(`/metrics-service/metrics/maxmet/daily/${vo2StartStr}/${todayStr}`),
        safeGet(`/metrics-service/metrics/endurancescore?calendarDate=${todayStr}`),
        safeGet(`/fitnessage-service/fitnessage/v2/${todayStr}`),
        safeGet(`/wellness-service/wellness/dailyHeartRate?date=${todayStr}`),
        safeGet(`/wellness-service/wellness/bodyBattery/reports/daily?startDate=${todayStr}&endDate=${todayStr}`),
        safeGet(`/wellness-service/wellness/dailyStress/${todayStr}`),
        safeGetSt(`/metrics-service/metrics/trainingreadiness/${todayStr}`),
        safeGet(`/metrics-service/metrics/trainingstatus/aggregated/${todayStr}`),
        safeGetSt(`/device-service/deviceregistration/devices`),
        safeGetSt(`/device-service/deviceservice/last-used`),
        safeGetSt(`/device-service/deviceservice/device-info/all`),
        safeGetSt(`/device-service/sensors`),
      ]);
      if (!dailyStress || !Array.isArray(dailyStress.stressValuesArray) || dailyStress.stressValuesArray.length === 0) {
        const stressFallback = await safeGet(`/wellness-service/wellness/dailyStress?date=${todayStr}`);
        if (stressFallback) dailyStress = stressFallback;
      }
    }
    const trainingReadinessRes = trainingReadinessSt.data;
    const devices = devicesRes.data;
    const lastUsed = lastUsedRes.data;
    const deviceInfoAll = deviceInfoRes.data;
    const sensors = sensorsRes.data;

    const formatDeviceName = (raw: string) => {
      const clean = raw.trim();
      if (!clean) return "";
      return /^garmin\b/i.test(clean) ? clean : `Garmin ${clean}`;
    };
    const parseBatteryFields = (obj: any) => {
      if (!obj || typeof obj !== "object") return { level: null as number | null, status: null as string | null };
      const rawLvl = obj.batteryLevel ?? obj.batteryPercentage ?? obj.battery_level ?? obj.currentBatteryLevel ?? null;
      const lvlNum = rawLvl != null && Number.isFinite(Number(rawLvl)) ? Math.min(100, Math.max(0, Math.round(Number(rawLvl)))) : null;
      const rawSt = obj.batteryStatus ?? obj.battery_status ?? null;
      const stStr = rawSt != null && String(rawSt).trim() ? String(rawSt).trim().toUpperCase() : null;
      return { level: lvlNum, status: stStr };
    };

    const devPool: any[] = [
      ...(Array.isArray(devices) ? devices : []),
      ...(Array.isArray(deviceInfoAll) ? deviceInfoAll : []),
      ...(lastUsed && typeof lastUsed === "object" && !Array.isArray(lastUsed) ? [lastUsed] : []),
    ];
    const getDevRawName = (d: any) =>
      String(d?.productDisplayName || d?.deviceTypeName || d?.displayName || d?.lastUsedDeviceName || d?.deviceName || "").trim();

    let detectedDevice: Record<string, any> | null = null;
    if (devPool.length > 0) {
      const watchCandidate =
        devPool.find((d: any) => d?.primary && getDevRawName(d)) ||
        devPool.find((d: any) =>
          /watch|forerunner|fenix|fēnix|epix|venu|instinct|vivo|tactix|marq|enduro|descent|swim|approach/i.test(
            getDevRawName(d)
          )
        ) ||
        devPool.find((d: any) => Boolean(getDevRawName(d))) ||
        devPool[0];

      const rawName = getDevRawName(watchCandidate);
      const bat = parseBatteryFields(watchCandidate);
      if (rawName || bat.level != null || bat.status) {
        detectedDevice = {
          ...(rawName ? { name: formatDeviceName(rawName) } : {}),
          device_id: watchCandidate?.deviceId ?? watchCandidate?.unitId ?? null,
          software_version: watchCandidate?.softwareVersion ?? null,
          part_number: watchCandidate?.partNumber ?? null,
          ...(bat.level != null ? { battery_level: bat.level } : {}),
          ...(bat.status ? { battery_status: bat.status } : {}),
          source: Array.isArray(devices) && devices.length ? "garmin_device_api" : lastUsed ? "garmin_last_used_api" : "garmin_device_info_api",
          detected_at: new Date().toISOString(),
        };
      }
    }

    if (detectedDevice && (detectedDevice.battery_level == null || !detectedDevice.battery_status)) {
      const targetId = detectedDevice.device_id != null ? String(detectedDevice.device_id) : null;
      const extraSources = [...devPool, ...(Array.isArray(sensors) ? sensors : [])];
      for (const item of extraSources) {
        const b = parseBatteryFields(item);
        if (b.level == null && !b.status) continue;
        const itemId = item?.deviceId ?? item?.unitId ?? item?.parentDeviceId;
        const matchesWatch =
          (targetId && itemId != null && String(itemId) === targetId) ||
          Boolean(item?.primary) ||
          /watch|forerunner|fenix|fēnix|epix|venu|instinct|vivo|tactix|marq|enduro|descent|swim|approach/i.test(
            getDevRawName(item) || String(item?.sensorType || "")
          );
        if (matchesWatch) {
          if (detectedDevice.battery_level == null && b.level != null) detectedDevice.battery_level = b.level;
          if (!detectedDevice.battery_status && b.status) detectedDevice.battery_status = b.status;
        }
      }
    }

    if ((!detectedDevice || !detectedDevice.name) && Array.isArray(acts) && acts[0]?.deviceName) {
      const rawActDev = String(acts[0].deviceName).trim();
      if (rawActDev) {
        detectedDevice = {
          ...(detectedDevice || {}),
          name: formatDeviceName(rawActDev),
          source: detectedDevice?.source || "garmin_activity_meta",
          detected_at: new Date().toISOString(),
        };
      }
    }

    const deviceDebug: Record<string, any> = {
      statuses: {
        devices: devicesRes.status,
        last_used: lastUsedRes.status,
        device_info_all: deviceInfoRes.status,
        sensors: sensorsRes.status,
      },
      has_devices_arr: Array.isArray(devices),
      devices_count: Array.isArray(devices) ? devices.length : 0,
      has_last_used: Boolean(lastUsed && typeof lastUsed === "object"),
      last_used_keys: lastUsed && typeof lastUsed === "object" ? Object.keys(lastUsed).slice(0, 12) : [],
      has_device_info_all: Array.isArray(deviceInfoAll),
      device_info_count: Array.isArray(deviceInfoAll) ? deviceInfoAll.length : 0,
      has_sensors: Array.isArray(sensors),
      sensors_count: Array.isArray(sensors) ? sensors.length : 0,
      first_act_device_keys: Array.isArray(acts) && acts[0]
        ? Object.keys(acts[0]).filter((k) => /dev|watch|unit|meta|bat/i.test(k))
        : [],
      summary_device_keys: summary && typeof summary === "object"
        ? Object.keys(summary).filter((k) => /dev|watch|unit|bat|source/i.test(k))
        : [],
      training_readiness_status: trainingReadinessSt.status,
      has_training_readiness: Boolean(trainingReadinessRes),
      has_training_status: Boolean(trainingStatusRes),
      training_status_keys: trainingStatusRes && typeof trainingStatusRes === "object" ? Object.keys(trainingStatusRes).slice(0, 12) : [],
      act_meta_checked: false,
      act_meta_keys: [] as string[],
      act_top_keys: [] as string[],
    };

    const sleepDto = Array.isArray(sleepArr) ? sleepArr[0] : sleepArr?.dailySleepDTO || sleepArr;
    const bbEvents = (summary?.bodyBatteryActivityEventList || []).map((e: any) => {
      const rawStart = String(e.eventStartTimeGmt || "").trim();
      const isoStart = rawStart
        ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(rawStart) ? rawStart.replace(" ", "T") : `${rawStart.replace(" ", "T")}Z`)
        : null;
      const parsedDt = isoStart ? new Date(isoStart) : null;
      const validDt = parsedDt && !Number.isNaN(parsedDt.getTime()) ? parsedDt : null;
      const startTr = validDt
        ? new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(validDt)
        : "--:--";
      return {
        type: e.eventType,
        impact: e.bodyBatteryImpact,
        start_tr: startTr,
        duration_min: Math.round((e.durationInMilliseconds || 0) / 60000),
        label: e.activityName || e.shortFeedback || e.eventType,
      };
    });

    const hrvReadings = (hrv?.hrvReadings || []).map((r: any) => {
      let timeStr = "";
      if (r.readingTimeLocal) {
        timeStr = String(r.readingTimeLocal).slice(11, 16);
      } else if (r.readingTimeGMT) {
        const rawGmt = String(r.readingTimeGMT).trim();
        const isoGmt = /[zZ]|[+-]\d{2}:\d{2}$/.test(rawGmt) ? rawGmt.replace(" ", "T") : `${rawGmt.replace(" ", "T")}Z`;
        const dt = new Date(isoGmt);
        if (!Number.isNaN(dt.getTime())) {
          timeStr = new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" }).format(dt);
        }
      }
      return { time: timeStr, val: r.hrvValue };
    });

    const bbSeriesRaw = bbReport?.[0]?.bodyBatteryValuesArray || [];
    let bbSeries = downsamplePairs(bbSeriesRaw, 36, "bb");
    if (bbSeries.length < 10 && Array.isArray(dailyStress?.bodyBatteryValuesArray)) {
      const bbFromStress = dailyStress.bodyBatteryValuesArray
        .map((p: any) => (Array.isArray(p) ? [p[0], typeof p[2] === "number" ? p[2] : p[1]] : null))
        .filter((p: any) => p && p[0] != null && p[1] != null && Number(p[1]) >= 0 && Number(p[1]) <= 100);
      if (bbFromStress.length > bbSeries.length) {
        bbSeries = downsamplePairs(bbFromStress, 36, "bb");
      }
    }
    const stressRaw = (dailyStress?.stressValuesArray || []).filter(
      (p: any) => Array.isArray(p) && p[0] != null && p[1] != null && Number(p[1]) >= 0 && Number(p[1]) <= 100
    );
    const stressSeries = downsamplePairs(stressRaw, 48, "stress");

    const endRaw = Array.isArray(enduranceRes) ? [...enduranceRes].reverse().find(Boolean) : enduranceRes;
    const endObj = endRaw?.enduranceScoreDTO || endRaw || null;
    const endContribsRaw = Array.isArray(endObj?.contributors) ? endObj.contributors : [];
    const enduranceDetail = endObj
      ? {
          classification: endObj.classification ?? null,
          feedback_phrase: endObj.feedbackPhrase ?? null,
          limits: {
            intermediate: endObj.classificationLowerLimitIntermediate ?? null,
            trained: endObj.classificationLowerLimitTrained ?? null,
            well_trained: endObj.classificationLowerLimitWellTrained ?? null,
            expert: endObj.classificationLowerLimitExpert ?? null,
            superior: endObj.classificationLowerLimitSuperior ?? null,
            elite: endObj.classificationLowerLimitElite ?? null,
          },
          contributors: endContribsRaw
            .map((c: any) => {
              const rawPct = c?.contribution ?? c?.percentage ?? c?.pct ?? c?.value ?? null;
              const numPct = rawPct != null && Number.isFinite(Number(rawPct)) ? Number(rawPct) : 0;
              return {
                activity_type_id: c?.activityTypeId ?? null,
                group: c?.group ?? null,
                label: resolveEnduranceContributorLabel(c),
                pct: Number(numPct.toFixed(1)),
              };
            })
            .filter((c: any) => c.pct > 0)
            .sort((a: any, b: any) => b.pct - a.pct),
        }
      : null;

    const faCompsRaw = fitnessAge?.components || {};
    const faComponents: Record<string, any> = {};
    for (const [k, v] of Object.entries(faCompsRaw)) {
      if (v && typeof v === "object") {
        const comp = v as any;
        faComponents[k] = {
          value: comp.value ?? null,
          target: comp.targetValue ?? null,
          potential_age: comp.potentialAge ?? null,
          stale: Boolean(comp.stale),
        };
      }
    }

    const trList = Array.isArray(trainingReadinessRes)
      ? [...trainingReadinessRes].filter((x: any) => x && typeof x === "object")
      : trainingReadinessRes && typeof trainingReadinessRes === "object"
        ? [trainingReadinessRes]
        : [];
    trList.sort((a: any, b: any) => {
      const ta = new Date(a.timestamp || a.timestampLocal || 0).getTime();
      const tb = new Date(b.timestamp || b.timestampLocal || 0).getTime();
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
    const trLatest = trList[0] || null;
    const rawTrTs = trLatest?.timestamp
      ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(String(trLatest.timestamp)) ? String(trLatest.timestamp) : `${String(trLatest.timestamp).replace(" ", "T")}Z`)
      : trLatest?.timestampLocal
        ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(String(trLatest.timestampLocal)) ? String(trLatest.timestampLocal) : `${String(trLatest.timestampLocal).replace(" ", "T")}+03:00`)
        : null;
    const trRecMin = trLatest?.recoveryTime != null && Number.isFinite(Number(trLatest.recoveryTime))
      ? Math.max(0, Math.round(Number(trLatest.recoveryTime)))
      : null;
    const tsLatestStatus = trainingStatusRes?.mostRecentTrainingStatus?.latestTrainingStatusData
      ? Object.values(trainingStatusRes.mostRecentTrainingStatus.latestTrainingStatusData)[0] as any
      : null;
    const trainingReadinessDetail = trLatest
      ? {
          score: trLatest.score != null && Number.isFinite(Number(trLatest.score)) ? Math.round(Number(trLatest.score)) : null,
          level: trLatest.level ?? null,
          recovery_time_min: trRecMin,
          recovery_time_hours: trRecMin != null ? Number((trRecMin / 60).toFixed(1)) : null,
          feedback: trLatest.feedbackShort ?? null,
          acwr_pct: trLatest.acwrFactorPercent ?? null,
          acute_load: trLatest.acuteLoad ?? null,
          timestamp: rawTrTs,
        }
      : tsLatestStatus && (tsLatestStatus.recoveryTime != null || tsLatestStatus.acuteTrainingLoadDTO)
        ? {
            score: null,
            level: tsLatestStatus.trainingStatusFeedbackPhrase ?? null,
            recovery_time_min: tsLatestStatus.recoveryTime != null ? Math.max(0, Math.round(Number(tsLatestStatus.recoveryTime))) : null,
            recovery_time_hours: tsLatestStatus.recoveryTime != null ? Number((Number(tsLatestStatus.recoveryTime) / 60).toFixed(1)) : null,
            feedback: tsLatestStatus.trainingStatusFeedbackPhrase ?? null,
            acwr_pct: tsLatestStatus.acuteTrainingLoadDTO?.dailyAcuteChronicWorkloadRatio ?? null,
            acute_load: tsLatestStatus.acuteTrainingLoadDTO?.dailyTrainingLoadAcute ?? null,
            timestamp: tsLatestStatus.calendarDate ? `${tsLatestStatus.calendarDate}T08:00:00+03:00` : null,
          }
        : null;

    const telemetryExtra = {
      source_app: "Garmin",
      bb_current: summary?.bodyBatteryMostRecentValue ?? (bbSeries.length ? bbSeries[bbSeries.length - 1].bb : null),
      bb_during_sleep: summary?.bodyBatteryDuringSleep ?? null,
      bb_at_wake: summary?.bodyBatteryAtWakeTime ?? null,
      bb_feedback: summary?.bodyBatteryDynamicFeedbackEvent?.feedbackShortType ?? bbReport?.[0]?.bodyBatteryDynamicFeedbackEvent?.feedbackShortType ?? null,
      bb_events: bbEvents,
      bb_series: bbSeries,
      stress_series: stressSeries,
      hrv_5min_high: hrv?.hrvSummary?.lastNight5MinHigh ?? null,
      hrv_baseline: hrv?.hrvSummary?.baseline ?? null,
      hrv_readings: hrvReadings,
      stress_breakdown: {
        max_stress: summary?.maxStressLevel ?? dailyStress?.maxStressLevel ?? null,
        rest_pct: summary?.restStressPercentage ?? null,
        low_pct: summary?.lowStressPercentage ?? null,
        med_pct: summary?.mediumStressPercentage ?? null,
        high_pct: summary?.highStressPercentage ?? null,
        activity_pct: summary?.activityStressPercentage ?? null,
        qualifier: summary?.stressQualifier ?? null,
      },
      rhr_7d_avg: summary?.lastSevenDaysAvgRestingHeartRate ?? dailyHr?.lastSevenDaysAvgRestingHeartRate ?? null,
      ...heartRateSeries(dailyHr, todayStr),
      floors: {
        ascended: Number.isFinite(Number(summary?.floorsAscended)) ? Number(Number(summary.floorsAscended).toFixed(1)) : null,
        descended: Number.isFinite(Number(summary?.floorsDescended)) ? Number(Number(summary.floorsDescended).toFixed(1)) : null,
        goal: summary?.userFloorsAscendedGoal ?? 10,
        meters_up: Number.isFinite(Number(summary?.floorsAscendedInMeters)) ? Number(Number(summary.floorsAscendedInMeters).toFixed(1)) : null,
        altitude_m: summary?.averageMonitoringEnvironmentAltitude ?? null,
      },
      endurance_detail: enduranceDetail,
      fitness_age_detail: {
        chronological_age: fitnessAge?.chronologicalAge ?? null,
        current_age: Number.isFinite(Number(fitnessAge?.fitnessAge)) ? Number(Number(fitnessAge.fitnessAge).toFixed(1)) : null,
        achievable_age: Number.isFinite(Number(fitnessAge?.achievableFitnessAge)) ? Number(Number(fitnessAge.achievableFitnessAge).toFixed(1)) : null,
        vigorous_days: fitnessAge?.components?.vigorousDaysAvg?.value ?? null,
        vigorous_target: fitnessAge?.components?.vigorousDaysAvg?.targetValue ?? 3,
        vigorous_minutes: fitnessAge?.components?.vigorousMinutesAvg?.value ?? null,
        vigorous_minutes_target: fitnessAge?.components?.vigorousMinutesAvg?.targetValue ?? 75,
        rhr_value: fitnessAge?.components?.rhr?.value ?? null,
        rhr_target: fitnessAge?.components?.rhr?.targetValue ?? null,
        bmi_value: fitnessAge?.components?.bmi?.value ?? null,
        bmi_target: fitnessAge?.components?.bmi?.targetValue ?? null,
        body_fat_value: fitnessAge?.components?.bodyFat?.value ?? null,
        body_fat_target: fitnessAge?.components?.bodyFat?.targetValue ?? null,
        components: faComponents,
      },
      metabolism: {
        total_kcal: summary?.totalKilocalories != null ? Math.round(summary.totalKilocalories) : null,
        bmr_kcal: summary?.bmrKilocalories != null ? Math.round(summary.bmrKilocalories) : null,
        active_kcal: summary?.activeKilocalories != null ? Math.round(summary.activeKilocalories) : null,
        highly_active_min: Math.round((summary?.highlyActiveSeconds || 0) / 60),
        active_min: Math.round((summary?.activeSeconds || 0) / 60),
        sedentary_min: Math.round((summary?.sedentarySeconds || 0) / 60),
      },
      sleep_insights: {
        feedback: sleepDto?.sleepScoreFeedback ?? null,
        insight: sleepDto?.sleepScoreInsight ?? null,
        confirmation_type: sleepDto?.sleepWindowConfirmationType ?? null,
        sleep_end_gmt: sleepDto?.sleepEndTimestampGMT ?? null,
        sleep_end_local: sleepDto?.sleepEndTimestampLocal ?? null,
        sleep_start_gmt: sleepDto?.sleepStartTimestampGMT ?? null,
      },
      waking_respiration: {
        avg: summary?.avgWakingRespirationValue ?? null,
        max: summary?.highestRespirationValue ?? null,
        min: summary?.lowestRespirationValue ?? null,
        latest: summary?.latestRespirationValue ?? null,
      },
      training_readiness: trainingReadinessDetail,
    };

    const patch: Record<string, any> = {
      user_id: userId,
      log_date: todayStr,
      raw_payload: { telemetry_extra: telemetryExtra },
    };

    if (summary) {
      if (summary.bodyBatteryHighestValue != null) patch.body_battery_max = summary.bodyBatteryHighestValue;
      if (summary.bodyBatteryLowestValue != null) patch.body_battery_min = summary.bodyBatteryLowestValue;
      if (summary.bodyBatteryChargedValue != null) patch.body_battery_charged = summary.bodyBatteryChargedValue;
      if (summary.bodyBatteryDrainedValue != null) patch.body_battery_drained = summary.bodyBatteryDrainedValue;
      if (summary.restingHeartRate != null) patch.rhr = summary.restingHeartRate;
      if (summary.minHeartRate != null) patch.min_hr = summary.minHeartRate;
      if (summary.maxHeartRate != null) patch.max_hr = summary.maxHeartRate;
      if (summary.totalSteps != null) {
        patch.steps = summary.totalSteps;
        patch.steps_manual = false; // v101 — saatten gelen adım Mücadele yarışına sayılır
      }
      if (summary.activeKilocalories != null) patch.active_kilocalories = Math.round(summary.activeKilocalories);
      if (summary.averageStressLevel != null) patch.stress_avg = summary.averageStressLevel;
      if (summary.moderateIntensityMinutes != null) patch.moderate_intensity_minutes = summary.moderateIntensityMinutes;
      if (summary.vigorousIntensityMinutes != null) patch.vigorous_intensity_minutes = summary.vigorousIntensityMinutes;
      if (summary.averageSpo2 != null) patch.spo2_avg = summary.averageSpo2;
      if (summary.lowestSpo2 != null) patch.spo2_min = summary.lowestSpo2;
    }

    if (sleepDto) {
      if (sleepDto.sleepScores?.overall?.value != null) patch.sleep_score = sleepDto.sleepScores.overall.value;
      if (sleepDto.sleepTimeSeconds != null) patch.sleep_seconds = sleepDto.sleepTimeSeconds;
      if (sleepDto.deepSleepSeconds != null) patch.deep_sleep_seconds = sleepDto.deepSleepSeconds;
      if (sleepDto.lightSleepSeconds != null) patch.light_sleep_seconds = sleepDto.lightSleepSeconds;
      if (sleepDto.remSleepSeconds != null) patch.rem_sleep_seconds = sleepDto.remSleepSeconds;
      if (sleepDto.awakeSleepSeconds != null) patch.awake_seconds = sleepDto.awakeSleepSeconds;
      if (sleepDto.averageRespirationValue != null) patch.sleep_respiration_avg = sleepDto.averageRespirationValue;
      if (sleepDto.avgSleepStress != null) patch.sleep_stress_avg = sleepDto.avgSleepStress;
      if (sleepDto.averageSpO2Value != null && patch.spo2_avg == null) patch.spo2_avg = sleepDto.averageSpO2Value;
      if (sleepDto.lowestSpO2Value != null && patch.spo2_min == null) patch.spo2_min = sleepDto.lowestSpO2Value;
      if (sleepDto.avgSkinTempDeviationC != null) patch.skin_temp_deviation = sleepDto.avgSkinTempDeviationC;
    }

    if (hrv?.hrvSummary) {
      if (hrv.hrvSummary.lastNightAvg != null) patch.hrv_nightly_avg = hrv.hrvSummary.lastNightAvg;
      if (hrv.hrvSummary.weeklyAvg != null) patch.hrv_weekly_avg = hrv.hrvSummary.weeklyAvg;
      if (hrv.hrvSummary.status != null) patch.hrv_status = hrv.hrvSummary.status;
    }
    const pickVo2FromEntry = (entry: any) =>
      entry?.generic?.vo2MaxPreciseValue ??
      entry?.generic?.vo2MaxValue ??
      entry?.cycling?.vo2MaxPreciseValue ??
      entry?.cycling?.vo2MaxValue ??
      null;
    const latestFromRange = Array.isArray(vo2Range)
      ? [...vo2Range].reverse().map(pickVo2FromEntry).find((v) => v != null) ?? null
      : null;
    const latestFromEndpoint = Array.isArray(vo2Latest)
      ? [...vo2Latest].reverse().map(pickVo2FromEntry).find((v) => v != null) ?? null
      : pickVo2FromEntry(vo2Latest);
    const vo2TodayVal = Array.isArray(vo2)
      ? pickVo2FromEntry(vo2[0])
      : pickVo2FromEntry(vo2);
    const resolvedVo2 = vo2TodayVal ?? latestFromEndpoint ?? latestFromRange;
    if (resolvedVo2 != null && Number.isFinite(Number(resolvedVo2)) && Number(resolvedVo2) > 0) {
      patch.vo2_max = Number(resolvedVo2);
    }

    const resolvedEndurance =
      enduranceRes?.overallScore ??
      enduranceRes?.enduranceScore ??
      enduranceRes?.value ??
      enduranceRes?.enduranceScoreDTO?.overallScore ??
      (Array.isArray(enduranceRes)
        ? [...enduranceRes]
            .reverse()
            .map((e: any) => e?.overallScore ?? e?.enduranceScore ?? e?.value ?? e?.enduranceScoreDTO?.overallScore ?? null)
            .find((v) => v != null) ?? null
        : null);
    if (resolvedEndurance != null && Number.isFinite(Number(resolvedEndurance)) && Number(resolvedEndurance) > 0) {
      patch.endurance_score = Math.round(Number(resolvedEndurance));
    }
    if (fitnessAge?.fitnessAge != null) patch.fitness_age = Math.round(fitnessAge.fitnessAge);

    if (Array.isArray(acts) && acts.length > 0) {
      const actIds = acts.slice(0, 6).map((a: any) => a.activityId).filter(Boolean);
      const { data: existingActs } = actIds.length
        ? await supabase
            .from("activities")
            .select("activity_id, post_workout_notified_at, ai_post_workout_analysis, session_comparison, time_series, splits, duration_seconds, avg_cadence, elevation_gain, route_preview, start_lat, start_lon, distance_meters, activity_type, source_app")
            .eq("user_id", userId)
            .in("activity_id", actIds)
        : { data: [] };
      const existingMap = new Map<number, any>();
      for (const ea of existingActs || []) existingMap.set(Number(ea.activity_id), ea);

      for (const a of acts.slice(0, 6)) {
        const actId = a.activityId;
        if (!actId) continue;
        const prevRow = existingMap.get(Number(actId));
        const actType = a.activityType?.typeKey || "other";
        const actName = a.activityName || "Garmin Aktivite";
        const prevHasPreview = Boolean(downsampleRoutePreview(prevRow?.route_preview));
        const prevTsRoute = normalizeRouteCoords(prevRow?.time_series?.route, 5);
        const wantsGpsRoute = isOutdoorGpsRouteCandidateRow({
          source_app: prevRow?.source_app || "garmin",
          activity_type: actType,
          start_lat: a.startLatitude ?? prevRow?.start_lat,
          start_lon: a.startLongitude ?? prevRow?.start_lon,
          distance_meters: a.distance ?? prevRow?.distance_meters,
        });
        if (prevRow && !prevHasPreview && prevTsRoute) {
          const previewFromTs = downsampleRoutePreview(prevTsRoute);
          if (previewFromTs) {
            await supabase
              .from("activities")
              .update({ route_preview: previewFromTs })
              .eq("user_id", userId)
              .eq("activity_id", actId);
            prevRow.route_preview = previewFromTs;
          }
        }
        const prevReadyPreview = prevHasPreview || Boolean(downsampleRoutePreview(prevRow?.route_preview));
        if (prevRow && (onlyActs || detectedDevice?.name)) {
          const missingRoute = wantsGpsRoute && !prevReadyPreview;
          if ((missingRoute || needsGarminSeries(prevRow)) && (!prevRow.source_app || prevRow.source_app === "garmin")) {
            const { patch } = await recoverGarminActivity(safeGetSt, prevRow, null, missingRoute);
            if (patch.time_series.fit_checked || (missingRoute && patch.route_preview)) {
              await supabase.from("activities").update(patch).eq("user_id", userId).eq("activity_id", actId);
            }
          }
          continue;
        }

        const [actSummaryApi, firstDetailsRes] = await Promise.all([
          safeGet(`/activity-service/activity/${actId}`),
          safeGetSt(`/activity-service/activity/${actId}/details?maxChartSize=36&maxPolylineSize=4000`),
        ]);
        const { patch: activityData, diag } = await recoverGarminActivity(safeGetSt, {
          ...prevRow, activity_id: actId, activity_type: actType, duration_seconds: a.duration || 0,
          distance_meters: a.distance, avg_cadence: a.averageRunningCadenceInStepsPerMinute, elevation_gain: a.elevationGain,
        }, firstDetailsRes, wantsGpsRoute);
        if (wantsGpsRoute && !activityData.route_preview) console.log("garmin_route_miss", JSON.stringify(diag));

        if (!deviceDebug.act_meta_checked && actSummaryApi) {
          deviceDebug.act_meta_checked = true;
          const dm = actSummaryApi?.metadataDTO?.deviceMetaDataDTO;
          const actSensors = Array.isArray(actSummaryApi?.metadataDTO?.sensors) ? actSummaryApi.metadataDTO.sensors : [];
          deviceDebug.act_meta_keys = dm && typeof dm === "object" ? Object.keys(dm) : [];
          deviceDebug.act_top_keys = Object.keys(actSummaryApi?.metadataDTO || {}).filter((k) => /dev|sen|bat|unit/i.test(k));
          const actMetaDevName = String(
            dm?.deviceName || dm?.deviceTypeName || dm?.productDisplayName || actSummaryApi?.deviceName || ""
          ).trim();
          const actBat = parseBatteryFields(dm || actSummaryApi);
          const sensorBat = actSensors.map((s: any) => parseBatteryFields(s)).find((b: any) => b.level != null || b.status) || { level: null, status: null };
          const bestLevel = actBat.level ?? sensorBat.level;
          const bestStatus = actBat.status ?? sensorBat.status;
          if ((!detectedDevice || !detectedDevice.name || detectedDevice.battery_level == null) && (actMetaDevName || bestLevel != null || bestStatus)) {
            detectedDevice = {
              ...(detectedDevice || {}),
              ...(actMetaDevName && !detectedDevice?.name ? { name: formatDeviceName(actMetaDevName) } : {}),
              ...(dm?.deviceId && !detectedDevice?.device_id ? { device_id: dm.deviceId } : {}),
              ...(bestLevel != null && detectedDevice?.battery_level == null ? { battery_level: bestLevel } : {}),
              ...(bestStatus && !detectedDevice?.battery_status ? { battery_status: bestStatus } : {}),
              source: detectedDevice?.source || "garmin_activity_detail_meta",
              detected_at: new Date().toISOString(),
            };
          }
        }

        const zVals = [
          Number(a.hrTimeInZone_1 || 0),
          Number(a.hrTimeInZone_2 || 0),
          Number(a.hrTimeInZone_3 || 0),
          Number(a.hrTimeInZone_4 || 0),
          Number(a.hrTimeInZone_5 || 0),
        ];
        const zSum = zVals.reduce((x, y) => x + y, 0);
        const hrZones = zSum > 0
          ? zVals.map((sec, i) => ({
              zone: `Z${i + 1}`,
              label: ["Toparlanma", "Aerobik Baz", "Tempo", "Eşik", "VO2Max"][i],
              seconds: Math.round(sec),
              pct: Math.round((sec / zSum) * 100),
            }))
          : null;

        const rawSets = a.summarizedExerciseSets || null;
        const filteredSets = Array.isArray(rawSets)
          ? rawSets.filter((s: any) => rawSets.length <= 1 || !((s.category === "CARDIO" || s.subCategory === "CARDIO") && !s.maxWeight))
          : null;
        const parsedSets = Array.isArray(filteredSets) && filteredSets.length > 0
          ? filteredSets.map((s: any) => {
              const setsCount = Math.max(1, Number(s.sets || 1));
              const rawReps = Number(s.reps || 15);
              const repsPerSet = setsCount > 1 && rawReps >= setsCount * 4 ? Math.round(rawReps / setsCount) : rawReps;
              const weightKg = s.maxWeight ? Number((s.maxWeight / 1000).toFixed(1)) : 0;
              const volKg = s.volume ? Math.round(s.volume / 1000) : Math.round(setsCount * repsPerSet * weightKg);
              return {
                exercise: (s.subCategory || s.category || actName).replace(/_/g, " "),
                muscle: mapGarminMuscle(s.category || "", s.subCategory || ""),
                sets: setsCount,
                reps: repsPerSet,
                total_reps: rawReps,
                weight_kg: weightKg,
                volume_kg: volKg,
              };
            })
          : null;

        const muscleHeatmap = buildMuscleHeatmapFromActivity(actName, actType, parsedSets, a.distance || 0, a.elevationGain || 0);
        const sDto = actSummaryApi?.summaryDTO || {};
        const rawWater = sDto.waterEstimated ?? a.waterEstimated;
        const durSec = Math.round(a.duration || 0);
        const calVal = Math.round(a.calories || 0);
        const waterMl = rawWater ? Math.round(rawWater) : Math.max(120, Math.round((durSec / 60) * 6.5 + calVal * 0.45));
        const rehydMl = Math.max(200, Math.round((waterMl * 1.5) / 50) * 50);
        const cups = Math.max(1, Math.round((rehydMl / 250) * 2) / 2);
        const rawGmt = a.startTimeGMT ? String(a.startTimeGMT).trim() : "";
        const rawLocal = a.startTimeLocal ? String(a.startTimeLocal).trim() : "";
        const startTimeIso = rawGmt
          ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(rawGmt) ? rawGmt.replace(" ", "T") : `${rawGmt.replace(" ", "T")}Z`)
          : rawLocal
            ? (/[zZ]|[+-]\d{2}:\d{2}$/.test(rawLocal) ? rawLocal.replace(" ", "T") : `${rawLocal.replace(" ", "T")}+03:00`)
            : new Date().toISOString();
        const bbImpact = sDto.differenceBodyBattery ?? a.differenceBodyBattery ?? null;

        const safeFixed = (v: any, dec: number): number | null => {
          const n = Number(v);
          return Number.isFinite(n) ? Number(n.toFixed(dec)) : null;
        };
        const distNum = Number(a.distance);
        const elevNum = Number(a.elevationGain);
        const avgSpeedNum = Number(a.averageSpeed);
        const avgCadNum = Number(a.averageRunningCadenceInStepsPerMinute);
        const aeTe = safeFixed(a.aerobicTrainingEffect, 1);
        const anTe = safeFixed(a.anaerobicTrainingEffect, 1);
        const trLoad = safeFixed(a.activityTrainingLoad, 1);

        const { error: actUpsertErr } = await supabase.from("activities").upsert(
          {
            user_id: userId,
            activity_id: actId,
            activity_name: actName,
            activity_type: actType,
            start_time_local: startTimeIso,
            duration_seconds: durSec,
            distance_meters: Number.isFinite(distNum) ? Number(distNum.toFixed(2)) : 0,
            calories: calVal,
            avg_hr: Number.isFinite(Number(a.averageHR)) && Number(a.averageHR) > 0 ? Math.round(Number(a.averageHR)) : null,
            max_hr: Number.isFinite(Number(a.maxHR)) && Number(a.maxHR) > 0 ? Math.round(Number(a.maxHR)) : null,
            avg_speed: Number.isFinite(avgSpeedNum) && avgSpeedNum > 0 ? Number(avgSpeedNum.toFixed(3)) : 0,
            avg_cadence: Number.isFinite(avgCadNum) && avgCadNum > 0 ? Math.round(avgCadNum) : 0,
            elevation_gain: Number.isFinite(elevNum) ? Number(elevNum.toFixed(2)) : 0,
            aerobic_te: aeTe && aeTe > 0 ? aeTe : null,
            anaerobic_te: anTe && anTe > 0 ? anTe : null,
            training_load: trLoad && trLoad > 0 ? trLoad : null,
            start_lat: a.startLatitude ?? null,
            start_lon: a.startLongitude ?? null,
            location_name: a.startLatitude != null ? knownCity(settings) : null,
            hr_zones: hrZones,
            exercise_sets: parsedSets,
            muscle_heatmap: muscleHeatmap,
            ...activityData,
            source_app: "garmin", // v223 — antrenman cihaz rozeti
            session_comparison: prevRow?.session_comparison || {
              water_ml: waterMl,
              rehyd_ml: rehydMl,
              cups,
              water_estimated_by_garmin: Boolean(rawWater),
              bb_impact: bbImpact,
              verdict: `${actName} · Tahmini ter kaybı ${waterMl} ml (Telafi hedefi: ${rehydMl} ml)${bbImpact != null ? ` · Enerji Etkisi ${bbImpact}` : ""}`,
            },
            ai_post_workout_analysis: prevRow?.ai_post_workout_analysis || {
              summary: `${actName} (${Math.round(durSec / 60)} dk, ort. ${Number.isFinite(Number(a.averageHR)) ? Math.round(Number(a.averageHR)) : "--"} atım/dk).`,
              highlight: `Dayanıklılık etkisi ${aeTe ?? "-"} · Güç etkisi ${anTe ?? "-"} · Yük ${trLoad ?? "-"}.`,
              next_step: `Ter kaybı (${waterMl} ml) için %150 telafi hedefi: ${rehydMl} ml su iç.`,
            },
          },
          { onConflict: "user_id,activity_id" }
        );
        if (actUpsertErr) console.error("activities upsert err:", userId, actId, actUpsertErr);
      }
    }

    if (!onlyActs && settings?.gender === "female") {
      try {
        const mcStart = shiftDateStr(todayStr, -90);
        const mensData = await safeGet(`/menshealth-service/menshealth/calendar/${mcStart}/${todayStr}`);
        const cycleList = Array.isArray(mensData?.cycleDaySummaries)
          ? mensData.cycleDaySummaries
          : Array.isArray(mensData?.cycles)
          ? mensData.cycles
          : Array.isArray(mensData)
          ? mensData
          : [];
        const starts = cycleList
          .filter((item: any) => item?.periodStart === true || item?.cycleStart === true || (item?.startDate && !item?.cycleDay))
          .map((item: any) => String(item.calendarDate || item.startDate || "").slice(0, 10))
          .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d));
        for (const sd of [...new Set(starts)].slice(0, 4)) {
          await supabase
            .from("menstrual_cycles")
            .upsert(
              { user_id: userId, start_date: sd, source: "garmin", updated_at: new Date().toISOString() },
              { onConflict: "user_id,start_date", ignoreDuplicates: true }
            );
        }
      } catch (_) {
        // Best-effort Garmin Women's Health sync
      }
    }

    if (!onlyActs && detectedDevice) {
      const { data: latestSet } = await supabase
        .from("athlete_settings")
        .select("weather_cache")
        .eq("user_id", userId)
        .maybeSingle();
      const existingCache = latestSet?.weather_cache || settings?.weather_cache || {};
      const existingDev = existingCache?.garmin_device || {};
      const mergedDevice =
        !detectedDevice.name && existingDev?.source === "user_settings" && existingDev?.name
          ? { ...detectedDevice, name: existingDev.name, source: existingDev.source }
          : { ...existingDev, ...detectedDevice };
      const mergedCache = {
        ...existingCache,
        garmin_device: mergedDevice,
      };
      if (settings && typeof settings === "object") settings.weather_cache = mergedCache;
      await supabase
        .from("athlete_settings")
        .update({ weather_cache: mergedCache, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
    }

    const hasAnyCoreData = onlyActs
      ? acts !== null
      : Boolean(
          sleepArr ||
            hrv ||
            summary ||
            dailyHr ||
            (Array.isArray(acts) && acts.length > 0) ||
            vo2 ||
            enduranceRes ||
            fitnessAge ||
            trainingReadinessRes
        );

    if (!hasAnyCoreData) {
      await supabase
        .from("user_integrations")
        .update({
          connection_status: "ERROR",
          last_error: "Garmin endpointlerinden yanıt alınamadı.",
          last_tested_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
      return { synced: false, base_url: base, reason: "Garmin endpointlerinden yanıt alınamadı." };
    }

    const deviceSyncIso = !onlyActs ? parseGarminGmtIso(summary?.lastSyncTimestampGMT) : null;
    await supabase
      .from("user_integrations")
      .update({
        connection_status: "CONNECTED",
        last_error: null,
        last_tested_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...(deviceSyncIso ? { garmin_last_device_sync_at: deviceSyncIso } : {}),
      })
      .eq("user_id", userId);

    return {
      synced: true,
      base_url: base,
      patch,
      telemetry_extra: telemetryExtra,
      detected_device: detectedDevice,
      device_debug: deviceDebug,
      activities_synced: Array.isArray(acts) ? Math.min(acts.length, 6) : 0,
    };
  } catch (err) {
    return { synced: false, base_url: base, reason: String(err) };
  }
}

function formatAthleteFirstName(displayName?: string | null): string | null {
  const clean = String(displayName || "").trim();
  if (!clean || clean.toLowerCase() === "sporcu") return null;
  const first = clean.split(/\s+/)[0];
  if (!first) return null;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function getWorkoutEmoji(activityType?: string | null, activityName?: string | null): string {
  const key = `${activityType || ""} ${activityName || ""}`.toLowerCase();
  if (/row|kürek|kurek|kayak|paddle/.test(key)) return "🚣";
  if (/run|koş|kosu|treadmill|trail/.test(key)) return "🏃";
  if (/walk|hik|yürüy|yuruy/.test(key)) return "🚶";
  if (/strength|weight|kuvvet|ağırlık|agirlik|dumbbell/.test(key)) return "💪";
  if (/swim|yüz|yuz/.test(key)) return "🏊";
  return "⚡";
}

async function analyzeAndNotifyWorkout(
  supabase: any,
  userId: string,
  latest: any,
  prevActs: any[],
  geminiKey: string | null,
  sendPush: boolean,
  displayName?: string | null,
  allowSystemGemini = true,
  athleteCtx = "",
  allowAiAnalysis = true,
  integration: any = null,
  strictPersonalError = false,
  aiRetryCount = 0
) {
  const prevSame = prevActs.find((a: any) => a.activity_id !== latest.activity_id && a.activity_type === latest.activity_type);
  const durMin = Math.max(1, Math.round((latest.duration_seconds || 0) / 60));
  const distKm = latest.distance_meters ? Number((Number(latest.distance_meters) / 1000).toFixed(2)) : 0;
  const waterMl = Number(latest.session_comparison?.water_ml || Math.max(150, Math.round(durMin * 6.5 + Number(latest.calories || 0) * 0.45)));
  const rehydMl = Math.max(200, Math.round((waterMl * 1.5) / 50) * 50);
  const cups = Math.max(1, Math.round((rehydMl / 250) * 2) / 2);

  let comparison: Record<string, any> = {
    ...(latest.session_comparison || {}),
    water_ml: waterMl,
    rehyd_ml: rehydMl,
    cups,
  };
  if (prevSame && latest.avg_hr != null && prevSame.avg_hr != null) {
    const hrDelta = Number(latest.avg_hr) - Number(prevSame.avg_hr);
    comparison = {
      ...comparison,
      prev_activity_name: prevSame.activity_name,
      prev_avg_hr: prevSame.avg_hr,
      hr_delta: hrDelta,
      verdict:
        hrDelta <= 0
          ? `Önceki benzer seansa göre ortalama nabız ${Math.abs(hrDelta)} atım/dk daha düşük — kondisyon gelişimi olumlu.`
          : `Önceki benzer seansa göre ortalama nabız +${hrDelta} atım/dk daha yüksek — sıcaklık veya yorgunluk etkisi olabilir.`,
    };
  }

  const zonesTxt = Array.isArray(latest.hr_zones)
    ? latest.hr_zones.map((z: any) => `${z.zone}: %${z.pct}`).join(", ")
    : "bilinmiyor";
  const firstName = formatAthleteFirstName(displayName);

  const prompt = `Antrenmanı sporcunun ilk bakışta anlayacağı sade, samimi, net bir Türkçe ile analiz et (jargon kullanma).
${athleteCtx ? `Profil Bağlamı: ${athleteCtx}` : ""}
Aktivite türü: ${latest.activity_type}, süre ${durMin} dk, mesafe ${distKm} km, kalori ${latest.calories ?? "--"} kcal, ort nabız ${latest.avg_hr ?? "--"} atım/dk, maks nabız ${latest.max_hr ?? "--"} atım/dk, nabız bölgeleri (${zonesTxt}), dayanıklılık etkisi ${latest.aerobic_te ?? "-"}, güç etkisi ${latest.anaerobic_te ?? "-"}, yük ${latest.training_load ?? "-"}.
Önceki kıyas: ${comparison.verdict || "Yok"}
Kurallar:
- "summary" alanı bildirimde gösterilecek; en fazla 1-2 kısa, vurucu kondisyon cümlesi yaz.
- "summary" ve "next_step" içinde cinsiyet, ten rengi veya ZWJ içeren birleşik emoji KESİNLİKLE kullanma (mümkünse hiç emoji ekleme).
- Sıvı/su miktarı ayrı bir satırda gösterildiği için summary ve recovery_plan içinde kesin ml veya bardak sayısı YAZMA.
JSON döndür: {"summary":"1-2 kısa vurucu kondisyon cümlesi","highlight":"En güçlü kazanım / dikkat çeken detay","recovery_plan":"Uyku, beslenme ve esneme/dinlenme odaklı toparlanma planı (ml/bardak sayısı yazma)","next_step":"Kısa toparlanma / bir sonraki adım önerisi"}`;

  let aiParsed: any = null;
  let aiRetryable = false;
  if (allowAiAnalysis) {
    const workoutAiConfig = integration
      ? resolveUserAiConfig(integration)
      : resolveUserAiConfig({ gemini_api_key: geminiKey, allow_system_gemini: allowSystemGemini });
    const aiRes = await callUserAiJson(
      supabase,
      userId,
      { aiConfig: workoutAiConfig, prevAiError: integration?.ai_last_error || null },
      prompt,
      { temperature: 0.25, maxOutputTokens: 1100, feature: "workout_analysis" }
    );
    if (aiRes.ok && aiRes.data) {
      aiParsed = aiRes.data;
    } else if (strictPersonalError && workoutAiConfig.isPersonal && !isAiOff(aiRes.errorCode)) {
      throw Object.assign(
        new Error(aiRes.errorMessage || "Kişisel YZ anahtarınız yanıt vermedi."),
        { code: "PERSONAL_AI_ERROR", httpStatus: 502 }
      );
    }
    aiRetryable =
      !aiParsed &&
      !workoutAiConfig.isPersonal &&
      (aiRes.attempts ?? 0) > 0 &&
      aiRes.errorCode !== "INVALID_KEY" &&
      aiRes.errorCode !== "MODEL_NOT_FOUND";
  }
  let aiWorkout = aiParsed || {
    summary: `${firstName ? `${firstName}, ` : ""}${latest.activity_name} tamamlandı (${durMin} dk${distKm > 0 ? `, ${distKm} km` : ""}, ort. ${latest.avg_hr ?? "--"} atım/dk).`,
    highlight: comparison.verdict || `Dayanıklılık etkisi ${latest.aerobic_te ?? "-"} · Güç etkisi ${latest.anaerobic_te ?? "-"} ile verimli bir seans.`,
    recovery_plan: "Kas onarımı için protein ağırlıklı öğün al, hafif esneme yap ve akşam uykunu koru.",
    next_step: "Yarın vücudun toparlanma puanına göre hafif yürüyüş veya normal antrenman seçebilirsin.",
  };
  // garmin-coach-engine v112 — Ortak havuz geçici hatasında yerel analiz yeniden denenmek üzere işaretlenir;
  // retryWorkoutAiForUser 20 dk sonra, en çok 3 kez, bildirim göndermeden YZ'yi yeniden dener.
  if (aiRetryable) {
    aiWorkout = {
      ...aiWorkout,
      source: "LOCAL_DETERMINISTIC",
      ai_retry_count: aiRetryCount,
      ai_retry_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
    };
  }

  const nowIso = new Date().toISOString();
  await supabase
    .from("activities")
    .update({
      session_comparison: comparison,
      ai_post_workout_analysis: aiWorkout,
      post_workout_notified_at: nowIso,
    })
    .eq("user_id", userId)
    .eq("activity_id", latest.activity_id);

  const workoutEmoji = getWorkoutEmoji(latest.activity_type, latest.activity_name);
  const metricParts: string[] = [];
  if (durMin > 0) metricParts.push(`⏳ ${durMin} dk`);
  if (latest.avg_hr != null && Number(latest.avg_hr) > 0) metricParts.push(`❤ ${Math.round(Number(latest.avg_hr))} bpm`);
  if (latest.calories != null && Number(latest.calories) > 0) metricParts.push(`🔥 ${Math.round(Number(latest.calories))} kcal`);
  const metricsLine = metricParts.join(" • ");
  const summaryText = String(aiWorkout.summary || "").trim();
  const recoveryTip = String(aiWorkout.next_step || "").trim();
  const hydrationLine = `💧 ~${cups} bardak (${rehydMl} ml) su iç.${recoveryTip ? ` ${recoveryTip}` : ""}`;
  const notifBody = [
    metricsLine,
    metricsLine ? "" : null,
    summaryText,
    hydrationLine,
  ]
    .filter((line): line is string => line !== null && (line === "" || line.length > 0))
    .join("\n");

  let notification = null;
  if (sendPush) {
    notification = await sendUserNotification(supabase, userId, {
      type: "WORKOUT_REPORT",
      title: `${workoutEmoji} ${latest.activity_name}`,
      body: notifBody,
      activity_id: Number(latest.activity_id),
      report_date: toIstanbulDateStr(latest.start_time_local || nowIso),
      payload: { tab: "workouts", activity_id: Number(latest.activity_id), rehyd_ml: rehydMl },
      // v384 — Telefonda 3 satır: başlıkta mesafe/süre, ölçüler, kısa değerlendirme, su.
      push: {
        title: `${workoutEmoji} ${latest.activity_name}${distKm > 0 ? ` · ${String(distKm).replace(".", ",")} km` : ""} · ${durMin} dk`,
        line1: [distKm >= 0.5 ? `Tempo ${paceLabel(Number(latest.duration_seconds || durMin * 60) / distKm)}/km` : "", ...metricParts.filter((p) => !p.startsWith("⏳"))].filter(Boolean).join(" · ") || summaryText,
        line2: String(comparison?.verdict || "").trim() || summaryText,
        line3: `💧 ~${rehydMl} ml su iç`,
      },
    });
  }

  return { comparison, ai_post_workout_analysis: aiWorkout, notification };
}

function evaluateWakeSleepCompletion(bio: any): { ready: boolean; reason: string } {
  const sleepSec = Number(bio?.sleep_seconds || 0);
  const sleepScore =
    bio?.sleep_score != null && Number.isFinite(Number(bio.sleep_score))
      ? Number(bio.sleep_score)
      : null;
  const hrvNightly =
    bio?.hrv_nightly_avg != null && Number.isFinite(Number(bio.hrv_nightly_avg))
      ? Number(bio.hrv_nightly_avg)
      : null;
  const sleepIns = bio?.raw_payload?.telemetry_extra?.sleep_insights || {};
  const bbAtWake = bio?.raw_payload?.telemetry_extra?.bb_at_wake ?? null;
  const confRaw = String(sleepIns?.confirmation_type || "").trim().toUpperCase();
  const sleepEndGmt = sleepIns?.sleep_end_gmt ?? null;
  const sleepEndLocal = sleepIns?.sleep_end_local ?? null;
  const sleepEndRaw = sleepEndGmt ?? sleepEndLocal;

  // 1) Saati takmadan uyunan veya uyku kaydı oluşmamış günler -> rapor oluşturma
  if (!Number.isFinite(sleepSec) || sleepSec < 1800 || sleepScore == null || sleepScore <= 0) {
    return { ready: false, reason: "NO_SLEEP_RECORD" };
  }

  // 2) Garmin uyku kaydı henüz kesinleşmediyse veya kolda değilse bekle
  if (
    confRaw === "OFF_WRIST" ||
    confRaw === "UNCONFIRMED" ||
    confRaw === "ENHANCED_TENTATIVE" ||
    confRaw === "TENTATIVE"
  ) {
    return { ready: false, reason: `SLEEP_${confRaw}` };
  }

  // 3) Uyku bitiş zamanını çözümle (GMT vs Yerel +03:00 ayrımıyla)
  let parsedEndMs = NaN;
  const parseSleepEnd = (raw: unknown, isLocal: boolean): number => {
    if (typeof raw === "number" && Number.isFinite(raw)) {
      const ms = raw > 1e12 ? raw : raw * 1000;
      return isLocal ? ms - 3 * 3600 * 1000 : ms;
    }
    if (typeof raw === "string" && raw.trim()) {
      const s = raw.trim();
      const asNum = Number(s);
      if (Number.isFinite(asNum)) {
        const ms = asNum > 1e12 ? asNum : asNum * 1000;
        return isLocal ? ms - 3 * 3600 * 1000 : ms;
      }
      const norm = s.replace(" ", "T");
      if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(norm)) {
        return Date.parse(norm);
      }
      return Date.parse(isLocal ? `${norm}+03:00` : `${norm}Z`);
    }
    return NaN;
  };
  parsedEndMs = sleepEndGmt != null ? parseSleepEnd(sleepEndGmt, false) : parseSleepEnd(sleepEndLocal, true);
  const minsSinceWake = Number.isFinite(parsedEndMs) ? (Date.now() - parsedEndMs) / 60000 : null;
  if (minsSinceWake != null && minsSinceWake < -5) {
    return { ready: false, reason: "SLEEP_NOT_ENDED" };
  }

  const confFinal = confRaw.includes("CONFIRMED") || confRaw.includes("FINAL");
  const hasWakeSignal = confFinal || bbAtWake != null || sleepEndRaw != null;

  if (!hasWakeSignal && hrvNightly == null) {
    return { ready: false, reason: "AWAITING_WAKE_SIGNAL" };
  }

  // 4) Gece HRV uyanmadan hemen sonra birkaç dakika geç düşebilir:
  // uyanıştan sonraki ilk 35 dk içinde HRV yoksa bir sonraki senkronu bekle.
  if (hrvNightly == null) {
    if (minsSinceWake != null && minsSinceWake < 35) {
      return { ready: false, reason: "AWAITING_HRV_AFTER_WAKE" };
    }
    if (!confFinal && bbAtWake == null) {
      return { ready: false, reason: "AWAITING_HRV_AND_WAKE" };
    }
  }

  // 5) Garmin uykuyu, uyanış enerjisinden birkaç dakika önce gönderebilir; o arada günün en yüksek enerjisi gece yarısından kalan
  // düşük değerdir ve hazırlık puanını düşürür. HRV'deki gibi en çok 35 dk beklenir (enerjisi hiç gelmeyen gün de var).
  if (bio?.body_battery_max != null && bbAtWake == null && minsSinceWake != null && minsSinceWake < 35) {
    return { ready: false, reason: "AWAITING_ENERGY_AFTER_WAKE" };
  }

  return { ready: true, reason: confFinal ? `WAKE_${confRaw}` : "WAKE_SLEEP_COMPLETE" };
}

async function runDailyAnalysisForUser(
  supabase: any,
  userId: string,
  settings: any,
  integration: any,
  ist: IstanbulTime,
  opts: { isSilent: boolean; force: boolean; isCron: boolean; trigger?: string }
) {
  if (!opts.force && (ist.hour < 7 || (ist.hour === 7 && ist.minute < 30))) {
    await supabase.from("sync_logs").insert({
      user_id: userId,
      job_type: opts.isSilent ? "SILENT_UPDATE" : "DAILY_ANALYSIS",
      status: "SKIPPED_NIGHT_WINDOW",
      details: { ist },
    });
    return { skipped: true, reason: "Gece 00:00-07:30 uyku penceresi koruması" };
  }

  const loc = await aktifKonumuBelirle(supabase, userId, settings);
  const { eveningWeather } = await havaMotoruVeAksamKadran(supabase, userId, settings, loc, ist.dateStr);
  const { garminKey, aiConfig, provider } = resolveGarminCredentials(integration);
  const garminSync = provider === "garmin" && garminKey
    ? await syncFromGarminForUser(supabase, userId, ist.dateStr, settings, integration)
    : { synced: false, patch: null };

  const [{ data: todayRow }, { data: recent14Bios }, cycleRes] = await Promise.all([
    supabase
      .from("daily_biometrics")
      .select("*")
      .eq("user_id", userId)
      .eq("log_date", ist.dateStr)
      .maybeSingle(),
    supabase
      .from("daily_biometrics")
      .select("log_date,rhr,hrv_nightly_avg,sleep_respiration_avg,skin_temp_deviation")
      .eq("user_id", userId)
      .order("log_date", { ascending: false })
      .limit(14),
    settings?.gender === "female"
      ? supabase
          .from("menstrual_cycles")
          .select("start_date,end_date,flow_intensity")
          .eq("user_id", userId)
          .order("start_date", { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] }),
  ]);

  const activeSettings = await calibrateAdaptiveBaselinesIfNeeded(supabase, userId, settings, recent14Bios || []);
  const cycleCtx = computeMenstrualPhaseContext(cycleRes?.data || [], activeSettings, ist.dateStr);
  const athletePromptCtx = buildAthletePromptContext(activeSettings, cycleCtx, "daily");

  const patchData = garminSync.synced && garminSync.patch ? garminSync.patch : null;
  const hasRealTodayData = Boolean(todayRow || (patchData && (patchData.sleep_score != null || patchData.rhr != null || patchData.body_battery_max != null)));

  const mergeTelemetryExtra = (oldEx: any, newEx: any) => {
    if (!oldEx && !newEx) return undefined;
    const out: Record<string, any> = { ...(oldEx || {}) };
    for (const [k, v] of Object.entries(newEx || {})) {
      if (v === null || v === undefined) continue;
      if (Array.isArray(v) && v.length === 0 && Array.isArray(out[k]) && out[k].length > 0) continue;
      if (typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object" && !Array.isArray(out[k])) {
        const mergedObj: Record<string, any> = { ...out[k] };
        for (const [sk, sv] of Object.entries(v as Record<string, any>)) {
          if (sv !== null && sv !== undefined) mergedObj[sk] = sv;
        }
        out[k] = mergedObj;
      } else {
        out[k] = v;
      }
    }
    return out;
  };

  const mergedTelemetry = mergeTelemetryExtra(todayRow?.raw_payload?.telemetry_extra, patchData?.raw_payload?.telemetry_extra);
  const bio = {
    user_id: userId,
    log_date: ist.dateStr,
    ...(todayRow || {}),
    ...(patchData || {}),
    raw_payload: {
      ...(todayRow?.raw_payload || {}),
      ...(patchData?.raw_payload || {}),
      ...(mergedTelemetry ? { telemetry_extra: mergedTelemetry } : {}),
    },
  };

  if (bio.vo2_max == null || bio.endurance_score == null) {
    const { data: recentBioMeta } = await supabase
      .from("daily_biometrics")
      .select("vo2_max, endurance_score")
      .eq("user_id", userId)
      .order("log_date", { ascending: false })
      .limit(15);
    if (Array.isArray(recentBioMeta)) {
      if (bio.vo2_max == null) {
        const prevVo2 = recentBioMeta.find((r: any) => r?.vo2_max != null)?.vo2_max;
        if (prevVo2 != null) bio.vo2_max = prevVo2;
      }
      if (bio.endurance_score == null) {
        const prevEndurance = recentBioMeta.find((r: any) => r?.endurance_score != null)?.endurance_score;
        if (prevEndurance != null) bio.endurance_score = prevEndurance;
      }
    }
  }

  // Preserve baseline preview only if user has zero biometrics at all yet
  const readiness = calculateReadinessScore(bio.body_battery_max ?? null, bio.sleep_score ?? null, bio.hrv_nightly_avg ?? null, bio.rhr ?? null, activeSettings);
  const readinessStatus = getReadinessStatus(readiness);
  const redFlags = detectRedFlags(bio, activeSettings, cycleCtx);
  const alerts = shownFlags(redFlags, activeSettings);

  const wakeStatus = evaluateWakeSleepCompletion(bio);
  const alreadyReportedToday =
    settings?.last_daily_report_date === ist.dateStr ||
    Boolean(todayRow?.ai_daily_brief?.headline);
  const alreadyNotifiedToday = settings?.last_morning_notif_date === ist.dateStr;
  // garmin-coach-engine v111 — Sabah yorumu YZ geçici hatasıyla yerel metne düştüyse zamanlayıcı çağrısında (sessiz eşitleme, 30 dk)
  // en erken ai_retry_at'te, günde en çok 3 kez YZ yeniden denenir. Sabah bildirimi last_morning_notif_date ile
  // korunduğundan yeniden gönderilmez.
  const prevBrief = todayRow?.ai_daily_brief;
  const briefRetryDue = Boolean(
    opts.isCron &&
      prevBrief?.source === "LOCAL_DETERMINISTIC" &&
      prevBrief?.ai_retry_at &&
      Date.parse(prevBrief.ai_retry_at) <= Date.now() &&
      Number(prevBrief.ai_retry_count || 0) < 3
  );
  // Rapor yazıldıktan sonra gelen gece verisi (geç eşitlenen uyku, enerji) puanı en az 5 değiştirdiyse rapor günde bir kez yenilenir.
  // Bildirim yeniden gönderilmez.
  const briefRefreshDue =
    Number.isFinite(prevBrief?.readiness) && !prevBrief.refreshed && Math.abs(readiness - prevBrief.readiness) >= 5;
  let shouldGenerateFullBrief = false;

  if (hasRealTodayData && wakeStatus.ready) {
    if (!alreadyReportedToday) {
      shouldGenerateFullBrief = true;
    } else if (!opts.isCron && !opts.isSilent && opts.force) {
      shouldGenerateFullBrief = true;
    } else if (briefRetryDue || briefRefreshDue) {
      shouldGenerateFullBrief = true;
    }
  }

  const firstName = formatAthleteFirstName(settings?.display_name);

  let aiDailyBrief = bio.ai_daily_brief;
  let aiWarning: string | null = null;
  if (shouldGenerateFullBrief) {
    const [{ data: ctxBios }, { data: ctxActs }, { data: muscleActs }] = await Promise.all([
      supabase.from("daily_biometrics").select("*").eq("user_id", userId).order("log_date", { ascending: false }).limit(7),
      supabase.from("activities").select("activity_name,activity_type,duration_seconds,distance_meters,avg_hr,start_time_local,exercise_sets").eq("user_id", userId).order("start_time_local", { ascending: false }).limit(12),
      muscleActivities(supabase, userId),
    ]);
    const mergedBios = ctxBios?.length ? [{ ...bio }, ...ctxBios.filter((b: any) => b.log_date !== ist.dateStr)] : [{ ...bio }];
    const deepContext = buildDeepAthleteContext(mergedBios, ctxActs || [], activeSettings, muscleActs || []);
    const hrv7 = mergedBios.slice(0, 7).map((b: any) => Number(b.hrv_nightly_avg)).filter((n: number) => n > 0);
    const hrv7Avg = hrv7.length ? Math.round(hrv7.reduce((s: number, n: number) => s + n, 0) / hrv7.length) : null;
    // Yalnız uyku puanı verilince YZ kısa geceyi övüyordu. Kısa gece: hedefin ya da 7 günlük ortalamanın en az 1 saat altı.
    const sleepMin = Math.round(Number(bio.sleep_seconds) / 60);
    const sleepGoalMin = Math.round((Number(activeSettings?.goals?.sleep_target_hours) || 7.5) * 60);
    const shortNight = Math.max(sleepGoalMin, Number(deepContext.sleep_7d_avg_h || 0) * 60) - sleepMin >= 60;
    const hourMin = (m: number) => `${Math.floor(m / 60)} sa ${m % 60} dk`;

    const prompt = `Sen kullanıcının kişisel sağlık ve antrenman koçusun. Sade, teknik terimsiz, samimi Türkçe yaz.
Profil & Bağlam: ${athletePromptCtx}.
Bugün (${ist.dateStr}): Hazırlık ${readiness}/100, Maks Enerji ${bio.body_battery_max ?? "--"}/100, Uyku ${bio.sleep_score ?? "--"}/100 (süresi ${hourMin(sleepMin)}, hedefi ${hourMin(sleepGoalMin)}), Dinlenik Nabız ${bio.rhr ?? "--"} atım/dk.${shortNight ? " Dün gece kısa uyudu: hiçbir alanda uykuyu övme, uykuyu olumlu bir neden olarak yazma. Olumlu neden gerekiyorsa hazırlık, HRV, nabız ya da enerjiyi kullan. Planın türünü ve süresini yine hazırlık kuralına göre seç." : ""}
${coachHrvLine(bio.hrv_nightly_avg ?? null, hrv7Avg, activeSettings)}.
Derin Bağlam: ${JSON.stringify(deepContext)}.
${MUSCLE_PROMPT_RULE}
Son antrenmanlar: ${JSON.stringify(recentWorkoutsForPlan(ctxActs || [], ist.dateStr))}. Haftalık aktif hedef: ${Number(activeSettings?.goals?.active_week_min) || 150} dk.
${eveningWeather ? `Akşam hava penceresi: ${eveningWeather.temp_c}°C, Hava Kalitesi ${eveningWeather.aqi_max} (${eveningWeather.dial_level}), gün batımı ${eveningWeather.sunset}, kıyafet: ${eveningWeather.clothing_advice}.` : "Konum ve hava bilinmiyor: şehir, sıcaklık, hava kalitesi ya da kıyafet yazma."}
Uyarılar: ${JSON.stringify(alerts)}.
Kurallar (v388 — sabah raporu tek bakışta okunmalı): headline en fazla 60 karakter ve bugünün kararını söylesin. morning_coach_note en fazla 2 cümle, nedenini anlatsın. strength_prescription ve evening_walk_plan en fazla 2'şer cümle; kişinin son antrenmanlarına dayan, veride olmayan ağırlık, saat veya program uydurma. actions: bugün yapılacak en fazla 3 madde, her biri en fazla 70 karakter, emir kipinde. Aynı kökten gelen uyarıları (nabız, HRV, solunum, uyku stresi) tek sorun olarak ele al, tek tek sayma.
plan: bugünün tek ana hedefi. kind şunlardan biri: rest, easy (hafif antrenman), walk, run, bike, swim, strength, yoga, row. Kişinin sevdiği ve son haftalarda yaptığı türlerden seç; dün yapılan ağır antrenmanı bugün tekrarlama. Hazırlık 55'in altındaysa ya da ciddi uyarı varsa rest; 55–69 arasında easy, walk ya da yoga ve en fazla 20 dakika. minutes: 10–60, 5'in katı, son antrenmanlarının alışılmış süresine yakın ve rahat ulaşılabilir; rest için 0. why: neden bugün bunun seçildiğini kişinin verisine dayanarak söyleyen tek cümle, en fazla 90 karakter, dakika yazma, suçlama ya da baskı yok. Diğer alanlar planla çelişmesin.
JSON döndür (başka metin ekleme): {"plan": {"kind": "...", "minutes": 0, "why": "..."}, "headline": "...", "morning_coach_note": "...", "strength_prescription": "...", "evening_walk_plan": "...", "actions": ["...", "..."]}`;

    const canDailyAi = hasPlanTier(resolveEffectiveTier(activeSettings, userId), "plus");
    let aiResult: any = null;
    let aiRetryable = false;
    if (canDailyAi) {
      const aiRes = await callUserAiJson(
        supabase,
        userId,
        { aiConfig, prevAiError: integration?.ai_last_error || null },
        prompt,
        { temperature: 0.25, maxOutputTokens: 1300, feature: "daily_coach" }
      );
      if (aiRes.ok && aiRes.data) {
        aiResult = { ...aiRes.data, model_used: aiRes.modelUsed };
        // v388 — actions: en fazla 3 kısa dize; geçersizse alan düşer, istemci eski alanlardan çıkarır.
        const acts = Array.isArray(aiResult.actions)
          ? aiResult.actions.filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, 3).map((x: string) => x.trim().slice(0, 90))
          : [];
        if (acts.length) aiResult.actions = acts; else delete aiResult.actions;
        const dayPlan = cleanDayPlan(aiResult.plan);
        if (dayPlan) aiResult.plan = dayPlan; else delete aiResult.plan;
      } else if (aiConfig.isPersonal && !isAiOff(aiRes.errorCode)) {
        aiWarning = aiRes.errorMessage || "Kişisel YZ anahtarınız yanıt vermedi.";
      }
      aiRetryable =
        !aiResult?.headline &&
        !aiConfig.isPersonal &&
        (aiRes.attempts ?? 0) > 0 &&
        aiRes.errorCode !== "INVALID_KEY" &&
        aiRes.errorCode !== "MODEL_NOT_FOUND";
    }
    aiDailyBrief = aiResult?.headline
      ? { ...aiResult, source: aiResult.model_used || "models/gemini-3.6-flash" }
      : yerelGunlukYorumOlustur({ ...bio, readiness_score: readiness }, eveningWeather, alerts, ist, activeSettings);
    aiDailyBrief = { ...aiDailyBrief, readiness, ...(briefRefreshDue || prevBrief?.refreshed ? { refreshed: true } : {}) };
    if (aiRetryable && aiDailyBrief?.source === "LOCAL_DETERMINISTIC") {
      aiDailyBrief = {
        ...aiDailyBrief,
        ai_retry_count: briefRetryDue ? Number(prevBrief.ai_retry_count || 0) + 1 : 0,
        ai_retry_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
      };
    }

    await supabase
      .from("athlete_settings")
      .update({ last_daily_report_date: ist.dateStr, pending_hrv_report_date: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  } else if (hasRealTodayData && !wakeStatus.ready && bio.hrv_nightly_avg == null && ist.hour < 14) {
    await supabase
      .from("athlete_settings")
      .update({ pending_hrv_report_date: ist.dateStr, updated_at: new Date().toISOString() })
      .eq("user_id", userId);
  }

  let redAlertTriggered = false;
  const outsideSleepHours = (ist.hour > 8 || (ist.hour === 8 && ist.minute >= 30)) && ist.hour < 23;
  if (alerts.length > 0 && outsideSleepHours && settings?.last_red_alert_date !== ist.dateStr) {
    const { data: claimedAlert } = await supabase
      .from("athlete_settings")
      .update({ last_red_alert_date: ist.dateStr, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .or(`last_red_alert_date.is.null,last_red_alert_date.neq.${ist.dateStr}`)
      .select("user_id")
      .maybeSingle();

    if (claimedAlert) {
      redAlertTriggered = true;
      await sendUserNotification(supabase, userId, {
        type: "HEALTH_ALERT",
        title: `⚠️ ${firstName ? `${firstName}, ` : ""}${alertIssueSummary(alerts)}`,
        body: `${alerts.map((f: any) => f.message).join(" · ")}. Bugün hafif tempoda kalman önerilir.`,
        report_date: ist.dateStr,
        // v1.0.73 — Kritik bayrak varsa telefonda "Kritik sağlık uyarıları" kanalı (belirgin ses).
        payload: { tab: "dashboard", kind: "red_flags", ...(alerts.some((f: any) => f?.severity === "CRITICAL") ? { critical: true } : {}) },
        push: {
          // v388 — Başlıkta ölçü sayısı değil sorun: "Toparlanma eksik (4 ölçüm)".
          title: `⚠️ ${alertIssueSummary(alerts)}`,
          line1: String(alerts[0]?.message || ""),
          line2: "Bugün hafif tempoda kal. Ayrıntı uygulamada.",
        },
      });
    }
  }

  if (hasRealTodayData) {
    await supabase.from("daily_biometrics").upsert(
      {
        ...bio,
        user_id: userId,
        log_date: ist.dateStr,
        readiness_score: readiness,
        readiness_status: readinessStatus,
        evening_weather: eveningWeather,
        red_flags: redFlags,
        ai_daily_brief: aiDailyBrief,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,log_date" }
    );
  }

  // Send Morning Report notification once per day after finalized wake/sleep data arrives
  let morningNotified = false;
  // v370 — Sessiz saatte (23:00–08:30) sabah raporu talep edilmez; 08:30 sonrası ilk eşitlemede kayıt + push birlikte gelir.
  if (wakeStatus.ready && !alreadyNotifiedToday && Boolean(aiDailyBrief?.headline) && !inQuietHours()) {
    const { data: claimedMorning } = await supabase
      .from("athlete_settings")
      .update({ last_morning_notif_date: ist.dateStr, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .or(`last_morning_notif_date.is.null,last_morning_notif_date.neq.${ist.dateStr}`)
      .select("user_id")
      .maybeSingle();

    if (claimedMorning) {
      const slpH = bio.sleep_seconds ? `${(Number(bio.sleep_seconds) / 3600).toFixed(1)} sa uyku` : `Uyku ${bio.sleep_score ?? "--"}/100`;
      const hrvPart = bio.hrv_nightly_avg != null ? `, HRV ${bio.hrv_nightly_avg}` : "";
      const bbPart = bio.body_battery_max != null ? `, Enerji ${bio.body_battery_max}/100` : "";
      await sendUserNotification(supabase, userId, {
        type: "MORNING_REPORT",
        title: `☀️ ${firstName ? `${firstName}, Sabah Raporun` : "Sabah Raporun"} Hazır · Hazırlık ${readiness}/100`,
        body: `${aiDailyBrief?.headline || "Günlük durum özeti hazır."} (${slpH}, Nabız ${bio.rhr ?? "--"}${hrvPart}${bbPart}).`,
        report_date: ist.dateStr,
        payload: { tab: "dashboard" },
        // v384 — Telefonda 3 satır: ölçüler, öneri, ikaz (yoksa enerji).
        push: {
          title: `☀️ Hazırlık ${readiness} · ${READINESS_LABEL[readinessStatus] || ""}`.replace(/ · $/, ""),
          line1: `${slpH} · Dinlenik nabız ${bio.rhr ?? "--"}${hrvPart.replace(", ", " · ")}`,
          line2: aiDailyBrief?.headline || "Günlük durum özeti hazır.",
          line3: alerts.length
            ? `⚠️ ${alertIssueSummary(alerts)}`
            : bio.body_battery_max != null ? `Enerji ${bio.body_battery_max}/100` : "",
        },
      });
      morningNotified = true;
    }
  }

  await supabase.from("sync_logs").insert({
    user_id: userId,
    job_type: opts.isSilent ? "SILENT_UPDATE" : "DAILY_ANALYSIS",
    status: "OK",
    details: {
      readiness,
      readinessStatus,
      redFlagsCount: redFlags.length,
      morningNotified,
      wakeReady: wakeStatus.ready,
      wakeReason: wakeStatus.reason,
      garminSynced: garminSync.synced,
      trStatus: garminSync.device_debug?.training_readiness_status ?? null,
      hasTr: garminSync.device_debug?.has_training_readiness ?? false,
      hasTs: garminSync.device_debug?.has_training_status ?? false,
      city: loc.active_city,
      ...(opts.trigger ? { trigger: opts.trigger } : {}),
    },
  });

  return {
    log_date: ist.dateStr,
    readiness_score: readiness,
    readiness_status: readinessStatus,
    wake_ready: wakeStatus.ready,
    wake_reason: wakeStatus.reason,
    evening_weather: eveningWeather,
    red_flags: redFlags,
    red_alert_triggered: redAlertTriggered,
    morning_notified: morningNotified,
    ai_daily_brief: aiDailyBrief,
    ...(aiWarning ? { ai_warning: aiWarning } : {}),
    garmin_sync: {
      synced: garminSync.synced,
      base_url: garminSync.base_url,
      activities_synced: garminSync.activities_synced ?? 0,
      detected_device: garminSync.detected_device || null,
      device_debug: garminSync.device_debug || null,
      reason: garminSync.reason || null,
    },
  };
}

async function generateWeeklyStrategyForUser(
  supabase: any,
  userId: string,
  settings: any,
  integration: any,
  ist: IstanbulTime,
  sendNotification: boolean,
  isCron = false
) {
  const loc = await aktifKonumuBelirle(supabase, userId, settings);
  const { forecast7d } = await havaMotoruVeAksamKadran(supabase, userId, settings, loc, ist.dateStr);
  const { aiConfig } = resolveGarminCredentials(integration);

  const cutoff7 = shiftDateStr(ist.dateStr, -6);
  const cutoff14 = shiftDateStr(ist.dateStr, -13);
  const { data: recent14 } = await supabase
    .from("daily_biometrics")
    .select("log_date,hrv_nightly_avg,rhr,sleep_score,readiness_score")
    .eq("user_id", userId)
    .gte("log_date", cutoff14)
    .order("log_date", { ascending: false })
    .limit(14);

  const thisWeek = (recent14 || []).filter((x: any) => String(x.log_date) >= cutoff7);
  const prevWeek = (recent14 || []).filter((x: any) => String(x.log_date) < cutoff7 && String(x.log_date) >= cutoff14);
  const avg = (arr: any[], key: string) => {
    const vals = arr.map((x) => Number(x[key])).filter((n) => !Number.isNaN(n) && n > 0);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
  };

  const hrvCur = avg(thisWeek, "hrv_nightly_avg");
  const hrvPrev = avg(prevWeek, "hrv_nightly_avg") || hrvCur;
  const rhrCur = avg(thisWeek, "rhr");
  const rhrPrev = avg(prevWeek, "rhr") || rhrCur;
  const sleepCur = avg(thisWeek, "sleep_score");
  const sleepPrev = avg(prevWeek, "sleep_score") || sleepCur;
  const readyCur = avg(thisWeek, "readiness_score");
  const readyPrev = avg(prevWeek, "readiness_score") || readyCur;

  const fourteenDaysAgoMs = Date.now() - 14 * 86400 * 1000;
  const sevenDaysAgoMs = Date.now() - 7 * 86400 * 1000;
  const { data: recent14Acts } = await supabase
    .from("activities")
    .select("activity_id,activity_name,activity_type,start_time_local,duration_seconds,distance_meters,hr_zones,exercise_sets")
    .eq("user_id", userId)
    .gte("start_time_local", new Date(fourteenDaysAgoMs).toISOString())
    .limit(200);

  const all14Acts = recent14Acts || [];
  const acts = all14Acts.filter((a: any) => new Date(a.start_time_local).getTime() >= sevenDaysAgoMs);
  const prevActs = all14Acts.filter((a: any) => new Date(a.start_time_local).getTime() < sevenDaysAgoMs);
  const cardioActs = acts.filter((a: any) => a.activity_type !== "strength_training");
  const strengthActs = acts.filter((a: any) => a.activity_type === "strength_training");
  const prevCardioActs = prevActs.filter((a: any) => a.activity_type !== "strength_training");
  const prevStrengthActs = prevActs.filter((a: any) => a.activity_type === "strength_training");
  const totalKm = Number((cardioActs.reduce((s: number, a: any) => s + Number(a.distance_meters || 0), 0) / 1000).toFixed(1));
  const prevKm = Number((prevCardioActs.reduce((s: number, a: any) => s + Number(a.distance_meters || 0), 0) / 1000).toFixed(1));

  const zoneSec: Record<string, number> = { Z1: 0, Z2: 0, Z3: 0, Z4: 0, Z5: 0 };
  for (const a of acts) {
    const hz = Array.isArray(a.hr_zones) ? a.hr_zones : [];
    for (const z of hz) {
      if (z?.zone && z.zone in zoneSec) zoneSec[z.zone] += Number(z.seconds || 0);
    }
  }
  const totalZoneSec = Object.values(zoneSec).reduce((s, v) => s + v, 0);
  const realZoneDist = totalZoneSec > 0
    ? ["Z1", "Z2", "Z3", "Z4", "Z5"].map((zone) => ({
        zone,
        minutes: Math.round(zoneSec[zone] / 60),
        pct: Math.round((zoneSec[zone] / totalZoneSec) * 100),
      }))
    : [
        { zone: "Z1", pct: 25, minutes: 0 },
        { zone: "Z2", pct: 50, minutes: 0 },
        { zone: "Z3", pct: 18, minutes: 0 },
        { zone: "Z4", pct: 7, minutes: 0 },
        { zone: "Z5", pct: 0, minutes: 0 },
      ];

  const realStrengthVolume = Math.round(
    strengthActs.reduce((sum: number, a: any) => {
      const setsArr = Array.isArray(a.exercise_sets) ? a.exercise_sets : [];
      const actVol = setsArr.reduce((sv: number, ex: any) => sv + Number(ex.volume_kg || 0), 0);
      return sum + (actVol > 0 ? actVol : 1200);
    }, 0)
  );

  const wowDeltas = {
    hrv_avg_ms: hrvCur,
    hrv_delta_ms: hrvCur - hrvPrev,
    rhr_avg_bpm: rhrCur,
    rhr_delta_bpm: rhrCur - rhrPrev,
    sleep_avg_score: sleepCur,
    sleep_delta_score: sleepCur - sleepPrev,
    readiness_avg: readyCur,
    readiness_delta: readyCur - readyPrev,
    distance_km: totalKm,
    distance_delta_km: prevActs.length ? Number((totalKm - prevKm).toFixed(1)) : 0,
    strength_sessions: strengthActs.length,
    strength_delta: prevActs.length ? strengthActs.length - prevStrengthActs.length : 0,
  };

  const firstName = formatAthleteFirstName(settings?.display_name);
  const athleteCtx = buildAthletePromptContext(settings, undefined, "weekly");
  const prompt = `Haftalık sporcu yönetici strateji kokpiti üret (sade, samimi Türkçe, teknik terimsiz). ${athleteCtx ? `Profil: ${athleteCtx}. ` : ""}${coachHrvLine(undefined, hrvCur || null, settings)}. Haftalık ortalamalar: Dinlenik Nabız ${rhrCur} atım/dk, Hazırlık ${readyCur}/100, Mesafe ${totalKm} km, Kuvvet seansı ${strengthActs.length} (${realStrengthVolume} kg).
${forecast7d.length ? `7 günlük hava tahmini: ${JSON.stringify(forecast7d.map((f: any) => ({ day: f.day, temp_min: f.temp_min, temp_max: f.temp_max, precip_prob: f.precip_prob, wind_kmh: f.wind_kmh, summary: f.summary })))}.` : "Konum ve hava bilinmiyor: şehir ya da hava yazma."}
JSON döndür: {"ai_executive_summary": "...", "weekly_schedule": [{"day":"Pazartesi","focus":"...","plan":"...","intensity":"..."}]}`;

  const weeklyAiRes = await callUserAiJson(
    supabase,
    userId,
    { aiConfig, prevAiError: integration?.ai_last_error || null },
    prompt,
    { temperature: 0.25, maxOutputTokens: 1100, feature: "weekly_report" }
  );
  if (aiConfig.isPersonal && !weeklyAiRes.ok && !isAiOff(weeklyAiRes.errorCode)) {
    const errMsg = weeklyAiRes.errorMessage || "Kişisel YZ anahtarınız yanıt vermedi.";
    if (isCron) throw new Error(errMsg);
    throw Object.assign(new Error(errMsg), { code: "PERSONAL_AI_ERROR", httpStatus: 502 });
  }
  const aiResp = weeklyAiRes.ok ? weeklyAiRes.data : null;
  const weeklySchedule =
    Array.isArray(aiResp?.weekly_schedule) && aiResp.weekly_schedule.length === 7
      ? aiResp.weekly_schedule
      : yerelHaftalikProgramOlustur(forecast7d, readyCur);

  const hrvCurText = hrvCur ? `${hrvCur} ms` : "kayıt yok";
  const execSummary =
    aiResp?.ai_executive_summary ||
    `Haftalık Yönetici Özeti: Ortalama HRV ${hrvCur ? `${hrvCurText} (${wowDeltas.hrv_delta_ms >= 0 ? "+" : ""}${wowDeltas.hrv_delta_ms})` : hrvCurText}, Dinlenik Nabız ${rhrCur} atım/dk, Hazırlık ${readyCur}/100. ${loc.active_city ? `${loc.active_city} için 7 günlük hava penceresine göre h` : "H"}aftalık kuvvet ve yürüyüş dengesi planlandı.`;

  const baseRhr = settings?.base_rhr ?? 46;
  const baseHrv = settings?.base_hrv_min ?? 59;
  const strategyPayload = {
    user_id: userId,
    week_start_date: ist.weekStartDate,
    wow_deltas: wowDeltas,
    zone_distribution: realZoneDist,
    cardio_vs_strength: {
      cardio_sessions: cardioActs.length,
      cardio_minutes: Math.round(cardioActs.reduce((s: number, a: any) => s + (a.duration_seconds || 0) / 60, 0)),
      strength_sessions: strengthActs.length,
      strength_minutes: Math.round(strengthActs.reduce((s: number, a: any) => s + (a.duration_seconds || 0) / 60, 0)),
      strength_volume_kg: realStrengthVolume,
      goal_scorecard: [
        { goal: "Haftalık 3x Kuvvet Antrenmanı", target: "3 seans", actual: `${strengthActs.length} seans`, status: strengthActs.length >= 3 ? "PASS" : "WARN" },
        { goal: "Haftalık 25+ km Yürüyüş/Koşu", target: "25.0 km", actual: `${totalKm} km`, status: totalKm >= 25 ? "PASS" : "WARN" },
        { goal: `Gece HRV >= ${baseHrv} ms`, target: `${baseHrv} ms`, actual: hrvCurText, status: hrvCur >= baseHrv ? "PASS" : "WARN" },
        { goal: `Dinlenik Nabız <= ${baseRhr + 2} atım/dk`, target: `${baseRhr + 2} atım/dk`, actual: `${rhrCur} atım/dk`, status: rhrCur > 0 && rhrCur <= baseRhr + 2 ? "PASS" : "WARN" },
      ],
    },
    mvp_and_flags: {
      mvp: `7 günlük HRV ortalaması ${hrvCurText} ve dinlenik nabız ${rhrCur} atım/dk seviyesinde.`,
      attention_flag: readyCur < 70 ? "Haftalık hazırlık ortalaması 70 altında; uyku süresine odaklan." : "Önemli fizyolojik sapma yok; aktif dinlenme gününü koru.",
    },
    weather_forecast_7d: forecast7d,
    weekly_schedule: weeklySchedule,
    ai_executive_summary: execSummary,
  };

  await supabase.from("weekly_strategies").upsert(strategyPayload, { onConflict: "user_id,week_start_date" });
  await supabase.from("sync_logs").insert({
    user_id: userId,
    job_type: "WEEKLY_STRATEGY",
    status: "OK",
    details: { week_start_date: ist.weekStartDate, readyCur },
  });

  if (sendNotification) {
    await sendUserNotification(supabase, userId, {
      type: "WEEKLY_CEO",
      title: `📊 ${firstName ? `${firstName}, Haftalık Yönetici Raporun` : "Haftalık Yönetici Raporun"} Hazır (${ist.weekStartDate})`,
      body: execSummary.slice(0, 220),
      report_date: ist.dateStr,
      payload: { tab: "weekly", mode: "weekly" },
      // v384 — Kısa bilgi: antrenman sayısı ve mesafe, ortalamalar, odak.
      push: {
        title: `📊 Haftan: ${cardioActs.length + strengthActs.length} antrenman${totalKm > 0 ? ` · ${String(totalKm).replace(".", ",")} km` : ""}`,
        // v390 — Verisi olmayan ölçü (avg 0) yazılmaz; hazırlık yoksa odak satırı özetten gelir.
        line1: [readyCur ? `Hazırlık ort. ${readyCur}` : "", hrvCur ? `HRV ${hrvCur}` : "", rhrCur ? `Nabız ${rhrCur}` : ""].filter(Boolean).join(" · ") || execSummary,
        line2: readyCur && readyCur < 70 ? "Odak: uyku süresi." : execSummary,
      },
    });
  }

  return strategyPayload;
}

async function generateMonthlyCeoReportForUser(
  supabase: any,
  userId: string,
  settings: any,
  integration: any,
  ist: IstanbulTime,
  sendNotification: boolean,
  isCron = false
) {
  const { aiConfig } = resolveGarminCredentials(integration);
  const cutoff60 = shiftDateStr(ist.dateStr, -59);
  const cutoff30 = shiftDateStr(ist.dateStr, -29);

  const [{ data: bios60 }, { data: acts60 }] = await Promise.all([
    supabase
      .from("daily_biometrics")
      .select("log_date,readiness_score,sleep_score,hrv_nightly_avg,rhr,vo2_max,steps")
      .eq("user_id", userId)
      .gte("log_date", cutoff60)
      .order("log_date", { ascending: true })
      .limit(90),
    supabase
      .from("activities")
      .select("activity_id,activity_name,activity_type,start_time_local,duration_seconds,distance_meters,calories,training_load")
      .eq("user_id", userId)
      .gte("start_time_local", `${cutoff60}T00:00:00+03:00`)
      .order("start_time_local", { ascending: true })
      .limit(200),
  ]);

  const allBios = bios60 || [];
  const allActs = acts60 || [];
  const curBios = allBios.filter((b: any) => b.log_date >= cutoff30);
  const prevBios = allBios.filter((b: any) => b.log_date < cutoff30);
  const curActs = allActs.filter((a: any) => a.start_time_local && toIstanbulDateStr(a.start_time_local) >= cutoff30);
  const prevActs = allActs.filter((a: any) => a.start_time_local && toIstanbulDateStr(a.start_time_local) < cutoff30);

  const avgNum = (arr: any[], key: string, dec = 0) => {
    const vals = arr.map((x) => Number(x[key])).filter((n) => Number.isFinite(n) && n > 0);
    if (!vals.length) return null;
    const v = vals.reduce((a, b) => a + b, 0) / vals.length;
    return dec > 0 ? Number(v.toFixed(dec)) : Math.round(v);
  };

  const trendDir = (cur: number | null, prev: number | null, th: number, lowerIsBetter = false) => {
    if (cur == null || prev == null) return { delta: 0, status: "STABLE" as const };
    const diff = Number((cur - prev).toFixed(1));
    const effective = lowerIsBetter ? -diff : diff;
    if (effective >= th) return { delta: diff, status: "IMPROVING" as const };
    if (effective <= -th) return { delta: diff, status: "DECLINING" as const };
    return { delta: diff, status: "STABLE" as const };
  };

  const rCur = avgNum(curBios, "readiness_score");
  const rPrev = avgNum(prevBios, "readiness_score");
  const slpCur = avgNum(curBios, "sleep_score");
  const slpPrev = avgNum(prevBios, "sleep_score");
  const hrvCur = avgNum(curBios, "hrv_nightly_avg");
  const hrvPrev = avgNum(prevBios, "hrv_nightly_avg");
  const rhrCur = avgNum(curBios, "rhr");
  const rhrPrev = avgNum(prevBios, "rhr");
  const vo2Cur = avgNum(curBios, "vo2_max", 1);
  const vo2Prev = avgNum(prevBios, "vo2_max", 1);
  const stepsCur = avgNum(curBios, "steps");
  const stepsPrev = avgNum(prevBios, "steps");

  const curKm = Number((curActs.reduce((s: number, a: any) => s + Number(a.distance_meters || 0), 0) / 1000).toFixed(1));
  const prevKm = Number((prevActs.reduce((s: number, a: any) => s + Number(a.distance_meters || 0), 0) / 1000).toFixed(1));
  const activeDaysSet = new Set(curActs.map((a: any) => a.start_time_local ? toIstanbulDateStr(a.start_time_local) : "").filter(Boolean));

  const kpis = {
    days_recorded: curBios.length,
    prev_days_recorded: prevBios.length,
    readiness_avg: rCur,
    sleep_avg: slpCur,
    hrv_avg: hrvCur,
    rhr_avg: rhrCur,
    vo2_max_avg: vo2Cur,
    steps_avg: stepsCur,
    workouts_count: curActs.length,
    prev_workouts_count: prevActs.length,
    active_days: activeDaysSet.size,
    total_km: curKm,
    prev_total_km: prevKm,
  };

  const momDeltas = {
    readiness: { current: rCur, previous: rPrev, ...trendDir(rCur, rPrev, 2) },
    sleep: { current: slpCur, previous: slpPrev, ...trendDir(slpCur, slpPrev, 2) },
    hrv: { current: hrvCur, previous: hrvPrev, ...trendDir(hrvCur, hrvPrev, 2) },
    rhr: { current: rhrCur, previous: rhrPrev, ...trendDir(rhrCur, rhrPrev, 1, true) },
    vo2_max: { current: vo2Cur, previous: vo2Prev, ...trendDir(vo2Cur, vo2Prev, 0.5) },
    steps: { current: stepsCur, previous: stepsPrev, ...trendDir(stepsCur, stepsPrev, 500) },
  };

  // Build 30-day Consistency Calendar
  const bioByDate = new Map<string, any>();
  for (const b of curBios) bioByDate.set(b.log_date, b);
  const actsByDate = new Map<string, any[]>();
  for (const a of curActs) {
    const d = a.start_time_local ? toIstanbulDateStr(a.start_time_local) : "";
    if (!d) continue;
    if (!actsByDate.has(d)) actsByDate.set(d, []);
    actsByDate.get(d)!.push(a);
  }

  const consistencyCalendar: any[] = [];
  for (let i = 29; i >= 0; i--) {
    const dStr = shiftDateStr(ist.dateStr, -i);
    const b = bioByDate.get(dStr);
    const dayActs = actsByDate.get(dStr) || [];
    const rs = b?.readiness_score ?? null;
    let level: "peak" | "good" | "moderate" | "low" | "empty" = "empty";
    if (b || dayActs.length > 0) {
      if ((rs != null && rs >= 80) || dayActs.length >= 2) level = "peak";
      else if ((rs != null && rs >= 65) || dayActs.length === 1) level = "good";
      else if (rs != null && rs >= 50) level = "moderate";
      else level = "low";
    }
    consistencyCalendar.push({
      date: dStr,
      day_num: Number(dStr.slice(8, 10)),
      readiness_score: rs,
      sleep_score: b?.sleep_score ?? null,
      steps: b?.steps ?? null,
      workouts_count: dayActs.length,
      workout_names: dayActs.map((x: any) => x.activity_name),
      level,
    });
  }

  const improvingCount = Object.values(momDeltas).filter((x: any) => x.status === "IMPROVING").length;
  const decliningCount = Object.values(momDeltas).filter((x: any) => x.status === "DECLINING").length;
  const fallbackTrajectory = improvingCount > decliningCount ? "Yükselişte" : decliningCount > improvingCount ? "Dikkat Gerektiriyor" : "Dengede";

  const firstName = formatAthleteFirstName(settings?.display_name);
  const prompt = `Sen sporcunun kişisel Performans CEO danışmanısın. Bir CEO şirketinin aylık bilançosunu nasıl incelerse son 30 günü önceki 30 günle kıyaslayıp sade, samimi, jargonsuz Türkçe yönetici brifingi ver.
Son 30 gün KPI'ları: ${JSON.stringify(kpis)}
Aydan Aya (MoM) değişimler: ${JSON.stringify(momDeltas)}
JSON döndür (başka metin ekleme):
{
  "trajectory": "Yükselişte | Dengede | Dikkat Gerektiriyor",
  "verdict_headline": "Tek cümlede 'Neredeyiz? Nereye gidiyoruz?' özeti",
  "where_we_are": "Şu anki fiziksel durum ve istikrar özetin (2 cümle)",
  "where_we_are_going": "Bu gidişat devam ederse gelecek ay nereye varılacağı (1-2 cümle)",
  "biggest_win": "Ayın en büyük başarısı / gelişimi",
  "biggest_risk": "Önümüzdeki en büyük risk veya dikkat edilmesi gereken alan",
  "ceo_actions": ["Önümüzdeki dönem için 1. somut aksiyon", "2. somut aksiyon", "3. somut aksiyon"]
}`;

  const ceoAiRes = await callUserAiJson(
    supabase,
    userId,
    { aiConfig, prevAiError: integration?.ai_last_error || null },
    prompt,
    { temperature: 0.25, maxOutputTokens: 1100, feature: "monthly_report" }
  );
  if (aiConfig.isPersonal && !ceoAiRes.ok && !isAiOff(ceoAiRes.errorCode)) {
    const errMsg = ceoAiRes.errorMessage || "Kişisel YZ anahtarınız yanıt vermedi.";
    if (isCron) throw new Error(errMsg);
    throw Object.assign(new Error(errMsg), { code: "PERSONAL_AI_ERROR", httpStatus: 502 });
  }
  const aiCeo = ceoAiRes.ok && ceoAiRes.data ? { ...ceoAiRes.data, model_used: ceoAiRes.modelUsed } : null;
  const ceoBrief = aiCeo?.verdict_headline
    ? { ...aiCeo, source: aiCeo.model_used || "models/gemini-3.6-flash" }
    : {
        trajectory: fallbackTrajectory,
        verdict_headline: `Son 30 günde ${curActs.length} antrenman (${curKm} km) ve ortalama ${rCur ?? "--"}/100 hazırlık ile ${fallbackTrajectory.toLowerCase()} bir seyir izliyorsun.`,
        where_we_are: `Kayıtlı ${curBios.length} günde ortalama uyku puanın ${slpCur ?? "--"}/100, dinlenik nabzın ${rhrCur ?? "--"} atım/dk ve gece HRV değerin ${hrvCur ?? "--"} ms seviyesinde.`,
        where_we_are_going: prevBios.length > 0
          ? `Önceki döneme göre ${improvingCount} metrikte yükseliş, ${decliningCount} metrikte düşüş görülüyor; uyku düzeni korunduğunda gelecek ay kondisyon artışı sürecektir.`
          : `İlk aylık baz dönemin başarıyla oluştu; sonraki 30 günde önceki dönemle net gelişim kıyaslaması daha da keskinleşecek.`,
        biggest_win: `${activeDaysSet.size} farklı aktif günde toplam ${curActs.length} antrenman ve ${curKm} km mesafe tamamladın.`,
        biggest_risk: decliningCount > 0 || (slpCur != null && slpCur < 75)
          ? "Uyku süresi veya gece stresi toparlanma hızını sınırlayabilir."
          : "Mevcut ritmi bozmadan haftalık dinlenme günlerini korumaya devam et.",
        ceo_actions: [
          "Haftada en az 3 kuvvet + 2–3 açık hava yürüyüşü/koşusu istikrarını koru.",
          "Akşam 22:30 öncesi ekranı bırakarak ortalama uyku puanını 80+ bandına çek.",
          "Yorgunluk sinyali olan günlerde ağır yük yerine düşük nabızlı yürüyüş seç.",
        ],
        source: "LOCAL_DETERMINISTIC",
      };

  const reportPayload = {
    user_id: userId,
    month_key: ist.monthKey,
    kpis,
    mom_deltas: momDeltas,
    ceo_brief: ceoBrief,
    consistency_calendar: consistencyCalendar,
    created_at: new Date().toISOString(),
  };

  await supabase.from("monthly_reports").upsert(reportPayload, { onConflict: "user_id,month_key" });
  await supabase.from("sync_logs").insert({
    user_id: userId,
    job_type: "MONTHLY_CEO",
    status: "OK",
    details: { month_key: ist.monthKey, trajectory: ceoBrief.trajectory, workouts: curActs.length },
  });

  if (sendNotification) {
    await sendUserNotification(supabase, userId, {
      type: "MONTHLY_CEO",
      title: `📈 ${firstName ? `${firstName}, Aylık CEO Raporun` : "Aylık CEO Raporun"} Hazır (${ist.monthKey}) · ${ceoBrief.trajectory}`,
      body: ceoBrief.verdict_headline,
      report_date: ist.dateStr,
      payload: { tab: "weekly", mode: "monthly" },
      push: { title: `📈 Aylık raporun hazır · ${ceoBrief.trajectory}`, line1: ceoBrief.verdict_headline, line2: "Ayrıntılar uygulamada." },
    });
  }

  return reportPayload;
}

function parseIsoBirthDate(raw: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(raw ?? "").trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  const nowYear = new Date().getUTCFullYear();
  if (y < 1920 || y > nowYear - 8) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  const reply = (payload: unknown, status = 200) => jsonResp(payload, status, req);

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

    const action = String(body.action || "gunlukGarminAnalizi");
    const force = Boolean(body.force);
    const ist = getIstanbulNow();
    const authUser = await getAuthenticatedUser(req, supabase);

    if (action === "health") {
      return reply({
        ok: true,
        multi_tenant: true,
        timezone: "Europe/Istanbul",
        local_now: ist,
      });
    }

    if (action === "checkAppUpdate") {
      const [{ data: relCfg }, ghRel] = await Promise.all([
        supabase.from("app_runtime_config").select("*").eq("id", "android_release").maybeSingle(),
        fetchLatestGithubReleaseCached(Boolean(body.force)),
      ]);
      const latestRel = await resolveLatestRelease(supabase, relCfg, ghRel);
      try {
        await announceAppReleaseIfNew(supabase, latestRel);
      } catch (e) {
        console.error("announceAppRelease outer err:", e);
      }
      const repoUrl = relCfg?.obtainium_repo_url || `https://github.com/${GITHUB_RELEASE_REPO}`;
      return reply({
        ok: true,
        latest_version_code: latestRel?.latest_version_code || 0,
        latest_version_name: latestRel?.latest_version_name || null,
        tag_name: latestRel?.tag_name || null,
        min_required_version_code: Number(relCfg?.min_required_version_code || 0),
        min_required_version_name: relCfg?.min_required_version_name || null,
        force_update_message: relCfg?.force_update_message || null,
        release_notes: latestRel?.release_notes || null,
        notify_level: latestRel?.notify_level || "important",
        published_at: latestRel?.published_at || null,
        apk_url: latestRel?.apk_url || `${repoUrl}/releases/latest`,
        release_url: latestRel?.release_url || `${repoUrl}/releases/latest`,
        obtainium_repo_url: repoUrl,
      });
    }

    if (action === "validateInviteCode") {
      const code = String(body.code || "").trim().toUpperCase();
      if (!code || code.length < 4) {
        return reply({ ok: true, valid: false, error: "Geçerli bir davet kodu girin." });
      }
      const { data: inv } = await supabase
        .from("invite_codes")
        .select("id,code,label,max_uses,used_count,allow_system_gemini,default_device_brand,assigned_tier,is_active,expires_at")
        .eq("code", code)
        .maybeSingle();

      if (!inv || !inv.is_active) {
        return reply({ ok: true, valid: false, error: "Davet kodu bulunamadı veya iptal edilmiş." });
      }
      if (inv.expires_at && Date.parse(inv.expires_at) < Date.now()) {
        return reply({ ok: true, valid: false, error: "Davet kodunun süresi dolmuş." });
      }
      if (Number(inv.used_count || 0) >= Number(inv.max_uses || 1)) {
        return reply({ ok: true, valid: false, error: "Bu davet kodunun kullanım limiti dolmuş." });
      }
      return reply({
        ok: true,
        valid: true,
        label: inv.label || null,
        default_device_brand: inv.default_device_brand || "garmin",
        allow_system_gemini: inv.allow_system_gemini !== false,
        assigned_tier: VALID_PLAN_TIERS.has(String(inv.assigned_tier)) ? String(inv.assigned_tier) : "free",
      });
    }

    // v106 — Google ile giriş: oturum var, profil var mı? (profilsiz → istemci "Kaydı tamamla" ekranını açar)
    if (action === "oauthStatus") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const { data: st } = await supabase
        .from("athlete_settings")
        .select("display_name,is_active")
        .eq("user_id", authUser.id)
        .maybeSingle();
      return reply({
        ok: true,
        has_profile: Boolean(st),
        is_active: st ? st.is_active !== false : null,
        display_name: st?.display_name || null,
      });
    }

    // registerUser: e-postaya gelen kod (requestSignupCode) ve şifreyle yeni hesap. completeOAuthSignup (v106): Google ile açılmış oturuma davet koduyla
    // profil açar (aynı alanlar, hesap ve oturum zaten var; şifre yok). Davet kodu isteğe bağlıdır ve paketi belirler.
    if (action === "requestSignupCode") {
      if (!PUBLIC_REGISTRATION_ENABLED) return reply({ ok: false, error: "Yeni kayıt şu an kapalı." }, 403);
      if (body.adult_confirmed !== true) return reply({ ok: false, error: "Pulvenia 18 yaş ve üzeri içindir." }, 403);
      const email = String(body.email || "").trim().toLowerCase();
      if (!SIGNUP_EMAIL_RE.test(email) || email.length > 200) {
        return reply({ ok: false, error: "Geçerli bir e-posta adresi gir." }, 400);
      }
      const ip = signupIp(req);
      if ((ip && !(await signupAllowed(supabase, "code-ip", ip, 20, 60))) || !(await signupAllowed(supabase, "code-email", email, 5, 60))) {
        return reply({ ok: false, error: "Çok fazla kod istendi. Bir saat sonra tekrar dene." }, 429);
      }
      // Kayıtlı adrese de kod gider. Adresin kayıtlı olduğu yalnız kodu giren kişiye söylenir.
      const { error } = await getAuthAnonClient().auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
      if (error) {
        console.error("requestSignupCode:", error.code || error.message);
        if (error.code === "over_email_send_rate_limit") {
          return reply({ ok: false, error: "Yeni kod için bir dakika bekle." }, 429);
        }
        return reply({ ok: false, error: "Kod gönderilemedi. Biraz sonra tekrar dene." }, 502);
      }
      return reply({ ok: true });
    }

    if (action === "registerUser" || action === "completeOAuthSignup") {
      const isOAuth = action === "completeOAuthSignup";
      // VitalArc web ve eski APK yaş beyanı göndermez. O kayıt eskisi gibi yalnız davet koduyla açılır.
      const legacySignup = !("adult_confirmed" in body) && !("email_code" in body);
      if (!legacySignup && (body.adult_confirmed !== true || ageConflicts(body))) {
        return reply({ ok: false, error: "Pulvenia 18 yaş ve üzeri içindir." }, 403);
      }
      if (isOAuth) {
        if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
        const { data: existing } = await supabase.from("athlete_settings").select("user_id").eq("user_id", authUser.id).maybeSingle();
        if (existing) return reply({ ok: true, already: true });
        if (!legacySignup && !authUser.email_confirmed_at) return reply({ ok: false, error: "E-posta adresin doğrulanmamış." }, 403);
      }
      const inviteCode = String(body.invite_code || "").trim().toUpperCase();
      let claimedInvite: any = null;

      if (legacySignup || !PUBLIC_REGISTRATION_ENABLED || inviteCode) {
        if (!inviteCode) {
          return reply({ ok: false, error: "Kayıt olmak için geçerli bir davet kodu gereklidir." }, 403);
        }
        const { data: inv } = await supabase
          .from("invite_codes")
          .select("*")
          .eq("code", inviteCode)
          .maybeSingle();

        if (!inv || !inv.is_active) {
          return reply({ ok: false, error: "Davet kodu geçersiz veya iptal edilmiş." }, 403);
        }
        if (inv.expires_at && Date.parse(inv.expires_at) < Date.now()) {
          return reply({ ok: false, error: "Davet kodunun süresi dolmuş." }, 403);
        }
        if (Number(inv.used_count || 0) >= Number(inv.max_uses || 1)) {
          return reply({ ok: false, error: "Bu davet kodunun kullanım limiti dolmuş." }, 403);
        }

        const { data: updatedInv, error: claimErr } = await supabase
          .from("invite_codes")
          .update({
            used_count: Number(inv.used_count || 0) + 1,
            last_used_at: new Date().toISOString(),
          })
          .eq("id", inv.id)
          .eq("used_count", Number(inv.used_count || 0))
          .eq("is_active", true)
          .select("*")
          .maybeSingle();

        if (claimErr || !updatedInv) {
          return reply({ ok: false, error: "Davet kodu aynı anda kullanıldı veya geçersiz. Lütfen tekrar deneyin." }, 409);
        }
        claimedInvite = updatedInv;
      }

      const releaseInviteClaim = async () => {
        if (!claimedInvite) return;
        try {
          await supabase
            .from("invite_codes")
            .update({ used_count: Math.max(0, Number(claimedInvite.used_count || 1) - 1) })
            .eq("id", claimedInvite.id);
        } catch (_) {}
      };

      const email = isOAuth ? String(authUser?.email || "").trim().toLowerCase() : String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const displayName =
        String(body.display_name || "").trim() ||
        (isOAuth ? String(authUser?.user_metadata?.full_name || authUser?.user_metadata?.name || "").trim() : "") ||
        email.split("@")[0];
      const birthDate = parseIsoBirthDate(body.birth_date);
      // S1 (v89) — Kayıt artık doğum tarihi istemiyor: verilmezse null kalır ("Profilini tamamla" kartı ister).
      const birthYearRaw = birthDate ? Number(birthDate.slice(0, 4)) : body.birth_year ? Number(body.birth_year) : NaN;
      const birthYear = Number.isFinite(birthYearRaw) ? Math.min(2020, Math.max(1920, Math.round(birthYearRaw))) : null;

      const gender = ["female", "male", "other", "unspecified"].includes(String(body.gender))
        ? String(body.gender)
        : "unspecified";
      const focusMode = ["sport", "health", "daily"].includes(String(body.focus_mode))
        ? String(body.focus_mode)
        : "health";
      const deviceBrand = ["garmin", "samsung", "fitbit", "other"].includes(String(body.device_brand))
        ? String(body.device_brand)
        : "garmin";
      const deviceModel = String(body.device_model || "").trim().slice(0, 80) || null;
      const deviceCapabilities = inferDeviceCapabilities(deviceBrand, deviceModel, body.device_capabilities);

      const heightNum = body.height_cm != null && body.height_cm !== "" ? Number(body.height_cm) : null;
      const heightCm = heightNum != null && Number.isFinite(heightNum) && heightNum >= 80 && heightNum <= 250
        ? Number(heightNum.toFixed(1))
        : null;
      const weightNum = body.weight_kg != null && body.weight_kg !== "" ? Number(body.weight_kg) : null;
      const weightKg = weightNum != null && Number.isFinite(weightNum) && weightNum >= 25 && weightNum <= 300
        ? Number(weightNum.toFixed(2))
        : null;

      const cycleLenRaw = body.cycle_length_days != null && body.cycle_length_days !== "" ? Number(body.cycle_length_days) : 28;
      const cycleLen = Number.isFinite(cycleLenRaw) ? Math.min(45, Math.max(18, Math.round(cycleLenRaw))) : 28;
      const periodLenRaw = body.period_length_days != null && body.period_length_days !== "" ? Number(body.period_length_days) : 5;
      const periodLen = Number.isFinite(periodLenRaw) ? Math.min(12, Math.max(2, Math.round(periodLenRaw))) : 5;

      if (!SIGNUP_EMAIL_RE.test(email)) {
        await releaseInviteClaim();
        return reply({ ok: false, error: "Geçerli bir e-posta adresi girin." }, 400);
      }
      if (!isOAuth && password.length < 8) {
        await releaseInviteClaim();
        return reply({ ok: false, error: "Şifre en az 8 karakter olmalıdır." }, 400);
      }

      let newUserId: string;
      if (isOAuth) {
        newUserId = authUser!.id;
      } else if (legacySignup) {
        const { data: created, error: createErr } = await supabase.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { display_name: displayName },
        });
        if (createErr || !created?.user) {
          await releaseInviteClaim();
          const msg = createErr?.message?.toLowerCase().includes("already")
            ? "Bu e-posta adresi zaten kayıtlı. Giriş Yap sekmesini kullanın."
            : createErr?.message || "Hesap oluşturulamadı.";
          return reply({ ok: false, error: msg }, 400);
        }
        newUserId = created.user.id;
      } else {
        if (!(await signupAllowed(supabase, "verify", email, 8, 15))) {
          await releaseInviteClaim();
          return reply({ ok: false, error: "Çok fazla deneme. 15 dakika sonra tekrar dene." }, 429);
        }
        const codeClient = getAuthAnonClient();
        const { data: verified } = await codeClient.auth.verifyOtp({
          email,
          token: String(body.email_code || "").trim(),
          type: "email",
        });
        if (!verified?.user) {
          await releaseInviteClaim();
          return reply({ ok: false, error: "Kod hatalı ya da süresi dolmuş." }, 400);
        }
        await codeClient.auth.signOut({ scope: "local" }).catch(() => {});
        newUserId = verified.user.id;
        const { data: existing, error: existingErr } = await supabase.from("athlete_settings").select("user_id").eq("user_id", newUserId).maybeSingle();
        if (existing || existingErr) {
          await releaseInviteClaim();
          return existing
            ? reply({ ok: false, code: "ALREADY_REGISTERED", error: "Bu e-posta zaten kayıtlı. Giriş ekranından gir." }, 409)
            : reply({ ok: false, error: "Hesap oluşturulamadı. Yeni kod isteyip tekrar dene." }, 500);
        }
      }
      const signupAddr = signupIp(req);
      if (!legacySignup && signupAddr && !(await signupAllowed(supabase, "account-ip", signupAddr, 10, 1440))) {
        await releaseInviteClaim();
        return reply({ ok: false, error: "Bu ağdan bugün çok fazla hesap açıldı. Yarın tekrar dene." }, 429);
      }
      if (!isOAuth && !legacySignup) {
        const { error: passErr } = await supabase.auth.admin.updateUserById(newUserId, {
          password,
          user_metadata: { display_name: displayName },
        });
        if (passErr) {
          await releaseInviteClaim();
          return reply({ ok: false, error: "Şifren kaydedilemedi. Daha güçlü bir şifre seçip yeni kod iste." }, 400);
        }
      }
      const initWeatherCache = deviceModel
        ? { garmin_device: { name: deviceModel, brand: deviceBrand, source: "user_settings" } }
        : null;

      const assignedTier = VALID_PLAN_TIERS.has(String(claimedInvite?.assigned_tier))
        ? String(claimedInvite.assigned_tier)
        : "free";

      const { error: settingsInsErr } = await supabase.from("athlete_settings").insert({
        user_id: newUserId,
        display_name: displayName,
        ...(birthYear != null ? { birth_year: birthYear } : {}),
        birth_date: birthDate,
        gender,
        show_gender_badge: true,
        show_zodiac_badge: true,
        height_cm: heightCm,
        weight_kg: weightKg,
        focus_mode: focusMode,
        device_brand: deviceBrand,
        device_model: deviceModel,
        device_capabilities: deviceCapabilities,
        adaptive_baselines: true,
        onboarding_completed: true,
        cycle_length_days: cycleLen,
        period_length_days: periodLen,
        base_rhr: 60,
        rhr_warn_threshold: 67,
        rhr_extreme_threshold: 73,
        base_hrv_min: 45,
        base_hrv_max: 75,
        hrv_warn_threshold: 35,
        hrv_extreme_threshold: 28,
        weekly_routine: {},
        location_source: "DEFAULT",
        role: "user",
        is_active: true,
        plan_tier: assignedTier,
        // Yeni hesap izni uygulamada verene kadar yapay zekâ kapalıdır.
        ...(legacySignup ? {} : { adult_confirmed: true, ai_consent: false }),
        ...(initWeatherCache ? { weather_cache: initWeatherCache } : {}),
      });
      if (settingsInsErr && (isOAuth || !legacySignup)) {
        await releaseInviteClaim();
        return reply({ ok: false, error: `Profil oluşturulamadı: ${settingsInsErr.message}` }, 500);
      }

      const allowSysGemini = claimedInvite ? claimedInvite.allow_system_gemini !== false : true;
      const providerVal = deviceBrand === "garmin" ? "garmin" : "health_connect";
      await supabase.from("user_integrations").insert({
        user_id: newUserId,
        use_owner_default: false,
        provider: providerVal,
        allow_system_gemini: allowSysGemini,
        garmin_api_base_url: DEFAULT_GARMIN_BASE,
        connection_status: "NOT_CONFIGURED",
      });

      const regGarminKey = String(body.garmin_api_key || "").trim();
      let garminConnectionStatus = "NOT_CONFIGURED";
      if (regGarminKey && deviceBrand === "garmin") {
        try {
          await saveUserIntegrationKeys(supabase, newUserId, {
            garminKey: regGarminKey,
            updateGarmin: true,
            geminiKey: null,
            updateGemini: false,
          });
          const bearer = await exchangeGarminBearerToken(DEFAULT_GARMIN_BASE, regGarminKey, {
            supabase,
            userId: newUserId,
            forceRefresh: true,
          });
          const testRes = await fetch(`${DEFAULT_GARMIN_BASE}/usersummary-service/usersummary/daily?calendarDate=${ist.dateStr}`, {
            headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
            signal: AbortSignal.timeout(9000),
          });
          garminConnectionStatus = testRes.ok ? "CONNECTED" : "ERROR";
          await supabase
            .from("user_integrations")
            .update({
              connection_status: garminConnectionStatus,
              last_error: testRes.ok ? null : `Garmin API HTTP ${testRes.status}`,
              last_tested_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", newUserId);
        } catch (gErr) {
          garminConnectionStatus = "ERROR";
          await supabase
            .from("user_integrations")
            .update({
              connection_status: "ERROR",
              last_error: String(gErr).slice(0, 220),
              last_tested_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", newUserId);
        }
      }

      if (gender === "female" && /^\d{4}-\d{2}-\d{2}$/.test(String(body.cycle_start_date || "").trim())) {
        try {
          await supabase.from("menstrual_cycles").upsert(
            {
              user_id: newUserId,
              start_date: String(body.cycle_start_date).trim(),
              source: "manual",
            },
            { onConflict: "user_id,start_date" }
          );
        } catch (_) {}
      }

      if (weightKg != null) {
        try {
          const bmiVal = heightCm ? Number((weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)) : null;
          await supabase.from("body_composition").insert({
            user_id: newUserId,
            measured_at: new Date().toISOString(),
            weight_kg: weightKg,
            bmi: bmiVal,
            source: "manual",
          });
        } catch (_) {}
      }

      // v166 — Yeni üyeye Pro deneme (davetle zaten Pro atanmadıysa).
      let trialInfo: { ok: boolean; trial_ends_at?: string; code?: string } = { ok: false };
      if (assignedTier !== "pro") {
        try {
          trialInfo = await grantProTrial(supabase, newUserId, email);
        } catch (_) {}
      }

      if (isOAuth) {
        return reply({
          ok: true,
          trial_started: Boolean(trialInfo.ok),
          trial_ends_at: trialInfo.ok ? trialInfo.trial_ends_at : null,
          user: { id: newUserId, email, display_name: displayName },
        });
      }

      const authClient = getAuthAnonClient();
      const { data: signData, error: signErr } = await authClient.auth.signInWithPassword({ email, password });
      if (signErr || !signData?.session) {
        return reply({ ok: false, error: signErr?.message || "Oturum başlatılamadı." }, 500);
      }

      return reply({
        ok: true,
        authenticated: true,
        garmin_connection_status: garminConnectionStatus,
        trial_started: Boolean(trialInfo.ok),
        trial_ends_at: trialInfo.ok ? trialInfo.trial_ends_at : null,
        session: signData.session,
        user: { id: newUserId, email, display_name: displayName },
      });
    }

    if (action === "loginUser" || action === "verifyAppLogin") {
      const identifier = String(body.identifier || body.email || body.username || "").trim();
      const password = String(body.password || "");
      if (!identifier || !password) {
        return reply({ ok: false, error: "Kullanıcı adı/e-posta ve şifre gereklidir." }, 400);
      }

      let loginEmail = identifier.toLowerCase();
      if (!loginEmail.includes("@")) {
        if (loginEmail === "ali") {
          loginEmail = OWNER_EMAIL;
        } else {
          return reply({ ok: false, error: "E-posta adresinizle giriş yapın (örn. ad@domain.com)." }, 401);
        }
      }

      // Denetim G-03 — 15 dk'da 10 hatalı deneme → 15 dk kilit (hesap var/yok ayırt edilmez; DB hatasında giriş engellenmez).
      const attemptKey = await sha256Hex(`vitalarc-login:${loginEmail}`);
      const lockedMsg = "Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.";
      try {
        const { data: lockRow } = await supabase.from("login_attempts").select("locked_until").eq("key_hash", attemptKey).maybeSingle();
        if (lockRow?.locked_until && Date.parse(lockRow.locked_until) > Date.now()) {
          return reply({ ok: false, authenticated: false, error: lockedMsg }, 429);
        }
      } catch (_) { /* sayaç okunamazsa giriş normal sürer */ }

      const authClient = getAuthAnonClient();
      const signRes = await authClient.auth.signInWithPassword({ email: loginEmail, password });

      if (signRes.error || !signRes.data?.session) {
        let lockedNow = false;
        try {
          const { data: lockedUntil } = await supabase.rpc("login_attempt_fail", { p_key: attemptKey });
          lockedNow = Boolean(lockedUntil);
        } catch (_) { /* sayaç yazılamazsa yalnız hata döner */ }
        return reply({ ok: false, authenticated: false, error: lockedNow ? lockedMsg : "E-posta/kullanıcı adı veya şifre hatalı." }, lockedNow ? 429 : 401);
      }
      try { await supabase.from("login_attempts").delete().eq("key_hash", attemptKey); } catch (_) { /* önemsiz */ }

      const signedUser = signRes.data.user;
      const { settings } = await ensureUserSettingsAndIntegration(supabase, signedUser);
      if (!settings) {
        return reply({ ok: false, authenticated: false, code: "PROFILE_REQUIRED", error: "Bu hesabın profili yok. Yöneticine başvur." }, 403);
      }
      if (settings?.is_active === false) {
        return reply({ ok: false, authenticated: false, error: "Hesabınız yönetici tarafından pasife alınmıştır." }, 403);
      }
      return reply({
        ok: true,
        authenticated: true,
        session: signRes.data.session,
        user: {
          id: signedUser.id,
          email: signedUser.email,
          display_name: settings?.display_name || signedUser.user_metadata?.display_name || "Sporcu",
        },
      });
    }

    // v141 — Şifremi unuttum: kullanıcı talep eder → yöneticilere bildirim gider.
    // Hesap varlığı sızdırılmasın diye yanıt her durumda aynıdır.
    if (action === "requestPasswordReset") {
      const genericOk = {
        ok: true,
        message: "Talebin alındı. Hesabın varsa yönetici sana 6 haneli bir sıfırlama kodu iletecek.",
      };
      let email = String(body.identifier || body.email || "").trim().toLowerCase().slice(0, 200);
      if (email === "ali") email = OWNER_EMAIL;
      if (!email.includes("@")) {
        return reply({ ok: false, error: "Hesabına kayıtlı e-posta adresini gir." }, 400);
      }
      const target = await findAuthUserByEmail(supabase, email);
      if (!target) return reply(genericOk);
      const { data: tSet } = await supabase
        .from("athlete_settings")
        .select("display_name,is_active")
        .eq("user_id", target.id)
        .maybeSingle();
      if (tSet?.is_active === false) return reply(genericOk);
      const sinceIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
      const { data: recent } = await supabase
        .from("password_reset_requests")
        .select("id,status,requested_at")
        .eq("user_id", target.id)
        .gte("requested_at", sinceIso)
        .order("requested_at", { ascending: false });
      const open = (recent || []).find((r: any) => r.status === "pending" || r.status === "code_issued");
      if (open || (recent || []).length >= 3) return reply(genericOk);
      const { data: reqRow, error: reqErr } = await supabase
        .from("password_reset_requests")
        .insert({ user_id: target.id, status: "pending" })
        .select("id")
        .single();
      if (reqErr || !reqRow) {
        console.error("requestPasswordReset insert err:", reqErr);
        return reply(genericOk);
      }
      const who = String(tSet?.display_name || target.email || "Bir kullanıcı");
      const adminIds = await listAdminUserIds(supabase);
      await Promise.allSettled(
        adminIds.map((aid) =>
          sendUserNotification(supabase, aid, {
            type: "ADMIN_ALERT",
            title: "Şifre sıfırlama talebi",
            body: `${who} (${target.email}) şifresini unuttuğunu bildirdi.\nYönetim → Kullanıcılar'dan tek kullanımlık kod üretip kullanıcıya iletebilirsin.`,
            payload: { tab: "admin", kind: "password_reset", request_id: reqRow.id },
            channel: "reminders",
            color: "#D4943A",
            extra_data: { tab: "admin" },
          })
        )
      );
      return reply(genericOk);
    }

    // v141 — Kullanıcı yöneticiden aldığı kodla yeni şifresini belirler.
    if (action === "redeemPasswordReset") {
      let email = String(body.identifier || body.email || "").trim().toLowerCase().slice(0, 200);
      if (email === "ali") email = OWNER_EMAIL;
      const code = String(body.code || "").replace(/\D/g, "");
      const newPassword = String(body.new_password || "");
      const badCode = { ok: false, error: "Kod geçersiz veya süresi dolmuş. Gerekirse yeni talep oluştur." };
      if (!email.includes("@") || code.length !== 6) return reply(badCode, 400);
      if (newPassword.length < 8 || newPassword.length > 72) {
        return reply({ ok: false, error: "Yeni şifre 8–72 karakter olmalı." }, 400);
      }
      const target = await findAuthUserByEmail(supabase, email);
      if (!target) return reply(badCode, 400);
      const { data: rows } = await supabase
        .from("password_reset_requests")
        .select("*")
        .eq("user_id", target.id)
        .eq("status", "code_issued")
        .order("issued_at", { ascending: false })
        .limit(1);
      const rr = rows?.[0];
      if (!rr || !rr.code_hash) return reply(badCode, 400);
      if (!rr.code_expires_at || new Date(rr.code_expires_at).getTime() < Date.now()) {
        await supabase.from("password_reset_requests").update({ status: "expired" }).eq("id", rr.id);
        return reply(badCode, 400);
      }
      if (Number(rr.attempts || 0) >= PW_RESET_MAX_ATTEMPTS) {
        await supabase.from("password_reset_requests").update({ status: "locked" }).eq("id", rr.id);
        return reply({ ok: false, error: "Çok fazla hatalı deneme. Yeni bir talep oluştur." }, 429);
      }
      const hash = await sha256Hex(`${rr.id}:${code}`);
      if (!constantTimeEq(hash, String(rr.code_hash))) {
        const attempts = Number(rr.attempts || 0) + 1;
        await supabase
          .from("password_reset_requests")
          .update({ attempts, ...(attempts >= PW_RESET_MAX_ATTEMPTS ? { status: "locked" } : {}) })
          .eq("id", rr.id);
        const left = PW_RESET_MAX_ATTEMPTS - attempts;
        return reply({ ok: false, error: left > 0 ? `Kod hatalı. ${left} deneme hakkın kaldı.` : "Çok fazla hatalı deneme. Yeni bir talep oluştur." }, 400);
      }
      // Tek kullanımlık: önce kodu tüket, sonra şifreyi değiştir.
      const { data: consumed } = await supabase
        .from("password_reset_requests")
        .update({ status: "used", used_at: new Date().toISOString() })
        .eq("id", rr.id)
        .eq("status", "code_issued")
        .select("id");
      if (!consumed || consumed.length === 0) return reply(badCode, 400);
      const { error: pwErr } = await supabase.auth.admin.updateUserById(target.id, { password: newPassword });
      if (pwErr) {
        console.error("redeemPasswordReset updateUserById err:", pwErr);
        return reply({ ok: false, error: "Şifre güncellenemedi. Daha güçlü bir şifre deneyip yeni talep oluştur." }, 400);
      }
      // Cihazlardaki arka plan/bildirim anahtarlarını geçersiz kıl (yeniden girişte yenilenir).
      const { data: verRow } = await supabase.from("athlete_settings").select("notif_token_version").eq("user_id", target.id).maybeSingle();
      await supabase
        .from("athlete_settings")
        .update({ notif_token_version: Number(verRow?.notif_token_version ?? 1) + 1 })
        .eq("user_id", target.id);
      await supabase.from("sync_logs").insert({ user_id: target.id, job_type: "PASSWORD_RESET", status: "OK", details: { request_id: rr.id } });
      return reply({ ok: true, message: "Şifren güncellendi. Yeni şifrenle giriş yapabilirsin." });
    }

    if (action === "challengeTick") {
      if (authUser || !(await verifyCronSecret(req, supabase))) {
        return reply({ ok: false, error: "Yetkisiz cron çağrısı." }, 401);
      }
      return reply(await challengeTick(supabase, { force: typeof body?.force === "string" ? body.force : undefined }));
    }

    // v107 — Mücadele tezahüratı: 👏 alkış / 🔥 dürt (aynı kişiye günde bir; doğrulama SQL'de).
    if (action === "challengeCheer") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const kind = body?.kind === "poke" ? "poke" : "clap";
      const { data: rec, error: cErr } = await supabase.rpc("challenge_cheer_record", {
        p_from: authUser.id,
        p_group: String(body?.group_id || ""),
        p_ref: String(body?.member_ref || ""),
        p_kind: kind,
      });
      if (cErr) return reply({ ok: false, error: String(cErr.message || cErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
      const row = Array.isArray(rec) ? rec[0] : rec;
      if (!row?.to_user) return reply({ ok: false, error: "Üye bulunamadı." }, 400);
      // v372 — Dürtülen kişinin telefonunda "Geri dürt" düğmesi için gönderenin üye referansı.
      let fromRef = "";
      if (kind === "poke") {
        const { data: fm } = await supabase.from("challenge_members").select("member_ref")
          .eq("group_id", String(body?.group_id || "")).eq("user_id", authUser.id).maybeSingle();
        fromRef = fm?.member_ref ? String(fm.member_ref) : "";
      }
      // v140 — Tezahürat SQL'de kaydedildi; bildirim (≈10 sorgu + FCM) yanıtı bekletmesin diye yanıttan sonra gider.
      const cheerTask = sendUserNotification(supabase, row.to_user, {
        type: "CHALLENGE",
        title: kind === "poke" ? `🔥 ${row.from_name} seni dürttü` : `👏 ${row.from_name} seni alkışladı`,
        body: kind === "poke"
          ? `${row.group_name}: "Yetiş bakalım!" Bir yürüyüşe ne dersin?`
          : `${row.group_name}: bu haftaki adımların için tebrik etti.`,
        report_date: challengeIstNow().today,
        // v382 — from_name: gruptaki görünen ad; gizli önizlemede de kimin dürttüğü görünür.
        payload: { kind: "challenge_cheer", cheer: kind, tab: "challenge", group_id: String(body?.group_id || ""), from_name: row.from_name },
        color: "#d4943a",
        merge: { key: "challenge_day", mode: "digest" },
        ...(fromRef ? { extra_data: { cheer_ref: fromRef, cheer_kind: "poke", group_id: String(body?.group_id || "") } } : {}),
      }).catch((e: any) => console.error("challenge cheer notify failed", e));
      const cheerRt = (globalThis as any).EdgeRuntime;
      if (cheerRt && typeof cheerRt.waitUntil === "function") cheerRt.waitUntil(cheerTask);
      else await cheerTask;
      return reply({ ok: true });
    }

    // v108 — Mücadele haftalık hedefi: yalnız kurucu, haftada en fazla 2 kez (SQL doğrular); diğer üyelere bildirim.
    if (action === "challengeSetGoal") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const { data: rec, error: gErr } = await supabase.rpc("challenge_goal_change_record", {
        p_owner: authUser.id,
        p_group: String(body?.group_id || ""),
        p_goal: Math.round(Number(body?.goal) || 0),
      });
      if (gErr) return reply({ ok: false, error: String(gErr.message || gErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
      const row = Array.isArray(rec) ? rec[0] : rec;
      if (!row) return reply({ ok: false, error: "Grup bulunamadı." }, 400);
      const nf = (n: number) => Number(n || 0).toLocaleString("tr-TR");
      const users: string[] = Array.isArray(row.notify_users) ? row.notify_users : [];
      await Promise.allSettled(users.map((uid) => sendUserNotification(supabase, uid, {
        type: "CHALLENGE",
        title: `🎯 ${row.owner_name} haftalık hedefi ${nf(row.new_goal)} yaptı`,
        body: `${row.group_name}: hedef ${nf(row.old_goal)} → ${nf(row.new_goal)} adım. Pistteki tur buna göre.`,
        report_date: challengeIstNow().today,
        payload: { kind: "challenge_goal", tab: "challenge", group_id: String(body?.group_id || "") },
        color: "#d4943a",
      })));
      return reply({ ok: true, goal: row.new_goal, changes_left: row.changes_left, notified: users.length });
    }

    // Mücadele Model A — Kurucu yeni tur (rövanş) başlatır; üyelere bildirim gider.
    if (action === "challengeStartRound") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const groupId = String(body?.group_id || "");
      const durationDays = Number(body?.duration_days) || 7;
      const mode = body?.mode === "first_to_goal" ? "first_to_goal" : "most_steps";
      const goalVal = Math.round(Number(body?.goal) || 70000);
      // Süresi dolmuş ama henüz kapanmamış tur önce burada kapanır; yoksa SQL sessizce kapatır ve 09:00 işi sonuç bildirimini atlar.
      const { data: cur } = await supabase.from("challenge_groups").select("round_status, round_end").eq("id", groupId).maybeSingle();
      if (cur?.round_status === "active" && challengeIstNow().today > String(cur.round_end || "")) {
        const { data: fin, error: fErr } = await supabase.rpc("challenge_finish_round_record", { p_group: groupId, p_owner: authUser.id });
        if (fErr) return reply({ ok: false, error: String(fErr.message || fErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
        await sendChallengeEndNotifications(supabase, groupId, fin || []);
      }
      const { data: rec, error: sErr } = await supabase.rpc("challenge_start_round_record", {
        p_owner: authUser.id,
        p_group: groupId,
        p_duration_days: durationDays,
        p_mode: mode,
        p_goal: goalVal,
      });
      if (sErr) return reply({ ok: false, error: String(sErr.message || sErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
      const row = Array.isArray(rec) ? rec[0] : rec;
      if (!row) return reply({ ok: false, error: "Grup bulunamadı." }, 400);
      const nf = (n: number) => Number(n || 0).toLocaleString("tr-TR");
      const durTxt = durationDays === 3 ? "3 gün" : durationDays === 14 ? "2 hafta" : "1 hafta";
      const modeTxt = mode === "first_to_goal" ? "Hedefe ilk ulaşan" : "En çok adım";
      const users: string[] = Array.isArray(row.notify_users) ? row.notify_users : [];
      await Promise.allSettled(users.map((uid) => sendUserNotification(supabase, uid, {
        type: "CHALLENGE",
        title: `🏁 ${row.owner_name} yeni mücadele başlattı`,
        body: `${row.group_name}: ${durTxt} · ${modeTxt} (${nf(row.goal_steps)} adım). Katılmak istemezsen bu turu pas geçebilirsin.`,
        report_date: String(row.round_start || challengeIstNow().today),
        payload: { kind: "challenge_round_start", tab: "challenge", group_id: groupId, round_no: row.round_no },
        color: "#d4943a",
      })));
      return reply({ ok: true, round_no: row.round_no, round_start: row.round_start, round_end: row.round_end, notified: users.length });
    }

    // Mücadele Model A — Kurucu mevcut turu erken bitirir.
    if (action === "challengeEndRound") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const groupId = String(body?.group_id || "");
      const { data: rec, error: fErr } = await supabase.rpc("challenge_finish_round_record", {
        p_group: groupId,
        p_owner: authUser.id,
      });
      if (fErr) return reply({ ok: false, error: String(fErr.message || fErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
      const notified = await sendChallengeEndNotifications(supabase, groupId, rec || []);
      return reply({ ok: true, notified });
    }

    // Mücadele Adım 2 — Üye biten turda kurucudan yeni tur ister (günde en fazla 1 kez).
    if (action === "challengeRequestRematch") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const groupId = String(body?.group_id || "");
      const { data: rec, error: rqErr } = await supabase.rpc("challenge_request_rematch_record", {
        p_user: authUser.id,
        p_group: groupId,
      });
      if (rqErr) return reply({ ok: false, error: String(rqErr.message || rqErr).replace(/^.*?ERROR:\s*/i, "") }, 400);
      const row = Array.isArray(rec) ? rec[0] : rec;
      if (!row?.owner_id) return reply({ ok: false, error: "Grup bulunamadı." }, 400);
      await sendUserNotification(supabase, row.owner_id, {
        type: "CHALLENGE",
        title: `🏁 ${row.requester_name} yeni tur istiyor`,
        body: `${row.group_name}: biten turun ardından yeni mücadele başlatmanı bekliyor.`,
        report_date: challengeIstNow().today,
        payload: {
          kind: "challenge_rematch_req",
          tab: "challenge",
          group_id: groupId,
          round_no: row.round_no,
          from_name: row.requester_name,
        },
        color: "#d4943a",
      });
      return reply({ ok: true });
    }

    if (action === "purgeDeletedAccounts") {
      if (authUser || !(await verifyCronSecret(req, supabase))) {
        return reply({ ok: false, error: "Yetkisiz cron çağrısı." }, 401);
      }
      return reply(await purgeDeletedAccounts(supabase));
    }

    // Determine target users: authenticated user OR cron batch
    const cronBatchActions = new Set([
      "gunlukGarminAnalizi",
      "dokumaniSessizGuncelle",
      "yeniAntrenmanKontrol",
      "haftalikStratejiBulteni",
      "aylikCeoRaporu",
      "garminSyncProbe",
    ]);

    let hcTokenUser: { id: string } | null = null;
    if (!authUser) {
      if (action === "ingestHealthConnect" || action === "reportBackgroundLocation") {
        const hcTok = String(req.headers.get("x-hc-sync-token") || "").trim();
        const hcUid = hcTok ? await verifyHcSyncToken(supabase, hcTok) : null;
        if (!hcUid) {
          return reply({ ok: false, error: "Geçersiz veya süresi dolmuş cihaz arka plan anahtarı." }, 401);
        }
        hcTokenUser = { id: hcUid };
      } else {
        if (!cronBatchActions.has(action)) {
          return reply({ ok: false, error: "Bu işlem için giriş yapmanız gerekiyor." }, 401);
        }
        const cronAllowed = await verifyCronSecret(req, supabase);
        if (!cronAllowed) {
          return reply({ ok: false, error: "Yetkisiz cron çağrısı." }, 401);
        }

        // Uyarlanabilir yoklama: cron 2 dk'da bir çağırır; gece (00:00–07:30) yalnız 6 dk'da bir çalışır.
        if (action === "garminSyncProbe" && (ist.hour < 7 || (ist.hour === 7 && ist.minute < 30)) && ist.minute % 6 !== 0) {
          return reply({ ok: true, cron_batch: true, action, skipped: "night_cadence" });
        }

        // Cron fan-out over all users (force disabled on cron calls)
        const cronForce = false;
        const { data: allSettings } = await supabase.from("athlete_settings").select("*").not("user_id", "is", null);
        const allInts = await getUserIntegrationSecrets(supabase, null);
        const intMap = new Map<string, any>();
        for (const item of allInts || []) intMap.set(item.user_id, item);

        // garminSyncProbe: kullanıcı başına son cihaz yükleme / son otomatik tam analiz zamanları
        const syncStateMap = new Map<string, { device: number; full: number }>();
        const probeStats = { probed: 0, full_runs: 0, skipped_no_change: 0, workouts_notified: 0, steps_catch_up: 0 };
        if (action === "garminSyncProbe") {
          const { data: syncRows } = await supabase
            .from("user_integrations")
            .select("user_id,garmin_last_device_sync_at,auto_sync_last_full_at");
          for (const row of syncRows || []) {
            const dev = row?.garmin_last_device_sync_at ? Date.parse(row.garmin_last_device_sync_at) : NaN;
            const full = row?.auto_sync_last_full_at ? Date.parse(row.auto_sync_last_full_at) : NaN;
            syncStateMap.set(row.user_id, { device: Number.isFinite(dev) ? dev : 0, full: Number.isFinite(full) ? full : 0 });
          }
        }

        let processed = 0;
        let okCount = 0;
        let errorCount = 0;
        for (const s of allSettings || []) {
          if (s.is_active === false) continue;
          if (s.deletion_requested_at) continue; // v103 — silinmeyi bekleyen hesap kapalıdır
          const uid = s.user_id;
          const integ = intMap.get(uid) || null;
          const { garminKey: userGarminKey, geminiKey: userGeminiKey, allowSystemGemini: userAllowSys, provider: userProvider } = resolveGarminCredentials(integ);
          const isHcConnected = userProvider === "health_connect" && integ?.connection_status === "CONNECTED";
          if (!userGarminKey && !isHcConnected && (action === "gunlukGarminAnalizi" || action === "dokumaniSessizGuncelle" || action === "yeniAntrenmanKontrol" || action === "garminSyncProbe")) {
            continue;
          }
          processed++;
          try {
            if (action === "gunlukGarminAnalizi" || action === "dokumaniSessizGuncelle") {
              await runDailyAnalysisForUser(supabase, uid, s, integ, ist, {
                isSilent: action === "dokumaniSessizGuncelle",
                force: cronForce,
                isCron: true,
              });
              okCount++;
            } else if (action === "yeniAntrenmanKontrol") {
              if (userProvider === "garmin" && userGarminKey) {
                await syncFromGarminForUser(supabase, uid, ist.dateStr, s, integ, { onlyActivities: true });
              }
              await notifyNewWorkoutsForUser(supabase, uid, s, userGeminiKey, userAllowSys, integ);
              okCount++;
            } else if (action === "garminSyncProbe") {
              // "Değişince senkronla": tek istekle saatin son yükleme zamanını yokla, yalnızca yeni veri varsa tam senkron yap.
              const nowMs = Date.now();
              const st = syncStateMap.get(uid) || { device: 0, full: 0 };
              const inNight = ist.hour < 7 || (ist.hour === 7 && ist.minute < 30);
              const morningPending = s?.last_daily_report_date !== ist.dateStr && ist.hour < 14;
              const isGarmin = userProvider === "garmin" && Boolean(userGarminKey);
              const sinceFullMin = st.full ? (nowMs - st.full) / 60000 : Infinity;
              let runFull = false;
              let runActs = false;
              let trigger = "";
              let probeDevIso: string | null = null;
              let catchUpDays: string[] = [];

              if (isGarmin) {
                const probe: any = await syncFromGarminForUser(supabase, uid, ist.dateStr, s, integ, { probeOnly: true });
                probeStats.probed++;
                const probeOk = probe?.probe_status === 200;
                probeDevIso = probe?.last_device_sync_at || null;
                const devMs = probeDevIso ? Date.parse(probeDevIso) : NaN;
                const hasNewUpload = Number.isFinite(devMs) && devMs > st.device;
                if (hasNewUpload) {
                  // Önceki yüklemeden bu yana kapanan günler (en çok 3) ve öğleye kadar dün: gece yarısından sonra
                  // Garmin'e ulaşan adımlar o güne yazılır (yalnız artış).
                  const dayAgo = (n: number) => new Date(Date.parse(`${ist.dateStr}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
                  const prevDay = st.device ? new Date(st.device + 3 * 3600000).toISOString().slice(0, 10) : dayAgo(1);
                  for (let n = 3; n >= 1; n--) {
                    const d = dayAgo(n);
                    if (d >= prevDay || (n === 1 && ist.hour < 12)) catchUpDays.push(d);
                  }
                }
                if (inNight) {
                  runActs = hasNewUpload; // Gece: yalnızca antrenman listesi, analiz yok
                } else if (hasNewUpload) {
                  runFull = true;
                  trigger = "device_sync";
                } else if (!probeOk && sinceFullMin >= 30) {
                  runFull = true;
                  trigger = "probe_failed";
                } else if (sinceFullMin >= (morningPending ? 30 : 180)) {
                  runFull = true;
                  trigger = morningPending ? "morning_safety" : "safety_net";
                }
              } else if (isHcConnected && !inNight && sinceFullMin >= 30) {
                runFull = true; // Health Connect verisi uygulamadan itilir; analiz eski 30 dk ritminde kalır
                trigger = "hc_interval";
              }

              if (runFull || runActs) {
                await supabase
                  .from("user_integrations")
                  .update({
                    ...(probeDevIso ? { garmin_last_device_sync_at: probeDevIso } : {}),
                    ...(runFull ? { auto_sync_last_full_at: new Date().toISOString() } : {}),
                  })
                  .eq("user_id", uid);
              }
              if (runFull) {
                await runDailyAnalysisForUser(supabase, uid, s, integ, ist, {
                  isSilent: true,
                  force: cronForce,
                  isCron: true,
                  trigger,
                });
                probeStats.full_runs++;
              } else if (runActs) {
                await syncFromGarminForUser(supabase, uid, ist.dateStr, s, integ, { onlyActivities: true });
              } else {
                probeStats.skipped_no_change++;
              }
              if (catchUpDays.length) {
                const cu: any = await syncFromGarminForUser(supabase, uid, ist.dateStr, s, integ, { stepsCatchUpDays: catchUpDays });
                probeStats.steps_catch_up += cu?.steps_catch_up || 0;
              }
              // Uygulama içi manuel senkronla gelen antrenmanlar da yakalansın diye her yoklamada (yalnızca DB sorgusu)
              probeStats.workouts_notified += await notifyNewWorkoutsForUser(supabase, uid, s, userGeminiKey, userAllowSys, integ);
              okCount++;
          } else if (action === "haftalikStratejiBulteni") {
            if (!hasPlanTier(resolveEffectiveTier(s, uid), "pro")) continue;
            await generateWeeklyStrategyForUser(supabase, uid, s, integ, ist, true, true);
            okCount++;
          } else if (action === "aylikCeoRaporu") {
            if (!hasPlanTier(resolveEffectiveTier(s, uid), "pro")) continue;
            await generateMonthlyCeoReportForUser(supabase, uid, s, integ, ist, true, true);
            okCount++;
          }
        } catch (err) {
          errorCount++;
          console.error("cron_batch err:", uid, err);
        }
      }

      return reply({
        ok: true,
        cron_batch: true,
        action,
        processed,
        ok_count: okCount,
        error_count: errorCount,
        ...(action === "garminSyncProbe" ? { probe: probeStats } : {}),
      });
      }
    }

    // Authenticated single-user scope below
    const effectiveUser = authUser || hcTokenUser!;
    if (!authUser && action !== "ingestHealthConnect" && action !== "reportBackgroundLocation") {
      return reply({ ok: false, error: "Bu işlem için oturum açmanız gerekiyor." }, 401);
    }
    const userId = effectiveUser.id;
    const { settings, integration } = await ensureUserSettingsAndIntegration(supabase, effectiveUser);
    if (!settings) {
      return reply({ ok: false, code: "PROFILE_REQUIRED", error: "Kaydını tamamlaman gerekiyor (davet kodu)." }, 403);
    }
    if (settings?.is_active === false) {
      return reply({ ok: false, error: "Hesabınız yönetici tarafından pasife alınmıştır." }, 403);
    }
    // v103 — Silinmeyi bekleyen hesap kapalıdır: yalnız iptal (ve durum okuma) yapılabilir.
    if (settings?.deletion_requested_at && !["cancelAccountDeletion", "getIntegrationStatus"].includes(action)) {
      return reply(
        {
          ok: false,
          deletion_pending: true,
          deletion_requested_at: settings.deletion_requested_at,
          error: "Hesabın silinmek üzere. Kullanmaya devam etmek için silmeyi iptal et.",
        },
        423
      );
    }

    if (action === "requestAccountDeletion") {
      const confirmWord = String(body.confirm || "").trim().toLocaleUpperCase("tr-TR");
      if (confirmWord !== "SİL") return reply({ ok: false, error: "Onaylamak için kutuya SİL yaz." }, 400);
      if (await isAdminUser(supabase, authUser)) {
        return reply({ ok: false, error: "Yönetici hesabı uygulamadan silinemez." }, 403);
      }
      const password = String(body.password || "");
      const email = String(authUser?.email || "");
      const hasPassword = (authUser?.identities || []).some((i: any) => i?.provider === "email");
      if (hasPassword) {
        if (!password || !email) return reply({ ok: false, error: "Şifreni gir." }, 400);
        const check = await getAuthAnonClient().auth.signInWithPassword({ email, password });
        if (check.error || check.data?.user?.id !== userId) {
          return reply({ ok: false, error: "Şifre hatalı." }, 401);
        }
      } else {
        // v106 — Yalnız Google ile giren hesap: şifre yerine son 15 dakikada yapılmış giriş istenir.
        const lastSignMs = Date.parse(String(authUser?.last_sign_in_at || ""));
        if (!Number.isFinite(lastSignMs) || Date.now() - lastSignMs > 15 * 60 * 1000) {
          return reply({ ok: false, code: "REAUTH_REQUIRED", error: "Güvenlik için çıkış yapıp Google ile yeniden gir, sonra tekrar dene." }, 401);
        }
      }
      const requestedAt = new Date().toISOString();
      const purgeAfter = new Date(Date.now() + ACCOUNT_DELETION_GRACE_DAYS * 86400000).toISOString();
      const { error: updErr } = await supabase.from("athlete_settings").update({ deletion_requested_at: requestedAt }).eq("user_id", userId);
      if (updErr) return reply({ ok: false, error: updErr.message }, 500);
      await supabase.from("user_push_tokens").delete().eq("user_id", userId);
      await supabase.from("sync_logs").insert({ user_id: userId, job_type: "ACCOUNT_DELETION", status: "REQUESTED", details: { purge_after: purgeAfter } });
      return reply({ ok: true, deletion_requested_at: requestedAt, purge_after: purgeAfter });
    }

    if (action === "cancelAccountDeletion") {
      const requested = settings?.deletion_requested_at;
      if (!requested) return reply({ ok: true });
      const cutoff = new Date(Date.now() - ACCOUNT_DELETION_GRACE_DAYS * 86400000).toISOString();
      const { data: cancelled, error: updErr } = await supabase.from("athlete_settings")
        .update({ deletion_requested_at: null }).eq("user_id", userId)
        .eq("deletion_requested_at", requested).gt("deletion_requested_at", cutoff).select("user_id").maybeSingle();
      if (updErr) return reply({ ok: false, error: "İptal kaydedilemedi." }, 500);
      if (!cancelled) return reply({ ok: false, error: "İptal süresi doldu veya talep değişti." }, 409);
      await supabase.from("sync_logs").insert({ user_id: userId, job_type: "ACCOUNT_DELETION", status: "CANCELLED", details: {} });
      return reply({ ok: true });
    }

    const { geminiKey, allowSystemGemini, aiConfig } = resolveGarminCredentials(integration);

    const effectiveTier = resolveEffectiveTier(settings, userId);

    // v141 — "Uygulamayı en son açtı" (yönetim paneli): oturumlu her istekte en fazla 10 dakikada bir yazılır.
    if (authUser) {
      const lastOpenMs = settings?.last_app_open_at ? new Date(settings.last_app_open_at).getTime() : 0;
      if (!Number.isFinite(lastOpenMs) || Date.now() - lastOpenMs > 10 * 60 * 1000) {
        await supabase.from("athlete_settings").update({ last_app_open_at: new Date().toISOString() }).eq("user_id", userId);
      }
    }

    // v141 — APK arka plan görevi (saatlik WorkManager veya yöneticinin "Konumu şimdi yenile" sessiz push'u)
    // telefonun son bilinen konumunu gönderir. Kimlik x-hc-sync-token ile doğrulanır; kullanıcı izni şarttır.
    if (action === "reportBackgroundLocation") {
      if (settings?.bg_location_enabled !== true || settings.manual_city_override?.trim()) {
        return reply({ ok: false, disabled: true, error: "Arka plan konum paylaşımı kapalı." });
      }
      const lat = Number(body.lat);
      const lon = Number(body.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) {
        return reply({ ok: false, error: "Geçersiz konum." }, 400);
      }
      const accRaw = Number(body.accuracy);
      const accuracy = Number.isFinite(accRaw) && accRaw >= 0 ? Math.min(100000, Math.round(accRaw)) : null;
      const fixAtMs = Number(body.fix_time_ms);
      // Çok eski "son bilinen konum" (6 saatten eski) yeni bilgi sayılmaz.
      if (Number.isFinite(fixAtMs) && fixAtMs > 0 && Date.now() - fixAtMs > 6 * 3600 * 1000) {
        return reply({ ok: true, skipped: "stale_fix" });
      }
      const prev = settings?.weather_cache?.live_gps;
      const prevAgeMs = prev?.updated_at ? Date.now() - new Date(prev.updated_at).getTime() : Infinity;
      const force = body.reason === "admin_request";
      if (!force && prev && prevAgeMs < 10 * 60 * 1000) {
        return reply({ ok: true, skipped: "recent" });
      }
      // Manuel şehir seçimi varsa onu bozmadan yalnızca canlı konum kaydı güncellenir (aktifKonumuBelirle önceliği korur).
      const loc = await aktifKonumuBelirle(supabase, userId, settings, {
        liveLat: lat,
        liveLon: lon,
        liveAccuracy: accuracy ?? undefined,
        liveSource: "background",
      });
      return reply({ ok: true, loc: { active_city: loc?.active_city || null, location_source: loc?.location_source || null } });
    }

    // v166 — Mevcut (deneme kullanmamış, Pro olmayan) üye için Pro deneme.
    if (action === "startTrial") {
      if (!authUser) return reply({ ok: false, error: "Bu işlem için oturum açmanız gerekiyor." }, 401);
      if (settings?.trial_started_at) {
        return reply({ ok: false, code: "TRIAL_USED", error: "Pro deneme bu hesapta daha önce kullanıldı." }, 409);
      }
      if (effectiveTier === "pro") {
        return reply({ ok: false, code: "ALREADY_PRO", error: "Hesabında Pro zaten aktif." }, 409);
      }
      const tr = await grantProTrial(supabase, userId, authUser.email);
      return reply(tr, tr.ok ? 200 : 409);
    }

    if (action === "getIntegrationStatus") {
      return reply({
        ok: true,
        provider: integration?.provider || "garmin",
        allow_system_gemini: integration?.allow_system_gemini !== false,
        role: settings?.role || (userId === OWNER_UUID ? "admin" : "user"),
        plan_tier: settings?.plan_tier || "free",
        effective_tier: effectiveTier,
        plan_expires_at: settings?.plan_expires_at || null,
        trial_started_at: settings?.trial_started_at || null,
        trial_ends_at: settings?.trial_ends_at || null,
        store_tier: settings?.store_tier || null,
        store_expires_at: settings?.store_expires_at || null,
        store_source: settings?.store_source || null,
        store_will_renew: settings?.store_will_renew ?? null,
        garmin_api_base_url: integration?.garmin_api_base_url || DEFAULT_GARMIN_BASE,
        has_garmin_key: Boolean(integration?.garmin_api_key || (integration?.use_owner_default && Deno.env.get("GARMIN_API_KEY"))),
        has_personal_garmin_key: Boolean(integration?.garmin_api_key),
        garmin_key_hint: maskKeyHint(integration?.garmin_api_key) || (integration?.use_owner_default && Deno.env.get("GARMIN_API_KEY") ? "Sistem Sahibi Kasası Aktif" : null),
        has_gemini_key: aiAllowedForTier(effectiveTier) && Boolean(aiConfig.isPersonal || (aiConfig.allowSystemGemini && Deno.env.get("GEMINI_API_KEY"))),
        ai_allowed: aiAllowedForTier(effectiveTier) && hasAiConsent(settings),
        has_personal_gemini_key: Boolean(aiConfig.isPersonal && aiConfig.provider === "gemini"),
        gemini_key_hint: aiConfig.provider === "gemini" ? maskKeyHint(aiConfig.apiKey) : null,
        ai_provider: aiConfig.provider,
        ai_model: integration?.ai_model || null,
        has_personal_ai_key: aiConfig.isPersonal,
        ai_key_hint: maskKeyHint(aiConfig.apiKey),
        ai_last_tested_at: integration?.ai_last_tested_at || null,
        ai_last_error: integration?.ai_last_error || null,
        use_owner_default: Boolean(integration?.use_owner_default),
        connection_status: integration?.connection_status || "NOT_CONFIGURED",
        last_error: integration?.last_error || null,
        last_tested_at: integration?.last_tested_at || null,
      });
    }

    // v381 — Sen → Geri bildirim. Kayıt önce yazılır, sınıflama yanıttan sonra (mümkünse) çalışır; kullanıcıya sonuç gösterilmez.
    if (action === "submitAppFeedback") {
      if (!authUser) return reply({ ok: false, error: "Oturum gerekli." }, 401);
      const text = cleanFeedbackText(body?.text);
      if (text.length < 3) return reply({ ok: false, error: "Geri bildirim çok kısa." }, 400);
      const { count } = await supabase
        .from("app_feedback")
        .select("id", { count: "exact", head: true })
        .eq("user_id", authUser.id)
        .gte("created_at", new Date(Date.now() - 86400000).toISOString());
      if ((count || 0) >= 5) return reply({ ok: false, error: "Bugünlük geri bildirim sınırı doldu. Yarın yeniden yazabilirsin." }, 429);
      const { data: row, error: fbErr } = await supabase
        .from("app_feedback")
        .insert({ user_id: authUser.id, body: text, app_version: String(body?.app_version || "").slice(0, 24) || null })
        .select("id")
        .single();
      if (fbErr || !row) return reply({ ok: false, error: "Geri bildirim kaydedilemedi." }, 500);
      const fbTask = triageAppFeedback(supabase, row.id, text, authUser.id).catch((e: any) => console.error("feedback triage failed", e));
      const fbRt = (globalThis as any).EdgeRuntime;
      if (fbRt && typeof fbRt.waitUntil === "function") fbRt.waitUntil(fbTask);
      else await fbTask;
      return reply({ ok: true });
    }

    if (action.startsWith("admin")) {
      const adminAllowed = await isAdminUser(supabase, authUser);
      if (!adminAllowed) {
        return reply({ ok: false, error: "Bu işlem için yönetici yetkisi gereklidir." }, 403);
      }

      // v133 — Güncelleme bildirimini (İndir · Ertele · Atla) yalnızca yöneticinin kendi cihazına test olarak gönderir.
      // Kod, yüklü APK'dan bir fazla gösterilir ki cihaz bildirimi bastırmasın; İndir son yayımlanan APK'yı indirir.
      // v381 — Geri bildirim incelemesi: liste, yeniden sınıflama ve onaylı silme (yalnız gönderilen kimlikler).
      if (action === "adminListFeedback") {
        const { data: items, error: lErr } = await supabase
          .from("app_feedback")
          .select("id,user_id,body,app_version,status,kind,feasible,ai_summary,ai_reason,classified_by,classified_at,created_at")
          .order("created_at", { ascending: false })
          .limit(200);
        if (lErr) return reply({ ok: false, error: lErr.message }, 500);
        const uids = [...new Set((items || []).map((r: any) => r.user_id))];
        const { data: names } = uids.length
          ? await supabase.from("athlete_settings").select("user_id,display_name").in("user_id", uids)
          : { data: [] };
        const nameOf = new Map((names || []).map((n: any) => [n.user_id, n.display_name]));
        return reply({ ok: true, items: (items || []).map((r: any) => ({ ...r, display_name: nameOf.get(r.user_id) || null })) });
      }

      if (action === "adminReclassifyFeedback") {
        const id = String(body?.feedback_id || "");
        if (!HC_UUID_RE.test(id)) return reply({ ok: false, error: "Geçersiz kayıt." }, 400);
        const { data: row } = await supabase.from("app_feedback").select("id,user_id,body").eq("id", id).maybeSingle();
        if (!row) return reply({ ok: false, error: "Kayıt bulunamadı." }, 404);
        const patch = await triageAppFeedback(supabase, row.id, row.body, row.user_id);
        if (!patch) return reply({ ok: false, error: "YZ şu an yanıt vermedi. Kayıt beklemede kaldı." }, 503);
        return reply({ ok: true, item: { id, ...patch } });
      }

      if (action === "adminDeleteFeedback") {
        const ids = Array.isArray(body?.feedback_ids) ? body.feedback_ids.map(String).filter((x: string) => HC_UUID_RE.test(x)) : [];
        if (!ids.length || ids.length > 200) return reply({ ok: false, error: "Silinecek kayıt seçilmedi." }, 400);
        const { data: gone, error: dErr } = await supabase.from("app_feedback").delete().in("id", ids).select("id");
        if (dErr) return reply({ ok: false, error: dErr.message }, 500);
        return reply({ ok: true, deleted: (gone || []).length });
      }

      if (action === "adminTestAppUpdate") {
        const rel = await fetchLatestGithubReleaseCached(true);
        const apkUrl = String(rel?.apk_url || "");
        if (!/^https:\/\/github\.com\/testworkteams-png\/GarminCoach\/releases\/download\/[^\s]+\.apk$/i.test(apkUrl)) {
          return reply({ ok: false, error: "Son sürümün APK adresi bulunamadı." }, 400);
        }
        const { data: me } = await supabase.from("athlete_settings").select("client_info,client_info_apk").eq("user_id", authUser.id).maybeSingle();
        const installed = Number(me?.client_info_apk?.apk_code || me?.client_info?.apk_code || 0);
        const testCode = Math.max(Number(rel?.latest_version_code || 0), installed) + 1;
        const name = String(rel?.latest_version_name || "?");
        const n = await sendUserNotification(supabase, authUser.id, {
          type: "APP_UPDATE",
          title: `[Test] VitalArc v${name} hazır`,
          body: `Güncelleme bildirimi testi (gerçek sürüm değil).\nİndir son APK'yı (v${name}) arka planda indirir; Ertele 24 saat sonra, Atla bu test kodunu bir daha göstermez.`,
          payload: { kind: "app_update_test", version_code: testCode, version_name: name },
          channel: "reminders",
          color: "#D4943A",
          extra_data: { version_code: String(testCode), version_name: name, apk_url: apkUrl },
        });
        return reply({ ok: true, push_status: n?.push_status || null, test_code: testCode });
      }

      if (action === "adminListOverview") {
        // v59 — Tüm sorgular tek turda paralel; GitHub sürüm sorgusu en çok 900 ms beklenir,
        // yetişmezse son duyurulan sürüm kaydı kullanılır (GitHub isteği arka planda önbelleği doldurur).
        const sinceDate = new Date(Date.now() - 4 * 86400 * 1000).toISOString().slice(0, 10);
        const REL_TIMEOUT = Symbol("rel_timeout");
        const [
          { data: usersPage, error: authErr },
          { data: allSettings, error: settingsErr },
          allInts,
          { data: invites, error: invitesErr },
          { data: appRelCfg },
          relFast,
          { data: lastAnnounced },
          { data: recentBio },
          { data: resetRows },
        ] = await Promise.all([
          supabase.auth.admin.listUsers({ page: 1, perPage: 200 }),
          supabase.from("athlete_settings").select("*").order("updated_at", { ascending: false }),
          getUserIntegrationSecrets(supabase, null),
          supabase.from("invite_codes").select("*").order("created_at", { ascending: false }).limit(100),
          supabase.from("app_runtime_config").select("*").eq("id", "android_release").maybeSingle(),
          Promise.race([
            fetchLatestGithubReleaseCached(false),
            new Promise((resolve) => setTimeout(() => resolve(REL_TIMEOUT), 900)),
          ]),
          supabase
            .from("app_release_announcements")
            .select("version_code,version_name")
            .order("version_code", { ascending: false })
            .limit(1)
            .maybeSingle(),
          // v141 — Veri sağlığı (son 4 gün) ve açık şifre sıfırlama talepleri
          supabase
            .from("daily_biometrics")
            .select("user_id,log_date,sleep_seconds,red_flags,updated_at")
            .gte("log_date", sinceDate)
            .order("log_date", { ascending: false })
            .limit(2000),
          supabase
            .from("password_reset_requests")
            .select("id,user_id,status,requested_at,issued_at,code_expires_at,attempts")
            .in("status", ["pending", "code_issued"])
            .order("requested_at", { ascending: false })
            .limit(50),
        ]);
        const latestRel: any = relFast !== REL_TIMEOUT
          ? relFast
          : lastAnnounced?.version_code
            ? {
                latest_version_code: Number(lastAnnounced.version_code),
                latest_version_name: lastAnnounced.version_name || null,
                tag_name: lastAnnounced.version_name ? `v${lastAnnounced.version_name}` : null,
                stale: true,
              }
            : null;
        const bioMap = new Map<string, any[]>();
        for (const r of recentBio || []) {
          const arr = bioMap.get(r.user_id) || [];
          arr.push(r);
          bioMap.set(r.user_id, arr);
        }
        const dataHealthFor = (uid: string) => {
          const rows = (bioMap.get(uid) || []).sort((a: any, b: any) => String(b.log_date).localeCompare(String(a.log_date)));
          let lastDataAt: string | null = null;
          for (const r of rows) if (r.updated_at && (!lastDataAt || r.updated_at > lastDataAt)) lastDataAt = r.updated_at;
          // Ardışık son gecelerde (en yeniden geriye, en çok 3) uyku verisi yok mu?
          const noSleepNights = rows.length === 0 ? null : (() => {
            let n = 0;
            for (const r of rows.slice(0, 3)) {
              if (!(Number(r.sleep_seconds) > 0)) n++;
              else break;
            }
            return n;
          })();
          const today = rows.find((r: any) => String(r.log_date) === ist.dateStr) || null;
          const flags = Array.isArray(today?.red_flags) ? today.red_flags : [];
          const crit = flags.filter((f: any) => String(f?.severity || "").toUpperCase() === "CRITICAL");
          return {
            last_data_at: lastDataAt,
            days_with_data: rows.length,
            no_sleep_nights: noSleepNights,
            red_flags_today: flags.length,
            critical_flags_today: crit.map((f: any) => String(f?.message || f?.metric || "").slice(0, 120)).filter(Boolean).slice(0, 3),
            flag_messages_today: flags.map((f: any) => String(f?.message || f?.metric || "").slice(0, 120)).filter(Boolean).slice(0, 6),
          };
        };

        if (settingsErr) {
          console.error("adminListOverview athlete_settings err:", settingsErr);
          return reply({ ok: false, error: `Kullanıcı listesi alınamadı: ${settingsErr.message}` }, 500);
        }
        if (authErr) {
          console.warn("adminListOverview listUsers warn:", authErr.message || authErr);
        }
        if (invitesErr) {
          console.warn("adminListOverview invites warn:", invitesErr.message || invitesErr);
        }

        const authMap = new Map<string, any>();
        for (const u of usersPage?.users || []) authMap.set(u.id, u);
        const intMap = new Map<string, any>();
        for (const i of allInts || []) intMap.set(i.user_id, i);

        const users = (allSettings || []).map((s: any) => {
          const au = authMap.get(s.user_id);
          const dh = dataHealthFor(s.user_id);
          const integ = intMap.get(s.user_id);
          const hasPersonalGarmin = Boolean(integ?.garmin_api_key);
          const hasOwnerKey = Boolean(integ?.use_owner_default && Deno.env.get("GARMIN_API_KEY"));
          const effTier = resolveEffectiveTier(s, s.user_id);
          return {
            user_id: s.user_id,
            email: au?.email || null,
            last_sign_in_at: au?.last_sign_in_at || null,
            display_name: s.display_name || "Sporcu",
            role: s.role || "user",
            is_active: s.is_active !== false,
            plan_tier: s.plan_tier || "free",
            effective_tier: effTier,
            plan_expires_at: s.plan_expires_at || null,
            trial_started_at: s.trial_started_at || null,
            trial_ends_at: s.trial_ends_at || null,
            store_tier: s.store_tier || null,
            store_expires_at: s.store_expires_at || null,
            store_source: s.store_source || null,
            store_will_renew: s.store_will_renew ?? null,
            gender: s.gender || "unspecified",
            birth_year: s.birth_year,
            height_cm: s.height_cm,
            weight_kg: s.weight_kg,
            focus_mode: s.focus_mode || "sport",
            device_brand: s.device_brand || "garmin",
            device_model: s.device_model || s.weather_cache?.garmin_device?.name || null,
            adaptive_baselines: s.adaptive_baselines !== false,
            active_city: knownCity(s),
            location_source: s.location_source || "DEFAULT",
            location_updated_at: s.weather_cache?.live_gps?.updated_at || null,
            location_live_source: s.weather_cache?.live_gps?.source || null,
            location_error: s.weather_cache?.live_gps_error || null,
            bg_location_enabled: s.bg_location_enabled === true,
            last_app_open_at: s.last_app_open_at || null,
            data_health: dh,
            client_info: s.client_info || null,
            client_info_apk: s.client_info_apk || null,
            provider: integ?.provider || "garmin",
            allow_system_gemini: integ?.allow_system_gemini !== false,
            has_garmin_key: hasPersonalGarmin || hasOwnerKey,
            garmin_key_hint: maskKeyHint(integ?.garmin_api_key) || (hasOwnerKey ? "Sistem Sahibi Kasası" : null),
            has_personal_gemini_key: Boolean(integ?.gemini_api_key),
            ai_provider: integ?.ai_provider || (integ?.gemini_api_key ? "gemini" : "system"),
            ai_model: integ?.ai_model || null,
            has_personal_ai_key: Boolean(integ?.ai_api_key || integ?.gemini_api_key),
            connection_status: integ?.connection_status || "NOT_CONFIGURED",
            last_error: integ?.last_error || null,
            last_tested_at: integ?.last_tested_at || null,
            updated_at: s.updated_at,
          };
        });

        const tierBreakdown = {
          free: users.filter((u: any) => u.effective_tier === "free").length,
          plus: users.filter((u: any) => u.effective_tier === "plus").length,
          pro: users.filter((u: any) => u.effective_tier === "pro").length,
        };

        return reply({
          ok: true,
          summary: {
            total_users: users.length,
            active_users: users.filter((u: any) => u.is_active).length,
            connected_devices: users.filter((u: any) => u.connection_status === "CONNECTED").length,
            active_invites: (invites || []).filter((c: any) => c.is_active && Number(c.used_count || 0) < Number(c.max_uses || 1)).length,
            tier_breakdown: tierBreakdown,
          },
          users,
          invites: invites || [],
          password_resets: (resetRows || []).map((r: any) => {
            const au = authMap.get(r.user_id);
            const st = (allSettings || []).find((x: any) => x.user_id === r.user_id);
            const expired = r.status === "code_issued" && r.code_expires_at && new Date(r.code_expires_at).getTime() < Date.now();
            return {
              id: r.id,
              user_id: r.user_id,
              email: au?.email || null,
              display_name: st?.display_name || au?.email || "Kullanıcı",
              status: expired ? "expired" : r.status,
              requested_at: r.requested_at,
              issued_at: r.issued_at,
              code_expires_at: r.code_expires_at,
              attempts: r.attempts || 0,
            };
          }),
          app_release: {
            config: appRelCfg || {
              id: "android_release",
              min_required_version_code: 0,
              min_required_version_name: null,
              force_update_message: null,
              obtainium_repo_url: `https://github.com/${GITHUB_RELEASE_REPO}`,
            },
            latest: latestRel || null,
          },
        });
      }

      // v141 — Yönetici "Konumu şimdi yenile": kullanıcının telefonuna sessiz FCM (LOCATION_REQUEST) gönderir;
      // APK arka planda son bilinen konumu reportBackgroundLocation ile bildirir. Kullanıcı izni şarttır.
      // v204 — Yöneticiden kullanıcıya tek seferlik bildirim (ör. hatalı otomatik bildirim için düzeltme).
      if (action === "adminSendUserNotice") {
        const targetId = String(body.target_user_id || "").trim();
        if (!HC_UUID_RE.test(targetId)) return reply({ ok: false, error: "Geçersiz kullanıcı." }, 400);
        const title = String(body.title || "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 80);
        const text = String(body.body || "").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").trim().slice(0, 600);
        if (!title || !text) return reply({ ok: false, error: "Başlık ve metin gerekli." }, 400);
        const { data: tSet } = await supabase.from("athlete_settings").select("user_id").eq("user_id", targetId).maybeSingle();
        if (!tSet) return reply({ ok: false, error: "Kullanıcı bulunamadı." }, 404);
        const sent: any = await sendUserNotification(supabase, targetId, {
          type: "HEALTH_ALERT",
          title,
          body: text,
          payload: { tab: "dashboard", kind: "admin_notice", by: authUser?.id || null },
          channel: "reminders",
          color: "#D4943A",
          extra_data: { tab: "dashboard" },
        });
        return reply({ ok: true, push_status: sent?.push_status || null });
      }

      // v374 — Beta erişimi değişince kullanıcıya haber: açılınca kısa push, kapanınca yalnız kutuda kayıt.
      // Durum sunucuda okunur (istemci söylemez); son beta bildirimi aynı durumdaysa tekrar gönderilmez.
      // Tür HEALTH_ALERT (telefonda yalnız "Anladım"); ADMIN_ALERT yöneticiye gider ve "Talebi aç" gösterir.
      if (action === "adminNotifyBeta") {
        const targetId = String(body.target_user_id || "").trim();
        if (!HC_UUID_RE.test(targetId) || targetId === OWNER_UUID) return reply({ ok: false, error: "Geçersiz kullanıcı." }, 400);
        const { data: tSet } = await supabase.from("athlete_settings").select("feature_flags").eq("user_id", targetId).maybeSingle();
        if (!tSet) return reply({ ok: false, error: "Kullanıcı bulunamadı." }, 404);
        const on = tSet.feature_flags?.fresh_beta === true;
        const kind = on ? "beta_on" : "beta_off";
        const { data: last } = await supabase.from("notifications").select("payload")
          .eq("user_id", targetId).eq("type", "HEALTH_ALERT").in("payload->>kind", ["beta_on", "beta_off"])
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (last?.payload?.kind === kind) return reply({ ok: true, skipped: "same_state" });
        if (!on) {
          const { error: insErr } = await supabase.from("notifications").insert({
            user_id: targetId,
            type: "HEALTH_ALERT",
            title: "Eski arayüze dönüldü",
            body: "Beta erişimin kapatıldı. Uygulama bir sonraki açılışta önceki arayüzle açılır.",
            payload: { tab: "me", kind },
            push_status: "IN_APP_ONLY",
          });
          return reply({ ok: !insErr, push_status: "IN_APP_ONLY" }, insErr ? 500 : 200);
        }
        const sent: any = await sendUserNotification(supabase, targetId, {
          type: "HEALTH_ALERT",
          title: "Yeni arayüz betasına alındın",
          body: "VitalArc'ın yeni arayüzü hesabında açıldı; bir sonraki açılışta görünür.\nDene ve görüşünü Sen ekranından gönder.",
          payload: { tab: "me", kind },
          channel: "reminders",
          color: "#D4943A",
          extra_data: { tab: "me" },
          push: { title: "Yeni arayüz betasına alındın", line1: "Dene ve görüşünü Sen ekranından gönder" },
        });
        return reply({ ok: true, push_status: sent?.push_status || null });
      }

      if (action === "adminRequestLocation") {
        const targetId = String(body.target_user_id || "").trim();
        if (!HC_UUID_RE.test(targetId)) return reply({ ok: false, error: "Geçersiz kullanıcı." }, 400);
        const { data: tSet } = await supabase
          .from("athlete_settings")
          .select("bg_location_enabled,client_info")
          .eq("user_id", targetId)
          .maybeSingle();
        if (!tSet) return reply({ ok: false, error: "Kullanıcı bulunamadı." }, 404);
        if (tSet.bg_location_enabled !== true) {
          return reply({ ok: false, error: "Kullanıcı arka plan konum paylaşımını açmamış (Ayarlar → Konum)." }, 400);
        }
        const { data: tokens } = await supabase
          .from("user_push_tokens")
          .select("id,fcm_token")
          .eq("user_id", targetId)
          .eq("enabled", true);
        const fcmSa = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
        if (!fcmSa || !tokens?.length) return reply({ ok: false, error: "Kullanıcının kayıtlı APK push anahtarı yok." }, 400);
        const fcmAuth = await getFcmAccessToken(fcmSa);
        if (!fcmAuth) return reply({ ok: false, error: "FCM yetkilendirmesi alınamadı." }, 500);
        const results = await Promise.allSettled(
          tokens.map(async (tk: any) => {
            const r = await fetch(`https://fcm.googleapis.com/v1/projects/${fcmAuth.projectId}/messages:send`, {
              method: "POST",
              headers: { Authorization: `Bearer ${fcmAuth.token}`, "Content-Type": "application/json" },
              body: JSON.stringify({
                message: {
                  token: tk.fcm_token,
                  data: { type: "LOCATION_REQUEST", reason: "admin_request" },
                  android: { priority: "high", ttl: "600s" },
                },
              }),
              signal: AbortSignal.timeout(8000),
            });
            if (r.ok) return true;
            const errTxt = await r.text();
            if (errTxt.includes("UNREGISTERED") || errTxt.includes("INVALID_ARGUMENT")) {
              await supabase.from("user_push_tokens").update({ enabled: false }).eq("id", tk.id);
            }
            return false;
          })
        );
        const sent = results.filter((x) => x.status === "fulfilled" && x.value === true).length;
        return reply({ ok: sent > 0, sent, error: sent > 0 ? undefined : "Push iletilemedi." }, sent > 0 ? 200 : 502);
      }

      // v141 — Şifre sıfırlama: tek kullanımlık 6 haneli kod üret (30 dk). Kod yalnızca bu yanıtta görünür, hash saklanır.
      if (action === "adminIssueResetCode") {
        const reqId = String(body.request_id || "").trim();
        if (!HC_UUID_RE.test(reqId)) return reply({ ok: false, error: "Geçersiz talep." }, 400);
        const { data: rr } = await supabase.from("password_reset_requests").select("*").eq("id", reqId).maybeSingle();
        if (!rr || !["pending", "code_issued"].includes(rr.status)) {
          return reply({ ok: false, error: "Talep bulunamadı veya kapanmış." }, 404);
        }
        const code = generateResetCode();
        const expiresAt = new Date(Date.now() + PW_RESET_CODE_TTL_MS).toISOString();
        const { error: upErr } = await supabase
          .from("password_reset_requests")
          .update({
            status: "code_issued",
            code_hash: await sha256Hex(`${rr.id}:${code}`),
            code_expires_at: expiresAt,
            attempts: 0,
            issued_at: new Date().toISOString(),
            issued_by: authUser.id,
          })
          .eq("id", rr.id);
        if (upErr) return reply({ ok: false, error: upErr.message }, 500);
        return reply({ ok: true, code, expires_at: expiresAt });
      }

      if (action === "adminCancelReset") {
        const reqId = String(body.request_id || "").trim();
        if (!HC_UUID_RE.test(reqId)) return reply({ ok: false, error: "Geçersiz talep." }, 400);
        await supabase
          .from("password_reset_requests")
          .update({ status: "cancelled", code_hash: null })
          .eq("id", reqId)
          .in("status", ["pending", "code_issued"]);
        return reply({ ok: true });
      }

      if (action === "adminCreateInvite") {
        const label = String(body.label || "").trim().slice(0, 80) || null;
        const maxUsesRaw = body.max_uses != null ? Number(body.max_uses) : 1;
        const maxUses = Number.isFinite(maxUsesRaw) ? Math.min(100, Math.max(1, Math.round(maxUsesRaw))) : 1;
        const allowSys = body.allow_system_gemini !== false;
        const assignedTier = VALID_PLAN_TIERS.has(String(body.assigned_tier))
          ? String(body.assigned_tier)
          : "free";
        const defBrand = ["garmin", "samsung", "fitbit", "other"].includes(String(body.default_device_brand))
          ? String(body.default_device_brand)
          : "garmin";
        const expDays = body.expires_days != null && body.expires_days !== "" ? Number(body.expires_days) : null;
        const expiresAt = expDays != null && Number.isFinite(expDays) && expDays > 0
          ? new Date(Date.now() + Math.min(365, expDays) * 86400 * 1000).toISOString()
          : null;

        const code = generateInviteCodeString();
        const { data: createdInv, error: invErr } = await supabase
          .from("invite_codes")
          .insert({
            code,
            label,
            created_by: userId,
            max_uses: maxUses,
            allow_system_gemini: allowSys,
            assigned_tier: assignedTier,
            default_device_brand: defBrand,
            expires_at: expiresAt,
          })
          .select("*")
          .single();

        if (invErr || !createdInv) {
          return reply({ ok: false, error: invErr?.message || "Davet kodu oluşturulamadı." }, 400);
        }
        return reply({
          ok: true,
          invite: createdInv,
          invite_url: `https://vitalarc.alidincerozdemir.com/?invite=${createdInv.code}`,
        });
      }

      if (action === "adminRevokeInvite") {
        const inviteId = String(body.invite_id || "").trim();
        if (!inviteId) return reply({ ok: false, error: "invite_id gereklidir." }, 400);
        const { error: revErr } = await supabase
          .from("invite_codes")
          .update({ is_active: false })
          .eq("id", inviteId);
        if (revErr) return reply({ ok: false, error: "Davet kodu iptal edilemedi." }, 400);
        return reply({ ok: true });
      }

      if (action === "adminUpdateUser") {
        const targetUid = String(body.target_user_id || "").trim();
        if (!targetUid) return reply({ ok: false, error: "target_user_id gereklidir." }, 400);

        const settingsPatch: Record<string, any> = { updated_at: new Date().toISOString() };
        if (typeof body.is_active === "boolean") {
          if (targetUid === userId && body.is_active === false) {
            return reply({ ok: false, error: "Kendi yönetici hesabınızı pasife alamazsınız." }, 400);
          }
          settingsPatch.is_active = body.is_active;
        }
        if (typeof body.display_name === "string" && body.display_name.trim()) {
          settingsPatch.display_name = body.display_name.trim().slice(0, 80);
        }
        if (["female", "male", "other", "unspecified"].includes(String(body.gender))) {
          settingsPatch.gender = String(body.gender);
        }
        if (["sport", "health", "daily"].includes(String(body.focus_mode))) {
          settingsPatch.focus_mode = String(body.focus_mode);
        }
        if (["garmin", "samsung", "fitbit", "other"].includes(String(body.device_brand))) {
          settingsPatch.device_brand = String(body.device_brand);
        }
        if (body.device_model !== undefined) {
          settingsPatch.device_model = String(body.device_model || "").trim().slice(0, 80) || null;
        }
        if (typeof body.adaptive_baselines === "boolean") {
          settingsPatch.adaptive_baselines = body.adaptive_baselines;
        }
        if (VALID_PLAN_TIERS.has(String(body.plan_tier))) {
          settingsPatch.plan_tier = String(body.plan_tier);
        }
        if (body.plan_expires_at !== undefined) {
          const rawExp = String(body.plan_expires_at || "").trim();
          if (!rawExp) {
            settingsPatch.plan_expires_at = null;
          } else {
            const isoCandidate = /^\d{4}-\d{2}-\d{2}$/.test(rawExp) ? `${rawExp}T23:59:59+03:00` : rawExp;
            const parsedMs = Date.parse(isoCandidate);
            if (!Number.isFinite(parsedMs)) {
              return reply({ ok: false, error: "Geçersiz plan bitiş tarihi formatı." }, 400);
            }
            // v61 — Ücretli plana geçmiş bitiş tarihi verilirse kullanıcı anında Temel'e düşer; reddet.
            const tierForExp = String(body.plan_tier || "free");
            if (tierForExp !== "free" && parsedMs < Date.now()) {
              return reply({ ok: false, error: "Plan bitiş tarihi geçmişte olamaz. Süresiz için boş bırakın." }, 400);
            }
            settingsPatch.plan_expires_at = new Date(parsedMs).toISOString();
          }
        }
        if (body.device_brand !== undefined || body.device_model !== undefined) {
          settingsPatch.device_capabilities = inferDeviceCapabilities(
            settingsPatch.device_brand || "garmin",
            settingsPatch.device_model ?? null,
            body.device_capabilities
          );
        }

        if (Object.keys(settingsPatch).length > 1) {
          const { error: uErr } = await supabase.from("athlete_settings").update(settingsPatch).eq("user_id", targetUid);
          if (uErr) return reply({ ok: false, error: uErr.message || "Kullanıcı ayarları güncellenemedi." }, 400);
        }

        const adminIntPatch: Record<string, any> = {};
        if (settingsPatch.device_brand) {
          adminIntPatch.provider = settingsPatch.device_brand === "garmin" ? "garmin" : "health_connect";
        }
        if (typeof body.allow_system_gemini === "boolean") {
          adminIntPatch.allow_system_gemini = body.allow_system_gemini;
        }
        if (Object.keys(adminIntPatch).length > 0) {
          adminIntPatch.updated_at = new Date().toISOString();
          await supabase
            .from("user_integrations")
            .upsert({ user_id: targetUid, ...adminIntPatch }, { onConflict: "user_id" });
        }
        return reply({ ok: true });
      }

      if (action === "adminUpdateAppReleaseConfig") {
        const minCodeRaw = Number(body.min_required_version_code ?? 0);
        const minCode = Number.isFinite(minCodeRaw) && minCodeRaw >= 0 ? Math.min(999999, Math.round(minCodeRaw)) : 0;
        const minName = typeof body.min_required_version_name === "string" ? body.min_required_version_name.trim().slice(0, 32) || null : null;
        const forceMsg = typeof body.force_update_message === "string" ? body.force_update_message.trim().slice(0, 300) || null : null;
        const { data: savedCfg, error: cfgErr } = await supabase
          .from("app_runtime_config")
          .upsert(
            {
              id: "android_release",
              min_required_version_code: minCode,
              min_required_version_name: minName,
              force_update_message: forceMsg,
              obtainium_repo_url: `https://github.com/${GITHUB_RELEASE_REPO}`,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "id" }
          )
          .select("*")
          .single();
        if (cfgErr) {
          return reply({ ok: false, error: cfgErr.message || "Sürüm yapılandırması kaydedilemedi." }, 400);
        }
        return reply({ ok: true, config: savedCfg });
      }

      if (action === "adminSetUserIntegration") {
        const targetUid = String(body.target_user_id || "").trim();
        if (!targetUid) return reply({ ok: false, error: "target_user_id gereklidir." }, 400);

        const targetInt = await getUserIntegrationSecrets(supabase, targetUid);
        const { data: targetSettings } = await supabase
          .from("athlete_settings")
          .select("*")
          .eq("user_id", targetUid)
          .maybeSingle();

        const rawBase = String(body.garmin_api_base_url ?? targetInt?.garmin_api_base_url ?? DEFAULT_GARMIN_BASE).trim().replace(/\/$/, "") || DEFAULT_GARMIN_BASE;
        const normalizedBase = normalizeGarminBaseUrl(rawBase);
        if (!normalizedBase) {
          return reply({ ok: false, error: "Geçersiz Garmin API adresi." }, 400);
        }

        const newGarminKey = body.garmin_api_key != null ? String(body.garmin_api_key).trim() : undefined;
        const newGeminiKey = body.gemini_api_key != null ? String(body.gemini_api_key).trim() : undefined;
        const candidateInt = {
          ...(targetInt || {}),
          garmin_api_base_url: normalizedBase,
          ...(newGarminKey ? { garmin_api_key: newGarminKey } : {}),
          ...(newGeminiKey !== undefined ? { gemini_api_key: newGeminiKey || null } : {}),
        };
        const creds = resolveGarminCredentials(candidateInt);
        if (!creds.garminKey) {
          return reply({ ok: false, error: "Garmin API anahtarı boş olamaz." }, 400);
        }

        try {
          const keyChanged = Boolean(newGarminKey && newGarminKey !== targetInt?.garmin_api_key);
          const bearer = await exchangeGarminBearerToken(creds.base, creds.garminKey, {
            supabase,
            userId: targetUid,
            integration: candidateInt,
            forceRefresh: keyChanged,
          });
          const testRes = await fetch(`${creds.base}/usersummary-service/usersummary/daily?calendarDate=${ist.dateStr}`, {
            headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
            signal: AbortSignal.timeout(10000),
          });
          if (!testRes.ok) throw new Error(`Garmin API HTTP ${testRes.status}`);

          await supabase
            .from("user_integrations")
            .upsert(
              {
                user_id: targetUid,
                garmin_api_base_url: creds.base,
                connection_status: "CONNECTED",
                last_error: null,
                last_tested_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
                ...(typeof body.allow_system_gemini === "boolean" ? { allow_system_gemini: body.allow_system_gemini } : {}),
              },
              { onConflict: "user_id" }
            );

          if (newGarminKey || newGeminiKey !== undefined) {
            await saveUserIntegrationKeys(supabase, targetUid, {
              garminKey: newGarminKey || null,
              updateGarmin: Boolean(newGarminKey),
              geminiKey: newGeminiKey !== undefined ? (newGeminiKey || null) : null,
              updateGemini: newGeminiKey !== undefined,
            });
          }

          let syncResult = null;
          if (body.sync_now !== false && targetSettings) {
            const refreshedInt = await getUserIntegrationSecrets(supabase, targetUid);
            syncResult = await runDailyAnalysisForUser(supabase, targetUid, targetSettings, refreshedInt, ist, {
              isSilent: false,
              force: true,
              isCron: false,
            });
          }

          return reply({ ok: true, connection_status: "CONNECTED", sync_result: syncResult });
        } catch (err) {
          await supabase
            .from("user_integrations")
            .update({
              connection_status: "ERROR",
              last_error: String(err).slice(0, 220),
              last_tested_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })
            .eq("user_id", targetUid);
          return reply({ ok: false, error: `Garmin bağlantısı doğrulanamadı: ${String(err).slice(0, 140)}` }, 400);
        }
      }
    }

    if (action === "saveGarminIntegration" || action === "testGarminConnection") {
      const isSave = action === "saveGarminIntegration";
      const rawBaseInput = String(body.garmin_api_base_url ?? integration?.garmin_api_base_url ?? DEFAULT_GARMIN_BASE).trim().replace(/\/$/, "") || DEFAULT_GARMIN_BASE;
      const normalizedBase = normalizeGarminBaseUrl(rawBaseInput);
      if (!normalizedBase) {
        return reply({ ok: false, error: "Geçersiz Garmin API adresi. Yalnızca resmi Garmin Connect API adresleri kabul edilir." }, 400);
      }
      const newGarminKey = body.garmin_api_key != null ? String(body.garmin_api_key).trim() : undefined;
      const newGeminiKey = body.gemini_api_key != null ? String(body.gemini_api_key).trim() : undefined;

      const candidateInt = {
        ...integration,
        garmin_api_base_url: normalizedBase,
        ...(newGarminKey !== undefined && newGarminKey.length > 0 ? { garmin_api_key: newGarminKey } : {}),
        ...(newGeminiKey !== undefined ? { gemini_api_key: newGeminiKey.length > 0 ? newGeminiKey : null } : {}),
      };
      const creds = resolveGarminCredentials(candidateInt);

      if (!creds.garminKey) {
        if (isSave && integration) {
          await supabase
            .from("user_integrations")
            .update({ connection_status: "NOT_CONFIGURED", last_error: "Garmin API Anahtarı girilmedi." })
            .eq("user_id", userId);
        }
        return reply({ ok: false, error: "Lütfen geçerli bir Garmin API Anahtarı girin." }, 400);
      }

      try {
        const keyChanged = Boolean(newGarminKey && newGarminKey.length > 0 && newGarminKey !== integration?.garmin_api_key);
        const bearer = await exchangeGarminBearerToken(creds.base, creds.garminKey, {
          supabase: isSave ? supabase : undefined,
          userId: isSave ? userId : undefined,
          integration: candidateInt,
          forceRefresh: keyChanged || !isSave,
        });
        const testRes = await fetch(`${creds.base}/usersummary-service/usersummary/daily?calendarDate=${ist.dateStr}`, {
          headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (!testRes.ok) {
          await testRes.text().catch(() => "");
          throw new Error(`Garmin API HTTP ${testRes.status}`);
        }

        if (!isSave) {
          return reply({
            ok: true,
            connection_status: "CONNECTED",
            garmin_api_base_url: creds.base,
            garmin_key_hint: maskKeyHint(creds.garminKey),
            tested_only: true,
          });
        }

        const upsertPayload: Record<string, any> = {
          user_id: userId,
          garmin_api_base_url: creds.base,
          connection_status: "CONNECTED",
          last_error: null,
          last_tested_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        const { data: savedInt, error: intErr } = await supabase
          .from("user_integrations")
          .upsert(upsertPayload, { onConflict: "user_id" })
          .select("*")
          .single();
        if (intErr) {
          console.error("saveGarminIntegration upsert err:", intErr);
          return reply({ ok: false, error: "Entegrasyon ayarları kaydedilemedi." }, 500);
        }

        if ((newGarminKey !== undefined && newGarminKey.length > 0) || newGeminiKey !== undefined) {
          await saveUserIntegrationKeys(supabase, userId, {
            garminKey: newGarminKey && newGarminKey.length > 0 ? newGarminKey : null,
            updateGarmin: newGarminKey !== undefined && newGarminKey.length > 0,
            geminiKey: newGeminiKey !== undefined ? (newGeminiKey.length > 0 ? newGeminiKey : null) : null,
            updateGemini: newGeminiKey !== undefined,
          });
        }

        const effectiveInt = {
          ...(savedInt || candidateInt),
          garmin_api_key: creds.garminKey,
          gemini_api_key: creds.geminiKey,
        };

        let syncResult = null;
        if (body.sync_now !== false) {
          syncResult = await runDailyAnalysisForUser(supabase, userId, settings, effectiveInt, ist, {
            isSilent: false,
            force: true,
            isCron: false,
          });
        }

        return reply({
          ok: true,
          connection_status: "CONNECTED",
          garmin_api_base_url: creds.base,
          garmin_key_hint: maskKeyHint(creds.garminKey),
          sync_result: syncResult,
        });
      } catch (err) {
        const msg = String(err);
        console.error(`${action} err:`, userId, msg);
        const nowIso = new Date().toISOString();
        if (
          isSave &&
          newGarminKey &&
          newGarminKey.startsWith("GCDC_") &&
          msg.includes("Garmin Token HTTP 500")
        ) {
          const fallbackUpsert: Record<string, any> = {
            user_id: userId,
            garmin_api_base_url: creds.base,
            garmin_bearer_token: null,
            garmin_bearer_expires_at: null,
            connection_status: "ERROR",
            last_error: `Anahtar kaydedildi (token arka plan servisi bekliyor): ${msg.slice(0, 180)}`,
            last_tested_at: nowIso,
            updated_at: nowIso,
          };
          await supabase.from("user_integrations").upsert(fallbackUpsert, { onConflict: "user_id" });
          await saveUserIntegrationKeys(supabase, userId, {
            garminKey: newGarminKey,
            updateGarmin: true,
            geminiKey: newGeminiKey !== undefined ? (newGeminiKey.length > 0 ? newGeminiKey : null) : null,
            updateGemini: newGeminiKey !== undefined,
          });
          return reply(
            {
              ok: false,
              key_saved: true,
              connection_status: "ERROR",
              error:
                "Yeni Garmin API anahtarınız güvenle kaydedildi. Garmin bulut kısıtı nedeniyle token yenileme arka plan servisinden tamamlanacak.",
            },
            400
          );
        }
        if (isSave && integration) {
          await supabase
            .from("user_integrations")
            .update({
              connection_status: "ERROR",
              last_error: msg.slice(0, 240),
              last_tested_at: nowIso,
            })
            .eq("user_id", userId);
        }
        return reply({ ok: false, connection_status: "ERROR", error: "Garmin bağlantısı doğrulanamadı. API anahtarınızı ve adresinizi kontrol edin." }, 400);
      }
    }

    if (action === "updateAppCredentials") {
      const displayName = String(body.display_name || body.new_username || settings?.display_name || "").trim();
      const newPassword = String(body.new_password || "");
      const currentPassword = String(body.current_password || "");

      if (newPassword && newPassword.length < 8) {
        return reply({ ok: false, error: "Yeni şifre en az 8 karakter olmalıdır." }, 400);
      }
      if (newPassword) {
        const authClient = getAuthAnonClient();
        const checkSign = await authClient.auth.signInWithPassword({ email: authUser.email!, password: currentPassword });
        if (!checkSign.data?.session) {
          return reply({ ok: false, error: "Mevcut şifreniz doğrulanamadı." }, 401);
        }
        const { error: updAuthErr } = await supabase.auth.admin.updateUserById(userId, {
          password: newPassword,
          user_metadata: { ...(authUser.user_metadata || {}), ...(displayName ? { display_name: displayName } : {}) },
        });
        if (updAuthErr) {
          console.error("updateAppCredentials err:", updAuthErr);
          return reply({ ok: false, error: "Hesap bilgileri güncellenemedi." }, 500);
        }
      }
      if (!newPassword) {
        if (displayName.length < 2) return reply({ ok: false, error: "Ad en az 2 karakter olmalı." }, 400);
        const { data: saved, error } = await supabase
          .from("athlete_settings")
          .update({ display_name: displayName, updated_at: new Date().toISOString() })
          .eq("user_id", userId).select("display_name").single();
        if (error || saved?.display_name !== displayName) return reply({ ok: false, error: "Ad kaydedilemedi." }, 500);
      }

      let freshSession = null;
      if (newPassword) {
        const authClient = getAuthAnonClient();
        const reSign = await authClient.auth.signInWithPassword({ email: authUser.email!, password: newPassword });
        freshSession = reSign.data?.session || null;
      }

      await supabase.from("sync_logs").insert({
        user_id: userId,
        job_type: "AUTH_CREDENTIALS_UPDATE",
        status: "OK",
        details: { password_changed: Boolean(newPassword) },
      });

      return reply({ ok: true, display_name: displayName, session: freshSession });
    }

    if (action === "registerPushToken") {
      const fcmToken = String(body.fcm_token || "").trim();
      const platform = ["android", "ios", "web"].includes(String(body.platform)) ? String(body.platform) : "android";
      const deviceName = String(body.device_name || "").trim() || null;
      if (!fcmToken) return reply({ ok: false, error: "FCM token boş olamaz." }, 400);

      const { error: pushError } = await supabase.from("user_push_tokens").upsert(
        {
          user_id: userId,
          platform,
          fcm_token: fcmToken,
          device_name: deviceName,
          private_preview: body.private_preview === true,
          enabled: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,fcm_token" }
      );
      if (pushError) return reply({ ok: false, error: "Bildirim tercihi kaydedilemedi." }, 500);
      return reply({ ok: true });
    }

    if (action === "markNotificationsRead") {
      const nowIso = new Date().toISOString();
      if (body.notification_id) {
        await supabase
          .from("notifications")
          .update({ read_at: nowIso })
          .eq("user_id", userId)
          .eq("id", body.notification_id);
      } else {
        await supabase
          .from("notifications")
          .update({ read_at: nowIso })
          .eq("user_id", userId)
          .is("read_at", null);
      }
      return reply({ ok: true });
    }

    if (action === "updateLiveLocation") {
      const liveLatRaw = body.live_lat != null ? Number(body.live_lat) : undefined;
      const liveLonRaw = body.live_lon != null ? Number(body.live_lon) : undefined;
      if (liveLatRaw != null && (!Number.isFinite(liveLatRaw) || liveLatRaw < -90 || liveLatRaw > 90)) {
        return reply({ ok: false, error: "Geçersiz enlem değeri." }, 400);
      }
      if (liveLonRaw != null && (!Number.isFinite(liveLonRaw) || liveLonRaw < -180 || liveLonRaw > 180)) {
        return reply({ ok: false, error: "Geçersiz boylam değeri." }, 400);
      }
      await supabase
        .from("athlete_settings")
        .update({ manual_city_override: null, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
      const { data: freshSettings } = await supabase.from("athlete_settings").select("*").eq("user_id", userId).single();
      const loc = await aktifKonumuBelirle(supabase, userId, freshSettings || settings, {
        liveLat: liveLatRaw,
        liveLon: liveLonRaw,
        liveCity: typeof body.live_city === "string" ? body.live_city.trim().slice(0, 80) : undefined,
        liveAccuracy: body.live_accuracy != null && Number.isFinite(Number(body.live_accuracy)) ? Number(body.live_accuracy) : undefined,
        clearLiveGps: Boolean(body.use_garmin_gps || body.clear_live_gps),
      });
      const { eveningWeather } = await havaMotoruVeAksamKadran(supabase, userId, freshSettings || settings, loc, ist.dateStr);
      await supabase
        .from("daily_biometrics")
        .update({ evening_weather: eveningWeather, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("log_date", ist.dateStr);
      await supabase.from("sync_logs").insert({ user_id: userId, job_type: "LIVE_LOCATION_UPDATE", status: "OK", details: { loc } });
      return reply({ ok: true, loc, eveningWeather });
    }

    // İstemcideki sessiz canlı GPS denemesi başarısız olduğunda nedeni kaydeder (yönetim panelinde gösterilir)
    if (action === "reportLiveLocationError") {
      const allowedCodes = new Set(["denied", "unavailable", "timeout", "unsupported", "api_error"]);
      const code = String(body.code || "").trim();
      if (!allowedCodes.has(code)) {
        return reply({ ok: false, error: "Geçersiz konum hata kodu." }, 400);
      }
      const { data: curSettings } = await supabase.from("athlete_settings").select("weather_cache").eq("user_id", userId).maybeSingle();
      const nextCache = {
        ...(curSettings?.weather_cache || settings?.weather_cache || {}),
        live_gps_error: { code, at: new Date().toISOString() },
      };
      await supabase.from("athlete_settings").update({ weather_cache: nextCache }).eq("user_id", userId);
      return reply({ ok: true });
    }

    // İstemci sürüm & cihaz bilgisi (yönetim paneli sürüm rozeti). Sürüm/cihaz değişince veya günde bir gönderilir.
    if (action === "reportClientInfo") {
      const clean = (v: any, max: number) =>
        String(v ?? "")
          .replace(/[^\p{L}\p{N} ._\-+()/]/gu, "")
          .trim()
          .slice(0, max) || null;
      const webRaw = String(body.web || "").trim();
      const web = /^v\d{1,5}$/.test(webRaw) ? webRaw : null;
      const platformRaw = String(body.platform || "").trim();
      const platform = ["android_apk", "pwa", "browser"].includes(platformRaw) ? platformRaw : "browser";
      const apkCodeNum = Number(body.apk_code);
      const dev = body.device && typeof body.device === "object" ? body.device : {};
      const clientInfo = {
        web,
        apk_name: platform === "android_apk" ? clean(body.apk_name, 24) : null,
        apk_code: platform === "android_apk" && Number.isFinite(apkCodeNum) && apkCodeNum > 0 ? Math.round(apkCodeNum) : null,
        platform,
        device: {
          brand: clean(dev.brand, 32),
          model: clean(dev.model, 48),
          os: clean(dev.os, 32),
        },
        // v98 — APK v1.0.47+ sessiz güncelleme tanısı: kurulum kaynağı + son oturum durumu (yönetim paneli / saha testi).
        ...(platform === "android_apk" && body.update && typeof body.update === "object"
          ? {
              update: {
                silent: body.update.silent === true,
                installer: clean(body.update.installer, 80),
                last_status: body.update.last_status != null && Number.isFinite(Number(body.update.last_status)) ? Math.round(Number(body.update.last_status)) : null,
                last_msg: clean(body.update.last_msg, 120),
                last_code: body.update.last_code != null && Number.isFinite(Number(body.update.last_code)) ? Math.round(Number(body.update.last_code)) : null,
                last_at: Number(body.update.last_at) > 0 ? new Date(Number(body.update.last_at)).toISOString() : null,
              },
            }
          : {}),
        // v267 — Android sistem izinleri (yönetici teşhisi). Yalnız bilinen anahtarlar; boolean / küçük tamsayı.
        ...(platform === "android_apk" && body.sys && typeof body.sys === "object"
          ? {
              sys: (() => {
                const s = body.sys;
                const out: Record<string, any> = {};
                for (const k of ["notif", "post_notif", "exact_alarm", "battery_unrestricted", "power_save", "bg_restricted", "data_saver", "loc_fg", "loc_bg", "loc_precise", "install_unknown"]) {
                  if (typeof s[k] === "boolean") out[k] = s[k];
                }
                for (const k of ["sdk", "standby_bucket", "v"]) {
                  const n = Number(s[k]);
                  if (s[k] != null && Number.isInteger(n) && n >= 0 && n < 10000) out[k] = n;
                }
                const maker = clean(s.maker, 32);
                if (maker) out.maker = maker;
                if (s.src === "native" || s.src === "legacy") out.src = s.src;
                return out;
              })(),
            }
          : {}),
        ...(body.app === "pulvenia" ? { app: "pulvenia", pulvenia_at: new Date().toISOString() }
          : settings?.client_info?.pulvenia_at ? { pulvenia_at: settings.client_info.pulvenia_at } : {}),
        at: new Date().toISOString(),
      };
      const ciPatch: Record<string, any> = { client_info: clientInfo };
      if (platform === "android_apk") ciPatch.client_info_apk = clientInfo;
      const { error: ciErr } = await supabase.from("athlete_settings").update(ciPatch).eq("user_id", userId);
      if (ciErr) return reply({ ok: false, error: ciErr.message }, 500);
      // v183 — Uygulama güncelse eski "VitalArc vX hazır" bildirimleri kendiliğinden silinir.
      let clearedUpdateNotifs = 0;
      if (clientInfo.apk_code) {
        const { data: upNotifs } = await supabase
          .from("notifications")
          .select("id, payload")
          .eq("user_id", userId)
          .eq("type", "APP_UPDATE")
          .limit(100);
        const staleIds = (upNotifs || [])
          .filter((n: any) => {
            const code = Number(n?.payload?.version_code || 0);
            return code > 0 && code <= clientInfo.apk_code! && n?.payload?.kind !== "app_update_test";
          })
          .map((n: any) => n.id);
        if (staleIds.length) {
          const { error: delErr } = await supabase.from("notifications").delete().in("id", staleIds).eq("user_id", userId);
          if (!delErr) clearedUpdateNotifs = staleIds.length;
        }
      }
      return reply({ ok: true, client_info: clientInfo, cleared_update_notifs: clearedUpdateNotifs });
    }

    // v141 — Arka plan konum paylaşımı tercihi (Ayarlar → Konum). Kapatılınca kayıtlı arka plan konumu da silinir.
    if (action === "setBgLocation") {
      const enabled = body.enabled === true;
      if (enabled && settings?.manual_city_override?.trim()) {
        return reply({ ok: false, error: "Önce sabit şehir seçimini kaldır." }, 409);
      }
      const patch: Record<string, any> = { bg_location_enabled: enabled };
      if (!enabled && settings?.weather_cache?.live_gps?.source === "background") {
        const nextCache = { ...(settings.weather_cache || {}) };
        nextCache.live_gps = { ...nextCache.live_gps, source: "background_off" };
        patch.weather_cache = nextCache;
      }
      const { error: blErr } = await supabase.from("athlete_settings").update(patch).eq("user_id", userId);
      if (blErr) return reply({ ok: false, error: blErr.message }, 500);
      return reply({ ok: true, bg_location_enabled: enabled });
    }

    // v132 — Yeni APK sürümü bildirimi tercihi (Ayarlar → Uygulama sürümü kartı).
    if (action === "setAppUpdateNotify") {
      const enabled = body.enabled !== false;
      const { error: unErr } = await supabase.from("athlete_settings").update({ app_update_notify: enabled }).eq("user_id", userId);
      if (unErr) return reply({ ok: false, error: unErr.message }, 500);
      return reply({ ok: true, app_update_notify: enabled });
    }

    if (action === "update_settings") {
      const allowedFields = [
        "display_name",
        "manual_city_override",
        "birth_year",
        "gender",
        "show_gender_badge",
        "show_zodiac_badge",
        "height_cm",
        "weight_kg",
        "focus_mode",
        "device_brand",
        "device_model",
        "device_capabilities",
        "adaptive_baselines",
        "onboarding_completed",
        "cycle_length_days",
        "period_length_days",
        "base_rhr",
        "rhr_warn_threshold",
        "rhr_extreme_threshold",
        "base_hrv_min",
        "base_hrv_max",
        "hrv_warn_threshold",
        "hrv_extreme_threshold",
        "resp_warn_threshold",
        "sleep_stress_threshold",
        "skin_temp_deviation_threshold",
        "spo2_warn_threshold",
        "spo2_extreme_threshold",
      ];
      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      for (const k of allowedFields) {
        if (k in body) patch[k] = body[k] === "" ? null : body[k];
      }
      if (String(patch.manual_city_override || "").trim()) patch.bg_location_enabled = false;
      if ("birth_date" in body) {
        if (body.birth_date === "" || body.birth_date == null) {
          patch.birth_date = null;
        } else {
          const bd = parseIsoBirthDate(body.birth_date);
          if (!bd) return reply({ ok: false, error: "Doğum tarihi geçersiz. gg.aa.yyyy biçiminde gerçek bir tarih girin." }, 400);
          patch.birth_date = bd;
          patch.birth_year = Number(bd.slice(0, 4));
        }
      }
      if ("device_model" in body || "device_brand" in body) {
        const nextBrand = String(patch.device_brand ?? settings?.device_brand ?? "garmin");
        const nextModel = patch.device_model !== undefined ? patch.device_model : settings?.device_model;
        if (!("device_capabilities" in body)) {
          patch.device_capabilities = inferDeviceCapabilities(nextBrand, nextModel);
        }
        const existingCache = settings?.weather_cache || {};
        if (nextModel) {
          patch.weather_cache = {
            ...existingCache,
            garmin_device: { ...(existingCache.garmin_device || {}), name: nextModel, brand: nextBrand, source: "user_settings" },
          };
        }
      }
      const { error: setUpdErr } = await supabase.from("athlete_settings").update(patch).eq("user_id", userId);
      if (setUpdErr) {
        console.error("update_settings err:", setUpdErr);
        return reply({ ok: false, error: "Ayarlar güncellenemedi. Girilen değerleri kontrol edin." }, 400);
      }
      if ("device_brand" in patch && ["garmin", "samsung", "fitbit", "other"].includes(String(patch.device_brand))) {
        const mappedProv = patch.device_brand === "garmin" ? "garmin" : "health_connect";
        await supabase
          .from("user_integrations")
          .upsert({ user_id: userId, provider: mappedProv, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
      }
      const { data: updatedSettings } = await supabase.from("athlete_settings").select("*").eq("user_id", userId).single();
      const loc = await aktifKonumuBelirle(supabase, userId, updatedSettings, {
        liveLat: body.live_lat != null ? Number(body.live_lat) : undefined,
        liveLon: body.live_lon != null ? Number(body.live_lon) : undefined,
        liveCity: typeof body.live_city === "string" ? body.live_city.trim() : undefined,
        liveAccuracy: body.live_accuracy != null ? Number(body.live_accuracy) : undefined,
        clearLiveGps: Boolean(body.use_garmin_gps || body.clear_live_gps),
      });
      const { eveningWeather } = await havaMotoruVeAksamKadran(supabase, userId, updatedSettings, loc, ist.dateStr);
      await supabase
        .from("daily_biometrics")
        .update({ evening_weather: eveningWeather, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("log_date", ist.dateStr);
      await supabase.from("sync_logs").insert({ user_id: userId, job_type: "SETTINGS_UPDATE", status: "OK", details: { loc, eveningWeather } });
      return reply({ ok: true, loc, eveningWeather });
    }

    if (action === "havaVeKonumGuncelle") {
      const loc = await aktifKonumuBelirle(supabase, userId, settings, {
        liveLat: body.live_lat != null ? Number(body.live_lat) : undefined,
        liveLon: body.live_lon != null ? Number(body.live_lon) : undefined,
        liveCity: typeof body.live_city === "string" ? body.live_city.trim() : undefined,
        liveAccuracy: body.live_accuracy != null ? Number(body.live_accuracy) : undefined,
        clearLiveGps: Boolean(body.use_garmin_gps || body.clear_live_gps),
      });
      const { eveningWeather, forecast7d } = await havaMotoruVeAksamKadran(supabase, userId, settings, loc, ist.dateStr);
      await supabase
        .from("daily_biometrics")
        .update({ evening_weather: eveningWeather, updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("log_date", ist.dateStr);
      await supabase.from("sync_logs").insert({
        user_id: userId,
        job_type: "WEATHER_REFRESH",
        status: "OK",
        details: { city: loc.active_city, dial: eveningWeather?.dial_level ?? null, aqi: eveningWeather?.aqi_max ?? null },
      });
      return reply({ ok: true, loc, eveningWeather, forecast7d });
    }

    if (action === "ageYearReport") {
      const bdIso = parseIsoBirthDate(settings?.birth_date);
      if (!bdIso) {
        return reply({ ok: false, error: "Önce Ayarlar → Profil'den doğum tarihini gir." }, 400);
      }
      const [bY, bM, bD] = bdIso.split("-").map(Number);
      const [tY, tM, tD] = ist.dateStr.split("-").map(Number);
      const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
      const bdayIn = (y: number) => {
        const d = bM === 2 && bD === 29 && !isLeap(y) ? 28 : bD;
        return `${y}-${String(bM).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      };
      // Tamamlanan son yaş yılı: önceki doğum günü → son doğum gününden bir gün öncesi
      const thisYearBday = bdayIn(tY);
      const lastBday = ist.dateStr >= thisYearBday ? thisYearBday : bdayIn(tY - 1);
      const lastBdayYear = Number(lastBday.slice(0, 4));
      const periodStart = bdayIn(lastBdayYear - 1);
      const endDate = new Date(`${lastBday}T00:00:00Z`);
      endDate.setUTCDate(endDate.getUTCDate() - 1);
      const periodEnd = endDate.toISOString().slice(0, 10);
      const newAge = lastBdayYear - bY;
      const prevAge = newAge - 1;

      const freshYear = body.fresh === true && userId === OWNER_UUID;
      const cacheKey = freshYear ? "age_report_istanbul" : "age_report";
      const cached = settings?.weather_cache?.[cacheKey];
      // v194 — Kural tabanlı (Temel) önbellek, kullanıcı Plus/Pro'ya geçince YZ notuyla yeniden üretilir.
      const cacheUpgradable = cached?.note_source === "rules" && cached?.tier_free === true && aiAllowedForTier(effectiveTier);
      if (!body.force && cached && cached.period_end === periodEnd && cached.birth_date === bdIso && cached.note && !cacheUpgradable) {
        return reply({ ok: true, report: cached, cached: true });
      }

      const [{ data: bios, error: bioError }, { data: acts, error: actError }] = await Promise.all([
        supabase
          .from("daily_biometrics")
          .select("log_date,sleep_seconds,sleep_score,rhr,hrv_nightly_avg,steps,vo2_max,fitness_age,readiness_score")
          .eq("user_id", userId)
          .gte("log_date", periodStart)
          .lte("log_date", periodEnd)
          .order("log_date", { ascending: true })
          .limit(400),
        supabase
          .from("activities")
          .select("activity_name,activity_type,start_time_local,duration_seconds,distance_meters,calories")
          .eq("user_id", userId)
          .gte("start_time_local", freshYear ? `${periodStart}T00:00:00+03:00` : `${periodStart}T00:00:00`)
          .lte("start_time_local", freshYear ? `${periodEnd}T23:59:59.999999+03:00` : `${periodEnd}T23:59:59`)
          .order("start_time_local", { ascending: true })
          .limit(2000),
      ]);
      if (freshYear && (bioError || actError)) return reply({ ok: false, error: "Yıl kayıtları okunamadı." }, 500);
      const B = bios || [];
      const A = acts || [];
      const num = (v: any) => (v == null || v === "" ? null : Number(v));
      const avgOf = (rows: any[], key: string, pred = (n: number) => n > 0) => {
        const vals = rows.map((r) => num(r[key])).filter((n): n is number => n != null && Number.isFinite(n) && pred(n));
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      };
      const round1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
      const compareWindows = !freshYear || B.length >= 42;
      const firstWin = compareWindows ? B.slice(0, 21) : [];
      const lastWin = compareWindows ? B.slice(-21) : [];
      const totalKm = A.reduce((acc, a) => acc + (Number(a.distance_meters) || 0), 0) / 1000;
      const totalHours = A.reduce((acc, a) => acc + (Number(a.duration_seconds) || 0), 0) / 3600;
      const longest = A.reduce((best: any, a: any) => (Number(a.distance_meters) || 0) > (Number(best?.distance_meters) || 0) ? a : best, null);
      const typeCount: Record<string, number> = {};
      A.forEach((a: any) => {
        const t = String(a.activity_type || "diğer");
        typeCount[t] = (typeCount[t] || 0) + 1;
      });
      const topType = Object.entries(typeCount).sort((a, b) => b[1] - a[1])[0] || null;
      const vo2Vals = B.map((r: any) => num(r.vo2_max)).filter((n): n is number => n != null && n > 0);
      const fitAgeVals = B.map((r: any) => num(r.fitness_age)).filter((n): n is number => n != null && n > 0);
      const stats = {
        data_days: B.length,
        data_from: B[0]?.log_date || null,
        data_to: B[B.length - 1]?.log_date || null,
        activity_count: A.length,
        total_km: Math.round(totalKm * 10) / 10,
        total_hours: Math.round(totalHours * 10) / 10,
        top_activity_type: topType ? { type: topType[0], count: topType[1] } : null,
        longest_activity: longest && Number(longest.distance_meters) > 0
          ? { name: longest.activity_name, km: Math.round(Number(longest.distance_meters) / 100) / 10, date: freshYear ? new Date(Date.parse(longest.start_time_local) + 10800000).toISOString().slice(0, 10) : String(longest.start_time_local || "").slice(0, 10) }
          : null,
        avg_sleep_h: round1((avgOf(B, "sleep_seconds") ?? 0) / 3600 || null),
        avg_sleep_score: avgOf(B, "sleep_score") != null ? Math.round(avgOf(B, "sleep_score")!) : null,
        avg_steps: avgOf(B, "steps", n => freshYear ? n >= 0 : n > 0) != null
          ? Math.round(avgOf(B, "steps", n => freshYear ? n >= 0 : n > 0)!) : null,
        rhr_start: avgOf(firstWin, "rhr") != null ? Math.round(avgOf(firstWin, "rhr")!) : null,
        rhr_end: avgOf(lastWin, "rhr") != null ? Math.round(avgOf(lastWin, "rhr")!) : null,
        hrv_start: avgOf(firstWin, "hrv_nightly_avg") != null ? Math.round(avgOf(firstWin, "hrv_nightly_avg")!) : null,
        hrv_end: avgOf(lastWin, "hrv_nightly_avg") != null ? Math.round(avgOf(lastWin, "hrv_nightly_avg")!) : null,
        vo2_max_best: vo2Vals.length ? Math.max(...vo2Vals) : null,
        fitness_age_latest: fitAgeVals.length ? fitAgeVals[fitAgeVals.length - 1] : null,
      };

      const firstName = formatAthleteFirstName(settings?.display_name);
      let note: string | null = null;
      // v194 — Temel pakette YZ notu yok; kural tabanlı not gösterilir (ortak havuz / kişisel anahtar kullanılmaz).
      let noteSource: "ai" | "rules" = "rules";
      if (B.length + A.length > 0 && aiAllowedForTier(effectiveTier) && (aiConfig.isPersonal || (await checkAiQuota(supabase, userId, "ageYearReport", 3)))) {
        const { data_from, data_to, longest_activity, ...yearSummary } = stats;
        const prompt = `Sen kullanıcının sıcak, samimi ve abartısız Türkçe konuşan sağlık ve performans koçusun. Veriler geçen yaşında uygulamayı kullandığı günleri kapsar.
Veriler: ${JSON.stringify({ ...yearSummary, longest_km: longest_activity?.km })}
Görev: 3-4 cümlelik kişisel bir "yeni yaşın için" notu yaz. Gerçek rakamlardan en fazla 2-3 tanesine değin, gelişen bir şeyi takdir et, yeni yaş için tek bir somut ve uygulanabilir hedef öner. Tıbbi teşhis koyma, burç/astroloji yorumu yapma, emoji kullanma.
JSON döndür (başka metin ekleme): {"note":"..."}`;
        const aiRes = await callUserAiJson(
          supabase,
          userId,
          { aiConfig, prevAiError: integration?.ai_last_error || null },
          prompt,
          { temperature: 0.4, maxOutputTokens: 1100, feature: "age_year_report" }
        );
        if (aiConfig.isPersonal && !aiRes.ok && !isAiOff(aiRes.errorCode)) {
          return reply({
            ok: false,
            code: "PERSONAL_AI_ERROR",
            error: aiRes.errorMessage || "Kişisel YZ anahtarınız yanıt vermedi.",
          }, 502);
        }
        const txt = String(aiRes.data?.note || "").trim();
        if (txt) {
          note = txt.slice(0, 900);
          noteSource = "ai";
        } else if (!aiRes.ok) console.warn("ageYearReport AI fallback:", aiRes.debug.join(" | "));
      }
      if (!note) {
        const parts: string[] = [];
        parts.push(`${newAge} yaşın kutlu olsun${firstName ? `, ${firstName}` : ""}!`);
        if (stats.activity_count) parts.push(`Geçen yaşında ${stats.activity_count} antrenmanla toplam ${stats.total_km} km yol katettin.`);
        if (stats.rhr_start && stats.rhr_end && stats.rhr_end < stats.rhr_start) parts.push(`Dinlenik nabzın ${stats.rhr_start}'den ${stats.rhr_end} atım/dk'ya indi; kalbin daha verimli çalışıyor.`);
        else if (stats.avg_sleep_h) parts.push(`Gecelik ortalama ${stats.avg_sleep_h} saat uyudun.`);
        parts.push("Yeni yaşında haftada en az 3 gün düzenli hareket hedefini koru.");
        note = parts.join(" ");
      }

      const report = {
        birth_date: bdIso,
        period_start: periodStart,
        period_end: periodEnd,
        prev_age: prevAge,
        new_age: newAge,
        stats,
        note,
        note_source: noteSource,
        tier_free: !aiAllowedForTier(effectiveTier),
        generated_at: new Date().toISOString(),
      };
      const { data: freshAgeSet } = await supabase.from("athlete_settings").select("weather_cache").eq("user_id", userId).maybeSingle();
      const ageBaseCache = freshAgeSet?.weather_cache || settings?.weather_cache || {};
      await supabase
        .from("athlete_settings")
        .update({ weather_cache: { ...ageBaseCache, [cacheKey]: report }, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
      return reply({ ok: true, report, cached: false });
    }

    if (action === "askCoach") {
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "AI Performans Koçu Sohbeti");
      }
      if (!hasAiConsent(settings)) {
        return reply({ ok: false, code: "AI_CONSENT_REQUIRED", error: AI_CONSENT_REQUIRED_MESSAGE }, 403);
      }
      const question = String(body.question || "").replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 800);
      if (!question) return reply({ ok: false, error: "Soru boş olamaz." }, 400);
      const medicalAnswer = pulveniaMedicalAnswer(question, settings);
      if (medicalAnswer) {
        return reply({ ok: true, reply: { answer: medicalAnswer, action_items: [], suggested_rotation: null, model_used: "LOCAL_DETERMINISTIC", source: "LOCAL_DETERMINISTIC" } });
      }
      if (!aiConfig.isPersonal && !(await checkAiQuota(supabase, userId, "askCoach", 30))) {
        return reply({ ok: false, error: "Günlük koç sohbeti sınırına (30) ulaşıldı. Yarın tekrar deneyin." }, 429);
      }

      const [{ data: recentBios }, { data: recentActs }, { data: muscleActs }] = await Promise.all([
        supabase
          .from("daily_biometrics")
          .select("log_date,readiness_score,hrv_nightly_avg,rhr,sleep_score,sleep_seconds,body_battery_max,evening_weather")
          .eq("user_id", userId)
          .order("log_date", { ascending: false })
          .limit(14),
        supabase.from("activities").select("activity_name,activity_type,duration_seconds,distance_meters,avg_hr,training_load,start_time_local,exercise_sets").eq("user_id", userId).order("start_time_local", { ascending: false }).limit(15),
        muscleActivities(supabase, userId),
      ]);

      const todayBio = recentBios?.[0] || {};
      const validHrv = (recentBios || []).slice(0, 7).filter((b: any) => Number(b.hrv_nightly_avg) > 0);
      const avgHrv = validHrv.length ? Math.round(validHrv.reduce((s: number, b: any) => s + Number(b.hrv_nightly_avg), 0) / validHrv.length) : null;
      const avgHrvText = avgHrv == null ? "kayıt yok" : `${avgHrv} ms`;
      const validRhr = (recentBios || []).slice(0, 7).filter((b: any) => Number(b.rhr) > 0);
      const avgRhr = validRhr.length ? Math.round(validRhr.reduce((s: number, b: any) => s + Number(b.rhr), 0) / validRhr.length) : (settings?.base_rhr ?? 46);

      const deepContext = buildDeepAthleteContext(recentBios || [], recentActs || [], settings, muscleActs || []);
      const nextRot = deepContext.recommended_rotation;
      const prevHistory = Array.isArray(settings?.weather_cache?.coach_history) ? settings.weather_cache.coach_history.slice(-3) : [];
      const recentActSummaries = (recentActs || []).slice(0, 6).map((a: any) => ({
        type: a.activity_type,
        min: Math.round((a.duration_seconds || 0) / 60),
        km: a.distance_meters ? Number((a.distance_meters / 1000).toFixed(2)) : 0,
        avg_hr: a.avg_hr,
        load: a.training_load,
        day: a.start_time_local ? toIstanbulDateStr(a.start_time_local) : null,
      }));
      const rawEw = (knownCity(settings) && todayBio.evening_weather) || {};
      const compactWeather = rawEw.city || rawEw.temp_c != null
        ? {
            temp_c: rawEw.temp_c,
            aqi_max: rawEw.aqi_max,
            dial_level: rawEw.dial_level,
            sunset: rawEw.sunset,
            clothing_advice: rawEw.clothing_advice,
          }
        : {};

      const { data: coachCycles } = settings?.gender === "female" && !isPulvenia(settings)
        ? await supabase
            .from("menstrual_cycles")
            .select("start_date,end_date,flow_intensity")
            .eq("user_id", userId)
            .order("start_date", { ascending: false })
            .limit(6)
        : { data: [] };
      const coachCycleCtx = computeMenstrualPhaseContext(coachCycles || [], settings, ist.dateStr);
      const athletePromptCtx = buildAthletePromptContext(settings, coachCycleCtx, "chat");
      const chatStyle = coachChatStyle(settings);
      const prompt = `Sen sporcunun baş performans koçusun. ${chatStyle.voice} Türkçe yanıt ver.
Profil & Bağlam: ${athletePromptCtx}
Bugün (${todayBio.log_date || ist.dateStr}): Hazırlık ${todayBio.readiness_score ?? "--"}/100, Dinlenik Nabız ${todayBio.rhr ?? "--"} atım/dk, Uyku ${todayBio.sleep_score ?? "--"}/100, En Yüksek Enerji ${todayBio.body_battery_max ?? "--"}/100.
${coachHrvLine(todayBio.hrv_nightly_avg ?? null, avgHrv, settings)}.
7 Günlük Ort: Nabız ${avgRhr} atım/dk, Uyku Ort ${deepContext.sleep_7d_avg_h ?? "--"} sa, Uyku Borcu ${deepContext.sleep_7d_debt_h} sa.
Derin Analiz: ${JSON.stringify(deepContext)}
${MUSCLE_PROMPT_RULE}
Akşam Hava/AQI (${ist.dateStr}): ${JSON.stringify(compactWeather)}
Son Antrenmanlar: ${JSON.stringify(recentActSummaries)}
Sohbet Hafızası (yalnız konu bağlamı; cümlelerini, üslubunu ve uzunluğunu tekrarlama): ${JSON.stringify(coachChatMemory(prevHistory, question, settings))}
Soru: "${question}"
JSON döndür (başka metin ekleme): {"answer":"Kullanıcının gerçek rakamlarına dayalı Türkçe koç yanıtı: ${chatStyle.length}","action_items":["...","..."],"suggested_rotation":${nextRot ? `"${nextRot.id} veya null"` : "null"}}`;

      const coachAiRes = await callUserAiJson(
        supabase,
        userId,
        { aiConfig, prevAiError: integration?.ai_last_error || null },
        prompt,
        { temperature: 0.25, maxOutputTokens: 1100, feature: "coach_chat", userQuestion: question }
      );
      const aiAnswer = coachAiRes.ok ? coachAiRes.data : null;
      const ansText = aiAnswer?.answer || aiAnswer?.yanit || aiAnswer?.response;
      if (aiConfig.isPersonal && (!coachAiRes.ok || !ansText)) {
        return reply({
          ok: false,
          code: "PERSONAL_AI_ERROR",
          error: coachAiRes.errorMessage || "Kişisel YZ anahtarınız geçerli yanıt döndürmedi.",
        }, 502);
      }
      const qLow = question.toLowerCase();
      let fallbackAnswer = `Bugünkü Hazırlık Skorun ${todayBio.readiness_score ?? "--"}/100 (7G Ort. HRV ${avgHrvText}, Uyku Borcu ${deepContext.sleep_7d_debt_h} sa). ${nextRot ? `Sıradaki kuvvet bölgen ${nextRot.title}. ` : ""}`;
      const items: string[] = [];
      if (qLow.includes("yürüyüş") || qLow.includes("hava") || qLow.includes("akşam")) {
        const ew = knownCity(settings) ? todayBio.evening_weather : null;
        fallbackAnswer += ew
          ? `${ew.city} akşam 17:00–21:00 penceresi ${ew.temp_c ?? 13}°C, hava kalitesi ${ew.aqi_max ?? 25} (${ew.dial_level || "SARI"}).`
          : "Konumun bilinmediği için hava bilgisi veremiyorum. Ayarlar'da Konum bölümünden şehrini seçebilirsin.";
        items.push("Rahat tempo yürüyüş (Zone 2)");
        if (ew) items.push(`Gün batımı: ${ew.sunset || "17:40"}`);
      } else {
        fallbackAnswer += `Son kayıtların dinlenik nabız ortalaması ${avgRhr} atım/dk.`;
        if (nextRot) items.push(`Sıradaki kuvvet bölgen: ${nextRot.title}`);
        items.push(deepContext.sleep_7d_debt_h >= 2 ? "Bu gece uyku borcunu kapatmak için erken uyu" : "Antrenman sonrası su alımını koru");
      }

      // Bölge önerisi yalnız kuraldan gelir; YZ başka bölge ya da öneri yokken bölge yazarsa düğme çıkmaz.
      const validRot = nextRot && (coachAiRes.localContext || aiAnswer?.suggested_rotation === nextRot.id) ? nextRot.id : null;
      if (!ansText && coachAiRes.debug.length) {
        console.warn("askCoach AI fallback:", coachAiRes.debug.join(" | "));
      }
      const coachReply = ansText
        ? {
            answer: ansText,
            local_summary: coachAiRes.localContext ? fallbackAnswer : null,
            action_items: !coachAiRes.localContext && Array.isArray(aiAnswer.action_items) ? aiAnswer.action_items : items,
            suggested_rotation: validRot,
            model_used: coachAiRes.modelUsed || "models/gemini-3.6-flash",
            source: coachAiRes.modelUsed || "models/gemini-3.6-flash",
            provider_used: coachAiRes.providerUsed,
          }
        : {
            answer: fallbackAnswer,
            action_items: items,
            suggested_rotation: nextRot?.id ?? null,
            model_used: "LOCAL_DETERMINISTIC",
            source: "LOCAL_DETERMINISTIC",
          };

      const { data: freshCoachSet } = await supabase
        .from("athlete_settings")
        .select("weather_cache")
        .eq("user_id", userId)
        .maybeSingle();
      const baseCache = freshCoachSet?.weather_cache || settings?.weather_cache || {};
      const nextHistory = [...(Array.isArray(baseCache.coach_history) ? baseCache.coach_history.slice(-3) : prevHistory), { q: question, a: coachReply.answer, at: new Date().toISOString() }].slice(-6);
      await supabase
        .from("athlete_settings")
        .update({ weather_cache: { ...baseCache, coach_history: nextHistory }, updated_at: new Date().toISOString() })
        .eq("user_id", userId);

      return reply({ ok: true, reply: coachReply });
    }

    if (action === "upsertBiometric") {
      return reply({ ok: false, error: "Günlük ölçüm için uygulamayı yenile." }, 409);
    }

    if (action === "saveManualBiometrics") {
      const { log_date: logDate, changes, previous, revision } = body;
      if (typeof logDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(logDate) ||
          logDate < "0001-01-01" || logDate > ist.dateStr || !Number.isFinite(Date.parse(logDate)) ||
          new Date(logDate).toISOString().slice(0, 10) !== logDate) {
        return reply({ ok: false, error: "Geçersiz tarih." }, 400);
      }
      const limits: Record<string, number[]> = {
        body_battery_max: [0, 100], sleep_score: [0, 100], hrv_nightly_avg: [1, 300],
        rhr: [20, 220], steps: [0, 200000],
      };
      if (!changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length ||
          !previous || !Number.isSafeInteger(revision) || revision < 0) {
        return reply({ ok: false, error: "Ölçüm bilgisi eksik." }, 400);
      }
      const keys = Object.keys(changes);
      for (const key of keys) {
        const value = changes[key];
        if (!Object.hasOwn(limits, key) || !Number.isInteger(value) || value < limits[key][0] || value > limits[key][1]) {
          return reply({ ok: false, error: "Geçersiz ölçüm." }, 400);
        }
      }
      const day = (table: string) => supabase.from(table).select("*").eq("user_id", userId).eq("log_date", logDate).maybeSingle();
      const [device, manual] = await Promise.all([day("daily_biometrics"), day("manual_biometrics")]);
      const conflict = () => reply({ ok: false, error: "Kayıt değişti. Formu yeniden açıp kontrol et." }, 409);
      if (device.error || manual.error) return reply({ ok: false, error: "Ölçümler okunamadı." }, 500);
      if ((manual.data?.revision ?? 0) !== revision) return conflict();
      const patch: Record<string, number | null> = {};
      for (const key of keys) {
        const original = device.data?.[key] ?? null;
        const current = manual.data?.[key] ?? original;
        if (previous[key] !== current) return conflict();
        if (changes[key] !== current) patch[key] = changes[key] === original ? null : changes[key];
      }
      if (!Object.keys(patch).length) return reply({ ok: false, error: "Değişiklik yok." }, 400);
      const table = supabase.from("manual_biometrics");
      const write = revision
        ? table.update({ ...patch, revision: revision + 1 }).eq("user_id", userId).eq("log_date", logDate).eq("revision", revision)
        : table.insert({ ...patch, user_id: userId, log_date: logDate });
      const { data, error } = await write.select("*").maybeSingle();
      if (error?.code === "23505" || (!error && !data)) return conflict();
      if (error) return reply({ ok: false, error: "Ölçüm kaydedilemedi." }, 500);
      return reply({ ok: true, bio: data });
    }

    if (action === "undoFreshWorkout") {
      const id = body.activity_id;
      if (!Number.isSafeInteger(id) || id < Date.now() - 15 * 60000) return reply({ ok: false, error: "Geri alma süresi doldu." }, 400);
      const { data, error } = await supabase.from("activities").delete()
        .eq("user_id", userId).eq("activity_id", id).eq("source_app", "manual")
        .eq("session_comparison->>manual_entry", "true").select("activity_id").maybeSingle();
      return error || !data ? reply({ ok: false, error: "Kayıt geri alınamadı." }, 400) : reply({ ok: true });
    }

    // v154 — Kullanıcı kaydın yerini düzeltir: antrenman ya da günlük hareket. Seçim user_kind'da kalır, eşitleme ezmez.
    if (action === "setActivityKind") {
      const { activity_id: id, kind } = body;
      if (!Number.isSafeInteger(id) || !["workout", "movement"].includes(kind)) return reply({ ok: false, error: "Seçim geçersiz." }, 400);
      const { data: row, error } = await supabase.from("activities").select("session_comparison")
        .eq("user_id", userId).eq("activity_id", id).maybeSingle();
      if (error || !row) return reply({ ok: false, error: "Kayıt bulunamadı." }, error ? 500 : 404);
      const { error: saveErr } = await supabase.from("activities")
        .update({ session_comparison: { ...(row.session_comparison || {}), user_kind: kind } })
        .eq("user_id", userId).eq("activity_id", id);
      return saveErr ? reply({ ok: false, error: "Seçim kaydedilemedi." }, 500) : reply({ ok: true });
    }

    if (action === "logFreshWorkout") {
      const { activity_type: type, duration_min: minutes, avg_hr: hr, distance_km: km, total_sets: sets } = body;
      const strength = type === "strength_training";
      const start = typeof body.start_time_local === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\+03:00$/.test(body.start_time_local)
        ? Date.parse(body.start_time_local) : NaN;
      const end = start + minutes * 60000;
      const valid = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;
      if (!["walking", "running", "cycling", "strength_training"].includes(type) ||
          !valid(minutes, 1, 720) || !Number.isFinite(start) || start < Date.UTC(2000, 0) || end > Date.now() ||
          new Date(start + 10800000).toISOString().slice(0, 16) !== body.start_time_local.slice(0, 16) ||
          (km != null && km * 1000 / (minutes * 60) >= 1000) ||
          (hr != null && !valid(hr, 30, 230)) || (sets != null && (!strength || !valid(sets, 1, 100))) ||
          (km != null && (strength || !Number.isFinite(km) || km < 0.001 || km > 500))) {
        return reply({ ok: false, error: "Başlangıç, süre ve ölçümleri kontrol et." }, 400);
      }
      const muscles = body.plan_muscles;
      if (muscles != null && (!strength || !hasPlanTier(effectiveTier, "plus") || !Array.isArray(muscles) ||
          muscles.length > 6 || !muscles.every((m: string) => ["Göğüs", "Ön Kol", "Omuz", "Sırt", "Core", "Bacak"].includes(m)))) {
        return reply({ ok: false, error: "Plan seçimi geçersiz." }, 400);
      }
      const { data: nearby, error } = await supabase.from("activities").select("start_time_local,duration_seconds,activity_type,source_app")
        .eq("user_id", userId).gte("start_time_local", new Date(start - 86400000).toISOString())
        .lt("start_time_local", new Date(end).toISOString());
      if (error) return reply({ ok: false, error: "Seanslar kontrol edilemedi." }, 500);
      const overlaps = nearby.filter((r: any) => Date.parse(r.start_time_local) + r.duration_seconds * 1000 > start);
      if (overlaps.some((r: any) => r.source_app === "manual" && r.activity_type === type &&
          Date.parse(r.start_time_local) === start && r.duration_seconds === minutes * 60)) {
        return reply({ ok: false, error: "Bu seans zaten kayıtlı." }, 409);
      }
      if (overlaps.length && body.separate !== true) return reply({ ok: false, conflict: true, overlaps }, 409);
      const activity = {
        user_id: userId, activity_id: Date.now(), source_app: "manual", activity_type: type,
        activity_name: strength ? String(body.plan_name || "Kuvvet").slice(0, 80) :
          type === "running" ? "Koşu" : type === "cycling" ? "Bisiklet" : "Yürüyüş",
        start_time_local: new Date(start).toISOString(), duration_seconds: minutes * 60,
        distance_meters: km == null ? null : km * 1000, avg_speed: km == null ? null : km * 1000 / (minutes * 60),
        avg_hr: hr ?? null, session_comparison: { manual_entry: true, total_sets: sets ?? null, plan_muscles: muscles ?? [] },
        post_workout_notified_at: new Date().toISOString(),
      };
      const result = await supabase.from("activities").insert(activity);
      if (result.error?.code === "23505") return reply({ ok: false, error: "Bu seans zaten kayıtlı." }, 409);
      if (result.error) return reply({ ok: false, error: "Antrenman kaydedilemedi." }, 400);
      return reply({ ok: true, activity });
    }


    if (action === "logWorkout") {
      const mode = body.activity_type === "walking" || body.activity_type === "running" ? body.activity_type : "strength_training";
      const weightKg = Number.isFinite(Number(body.weight_kg)) ? Math.max(0, Math.min(500, Number(body.weight_kg))) : 6;
      const sets = Math.max(1, Math.min(50, Math.round(Number(body.sets ?? 4) || 4)));
      const reps = Math.max(1, Math.min(500, Math.round(Number(body.reps ?? 15) || 15)));
      const durationMin = Math.max(1, Math.min(1440, Math.round(Number(body.duration_min ?? (mode === "strength_training" ? 42 : 55)) || (mode === "strength_training" ? 42 : 55))));
      const distanceKm = Math.max(0, Math.min(500, Number(body.distance_km ?? (mode === "strength_training" ? 0 : 5.5)) || 0));
      // v122 (web v278) — Saatsiz kayıtta ölçülmemiş değer uydurulmaz: nabız yalnız kullanıcı girdiyse yazılır; bölge, rota, kadans, TE ve grafik boş kalır.
      const avgHr = Number(body.avg_hr) > 0 ? Math.max(30, Math.min(230, Math.round(Number(body.avg_hr)))) : null;
      const maxHr = Number(body.max_hr) > 0 ? Math.max(30, Math.min(240, Math.round(Number(body.max_hr)))) : null;
      const activityId = Date.now();
      const rawActName = typeof body.activity_name === "string" ? body.activity_name.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 160) : "";

      const sanitizedCustomSets = Array.isArray(body.custom_sets)
        ? body.custom_sets
            .slice(0, 50)
            .map((s: any) => {
              const sSets = Math.max(1, Math.min(50, Math.round(Number(s?.sets || 1) || 1)));
              const sReps = Math.max(1, Math.min(500, Math.round(Number(s?.reps || 1) || 1)));
              const sW = Number.isFinite(Number(s?.weight_kg)) ? Math.max(0, Math.min(500, Number(s.weight_kg))) : 0;
              const sVol = Number.isFinite(Number(s?.volume_kg)) ? Math.max(0, Math.min(500000, Number(s.volume_kg))) : Math.round(sSets * sReps * sW);
              return {
                exercise: String(s?.exercise || "Egzersiz").trim().slice(0, 80),
                muscle: String(s?.muscle || "Genel").trim().slice(0, 40),
                sets: sSets,
                reps: sReps,
                weight_kg: sW,
                volume_kg: sVol,
              };
            })
            .filter((s: any) => s.exercise.length > 0)
        : [];

      const exerciseSets =
        mode === "strength_training"
          ? (sanitizedCustomSets.length > 0
              ? sanitizedCustomSets
              : [
                  // v105 — Hareket girilmediyse kimsenin kişisel programı varsayılmaz: tek genel kayıt.
                  { exercise: "Kuvvet antrenmanı", muscle: "Tüm vücut", sets, reps, weight_kg: weightKg, volume_kg: sets * reps * weightKg },
                ])
          : null;

      const muscleHeatmap = buildMuscleHeatmapFromActivity(rawActName || "Dambıl Kuvvet", mode, sanitizedCustomSets.length > 0 ? exerciseSets : null, distanceKm * 1000, 0);
      const calEst = Math.round(durationMin * (mode === "strength_training" ? 6.4 : 7.2));
      const waterMl = Math.max(150, Math.round(durationMin * 6.5 + calEst * 0.45));
      const rehydMl = Math.max(200, Math.round((waterMl * 1.5) / 50) * 50);
      const cups = Math.max(1, Math.round((rehydMl / 250) * 2) / 2);
      const totalVol = exerciseSets ? exerciseSets.reduce((s: number, x: any) => s + Number(x.volume_kg || 0), 0) : 0;
      const actName =
        rawActName ||
        (mode === "strength_training"
          ? `Evde ${weightKg} kg Dambıl Kuvvet (${sets}x${reps})`
          : `${[knownCity(settings), mode === "running" ? "Koşu" : "Yürüyüş"].filter(Boolean).join(" ")} (${distanceKm} km)`);

      const newAct = {
        user_id: userId,
        activity_id: activityId,
        activity_name: actName,
        activity_type: mode,
        start_time_local: new Date().toISOString(),
        duration_seconds: durationMin * 60,
        distance_meters: Number((distanceKm * 1000).toFixed(2)),
        calories: calEst,
        avg_hr: avgHr,
        max_hr: maxHr,
        avg_speed: mode === "strength_training" ? 0 : Number(((distanceKm * 1000) / (durationMin * 60)).toFixed(3)),
        avg_cadence: null,
        elevation_gain: null,
        aerobic_te: null,
        anaerobic_te: null,
        training_load: null,
        start_lat: null,
        start_lon: null,
        location_name: knownCity(settings),
        hr_zones: null,
        exercise_sets: exerciseSets,
        muscle_heatmap: muscleHeatmap,
        time_series: null,
        session_comparison: {
          water_ml: waterMl,
          rehyd_ml: rehydMl,
          cups,
          verdict: mode === "strength_training"
            ? `Toplam ${totalVol} kg dambıl hacmi kaydedildi (${weightKg} kg · ${sets}x${reps}) · Ter kaybı ${waterMl} ml (Telafi: ${rehydMl} ml).`
            : `${distanceKm} km mesafe${avgHr ? ` ort. ${avgHr} atım/dk ile` : ""} tamamlandı · Ter kaybı ${waterMl} ml (Telafi: ${rehydMl} ml).`,
        },
        ai_post_workout_analysis: {
          summary: `${actName} kaydedildi (${durationMin} dk${avgHr ? `, ort. ${avgHr} atım/dk` : ""}).`,
          highlight: mode === "strength_training" ? `${totalVol} kg toplam hacim kaydedildi.` : "Aerobik baz için düzenli tempo.",
          next_step: "Seans sonrası yeterli su + protein ve gece uyku düzenini koru.",
        },
        post_workout_notified_at: new Date().toISOString(),
        source_app: "manual", // v223 — antrenman cihaz rozeti
      };

      const { error: actInsErr } = await supabase.from("activities").insert(newAct);
      if (actInsErr) {
        console.error("logWorkout insert err:", actInsErr);
        return reply({ ok: false, error: "Antrenman kaydı eklenemedi." }, 400);
      }
      await supabase.from("sync_logs").insert({ user_id: userId, job_type: "LOG_WORKOUT", status: "OK", details: { activity_id: activityId, activity_name: actName } });
      return reply({ ok: true, activity: newAct });
    }

    if (action === "gunlukGarminAnalizi" || action === "dokumaniSessizGuncelle") {
      if (action === "gunlukGarminAnalizi" && force) {
        if (!(await checkAiQuota(supabase, userId, "daily_force", 10))) {
          return reply({ ok: false, error: "Günlük zorunlu analiz sınırına (10) ulaşıldı." }, 429);
        }
      }
      const res = await runDailyAnalysisForUser(supabase, userId, settings, integration, ist, {
        isSilent: action === "dokumaniSessizGuncelle" || Boolean(body.silent),
        force,
        isCron: false,
      });
      return reply({ ok: true, ...res });
    }

    if (action === "haftalikStratejiBulteni") {
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "Haftalık Strateji AI Bülteni");
      }
      if (!aiConfig.isPersonal && !(await checkAiQuota(supabase, userId, "weekly_report", 6))) {
        return reply({ ok: false, error: "Günlük haftalık rapor üretme sınırına (6) ulaşıldı." }, 429);
      }
      try {
        const strategy = await generateWeeklyStrategyForUser(supabase, userId, settings, integration, ist, Boolean(body.notify), false);
        return reply({ ok: true, strategy });
      } catch (aiErr: any) {
        if (aiErr?.code === "PERSONAL_AI_ERROR") {
          return reply({ ok: false, code: "PERSONAL_AI_ERROR", error: aiErr.message }, aiErr.httpStatus || 502);
        }
        throw aiErr;
      }
    }

    if (action === "aylikCeoRaporu") {
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "Aylık CEO AI Raporu");
      }
      if (!aiConfig.isPersonal && !(await checkAiQuota(supabase, userId, "monthly_report", 6))) {
        return reply({ ok: false, error: "Günlük aylık rapor üretme sınırına (6) ulaşıldı." }, 429);
      }
      try {
        const report = await generateMonthlyCeoReportForUser(supabase, userId, settings, integration, ist, body.notify !== false, false);
        return reply({ ok: true, report });
      } catch (aiErr: any) {
        if (aiErr?.code === "PERSONAL_AI_ERROR") {
          return reply({ ok: false, code: "PERSONAL_AI_ERROR", error: aiErr.message }, aiErr.httpStatus || 502);
        }
        throw aiErr;
      }
    }

    if (action === "activitySplits") {
      const reqId = Number(body.activity_id);
      if (!Number.isFinite(reqId)) return reply({ ok: false, error: "Geçersiz aktivite." }, 400);
      const { data: actRow } = await supabase
        .from("activities")
        .select("activity_id, distance_meters, splits")
        .eq("user_id", userId)
        .eq("activity_id", reqId)
        .maybeSingle();
      if (!actRow) return reply({ ok: false, error: "Aktivite bulunamadı." }, 404);
      if (actRow.splits) return reply({ ok: true, splits: actRow.splits, cached: true });
      if (Number(actRow.distance_meters || 0) < 500) {
        return reply({ ok: true, splits: { source: "none", items: [] } });
      }
      const res = await fetchActivitySplitsFromGarmin(supabase, userId, integration, reqId);
      if (!res.ok) return reply({ ok: true, splits: null, reason: res.reason });
      const splits = { ...res.splits, unit_m: 1000, fetched_at: new Date().toISOString() };
      await supabase.from("activities").update({ splits }).eq("user_id", userId).eq("activity_id", reqId);
      return reply({ ok: true, splits });
    }

    if (action === "backfillActivityRoutes") {
      const rawIds = Array.isArray(body.activity_ids) ? body.activity_ids : [];
      const reqIds: number[] = [];
      for (const raw of rawIds) {
        const n = Number(raw);
        if (Number.isSafeInteger(n) && n > 0 && !reqIds.includes(n)) reqIds.push(n);
        if (reqIds.length >= 8) break;
      }
      if (!reqIds.length) return reply({ ok: true, routes: {}, checked: 0, updated: 0 });
      const { data: actRows, error: actErr } = await supabase
        .from("activities")
        .select("activity_id, start_lat, start_lon, distance_meters, activity_type, source_app, time_series, route_preview, duration_seconds, avg_cadence, elevation_gain, splits")
        .eq("user_id", userId)
        .in("activity_id", reqIds);
      if (actErr) return reply({ ok: false, error: actErr.message }, 500);
      const routes: Record<string, [number, number][]> = {};
      const recovered: Record<string, any> = {};
      const needGarmin: any[] = [];
      let updated = 0;
      for (const row of actRows || []) {
        const existingPreview = downsampleRoutePreview(row.route_preview);
        if (body.include_series === true && (!row.source_app || row.source_app === "garmin")) {
          if (needsGarminSeries(row)) {
            needGarmin.push(row);
            continue;
          }
          // Liste önbelleği, son eşitlemede tamamlanan seriden eski olabilir.
          recovered[String(row.activity_id)] = { time_series: row.time_series, splits: row.splits, route_preview: existingPreview };
        }
        if (existingPreview) {
          routes[String(row.activity_id)] = existingPreview;
          continue;
        }
        const tsRoute = normalizeRouteCoords(row.time_series?.route, 5);
        if (tsRoute) {
          const preview = downsampleRoutePreview(tsRoute);
          if (preview) {
            await supabase
              .from("activities")
              .update({ route_preview: preview })
              .eq("user_id", userId)
              .eq("activity_id", row.activity_id);
            routes[String(row.activity_id)] = preview;
            updated++;
            continue;
          }
        }
        const src = String(row.source_app || "").toLowerCase();
        if ((src === "garmin" || !src) && isOutdoorGpsRouteCandidateRow(row)) {
          needGarmin.push(row);
        }
      }
      const diag: Record<string, any> = {};
      if (needGarmin.length) {
        const { garminKey, base } = resolveGarminCredentials(integration);
        if (garminKey) {
          let bearer = "";
          try {
            bearer = await exchangeGarminBearerToken(base, garminKey, { supabase, userId, integration });
          } catch (_) {
            bearer = "";
          }
          if (bearer) {
            let refreshInFlight: Promise<string> | null = null;
            const getSt = async (path: string, accept = "application/json") => {
              try {
                let r = await fetch(`${base}${path}`, {
                  headers: { Authorization: `Bearer ${bearer}`, Accept: accept },
                  signal: AbortSignal.timeout(12000),
                });
                if (r.status === 401 && garminKey.startsWith("GCDC_")) {
                  if (!refreshInFlight) {
                    garminBearerCache.delete(`${base}::${garminKey}`);
                    refreshInFlight = exchangeGarminBearerToken(base, garminKey, {
                      supabase,
                      userId,
                      integration,
                      forceRefresh: true,
                    }).finally(() => {
                      refreshInFlight = null;
                    });
                  }
                  bearer = await refreshInFlight;
                  r = await fetch(`${base}${path}`, {
                    headers: { Authorization: `Bearer ${bearer}`, Accept: accept },
                    signal: AbortSignal.timeout(12000),
                  });
                }
                if (!r.ok) return { status: r.status, data: null, text: "" };
                if (accept === FIT_ACCEPT) return { status: r.status, data: await readGarminFit(r), text: "" };
                if (accept.includes("xml")) {
                  return { status: r.status, data: null, text: await r.text() };
                }
                return { status: r.status, data: await r.json(), text: "" };
              } catch (_) {
                return { status: 0, data: null, text: "" };
              }
            };
            for (const row of needGarmin) {
              const id = Number(row.activity_id);
              const wantsRoute = !downsampleRoutePreview(row.route_preview) && isOutdoorGpsRouteCandidateRow(row);
              const result = await recoverGarminActivity(getSt, row, null, wantsRoute);
              diag[String(id)] = result.diag;
              const { patch } = result;
              if (!patch.time_series.fit_checked && !patch.time_series.route && !hasSamples(patch.time_series.hr)) continue;
              const { error: updErr } = await supabase
                .from("activities")
                .update(patch)
                .eq("user_id", userId)
                .eq("activity_id", id);
              if (!updErr) {
                if (patch.route_preview) routes[String(id)] = patch.route_preview;
                if (body.include_series === true) recovered[String(id)] = patch;
                updated++;
              }
            }
          } else {
            diag._auth = "no_bearer";
          }
        } else {
          diag._auth = "no_garmin_key";
        }
      }
      if (Object.keys(diag).length) console.log("backfill_route_diag", JSON.stringify(diag));
      return reply({ ok: true, routes, recovered, checked: (actRows || []).length, updated, diag });
    }

    if (action === "yeniAntrenmanKontrol" || action === "sonAntrenmaniManuelAnalizEt") {
      if (action === "sonAntrenmaniManuelAnalizEt") {
        if (!hasPlanTier(effectiveTier, "pro")) {
          return upgradeRequiredResp(reply, "pro", "Antrenman Sonrası AI Analizi");
        }
        if (!aiConfig.isPersonal && !(await checkAiQuota(supabase, userId, "workout_manual", 15))) {
          return reply({ ok: false, error: "Günlük manuel antrenman analizi sınırına (15) ulaşıldı." }, 429);
        }
      }
      const { garminKey } = resolveGarminCredentials(integration);
      if (garminKey) {
        await syncFromGarminForUser(supabase, userId, ist.dateStr, settings, integration, { onlyActivities: true });
      }

      const { data: latestActs } = await supabase
        .from("activities")
        .select("*")
        .eq("user_id", userId)
        .order("start_time_local", { ascending: false })
        .limit(8);

      if (!latestActs || latestActs.length === 0) {
        return reply({ ok: true, message: "Analiz edilecek aktivite bulunamadı." });
      }

      let targetAct = latestActs[0];
      if (body.activity_id) {
        const reqActId = Number(body.activity_id);
        const foundInLatest = latestActs.find((a: any) => Number(a.activity_id) === reqActId);
        if (foundInLatest) {
          targetAct = foundInLatest;
        } else if (Number.isFinite(reqActId)) {
          const { data: exactAct } = await supabase
            .from("activities")
            .select("*")
            .eq("user_id", userId)
            .eq("activity_id", reqActId)
            .maybeSingle();
          if (exactAct) targetAct = exactAct;
        }
      }

      const shouldNotify = action === "yeniAntrenmanKontrol"
        ? (!targetAct.post_workout_notified_at || Boolean(body.notify))
        : Boolean(body.notify !== false);

      const athleteCtx = buildAthletePromptContext(settings, undefined, "workout");
      const canWorkoutAi = hasPlanTier(effectiveTier, "pro");
      let res: any;
      try {
        res = await analyzeAndNotifyWorkout(
          supabase,
          userId,
          targetAct,
          latestActs,
          geminiKey,
          shouldNotify,
          settings?.display_name,
          allowSystemGemini,
          athleteCtx,
          canWorkoutAi,
          integration,
          action === "sonAntrenmaniManuelAnalizEt"
        );
      } catch (aiErr: any) {
        if (aiErr?.code === "PERSONAL_AI_ERROR") {
          return reply({ ok: false, code: "PERSONAL_AI_ERROR", error: aiErr.message }, aiErr.httpStatus || 502);
        }
        throw aiErr;
      }

      await supabase.from("sync_logs").insert({
        user_id: userId,
        job_type: "WORKOUT_CHECK",
        status: "OK",
        details: { activity_id: targetAct.activity_id, activity_name: targetAct.activity_name, notified: Boolean(res.notification) },
      });

      return reply({
        ok: true,
        activity_id: targetAct.activity_id,
        comparison: res.comparison,
        ai_post_workout_analysis: res.ai_post_workout_analysis,
        notification: res.notification,
      });
    }

    if (action === "issueHealthConnectSyncToken") {
      const tokenVer = Number(settings?.notif_token_version ?? 1) || 1;
      const token = await signHcSyncToken(supabase, userId, tokenVer);
      if (!token) {
        return reply({ ok: false, error: "Health Connect senkron tokenı üretilemedi." }, 500);
      }
      return reply({ ok: true, token });
    }

    // v178 — EKG kaydı için kişisel YZ yorumu: EKG'yi kullanıcının nabız/uyku/HRV/antrenman/tansiyon verisiyle
    // birlikte 2-3 cümlede yorumlar. Kayıt başına bir kez üretilir ve ecg_records.ai_comment'e yazılır.
    if (action === "ecgComment") {
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "EKG YZ Yorumu");
      }
      const ecgId = String(body.ecg_id || "").trim();
      if (!/^[0-9a-f-]{36}$/i.test(ecgId)) return reply({ ok: false, error: "Geçersiz EKG kaydı." }, 400);
      const { data: ecg } = await supabase
        .from("ecg_records")
        .select("*")
        .eq("id", ecgId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!ecg) return reply({ ok: false, error: "EKG kaydı bulunamadı." }, 404);
      if (ecg.ai_comment) return reply({ ok: true, comment: ecg.ai_comment, cached: true });

      if (!aiConfig.isPersonal && !(await checkAiQuota(supabase, userId, "ecg_comment", 30))) {
        return reply({ ok: false, error: "Günlük EKG yorum limitine ulaşıldı." }, 429);
      }

      const recMs = Date.parse(ecg.recorded_at);
      const recDate = new Date(recMs + 3 * 3600 * 1000).toISOString().slice(0, 10);
      const from14 = new Date(recMs - 14 * 86400 * 1000 + 3 * 3600 * 1000).toISOString().slice(0, 10);
      const from48hIso = new Date(recMs - 48 * 3600 * 1000).toISOString();
      const from7dIso = new Date(recMs - 7 * 86400 * 1000).toISOString();
      const [{ data: bios }, { data: acts }, { data: bps }, { data: prevEcgs }] = await Promise.all([
        supabase
          .from("daily_biometrics")
          .select("log_date, rhr, hrv_nightly_avg, sleep_seconds, sleep_score, stress_avg, readiness_score")
          .eq("user_id", userId)
          .gte("log_date", from14)
          .lte("log_date", recDate)
          .order("log_date", { ascending: false })
          .limit(15),
        supabase
          .from("activities")
          .select("activity_type, start_time_local, duration_seconds, avg_hr, training_load")
          .eq("user_id", userId)
          .gte("start_time_local", from48hIso)
          .lte("start_time_local", new Date(recMs).toISOString())
          .order("start_time_local", { ascending: false })
          .limit(6),
        supabase
          .from("blood_pressure_logs")
          .select("measured_at, systolic, diastolic, pulse_bpm")
          .eq("user_id", userId)
          .gte("measured_at", from7dIso)
          .lte("measured_at", new Date(recMs + 6 * 3600 * 1000).toISOString())
          .order("measured_at", { ascending: false })
          .limit(3),
        supabase
          .from("ecg_records")
          .select("recorded_at, classification, avg_hr")
          .eq("user_id", userId)
          .lt("recorded_at", ecg.recorded_at)
          .order("recorded_at", { ascending: false })
          .limit(3),
      ]);

      const bioList = bios || [];
      const sameDay = bioList.find((b: any) => b.log_date === recDate) || null;
      const rhrVals = bioList.map((b: any) => Number(b.rhr)).filter((v: number) => Number.isFinite(v) && v > 0);
      const rhr14 = rhrVals.length ? Math.round(rhrVals.reduce((a: number, b: number) => a + b, 0) / rhrVals.length) : null;
      const hrvVals = bioList.map((b: any) => Number(b.hrv_nightly_avg)).filter((v: number) => Number.isFinite(v) && v > 0);
      const hrv14 = hrvVals.length ? Math.round(hrvVals.reduce((a: number, b: number) => a + b, 0) / hrvVals.length) : null;
      const hoursBefore = (time: string) => Math.round((recMs - Date.parse(time)) / 3600000);
      const ctx = {
        ekg: {
          ritim: ecg.classification,
          ortalama_nabiz: ecg.avg_hr,
          belirtiler: ecg.symptoms || null,
          pr_ms: ecg.pr_ms,
          qrs_ms: ecg.qrs_ms,
          qtc_ms: ecg.qtc_ms,
        },
        o_gun: sameDay
          ? {
              dinlenik_nabiz: sameDay.rhr,
              hrv: sameDay.hrv_nightly_avg,
              uyku_saat: sameDay.sleep_seconds != null ? Math.round((Number(sameDay.sleep_seconds) / 3600) * 10) / 10 : null,
              uyku_skoru: sameDay.sleep_score,
              stres: sameDay.stress_avg,
              hazirlik: sameDay.readiness_score,
            }
          : null,
        son14g_ortalama: { dinlenik_nabiz: rhr14, hrv: hrv14 },
        son48s_antrenman: (acts || []).map((a: any) => ({
          tur: a.activity_type,
          kac_saat_once: hoursBefore(a.start_time_local),
          dk: a.duration_seconds != null ? Math.round(Number(a.duration_seconds) / 60) : null,
          ort_nabiz: a.avg_hr,
          yuk: a.training_load,
        })),
        son7g_tansiyon: (bps || []).map((b: any) => ({ kac_saat_once: hoursBefore(b.measured_at), deger: `${b.systolic}/${b.diastolic}`, nabiz: b.pulse_bpm })),
        onceki_ekg: (prevEcgs || []).map((e: any) => ({ kac_saat_once: hoursBefore(e.recorded_at), ritim: e.classification, ortalama_nabiz: e.avg_hr })),
      };

      const prompt = `Bir sağlık ve spor uygulamasında, kullanıcının saat EKG kaydı için kısa bir kişisel yorum yazıyorsun.
Kurallar:
- Türkçe, sade, samimi; en fazla 3 kısa cümle, toplam 60 kelimeyi geçme.
- Yalnızca verilen veriye dayan; olmayan veriden söz etme, sayı uydurma.
- EKG nabzını kullanıcının kendi dinlenik nabzı, uykusu, HRV'si, son antrenmanı veya tansiyonuyla ilişkilendir (en anlamlı 1-2 bağlantı yeterli).
- Tanı koyma, hastalık adı tahmin etme, ilaç veya doz önerme.
- Ritim "afib" ise yorumun sonunda mutlaka bu sonucu bir hekimle paylaşmasını söyle.
- Ritim "inconclusive" veya "poor_recording" ise tekrar ölçüm için pratik bir koşul öner (dinlenmiş, oturur, kol sabit).
Veri: ${JSON.stringify(ctx)}
JSON döndür (başka metin ekleme): {"comment":"..."}`;

      const ecgAiRes = await callUserAiJson(
        supabase,
        userId,
        { aiConfig, prevAiError: integration?.ai_last_error || null },
        prompt,
        { temperature: 0.3, maxOutputTokens: 800, feature: "ecg_comment" }
      );
      let comment = typeof ecgAiRes.data?.comment === "string" ? ecgAiRes.data.comment.trim() : "";
      if (ecgAiRes.localContext) {
        const rate = Number(ecg.avg_hr);
        const resting = Number(sameDay?.rhr || rhr14);
        const comparison = rate > 0 && resting > 0
          ? `EKG ortalaması ${rate} atım/dk, ${sameDay?.rhr ? "o günün dinlenik nabzı" : "son 14 günün dinlenik nabız ortalaması"} ${resting} atım/dk.`
          : "Karşılaştırma için yeterli nabız kaydı yok.";
        const note = ecg.classification === "afib" ? " Bu kaydı hekiminle paylaş." :
          ecg.classification === "inconclusive" ? " Kayıt sınıflandırılamadı. Dinlenirken tekrar ölçebilirsin." : "";
        return reply({ ok: true, comment: `Pulvenia karşılaştırması · ${comparison}${note}`, cached: false });
      }
      if (!ecgAiRes.ok || !comment) {
        if (ecgAiRes.debug.length) console.warn("ecgComment AI:", ecgAiRes.debug.join(" | "));
        if (aiConfig.isPersonal || isAiOff(ecgAiRes.errorCode)) {
          return reply({
            ok: false,
            ...(aiConfig.isPersonal ? { code: "PERSONAL_AI_ERROR" } : { code: ecgAiRes.errorCode }),
            error: ecgAiRes.errorMessage || "YZ yorumu şu an üretilemedi.",
          }, aiConfig.isPersonal ? 502 : 400);
        }
        return reply({ ok: false, error: "YZ yorumu şu an üretilemedi. Biraz sonra tekrar dene." }, 502);
      }
      comment = comment.replace(/\s+/g, " ").slice(0, 600);
      if (ecg.classification === "afib" && !/hekim|doktor/i.test(comment)) {
        comment += " Bu sonucu bir hekimle paylaş.";
      }
      await supabase
        .from("ecg_records")
        .update({ ai_comment: comment, ai_comment_at: new Date().toISOString() })
        .eq("id", ecgId)
        .eq("user_id", userId);
      return reply({ ok: true, comment, cached: false });
    }

    // v181 — Tansiyon listesi ekran görüntüsü (Samsung Health Monitor "Tüm değerler" vb.) YZ ile okunur.
    // Samsung saat ölçümlerini Health Connect'e yazmadığı için bu, saatteki ölçümleri almanın yoludur.
    if (action === "parseBpScreenshot") return reply({ ok: false, error: "Taramadan önce uygulamayı güncelleyin." }, 409);
    if (action === "previewBpScreenshot") {
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "Tansiyon Ekran Görüntüsü AI Okuma");
      }
      const b64 = String(body.file_base64 || "").replace(/^data:[^;]+;base64,/, "").trim();
      const mimeRaw = String(body.mime_type || "").toLowerCase().trim();
      const mime = mimeRaw === "image/jpg" ? "image/jpeg" : mimeRaw;
      if (!b64 || b64.length > 11_500_000 || !["image/png", "image/jpeg", "image/webp"].includes(mime)) {
        return reply({ ok: false, error: "Geçerli bir ekran görüntüsü yükleyin (PNG/JPG, en fazla 8 MB)." }, 400);
      }
      // v80 — Uzun listeler istemcide parçalara bölünür (part_index / part_total). Günlük kota yükleme başına (ilk parça)
      // düşer; parçalar için ayrıca geniş bir üst sınır vardır.
      const partTotal = Math.min(20, Math.max(1, Math.round(Number(body.part_total) || 1)));
      const partIndex = Math.min(partTotal - 1, Math.max(0, Math.round(Number(body.part_index) || 0)));
      const appHintRaw = String(body.app_hint || "").toLowerCase();
      // v82 (web v191) — Uygulama ipucu marka bağımsız: küçük harfli kısa marka adı (samsung, omron, withings, huawei…).
      const appHint = /^[a-z0-9]{2,24}$/.test(appHintRaw) && appHintRaw !== "other" ? appHintRaw : "";
      if (!aiConfig.isPersonal) {
        if (partIndex === 0 && !(await checkAiQuota(supabase, userId, "parse_bp_screenshot", 20))) {
          return reply({ ok: false, error: "Günlük tansiyon görüntü okuma limitine ulaşıldı." }, 429);
        }
        if (!(await checkAiQuota(supabase, userId, "parse_bp_screenshot_part", 200))) {
          return reply({ ok: false, error: "Günlük tansiyon görüntü okuma limitine ulaşıldı." }, 429);
        }
      }

      const nowIst = new Date(Date.now() + 3 * 3600 * 1000);
      const todayIst = nowIst.toISOString().slice(0, 10);
      const bpPrompt = `Bu bir tansiyon ölçüm listesinin ekran görüntüsü (ör. Samsung Health Monitor "Tüm değerler", Samsung Health, OMRON connect, Withings, Huawei Sağlık, Beurer).
Bugünün tarihi (Türkiye saati): ${todayIst}. Yıl veya tarih eksikse date null olsun. Tarih ve saat tahmin etme.
Türkçe ay kısaltmaları: Oca, Şub, Mar, Nis, May, Haz, Tem, Ağu, Eyl, Eki, Kas, Ara.
Görüntüdeki HER ölçüm satırını çıkar. Grafik eksenlerini, ortalama/aralık özetlerini (ör. "119-138") ve hedef çizgilerini ölçüm sayma.
Her ölçüm için: date "YYYY-MM-DD", time "HH:MM" (24 saat; yoksa null), systolic, diastolic, pulse_bpm (yoksa null).
Okuyamadığın satırı atla, değer uydurma. Her ölçümü yalnızca bir kez yaz.${
        partTotal > 1
          ? `\nBu görüntü uzun bir listenin ${partIndex + 1}/${partTotal}. parçasıdır: üst veya alt kenarda yarım kesilmiş satırları atla; hiç tam satır yoksa boş liste döndür.`
          : ""
      }
Ayrıca ekranın hangi uygulamaya / markaya ait olduğunu belirt: "app" küçük harfli, boşluksuz marka adı (ör. "samsung" = Samsung Health Monitor / Samsung Health — Galaxy Watch ölçümleri, "omron", "withings", "huawei", "beurer", "ihealth"); anlaşılmıyorsa "other".
Ölçümün cihaz türünü belirt: "device_type": "watch" (akıllı saat), "cuff" (kol / üst kol tansiyon aleti), "wrist" (bilek tansiyon aleti) veya "unknown".
Yalnızca JSON döndür: {"app":"samsung","device_type":"watch","readings":[{"date":"2026-12-09","time":"11:45","systolic":122,"diastolic":82,"pulse_bpm":77}]}`;

      const bpAiRes = await callUserAiJson(
        supabase,
        userId,
        { aiConfig, prevAiError: integration?.ai_last_error || null },
        bpPrompt,
        {
          feature: "bp_ocr",
          files: [{ mimeType: mime, dataBase64: b64 }],
          temperature: 0.1,
          maxOutputTokens: 3000,
          timeoutMs: 24000,
          totalDeadlineMs: 50000,
        }
      );
      if (!bpAiRes.ok) {
        if (bpAiRes.isPersonalKey || isAiOff(bpAiRes.errorCode) || bpAiRes.errorCode === "NO_API_KEY") {
          return reply({
            ok: false,
            ...(bpAiRes.isPersonalKey ? { code: "PERSONAL_AI_ERROR" } : { code: bpAiRes.errorCode }),
            error: bpAiRes.errorMessage || "Ekran görüntüsü okunamadı.",
          }, bpAiRes.isPersonalKey ? 502 : bpAiRes.errorCode === "NO_API_KEY" ? 400 : 400);
        }
        return reply({ ok: false, error: `Ekran görüntüsü okunamadı (${bpAiRes.errorMessage || "yanıt boş"}).` }, 502);
      }
      const bpParsed: any = bpAiRes.data;
      const rawList = Array.isArray(bpParsed?.readings) ? bpParsed.readings : Array.isArray(bpParsed) ? bpParsed : null;
      if (!rawList) {
        return reply({ ok: false, error: "Ekran görüntüsü okunamadı (yanıt boş)." }, 502);
      }

      // v182/v82 — Ekranın uygulaması ölçüm cihazı rozetine dönüşür. Marka istemcide `device_source_catalog` ile eşleşir
      // (samsung.health.monitor = Galaxy Watch, omron.connect.screenshot = OMRON kol aleti, <marka>.screenshot = diğerleri).
      // Katalogda olmayan markada türü korumak için kol / bilek aleti `measurement_location`'a yazılır.
      const shotAppModel = String(bpParsed?.app || "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
      const shotApp = appHint || (shotAppModel.length >= 2 && shotAppModel !== "other" ? shotAppModel : "");
      const shotOrigin = shotApp === "samsung"
        ? "samsung.health.monitor"
        : shotApp === "omron"
        ? "omron.connect.screenshot"
        : shotApp
        ? `${shotApp}.screenshot`
        : null;
      const shotType = String(bpParsed?.device_type || "").toLowerCase();
      const shotLocation = shotType === "cuff" ? "upper_arm" : shotType === "wrist" ? "wrist" : null;
      const intIn = (v: any, min: number, max: number): number | null => {
        if (v == null || v === "") return null;
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= min && n <= max ? n : null;
      };
      // Önizleme salt okunur. Eksik zamanı kullanıcı tamamlar.
      const readings = rawList.slice(0, 60).map((r: any) => ({
        date: /^\d{4}-\d{2}-\d{2}$/.test(r?.date) ? r.date : "",
        time: /^([01]?\d|2[0-3]):[0-5]\d$/.test(r?.time) ? String(r.time).padStart(5, "0") : "",
        systolic: intIn(r?.systolic, 60, 260),
        diastolic: intIn(r?.diastolic, 30, 180),
        pulse_bpm: intIn(r?.pulse_bpm, 25, 240),
        origin_app: shotOrigin,
        measurement_location: shotLocation,
      }));
      return reply({ ok: true, app: shotApp || null, readings, truncated: rawList.length > readings.length });
    }

    if (action === "parseEcgDocument") {
      // v173 — EKG AI okuma, tahlil/tartı okuyucularla aynı kademede: Pro (deneme dahil). Manuel EKG girişi ücretsiz.
      if (!hasPlanTier(effectiveTier, "pro")) {
        return upgradeRequiredResp(reply, "pro", "EKG PDF/Görsel AI Okuma");
      }
      const b64 = String(body.file_base64 || "").replace(/^data:[^;]+;base64,/, "").trim();
      const mimeType = String(body.mime_type || "").toLowerCase().trim();
      const allowedMimes = new Set(["application/pdf", "image/png", "image/jpeg", "image/jpg", "image/webp"]);
      const normMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;
      if (!b64 || b64.length > 11_500_000 || !allowedMimes.has(mimeType)) {
        return reply({ ok: false, error: "Geçerli bir EKG PDF veya görsel dosyası yükleyin (en fazla 8 MB)." }, 400);
      }

      // v172 — Aynı dosya ikinci kez yüklenirse Gemini çağrılmadan mevcut kayıt döner (kota harcanmaz).
      const fileSha = Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(b64)))
      ).map((x) => x.toString(16).padStart(2, "0")).join("");
      const { data: dupEcg } = await supabase
        .from("ecg_records")
        .select("*")
        .eq("user_id", userId)
        .eq("file_sha256", fileSha)
        .maybeSingle();
      // v179 — Kaynak dosya (PDF/görsel) özel `ecg-files` kovasına <user_id>/<ecg_id>.<ext> olarak yazılır;
      // sonuç ekranı EKG izini buradan çizer. Hata kaydı engellemez.
      const attachSourceFile = async (rec: any): Promise<any> => {
        if (!rec?.id || rec.source_path) return rec;
        try {
          const ext = normMime === "application/pdf" ? "pdf" : normMime.split("/")[1] || "bin";
          const path = `${userId}/${rec.id}.${ext}`;
          const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const { error: upErr } = await supabase.storage
            .from("ecg-files")
            .upload(path, bin, { contentType: normMime, upsert: true });
          if (upErr) {
            console.warn("ecg file upload:", upErr.message);
            return rec;
          }
          const { data: upd } = await supabase
            .from("ecg_records")
            .update({ source_path: path, source_mime: normMime })
            .eq("id", rec.id)
            .eq("user_id", userId)
            .select("*")
            .maybeSingle();
          return upd || { ...rec, source_path: path, source_mime: normMime };
        } catch (e: any) {
          console.warn("ecg file attach:", String(e?.message || e));
          return rec;
        }
      };

      if (dupEcg) {
        const withFile = await attachSourceFile(dupEcg);
        return reply({ ok: true, duplicate: true, parsed: withFile, record: withFile });
      }

      if (!aiConfig.isPersonal) {
        const quotaOk = await checkAiQuota(supabase, userId, "parse_ecg_document", 20);
        if (!quotaOk) {
          return reply({ ok: false, error: "Günlük EKG AI okuma limitine ulaştınız. Manuel kayıt ekleyebilirsiniz." }, 429);
        }
      }

      const ecgPrompt = `Sen Samsung Health Monitor, Apple Watch veya klinik 1-kanallı EKG PDF/ekran görüntüsünden yapılandırılmış veri çıkaran bir ayrıştırıcısın.
Yalnızca belgede açıkça yazan alanları aktar. EKG dalgasını yorumlama. Sınıflandırma yazmıyorsa null döndür.
- recorded_at: Ölçüm tarihi ve saati varsa ISO 8601 formatında (+03:00 Türkiye saatiyle, örn "2026-12-08T14:22:00+03:00"), yoksa null.
- classification: "sinus_rhythm" (Sinüs Ritmi / Normal), "afib" (Atriyal Fibrilasyon / AFib), "high_hr" (Yüksek Nabız / Taşikardi), "low_hr" (Düşük Nabız / Bradikardi), "inconclusive" (Sonuçsuz / Belirsiz) veya "poor_recording" (Zayıf Kayıt).
- avg_hr: Ortalama kalp hızı (bpm tam sayı), yoksa null.
- symptoms: Belgede seçili veya yazılı semptomlar varsa kısa Türkçe özet, yoksa null.
- pr_ms: PR aralığı (ms tam sayı), yoksa null.
- qrs_ms: QRS süresi (ms tam sayı), yoksa null.
- qtc_ms: QTc aralığı (ms tam sayı), yoksa null.
- device: Kaydı yapan cihaz adı (örn "Galaxy Watch Ultra"), yoksa null.
- duration_s: Kayıt süresi saniye (başlangıç ve bitiş saati varsa farkı, örn 30), yoksa null.
- ai_summary: Yalnızca belgede açıkça yazan cihaz sonucunu sade Türkçe ile aktar. Dalga şeklinden tanı veya sınıf çıkarma. Belgede sonuç yoksa ai_summary ve classification için null döndür.

Bulamadığın alanları uydurma, null döndür. Yalnızca geçerli JSON nesnesi döndür.`;

      const ecgDocAiRes = await callUserAiJson(
        supabase,
        userId,
        { aiConfig, prevAiError: integration?.ai_last_error || null },
        ecgPrompt,
        {
          feature: "ecg_ocr",
          files: [
            {
              mimeType: normMime,
              dataBase64: b64,
              filename: normMime === "application/pdf" ? "ecg.pdf" : "ecg.jpg",
            },
          ],
          temperature: 0.1,
          maxOutputTokens: 800,
          timeoutMs: 30000,
          totalDeadlineMs: 50000,
          preferPdfModels: true,
        }
      );

      if (!ecgDocAiRes.ok || !ecgDocAiRes.data || typeof ecgDocAiRes.data !== "object") {
        if (ecgDocAiRes.isPersonalKey || isAiOff(ecgDocAiRes.errorCode) || ecgDocAiRes.errorCode === "NO_API_KEY") {
          return reply({
            ok: false,
            ...(ecgDocAiRes.isPersonalKey ? { code: "PERSONAL_AI_ERROR" } : { code: ecgDocAiRes.errorCode }),
            error: ecgDocAiRes.errorMessage || "EKG belgesi okunamadı.",
          }, ecgDocAiRes.isPersonalKey ? 502 : 400);
        }
        return reply({ ok: false, error: `EKG belgesi okunamadı (${ecgDocAiRes.errorMessage || "yanıt boş"}).` }, 502);
      }
      const parsedRaw: any = ecgDocAiRes.data;

      const validCls = new Set(["sinus_rhythm", "afib", "high_hr", "low_hr", "inconclusive", "poor_recording"]);
      const rawCls = String(parsedRaw.classification || "inconclusive").toLowerCase().trim();
      const classification = validCls.has(rawCls) ? rawCls : "inconclusive";

      let recordedAtIso = new Date().toISOString();
      if (typeof parsedRaw.recorded_at === "string" && parsedRaw.recorded_at.trim()) {
        let ts = parsedRaw.recorded_at.trim().replace(" ", "T");
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(ts)) {
          ts = ts.length === 16 ? `${ts}:00+03:00` : `${ts}+03:00`;
        }
        const dt = new Date(ts);
        if (!Number.isNaN(dt.getTime())) recordedAtIso = dt.toISOString();
      }

      const clampInt = (v: any, min: number, max: number): number | null => {
        if (v == null || v === "") return null;
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= min && n <= max ? n : null;
      };

      const parsed = {
        recorded_at: recordedAtIso,
        classification,
        avg_hr: clampInt(parsedRaw.avg_hr, 25, 240),
        symptoms: parsedRaw.symptoms ? String(parsedRaw.symptoms).trim().slice(0, 240) : null,
        pr_ms: clampInt(parsedRaw.pr_ms, 60, 450),
        qrs_ms: clampInt(parsedRaw.qrs_ms, 40, 300),
        qtc_ms: clampInt(parsedRaw.qtc_ms, 250, 700),
        ai_summary: parsedRaw.ai_summary ? String(parsedRaw.ai_summary).trim().slice(0, 600) : null,
        device: parsedRaw.device ? String(parsedRaw.device).trim().slice(0, 80) : null,
        duration_s: clampInt(parsedRaw.duration_s, 5, 600),
      };

      let savedRecord: any = null;
      if (body.auto_save !== false) {
        // v179 — Samsung her paylaşımda PDF'i yeniden üretir (dosya özeti değişir). Aynı ölçüm: ±2 dk içinde
        // aynı ritim sonucu. Yeni kayıt açılmaz; eksik alanlar (cihaz, süre, aralıklar, dosya) mevcut kayda eklenir.
        const recMs = Date.parse(parsed.recorded_at);
        const { data: nearEcgs } = await supabase
          .from("ecg_records")
          .select("*")
          .eq("user_id", userId)
          .eq("classification", parsed.classification)
          .gte("recorded_at", new Date(recMs - 120_000).toISOString())
          .lte("recorded_at", new Date(recMs + 120_000).toISOString())
          .order("created_at", { ascending: true })
          .limit(1);
        const near = nearEcgs?.[0];
        if (near) {
          const patch: Record<string, unknown> = {};
          for (const k of ["avg_hr", "symptoms", "pr_ms", "qrs_ms", "qtc_ms", "ai_summary", "device", "duration_s"] as const) {
            if (near[k] == null && (parsed as any)[k] != null) patch[k] = (parsed as any)[k];
          }
          let merged = near;
          if (Object.keys(patch).length) {
            const { data: upd } = await supabase
              .from("ecg_records")
              .update(patch)
              .eq("id", near.id)
              .eq("user_id", userId)
              .select("*")
              .maybeSingle();
            if (upd) merged = upd;
          }
          merged = await attachSourceFile(merged);
          return reply({ ok: true, duplicate: true, parsed: merged, record: merged });
        }

        const { data: insRec, error: insErr } = await supabase
          .from("ecg_records")
          .insert({
            user_id: userId,
            recorded_at: parsed.recorded_at,
            classification: parsed.classification,
            avg_hr: parsed.avg_hr,
            symptoms: parsed.symptoms,
            pr_ms: parsed.pr_ms,
            qrs_ms: parsed.qrs_ms,
            qtc_ms: parsed.qtc_ms,
            source: "pdf_ai",
            ai_summary: parsed.ai_summary,
            device: parsed.device,
            duration_s: parsed.duration_s,
            file_sha256: fileSha,
          })
          .select("*")
          .single();
        if (insErr && insErr.code === "23505") {
          const { data: raced } = await supabase
            .from("ecg_records")
            .select("*")
            .eq("user_id", userId)
            .eq("file_sha256", fileSha)
            .maybeSingle();
          return reply({ ok: true, duplicate: true, parsed: raced || parsed, record: raced || null });
        }
        if (insErr) {
          return reply({ ok: false, error: `EKG kaydedilemedi: ${insErr.message}` }, 500);
        }
        savedRecord = await attachSourceFile(insRec);
      }

      return reply({ ok: true, parsed, record: savedRecord });
    }

    if (action === "testAiConfig") {
      if (!aiAllowedForTier(effectiveTier)) {
        return upgradeRequiredResp(reply, "plus", "Kendi YZ anahtarın");
      }
      if (!(await checkAiQuota(supabase, userId, "test_ai_config", 30))) {
        return reply({ ok: false, error: "Çok fazla bağlantı testi yapıldı. Lütfen biraz bekleyin." }, 429);
      }
      const reqProvider = normalizeAiProvider(body.ai_provider);
      if (reqProvider === "system") {
        return reply({ ok: false, error: "Test etmek için Gemini, OpenAI veya Anthropic seçin." }, 400);
      }
      let cleanModel: string | null = null;
      try {
        cleanModel = validateAiModelId(body.ai_model);
      } catch (mErr: any) {
        return reply({ ok: false, error: mErr.message }, 400);
      }
      const rawKey = typeof body.ai_api_key === "string" ? body.ai_api_key.trim() : "";
      const effectiveKey = rawKey || (aiConfig.provider === reqProvider ? aiConfig.apiKey : null);
      if (!effectiveKey || effectiveKey.length < 10 || effectiveKey.length > 300) {
        return reply({ ok: false, error: "Lütfen geçerli bir YZ API anahtarı girin." }, 400);
      }
      const testRes = await testAiProviderConnection({
        provider: reqProvider,
        apiKey: effectiveKey,
        model: cleanModel,
        allowSystemGemini: aiConfig.allowSystemGemini,
        isPersonal: true,
        planTier: effectiveTier,
        aiConsent: hasAiConsent(settings),
      }, userId);
      if (!testRes.ok) {
        return reply({
          ok: false,
          provider: reqProvider,
          model_used: testRes.modelUsed,
          latency_ms: testRes.latencyMs,
          code: testRes.errorCode || "PROVIDER_ERROR",
          error: testRes.errorMessage || "Bağlantı testi başarısız oldu.",
        }, 400);
      }
      return reply({
        ok: true,
        provider: reqProvider,
        model_used: testRes.modelUsed || cleanModel,
        latency_ms: testRes.latencyMs,
      });
    }

    if (action === "saveAiConfig") {
      // v194 — Temel pakette anahtar kaydedilemez; yalnızca kayıtlı anahtarı silmeye (ortak/sistem'e dönüş) izin var.
      if (!aiAllowedForTier(effectiveTier) && String(body.ai_provider || "system").trim().toLowerCase() !== "system") {
        return upgradeRequiredResp(reply, "plus", "Kendi YZ anahtarın");
      }
      const rawProv = String(body.ai_provider || "system").trim().toLowerCase();
      if (!["system", "gemini", "openai", "anthropic"].includes(rawProv)) {
        return reply({ ok: false, error: "Geçersiz yapay zeka sağlayıcısı." }, 400);
      }
      const reqProvider = rawProv as AiProvider;

      if (reqProvider === "system") {
        const { error: cfgErr } = await supabase.rpc("set_user_ai_config", {
          p_user_id: userId,
          p_ai_provider: "system",
          p_ai_api_key: null,
          p_update_key: true,
          p_ai_model: null,
          p_last_tested_at: null,
          p_last_error: null,
        });
        if (cfgErr) {
          console.error("saveAiConfig system err:", cfgErr);
          return reply({ ok: false, error: "YZ ayarları kaydedilemedi." }, 500);
        }
        return reply({
          ok: true,
          ai_provider: "system",
          ai_model: null,
          has_personal_ai_key: false,
          ai_key_hint: null,
          has_personal_gemini_key: false,
          gemini_key_hint: null,
        });
      }

      let cleanModel: string | null = null;
      try {
        cleanModel = validateAiModelId(body.ai_model);
      } catch (mErr: any) {
        return reply({ ok: false, error: mErr.message }, 400);
      }
      const rawKey = typeof body.ai_api_key === "string" ? body.ai_api_key.trim() : "";
      const updateKey = rawKey.length > 0;
      const effectiveKey = updateKey ? rawKey : (aiConfig.provider === reqProvider ? aiConfig.apiKey : null);
      if (!effectiveKey || effectiveKey.length < 10 || effectiveKey.length > 300) {
        return reply({ ok: false, error: "Lütfen geçerli bir YZ API anahtarı girin." }, 400);
      }

      let testRes: Awaited<ReturnType<typeof testAiProviderConnection>> | null = null;
      if (body.test_first !== false) {
        testRes = await testAiProviderConnection({
          provider: reqProvider,
          apiKey: effectiveKey,
          model: cleanModel,
          allowSystemGemini: aiConfig.allowSystemGemini,
          isPersonal: true,
          planTier: effectiveTier,
          aiConsent: hasAiConsent(settings),
        }, userId);
        if (!testRes.ok) {
          return reply({
            ok: false,
            code: testRes.errorCode || "PROVIDER_ERROR",
            error: testRes.errorMessage || "API anahtarı doğrulanamadı.",
            latency_ms: testRes.latencyMs,
          }, 400);
        }
      }

      const nowIso = new Date().toISOString();
      const { error: saveErr } = await supabase.rpc("set_user_ai_config", {
        p_user_id: userId,
        p_ai_provider: reqProvider,
        p_ai_api_key: updateKey ? rawKey : null,
        p_update_key: updateKey,
        p_ai_model: cleanModel,
        p_last_tested_at: testRes?.ok ? nowIso : null,
        p_last_error: null,
      });
      if (saveErr) {
        console.error("saveAiConfig err:", saveErr);
        return reply({ ok: false, error: "YZ ayarları kaydedilemedi." }, 500);
      }
      return reply({
        ok: true,
        ai_provider: reqProvider,
        ai_model: cleanModel,
        model_used: testRes?.modelUsed || cleanModel,
        latency_ms: testRes?.latencyMs ?? null,
        has_personal_ai_key: true,
        ai_key_hint: maskKeyHint(effectiveKey),
        has_personal_gemini_key: reqProvider === "gemini",
        gemini_key_hint: reqProvider === "gemini" ? maskKeyHint(effectiveKey) : null,
      });
    }

    if (action === "saveGeminiKey") {
      if (!aiAllowedForTier(effectiveTier) && String(body.gemini_api_key || "").trim().length > 0) {
        return upgradeRequiredResp(reply, "plus", "Kendi YZ anahtarın");
      }
      const newGeminiKey = body.gemini_api_key != null ? String(body.gemini_api_key).trim() : "";
      const nextProv: AiProvider = newGeminiKey.length > 0 ? "gemini" : "system";
      const { error: gErr } = await supabase.rpc("set_user_ai_config", {
        p_user_id: userId,
        p_ai_provider: nextProv,
        p_ai_api_key: newGeminiKey.length > 0 ? newGeminiKey : null,
        p_update_key: true,
        p_ai_model: null,
        p_last_tested_at: null,
        p_last_error: null,
      });
      if (gErr) {
        console.error("saveGeminiKey err:", gErr);
        return reply({ ok: false, error: "Gemini anahtarı kaydedilemedi." }, 500);
      }
      return reply({
        ok: true,
        ai_provider: nextProv,
        has_personal_ai_key: newGeminiKey.length > 0,
        has_personal_gemini_key: newGeminiKey.length > 0,
        gemini_key_hint: maskKeyHint(newGeminiKey || null),
      });
    }

    if (action === "ingestHealthConnect") {
      const clampOptNum = (raw: any, min: number, max: number, roundInt = false): number | null => {
        if (raw == null || raw === "") return null;
        const n = Number(raw);
        if (!Number.isFinite(n)) return null;
        const cl = Math.min(max, Math.max(min, n));
        return roundInt ? Math.round(cl) : cl;
      };

      // v83 (web v193) — Ölçüm cihazı kapsamı: ana bağlantısı Health Connect olmayan kullanıcıda (ör. Garmin) ya da
      // istemci `scope: "accessory"` gönderdiğinde yalnızca `athlete_settings.source_prefs`'te Health Connect'e
      // bağlanmış ölçüm türleri (tansiyon, vücut ölçümü) yazılır. Günlük biyometri, antrenman, döngü, bağlantı türü ve
      // günlük analiz hiç değişmez; Garmin verisi Health Connect eşitlemesiyle ezilemez (istemciden bağımsız sunucu kuralı).
      // Ana saat kararı web'deki `isHealthConnectUser` ile aynı: marka Garmin ve bağlantı Health Connect değilse ana saat
      // Garmin'dir. (user_integrations.provider varsayılanı "garmin" olduğu için tek başına bağlantı türüne bakılmaz.)
      const primaryBrand = String(settings?.device_brand || "").toLowerCase();
      const garminPrimary = primaryBrand === "garmin" && integration?.provider !== "health_connect";
      // v85 (web v199) — APK v1.0.41 tansiyon izleyicisi `scope: "bp_watch"`: yalnız yeni tansiyon ölçümleri yazılır;
      // ana saati Health Connect olan kullanıcıda tansiyon tercihi aranmaz (tansiyon zaten Health Connect'ten gelir).
      const bpWatchOnly = body.scope === "bp_watch";
      const accessoryOnly = garminPrimary || body.scope === "accessory" || bpWatchOnly;
      const srcPrefTypes = (settings?.source_prefs && typeof settings.source_prefs === "object" ? settings.source_prefs.types : null) || {};
      const accBp = srcPrefTypes?.blood_pressure?.source === "health_connect";
      const accBody = srcPrefTypes?.body?.source === "health_connect";
      const rawDays = accessoryOnly ? [] : Array.isArray(body.days) ? body.days.slice(0, 35) : [];
      const rawActs = accessoryOnly ? [] : Array.isArray(body.activities) ? body.activities.slice(0, 60) : [];
      const rawBodyRecs = bpWatchOnly || (accessoryOnly && !accBody) ? [] : Array.isArray(body.body_records) ? body.body_records.slice(0, 30) : [];
      const bpAllowed = !accessoryOnly || accBp || (bpWatchOnly && !garminPrimary);
      const rawBpRecs = !bpAllowed ? [] : Array.isArray(body.blood_pressure_records) ? body.blood_pressure_records.slice(0, 500) : [];
      const rawMenstrual = accessoryOnly ? [] : Array.isArray(body.menstrual_dates) ? body.menstrual_dates.slice(0, 20) : [];
      const sourceApp = typeof body.source_app === "string" ? body.source_app.trim().slice(0, 120) : "Health Connect";

      // Birleşik kayıtlar, kalibrasyonlar ve bunlardan türetilen tüm özetler için kalıcı koruma.
      // İlk yazmadan önce tamamlanmalı. Bağlantıyı kesmek geçmişin kaynağını değiştirmez.
      if (rawDays.length || rawActs.length || rawBodyRecs.length || rawBpRecs.length || rawMenstrual.length) {
        const { error: protectError } = await supabase.from("ai_context_without_hc").delete().eq("user_id", userId);
        if (protectError) return reply({ ok: false, error: "Veri koruması doğrulanamadı. Eşitlemeyi tekrar dene." }, 503);
      }

      const { data: cyclesForHc } = settings?.gender === "female"
        ? await supabase
            .from("menstrual_cycles")
            .select("start_date,end_date,flow_intensity")
            .eq("user_id", userId)
            .order("start_date", { ascending: false })
            .limit(6)
        : { data: [] };

      const validDayDates = rawDays
        .map((d: any) => String(d?.log_date || "").slice(0, 10))
        .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d));

      const existingBioMap = new Map<string, any>();
      if (validDayDates.length > 0) {
        const { data: exBios } = await supabase
          .from("daily_biometrics")
          .select("*")
          .eq("user_id", userId)
          .in("log_date", validDayDates);
        for (const row of exBios || []) existingBioMap.set(row.log_date, row);
      }

      // v123 — İlk eşitleme 14 günlük geçmişi getirir: kişisel eşikler gün satırları (hazırlık + uyarılar) yazılmadan önce
      // bu geçmişten kurulur; yoksa yeni kullanıcı ilk gün genel eşiklerle yanlış kırmızı uyarı görür. Sonraki kalibrasyonla
      // aynı pencere olsun diye yalnız ≥10 günlük gönderimde ve son 14 günle; kısa arka plan eşitlemeleri ayarları değiştirmez.
      const calibDays = rawDays.length >= 10
        ? [...rawDays].sort((a: any, b: any) => String(b?.log_date || "").localeCompare(String(a?.log_date || ""))).slice(0, 14)
        : [];
      const hcSettings = await calibrateAdaptiveBaselinesIfNeeded(
        supabase,
        userId,
        settings,
        calibDays.map((d: any) => ({
          rhr: d?.rhr,
          hrv_nightly_avg: d?.hrv_nightly_avg,
          sleep_respiration_avg: d?.sleep_respiration_avg,
          skin_temp_deviation: d?.skin_temp_deviation,
        })),
      );

      let syncedDays = 0;
      const hcPrimarySource = typeof body.primary_source === "string" ? body.primary_source.slice(0, 200) : null;
      const deviceDayRows: any[] = [];
      for (const dayRaw of rawDays) {
        const logDate = String(dayRaw?.log_date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) continue;
        const { day: dayIn, naps } = splitDaytimeNaps(dayRaw);
        // v96 — Çoklu saat: kaynak başına ham değerler saklanır, birleşik gün akıllı ortalamayla düzeltilir.
        const smart = smartMergeWatchDay(dayIn, hcPrimarySource);
        const day = smart.day;
        const nowIso = new Date().toISOString();
        for (const [src, metrics] of Object.entries(smart.sources)) {
          deviceDayRows.push({ user_id: userId, log_date: logDate, source: src, metrics, updated_at: nowIso });
        }

        const existing = existingBioMap.get(logDate) || {};
        const sleepSec = clampOptNum(day.sleep_seconds, 0, 86400, true);
        const deepSec = clampOptNum(day.deep_sleep_seconds, 0, 86400, true);
        const lightSec = clampOptNum(day.light_sleep_seconds, 0, 86400, true);
        const remSec = clampOptNum(day.rem_sleep_seconds, 0, 86400, true);
        const awakeSec = clampOptNum(day.awake_seconds, 0, 86400, true);
        const rawRhr = clampOptNum(day.rhr, 25, 220, true);
        const minHr = clampOptNum(day.min_hr, 25, 220, true);
        const estRhr = rawRhr == null && minHr != null && minHr >= 35 && minHr <= 110 ? minHr : null;
        const rhr = rawRhr ?? estRhr;
        const rhrEstimated = rhr != null && (Boolean(day.rhr_estimated) || estRhr != null);
        const maxHr = clampOptNum(day.max_hr, 30, 240, true);
        const hrv = clampOptNum(day.hrv_nightly_avg, 3, 300, true);
        const spo2Avg = clampOptNum(day.spo2_avg, 50, 100, false);
        const spo2Min = clampOptNum(day.spo2_min, 50, 100, true);
        const respAvg = clampOptNum(day.sleep_respiration_avg, 5, 60, false);
        const skinTemp = clampOptNum(day.skin_temp_deviation, -6, 6, false);
        const vo2 = clampOptNum(day.vo2_max, 10, 95, false);
        const steps = clampOptNum(day.steps, 0, 200000, true);
        const activeKcal = clampOptNum(day.active_kilocalories, 0, 15000, true);
        const totalKcal = clampOptNum(day.total_kilocalories, 0, 20000, true);
        const bmrKcal = clampOptNum(day.bmr_kcal, 400, 6000, true);
        const floorsAsc = clampOptNum(day.floors_ascended, 0, 500, true);

        const computedSleepScore = sleepSec != null && sleepSec >= 1800
          ? estimateHealthConnectSleepScore({
              sleep_seconds: sleepSec,
              deep_sleep_seconds: deepSec,
              light_sleep_seconds: lightSec,
              rem_sleep_seconds: remSec,
              awake_seconds: awakeSec,
            })
          : null;

        const sleepScore = computedSleepScore ?? (existing.sleep_score != null ? Number(existing.sleep_score) : null);
        const effHrv = hrv ?? (existing.hrv_nightly_avg != null ? Number(existing.hrv_nightly_avg) : null);
        const effRhr = rhr ?? (existing.rhr != null ? Number(existing.rhr) : null);
        const readiness = (sleepScore != null || effHrv != null || effRhr != null)
          ? calculateReadinessScore(existing.body_battery_max ?? null, sleepScore, effHrv, effRhr, hcSettings)
          : (existing.readiness_score ?? 0);
        const readinessStatus = getReadinessStatus(readiness);

        const prevEx = existing.raw_payload?.telemetry_extra || {};
        const nextEx: Record<string, any> = {
          ...prevEx,
          source: "health_connect",
          source_app: sourceApp,
        };
        if (rhrEstimated) nextEx.rhr_estimated = true;
        else if (rawRhr != null && !day.rhr_estimated) delete nextEx.rhr_estimated;
        // v97 — `multi_watch`: o gün veri gönderen saatler (seçilen alanda tek saat görünse de kart iki saati adlandırır).
        if (smart.fieldSources) {
          nextEx.field_sources = smart.fieldSources;
          nextEx.multi_watch = smart.watches;
        } else if (Object.keys(smart.sources).length) {
          delete nextEx.field_sources;
          delete nextEx.multi_watch;
        }
        if (sleepSec != null && sleepSec >= 1800) {
          nextEx.sleep_insights = {
            ...(prevEx.sleep_insights || {}),
            confirmation_type: "HEALTH_CONNECT_CONFIRMED",
            sleep_start_gmt: day.sleep_start_gmt || prevEx.sleep_insights?.sleep_start_gmt || null,
            sleep_end_gmt: day.sleep_end_gmt || prevEx.sleep_insights?.sleep_end_gmt || null,
            // Ofset tabanı: akıllı birleştirme `day.sleep_start_gmt`'yi seçilen saatin başlangıcıyla değiştirebilir; evreler APK'nın
            // gönderdiği ham başlangıca göre ölçüldüğü için o başlangıç (`dayIn`, birleştirmeden önce) evrelerle birlikte saklanır.
            ...(sanitizeSleepStages(dayIn?.sleep_stages) && /^\d{4}-\d{2}-\d{2}T/.test(String(dayIn?.sleep_start_gmt || ""))
              ? { stages: sanitizeSleepStages(dayIn.sleep_stages), stages_start: String(dayIn.sleep_start_gmt) }
              : {}),
          };
        }
        if (naps) nextEx.sleep_insights = { ...(nextEx.sleep_insights || {}), naps };
        if (floorsAsc != null) {
          nextEx.floors = {
            ...(prevEx.floors || {}),
            ascended: floorsAsc,
            descended: prevEx.floors?.descended ?? 0,
            goal: prevEx.floors?.goal ?? 10,
          };
        }
        if (totalKcal != null || bmrKcal != null || activeKcal != null) {
          nextEx.metabolism = {
            ...(prevEx.metabolism || {}),
            ...(totalKcal != null ? { total_kcal: totalKcal } : {}),
            ...(bmrKcal != null ? { bmr_kcal: bmrKcal } : {}),
            ...(activeKcal != null ? { active_kcal: activeKcal } : {}),
          };
        }
        // v129 — APK v1.0.63 adımı ana saat kaynağından alır; kaynak başına günlük adım yalnız doğrulama için saklanır.
        const sbo = dayIn?.steps_by_origin;
        if (sbo && typeof sbo === "object" && !Array.isArray(sbo)) {
          const byOrigin: Record<string, number> = {};
          for (const [pkg, v] of Object.entries(sbo).slice(0, 8)) {
            const n = clampOptNum(v, 0, 200000, true);
            if (n != null) byOrigin[String(pkg).slice(0, 120)] = n;
          }
          nextEx.steps_sources = { used: String(dayIn.steps_origin || "all").slice(0, 120), by_origin: byOrigin };
        }
        // v131 — APK v1.0.67 kalori kaynak teşhisi (yalnız saklanır): { paket: { a: aktif, t: toplam } }.
        const kbo = dayIn?.kcal_by_origin;
        if (kbo && typeof kbo === "object" && !Array.isArray(kbo)) {
          const kOut: Record<string, { a?: number; t?: number }> = {};
          for (const [pkg, v] of Object.entries(kbo).slice(0, 8)) {
            if (!v || typeof v !== "object") continue;
            const a = clampOptNum((v as any).a, 0, 15000, true);
            const t = clampOptNum((v as any).t, 0, 20000, true);
            if (a != null || t != null) kOut[String(pkg).slice(0, 120)] = { ...(a != null ? { a } : {}), ...(t != null ? { t } : {}) };
          }
          nextEx.kcal_sources = kOut;
        }

        const mergedRow: Record<string, any> = {
          ...existing,
          user_id: userId,
          log_date: logDate,
          ...(sleepSec != null ? { sleep_seconds: sleepSec } : {}),
          ...(deepSec != null ? { deep_sleep_seconds: deepSec } : {}),
          ...(lightSec != null ? { light_sleep_seconds: lightSec } : {}),
          ...(remSec != null ? { rem_sleep_seconds: remSec } : {}),
          ...(awakeSec != null ? { awake_seconds: awakeSec } : {}),
          ...(sleepScore != null ? { sleep_score: sleepScore } : {}),
          ...(rhr != null ? { rhr } : {}),
          ...(minHr != null ? { min_hr: minHr } : {}),
          ...(maxHr != null ? { max_hr: maxHr } : {}),
          ...(hrv != null ? { hrv_nightly_avg: hrv } : {}),
          ...(spo2Avg != null ? { spo2_avg: Number(spo2Avg.toFixed(1)) } : {}),
          ...(spo2Min != null ? { spo2_min: spo2Min } : {}),
          ...(respAvg != null ? { sleep_respiration_avg: Number(respAvg.toFixed(1)) } : {}),
          ...(skinTemp != null ? { skin_temp_deviation: Number(skinTemp.toFixed(2)) } : {}),
          ...(vo2 != null ? { vo2_max: Number(vo2.toFixed(1)) } : {}),
          ...(steps != null ? { steps, steps_manual: false } : {}),
          ...(activeKcal != null ? { active_kilocalories: activeKcal } : {}),
          readiness_score: readiness,
          readiness_status: readinessStatus,
          raw_payload: {
            ...(existing.raw_payload || {}),
            telemetry_extra: nextEx,
          },
          updated_at: new Date().toISOString(),
        };
        const dayCycleCtx = computeMenstrualPhaseContext(cyclesForHc || [], settings, logDate);
        mergedRow.red_flags = detectRedFlags(mergedRow, hcSettings, dayCycleCtx);

        const { error: dayUpErr } = await supabase.from("daily_biometrics").upsert(mergedRow, { onConflict: "user_id,log_date" });
        if (!dayUpErr) syncedDays++;
      }
      if (deviceDayRows.length) {
        const { error: devErr } = await supabase
          .from("device_daily_metrics")
          .upsert(deviceDayRows, { onConflict: "user_id,log_date,source" });
        if (devErr) console.warn("device_daily_metrics upsert failed", devErr.message);
      }

      if (syncedDays > 0) {
        const { data: recent14 } = await supabase
          .from("daily_biometrics")
          .select("log_date,rhr,hrv_nightly_avg,sleep_respiration_avg,skin_temp_deviation")
          .eq("user_id", userId)
          .order("log_date", { ascending: false })
          .limit(14);
        await calibrateAdaptiveBaselinesIfNeeded(supabase, userId, hcSettings, recent14 || []);
      }

      let syncedActivities = 0;
      const userMaxHr = Math.max(150, Math.min(205, 220 - Number(settings?.birth_year ? (new Date().getUTCFullYear() - Number(settings.birth_year)) : 35)));
      const actCandidates = rawActs
        .map((a: any) => {
          const startIso = String(a?.start_time_local || "").trim();
          if (!startIso) return null;
          const uidSeed = String(a?.hc_uid || `${startIso}|${a?.activity_type || a?.exercise_type || "workout"}`);
          const actId = deterministicHcActivityId(`${userId}:${uidSeed}`);
          return { raw: a, startIso, actId };
        })
        .filter(Boolean) as Array<{ raw: any; startIso: string; actId: number }>;

      const exActMap = new Map<number, any>();
      if (actCandidates.length > 0) {
        const { data: exActs } = await supabase
          .from("activities")
          .select("activity_id,duration_seconds,post_workout_notified_at,ai_post_workout_analysis,session_comparison,time_series,route_preview,start_lat,start_lon")
          .eq("user_id", userId)
          .in("activity_id", actCandidates.map((c) => c.actId));
        for (const ea of exActs || []) exActMap.set(Number(ea.activity_id), ea);
      }

      // v90 — Kaynaklar arası kopya ayıklama: aynı yürüyüşü hem Fitbit hem Google Fit / Samsung Health yazabilir
      // (farklı hc_uid → farklı activity_id). APK aynı paket içindeki çakışmaları ayıklıyor; farklı eşitlemelerde
      // gelenleri burada, veritabanındaki kayıtla ≥%50 zaman çakışmasına bakarak ayıklarız.
      type ExistingSpan = { id: number; s: number; e: number; rank: number; kind?: string };
      const existingSpans: ExistingSpan[] = [];
      if (actCandidates.length > 0) {
        const startsMs = actCandidates.map((c) => Date.parse(c.startIso)).filter((t) => Number.isFinite(t));
        if (startsMs.length) {
          const fromIso = new Date(Math.min(...startsMs) - 12 * 3600 * 1000).toISOString();
          const toIso = new Date(Math.max(...startsMs) + 12 * 3600 * 1000).toISOString();
          const { data: nearActs } = await supabase
            .from("activities")
            .select("activity_id,start_time_local,duration_seconds,recording_method,source_app,session_comparison")
            .eq("user_id", userId)
            .gte("start_time_local", fromIso)
            .lte("start_time_local", toIso);
          for (const r of nearActs || []) {
            // Ayrı kaydedilen Fresh seansı, saat verisiyle birleştirilmez.
            if (r.source_app === "manual" && r.session_comparison?.manual_entry === true) continue;
            const sMs = Date.parse(String(r.start_time_local));
            if (!Number.isFinite(sMs)) continue;
            existingSpans.push({
              id: Number(r.activity_id),
              s: sMs,
              e: sMs + Math.max(60, Number(r.duration_seconds || 0)) * 1000,
              rank: hcSessionRank(r.recording_method != null ? Number(r.recording_method) : null, r.source_app || null),
              kind: r.session_comparison?.user_kind,
            });
          }
        }
      }
      const overlapShare = (aS: number, aE: number, bS: number, bE: number) => {
        const ov = Math.min(aE, bE) - Math.max(aS, bS);
        if (ov <= 0) return 0;
        return ov / Math.max(1, Math.min(aE - aS, bE - bS));
      };
      let skippedDuplicates = 0;
      let autoDetectedCount = 0;
      const recMethodStats: Record<string, number> = {};

      for (const item of actCandidates) {
        const a = item.raw;
        const { type: actType, name: actName } = resolveHcActivityTypeAndName(a.activity_type, a.exercise_type, a.activity_name);
        const durSec = clampOptNum(a.duration_seconds, 1, 86400, true) ?? 60;
        const recMethodRaw = a.recording_method != null && a.recording_method !== "" ? Number(a.recording_method) : null;
        const recordingMethod = recMethodRaw != null && Number.isInteger(recMethodRaw) && recMethodRaw >= 0 && recMethodRaw <= 3 ? recMethodRaw : null;
        const sourceApp = typeof a.origin_app === "string" ? a.origin_app.trim().slice(0, 120) || null : null;
        const isAuto = isHcAutoDetectedSession(actType, recordingMethod);
        // v91 — Kullanıcı kararı (2026-12-09, v90 kuralını düzeltir): kullanıcının saatte/uygulamada kendisi başlattığı
        // her antrenman (yürüyüş dahil) rapor + bildirim alır; otomatik algılanan hareket bildirimsiz ama antrenman
        // listesine kaydedilir. Yöntem bilinmiyorsa (eski APK) isHcAutoDetectedSession yedeği geçerli: yürüyüş otomatik,
        // diğer türler antrenman sayılır.
        const noNotify = isAuto;
        const myRank = hcSessionRank(recordingMethod, sourceApp);
        const statKey = `${sourceApp || "?"}:${recordingMethod ?? "-"}`;
        recMethodStats[statKey] = (recMethodStats[statKey] || 0) + 1;
        let userKind = exActMap.get(item.actId)?.session_comparison?.user_kind;
        {
          const sMs = Date.parse(item.startIso);
          const eMs = sMs + Math.max(60, durSec) * 1000;
          const dup = Number.isFinite(sMs)
            ? existingSpans.find((x) => x.id !== item.actId && overlapShare(sMs, eMs, x.s, x.e) >= 0.5)
            : null;
          if (dup) {
            if (myRank > dup.rank) {
              // Daha güvenilir kayıt (kullanıcının başlattığı / saatin kendi uygulaması) zayıf kopyanın yerini alır.
              await supabase.from("activities").delete().eq("user_id", userId).eq("activity_id", dup.id);
              existingSpans.splice(existingSpans.indexOf(dup), 1);
              userKind ??= dup.kind; // kullanıcının düzeltmesi yeni kayda geçer
            } else {
              skippedDuplicates++;
              continue;
            }
          }
          if (Number.isFinite(sMs) && !existingSpans.some((x) => x.id === item.actId)) {
            existingSpans.push({ id: item.actId, s: sMs, e: eMs, rank: myRank, kind: userKind });
          }
        }
        if (isAuto) autoDetectedCount++;
        const distM = clampOptNum(a.distance_meters, 0, 500000, false) ?? 0;
        const calVal = clampOptNum(a.calories, 0, 20000, true) ?? 0;
        const elevGain = clampOptNum(a.elevation_gain, 0, 20000, false) ?? 0;
        const avgHr = clampOptNum(a.avg_hr, 30, 230, true);
        const maxHr = clampOptNum(a.max_hr, 30, 240, true);
        const avgSpeed = durSec > 0 && distM > 0 ? Number((distM / durSec).toFixed(3)) : 0;

        // Ölçüm olmayan dilim null kalır, zaman ekseni kaymaz. Bölgeler yalnız ölçülen dilimlerden hesaplanır.
        const hrSlots: (number | null)[] = Array.isArray(a.hr_series)
          ? a.hr_series.slice(0, 240).map((v: any) => clampOptNum(v, 30, 240, true))
          : [];
        const hrBeats = hrSlots.filter((v) => v != null) as number[];
        const rawHrSeries = hrBeats.length ? hrSlots : [];
        const rawRoute = normalizeRouteCoords(a.route, 5);

        let hrZones: any[] | null = null;
        if (hrBeats.length >= 4) {
          const zCounts = [0, 0, 0, 0, 0];
          for (const hr of hrBeats) {
            const pct = hr / userMaxHr;
            if (pct < 0.60) zCounts[0]++;
            else if (pct < 0.70) zCounts[1]++;
            else if (pct < 0.80) zCounts[2]++;
            else if (pct < 0.90) zCounts[3]++;
            else zCounts[4]++;
          }
          const tot = hrBeats.length;
          const zoneLabels = ["Toparlanma", "Aerobik Baz", "Tempo", "Eşik", "VO2Max"];
          hrZones = zCounts.map((c, idx) => ({
            zone: `Z${idx + 1}`,
            label: zoneLabels[idx],
            seconds: Math.round((c / tot) * durSec),
            pct: Math.round((c / tot) * 100),
          }));
        }

        const tsLabels = rawHrSeries.length > 0
          ? rawHrSeries.map((_, i) => `${Math.round((i / Math.max(1, rawHrSeries.length - 1)) * Math.round(durSec / 60))} dk`)
          : [];

        const muscleHeatmap = buildMuscleHeatmapFromActivity(actName, actType, null, distM, elevGain);
        const waterMl = Math.max(120, Math.round((durSec / 60) * 6.5 + calVal * 0.45));
        const rehydMl = Math.max(200, Math.round((waterMl * 1.5) / 50) * 50);
        const cups = Math.max(1, Math.round((rehydMl / 250) * 2) / 2);
        const prevAct = exActMap.get(item.actId);
        const durChanged = prevAct != null && Math.abs(Number(prevAct.duration_seconds || 0) - durSec) > 60;
        const freshSessionComp = {
          water_ml: waterMl,
          rehyd_ml: rehydMl,
          cups,
          water_estimated_by_garmin: false,
          verdict: `${actName} · Tahmini ter kaybı ${waterMl} ml (Telafi hedefi: ${rehydMl} ml)`,
          ...(userKind ? { user_kind: userKind } : {}),
        };
        const freshAiPost = {
          summary: `${actName} (${Math.round(durSec / 60)} dk${avgHr ? `, ort. ${avgHr} atım/dk` : ""}).`,
          highlight: distM > 0 ? `${(distM / 1000).toFixed(2)} km · ${calVal} kcal (Health Connect)` : `${calVal} kcal (Health Connect)`,
          next_step: `Ter kaybı (${waterMl} ml) için %150 telafi hedefi: ${rehydMl} ml su iç.`,
        };
        const prevIsDefaultHc = String(prevAct?.ai_post_workout_analysis?.highlight || "").includes("(Health Connect)");

        const mergedHcRoute = rawRoute || normalizeRouteCoords(prevAct?.time_series?.route, 5) || null;
        const { error: actUpErr } = await supabase.from("activities").upsert(
          {
            user_id: userId,
            activity_id: item.actId,
            activity_name: actName,
            activity_type: actType,
            start_time_local: item.startIso,
            duration_seconds: durSec,
            distance_meters: Number(distM.toFixed(2)),
            calories: calVal,
            avg_hr: avgHr,
            max_hr: maxHr,
            avg_speed: avgSpeed,
            avg_cadence: 0,
            elevation_gain: Number(elevGain.toFixed(2)),
            start_lat: mergedHcRoute?.[0]?.[0] ?? prevAct?.start_lat ?? null,
            start_lon: mergedHcRoute?.[0]?.[1] ?? prevAct?.start_lon ?? null,
            location_name: mergedHcRoute?.length ? knownCity(settings) : null,
            hr_zones: hrZones,
            muscle_heatmap: muscleHeatmap,
            time_series: {
              labels: tsLabels,
              hr: rawHrSeries,
              elevation_m: [],
              cadence: [],
              route: mergedHcRoute,
              ...hcSpeedPower(a, prevAct?.time_series),
            },
            route_preview:
              downsampleRoutePreview(mergedHcRoute) ||
              downsampleRoutePreview(prevAct?.route_preview),
            session_comparison: !durChanged && prevAct?.session_comparison ? prevAct.session_comparison : freshSessionComp,
            ai_post_workout_analysis: (durChanged && prevIsDefaultHc) || !prevAct?.ai_post_workout_analysis
              ? freshAiPost
              : prevAct.ai_post_workout_analysis,
            auto_detected: isAuto,
            recording_method: recordingMethod,
            source_app: sourceApp,
            // Otomatik algılanan hareket için antrenman raporu bildirimi gönderilmez (işlenmiş sayılır).
            ...(noNotify && !prevAct?.post_workout_notified_at ? { post_workout_notified_at: new Date().toISOString() } : {}),
          },
          { onConflict: "user_id,activity_id" }
        );
        if (!actUpErr) syncedActivities++;
      }

      let syncedBody = 0;
      if (rawBodyRecs.length > 0) {
        const { data: existingHcBody } = await supabase
          .from("body_composition")
          .select("measured_at")
          .eq("user_id", userId)
          .eq("source", "health_connect")
          .order("measured_at", { ascending: false })
          .limit(60);
        const existingTimes = (existingHcBody || []).map((r: any) => Date.parse(r.measured_at)).filter((t: number) => Number.isFinite(t));
        const heightCm = settings?.height_cm ? Number(settings.height_cm) : null;

        for (const rec of rawBodyRecs) {
          const measuredAt = String(rec?.measured_at || "").trim();
          const measuredMs = Date.parse(measuredAt);
          if (!Number.isFinite(measuredMs)) continue;
          const weightKg = clampOptNum(rec.weight_kg, 25, 300, false);
          if (weightKg == null) continue;
          const dup = existingTimes.some((t: number) => Math.abs(t - measuredMs) < 5 * 60 * 1000);
          if (dup) continue;

          const bmiVal = clampOptNum(rec.bmi, 10, 80, false) ?? (heightCm ? Number((weightKg / Math.pow(heightCm / 100, 2)).toFixed(1)) : null);
          const { error: bodyInsErr } = await supabase.from("body_composition").insert({
            user_id: userId,
            measured_at: new Date(measuredMs).toISOString(),
            weight_kg: Number(weightKg.toFixed(2)),
            bmi: bmiVal != null ? Number(bmiVal.toFixed(1)) : null,
            body_fat_pct: clampOptNum(rec.body_fat_pct, 2, 70, false),
            muscle_mass_kg: clampOptNum(rec.muscle_mass_kg, 5, 150, false),
            bone_mass_kg: clampOptNum(rec.bone_mass_kg, 0.5, 15, false),
            body_water_pct: clampOptNum(rec.body_water_pct, 20, 85, false),
            bmr_kcal: clampOptNum(rec.bmr_kcal, 500, 5000, true),
            source: "health_connect",
            garmin_synced: false,
            garmin_synced_at: null,
          });
          if (!bodyInsErr) {
            syncedBody++;
          }
          existingTimes.push(measuredMs);
        }
      }

      let syncedBp = 0;
      let filledBpPulse = 0;
      const newBpRows: any[] = [];
      if (rawBpRecs.length > 0) {
        // v172 — Gelen kayıtların zaman aralığındaki TÜM kaynaklarla (manuel dahil) ±2 dk karşılaştır;
        // eşzamanlı senkron yarışını (user_id, measured_at) tekil indeksi yakalar.
        const incomingBpMs = rawBpRecs
          .map((r: any) => Date.parse(String(r?.measured_at || "")))
          .filter((t: number) => Number.isFinite(t));
        const bpWindowStart = incomingBpMs.length
          ? new Date(Math.min(...incomingBpMs) - 5 * 60 * 1000).toISOString()
          : new Date(Date.now() - 181 * 86400 * 1000).toISOString();
        const { data: existingBp } = await supabase
          .from("blood_pressure_logs")
          .select("id, measured_at, pulse_bpm, source, origin_app")
          .eq("user_id", userId)
          .gte("measured_at", bpWindowStart)
          .order("measured_at", { ascending: false })
          .limit(1000);
        const existingBpTimes = (existingBp || [])
          .map((r: any) => Date.parse(r.measured_at))
          .filter((t: number) => Number.isFinite(t));
        // v176 — Nabzı boş kalmış HC kayıtları sonraki senkronda gelen nabızla tamamlanır (APK v1.0.36 ölçüm başına nabız sorgular).
        const pulselessHc = (existingBp || [])
          .filter((r: any) => r.source === "health_connect" && r.pulse_bpm == null)
          .map((r: any) => ({ id: r.id, ms: Date.parse(r.measured_at) }))
          .filter((r: any) => Number.isFinite(r.ms));
        // v181 — APK v1.0.37+ her ölçümün Health Connect kaynak paketini (ör. OMRON connect) gönderir;
        // kaynağı boş eski HC kayıtları eşleşen ölçümle tamamlanır.
        const originlessHc = (existingBp || [])
          .filter((r: any) => r.source === "health_connect" && !r.origin_app)
          .map((r: any) => ({ id: r.id, ms: Date.parse(r.measured_at) }))
          .filter((r: any) => Number.isFinite(r.ms));

        for (const rec of rawBpRecs) {
          const measuredAt = String(rec?.measured_at || "").trim();
          const measuredMs = Date.parse(measuredAt);
          if (!Number.isFinite(measuredMs)) continue;
          const sys = clampOptNum(rec.systolic, 60, 260, true);
          const dia = clampOptNum(rec.diastolic, 30, 180, true);
          if (sys == null || dia == null) continue;
          const pulse = clampOptNum(rec.pulse_bpm, 25, 240, true);
          const originApp =
            typeof rec.origin_app === "string" && /^[A-Za-z0-9_.]{3,120}$/.test(rec.origin_app.trim())
              ? rec.origin_app.trim()
              : null;
          const dup = existingBpTimes.some((t: number) => Math.abs(t - measuredMs) < 2 * 60 * 1000);
          if (dup) {
            if (originApp) {
              const oIdx = originlessHc.findIndex((r: any) => Math.abs(r.ms - measuredMs) < 2 * 60 * 1000);
              if (oIdx >= 0) {
                await supabase
                  .from("blood_pressure_logs")
                  .update({ origin_app: originApp })
                  .eq("id", originlessHc[oIdx].id)
                  .eq("user_id", userId);
                originlessHc.splice(oIdx, 1);
              }
            }
            if (pulse != null) {
              const idx = pulselessHc.findIndex((r: any) => Math.abs(r.ms - measuredMs) < 2 * 60 * 1000);
              if (idx >= 0) {
                const { error: upErr } = await supabase
                  .from("blood_pressure_logs")
                  .update({ pulse_bpm: pulse })
                  .eq("id", pulselessHc[idx].id)
                  .eq("user_id", userId);
                if (!upErr) filledBpPulse++;
                pulselessHc.splice(idx, 1);
              }
            }
            continue;
          }

          const bodyPos = typeof rec.body_position === "string" ? rec.body_position.trim().slice(0, 40) : null;
          const measLoc = typeof rec.measurement_location === "string" ? rec.measurement_location.trim().slice(0, 40) : null;

          const { error: bpErr } = await supabase.from("blood_pressure_logs").insert({
            user_id: userId,
            measured_at: new Date(measuredMs).toISOString(),
            systolic: sys,
            diastolic: dia,
            pulse_bpm: pulse,
            body_position: bodyPos || null,
            measurement_location: measLoc || null,
            source: "health_connect",
            origin_app: originApp,
          });
          if (!bpErr) {
            syncedBp++;
            newBpRows.push({
              measured_at: new Date(measuredMs).toISOString(),
              systolic: sys,
              diastolic: dia,
              pulse_bpm: pulse,
              origin_app: originApp,
              measurement_location: measLoc || null,
            });
          }
          existingBpTimes.push(measuredMs);
        }
      }

      // v85 (web v199) — Yeni tansiyon ölçümü bildirimi. Arka plan cihaz anahtarıyla gelen eşitlemede (APK izleyicisi / saatlik
      // eşitleme) push gider; uygulama açıkken (`notify_new_bp: false`) yalnız yorum döner ve istemci kendi gösterir.
      // Aynı ölçüm iki kez yazılamadığından (uq_bp_logs_user_measured_at) bir ölçüm için en çok bir bildirim çıkar.
      // v87 — Ortak kural: push yalnız arka plan cihaz anahtarıyla (APK izleyicisi / saatlik eşitleme) gelen istekte ya da
      // istemci açıkça isterse; `notify_new_readings: false` / `notify_new_bp: false` (uygulama açık) push'u kapatır.
      const wantReadingPush =
        body.notify_new_readings === true ||
        body.notify_new_bp === true ||
        (body.notify_new_readings !== false && body.notify_new_bp !== false && hcTokenUser != null);
      let bpNotice: Awaited<ReturnType<typeof buildBpReadingNotice>> = null;
      if (newBpRows.length > 0) {
        try {
          bpNotice = await buildBpReadingNotice(supabase, userId, settings, newBpRows);
          const wantPush = wantReadingPush;
          if (bpNotice && wantPush) {
            await sendUserNotification(supabase, userId, {
              type: "BP_READING",
              title: bpNotice.title,
              body: bpNotice.body,
              channel: "reminders",
              color: bpNotice.color,
              payload: { tab: "dashboard", focus_card: "bp", measured_at: bpNotice.measured_at, ...(bpNotice.crisis ? { bp_crisis: true } : {}) },
              // v370 — Günde tek kutu kaydı ve tek telefon bildirimi yuvası (yeni ölçüm eskisinin yerine geçer).
              extra_data: { focus_card: "bp", notif_id: deterministicReportNotifId(`BP_READING:${getIstanbulNow().dateStr}`) },
              push: bpNotice.push,
              merge: { key: "bp_day", mode: "latest" },
            });
          }
        } catch (e) {
          console.error("bp notice failed", e);
        }
      }

      let syncedCycles = 0;
      const validCycleDates = [...new Set(
        rawMenstrual
          .map((d: any) => String(d || "").slice(0, 10))
          .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      )].slice(0, 12);
      for (const sd of validCycleDates) {
        const { error: cycErr } = await supabase
          .from("menstrual_cycles")
          .upsert(
            { user_id: userId, start_date: sd, source: "health_connect", updated_at: new Date().toISOString() },
            { onConflict: "user_id,start_date", ignoreDuplicates: true }
          );
        if (!cycErr) syncedCycles++;
      }

      const nowIso = new Date().toISOString();
      if (accessoryOnly) {
        await supabase.from("sync_logs").insert({
          user_id: userId,
          job_type: bpWatchOnly ? "HEALTH_CONNECT_BP_WATCH" : "HEALTH_CONNECT_ACCESSORY_SYNC",
          status: "OK",
          details: { syncedBody, syncedBp, filledBpPulse, bp: accBp, body: accBody, primary: primaryBrand || null, silent: Boolean(body.silent), notified: Boolean(bpNotice) },
        });
        return reply({
          ok: true,
          scope: bpWatchOnly ? "bp_watch" : "accessory",
          bp_notice: bpNotice ? { title: bpNotice.title, body: bpNotice.body } : null,
          synced_days: 0,
          synced_activities: 0,
          synced_body: syncedBody,
          synced_bp: syncedBp,
          synced_cycles: 0,
          accessory: { blood_pressure: accBp, body: accBody },
        });
      }
      await supabase
        .from("user_integrations")
        .upsert(
          {
            user_id: userId,
            provider: "health_connect",
            connection_status: "CONNECTED",
            last_error: null,
            last_tested_at: nowIso,
            updated_at: nowIso,
          },
          { onConflict: "user_id" }
        );

      if (Number(settings?.device_capabilities?._preset_v || 0) < DEVICE_CAPABILITY_PRESET_VERSION) {
        const refreshedCaps = inferDeviceCapabilities(
          settings?.device_brand || "samsung",
          settings?.device_model ?? null,
          settings?.device_capabilities?._overrides
        );
        await supabase
          .from("athlete_settings")
          .update({ device_capabilities: refreshedCaps, updated_at: nowIso })
          .eq("user_id", userId);
        if (settings && typeof settings === "object") settings.device_capabilities = refreshedCaps;
      }

      let dailyResult: any = null;
      if (body.run_daily_analysis !== false) {
        const updatedInteg = { ...(integration || {}), provider: "health_connect", connection_status: "CONNECTED" };
        dailyResult = await runDailyAnalysisForUser(supabase, userId, settings, updatedInteg, ist, {
          isSilent: Boolean(body.silent),
          force: false,
          isCron: false,
        });
      }

      // v87 (web v201) — Yeni antrenman raporu eşitleme anında (önceden 5 dk'lık yoklama bekleniyordu). Talep
      // (post_workout_notified_at) yoklamayla ortak olduğundan aynı antrenman iki kez bildirilmez. YZ analizi yanıtı
      // geciktirmesin diye mümkünse yanıt sonrasında (EdgeRuntime.waitUntil) çalışır.
      if (syncedActivities > 0) {
        const wTask = notifyNewWorkoutsForUser(supabase, userId, settings, geminiKey, allowSystemGemini, integration).catch((e: any) =>
          console.error("hc workout notify failed", e)
        );
        const edgeRt = (globalThis as any).EdgeRuntime;
        if (edgeRt && typeof edgeRt.waitUntil === "function") edgeRt.waitUntil(wTask);
        else await wTask;
      }

      await supabase.from("sync_logs").insert({
        user_id: userId,
        job_type: "HEALTH_CONNECT_SYNC",
        status: "OK",
        details: {
          syncedDays, syncedActivities, syncedBody, syncedBp, filledBpPulse, syncedCycles, sourceApp, silent: Boolean(body.silent),
          // v90 — otomatik algılanan / kaynaklar arası kopya istatistiği (kaynak paket:kayıt yöntemi → adet)
          autoDetected: autoDetectedCount, skippedDuplicates, ...(Object.keys(recMethodStats).length ? { recMethods: recMethodStats } : {}),
        },
      });

      return reply({
        ok: true,
        synced_days: syncedDays,
        synced_activities: syncedActivities,
        synced_body: syncedBody,
        synced_bp: syncedBp,
        synced_cycles: syncedCycles,
        daily_analysis: dailyResult,
        bp_notice: bpNotice ? { title: bpNotice.title, body: bpNotice.body } : null,
      });
    }

    return reply({ ok: false, error: `Bilinmeyen action: ${action}` }, 400);
  } catch (err) {
    console.error("garmin-coach-engine err:", err);
    return reply({ ok: false, error: "Sunucu hatası oluştu." }, 500);
  }
});
