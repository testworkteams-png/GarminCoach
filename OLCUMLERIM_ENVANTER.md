# Ölçümlerim · 15 ekranın özellik envanteri

21 Aralık 2026 · Sahip betası v459 · Uygulama kaynağı b76c615 · Test ve devir fac0f07

**Karar önerisi** — 15 ekranlı pencereyi kaldırmadan önce kayıt işlemlerini bağımsızlaştır, sonra eskiye giden altı doğrudan yolu ve dokuz grafik bağlantısını değiştir. Her ekranın altında ayrı bir kabul testi var. Hiçbir ekran bugün bütün işlevleriyle emekliye ayrılmaya hazır görünmüyor.

Bu çalışma iki arayüzün birlikte bulunduğu beta kodunu karşılaştırır. Önceki Chrome saha kontrolü yönlendirmeleri ve enerji dökümünü doğruladı. Bu rapordaki diğer karşılaştırmalar statik kod incelemesidir. Eşikler mevcut yazılım davranışını tarif eder. Doğrulukları veya tıbbi uygunlukları değerlendirilmedi.

## Sonuç

71 işlev grubu var. Her satır tek durum alır. Bir satır birden fazla alan içerebilir. Sayılar iş yükü veya tamamlanma yüzdesi değildir.

- **15 Bağımlı** — Kritik bir işlem, görünüm veya giriş hâlâ eski pencereyi kullanıyor.
- **18 Eksik** — Yeni ölçüm akışında eşdeğer işlev bulunamadı.
- **27 Kısmi** — Bazı alanlar başka yerde, farklı dönemde veya farklı hesapla sunuluyor.
- **11 Var** — Yeni arayüz aynı temel işi eski pencereyi açmadan yapabiliyor. Ortak hesaplama ve sonuç bileşenleri korunmalı.

## Hangi giriş nereye gidiyor?

- **Haftalık grafik açan 9 satır** — Uyku, HRV, Dinlenik Nabız, Solunum ve Pulse Ox, Bugün, Vital Enerji, Stres, Tansiyon, EKG. Hepsinin grafiğindeki son ayrıntı düğmesi yine eski pencereye gider. Solunumun tek başına gösterilmesi aynı girişin alternatifidir.
- **Doğrudan eskiye giden 6 satır** — Gün İçi Nabız → Nabız, Çıkılan Kat → Hareket/Kat, Dünün Kapanışı → Hareket/Adım, VO₂ Maks, Dayanıklılık ve Sağlık Yaşı → kendi analizleri. İki nabız satırı bir ekran, üç hareket satırı bir ekran paylaşır.
- **Listede ayrı satırı olmayan 3 analiz** — Trend Lab, Akıllı Özet, Vücut Tepkileri. Böylece listedeki 15 satır yalnızca 12 eski konuya karşılık gelir.
- **Girişler farklı** — Kartlar özet, gün seçimi, önceki günlerle fark, sabitleme ve grafik sunar. Tansiyon/EKG kartları doğrudan Sağlık’a gider. Tümü grafiğinden geri listeye, kart grafiğinden özete, Sağlık grafiğinden ilgili güne dönülür. Adımın ayrı Sağlık ayrıntısı yok. Eski ayrıntı bağlantısında seçilen tarih yalnızca uygun uyku gecesine açıkça aktarılıyor.
- **Karşılaştırma** — HRV ↔ dinlenik nabız, enerji ↔ stres, oksijen ↔ solunum, uyku → HRV, adım → uyku, tansiyon ve EKG → dinlenik nabız. İkincil veri yoksa bazı çiftler değişebilir. Ortak gün imleci korunmalı. Karşılaştırma sırasında gün ayrıntıları gizlenir.
- **Dönem** — Haftalık grafik İstanbul takviminde 7 gün. Eski gün seçilirse dönem o gün biter. Tansiyon/EKG grafiği uygun son kayda gidebilir. HRV, dinlenik nabız, solunum ve oksijen için önceki 28 günde en az 7 kayıtla ortadaki %50 gösterilir. Bu alan cihazın baz veya uyarı sınırı değildir. Eski grafiklerin çoğu takvim yerine son N kaydı alır.

Kaynaklar — app.js 1703–2150, 2774–2819, 3019–3069 · fresh.js 453–807 · fresh-health.js 71–95, 453–497 · fresh.css 316–344.

## Ekran bazında karar tablosu

Sıra tüm yetenekleri açık cihaz içindir. Kimlik, HTML data-slide değeridir. Son sütun önerilen hedeftir.

