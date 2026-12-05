# GarminCoach Pro — Proje Durum Özeti (`PROJECT_STATUS.md`)

> Bu dosya, yeni bir geliştirme veya Antigravity sohbeti açıldığında uzun sohbet geçmişi taşımadan projenin güncel mimarisini, canlı sürümlerini ve teknik kurallarını tek bakışta aktarmak için hazırlanmıştır.

---

## 1. Canlı Ortam & Temel Bilgiler
- **Canlı Web / PWA:** `https://garmin.alidincerozdemir.com` (GitHub Pages — `main` dalı)
- **GitHub Deposu:** `https://github.com/testworkteams-png/GarminCoach.git`
- **Supabase Proje ID:** `htooqswstuuzslvrgxsx`
- **Ana Kullanıcı (Owner) UUID:** `c4953941-0b4f-42b1-b18c-a3c8693aa32f`
- **Güncel Service Worker Sürümü:** `garmincoach-shell-v97` (`sw.js`)
- **Mimari:** Sıfır derleme (zero-build) Vanilla HTML/CSS/JS + PWA + Capacitor (`capacitor.config.json`) + Supabase PostgreSQL + Deno Edge Functions + `pg_cron`

---

## 2. Ön Yüz Dosya & Sekme Haritası

### Temel Dosyalar
| Dosya | Sorumluluk |
| :--- | :--- |
| `index.html` | Uygulama iskeleti, yan menü/mobil alt bar navigasyonu, sekmeler ve modallar |
| `styles.css` | OLED koyu/açık tema stilleri, barlar, AQI kadranı, Honor/Samsung tarzı vücut bileşenleri |
| `app.js` | Kimlik doğrulama, veri yükleme (`loadAllData`), açılış senkronu (`autoSyncGarminOnLaunch`), Ana Ekran (`#tab-dashboard`), Raporlar (`#tab-weekly`), Antrenman (`#tab-workouts`), Arşiv (`#tab-archive`), Ayarlar (`#tab-settings`), Bildirim çekmecesi |
| `body-scale.js` | Vücut kompozisyonu ölçüm kaydı, tartı ekran görüntüsü AI ayrıştırma, pasta grafik, tıklanabilir metrik geçmiş grafikleri, tek seferlik YZ yorum modalı |
| `health-meds.js` | İlaç & takviye takibi, günlük doz işaretleri, reçete/etiket fotoğrafından AI ilaç okuma |
| `lab-reports.js` | Kan tahlili PDF/görsel AI ayrıştırma (`parse-lab-report`), biyobelirteç eğrileri ve birleşik YZ tahlil özeti |
| `ai-insights.js` | Günlük Active Intelligence özet kartı, beğeni geri bildirimi ve bildirim saati ayarları |
| `theme-engine.js` | Canlı hava/özel gün tabanlı tema motoru (`weather_sunny` vb.) |
| `sw.js` | Offline kabuk önbelleği (`CACHE_NAME = "garmincoach-shell-v97"`) ve Web Share Target (`/share-scale`) yakalayıcı |
| `GEMINI.md` | Antigravity çalışma alanı kuralları; her oturumda `PROJECT_STATUS.md` içeriğini otomatik yükler ve her değişiklikte güncellenmesini zorunlu tutar |
| `PROJECT_STATUS.md` | Güncel mimari, Edge Function sürümleri, `pg_cron` zamanlayıcıları ve sürüm geçmişi referansı |

### Sekme Yapısı (`index.html`)
1. **`#tab-dashboard` (`Ana Ekran`)**:
   - **Tasarım Sistemi (`v86` — Titanyum Kronometre):** Lacivert-slate kart yığını ve iç içe kartlar kaldırılarak Karbon-Titanyum koyu zemin (`#131412` / `#181916`, aydınlık `weather_sunny` temasında Mat Alüminyum `#f1f2ee` / `#ffffff`), kemik beyazı metin (`#eceae2`) ve **Alpin Kehribar (`#d4943a`)** tek vurgu rengine geçildi; büyük kronometre rakamlarında `Barlow Condensed`, metin ve ölçümlerde `IBM Plex Sans / Mono` kullanılır.
   - **Çerçevesiz Hazırlık Kronometresi (`#home-readiness-hero`):** Üst başlıkta selamlama yerine Türkçe tarih (`4 Aralık, Cuma`), altında kutusuz `58px` hazırlık skoru (`#hero-readiness-score`), sağda kutusuz özet sütunları (`RHR`, `Stres`, `Toparl.`/`BB maks`), saat bezelinden gelen **25-çentikli kalibre cetvel (`#hero-readiness-ruler`)** ve tek satırlık karar (`#hero-readiness-verdict`) yer alır.
   - **Kıl Çizgili Biyometri Matrisi (`#home-bars-card`):** İç içe kartlar kaldırılarak `1px` kıl çizgileriyle ayrılmış **2×2 saf tipografik biyometri matrisi (`#home-vitals-strip`: Uyku, HRV, Body Battery, Adım)** kuruludur. Açıldığında 12'li detay barları (`#home-live-grid`) listelenir.
   - **Sessiz Alt Bölümler (`#immunity-radar-card`, `#evening-weather-card`, `#lab-carousel-section`):** Kutusuz yatay çizgili akordeonlar olarak sıralanır; bağışıklık riski `≥ %25` olduğunda (`is-elevated`) otomatik üste çıkar, kapalı `Detaylı grafikler` altında `.lab-quick-jump` kısayol çipleri ve açıldığında 13 slaytlı karusel sunulur.
2. **`#tab-body` (`⚖️ Vücut`)**: Güncel kilo/VKİ göstergesi, temel kilo metrikleri, vücut yapısı pasta grafiği, metrik tıklandığında geçmiş trend grafiği ve bildirimlere kaydedilen read-once YZ vücut yorumu.
3. **`#tab-health` (`🩺 Sağlık`)**: İlaç/Takviye düzenleme ve kan tahlili sonuç arşivi.
4. **`#tab-workouts` (`🏋️ Antrenman & Kas`)**: Antrenman geçmişi, anatomik kas ısı haritası, Z1–Z5 nabız bölgeleri, ter/sıvı telafisi.
5. **`#tab-weekly` (`📊 Raporlar`)**: `Günlük · Haftalık · Aylık · Yıllık` alt sekmeli strateji/CEO rapor kokpiti (Sabah Hazırlık skoru, Body Battery halkası, CEO brifingleri).
6. **`#tab-archive` (`🗂️ 30G Doküman & Arşiv`)** & **`#tab-settings` (`⚙️ Ayarlar`)**.

---

## 3. Supabase Veritabanı, Edge Functions & Zamanlayıcılar

### Kullanılan Başlıca Tablolar
- **Profil & Entegrasyon:** `athlete_settings`, `user_integrations`, `user_push_tokens`, `user_settings`
- **Garmin Biyometri & Raporlar:** `daily_biometrics`, `activities`, `weekly_strategies`, `monthly_reports`, `ai_insights`, `notifications`, `sync_logs`
- **Vücut, İlaç & Tahlil:** `body_composition`, `medications`, `medication_logs`, `hydration_logs`, `lab_reports`, `lab_results`, `lab_ai_overview`

