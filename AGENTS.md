# VitalArc — Codex Çalışma Alanı Kuralları (`AGENTS.md`)

Bu depo **VitalArc** (eski adıyla GarminCoach Pro) projesidir. Her yeni oturumda aşağıdaki kurallar geçerlidir.

## 0. Ürün Vizyonu (her işte rehber — kullanıcı tarafından 2026-12-09'da belirlendi)
- **Vizyon:** VitalArc, farklı akıllı saatleri (Garmin, Samsung Galaxy Watch, Fitbit, Apple vb.) ve onların sunduğu yetenekleri bir araya getirip, **saatin kendi uygulamasında bile olmayan özellikleri daha iyi bir kullanıcı deneyimiyle** sunar. (Ör. EKG sonuç ekranı Samsung'unkinden zengin olmalı; tansiyonda OMRON + saat ölçümleri tek yerde, cihaz rozetiyle.)
- **Veriden yeni bulgu:** Elde edilen verilerle farklı algoritmalar kurarak bambaşka bulgular ve fonksiyonlar üret (çapraz ilişkiler: uyku ↔ nabız ↔ tansiyon ↔ antrenman ↔ EKG vb.) ve bunları kullanıcıya **sade, anlamlı ve uygulanabilir** biçimde göster.
- **Güncel kal:** Sağlık/spor teknolojisi ve giyilebilir cihaz trendlerini takip et; yeni özellik önerirken bu vizyona göre değerlendir.
- Bir özellik tasarlarken sor: "Saatin kendi uygulaması bunu yapıyor mu? Biz daha iyisini, birden fazla cihazın verisini birleştirerek nasıl yaparız?"

## 0.1 Kodlama İlkeleri (Karpathy kaynaklı davranış kuralları — 2026-12-10'da eklendi)
- **Önce düşün:** Varsayımlarını işe başlamadan söyle; emin değilsen sor. İsteğin birden fazla anlamı varsa sessizce birini seçme, seçenekleri göster. Daha basit bir yol varsa belirt.
- **Önce sadelik:** Sorunu çözen en az kodu yaz. İstenmemiş özellik, tek kullanımlık soyutlama, gereksiz ayar veya olamayacak durumlar için hata yakalama ekleme. Çözüm gereğinden uzun çıktıysa sadeleştirerek yeniden yaz.
- **Cerrahi değişiklik:** Yalnızca işin gerektirdiği satırlara dokun. Komşu kodu yeniden biçimlendirme, yeniden düzenleme veya "iyileştirme"; mevcut stile uy. İlgisiz ölü kodu silme, yalnızca belirt. Değişen her satır isteğe bağlanabilmeli.
- **Hedefe göre ilerle:** İşi doğrulanabilir hedeflere çevir. Çok adımlı işlerde her adımın nasıl kontrol edileceğini baştan söyle (bu projede: `jsc` sözdizimi kontrolü, `id` eşleşmesi, canlı `sw.js` sürümü, Supabase verisi). Doğrulanana kadar bitti deme.
- Bu kurallar hızdan çok dikkati öne alır; tek satırlık önemsiz işlerde sağduyuyla uygula.

## 1. Dil & Proje Hafızası
- Kullanıcıya her zaman **Türkçe** yanıt ver.
- Güncel canlı sürümler (`sw.js`, Edge Function sürümleri, son tamamlanan işler) için işe başlamadan önce `PROJECT_STATUS.md` dosyasının **ilk 140 satırını** oku (dosya uzun sürüm geçmişi içerdiği için tamamını okumaya gerek yoktur).
- Her ön yüz değişikliği, yeni modül/sekme eklemesi, `sw.js` (`CACHE_NAME`) sürüm artışı, Supabase tablo/şema değişikliği veya Edge Function dağıtımının **aynı commit'i içinde** `PROJECT_STATUS.md` dosyasını mutlaka güncelle:
  - Güncel Service Worker sürümünü (`vitalarc-shell-vXX`) ve değişen Edge Function sürümlerini güncelle.
  - Yeni eklenen dosya, sekme, tablo, zamanlayıcı veya kuralları ilgili bölümlere ekle.
  - **"5. Son Tamamlanan Sürümler"** listesinin en üstüne yeni sürüm özetini ekle.

## 2. Temel Ortam & Mimari
- **Canlı Web / PWA:** `https://vitalarc.alidincerozdemir.com` (GitHub Pages — `main` dalı)
- **GitHub Deposu:** `https://github.com/testworkteams-png/GarminCoach.git`
- **Supabase Proje ID:** `htooqswstuuzslvrgxsx`
- **Ana Kullanıcı (Owner / Admin) UUID:** `c4953941-0b4f-42b1-b18c-a3c8693aa32f`
- **Mimari:** Sıfır derleme (zero-build) Vanilla HTML/CSS/JS + PWA + Capacitor Android APK (`capacitor.config.json`, `appId: "com.testworkteams.garmincoach"` yerinde yükseltme için korunur) + Supabase PostgreSQL + Deno Edge Functions + `pg_cron`.
- **Tasarım Sistemi:** "Titanyum Kronometre" — Karbon-Titanyum koyu zemin (`#131412` / `#181916`), `weather_sunny` aydınlık temasında Mat Alüminyum (`#f1f2ee` / `#ffffff`), kemik beyazı metin (`#eceae2`), tek vurgu Alpin Kehribar (`#d4943a`), tipografi `Barlow Condensed` + `IBM Plex Sans / Mono`.

## 3. Dosya Haritası
- `index.html`, `styles.css`, `sw.js`, `manifest.json`, `vendor/` (yerel sabitlenmiş `supabase.min.js`, `chart.umd.min.js`, `leaflet.min.js/css`)
- **JS Modülleri:** `app.js`, `body-scale.js`, `health-meds.js`, `lab-reports.js`, `cardio-bp-ecg.js`, `bp-doctor-report.js`, `hc-diagnostics.js`, `accessory-devices.js`, `home-layout.js`, `ai-insights.js`, `ai-provider-settings.js`, `theme-engine.js`, `profile-device.js`, `health-connect.js`, `menstrual-cycle.js`, `admin-panel.js`, `entitlements.js`, `zodiac-card.js`, `bg-location.js`, `password-reset.js`, `app-updater.js`, `onboarding.js`, `daily-finding.js`, `home-widgets.js`, `profile-pickers.js`, `inline-handlers.js` (satır içi işleyici delegasyonu), `boot-splash.js`
- **Otomasyon / Betikler:** `.github/workflows/` (`build-android-apk.yml`, `deploy-edge-functions.yml`, `garmin-token-refresh.yml`, `garmin-scale-sync.yml`), `scripts/` (`refresh_garmin_token.py`, `sync_scale_to_garmin.py`)
- **Edge Functions (`supabase/functions/<ad>/index.ts` + `deno.json`):** `garmin-coach-engine`, `ai-insights-engine`, `parse-scale-screenshot`, `parse-lab-report`, `store-webhook` (mağaza abonelik olayları — RevenueCat); ortak çoklu YZ istemcisi: `supabase/functions/_shared/ai-client.ts` (Gemini / OpenAI / Anthropic)
- **Veritabanı Migrasyonları:** `supabase/migrations/` — isimlendirme `YYYYMMDDNNNNNN_aciklama.sql` (ör. `20261207000004_admin_db_health.sql`)
- **Diğer Ajan Kuralları:** `CLAUDE.md` (Claude Code), `GEMINI.md` (Antigravity). Ortak kurallar (sürümleme, dağıtım, doğrulama) değiştiğinde üç dosyayı senkron tut.

## 4. Dağıtım, Güvenlik ve Doğrulama Kuralları
- **Ön Yüz Sürümü (iki yer):** `index.html`, `*.css` veya `*.js` dosyaları değiştiğinde sürümü **iki yerde birlikte** bir artır: `sw.js` → `CACHE_NAME = "vitalarc-shell-vXX"` ve `app-updater.js` → `WEB_BUILD_VERSION = "vXX"` (bu değer `window.__VITALARC_SW_VERSION` etiketini ve profil menüsü sürüm imzasını besler). Push sonrası `https://vitalarc.alidincerozdemir.com/sw.js` üzerinden canlı sürümü doğrula.
- **Supabase Edge Functions:** Dağıtım GitHub Actions ile yapılır (`.github/workflows/deploy-edge-functions.yml`, `SUPABASE_ACCESS_TOKEN` depo secret'ı): `main` dalına `supabase/functions/**` push'u beş fonksiyonu otomatik dağıtır; tek fonksiyon için `gh workflow run deploy-edge-functions.yml -f function_name=<ad>`. Workflow `--no-verify-jwt` ve `deno.json` import map ile dağıtır; MCP `deploy_edge_function` yalnızca küçük fonksiyonlarda yedek yoldur ve aynı ayarlarla (`verify_jwt: false`, `import_map_path: "deno.json"`) kullanılır (`garmin-coach-engine` ~260 KB olduğundan MCP ile elle aktarılmaz). Dağıtım sonrası Supabase'deki fonksiyon sürümünü doğrula ve `PROJECT_STATUS.md`'ye yaz.
- **Android APK Yayını & Duyuru Seviyesi:** Mevcut iş akışında `.github/workflows/build-android-apk.yml`, `capacitor.config.json`, `package.json` veya `icon.svg` değişikliği içeren `main` push’u APK'yı derleyip **rutin** (`notify: routine`) olarak yayımlar: kullanıcıya bildirim/şerit gitmez, APK v1.0.47+ Android 12+ cihazlarda Wi-Fi'de ve uygulama ön planda değilken sessiz kurulur. Tüm eski sürümlü kullanıcılara duyurmak gerekiyorsa (yeni özellik, önemli düzeltme) yalnız `gh workflow run build-android-apk.yml -f notify_level=important` ile yayımla. Zorunlu güncelleme yönetim panelindeki alt sürüm kuralıyla yapılır. Yerel (native) değişiklikleri mümkünse tek APK'da topla; web değişiklikleri APK gerektirmez (uygulama web arayüzünü canlı siteden yükler).
- **GitHub Actions Takılması:** Bir çalıştırma (Edge dağıtımı veya `pages build and deployment`) birkaç dakikadan uzun `queued` kalırsa GitHub kuyruğu takılmıştır (normal süre ~40 sn): Edge için aynı workflow'u `gh workflow run` ile yeniden tetikle, Pages için `gh api -X POST repos/testworkteams-png/GarminCoach/pages/builds` çağır. Takılı eski çalıştırmalar listede `queued` görünmeye devam edebilir; zararsızdır.
- **Yeni Tablo Yetkisi:** Edge Function'ın (service role) kullanacağı yeni bir tablo oluştururken bu projede varsayılan yetki verilmez; migrasyona `grant select, insert, update[, delete] on public.<tablo> to service_role;` satırını açıkça ekle (aksi halde istek sessizce yetki hatası alır).
- **Zamanlayıcılar (`pg_cron`):** Kullanıcı açıkça istemedikçe `cron.job` zamanlayıcılarına dokunma, silme veya durdurma.
- **Commit Öncesi Doğrulama:** JS değişikliklerinde `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc` ile sözdizimi kontrolü ve `index.html` ↔ JS `id` eşleşme kontrolü çalıştır.
- **Güvenlik:** API anahtarları veya gizli bilgileri koda/git'e yazma; XSS'e karşı HTML kaçışı ve `data-*` olay delegasyonu kurallarını koru.
- **Satır içi betik/işleyici yok (v323–v324):** CSP `script-src 'self'` (satır içi betik çalışmaz). `index.html` ve JS şablonlarında `onclick="…"` vb. yazılmaz; `data-on-<olay>="fn(arg)"` kullanılır ve çağrılan küresel kök `inline-handlers.js` → `ALLOW` listesine eklenir; karmaşık mantık adlandırılmış fonksiyona taşınır. Yeni betik dış `.js` dosyası olur (SW önbellek listesine de eklenir); CSP etiketinden önceki iki betik dışında satır içi `<script>` eklenmez.
- **Kişi adı yazılmaz:** `PROJECT_STATUS.md`, commit mesajları ve kod yorumlarında gerçek kullanıcı adları kullanılmaz; rol adı yazılır (ör. "Samsung test kullanıcısı", "Fitbit beta kullanıcısı"). Kim olduğu gerekirse yönetici panelinden kullanıcı kimliğiyle bulunur.
- **Kişisel sağlık verisi yazılmaz (depo herkese açık):** `PROJECT_STATUS.md`, commit mesajları ve kod yorumlarına belirli bir kullanıcının sağlık değerleri (adım, nabız, tansiyon, uyku, kilo vb.), kullanıcı kimliği (UUID) parçaları veya e-postası yazılmaz; saha testi sonucu genel ifade edilir (ör. "Samsung test kullanıcısında adım değeri saatle eşleşti"). Sağlık verisi KVKK'da özel nitelikli veridir.
- **Tetikleyici güvenliği:** `current_user` ile çağıranı kontrol eden tetikleyici/fonksiyon `SECURITY DEFINER` olamaz (tanımlayıcı yetkide `current_user` her zaman sahiptir; koruma hiç çalışmaz).

## 5. Üç Araçlı Geliştirme Senkronu (Codex ↔ Claude Code ↔ Antigravity)
Bu projede geliştirme **dönüşümlü** olarak Codex, Claude Code ve Antigravity ile yapılır (aynı anda değil). Güncellik her yönde korunmalıdır:
- **Oturum başında** aynı Mac’te mevcut `~/Desktop/GarminConnect` klasörünü kullan. Yeni klon açma. Önce `git status -sb`, `git log --oneline -5` ve `git diff --stat origin/main HEAD` ile dalı ve yerel farkı kontrol et. İzlenmeyen `.claude/` klasörüne dokunma. Başka aracın kaydedilmemiş değişikliklerinin üzerine yazma. Uzak dal öndeyse temiz çalışma alanında yalnız hızlı ileri birleştirme için `git pull --ff-only` kullan. Dallar ayrılmışsa farkları incele.
- **Devir** için `PROJECT_STATUS.md` ilk 140 satırını oku. Fresh işlerinde **Fresh · Güncel devir** ve **Fresh uygulama planı** bölümlerini birlikte incele. Güncel devir eski kayıtlara göre önceliklidir. İlk özette canlı sürüm, yerel fark ve bekleyen cihaz testlerini ayır.
- **Her geliştirme aşamasında** ilgili testleri çalıştır, kapsama göre sonuçları ve açık işleri güncel devre yaz, değişikliklerle birlikte yerel commit oluştur. Örnek tarayıcı sonuçlarını fiziksel cihaz doğrulaması sayma.
- **Yayın yetkisi** yalnız açıkça onaylanan kapsam için geçerlidir. Eski onayı yeni push, canlı migrasyon, Actions çalıştırma, APK yayını, duyuru veya gerçek hesaba beta erişimi için kullanma. Push öncesinde uzak main ile gönderilecek tüm farkları ve iş akışlarının `on.push.paths` koşullarını kontrol et. Web onayı tek başına APK veya Edge dağıtımını kapsamaz.
- **Oturum sonunda:** Yapılan her değişiklik `PROJECT_STATUS.md` ile birlikte commit edilmiş olmalı; sonraki araç yalnızca bu dosyaya ve git geçmişine bakarak kaldığı yerden devam edebilmelidir. Yarım kalan iş varsa `PROJECT_STATUS.md` içine not düş.
- **Kural değişikliklerinde:** Ortak bir kural (sürümleme, dağıtım, doğrulama, güvenlik, bu senkron kuralı) eklendiğinde veya değiştiğinde `AGENTS.md`, `CLAUDE.md` ve `GEMINI.md` dosyalarını **aynı commit içinde** birlikte güncelle. Araca özgü kurallar yalnızca ilgili dosyada kalabilir.
- **Yerel yayın öncesi kontrol:** Bu Mac’te VitalArc entegrasyonunu sınarken `npm run test:release` kullan. Bu komut yerel testleri çalıştırır ve yayın yapmaz. Manuel test için `npm run local:setup` ve `npm run local:app` kullan. Yalnız sentetik hesaplarla çalış, parolaları çıktılara veya depoya taşıma. Yerel test sırasında canlı Supabase’e bağlanma.
- **Tek doğru kaynak:** Proje durumu yalnızca `PROJECT_STATUS.md` içinde tutulur; kural dosyalarına durum kopyası yazılmaz.

## 6. Codex'e Özgü Notlar
- **`jsc` yoksa (bulut ortamı):** Sözdizimi kontrolünü `node --check <dosya>.js` ile yap; `id` eşleşme kontrolü aynen geçerlidir.
- **Bulutta çalışıyorsan (PR akışı):** Dağıtımlar yalnız `main`'den tetiklenir; PR birleşmeden canlıda doğrulama yapılamaz, bunu kullanıcıya açıkça söyle. Birleştirmeden önce `main`'deki `sw.js` / `app-updater.js` sürümünü yeniden kontrol et; ilerlemişse sürümü yeniden artır.
- **Erişim yoksa:** Supabase veya `gh` erişimi olmadan dağıtım/doğrulama yapılmış sayılmaz; neyin kontrol edilemediğini yaz.
