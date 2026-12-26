// Kişiselleştirme Faz 3 — Hedefe özel YZ öneri şablonları.
// Kayıt anketindeki hedefler (athlete_settings.onboarding_survey.goals) her YZ özelliğinde ayrı bir talimata dönüşür:
// hangi verilere öncelik verilecek, o özellikte ne önerilecek, nelerden kaçınılacak. İlk seçilen hedef "ana hedef"
// sayılır ve tam şablonu alır; ikinci hedef yalnız odak satırıyla eklenir (istem kısa kalsın — token kuralı).
// garmin-coach-engine ve ai-insights-engine bu modülü ortak kullanır.

export type GoalFeature = "daily" | "workout" | "weekly" | "chat";

export type GoalKey = "fitness" | "running" | "weight" | "sleep" | "stress" | "health";

interface GoalTemplate {
  label: string;
  focus: string;
  daily: string;
  workout: string;
  weekly: string;
  chat: string;
  avoid: string;
}

export const GOAL_TEMPLATES: Record<GoalKey, GoalTemplate> = {
  fitness: {
    label: "genel kondisyon",
    focus: "dinlenik nabız eğilimi, VO₂ Max, haftalık aktif dakika (DSÖ: 150 dk orta ya da 75 dk yüksek yoğunluk), antrenman yükü dengesi",
    daily: "bugünkü hazırlığa göre yoğunluk öner (düşükse hafif hareket, yüksekse kaliteli bir seans) ve haftalık aktif dakika hedefine ne kadar kaldığını söyle",
    workout: "seansın kondisyona katkısını aerobik etki ve nabız bölgeleriyle anlat; sonraki seans için yoğunluk ya da dinlenme öner",
    weekly: "haftalık aktif dakika hedefi, kolay/zor gün dengesi, dinlenik nabız ve VO₂ Max eğilimi; gelecek hafta için tek ölçülebilir hedef koy",
    chat: "cevabı kondisyon gelişimine bağla; sorulmadıkça yarış planı yapma",
    avoid: "yarış ve tempo jargonuna boğma",
  },
  running: {
    label: "koşu / yarış",
    focus: "haftalık km ve uzun koşu, akut:kronik yük oranı (güvenli aralık 0,8–1,3), kolay/zor dağılımı (~%80 kolay), tempo–nabız verimi, HRV ve dinlenik nabızla toparlanma",
    daily: "bugün için tek koşu türü öner (dinlenme / kolay / tempo / aralık / uzun) ve hazırlık + yük ile gerekçelendir",
    workout: "tempo–nabız verimini, bölge dağılımını ve km bölümlerinin tutarlılığını yorumla; aynı türdeki önceki koşuyla kıyasla",
    weekly: "hacim değişimini (%10 kuralı), uzun koşuyu ve kolay koşu oranını değerlendir; gelecek haftanın koşu planını gün gün kısaca öner",
    chat: "cevabı koşu performansına ve sakatlıksız ilerlemeye bağla",
    avoid: "haftalık hacmi %10'dan fazla artırmayı ya da düşük hazırlıkta yüksek yoğunluğu önerme",
  },
  weight: {
    label: "kilo & vücut yapısı",
    focus: "tartının haftalık ortalaması (tek tartım değil), yağ ve kas yönü, aktif enerji harcaması, adım, kuvvet antrenmanı sıklığı, uyku süresi (kısa uyku iştahı artırır)",
    daily: "günlük hareket ve uyku üzerinden tek somut eylem öner (adım hedefi, akşam yürüyüşü, kuvvet seansı, su ya da protein) — kalori sayısı verme",
    workout: "seansın enerji harcamasına ve kas korumaya katkısını anlat; kuvvet seansını özellikle takdir et",
    weekly: "tartı haftalık ortalamasının değişimini (sağlıklı hız ≈ vücut ağırlığının %0,5–1'i / hafta), yağ–kas yönünü ve hareket istikrarını değerlendir",
    chat: "cevabı sürdürülebilir alışkanlığa bağla",
    avoid: "diyet reçetesi, kalori kısıtlama sayısı, beden yargısı; tek günlük kilo dalgalanmasını yorumlama",
  },
  sleep: {
    label: "uyku & enerji",
    focus: "uyku süresi ve düzenliliği (yatış/kalkış saati sapması), derin ve REM oranı, uyku skoru, gece nabzı ve HRV, akşam antrenmanı–uyku ilişkisi",
    daily: "dün geceyi tek cümlede yorumla ve bu akşam için tek uyku alışkanlığı öner (yatış saati, ekran, kafein, geç ve yoğun antrenman)",
    workout: "seansın saatinin ve yoğunluğunun bu geceki uykuya olası etkisini söyle",
    weekly: "ortalama uyku süresini, yatış saati tutarlılığını ve uyku borcunu değerlendir; en iyi ve en kötü geceyi neyin ayırdığını bul",
    chat: "cevabı uyku kalitesine ve gün içi enerjiye bağla",
    avoid: "uyku ilacı ya da takviye önerme",
  },
  stress: {
    label: "stres & toparlanma",
    focus: "kişisel bazala göre HRV eğilimi, dinlenik nabız sapması, stres skoru ve Body Battery (varsa), uyku, yük–toparlanma dengesi",
    daily: "toparlanma durumunu sakin bir dille yorumla ve bugün için kısa bir toparlanma eylemi öner (nefes egzersizi, hafif yürüyüş, erken yatma, yoğunluğu düşürme)",
    workout: "seansın toparlanmaya etkisini yorumla; HRV düşükken yüksek yoğunluk yapıldıysa nazikçe uyar",
    weekly: "HRV ve dinlenik nabız eğilimini, yüklü ve hafif günlerin dengesini değerlendir; gelecek hafta için bir toparlanma alışkanlığı öner",
    chat: "cevabı toparlanmaya ve stres yönetimine bağla",
    avoid: "alarm verici dil ve tanı",
  },
  health: {
    label: "sağlık takibi",
    focus: "ev tansiyonu ortalaması (sabah/akşam), dinlenik nabız, SpO₂, EKG, ilaç uyumu, laboratuvar değerleri, uyku; eşiği aşan ya da değişen değerler",
    daily: "eşik dışı ya da değişen bir değer varsa sakin biçimde öne çıkar, yoksa koruyucu bir alışkanlık öner; hekim gerektiren durumda hekime yönlendir",
    workout: "seansın kalp-damar sağlığına katkısını ve nabzın güvenli aralıkta kalıp kalmadığını söyle",
    weekly: "tansiyon, nabız ve uyku eğilimini, ölçüm düzenliliğini ve ilaç uyumunu değerlendir",
    chat: "cevabı ölçümlerin anlamına bağla; gerekirse hekime danışmayı öner",
    avoid: "tanı koyma, ilaç başlatma/bırakma ya da doz değiştirme önerisi",
  },
};