### Aktif Edge Functions (`verify_jwt: false`, `import_map: deno.json`)
| Fonksiyon | Güncel Sürüm | Görev & Optimizasyon Notları |
| :--- | :---: | :--- |
| `garmin-coach-engine` | `v33` | Garmin Connect senkronu (Training Readiness + `trainingstatus/aggregated` `recovery_time_min` çekimi, HTTP 401 token yenileme+tekrar deneme, `user_integrations` üzerinde 22 saatlik kalıcı DB Bearer token önbelleği + JWT `exp` ayrıştırma, `HTTP 5xx/429` 4x backoff retry + Cloudflare `ct`/`cf-ray` teşhisi, `onlyActivities` için 15 dk token 500 soğuma koruması, `saveGarminIntegration` 500 durumunda yeni `GCDC_` anahtarını kaybetmeden saklama, koruyucu `telemetry_extra` birleştirme, SSRF domain doğrulama), uyanma/uyku-kesinleşme kontrolü (`evaluateWakeSleepCompletion`: saatsiz günlerde rapor/bildirim üretmez) + `athlete_settings.last_morning_notif_date` üzerinde atomik sabah bildirimi kilidi, `x-cron-secret` doğrulaması, atomik antrenman bildirimi kilidi, Garmin uyumlu tek-karakterli aktivite emojili & 3-bölümlü çok satırlı antrenman raporu + `color: "#00E5FF"` ve `WORKOUT_REPORT_ACTIONS` içeren data-only FCM (`workouts_reports` kanalı + `full_body`/`summary_text`), dinamik CORS (`getCorsHeaders`), `yeniAntrenmanKontrol` için `onlyActivities: true`, 30 saatlik hava/AQI slotları (`hourly_slots`) + şehir önbellek kontrolü, günlük/haftalık/aylık rapor & koç soru-cevap (`askCoach`). |
| `ai-insights-engine` | `v9` | Günlük Active Intelligence kartı (`toIstanbulDateStr`, dinamik CORS + `x-notif-action-token`, `x-cron-secret`, sızdırmaz `cronDispatch`/`health`, data-only FCM `AI_INSIGHT` + çift isim koruma + kısa `summary_text` + `sendTestPush` test bildirimi, Android arka plan butonları için HMAC-SHA256 `nativeQuickAction` (`ai_feedback`, `med_taken` ve `hydration_logs` destekli `add_water`), FCM geçersiz token devre dışı bırakma, `ai_insights` + `activity_id` önbellek dönüşü). |
| `parse-scale-screenshot` | `v6` | Honor/Huawei tartı görseli OCR (`x-goog-api-key` + `thinkingBudget: 0` + `+03:00` zaman damgası düzeltmesi + HTTP `415`/boyut koruması) & `analyzeBodyComposition` (`notifications` önbellek kontrolü). |
| `parse-lab-report` | `v8` | E-Nabız/hastane kan tahlili PDF OCR (`num()` operatör temizliği, `ref_high` birleştirme, `lab_results` `reportIds` filtresi), eczane ilaç etiketi OCR ve birleşik laboratuvar özeti. |

### Aktif `pg_cron` Zamanlayıcıları *(Dokunulmamalı)*
| `jobid` | Adı | Takvim | Hedef Action |
| :---: | :--- | :--- | :--- |
| `1` | `garmin_morning_analysis` | `45 4 * * *` | `gunlukGarminAnalizi` |
| `2` | `garmin_silent_sync` | `*/30 * * * *` | `dokumaniSessizGuncelle` |
| `4` | `garmin_weekly_strategy` | `0 17 * * 0` | `haftalikStratejiBulteni` |
| `5` | `garmin_monthly_ceo_report` | `0 18 1 * *` | `aylikCeoRaporu` |
| `6` | `garmin_workout_check` | `*/2 * * * *` | `yeniAntrenmanKontrol` (`onlyActivities: true`) |
| `7` | `ai_insights_daily_dispatch` | `*/15 * * * *` | `ai-insights-engine` → `cronDispatch` |

