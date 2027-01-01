<?php
declare(strict_types=1);

/**
 * OVA Akıllı Çiftlik 3.0 - Kapsamlı API Entegrasyon Test Paketi
 * İzole geçici sunucu ve geçici storage dizini üzerinde çalışır; gerçek veriye dokunmaz.
 */

$rootDir = dirname(__DIR__);
$tmpBase = sys_get_temp_dir() . '/ova-api-test-' . bin2hex(random_bytes(4));
$storageDir = $tmpBase . '/storage';
$uploadDir = $tmpBase . '/uploads';
$backupDir = $storageDir . '/backups';
mkdir($storageDir, 0775, true);
mkdir($uploadDir, 0775, true);
mkdir($backupDir, 0775, true);

$port = random_int(18100, 18999);
$initPass = bin2hex(random_bytes(20));
$env = [
    'DB_DRIVER' => 'json',
    'STORAGE_DIR' => $storageDir,
    'UPLOAD_DIR' => $uploadDir,
    'BACKUP_DIR' => $backupDir,
    'INITIAL_ADMIN_PASSWORD' => $initPass,
    'APP_SECRET' => 'test-secret-key-ova-3',
];

// SQL testinde yalnızca açıkça belirtilmiş, boş bir test veritabanı kullanılır.
if (in_array('--mysql', $argv, true)) {
    $name = (string)getenv('DB_NAME');
    if (!preg_match('/^ova_test_[A-Za-z0-9_]+$/D', $name) || !getenv('DB_USER')) {
        throw new RuntimeException('DB_NAME=ova_test_... ve DB_USER gerekli.');
    }
    $host = getenv('DB_HOST') ?: '127.0.0.1';
    $portDb = (int)(getenv('DB_PORT') ?: 3306);
    $pdo = new PDO("mysql:host=$host;port=$portDb;dbname=$name;charset=utf8mb4", getenv('DB_USER'), (string)getenv('DB_PASS'));
    if ($pdo->query('SHOW TABLES')->fetchColumn() !== false) {
        throw new RuntimeException('Test veritabanı boş olmalıdır.');
    }
    $env += ['DB_HOST' => $host, 'DB_PORT' => (string)$portDb, 'DB_NAME' => $name, 'DB_USER' => getenv('DB_USER')];
    $env['DB_DRIVER'] = 'mysql';
    for ($i = 0; $i < 2; $i++) {
        $migrate = proc_open([PHP_BINARY, $rootDir . '/database/migrate.php'], [STDIN, STDOUT, STDERR], $pipes, $rootDir, array_merge(getenv(), $env));
        if (!is_resource($migrate) || proc_close($migrate) !== 0) throw new RuntimeException('Migration tamamlanamadı.');
    }
}

$descriptors = [
    0 => ['pipe', 'r'],
    1 => ['file', $tmpBase . '/server.out.log', 'w'],
    2 => ['file', $tmpBase . '/server.err.log', 'w'],
];
$cmd = [PHP_BINARY, '-S', "127.0.0.1:{$port}", '-t', $rootDir, $rootDir . '/router.php'];
$proc = proc_open($cmd, $descriptors, $pipes, $rootDir, array_merge(getenv(), $env));
if (!is_resource($proc)) {
    fwrite(STDERR, "Test PHP sunucusu başlatılamadı.\n");
    exit(1);
}

$cookieFile = $tmpBase . '/cookies.txt';
$baseUrl = "http://127.0.0.1:{$port}";

register_shutdown_function(function () use ($proc, $tmpBase) {
    if (is_resource($proc)) {
        proc_terminate($proc);
        proc_close($proc);
    }
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($tmpBase, FilesystemIterator::SKIP_DOTS),
        RecursiveIteratorIterator::CHILD_FIRST
    );
    foreach ($it as $f) {
        $f->isDir() ? @rmdir($f->getPathname()) : @unlink($f->getPathname());
    }
    @rmdir($tmpBase);
});

// Sunucu hazır olana kadar bekle
$ready = false;
for ($i = 0; $i < 40; $i++) {
    $ch = curl_init($baseUrl . '/api/index.php?route=health');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 2]);
    $out = curl_exec($ch);
    $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($code === 200 && str_contains((string)$out, 'OVA')) {
        $ready = true;
        break;
    }
    usleep(100000);
}
if (!$ready) {
    fwrite(STDERR, "Sunucu zamanında yanıt vermedi.\n");
    exit(1);
}

$passed = 0;
$failed = 0;
$csrfToken = '';

function assertTrue(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [OK] {$label}\n";
    } else {
        $failed++;
        fwrite(STDERR, "  [FAIL] {$label}\n");
    }
}

function apiReq(string $method, string $route, ?array $body = null, array $headers = [], ?int $farmId = null): array
{
    global $baseUrl, $cookieFile, $csrfToken;
    $url = $baseUrl . '/api/index.php?route=' . urlencode($route);
    if ($farmId !== null) {
        $url .= '&farm_id=' . $farmId;
    }
    $ch = curl_init($url);
    $hdrs = ['Content-Type: application/json'];
    if ($csrfToken !== '') {
        $hdrs[] = 'X-CSRF-Token: ' . $csrfToken;
    }
    foreach ($headers as $h) {
        $hdrs[] = $h;
    }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => $hdrs,
        CURLOPT_COOKIEJAR => $cookieFile,
        CURLOPT_COOKIEFILE => $cookieFile,
        CURLOPT_TIMEOUT => 10,
    ]);
    if ($body !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_UNESCAPED_UNICODE));
    }
    $raw = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $json = json_decode((string)$raw, true);
    return ['status' => $status, 'body' => is_array($json) ? $json : ['raw' => $raw]];
}