// Pulvenia spor, uyku ve kilo uygulamasıdır; VitalArc ile aynı hesapları kullanır. Uygulama açılışta kendini `client_info` içinde
// bildirir. O hesabın yapay zekâ metinlerine ve toparlanma uyarılarına tansiyon, EKG, döngü, oksijen, solunum ve cilt ısısı girmez.
// Metinler iki uygulamada ortak kaydedildiği için, VitalArc'ı da açan hesapta son Pulvenia kullanımından sonra 30 gün sürer.
const PULVENIA_MS = 30 * 86400000;
const PULVENIA_HEALTH: GoalTemplate = {
  label: "günlük form",
  focus: "dinlenik nabız, HRV, uyku süresi ve düzeni, adım; kişinin kendi normalinden sapan değerler",
  daily: "kişinin normalinden sapan bir değer varsa sakin biçimde öne çıkar, yoksa sürdürülebilir bir alışkanlık öner",
  workout: "seansın kondisyona katkısını ve yoğunluğunu anlat",
  weekly: "dinlenik nabız, uyku ve hareket eğilimini ve düzenliliğini değerlendir",
  chat: "cevabı uyku, hareket ve toparlanmaya bağla",
  avoid: "tanı koyma, hastalık ya da tedavi yorumu",
};
const PULVENIA_RULE = "Bu uygulama spor, uyku ve kilo içindir. Tansiyon, EKG, ilaç, tahlil, adet döngüsü, oksijen, solunum ve cilt ısısı hakkında değerlendirme yapma; kullanıcı sorarsa uygulamanın bunları değerlendirmediğini ve hekime danışmasını tek cümleyle söyle";
const MEDICAL_WORDS = /tansiyon|\bekg\b|afib|ilaç|tahlil|\bregl\b|adet|döngü|luteal|foliküler|oksijen|spo[2₂]|solunum|cilt ısı|deri sıcak/i;

