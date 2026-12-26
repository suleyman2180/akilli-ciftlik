<?php
declare(strict_types=1);

/**
 * Çekirdek Modül Rotaları: İşletmeler, Araziler, Bitkisel Üretim, Hayvanlar, Sağlık, Ahırlar
 */

// --- TOPLU VERİ (BOOTSTRAP) ---
if ($route === 'bootstrap' && $method === 'GET') {
    $farms = $db->all('farms', [], 'id ASC');
    $validFarmIds = array_map('intval', array_column($farms, 'id'));
    if ($farms && !in_array($farmId, $validFarmIds, true)) {
        $farmId = (int)$farms[0]['id'];
    }

    $animals = $db->all('animals', ['farm_id' => $farmId]);
    $barns = $db->all('barns', ['farm_id' => $farmId]);
    $compartments = $db->all('barn_compartments', ['farm_id' => $farmId]);
    $fields = $db->all('fields', ['farm_id' => $farmId]);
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

    // Yaklaşan aşı / kontrol tarihlerini bildirim merkezine otomatik düşür (tekrarsız)
    $todayStr = date('Y-m-d');
    $soonStr = date('Y-m-d', strtotime('+14 days'));
    $existingSet = [];
    foreach ($notifications as $n) {
        $existingSet[($n['title'] ?? '') . '|' . ($n['message'] ?? '')] = true;
    }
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
            $nTitle = $isOverdue ? 'Gecikmiş Sağlık Kontrolü / Aşı' : 'Yaklaşan Sağlık Kontrolü / Aşı';
            $nMsg = "{$aLabel} için {$hr['title']} tarihi: {$ncd}";
            $nKey = "{$nTitle}|{$nMsg}";
            if (!isset($existingSet[$nKey])) {
                $newN = $db->insert('notifications', [
                    'farm_id' => $farmId,
                    'level' => $isOverdue ? 'danger' : 'warning',
                    'title' => $nTitle,
                    'message' => $nMsg,
                    'is_read' => 0,
                    'link_page' => 'health',
                ]);
                $notifications[] = $newN;
                $existingSet[$nKey] = true;
            }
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
        'barns' => $barns,
        'compartments' => $compartments,
        'fields' => $fields,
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
        'employees' => $employees,
        'tasks' => $tasks,
        'contacts' => $contacts,
        'orders' => $orders,
        'calendar_events' => $calendar,
        'notifications' => $notifications,
        'current_user' => [
            'id' => $currentUser['id'],
            'username' => $currentUser['username'],
            'full_name' => $currentUser['full_name'],
            'role' => $currentUser['role'],
        ],
        'settings' => [
            'brand_name' => $db->getSetting('brand_name') ?? 'Güven Kasap',
            'brand_subtitle' => $db->getSetting('brand_subtitle') ?? 'Akıllı Çiftlik Platformu',
            'brand_logo' => $db->getSetting('brand_logo') ?? (is_file($config['root_dir'] . '/uploads/guvenkasap/logo.png') ? 'uploads/guvenkasap/logo.png' : ''),
            'ai' => $aiService->getSettings(),
            'weather_provider' => $db->getSetting('weather_provider') ?? $config['weather']['provider'],
            'has_weather_key' => trim((string)($db->getSetting('weather_api_key') ?? $config['weather']['api_key'] ?? '')) !== '',
            'map_provider' => $db->getSetting('map_provider') ?? $config['map']['provider'] ?? 'osm',
        ],
    ]);
}