function rawGet(string $path): int
{
    global $baseUrl;
    $ch = curl_init($baseUrl . $path);
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 5]);
    curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return $status;
}

echo "1. Sağlık, Güvenlik & Oturum Testleri\n";
$r = apiReq('GET', 'health');
assertTrue($r['status'] === 200 && ($r['body']['ok'] ?? false) === true, 'GET health returns 200');
assertTrue(($r['body']['driver'] ?? null) === $env['DB_DRIVER'], 'Health reports the selected database driver');
assertTrue(str_contains((string)($r['body']['app'] ?? ''), 'OVA'), 'Brand name is OVA');

assertTrue(rawGet('/storage/db.json') === 403, 'router.php blocks /storage/');
assertTrue(rawGet('/config/config.php') === 403, 'router.php blocks /config/');
assertTrue(rawGet('/data.json') === 403, 'router.php blocks /data.json');
assertTrue(rawGet('/HANDOFF.md') === 403, 'router.php blocks .md files');
assertTrue(rawGet('/uploads/docs/private.pdf') === 403, 'router blocks direct private document URLs');
assertTrue(rawGet('/uploads/images/private.png') === 403, 'router blocks direct private image URLs');
assertTrue(rawGet('/uploads/shell.php') === 403, 'router.php blocks PHP execution under /uploads/');

$r = apiReq('GET', 'bootstrap');
assertTrue($r['status'] === 401, 'Unauthenticated bootstrap rejected with 401');

$r = apiReq('GET', 'auth/session');
assertTrue($r['status'] === 200 && !empty($r['body']['csrf_token']), 'auth/session provides CSRF token');
$csrfToken = (string)$r['body']['csrf_token'];

$r = apiReq('POST', 'auth/login', ['username' => 'admin', 'password' => 'wrongpass']);
assertTrue($r['status'] === 401, 'Wrong password rejected with 401');

$r = apiReq('POST', 'auth/login', ['username' => 'admin', 'password' => $initPass]);
assertTrue($r['status'] === 200 && ($r['body']['ok'] ?? false) === true, 'Admin login succeeds');
$csrfToken = (string)($r['body']['csrf_token'] ?? $csrfToken);

echo "2. Parola Politikası & İşletme İzolasyonu Testleri\n";
$r = apiReq('POST', 'users', [
    'username' => 'weakuser',
    'full_name' => 'Weak User',
    'password' => '123456',
    'role' => 'worker',
]);
assertTrue($r['status'] === 400, 'Password under 8 chars rejected');

$r = apiReq('POST', 'farms', ['name' => 'İkinci Çiftlik', 'city' => 'İzmir', 'district' => 'Aliağa']);
assertTrue($r['status'] === 201, 'Second farm created');
$farm2Id = (int)$r['body']['item']['id'];

if ($env['DB_DRIVER'] === 'json') {
    $store = json_decode(file_get_contents($storageDir . '/db.json'), true, 512, JSON_THROW_ON_ERROR);
    assertTrue(in_array($farm2Id, array_column($store['farms'], 'id'), true), 'New farm persists in the JSON database');
}

$r = apiReq('POST', 'users', [
    'username' => 'mgr1',
    'full_name' => 'Birinci İşletme Yöneticisi',
    'password' => 'ManagerPass123!',
    'role' => 'manager',
    'allowed_farm_ids' => [1],
]);
assertTrue($r['status'] === 201, 'Manager restricted to farm 1 created');

$managerId = (int)$r['body']['item']['id'];
$r = apiReq('POST', 'users', ['username' => 'short', 'full_name' => 'Test', 'password' => 'şŞıİ']);
assertTrue($r['status'] === 400, 'Password length counts Unicode characters');
$r = apiReq('GET', 'bootstrap', null, [], 999999);
assertTrue($r['status'] === 404, 'Missing farm never falls back to the first farm');
$r = apiReq('GET', 'fields', null, ["X-Farm-Id: $farm2Id"], 1);
assertTrue($r['status'] === 400, 'Conflicting farm selectors rejected');
$r = apiReq('GET', 'fields', null, [], 0);
assertTrue($r['status'] === 400, 'Invalid explicit farm ID rejected');
$r = apiReq('PATCH', "users/$managerId", ['allowed_farm_ids' => [999999]]);
assertTrue($r['status'] === 400, 'Nonexistent farm assignment rejected');
$r = apiReq('PATCH', "users/$managerId", ['allowed_farm_ids' => [1, 'invalid']]);
assertTrue($r['status'] === 400, 'Partially malformed assignment rejected');

