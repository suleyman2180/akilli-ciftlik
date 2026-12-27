OVA AKILLI ÇİFTLİK 3.0

Kurulum ve yükseltme kılavuzu README.md dosyasındadır.
PHP 8.1+ ile sunucuyu proje dizininden başlatın.

php -S 127.0.0.1:8080 router.php

Tarayıcıda http://127.0.0.1:8080 adresini açın.

İlk kurulumdan önce .env.example dosyasını .env olarak kopyalayın.
INITIAL_ADMIN_PASSWORD ve APP_SECRET için ayrı rastgele değerler girin.
MySQL veya MariaDB kullanıyorsanız php database/migrate.php çalıştırın.

Yükseltmeden önce eski sürümdeki bekleyen işlemleri gönderin ve yedek alın.
Güncellemeden sonra admin hesabıyla kullanıcıların işletme yetkilerini kontrol edin.
