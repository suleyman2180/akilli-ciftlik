<?php
declare(strict_types=1);

/**
 * IoT Sensör Katmanı Rotaları (Raspberry Pi, ESP32, Arduino)
 * - Cihaz kaydı & token üretimi (Admin/Yönetici)
 * - Kimlik doğrulamalı HTTPS telemetri alımı (iot/ingest)
 * - Açıkça DEMO işaretli sentetik simülasyon (iot/demo-simulate)
 */

if ($route === 'iot/ingest' && $method === 'POST') {
    $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? '');
    $token = '';
    if (preg_match('/Bearer\s+(.+)/i', $authHeader, $m)) {
        $token = trim($m[1]);
    } elseif (!empty($_SERVER['HTTP_X_DEVICE_TOKEN'])) {
        $token = trim((string)$_SERVER['HTTP_X_DEVICE_TOKEN']);
    }
    if ($token === '' || strlen($token) < 16) {
        Security::errorResponse('Cihaz kimlik doğrulama anahtarı geçersiz veya eksik.', 401);
    }

    $tokenHash = hash('sha256', $token);
    $device = null;
    foreach ($db->all('iot_devices', [], 'id ASC') as $d) {
        if (!empty($d['token_hash']) && hash_equals((string)$d['token_hash'], $tokenHash)) {
            $device = $d;
            break;
        }
    }
    if (!$device || ($device['status'] ?? 'aktif') !== 'aktif') {
        Security::errorResponse('Geçersiz veya pasif IoT cihazı.', 401);
    }

    $b = Security::readJsonBody();
    $temp = isset($b['temperature']) && $b['temperature'] !== '' ? (float)$b['temperature'] : null;
    $hum = isset($b['humidity']) && $b['humidity'] !== '' ? (float)$b['humidity'] : null;
    $soil = isset($b['soil_moisture']) && $b['soil_moisture'] !== '' ? (float)$b['soil_moisture'] : null;
    $water = isset($b['water_level']) && $b['water_level'] !== '' ? (float)$b['water_level'] : null;

    if ($temp === null && $hum === null && $soil === null && $water === null) {
        Security::errorResponse('En az bir sensör ölçüm alanı (temperature, humidity, soil_moisture, water_level) gönderilmelidir.');
    }

    $now = date('Y-m-d H:i:s');
    $farmId = (int)$device['farm_id'];
    $reading = $db->insert('iot_readings', [
        'farm_id' => $farmId,
        'device_id' => (int)$device['id'],
        'recorded_at' => $now,
        'temperature' => $temp,
        'humidity' => $hum,
        'soil_moisture' => $soil,
        'water_level' => $water,
        'is_demo' => 0,
        'raw_payload' => json_encode($b, JSON_UNESCAPED_UNICODE),
    ]);
    $db->update('iot_devices', (int)$device['id'], ['last_seen_at' => $now, 'is_demo' => 0]);

    // Eşik kontrolleri
    $alerts = [];
    if ($temp !== null && $device['max_temp'] !== null && $temp > (float)$device['max_temp']) {
        $alerts[] = "Sıcaklık eşiği aşıldı ({$temp}°C > {$device['max_temp']}°C)";
    }
    if ($temp !== null && $device['min_temp'] !== null && $temp < (float)$device['min_temp']) {
        $alerts[] = "Düşük sıcaklık uyarısı ({$temp}°C < {$device['min_temp']}°C)";
    }
    if ($soil !== null && $device['min_soil_moisture'] !== null && $soil < (float)$device['min_soil_moisture']) {
        $alerts[] = "Düşük toprak nemi (%{$soil} < %{$device['min_soil_moisture']})";
    }
    if ($water !== null && $device['min_water_level'] !== null && $water < (float)$device['min_water_level']) {
        $alerts[] = "Düşük su seviyesi (%{$water} < %{$device['min_water_level']})";
    }
    foreach ($alerts as $msg) {
        $db->insert('notifications', [
            'farm_id' => $farmId,
            'level' => 'warning',
            'title' => "IoT Eşik Uyarısı: {$device['name']}",
            'message' => $msg,
            'is_read' => 0,
            'link_page' => 'iot',
            'dedup_key' => 'iot-' . $device['id'] . '-' . date('Y-m-d-H') . '-' . md5($msg),
            'related_type' => 'iot_device',
            'related_id' => (int)$device['id'],
        ]);
    }

    Security::jsonResponse([
        'ok' => true,
        'reading_id' => $reading['id'],
        'recorded_at' => $now,
        'alerts' => $alerts,
    ], 201);
}