// A synthetic document is uploaded to the second farm, not the default farm.
$fixture = $tmpBase . '/receipt.pdf';
file_put_contents($fixture, "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n");
$ch = curl_init($baseUrl . '/api/index.php?route=upload&farm_id=' . $farm2Id);
curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_COOKIEFILE => $cookieFile,
    CURLOPT_HTTPHEADER => ['X-CSRF-Token: ' . $csrfToken],
    CURLOPT_POSTFIELDS => ['kind' => 'doc', 'file' => new CURLFile($fixture, 'application/pdf', 'receipt.pdf')],
]);
$uploadBody = json_decode((string)curl_exec($ch), true);
$uploadStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
$privatePath = (string)($uploadBody['file']['path'] ?? '');
assertTrue($uploadStatus === 201 && $privatePath !== '', 'Private document upload succeeds');
$downloadRoute = 'files/' . substr($privatePath, strlen('uploads/'));
$r = apiReq('POST', "farms/$farm2Id/documents", ['title' => 'Receipt', 'file_path' => $privatePath], [], $farm2Id);
assertTrue($r['status'] === 201, 'Owner farm can attach uploaded document');
$r = apiReq('GET', $downloadRoute, null, [], $farm2Id);
assertTrue($r['status'] === 200 && ($r['body']['raw'] ?? '') === file_get_contents($fixture), 'Owner farm downloads original private bytes');
assertTrue(rawGet('/api/index.php?route=' . urlencode($downloadRoute) . '&farm_id=' . $farm2Id) === 401, 'Anonymous private download rejected');
assertTrue(rawGet('/' . $privatePath) === 403, 'Direct upload URL rejected');
$ch = curl_init($baseUrl . '/api/index.php?route=' . urlencode($downloadRoute) . '&farm_id=' . $farm2Id);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HEADER => true, CURLOPT_COOKIEFILE => $cookieFile]);
$downloadHeaders = (string)curl_exec($ch);
assertTrue((bool)preg_match('/^Cache-Control:.*no-store/im', $downloadHeaders), 'Private download cannot be cached');
assertTrue((bool)preg_match('/^Content-Disposition: attachment/im', $downloadHeaders), 'Document is downloaded as an attachment');
curl_close($ch);
// Seed pre-upgrade metadata directly: this simulates an existing private upload.
$legacyName = str_repeat('a', 32) . '.pdf';
$legacyPath = 'uploads/docs/' . $legacyName;
mkdir($uploadDir . '/docs', 0775, true);
copy($fixture, $uploadDir . '/docs/' . $legacyName);
if ($env['DB_DRIVER'] === 'mysql') {
    $pdo->prepare('INSERT INTO farm_documents (farm_id, title, doc_type, file_path) VALUES (?, ?, ?, ?)')
        ->execute([$farm2Id, 'Legacy receipt', 'Tapu', $legacyPath]);
} else {
    $dbFile = $storageDir . '/db.json';
    $legacyStore = json_decode(file_get_contents($dbFile), true, 512, JSON_THROW_ON_ERROR);
    $legacyId = ++$legacyStore['_meta']['auto_ids']['farm_documents'];
    $legacyStore['farm_documents'][] = ['id' => $legacyId, 'farm_id' => $farm2Id, 'title' => 'Legacy receipt', 'doc_type' => 'Tapu', 'file_path' => $legacyPath];
    file_put_contents($dbFile, json_encode($legacyStore, JSON_UNESCAPED_UNICODE), LOCK_EX);
}
$legacyRoute = 'files/docs/' . $legacyName;
$r = apiReq('GET', $legacyRoute, null, [], $farm2Id);
assertTrue($r['status'] === 200 && ($r['body']['raw'] ?? '') === file_get_contents($fixture), 'Owner retains access to a legacy linked upload');
assertTrue(rawGet('/' . $legacyPath) === 403, 'Legacy upload cannot be fetched directly');
// A farm logo from the old layout must remain readable only by its owner.
$legacyLogo = 'uploads/images/' . str_repeat('b', 32) . '.png';
mkdir($uploadDir . '/images', 0775, true);
$png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR6kAAAAASUVORK5CYII=');
file_put_contents($uploadDir . '/' . substr($legacyLogo, 8), $png);
if ($env['DB_DRIVER'] === 'mysql') {
    $pdo->prepare('UPDATE farms SET logo_url=? WHERE id=?')->execute([$legacyLogo, $farm2Id]);
} else {
    $dbFile = $storageDir . '/db.json';
    $legacyStore = json_decode(file_get_contents($dbFile), true, 512, JSON_THROW_ON_ERROR);
    foreach ($legacyStore['farms'] as &$farmRow) if ((int)$farmRow['id'] === (int)$farm2Id) $farmRow['logo_url'] = $legacyLogo;
    unset($farmRow);
    file_put_contents($dbFile, json_encode($legacyStore, JSON_UNESCAPED_UNICODE), LOCK_EX);
}
$logoRoute = 'files/' . substr($legacyLogo, 8);
$r = apiReq('GET', $logoRoute, null, [], $farm2Id);
assertTrue($r['status'] === 200 && ($r['body']['raw'] ?? '') === $png, 'Legacy farm logo remains readable for its owner');
assertTrue(rawGet('/' . $legacyLogo) === 403, 'Direct legacy logo URL denied');
// Even a path whose prefix belongs to another farm must not be followed through a symlink.
$aliasDir = $uploadDir . '/farm-1/docs';
mkdir($aliasDir, 0775, true);
$aliasName = str_repeat('c', 32) . '.pdf';
assertTrue(symlink($uploadDir . '/' . substr($privatePath, 8), $aliasDir . '/' . $aliasName), 'Create synthetic cross-farm symlink');
assertTrue(apiReq('GET', 'files/farm-1/docs/' . $aliasName, null, [], 1)['status'] === 404, 'Symlink alias cannot read another farm upload');
$r = apiReq('GET', 'files/../config/config.php', null, [], $farm2Id);
assertTrue($r['status'] === 404, 'Download route rejects traversal');


