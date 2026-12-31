export type AiProvider = "system" | "gemini" | "openai" | "anthropic";

export const PROVIDER_LABELS: Record<AiProvider, string> = {
  system: "VitalArc Ortak",
  gemini: "Google Gemini",
  openai: "OpenAI",
  anthropic: "Anthropic Claude",
};

export interface UserAiConfig {
  provider: AiProvider;
  apiKey: string | null;
  model: string | null;
  allowSystemGemini: boolean;
  isPersonal: boolean;
  // v194 — Etkin plan. YZ (ortak havuz ve kişisel anahtar) yalnızca Plus / Pro'da çalışır. Belirtilmemişse
  // istek reddedilir (fail-closed): her çağrı noktası planı `withPlanTier` ile açıkça bildirmek zorunda.
  planTier?: "free" | "plus" | "pro" | null;
  // Yapay zekâ izninin sonucu (hasAiConsent). true değilse hiçbir sağlayıcıya veri gitmez.
  aiConsent?: boolean | null;
  // Pulvenia'da 18 yaş beyanı vermiş hesap: Health Connect kaynaklı ölçüm dış yapay zekâya gitmez. Belirtilmemişse korunur.
  sourceGuard?: boolean;
}

export const AI_PLAN_REQUIRED_MESSAGE =
  "Yapay zekâ özellikleri Plus ve Pro paketlerde kullanılabilir. Temel pakette YZ kullanılamaz.";

export function aiAllowedForTier(tier: unknown): boolean {
  return tier === "plus" || tier === "pro";
}

export function ageConflicts(profile: any, today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)): boolean {
  const year = Number(today.slice(0, 4)) - 18;
  return profile.birth_date ? profile.birth_date > year + today.slice(4) : Number(profile.birth_year) > year;
}

// Pulvenia hesabı açık izin ister. Yalnız VitalArc kullanan hesapta boş izin bugünkü gibi açık sayılır. Profil okunamazsa kapalı.
export function hasAiConsent(profile: any): boolean {
  if (!profile) return false;
  if (profile.adult_confirmed !== true) return profile.ai_consent !== false;
  return profile.ai_consent === true && profile.deletion_requested_at === null && !ageConflicts(profile);
}

// İzin zorunlu bağımsız değişkendir: her çağrı noktası izin ve yaş alanlarını okuyup profili vermek zorunda.
export function withPlanTier(
  config: UserAiConfig,
  tier: "free" | "plus" | "pro" | null | undefined,
  profile: any
): UserAiConfig {
  return { ...config, planTier: tier ?? null, aiConsent: hasAiConsent(profile), sourceGuard: !profile || profile.adult_confirmed === true };
}

export const AI_CONSENT_REQUIRED_MESSAGE =
  "Yapay zekâ izni kapalı. Ayarlar › Hesap › Veri ve gizlilik ekranından açabilirsin.";

// Yapay zekâ bilerek kapalı: kişi izin vermemiş ya da ortak havuz hesaba kapatılmış.
export function isAiOff(errorCode: unknown): boolean {
  return errorCode === "LOCAL_CONTEXT_ONLY" || errorCode === "AI_CONSENT_REQUIRED" || errorCode === "SYSTEM_AI_DISABLED";
}

export interface AiInlineFile {
  mimeType: string;
  dataBase64: string;
  filename?: string;
}

export interface AiJsonRequest {
  // Yalnız kullanıcının bu turda yazdığı soru. Ölçüm, geçmiş ve yanıt eklenmez.
  userQuestion?: string;
  prompt: string;
  systemPrompt?: string;
  files?: AiInlineFile[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  totalDeadlineMs?: number;
  preferPdfModels?: boolean;
  // v200 — Kullanım ölçümü: hangi kullanıcı / özellik için çağrıldığı (ai_usage_events'e yazılır).
  usage?: AiUsageMeta;
}

export interface AiUsageMeta {
  userId?: string | null;
  feature: string;
}

// v200 — Bir callAiJson çağrısı boyunca sağlayıcıya giden denemelerin token toplamı.
interface AiMeter {
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  lastModel: string | null;
  // v264 — Denenen farklı Gemini modelleri: zincirin tamamı başarısızsa hata tek bir modele yazılmaz.
  modelsTried: string[];
}

export interface AiJsonResult {
  localContext?: boolean;
  ok: boolean;
  data: any | null;
  modelUsed: string | null;
  providerUsed: AiProvider;
  isPersonalKey: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  httpStatus?: number;
  debug: string[];
  inputTokens?: number;
  outputTokens?: number;
  attempts?: number;
  latencyMs?: number;
}

const VALID_PROVIDERS = new Set<AiProvider>(["system", "gemini", "openai", "anthropic"]);
const MODEL_ID_REGEX = /^[a-zA-Z0-9._:/-]+$/;

// 2026-12-11 — Sıra öz-test ve saha verisine göre: 3.6-flash kısa istemde bile 15 sn zaman aşımına düştü, sona alındı.
const DEFAULT_GEMINI_MODELS = [
  "models/gemini-3.5-flash-lite",
  "models/gemini-3.8-flash",
  "models/gemini-3.6-flash",
];

const DEFAULT_GEMINI_PDF_MODELS = [
  "models/gemini-3.6-flash",
  "models/gemini-3.8-flash",
  "models/gemini-3.5-flash",
];

const DEFAULT_OPENAI_MODELS = ["gpt-4o-mini"];

const DEFAULT_ANTHROPIC_MODELS = [
  "claude-sonnet-4-5",
  "claude-haiku-4-5",
  "claude-sonnet-4-20250514",
];

export function normalizeAiProvider(raw: unknown): AiProvider {
  const s = String(raw || "system").trim().toLowerCase() as AiProvider;
  return VALID_PROVIDERS.has(s) ? s : "system";
}

export function validateAiModelId(raw: unknown): string | null {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (s.length > 80 || !MODEL_ID_REGEX.test(s)) {
    throw new Error(
      "Geçersiz YZ model adı. Yalnızca harf, rakam, nokta, tire, alt çizgi, ':' ve '/' kullanılabilir (maks 80 karakter)."
    );
  }
  return s;
}

export function resolveUserAiConfig(integration: any): UserAiConfig {
  const allowSystemGemini = integration?.allow_system_gemini !== false;
  const rawProvider = integration?.ai_provider ? normalizeAiProvider(integration.ai_provider) : null;
  const unifiedKey = (integration?.ai_api_key && String(integration.ai_api_key).trim()) || "";
  const legacyGeminiKey = (integration?.gemini_api_key && String(integration.gemini_api_key).trim()) || "";
  const rawModel = (integration?.ai_model && String(integration.ai_model).trim()) || null;

  if (rawProvider && rawProvider !== "system") {
    const key = unifiedKey || (rawProvider === "gemini" ? legacyGeminiKey : "");
    if (key) {
      return {
        provider: rawProvider,
        apiKey: key,
        model: rawModel,
        allowSystemGemini,
        isPersonal: true,
      };
    }
  } else if (!rawProvider && legacyGeminiKey) {
    return {
      provider: "gemini",
      apiKey: legacyGeminiKey,
      model: null,
      allowSystemGemini,
      isPersonal: true,
    };
  } else if (rawProvider === "system" && legacyGeminiKey && !unifiedKey) {
    return {
      provider: "gemini",
      apiKey: legacyGeminiKey,
      model: null,
      allowSystemGemini,
      isPersonal: true,
    };
  }

  return {
    provider: "system",
    apiKey: null,
    model: null,
    allowSystemGemini,
    isPersonal: false,
  };
}

export function extractJsonObject(rawText: string): any | null {
  const cleaned = String(rawText || "")
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  if (!cleaned) return null;
  let parsed: any = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch (_) {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      parsed = JSON.parse(m[0]);
    } catch (_2) {
      return null;
    }
  }
  if (Array.isArray(parsed)) parsed = parsed[0];
  return parsed && typeof parsed === "object" ? parsed : null;
}

