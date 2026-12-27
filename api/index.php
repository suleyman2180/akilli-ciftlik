<?php
declare(strict_types=1);

/**
 * OVA Akıllı Çiftlik 3.0 - Ana API Yönlendiricisi
 */

$config = require dirname(__DIR__) . '/config/config.php';
require_once __DIR__ . '/lib/Security.php';
require_once __DIR__ . '/lib/Database.php';
require_once __DIR__ . '/lib/Auth.php';
require_once __DIR__ . '/lib/AiService.php';
require_once __DIR__ . '/lib/WeatherService.php';
require_once __DIR__ . '/lib/BackupService.php';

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

// --- CİHAZ TOKEN'LI IoT TELEMETRİ ALIMI (Oturum/CSRF gerektirmez, cihaz token'ı ile doğrulanır) ---
if ($route === 'iot/ingest' && $method === 'POST') {
    require __DIR__ . '/routes/iot.php';
    exit;
}

Auth::startSession($config);

// Herkese açık kimlik doğrulama ve durum uç noktaları
if ($route === 'health' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'app' => 'OVA Akıllı Çiftlik 3.0',
        'driver' => $db->getDriver(),
        'php_version' => PHP_VERSION,
        'time' => date('c'),
    ]);
}

if ($route === 'auth/session' && $method === 'GET') {
    $user = Auth::currentUser($db);
    if ($user) $user['farm_ids'] = Auth::farmIds($db, $user);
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
    $user['farm_ids'] = Auth::farmIds($db, $user);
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
if (isset($_SERVER['HTTP_X_USER_ID']) && $_SERVER['HTTP_X_USER_ID'] !== (string)$currentUser['id']) {
    Security::errorResponse('Oturum hesabı değişti. Yeniden giriş yapın.', 401);
}
Security::verifyCsrf();

if ($route === 'auth/change-password' && $method === 'POST') {
    $body = Security::readJsonBody();
    $currentPassword = (string)($body['current_password'] ?? '');
    $newPassword = (string)($body['new_password'] ?? '');
    if ($pwErr = Security::validatePassword($newPassword)) {
        Security::errorResponse($pwErr);
    }
    $userRow = $db->find('users', (int)$currentUser['id']);
    if (!$userRow || !password_verify($currentPassword, (string)($userRow['password_hash'] ?? ''))) {
        Security::errorResponse('Mevcut parola hatalı.', 401);
    }
    $db->update('users', (int)$currentUser['id'], [
        'password_hash' => password_hash($newPassword, PASSWORD_DEFAULT),
    ]);
    $_SESSION['must_change_password'] = false;
    $db->audit(null, (int)$currentUser['id'], 'change_password', 'users', (int)$currentUser['id']);
    Security::jsonResponse(['ok' => true, 'message' => 'Parolanız güncellendi.']);
}

$allFarms = $db->all('farms', [], 'id ASC');
$accessibleFarms = Auth::filterAccessibleFarms($currentUser, $allFarms);
$accessibleIds = array_map(fn($f) => (int)$f['id'], $accessibleFarms);

$queryFarm = $_GET['farm_id'] ?? null;
$headerFarm = $_SERVER['HTTP_X_FARM_ID'] ?? null;
if ($queryFarm !== null && $headerFarm !== null && $queryFarm !== $headerFarm) {
    Security::errorResponse('İşletme seçimleri uyuşmuyor.');
}
$requestedFarm = $queryFarm ?? $headerFarm;
if ($requestedFarm === null) {
    if (!$accessibleIds) {
        Security::errorResponse('Hesabınıza işletme atanmamış. Sistem yöneticinize başvurun.', 403);
    }
    $farmId = $accessibleIds[0];
} else {
    $farmId = filter_var($requestedFarm, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
    if ($farmId === false) {
        Security::errorResponse('İşletme numarası geçersiz.');
    }
    Auth::assertFarmAccess($currentUser, $farmId);
    if (!in_array($farmId, $accessibleIds, true)) {
        Security::errorResponse('İşletme bulunamadı.', 404);
    }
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

// Yetki kontrolü rotada, tekrar kontrolü ve tüm değişiklikler aynı kilit altında yapılır.
function createFarmRecord(Database $db, int $farmId, string $table, array $body, callable $create): never
{
    $key = trim((string)($body['idempotency_key'] ?? ''));
    if (mb_strlen($key) > 120) Security::errorResponse('İşlem anahtarı çok uzun.');
    $result = $db->farmWrite($farmId, function () use ($db, $farmId, $table, $key, $create) {
        if ($key !== '') {
            $existing = $db->all($table, ['farm_id' => $farmId, 'idempotency_key' => $key])[0] ?? null;
            if ($existing) {
                if ($table === 'stock_movements') {
                    $item = assertFarmRecord($db, 'stock_items', (int)$existing['stock_item_id'], $farmId);
                    return ['movement' => $existing, 'new_amount' => (float)$item['amount'], 'deduplicated' => true];
                }
                return ['item' => $existing, 'deduplicated' => true];
            }
        }
        return $create($key === '' ? null : $key);
    });
    Security::jsonResponse(['ok' => true] + $result, !empty($result['deduplicated']) ? 200 : 201);
}

/**
 * Tekrarsız bildirim oluşturma yardımcısı
 */
function ensureNotification(Database $db, int $farmId, string $dedupKey, array $payload, array &$notificationsCache): void
{
    foreach ($notificationsCache as $n) {
        $existingKey = (string)($n['dedup_key'] ?? (($n['title'] ?? '') . '|' . ($n['message'] ?? '')));
        if ($existingKey === $dedupKey || (($n['title'] ?? '') . '|' . ($n['message'] ?? '')) === (($payload['title'] ?? '') . '|' . ($payload['message'] ?? ''))) {
            return;
        }
    }
    $newN = $db->insert('notifications', array_merge([
        'farm_id' => $farmId,
        'level' => 'info',
        'title' => '',
        'message' => '',
        'is_read' => 0,
        'link_page' => 'dashboard',
        'dedup_key' => $dedupKey,
        'related_type' => null,
        'related_id' => null,
    ], $payload));
    $notificationsCache[] = $newN;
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

function reverseFinance(Database $db, int $farmId, array $currentUser, int $id, string $reason, bool $skipReversed = false): ?array
{
    $orig = assertFarmRecord($db, 'finance_transactions', $id, $farmId);
    $idemp = "reverse-tx-{$id}";
    foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $ex) {
        if (($ex['idempotency_key'] ?? '') === $idemp) {
            if ($skipReversed) return null;
            Security::errorResponse('Bu işlem için zaten düzeltme/iptal kaydı oluşturulmuş.', 409);
        }
    }
    $rev = $db->insert('finance_transactions', [
        'farm_id' => $farmId,
        'tx_type' => ($orig['tx_type'] ?? 'Gider') === 'Gelir' ? 'Gider' : 'Gelir',
        'category' => $orig['category'] ?? 'Genel',
        'amount' => (float)$orig['amount'],
        'tx_date' => date('Y-m-d'),
        'description' => "Düzeltme (#{$id}): {$reason}",
        'payment_method' => $orig['payment_method'] ?? 'Nakit',
        'related_type' => $orig['related_type'] ?? null,
        'related_id' => $orig['related_id'] ?? null,
        'contact_id' => $orig['contact_id'] ?? null,
        'document_path' => null,
        'idempotency_key' => $idemp,
        'is_reversal' => 1,
        'reversal_of_id' => $id,
        'created_by' => (int)$currentUser['id'],
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'reverse', 'finance_transactions', $id, ['reversal_id' => $rev['id'], 'reason' => $reason]);
    return $rev;
}

require __DIR__ . '/routes/core.php';
require __DIR__ . '/routes/operations.php';
require __DIR__ . '/routes/iot.php';
require __DIR__ . '/routes/system.php';

Security::errorResponse("Bilinmeyen API rotası: {$route}", 404);
