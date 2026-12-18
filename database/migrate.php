<?php
declare(strict_types=1);

/**
 * Veritabanı Migration Çalıştırıcısı
 * Kullanım: php database/migrate.php
 */

$config = require dirname(__DIR__) . '/config/config.php';
$dbCfg = $config['db'];

if ($dbCfg['driver'] !== 'mysql') {
    echo "Bilgi: DB_DRIVER şu anda '{$dbCfg['driver']}'. MySQL migration çalıştırmak için .env içinde DB_DRIVER=mysql ayarlayın.\n";
    echo "Yine de JSON depolama dizini hazırlanıyor...\n";
    if (!is_dir($config['storage_dir'])) {
        mkdir($config['storage_dir'], 0775, true);
    }
    if (!is_dir($config['upload_dir'])) {
        mkdir($config['upload_dir'], 0775, true);
    }
    if (!is_dir($config['backup_dir'])) {
        mkdir($config['backup_dir'], 0775, true);
    }
    echo "Hazır.\n";
    exit(0);
}

$dsn = sprintf(
    'mysql:host=%s;port=%d;dbname=%s;charset=%s',
    $dbCfg['host'],
    $dbCfg['port'],
    $dbCfg['name'],
    $dbCfg['charset']
);

try {
    $pdo = new PDO($dsn, $dbCfg['user'], $dbCfg['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (PDOException $e) {
    fwrite(STDERR, "MySQL bağlantı hatası: " . $e->getMessage() . "\n");
    exit(1);
}

$pdo->exec("CREATE TABLE IF NOT EXISTS schema_migrations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    migration VARCHAR(255) NOT NULL UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

$applied = $pdo->query("SELECT migration FROM schema_migrations")->fetchAll(PDO::FETCH_COLUMN);
$files = glob(__DIR__ . '/migrations/*.sql');
sort($files);

foreach ($files as $file) {
    $name = basename($file);
    if (in_array($name, $applied, true)) {
        echo "Atlandı (zaten uygulandı): {$name}\n";
        continue;
    }
    echo "Uygulanıyor: {$name}...\n";
    $sql = file_get_contents($file);
    $pdo->exec($sql);
    $stmt = $pdo->prepare("INSERT INTO schema_migrations (migration) VALUES (?)");
    $stmt->execute([$name]);
    echo "Tamamlandı: {$name}\n";
}

echo "Tüm migration işlemleri başarıyla tamamlandı.\n";
