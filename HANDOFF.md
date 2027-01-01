# akilli-ciftlik — Teknik devir ve iş planı

27 Aralık 2026 · İncelemeye hazır · [İncelenen main sürümü](https://github.com/suleyman2180/akilli-ciftlik/commit/81c80ea3f23448e8cbea30d0751c5cc19d9318f2) · Çalışma dalı `handoff/repo-review-20261227-7750`

## Mevcut durum ve kanıtlar

OVA 3.0, PHP API ve çevrimdışı istemci kullanıyor. Varsayılan kayıt ortamı `storage/db.json`. Önceki devirdeki ilk rapor tarihsel bir değerlendirme. Özellikle işletme izolasyonu için eski bulguları doğrudan açık hata sayma. `database/migrations/004_offline_operations.sql` ve `assets/js/api.js` senkronizasyon incelemesinin başlangıç noktaları.

## İlk adım

İki ayrı deneme işletmesi aç. Birinde çevrimdışı işlem oluştur, kullanıcıyı değiştir ve bağlantıyı geri getir. Kuyruğun hangi işletmeye ait olduğunu ve sunucudaki kayıt sayısını karşılaştır.

## Öncelikli işler ve kabul ölçütleri

- [ ] **P1 — Belge erişimini sınırla** Önceki raporda doğrudan sunulan dosyaları `uploads/.htaccess` ve API düzeyinde kontrol et. Özel dosyaları yetki denetimli indirmeye taşı. Sahibi dosyayı alabilmeli, diğer işletme ve oturumsuz istemci içeriği görememeli.

- [ ] **P2 — Eski kuyruğu kurtar** Sahip bilgisi eksik IndexedDB satırlarını ayrı listele. Kullanıcı onaylamadan gönderme. Aynı işlem iki kez iletildiğinde tek kayıt oluşmalı, iptal edilen satır korunmalı.

- [ ] **P3 — Depolama eşitliğini ölç** Aynı örnek localStorage aktarımını JSON ve SQL üzerinde karşılaştır. İşletme, ilişki ve toplamlar eşleşmeli. Ardından tarih aralığı seçimi ve AI kaynak bağlantılarını ayrı kullanıcı senaryolarıyla ele al.

## Doğrulama ve teslim

`bash tests/run_all.sh` PHP ve JS sözdizimini, API ve tarayıcı akışlarını kapsıyor. Ayrı boş test veritabanında `php tests/api_integration_test.php --mysql` çalıştır. Önceki sonuçları yeni sürüm için geçerli sayma. Apache ve canlı sağlayıcıları ayrı raporla.

Bu devirde yalnızca belge değişti. Bulgular seçili dosyaların statik incelemesine dayanıyor. Çalışma zamanı testleri yapılmadı. İşleri kapatırken denenen sürümü, ortamı ve beklenen sonuçla gerçekleşen sonucu kaydet.

---

## 1 Ocak 2027 — özel dosya erişimi
- Yeni yüklemeler işletme kimliğiyle ayrıldı; doğrudan uploads/ erişimi kapatıldı. Auth denetimli indirme, eski kayıt referansları, farklı işletmenin sahiplenme teşebbüsleri ve sembolik bağlantı reddi sınandı.
- Eski yerel belge, fotoğraf ve logo bağlantıları API üzerinden açılır. Global marka logosu için herkese görünmesi amaçlanan public assets dosyası kullanın; özel işletme yüklemeleri herkese açılmaz.
- PHP 8.4.29 ile JSON API: 113/113 başarılı; PHP ve JS sözdizimi temiz. Yerel SQL ve Chromium işletim sistemi socket kısıtına takıldı. İki ayrı CI işi gerçek tarayıcı ve boş MariaDB üzerinde çalıştırılacak; sonuçlar henüz doğrulanmadı. Apache/cPanel ve gerçek kullanıcı verisi sınanmadı.
- Sonraki adım: CI sonuçlarını incele, kalan çevrimdışı kuyruk ve SQL/JSON legacy aktarımı testlerini tamamla.

## Önceki devir notu ve tarihçe

# OVA Akıllı Çiftlik 3.0 | Devir notu

## Son durum

PHP API varsayılan olarak JSON kullanır. `DB_DRIVER=json` ile kayıtlar `storage/db.json` dosyasına yazılır. `.env` ve canlı veriler depoya dahil edilmez.

Yüklenen projede ilk raporun ardından geliştirilmiş API rotaları, OVA arayüzü, 003 şeması, Service Worker ve testler zaten bulunuyordu. Bu oturum P0 ve P1 maddelerindeki işletme izolasyonu ve veri tutarlılığına odaklandı. İlk rapor aşağıda tarihçe olarak korunuyor.

### Bu oturumda değişenler

- Admin dışındaki hesaplar yalnızca atanmış işletmelere erişir. Boş liste erişimi kaldırır. Sunucu, geçersiz işletme numarası için başka bir işletmeye geçmez. Sistem ayarları ve yedekler yalnızca admin rolüne açıktır.
- **Ayarlar → Kullanıcı Yönetimi → İşletmeler** üzerinden mevcut hesapların yetkileri değiştirilebilir. Sekiz karakter sınırı Türkçe karakterleri doğru sayar.
- IndexedDB önbelleği ve gönderim kuyruğu kullanıcı ve işletme bazında ayrıldı. Yetki hatası eski veriyi açmaz. Çevrimdışı çıkış uygulamayı kilitler. Sunucu oturumu bağlantı dönünce kapatılır. Service Worker yalnızca listelenen statik uygulama dosyalarını önbelleğe alır.
- GeoJSON arşivi sunucuda halka kapanışı, koordinat aralığı ve sıfır alan açısından kontrol edilir. Hatalı toplu aktarım geri alınır. Tapu alanı ölçülen alandan ayrı kalır.
- Depo, stok kartı, stok hareketi, görev ve süt kaydı oluşturma işlemleri aynı işletme ve işlem anahtarıyla tekrarlandığında ikinci kayıt oluşturmaz. Depo transferleri ayrı partileri birleştirmez. Geçersiz bağlı kayıtlar stok ve tank miktarlarını değiştirmez.
- Hızlı günlük süt girişi üretim formunu açar. Satılan litre ve satış tutarı ayrı tutulur. İptal tankı günceller, bağlı satışın düzeltme fişini en fazla bir kez oluşturur ve kaydın izini saklar.
- Boş SQL kurulumu ilk yöneticiyi ve başlangıç işletmesini oluşturur. SQL yedek dönüşü kayıt kimliklerini ve bağlantıları korur. Yeni şema `database/migrations/004_offline_operations.sql` dosyasındadır.

## Yükseltme ve doğrulama

Önce [kurulum ve geçiş adımlarını](README.md) okuyun. Özellikle eski istemcideki bekleyen işlemleri gönderin, mevcut veriyi yedekleyin ve işletme yetkilerini kontrol edin. SQL kurulumunda `php database/migrate.php` gerekir. JSON sürümünde ek şema komutu yoktur.

| Denetim | Sonuç |
| --- | --- |
| PHP 8.4 ve JavaScript sözdizimi | Geçti |
| JSON API entegrasyonu | 87 / 87 |
| MariaDB 11.8 API entegrasyonu ve migration tekrarı (önceki test sürümü) | 85 / 85 |
| Chromium tarayıcı testleri | 40 / 40 |

`bash tests/run_all.sh` JSON ve tarayıcı testlerini çalıştırır. SQL için ayrı, boş bir test veritabanıyla `php tests/api_integration_test.php --mysql` kullanılır. Testler yerel ve geçici verilerle yürütüldü. MySQL 8, Apache, canlı kadastro, hava durumu ve AI sağlayıcıları ayrıca doğrulanmadı.

## Sıradaki işler

1. Eski sürümde sahip kimliği bulunmayan kuyruk kayıtları için kullanıcı onaylı kurtarma ekranı ekleyin. Şu anda bu satırlar IndexedDB içinde kalır ve sisteme kendiliğinden gönderilmez. Kalan yazma rotalarında yinelenen istekleri denetleyin.
2. Üretim öncesinde yüklenen özel belge ve fotoğrafların erişimini işletme yetkisine bağlayın. Şu an dosyalar doğrudan URL ile sunuluyor. Eski localStorage aktarımında SQL ve JSON kapsamlarını da eşitleyin.
3. P2 için mevcut dönem düğmelerine özel tarih aralığı ekleyin. Kart sıralamasını ve boyutlandırmayı dokunmatik cihazlarda doğrulayın.
4. P3 için AI yanıtlarına kayda kadar izlenebilen referanslar ekleyin. Mevcut kaynaklar modül özetlerini gösteriyor. Gerçek cihaz ve canlı harita testlerini yalnızca yetkili kaynaklarla yapın.

---

<details>
<summary>İlk devir raporu · tarihçe</summary>

# OVA – Akıllı Çiftlik 3.0 Başlangıç ve Geliştirme Raporu

## 1. Mevcut Durum Özeti
Proje (`akilli-ciftlik-main`) HTML/CSS/Vanilla JS frontend, PHP 8+ REST API (`api/index.php`) ve çift sürücülü (`json` / `mysql`) veri katmanı üzerine kurulu çalışan bir çekirdeğe sahiptir.

## 2. Önem ve Bağımlılık Sırasına Göre Tespit Edilen Eksikler

### P0 – Temel Kalite, Güvenlik, Veri Tutarlılığı ve Testler
1. **İşletme Bazlı Yetki İzolasyonu Eksikliği:** `users` tablosunda işletme kısıtlaması yok; `manager`/`worker`/`viewer` rolleri `farm_id` parametresini değiştirerek tüm işletmelere erişebiliyor, `audit-logs` içindeki `farm_id=null` kayıtları tüm yöneticilere dönüyor.
2. **Şema ve Veri Katmanı Eksikleri:** `soil_analyses` tablosu şemada var ancak API rotası yok. Parsel arşivi, ağırlık geçmişi, süt tankları/üretim, ekipman yakıt/saat, görev tekrarı/süre ve IoT sensör tabloları henüz tanımlı değil.
3. **Marka & Güvenlik Sertleştirmesi:** Parola alt sınırı 6 karakter (8+ karaktere çıkarılmalı), `uploads/` için `.htaccess` betik çalıştırma engeli eklenmeli, varsayılan marka metinleri OVA 3.0 ile tutarlı hale getirilmeli.
4. **Test Altyapısı Yok:** `php -l`, API entegrasyon testleri ve Playwright/tarayıcı uçtan uca testleri mevcut değil.

### P1 – Kritik İşlevler
1. **Kalıcı GeoJSON Parsel Arşivi ve Harita Düzenleme:** `assets/js/parcel.js` içindeki `local` arşivi yalnızca tarayıcı sekme belleğinde tutuluyor ve yenilemede kayboluyor. Sunucu + IndexedDB kalıcılığı, tapu/ölçülen alan ayrımı, doğrulama/kaynak bilgisi ve haritada poligon düzenleme/silme eksik. (İzmir/Aliağa için halka açık izinli kadastro API'si bulunmadığı ve TKGM iç API'sinin izinsiz erişimi yasakladığı doğrulandı; sahte poligon üretilmeden kalıcı GeoJSON arşivi + konum odaklama uygulanacak.)
2. **Çevrimdışı Kuyruk İzolasyonu:** `assets/js/api.js` kuyruğa eklenen işlemlere benzersiz `idempotency_key` üretmiyor ve senkronizasyon sırasında öğenin kendi `farm_id` değerini kullanmak yerine o an aktif işletmeyi gönderiyor (işletme değiştirilirse veri sızıntısı riski).
3. **Hayvancılık Detayları:** Ağırlık geçmişi, süt tankı/günlük süt/kalite/fire ve ahır temizlik/havalandırma takibi eksik.
4. **Stok & Finans Eksikleri:** Stok hareket türleri (`transfer`, `satis`, `duzeltme`, `fire`), parti/lot, tedarikçi, tahmini tükenme tarihi ve finansal düzeltme/iptal izlenebilirliği eksik.

### P2 – Kullanıcı Deneyimi
1. **Dashboard Özelleştirme ve Filtreler:** Bento kartları sürüklenebilir, gizlenebilir ve boyutlandırılabilir değil; tarih aralığı ve dönem karşılaştırma filtreleri yok.
2. **Bildirim/Görev Senkronizasyonu ve PWA:** Görev tamamlandığında ilgili bildirim ve ajanda senkronizasyonu ile kontrollü statik kabuk Service Worker desteği eksik.

### P3 – İleri Seviye
1. **Bitkisel Analitik & Toprak Analizi:** Toprak analizi API/UI, ürün rotasyonu ve Open-Meteo veri güncellik göstergesi eksik.
2. **Ekipman Çalışma Saati/Yakıt, Görev Tekrarı, IoT Katmanı ve AI Kaynak Gösterimi:** IoT cihaz token'lı veri alımı (DEMO etiketli simülasyon ayrımıyla) ve AI yanıtlarında kaynak kayıt referansları eksik.

</details>
