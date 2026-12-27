<?php
declare(strict_types=1);

/**
 * Veritabanı Migration Çalıştırıcısı (MySQL 8 / MariaDB uyumlu ve tekrar çalıştırılabilir)
 * Kullanım: php database/migrate.php
 */

$config = require dirname(__DIR__) . '/config/config.php';
$dbCfg = $config['db'];

if ($dbCfg['driver'] !== 'mysql') {
    echo "Bilgi: DB_DRIVER şu anda '{$dbCfg['driver']}'. MySQL migration çalıştırmak için .env içinde DB_DRIVER=mysql ayarlayın.\n";
    echo "Yine de JSON depolama dizini hazırlanıyor...\n";
    foreach ([$config['storage_dir'], $config['upload_dir'], $config['backup_dir']] as $dir) {
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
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

function splitSqlStatements(string $sql): array
{
    $lines = preg_split('/\R/', $sql) ?: [];
    $filtered = [];
    foreach ($lines as $line) {
        $trim = ltrim($line);
        if (str_starts_with($trim, '--') || str_starts_with($trim, '#')) {
            continue;
        }
        $filtered[] = $line;
    }
    $clean = implode("\n", $filtered);
    $parts = preg_split('/;\s*(?:\R|$)/', $clean) ?: [];
    return array_values(array_filter(array_map('trim', $parts), fn($s) => $s !== ''));
}

foreach ($files as $file) {
    $name = basename($file);
    if (in_array($name, $applied, true)) {
        echo "Atlandı (zaten uygulandı): {$name}\n";
        continue;
    }
    echo "Uygulanıyor: {$name}...\n";
    $sql = (string)file_get_contents($file);
    foreach (splitSqlStatements($sql) as $stmtSql) {
        try {
            $pdo->exec($stmtSql);
        } catch (PDOException $e) {
            $code = (int)($e->errorInfo[1] ?? 0);
            // 1050: table exists, 1060: duplicate column, 1061: duplicate key name
            if (in_array($code, [1050, 1060, 1061], true)) {
                echo "  Not (zaten mevcut): " . $e->getMessage() . "\n";
                continue;
            }
            throw $e;
        }
    }
    $stmt = $pdo->prepare("INSERT INTO schema_migrations (migration) VALUES (?)");
    $stmt->execute([$name]);
    echo "Tamamlandı: {$name}\n";
}

require_once dirname(__DIR__) . '/api/lib/Database.php';
$db = new Database($config);
if ($db->initializeEmptyMysql()) {
    echo "İlk yönetici ve başlangıç kayıtları oluşturuldu.\n";
}
echo "Tüm migration işlemleri başarıyla tamamlandı.\n";