export function isPulvenia(settings: any): boolean {
  const ci = settings?.client_info;
  return ci?.app === "pulvenia" || Date.now() - Date.parse(ci?.pulvenia_at || "") < PULVENIA_MS;
}
/** Pulvenia'da yalnız toparlanma uyarıları kalır (uygulamadaki `sportRows` ile aynı). */
export function shownFlags(flags: any[], settings: any): any[] {
  return isPulvenia(settings) ? flags.filter((f: any) => ["RHR", "HRV", "SLEEP_STRESS"].includes(f?.metric)) : flags;
}
export function pulveniaRule(settings: any): string {
  return isPulvenia(settings) ? PULVENIA_RULE : "";
}
/** Pulvenia'da açıkça tıbbi soru yapay zekâya gitmez, sabit yanıt alır. Büyük harf ve Türkçe harfsiz yazım da tanınır. */
export function pulveniaMedicalAnswer(question: string, settings: any): string | null {
  const q = question.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/\p{M}/gu, "");
  return isPulvenia(settings) && /tansiyon|kan basinc|\bekg|\bafib|\bilac|tahlil|\bregl|\badet (?:dongu|gor|gun|kanama)|\bspo[2₂]/.test(q)
    ? "Pulvenia spor, uyku ve kilo içindir. Tansiyon, EKG, ilaç, tahlil ve adet döngüsünü değerlendirmez. Bu konuda hekimine danış."
    : null;
}

const FREQ_MAP: Record<string, string> = {
  "0-1": "haftada 0-1 gün", "2-3": "haftada 2-3 gün", "4-5": "haftada 4-5 gün", "6+": "haftada 6+ gün",
};
const ACT_MAP: Record<string, string> = {
  walk: "yürüyüş", run: "koşu", bike: "bisiklet", swim: "yüzme", strength: "ağırlık",
  yoga: "yoga/pilates", row: "kürek", other: "diğer",
};
const TONE_MAP: Record<string, string> = {
  brief: "kısa ve net yaz, en fazla 2-3 cümle, jargon yok",
  detailed: "detaylı ve bilimsel yaz, metriklerin nedenini açıkla",
  motivating: "sıcak ve motive edici yaz, küçük başarıları vurgula",
};

// Koç sohbeti: yanıtın dili ve uzunluğu seçilen üsluba bağlı; seçim yoksa eski varsayılan.
const CHAT_STYLE: Record<string, { voice: string; length: string }> = {
  brief: { voice: "Sade, teknik terimsiz, doğrudan", length: "en fazla 2-3 kısa cümle (toplam 40 kelimeyi geçme); selam ve övgü yok, doğrudan cevap" },
  detailed: { voice: "Açıklayıcı, bilimsel ama anlaşılır (terimi ilk geçtiğinde kısaca açıkla)", length: "5-7 cümle; önce cevap, sonra hangi ölçümün neden bu sonuca götürdüğü" },
  motivating: { voice: "Sade, teknik terimsiz, sıcak ve cesaretlendirici", length: "3-4 cümle; verideki gerçek bir ilerlemeyi takdir et" },
};
export function coachChatStyle(settings: any): { voice: string; length: string } {
  return CHAT_STYLE[String(settings?.onboarding_survey?.tone)] || { voice: "Sade, teknik terimsiz, samimi", length: "2-4 cümle" };
}

