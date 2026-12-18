# Çınar Akıllı Çiftlik Yönetim Platformu

Mevcut Çınar Akıllı Çiftlik prototipi üzerine kurulmuş; hayvancılık, bitkisel üretim, arazi/harita, ahır/bölme, yem/stok, finans/muhasebe, araç/ekipman, çalışan/görev, müşteri/tedarikçi, sipariş, takvim, hava durumu, yapay zeka asistanı ve çevrimdışı senkronizasyon özelliklerini tek merkezde toplayan kapsamlı çiftlik yönetim platformudur.

## Mimari ve Teknolojiler

- **Frontend:** HTML5, CSS3 (Çınar tasarım sistemi + Açık/Koyu tema + `@container` responsive tablolar + `<dialog>`), Vanilla ES6+ JavaScript
- **Harita:** Leaflet + Leaflet.draw (uydu/standart katmanlar, poligon çizimi, otomatik dekar/hektar hesabı, GeoJSON dışa aktarım)
- **Grafikler & İkonlar:** Chart.js, Lucide SVG Icons
- **Çevrimdışı Depolama:** IndexedDB (`CinarOfflineDB` önbellek + bekleyen işlem kuyruğu)
- **Backend:** PHP 8+ REST API (`api/index.php`)
- **Veritabanı:** MySQL/MariaDB (`database/migrations/001_initial_schema.sql`) veya sıfır kurulumlu atomik JSON depolama (`DB_DRIVER=json`)

## Kurulum

1. **Hızlı Başlangıç (PHP Yerleşik Sunucu ile):**
   ```bash
   cd "/home/serdar/Masaüstü/akilli-ciftlik"
   php -S 127.0.0.1:8080
   ```
   Tarayıcıda `http://127.0.0.1:8080` adresini açın.
   - Varsayılan yönetici hesabı: `admin` / `cinar1234`

2. **MySQL / MariaDB Kurulumu (Önerilen Üretim Ortamı):**
   ```bash
   cp .env.example .env
   # .env içinde DB_DRIVER=mysql ve veritabanı bilgilerinizi düzenleyin
   php database/migrate.php
   ```

## Mevcut Kullanıcı Verilerinin Korunması

- Başlangıçta `data.json` içindeki mevcut tüm hayvan, ahır, stok, finans ve hatırlatma kayıtları otomatik olarak 1 numaralı işletmeye (`Çınar Çiftliği`) aktarılır.
- Önceki sürümü kullanan tarayıcılarda `localStorage` (`cinarFarmData`) içinde kayıtlı veriler varsa, ilk girişte `api/index.php?route=migrate-legacy` üzerinden veri kaybı olmadan otomatik olarak sunucuya aktarılır.
- Hayvan silme işlemleri ilişkili sağlık, hareket ve finans kayıtlarını kaybetmemek için **arşivleme** yöntemiyle çalışır.

## AI, Harita ve Hava Durumu Yapılandırması

- **AI API:** API anahtarınızı kesinlikle frontend koduna yazmayın. `.env` dosyasında (`AI_API_URL`, `AI_MODEL`, `AI_API_KEY`) veya uygulama içinden **Ayarlar > API Bağlantı Yapılandırması** ekranından kaydedin. Anahtar yalnızca sunucu tarafında saklanır. API yapılandırılmamışsa uygulama normal çalışmaya devam eder ve AI ekranında bilgilendirici durum mesajı gösterilir.
- **Hava Durumu:** Varsayılan olarak anahtarsız **Open-Meteo** kullanılır ve işletme/arazi koordinatları üzerinden 7 günlük tahmin ile don/şiddetli yağış uyarıları çekilir. Ayarlar'dan **OpenWeatherMap** seçilebilir.
- **Harita:** Ayarlar'dan OpenStreetMap (Standart) veya Esri World Imagery (Uydu) seçilebilir; harita üzerinden de katman değiştirilebilir.
