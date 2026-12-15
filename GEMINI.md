# VitalArc — Çalışma Alanı Kuralları (`GEMINI.md`)

Bu depo **VitalArc** (eski adıyla GarminCoach Pro) projesidir. Bu çalışma alanındaki her yeni oturumda aşağıdaki kurallar otomatik olarak geçerlidir.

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

## 1. Proje Hafızası & Zorunlu Güncelleme Kuralı
- Her ön yüz değişikliği, yeni modül/sekme eklemesi, `sw.js` (`CACHE_NAME`) sürüm artışı, Supabase tablo/şema değişikliği veya Edge Function dağıtımının **aynı commit'i içinde** `PROJECT_STATUS.md` dosyasını mutlaka güncelle:
  - Güncel Service Worker sürümünü (`vitalarc-shell-vXX`) ve değişen Edge Function sürümlerini güncel tut.
  - Yeni eklenen dosya, sekme, tablo, zamanlayıcı veya optimizasyon kurallarını ilgili bölümlere ekle.
  - **"5. Son Tamamlanan Sürümler"** listesinin en üstüne yeni commit/sürüm özetini ekle.

## 2. Dağıtım ve Güvenlik Standartları
- **Ön Yüz Önbelleği:** `index.html`, `*.css` veya `*.js` dosyaları değiştiğinde `sw.js` içindeki `CACHE_NAME` sürümünü (`vitalarc-shell-vXX`) ve `app-updater.js` içindeki `WEB_BUILD_VERSION` (`vXX`) değerini birlikte mutlaka bir artır. Push sonrası `https://vitalarc.alidincerozdemir.com/sw.js` üzerinden canlı sürümü doğrula.
- **Supabase Edge Functions:** Dağıtım GitHub Actions ile yapılır (`.github/workflows/deploy-edge-functions.yml`, `SUPABASE_ACCESS_TOKEN` depo secret'ı): `main` dalına `supabase/functions/**` push'u beş fonksiyonu otomatik dağıtır; tek fonksiyon için `gh workflow run deploy-edge-functions.yml -f function_name=<ad>`. Workflow `--no-verify-jwt` ve `deno.json` import map ile dağıtır; MCP `deploy_edge_function` yalnızca küçük fonksiyonlarda yedek yoldur ve aynı ayarlarla (`verify_jwt: false`, `import_map_path: "deno.json"`) kullanılır (`garmin-coach-engine` ~260 KB olduğundan MCP ile elle aktarılmaz). Dağıtım sonrası Supabase'deki fonksiyon sürümünü doğrula ve `PROJECT_STATUS.md`'ye yaz.
- **Android APK Yayını & Duyuru Seviyesi:** Mevcut iş akışında `.github/workflows/build-android-apk.yml`, `capacitor.config.json`, `package.json` veya `icon.svg` değişikliği içeren `main` push’u APK'yı derleyip **rutin** (`notify: routine`) olarak yayımlar: kullanıcıya bildirim/şerit gitmez, APK v1.0.47+ Android 12+ cihazlarda Wi-Fi'de ve uygulama ön planda değilken sessiz kurulur. Tüm eski sürümlü kullanıcılara duyurmak gerekiyorsa (yeni özellik, önemli düzeltme) yalnız `gh workflow run build-android-apk.yml -f notify_level=important` ile yayımla. Zorunlu güncelleme yönetim panelindeki alt sürüm kuralıyla yapılır. Yerel (native) değişiklikleri mümkünse tek APK'da topla; web değişiklikleri APK gerektirmez (uygulama web arayüzünü canlı siteden yükler).
- **GitHub Actions Takılması:** Bir çalıştırma (Edge dağıtımı veya `pages build and deployment`) birkaç dakikadan uzun `queued` kalırsa GitHub kuyruğu takılmıştır (normal süre ~40 sn): Edge için aynı workflow'u `gh workflow run` ile yeniden tetikle, Pages için `gh api -X POST repos/testworkteams-png/GarminCoach/pages/builds` çağır. Takılı eski çalıştırmalar listede `queued` görünmeye devam edebilir; zararsızdır.
- **Yeni Tablo Yetkisi:** Edge Function'ın (service role) kullanacağı yeni bir tablo oluştururken bu projede varsayılan yetki verilmez; migrasyona `grant select, insert, update[, delete] on public.<tablo> to service_role;` satırını açıkça ekle (aksi halde istek sessizce yetki hatası alır).
- **Zamanlayıcılar (`pg_cron`):** Kullanıcı açıkça istemedikçe `cron.job` zamanlayıcılarına dokunma, silme veya durdurma.
- **Dil & Doğrulama:** Kullanıcıya Türkçe yanıt ver; commit öncesinde `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc` ve HTML `id` eşleşme kontrollerini çalıştır.
- **Güvenlik:** API anahtarları veya gizli bilgileri koda/git'e yazma; XSS'e karşı HTML kaçışı ve `data-*` olay delegasyonu kurallarını koru.
- **Satır içi betik/işleyici yok (v323–v324):** CSP `script-src 'self'` (satır içi betik çalışmaz). `index.html` ve JS şablonlarında `onclick="…"` vb. yazılmaz; `data-on-<olay>="fn(arg)"` kullanılır ve çağrılan küresel kök `inline-handlers.js` → `ALLOW` listesine eklenir; karmaşık mantık adlandırılmış fonksiyona taşınır. Yeni betik dış `.js` dosyası olur (SW önbellek listesine de eklenir); CSP etiketinden önceki iki betik dışında satır içi `<script>` eklenmez.
- **Kişi adı yazılmaz:** `PROJECT_STATUS.md`, commit mesajları ve kod yorumlarında gerçek kullanıcı adları kullanılmaz; rol adı yazılır (ör. "Samsung test kullanıcısı", "Fitbit beta kullanıcısı"). Kim olduğu gerekirse yönetici panelinden kullanıcı kimliğiyle bulunur.
- **Kişisel sağlık verisi yazılmaz (depo herkese açık):** `PROJECT_STATUS.md`, commit mesajları ve kod yorumlarına belirli bir kullanıcının sağlık değerleri (adım, nabız, tansiyon, uyku, kilo vb.), kullanıcı kimliği (UUID) parçaları veya e-postası yazılmaz; saha testi sonucu genel ifade edilir (ör. "Samsung test kullanıcısında adım değeri saatle eşleşti"). Sağlık verisi KVKK'da özel nitelikli veridir.
- **Tetikleyici güvenliği:** `current_user` ile çağıranı kontrol eden tetikleyici/fonksiyon `SECURITY DEFINER` olamaz (tanımlayıcı yetkide `current_user` her zaman sahiptir; koruma hiç çalışmaz).

## 3. Güncel Proje Durumu
- Fresh için aşağıdaki ortak oturum ve devir adımlarını izle.
- Güncel mimari, canlı sürümler (`sw.js`, Edge Function sürümleri), `pg_cron` zamanlayıcıları ve sürüm geçmişi için işe başlamadan önce `PROJECT_STATUS.md` dosyasının **ilk 140 satırını** oku. Tek doğru kaynak odur; içeriği bu dosyaya kopyalanmaz (eski kopya güncelliğini yitirdiği için kaldırıldı).
- Ortak kurallar (sürümleme, dağıtım, doğrulama) değiştiğinde `CLAUDE.md` (Claude Code) ve `AGENTS.md` (Codex) ile senkron tut.

## 4. Üç Araçlı Geliştirme Senkronu (Antigravity ↔ Claude Code ↔ Codex)
Bu projede geliştirme **dönüşümlü** olarak Antigravity, Claude Code ve Codex ile yapılır (aynı anda değil). Güncellik her yönde de korunmalıdır:
- **Oturum başında** aynı Mac’te mevcut `~/Desktop/GarminConnect` klasörünü kullan. Yeni klon açma. Önce `git status -sb`, `git log --oneline -5` ve `git diff --stat origin/main HEAD` ile dalı ve yerel farkı kontrol et. İzlenmeyen `.claude/` klasörüne dokunma. Başka aracın kaydedilmemiş değişikliklerinin üzerine yazma. Uzak dal öndeyse temiz çalışma alanında yalnız hızlı ileri birleştirme için `git pull --ff-only` kullan. Dallar ayrılmışsa farkları incele.
- **Devir** için `PROJECT_STATUS.md` ilk 140 satırını oku. Fresh işlerinde **Fresh · Güncel devir** ve **Fresh uygulama planı** bölümlerini birlikte incele. Güncel devir eski kayıtlara göre önceliklidir. İlk özette canlı sürüm, yerel fark ve bekleyen cihaz testlerini ayır.
- **Her geliştirme aşamasında** ilgili testleri çalıştır, kapsama göre sonuçları ve açık işleri güncel devre yaz, değişikliklerle birlikte yerel commit oluştur. Örnek tarayıcı sonuçlarını fiziksel cihaz doğrulaması sayma.
- **Yayın yetkisi** yalnız açıkça onaylanan kapsam için geçerlidir. Eski onayı yeni push, canlı migrasyon, Actions çalıştırma, APK yayını, duyuru veya gerçek hesaba beta erişimi için kullanma. Push öncesinde uzak main ile gönderilecek tüm farkları ve iş akışlarının `on.push.paths` koşullarını kontrol et. Web onayı tek başına APK veya Edge dağıtımını kapsamaz.
- **Oturum sonunda:** Yapılan her değişiklik `PROJECT_STATUS.md` ile birlikte commit edilmiş olmalı; sonraki araç yalnızca bu dosyaya ve git geçmişine bakarak kaldığı yerden devam edebilmelidir. Yarım kalan iş varsa `PROJECT_STATUS.md` içine not düş.
- **Kural değişikliklerinde:** Ortak bir kural (sürümleme, dağıtım, doğrulama, güvenlik, bu senkron kuralı) eklendiğinde veya değiştiğinde `GEMINI.md`, `CLAUDE.md` ve `AGENTS.md` dosyalarını **aynı commit içinde** birlikte güncelle. Araca özgü kurallar yalnızca ilgili dosyada kalabilir.
- **Yerel yayın öncesi kontrol:** Bu Mac’te VitalArc entegrasyonunu sınarken `npm run test:release` kullan. Bu komut yerel testleri çalıştırır ve yayın yapmaz. Manuel test için `npm run local:setup` ve `npm run local:app` kullan. Yalnız sentetik hesaplarla çalış, parolaları çıktılara veya depoya taşıma. Yerel test sırasında canlı Supabase’e bağlanma.
- **Tek doğru kaynak:** Proje durumu yalnızca `PROJECT_STATUS.md` içinde tutulur; kural dosyalarına durum kopyası yazılmaz.