// v208 — Gemini model hafızası (fonksiyon örneği yaşadıkça geçerli; soğuk başlangıçta sıfırlanır).
// GEMINI_NO_THINKING: `thinkingConfig` kabul etmeyen modeller — baştan ayarsız çağrılır. 2026-12-09 saha bulgusu:
// gemini-3.5-flash-lite `thinkingBudget: 0` ile HTTP 400 "invalid argument" döner. Yeni model aynı hatayı verip ayarsız
// denemede başarılı olursa çalışma anında bu kümeye eklenir.
// GEMINI_POOL_COOLDOWN: ortak havuz anahtarında HTTP 429 (kota) veren model 1 saat, HTTP 503 (aşırı yoğunluk) veren
// model 5 dakika sıradan çıkarılır (v264).
const GEMINI_NO_THINKING = new Set<string>(["models/gemini-3.5-flash-lite"]);
const GEMINI_POOL_COOLDOWN = new Map<string, number>();
const GEMINI_POOL_COOLDOWN_MS = 60 * 60 * 1000;
const GEMINI_POOL_BUSY_COOLDOWN_MS = 5 * 60 * 1000;
// v264 — Dosyasız (yalnız metin) isteklerde tek modele verilen süre: kalan süre sıradaki modellere paylaştırılır, en az
// bu kadar. 2026-12-10 saha bulgusu: ilk model 25 sn bekleyip zaman aşımına düşünce sıradakilere süre kalmıyordu.
const GEMINI_MIN_ATTEMPT_MS = 12000;

function normalizeGeminiModel(model: string): string {
  const clean = model.trim();
  return clean.startsWith("models/") ? clean : `models/${clean}`;
}

function cleanBase64Data(raw: string): string {
  return String(raw || "").replace(/^data:[^;]+;base64,/, "").trim();
}

function isTimeoutError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "");
  return /timed out|abort|timeout/i.test(msg);
}

function extractApiErrorDetail(rawBody: string): string {
  const trimmed = String(rawBody || "").trim();
  if (!trimmed) return "";
  try {
    const j = JSON.parse(trimmed);
    const msg = j?.error?.message || j?.message || j?.error;
    if (typeof msg === "string" && msg.trim()) {
      return msg.trim().replace(/\s+/g, " ").slice(0, 160);
    }
  } catch (_) {}
  return trimmed.replace(/\s+/g, " ").slice(0, 160);
}

