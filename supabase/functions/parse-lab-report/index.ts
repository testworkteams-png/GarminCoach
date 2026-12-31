import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import {
  callAiJson,
  recordPersonalAiStatus,
  isAiOff,
  resolveUserAiConfig,
  type UserAiConfig,
  withPlanTier,
} from "../_shared/ai-client.ts";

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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const PROMPT = `Sen bir kan tahlili / laboratuvar raporu ayrıştırıcısısın (E-Nabız, hastane veya laboratuvar PDF'i ya da fotoğrafı, Türkçe veya İngilizce).
Raporda sayısal sonucu olan HER testi çıkar. Farklı hastanelerin uzun veya değişik adlarını standart tek isimlere çevir ve orijinal adını "raw_name" alanına koy:
Standart isim örnekleri: "Hemoglobin (HGB)", "Hematokrit (HCT)", "Lökosit (WBC)", "Eritrosit (RBC)", "Trombosit (PLT)", "MCV", "MCH", "MCHC", "RDW", "RDW-SD", "MPV", "PCT", "P-LCR", "Nötrofil %", "Nötrofil #", "Lenfosit %", "Lenfosit #", "Monosit %", "Monosit #", "Eozinofil %", "Eozinofil #", "Bazofil %", "Bazofil #", "Vitamin D (25-OH)", "Vitamin B12", "Folat (B9)", "Ferritin", "Demir", "Demir Bağlama (TDBK)", "Magnezyum", "Kalsiyum", "Fosfor", "LDL Kolesterol", "HDL Kolesterol", "Total Kolesterol", "Trigliserid", "Glukoz (Açlık)", "HbA1c", "ALT", "AST", "GGT", "ALP", "LDH", "Kreatin Kinaz (CK)", "Amilaz", "Bilirubin (Total)", "Bilirubin (Direkt)", "Albümin", "Kreatinin", "eGFR", "Üre", "Ürik Asit", "CRP", "Sodyum", "Potasyum", "Klor", "TSH", "Serbest T4", "Serbest T3".
Her test için:
- name: Standart kısa ad (yukarıdaki sözlüğe uyumlu)
- raw_name: Raporda yazan orijinal tam test adı
- value: Sayısal sonuç (yalnızca sayı; "<0.5" gibi ise 0.5 yaz). Sayısal olmayan sonuçları (pozitif/negatif vb.) ATLA.
- unit: Birim (örn. "g/dL", "ng/mL", "pg/mL") yoksa null
- ref_low: Referans aralığı alt sınırı, yoksa null
- ref_high: Referans aralığı üst sınırı, yoksa null
Ayrıca:
- report_date: Numune/rapor tarihi YYYY-MM-DD, görünmüyorsa null
- lab_name: Laboratuvar/kurum adı, yoksa null
- doc_type: Belge tahlil/laboratuvar sonucuysa "lab"; ilaç kullanım raporu (SGK), reçete, ilaç etiketi veya ilaç kutusuysa "medication"; başka bir şeyse "other"
Asla uydurma veya tahmin etme; okunamayanı atla. Yalnızca şu şemaya uyan geçerli JSON döndür:
{"doc_type": "lab"|"medication"|"other", "report_date": string|null, "lab_name": string|null, "results": [{"name": string, "raw_name": string|null, "value": number, "unit": string|null, "ref_low": number|null, "ref_high": number|null}]}`;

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

function jsonResp(payload: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

async function getAuthenticatedUser(req: Request, supabase: any) {
  const m = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const jwt = m[1].trim();
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  if (!jwt || jwt === anonKey || jwt.startsWith("sb_publishable_") || jwt.split(".").length !== 3) return null;
  const { data, error } = await supabase.auth.getUser(jwt);
  if (error || !data?.user) return null;
  return data.user;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const cleaned = String(v).trim().replace(/^[<>≤≥~]+\s*/, "").replace(",", ".");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

type CanonDef = { name: string; cat: string; unit?: string };

function normKey(s: string): string {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/^tam kan sayimi\s*\(hemogram\)\s*/i, "")
    .replace(/^hemogram\s*[-:]?\s*/i, "")
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/g, "")
    .trim();
}

