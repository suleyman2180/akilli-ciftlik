# OVA Akıllı Çiftlik 3.0

OVA, çiftlik kayıtlarını işletme bazında yöneten bir PHP ve JavaScript uygulamasıdır. Tarayıcıdan arazi, hayvan, süt, stok, finans, çalışan, görev, ekipman ve sensör kayıtlarına erişebilirsiniz. **Varsayılan veri deposu JSON’dur.** PHP API kayıtları `storage/db.json` dosyasına yazar. `data.json` yalnızca ilk kurulumda örnek verileri sağlar. MySQL kurulumu gerekmez.

Yerel ayarlar (`.env`), canlı kayıtlar (`storage/`) ve yüklenen belgeler GitHub’a gönderilmez. Sunucuda `storage/` için PHP’ye yazma izni ve kalıcı disk alanı sağlayın. GitHub Pages PHP çalıştırmadığından uygulamayı PHP destekli bir sunucuda başlatın.

## Mevcut kurulumdan geçiş

1. Eski sürüm açıkken her tarayıcıdaki bekleyen işlemleri doğru hesap altında gönderin. Yeni sürüm, sahibi belirlenemeyen eski kuyruk satırlarını silmez ve otomatik olarak göndermez.
2. Veritabanını, yüklenen dosyaları ve `.env` dosyasını ayrı bir güvenli konuma yedekleyin. Uygulamanın JSON dışa aktarımı kullanıcı hesaplarını, servis anahtarlarını, cihaz kimlik bilgilerini ve dosya içeriklerini kapsamaz.
3. Yeni kodu kurarken mevcut `.env`, `storage/` ve `uploads/` içeriklerini koruyun. MySQL/MariaDB için uygulamayı kullanıma açmadan önce `php database/migrate.php` çalıştırın. Son şema dosyası `004_offline_operations.sql`. JSON için SQL adımı yoktur.
4. Bir `admin` hesabıyla **Ayarlar → Kullanıcı Yönetimi → İşletmeler** bölümünü açın. Eski sürümden gelen her kullanıcıya erişmesi gereken işletmeleri atayın. Boş veya geçersiz liste, admin dışındaki hesaplara erişim vermez. Admin rolü tüm işletmelere erişir ve sistem ayarları ile yedekleri yönetir.

## Yerel kurulum

PHP 8.1 veya üzeri, cURL, mbstring, Fileinfo ve OpenSSL gerekir. MySQL/MariaDB için PDO MySQL de gereklidir. Komutları proje kökünde çalıştırın.

```bash
test -f .env || cp .env.example .env
openssl rand -hex 32
openssl rand -hex 32
```

İlk değeri `INITIAL_ADMIN_PASSWORD`, ikinci değeri `APP_SECRET` olarak `.env` dosyasına yazın. Başlangıç parolası 12–72 bayt olmalıdır. Mevcut bir kurulumda `APP_SECRET` değerini koruyun. Kayıtlı servis anahtarlarının okunması bu değere bağlıdır.