if ($route === 'iot/devices' && $method === 'GET') {
    $rows = array_map(function ($d) {
        unset($d['token_hash']);
        return $d;
    }, $db->all('iot_devices', ['farm_id' => $farmId]));
    Security::jsonResponse(['ok' => true, 'items' => $rows]);
}

if ($route === 'iot/devices' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 160);
    if ($name === '') {
        Security::errorResponse('Cihaz adı zorunludur.');
    }
    $plainToken = 'ova_iot_' . bin2hex(random_bytes(20));
    $item = $db->insert('iot_devices', [
        'farm_id' => $farmId,
        'name' => $name,
        'device_type' => Security::cleanString($b['device_type'] ?? 'esp32', 40),
        'location_label' => Security::cleanString($b['location_label'] ?? '', 160),
        'field_id' => !empty($b['field_id']) ? (int)$b['field_id'] : null,
        'barn_id' => !empty($b['barn_id']) ? (int)$b['barn_id'] : null,
        'token_hash' => hash('sha256', $plainToken),
        'token_prefix' => substr($plainToken, 0, 14) . '...',
        'min_temp' => isset($b['min_temp']) && $b['min_temp'] !== '' ? (float)$b['min_temp'] : null,
        'max_temp' => isset($b['max_temp']) && $b['max_temp'] !== '' ? (float)$b['max_temp'] : null,
        'min_soil_moisture' => isset($b['min_soil_moisture']) && $b['min_soil_moisture'] !== '' ? (float)$b['min_soil_moisture'] : null,
        'min_water_level' => isset($b['min_water_level']) && $b['min_water_level'] !== '' ? (float)$b['min_water_level'] : null,
        'last_seen_at' => null,
        'is_demo' => 0,
        'status' => 'aktif',
    ]);
    unset($item['token_hash']);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'iot_devices', $item['id']);
    Security::jsonResponse(['ok' => true, 'item' => $item, 'plain_token' => $plainToken], 201);
}

if (preg_match('#^iot/devices/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'iot_devices', $id, $farmId);
    foreach ($db->all('iot_readings', ['farm_id' => $farmId, 'device_id' => $id]) as $r) {
        $db->delete('iot_readings', (int)$r['id']);
    }
    $db->delete('iot_devices', $id);
    Security::jsonResponse(['ok' => true]);
}

if ($route === 'iot/readings' && $method === 'GET') {
    $deviceId = isset($_GET['device_id']) && $_GET['device_id'] !== '' ? (int)$_GET['device_id'] : null;
    $where = ['farm_id' => $farmId];
    if ($deviceId) {
        $where['device_id'] = $deviceId;
    }
    $rows = $db->all('iot_readings', $where, 'id DESC');
    Security::jsonResponse(['ok' => true, 'items' => array_slice($rows, 0, 200)]);
}

if ($route === 'iot/demo-simulate' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $deviceId = (int)($b['device_id'] ?? 0);
    $device = assertFarmRecord($db, 'iot_devices', $deviceId, $farmId);
    $now = date('Y-m-d H:i:s');
    $reading = $db->insert('iot_readings', [
        'farm_id' => $farmId,
        'device_id' => $deviceId,
        'recorded_at' => $now,
        'temperature' => round(16 + (random_int(0, 140) / 10), 1),
        'humidity' => round(45 + (random_int(0, 350) / 10), 1),
        'soil_moisture' => round(25 + (random_int(0, 500) / 10), 1),
        'water_level' => round(35 + (random_int(0, 600) / 10), 1),
        'is_demo' => 1,
        'raw_payload' => json_encode(['demo' => true, 'note' => 'Sentetik DEMO test verisi'], JSON_UNESCAPED_UNICODE),
    ]);
    $db->update('iot_devices', $deviceId, ['last_seen_at' => $now, 'is_demo' => 1]);
    Security::jsonResponse(['ok' => true, 'item' => $reading, 'is_demo' => true], 201);
}
