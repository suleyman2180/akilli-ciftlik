<?php
declare(strict_types=1);

class Security
{
    public static function jsonResponse(array $data, int $status = 200): never
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('X-Content-Type-Options: nosniff');
        header('X-Frame-Options: SAMEORIGIN');
        header('Referrer-Policy: strict-origin-when-cross-origin');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function errorResponse(string $message, int $status = 400, array $extra = []): never
    {
        self::jsonResponse(array_merge(['ok' => false, 'error' => $message], $extra), $status);
    }

    public static function readJsonBody(): array
    {
        $raw = file_get_contents('php://input');
        if ($raw === false || trim($raw) === '') {
            return [];
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            self::errorResponse('Geçersiz JSON gövdesi', 400);
        }
        return $decoded;
    }

    public static function getCsrfToken(): string
    {
        if (empty($_SESSION['csrf_token'])) {
            $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
        }
        return $_SESSION['csrf_token'];
    }

    public static function verifyCsrf(): void
    {
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if (in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
            return;
        }
        $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (empty($_SESSION['csrf_token']) || !hash_equals($_SESSION['csrf_token'], $token)) {
            self::errorResponse('Güvenlik doğrulaması (CSRF) başarısız. Sayfayı yenileyin.', 403);
        }
    }

    public static function handleUpload(array $file, array $config, string $kind, int $farmId): array
    {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            self::errorResponse('Dosya yüklenemedi (hata kodu: ' . ($file['error'] ?? -1) . ')', 400);
        }
        $maxBytes = (int)($config['security']['max_upload_bytes'] ?? (8 * 1024 * 1024));
        if (($file['size'] ?? 0) > $maxBytes || ($file['size'] ?? 0) <= 0) {
            self::errorResponse('Dosya boyutu geçersiz veya 8 MB sınırını aşıyor.', 400);
        }
        $tmpPath = $file['tmp_name'];
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($tmpPath) ?: '';
        $allowed = $kind === 'doc'
            ? ($config['security']['allowed_doc_mimes'] ?? [])
            : ($config['security']['allowed_image_mimes'] ?? []);

        if (!in_array($mime, $allowed, true)) {
            self::errorResponse('Desteklenmeyen dosya türü: ' . $mime, 400);
        }