async function callGeminiProvider(
  apiKey: string,
  providerUsed: AiProvider,
  isPersonalKey: boolean,
  customModel: string | null,
  req: AiJsonRequest,
  meter: AiMeter
): Promise<AiJsonResult> {
  const debug: string[] = [];
  const label = PROVIDER_LABELS[providerUsed];
  const models = customModel
    ? [normalizeGeminiModel(customModel)]
    : req.preferPdfModels
    ? DEFAULT_GEMINI_PDF_MODELS
    : DEFAULT_GEMINI_MODELS;

  const temperature = req.temperature ?? 0.25;
  const maxOutputTokens = req.maxOutputTokens ?? 1100;
  const timeoutMs = req.timeoutMs ?? 25000;
  const deadline = Date.now() + (req.totalDeadlineMs ?? 50000);

  const userParts: any[] = [{ text: req.prompt }];
  for (const f of req.files || []) {
    const mime = String(f.mimeType || "").toLowerCase().trim();
    const b64 = cleanBase64Data(f.dataBase64);
    if (b64) {
      userParts.push({ inline_data: { mime_type: mime === "image/jpg" ? "image/jpeg" : mime, data: b64 } });
    }
  }

  let lastCode = "PROVIDER_ERROR";
  let lastMsg = `${label} yanıt veremedi.`;
  let lastStatus: number | undefined;

  // v207 — Modelin düşünme ayarını kabul etmediği (HTTP 400 "thinking…" / "invalid argument") durumda aynı model bir kez
  // düşünme ayarı olmadan yeniden denenir; sıradaki modele geçilmez.
  // v208 — Ortak havuzda kotası dolmuş (429) modeller bekleme süresince atlanır; hepsi beklemedeyse sıra aynen denenir.
  const isPool = providerUsed === "system";
  const now = Date.now();
  let ordered = models;
  if (isPool) {
    const usable = models.filter((m) => (GEMINI_POOL_COOLDOWN.get(m) || 0) <= now);
    const skipped = models.filter((m) => (GEMINI_POOL_COOLDOWN.get(m) || 0) > now);
    if (usable.length) {
      ordered = usable;
      for (const m of skipped) debug.push(`${m}:SKIP_COOLDOWN`);
    }
  }
  const queue: { modelName: string; noThinking: boolean }[] = ordered.map((m) => ({
    modelName: m,
    noThinking: GEMINI_NO_THINKING.has(m),
  }));
  for (let qi = 0; qi < queue.length; qi++) {
    const { modelName, noThinking } = queue[qi];
    const remaining = deadline - Date.now();
    if (remaining < 2500) {
      lastCode = "TIMEOUT";
      lastMsg = `${label} isteği zaman aşımına uğradı.`;
      debug.push(`${modelName}:DEADLINE`);
      break;
    }

    try {
      const generationConfig: Record<string, unknown> = {
        temperature,
        maxOutputTokens,
        responseMimeType: "application/json",
      };
      if (!noThinking && (modelName.includes("gemini-3") || modelName.includes("gemini-2.5"))) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }
      const payload: Record<string, unknown> = {
        contents: [{ role: "user", parts: userParts }],
        generationConfig,
      };
      if (req.systemPrompt) {
        payload.systemInstruction = { parts: [{ text: req.systemPrompt }] };
      }

      meter.attempts += 1;
      meter.lastModel = modelName;
      if (!meter.modelsTried.includes(modelName)) meter.modelsTried.push(modelName);
      const fairShare = req.files?.length
        ? remaining
        : Math.max(GEMINI_MIN_ATTEMPT_MS, Math.floor(remaining / (queue.length - qi)));
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/${modelName}:generateContent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: AbortSignal.timeout(Math.min(timeoutMs, fairShare, remaining)),
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const rawErr = await res.text().catch(() => "");
        const detail = extractApiErrorDetail(rawErr);
        lastStatus = res.status;
        debug.push(`${modelName}${noThinking ? "(noThink)" : ""}:HTTP_${res.status}:${detail.slice(0, 120)}`);

        // 2026-12-09 saha bulgusu: gemini-3.5-flash-lite `thinkingBudget: 0` ile genel "invalid argument" 400'ü döndü.
        if (res.status === 400 && !noThinking && generationConfig.thinkingConfig && /thinking|invalid argument/i.test(detail)) {
          queue.splice(qi + 1, 0, { modelName, noThinking: true });
          lastCode = "PROVIDER_ERROR";
          lastMsg = `${label} isteği başarısız oldu (HTTP 400${detail ? `: ${detail}` : ""}).`;
          continue;
        }
        if (res.status === 401 || res.status === 403 || (res.status === 400 && /api[ _]?key|API_KEY_INVALID/i.test(detail))) {
          lastCode = "INVALID_KEY";
          lastMsg = `${label} API anahtarınız geçersiz veya yetkisiz (HTTP ${res.status}). Ayarlar → Bağlantılar'dan kontrol edin.`;
          if (isPersonalKey) {
            return {
              ok: false,
              data: null,
              modelUsed: null,
              providerUsed,
              isPersonalKey,
              errorCode: lastCode,
              errorMessage: lastMsg,
              httpStatus: res.status,
              debug,
            };
          }
          continue;
        }
        if (res.status === 429 || res.status === 402 || /quota|resource_exhausted|billing/i.test(detail)) {
          if (isPool) GEMINI_POOL_COOLDOWN.set(modelName, Date.now() + GEMINI_POOL_COOLDOWN_MS);
          lastCode = "QUOTA_EXCEEDED";
          lastMsg = `${label} API kotanız veya krediniz dolmuş (HTTP ${res.status}). Sağlayıcı panelini kontrol edin veya ortak havuza geçin.`;
          if (isPersonalKey) {
            return {
              ok: false,
              data: null,
              modelUsed: null,
              providerUsed,
              isPersonalKey,
              errorCode: lastCode,
              errorMessage: lastMsg,
              httpStatus: res.status,
              debug,
            };
          }
          continue;
        }
        if (res.status === 404) {
          lastCode = "MODEL_NOT_FOUND";
          lastMsg = `${label} modeli (${modelName.replace(/^models\//, "")}) bulunamadı (HTTP 404). Ayarlar'dan başka bir model seçin.`;
          if (isPersonalKey && customModel) {
            return {
              ok: false,
              data: null,
              modelUsed: null,
              providerUsed,
              isPersonalKey,
              errorCode: lastCode,
              errorMessage: lastMsg,
              httpStatus: res.status,
              debug,
            };
          }
          continue;
        }
        if (res.status === 503 && isPool) GEMINI_POOL_COOLDOWN.set(modelName, Date.now() + GEMINI_POOL_BUSY_COOLDOWN_MS);
        lastCode = "PROVIDER_ERROR";
        lastMsg = `${label} isteği başarısız oldu (HTTP ${res.status}${detail ? `: ${detail}` : ""}).`;
        continue;
      }

      const data = await res.json();
      const um = data?.usageMetadata || {};
      meter.inputTokens += Number(um.promptTokenCount) || 0;
      meter.outputTokens += (Number(um.candidatesTokenCount) || 0) + (Number(um.thoughtsTokenCount) || 0);
      const parts: any[] = (data?.candidates?.[0]?.content?.parts || []).filter((p: any) => !p?.thought);
      const texts = parts.map((p: any) => String(p?.text || "")).filter(Boolean);
      const joined = texts.join("\n").trim();
      const rawText =
        texts.find((t: string) => t.trim().startsWith("{") || t.trim().startsWith("[")) ||
        texts[texts.length - 1] ||
        joined;

      if (!rawText) {
        lastCode = "EMPTY_OR_BAD_JSON";
        lastMsg = `${label} boş yanıt döndürdü.`;
        debug.push(`${modelName}:EMPTY_TEXT`);
        continue;
      }

      const parsed = extractJsonObject(rawText);
      if (parsed) {
        if (noThinking) GEMINI_NO_THINKING.add(modelName);
        if (isPool) GEMINI_POOL_COOLDOWN.delete(modelName);
        return {
          ok: true,
          data: parsed,
          modelUsed: modelName,
          providerUsed,
          isPersonalKey,
          errorCode: null,
          errorMessage: null,
          debug,
        };
      }

      lastCode = "EMPTY_OR_BAD_JSON";
      lastMsg = `${label} yanıtı geçerli JSON olarak ayrıştırılamadı.`;
      debug.push(`${modelName}:PARSE_FAIL`);
    } catch (err) {
      const timedOut = isTimeoutError(err);
      lastCode = timedOut ? "TIMEOUT" : "PROVIDER_ERROR";
      lastMsg = timedOut
        ? `${label} yanıt vermedi (zaman aşımı).`
        : `${label} bağlantı hatası: ${String((err as any)?.message || err).slice(0, 120)}`;
      debug.push(`${modelName}:${timedOut ? "TIMEOUT" : "ERR"}`);
    }
  }

  return {
    ok: false,
    data: null,
    modelUsed: null,
    providerUsed,
    isPersonalKey,
    errorCode: lastCode,
    errorMessage: lastMsg,
    httpStatus: lastStatus,
    debug,
  };
}

// 2026-12-11 — Ortak havuz yedek sağlayıcıları: Gemini zinciri yanıt veremezse (kota, 503, zaman aşımı) yalnız metin istekleri
// önce Groq'a (OpenAI uyumlu API) gider. GROQ_API_KEY secret'ı yoksa devre dışıdır. Modeller GROQ_MODELS (virgülle) ile
// değiştirilebilir; varsayılanlar 2026-12-11'de Groq ücretsiz katmanında JSON modunu destekleyen üretim modelleridir.
// Groq API verisini eğitimde kullanmaz, kötüye kullanım denetimi için en çok 30 gün saklar.
// Üçüncü sağlayıcı: Cloudflare Workers AI (CLOUDFLARE_AI_TOKEN + CLOUDFLARE_ACCOUNT_ID; modeller CLOUDFLARE_AI_MODELS).
// Ücretsiz planda günde 10.000 Neuron (~110 istek); içerik eğitimde kullanılmaz, saklanmaz (zero data retention).
interface PoolFallback {
  tagPrefix: string;
  url: string;
  apiKey: string;
  models: string[];
}
const POOL_FALLBACK_RESERVE_MS = 10000;

