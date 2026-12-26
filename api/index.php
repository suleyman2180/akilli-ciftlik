<?php
declare(strict_types=1);

/**
 * Çınar Akıllı Çiftlik - Ana API Yönlendiricisi
 */

$config = require dirname(__DIR__) . '/config/config.php';
require_once __DIR__ . '/lib/Security.php';
require_once __DIR__ . '/lib/Database.php';
require_once __DIR__ . '/lib/Auth.php';
require_once __DIR__ . '/lib/AiService.php';
require_once __DIR__ . '/lib/WeatherService.php';
require_once __DIR__ . '/lib/BackupService.php';

Auth::startSession($config);

try {
    $db = new Database($config);
} catch (Throwable $e) {
    Security::errorResponse('Veritabanı bağlantısı kurulamadı: ' . $e->getMessage(), 500);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$route = trim((string)($_GET['route'] ?? ''), '/');
if ($route === '' && isset($_SERVER['PATH_INFO'])) {
    $route = trim((string)$_SERVER['PATH_INFO'], '/');
}

// Herkese açık kimlik doğrulama ve durum uç noktaları
if ($route === 'health' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'driver' => $db->getDriver(),
        'php_version' => PHP_VERSION,
        'time' => date('c'),
    ]);
}

if ($route === 'auth/session' && $method === 'GET') {
    $user = Auth::currentUser($db);
    Security::jsonResponse([
        'ok' => true,
        'authenticated' => $user !== null,
        'user' => $user,
        'csrf_token' => Security::getCsrfToken(),
    ]);
}

if ($route === 'auth/login' && $method === 'POST') {
    $body = Security::readJsonBody();
    $user = Auth::login(
        $db,
        (string)($body['username'] ?? ''),
        (string)($body['password'] ?? ''),
        (string)($config['storage_dir'] ?? '')
    );
    Security::jsonResponse([
        'ok' => true,
        'user' => $user,
        'csrf_token' => Security::getCsrfToken(),
    ]);
}

if ($route === 'auth/logout' && $method === 'POST') {
    Auth::logout($db);
    Security::jsonResponse(['ok' => true]);
}

// Bundan sonraki tüm istekler oturum ve yazma işlemlerinde CSRF gerektirir
$currentUser = Auth::requireAuth($db);
Security::verifyCsrf();

if ($route === 'auth/change-password' && $method === 'POST') {
    $body = Security::readJsonBody();
    $currentPassword = (string)($body['current_password'] ?? '');
    $newPassword = (string)($body['new_password'] ?? '');
    if (strlen($newPassword) < 6) {
        Security::errorResponse('Yeni parola en az 6 karakter olmalıdır.');
    }
    $userRow = $db->find('users', (int)$currentUser['id']);
    if (!$userRow || !password_verify($currentPassword, (string)($userRow['password_hash'] ?? ''))) {
        Security::errorResponse('Mevcut parola hatalı.', 401);
    }
    $db->update('users', (int)$currentUser['id'], [
        'password_hash' => password_hash($newPassword, PASSWORD_DEFAULT),
    ]);
    $db->audit(null, (int)$currentUser['id'], 'change_password', 'users', (int)$currentUser['id']);
    Security::jsonResponse(['ok' => true, 'message' => 'Parolanız güncellendi.']);
}

$farmId = (int)($_GET['farm_id'] ?? $_SERVER['HTTP_X_FARM_ID'] ?? 1);
if ($farmId <= 0) {
    $farms = $db->all('farms', [], 'id ASC');
    $farmId = (int)($farms[0]['id'] ?? 1);
}

/**
 * İşletme izolasyonu kontrolü: Kayıt ilgili işletmeye ait mi?
 */
function assertFarmRecord(Database $db, string $table, int $id, int $farmId): array
{
    $row = $db->find($table, $id);
    if (!$row || (int)($row['farm_id'] ?? 0) !== $farmId) {
        Security::errorResponse('Kayıt bulunamadı veya bu işletmeye ait değil.', 404);
    }
    return $row;
}

/**
 * Ahır doluluk sayılarını gerçek aktif hayvanlara göre senkronize et
 */
function recalculateBarnOccupancy(Database $db, int $farmId): void
{
    $barns = $db->all('barns', ['farm_id' => $farmId]);
    $animals = $db->all('animals', ['farm_id' => $farmId]);
    $activeAnimals = array_filter($animals, fn($a) => ($a['status'] ?? 'aktif') === 'aktif');
    foreach ($barns as $b) {
        $count = 0;
        foreach ($activeAnimals as $a) {
            if ((int)($a['barn_id'] ?? 0) === (int)$b['id'] || ($a['barn_name'] ?? '') === ($b['name'] ?? '')) {
                $count++;
            }
        }
        $db->update('barns', (int)$b['id'], ['occupied' => $count]);
    }
}

require __DIR__ . '/routes/core.php';
require __DIR__ . '/routes/operations.php';
require __DIR__ . '/routes/system.php';

Security::errorResponse("Bilinmeyen API rotası: {$route}", 404);