const EXACT_MAP: Record<string, CanonDef> = {
  "25-oh vitamin d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
  "25-oh vitamin d": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
  "25-oh d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
  "vitamin d (25-oh)": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
  "vitamin d3": { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" },
  "vitamin b12": { name: "Vitamin B12", cat: "vitamin", unit: "pg/mL" },
  "b12 vitamini": { name: "Vitamin B12", cat: "vitamin", unit: "pg/mL" },
  "folat": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
  "folat (b9)": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
  "folik asit (folat)": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
  "folik asit": { name: "Folat (B9)", cat: "vitamin", unit: "ng/mL" },
  "ferritin": { name: "Ferritin", cat: "vitamin", unit: "ng/mL" },
  "demir": { name: "Demir", cat: "vitamin", unit: "µg/dL" },
  "demir (serum)": { name: "Demir", cat: "vitamin", unit: "µg/dL" },
  "demir baglama kapasitesi": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
  "demir baglama kapasitesi (tdbk)": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
  "demir baglama (tdbk)": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
  "tdbk": { name: "Demir Bağlama (TDBK)", cat: "vitamin", unit: "µg/dL" },
  "magnezyum": { name: "Magnezyum", cat: "vitamin", unit: "mg/dL" },
  "magnezyum(mg)": { name: "Magnezyum", cat: "vitamin", unit: "mg/dL" },
  "kalsiyum": { name: "Kalsiyum", cat: "vitamin", unit: "mg/dL" },
  "kalsiyum (ca)": { name: "Kalsiyum", cat: "vitamin", unit: "mg/dL" },
  "fosfor": { name: "Fosfor", cat: "vitamin", unit: "mg/dL" },
  "fosfor (p)": { name: "Fosfor", cat: "vitamin", unit: "mg/dL" },
  "ldl kolesterol": { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
  "ldl kolesterol (indirekt, hesaplamali)": { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
  "ldl": { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" },
  "hdl kolesterol": { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" },
  "hdl": { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" },
  "kolesterol total": { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
  "total kolesterol": { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
  "kolesterol": { name: "Total Kolesterol", cat: "lipid", unit: "mg/dL" },
  "trigliserid": { name: "Trigliserid", cat: "lipid", unit: "mg/dL" },
  "glukoz(aclik)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
  "glukoz (aclik)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
  "glukoz (aclik kan sekeri)": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
  "aclik kan sekeri": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
  "glukoz": { name: "Glukoz (Açlık)", cat: "lipid", unit: "mg/dL" },
  "hba1c": { name: "HbA1c", cat: "lipid", unit: "%" },
  "glike hemoglobin (hb a1c)": { name: "HbA1c", cat: "lipid", unit: "%" },
  "alt": { name: "ALT", cat: "organ", unit: "U/L" },
  "alt (sgpt)": { name: "ALT", cat: "organ", unit: "U/L" },
  "sgpt": { name: "ALT", cat: "organ", unit: "U/L" },
  "alanin aminotransferaz (alt)": { name: "ALT", cat: "organ", unit: "U/L" },
  "ast": { name: "AST", cat: "organ", unit: "U/L" },
  "ast (sgot)": { name: "AST", cat: "organ", unit: "U/L" },
  "sgot": { name: "AST", cat: "organ", unit: "U/L" },
  "aspartat transaminaz (ast)": { name: "AST", cat: "organ", unit: "U/L" },
  "ggt": { name: "GGT", cat: "organ", unit: "U/L" },
  "gamma glutamil transferaz (ggt)": { name: "GGT", cat: "organ", unit: "U/L" },
  "alp": { name: "ALP", cat: "organ", unit: "U/L" },
  "alkalen fosfataz (alp)": { name: "ALP", cat: "organ", unit: "U/L" },
  "ldh": { name: "LDH", cat: "organ", unit: "U/L" },
  "laktat dehidrogenaz (ldh)": { name: "LDH", cat: "organ", unit: "U/L" },
  "ck": { name: "Kreatin Kinaz (CK)", cat: "organ", unit: "U/L" },
  "kreatin kinaz (ck)": { name: "Kreatin Kinaz (CK)", cat: "organ", unit: "U/L" },
  "amilaz": { name: "Amilaz", cat: "organ", unit: "U/L" },
  "bilirubin (total)": { name: "Bilirubin (Total)", cat: "organ", unit: "mg/dL" },
  "total bilirubin": { name: "Bilirubin (Total)", cat: "organ", unit: "mg/dL" },
  "bilirubin (direkt)": { name: "Bilirubin (Direkt)", cat: "organ", unit: "mg/dL" },
  "direkt bilirubin": { name: "Bilirubin (Direkt)", cat: "organ", unit: "mg/dL" },
  "albumin": { name: "Albümin", cat: "organ" },
  "kreatinin": { name: "Kreatinin", cat: "organ", unit: "mg/dL" },
  "egfr": { name: "eGFR", cat: "organ", unit: "mL/dk" },
  "egfr hesaplamasi": { name: "eGFR", cat: "organ", unit: "mL/dk" },
  "ure": { name: "Üre", cat: "organ", unit: "mg/dL" },
  "ure (serum/plazma)": { name: "Üre", cat: "organ", unit: "mg/dL" },
  "urik asit": { name: "Ürik Asit", cat: "organ", unit: "mg/dL" },
  "crp": { name: "CRP", cat: "organ", unit: "mg/L" },
  "c reaktif protein (crp)": { name: "CRP", cat: "organ", unit: "mg/L" },
  "crp,nefelometrik": { name: "CRP", cat: "organ", unit: "mg/L" },
  "crp, nefelometrik": { name: "CRP", cat: "organ", unit: "mg/L" },
  "sodyum": { name: "Sodyum", cat: "organ", unit: "mmol/L" },
  "sodyum (na)": { name: "Sodyum", cat: "organ", unit: "mmol/L" },
  "sodyum (na,serum)": { name: "Sodyum", cat: "organ", unit: "mmol/L" },
  "potasyum": { name: "Potasyum", cat: "organ", unit: "mmol/L" },
  "potasyum (k)": { name: "Potasyum", cat: "organ", unit: "mmol/L" },
  "potasyum ( k , serum )": { name: "Potasyum", cat: "organ", unit: "mmol/L" },
  "klor": { name: "Klor", cat: "organ", unit: "mmol/L" },
  "klor (cl)": { name: "Klor", cat: "organ", unit: "mmol/L" },
  "tsh": { name: "TSH", cat: "tiroid", unit: "mIU/L" },
  "serbest t4": { name: "Serbest T4", cat: "tiroid", unit: "ng/dL" },
  "ft4": { name: "Serbest T4", cat: "tiroid", unit: "ng/dL" },
  "serbest t3": { name: "Serbest T3", cat: "tiroid", unit: "pg/mL" },
  "ft3": { name: "Serbest T3", cat: "tiroid", unit: "pg/mL" },
  "hgb": { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
  "hemoglobin": { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
  "hemoglobin (hgb)": { name: "Hemoglobin (HGB)", cat: "hemogram", unit: "g/dL" },
  "hct": { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
  "hematokrit": { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
  "hematokrit (hct)": { name: "Hematokrit (HCT)", cat: "hemogram", unit: "%" },
  "wbc": { name: "Lökosit (WBC)", cat: "hemogram", unit: "10^3/µL" },
  "lokosit (wbc)": { name: "Lökosit (WBC)", cat: "hemogram", unit: "10^3/µL" },
  "rbc": { name: "Eritrosit (RBC)", cat: "hemogram", unit: "10^6/µL" },
  "eritrosit (rbc)": { name: "Eritrosit (RBC)", cat: "hemogram", unit: "10^6/µL" },
  "plt": { name: "Trombosit (PLT)", cat: "hemogram", unit: "10^3/µL" },
  "trombosit (plt)": { name: "Trombosit (PLT)", cat: "hemogram", unit: "10^3/µL" },
  "mcv": { name: "MCV", cat: "hemogram", unit: "fL" },
  "mch": { name: "MCH", cat: "hemogram", unit: "pg" },
  "mchc": { name: "MCHC", cat: "hemogram", unit: "g/dL" },
  "rdw": { name: "RDW", cat: "hemogram", unit: "%" },
  "rdw-cv": { name: "RDW", cat: "hemogram", unit: "%" },
  "rdw-sd": { name: "RDW-SD", cat: "hemogram", unit: "fL" },
  "mpv": { name: "MPV", cat: "hemogram", unit: "fL" },
  "pct": { name: "PCT", cat: "hemogram", unit: "%" },
  "p-lcr": { name: "P-LCR", cat: "hemogram", unit: "%" },
  "% neu": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
  "neu%": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
  "notrofil %": { name: "Nötrofil %", cat: "hemogram", unit: "%" },
  "neu#": { name: "Nötrofil #", cat: "hemogram", unit: "10^3/µL" },
  "notrofil #": { name: "Nötrofil #", cat: "hemogram", unit: "10^3/µL" },
  "% lym": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
  "lym%": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
  "lenfosit %": { name: "Lenfosit %", cat: "hemogram", unit: "%" },
  "lym#": { name: "Lenfosit #", cat: "hemogram", unit: "10^3/µL" },
  "lenfosit #": { name: "Lenfosit #", cat: "hemogram", unit: "10^3/µL" },
  "% mon": { name: "Monosit %", cat: "hemogram", unit: "%" },
  "mono%": { name: "Monosit %", cat: "hemogram", unit: "%" },
  "monosit %": { name: "Monosit %", cat: "hemogram", unit: "%" },
  "mon#": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
  "mono#": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
  "monosit #": { name: "Monosit #", cat: "hemogram", unit: "10^3/µL" },
  "% eo": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
  "eos%": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
  "eozinofil %": { name: "Eozinofil %", cat: "hemogram", unit: "%" },
  "eo#": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
  "eos#": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
  "eozinofil #": { name: "Eozinofil #", cat: "hemogram", unit: "10^3/µL" },
  "% bas": { name: "Bazofil %", cat: "hemogram", unit: "%" },
  "baso%": { name: "Bazofil %", cat: "hemogram", unit: "%" },
  "bazofil %": { name: "Bazofil %", cat: "hemogram", unit: "%" },
  "bas#": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
  "baso#": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
  "bazofil #": { name: "Bazofil #", cat: "hemogram", unit: "10^3/µL" },
};

function canonicalizeLabRow(r: any) {
  const rawName = String(r?.raw_name || r?.name || "").trim().slice(0, 120);
  const inputName = String(r?.name || r?.raw_name || "").trim().slice(0, 120);
  const unitRaw = r?.unit ? String(r.unit).trim().slice(0, 30) : null;
  const k = normKey(inputName);
  const rk = normKey(rawName);

  if (k === "pdw" || k.startsWith("pdw ") || rk === "pdw") {
    const isPct = (unitRaw || "").includes("%") || k.includes("%");
    return {
      name: isPct ? "PDW (%)" : "PDW (fL)",
      raw_name: rawName || inputName,
      category: "hemogram",
      value: num(r?.value),
      unit: isPct ? "%" : "fL",
      ref_low: num(r?.ref_low),
      ref_high: num(r?.ref_high),
    };
  }

  let match = EXACT_MAP[k] || EXACT_MAP[rk];
  if (!match) {
    if (/vitamin\s*d|25[-\s]*oh/.test(k)) match = { name: "Vitamin D (25-OH)", cat: "vitamin", unit: "ng/mL" };
    else if (/ldl/.test(k)) match = { name: "LDL Kolesterol", cat: "lipid", unit: "mg/dL" };
    else if (/hdl/.test(k)) match = { name: "HDL Kolesterol", cat: "lipid", unit: "mg/dL" };
    else if (/alanin|\balt\b|\bsgpt\b/.test(k)) match = { name: "ALT", cat: "organ", unit: "U/L" };
    else if (/aspartat|\bast\b|\bsgot\b/.test(k)) match = { name: "AST", cat: "organ", unit: "U/L" };
    else if (/egfr/.test(k)) match = { name: "eGFR", cat: "organ", unit: "mL/dk" };
    else if (/hbsag|anti\s*hb|anti\s*hc|anti\s*hi|vdrl/.test(k)) match = { name: inputName, cat: "other" };
  }

  const finalName = match?.name || inputName;
  let finalUnit = match?.unit || unitRaw;
  if (finalUnit === "ng/L" && finalName === "Vitamin B12") finalUnit = "pg/mL";
  if ((finalUnit === "µg/L" || finalUnit === "ug/L") && finalName === "Folat (B9)") finalUnit = "ng/mL";
  if (finalUnit === "mEq/L" && (finalName === "Sodyum" || finalName === "Potasyum" || finalName === "Klor")) finalUnit = "mmol/L";

  return {
    name: finalName,
    raw_name: rawName || finalName,
    category: match?.cat || "other",
    value: num(r?.value),
    unit: finalUnit,
    ref_low: num(r?.ref_low),
    ref_high: num(r?.ref_high),
  };
}

function sanitize(raw: any) {
  let reportDate: string | null = null;
  if (typeof raw?.report_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.report_date.trim())) {
    reportDate = raw.report_date.trim();
  }
  const byName = new Map<string, ReturnType<typeof canonicalizeLabRow>>();
  for (const item of Array.isArray(raw?.results) ? raw.results : []) {
    const row = canonicalizeLabRow(item);
    if (!row.name || row.value === null) continue;
    const prev = byName.get(row.name);
    if (
      !prev ||
      (prev.ref_low === null && row.ref_low !== null) ||
      (prev.ref_high === null && row.ref_high !== null)
    ) {
      byName.set(row.name, row);
    }
  }
  return {
    report_date: reportDate,
    lab_name: raw?.lab_name ? String(raw.lab_name).trim().slice(0, 120) : null,
    results: [...byName.values()].slice(0, 150),
  };
}

async function resolveLabAiConfig(
  supabase: any,
  userId: string
): Promise<{ aiConfig: UserAiConfig; prevAiError: string | null }> {
  const [{ data }, { data: planRow }] = await Promise.all([
    supabase.rpc("get_user_integration_secrets", { p_user_id: userId }),
    supabase
      .from("athlete_settings")
      .select("role, plan_tier, plan_expires_at, trial_ends_at, store_tier, store_expires_at, ai_consent, adult_confirmed, birth_date, birth_year, deletion_requested_at")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const userInt = Array.isArray(data) ? data[0] : data;
  return {
    // v194 — Merkezi paket kuralı: Temel pakette YZ (ortak havuz / kişisel anahtar) çağrılmaz.
    aiConfig: withPlanTier(resolveUserAiConfig(userInt), resolveEffectiveTier(planRow, userId), planRow),
    prevAiError: userInt?.ai_last_error || null,
  };
}

async function consumeLabQuota(supabase: any, userId: string, action: string, limit: number): Promise<boolean> {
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

function parseDataUrlSafe(rawInput: string, defaultMime: string): { ok: true; data: string; mime: string } | { ok: false; error: string; status: number } {
  const trimmed = String(rawInput || "").trim();
  if (trimmed.length > 15_000_000) {
    return { ok: false, error: "Dosya çok büyük (maks ~10 MB).", status: 413 };
  }
  let data = trimmed;
  let mime = defaultMime;
  if (data.startsWith("data:")) {
    const commaIdx = data.indexOf(",");
    if (commaIdx <= 5 || commaIdx > 80) {
      return { ok: false, error: "Geçersiz dosya veri biçimi.", status: 400 };
    }
    const header = data.slice(5, commaIdx);
    const semiIdx = header.indexOf(";");
    if (semiIdx <= 0 || !header.slice(semiIdx + 1).includes("base64")) {
      return { ok: false, error: "Geçersiz base64 başlığı.", status: 400 };
    }
    mime = header.slice(0, semiIdx).trim().toLowerCase();
    data = data.slice(commaIdx + 1).replace(/\s+/g, "");
  }
  if (mime === "image/jpg") mime = "image/jpeg";
  return { ok: true, data, mime };
}

function verifyBase64FileMagic(b64: string, mime: string): boolean {
  try {
    const sample = b64.slice(0, 32);
    const bin = atob(sample);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (mime === "application/pdf") return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
    if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    if (mime === "image/png") return bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    if (mime === "image/webp") {
      return bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    }
    if (mime === "image/heic") {
      return bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70;
    }
    return false;
  } catch (_) {
    return false;
  }
}

async function handleAnalyzeSummary(supabase: any, authUser: any, body: any, req?: Request) {
  const reportId = body.report_id ? String(body.report_id).trim() : null;
  const force = Boolean(body.force);

  const [repRes, medRes] = await Promise.all([
    supabase.from("lab_reports").select("id, report_date, ai_summary").eq("user_id", authUser.id).order("report_date", { ascending: false }).limit(30),
    supabase.from("medications").select("name, dose, kind").eq("user_id", authUser.id).eq("active", true).limit(200),
  ]);

  if (repRes.error) {
    console.error("lab_reports select err:", repRes.error);
    return jsonResp({ ok: false, error: "Laboratuvar raporları okunamadı." }, 500, req);
  }
  const reports = repRes.data || [];
  if (!reports.length) return jsonResp({ ok: true, summary: null, cached: false }, 200, req);

  if (reportId) {
    const targetRep = reports.find((r: any) => r.id === reportId);
    if (!targetRep) return jsonResp({ ok: false, error: "Rapor bulunamadı." }, 404, req);
    if (!force && targetRep.ai_summary) {
      return jsonResp({ ok: true, summary: targetRep.ai_summary, cached: true }, 200, req);
    }
  }

  const reportIds = reports.map((r: any) => r.id);
  const resRes = await supabase
    .from("lab_results")
    .select("report_id, test_name, value, unit, ref_low, ref_high, category")
    .eq("user_id", authUser.id)
    .in("report_id", reportIds)
    .limit(3000);

  if (resRes.error) {
    console.error("lab_results select err:", resRes.error);
    return jsonResp({ ok: false, error: "Tahlil sonuçları okunamadı." }, 500, req);
  }
  const results = resRes.data || [];
  const activeMeds = medRes.data || [];
  const fingerprint = `${reportIds.slice().sort().join(",")}#${results.length}::${activeMeds.map((m: any) => `${m.name}:${m.dose || ""}`).sort().join(",")}`;

  if (!reportId && !force) {
    const { data: ov } = await supabase
      .from("lab_ai_overview")
      .select("fingerprint, summary")
      .eq("user_id", authUser.id)
      .maybeSingle();
    if (ov?.summary && ov.fingerprint === fingerprint) {
      return jsonResp({ ok: true, summary: ov.summary, cached: true }, 200, req);
    }
  }

  const { aiConfig, prevAiError } = await resolveLabAiConfig(supabase, authUser.id);
  if (force && !aiConfig.isPersonal) {
    const sumQuota = await consumeLabQuota(supabase, authUser.id, "lab_summary_force", 10);
    if (!sumQuota) {
      return jsonResp({ ok: false, error: "Günlük tahlil özeti yenileme sınırına (10) ulaşıldı." }, 429, req);
    }
  }

  const byReport = new Map<string, any[]>();
  for (const r of results) {
    const arr = byReport.get(r.report_id) || [];
    arr.push(r);
    byReport.set(r.report_id, arr);
  }

  const ascReports = [...reports].sort((a: any, b: any) => String(a.report_date).localeCompare(String(b.report_date)));
  const series = new Map<string, any[]>();
  for (const rp of ascReports) {
    for (const r of byReport.get(rp.id) || []) {
      const arr = series.get(r.test_name) || [];
      arr.push({ date: rp.report_date, ...r });
      series.set(r.test_name, arr);
    }
  }

  const previousLabel = (current: string, previous: string) => {
    const days = Math.round((Date.parse(current) - Date.parse(previous)) / 86400000);
    return days > 0 && Number.isFinite(days) ? `${days} gün önce` : "önceki";
  };
  const medNames = [...new Set(activeMeds.map((m: any) => m.name).filter(Boolean))].join(", ") || "yok";
  const trendLines: string[] = [];
  const latestRows: string[] = [];
  for (const [name, pts] of series.entries()) {
    const last = pts[pts.length - 1];
    const prev = pts.length > 1 ? pts[pts.length - 2] : null;
    const fl = Number(last.value) > Number(last.ref_high ?? Infinity)
      ? "YÜKSEK"
      : Number(last.value) < Number(last.ref_low ?? -Infinity)
        ? "DÜŞÜK"
        : last.ref_low == null && last.ref_high == null ? "referans yok" : "normal";
    if ((fl !== "normal" && fl !== "referans yok") || prev) {
      const refStr = last.ref_low != null || last.ref_high != null ? `ref ${last.ref_low ?? "-"}–${last.ref_high ?? "-"}` : "";
      const prevStr = prev ? ` (${previousLabel(last.date, prev.date)}: ${prev.value})` : "";
      const line = `- ${name}: ${last.value} ${last.unit || ""} [${fl}] ${refStr}${prevStr}`;
      if ((fl !== "normal" && fl !== "referans yok") || Math.abs(Number(last.value) - Number(prev?.value ?? last.value)) > 0.01) {
        trendLines.push(line);
      } else {
        latestRows.push(line);
      }
    }
  }

  let focusPrompt = "";
  if (reportId) {
    const target = reports.find((r: any) => r.id === reportId);
    const tRows = byReport.get(reportId) || [];
    if (!tRows.length) {
      return jsonResp({ ok: true, summary: "Bu raporda yorumlanacak sayısal test sonucu bulunamadı.", cached: false }, 200, req);
    }
    const lines = tRows.map((r: any) => {
      const fl = r.ref_high != null && Number(r.value) > Number(r.ref_high)
        ? "YÜKSEK"
        : r.ref_low != null && Number(r.value) < Number(r.ref_low)
          ? "DÜŞÜK"
          : r.ref_low == null && r.ref_high == null ? "referans yok" : "normal";
      const pts = (series.get(r.test_name) || []).filter((p: any) => p.date < target.report_date);
      const prev = pts.length ? pts[pts.length - 1] : null;
      return `- ${r.test_name}: ${r.value} ${r.unit || ""} [${fl}] (ref ${r.ref_low ?? "-"}–${r.ref_high ?? "-"})${prev ? ` [${previousLabel(target.report_date, prev.date)}: ${prev.value}]` : ""}`;
    });
    focusPrompt = `Seçili Rapor (${tRows.length} değer).
Rapordaki değerler (sınır dışılar ve önceki karşılaştırmalar dahil):
${lines.slice(0, 65).join("\n")}

Görev: Bu tek raporu 3-4 kısa, sade Türkçe cümleyle yorumla. Madde işareti kullanma, akıcı tek paragraf yaz. Yalnızca verilen referans sınırlarıyla karşılaştır. Değişimin yönünü belirt. Referans yoksa normal veya anormal deme. Aktif ilaç ve takviyelerle (${medNames}) nedensellik veya uygunluk ilişkisi kurma. Sonuçları ve varsa ilaç listesini hekimle değerlendirmeyi hatırlat.
Yalnızca şu JSON şemasını döndür: {"summary": "3-4 cümlelik akıcı Türkçe yorum"}`;
  } else {
    focusPrompt = `Tüm Raporlar Birleşik Özet (${reports.length} rapor).
Aktif İlaç/Takviyeler: ${medNames}.
Öne çıkan sınır dışı değerler ve tarihler arası değişimler:
${trendLines.slice(0, 45).join("\n")}
Ek takipler:
${latestRows.slice(0, 15).join("\n")}

Görev: Kullanıcının tüm tahlil geçmişini ve takviyelerini birlikte değerlendiren 3-4 kısa, anlaşılır Türkçe cümlelik akıcı bir özet yaz. Madde işareti kullanma, tek paragraf olsun. Güncel dikkat gerektiren değerleri (yüksek/düşük), önceki ölçümlere göre artış ve azalışları özetle. Referans yoksa normal veya anormal deme. İlaç ve takviyelerin etkisi veya uygunluğu hakkında çıkarım yapma. Son cümlede klinik değerlendirme için doktora danışılmasını belirt.
Yalnızca şu JSON şemasını döndür: {"summary": "3-4 cümlelik akıcı Türkçe yorum"}`;
  }

  const aiRes = await callAiJson(aiConfig, {
    prompt: focusPrompt,
    usage: { userId: authUser.id, feature: "lab_summary" },
    temperature: 0.3,
    maxOutputTokens: 900,
    timeoutMs: 35000,
    totalDeadlineMs: 50000,
  });
  await recordPersonalAiStatus(supabase, authUser.id, prevAiError, aiRes);

  if (!aiRes.ok) {
    if (aiRes.isPersonalKey || isAiOff(aiRes.errorCode) || aiRes.errorCode === "NO_API_KEY") {
      return jsonResp(
        {
          ok: false,
          code: aiRes.isPersonalKey ? "PERSONAL_AI_ERROR" : aiRes.errorCode,
          error: aiRes.errorMessage || "YZ özeti oluşturulamadı.",
        },
        aiRes.isPersonalKey ? 502 : aiRes.errorCode === "NO_API_KEY" ? 500 : 400,
        req
      );
    }
    return jsonResp({ ok: false, error: "AI özeti şu an oluşturulamadı." }, 502, req);
  }

  const text = String(aiRes.data?.summary || "").replace(/\s+/g, " ").trim();
  if (text.length < 25) {
    return jsonResp({ ok: false, error: "AI özeti şu an oluşturulamadı." }, 502, req);
  }

  if (reportId) {
    const { error: updErr } = await supabase.from("lab_reports").update({ ai_summary: text }).eq("id", reportId).eq("user_id", authUser.id);
    if (updErr) console.error("lab_reports update err:", updErr);
  } else {
    const { error: ovErr } = await supabase.from("lab_ai_overview").upsert(
      { user_id: authUser.id, fingerprint, summary: text, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
    if (ovErr) console.error("lab_ai_overview upsert err:", ovErr);
  }
  return jsonResp({ ok: true, summary: text, cached: false, fingerprint, model_used: aiRes.modelUsed }, 200, req);
}

const MED_LABEL_PROMPT = `Sen bir eczane ilaç etiketi / reçete / kutu / SGK ilaç kullanım raporu ayrıştırıcısısın (Türkçe veya İngilizce; görsel veya PDF).
Belgede 1 veya birden fazla eczane etiketi/ilaç bulunabilir — GÖRÜNEN HER İLAÇ / KUTU / ETİKETİ / REÇETE SATIRINI ayrı bir öğe olarak çıkar.
Kişisel bilgileri (ad, T.C. kimlik no, adres, doğum tarihi, doktor adı, ICD kodu, rapor/takip numarası) hiçbir alana YAZMA. Tanının kısa adı yalnız purpose alanına yazılabilir.

Türk reçete ve rapor biçimleri:
- e-Reçete / kâğıt reçete: "2x1" = günde 2 kez 1'er adet (dose "1 tablet", 2 saat); "3x1" = günde 3 kez 1'er; "1x2" = günde 1 kez 2 adet (dose "2 tablet"); "1x1/2" = günde 1 kez yarım (dose "0,5 tablet"). "Kutu/adet" sayısı reçetedeki kutu miktarıdır, doz değildir.
- "tok" / "t.k." = tok karnına, "aç" / "a.k." = aç karnına, "s.a." = sabah-akşam, "yemekten sonra"/"yemekten önce" → notes.
- SGK İlaç Kullanım Raporu tablosu: "Kaç Kez" = günlük kullanım sayısı (times adedi), "Miktar" + "Doz Birimi" = bir seferde alınan miktar (dose; "2.0 Adet" → "2 tablet", form "Ağızdan katı" ise tablet), "Per. Aralığı"/"Per. Birimi" = periyot (1 Günde = her gün; 1 Haftada = haftalık, notes'a yaz). "Açıklama" (ör. "2x1000mg") → notes'a "Doz başına 1000 mg" gibi ekle.
- Raporun veya teşhisin "Bitiş Tarihi" / rapor geçerlilik süresi tedavi süresi DEĞİLDİR: duration_days null bırak (sürekli ilaç). Yalnız "7 gün kullanınız" gibi açık tedavi süresi varsa duration_days doldur.
- Ticari ad yoksa etken madde adını name olarak yaz (ör. "Valproik asit + Sodyum valproat"), varsa mg ekle.
Her öğe için:
- name: İlaç veya takviye adı + mg/gr (örn. "Arveles 25 mg", "Wilkinson Pomad %12,5")
- dose: Kullanım dozu/miktarı (örn. "1 tablet", "ince tabaka", "1 kapsül", "1 ölçek")
- kind: "medication" (reçeteli/eczane ilacı, ağrı kesici, pomad, antibiyotik vb.), "vitamin", veya "supplement"
- purpose: Kısa kullanım amacı ya da ilacın kullanıldığı durumun kısa adı (örn. "Ağrı Kesici", "Kaşıntı - Deri Tedavisi", "Epilepsi"; ICD kodu yazma), görünmüyorsa null
- times: Önerilen saatler dizisi (HH:MM). Sabah="09:00", Öğle="13:00", Akşam="21:00", Gece="23:00". Günde 1="09:00", Günde 2 / Sabah-Akşam=["09:00","21:00"], Günde 3=["08:00","14:00","21:00"], Günde 4=["08:00","12:00","18:00","22:00"]. Belirtilmemişse ["09:00"].
- notes: Kısa kullanım talimatı (aç/tok karnına, bol su ile, yıkanmama uyarısı vb.), yoksa null (maks 140 karakter)
- duration_days: Etikette "3 gün boyunca", "7 gün kullanınız" gibi süre yazıyorsa pozitif tam sayı, yoksa null
- as_needed: "sadece ağrı hissettiğiniz günlerde", "gerektiğinde", "lüzum halinde" gibi sadece şikayet oldukça kullanım varsa true, düzenli günde X kez ise false
- start_date: null (istemci bugünü seçer; geçmiş eski etiket tarihlerini kopyalama)
- stock_qty: Kutuda kaç birim olduğu (ör. kutuda "30 film tablet" yazıyorsa 30; reçetede "2 kutu" ve kutu başına adet de görünüyorsa 2×adet). Kutu başına adet görünmüyorsa null. Tahmin etme.

Yalnızca şu JSON şemasını döndür:
{"items": [{"name": string, "dose": string|null, "kind": "medication"|"vitamin"|"supplement", "purpose": string|null, "times": string[], "notes": string|null, "duration_days": number|null, "as_needed": boolean, "start_date": string|null, "stock_qty": number|null, "duplicate_of": string|null}]}`;

function sanitizeMedTimes(arr: any): string[] {
  const valid = (Array.isArray(arr) ? arr : [])
    .map((s) => String(s || "").trim())
    .map((s) => {
      const m = s.match(/^(\d{1,2})(?::(\d{2}))?$/);
      if (!m) return null;
      const h = Number(m[1]), mi = Number(m[2] || 0);
      if (h > 23 || mi > 59) return null;
      return `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
    })
    .filter((x): x is string => Boolean(x));
  return valid.length ? [...new Set(valid)].sort().slice(0, 6) : ["09:00"];
}

function sanitizeMedItems(raw: any, existingNames: string[] = []) {
  const list = Array.isArray(raw?.items) ? raw.items : Array.isArray(raw) ? raw : [];
  return list
    .map((x: any) => {
      const durRaw = num(x?.duration_days);
      const dur = durRaw !== null && durRaw >= 1 && durRaw <= 365 ? Math.round(durRaw) : null;
      const kind = ["medication", "vitamin", "supplement"].includes(x?.kind) ? x.kind : "medication";
      return {
        name: String(x?.name || "").trim().slice(0, 80),
        dose: x?.dose ? String(x.dose).trim().slice(0, 60) : null,
        kind,
        purpose: x?.purpose ? String(x.purpose).trim().slice(0, 80) : null,
        times: sanitizeMedTimes(x?.times),
        notes: x?.notes ? String(x.notes).trim().slice(0, 140) : null,
        duration_days: dur,
        as_needed: Boolean(x?.as_needed),
        start_date: null,
        stock_qty: (() => { const q = num(x?.stock_qty); return q !== null && q > 0 && q <= 2000 ? q : null; })(),
        duplicate_of: existingNames.includes(String(x?.duplicate_of || "")) ? String(x.duplicate_of) : null,
      };
    })
    .filter((x: any) => Boolean(x.name))
    .slice(0, 12);
}

async function handleParseMedicationLabel(
  supabase: any,
  userId: string,
  prevAiError: string | null,
  body: any,
  aiConfig: UserAiConfig,
  req?: Request
) {
  const parsedData = parseDataUrlSafe(String(body.file_base64 || ""), String(body.mime_type || "image/jpeg").trim().toLowerCase());
  if (!parsedData.ok) return jsonResp({ ok: false, error: parsedData.error }, parsedData.status, req);
  let data = parsedData.data;
  const mime = parsedData.mime;
  if (!data || data.length < 100) return jsonResp({ ok: false, error: "Geçerli dosya verisi bulunamadı." }, 400, req);
  if (!["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"].includes(mime)) {
    return jsonResp({ ok: false, error: "Yalnızca görsel (JPG/PNG/WEBP/HEIC) veya PDF desteklenir." }, 415, req);
  }
  if (data.length > 14_000_000) return jsonResp({ ok: false, error: "Dosya çok büyük (maks ~10 MB)." }, 413, req);
  if (!verifyBase64FileMagic(data, mime)) {
    return jsonResp({ ok: false, error: "Dosya içeriği belirtilen dosya türüyle uyuşmuyor." }, 400, req);
  }

  // Kullanıcının etkin ilaçları: model aynı etken maddeyi (ticari ad ↔ etken madde) eşleştirir.
  const { data: activeMeds } = await supabase.from("medications").select("name").eq("user_id", userId).eq("active", true).limit(100);
  const existingNames = [...new Set((activeMeds || []).map((m: any) => String(m.name || "").trim()).filter(Boolean))] as string[];
  const dupNote = existingNames.length
    ? `\n\nKullanıcının listesindeki etkin ilaçlar: ${JSON.stringify(existingNames)}\n- duplicate_of: Okunan ilaç bu listedekilerden biriyle aynı etken maddeyi içeriyorsa (ticari ad ↔ etken madde dahil, ör. "Depakin" = valproat), o listedeki adı AYNEN yaz; değilse null.`
    : "\n- duplicate_of: null";

  const aiRes = await callAiJson(aiConfig, {
    prompt: MED_LABEL_PROMPT + dupNote,
    usage: { userId, feature: "med_ocr" },
    files: [{ mimeType: mime, dataBase64: data }],
    temperature: 0.1,
    maxOutputTokens: 1600,
    timeoutMs: 40000,
    totalDeadlineMs: 50000,
  });
  data = "";
  await recordPersonalAiStatus(supabase, userId, prevAiError, aiRes);

  if (!aiRes.ok) {
    if (aiRes.isPersonalKey || isAiOff(aiRes.errorCode) || aiRes.errorCode === "NO_API_KEY") {
      return jsonResp(
        {
          ok: false,
          code: aiRes.isPersonalKey ? "PERSONAL_AI_ERROR" : aiRes.errorCode,
          error: aiRes.errorMessage || "İlaç etiketi okunamadı.",
        },
        aiRes.isPersonalKey ? 502 : aiRes.errorCode === "NO_API_KEY" ? 500 : 400,
        req
      );
    }
    console.warn("parseMedicationLabel failed:", aiRes.debug);
    return jsonResp({ ok: false, error: "Etiketteki ilaç bilgileri okunamadı. Daha net bir fotoğraf dene veya elle ekle." }, 422, req);
  }

  const items = sanitizeMedItems(aiRes.data, existingNames);
  if (items.length) {
    return jsonResp({ ok: true, items, model_used: aiRes.modelUsed }, 200, req);
  }
  return jsonResp({ ok: false, error: "Etiketteki ilaç bilgileri okunamadı. Daha net bir fotoğraf dene veya elle ekle." }, 422, req);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(req) });
  if (req.method !== "POST") return jsonResp({ ok: false, error: "Yalnızca POST desteklenir." }, 405, req);

  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const authUser = await getAuthenticatedUser(req, supabase);
    if (!authUser) return jsonResp({ ok: false, error: "Oturum doğrulaması gereklidir." }, 401, req);

    const { data: userPlanRow } = await supabase
      .from("athlete_settings")
      .select("role, is_active, plan_tier, plan_expires_at, trial_ends_at, store_tier, store_expires_at")
      .eq("user_id", authUser.id)
      .maybeSingle();
    if (userPlanRow?.is_active === false) {
      return jsonResp({ ok: false, error: "Hesabınız yönetici tarafından pasife alınmıştır." }, 403, req);
    }
    if (resolveEffectiveTier(userPlanRow, authUser.id) !== "pro") {
      return jsonResp(
        {
          ok: false,
          code: "UPGRADE_REQUIRED",
          required_tier: "pro",
          error: "Tahlil & Etiket AI OCR ve Tahlil AI Özeti için Pro plan gereklidir.",
        },
        403,
        req
      );
    }

    const contentLen = Number(req.headers.get("content-length") || 0);
    if (Number.isFinite(contentLen) && contentLen > 20_000_000) {
      return jsonResp({ ok: false, error: "İstek boyutu çok büyük (maks ~15 MB)." }, 413, req);
    }

    const body = await req.json().catch(() => ({}));
    if (body.action === "analyzeSummary") {
      return await handleAnalyzeSummary(supabase, authUser, body, req);
    }

    const { aiConfig, prevAiError } = await resolveLabAiConfig(supabase, authUser.id);

    if (body.action === "parseMedicationLabel") {
      if (!aiConfig.isPersonal) {
        const medQuota = await consumeLabQuota(supabase, authUser.id, "med_label_parse", 20);
        if (!medQuota) {
          return jsonResp({ ok: false, error: "Günlük ilaç etiketi okuma sınırına (20) ulaşıldı." }, 429, req);
        }
      }
      return await handleParseMedicationLabel(supabase, authUser.id, prevAiError, body, aiConfig, req);
    }

    const parsedData = parseDataUrlSafe(String(body.file_base64 || ""), String(body.mime_type || "application/pdf").trim().toLowerCase());
    if (!parsedData.ok) return jsonResp({ ok: false, error: parsedData.error }, parsedData.status, req);
    let data = parsedData.data;
    const mime = parsedData.mime;
    if (!data || data.length < 100) return jsonResp({ ok: false, error: "Geçerli dosya verisi bulunamadı." }, 400, req);
    if (!["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic"].includes(mime)) {
      return jsonResp({ ok: false, error: "Yalnızca PDF veya görsel desteklenir." }, 415, req);
    }
    if (data.length > 14_000_000) return jsonResp({ ok: false, error: "Dosya çok büyük (maks ~10 MB)." }, 413, req);
    if (!verifyBase64FileMagic(data, mime)) {
      return jsonResp({ ok: false, error: "Dosya içeriği belirtilen dosya türüyle uyuşmuyor." }, 400, req);
    }

    if (!aiConfig.isPersonal) {
      const labQuota = await consumeLabQuota(supabase, authUser.id, "lab_parse", 20);
      if (!labQuota) {
        return jsonResp({ ok: false, error: "Günlük tahlil belgesi okuma sınırına (20) ulaşıldı." }, 429, req);
      }
    }

    const aiRes = await callAiJson(aiConfig, {
      prompt: PROMPT,
      usage: { userId: authUser.id, feature: "lab_ocr" },
      files: [
        {
          mimeType: mime,
          dataBase64: data,
          filename: mime === "application/pdf" ? "lab-report.pdf" : "lab-report.jpg",
        },
      ],
      temperature: 0.1,
      maxOutputTokens: 4096,
      timeoutMs: 50000,
      totalDeadlineMs: 55000,
      preferPdfModels: mime === "application/pdf",
    });
    data = "";
    await recordPersonalAiStatus(supabase, authUser.id, prevAiError, aiRes);

    if (!aiRes.ok) {
      if (aiRes.isPersonalKey || isAiOff(aiRes.errorCode) || aiRes.errorCode === "NO_API_KEY") {
        return jsonResp(
          {
            ok: false,
            code: aiRes.isPersonalKey ? "PERSONAL_AI_ERROR" : aiRes.errorCode,
            error: aiRes.errorMessage || "Rapordaki değerler okunamadı.",
          },
          aiRes.isPersonalKey ? 502 : aiRes.errorCode === "NO_API_KEY" ? 500 : 400,
          req
        );
      }
      console.warn("parse-lab-report PDF failed:", aiRes.debug);
      return jsonResp(
        { ok: false, error: "Rapordaki değerler okunamadı. Daha net bir dosya deneyin veya değerleri elle girin." },
        422,
        req
      );
    }

    const out = sanitize(aiRes.data);
    if (out.results.length) {
      return jsonResp({ ok: true, data: out, model_used: aiRes.modelUsed }, 200, req);
    }
    // Tahlil yerine ilaç raporu / reçete gönderildiyse istemci belgeyi ilaç okuyucusuna aktarır.
    if (aiRes.data?.doc_type === "medication") {
      return jsonResp({ ok: false, code: "MEDICATION_DOCUMENT", error: "Bu belge bir ilaç raporu veya reçete." }, 422, req);
    }
    return jsonResp(
      { ok: false, error: "Rapordaki değerler okunamadı. Daha net bir dosya deneyin veya değerleri elle girin." },
      422,
      req
    );
  } catch (err) {
    console.error("parse-lab-report err:", err);
    return jsonResp({ ok: false, error: "Sunucu hatası oluştu." }, 500, req);
  }
});