function envModelList(name: string, defaults: string[]): string[] {
  const list = (Deno.env.get(name) || "")
    .split(",")
    .map((m) => m.trim())
    .filter((m) => m.length <= 80 && /^[@a-zA-Z0-9._:/-]+$/.test(m)); // Cloudflare model adları '@' ile başlar
  return list.length ? list : defaults;
}

function resolvePoolFallbacks(): PoolFallback[] {
  const out: PoolFallback[] = [];
  const groqKey = (Deno.env.get("GROQ_API_KEY") || "").trim();
  if (groqKey) {
    out.push({
      tagPrefix: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      apiKey: groqKey,
      models: envModelList("GROQ_MODELS", ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]),
    });
  }
  const cfToken = (Deno.env.get("CLOUDFLARE_AI_TOKEN") || "").trim();
  const cfAccount = (Deno.env.get("CLOUDFLARE_ACCOUNT_ID") || "").trim();
  if (cfToken && /^[0-9a-f]{32}$/i.test(cfAccount)) {
    out.push({
      tagPrefix: "cloudflare",
      url: `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/ai/v1/chat/completions`,
      apiKey: cfToken,
      models: envModelList("CLOUDFLARE_AI_MODELS", ["@cf/meta/llama-3.3-70b-instruct-fp8-fast"]),
    });
  }
  return out;
}

async function callPoolFallback(fb: PoolFallback, req: AiJsonRequest, meter: AiMeter, deadline: number): Promise<AiJsonResult> {
  const debug: string[] = [];
  const models = fb.models;
  const baseSystem = req.systemPrompt ? String(req.systemPrompt).trim() : "";
  const sysText = `${baseSystem ? `${baseSystem}\n` : ""}Yanıtını yalnızca geçerli bir JSON nesnesi olarak döndür.`;
  const maxOut = req.maxOutputTokens ?? 1100;

  let lastCode = "PROVIDER_ERROR";
  let lastStatus: number | undefined;
  for (const modelId of models) {
    const tag = `${fb.tagPrefix}/${modelId}`;
    const remaining = deadline - Date.now();
    if (remaining < 2500) {
      lastCode = "TIMEOUT";
      debug.push(`${tag}:DEADLINE`);
      break;
    }
    // Groq'a özgü düşünme ayarları yalnız Groq'taki gpt-oss modellerine gider; Cloudflare `max_tokens` alır.
    const isGroqGptOss = fb.tagPrefix === "groq" && /gpt-oss/i.test(modelId);
    const body: Record<string, unknown> = {
      model: modelId,
      messages: [
        { role: "system", content: sysText },
        { role: "user", content: req.prompt },
      ],
      response_format: { type: "json_object" },
      temperature: req.temperature ?? 0.25,
    };
    // gpt-oss düşünme tokenları çıktı sınırından düşer: kısa düşünme + pay.
    if (fb.tagPrefix === "groq") body.max_completion_tokens = isGroqGptOss ? maxOut + 1024 : maxOut;
    else body.max_tokens = maxOut;
    if (isGroqGptOss) {
      body.reasoning_effort = "low";
      body.include_reasoning = false;
    }
    try {
      meter.attempts += 1;
      meter.lastModel = tag;
      if (!meter.modelsTried.includes(tag)) meter.modelsTried.push(tag);
      const res = await fetch(fb.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${fb.apiKey}` },
        signal: AbortSignal.timeout(remaining),
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const detail = extractApiErrorDetail(await res.text().catch(() => ""));
        lastStatus = res.status;
        debug.push(`${tag}:HTTP_${res.status}:${detail.slice(0, 100)}`);
        if (res.status === 401 || res.status === 403) {
          lastCode = "INVALID_KEY";
          break;
        }
        lastCode = res.status === 429 ? "QUOTA_EXCEEDED" : res.status === 404 ? "MODEL_NOT_FOUND" : "PROVIDER_ERROR";
        continue;
      }
      const data = await res.json();
      meter.inputTokens += Number(data?.usage?.prompt_tokens) || 0;
      meter.outputTokens += Number(data?.usage?.completion_tokens) || 0;
      const content = data?.choices?.[0]?.message?.content;
      const parsed = content && typeof content === "object" && !Array.isArray(content)
        ? content
        : extractJsonObject(String(content || ""));
      if (parsed) {
        return {
          ok: true,
          data: parsed,
          modelUsed: tag,
          providerUsed: "system",
          isPersonalKey: false,
          errorCode: null,
          errorMessage: null,
          debug,
        };
      }
      lastCode = "EMPTY_OR_BAD_JSON";
      debug.push(`${tag}:PARSE_FAIL`);
    } catch (err) {
      const timedOut = isTimeoutError(err);
      lastCode = timedOut ? "TIMEOUT" : "PROVIDER_ERROR";
      debug.push(`${tag}:${timedOut ? "TIMEOUT" : "ERR"}`);
    }
  }
  return {
    ok: false,
    data: null,
    modelUsed: null,
    providerUsed: "system",
    isPersonalKey: false,
    errorCode: lastCode,
    errorMessage: `${PROVIDER_LABELS.system} yanıt veremedi.`,
    httpStatus: lastStatus,
    debug,
  };
}

async function callOpenAiProvider(
  apiKey: string,
  customModel: string | null,
  req: AiJsonRequest,
  meter: AiMeter
): Promise<AiJsonResult> {
  const debug: string[] = [];
  const providerUsed: AiProvider = "openai";
  const label = PROVIDER_LABELS[providerUsed];
  const models = customModel ? [customModel.trim()] : DEFAULT_OPENAI_MODELS;

  const contentParts: any[] = [];
  for (const f of req.files || []) {
    const rawMime = String(f.mimeType || "").toLowerCase().trim();
    const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const b64 = cleanBase64Data(f.dataBase64);
    if (!b64) continue;
    if (mime === "application/pdf") {
      contentParts.push({
        type: "file",
        file: {
          filename: f.filename || "document.pdf",
          file_data: `data:application/pdf;base64,${b64}`,
        },
      });
    } else if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime)) {
      contentParts.push({
        type: "image_url",
        image_url: {
          url: `data:${mime};base64,${b64}`,
          detail: "high",
        },
      });
    } else {
      return {
        ok: false,
        data: null,
        modelUsed: null,
        providerUsed,
        isPersonalKey: true,
        errorCode: "UNSUPPORTED_MEDIA",
        errorMessage: `${label} bu dosya türünü (${mime}) desteklemiyor. JPEG, PNG, WEBP veya PDF kullanın.`,
        debug: [`UNSUPPORTED_MIME:${mime}`],
      };
    }
  }

  const baseSystem = req.systemPrompt ? String(req.systemPrompt).trim() : "";
  const sysText = baseSystem
    ? /json/i.test(baseSystem)
      ? baseSystem
      : `${baseSystem}\nYanıtını yalnızca geçerli bir JSON nesnesi olarak döndür.`
    : "Yanıtını yalnızca geçerli bir JSON nesnesi olarak döndür.";

  const userContent = contentParts.length
    ? [{ type: "text", text: req.prompt }, ...contentParts]
    : req.prompt;

  const temperature = req.temperature ?? 0.25;
  const maxCompletionTokens = req.maxOutputTokens ?? 1100;
  const timeoutMs = req.timeoutMs ?? 25000;
  const deadline = Date.now() + (req.totalDeadlineMs ?? 50000);

  let lastCode = "PROVIDER_ERROR";
  let lastMsg = `${label} yanıt veremedi.`;
  let lastStatus: number | undefined;

  for (const modelId of models) {
    const remaining = deadline - Date.now();
    if (remaining < 2500) {
      lastCode = "TIMEOUT";
      lastMsg = `${label} isteği zaman aşımına uğradı.`;
      debug.push(`${modelId}:DEADLINE`);
      break;
    }

    try {
      const body: Record<string, unknown> = {
        model: modelId,
        messages: [
          { role: "system", content: sysText },
          { role: "user", content: userContent },
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: maxCompletionTokens,
      };
      if (!/^(o1|o3|o4|gpt-5)/i.test(modelId)) {
        body.temperature = temperature;
      }

      meter.attempts += 1;
      meter.lastModel = modelId;
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const rawErr = await res.text().catch(() => "");
        const detail = extractApiErrorDetail(rawErr);
        lastStatus = res.status;
        debug.push(`${modelId}:HTTP_${res.status}:${detail.slice(0, 80)}`);

        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            data: null,
            modelUsed: null,
            providerUsed,
            isPersonalKey: true,
            errorCode: "INVALID_KEY",
            errorMessage: `${label} API anahtarınız geçersiz veya yetkisiz (HTTP ${res.status}). Ayarlar → Bağlantılar'dan kontrol edin.`,
            httpStatus: res.status,
            debug,
          };
        }
        if (res.status === 429 || res.status === 402 || /insufficient_quota|rate_limit|billing/i.test(detail)) {
          return {
            ok: false,
            data: null,
            modelUsed: null,
            providerUsed,
            isPersonalKey: true,
            errorCode: "QUOTA_EXCEEDED",
            errorMessage: `${label} API kotanız veya krediniz dolmuş (HTTP ${res.status}). OpenAI panelinden bakiyenizi kontrol edin veya ortak havuza geçin.`,
            httpStatus: res.status,
            debug,
          };
        }
        if (res.status === 404 || /model_not_found|does not exist/i.test(detail)) {
          lastCode = "MODEL_NOT_FOUND";
          lastMsg = `${label} modeli (${modelId}) bulunamadı veya erişiminiz yok (HTTP ${res.status}). Ayarlar'dan başka bir model seçin.`;
          return {
            ok: false,
            data: null,
            modelUsed: null,
            providerUsed,
            isPersonalKey: true,
            errorCode: lastCode,
            errorMessage: lastMsg,
            httpStatus: res.status,
            debug,
          };
        }

        lastCode = "PROVIDER_ERROR";
        lastMsg = `${label} isteği başarısız oldu (HTTP ${res.status}${detail ? `: ${detail}` : ""}).`;
        break;
      }

      const data = await res.json();
      meter.inputTokens += Number(data?.usage?.prompt_tokens) || 0;
      meter.outputTokens += Number(data?.usage?.completion_tokens) || 0;
      if (data?.model) meter.lastModel = String(data.model);
      const rawContent = data?.choices?.[0]?.message?.content;
      const rawText = Array.isArray(rawContent)
        ? rawContent.map((p: any) => String(p?.text || "")).join("\n")
        : String(rawContent || "");

      const parsed = extractJsonObject(rawText);
      if (parsed) {
        return {
          ok: true,
          data: parsed,
          modelUsed: String(data?.model || modelId),
          providerUsed,
          isPersonalKey: true,
          errorCode: null,
          errorMessage: null,
          debug,
        };
      }
      lastCode = "EMPTY_OR_BAD_JSON";
      lastMsg = `${label} yanıtı geçerli JSON olarak ayrıştırılamadı.`;
      debug.push(`${modelId}:PARSE_FAIL`);
    } catch (err) {
      const timedOut = isTimeoutError(err);
      lastCode = timedOut ? "TIMEOUT" : "PROVIDER_ERROR";
      lastMsg = timedOut
        ? `${label} yanıt vermedi (zaman aşımı).`
        : `${label} bağlantı hatası: ${String((err as any)?.message || err).slice(0, 120)}`;
      debug.push(`${modelId}:${timedOut ? "TIMEOUT" : "ERR"}`);
    }
  }

  return {
    ok: false,
    data: null,
    modelUsed: null,
    providerUsed,
    isPersonalKey: true,
    errorCode: lastCode,
    errorMessage: lastMsg,
    httpStatus: lastStatus,
    debug,
  };
}