        $extMap = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            'image/gif' => 'gif',
            'application/pdf' => 'pdf',
            'text/plain' => 'txt',
        ];
        $ext = $extMap[$mime] ?? 'bin';
        $subDir = 'farm-' . $farmId . '/' . ($kind === 'doc' ? 'docs' : 'images');
        $targetDir = rtrim($config['upload_dir'], '/') . '/' . $subDir;
        if (!is_dir($targetDir)) {
            mkdir($targetDir, 0775, true);
        }

        $safeName = bin2hex(random_bytes(16)) . '.' . $ext;
        $targetPath = $targetDir . '/' . $safeName;
        if (!move_uploaded_file($tmpPath, $targetPath)) {
            self::errorResponse('Dosya sunucuya kaydedilemedi.', 500);
        }

        return [
            'path' => 'uploads/' . $subDir . '/' . $safeName,
            'url' => 'uploads/' . $subDir . '/' . $safeName,
            'mime' => $mime,
            'size' => (int)$file['size'],
            'original_name' => basename((string)($file['name'] ?? $safeName)),
        ];
    }

    /**
     * New upload paths carry an immutable farm prefix; pre-upgrade paths may
     * only be served when the farm already owns an existing record referencing them.
     */
    public static function assertUploadAccess(Database $db, string $path, int $farmId): void
    {
        if (!str_starts_with($path, 'uploads/')) return;
        if (preg_match('#^uploads/farm-([1-9][0-9]*)/(?:docs|images)/[a-f0-9]{32}\.(?:pdf|txt|jpg|png|webp|gif)$#D', $path, $m)) {
            if ((int)$m[1] === $farmId) return;
            self::errorResponse('Dosya bu işletmeye ait değil.', 403);
        }
        if (!preg_match('#^uploads/(?:docs|images)/[a-f0-9]{32}\.(?:pdf|txt|jpg|png|webp|gif)$#D', $path)) {
            self::errorResponse('Geçersiz özel dosya yolu.', 404);
        }
        foreach (['farm_documents' => 'file_path', 'farm_photos' => 'file_path', 'finance_transactions' => 'document_path', 'animals' => 'photo', 'barns' => 'photo_url', 'equipment' => 'photo_url'] as $table => $column) {
            foreach ($db->all($table, ['farm_id' => $farmId]) as $row) {
                if (($row[$column] ?? '') === $path) return;
            }
        }
        if (($db->find('farms', $farmId)['logo_url'] ?? '') === $path) return;
        foreach ($db->all('fields', ['farm_id' => $farmId]) as $field) {
            $photos = $field['photos'] ?? [];
            if (is_string($photos)) $photos = json_decode($photos, true) ?: [];
            if (is_array($photos) && in_array($path, $photos, true)) return;
        }
        self::errorResponse('Dosya bulunamadı veya bu işletmeye ait değil.', 404);
    }

    public static function serveUpload(Database $db, array $config, string $path, int $farmId): never
    {
        self::assertUploadAccess($db, $path, $farmId);
        $root = realpath($config['upload_dir']);
        $expected = $root === false ? false : $root . DIRECTORY_SEPARATOR . substr($path, strlen('uploads/'));
        $file = $expected === false ? false : realpath($expected);
        // Refuse aliases, even when the symlink target stays inside uploads.
        if ($file === false || $file !== $expected || !str_starts_with($file, $root . DIRECTORY_SEPARATOR) || !is_file($file) || !is_readable($file)) {
            self::errorResponse('Dosya bulunamadı.', 404);
        }
        $mime = (new finfo(FILEINFO_MIME_TYPE))->file($file);
        $allowed = array_merge($config['security']['allowed_doc_mimes'], $config['security']['allowed_image_mimes']);
        if (!in_array($mime, $allowed, true)) self::errorResponse('Dosya türü desteklenmiyor.', 404);
        header('Content-Type: ' . $mime);
        header('Content-Disposition: ' . (str_starts_with($mime, 'image/') ? 'inline' : 'attachment') . '; filename="' . basename($file) . '"');
        header('Cache-Control: private, no-store');
        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: no-referrer');
        header('Content-Length: ' . filesize($file));
        session_write_close();
        readfile($file);
        exit;
    }

    /**
     * Harici URL doğrulaması (SSRF koruması)
     */
    public static function validateExternalUrl(string $url, bool $allowLocal = false): array
    {
        $url = trim($url);
        if ($url === '' || !filter_var($url, FILTER_VALIDATE_URL)) {
            return ['ok' => false, 'error' => 'Geçersiz API URL formatı.'];
        }
        $parts = parse_url($url);
        if (!is_array($parts)) {
            return ['ok' => false, 'error' => 'URL ayrıştırılamadı.'];
        }
        $scheme = strtolower((string)($parts['scheme'] ?? ''));
        if (!in_array($scheme, ['http', 'https'], true)) {
            return ['ok' => false, 'error' => 'Yalnızca HTTP/HTTPS protokollerine izin verilir.'];
        }
        if (isset($parts['user']) || isset($parts['pass'])) {
            return ['ok' => false, 'error' => 'URL içinde kimlik bilgisi kullanılamaz.'];
        }
        $host = strtolower(trim((string)($parts['host'] ?? ''), '[]'));
        if ($host === '' || in_array($host, ['metadata.google.internal', 'metadata.goog', '0.0.0.0'], true)) {
            return ['ok' => false, 'error' => 'Engellenmiş veya geçersiz hedef sunucu.'];
        }

        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        foreach ($ips as $ip) {
            if (self::isBlockedIp($ip, $allowLocal)) {
                return ['ok' => false, 'error' => 'Özel ağ veya yerel hedef adreslere istek engellendi.'];
            }
        }
        if (!$ips && !$allowLocal && ($host === 'localhost' || str_ends_with($host, '.local') || str_ends_with($host, '.internal'))) {
            return ['ok' => false, 'error' => 'Yerel/dahili alan adlarına istek engellendi.'];
        }

        return ['ok' => true, 'url' => $url];
    }

    private static function isBlockedIp(string $ip, bool $allowLocal): bool
    {
        // Cloud metadata ve link-local adreslerini her zaman engelle
        if (str_starts_with($ip, '169.254.') || str_starts_with($ip, '0.') || str_starts_with(strtolower($ip), 'fe80:')) {
            return true;
        }
        if ($allowLocal) {
            return false;
        }
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
    }

    /**
     * API anahtarları için AES-256-GCM şifreleme
     */
    public static function encryptSecret(string $plain, string $secret): string
    {
        if ($plain === '' || str_starts_with($plain, 'enc:v1:')) {
            return $plain;
        }
        if (!function_exists('openssl_encrypt') || $secret === '') {
            return $plain;
        }
        $key = hash('sha256', $secret, true);
        $iv = random_bytes(12);
        $tag = '';
        $cipher = openssl_encrypt($plain, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        if ($cipher === false || $tag === '') {
            return $plain;
        }
        return 'enc:v1:' . base64_encode($iv . $tag . $cipher);
    }

    public static function decryptSecret(string $stored, string $secret): string
    {
        if (!str_starts_with($stored, 'enc:v1:')) {
            return $stored;
        }
        if (!function_exists('openssl_decrypt') || $secret === '') {
            return '';
        }
        $raw = base64_decode(substr($stored, 7), true);
        if ($raw === false || strlen($raw) <= 28) {
            return '';
        }
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $cipher = substr($raw, 28);
        $key = hash('sha256', $secret, true);
        $plain = openssl_decrypt($cipher, 'aes-256-gcm', $key, OPENSSL_RAW_DATA, $iv, $tag);
        return $plain === false ? '' : $plain;
    }

    /**
     * Kalıcı dosya kilitlemeli hız sınırı (Rate Limiting)
     */
    public static function checkRateLimit(string $storageDir, string $key, int $maxAttempts = 5, int $windowSec = 900): array
    {
        $path = rtrim($storageDir, '/') . '/rate_limits.json';
        $now = time();
        $allowed = true;
        $retryAfter = 0;

        self::mutateRateLimits($path, $now, $windowSec, function (&$data) use ($key, $maxAttempts, $now, $windowSec, &$allowed, &$retryAfter) {
            $entry = $data[$key] ?? null;
            if (is_array($entry) && ($entry['count'] ?? 0) >= $maxAttempts) {
                $expires = (int)($entry['first_at'] ?? $now) + $windowSec;
                if ($expires > $now) {
                    $allowed = false;
                    $retryAfter = $expires - $now;
                } else {
                    unset($data[$key]);
                }
            }
        });

        return ['allowed' => $allowed, 'retry_after' => $retryAfter];
    }

    public static function recordRateLimitFailure(string $storageDir, string $key, int $windowSec = 900): void
    {
        $path = rtrim($storageDir, '/') . '/rate_limits.json';
        $now = time();
        self::mutateRateLimits($path, $now, $windowSec, function (&$data) use ($key, $now, $windowSec) {
            $entry = $data[$key] ?? null;
            if (!is_array($entry) || ((int)($entry['first_at'] ?? 0) + $windowSec) <= $now) {
                $data[$key] = ['count' => 1, 'first_at' => $now, 'last_at' => $now];
            } else {
                $data[$key]['count'] = (int)$entry['count'] + 1;
                $data[$key]['last_at'] = $now;
            }
        });
    }

    public static function clearRateLimit(string $storageDir, string $key): void
    {
        $path = rtrim($storageDir, '/') . '/rate_limits.json';
        if (!is_file($path)) {
            return;
        }
        self::mutateRateLimits($path, time(), 900, function (&$data) use ($key) {
            unset($data[$key]);
        });
    }

    private static function mutateRateLimits(string $path, int $now, int $windowSec, callable $fn): void
    {
        $dir = dirname($path);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $fp = fopen($path, 'c+');
        if (!$fp) {
            return;
        }
        flock($fp, LOCK_EX);
        try {
            $raw = stream_get_contents($fp);
            $data = json_decode($raw ?: '{}', true);
            if (!is_array($data)) {
                $data = [];
            }
            foreach ($data as $k => $v) {
                if (!is_array($v) || ((int)($v['last_at'] ?? 0) + $windowSec) <= $now) {
                    unset($data[$k]);
                }
            }
            $fn($data);
            ftruncate($fp, 0);
            rewind($fp);
            fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE));
            fflush($fp);
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    public static function cleanString(mixed $val, int $maxLen = 500): string
    {
        $s = trim((string)($val ?? ''));
        if (mb_strlen($s) > $maxLen) {
            $s = mb_substr($s, 0, $maxLen);
        }
        return $s;
    }

    public static function validatePassword(string $password): ?string
    {
        if (mb_strlen($password, 'UTF-8') < 8 || strlen($password) > 72 || str_contains($password, "\0")) {
            return 'Parola en az 8 karakter ve en fazla 72 bayt olmalıdır.';
        }
        return null;
    }

    public static function sanitizeLocalOrHttpPath(string $path, int $maxLen = 500): string
    {
        $p = self::cleanString($path, $maxLen);
        if ($p === '') {
            return '';
        }
        if (str_contains($p, '..') || str_contains($p, "\0") || preg_match('#^\s*(?:javascript|data|vbscript):#i', $p)) {
            self::errorResponse('Geçersiz dosya yolu veya URL.', 400);
        }
        return $p;
    }
}