| Sıra | Ekran | Kimlik | Bağımlı | Eksik | Kısmi | Var | Hedef |
|---|---|---:|---:|---:|---:|---:|---|
| 1 | [Uyku](#ekran-1) | 0 | 0 | 2 | 5 | 1 | Sağlık → Uyku |
| 2 | [HRV](#ekran-2) | 1 | 0 | 2 | 1 | 1 | Sağlık → HRV |
| 3 | [Nabız](#ekran-3) | 2 | 1 | 0 | 2 | 1 | Kalp sağlığı → Nabız |
| 4 | [Vital Enerji](#ekran-4) | 3 | 1 | 1 | 0 | 3 | Vital Enerji |
| 5 | [Stres](#ekran-5) | 4 | 1 | 1 | 2 | 0 | Stres |
| 6 | [VO₂ Maks](#ekran-6) | 5 | 1 | 1 | 1 | 0 | Spor → Kondisyon |
| 7 | [Dayanıklılık](#ekran-7) | 6 | 1 | 2 | 1 | 0 | Spor → Dayanıklılık |
| 8 | [Sağlık Yaşı](#ekran-8) | 7 | 1 | 2 | 0 | 0 | Sağlık → Sağlık Yaşı |
| 9 | [Solunum ve SpO₂](#ekran-9) | 8 | 1 | 0 | 1 | 1 | Sağlık → Oksijen ve solunum |
| 10 | [Tansiyon](#ekran-10) | 13 | 3 | 1 | 5 | 2 | Kalp sağlığı → Tansiyon |
| 11 | [EKG ve ritim](#ekran-11) | 14 | 3 | 2 | 1 | 1 | Kalp sağlığı → EKG |
| 12 | [Hareket ve metabolizma](#ekran-12) | 9 | 2 | 1 | 1 | 1 | Hareket |
| 13 | [Trend Lab](#ekran-13) | 10 | 0 | 1 | 2 | 0 | Karşılaştır |
| 14 | [Akıllı Özet](#ekran-14) | 11 | 0 | 0 | 3 | 0 | Bugün ve son seans |
| 15 | [Vücut Tepkileri](#ekran-15) | 12 | 0 | 2 | 2 | 0 | Kişisel bulgular |

<a id="ekran-1"></a>

## 1. Uyku

Kaynak — index.html 758 · app.js 1265–1286, 4321–4598 · fresh-health.js 131–151, 180–187, 206–237 · fresh.js 390–452

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Kayıtlı gecelerde ileri/geri, sınırda durma, seçili tarih | Sağlık → Uyku geçmişi 7/30/90 gün, tarih seçici ve haftalık imleç var. Önceki/sonraki kayıt kısayolu eksik. |
| **Kısmi** | Puan kadranı, sözel seviye, tahmin işareti, toplam uyku, yatış ve kalkış | Puan, süre, saat aralığı ve Sağlık’ta tahmin bilgisi var. Sözel seviye ve tahmin ibaresini tüm girişlerde tutarlı göster. |
| **Eksik** | Süre hedefi yüzdesi, derin + REM payı, yatış saati standart sapması | 7,5 saatlik eski hedef ve yatakta geçirilen süreye göre kalite oranı yok. Rutin, son 7 kayıt içinde en az 3 yatıştan hesaplanıyor. Yeni ortalama yatış, sapmanın karşılığı değil. |
| **Var** | Derin, hafif, REM ve uyanıklık süreleri, dağılım, saatli evreler | Haftalık yığılmış grafik, Sağlık’ta evre listesi ve saatli gece imleci var. Saat dizisi yoksa süre ve bildirilen aralık korunuyor. |
| **Kısmi** | Yatakta toplam, açılır evre yüzdeleri ve referans aralıkları | Eski toplam evrelerin toplamı, Sağlık’ta bitiş eksi başlangıç. Eski yüzde paydası uyku evrelerinde uyunan süre, uyanıklıkta yatakta süre. Eski kodun derin %13–23, REM %20–25, hafif %45–55, uyanık %0–15 işaretleri yeni sayfada yok. |
| **Kısmi** | Seçili geceden geriye 7 kayıt, ortalama, hedef çizgisi ve hedefi geçen geceler | Yeni grafik 7 takvim günü. Sağlık’ta hafta içi/sonu, ortalama yatış ve uyanış var. Hedef çizgisi ve seçili haftanın kapsamı eksik. |
| **Kısmi** | Haftalık net uyku borcu ve en geç yatış önerisi | Radar borcu özetliyor. Eski hesap en yeni 7 satırda geçerli gecelerin hedef farklarını toplayıp sıfırda sınırlıyor. 2 ve 4 saat sınırlarına bağlı üç yatış zamanı var. Tarih değişince eski hesap bugünde kalıyor. |
| **Eksik** | Cihazın gece geri bildirimi ve içgörü metninin Türkçe karşılığı | Seçili geceye bağlı feedback ve insight metnini taşı. Yeni adım–uyku bulgusu farklı bir analiz. |

**Kabul testi** — Eksik geceli bir haftada geçmiş bir geceyi aç. Tarihin, evrelerin ve haftalık hesapların dayandığı aralık görünür olmalı.

<a id="ekran-2"></a>

## 2. HRV

Kaynak — index.html 789 · app.js 4599–4739 · fresh.js 453–489, 555–559 · fresh-health.js 169–178, 238–257

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Var** | Gece ortalaması ve 5 dakikalık tepe | Haftalık grafikte ikisi de var. Sağlık’ta önceki geceye göre uyku, HRV ve nabız farkı ile uykuya geçiş de var. |
| **Kısmi** | Durum, 7 günlük ortalama ve fark | Tümü satırında durum ve baz, grafikte hafta ortalaması var. Eski cihaz haftalık ortalamasını, yoksa 7 kayıt ortalamasını kullanıyor. Yeni ekrandaki önceki günler ortalamasının paydası farklı. |
| **Eksik** | Düşük, sınırda, dengeli ve yüksek bantları, güncel işaretçi ve alt sınıra uzaklık | Cihazın HRV bazları ve ayar eşikleriyle hesaplanan ölçeği koru. Grafikteki geçmiş çeyrekler başka bir referans. |
| **Eksik** | Gece 5 dakika dalgası ve 14 kayıtlık gece HRV ile haftalık ortalama eğrileri | Tepe tek değer. İki zaman serisi ve aralarında geçiş yeni ayrıntıda yok. |

**Kabul testi** — Aynı geceyi 5 dakikalık dizi varken ve yalnız ortalama varken aç. Cihaz bazını geçmiş dağılımıyla karıştırma.

<a id="ekran-3"></a>

## 3. Nabız

Kaynak — index.html 814 · app.js 4740–4888 · fresh-health.js 164–188, 304–306 · fresh.js 475–488

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Var** | Dinlenik nabız ve günlük en düşük/en yüksek | Grafik ayrıntısı min/maks ve tahmin bilgisini veriyor. Sağlık’ta uyku nabzı ve kaynak da var. |
| **Kısmi** | Kişisel baz, baz farkı, 7 günlük ortalama ve uyarı eşiği | Geçmiş dağılımı ve ortalama var. Ayarlı baz çizgisi, farkı ve uyarı sınırı birlikte eksik. |
| **Bağımlı** | Canlı 2 dakika modu, saat ekseni ve ölçüm noktaları | Gün İçi Nabız doğrudan eski pencereye gidiyor. Seri yoksa eski seçim 14G RHR’ye düşüyor. |
| **Kısmi** | 14G RHR, baz çizgisi, gün içi seri yoksa günlük min/maks çizgileri | Sağlık’ta 7/30/90 günlük trend ve gece listesi var. Ayrıntı bağlantısı eski moda gidiyor. 14 kayıtlık çoklu görünümü taşı. |

**Kabul testi** — Gün İçi → Dinlenik → Gün İçi sırasını tekrarla. Saatli seri gelmeyince ölçülmüş min/maks ve tahmini dinlenik ibaresini kontrol et.

<a id="ekran-4"></a>

## 4. Vital Enerji

Kaynak — index.html 838 · app.js 4154–4182, 4890–5035 · fresh.js 542–546, 667–675, 775–784 · fresh-health.js 190–205

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Var** | Kalan pil, toplam şarj, harcanan, uyanış, en düşük/yüksek ve uykuda şarj | v459 aynı dökümü kart, grafik, Sağlık ve eski analizde kullanıyor. Güncel ölçüm yoksa dökümde kalan pil boş. Sağlık üst göstergesinde tepeye geri dönüşü ayrıca etiketle. Haftalık nokta gerektiğinde tepeyi kullanıyor. |
| **Var** | Harcama, şarj ve diğer olayların adı, başlangıç saati, süresi ve işaretli puanı | Kaynağı açıklanmayan puan ve toplamı aşan kayıt uyarısı var. Bildirilmeyen neden üretilmiyor. |
| **Var** | Cihaz yorumu, ayrıca antrenman etkisi, stres, hareket payı, aktif dakika ve adım | Gün özeti ve Sağlık → Stresi incele var. Bağlam verilerini olay puanlarına tekrar ekleme. |
| **Bağımlı** | Bugün saatli enerji eğrisi | Gün içi enerji düğmesi eski pencereyi açıyor. Günlük aralık çubuğu saatli değişimi göstermiyor. |
| **Eksik** | 14 kayıtlık sabah maksimumu ile şarj karşılaştırması | Yeni 7 günlük grafikte nokta son değer, çubuk günlük aralık. Eski gece şarjı etiketli seri body_battery_charged alanını okuyor. Uyku şarjından ayrı adlandır. |

**Kabul testi** — Şarj ve harcama toplamlarıyla olayları karşılaştır. Sıfır, eksik toplam, olay olmayan gün ve geçmiş gün seçimini ayrı dene.

<a id="ekran-5"></a>

## 5. Stres

Kaynak — index.html 861 · app.js 5036–5235 · fresh-health.js 257–303 · fresh.js 467–475

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Günlük ortalama ve seviye, gece ortalaması ve eşik, maksimum ve cihaz nitelemesi | Yeni hafta ve gün ayrıntısında ortalama, gece, dinlenme, yüksek stres var. Maksimum, niteleme ve gece sınırı birlikte yok. Eski ve Ufuk sınıfları farklı. |
| **Kısmi** | Dinlenme, düşük, orta, yüksek ve aktivite payları ile açıklama | Ufuk Sağlık dört süre sınıfı kullanıyor. Bunlar yoksa son 14 kaydın günlük ortalamalarını grupluyor. Aktiviteyi ve dağılımın zaman tabanını ayrı göster. |
| **Bağımlı** | Canlı saatli stres serisi ve veri yokken gizlenen seçenek | Stres ayrıntıları eski ekranı açıyor. Yeni haftalık sütun rengi günün ortalaması. |
| **Eksik** | 7 günlük beş sınıflı yığılmış dağılım ve 14 kayıtlık günlük/gece eğrileri | İki görünümü ve boş günleri koru. Enerjiyle karşılaştırma bu iki seriyi sağlamıyor. |

**Kabul testi** — Aynı günün süre tabanlı dağılımını, etkinlik payını ve yalnız günlük ortalama bulunan cihazı karşılaştır.

<a id="ekran-6"></a>

## 6. VO₂ Maks

Kaynak — index.html 893 · app.js 5236–5341 · fresh-sport.js 340–365

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Bağımlı** | Son geçerli değer, tarih, birim, saat/Garmin MaxMet kaynağı ve seviye | Tümü doğrudan eski analize bağlı. Spor → Kondisyon bölümünde son kayıt, önceki fark ve aynı gün dinlenik nabız var. |
| **Eksik** | Beş seviyeli ölçek, işaretçi, üst kategoriye kalan fark | Eski yaş grubu başlığına rağmen eşikler 35, 42, 47 ve 52 olarak sabit. Yaşa göre hesap yapıldığı izlenimini taşıma. |
| **Kısmi** | Son uygun kardiyoda aerobik verimlilik ve 30 kayıtlık VO₂ grafiği | Spor bölümünde yetkiye göre 7 veya 30/90 gün, ilk–son ve tarihli liste var. Eski filtre 500 m, 300 saniye ve 50 bpm üstünü arıyor. Seans adı, metre/dakika/nabız oranı ve eğriyi bağla. |

**Kabul testi** — Son ölçüm bugünden eski olduğunda gününü ve aynı tahminin sonraki günlere taşınabileceği açıklamasını doğrula.

<a id="ekran-7"></a>

## 7. Dayanıklılık

Kaynak — index.html 912 · app.js 5342–5530 · fresh-sport.js 305–366

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Bağımlı** | Son puan ve tarih, beş kademe, cihaz sınırları veya sırasıyla 5100, 5800, 6600, 7500 varsayılanları, üst kademeye kalan puan | Tümü kısa puan ve sınıf gösteriyor. Bağımsız ayrıntı ve ölçek yok. |
| **Kısmi** | 14 günlük seans sayısı, kilometre, dakika ve pozitif aerobik antrenman etkisi ortalaması | Spor bölümlerinde seans verileri var. Aynı dönem ve filtreyle dayanıklılık özeti yok. |
| **Eksik** | Spor türü katkı çubukları ve kaynak açıklaması | Önce cihaz katkıları. Yoksa son 30 gün veya kayıtlı seanslarda yük, yük yoksa süre ağırlığı. Bu ayrımı koru. |
| **Eksik** | 30 kayıtlık puan trendi | Yeni grafiği yok. Başlıkta geçen akut/kronik yük oranı bu kartta ayrıca çizilmiyor. Ayrı performans hesabını çift sayma. |

**Kabul testi** — Cihaz sınırları sıralı, bozuk ve eksik olduğunda kaynak hâlâ anlaşılmalı. Gerçek ve türetilen spor katkılarını ayır.

<a id="ekran-8"></a>

## 8. Sağlık Yaşı

Kaynak — index.html 931 · app.js 5531–5700 · fresh-health.js 342–385

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Bağımlı** | Gerçek yaş, sağlık yaşı, yönlü fark, erişilebilir hedef ve kalan potansiyel | Tümü özeti var. Tam üçlü ve hedef yalnız eski ayrıntıda. |
| **Eksik** | Yoğun gün ortalaması, haftalık yoğun dakika, dinlenik nabız, varsa yağ oranı ve VKİ | Her etkenin mevcut değeri, hedefi, ilerlemesi ve cihazın bildirdiği yaş potansiyeli gerekiyor. Yoğun dakika yoksa 7 kayıtlık yoğunluk hesabını ayrı etiketle. |
| **Eksik** | 30 kayıtlık yaş eğrisi | Vücut analizinde bazı girdiler var. Ayrı sağlık yaşı trendi yok. |

**Kabul testi** — Doğum yılı, hedef yaş, yağ yüzdesi ve VKİ eksiklerini ayrı dene. Sağlık yaşıyla tartının metabolik yaşını karıştırma.

<a id="ekran-9"></a>

## 9. Solunum ve SpO₂

Kaynak — index.html 949 · app.js 5701–5849 · fresh.js 474–481, 550–559, 628–635 · fresh-health.js 179–180, 238–260

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Var** | Ortalama ve en düşük oksijen, gece ve gündüz solunum ortalamaları, cilt sıcaklığı sapması | Haftalık grafik, solunum alternatifi ve önceki gün farkları var. Sağlık’ta ayrıca sıcaklık ayrıntısı var. |
| **Kısmi** | Son geçerli ölçüm tarihi, oksijen durumu, oksijen ve solunum eşikleri, gündüz min/maks ve son ölçüm | Liste özetliyor. Güncel olmayan değerin tarihini, eşikleri ve gündüz aralığını yeni ayrıntıda tamamla. |
| **Bağımlı** | 14 kayıtlık oksijen ve gece solunumu grafiği, solunum yoksa minimum oksijen ve eşik çizgisi | Ayrıntı eski pencereye bağlı. Yeni aralık çubuğu ve ortak imleç 7 günlük. Tek sensörle Sağlık ve grafik aynı ölçümü seçmeli. |

**Kabul testi** — Yalnız oksijen, yalnız solunum, ikisi birlikte ve farklı günlerde sıcaklık ölçümü bulunan örnekleri dene.

<a id="ekran-10"></a>

## 10. Tansiyon

Kaynak — index.html 968 · cardio-bp-ecg.js 240–901, 1168–1238, 1510–1905, 2393–2405 · bp-screen.js 49–195 · bp-doctor-report.js 69–280, 858–965 · fresh-health.js 304–341, 489–497

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Son ölçüm, tarih/saat, sınıf, cihaz, nabız veya neden yok, büyük−küçük farkı ve not | Sağlık listesinde tarih, saat, sınıf, cihaz ve nabız var. Basınç farkı, not ve eksik nabız açıklaması tam değil. |
| **Kısmi** | Elle ekle, zaman, büyük/küçük, isteğe bağlı nabız ve not, doğrula/kaydet/vazgeç | Hızlı Ekle temel alanları sağlıyor. Not alanı eski formda. Dönüş, hata, doğrulama ve tekrar kayıt korumasını eşleştir. |
| **Bağımlı** | PNG/JPEG/WebP içe aktarma, uzun görüntü parçaları, tarama, fotoğraf zamanı, tarih/saat ve değer düzeltme, eksik/tekrar filtresi, satır seçme/atlama, onay ve yeniden deneme | Hızlı Ekle ve paylaşma mevcut. Dosya girdisi bp-shot-input ve sonuçtan ölçümlere dönüş eski pencereye bağlı. |
| **Kısmi** | 30/90 gün ve tümü, varsayılan 90, son ölçüme göre dönem, az kayıtta son 30 ölçüme geçiş | Tansiyon sayfasında 7/30/90 gün ortalamaları, sınıf, sabah/akşam ve en fazla 30 satır var. Tümü ve gerçek grafik dönemini açıkça belirt. |
| **Eksik** | Aynı cihaz/marka için ardışık en çok 30 dakika aralıklı ölçümleri oturuma dönüştüren grafik | Yeni grafik günün son ölçümünü, ayrıntıda günün tüm kayıtlarını veriyor. Oturum ortalaması, alt/üst uçlar, 80/90/120/140 referans çizgileri, cihaz renkleri, açıklama ve dokununca saat, sayı, min/maks, ortalama nabız, cihaz eksik. |
| **Kısmi** | 30 gün ve önceki 30 gün farkı, 90 günlük büyük/küçük baskınlığı, yüksek ölçüm sayısı, gece ve sabah/akşam alışkanlığı | Yeni sayfa dönem ortalaması, sayılar, bazı örüntüler ve öneriler sunuyor. Eski dönem kıyasını, gece dağılımını ve tüm bulguları erişilebilir kıl. |
| **Var** | Saat ile kol cihazı kıyası | Yeni Tansiyon sayfası aynı bpInsights içinden cihaz bulgusunu kullanıyor. ±30 dakikada en az iki eşleşme, yoksa her cihazda en az üç kayıtla ortalamalar kullanılıyor. İki fark da en çok 5 mmHg ise eski kod uyumlu gösteriyor. |
| **Kısmi** | Oturum bazında uyku, antrenman, dinlenik nabız, HRV, stres, düzenli ilaç kayıtlarıyla karşılaştırma | Yeni sayfada öne çıkan sonuç ve bazı eylemler var. Uyku süresi 6 saat altı ve 7 saat üstü veya eşiti olarak, nabız/HRV/stres kişisel medyana göre ayrılıyor. Her grupta en az 4 oturum, grup sayıları, birikim, desteklenmeyen kaynaklar ve tüm sonuçları taşı. Kayıt yokluğunu ilaç alınmadı diye yorumlama. |
| **Bağımlı** | 7 günlük sabah/akşam planı, başlat, 14 hücre, hatırlatmalar, ölçüm rehberi, bitir/kapat | Sağlık’ta bugünkü sayılar var. Plan düğmesi eski lab-bp-doctor alanına gidiyor. Gece yarısı sonrası 04.00 öncesinin önceki akşama yazılmasını koru. |
| **Var** | Plan, 7/30/90 gün ve tümü için cihaz seçimi, doktor raporu, PDF önizleme ve paylaşma | Sağlık’tan dönem seçiciye doğrudan yol var. Plan içinden ve uygulama dışından dönüşü ayrıca sına. |
| **Bağımlı** | Son 15 kayıtta cihaz, değer, sınıf, saat, nabız, not ve onaylı silme | Sağlık gün başlıklı tüm liste ve cihaz filtresi sunuyor. Eski satırdaki silme ve not görünümünü koru. Liste filtresinin grafiği de filtrelediğini varsayma. |

**Kabul testi** — Sentetik hesapta aynı gün saat ve manşet, aynı cihazda 30 dakika sınırı, notlu manuel giriş, görsel inceleme, silme, plan bildirimi ve PDF’yi eski pencere olmadan sına.

<a id="ekran-11"></a>

## 11. EKG ve ritim

Kaynak — index.html 1012 · cardio-bp-ecg.js 904–1077, 1180–1289, 1390–1406, 1934–2419 · app.js 9360–9385 · fresh-health.js 304–311

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Son kayıt, zaman, sınıf, nabız, kaynak, semptom, PR/QRS/QTc, yapay zekâ özeti veya not | Yeni Sağlık listesi ve açılan sonuç sayfasında bilgiler var. Son kaydı öne çıkaran bütünleşik görünüm ve boş durumda ekleme yolları korunmalı. |
| **Bağımlı** | PDF veya görsel seçimi, paylaşılan dosya, okuma durumu, hata, yeniden deneme, manuel ve sonuçtan grafiğe dönüş | Hızlı Ekle mevcut. ecg-file-input eski ekranın içinde. Sonuç panelinin manuel ve grafik eylemleri eski rotayı açıyor. |
| **Bağımlı** | Elle kayıt, zaman, sinüs/AFib/yüksek/düşük/sonuçsuz/zayıf kayıt, ortalama nabız, semptom, not, kaydet/vazgeç | Hızlı Ekle aynı eski ecg-add-form alanına gidiyor. Formu ayırmadan kaldırma. |
| **Var** | Kayıttan sonuca, ritim açıklamasına, nabız bağlamına, aralıklara, önceki kayıt kıyasına, tarih düzeltmeye, izinli yapay zekâ yorumuna ve tam ekran ize erişim | Yeni listede ve grafikte kayıt kimliğiyle ortak sonuç açılıyor. Gerçek dosyalı iz sahada doğrulanmadı. |
| **Eksik** | Tüm kayıtlarda ritim sınıfına göre sayı ve yüzde, sıklığa göre sıralama | Yeni grafik günlük adet ve haftalık toplam veriyor. Sınıf dağılımını ayrı koru. |
| **Eksik** | Son 20 kayıtta en az iki farklı gün varsa zaman ekseninde ortalama nabız, sınıfa göre renk ve nokta ayrıntısı | Kayıt adedi grafiğine ek olarak nabız serisi gerekiyor. Tek günde yanıltıcı çizgi çizme. |
| **Bağımlı** | Son 15 kayıt, kaynak, saat, semptom, kısa özet, klavyeyle açma ve onaylı silme | Sağlık listesi ve seçili günün kayıtları açılıyor. Eski satırdaki kaynak/özet ve kayıt silme eylemi tam karşılanmıyor. |

**Kabul testi** — Kayıtsız, tek gün çok kayıt, iki farklı gün ve dosyası olmayan manuel kayıtla dene. Paylaşım, elle giriş, iz, geri dönüş ve silme sentetik hesapta çalışmalı.

<a id="ekran-12"></a>

## 12. Hareket ve metabolizma

Kaynak — index.html 1060 · app.js 5850–6075 · fresh.js 461–470, 545–551, 618–624 · fresh-sport.js 305–319

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Var** | Bugünkü adım, hedef yüzdesi ve haftalık adım görünümü | Yeni grafikte adım, bugünkü hedef ve uyku kıyası var. Spor’da hedef ve normal hedef ayrımı var. |
| **Bağımlı** | Bugün/Dünün Kapanışı seçimi, tarih, adım ve toplam kalori yan yana, düne oran, kalan hedef | Dün satırı eski moda gidiyor. Önceki satırın gerçekten dün olduğunu doğrula. Dünkü hedef temel hedef, bugünkü ayarlanmış hedef. |
| **Kısmi** | Toplam metabolizma, bazal ve aktif enerji, aktif/çok aktif dakika, hareketsiz saat, orta ve yoğun dakika | Grafikte aktif süre, toplam ve aktif enerji var. Bazal ayrım ve tam yoğunluk kayıtlarını ekle. |
| **Bağımlı** | Çıkılan ve inilen kat, tırmanılan metre, rakım, sensöre göre gizleme | Haftalık gün ayrıntısında çıkılan kat var. Kat satırı eski Bugün → Kat ve Tırmanış moduna gidiyor. |
| **Eksik** | 14 kayıtlık adım ve aktif kalori, kat ve tırmanış çift eksenli grafik geçişi | Yeni adım grafiğinde ikinci seri uyku. Her iki hareket çiftini farklı birimleriyle koru. |

**Kabul testi** — Bugün, dün, önceki kaydı eksik gün, gerçek sıfır adım, toparlanma günü ve kat sensörü olmayan cihazla doğrula.

<a id="ekran-13"></a>

## 13. Trend Lab

Kaynak — index.html 1092 · app.js 4030–4153, 6076–6253 · fresh.js 488–505, 631–691

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | 14 takvim gününde HRV–dinlenik nabız, hazırlık–uyku puanı, adım–uyku stresi | Haftalık raporda seçilebilir iki ölçüm ve grafikte öntanımlı eşleşmeler var. Üç hazır çifti 14 günle koru. Adım eşleşmesi günlük ortalama stresi kullanmıyor. |
| **Eksik** | HRV ve stres desteklenmiyorsa hazırlık–uyku, dinlenik nabız–SpO₂, adım–aktif kalori | Cihaza göre otomatik çift listesi ve 14 günlük alternatifler yok. Haftalık özel seçicide SpO₂ yok. |
| **Kısmi** | Tarih hizalama, birime göre iki eksen veya ortak puan ekseni, seri açıklamaları | Yeni grafikler ortak imleçli iki panel. Ufuk haftalık raporu en az iki ortak günle iki seçici ve çift eksen sağlıyor. Eksik günlerin üzerinden kesintisiz çizgi geçirme kararını gözden geçir. |

**Kabul testi** — HRV ve stres desteği birlikte yokken alternatif çiftleri, farklı birimleri, boş tarihleri ve aynı ölçüm seçimini dene.

<a id="ekran-14"></a>

## 14. Akıllı Özet

Kaynak — index.html 1112 · app.js 3716–3796 · fresh.js günlük hazırlık · fresh-sport.js · daily-finding.js

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Sabah hazırlığı, ilk ikaz veya 7 kayıtlık HRV farkı ile öneri, en yüksek enerji ve uyku puanı | Bugün hazırlık, ikazlar ve ölçümler ayrı yerlerde. Aynı güne ait bağlamı Bugün’de birleştir. |
| **Kısmi** | Son seansın adı, zamanı, süresi, varsa ek su tahmini, aerobik/anaerobik etki ve enerji etkisi | Spor ve Vital Enerji’de parçalar var. Fresh’te etkin kısa özeti esas al. Eski alternatif metindeki varsayılan sıvı tahminini zorunlu sayma. |
| **Kısmi** | Akşam kalan enerji, orta/yüksek stres, hedefe kalan adım, sıcaklık, hava kalitesi ve uyku hazırlığı | Hava, hedefler ve enerji ayrı kartlar. Akşam önerisini tek bağlamda kur. Enerji minimumunu güncel kalan gibi sunma. |

**Kabul testi** — İkazlı ve ikazsız sabah, antrenmansız gün, eksik hava ve eksik enerji senaryolarını karşılaştır.

<a id="ekran-15"></a>

## 15. Vücut Tepkileri

Kaynak — index.html 1126 · app.js 3696–3714, 3798–3930 · fresh-health.js 100–118 · daily-finding.js 187–408

| Durum | Eski işlev | v459 karşılığı ve açık iş |
|---|---|---|
| **Kısmi** | Her cihazda uyku süresi–hazırlık ve adım–ertesi sabah dinlenik nabız | Kişisel Bulgular adım ile ertesi uyku süresini grupluyor. Günlük bulgu motoru benzer ilişkiler seçebiliyor. Sürekli açılabilir iki seri ve tam örneklem görünümü yok. |
| **Kısmi** | Gece stresi–gece HRV ve enerji şarjı–hazırlık | Günlük bulguda stres–HRV ilişkisi var. Aynı çiftlerin sayısal dökümü yok. Eski kod şarj yoksa maksimum enerjiyi kullanıyor, bu iki alanı ayır. |
| **Eksik** | HRV veya enerji desteği yoksa uyku süresi–SpO₂ ve uyku süresi–dinlenik nabız alternatifleri | Aynı cihaz koşuluyla iki alternatif kartın birlikte sunumu yok. |
| **Eksik** | Dört kart, eşleşen kayıt sayısı, yön, kuvvet çubuğu, yorum ve yetersiz veri durumu | Eski Pearson hesabı en az 3 sonlu çift ve mutlak katsayı için 0,20/0,35/0,60 sınırları kullanıyor. Sabit seriyi belirsiz göster. Ertesi gün için tam tarih eşleştir. Katsayıyı nedensel etki yüzdesi olarak sunma. |

**Kabul testi** — Veri boşluklu takvim, sabit seri, az ortak gün, alternatif cihaz ve zıt yönlü ilişki örneklerini sına.

## Kaldırma sırası ve bağımlılıklar

1. **Önce kayıt işlemleri** — Tansiyon ve EKG form ve dosya girdilerini bağımsız tut. Hızlı Ekle, dış paylaşım, taramadan düzeltme, eksik/olası tekrar filtresi, seçerek kaydetme, silme, EKG tarih düzeltme, Geçmişi gör, plan ve PDF dönüşlerini yeni hedeflere bağla. Sağlık’tan açılan PDF ile eski plan paneli farklı bağımlılıklardır.
2. **Sonra altı giriş** — Nabızda gün içi ve dinlenik, harekette bugün/dün/kat görünümü, üç kondisyon ayrıntısı. Eski görünümün sayısal sırasına bağlanmadan ölçüm ve modla aç. Ardından dokuz haftalık grafiğin ayrıntı düğmesini aynı ölçümün doğru gününe bağla. Özete, listeye ve Sağlık’a dönüş ayrı ayrı sınanmalı.
3. **Eksik analizler** — Uyku bileşenleri, saatli HRV/nabız/enerji/stres ve uzun dönem grafiklerini tamamla. Cihaz kaynağı varsa kullan. Eksik evre saati üretme, ek Garmin sorgusu açma. Takvim günü, kayıt adedi, günlük son ölçüm ve oturum ortalamasını açıkça etiketle.
4. **Üç ortak analiz** — Trend Lab çiftlerini Ufuk haftalık karşılaştırmasıyla birleştir. Sabah ve akşamı Bugün’e, seansı Spor’a bağla. Vücut Tepkileri’ni Kişisel Bulgular içinde yön, örnek sayısı ve dönemle sun. Yeni 3 ay/1 yıl kısayolları ve yeni algoritmalar eski özelliklerin bire bir devri için zorunlu değil.
5. **En son kabuğu kaldır** — Sayaç, oklar, yatay sekmeler, noktalar, kaydırma, aktif kart yüksekliği, grafik boyutlandırma, kapanış ve eski moda özgü stilleri kaldır. Kapatma, Android geri, klavye, odak ve kaydırma konumu korunmalı. Üst telemetri şeridi kapsam dışı.

### Kodda gözden geçirilecek bağlantılar

| Alan | Dosya ve kontrol |
|---|---|
| Açılış | app.js focusHomeMetric, openLabDirectSlide ve toggleLabCarouselAccordion. Özellikle carousel öğesi yoksa erken dönüş, yeni grafik girişlerini de keser. Tümü, kart, fırsat ve hızlı bağlantıları birlikte değiştir. |
| Kabuk | index.html 705–1160 ve fresh-graphs, fresh.js graphLayout ve openMetricGraph, app.js 2824–2902, 13156 ve sonrası. Eski düğümleri kaldırmadan önce taşıma, boş durum, grafik yaşam döngüsü ve doğrudan DOM erişimlerini ayır. |
| Yetenekler | app.js slideCapMap ve isBarSupported. HRV, enerji, stres, VO₂, dayanıklılık, sağlık yaşı, solunum/oksijen koşullu. Kat, gün içi nabız ve önceki gün ayrıca veriye bağlı. Kullanıcının 15 ekran görmesi her cihazın aynı sayıyı gördüğü anlamına gelmez. |
| Formlar ve izinler | cardio-bp-ecg.js, bp-screen.js, bp-doctor-report.js, fresh-health.js, health-hub.js, app.js quickAdd. Yetki, yükleme hatası, kayıt yok ve izin yok durumlarını ayır. Kaydetme ve silme işlemlerini yalnız sentetik hesapta doğrula. |
| Diğer girişler | home-layout.js, home-widgets.js, onboarding.js, reminders.js, fresh-reminders.js, bp-doctor-report.js. Kısayol, ilk kurulum, hareket ve tansiyon bildirimlerinin hedeflerini denetle. |
| Geri dönüş ve bakım | app.js Android geri, ufuk.js SHEET_DIALOG_IDS, entitlements.js, inline-handlers.js, fresh.css, styles.css. Eski pencere seçicilerini kaldırırken ortak sonuç, çizim ve izin yardımcılarını koru. |
| Testler | tests/fresh.cjs ve tests/fresh-measurements.cjs bugün eski pencerenin açılmasını da bekliyor. Beklentileri güncelle. Eski öğeler yokken açılış, 15 giriş, alternatif cihaz, eski gün, boş durum, tema ve geri dönüş için kontrol ekle. |

**Kapanış ölçütü** — Eski pencere DOM’da yokken tüm geçişler çalışmalı. Her satır için işlev korunmalı veya ürün kararı kayda geçmeli. Hesapları aynı sentetik kaynakla karşılaştır. Fiziksel Android’de dokunma, kaydırma, dar ekran, animasyon ve geri dönüşü ayrıca doğrula. Gerçek saatli uyku evreleri ve kayıtlı EKG izi saha kontrolü açık.

## Teknik dizin

index.html içinde 15 içerik, 15 sekme ve 15 nokta aynı sırada. İçeriklerdeki 85 sabit kimlik aşağıda. Dinamik sonuç panelleri ve ortak pencere bu sayıya dahil değil.

- **Uyku** — `lab-sleep-date`, `lab-sleep-dial`, `lab-sleep-kpis`, `lab-sleep-total-label`, `lab-sleep-legend`, `lab-sleep-more`, `lab-sleep-hypnogram`, `lab-sleep-detail`, `lab-sleep-week-avg`, `lab-sleep-week`, `lab-sleep-debt-box`, `lab-sleep-insight-box`

- **HRV** — `hrv-peak-badge`, `lab-hrv-kpis`, `lab-hrv-corridor`, `hrvNightChart`

- **Nabız** — `intraday-rhr-badge`, `lab-hr-kpis`, `intradayHrChart`

- **Vital Enerji** — `bb-current-badge`, `bbIntradayChart`, `bb-events-list`

- **Stres** — `btn-stress-intraday`, `lab-stress-badge`, `lab-stress-kpis`, `stress-max-label`, `stress-breakdown-bar`, `stress-breakdown-legend`, `labStressChart`

- **VO₂ Maks** — `lab-vo2-badge`, `lab-vo2-scale`, `lab-vo2-kpis`, `labVo2Chart`

- **Dayanıklılık** — `lab-endurance-badge`, `lab-endurance-scale`, `lab-endurance-kpis`, `lab-endurance-contributors`, `labEnduranceChart`

- **Sağlık Yaşı** — `lab-fitage-badge`, `lab-fitage-trio`, `lab-fitage-factors`, `labFitAgeChart`

- **Solunum ve SpO₂** — `lab-resp-title`, `lab-resp-sub`, `lab-resp-badge`, `lab-resp-kpis`, `lab-resp-temp-note`, `labRespSpo2Chart`

- **Tansiyon** — `lab-bp-badge`, `btn-bp-screenshot`, `bp-shot-input`, `lab-bp-latest`, `bp-add-form`, `inp-bp-dt`, `inp-bp-sys`, `inp-bp-dia`, `inp-bp-pulse`, `inp-bp-note`, `lab-bp-doctor`, `lab-bp-range`, `labBpChart`, `lab-bp-insights`, `lab-bp-history`

- **EKG ve ritim** — `lab-ecg-badge`, `ecg-file-input`, `btn-ecg-upload`, `lab-ecg-latest`, `ecg-add-form`, `inp-ecg-dt`, `inp-ecg-cls`, `inp-ecg-hr`, `inp-ecg-sym`, `inp-ecg-note`, `lab-ecg-dist`, `labEcgChart`, `lab-ecg-history`

- **Hareket ve metabolizma** — `lab-move-badge`, `lab-move-compare`, `lab-move-kpis`, `labMoveChart`

- **Trend Lab** — `lab-trend-chips`, `hrvRhrChart`

- **Akıllı Özet** — `active-intel-3x`

- **Vücut Tepkileri** — `corr-sample-badge`, `correlation-matrix-grid`