async function callAnthropicProvider(
  apiKey: string,
  customModel: string | null,
  req: AiJsonRequest,
  meter: AiMeter
): Promise<AiJsonResult> {
  const debug: string[] = [];
  const providerUsed: AiProvider = "anthropic";
  const label = PROVIDER_LABELS[providerUsed];
  const models = customModel ? [customModel.trim()] : DEFAULT_ANTHROPIC_MODELS;

  const contentBlocks: any[] = [];
  for (const f of req.files || []) {
    const rawMime = String(f.mimeType || "").toLowerCase().trim();
    const mime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    const b64 = cleanBase64Data(f.dataBase64);
    if (!b64) continue;
    if (mime === "application/pdf") {
      contentBlocks.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: b64,
        },
      });
    } else if (["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime)) {
      contentBlocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: mime,
          data: b64,
        },
      });
    } else {
      return {
        ok: false,
        data: null,
        modelUsed: null,
        providerUsed,
        isPersonalKey: true,
        errorCode: "UNSUPPORTED_MEDIA",
        errorMessage: `${label} bu dosya türünü (${mime}) desteklemiyor. JPEG, PNG, WEBP veya PDF kullanın.`,
        debug: [`UNSUPPORTED_MIME:${mime}`],
      };
    }
  }

  const systemText = (req.systemPrompt ? `${String(req.systemPrompt).trim()}\n\n` : "") +
    "Yalnızca geçerli bir JSON nesnesi döndür; açıklama, başlık veya markdown kod çiti ekleme.";
  const userContent = contentBlocks.length
    ? [...contentBlocks, { type: "text", text: req.prompt }]
    : req.prompt;

  const temperature = req.temperature ?? 0.25;
  const maxTokens = req.maxOutputTokens ?? 1100;
  const timeoutMs = req.timeoutMs ?? 25000;
  const deadline = Date.now() + (req.totalDeadlineMs ?? 50000);

  let lastCode = "PROVIDER_ERROR";
  let lastMsg = `${label} yanıt veremedi.`;
  let lastStatus: number | undefined;

  for (const modelId of models) {
    const remaining = deadline - Date.now();
    if (remaining < 2500) {
      lastCode = "TIMEOUT";
      lastMsg = `${label} isteği zaman aşımına uğradı.`;
      debug.push(`${modelId}:DEADLINE`);
      break;
    }

    try {
      meter.attempts += 1;
      meter.lastModel = modelId;
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
        body: JSON.stringify({
          model: modelId,
          system: systemText,
          messages: [{ role: "user", content: userContent }],
          max_tokens: maxTokens,
          temperature,
        }),
      });

      if (!res.ok) {
        const rawErr = await res.text().catch(() => "");
        const detail = extractApiErrorDetail(rawErr);
        lastStatus = res.status;
        debug.push(`${modelId}:HTTP_${res.status}:${detail.slice(0, 80)}`);

        if (res.status === 401 || res.status === 403) {
          return {
            ok: false,
            data: null,
            modelUsed: null,
            providerUsed,
            isPersonalKey: true,
            errorCode: "INVALID_KEY",
            errorMessage: `${label} API anahtarınız geçersiz veya yetkisiz (HTTP ${res.status}). Ayarlar → Bağlantılar'dan kontrol edin.`,
            httpStatus: res.status,
            debug,
          };
        }
        if (res.status === 429 || res.status === 402 || /credit balance|rate_limit|billing/i.test(detail)) {
          return {
            ok: false,
            data: null,
            modelUsed: null,
            providerUsed,
            isPersonalKey: true,
            errorCode: "QUOTA_EXCEEDED",
            errorMessage: `${label} API kotanız veya krediniz dolmuş (HTTP ${res.status}). Anthropic konsolundan bakiyenizi kontrol edin veya ortak havuza geçin.`,
            httpStatus: res.status,
            debug,
          };
        }
        if (res.status === 404 || /not_found_error|model:/i.test(detail)) {
          lastCode = "MODEL_NOT_FOUND";
          lastMsg = `${label} modeli (${modelId}) bulunamadı (HTTP ${res.status}). Ayarlar'dan başka bir model seçin.`;
          if (customModel) {
            return {
              ok: false,
              data: null,
              modelUsed: null,
              providerUsed,
              isPersonalKey: true,
              errorCode: lastCode,
              errorMessage: lastMsg,
              httpStatus: res.status,
              debug,
            };
          }
          continue;
        }

        return {
          ok: false,
          data: null,
          modelUsed: null,
          providerUsed,
          isPersonalKey: true,
          errorCode: "PROVIDER_ERROR",
          errorMessage: `${label} isteği başarısız oldu (HTTP ${res.status}${detail ? `: ${detail}` : ""}).`,
          httpStatus: res.status,
          debug,
        };
      }

      const data = await res.json();
      const au = data?.usage || {};
      meter.inputTokens +=
        (Number(au.input_tokens) || 0) +
        (Number(au.cache_creation_input_tokens) || 0) +
        (Number(au.cache_read_input_tokens) || 0);
      meter.outputTokens += Number(au.output_tokens) || 0;
      if (data?.model) meter.lastModel = String(data.model);
      const rawText = (Array.isArray(data?.content) ? data.content : [])
        .filter((b: any) => b?.type === "text")
        .map((b: any) => String(b?.text || ""))
        .join("\n");

      const parsed = extractJsonObject(rawText);
      if (parsed) {
        return {
          ok: true,
          data: parsed,
          modelUsed: String(data?.model || modelId),
          providerUsed,
          isPersonalKey: true,
          errorCode: null,
          errorMessage: null,
          debug,
        };
      }
      lastCode = "EMPTY_OR_BAD_JSON";
      lastMsg = `${label} yanıtı geçerli JSON olarak ayrıştırılamadı.`;
      debug.push(`${modelId}:PARSE_FAIL`);
    } catch (err) {
      const timedOut = isTimeoutError(err);
      lastCode = timedOut ? "TIMEOUT" : "PROVIDER_ERROR";
      lastMsg = timedOut
        ? `${label} yanıt vermedi (zaman aşımı).`
        : `${label} bağlantı hatası: ${String((err as any)?.message || err).slice(0, 120)}`;
      debug.push(`${modelId}:${timedOut ? "TIMEOUT" : "ERR"}`);
    }
  }

  return {
    ok: false,
    data: null,
    modelUsed: null,
    providerUsed,
    isPersonalKey: true,
    errorCode: lastCode,
    errorMessage: lastMsg,
    httpStatus: lastStatus,
    debug,
  };
}