### Token & Maliyet Optimizasyon Kuralları
- **Gemini modelleri:** Tüm Edge Function'larda aktif Gemini 3 Flash ailesi (`models/gemini-3.6-flash`, `models/gemini-3.5-flash`, `models/gemini-3.5-flash-lite`, `models/gemini-3.8-flash`) ve işleme özel `maxOutputTokens` sınırları (450–2400) kullanılır.
- **Garmin API & Bearer Cache:** Çift katmanlı önbellek (`garminBearerCache` RAM + `user_integrations` DB üzerinde `garmin_bearer_token` / `garmin_bearer_expires_at`, JWT `exp` uyumlu 22 saate kadar TTL, HTTP 401'de zorunlu yenileme), `HTTP 5xx/429` hatalarında 4x backoff retry (`0/600/1400/2600 ms`), `onlyActivities` 15 dk token 500 soğuma penceresi ve `.github/workflows/garmin-token-refresh.yml` (`scripts/refresh_garmin_token.py` — 6 saatte bir otomatik token tazeleme) Supabase bulut IP kaynaklı 500 hatalarını önler.
- **Ön Yüz Tekilleştirme:**
  - `app.js` → `autoSyncGarminOnLaunch()`: Bugünün kaydı son `15 dakika` içinde güncellenmişse (`daily_biometrics[0].updated_at`) açılışta tekrar `gunlukGarminAnalizi` tetiklemez; 10 dk `sessionStorage` bekleme süresine uyar.
  - `ai-insights.js` → `initForUser()`: Bugünün AI özeti bellekte varsa ek `generateInsight` isteği atmaz.

---

## 4. Geliştirme ve Yayınlama Kuralları (Yeni Sohbet Kılavuzu)
1. **Service Worker Sürümü:** Ön yüz dosyalarında (`index.html`, `styles.css`, `*.js`) herhangi bir değişiklik yapıldığında `sw.js` içindeki `CACHE_NAME` değerini mutlaka artırın (`garmincoach-shell-v64` → `garmincoach-shell-v65`).
2. **Edge Function Dağıtımı:** Supabase MCP `deploy_edge_function` çağrılarında her zaman `import_map_path: "deno.json"` (içeriği `deno.json` ile birlikte) ve `verify_jwt: false` parametrelerini verin.
3. **Doğrulama:** Push öncesinde JavaScriptCore (`/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc`) ile sözdizimi/smoke testi ve HTML `id` eşleşme kontrolü çalıştırın; GitHub Pages yayını (~18 sn) sonrası `https://garmin.alidincerozdemir.com/sw.js` üzerinden yeni sürümü doğrulayın.
4. **Sohbet Hijyeni:** Antigravity'de yeni bir özellik eklerken yeni sohbet açıp *"PROJECT_STATUS.md dosyasını oku, ..."* diyerek başlamak gereksiz bağlam ve token tüketimini önler.

---

## 5. Son Tamamlanan Sürümler
- **`v97` (`garmin-coach-engine v33` — Uyanınca Tek Sabah Raporu & Saatsiz Gün Koruması):**
  - `athlete_settings.last_morning_notif_date` sütunu eklendi (`20261205000001_morning_wake_report_lock.sql`) ve ana kullanıcı için `daily_notification_enabled = false` yapılarak ayrı `AI_INSIGHT` push bildirimi kapatıldı (uygulama içi AI özet kartı aktif).
  - `garmin-coach-engine` (`v33`) içine `evaluateWakeSleepCompletion` eklendi: saat takılmayan/uyku kaydı olmayan günlerde (`NO_SLEEP_RECORD`) veya uyku henüz bitmeden/kesinleşmeden sabah raporu ve bildirimi üretilmez; uyanma kesinleştiği ilk senkronda günde 1 kez atomik `last_morning_notif_date` kilidiyle `MORNING_REPORT` gönderilir.
  - `app.js` açılış senkronundan gereksiz `force: true` kaldırıldı ve `triggerEngine` içinde `wake_ready === false` durumu için açıklayıcı toast mesajı eklendi.
- **`v96` (Mobil Alt Navigasyon Sıralaması):** `.mobile-nav` 5'li alt çubuk yerleşimi `Ana Ekran` · `Antrenman` · `+` · `Vücut` · `Sağlık` sırasına güncellendi.
- **`v95` (Sağlık Sekmesi `#tab-health` Tasarım Direktörü Yeniden Mimarisi — Triyaj, Vücut Sistemleri & İlaç Akışı):**
  - `#tab-health` iki odaklı alt görünüme (`Kan Tahlili` / `İlaç & Takviye`, `#health-sub-nav`) ayrıldı; eski 3 slaytlı karusel, oklar, 12'li parametre hap duvarı ve çıplak tablo kaldırıldı.
  - **Triyaj Bandı & Klinik Özet:** Çerçevesiz büyük normal/toplam sayacı (`#lab-hero-inrange` / `#lab-hero-total`), oransal referans dağılım barı (`#lab-hero-bar`), temiz rapor seçici (`#lab-report-switcher`) ve 3 satırda daralan editöryal klinik özet (`#lab-ai-box`, `Devamını gör`) eklendi.
  - **Önce Dikkat Gerektirenler & Vücut Sistemleri (`lab-reports.js`):** 38 biyobelirteç için sade Türkçe sözlük (`BIOMARKER_GUIDE`), satır içi konum spektrumu (`buildInlineSpectrumHtml`), 6 vücut sistemine (`SYSTEM_GROUPS`) göre açılır/kapanır akordeonlar (`#lab-systems-list`) ve tıklandığında tam boy referans ölçeği, açıklama, geçmiş grafik (`#lab-detail-chart`) ve ölçüm tarihçesi sunan `#lab-detail-sheet` çekmecesi eklendi.
  - **Sakin İlaç Akışı (`health-meds.js`):** Günlük dozlar `Sabah` / `Öğle` / `Akşam` zaman dilimlerine ayrıldı; gecikme göstergesi sakinleştirildi ve üst segmente anlık tamamlanma rozeti (`#health-seg-med-badge`) bağlandı.
- **`v94` (Samsung S26 Ultra / Mobil Tek Ekran Kapalı Ana Ekran Sığdırma Kalibrasyonu):**
  - `@media (max-width: 520px)` kapsamına eklenen kompakt dikey ritim ile kapalı haldeki tüm ana ekran bölümleri (`#telemetry-ribbon`, `#home-readiness-hero`, `#home-bars-card` 2×2 matris, `#immunity-radar-card`, `#evening-weather-card`, `#lab-carousel-section`) kaydırmaya gerek kalmadan ve `.mobile-nav` alt barıyla çakışmadan tek ekrana sığdırıldı.
  - `.ribbon-title` tek satırda taşmadan kırpılacak şekilde (`clamp(15px, 4.1vw, 17px)`, `white-space: nowrap`) ayarlanarak `"5 Aralık, Cumartesi"` başlığının 2 satıra bölünmesi önlendi; `.main-area` alt boşluğu `calc(68px + env(safe-area-inset-bottom))` olarak sıkılaştırıldı.
- **`v93` (Antigravity Kar, Fırtına & Sprite Tabanlı Canlı Atmosferik Üst Başlık):**
  - `theme-engine.js` içindeki `RibbonAtmoStage` offscreen sprite önbelleğine (`makeOffscreen`, `ensureSprites`) geçirildi: kare başına `createRadialGradient` baskısı sıfırlandı; Antigravity tarzı dönen 6 kollu kristal kar taneleri + buz halesi + alt buz parıltısı (`snow`), yağmur damlası sıçrama & su halkası (`rain`), şimşek parlamalı yeni **`weather_storm`** (`Sağanak & Fırtına`) modu, parçalı bulutluda güneş/ay halesiyle süzülen hacimli bulutlar (`cloudy`), 7 katmanlı sis şeritleri (`fog`), hilalli gece (`night`) ve özel gün efektleri eklendi.
  - `.ribbon-atmo-scrim` baskın karanlık perdesi hafifletilerek efekt görünürlüğü artırıldı; çift katmanlı `text-shadow` ve buzlu cam ikon butonlarıyla okunabilirlik güçlendirildi; `#telemetry-ribbon` dikey alanı (`min-height: 116px`, mobilde `108px`) büyütüldü.
  - Open-Meteo sorgusuna `apparent_temperature` ve `relative_humidity_2m` eklendi (`WEATHER_CACHE_KEY` v2); `app.js` ve `syncRibbonDisplay()` önizleme sonrası metin takılma hatasını giderip Garmin/canlı hava fallback akışını senkronize etti.
- **`v92` (Canlı Atmosferik Üst Başlık — Canvas 2D Hava & Özel Gün Sahnesi):**
  - `theme-engine.js` ana sayfa temasını kalıcı olarak Karbon-Titanyum (`classic`) üzerinde sabitledi; tam ekran parçacık katmanı (`#theme-ambient-layer`) ve tam sayfa özel gün banner'ı devre dışı bırakılarak tüm görsel atmosfer `#telemetry-ribbon` içine taşındı.
  - `.telemetry-ribbon` altına canlı konum hava özeti şeridi (`#ribbon-weather-bar`: SVG hava ikonu, sıcaklık, WMO koşul metni, hissedilen/rüzgar/yağış/AQI ve özel gün etiketi) ile arka planda HiDPI 60fps Canvas 2D sahnesi (`RibbonAtmoStage`) eklendi: 3 katmanlı kar + salınım, eğik yağmur + alt çizgi sıçraması, paralaks çok loblu bulut, sis şeritleri, rüzgar akış çizgileri, güneş ışınları, titreşen yıldızlar + kayan yıldız ve özel gün kıvılcımları.
  - `.ribbon-atmo-scrim` ve yüksek kontrastlı metin/ikon katmanlaması ile tüm verilerin okunurluğu korundu; Ayarlar (`#theme-settings-card`) metinleri **Üst Başlık Atmosfer Motoru** olarak güncellendi.
- **`v91` (Ana Ekran Üst Bandı & Biyometri Matrisi Kompakt Ölçekleme):**
  - Üst başlık bandı (`.telemetry-ribbon`, `.ribbon-title`), **Günlük hazırlık** skoru (`58px` → `44px`), 25-çentikli bezel cetveli (`22px` → `16px`), yan özet sütunları ve **Biyometri** 2×2 matris hücreleri (`30px` → `24px` rakamlar, daha sıkı iç boşluklar) orantılı biçimde küçültülerek alt açılır panellerle uyumlu kompakt ölçeğe getirildi.
- **`v90` (Titanyum Kronometre: Ana Ekran Açılır Paneller & Koyu Hava Tema Kilidi):**
  - **Koyu Hava Tema Kilidi (`styles.css`):** `weather_night`, `weather_cloudy`, `weather_fog`, `weather_rain`, `weather_snow` ve `weather_wind` temaları Karbon-Titanyum nötr paletine (`#131412` / `#181916` / `#eceae2`) ve Alpin Kehribar (`#d4943a`) tek vurgusuna kilitlendi; akordeon dokunma odak çerçevesi (`:focus-visible`) yalnızca klavye navigasyonuna sınırlandı.
  - **Yürüyüş & Hava Saha Enstrümanı (`index.html`, `app.js`, `styles.css`):** İbreli kadran ve iç içe mavi/yeşil kutular kaldırılarak çerçevesiz anlık sıcaklık (`#weather-hero-temp`) + AQI okuması (`#aqi-dial-val`), 25-çentikli kalibre AQI cetveli (`#weather-aqi-ruler`), kutusuz editöryal giyim notu (`#evening-clothing-advice`), `1px` kıl çizgili 2×2/4×1 metrik matrisi (`#evening-weather-stats`), tek satır sakin en uygun pencere özeti (`#best-walk-slot-banner`) ve kıl çizgili yatay zaman şeridi (`.hourly-rail` / `.hour-col`) kuruldu.
  - **Bağışıklık Radarı & Detaylı Grafikler (`index.html`, `app.js`, `styles.css`):** Açılır panellerdeki iç kartlar kıl çizgili matrise ve alt çizgili sekmelere dönüştürüldü, bağışıklık kadranındaki `%--` değeri ibre altından ayrıldı ve seviye etiketleri cümle düzenine çekildi.
- **`v89` (`garmin-coach-engine v32` & `ai-insights-engine v9` — Uçtan Uca Garmin/Android Antrenman Bildirimleri & Hidrasyon Takibi):**
  - **Veritabanı & Arka Uç (`hydration_logs`, `ai-insights-engine v9`):** Kullanıcı bazlı RLS politikalarına sahip `public.hydration_logs` tablosu oluşturuldu (`20261204000001_hydration_logs.sql`); `ai-insights-engine` `nativeQuickAction` uç noktasına günlük toplam su miktarını dönen `kind: "add_water"` aksiyonu eklendi ve canlıya alındı.
  - **Başlık, Dinamik Emoji & 3 Bölümlü Gövde (`garmin-coach-engine`):** `Ali, Antrenman Raporun:` tekrarı kaldırılarak `{emoji} {Aktivite Adı}` formatına geçildi; Garmin saatlerde kutucuk (`□`) oluşmaması için yalnızca tek karakterli temel emojiler (`🚣`, `🏃`, `🚶`, `💪`, `🏊`, `⚡`) eşleştirildi (`getWorkoutEmoji`). Bildirim gövdesi `⏳ {süre} dk • ❤ {ort_nabız} bpm • 🔥 {kalori} kcal\n\n{1-2 cümle AI özeti}\n💧 ~{cups} bardak ({rehydMl} ml) su iç. {toparlanma}` düzenine geçirildi; Gemini promptu bileşik emoji kullanmayacak şekilde güncellendi.
  - **Native Android & Garmin Saat Butonları (`build-android-apk.yml`, `capacitor.config.json`):** `notif_accent`, `CHANNEL_WORKOUTS`, `LocalNotifications.iconColor` ve FCM `data.color` `#00E5FF` yapıldı; `GarminNotifHelper.showWorkoutReportNotification`, `GarminFirebaseMessagingService` `WORKOUT_REPORT` dalı ve `GarminNotifActionReceiver.ACTION_ADD_WATER` (`💧 250 ml Ekle` + `Detayları Gör`) eklendi.
  - **Ön Yüz & CI/CD (`app.js`, `deploy-edge-functions.yml`):** `app.js` `public.hydration_logs` tablosuna bağlandı (`addHydrationMl`, `refreshHydrationToday`, `renderRehydrationCard` içinde bugünkü toplam su + `+250 ml` butonu); Edge Function'ların otomatik dağıtımı için `.github/workflows/deploy-edge-functions.yml` eklendi.
- **`v88` (Sabah Hazırlık & Body Battery Çift Halka Renk Ayrıştırması):**
  - Dış Halka (Hazırlık — duruma duyarlı `#5ba87d` / `#d4943a` / `#d4783a` / `#cc584c`) ile İç Halka (Body Battery — soğuk mineral Çelik Mavisi `#5b9bd5`) net biçimde ayrıştırıldı; iç halka oku (`#ring-arrow-bb`), sol kenarlığı, nokta/değer rozeti ve `BB` etiketi `bbColor` ile birebir senkronize edildi.
  - Alt 4 bileşen çubuğu (`computeClientReadinessComponents`) halkalarla tutarlı mineral tonlara (`#5b9bd5`, `#8f88d6`, `#5ba87d`, `#d4943a`) güncellendi.
- **`v87` (Tüm Uygulama Titanyum Kronometre Yayılımı):**
  - `v86` Titanyum Kronometre tasarım dili (`#131412` Karbon-Titanyum / aydınlık `weather_sunny` temasında Mat Alüminyum `#f1f2ee`, tek **Alpin Kehribar `#d4943a`** vurgu, `Barlow Condensed` kronometre rakamları ve mineral `#5ba87d` / `#d4943a` / `#cc584c` semantik palet) uygulamanın kalan tüm sekmelerine (`#tab-body`, `#tab-health`, `#tab-workouts`, `#tab-weekly`, `#tab-archive`, `#tab-settings`), açılış (`#app-boot-splash`), giriş (`#auth-gate-overlay`), modallar, çekmeceler, `Chart.js` varsayılanlarına (`applyChartDesignDefaults`), `theme-engine.js`, `body-scale.js` ve `lab-reports.js` modüllerine yayıldı.
- **`v86` (Titanyum Kronometre — Özgün "Unslop" Tasarım Yenilemesi):**
  - Lacivert-slate kart yığını ve iç içe kartlar kaldırılarak **Karbon-Titanyum** palete (`#131412` / `#181916`, aydınlık `weather_sunny` temasında Mat Alüminyum `#f1f2ee`), tek **Alpin Kehribar (`#d4943a`)** vurgusuna ve `Barlow Condensed` + `IBM Plex Sans/Mono` tipografi ölçeğine geçildi.
  - Üst başlıkta selamlama yerine Türkçe tarih (`4 Aralık, Cuma` — `getDashboardDateTitle`) ve sağa yaslı senkron saati; altında çerçevesiz `58px` hazırlık skoru + **25-çentikli kalibre saat bezel cetveli (`#hero-readiness-ruler`)** eklendi.
  - 2×2 biyometri matrisi (`#home-vitals-strip`) ikon/sparkline/alt bar kalabalığından arındırılıp `1px` kıl çizgileriyle ayrılmış saf tipografik hücrelere indirildi; alt akordeonlar çerçevesiz çizgili bölümlere, orta `+` butonu ise `38px` kehribar donanım tuşuna dönüştürüldü.
- **`v85` (Üst Sağ Profil Menüsü & Alt Bar Antrenman Geçişi):**
  - Üst başlığın sağ köşesine baş harfli dairesel **Profil Avatarı** (`#btn-profile-menu`) eklendi; altında sporcu özeti (`Ad · Saat · Hazırlık`), **Raporlar** (`weekly`), **30G Arşiv** (`archive`), **Ayarlar** (`settings`) ve **Oturumu Kapat** yer alır (mobilde aşağıdan açılan Bottom Sheet, masaüstünde sağ üst Popover).
  - Üstteki mobil 3'lü çip şeridi (`.mobile-subtabs`) kaldırılarak dikey alan boşaltıldı; mobil alt barın (`.mobile-nav`) 5. öğesi `Ayarlar` yerine **`Antrenman`** (`data-tab="workouts"`) yapıldı.
- **`v84` (Ana Ekran Profesyonel UX & Enstrüman Yenilemesi):**
  - **Günlük Hazırlık Hero Kartı (`#home-readiness-hero`):** Ana ekranın en üstüne mevcut `readiness_score` verisini kullanan 100 üzerinden halka göstergeli, durum rozetli, tek satır deterministik koç kararlı ve özet çipli (`RHR`, `Stres`, `Toparlanma`/`BB Maks`) Hero kartı eklendi (`renderReadinessHero`).
  - **2×2 Sparkline Biyometri Kartları & Duruma Duyarlı Renkler (`#home-vitals-strip`):** Uyku, HRV, Body Battery ve Adım kutuları dar ekranda ferah 2×2 ızgaraya alındı; her kartın içine sıfır ek kütüphanesiz 7 günlük satır içi SVG trend çizgisi (`buildMiniSparklineSvg`), dünkü fark (`↑`/`↓`) ve tutarlı durum renkleri (`HRV Dengesiz` → amber vb.) eklendi.
  - **Adaptif Bağışıklık Radarı (`#immunity-radar-card`):** Risk `< %25` (`Güvende`) iken kadranı gizleyen kompakt güven şeridine iner, risk yükselince CSS `order: -1` ile otomatik üste çıkar; çift `%9` tekrarı ve ibre-yazı çakışması giderildi.
  - **Üst Başlık, Alt Bar & Hızlı Kısayollar:** Bildirim zili köşe rozetiyle kare simetriye getirildi, `.ribbon-meta-line` içine canlı son senkron zamanı (`#pill-sync-time`) eklendi, kapalı `Detaylı Analiz & Grafikler` kartına `.lab-quick-jump` kısayol şeridi ve mobil alt bara aktif sekme çizgisi + rafine `+` FAB stili + hafif `navigator.vibrate(8)` dokunsal tepkisi eklendi.
- **`garmin-coach-engine v31` + `garmin-token-refresh` (GitHub Actions Token Köprüsü & Güvenli Anahtar Kaydı):**
  - Garmin Personal API token endpoint'inin Supabase/Deno sunucularından gelen isteklerde `HTTP 500` döndürmesi üzerine 6 saatte bir çalışan `.github/workflows/garmin-token-refresh.yml` + `scripts/refresh_garmin_token.py` eklendi (`user_integrations.garmin_bearer_token` ve `garmin_bearer_expires_at` alanlarını 8 saatten az kaldığında otomatik tazeler).
  - `garmin-coach-engine` (`v31`) içine `saveGarminIntegration` sırasında token servisi `HTTP 500` döndürse bile yeni `GCDC_` anahtarını kaybetmeden `user_integrations`'a kaydeden güvenli kayıt akışı ve `onlyActivities` için 15 dakikalık token `500` soğuma koruması eklendi.
- **`garmin-coach-engine v30` (22 Saatlik Kalıcı DB Bearer Token Önbelleği & Token Retry/Teşhis):**
  - `user_integrations` tablosuna `garmin_bearer_token` ve `garmin_bearer_expires_at` kolonları eklendi (`add_garmin_bearer_cache_to_user_integrations` migration).
  - `exchangeGarminBearerToken` içine JWT `exp` ayrıştırma (`parseJwtExpMs`), RAM + veritabanı çift katmanlı 22 saatlik Bearer token önbelleği (HTTP 401'de zorunlu yenileme), `HTTP 5xx/429` için 4x backoff retry (`0/600/1400/2600 ms`) ve boş 500 yanıtları için `content-type` / `cf-ray` teşhis loglaması eklendi.
- **`v83` (Üst Başlık `.telemetry-ribbon` Sadeleştirmesi):**
  - 3 satırlık 9 kutulu üst başlık 2 satırlık çerçevesiz yapıya indirildi (~70px dikey alan kazancı): `Fenix 9 · Site, Ümraniye · 7°C (Hiss. 2°C)` tek satırda nokta ayırıcılı (`.ribbon-meta-line`) gösterilir, çelişen ikinci hava/tema kutusu (`Yağmurlu · 6°C`) ve gereksiz canlı saat kutusu kaldırıldı (`pill-date`, `pill-clock`, `pill-theme` DOM bağlamları gizli olarak korundu).
  - Sağ üst aksiyonlarda `↻` butonundaki parlak beyaz dolgu kaldırılarak tüm ikonlar sakin eşit ağırlığa getirildi; `⚠️ 1` ikaz butonundaki iç rozet çerçevesi kaldırıldı ve Çıkış butonu mobilden (`hide-sm`) kaldırılarak yanlışlıkla çıkış engellendi.
- **`v82` (Bütünsel Tasarımcı Taraması — Font, Grafit Renk Rampası, Grafik & Kadran Kalibrasyonu, Modal/Sheet Temizliği):**
  - **Tipografi (`index.html`, `styles.css`):** Google Fonts `Plus Jakarta Sans` + `JetBrains Mono` yerine İsviçre spor-tıp enstrümanı karakteri için `IBM Plex Sans` + `IBM Plex Mono` (`400/500/600`) yüklendi; tüm `font-weight: 800` bağırışları `600` seviyesine, tüm `text-transform: uppercase` etiketleri cümle düzenine indirildi (`app.js` dahil).
  - **Grafit-Mürekkep Nötr Rampa & Neon Temizliği (`styles.css`, `app.js`, `theme-engine.js`):** Lacivertimsi arka plan `#0b0d11` / `#12151c` mat grafit tonuna, tüm kalan `#00e5a3` / `rgba(0, 229, 163, ...)` vurguları sakin `#34c78a` (`--emerald`) / `#56a8f5` (`--cyan`) tonlarına çekildi. Birincil CTA butonları (`.btn-primary`, `.auth-submit`) koyu temada `#eef0f5` / `#0b0d11` ve `weather_sunny` aydınlık temada `#0f172a` / `#ffffff` oldu; `#app-boot-splash` ve `#auth-gate-overlay` üzerindeki radyal parlama/gradyanlar kaldırıldı.
  - **Grafikler & Kadranlar (`app.js`, `theme-engine.js`, `index.html`, `body-scale.js`):** Tüm `Chart.js` grafiklerine tema duyarlı `applyChartDesignDefaults()` eklendi (`IBM Plex Sans`, ince ızgara, düz mat tooltip, sıfır nokta gürültüsü). Bağışıklık 180°, AQI 180°, Sabah Hazırlık çift halkası ve Vücut metrik kadranları inceltilmiş yaylar, kalibrasyon çentik yayı ve sivrilen hassas ibrelerle yenilendi.
  - **Modallar, Bottom Sheet'ler & Banner'lar (`index.html`, `styles.css`, `app.js`, `body-scale.js`, `health-meds.js`, `lab-reports.js`, `theme-engine.js`):** Kalan arayüz emojileri ve dekoratif `AI`/`Hızlı`/`Aktif` etiketleri kaldırılıp tek-renk satır içi SVG ikonlara geçirildi; modal açılışına `180ms` ölçek + şeffaflık, bottom sheet'lere `260ms cubic-bezier(0.32, 0.72, 0, 1)` çekmece geçişi ve `prefers-reduced-motion` desteği eklendi.
- **`v81` (Raporlar `#tab-weekly`, Arşiv `#tab-archive` & Ayarlar `#tab-settings` Mat Enstrüman Yenilemesi):**
  - Son 3 sekme içindeki `.ai-insight-hero-card` yeşil gradyanı, `card-glow` parlamaları, arayüz emojileri ve teknik jargon sızıntıları (`Ayarlar!B2`, `GunlukVeriler`, `pg_cron`, `Upsert`, `Performance Dashboard`) temizlendi (`ai-insights.js`, `theme-engine.js` DOM metinleri dahil; cihaz yerel push bildirim başlıkları korundu).
  - Rapor mod çipleri, `.coach-block`, `.corridor-card`, `.yearly-month-card` mat yüzeylere, ayar satırları temiz ayırıcılara ve `:focus-visible` yeşil odak halkalarına geçirildi (`v77 → v81` tüm uygulama tam mat enstrüman diline hizalandı).
- **`v80` (Vücut `#tab-body` & Sağlık `#tab-health` Mat Enstrüman Yenilemesi):**
  - `#tab-body`, `#body-ai-modal` ve `#tab-health` içindeki emojiler kaldırılıp satır içi SVG ikonlara ve sade başlıklara geçildi (`body-scale.js`, `health-meds.js`, `lab-reports.js` DOM metinleri dahil; cihaz yerel bildirimleri ve `.ics` çıktısı korundu).
  - Mor AI yorum butonu (`.body-ai-trigger-btn`) ve gradyan tahlil kutusu (`.lab-ai-box`) kaldırılarak mat yüzey sistemine alındı; kart/çip dokunma tepkileri ve `weather_sunny` aydınlık tema kuralları eklendi.
- **`v79` (Antrenman & Kas `#tab-workouts` Mat Enstrüman & Kategori Nokta Sistemi):**
  - `#tab-workouts` (Liste + Detay) içindeki emojiler ve API uç adı sızdıran teknik alt etiketler (`/details`, `/exerciseSets`) kaldırılıp satır içi SVG ikonlar ile sadeleştirildi.
  - `#activity-filter-chips`, `#activity-mix-wrap` ve `#activity-list` satırları arasında renk noktalı (`.act-type-dot`) tek görsel dil kuruldu; neon `#00e5a3` vurguları sakin `#10b981` tonuna, `.coach-block` ve `.mini-box` blokları mat kenarlıklı yüzeylere geçirildi (aydınlık `weather_sunny` teması dahil).
- **`v78` (`unslop` + `emilkowalski/skills` Kurulumu, Ortak Kabuk & Global Yüzey + Hareket Yenilemesi):**
  - Çalışma alanına `.agents/skills/` altına ücretsiz açık kaynak `emilkowalski/skills` (`emil-design-eng`, `animate`, `apple-design` vb.) ve `heydamir/unslop` (`unslop`) kuruldu.
  - Arka plandaki çift radial neon parlama (`--bg-glow-1/2`) ve global `.card` cam efekti (`backdrop-filter: blur`) kaldırılarak mat yüzey sistemine (`#090c14` / `#111726`, aydınlık temada `#f3f5f8` / `#ffffff`) geçildi.
  - `.telemetry-ribbon` kutudan sade alt çizgili başlığa indirgendi; sahte yanıp sönen `Supabase Canlı` noktası kaldırıldı; `.sidebar`, `.telemetry-ribbon`, `.mobile-subtabs` ve `.mobile-nav` (ve `.mobile-nav-fab`) emojileri tek-renk satır içi SVG ikonlara geçirildi; `app.js` ve `theme-engine.js` kabuk metinleri temizlendi.
  - `emil-design-eng` doğrultusunda `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `<200ms` etkileşim/çekmece geçişleri, `:active` `scale(0.97)` dokunma geri bildirimi ve `prefers-reduced-motion` desteği eklendi.
- **`v77` (Açık Kaynak Tasarım Skill Kurulumu & Ana Ekran `#tab-dashboard` Mat Enstrüman Yenilemesi):**
  - Çalışma alanına Antigravity keşif yapısıyla uyumlu ücretsiz açık kaynak `.agents/skills/impeccable/` (`pbakaus/impeccable`) ve `.agents/skills/frontend-design/` (`anthropics/skills`) kuruldu.
  - Yalnızca `#tab-dashboard` içinde glassmorphism (`backdrop-filter: blur`), neon parlamalar ve kart içi gölgeler kaldırılarak mat enstrüman yüzeylerine (`#0d1321` / aydınlık temada `#ffffff`), tek-renk (`stroke="currentColor"`) satır içi SVG ikonlara ve sakin 3-tonlu biyometri paletine geçildi.
  - `#home-bars-card` kapalı durumunda ilk bakışta temel verileri gösteren tıklanabilir 4'lü `#home-vitals-strip` (`Uyku`, `HRV`, `Body Battery`, `Adım`) eklendi; `#evening-weather-card` kapalı başlığına anlık sıcaklık & en iyi saat özeti (`#weather-sum-inline`) eklendi.
  - Ortak kabuk (`.sidebar`, `.telemetry-ribbon`, `.mobile-nav`, `.mobile-subtabs`) ve diğer sekmeler ile tüm HTML `id` / JS olay işleyicileri %100 korundu.
- **`v76` (Kompakt Antrenman Başlık Butonları & Aktivite Dağılım Tekerleği):**
  - `#workouts-list-view` başlığındaki butonlar `.btn-xs` boyutunda (`+ Ekle` ve `⚡ Analiz`) tek satırda sağa alındı.
  - Başlığın altına SVG donut tabanlı `#activity-mix-wrap` aktivite dağılım tekerleği ve 2 sütunlu tıklanabilir oran listesi (`renderActivityMixWheel`) eklendi; dilim/satırlar ilgili aktiviteye filtreler, ortadaki değere basıldığında **`Seans %` ↔ `Süre %`** arasında geçiş yapar.
- **`v75` (`app.js` Aktivite Filtre Çipi `ReferenceError` Düzeltmesi):**
  - `renderActivityFilterChips()` içinde tanımsız olan `escJsAttr(key)` çağrısı kaldırılarak güvenli `data-filter="${escapeHtml(key)}"` + `this.dataset.filter` yapısına geçirildi; böylece Antrenman Geçmişi sekmesindeki çipler ve aktivite listesi hatasız render edilir hale getirildi.
- **`v74` (Mobil Alt Modül Sıralaması & Dinamik Aktivite Filtreleri):**
  - `.mobile-subtabs` içindeki çip sırası `🏋️ Antrenman` → `📊 Raporlar` → `🗂️ 30G Arşiv` olarak güncellendi.
  - `#tab-workouts` içindeki `#activity-filter-chips` başlıkları `state.activities` içindeki gerçek `activity_type` değerlerinden sayı ve ikonlarıyla (`Tümü`, `🏋️ Kuvvet`, `🚶 Yürüyüş`, `🚣 Kürek`, `🧘 Meditasyon` vb.) dinamik üretilir hale getirildi; liste ikon ve etiketleri de `getActivityTypeMeta` ile eşleştirildi.
- **`v73` (Bağışıklık Radarı Açılış Kadran Selamlaması):**
  - Uygulama ilk açıldığında `#immunity-needle`, `#immunity-dial-val` ve `#immunity-needle-dot` açılış ekranı (`hideBootSplash`) kalkarken `0% → %100 → güncel risk` değerine akıcı bir kadran selamlama (needle sweep) animasyonu yapar (`prefers-reduced-motion` uyumlu).
- **`v72` (Açılış Ekranı Animasyonlu Nabız Logosu):**
  - `#app-boot-splash` yükleme ekranındaki eski `GC` kutusu yerine `icon.svg` tabanlı yeni logo yerleştirildi; dışındaki zümrüt-camgöbeği gradyan çember döndürülüp ortadaki EKG nabız çizgisine akıcı nabız tarama animasyonu (`bootEcgSweep`) ve `@media (prefers-reduced-motion: reduce)` desteği eklendi.
- **`v71` (`ai-insights-engine v7`, `garmin-coach-engine v28`, `GarminCoach-Pro.apk` Bildirim Cilası):**
  - **Çift İsim & Çift Simge Düzeltmesi:** `ai-insights-engine` başlık oluşturucuda `firstName` zaten AI başlığında varsa tekrar eklenmeyecek koruma + kısa `summary_text` (`AI Özeti`) eklendi; Android `GarminNotifHelper.java` içinden sağ üstte ikinci kez logo çıkaran `setLargeIcon(...)` kaldırıldı ve `summaryText` etiketleri kısaltıldı.
- **`v71` (`ai-insights-engine v6`, `garmin-coach-engine v28`, `GarminCoach-Pro.apk` Native Zengin Bildirim + Firebase FCM):**
  - **Özel Uygulama İkonu & Bildirim Simgesi:** `build-android-apk.yml` içine `icon.svg` kaynağından Android `mipmap-*` launcher ikonları, adaptive foreground, renkli büyük bildirim logosu (`ic_notif_large`) ve şeffaf/beyaz durum çubuğu vektör simgesi (`ic_stat_garmincoach.xml`) üretimi eklendi; `capacitor.config.json` güncellendi.
  - **Firebase FCM (Data-Only) & Genişletilebilir Bildirimler (`BigTextStyle`):** `GarminFirebaseMessagingService` + `GarminNotifHelper` ile 4 bildirim kanalı (`ai_insights`, `medications`, `workouts_reports`, `reminders`) ve aşağı çekildiğinde tam metni gösteren `BigTextStyle` yapısı kuruldu; `ai-insights-engine` ve `garmin-coach-engine` data-only FCM gönderecek şekilde güncellendi.
  - **Uygulamayı Açmadan Bildirim Üzerinden İşaretleme:** `GarminNotifActionReceiver` + HMAC-SHA256 imzalı `nativeQuickAction` (`ai-insights-engine`) eklendi. Günlük AI Özeti bildiriminde **`👍 Faydalı` / `👎 Geliştirilmeli`**, İlaç Takibi bildirimlerinde (`GarminMedAlarmReceiver` + `GarminBootReceiver`) **`✅ Aldım` / `⏭ Atla`** butonları uygulama açılmadan arka planda çalışır. Ayarlar'a **`🔔 Test Bildirimi Gönder`** (`sendTestPush`) butonu eklendi.
- **`v70`:** Garmin Personal API'nin `trainingreadiness` ve `trainingstatus` uçlarını dışa açmaması (`HTTP 404`) nedeniyle tahmini değer gösteren `⏱️ Antrenmana Hazır Olma` satırı `#home-live-grid` içinden kaldırıldı (*Toparlanma & Sinir Sistemi* tekrar 5 bar).
- **`v69` (`garmin-coach-engine v26`):** `⏱️ Antrenmana Hazır Olma` barı yerel tahmin yerine doğrudan Garmin Connect'in `/metrics-service/metrics/trainingreadiness/{date}` endpoint'inden gelen gerçek `recoveryTime` (dakika) ve Training Readiness `score` verisini (`telemetry_extra.training_readiness`) esas alacak şekilde güncellendi; ölçüm zamanından (`timestamp`) bu yana geçen süre düşülerek kalan saat/dakika gösterilir (veri yoksa yerel formül yalnızca fallback olarak çalışır).
- **Backend Güvenlik Sıkılaştırma & Hata Düzeltmeleri (`garmin-coach-engine v25`, `ai-insights-engine v5`, `parse-scale-screenshot v6`, `parse-lab-report v8`):**
  - **Kimlik Doğrulama, CORS & Ağ Güvenliği:** Tüm 4 Edge Function dinamik origin doğrulayan `getCorsHeaders(req)` yapısına geçirildi; Gemini çağrıları `?key=` URL parametresi yerine `x-goog-api-key` başlığına ve `thinkingConfig: { thinkingBudget: 0 }` + `!p?.thought` filtresine taşındı. `garmin-coach-engine` üzerinde legacy parola hash atlama (`resolveLegacyAppAuth` / `bootstrapOwnerAuth`), `health`/`authStatus` PII ve anahtar sızıntısı kaldırıldı, `SUPABASE_ANON_KEY` fail-closed hale getirildi ve Garmin API URL'leri `isAllowedGarminBaseUrl` (`https://*.garmin.com`) ile sınırlandı.
  - **Zamanlayıcı Koruması (`verifyCronSecret`):** `garmin-coach-engine` ve `ai-insights-engine` `x-cron-secret` doğrulaması ve PII içermeyen özet dönüşü eklendi; `yeniAntrenmanKontrol` atomik `post_workout_notified_at` kilidine alındı. Vault gizli anahtarı, `verify_cron_secret` RPC ve `pg_cron` başlık güncellemesi için `supabase/migrations/20261201000000_security_cron_secret_and_notifications.sql` eklendi.
  - **Senkronizasyon & Ayrıştırma Düzeltmeleri:** Garmin HTTP 401 token yenileme+tekrar deneme, `telemetry_extra` koruyucu birleştirme, `MORNING_REPORT` `ai_insights_engine` kaynak çakışma kontrolü, hava önbelleğinde şehir eşleşme kontrolü, İstanbul saat dilimi (`toIstanbulDateStr`) düzeltmeleri, `logWorkout`/`upsertBiometric`/`update_settings` hata kontrolleri, `lab-reports` operatör (`<`/`>`) ve `ref_high` temizliği ile tartı zaman damgası `+03:00` düzeltmesi uygulandı.
- **`v68` (Uçtan Uca Denetim & Hata Giderme):**
  - **Oturum, Güvenlik & Çekirdek:** `sb.auth.onAuthStateChange` (`TOKEN_REFRESHED`) senkronizasyonu ve `getSession()` önceliği ile yenileme sonrası beklenmedik çıkış giderildi; `loadAllData`/`autoSyncGarminOnLaunch` çıkış yarış koruması, `escapeHtml` tek tırnak (`&#39;`) + `escJsAttr` XSS koruması, `showToast` zamanlayıcı temizliği ve `renderCorrelationMatrix` null koruması (`Number(null)=0` düzeltmesi) eklendi.
  - **v65–v67 Düzeltmeleri:** Kochler rotasyon & PR kartları `#workouts-list-view` içine taşındı; `"⚡ Bu Seansı Analiz Et"` seçili `activity_id`'yi gönderir hale getirildi; Leaflet haritası yalnızca detay görünümü açıkken başlatılıp önce `invalidateSize` sonra `fitBounds` çalıştırır hale getirildi; indoor aktivitelerde `activityElev` chart sızıntısı kapatıldı; `getIstanbulHour()`/`getIstanbulTodayIso()` saat dilimi düzeltmeleri, pull-to-refresh paralel yenileme + `touchcancel` + `GARMIN_GPS` koruması, `v67` toparlanma süresi edge-case düzeltmeleri ve Capacitor geri tuşu tüm modallara genişletildi.
  - **Modüller, CSS & SW:** `lab-reports.js` stale `overviewAi` önbellek temizliği, kategori sıfırlama, AI yarış kilidi (`aiLoadingTarget`) ve `NaN` koruması; `health-meds.js` `#lab-parse-overlay` iptal/hata handler izolasyonu, `PRN` saat validasyonu, `.ics` gece yarısı taşma düzeltmesi ve `toggleTaken` kilidi; `body-scale.js` `parsing` kilidi ve `{ error }` kontrolü; `ai-insights.js` bildirim tıklama filtresi; `theme-engine.js` çıkışta ayar sıfırlama ve `(0,0)` koordinat koruması; `styles.css` tanımsız değişkenler, `.toast` `z-index: 9800`, aydınlık tema kontrastı; `sw.js` offline `503` Response dönüşü.
- **`v67`:** `⌚ Güncel Biyometri & Kondisyon` (`#home-live-grid`) içindeki *Toparlanma & Sinir Sistemi* grubuna **⏱️ Antrenmana Hazır Olma** barı eklendi (son aktivite yükü, geçen süre ve güncel hazırlık/uyku puanına göre kalan toparlanma saatini hesaplar; tıklanınca `☀️ Günlük Rapor`'u açar).
- **`v66`:** Üst başlıktaki sağdaki hazırlık puanı hapı (`#pill-readiness`) kaldırılarak sıcaklık hapına (`#pill-weather`) gerçek + hissedilen sıcaklık (`4°C · Hiss. 1°C`) eklendi; `🌤️ Yürüyüş & AQI` akordeon başlığındaki saat ve sıcaklık çipleri kaldırıldı.
- **`v65` (`pg_cron jobid=6 → */2 * * * *`):**
  - `#tab-workouts` Master-Detail akışına geçirildi: varsayılan olarak sadece Antrenman Geçmişi listesi (`#workouts-list-view`), aktiviteye tıklanınca yalnızca o aktivitenin detayı (`#workouts-detail-view`) ve `← Antrenman Geçmişine Dön` butonu açılır.
  - Antrenman sonrası su/sıvı hedefi tekilleştirildi: `Seans Değerlendirmesi` satırındaki ek su metni kaldırıldı, `garmin-coach-engine` Gemini prompt'u ml/bardak tekrarı yapmayacak şekilde güncellendi ve `💧 Antrenman Sonrası Sıvı İhtiyacı` kartı tek kaynak (`rehyd_ml` / `%150` telafi, 250 ml bardak) olarak sabitlendi.
  - Pull-to-refresh (`onEnd`) akışına sessiz GPS kontrolü eklendi; manuel şehir seçili değilse ve konum 1 km'den fazla değiştiyse `havaVeKonumGuncelle` ile yeni şehir ve hava/AQI otomatik güncellenir.
  - `🛡️ Bağışıklık Radarı` (`#immunity-radar-card`) varsayılan kapalı akordeona dönüştürüldü (kapalıyken oran, gereklilik/aksiyon özeti ve 180° ibreli kadran görünür; açılınca 4'lü detay grid'i açılır).
  - `pg_cron` üzerindeki `garmin_workout_check` zamanlayıcısı `*/10 * * * *` yerine `*/2 * * * *` (2 dakikada bir) olarak sıkılaştırıldı.
- **`garmin-coach-engine v24` / `parse-scale-screenshot v5` / `parse-lab-report v7` / `ai-insights-engine v4`:** Google API'de `gemini-2.5-flash*` ve `gemini-2.0-flash` modellerinin `HTTP 404` dönmesi nedeniyle Huawei Sağlık tartı ekran görüntüsü ayrıştırma hatası giderildi; tüm 4 Edge Function aktif Gemini 3 Flash ailesine (`gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`) geçirildi ve yeniden dağıtıldı.
- **`v64`:** `🛡️ Bağışıklık Radarı` (`#immunity-radar-card`) akordeondan çıkarılıp her zaman açık karta dönüştürüldü; başlığın yanına 180 derecelik 4 renkli ibreli durum kadranı (`#immunity-needle`, `#immunity-dial-val`) eklendi.
- **`712a6d9` (`v63`):** Ana ekranın en üstüne varsayılan kapalı **`🛡️ Bağışıklık Radarı`** (`#immunity-radar-card`) akordeonu eklendi; 14G kişisel medyan bazları, tek-sistem yanlış alarm koruması, 2G süreklilik çarpanı ve 36 saatlik ağır antrenman yorgunluğu filtresiyle günlük hastalık risk yüzdesini hesaplar ve açıldığında 4 kart (`🌡️ Isı & Solunum`, `💓 Kalp & Otonom`, `🔋 Gece Onarım`, `🧭 Ayırıcı Karar`) sunar.
- **`617625d` (`v62`):** `🔬 Biyometri, Enerji & Akıllı Özet` karusel bölümü (`#lab-carousel-section`) varsayılan kapalı akordeona alındı (kapalıyken yalnızca başlık ve `13 Kart` rozeti görünür; üstteki 12 bar satırından biri tıklandığında otomatik açılıp ilgili slayta gider).
- **`258ee29` (`v61`):** `🌤️ Yürüyüş & AQI` akordeonu açıldığında üstteki saat/sıcaklık çipleri (`.weather-acc-chips`) ve yatay AQI barı (`.weather-aqi-bar-row`) gizlenerek açık görünümde tekrar kaldırıldı.
- **`acdd0bf` (`v60`):** Hava & AQI akordeonu başlığı `🌤️ Yürüyüş & AQI` olarak yenilendi; kapalı halinde başlık + saat/sıcaklık çipleri ve 4 renkli yatay AQI barı (`#weather-sum-aqi-marker`) gösterilir hale getirildi.
- **`bd4f6bf` (`v59` / `garmin-coach-engine v23`):** Hava/AQI saatlik şeridi şimdi + 5 saat ileri (toplam 6 saat, gece yarısında yarının ilk saatlerine taşan ve dar ekranda yatay kaydırılabilen) yapıya geçirildi; `Aktif Pencere` kutusu kaldırılarak `Gün Doğumu / Batımı` birleştirildi ve 4. KPI kutusuna `💧 Nem / ☀️ UV İndeksi` eklendi.
- **`v58` (`garmin-coach-engine v22`):** Hava & AQI bölümü (`#evening-weather-card`) tüm günü (`00:00–23:00`) kapsayan varsayılan kapalı akordeona dönüştürüldü (kapalı halde yalnızca güncel saat, sıcaklık ve AQI görünür); saatlik şerit yalnızca mevcut saatten `23:00`'e kadar ileriye doğru akacak şekilde filtrelendi, mevcut saat `.is-current` camgöbeği çerçeveli, en uygun Altın Saat `.best` altın vurgulu yapıldı.
- **`c78ec76` (`v57`):** `#tab-dashboard` bölüm sırası güncellendi (`#evening-weather-card` üstte, 13 slaytlı `#lab-carousel-section` altta); `⌚ Güncel Biyometri & Kondisyon` (`#home-bars-card`) varsayılan kapalı akordeona dönüştürüldü (kapalı halde yalnızca başlık ve `☀️ Günlük Rapor →` butonu görünür).
- **`v56` (`garmin-coach-engine v21`):** `⚡ Bugün (Anlık)` barının altına `🪜 Çıkılan Kat` satırı eklendi (tıklanınca `⚡ Hareket` slaytında `🪜 Kat & Tırmanış` 14G grafiğini açar); `🧘 Stres` slaytına `7G Dağılım` yığınlı bar görünümü (+ `dailyStress` hazır olduğunda `Canlı`), `🏆 Dayanıklılık` slaytına aktivite katkı dağılımı, `🧬 Sağlık Yaşı` slaytına Garmin'in tüm gerçek alt bileşenleri (`vigorous_minutes`, `body_fat_value`, `potential_age`) eklendi.
- **`954d267` (`v55`):** `#lab-carousel-section` 13 slayta çıkarıldı (😴 Uyku, 💗 HRV, 🫀 Nabız, 🔋 Body Battery, 🧘 Stres, 🏃 VO₂ Maks, 🏆 Dayanıklılık, 🧬 Sağlık Yaşı, 🫁 Solunum & SpO₂, ⚡ Hareket Bugün/Dün, 📈 Trend Lab, 🧠 Akıllı Özet, 🔗 Vücut Tepkileri); `#home-live-grid` içindeki tüm bar satırlarına 1'e 1 slayt yönlendirmesi + pulse vurgu + `›` ipucu eklendi, İngilizce etiketler Türkçeleştirildi ve `fitness_age_detail` anahtar hatası giderildi.
- **`942fa38` (`v54`):** Gemini `thinkingBudget: 0` & model güncellemesi, `maxOutputTokens` sınırları, `garminBearerCache`, `onlyActivities` modu, ön yüz açılış tekilleştirme ve 4 Edge Function dağıtımı.
- **`f08a90c` (`v53`):** AQI kadranı sağına sıkıştırılmış `Giyim Tavsiyesi` kutusu ve mobil düzeni.
- **`bc44a5b` (`v52`):** `⚡ Bugün (Anlık)` adım/kalori barı, `VO₂ Maks` & `Dayanıklılık Puanı` geriye dönük doldurma + uygulama açılışında otomatik güncelleme.
- **`81c407c` (`v51`):** Ana ekranda alt alta dizilen gruplu ilerleme barları.
- **`98f6c61` (`v50`):** Canlı Ana Ekran (`#tab-dashboard`) ile `Günlük / Haftalık / Aylık / Yıllık` Raporlar (`#tab-weekly`) ayrımı.
- **`9580c69` (`v49`):** İlaç yönetme modalında mobil yatay taşma düzeltmesi.
- **`7d0de23` (`v48`):** Tek seferlik Vücut Kompozisyonu YZ Yorumu modalı ve bildirimlere kayıt.
