<?php
declare(strict_types=1);

/**
 * Sistem Rotaları: AI, Hava Durumu, Takvim, Bildirimler, Dosya Yükleme, Yedekleme, Ayarlar, Migrasyon
 */

// --- AI ASİSTAN VE ÖNERİ SİSTEMİ ---
if ($route === 'ai/task' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    // PHP oturum dosyası istek boyunca kilitli kalır; AI yanıtı beklenirken diğer tüm istekler (sayfa, liste, harita)
    // sıraya girip donuyordu. Oturumu serbest bırakıp uzun AI çağrısını kilitsiz yapıyoruz.
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
    @set_time_limit(150);
    $ai = new AiService($db, $config);
    $res = $ai->handleTask($farmId, (int)$currentUser['id'], $b);
    $status = ($res['ok'] ?? false) ? 200 : (int)($res['status'] ?? (($res['configured'] ?? true) ? 502 : 400));
    Security::jsonResponse($res, $status);
}

if ($route === 'ai/confirm' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $draft = $b['draft_action'] ?? null;
    if (!is_array($draft) || empty($draft['action_type'])) {
        Security::errorResponse('Geçersiz onay taslağı.');
    }
    $type = $draft['action_type'];
    $p = $draft['params'] ?? [];
    $resultMsg = '';

    if ($type === 'move_animal') {
        $animalId = (int)($p['animal_id'] ?? 0);
        $targetBarnId = (int)($p['target_barn_id'] ?? 0);
        $animal = assertFarmRecord($db, 'animals', $animalId, $farmId);
        $targetBarn = assertFarmRecord($db, 'barns', $targetBarnId, $farmId);
        $fromLoc = $animal['barn_name'] ?: 'Belirsiz';
        $db->update('animals', $animalId, ['barn_id' => $targetBarnId, 'barn_name' => $targetBarn['name']]);
        $db->insert('animal_movements', [
            'farm_id' => $farmId,
            'animal_id' => $animalId,
            'from_location' => $fromLoc,
            'to_location' => $targetBarn['name'],
            'moved_at' => date('Y-m-d H:i:s'),
            'reason' => 'AI Asistanı (Kullanıcı onaylı)',
            'created_by' => (int)$currentUser['id'],
        ]);
        recalculateBarnOccupancy($db, $farmId);
        $resultMsg = "{$animal['name']} hayvanı {$fromLoc} konumundan {$targetBarn['name']} ahırına taşındı.";
    } elseif ($type === 'add_task') {
        $db->insert('tasks', [
            'farm_id' => $farmId,
            'title' => Security::cleanString($p['title'] ?? 'AI Görevi', 200),
            'due_date' => $p['due_date'] ?? date('Y-m-d'),
            'status' => 'Bekliyor',
            'priority' => $p['priority'] ?? 'Normal',
        ]);
        $resultMsg = 'Görev oluşturuldu.';
    } elseif ($type === 'add_finance') {
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => ($p['tx_type'] ?? 'Gider') === 'Gelir' ? 'Gelir' : 'Gider',
            'category' => Security::cleanString($p['category'] ?? 'Genel', 120),
            'amount' => max(0, (float)($p['amount'] ?? 0)),
            'tx_date' => $p['tx_date'] ?? date('Y-m-d'),
            'description' => Security::cleanString($p['description'] ?? 'AI onaylı işlem', 255),
        ]);
        $resultMsg = 'Finans kaydı eklendi.';
    } elseif ($type === 'sell_animal') {
        $animalId = (int)($p['animal_id'] ?? 0);
        $animal = assertFarmRecord($db, 'animals', $animalId, $farmId);
        if (($animal['status'] ?? 'aktif') !== 'aktif') {
            Security::errorResponse('Bu hayvan zaten aktif değil (satılmış, ölmüş veya arşivlenmiş).');
        }
        $salePrice = max(0, (float)($p['sale_price'] ?? 0));
        if ($salePrice <= 0) {
            Security::errorResponse('Satış fiyatı sıfırdan büyük olmalıdır.');
        }
        $saleDate = Security::cleanString($p['sale_date'] ?? '', 10) ?: date('Y-m-d');
        $buyer = Security::cleanString($p['buyer'] ?? '', 120);
        $db->update('animals', $animalId, ['status' => 'satildi', 'sale_date' => $saleDate, 'sale_price' => $salePrice]);
        $idemp = "animal-sale-{$animalId}";
        $txExists = false;
        foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $tx) {
            if (($tx['idempotency_key'] ?? '') === $idemp) {
                $txExists = true;
                break;
            }
        }
        if (!$txExists) {
            $db->insert('finance_transactions', [
                'farm_id' => $farmId,
                'tx_type' => 'Gelir',
                'category' => 'Hayvan Satışı',
                'amount' => $salePrice,
                'tx_date' => $saleDate,
                'description' => "Hayvan satışı: {$animal['name']} ({$animal['tag_id']})" . ($buyer !== '' ? " - {$buyer}" : ''),
                'payment_method' => 'Nakit',
                'related_type' => 'animal',
                'related_id' => $animalId,
                'idempotency_key' => $idemp,
            ]);
        }
        $db->insert('animal_movements', [
            'farm_id' => $farmId,
            'animal_id' => $animalId,
            'from_location' => $animal['barn_name'] ?: 'İşletme',
            'to_location' => 'Satıldı' . ($buyer !== '' ? " ({$buyer})" : ''),
            'moved_at' => date('Y-m-d H:i:s'),
            'reason' => "Hayvan satışı (AI, kullanıcı onaylı) - {$salePrice} ₺",
            'created_by' => (int)$currentUser['id'],
        ]);
        recalculateBarnOccupancy($db, $farmId);
        $resultMsg = "Küpe {$animal['tag_id']} satıldı olarak kaydedildi; " . number_format($salePrice, 0, ',', '.') . ' ₺ gelir finansa işlendi.';
    } elseif ($type === 'animal_dead') {
        $animalId = (int)($p['animal_id'] ?? 0);
        $animal = assertFarmRecord($db, 'animals', $animalId, $farmId);
        if (($animal['status'] ?? 'aktif') !== 'aktif') {
            Security::errorResponse('Bu hayvan zaten aktif değil.');
        }
        $db->update('animals', $animalId, ['status' => 'vefat']);
        $db->insert('animal_movements', [
            'farm_id' => $farmId,
            'animal_id' => $animalId,
            'from_location' => $animal['barn_name'] ?: 'İşletme',
            'to_location' => 'Öldü',
            'moved_at' => date('Y-m-d H:i:s'),
            'reason' => 'Hayvan öldü (AI, kullanıcı onaylı)',
            'created_by' => (int)$currentUser['id'],
        ]);
        recalculateBarnOccupancy($db, $farmId);
        $resultMsg = "Küpe {$animal['tag_id']} ölü olarak işaretlendi; aktif listeden çıkarıldı ve ahır doluluğu güncellendi.";
    } else {
        Security::errorResponse("Desteklenmeyen taslak işlem türü: {$type}");
    }

    $db->audit($farmId, (int)$currentUser['id'], 'ai_confirm', $type, null, $p);
    Security::jsonResponse(['ok' => true, 'message' => $resultMsg]);
}

