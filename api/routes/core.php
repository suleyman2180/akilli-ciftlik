<?php
declare(strict_types=1);

/**
 * Çekirdek Modül Rotaları: İşletmeler, Araziler, Parsel Arşivi, Toprak Analizi, Bitkisel Üretim, Hayvanlar, Süt, Sağlık, Ahırlar
 */

// --- TOPLU VERİ (BOOTSTRAP) ---
if ($route === 'bootstrap' && $method === 'GET') {
    $farms = $accessibleFarms;
    $animals = $db->all('animals', ['farm_id' => $farmId]);
    $animalWeights = $db->all('animal_weights', ['farm_id' => $farmId]);
    $milkTanks = $db->all('milk_tanks', ['farm_id' => $farmId]);
    $milkRecords = activeMilkRecords($db, $farmId);
    $barns = $db->all('barns', ['farm_id' => $farmId]);
    $compartments = $db->all('barn_compartments', ['farm_id' => $farmId]);
    $fields = $db->all('fields', ['farm_id' => $farmId]);
    $parcelArchives = $db->all('parcel_archives', ['farm_id' => $farmId]);
    $soilAnalyses = $db->all('soil_analyses', ['farm_id' => $farmId]);
    $crops = $db->all('crops', ['farm_id' => $farmId]);
    $health = $db->all('health_records', ['farm_id' => $farmId]);
    $breeding = $db->all('breeding_records', ['farm_id' => $farmId]);
    $stock = $db->all('stock_items', ['farm_id' => $farmId]);
    $stockMovements = $db->all('stock_movements', ['farm_id' => $farmId]);
    $warehouses = $db->all('warehouses', ['farm_id' => $farmId]);
    $transactions = $db->all('finance_transactions', ['farm_id' => $farmId]);
    $debts = $db->all('debts_receivables', ['farm_id' => $farmId]);
    $equipment = $db->all('equipment', ['farm_id' => $farmId]);
    $maintenance = $db->all('equipment_maintenance', ['farm_id' => $farmId]);
    $equipmentLogs = $db->all('equipment_logs', ['farm_id' => $farmId]);
    $employees = $db->all('employees', ['farm_id' => $farmId]);
    $tasks = $db->all('tasks', ['farm_id' => $farmId]);
    $contacts = $db->all('contacts', ['farm_id' => $farmId]);
    $orders = $db->all('orders', ['farm_id' => $farmId]);
    $calendar = $db->all('calendar_events', ['farm_id' => $farmId]);
    $notifications = $db->all('notifications', ['farm_id' => $farmId]);
    $farmDocs = $db->all('farm_documents', ['farm_id' => $farmId]);
    $farmPhotos = $db->all('farm_photos', ['farm_id' => $farmId]);
    $cropOps = $db->all('crop_operations', ['farm_id' => $farmId]);
    $feedRecipes = $db->all('feed_recipes', ['farm_id' => $farmId]);
    $iotDevices = array_map(function ($d) {
        unset($d['token_hash']);
        return $d;
    }, $db->all('iot_devices', ['farm_id' => $farmId]));
    $iotReadings = array_slice($db->all('iot_readings', ['farm_id' => $farmId], 'id DESC'), 0, 200);

    // Yaklaşan aşı / kontrol, geciken görev ve bakım tarihlerini bildirim merkezine tekrarsız ekle
    $todayStr = date('Y-m-d');
    $soonStr = date('Y-m-d', strtotime('+14 days'));
    $animalById = [];
    foreach ($animals as $an) {
        $animalById[(int)$an['id']] = $an;
    }
    foreach ($health as $hr) {
        $ncd = (string)($hr['next_check_date'] ?? '');
        if ($ncd !== '' && $ncd <= $soonStr && ($hr['status'] ?? '') !== 'iptal') {
            $an = $animalById[(int)($hr['animal_id'] ?? 0)] ?? null;
            $aLabel = $an ? "{$an['name']} ({$an['tag_id']})" : "Hayvan #{$hr['animal_id']}";
            $isOverdue = $ncd < $todayStr;
            ensureNotification($db, $farmId, "health:{$hr['id']}:{$ncd}", [
                'level' => $isOverdue ? 'danger' : 'warning',
                'title' => $isOverdue ? 'Gecikmiş Sağlık Kontrolü / Aşı' : 'Yaklaşan Sağlık Kontrolü / Aşı',
                'message' => "{$aLabel} için {$hr['title']} tarihi: {$ncd}",
                'link_page' => 'health',
                'related_type' => 'health',
                'related_id' => (int)$hr['id'],
            ], $notifications);
        }
    }
    foreach ($tasks as $tk) {
        $due = substr((string)($tk['due_date'] ?? ''), 0, 10);
        if (($tk['status'] ?? '') !== 'Tamamlandı' && $due !== '' && $due < $todayStr) {
            ensureNotification($db, $farmId, "task-overdue:{$tk['id']}:{$due}", [
                'level' => 'danger',
                'title' => 'Gecikmiş Görev',
                'message' => "{$tk['title']} (Hedef tarih: {$due})",
                'link_page' => 'employees',
                'related_type' => 'task',
                'related_id' => (int)$tk['id'],
            ], $notifications);
        }
    }
    foreach ($equipment as $eq) {
        $nmd = substr((string)($eq['next_maintenance_date'] ?? ''), 0, 10);
        if ($nmd !== '' && $nmd <= $soonStr && ($eq['status'] ?? 'aktif') !== 'satildi') {
            $isOver = $nmd < $todayStr;
            ensureNotification($db, $farmId, "equip-maint:{$eq['id']}:{$nmd}", [
                'level' => $isOver ? 'danger' : 'warning',
                'title' => $isOver ? 'Gecikmiş Ekipman Bakımı' : 'Yaklaşan Ekipman Bakımı',
                'message' => "{$eq['name']} bakım tarihi: {$nmd}",
                'link_page' => 'equipment',
                'related_type' => 'equipment',
                'related_id' => (int)$eq['id'],
            ], $notifications);
        }
    }

    $rawBudgets = $db->getSetting("budgets_farm_{$farmId}");
    $budgets = $rawBudgets ? (json_decode($rawBudgets, true) ?: []) : [];

    $aiService = new AiService($db, $config);

    Security::jsonResponse([
        'ok' => true,
        'active_farm_id' => $farmId,
        'farms' => $farms,
        'farm_documents' => $farmDocs,
        'farm_photos' => $farmPhotos,
        'animals' => $animals,
        'animal_weights' => $animalWeights,
        'milk_tanks' => $milkTanks,
        'milk_records' => $milkRecords,
        'barns' => $barns,
        'compartments' => $compartments,
        'fields' => $fields,
        'parcel_archives' => $parcelArchives,
        'soil_analyses' => $soilAnalyses,
        'crops' => $crops,
        'crop_operations' => $cropOps,
        'health_records' => $health,
        'breeding_records' => $breeding,
        'stock_items' => $stock,
        'stock_movements' => $stockMovements,
        'warehouses' => $warehouses,
        'feed_recipes' => $feedRecipes,
        'transactions' => $transactions,
        'debts' => $debts,
        'budgets' => $budgets,
        'equipment' => $equipment,
        'equipment_maintenance' => $maintenance,
        'equipment_logs' => $equipmentLogs,
        'employees' => $employees,
        'tasks' => $tasks,
        'contacts' => $contacts,
        'orders' => $orders,
        'calendar_events' => $calendar,
        'notifications' => $notifications,
        'iot_devices' => $iotDevices,
        'iot_readings' => $iotReadings,
        'current_user' => [
            'id' => $currentUser['id'],
            'username' => $currentUser['username'],
            'full_name' => $currentUser['full_name'],
            'role' => $currentUser['role'],
            'allowed_farm_ids' => $currentUser['allowed_farm_ids'] ?? null,
            'preferences' => $currentUser['preferences'] ?? [],
        ],
        'settings' => [
            'brand_name' => $db->getSetting('brand_name') ?? 'OVA',
            'brand_subtitle' => $db->getSetting('brand_subtitle') ?? 'Akıllı Çiftlik 3.0',
            'brand_logo' => $db->getSetting('brand_logo') ?? 'assets/ova.svg',
            'ai' => $aiService->getSettings(),
            'weather_provider' => $db->getSetting('weather_provider') ?? $config['weather']['provider'],
            'has_weather_key' => trim((string)($db->getSetting('weather_api_key') ?? $config['weather']['api_key'] ?? '')) !== '',
            'map_provider' => $db->getSetting('map_provider') ?? $config['map']['provider'] ?? 'osm',
        ],
    ]);
}