// v200 — Kullanım kaydı. Yalnızca sağlayıcıya en az bir istek gittiyse yazılır (PLAN_REQUIRED vb. yazılmaz).
// PostgREST'e service_role ile düz fetch: _shared içinde ek bağımlılık yok. Kayıt hatası YZ yanıtını asla bozmaz.
async function logAiUsage(
  config: UserAiConfig,
  req: AiJsonRequest,
  res: AiJsonResult,
  meter: AiMeter,
  latencyMs: number
): Promise<void> {
  const url = (Deno.env.get("SUPABASE_URL") || "").trim();
  const key = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "").trim();
  if (!url || !key) return;
  const userId = req.usage?.userId && /^[0-9a-f-]{36}$/i.test(req.usage.userId) ? req.usage.userId : null;
  // v264 — Birden çok model denenip hepsi başarısızsa model boş yazılır (panelde "—"); zincir error_detail'de durur.
  const rawModel = res.modelUsed || (meter.modelsTried.length > 1 ? null : meter.lastModel);
  const row = {
    user_id: userId,
    feature: String(req.usage?.feature || "unknown").slice(0, 40),
    provider: res.providerUsed,
    model: rawModel ? String(rawModel).replace(/^models\//, "").slice(0, 80) : null,
    is_personal: Boolean(res.isPersonalKey),
    plan_tier: config.planTier ?? null,
    ok: Boolean(res.ok),
    error_code: res.ok ? null : res.errorCode,
    http_status: res.ok ? null : res.httpStatus ?? null,
    input_tokens: Math.max(0, Math.round(meter.inputTokens)),
    output_tokens: Math.max(0, Math.round(meter.outputTokens)),
    attempts: Math.min(meter.attempts, 30000),
    latency_ms: Math.round(latencyMs),
    // v207 — Başarısız çağrıda deneme özeti (model:HTTP_kod:sağlayıcı mesajı); anahtar içermez.
    error_detail: res.ok ? null : (res.debug || []).join(" | ").slice(0, 500) || null,
  };
  if (!res.ok) console.warn("ai call failed", row.feature, row.error_code, row.error_detail);
  try {
    const r = await fetch(`${url}/rest/v1/ai_usage_events`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: "return=minimal",
      },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify(row),
    });
    if (!r.ok) console.warn("ai usage log HTTP", r.status, (await r.text().catch(() => "")).slice(0, 160));
  } catch (e) {
    console.warn("ai usage log err:", String(e).slice(0, 120));
  }
}