// --- İŞLETMELER ---
if ($route === 'farms' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('farms', [], 'id ASC')]);
}
if ($route === 'farms' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('İşletme adı zorunludur.');
    }
    $farm = $db->insert('farms', [
        'name' => $name,
        'logo_url' => Security::cleanString($b['logo_url'] ?? '', 500),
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
    $db->audit((int)$farm['id'], (int)$currentUser['id'], 'create', 'farms', $farm['id']);
    Security::jsonResponse(['ok' => true, 'item' => $farm], 201);
}
if (preg_match('#^farms/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $b = Security::readJsonBody();
        $allowed = ['name','logo_url','address','city','district','neighborhood','latitude','longitude','phone','email','notes'];
        $upd = array_intersect_key($b, array_flip($allowed));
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

// --- ARAZİ VE HARİTA ---
if ($route === 'fields' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('fields', ['farm_id' => $farmId])]);
}
function fieldParcelValues(array $record): array
{
    $result = [];
    foreach (['city'=>100, 'district'=>100, 'neighborhood'=>120, 'block_no'=>12, 'parcel_no'=>12] as $key=>$limit) {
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
        foreach (['city','district','neighborhood'] as $key) {
            if ($result[$key] === '') Security::errorResponse('İl, ilçe ve mahalle veya köy zorunludur.');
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
    $item = $db->insert('fields', fieldParcelValues($b) + [
        'farm_id' => $farmId,
        'name' => $name,
        'field_type' => Security::cleanString($b['field_type'] ?? 'tarla', 30),
        'address' => Security::cleanString($b['address'] ?? '', 400),
        'latitude' => isset($b['latitude']) && $b['latitude'] !== '' ? (float)$b['latitude'] : null,
        'longitude' => isset($b['longitude']) && $b['longitude'] !== '' ? (float)$b['longitude'] : null,
        'area_dekar' => $dekar,
        'area_hectare' => $hectare,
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
            'latitude', 'longitude', 'area_dekar', 'area_hectare',
            'soil_type', 'soil_properties', 'polygon_geojson', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        $upd = fieldParcelValues($b + $existingField) + $upd;
        foreach (['latitude','longitude','polygon_geojson'] as $key) {
            if (($upd[$key] ?? null) === '') $upd[$key] = null;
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
        if (isset($upd['polygon_geojson']) && !is_string($upd['polygon_geojson'])) {
            $upd['polygon_geojson'] = json_encode($upd['polygon_geojson']);
        }
        $item = $db->update('fields', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        // İlişkili kayıtları temizle (JSON sürücüsü dahil tutarlılık)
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

// --- BİTKİSEL ÜRETİM (CROPS & OPERATIONS) ---
if ($route === 'crops' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('crops', ['farm_id' => $farmId]),
        'operations' => $db->all('crop_operations', ['farm_id' => $farmId]),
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
        'sowing_date' => $b['sowing_date'] ?: null,
        'expected_harvest_date' => $b['expected_harvest_date'] ?: null,
        'actual_harvest_date' => $b['actual_harvest_date'] ?: null,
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
        'op_date' => $b['op_date'] ?: date('Y-m-d'),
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
    $item = $db->insert('barns', [
        'farm_id' => $farmId,
        'name' => $name,
        'barn_type' => Security::cleanString($b['barn_type'] ?? 'Ahır', 80),
        'capacity' => max(0, (int)($b['capacity'] ?? 0)),
        'occupied' => max(0, (int)($b['occupied'] ?? 0)),
        'address' => Security::cleanString($b['address'] ?? '', 255),
        'latitude' => isset($b['latitude']) && $b['latitude'] !== '' ? (float)$b['latitude'] : null,
        'longitude' => isset($b['longitude']) && $b['longitude'] !== '' ? (float)$b['longitude'] : null,
        'photo_url' => Security::cleanString($b['photo_url'] ?? '', 500),
        'last_cleaning_date' => $b['last_cleaning_date'] ?: null,
        'next_cleaning_date' => $b['next_cleaning_date'] ?: null,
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
            'photo_url', 'last_cleaning_date', 'next_cleaning_date', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 160);
            if ($upd['name'] === '') {
                Security::errorResponse('Ahır adı boş olamaz.');
            }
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
    $item = $db->insert('animals', [
        'farm_id' => $farmId,
        'tag_id' => $tagId,
        'name' => $name,
        'type' => Security::cleanString($b['type'] ?? 'Büyükbaş', 80),
        'breed' => Security::cleanString($b['breed'] ?? '', 100),
        'sex' => Security::cleanString($b['sex'] ?? 'Dişi', 20),
        'birth_date' => $b['birth_date'] ?: null,
        'age' => Security::cleanString($b['age'] ?? '', 50),
        'mother_tag_id' => Security::cleanString($b['mother_tag_id'] ?? '', 80),
        'father_tag_id' => Security::cleanString($b['father_tag_id'] ?? '', 80),
        'purchase_date' => $b['purchase_date'] ?: null,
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
        'finance' => $finance,
    ]);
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
        // İlişkili sağlık, finans ve hareket kayıtlarını kaybetmemek için arşivleme yaklaşımı
        $db->update('animals', $id, [
            'status' => 'arsivlendi',
            'archived_at' => date('Y-m-d H:i:s'),
        ]);
        recalculateBarnOccupancy($db, $farmId);
        $db->audit($farmId, (int)$currentUser['id'], 'archive', 'animals', $id);
        Security::jsonResponse(['ok' => true, 'archived' => true]);
    }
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
        'record_date' => $b['record_date'] ?: date('Y-m-d'),
        'next_check_date' => $b['next_check_date'] ?: null,
        'veterinarian' => Security::cleanString($b['veterinarian'] ?? '', 150),
        'medication' => Security::cleanString($b['medication'] ?? '', 180),
        'dosage' => Security::cleanString($b['dosage'] ?? '', 100),
        'cost' => max(0, (float)($b['cost'] ?? 0)),
        'status' => Security::cleanString($b['status'] ?? 'tamamlandi', 40),
        'notes' => Security::cleanString($b['notes'] ?? '', 1000),
    ]);
    if (!empty($b['next_check_date'])) {
        $db->insert('notifications', [
            'farm_id' => $farmId,
            'level' => 'warning',
            'title' => 'Yaklaşan Sağlık Kontrolü / Aşı',
            'message' => "{$animal['name']} ({$animal['tag_id']}) için {$title} tarihi: {$b['next_check_date']}",
            'is_read' => 0,
            'link_page' => 'health',
        ]);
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
        'mating_date' => $b['mating_date'] ?: null,
        'expected_birth_date' => $b['expected_birth_date'] ?: null,
        'actual_birth_date' => $b['actual_birth_date'] ?: null,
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
        $filePath = Security::cleanString($b['file_path'] ?? '', 500);
        if ($title === '' || $filePath === '') {
            Security::errorResponse('Belge başlığı ve dosya yolu zorunludur.');
        }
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
    if (!$db->find('farms', $fid)) {
        Security::errorResponse('İşletme bulunamadı.', 404);
    }
    if ($method === 'GET') {
        Security::jsonResponse(['ok' => true, 'items' => $db->all('farm_photos', ['farm_id' => $fid])]);
    }
    if ($method === 'POST') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $b = Security::readJsonBody();
        $filePath = Security::cleanString($b['file_path'] ?? '', 500);
        if ($filePath === '') {
            Security::errorResponse('Fotoğraf dosyası zorunludur.');
        }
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
    $photoUrl = Security::cleanString($b['file_path'] ?? $b['photo_url'] ?? '', 500);
    if ($photoUrl === '') {
        Security::errorResponse('Fotoğraf yolu zorunludur.');
    }
    $photos = $field['photos'] ?? [];
    if (is_string($photos)) {
        $photos = json_decode($photos, true) ?: [];
    }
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
    $saleDate = $b['sale_date'] ?: date('Y-m-d');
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
    $saleDate = $b['sale_date'] ?: date('Y-m-d');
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
