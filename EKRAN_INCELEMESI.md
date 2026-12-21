# Ölçümlerim dışındaki ekranların işlev incelemesi

21 Aralık 2026 · v463 kodu ve yerel test senaryoları. [Ölçümlerim envanterindeki](OLCUMLERIM_ENVANTER.md) 15 ekranın taşınması ayrı bir çalışma. Burada önceliği yanlış sonuç gösterebilen veya kullanıcının tamamlayamadığı işlemlere verdik. Öneriler ürün kararı gerektirir. Güncel sürüm ve saha sonuçları [proje durumunda](PROJECT_STATUS.md) tutulur.

## Önce ele alınacak işler

| Ekran | Kodda görülen sınır | Tamamlanma ölçütü |
| --- | --- | --- |
| Analizler → Yıllık ritim ve dönem karşılaştırması | [Yükleme](app.js#L705) son 200 seans ve en fazla 365 günlük ölçüm kaydı getiriyor. [Yıllık ritim](fresh-sport.js#L605) ve [önceki dönem](fresh-sport.js#L700) bu listelerden hesaplanıyor. Sık spor yapanlarda yılın ilk seansları, günlük ölçüm yapanlarda önceki yıl eksik kalabilir. | İki dönemi tarih aralığıyla getir. 201 seans ve iki tam yıllık sentetik veriyle toplamı doğrula. Kısmi veride kapsanan tarihleri göster. |
| Spor → Geçmiş → Saatsiz seans | [Düğme](fresh-sport.js#L169) hesap rolünü kontrol etmiyor. [Kayıt ve geri alma](supabase/functions/garmin-coach-engine/index.ts#L8189) yalnız sahibe açık. [Yetki testi](tests/fresh-sport-engine.cjs#L29) diğer hesap için 403 bekliyor. | Mevcut yetki korunacaksa formu yetkisiz hesaplara sunma. Erişim genişletilecekse kendi kaydını ekleme ve yalnız kendi kaydını geri alma ayrı sınanmalı. |
| Koç → Haftalık ve aylık raporlar | [Yükleme](app.js#L778) her türden yalnız son raporu getiriyor. [Birlikte değişim](app.js#L3898) Ufuk ve rapor haftası gerektiriyor. Analiz süresini değiştirmek geçmiş raporu açmıyor. | Rapor arşivinde hafta ve ay seçilebilsin. Geçmiş haftanın ölçüm çifti o haftaya bağlı kalsın. Rapor yoksa Trend Lab yolu gösterilsin. |
| Sağlık → Tahliller | [Son 60 rapor ve en çok 3.000 sonuç](lab-reports.js#L989) ayrı sorgulanıyor. Sonuç sorgusu rapor kimliğiyle sınırlı veya sıralı değil. Büyük arşivlerde gösterilen raporun sonuçları eksik gelebilir. | Önce raporları sayfala, sonuçları seçili raporlara göre getir. 61. raporun açıldığını ve son rapordaki tüm satırların geldiğini doğrula. |

## Diğer kapsam sınırları

Bunlar tek başına hata kanıtı oluşturmaz. Özellikle liste sınırları, verinin silindiği anlamına gelmez.

| Bölüm | Gözlem | Önerilen kontrol |
| --- | --- | --- |
| Tansiyon ve EKG | [İlk yükleme](app.js#L784) 60 tansiyon ve 40 EKG, [yenileme](cardio-bp-ecg.js#L2469) 300 tansiyon ve 40 EKG kaydı istiyor. | Ekran ve dışa aktarımı ayrı kontrol et. İlk açılış ve yenileme arasında aynı tarih aralığındaki toplam değişmemeli. |
| Tartı ve ilaçlar | [Vücut kompozisyonu](body-scale.js#L1392) son 90 ölçümü, [ilaçlar](health-meds.js#L368) en çok 200 ilacı ve sorgu dönemindeki 3.000 işlem kaydını istiyor. | Kullanıcı daha eski bir günü seçtiğinde kapsamı belirt veya o günü ayrıca yükle. |
| Bildirimler | [Liste](app.js#L780) son 25 kaydı istiyor. | Eski bildirimlere ihtiyaç varsa önceki sayfayı ekle. Toplu silmenin kapsamı açıkça yazılsın. |
| Spor → Kuvvet | [Saatsiz form](fresh-sport.js#L749) dört branş, plan ve toplam set destekliyor. Hareket başına ağırlık ve tekrar girişi bu formda yok. | Hareket bazlı kayıt istenirse iki farklı hareketin setleri düzenlenip tekrar açılabilmeli. |
| Profil → Cihazlar | [Tansiyon aleti ve tartı](accessory-devices.js#L89) Health Connect üzerinden bağlanıyor. Doğrudan Bluetooth eşleştirmesi ve Apple Watch için HealthKit bağlantısı incelenen akışta yok. [Garmin tartı aktarımı](app.js#L1364) sahip hesabıyla sınırlı. | Bağlantı yolunu ve desteklenen platformu seçimden önce göster. İki kaynaktan aynı ölçüm geldiğinde cihaz etiketini ve tekrar kontrolünü sınamak gerekir. |
| Üyelik | [Satın alma ve geri yükleme](entitlements.js#L407) mağaza eklentisine bağlı. [Paket listesinde](package.json) RevenueCat eklentisi bulunmuyor. | Mağaza sürümü planlandığında deneme satın alımı, geri yükleme ve sunucudan yetki yenilemeyi birlikte doğrula. |

## Telefon kontrolü gerektiren akışlar

- Ana ekran ve Koç için aynı tarihte su hedefi, Akıllı Özet ve Kişisel bulguların ayrıntılarıyla tutarlılığı.
- Mücadele için tur geçişi, bildirimden doğru gruba dönüş ve geri hareketi.
- Sağlık için EKG paylaşımı, PDF dosya seçicisi ve Health Connect izinlerinden dönüş. Yeni rota izni ve uygulama simgesi ayrıca uygun APK gerektirir.

Bu inceleme kaynak kodu ve yerel sentetik hesaplarla sınırlı. Telefon, gerçek hesap, mağaza ve canlı veritabanı sonuçlarını kapsamaz.
