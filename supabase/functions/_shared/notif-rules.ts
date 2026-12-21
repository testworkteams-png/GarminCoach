// v370 — Bildirim düzeni (A + B): telefonda kısa metin, sessiz saat, günlük push sınırı, kutu birleştirme ve saklama.
// İki motor (garmin-coach-engine, ai-insights-engine) aynı kuralları kullanır. Kutudaki kayıt (`body`) tam metni korur;
// telefona yalnız başlık + 1–2 kısa satır gider, ayrıntı uygulamada okunur.

export const PUSH_TITLE_MAX = 40;
export const PUSH_LINE_MAX = 70;
export const DAILY_PUSH_CAP = 5;
export const KEEP_READ_DAYS = 7;
export const KEEP_UNREAD_DAYS = 30;
export const KEEP_MAX_ROWS = 50;

// Sistemin kendiliğinden ürettiği türler günlük sınıra girer; uyarı, ölçüm, güncelleme, yönetim ve
// kullanıcının kendi başlattığı antrenmanın raporu (WORKOUT_REPORT) girmez.
export const CAPPED_TYPES = ["MORNING_REPORT", "WEEKLY_CEO", "MONTHLY_CEO", "AI_INSIGHT", "CHALLENGE"];
// Yeni kayıt gelince aynı türün eski okunmamış kaydı okundu sayılır (rapor bayatlar).
export const RETIRE_TYPES = ["MORNING_REPORT", "AI_INSIGHT", "WEEKLY_CEO", "MONTHLY_CEO"];

