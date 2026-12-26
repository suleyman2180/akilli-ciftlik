<?php
declare(strict_types=1);

/**
 * PHP yerleşik sunucusu için güvenli yönlendirici
 * Kullanım: php -S 127.0.0.1:8080 router.php
 */

$uri = urldecode((string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));
$normalized = '/' . ltrim($uri, '/');

// Yol traversal veya hassas dosya/dizinlere doğrudan HTTP erişimini engelle
if (str_contains($normalized, '..')) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Erişim engellendi.';
    exit;
}

$blockedPrefixes = ['/storage', '/config', '/database', '/.git'];
foreach ($blockedPrefixes as $prefix) {
    if ($normalized === $prefix || str_starts_with($normalized, $prefix . '/')) {
        http_response_code(403);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Erişim engellendi.';
        exit;
    }
}

if (preg_match('#^/(?:\.env(?:\..*)?|\.gitignore|\.htaccess|data\.json|router\.php)$#i', $normalized)
    || preg_match('#\.(?:sql|log|bak)$#i', $normalized)
    || (str_starts_with($normalized, '/uploads/') && preg_match('#\.(?:php[0-9]?|phtml|phar|pl|py|jsp|asp|sh|cgi)$#i', $normalized))) {
    http_response_code(403);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Erişim engellendi.';
    exit;
}

$fullPath = __DIR__ . $normalized;
if ($normalized !== '/' && is_file($fullPath)) {
    return false; // Statik dosya veya api/index.php gibi PHP dosyasını normal servis et
}

if ($normalized === '/' || $normalized === '/index.html') {
    require __DIR__ . '/index.html';
    return true;
}

http_response_code(404);
header('Content-Type: text/plain; charset=utf-8');
echo 'Bulunamadı.';
return true;