if ($route === 'ai/logs' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('ai_logs', ['farm_id' => $farmId])]);
}

// --- HAVA DURUMU ---
if ($route === 'weather' && $method === 'GET') {
    $lat = isset($_GET['lat']) ? (float)$_GET['lat'] : null;
    $lon = isset($_GET['lon']) ? (float)$_GET['lon'] : null;
    if ($lat === null || $lon === null) {
        $farm = $db->find('farms', $farmId);
        $lat = isset($farm['latitude']) && $farm['latitude'] !== null ? (float)$farm['latitude'] : null;
        $lon = isset($farm['longitude']) && $farm['longitude'] !== null ? (float)$farm['longitude'] : null;
    }
    if ($lat === null || $lon === null) {
        Security::jsonResponse(['ok' => false, 'error' => 'Konum koordinatları tanımlı değil. İşletme veya arazi konumunu ekleyin.']);
    }
    $ws = new WeatherService($db, $config);
    Security::jsonResponse($ws->getForecast($lat, $lon));
}

// --- TAKVİM & BİLDİRİMLER ---
if ($route === 'calendar' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $title = Security::cleanString($b['title'] ?? '', 200);
    if ($title === '') {
        Security::errorResponse('Etkinlik başlığı zorunludur.');
    }
    $item = $db->insert('calendar_events', [
        'farm_id' => $farmId,
        'title' => $title,
        'event_type' => Security::cleanString($b['event_type'] ?? 'genel', 60),
        'event_date' => ($b['event_date'] ?? null) ?: date('Y-m-d'),
        'status' => Security::cleanString($b['status'] ?? 'Bekliyor', 50),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'notifications/read-all' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    foreach ($db->all('notifications', ['farm_id' => $farmId]) as $n) {
        if (!(int)($n['is_read'] ?? 0)) {
            $db->update('notifications', (int)$n['id'], ['is_read' => 1]);
        }
    }
    Security::jsonResponse(['ok' => true]);
}
if (preg_match('#^notifications/(\d+)/read$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'notifications', $id, $farmId);
    $db->update('notifications', $id, ['is_read' => 1]);
    Security::jsonResponse(['ok' => true]);
}

// --- ÖZEL DOSYA ERİŞİMİ ---
if (str_starts_with($route, 'files/') && $method === 'GET') {
    Security::serveUpload($db, $config, 'uploads/' . substr($route, strlen('files/')), $farmId);
}

// --- DOSYA YÜKLEME ---
if ($route === 'upload' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    if (empty($_FILES['file'])) {
        Security::errorResponse('Yüklenecek dosya seçilmedi.');
    }
    $kind = ($_POST['kind'] ?? 'image') === 'doc' ? 'doc' : 'image';
    $info = Security::handleUpload($_FILES['file'], $config, $kind, $farmId);
    Security::jsonResponse(['ok' => true, 'file' => $info], 201);
}

// --- KULLANICI DASHBOARD TERCİHLERİ ---
if ($route === 'user/preferences' && $method === 'POST') {
    $b = Security::readJsonBody();
    $prefs = $currentUser['preferences'] ?? [];
    if (!is_array($prefs)) {
        $prefs = [];
    }
    if (isset($b['dashboard_layout']) && is_array($b['dashboard_layout'])) {
        $prefs['dashboard_layout'] = $b['dashboard_layout'];
    }
    if (isset($b['theme']) && in_array($b['theme'], ['light', 'dark'], true)) {
        $prefs['theme'] = $b['theme'];
    }
    $db->update('users', (int)$currentUser['id'], [
        'preferences' => json_encode($prefs, JSON_UNESCAPED_UNICODE),
    ]);
    Security::jsonResponse(['ok' => true, 'preferences' => $prefs]);
}

// --- AYARLAR (API ANAHTARI GÜVENLİ KAYIT) ---
if ($route === 'settings' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin']);
    $b = Security::readJsonBody();
    if (isset($b['brand_name'])) $db->setSetting('brand_name', Security::cleanString($b['brand_name'], 120));
    if (isset($b['brand_subtitle'])) $db->setSetting('brand_subtitle', Security::cleanString($b['brand_subtitle'], 160));
    if (isset($b['brand_logo'])) $db->setSetting('brand_logo', Security::sanitizeLocalOrHttpPath((string)$b['brand_logo'], 500));
    if (isset($b['ai_provider'])) $db->setSetting('ai_provider', Security::cleanString($b['ai_provider'], 40));
    if (isset($b['ai_api_url'])) $db->setSetting('ai_api_url', Security::cleanString($b['ai_api_url'], 500));
    if (isset($b['ai_model'])) $db->setSetting('ai_model', Security::cleanString($b['ai_model'], 120));
    if (isset($b['ai_api_key']) && trim((string)$b['ai_api_key']) !== '') {
        $db->setSetting('ai_api_key', trim((string)$b['ai_api_key']));
    }
    if (isset($b['weather_provider'])) $db->setSetting('weather_provider', Security::cleanString($b['weather_provider'], 40));
    if (isset($b['weather_api_key']) && trim((string)$b['weather_api_key']) !== '') {
        $db->setSetting('weather_api_key', trim((string)$b['weather_api_key']));
    }
    if (isset($b['map_provider'])) $db->setSetting('map_provider', Security::cleanString($b['map_provider'], 40));

    $db->audit($farmId, (int)$currentUser['id'], 'update', 'settings', null);
    Security::jsonResponse(['ok' => true, 'message' => 'Ayarlar güvenli şekilde kaydedildi.']);
}

// --- YEDEKLEME VE GERİ YÜKLEME ---
if ($route === 'backups' && $method === 'GET') {
    Auth::requireRole($currentUser, ['admin']);
    $bs = new BackupService($db, $config);
    Security::jsonResponse(['ok' => true, 'items' => $bs->listBackups()]);
}
if ($route === 'backups/create' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin']);
    $bs = new BackupService($db, $config);
    $file = $bs->createBackupFile();
    Security::jsonResponse(['ok' => true, 'backup' => $file]);
}
if ($route === 'backups/export' && $method === 'GET') {
    Auth::requireRole($currentUser, ['admin']);
    $bs = new BackupService($db, $config);
    Security::jsonResponse($bs->exportAll());
}
if ($route === 'backups/restore' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin']);
    $b = Security::readJsonBody();
    $bs = new BackupService($db, $config);
    $res = $bs->restoreFromPayload($b);
    $db->audit($farmId, (int)$currentUser['id'], 'restore', 'backups', null, $res);
    Security::jsonResponse(['ok' => true, 'result' => $res]);
}

// --- ESKİ TARAYICI VERİLERİNİ (localStorage) VERİ KAYBI OLMADAN AKTARMA ---
if ($route === 'migrate-legacy' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $legacy = $b['legacy_data'] ?? null;
    if (!is_array($legacy)) {
        Security::errorResponse('Geçersiz legacy veri paketi.');
    }
    foreach (($legacy['animals'] ?? []) as $animal) {
        Security::assertUploadAccess($db, (string)($animal['photo'] ?? ''), $farmId);
    }
    if ($db->getDriver() === 'json') {
        $db->mutateJsonStore(fn(&$store) => $db->seedFromLegacyArray($store, $legacy, $farmId));
    } else {
        // MySQL modunda güvenli tekil aktarım
        foreach (($legacy['barns'] ?? []) as $bn) {
            $name = (string)($bn['name'] ?? '');
            if ($name && !$db->all('barns', ['farm_id' => $farmId, 'name' => $name])) {
                $db->insert('barns', ['farm_id' => $farmId, 'name' => $name, 'capacity' => (int)($bn['capacity'] ?? 0), 'occupied' => (int)($bn['occupied'] ?? 0)]);
            }
        }
        foreach (($legacy['animals'] ?? []) as $a) {
            $tag = (string)($a['id'] ?? '');
            if ($tag && !$db->all('animals', ['farm_id' => $farmId, 'tag_id' => $tag])) {
                $db->insert('animals', [
                    'farm_id' => $farmId,
                    'tag_id' => $tag,
                    'name' => trim((string)($a['name'] ?? '')) ?: 'İsimsiz hayvan',
                    'type' => (string)($a['type'] ?? 'Büyükbaş'),
                    'breed' => (string)($a['breed'] ?? ''),
                    'sex' => (string)($a['sex'] ?? 'Dişi'),
                    'age' => (string)($a['age'] ?? ''),
                    'barn_name' => (string)($a['barn'] ?? ''),
                    'photo' => (string)($a['photo'] ?? ''),
                    'status' => 'aktif',
                ]);
            }
        }
    }
    $db->audit($farmId, (int)$currentUser['id'], 'migrate_legacy', 'farms', $farmId);
    Security::jsonResponse(['ok' => true, 'message' => 'Mevcut tarayıcı verileri güvenle aktarıldı.']);
}

// --- İŞLEM GEÇMİŞİ (AUDIT LOGS) ---
if ($route === 'audit-logs' && $method === 'GET') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $allLogs = $db->all('audit_logs');
    $isAdmin = ($currentUser['role'] ?? '') === 'admin';
    $farmLogs = array_values(array_filter(
        $allLogs,
        fn($l) => ($isAdmin && $l['farm_id'] === null) || (int)($l['farm_id'] ?? 0) === $farmId
    ));
    Security::jsonResponse(['ok' => true, 'items' => array_slice($farmLogs, 0, 200)]);
}

// --- KULLANICI YÖNETİMİ VE ROLLER ---
if ($route === 'users' && $method === 'GET') {
    Auth::requireRole($currentUser, ['admin']);
    $users = array_map(fn($u) => [
        'id' => $u['id'],
        'username' => $u['username'],
        'full_name' => $u['full_name'],
        'email' => $u['email'] ?? '',
        'role' => $u['role'] ?? 'worker',
        'allowed_farm_ids' => Auth::parseAllowedFarmIds($u['allowed_farm_ids'] ?? null),
        'active' => (int)($u['active'] ?? 1),
        'last_login_at' => $u['last_login_at'] ?? null,
    ], $db->all('users'));
    Security::jsonResponse(['ok' => true, 'items' => $users]);
}
if ($route === 'users' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin']);
    $b = Security::readJsonBody();
    $username = Security::cleanString($b['username'] ?? '', 80);
    $fullName = Security::cleanString($b['full_name'] ?? '', 150);
    $password = (string)($b['password'] ?? '');
    if ($username === '' || $fullName === '') {
        Security::errorResponse('Kullanıcı adı ve ad soyad zorunludur.');
    }
    if ($pwErr = Security::validatePassword($password)) {
        Security::errorResponse($pwErr);
    }
    foreach ($db->all('users') as $ex) {
        if (strcasecmp($ex['username'], $username) === 0) {
            Security::errorResponse('Bu kullanıcı adı zaten kayıtlı.');
        }
    }
    $role = $b['role'] ?? 'worker';
    if (!in_array($role, ['admin', 'manager', 'worker', 'viewer'], true)) {
        Security::errorResponse('Geçersiz kullanıcı rolü.');
    }
    $allowedFarms = null;
    if ($role !== 'admin') {
        $assigned = array_key_exists('allowed_farm_ids', $b) ? $b['allowed_farm_ids'] : [$farmId];
        $allowedFarms = json_encode(Auth::validateFarmAssignment($assigned, $allFarms));
    }
    $user = $db->insert('users', [
        'username' => $username,
        'full_name' => $fullName,
        'email' => Security::cleanString($b['email'] ?? '', 180) ?: null,
        'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        'role' => $role,
        'allowed_farm_ids' => $allowedFarms,
        'preferences' => null,
        'active' => 1,
        'last_login_at' => null,
    ]);
    unset($user['password_hash']);
    $user['allowed_farm_ids'] = Auth::parseAllowedFarmIds($user['allowed_farm_ids'] ?? null);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'users', $user['id'], ['username' => $username, 'role' => $role]);
    Security::jsonResponse(['ok' => true, 'item' => $user], 201);
}
if (preg_match('#^users/(\d+)$#', $route, $m)) {
    Auth::requireRole($currentUser, ['admin']);
    $id = (int)$m[1];
    if ($method === 'PUT' || $method === 'PATCH') {
        $b = Security::readJsonBody();
        $upd = [];
        if (isset($b['full_name'])) $upd['full_name'] = Security::cleanString($b['full_name'], 150);
        if (isset($b['role']) && in_array($b['role'], ['admin', 'manager', 'worker', 'viewer'], true)) $upd['role'] = $b['role'];
        if (array_key_exists('allowed_farm_ids', $b)) {
            $upd['allowed_farm_ids'] = json_encode(Auth::validateFarmAssignment($b['allowed_farm_ids'], $allFarms));
        } elseif (($upd['role'] ?? '') === 'admin') {
            $upd['allowed_farm_ids'] = null;
        }
        if (isset($b['active'])) $upd['active'] = (int)$b['active'] ? 1 : 0;
        if (!empty($b['password'])) {
            if ($pwErr = Security::validatePassword((string)$b['password'])) {
                Security::errorResponse($pwErr);
            }
            $upd['password_hash'] = password_hash((string)$b['password'], PASSWORD_DEFAULT);
        }
        if ($id === (int)$currentUser['id'] && (($upd['role'] ?? 'admin') !== 'admin' || !($upd['active'] ?? 1))) {
            Security::errorResponse('Kendi yönetici yetkinizi kaldıramazsınız.');
        }
        $u = $db->update('users', $id, $upd);
        if (!$u) Security::errorResponse('Kullanıcı bulunamadı.', 404);
        unset($u['password_hash']);
        $u['allowed_farm_ids'] = Auth::parseAllowedFarmIds($u['allowed_farm_ids'] ?? null);
        $db->audit($farmId, (int)$currentUser['id'], 'update', 'users', $id);
        Security::jsonResponse(['ok' => true, 'item' => $u]);
    }
    if ($method === 'DELETE') {
        if ($id === (int)$currentUser['id']) {
            Security::errorResponse('Kendi yönetici hesabınızı silemezsiniz.');
        }
        $db->delete('users', $id);
        $db->audit($farmId, (int)$currentUser['id'], 'delete', 'users', $id);
        Security::jsonResponse(['ok' => true]);
    }
}
