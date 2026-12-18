ÇINAR AKILLI ÇİFTLİK - HTML / CSS / JAVASCRIPT / JSON

ÇALIŞTIRMA
1. ZIP dosyasını çıkar.
2. index.html dosyasını bir tarayıcıda aç.
3. JSON başlangıç verisi ilk açılışta okunur.
4. Sonraki kayıtlar aynı tarayıcıda localStorage içinde tutulur.

DOSYALAR
- index.html: Uygulama arayüzü
- style.css: Çınar teması ve responsive tasarım
- app.js: Modüller, grafikler, kayıt işlemleri
- data.json: Başlangıç verileri

ÖNEMLİ SINIRLAMA
Bu sürüm tamamen istemci taraflı bir prototiptir. Kayıtlar cihazın/tarayıcının localStorage alanında saklanır. data.json dosyası başlangıç verisidir; tarayıcıdan doğrudan sunucudaki JSON dosyasına yazılamaz.
Birden fazla cihazda ortak veri, güvenli kullanıcı hesabı, API anahtarıyla AI, sunucu yedeklemesi ve gerçek çevrimiçi senkronizasyon için küçük bir backend/API gerekir.
Grafikler Chart.js CDN ile yüklenir; grafikler için internet bağlantısı gerekir.
Bu prototipte örnek başlangıç kayıtları data.json içindedir. İstersen data.json içindeki örnek dizileri boşaltarak sıfırdan başlayabilirsin.


HAYVAN FOTOĞRAFI VE AI İSİM ÖNERİSİ
- Hayvan ekleme penceresinde fotoğraf seçilebilir; fotoğraf önizlenir ve küçültülerek tarayıcıda saklanır.
- Hayvan adı boş bırakılabilir. Kayıt sırasında otomatik olarak "İsimsiz hayvan" atanır.
- "AI ile isim öner" düğmesi fotoğrafı ve tür/ırk/cinsiyet/yaş bilgilerini AI servisine gönderir.
- Entegrasyon için app.js içindeki AI_ENDPOINT sabitine kendi güvenli API proxy adresinizi yazın. Endpoint JSON POST kabul etmeli ve {"name":"..."} biçiminde JSON döndürmelidir.
- API anahtarını JavaScript içine koymayın. Tarayıcı kodu herkese açık olduğundan anahtar güvenli bir sunucu proxy'sinde tutulmalıdır.
- AI endpoint ayarlanmadan isim önerisi isteği çalışmaz; fotoğraf ekleme ve hayvan kaydı çalışır.