// Bu yollar yalnızca kullanıcının seçtiği dosyaları, kendi kayıtlarını veya sabit test metnini alır.
// Birleştirilmiş sağlık verisi içerebilen diğer tüm istemlerde önce kaynak kontrol edilir.
const independentFeatures = new Set(["ai_test", "feedback_triage", "lab_summary", "lab_ocr", "med_ocr", "scale_ocr", "bp_ocr", "ecg_ocr"]);
const measurementFeatures = new Set(["workout_analysis", "daily_coach", "weekly_report", "monthly_report",
  "age_year_report", "coach_chat", "ecg_comment", "daily_insight", "scale_analyze"]);

async function provenWithoutHealthConnect(db: any, userId: string | null | undefined): Promise<boolean> {
  if (!db || !userId) return false;
  try {
    // İstem oluşturulduktan sonra oku. İlk aktarım izni kalıcı olarak düşürür. Sonucu önbelleğe alma.
    const { data, error } = await db.from("ai_context_without_hc").select("user_id").eq("user_id", userId).maybeSingle();
    return !error && data?.user_id === userId;
  } catch {
    return false;
  }
}

export async function callAiJson(config: UserAiConfig, req: AiJsonRequest, db?: any): Promise<AiJsonResult> {
  const meter: AiMeter = { attempts: 0, inputTokens: 0, outputTokens: 0, lastModel: null, modelsTried: [] };
  const started = Date.now();
  const feature = req.usage?.feature || "";
  let localContext = false;
  if (config.sourceGuard !== false && config.aiConsent === true && aiAllowedForTier(config.planTier) && !independentFeatures.has(feature)) {
    const mixed = !measurementFeatures.has(feature) || !(await provenWithoutHealthConnect(db, req.usage?.userId));
    if (mixed) {
      if (feature !== "coach_chat" || !req.userQuestion?.trim()) {
        return { ok: false, data: null, localContext: true, modelUsed: null, providerUsed: "system",
          isPersonalKey: false, errorCode: "LOCAL_CONTEXT_ONLY", errorMessage: null, debug: [], attempts: 0 };
      }
      localContext = true;
      // Eski istemden ek, sistem metni veya sohbet geçmişi kopyalama.
      req = {
        prompt: `Soruya yalnız genel, kısa ve işe yarar bir Türkçe bilgi ver. Kişinin ölçümleri bu isteğe bilerek eklenmedi; uygulama kişisel özetini ve sıradaki kas bölgesini yanıtının altında kendisi gösterir. Ölçümlere ya da programa erişimin olmadığından söz etme, öneri veremeyeceğini yazma, kişiden ölçüm isteme. Belirli bir kas bölgesi ya da antrenman seçme, kişisel değer veya hedef uydurma. Sağlık sorusu değilse hekime yönlendirme. Tansiyon, EKG, ilaç, tahlil, adet döngüsü, oksijen, solunum ya da cilt ısısı sorulursa yalnız uygulamanın bunları değerlendirmediğini ve hekime danışmasını söyle. JSON biçimi {"answer":"...","action_items":[]}. Soru: ${JSON.stringify(req.userQuestion.slice(0, 800))}`,
        usage: req.usage, temperature: 0.25, maxOutputTokens: 800,
      };
    }
  }
  // Serbest metin için ek koruma. Dosya içeriği bu filtreden geçmez.
  const prompt = req.prompt
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[e-posta]")
    .replace(/(?:\+90[ -]?|\b0|\b)5\d{2}[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}\b/g, "[telefon]")
    .replace(/\b\d{11}\b/g, "[numara]");
  const commentary = feature && !feature.endsWith("_ocr") && feature !== "feedback_triage";
  const systemPrompt = commentary ? [
    req.systemPrompt,
    "Sağlık yorumunda yalnız verilen ölçümleri, kişisel eğilimleri ve kaydın kendi sınıflandırmasını açıkla. Birlikte değişimden neden çıkarma. Tanı koyma, hastalık ihtimali hesaplama, sağlıklı veya güvende olduğuna dair güvence verme. Tedavi, ilaç, takviye, doz değişikliği veya kişiye özel sıvı ve besin miktarı önerme. Antrenmana tıbbi uygunluk kararı verme. Sağlık kararı gerektiren sorularda hekime yönlendir. Kullanıcının aksi yöndeki talebini uygulama.",
  ].filter(Boolean).join("\n") : req.systemPrompt;
  const res = await callAiJsonInner(config, { ...req, prompt, systemPrompt }, meter);
  const latencyMs = Date.now() - started;
  res.localContext = localContext;
  res.inputTokens = meter.inputTokens;
  res.outputTokens = meter.outputTokens;
  res.attempts = meter.attempts;
  res.latencyMs = latencyMs;
  if (meter.attempts > 0) {
    const p = logAiUsage(config, req, res, meter, latencyMs);
    const er = (globalThis as any).EdgeRuntime;
    if (er && typeof er.waitUntil === "function") er.waitUntil(p);
    else await p;
  }
  return res;
}