// Manager olarak giriş yap ve farm 2 erişim engelini doğrula
apiReq('POST', 'auth/logout');
$r = apiReq('POST', 'auth/login', ['username' => 'mgr1', 'password' => 'ManagerPass123!']);
assertTrue($r['status'] === 200, 'Manager login succeeds');
$csrfToken = (string)($r['body']['csrf_token'] ?? $csrfToken);
$r = apiReq('GET', $downloadRoute, null, [], 1);
assertTrue(in_array($r['status'], [403, 404], true), 'Other farm cannot download private document');
$r = apiReq('POST', 'farms/1/documents', ['title' => 'Forged', 'file_path' => $privatePath], [], 1);
assertTrue(in_array($r['status'], [403, 404], true), 'Other farm cannot attach private document by path');
assertTrue(apiReq('GET', $logoRoute, null, [], 1)['status'] === 404, 'Other farm cannot read legacy logo');
assertTrue(apiReq('PATCH', 'farms/1', ['logo_url' => $legacyLogo], [], 1)['status'] === 404, 'Other farm cannot claim legacy logo');
assertTrue(apiReq('POST', 'animals', ['tag_id' => 'Forgery', 'photo' => $legacyLogo], [], 1)['status'] === 404, 'Other farm cannot claim legacy file via animal photo');
assertTrue(apiReq('POST', 'barns', ['name' => 'Forgery', 'photo_url' => $legacyLogo], [], 1)['status'] === 404, 'Other farm cannot claim legacy file via barn photo');
assertTrue(apiReq('POST', 'equipment', ['name' => 'Forgery', 'photo_url' => $legacyLogo], [], 1)['status'] === 404, 'Other farm cannot claim legacy file via equipment photo');
assertTrue(apiReq('POST', 'migrate-legacy', ['legacy_data' => ['animals' => [['id'=>'forged','photo'=>$legacyLogo]]]], [], 1)['status'] === 404, 'Other farm cannot claim legacy file via import');
assertTrue(apiReq('GET', $legacyRoute, null, [], 1)['status'] === 404, 'Other farm cannot read legacy linked uploads');
assertTrue(apiReq('POST', 'farms/1/documents', ['title' => 'Forged legacy', 'file_path' => $legacyPath], [], 1)['status'] === 404, 'Other farm cannot claim legacy file by path');



$r = apiReq('GET', 'bootstrap', null, [], $farm2Id);
assertTrue($r['status'] === 403, 'Manager blocked from unauthorized farm_id on bootstrap (403)');
$r = apiReq('GET', 'fields', null, [], $farm2Id);
assertTrue($r['status'] === 403, 'Manager blocked from unauthorized farm_id on fields (403)');
$r = apiReq('GET', 'audit-logs', null, [], 1);
$hasNullFarmAudit = false;
foreach (($r['body']['items'] ?? []) as $log) {
    if ((int)($log['farm_id'] ?? 0) !== 1) {
        $hasNullFarmAudit = true;
    }
}
assertTrue($r['status'] === 200 && !$hasNullFarmAudit, 'Manager audit-logs do not leak farm_id=null records');

foreach (['backups', 'backups/export'] as $route) {
    assertTrue(apiReq('GET', $route)['status'] === 403, "Manager cannot read global $route");
}
foreach (['backups/create', 'settings'] as $route) {
    assertTrue(apiReq('POST', $route, [])['status'] === 403, "Manager cannot write global $route");
}
$r = apiReq('GET', 'bootstrap');
assertTrue($r['status'] === 200 && array_column($r['body']['farms'], 'id') === [1], 'Default farm is in the account permission list');

// Tekrar admin girişi
apiReq('POST', 'auth/logout');
$r = apiReq('POST', 'auth/login', ['username' => 'admin', 'password' => $initPass]);
$csrfToken = (string)($r['body']['csrf_token'] ?? $csrfToken);

$r = apiReq('PATCH', "users/$managerId", ['allowed_farm_ids' => []]);
assertTrue($r['status'] === 200 && ($r['body']['item']['allowed_farm_ids'] ?? null) === [], 'Empty list revokes all access');
$r = apiReq('POST', 'auth/login', ['username' => 'mgr1', 'password' => 'ManagerPass123!']);
assertTrue($r['status'] === 200 && apiReq('GET', 'bootstrap')['status'] === 403, 'No default farm after access is revoked');
assertTrue(apiReq('GET', 'fields', null, [], 1)['status'] === 403, 'Explicit farm rejected after revocation');
$r = apiReq('POST', 'auth/login', ['username' => 'admin', 'password' => $initPass]);
$csrfToken = (string)$r['body']['csrf_token'];

echo "3. Kalıcı Parsel Arşivi, Arazi & Toprak Analizi Testleri\n";
$poly = json_encode(['type' => 'Polygon', 'coordinates' => [[[26.97, 38.79], [26.975, 38.79], [26.975, 38.795], [26.97, 38.795], [26.97, 38.79]]]]);
$r = apiReq('POST', 'parcel-archives', [
    'city' => 'İzmir',
    'district' => 'Aliağa',
    'neighborhood' => 'Güzelhisar',
    'block_no' => '101',
    'parcel_no' => '5',
    'area_dekar' => 14.2,
    'deed_area_dekar' => 14.5,
    'polygon_geojson' => $poly,
]);
assertTrue($r['status'] === 201 && ($r['body']['count'] ?? 0) === 1, 'Parcel archive persisted');
$r = apiReq('GET', 'parcel-archives');
assertTrue($r['status'] === 200 && count($r['body']['items'] ?? []) === 1, 'Parcel archive retrieved across requests');