/** `today` verilmezse (haftalık rapor) yalnız ortalama yazılır. Koça HRV'yi kendi adı, birimi ve kişisel aralığıyla verir ("puan" denince 100 üzerinden sanıp düşük buluyordu). */
export function coachHrvLine(today: unknown, avg7: number | null, settings: any): string {
  const v = Number(today) > 0 ? Number(today) : null;
  if (v == null && avg7 == null) return "HRV: kayıt yok (tahmin etme)";
  const min = Number(settings?.base_hrv_min ?? 59), max = Number(settings?.base_hrv_max ?? 74);
  const place = (n: number) => (n < min ? "aralığın altında" : n > max ? "aralığın üstünde" : "normal aralıkta");
  return `HRV (gece kalp atım değişkenliği, ms; 100 üzerinden puan değildir, yalnız kişinin aralığıyla yorumla): ${
    today === undefined ? "" : v == null ? "bugün kayıt yok; " : `bugün ${v} ms, ${place(v)}; `}${
    avg7 == null ? "7 günlük ortalama yok" : `7 günlük ortalama ${avg7} ms, ${place(avg7)}`}; kişinin normal aralığı ${min}–${max} ms`;
}

/** Son 3 sohbet; aynı soru yeniden sorulursa eski yanıtı çıkarılır ki model onu kopyalamasın. */
export function coachChatMemory(history: unknown, question: string, settings?: any): any[] {
  const key = (q: unknown) => String(q ?? "").trim().toLocaleLowerCase("tr");
  return (Array.isArray(history) ? history : []).slice(-3).filter((h: any) => key(h?.q) !== key(question))
    .filter((h: any) => !isPulvenia(settings) || !MEDICAL_WORDS.test(`${h?.q} ${h?.a}`))
    .map((h: any) => ({ q: String(h?.q || "").slice(0, 300), a: String(h?.a || "").slice(0, 500) }));
}

const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);

/** Ankette seçilen geçerli hedefler, seçim sırasıyla (ilk = ana hedef). */
export function surveyGoals(settings: any): GoalKey[] {
  const sv = settings?.onboarding_survey;
  if (!sv || typeof sv !== "object") return [];
  const out: GoalKey[] = [];
  for (const g of arr(sv.goals)) {
    if (g in GOAL_TEMPLATES && !out.includes(g as GoalKey)) out.push(g as GoalKey);
  }
  return out;
}

/**
 * Anket → YZ istem bağlamı. `feature` verilirse ana hedefin o özelliğe özel şablonu eklenir;
 * verilmezse (eski çağrılar) yalnız hedefler ve odak verileri yazılır.
 */
export function buildSurveyPromptNote(settings: any, feature?: GoalFeature): string {
  const sv = settings?.onboarding_survey;
  if (!sv || typeof sv !== "object") return "";
  const goals = surveyGoals(settings);
  const template = (g: GoalKey) => g === "health" && isPulvenia(settings) ? PULVENIA_HEALTH : GOAL_TEMPLATES[g];
  const acts = arr(sv.activities).map((a) => ACT_MAP[a]).filter(Boolean);
  const profile = [
    goals.length ? `Hedefleri: ${goals.map((g) => template(g).label).join(", ")}` : null,
    FREQ_MAP[String(sv.freq)] ? `Hareket sıklığı: ${FREQ_MAP[String(sv.freq)]}` : null,
    acts.length ? `Aktiviteleri: ${acts.join(", ")}` : null,
    TONE_MAP[String(sv.tone)] ? `Üslup: ${TONE_MAP[String(sv.tone)]}` : null,
  ].filter(Boolean);
  if (!profile.length) return "";

  const lines = [`Kullanıcı Anketi — ${profile.join(" · ")}.`];
  if (goals.length) {
    const main = template(goals[0]);
    lines.push(`Ana hedef (${main.label}) — öncelikli veriler: ${main.focus}.`);
    if (feature) lines.push(`Bu yanıtta: ${main[feature]}.`);
    if (goals[1]) {
      const second = template(goals[1]);
      lines.push(`İkinci hedef (${second.label}) — ilgili veri varsa kısaca değin: ${second.focus}.`);
    }
    const avoids = goals.slice(0, 2).map((g) => template(g).avoid);
    lines.push(`Kaçın: ${avoids.join("; ")}.`);
    lines.push("Öneriyi ana hedefe bağla; ilgili veri yoksa uydurma, genel bir öneriyle yetin.");
  } else {
    lines.push("Önerileri bu tercihlere göre önceliklendir.");
  }
  return lines.join(" ");
}