export function clipText(text: unknown, max: number): string {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:·.–-]+$/, "")}…`;
}

// İstanbul (UTC+3, yaz saati yok) günü ve dakikası.
export function istanbulNow(now = new Date()): { dateStr: string; minutes: number; dayStartIso: string } {
  const t = new Date(now.getTime() + 3 * 3600 * 1000);
  const dateStr = t.toISOString().slice(0, 10);
  return { dateStr, minutes: t.getUTCHours() * 60 + t.getUTCMinutes(), dayStartIso: `${dateStr}T00:00:00+03:00` };
}

// 23:00–08:30 arası sessiz saat: push gitmez, kayıt kutuda kalır.
export function inQuietHours(now = new Date()): boolean {
  const m = istanbulNow(now).minutes;
  return m >= 23 * 60 || m < 8 * 60 + 30;
}

// Sessiz saatte bile gidenler: yönetim, yönetici duyurusu, uygulama güncellemesi (tek seferlik duyuru),
// kullanıcının kendi seçtiği saatte gelen AI özeti ve çok yüksek tansiyon (112 uyarısı taşır).
export function quietExempt(type: string, payload: any): boolean {
  return type === "ADMIN_ALERT" || type === "APP_UPDATE" || type === "AI_INSIGHT" ||
    payload?.kind === "admin_notice" || payload?.bp_crisis === true;
}

// Saklama dışı: tartı yapay zekâ yorumu bildirim kaydında önbelleklenir (parse-scale-screenshot), silinirse yeniden üretilir.
const KEEP_KINDS_FILTER = "payload->>kind.is.null,payload->>kind.neq.body_ai_commentary";

function logErr(where: string, res: any) {
  if (res?.error) console.error(`notif-rules ${where}:`, res.error.message || res.error);
}

// Bugün gönderilmiş, sınıra giren push sayısı (birleştirilmiş kayıtta payload.push_count).
export async function cappedPushesToday(supabase: any, userId: string, now = new Date()): Promise<number> {
  const { data } = await supabase
    .from("notifications")
    .select("payload")
    .eq("user_id", userId)
    .in("type", CAPPED_TYPES)
    .eq("push_status", "SENT")
    .gte("push_sent_at", istanbulNow(now).dayStartIso)
    .limit(50);
  return (Array.isArray(data) ? data : []).reduce((n: number, r: any) => n + Math.max(1, Number(r?.payload?.push_count) || 1), 0);
}

// Eski okunmamış raporları okundu say (aynı tür; kind verilirse yalnız o kind).
export async function retireOlder(supabase: any, userId: string, type: string, keepId: string | null, kind?: string) {
  if (!keepId) return;
  let q = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("type", type)
    .is("read_at", null)
    .neq("id", keepId);
  if (kind) q = q.contains("payload", { kind });
  logErr("retire", await q);
}

// Saklama: okunmuş 7 gün, okunmamış 30 gün, kullanıcı başına en çok 50 kayıt.
export async function pruneNotifications(supabase: any, userId: string, now = new Date()) {
  const day = 86400 * 1000;
  logErr("prune read", await supabase
    .from("notifications")
    .delete()
    .eq("user_id", userId)
    .not("read_at", "is", null)
    .lt("created_at", new Date(now.getTime() - KEEP_READ_DAYS * day).toISOString())
    .or(KEEP_KINDS_FILTER));
  logErr("prune old", await supabase
    .from("notifications")
    .delete()
    .eq("user_id", userId)
    .lt("created_at", new Date(now.getTime() - KEEP_UNREAD_DAYS * day).toISOString())
    .or(KEEP_KINDS_FILTER));
  const extraRes = await supabase
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .or(KEEP_KINDS_FILTER)
    .order("created_at", { ascending: false })
    .range(KEEP_MAX_ROWS, KEEP_MAX_ROWS + 500);
  logErr("prune cap select", extraRes);
  const ids = (Array.isArray(extraRes?.data) ? extraRes.data : []).map((r: any) => r.id).filter(Boolean);
  if (ids.length) logErr("prune cap", await supabase.from("notifications").delete().eq("user_id", userId).in("id", ids));
}

// Telefona gidecek kısa metin: başlık ≤40, 1. satır ≤70 (kapalı görünüm), açılınca en çok 2 satır.
export function pushCopy(
  title: string,
  body: string,
  push?: { title?: string; line1?: string; line2?: string; line3?: string },
): { title: string; short: string; full: string } {
  const lines = String(body || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const t = clipText(push?.title || title || "VitalArc", PUSH_TITLE_MAX);
  const l1 = clipText(push?.line1 ?? lines[0] ?? "", PUSH_LINE_MAX);
  const l2 = clipText(push ? push.line2 ?? "" : lines[1] ?? "", PUSH_LINE_MAX);
  // v384 — Raporlarda isteğe bağlı 3. satır (yalnız push.line3 verilirse; gövdeden kırpma 2 satır kalır).
  const l3 = clipText(push?.line3 ?? "", PUSH_LINE_MAX);
  return { title: t, short: l1, full: [l1, l2, l3].filter(Boolean).join("\n") };
}

// v382 — Gizli önizlemeli telefon (Fresh): ad ve ölçüm değeri olmadan, türe göre ne olduğunu söyleyen sabit metin.
// Kutudaki kayıt ve uygulamadaki kart tam metni korur. Bilinmeyen tür genel metne düşer.
export function privatePushCopy(type: string, payload?: any): { title: string; short: string; full: string } {
  const c = (title: string, l1: string, l2 = "") => ({ title, short: l1, full: l2 ? `${l1}\n${l2}` : l1 });
  const kind = String(payload?.kind || "");
  const count = Number(payload?.merge_count) || 1;
  // v382 — Mücadelede gönderenin gruptaki görünen adı (uygulamada da görünen); adım ve sıra yazılmaz.
  const who = clipText(payload?.from_name, 18);
  switch (type) {
    case "MORNING_REPORT": return c("☀️ Sabah raporun hazır", "Hazırlık ve uyku özetin uygulamada.");
    case "WORKOUT_REPORT": return c("⚡ Antrenman raporun hazır", "Analiz ve su önerisi uygulamada.");
    case "WEEKLY_CEO": return c("📊 Haftalık raporun hazır", "Haftanın özeti uygulamada.");
    case "MONTHLY_CEO": return c("📈 Aylık raporun hazır", "Ayın özeti uygulamada.");
    case "AI_INSIGHT": return c("✨ Günlük özetin hazır", "Bugünün önerisi uygulamada.");
    case "BP_READING":
      return payload?.bp_crisis
        ? c("🩺 Tansiyon ölçümüne hemen bak", "Ölçümü uygulamada hemen incele.")
        : c("🩺 Tansiyon ölçümün kaydedildi", "Sonuç ve sınıf uygulamada.");
    case "HEALTH_ALERT":
      if (kind === "red_flags") return c("⚠️ Sağlık uyarısı", "Bugün hafif tempoda kal. Ayrıntı uygulamada.");
      if (kind === "beta_on") return c("Yeni arayüz betasına alındın", "Dene ve görüşünü Sen ekranından gönder");
      if (kind === "admin_notice") return c("📣 VitalArc duyurusu", "Duyuruyu uygulamada oku.");
      return c("⚠️ Sağlık bildirimi", "Ayrıntı uygulamada.");
    case "CHALLENGE": {
      const more = count > 1 ? `Bugün ${count} hareket, ayrıntı uygulamada.` : "";
      if (kind === "challenge_cheer" && payload?.cheer === "poke") {
        return c(who ? `🔥 ${who} seni dürttü` : "🔥 Mücadelede dürtüldün", more || "Geri dürtmek için dokun ya da yürüyüşe çık.");
      }
      if (kind === "challenge_cheer") {
        return c(who ? `👏 ${who} seni alkışladı` : "👏 Mücadelede alkış aldın", more || (who ? "Adımların için tebrik etti." : "Kim alkışladı, uygulamada gör."));
      }
      if (kind === "challenge_overtake") {
        return c(who ? `🏃 ${who} seni geçti` : "🏃 Mücadelede geçildin", more || "Bir yürüyüşle geri alabilirsin.");
      }
      if (count > 1) return c(`🔥 Mücadelede bugün ${count} hareket`, "Ayrıntı ve sıralama uygulamada.");
      if (kind === "challenge_round_end") return c("🏁 Mücadele bitti", "Sonuç ve sıralama uygulamada.");
      if (kind === "challenge_round_start") return c("🏁 Yeni mücadele başladı", "Ayrıntı uygulamada.");
      if (kind === "challenge_rematch_req") {
        return c(who ? `🏁 ${who} yeni tur istiyor` : "🏁 Yeni mücadele isteği", "Yeni turu başlatmak için uygulamayı aç.");
      }
      if (kind === "challenge_goal") return c("🎯 Haftalık hedef değişti", "Yeni hedef uygulamada.");
      return c("🏆 Mücadelede yenilik var", "Ayrıntı uygulamada.");
    }
    case "APP_UPDATE": return c("⬆️ Yeni sürüm hazır", "Güncellemek için uygulamayı aç.");
    case "ADMIN_ALERT": return c("🛠️ Yönetim bildirimi", "Talebi uygulamada incele.");
    default: return c("📬 VitalArc bildirimi", "Ne olduğunu uygulamada gör.");
  }
}

// v390 — Gizli önizlemeli telefona tam metin yalnız kilit ekranında public_* gösteren APK'ya (v1.0.73, sürüm kodu
// 173+; kod = 100 + derleme sırası) gider. Eski APK public_* alanını yok sayar; ona eskisi gibi değersiz metin gider.
export const LOCK_COPY_MIN_APK = 173;
export async function lockCopySupported(supabase: any, userId: string): Promise<boolean> {
  const { data } = await supabase.from("athlete_settings").select("client_info,client_info_apk").eq("user_id", userId).maybeSingle();
  return Number(data?.client_info_apk?.apk_code || data?.client_info?.apk_code || 0) >= LOCK_COPY_MIN_APK;
}
export function privateTokenData(flat: Record<string, string>, priv: { title: string; short: string; full: string }, supported: boolean) {
  return supported
    ? { ...flat, public_title: priv.title, public_body: priv.short }
    : { ...flat, title: priv.title, short_body: priv.short, full_body: priv.full, summary_text: "VitalArc" };
}

// v382 — Her bildirim açıklamalı: kısa satır boş kalırsa türün değersiz açıklaması kullanılır.
export function describedCopy(copy: { title: string; short: string; full: string }, type: string, payload?: any) {
  return copy.short ? copy : privatePushCopy(type, payload);
}