$parcel = $r['body']['items'][0];
$parcel['block_no'] = '202';
$invalidParcel = array_merge($parcel, ['parcel_no' => '3', 'polygon_geojson' => ['type' => 'Polygon', 'coordinates' => [[[26, 38], [27, 38], [27, 39], [26, 39]]]]]);
$r = apiReq('POST', 'parcel-archives', ['items' => [$parcel, $invalidParcel]]);
assertTrue($r['status'] === 400, 'Unclosed GeoJSON ring rejected on server');
assertTrue(count(apiReq('GET', 'parcel-archives')['body']['items']) === 1, 'Invalid parcel batch rolls back completely');
assertTrue(apiReq('GET', 'parcel-archives', null, [], $farm2Id)['body']['items'] === [], 'Archives are farm-specific');

$r = apiReq('POST', 'fields', [
    'name' => 'Aliağa Tarla 1',
    'city' => 'İzmir',
    'district' => 'Aliağa',
    'neighborhood' => 'Güzelhisar',
    'block_no' => '101',
    'parcel_no' => '5',
    'area_dekar' => 14.2,
    'deed_area_dekar' => 14.5,
    'boundary_verified' => 'arsiv',
    'boundary_source' => 'Kullanıcı GeoJSON Arşivi',
    'polygon_geojson' => $poly,
]);
assertTrue($r['status'] === 201, 'Field created with deed_area_dekar & boundary metadata');
$fieldId = (int)$r['body']['item']['id'];

$r = apiReq('POST', 'soil-analyses', [
    'field_id' => $fieldId,
    'analysis_date' => date('Y-m-d'),
    'ph' => 6.7,
    'nitrogen' => 'Orta',
    'phosphorus' => '28 ppm',
    'potassium' => '190 ppm',
]);
assertTrue($r['status'] === 201, 'Soil analysis created');
$soilId = (int)$r['body']['item']['id'];
$r = apiReq('GET', "fields/{$fieldId}/detail");
assertTrue($r['status'] === 200 && count($r['body']['soil_analyses'] ?? []) >= 1, 'Field detail includes soil analysis');
$r = apiReq('DELETE', "soil-analyses/{$soilId}");
assertTrue($r['status'] === 200, 'Soil analysis deleted');

echo "4. Hayvancılık, Ağırlık Geçmişi, Süt Tankı & Üretim Testleri\n";
$r = apiReq('POST', 'barns', [
    'name' => 'Test Ahır A',
    'capacity' => 20,
    'ventilation_status' => 'İyi / Otomatik',
    'hygiene_status' => 'Temiz',
    'last_cleaning_date' => date('Y-m-d'),
]);
assertTrue($r['status'] === 201, 'Barn created with hygiene/ventilation fields');
$barnId = (int)$r['body']['item']['id'];

$r = apiReq('POST', 'animals', [
    'tag_id' => 'TR-TEST-001',
    'name' => 'Papatya',
    'type' => 'Büyükbaş',
    'sex' => 'Dişi',
    'barn_id' => $barnId,
    'initial_weight' => 450,
]);
assertTrue($r['status'] === 201, 'Animal created with initial weight');
$animalId = (int)$r['body']['item']['id'];

$r = apiReq('POST', "animals/{$animalId}/weights", ['weight_kg' => 465.5, 'weigh_date' => date('Y-m-d')]);
assertTrue($r['status'] === 201, 'Animal weight recorded');
$r = apiReq('GET', "animals/{$animalId}/detail");
assertTrue($r['status'] === 200 && count($r['body']['weights'] ?? []) === 2, 'Animal detail returns weight history');

$r = apiReq('POST', 'milk-tanks', ['name' => 'Ana Tank', 'capacity_liters' => 1000, 'current_liters' => 100]);
assertTrue($r['status'] === 201, 'Milk tank created');
$tankId = (int)$r['body']['item']['id'];

$r = apiReq('POST', 'milk-records', [
    'tank_id' => $tankId,
    'animal_id' => $animalId,
    'liters' => 28,
    'waste_liters' => 2,
    'fat_pct' => 3.9,
    'sale_amount' => 520,
]);
assertTrue($r['status'] === 201, 'Milk record created with waste and finance sync');
$r = apiReq('GET', 'milk-tanks');
assertTrue(abs((float)$r['body']['tanks'][0]['current_liters'] - 126.0) < 0.01, 'Milk tank volume updated accurately (100+28-2=126)');

$milkBody = ['tank_id' => $tankId, 'liters' => 20, 'sold_liters' => 10, 'sale_amount' => 100, 'idempotency_key' => 'milk-1'];
$r = apiReq('POST', 'milk-records', $milkBody);
$milkId = (int)$r['body']['item']['id'];
assertTrue($r['status'] === 201 && (float)($r['body']['item']['sold_liters'] ?? 0) === 10.0, 'Milk sale preserves sold volume');
$r = apiReq('POST', 'milk-records', $milkBody);
assertTrue(!empty($r['body']['deduplicated']), 'Milk sale retry does not repeat tank or income changes');
$r = apiReq('POST', 'milk-records', ['tank_id' => $tankId, 'animal_id' => 999999, 'liters' => 10]);
assertTrue($r['status'] === 404, 'Unknown animal rejected before tank update');
$r = apiReq('POST', 'milk-records', ['tank_id' => $tankId, 'liters' => 1000]);
assertTrue($r['status'] === 400, 'Tank overflow rejected');
$r = apiReq('GET', 'milk-tanks');
assertTrue((float)$r['body']['tanks'][0]['current_liters'] === 136.0, 'Rejected and repeated requests leave tank unchanged');