// --- İŞLETMELER ---
if ($route === 'farms' && $method === 'GET') {
    $farms = Auth::filterAccessibleFarms($currentUser, $db->all('farms', [], 'id ASC'));
    Security::jsonResponse(['ok' => true, 'items' => $farms]);
}
if ($route === 'farms' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('İşletme adı zorunludur.');
    }
    $logo = Security::sanitizeLocalOrHttpPath((string)($b['logo_url'] ?? ''), 500);
    // A new farm has no private uploads yet. Set its logo after creating it.
    if (str_starts_with($logo, 'uploads/')) Security::errorResponse('Özel logo için önce işletmeyi oluşturun.', 400);
    $farm = $db->insert('farms', [
        'name' => $name,
        'logo_url' => $logo,
        'address' => Security::cleanString($b['address'] ?? '', 500),
        'city' => Security::cleanString($b['city'] ?? '', 100),
        'district' => Security::cleanString($b['district'] ?? '', 100),
        'neighborhood' => Security::cleanString($b['neighborhood'] ?? '', 120),
        'latitude' => isset($b['latitude']) && $b['latitude'] !== '' ? (float)$b['latitude'] : null,
        'longitude' => isset($b['longitude']) && $b['longitude'] !== '' ? (float)$b['longitude'] : null,
        'phone' => Security::cleanString($b['phone'] ?? '', 40),
        'email' => Security::cleanString($b['email'] ?? '', 180),
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    $db->insert('warehouses', ['farm_id' => (int)$farm['id'], 'name' => 'Ana Depo', 'location' => 'Merkez']);
    // Yöneticinin kısıtlı listesi varsa yeni işletmeyi izin listesine ekle
    if (($currentUser['role'] ?? '') !== 'admin' && is_array($currentUser['allowed_farm_ids'] ?? null)) {
        $ids = array_values(array_unique(array_merge($currentUser['allowed_farm_ids'], [(int)$farm['id']])));
        $db->update('users', (int)$currentUser['id'], ['allowed_farm_ids' => json_encode($ids)]);
    }
    $db->audit((int)$farm['id'], (int)$currentUser['id'], 'create', 'farms', $farm['id']);
    Security::jsonResponse(['ok' => true, 'item' => $farm], 201);
}
if (preg_match('#^farms/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    Auth::assertFarmAccess($currentUser, $id);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $b = Security::readJsonBody();
        $allowed = ['name', 'logo_url', 'address', 'city', 'district', 'neighborhood', 'latitude', 'longitude', 'phone', 'email', 'notes'];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['logo_url'])) {
            $upd['logo_url'] = Security::sanitizeLocalOrHttpPath((string)$upd['logo_url'], 500);
            Security::assertUploadAccess($db, $upd['logo_url'], $id);
        }
        $item = $db->update('farms', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin']);
        if (count($db->all('farms')) <= 1) {
            Security::errorResponse('Sistemde en az bir işletme bulunmalıdır.');
        }
        $db->delete('farms', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

function parcelGeometry(mixed $raw): string
{
    $geo = is_string($raw) ? json_decode($raw, true) : $raw;
    if (($geo['type'] ?? '') === 'Feature') $geo = $geo['geometry'] ?? null;
    $coords = $geo['coordinates'] ?? null;
    $polygons = match ($geo['type'] ?? '') {
        'Polygon' => [$coords],
        'MultiPolygon' => $coords,
        default => null,
    };
    $list = fn($v) => is_array($v) && $v && array_is_list($v);
    if (!$list($polygons)) Security::errorResponse('Polygon veya MultiPolygon bekleniyor.');
    foreach ($polygons as $rings) {
        if (!$list($rings)) Security::errorResponse('Parsel geometrisi boş.');
        foreach ($rings as $ring) {
            if (!$list($ring) || count($ring) < 4 || $ring[0] != end($ring)) {
                Security::errorResponse('Parsel halkası kapalı olmalıdır.');
            }
            $area = 0.0;
            foreach ($ring as $n => $point) {
                if (!$list($point) || count($point) < 2) Security::errorResponse('Geçersiz nokta.');
                foreach ($point as $v) {
                    if ((!is_int($v) && !is_float($v)) || !is_finite($v)) Security::errorResponse('Koordinatlar sayı olmalıdır.');
                }
                if (abs($point[0]) > 180 || abs($point[1]) > 90) Security::errorResponse('WGS84 koordinat sınırı aşıldı.');
                if ($n) $area += $ring[$n-1][0] * $point[1] - $point[0] * $ring[$n-1][1];
            }
            if (abs($area) < 1e-15) Security::errorResponse('Parsel alanı sıfır olamaz.');
        }
    }
    return json_encode(['type' => $geo['type'], 'coordinates' => $coords], JSON_THROW_ON_ERROR);
}

// --- KALICI PARSEL GEOJSON ARŞİVİ ---
if ($route === 'parcel-archives' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('parcel_archives', ['farm_id' => $farmId], 'id DESC')]);
}
if ($route === 'parcel-archives' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $items = isset($b['items']) && is_array($b['items']) ? $b['items'] : [$b];
    if (!$items) {
        Security::errorResponse('Kaydedilecek parsel arşivi boş.');
    }
    $saved = $db->farmWrite($farmId, function () use ($db, $farmId, $items, $currentUser) {
        $existing = $db->all('parcel_archives', ['farm_id' => $farmId]);
        $norm = fn($s) => mb_strtolower(trim((string)$s), 'UTF-8');
        $saved = [];
        foreach ($items as $it) {
            if (!is_array($it)) Security::errorResponse('Geçersiz arşiv kaydı.');
            $address = fieldParcelValues($it);
            $city = $address['city'];
            $district = $address['district'];
            $neighborhood = $address['neighborhood'];
            if ($address['block_no'] === '') Security::errorResponse('Ada ve parsel bilgileri zorunludur.');
            $blockNo = (string)(int)$address['block_no'];
            $parcelNo = (string)(int)$address['parcel_no'];
            $poly = parcelGeometry($it['polygon_geojson'] ?? null);
            $payload = [
                'farm_id' => $farmId,
                'city' => $city,
                'district' => $district,
                'neighborhood' => $neighborhood,
                'block_no' => $blockNo,
                'parcel_no' => $parcelNo,
                'area_dekar' => max(0, (float)($it['area_dekar'] ?? 0)),
                'deed_area_dekar' => isset($it['deed_area_dekar']) && $it['deed_area_dekar'] !== '' ? max(0, (float)$it['deed_area_dekar']) : null,
                'latitude' => isset($it['latitude']) && $it['latitude'] !== '' ? (float)$it['latitude'] : null,
                'longitude' => isset($it['longitude']) && $it['longitude'] !== '' ? (float)$it['longitude'] : null,
                'polygon_geojson' => $poly,
                'source' => Security::cleanString($it['source'] ?? 'Kullanıcı GeoJSON Arşivi', 120),
                'verified_status' => Security::cleanString($it['verified_status'] ?? 'arsiv', 40),
                'checked_at' => $it['checked_at'] ?? date('Y-m-d H:i:s'),
                'created_by' => (int)$currentUser['id'],
            ];
            $matchId = null;
            foreach ($existing as $ex) {
                if ($norm($ex['city']) === $norm($city)
                    && $norm($ex['district']) === $norm($district)
                    && $norm($ex['neighborhood']) === $norm($neighborhood)
                    && (string)$ex['block_no'] === $blockNo
                    && (string)$ex['parcel_no'] === $parcelNo
                ) {
                    $matchId = (int)$ex['id'];
                    break;
                }
            }
            if ($matchId) {
                $saved[] = $db->update('parcel_archives', $matchId, $payload);
            } else {
                $row = $db->insert('parcel_archives', $payload);
                $existing[] = $row;
                $saved[] = $row;
            }
        }
        $db->audit($farmId, (int)$currentUser['id'], 'upsert_parcel_archive', 'parcel_archives', count($saved));
        return $saved;
    });
    Security::jsonResponse(['ok' => true, 'count' => count($saved), 'items' => $saved], 201);
}
if ($route === 'parcel-archives' && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    foreach ($db->all('parcel_archives', ['farm_id' => $farmId]) as $pa) {
        $db->delete('parcel_archives', (int)$pa['id']);
    }
    Security::jsonResponse(['ok' => true]);
}
if (preg_match('#^parcel-archives/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'parcel_archives', $id, $farmId);
    $db->delete('parcel_archives', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- ARAZİ VE HARİTA ---
if ($route === 'fields' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('fields', ['farm_id' => $farmId])]);
}
function fieldParcelValues(array $record): array
{
    $result = [];
    foreach (['city' => 100, 'district' => 100, 'neighborhood' => 120, 'block_no' => 12, 'parcel_no' => 12] as $key => $limit) {
        $raw = $record[$key] ?? '';
        if (!is_scalar($raw) || mb_strlen(trim((string)$raw)) > $limit) {
            Security::errorResponse('Adres veya parsel bilgisi geçersiz.');
        }
        $result[$key] = Security::cleanString($raw, $limit);
    }
    if ($result['block_no'] !== '' || $result['parcel_no'] !== '') {
        if (!preg_match('/^[0-9]{1,12}$/D', $result['block_no']) ||
            !preg_match('/^[0-9]{1,12}$/D', $result['parcel_no']) || (int)$result['parcel_no'] === 0) {
            Security::errorResponse('Ada ve parsel numaralarını birlikte girin. Parsel sıfır olamaz.');
        }
        foreach (['city', 'district', 'neighborhood'] as $key) {
            if ($result[$key] === '') {
                Security::errorResponse('İl, ilçe ve mahalle veya köy zorunludur.');
            }
        }
    }
    return $result;
}

if ($route === 'fields' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Arazi adı zorunludur.');
    }
    $dekar = max(0, (float)($b['area_dekar'] ?? 0));
    $hectare = isset($b['area_hectare']) && (float)$b['area_hectare'] > 0 ? (float)$b['area_hectare'] : round($dekar / 10, 4);
    $verified = in_array($b['boundary_verified'] ?? 'manuel', ['dogrulandi', 'arsiv', 'cizim', 'manuel'], true)
        ? (string)$b['boundary_verified']
        : 'manuel';
    $item = $db->insert('fields', fieldParcelValues($b) + [
        'farm_id' => $farmId,
        'name' => $name,
        'field_type' => Security::cleanString($b['field_type'] ?? 'tarla', 30),
        'address' => Security::cleanString($b['address'] ?? '', 400),
        'latitude' => isset($b['latitude']) && $b['latitude'] !== '' ? (float)$b['latitude'] : null,
        'longitude' => isset($b['longitude']) && $b['longitude'] !== '' ? (float)$b['longitude'] : null,
        'area_dekar' => $dekar,
        'area_hectare' => $hectare,
        'deed_area_dekar' => isset($b['deed_area_dekar']) && $b['deed_area_dekar'] !== '' ? max(0, (float)$b['deed_area_dekar']) : null,
        'boundary_source' => Security::cleanString($b['boundary_source'] ?? '', 120),
        'boundary_verified' => $verified,
        'boundary_checked_at' => !empty($b['boundary_checked_at']) ? Security::cleanString($b['boundary_checked_at'], 30) : null,
        'elevation_m' => isset($b['elevation_m']) && $b['elevation_m'] !== '' ? (float)$b['elevation_m'] : null,
        'irrigation_type' => Security::cleanString($b['irrigation_type'] ?? '', 80),
        'soil_type' => Security::cleanString($b['soil_type'] ?? '', 120),
        'soil_properties' => Security::cleanString($b['soil_properties'] ?? '', 1000),
        'polygon_geojson' => !empty($b['polygon_geojson']) ? (is_string($b['polygon_geojson']) ? $b['polygon_geojson'] : json_encode($b['polygon_geojson'])) : null,
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'fields', $item['id']);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^fields/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existingField = assertFarmRecord($db, 'fields', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'name', 'field_type', 'address', 'city', 'district', 'neighborhood',
            'latitude', 'longitude', 'area_dekar', 'area_hectare', 'deed_area_dekar',
            'boundary_source', 'boundary_verified', 'boundary_checked_at',
            'elevation_m', 'irrigation_type',
            'soil_type', 'soil_properties', 'polygon_geojson', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        $upd = fieldParcelValues($b + $existingField) + $upd;
        foreach (['latitude', 'longitude', 'polygon_geojson', 'deed_area_dekar', 'elevation_m', 'boundary_checked_at'] as $key) {
            if (($upd[$key] ?? null) === '') {
                $upd[$key] = null;
            }
        }
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 180);
            if ($upd['name'] === '') {
                Security::errorResponse('Arazi adı boş olamaz.');
            }
        }
        if (isset($upd['area_dekar'])) {
            $upd['area_dekar'] = max(0, (float)$upd['area_dekar']);
            if (!isset($upd['area_hectare'])) {
                $upd['area_hectare'] = round($upd['area_dekar'] / 10, 4);
            }
        }
        if (isset($upd['boundary_verified']) && !in_array($upd['boundary_verified'], ['dogrulandi', 'arsiv', 'cizim', 'manuel'], true)) {
            $upd['boundary_verified'] = 'manuel';
        }
        if (isset($upd['polygon_geojson']) && !is_string($upd['polygon_geojson'])) {
            $upd['polygon_geojson'] = json_encode($upd['polygon_geojson']);
        }
        $item = $db->update('fields', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('crops', ['farm_id' => $farmId, 'field_id' => $id]) as $c) {
            foreach ($db->all('crop_operations', ['farm_id' => $farmId, 'crop_id' => (int)$c['id']]) as $op) {
                $db->delete('crop_operations', (int)$op['id']);
            }
            $db->delete('crops', (int)$c['id']);
        }
        foreach ($db->all('soil_analyses', ['farm_id' => $farmId, 'field_id' => $id]) as $sa) {
            $db->delete('soil_analyses', (int)$sa['id']);
        }
        foreach ($db->all('animals', ['farm_id' => $farmId]) as $an) {
            if ((int)($an['field_id'] ?? 0) === $id) {
                $db->update('animals', (int)$an['id'], ['field_id' => null]);
            }
        }
        foreach ($db->all('equipment', ['farm_id' => $farmId]) as $eq) {
            if ((int)($eq['assigned_field_id'] ?? 0) === $id) {
                $db->update('equipment', (int)$eq['id'], ['assigned_field_id' => null]);
            }
        }
        $db->delete('fields', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- TOPRAK ANALİZLERİ ---
if ($route === 'soil-analyses' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('soil_analyses', ['farm_id' => $farmId])]);
}
if ($route === 'soil-analyses' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $fieldId = (int)($b['field_id'] ?? 0);
    assertFarmRecord($db, 'fields', $fieldId, $farmId);
    $item = $db->insert('soil_analyses', [
        'farm_id' => $farmId,
        'field_id' => $fieldId,
        'analysis_date' => ($b['analysis_date'] ?? null) ?: date('Y-m-d'),
        'ph' => isset($b['ph']) && $b['ph'] !== '' ? (float)$b['ph'] : null,
        'nitrogen' => Security::cleanString($b['nitrogen'] ?? '', 60),
        'phosphorus' => Security::cleanString($b['phosphorus'] ?? '', 60),
        'potassium' => Security::cleanString($b['potassium'] ?? '', 60),
        'organic_matter' => Security::cleanString($b['organic_matter'] ?? '', 60),
        'summary' => Security::cleanString($b['summary'] ?? '', 600),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^soil-analyses/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'soil_analyses', $id, $farmId);
    $db->delete('soil_analyses', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- BİTKİSEL ÜRETİM (CROPS & OPERATIONS) ---
if ($route === 'crops' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('crops', ['farm_id' => $farmId]),
        'operations' => $db->all('crop_operations', ['farm_id' => $farmId]),
        'soil_analyses' => $db->all('soil_analyses', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'crops' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $fieldId = (int)($b['field_id'] ?? 0);
    if ($fieldId <= 0) {
        Security::errorResponse('Lütfen ilgili araziyi seçin.');
    }
    assertFarmRecord($db, 'fields', $fieldId, $farmId);
    $cropName = Security::cleanString($b['crop_name'] ?? '', 150);
    if ($cropName === '') {
        Security::errorResponse('Ürün adı zorunludur.');
    }
    $item = $db->insert('crops', [
        'farm_id' => $farmId,
        'field_id' => $fieldId,
        'season' => Security::cleanString($b['season'] ?? date('Y'), 60),
        'crop_name' => $cropName,
        'seed_type' => Security::cleanString($b['seed_type'] ?? '', 150),
        'sowing_date' => ($b['sowing_date'] ?? null) ?: null,
        'expected_harvest_date' => ($b['expected_harvest_date'] ?? null) ?: null,
        'actual_harvest_date' => ($b['actual_harvest_date'] ?? null) ?: null,
        'harvest_amount' => isset($b['harvest_amount']) && $b['harvest_amount'] !== '' ? (float)$b['harvest_amount'] : null,
        'harvest_unit' => Security::cleanString($b['harvest_unit'] ?? 'kg', 30),
        'production_cost' => max(0, (float)($b['production_cost'] ?? 0)),
        'sales_revenue' => max(0, (float)($b['sales_revenue'] ?? 0)),
        'status' => Security::cleanString($b['status'] ?? 'ekildi', 40),
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'crop-operations' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $cropId = (int)($b['crop_id'] ?? 0);
    $crop = assertFarmRecord($db, 'crops', $cropId, $farmId);
    $cost = max(0, (float)($b['cost'] ?? 0));
    $op = $db->insert('crop_operations', [
        'farm_id' => $farmId,
        'crop_id' => $cropId,
        'op_type' => Security::cleanString($b['op_type'] ?? 'diger', 40),
        'op_date' => ($b['op_date'] ?? null) ?: date('Y-m-d'),
        'material_name' => Security::cleanString($b['material_name'] ?? '', 180),
        'quantity' => isset($b['quantity']) && $b['quantity'] !== '' ? (float)$b['quantity'] : null,
        'unit' => Security::cleanString($b['unit'] ?? '', 30),
        'cost' => $cost,
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    if ($cost > 0) {
        $db->update('crops', $cropId, ['production_cost' => (float)$crop['production_cost'] + $cost]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $op], 201);
}
if (preg_match('#^crops/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'crops', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'field_id', 'season', 'crop_name', 'seed_type', 'sowing_date',
            'expected_harvest_date', 'actual_harvest_date', 'harvest_amount',
            'harvest_unit', 'production_cost', 'sales_revenue', 'status', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['field_id'])) {
            $fid = (int)$upd['field_id'];
            assertFarmRecord($db, 'fields', $fid, $farmId);
            $upd['field_id'] = $fid;
        }
        $item = $db->update('crops', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('crop_operations', ['farm_id' => $farmId, 'crop_id' => $id]) as $op) {
            $db->delete('crop_operations', (int)$op['id']);
        }
        $db->delete('crops', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- AHIRLAR VE BÖLMELER ---
if ($route === 'barns' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('barns', ['farm_id' => $farmId]),
        'compartments' => $db->all('barn_compartments', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'barns' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 160);
    if ($name === '') {
        Security::errorResponse('Ahır adı zorunludur.');
    }
    $photoUrl = Security::sanitizeLocalOrHttpPath((string)($b['photo_url'] ?? ''), 500);
    Security::assertUploadAccess($db, $photoUrl, $farmId);
    $item = $db->insert('barns', [
        'farm_id' => $farmId,
        'name' => $name,
        'barn_type' => Security::cleanString($b['barn_type'] ?? 'Ahır', 80),
        'capacity' => max(0, (int)($b['capacity'] ?? 0)),
        'occupied' => max(0, (int)($b['occupied'] ?? 0)),
        'address' => Security::cleanString($b['address'] ?? '', 255),
        'latitude' => isset($b['latitude']) && $b['latitude'] !== '' ? (float)$b['latitude'] : null,
        'longitude' => isset($b['longitude']) && $b['longitude'] !== '' ? (float)$b['longitude'] : null,
        'photo_url' => $photoUrl,
        'last_cleaning_date' => ($b['last_cleaning_date'] ?? null) ?: null,
        'next_cleaning_date' => ($b['next_cleaning_date'] ?? null) ?: null,
        'ventilation_status' => Security::cleanString($b['ventilation_status'] ?? 'Normal', 60),
        'hygiene_status' => Security::cleanString($b['hygiene_status'] ?? 'Temiz', 60),
        'temperature_target' => Security::cleanString($b['temperature_target'] ?? '', 40),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'barn-compartments' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $barnId = (int)($b['barn_id'] ?? 0);
    assertFarmRecord($db, 'barns', $barnId, $farmId);
    $item = $db->insert('barn_compartments', [
        'farm_id' => $farmId,
        'barn_id' => $barnId,
        'name' => Security::cleanString($b['name'] ?? '', 120),
        'capacity' => max(0, (int)($b['capacity'] ?? 0)),
        'notes' => Security::cleanString($b['notes'] ?? '', 300),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^barns/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existingBarn = assertFarmRecord($db, 'barns', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'name', 'barn_type', 'capacity', 'address', 'latitude', 'longitude',
            'photo_url', 'last_cleaning_date', 'next_cleaning_date',
            'ventilation_status', 'hygiene_status', 'temperature_target', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 160);
            if ($upd['name'] === '') {
                Security::errorResponse('Ahır adı boş olamaz.');
            }
        }
        if (isset($upd['photo_url'])) {
            $upd['photo_url'] = Security::sanitizeLocalOrHttpPath((string)$upd['photo_url'], 500);
            Security::assertUploadAccess($db, $upd['photo_url'], $farmId);
        }
        if (isset($upd['capacity'])) {
            $upd['capacity'] = max(0, (int)$upd['capacity']);
        }
        $item = $db->update('barns', $id, $upd);
        if (isset($upd['name']) && $upd['name'] !== ($existingBarn['name'] ?? '')) {
            foreach ($db->all('animals', ['farm_id' => $farmId]) as $an) {
                if ((int)($an['barn_id'] ?? 0) === $id) {
                    $db->update('animals', (int)$an['id'], ['barn_name' => $upd['name']]);
                }
            }
        }
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('barn_compartments', ['farm_id' => $farmId, 'barn_id' => $id]) as $cp) {
            $db->delete('barn_compartments', (int)$cp['id']);
        }
        foreach ($db->all('animals', ['farm_id' => $farmId]) as $an) {
            if ((int)($an['barn_id'] ?? 0) === $id || ($an['barn_name'] ?? '') === ($existingBarn['name'] ?? '')) {
                $db->update('animals', (int)$an['id'], [
                    'barn_id' => null,
                    'barn_name' => '',
                    'compartment_id' => null,
                    'compartment_name' => '',
                ]);
            }
        }
        $db->delete('barns', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- HAYVANLAR ---
if ($route === 'animals' && $method === 'GET') {
    $includeArchived = ($_GET['archived'] ?? '0') === '1';
    $rows = $db->all('animals', ['farm_id' => $farmId]);
    if (!$includeArchived) {
        $rows = array_values(array_filter($rows, fn($a) => ($a['status'] ?? 'aktif') !== 'arsivlendi'));
    }
    Security::jsonResponse(['ok' => true, 'items' => $rows]);
}
if ($route === 'animals' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $tagId = Security::cleanString($b['tag_id'] ?? $b['id'] ?? '', 80);
    if ($tagId === '') {
        Security::errorResponse('Küpe / Kimlik numarası zorunludur.');
    }
    foreach ($db->all('animals', ['farm_id' => $farmId]) as $ex) {
        if (strcasecmp($ex['tag_id'], $tagId) === 0) {
            Security::errorResponse('Bu küpe / kimlik numarası bu işletmede zaten kayıtlı.');
        }
    }
    $barnId = isset($b['barn_id']) && $b['barn_id'] !== '' ? (int)$b['barn_id'] : null;
    $barnName = Security::cleanString($b['barn_name'] ?? $b['barn'] ?? '', 160);
    if ($barnId) {
        $barn = assertFarmRecord($db, 'barns', $barnId, $farmId);
        $barnName = $barn['name'];
    }
    $name = Security::cleanString($b['name'] ?? '', 140) ?: 'İsimsiz hayvan';
    Security::assertUploadAccess($db, (string)($b['photo'] ?? ''), $farmId);
    $item = $db->insert('animals', [
        'farm_id' => $farmId,
        'tag_id' => $tagId,
        'name' => $name,
        'type' => Security::cleanString($b['type'] ?? 'Büyükbaş', 80),
        'breed' => Security::cleanString($b['breed'] ?? '', 100),
        'sex' => Security::cleanString($b['sex'] ?? 'Dişi', 20),
        'birth_date' => ($b['birth_date'] ?? null) ?: null,
        'age' => Security::cleanString($b['age'] ?? '', 50),
        'mother_tag_id' => Security::cleanString($b['mother_tag_id'] ?? '', 80),
        'father_tag_id' => Security::cleanString($b['father_tag_id'] ?? '', 80),
        'purchase_date' => ($b['purchase_date'] ?? null) ?: null,
        'purchase_price' => isset($b['purchase_price']) && $b['purchase_price'] !== '' ? (float)$b['purchase_price'] : null,
        'barn_id' => $barnId,
        'barn_name' => $barnName,
        'compartment_id' => isset($b['compartment_id']) && $b['compartment_id'] !== '' ? (int)$b['compartment_id'] : null,
        'compartment_name' => Security::cleanString($b['compartment_name'] ?? '', 120),
        'photo' => (string)($b['photo'] ?? ''),
        'status' => 'aktif',
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    if ($barnName !== '') {
        $db->insert('animal_movements', [
            'farm_id' => $farmId,
            'animal_id' => (int)$item['id'],
            'from_location' => 'İlk Kayıt',
            'to_location' => $barnName . ($item['compartment_name'] ? ' / ' . $item['compartment_name'] : ''),
            'moved_at' => date('Y-m-d H:i:s'),
            'reason' => 'Yeni hayvan kaydı',
            'created_by' => (int)$currentUser['id'],
        ]);
    }
    if (!empty($b['initial_weight']) && (float)$b['initial_weight'] > 0) {
        $db->insert('animal_weights', [
            'farm_id' => $farmId,
            'animal_id' => (int)$item['id'],
            'weigh_date' => date('Y-m-d'),
            'weight_kg' => (float)$b['initial_weight'],
            'notes' => 'İlk kayıt tartımı',
        ]);
    }
    recalculateBarnOccupancy($db, $farmId);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'animals', $item['id']);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^animals/(\d+)/detail$#', $route, $m) && $method === 'GET') {
    $id = (int)$m[1];
    $animal = assertFarmRecord($db, 'animals', $id, $farmId);
    $health = $db->all('health_records', ['farm_id' => $farmId, 'animal_id' => $id]);
    $movements = $db->all('animal_movements', ['farm_id' => $farmId, 'animal_id' => $id]);
    $breeding = $db->all('breeding_records', ['farm_id' => $farmId, 'mother_animal_id' => $id]);
    $weights = $db->all('animal_weights', ['farm_id' => $farmId, 'animal_id' => $id], 'weigh_date DESC');
    $milk = $db->all('milk_records', ['farm_id' => $farmId, 'animal_id' => $id], 'record_date DESC');
    $finance = array_values(array_filter(
        $db->all('finance_transactions', ['farm_id' => $farmId]),
        fn($f) => ($f['related_type'] ?? '') === 'animal' && (int)($f['related_id'] ?? 0) === $id
    ));
    Security::jsonResponse([
        'ok' => true,
        'animal' => $animal,
        'health_records' => $health,
        'movements' => $movements,
        'breeding_records' => $breeding,
        'weights' => $weights,
        'milk_records' => $milk,
        'finance' => $finance,
    ]);
}
if (preg_match('#^animals/(\d+)/weights$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'animals', $id, $farmId);
    $b = Security::readJsonBody();
    $kg = (float)($b['weight_kg'] ?? 0);
    if ($kg <= 0) {
        Security::errorResponse('Ağırlık sıfırdan büyük olmalıdır.');
    }
    $item = $db->insert('animal_weights', [
        'farm_id' => $farmId,
        'animal_id' => $id,
        'weigh_date' => ($b['weigh_date'] ?? null) ?: date('Y-m-d'),
        'weight_kg' => $kg,
        'notes' => Security::cleanString($b['notes'] ?? '', 300),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^animal-weights/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'animal_weights', $id, $farmId);
    $db->delete('animal_weights', $id);
    Security::jsonResponse(['ok' => true]);
}
if (preg_match('#^animals/(\d+)/transfer$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $animal = assertFarmRecord($db, 'animals', $id, $farmId);
    $b = Security::readJsonBody();
    $targetBarnId = (int)($b['barn_id'] ?? 0);
    $targetBarn = assertFarmRecord($db, 'barns', $targetBarnId, $farmId);
    $compId = isset($b['compartment_id']) && $b['compartment_id'] !== '' ? (int)$b['compartment_id'] : null;
    $compName = '';
    if ($compId) {
        $comp = assertFarmRecord($db, 'barn_compartments', $compId, $farmId);
        $compName = $comp['name'];
    }
    $fromLoc = ($animal['barn_name'] ?: 'Belirsiz') . ($animal['compartment_name'] ? ' / ' . $animal['compartment_name'] : '');
    $toLoc = $targetBarn['name'] . ($compName ? ' / ' . $compName : '');
    $updated = $db->update('animals', $id, [
        'barn_id' => $targetBarnId,
        'barn_name' => $targetBarn['name'],
        'compartment_id' => $compId,
        'compartment_name' => $compName,
    ]);
    $db->insert('animal_movements', [
        'farm_id' => $farmId,
        'animal_id' => $id,
        'from_location' => $fromLoc,
        'to_location' => $toLoc,
        'moved_at' => date('Y-m-d H:i:s'),
        'reason' => Security::cleanString($b['reason'] ?? 'Ahır transferi', 255),
        'created_by' => (int)$currentUser['id'],
    ]);
    recalculateBarnOccupancy($db, $farmId);
    Security::jsonResponse(['ok' => true, 'item' => $updated]);
}
if (preg_match('#^animals/(\d+)/restore$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'animals', $id, $farmId);
    $item = $db->update('animals', $id, ['status' => 'aktif', 'archived_at' => null]);
    recalculateBarnOccupancy($db, $farmId);
    $db->audit($farmId, (int)$currentUser['id'], 'restore', 'animals', $id);
    Security::jsonResponse(['ok' => true, 'item' => $item]);
}
if (preg_match('#^animals/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existing = assertFarmRecord($db, 'animals', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'tag_id', 'name', 'type', 'breed', 'sex', 'birth_date', 'age',
            'mother_tag_id', 'father_tag_id', 'purchase_date', 'purchase_price',
            'barn_id', 'barn_name', 'compartment_id', 'compartment_name',
            'field_id', 'photo', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['photo'])) Security::assertUploadAccess($db, (string)$upd['photo'], $farmId);
        if (isset($upd['tag_id'])) {
            $upd['tag_id'] = Security::cleanString($upd['tag_id'], 80);
            if ($upd['tag_id'] === '') {
                Security::errorResponse('Küpe / Kimlik numarası boş olamaz.');
            }
            if (strcasecmp($upd['tag_id'], (string)$existing['tag_id']) !== 0) {
                foreach ($db->all('animals', ['farm_id' => $farmId]) as $ex) {
                    if ((int)$ex['id'] !== $id && strcasecmp((string)$ex['tag_id'], $upd['tag_id']) === 0) {
                        Security::errorResponse('Bu küpe / kimlik numarası bu işletmede zaten kayıtlı.');
                    }
                }
            }
        }
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 140) ?: 'İsimsiz hayvan';
        }
        if (array_key_exists('barn_id', $upd)) {
            if ($upd['barn_id'] !== null && $upd['barn_id'] !== '') {
                $bid = (int)$upd['barn_id'];
                $barn = assertFarmRecord($db, 'barns', $bid, $farmId);
                $upd['barn_id'] = $bid;
                $upd['barn_name'] = $barn['name'];
            } else {
                $upd['barn_id'] = null;
                $upd['barn_name'] = Security::cleanString($upd['barn_name'] ?? '', 160);
            }
        }
        if (array_key_exists('compartment_id', $upd)) {
            if ($upd['compartment_id'] !== null && $upd['compartment_id'] !== '') {
                $cid = (int)$upd['compartment_id'];
                $comp = assertFarmRecord($db, 'barn_compartments', $cid, $farmId);
                $upd['compartment_id'] = $cid;
                $upd['compartment_name'] = $comp['name'];
            } else {
                $upd['compartment_id'] = null;
                $upd['compartment_name'] = '';
            }
        }
        if (array_key_exists('field_id', $upd)) {
            if ($upd['field_id'] !== null && $upd['field_id'] !== '') {
                $fid = (int)$upd['field_id'];
                assertFarmRecord($db, 'fields', $fid, $farmId);
                $upd['field_id'] = $fid;
            } else {
                $upd['field_id'] = null;
            }
        }
        $item = $db->update('animals', $id, $upd);
        recalculateBarnOccupancy($db, $farmId);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $db->update('animals', $id, [
            'status' => 'arsivlendi',
            'archived_at' => date('Y-m-d H:i:s'),
        ]);
        recalculateBarnOccupancy($db, $farmId);
        $db->audit($farmId, (int)$currentUser['id'], 'archive', 'animals', $id);
        Security::jsonResponse(['ok' => true, 'archived' => true]);
    }
}

function activeMilkRecords(Database $db, int $farmId): array
{
    $rows = $db->all('milk_records', ['farm_id' => $farmId], 'record_date DESC');
    return array_values(array_filter($rows, fn($r) => empty($r['cancelled_at'])));
}

// --- SÜT TANKLARI VE GÜNLÜK SÜT ÜRETİMİ ---
if ($route === 'milk-tanks' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'tanks' => $db->all('milk_tanks', ['farm_id' => $farmId]),
        'records' => activeMilkRecords($db, $farmId),
    ]);
}
if ($route === 'milk-tanks' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 140);
    if ($name === '') {
        Security::errorResponse('Tank adı zorunludur.');
    }
    if ((float)($b['current_liters'] ?? 0) > (float)($b['capacity_liters'] ?? 500)) {
        Security::errorResponse('Süt miktarı tank kapasitesini aşıyor.');
    }
    $item = $db->insert('milk_tanks', [
        'farm_id' => $farmId,
        'name' => $name,
        'capacity_liters' => max(0, (float)($b['capacity_liters'] ?? 500)),
        'current_liters' => max(0, (float)($b['current_liters'] ?? 0)),
        'temperature_c' => isset($b['temperature_c']) && $b['temperature_c'] !== '' ? (float)$b['temperature_c'] : null,
        'last_cleaned_at' => ($b['last_cleaned_at'] ?? null) ?: null,
        'notes' => Security::cleanString($b['notes'] ?? '', 400),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^milk-tanks/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existingTank = assertFarmRecord($db, 'milk_tanks', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = ['name', 'capacity_liters', 'current_liters', 'temperature_c', 'last_cleaned_at', 'notes'];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['current_liters'])) $upd['current_liters'] = max(0, (float)$upd['current_liters']);
        if (isset($upd['capacity_liters'])) $upd['capacity_liters'] = max(0, (float)$upd['capacity_liters']);
        if (($upd['current_liters'] ?? $existingTank['current_liters']) > ($upd['capacity_liters'] ?? $existingTank['capacity_liters'])) {
            Security::errorResponse('Süt miktarı tank kapasitesini aşıyor.');
        }
        $item = $db->update('milk_tanks', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach (activeMilkRecords($db, $farmId) as $mr) {
            if ((int)$mr['tank_id'] === $id) Security::errorResponse('Aktif süt kayıtları bulunan tank silinemez.', 409);
        }
        $db->delete('milk_tanks', $id);
        Security::jsonResponse(['ok' => true]);
    }
}
if ($route === 'milk-records' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    createFarmRecord($db, $farmId, 'milk_records', $b, function ($key) use ($db, $farmId, $b, $currentUser) {
        $sold = round((float)($b['sold_liters'] ?? 0), 2);
        if (min($sold, (float)($b['liters'] ?? 0), (float)($b['waste_liters'] ?? 0), (float)($b['sale_amount'] ?? 0)) < 0) {
            Security::errorResponse('Miktar ve satış tutarı negatif olamaz.');
        }
        $liters = round((float)($b['liters'] ?? 0), 2);
        $waste = round((float)($b['waste_liters'] ?? 0), 2);
        $saleAmt = max(0, (float)($b['sale_amount'] ?? 0));
        if ($liters <= 0 && $waste <= 0 && $saleAmt <= 0 && $sold <= 0) {
            Security::errorResponse('Süt miktarı veya satış tutarı girilmelidir.');
        }
        $tankId = !empty($b['tank_id']) ? (int)$b['tank_id'] : null;
        if ($tankId) {
            $tank = assertFarmRecord($db, 'milk_tanks', $tankId, $farmId);
            $nextL = round((float)$tank['current_liters'] + $liters - $waste - $sold, 2);
            if ($nextL < 0 || $nextL > (float)$tank['capacity_liters']) {
                Security::errorResponse('Tank miktarı sıfır ile kapasite arasında kalmalıdır.');
            }
            $db->update('milk_tanks', $tankId, ['current_liters' => $nextL]);
        }
        $animalId = !empty($b['animal_id']) ? (int)$b['animal_id'] : null;
        if ($animalId) {
            assertFarmRecord($db, 'animals', $animalId, $farmId);
        }
        $recDate = ($b['record_date'] ?? null) ?: date('Y-m-d');
        $item = $db->insert('milk_records', [
            'idempotency_key' => $key,
            'farm_id' => $farmId,
            'tank_id' => $tankId,
            'animal_id' => $animalId,
            'record_date' => $recDate,
            'shift' => Security::cleanString($b['shift'] ?? 'gunluk', 20),
            'liters' => $liters,
            'sold_liters' => $sold,
            'waste_liters' => $waste,
            'fat_pct' => isset($b['fat_pct']) && $b['fat_pct'] !== '' ? (float)$b['fat_pct'] : null,
            'protein_pct' => isset($b['protein_pct']) && $b['protein_pct'] !== '' ? (float)$b['protein_pct'] : null,
            'scc' => isset($b['scc']) && $b['scc'] !== '' ? (int)$b['scc'] : null,
            'quality_grade' => Security::cleanString($b['quality_grade'] ?? 'A Sınıfı', 40),
            'sale_amount' => $saleAmt,
            'notes' => Security::cleanString($b['notes'] ?? '', 400),
        ]);
        if ($saleAmt > 0) {
            $db->insert('finance_transactions', [
                'farm_id' => $farmId,
                'tx_type' => 'Gelir',
                'category' => 'Süt / Ürün Satışı',
                'amount' => $saleAmt,
                'tx_date' => $recDate,
                'description' => ($sold > 0 ? "Süt satışı ({$sold} L)" : "Süt satışı"),
                'payment_method' => 'Havale / EFT',
                'related_type' => 'milk_record',
                'related_id' => (int)$item['id'],
                'idempotency_key' => 'milk-sale-' . $item['id'],
                'is_reversal' => 0,
                'reversal_of_id' => null,
                'created_by' => (int)$currentUser['id'],
            ]);
        }
        return ['item' => $item];
    });
}
if (preg_match('#^milk-records/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    $db->farmWrite($farmId, function () use ($db, $farmId, $id, $currentUser) {
        $record = assertFarmRecord($db, 'milk_records', $id, $farmId);
        if (!empty($record['cancelled_at'])) return;
        if ($record['tank_id']) {
            $tank = assertFarmRecord($db, 'milk_tanks', (int)$record['tank_id'], $farmId);
            $balance = round((float)$tank['current_liters'] - $record['liters'] + $record['waste_liters'] + ($record['sold_liters'] ?? 0), 2);
            if ($balance < 0 || $balance > (float)$tank['capacity_liters']) {
                Security::errorResponse('İptal sonrasında tank miktarı geçersiz olur. Sonraki hareketleri kontrol edin.', 409);
            }
            $db->update('milk_tanks', (int)$tank['id'], ['current_liters' => $balance]);
        }
        $sales = $db->all('finance_transactions', ['farm_id' => $farmId, 'idempotency_key' => 'milk-sale-' . $id]);
        if ($sales) reverseFinance($db, $farmId, $currentUser, (int)$sales[0]['id'], 'Süt kaydı iptali', true);
        $db->update('milk_records', $id, ['cancelled_at' => date('Y-m-d H:i:s')]);
        $db->audit($farmId, (int)$currentUser['id'], 'cancel', 'milk_records', $id);
    });
    Security::jsonResponse(['ok' => true]);
}

// --- SAĞLIK VE VETERİNER ---
if ($route === 'health' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('health_records', ['farm_id' => $farmId]),
        'breeding' => $db->all('breeding_records', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'health' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $animalId = (int)($b['animal_id'] ?? 0);
    $animal = assertFarmRecord($db, 'animals', $animalId, $farmId);
    $title = Security::cleanString($b['title'] ?? '', 200);
    if ($title === '') {
        Security::errorResponse('Sağlık işlemi başlığı zorunludur.');
    }
    $item = $db->insert('health_records', [
        'farm_id' => $farmId,
        'animal_id' => $animalId,
        'record_type' => Security::cleanString($b['record_type'] ?? 'asi', 40),
        'title' => $title,
        'record_date' => ($b['record_date'] ?? null) ?: date('Y-m-d'),
        'next_check_date' => ($b['next_check_date'] ?? null) ?: null,
        'veterinarian' => Security::cleanString($b['veterinarian'] ?? '', 150),
        'medication' => Security::cleanString($b['medication'] ?? '', 180),
        'dosage' => Security::cleanString($b['dosage'] ?? '', 100),
        'cost' => max(0, (float)($b['cost'] ?? 0)),
        'status' => Security::cleanString($b['status'] ?? 'tamamlandi', 40),
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    if (!empty($b['next_check_date'])) {
        $notifs = $db->all('notifications', ['farm_id' => $farmId]);
        ensureNotification($db, $farmId, "health:{$item['id']}:{$b['next_check_date']}", [
            'level' => 'warning',
            'title' => 'Yaklaşan Sağlık Kontrolü / Aşı',
            'message' => "{$animal['name']} ({$animal['tag_id']}) için {$title} tarihi: {$b['next_check_date']}",
            'link_page' => 'health',
            'related_type' => 'health',
            'related_id' => (int)$item['id'],
        ], $notifs);
    }
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'breeding' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $motherId = (int)($b['mother_animal_id'] ?? 0);
    assertFarmRecord($db, 'animals', $motherId, $farmId);
    $item = $db->insert('breeding_records', [
        'farm_id' => $farmId,
        'mother_animal_id' => $motherId,
        'father_tag_id' => Security::cleanString($b['father_tag_id'] ?? '', 80),
        'mating_date' => ($b['mating_date'] ?? null) ?: null,
        'expected_birth_date' => ($b['expected_birth_date'] ?? null) ?: null,
        'actual_birth_date' => ($b['actual_birth_date'] ?? null) ?: null,
        'offspring_count' => (int)($b['offspring_count'] ?? 0),
        'offspring_tags' => Security::cleanString($b['offspring_tags'] ?? '', 255),
        'status' => Security::cleanString($b['status'] ?? 'gebe', 40),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^health/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'health_records', $id, $farmId);
    $db->delete('health_records', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- İŞLETME BELGELERİ (TAPU / RUHSAT) VE FOTOĞRAF GALERİSİ ---
if (preg_match('#^farms/(\d+)/documents$#', $route, $m)) {
    $fid = (int)$m[1];
    Auth::assertFarmAccess($currentUser, $fid);
    if (!$db->find('farms', $fid)) {
        Security::errorResponse('İşletme bulunamadı.', 404);
    }
    if ($method === 'GET') {
        Security::jsonResponse(['ok' => true, 'items' => $db->all('farm_documents', ['farm_id' => $fid])]);
    }
    if ($method === 'POST') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $b = Security::readJsonBody();
        $title = Security::cleanString($b['title'] ?? '', 200);
        $filePath = Security::sanitizeLocalOrHttpPath((string)($b['file_path'] ?? ''), 500);
        if ($title === '' || $filePath === '') {
            Security::errorResponse('Belge başlığı ve dosya yolu zorunludur.');
        }
        Security::assertUploadAccess($db, $filePath, $fid);
        $item = $db->insert('farm_documents', [
            'farm_id' => $fid,
            'title' => $title,
            'doc_type' => Security::cleanString($b['doc_type'] ?? 'Tapu', 80),
            'file_path' => $filePath,
            'notes' => Security::cleanString($b['notes'] ?? '', 500),
        ]);
        $db->audit($fid, (int)$currentUser['id'], 'create', 'farm_documents', $item['id']);
        Security::jsonResponse(['ok' => true, 'item' => $item], 201);
    }
}
if (preg_match('#^farm-documents/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'farm_documents', $id, $farmId);
    $db->delete('farm_documents', $id);
    Security::jsonResponse(['ok' => true]);
}
if (preg_match('#^farms/(\d+)/photos$#', $route, $m)) {
    $fid = (int)$m[1];
    Auth::assertFarmAccess($currentUser, $fid);
    if (!$db->find('farms', $fid)) {
        Security::errorResponse('İşletme bulunamadı.', 404);
    }
    if ($method === 'GET') {
        Security::jsonResponse(['ok' => true, 'items' => $db->all('farm_photos', ['farm_id' => $fid])]);
    }
    if ($method === 'POST') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $b = Security::readJsonBody();
        $filePath = Security::sanitizeLocalOrHttpPath((string)($b['file_path'] ?? ''), 500);
        if ($filePath === '') {
            Security::errorResponse('Fotoğraf dosyası zorunludur.');
        }
        Security::assertUploadAccess($db, $filePath, $fid);
        $item = $db->insert('farm_photos', [
            'farm_id' => $fid,
            'caption' => Security::cleanString($b['caption'] ?? '', 200),
            'file_path' => $filePath,
        ]);
        $db->audit($fid, (int)$currentUser['id'], 'create', 'farm_photos', $item['id']);
        Security::jsonResponse(['ok' => true, 'item' => $item], 201);
    }
}
if (preg_match('#^farm-photos/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'farm_photos', $id, $farmId);
    $db->delete('farm_photos', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- ARAZİ DETAY, FOTOĞRAF, VERİM RAPORU, HAYVAN/EKİPMAN ATAMA ---
if (preg_match('#^fields/(\d+)/detail$#', $route, $m) && $method === 'GET') {
    $id = (int)$m[1];
    $field = assertFarmRecord($db, 'fields', $id, $farmId);
    $crops = $db->all('crops', ['farm_id' => $farmId, 'field_id' => $id]);
    $soilAnalyses = $db->all('soil_analyses', ['farm_id' => $farmId, 'field_id' => $id], 'analysis_date DESC');
    $animals = array_values(array_filter(
        $db->all('animals', ['farm_id' => $farmId]),
        fn($a) => (int)($a['field_id'] ?? 0) === $id && ($a['status'] ?? 'aktif') === 'aktif'
    ));
    $equipment = array_values(array_filter(
        $db->all('equipment', ['farm_id' => $farmId]),
        fn($e) => (int)($e['assigned_field_id'] ?? 0) === $id
    ));
    $finance = array_values(array_filter(
        $db->all('finance_transactions', ['farm_id' => $farmId]),
        fn($t) => ($t['related_type'] ?? '') === 'field' && (int)($t['related_id'] ?? 0) === $id
    ));
    $cropIncome = array_sum(array_map(fn($c) => (float)($c['sales_revenue'] ?? 0), $crops));
    $cropCost = array_sum(array_map(fn($c) => (float)($c['production_cost'] ?? 0), $crops));
    $txIncome = array_sum(array_map(fn($t) => ($t['tx_type'] ?? '') === 'Gelir' ? (float)$t['amount'] : 0, $finance));
    $txCost = array_sum(array_map(fn($t) => ($t['tx_type'] ?? '') === 'Gider' ? (float)$t['amount'] : 0, $finance));
    $totalHarvest = array_sum(array_map(fn($c) => (float)($c['harvest_amount'] ?? 0), $crops));
    $dekar = max(0.0, (float)($field['area_dekar'] ?? 0));
    Security::jsonResponse([
        'ok' => true,
        'field' => $field,
        'crops' => $crops,
        'soil_analyses' => $soilAnalyses,
        'animals' => $animals,
        'equipment' => $equipment,
        'finance' => $finance,
        'summary' => [
            'total_income' => $cropIncome + $txIncome,
            'total_cost' => $cropCost + $txCost,
            'net' => ($cropIncome + $txIncome) - ($cropCost + $txCost),
            'total_harvest' => $totalHarvest,
            'yield_per_dekar' => $dekar > 0 ? round($totalHarvest / $dekar, 2) : 0,
        ],
    ]);
}
if (preg_match('#^fields/(\d+)/photos$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $field = assertFarmRecord($db, 'fields', $id, $farmId);
    $b = Security::readJsonBody();
    $photoUrl = Security::sanitizeLocalOrHttpPath((string)($b['file_path'] ?? $b['photo_url'] ?? ''), 500);
    if ($photoUrl === '') {
        Security::errorResponse('Fotoğraf yolu zorunludur.');
    }
    $photos = $field['photos'] ?? [];
    if (is_string($photos)) {
        $photos = json_decode($photos, true) ?: [];
    }
    Security::assertUploadAccess($db, $photoUrl, $farmId);
    $photos[] = $photoUrl;
    $updated = $db->update('fields', $id, ['photos' => is_array($field['photos'] ?? null) ? $photos : json_encode($photos)]);
    Security::jsonResponse(['ok' => true, 'item' => $updated]);
}
if (preg_match('#^fields/(\d+)/assign$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $field = assertFarmRecord($db, 'fields', $id, $farmId);
    $b = Security::readJsonBody();
    $targetType = $b['target_type'] ?? '';
    $targetId = (int)($b['target_id'] ?? 0);
    if ($targetType === 'animal' && $targetId > 0) {
        assertFarmRecord($db, 'animals', $targetId, $farmId);
        $db->update('animals', $targetId, ['field_id' => $id]);
        $db->insert('animal_movements', [
            'farm_id' => $farmId,
            'animal_id' => $targetId,
            'from_location' => 'İşletme',
            'to_location' => 'Arazi: ' . $field['name'],
            'moved_at' => date('Y-m-d H:i:s'),
            'reason' => 'Araziye konum ataması',
            'created_by' => (int)$currentUser['id'],
        ]);
    } elseif ($targetType === 'equipment' && $targetId > 0) {
        assertFarmRecord($db, 'equipment', $targetId, $farmId);
        $db->update('equipment', $targetId, ['assigned_field_id' => $id]);
    } else {
        Security::errorResponse('Geçersiz atama hedefi.');
    }
    $db->audit($farmId, (int)$currentUser['id'], 'assign', 'fields', $id, ['target_type' => $targetType, 'target_id' => $targetId]);
    Security::jsonResponse(['ok' => true]);
}

// --- ÜRÜN SATIŞI -> OTOMATİK FİNANS ENTEGRASYONU ---
if (preg_match('#^crops/(\d+)/sale$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $crop = assertFarmRecord($db, 'crops', $id, $farmId);
    $b = Security::readJsonBody();
    $amount = max(0, (float)($b['amount'] ?? 0));
    if ($amount <= 0) {
        Security::errorResponse('Satış tutarı sıfırdan büyük olmalıdır.');
    }
    $saleDate = ($b['sale_date'] ?? null) ?: date('Y-m-d');
    $newRevenue = (float)($crop['sales_revenue'] ?? 0) + $amount;
    $upd = ['sales_revenue' => $newRevenue];
    if (isset($b['harvest_amount']) && $b['harvest_amount'] !== '') {
        $upd['harvest_amount'] = (float)$b['harvest_amount'];
        $upd['status'] = 'hasat_edildi';
        $upd['actual_harvest_date'] = $saleDate;
    }
    $updated = $db->update('crops', $id, $upd);
    $db->insert('finance_transactions', [
        'farm_id' => $farmId,
        'tx_type' => 'Gelir',
        'category' => 'Hasat Satışı',
        'amount' => $amount,
        'tx_date' => $saleDate,
        'description' => "Hasat satışı: {$crop['crop_name']} ({$crop['season']})" . (!empty($b['buyer']) ? " - {$b['buyer']}" : ''),
        'payment_method' => Security::cleanString($b['payment_method'] ?? 'Havale / EFT', 80),
        'related_type' => 'field',
        'related_id' => (int)$crop['field_id'],
        'idempotency_key' => 'crop-sale-' . $id . '-' . $saleDate . '-' . $amount,
        'is_reversal' => 0,
        'reversal_of_id' => null,
        'created_by' => (int)$currentUser['id'],
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'crop_sale', 'crops', $id, ['amount' => $amount]);
    Security::jsonResponse(['ok' => true, 'item' => $updated]);
}

// --- HAYVAN SATIŞI -> OTOMATİK FİNANS ENTEGRASYONU ---
if (preg_match('#^animals/(\d+)/sale$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $animal = assertFarmRecord($db, 'animals', $id, $farmId);
    if (($animal['status'] ?? 'aktif') !== 'aktif') {
        Security::errorResponse('Bu hayvan zaten aktif değil (satılmış, ölmüş veya arşivlenmiş).', 409);
    }
    $b = Security::readJsonBody();
    $salePrice = max(0, (float)($b['sale_price'] ?? 0));
    if ($salePrice <= 0) {
        Security::errorResponse('Satış fiyatı sıfırdan büyük olmalıdır.');
    }
    $saleDate = ($b['sale_date'] ?? null) ?: date('Y-m-d');
    $updated = $db->update('animals', $id, [
        'status' => 'satildi',
        'sale_date' => $saleDate,
        'sale_price' => $salePrice,
    ]);
    $idemp = "animal-sale-{$id}";
    $exists = false;
    foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $tx) {
        if (($tx['idempotency_key'] ?? '') === $idemp) {
            $exists = true;
            break;
        }
    }
    if (!$exists) {
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => 'Gelir',
            'category' => 'Hayvan Satışı',
            'amount' => $salePrice,
            'tx_date' => $saleDate,
            'description' => "Hayvan satışı: {$animal['name']} ({$animal['tag_id']})" . (!empty($b['buyer']) ? " - {$b['buyer']}" : ''),
            'payment_method' => Security::cleanString($b['payment_method'] ?? 'Havale / EFT', 80),
            'related_type' => 'animal',
            'related_id' => $id,
            'idempotency_key' => $idemp,
            'is_reversal' => 0,
            'reversal_of_id' => null,
            'created_by' => (int)$currentUser['id'],
        ]);
    }
    $db->insert('animal_movements', [
        'farm_id' => $farmId,
        'animal_id' => $id,
        'from_location' => $animal['barn_name'] ?: 'İşletme',
        'to_location' => 'Satıldı' . (!empty($b['buyer']) ? " ({$b['buyer']})" : ''),
        'moved_at' => date('Y-m-d H:i:s'),
        'reason' => "Hayvan satışı - {$salePrice} ₺",
        'created_by' => (int)$currentUser['id'],
    ]);
    recalculateBarnOccupancy($db, $farmId);
    $db->audit($farmId, (int)$currentUser['id'], 'sale', 'animals', $id, ['sale_price' => $salePrice]);
    Security::jsonResponse(['ok' => true, 'item' => $updated]);
}