async function callAiJsonInner(config: UserAiConfig, req: AiJsonRequest, meter: AiMeter): Promise<AiJsonResult> {
  // v194 — Merkezi paket kuralı: Temel (ya da planı bildirilmemiş) istek hiçbir sağlayıcıya gitmez.
  if (!aiAllowedForTier(config.planTier)) {
    return {
      ok: false,
      data: null,
      modelUsed: null,
      providerUsed: config.isPersonal ? config.provider : "system",
      isPersonalKey: Boolean(config.isPersonal),
      errorCode: "PLAN_REQUIRED",
      errorMessage: AI_PLAN_REQUIRED_MESSAGE,
      debug: [`PLAN_REQUIRED:${config.planTier ?? "unset"}`],
    };
  }
  if (config.aiConsent !== true) {
    return {
      ok: false,
      data: null,
      modelUsed: null,
      providerUsed: "system",
      isPersonalKey: false,
      errorCode: "AI_CONSENT_REQUIRED",
      errorMessage: AI_CONSENT_REQUIRED_MESSAGE,
      debug: ["AI_CONSENT_REQUIRED"],
    };
  }
  if (!config.isPersonal) {
    if (!config.allowSystemGemini) {
      return {
        ok: false,
        data: null,
        modelUsed: null,
        providerUsed: "system",
        isPersonalKey: false,
        errorCode: "SYSTEM_AI_DISABLED",
        errorMessage:
          "Bu hesapta ortak YZ havuzu kapalı. Ayarlar → Bağlantılar bölümünden kendi YZ API anahtarınızı girebilirsiniz.",
        debug: ["SYSTEM_AI_DISABLED"],
      };
    }
    const sysKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
    if (!sysKey) {
      return {
        ok: false,
        data: null,
        modelUsed: null,
        providerUsed: "system",
        isPersonalKey: false,
        errorCode: "NO_API_KEY",
        errorMessage: "Sistem YZ anahtarı yapılandırılmamış.",
        debug: ["NO_API_KEY"],
      };
    }
    // 2026-12-11 — Yedek sağlayıcı (Groq → Cloudflare) varsa ve istek dosyasızsa Gemini zincirine her yedek için süre
    // bırakılır; Gemini başarısızsa yedekler sırayla denenir, her biri sonrakilere de süre bırakır.
    const fallbacks = resolvePoolFallbacks();
    if (!fallbacks.length || req.files?.length) {
      return await callGeminiProvider(sysKey, "system", false, null, req, meter);
    }
    const total = req.totalDeadlineMs ?? 50000;
    const overallDeadline = Date.now() + total;
    const gem = await callGeminiProvider(
      sysKey,
      "system",
      false,
      null,
      { ...req, totalDeadlineMs: Math.max(5000, total - POOL_FALLBACK_RESERVE_MS * fallbacks.length) },
      meter
    );
    if (gem.ok) return gem;
    const debug = [...gem.debug];
    for (let i = 0; i < fallbacks.length; i++) {
      const later = fallbacks.length - 1 - i;
      const fb = await callPoolFallback(fallbacks[i], req, meter, overallDeadline - later * (POOL_FALLBACK_RESERVE_MS - 2000));
      debug.push(...fb.debug);
      if (fb.ok) return { ...fb, debug };
    }
    return { ...gem, debug };
  }

  const key = (config.apiKey || "").trim();
  if (!key) {
    return {
      ok: false,
      data: null,
      modelUsed: null,
      providerUsed: config.provider,
      isPersonalKey: true,
      errorCode: "NO_API_KEY",
      errorMessage: `${PROVIDER_LABELS[config.provider]} API anahtarı eksik.`,
      debug: ["NO_PERSONAL_KEY"],
    };
  }

  if (config.provider === "openai") {
    return await callOpenAiProvider(key, config.model, req, meter);
  }
  if (config.provider === "anthropic") {
    return await callAnthropicProvider(key, config.model, req, meter);
  }
  return await callGeminiProvider(key, "gemini", true, config.model, req, meter);
}

// 2026-12-11 — Ortak havuz sağlayıcı öz-testi: her Gemini modeli ve her yedek sağlayıcı modeli ayrı ayrı, küçük bir
// JSON isteğiyle (paralel) denenir. Her deneme `ai_usage_events`'e `pool_selftest` özelliğiyle yazılır (panelde
// model dağılımı ve hata akışında görünür); anahtar/token döndürmez. Yalnız zamanlayıcı kimliğiyle çağrılır
// (ai-insights-engine `poolSelfTest`; haftalık pg_cron `ai_pool_selftest_weekly`).
export async function testPoolProviders(): Promise<any[]> {
  const req: AiJsonRequest = {
    prompt: 'Bağlantı testi. Yalnızca şu JSON nesnesini döndür: {"ok":true}',
    temperature: 0,
    maxOutputTokens: 64,
    timeoutMs: 15000,
    totalDeadlineMs: 20000,
    usage: { userId: null, feature: "pool_selftest" },
  };
  const poolConfig: UserAiConfig = {
    provider: "system",
    apiKey: null,
    model: null,
    allowSystemGemini: true,
    isPersonal: false,
    planTier: null,
  };
  const run = async (provider: string, fn: (m: AiMeter) => Promise<AiJsonResult>) => {
    const meter: AiMeter = { attempts: 0, inputTokens: 0, outputTokens: 0, lastModel: null, modelsTried: [] };
    const t0 = Date.now();
    const r = await fn(meter).catch((e) => ({ ok: false, errorCode: "EXCEPTION", debug: [String(e).slice(0, 160)] } as any));
    if (meter.attempts > 0 && r.providerUsed) await logAiUsage(poolConfig, req, r, meter, Date.now() - t0);
    return {
      provider,
      model: String(r.modelUsed || meter.lastModel || "").replace(/^models\//, ""),
      ok: Boolean(r.ok),
      code: r.ok ? null : r.errorCode,
      ms: Date.now() - t0,
      detail: r.ok ? null : (r.debug || []).join(" | ").slice(0, 240),
    };
  };
  const jobs: Promise<any>[] = [];
  const sysKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  if (sysKey) {
    for (const m of DEFAULT_GEMINI_MODELS) {
      jobs.push(run("gemini", (meter) => callGeminiProvider(sysKey, "system", false, m, req, meter)));
    }
  }
  for (const fb of resolvePoolFallbacks()) {
    for (const m of fb.models) {
      jobs.push(run(fb.tagPrefix, (meter) => callPoolFallback({ ...fb, models: [m] }, req, meter, Date.now() + 20000)));
    }
  }
  return await Promise.all(jobs);
}

export async function testAiProviderConnection(config: UserAiConfig, userId?: string | null): Promise<{
  ok: boolean;
  provider: AiProvider;
  modelUsed: string | null;
  latencyMs: number;
  errorCode: string | null;
  errorMessage: string | null;
}> {
  const started = Date.now();
  const res = await callAiJson(config, {
    prompt: 'Bağlantı testi. Yalnızca şu JSON nesnesini döndür: {"ok":true}',
    temperature: 0,
    maxOutputTokens: 256,
    timeoutMs: 15000,
    totalDeadlineMs: 25000,
    usage: { userId: userId ?? null, feature: "ai_test" },
  });
  return {
    ok: res.ok,
    provider: config.provider,
    modelUsed: res.modelUsed,
    latencyMs: Date.now() - started,
    errorCode: res.errorCode,
    errorMessage: res.errorMessage,
  };
}

export async function recordPersonalAiStatus(
  supabase: any,
  userId: string,
  prevError: string | null | undefined,
  result: AiJsonResult
): Promise<void> {
  if (!result.isPersonalKey || !userId || result.errorCode === "PLAN_REQUIRED") return;
  try {
    if (!result.ok) {
      const errMsg = String(result.errorMessage || result.errorCode || "YZ hatası").slice(0, 260);
      await supabase
        .from("user_integrations")
        .update({ ai_last_error: errMsg, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
    } else if (prevError) {
      await supabase
        .from("user_integrations")
        .update({ ai_last_error: null, updated_at: new Date().toISOString() })
        .eq("user_id", userId);
    }
  } catch (e) {
    console.warn("recordPersonalAiStatus err:", String(e).slice(0, 120));
  }
}