assertTrue(apiReq('DELETE', "milk-records/$milkId")['status'] === 200, 'Milk cancellation succeeds');
apiReq('DELETE', "milk-records/$milkId");
$r = apiReq('GET', 'milk-tanks');
assertTrue((float)$r['body']['tanks'][0]['current_liters'] === 126.0 && count($r['body']['records']) === 1, 'Repeated cancellation restores volume only once');
$r = apiReq('GET', 'finance');
$milkTx = array_filter($r['body']['items'], fn($t) => $t['related_type'] === 'milk_record' && (int)$t['related_id'] === $milkId);
assertTrue(count($milkTx) === 2 && array_sum(array_column($milkTx, 'is_reversal')) === 1, 'Linked milk sale reversed exactly once');

echo "5. Stok Hareketleri, Finans Düzeltme, Ekipman, Görev & IoT Testleri\n";
$r = apiReq('POST', 'stock', ['name' => 'Test Mısır Silajı', 'category' => 'Yem', 'amount' => 500, 'unit' => 'kg', 'lot_no' => 'LOT-2026', 'supplier_name' => 'OVA Tarım']);
assertTrue($r['status'] === 201, 'Stock item created with lot & supplier');
$stockId = (int)$r['body']['item']['id'];

$r = apiReq('POST', 'stock-movements', ['stock_item_id' => $stockId, 'movement_type' => 'fire', 'quantity' => 50, 'idempotency_key' => 'idem-fire-1']);
assertTrue($r['status'] === 201 && abs((float)$r['body']['new_amount'] - 450.0) < 0.01, 'Stock fire movement deducted');
$r = apiReq('POST', 'stock-movements', ['stock_item_id' => $stockId, 'movement_type' => 'fire', 'quantity' => 50, 'idempotency_key' => 'idem-fire-1']);
assertTrue(($r['body']['deduplicated'] ?? false) === true && abs((float)$r['body']['new_amount'] - 450.0) < 0.01, 'Idempotency key prevents duplicate stock deduction');

$r = apiReq('POST', 'stock-movements', ['stock_item_id' => $stockId, 'movement_type' => 'satis', 'quantity' => 9999]);
assertTrue($r['status'] === 400, 'Negative stock prevented');

$r = apiReq('POST', 'stock-movements', ['stock_item_id' => $stockId, 'movement_type' => 'duzeltme', 'quantity' => 400]);
assertTrue($r['status'] === 201 && abs((float)$r['body']['new_amount'] - 400.0) < 0.01, 'Stock adjustment (duzeltme) sets exact amount');

$r = apiReq('POST', 'stock-movements', ['stock_item_id' => $stockId, 'movement_type' => 'cikis', 'quantity' => 60, 'related_animal_id' => 999999]);
assertTrue($r['status'] === 404, 'Missing livestock reference rejected');
$r = apiReq('GET', 'stock');
$card = array_column($r['body']['items'], null, 'id')[$stockId];
assertTrue((float)$card['amount'] === 400.0, 'Rejected stock movement leaves quantity unchanged');
$r = apiReq('POST', 'warehouses', ['name' => 'Kuzey Deposu']);
assertTrue($r['status'] === 201, 'Second warehouse created');
$dest = (int)($r['body']['item']['id'] ?? 0);
$r = apiReq('POST', 'stock', ['name' => $card['name'], 'warehouse_id' => $dest, 'amount' => 10, 'lot_no' => 'OTHER']);
$transfer = ['stock_item_id' => $stockId, 'movement_type' => 'transfer', 'quantity' => 50, 'target_warehouse_id' => $dest, 'idempotency_key' => 'transfer-1'];
$r = apiReq('POST', 'stock-movements', $transfer);
assertTrue($r['status'] === 201 && (float)($r['body']['new_amount'] ?? 0) === 350.0, 'Transfer debits correct source');
$r = apiReq('GET', 'stock');
$destination = array_filter($r['body']['items'], fn($item) => (int)($item['warehouse_id'] ?? 0) === $dest && $item['name'] === $card['name']);
$lots = array_column($destination, null, 'lot_no');
assertTrue((float)($lots['OTHER']['amount'] ?? 0) === 10.0 && (float)($lots['LOT-2026']['amount'] ?? 0) === 50.0, 'Different lots are kept separate');
$transfer['stock_item_id'] = $lots['LOT-2026']['id'] ?? $stockId;
unset($transfer['idempotency_key']);
assertTrue(apiReq('POST', 'stock-movements', $transfer)['status'] === 400, 'Transfer to same warehouse rejected');

$r = apiReq('POST', 'finance', ['tx_type' => 'Gider', 'category' => 'Yakıt', 'amount' => 1500, 'tx_date' => date('Y-m-d'), 'description' => 'Test Fişi']);
assertTrue($r['status'] === 201, 'Finance transaction created');
$txId = (int)$r['body']['item']['id'];
$r = apiReq('POST', "finance/{$txId}/reverse", ['reason' => 'Yanlış tutar düzeltmesi']);
assertTrue($r['status'] === 201 && (int)$r['body']['item']['is_reversal'] === 1, 'Finance reversal entry created');
$r = apiReq('POST', "finance/{$txId}/reverse", ['reason' => 'Tekrar']);
assertTrue($r['status'] === 409, 'Double reversal blocked (409)');

$r = apiReq('POST', 'equipment', ['name' => 'Traktör 1', 'working_hours' => 100]);
assertTrue($r['status'] === 201, 'Equipment created');
$eqId = (int)$r['body']['item']['id'];
$r = apiReq('POST', 'equipment-logs', ['equipment_id' => $eqId, 'hours_added' => 5.5, 'fuel_liters' => 40, 'fuel_cost' => 1800, 'sync_finance' => 1]);
assertTrue($r['status'] === 201 && abs((float)$r['body']['total_hours'] - 105.5) < 0.01, 'Equipment working hours and fuel log saved');

