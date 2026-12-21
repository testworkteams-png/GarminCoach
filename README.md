# VitalArc

Garmin (ve Android Health Connect üzerinden Samsung Galaxy Watch, Fitbit / Pixel Watch) saat verilerini günlük hazırlık, toparlanma, antrenman, vücut kompozisyonu, tansiyon & EKG ve sağlık takibine dönüştüren kişisel biyometri uygulaması. Eski adı **GarminCoach Pro**.

- **Canlı Web / PWA:** https://vitalarc.alidincerozdemir.com
- **Android APK:** [GitHub Releases](https://github.com/testworkteams-png/GarminCoach/releases/latest) (uygulama içinden tek dokunuşla güncellenir)

> Güncel sürümler, Edge Function sürümleri, `pg_cron` zamanlayıcıları, açık işler ve sürüm geçmişi için tek doğru kaynak **[`PROJECT_STATUS.md`](PROJECT_STATUS.md)** dosyasıdır. Ajan çalışma kuralları: [`CLAUDE.md`](CLAUDE.md) (Claude Code) ve [`GEMINI.md`](GEMINI.md) (Antigravity).

## Mimari
- **Ön yüz:** Sıfır derleme (zero-build) Vanilla HTML/CSS/JS + PWA (`index.html`, `styles.css`, `app.js` ve modüller, `sw.js`, `manifest.json`). Kütüphaneler `vendor/` altında yerel olarak sabitlenmiştir (Supabase JS, Chart.js, Leaflet).
- **Android:** Capacitor kabuğu (`capacitor.config.json`, `appId: com.testworkteams.garmincoach`), canlı web adresini yükler; native köprüler (bildirim, paylaşım, Health Connect, arka plan konumu, uygulama içi güncelleme) APK workflow'unda üretilir.
- **Arka uç:** Supabase PostgreSQL (RLS, Vault, PGP şifreli anahtar kasası) + Deno Edge Functions (`garmin-coach-engine`, `ai-insights-engine`, `parse-scale-screenshot`, `parse-lab-report`, `store-webhook`) + ortak çoklu YZ istemcisi (`_shared/ai-client.ts`: sistem Gemini havuzu veya kullanıcıya özel Gemini / OpenAI / Anthropic Claude anahtarları) + `pg_cron` / `pg_net` zamanlayıcıları.
- **Tasarım sistemi:** "Titanyum Kronometre" — karbon-titanyum koyu zemin, tek vurgu Alpin Kehribar (`#d4943a`), `Barlow Condensed` + `IBM Plex Sans / Mono`.

## Yayınlama
| Parça | Nasıl |
| :--- | :--- |
| Web / PWA | `npm run release:web` ile onaylı main push’u ve GitHub Pages. Ön yüzde `sw.js` ve `app-updater.js` birlikte artırılır. |
| Edge Functions | `npm run release:edge -- --function <ad>` veya tümü için `--function all` |
| Veritabanı | `supabase/migrations/YYYYMMDDNNNNNN_aciklama.sql` için ayrı onay |
| Android APK | `npm run release:apk` rutin yayın yapar. Önemli duyuru için `-- --notify important` gerekir. |
| Garmin token / tartı | `garmin-token-refresh.yml` (2 saatte bir), `garmin-scale-sync.yml` (günde iki kez) |

### Yerel doğrulama ve onaylı yayın

Bu Mac’te `git config --local core.hooksPath .githooks` etkinleştirildiğinde commit ve push öncesi aday sürüm geçici dizinde `npm run test:release` ile sınanır. Docker, yerel Supabase ve Chrome gereklidir. Üç araç için kurulum ve test kapsamı [proje durumunda](PROJECT_STATUS.md) yer alır.

`npm run release:status` bekleyen commit’leri gösterir. Yayın günü kısıtı veya otomatik yayın yoktur. Geliştirme ve sahip testi staging üzerinden /beta/ kanalında yapılır. Kullanıcı açıkça istediğinde önce mevcut origin/main geri dönüş için etiketlenir. Ardından test edilen sürüm `npm run release:web` ile tüm aktif üyelere yayımlanır. Mac penceresinde vazgeçmek veya 180 saniye beklemek işlemi iptal eder. APK ve Edge için önce ilgili commit’i main’e gönder. Her biri için ayrı test ve onay gerekir. Oturum açılmayan ortamlarda onay verilemez.

Acil web düzeltmesi için örnek komut `npm run release:web -- --urgent "Giriş hatası"`. Komut HEAD’e kadar tüm bekleyen commit’leri taşır. Acil düzeltme başka işlerden ayrı hazırlanmalıdır. Edge örneği `npm run release:edge -- --function garmin-coach-engine --urgent "Giriş hatası"`. Acil yayın gerekçesi Mac onayında görünür. Testler ve onay korunur.

## Gizli Anahtarlar
Kod veya git içine hiçbir anahtar yazılmaz.
- **Supabase Edge Function secrets:** `GARMIN_API_KEY`, `GARMIN_API_BASE_URL`, `GEMINI_API_KEY` (kullanıcıya özel Gemini / OpenAI / Anthropic Claude anahtarları `user_integrations` içinde AES-256 şifreli tutulur).
- **Supabase Vault:** `cron_secret` (zamanlayıcıların `x-cron-secret` başlığı), `integration_enc_key` (API anahtarı şifreleme anahtarı), `notif_action_hmac_secret` (bildirim aksiyon tokenları).
- **GitHub repository secrets:**
  - Edge Functions dağıtımı: `SUPABASE_ACCESS_TOKEN` (yalnızca bu projeye kısıtlı)
  - Android APK imzası: `ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_SERVICES_JSON_B64`
  - Garmin token tazeleme / tartı eşitleme: `GARMIN_EMAIL`, `GARMIN_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