- **JSON** için `DB_DRIVER=json` ayarını kullanın. İlk istekte `storage/db.json` oluşturulur.
- **İsteğe bağlı MySQL/MariaDB** kurulumu için boş bir veritabanı hazırlayın. `DB_DRIVER=mysql`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` ve `DB_PASS` ayarlarını girip `php database/migrate.php` çalıştırın. İlk yönetici ve örnek kayıtlar yalnızca uygulama tabloları tamamen boşsa eklenir.

```bash
php -S 127.0.0.1:8080 router.php
```

[Uygulamayı açın](http://127.0.0.1:8080). Yeni kurulumda `admin` ve belirlediğiniz başlangıç parolasıyla giriş yapın. **Ayarlar → Parola Değiştir** bölümünden parolayı değiştirip `INITIAL_ADMIN_PASSWORD` değerini ortamdan kaldırın. Yeni parolalar en az 8 karakter ve en fazla 72 bayt olmalıdır.

Başlangıç işletmesi **OVA Merkez Çiftliği** adını taşır. `data.json` içindeki örnekler iki sürücüde de ilk kurulumda aktarılır. Eski tarayıcıdaki `cinarFarmData` verisini admin hesabıyla, gösterilen işletmeyi açıkça onaylayarak aktarın. İptal edildiğinde kaynak veri korunur; aynı paket aynı işletmeye ikinci kez gönderildiğinde yeni kayıt oluşturulmaz. JSON ve SQL aynı normalizasyonu, işletme ilişkilerini ve atomik yazma yolunu kullanır.

PHP yerleşik sunucusunu yerel geliştirme için kullanın. Üretimde HTTPS etkinleştirin. Web sunucusunda `.env`, `.git`, `storage/`, `config/`, `database/`, `tests/` ve `data.json` için doğrudan erişimi kapatın. `uploads/` dizinine tüm doğrudan HTTP erişimini kapatın (yalnızca betikleri engellemek yeterli değildir). Dosyalar oturum ve işletme yetkisi denetleyen API üzerinden sunulur. Yeni dosyalar işletme alt dizinlerine kaydedilir; eski dosyalar mevcut belge, galeri, finans, arazi fotoğrafı, hayvan, ahır, ekipman veya işletme logosu kaydıyla aynı işletmeye bağlıysa açılır. Sahipsiz eski dosyalar otomatik paylaşılmaz. Yükseltmede mevcut dosyaları koruyun, ancak `uploads/.htaccess` dosyasını yeni sürümle güncelleyin. Apache dışındaki sunucularda bu kuralları ayrıca tanımlayın.

## Çevrimdışı kullanım

Bir işletmeyi çevrimiçiyken açın. Bağlantı kesilirse aynı sekmede son önbellek kullanılabilir. Sayfayı yenilediğinizde uygulama kabuğu ve işletme verileri geri yüklenir. Harita altlıkları, dış kütüphaneler, canlı hava durumu ve AI hizmetleri bağlantı gerektirebilir.

Bekleyen işlemler IndexedDB içinde kullanıcı ve işletme kimliğiyle tutulur. Bağlantı geldiğinde oturum yeniden kontrol edilir. Kayıtlar ilk seçilen işletmeye gönderilir. Kullanıcı ve sistem ayarları, yedekler, dosya yüklemeleri, IoT ve AI istekleri kuyruğa alınmaz. Ortak cihazda oturumu kapatın. Tarayıcı profiline doğrudan erişimi olan kişilere karşı IndexedDB şifreli bir kasa sağlamaz.

## Parsel ve harita

**Arazi ve Harita → Ada / Parsel ile ekle** bölümünde il, ilçe, mahalle, ada ve parsel girin. Ada 0 olabilir. Parsel pozitif olmalıdır. WGS84 Polygon veya MultiPolygon içeren bir GeoJSON dosyası yükleyebilirsiniz. Toplu aktarımda her Feature için `il`, `ilce`, `mahalle`, `adaNo` ve `parselNo` gerekir. Tapu alanı için `deed_area_dekar` kullanılabilir. Hesaplanan alan yaklaşıktır.

Arşiv öncelikle seçilen işletmede aranır. Kastamonu için [İl Özel İdaresinin açık katmanı](https://e-imar.kastamonuozelidare.gov.tr/arcgis/rest/services/IDARE_PUBLIC/TKGM_PUBLIC/FeatureServer) kullanılabilir. İzmir/Aliağa dahil diğer bölgelerde dosyadan sınır yükleyin veya haritada çizin. Konuma odaklama yalnızca bölgenin merkezini gösterir.

## Stok ve süt

**Yem ve Stok → + Depo** ile depo oluşturabilirsiniz. Transfer için kaynak stok kartını ve farklı bir hedef depoyu seçin. Sistem farklı parti, birim, tedarikçi veya son kullanma tarihine sahip ürünleri ayrı tutar.

**Hayvanlar → Günlük Süt Kaydı** formunda satış tutarını ve satılan litreyi ayrı girin. Tank miktarı, eklenen süt kadar artar ve fire ile satılan litre kadar azalır. Bir süt kaydını iptal ettiğinizde tank miktarı geri alınır. Bağlı satış için düzeltme fişi oluşur. Önceki sürümde saklanmamış satış litreleri geriye dönük tahmin edilmez.

## Testler

PHP CLI, Node.js 22+ ve Chromium veya Google Chrome kurulu bir Linux ortamında `bash tests/run_all.sh` komutunu çalıştırın. Betik PHP ve JavaScript sözdizimini, geçici JSON depolu API sunucusunu ve ayrı profilde başsız tarayıcıyı sınar. Tarayıcı testi dış sitelere erişimi sınırlar.

SQL entegrasyonu için ayrı ve boş bir test veritabanı oluşturun. Kabukta `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASS` ve `DB_NAME` değerlerini tanımlayın. Adın `ova_test_` ile başlaması gerekir. `php tests/api_integration_test.php --mysql` komutu şema güncellemelerini iki kez çalıştırıp aynı API kontrollerini uygular. Test kayıtları bu veritabanında kalır.

### Eski çevrimdışı kuyruk
Sahibi bilinmeyen eski kayıtlar çevrimiçi yöneticinin kuyruk ekranında ayrı görünür. Yalnızca kayıtlı işletme ve mevcut tekrar önleme anahtarı doğrulanabilen güvenli POST işlemleri tek tek onaylanarak kurtarılabilir; kurtarma gönderim yapmaz, ayrıca tekil Gönder gerekir. Anahtarsız, yetkisiz veya desteklenmeyen kayıtlar değiştirilmez; otomatik aktarılmaz.

### Finans dönemi ve AI kaynakları
Dashboard finans kartı ve grafik için özel tarih aralığı seçilebilir; başlangıç ve bitiş dahil, önceki eşit dönem karşılaştırılır. Tüm dönem kartı tüm kayıtları, grafik ise açıkça son 12 ayı gösterir. AI bağlam bağlantıları örnek kaynak kayıtlarını mevcut işletmede salt okunur gösterir; modelin doğrulanmış tekil atfı değildir.