$r = apiReq('POST', 'tasks', ['title' => 'Günlük Sağım Kontrolü', 'due_date' => date('Y-m-d'), 'recurrence' => 'gunluk', 'duration_minutes' => 45]);
assertTrue($r['status'] === 201, 'Recurring task created');
$taskId = (int)$r['body']['item']['id'];
$r = apiReq('PUT', "tasks/{$taskId}", ['status' => 'Tamamlandı']);
assertTrue($r['status'] === 200, 'Recurring task completed');
$r = apiReq('GET', 'bootstrap');
$nextTasks = array_filter($r['body']['tasks'] ?? [], fn($t) => ($t['title'] ?? '') === 'Günlük Sağım Kontrolü' && ($t['status'] ?? '') === 'Bekliyor');
assertTrue(count($nextTasks) >= 1, 'Next recurring task instance automatically generated');

$task = ['title' => 'Çevrimdışı yemleme', 'idempotency_key' => 'task-1'];
$r = apiReq('POST', 'tasks', $task);
$retry = apiReq('POST', 'tasks', $task);
assertTrue($r['status'] === 201 && !empty($retry['body']['deduplicated']) && $retry['body']['item']['id'] === $r['body']['item']['id'], 'Task retry creates only one row');
assertTrue(apiReq('POST', 'tasks', $task, [], $farm2Id)['status'] === 201, 'Idempotency keys scoped to farm');

$r = apiReq('POST', 'iot/devices', ['name' => 'Sera ESP32', 'device_type' => 'esp32', 'max_temp' => 30]);
assertTrue($r['status'] === 201 && !empty($r['body']['plain_token']), 'IoT device registered with token');
$iotId = (int)$r['body']['item']['id'];
$iotToken = (string)$r['body']['plain_token'];

$r = apiReq('POST', 'iot/ingest', ['temperature' => 34.5, 'humidity' => 55], ['Authorization: Bearer ' . $iotToken]);
assertTrue($r['status'] === 201 && count($r['body']['alerts'] ?? []) === 1, 'IoT ingest authenticates device token and triggers threshold alert');

$r = apiReq('POST', 'iot/demo-simulate', ['device_id' => $iotId]);
assertTrue($r['status'] === 201 && ($r['body']['is_demo'] ?? false) === true, 'IoT demo-simulate explicitly marks is_demo=true');

$r = apiReq('POST', 'user/preferences', ['theme' => 'dark', 'dashboard_layout' => ['hidden' => ['intensity'], 'span2' => ['chart_finance'], 'order' => []]]);
assertTrue($r['status'] === 200 && ($r['body']['preferences']['theme'] ?? '') === 'dark', 'User preferences persisted');

echo "6. Legacy JSON/SQL eşitliği ve işletme izolasyonu\n";
$legacyFixture = [
    'barns' => [['name'=>'Legacy Barn', 'capacity'=>20, 'occupied'=>1]],
    'animals' => [['id'=>'legacy-tag-1', 'name'=>'Legacy Animal', 'type'=>'Büyükbaş', 'sex'=>'Dişi', 'barn'=>'Legacy Barn']],
    'stock' => [['name'=>'Legacy Feed', 'amount'=>12.5, 'unit'=>'kg', 'limit'=>3]],
    'transactions' => [['type'=>'Gider', 'category'=>'Legacy Expense', 'amount'=>78.25, 'date'=>'2026-12-01']],
    'orders' => [['customer'=>'Synthetic Customer', 'animal'=>'Legacy Order', 'amount'=>123.5, 'status'=>'Kapora alındı']],
    'reminders' => [['title'=>'Legacy Reminder', 'date'=>'2027-01-05']],
];
$beforeOne = apiReq('GET', 'bootstrap', null, [], 1)['body'];
$beforeTwo = apiReq('GET', 'bootstrap', null, [], $farm2Id)['body'];
$import = apiReq('POST','migrate-legacy',['legacy_data'=>$legacyFixture],[],$farm2Id);
assertTrue($import['status'] === 200, 'Legacy package imports into selected farm');
$two = apiReq('GET', 'bootstrap', null, [], $farm2Id)['body'];
$barns = array_values(array_filter($two['barns'], fn($r)=>$r['name']==='Legacy Barn'));
$animals = array_values(array_filter($two['animals'], fn($r)=>$r['tag_id']==='legacy-tag-1'));
$stocks = array_values(array_filter($two['stock_items'], fn($r)=>$r['name']==='Legacy Feed'));
$expenses = array_values(array_filter($two['transactions'], fn($r)=>$r['category']==='Legacy Expense'));
$orders = array_values(array_filter($two['orders'], fn($r)=>$r['item_summary']==='Legacy Order'));
$reminders = array_values(array_filter($two['tasks'], fn($r)=>$r['title']==='Legacy Reminder'));
assertTrue(count($barns)===1 && count($animals)===1 && (int)($animals[0]['barn_id']??0)===(int)($barns[0]['id']??-1), 'Legacy animal is linked to the correct new barn');
assertTrue(count($stocks)===1 && (float)($stocks[0]['amount']??0)===12.5 && in_array((int)($stocks[0]['warehouse_id']??0),array_map('intval',array_column($two['warehouses'],'id')),true), 'Legacy stock is attached to a warehouse in the selected farm');
assertTrue(count($expenses)===1 && (float)($expenses[0]['amount']??0)===78.25, 'Legacy finance amount preserved');
assertTrue(count($orders)===1 && (float)($orders[0]['amount']??0)===123.5 && $orders[0]['status']==='Hazırlanıyor', 'Legacy order preserved');
assertTrue(count($reminders)===1 && $reminders[0]['due_date']==='2027-01-05', 'Legacy reminder preserved');
$retryLegacy = apiReq('POST','migrate-legacy',['legacy_data'=>$legacyFixture],[],$farm2Id);
assertTrue($retryLegacy['status']===200 && !empty($retryLegacy['body']['deduplicated']), 'Exact legacy package retry deduplicates');
$again = apiReq('GET', 'bootstrap',null,[],$farm2Id)['body'];
$one = apiReq('GET', 'bootstrap',null,[],1)['body'];
foreach (['barns','animals','stock_items','transactions','orders','tasks'] as $section) {
    assertTrue(count($again[$section])===count($two[$section]), "Legacy retry preserves $section counts");
    assertTrue(count($one[$section])===count($beforeOne[$section]), "Legacy import leaves other farm $section unchanged");
}
$bad = $legacyFixture;
$bad['barns'][0]['name']='Invalid import should not persist';
$bad['transactions'][0]['date']='2026-02-31';
assertTrue(apiReq('POST','migrate-legacy',['legacy_data'=>$bad],[],$farm2Id)['status']===400, 'Invalid legacy date rejects the entire package');
$badLength = $legacyFixture;
$badLength['stock'][0]['name']=str_repeat('x',181);
assertTrue(apiReq('POST','migrate-legacy',['legacy_data'=>$badLength],[],$farm2Id)['status']===400, 'Oversized legacy field rejected in both drivers');
$badDate = $legacyFixture;
$badDate['transactions'][0]['date']='';
assertTrue(apiReq('POST','migrate-legacy',['legacy_data'=>$badDate],[],$farm2Id)['status']===400, 'Empty required transaction date rejected in both drivers');
$afterBad = apiReq('GET', 'bootstrap',null,[],$farm2Id)['body'];
assertTrue(count($afterBad['barns'])===count($again['barns']), 'Invalid legacy package makes no partial writes');

