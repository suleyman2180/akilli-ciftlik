<?php
declare(strict_types=1);

/**
 * Merkezi Yapılandırma Yükleyici
 * API anahtarları ve veritabanı bilgileri yalnızca sunucu tarafında tutulur.
 */

function loadEnvFile(string $path): array {
    if (!is_file($path)) {
        return [];
    }
    $vars = [];
    foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
        $line = trim($line);
        if ($line === '' || str_starts_with($line, '#')) {
            continue;
        }
        $pos = strpos($line, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($line, 0, $pos));
        $val = trim(substr($line, $pos + 1));
        if ((str_starts_with($val, '"') && str_ends_with($val, '"')) ||
            (str_starts_with($val, "'") && str_ends_with($val, "'"))) {
            $val = substr($val, 1, -1);
        }
        $vars[$key] = $val;
    }
    return $vars;
}

$rootDir = dirname(__DIR__);
$env = loadEnvFile($rootDir . '/.env');

function cfg(string $key, string $default = ''): string {
    global $env;
    $v = getenv($key);
    if ($v !== false && $v !== '') {
        return (string)$v;
    }
    return $env[$key] ?? $default;
}

$storageDir = cfg('STORAGE_DIR', $rootDir . '/storage');
return [
    'root_dir' => $rootDir,
    'storage_dir' => $storageDir,
    'upload_dir' => cfg('UPLOAD_DIR', $rootDir . '/uploads'),
    'backup_dir' => cfg('BACKUP_DIR', rtrim($storageDir, '/') . '/backups'),
    'db' => [
        'driver' => cfg('DB_DRIVER', 'json'), // 'mysql' or 'json'
        'host' => cfg('DB_HOST', '127.0.0.1'),
        'port' => (int)cfg('DB_PORT', '3306'),
        'name' => cfg('DB_NAME', 'akilli_ciftlik'),
        'user' => cfg('DB_USER', 'root'),
        'pass' => cfg('DB_PASS', ''),
        'charset' => 'utf8mb4',
    ],
    'security' => [
        'app_secret' => cfg('APP_SECRET', 'ova-default-dev-secret-change-in-prod'),
        'session_name' => cfg('SESSION_NAME', 'OVA_SID'),
        'max_upload_bytes' => 8 * 1024 * 1024, // 8 MB
        'allowed_image_mimes' => ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
        'allowed_doc_mimes' => ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'],
    ],
    'ai' => [
        'provider' => cfg('AI_PROVIDER', 'openai'),
        'api_url' => cfg('AI_API_URL', ''),
        'model' => cfg('AI_MODEL', 'gpt-4o-mini'),
        'api_key' => cfg('AI_API_KEY', ''),
    ],
    'weather' => [
        'provider' => cfg('WEATHER_PROVIDER', 'open-meteo'),
        'api_key' => cfg('WEATHER_API_KEY', ''),
    ],
    'map' => [
        'provider' => cfg('MAP_PROVIDER', 'osm'),
    ],
];
