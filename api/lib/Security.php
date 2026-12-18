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

    public static function handleUpload(array $file, array $config, string $kind = 'image'): array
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
        $subDir = $kind === 'doc' ? 'docs' : 'images';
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
            'mime' => $mime,
            'size' => (int)$file['size'],
            'original_name' => basename((string)($file['name'] ?? $safeName)),
        ];
    }

    public static function cleanString(mixed $val, int $maxLen = 500): string
    {
        $s = trim((string)($val ?? ''));
        if (mb_strlen($s) > $maxLen) {
            $s = mb_substr($s, 0, $maxLen);
        }
        return $s;
    }
}