// Build AI source descriptors locally from the same disposable database;
// no live AI provider or secret is used.
require_once $rootDir . '/api/lib/Security.php';
require_once $rootDir . '/api/lib/Database.php';
require_once $rootDir . '/api/lib/AiService.php';
$sourceConfig = [
    'root_dir'=>$rootDir,'storage_dir'=>$storageDir,'upload_dir'=>$uploadDir,'backup_dir'=>$backupDir,
    'db'=>['driver'=>$env['DB_DRIVER'],'host'=>$env['DB_HOST']??'127.0.0.1','port'=>(int)($env['DB_PORT']??3306),'name'=>$env['DB_NAME']??'unused','user'=>$env['DB_USER']??'unused','pass'=>(string)getenv('DB_PASS'),'charset'=>'utf8mb4'],
    'security'=>['app_secret'=>'synthetic-test-only'],
];
$sourceDb = new Database($sourceConfig);
$sourceAi = new AiService($sourceDb,$sourceConfig);
$ctxMethod = new ReflectionMethod(AiService::class,'buildFarmContext');
$sourceMethod = new ReflectionMethod(AiService::class,'buildContextSources');
$ctx = $ctxMethod->invoke($sourceAi,$farm2Id);
$sources = $sourceMethod->invoke($sourceAi,$farm2Id,$ctx);
$recordSources = array_values(array_filter($sources,fn($r)=>isset($r['record_id'])));
$sourceStock = array_values(array_filter($recordSources,fn($r)=>($r['page']??'')==='stock' && (int)$r['record_id']===(int)$stocks[0]['id']));
assertTrue(count($sourceStock)===1,'AI stock source points to the actual selected-farm record');
$sourceAnimal = array_values(array_filter($recordSources,fn($r)=>($r['page']??'')==='animals' && (int)$r['record_id']===(int)$animals[0]['id']));
assertTrue(count($sourceAnimal)===1,'AI animal source points to an actual context record');
assertTrue(count($recordSources)>0 && count(array_filter($sources,fn($r)=>(int)($r['farm_id']??0)===$farm2Id))===count($sources),'Every AI source is scoped to the selected farm');
assertTrue(!in_array($animalId,array_column(array_filter($recordSources,fn($r)=>($r['page']??'')==='animals'),'record_id')),'AI sources exclude animals from another farm');

$backup = apiReq('GET', 'backups/export');
assertTrue($backup['status'] === 200 && !isset($backup['body']['tables']['users']) && empty($backup['body']['tables']['iot_devices'][0]['token_hash']), 'Backup excludes accounts and device credentials');
$r = apiReq('POST', 'backups/restore', $backup['body']);
assertTrue($r['status'] === 200 && (int)($r['body']['result']['restored_records'] ?? 0) > 0, 'Backup restores successfully');
$r = apiReq('GET', "animals/$animalId/detail");
assertTrue($r['status'] === 200 && count($r['body']['weights'] ?? []) === 2, 'Restore retains original IDs and weight relationships');
assertTrue(apiReq('GET', 'bootstrap', null, ['X-User-Id: 999999'])['status'] === 401, 'Stale tab cannot act as another account');

echo "\nÖzet: {$passed} başarılı, {$failed} başarısız.\n";
exit($failed > 0 ? 1 : 0);
