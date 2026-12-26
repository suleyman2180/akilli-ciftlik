<?php
declare(strict_types=1);

/**
 * Operasyonel Modül Rotaları: Yem & Stok, Finans, Ekipman, Çalışan & Görevler, Müşteri/Tedarikçi, Siparişler
 */

// --- YEM VE STOK ---
if ($route === 'stock' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('stock_items', ['farm_id' => $farmId]),
        'movements' => $db->all('stock_movements', ['farm_id' => $farmId]),
        'warehouses' => $db->all('warehouses', ['farm_id' => $farmId]),
        'recipes' => $db->all('feed_recipes', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'stock' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Ürün adı zorunludur.');
    }
    $amount = max(0, (float)($b['amount'] ?? 0));
    $item = $db->insert('stock_items', [
        'farm_id' => $farmId,
        'warehouse_id' => isset($b['warehouse_id']) && $b['warehouse_id'] !== '' ? (int)$b['warehouse_id'] : null,
        'name' => $name,
        'category' => Security::cleanString($b['category'] ?? 'Yem', 80),
        'amount' => $amount,
        'unit' => Security::cleanString($b['unit'] ?? 'kg', 30),
        'min_limit' => max(0, (float)($b['min_limit'] ?? $b['limit'] ?? 0)),
        'unit_cost' => max(0, (float)($b['unit_cost'] ?? 0)),
        'expiry_date' => $b['expiry_date'] ?: null,
        'daily_consumption' => max(0, (float)($b['daily_consumption'] ?? 0)),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    if ($amount > 0) {
        $db->insert('stock_movements', [
            'farm_id' => $farmId,
            'stock_item_id' => (int)$item['id'],
            'movement_type' => 'giris',
            'quantity' => $amount,
            'movement_date' => date('Y-m-d'),
            'notes' => 'İlk stok girişi',
        ]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'stock-movements' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $itemId = (int)($b['stock_item_id'] ?? 0);
    $stockItem = assertFarmRecord($db, 'stock_items', $itemId, $farmId);
    $type = ($b['movement_type'] ?? 'cikis') === 'giris' ? 'giris' : 'cikis';
    $qty = (float)($b['quantity'] ?? 0);
    if ($qty <= 0) {
        Security::errorResponse('Miktar sıfırdan büyük olmalıdır.');
    }
    $currentAmt = (float)$stockItem['amount'];
    if ($type === 'cikis' && $qty > $currentAmt) {
        Security::errorResponse("Yetersiz stok! Mevcut: {$currentAmt} {$stockItem['unit']}, İstenen çıkış: {$qty}. Negatif stok oluşturulamaz.");
    }
    $newAmt = $type === 'giris' ? $currentAmt + $qty : $currentAmt - $qty;
    $db->update('stock_items', $itemId, ['amount' => $newAmt]);
    $mov = $db->insert('stock_movements', [
        'farm_id' => $farmId,
        'stock_item_id' => $itemId,
        'movement_type' => $type,
        'quantity' => $qty,
        'movement_date' => $b['movement_date'] ?: date('Y-m-d'),
        'related_barn_id' => !empty($b['related_barn_id']) ? (int)$b['related_barn_id'] : null,
        'related_animal_id' => !empty($b['related_animal_id']) ? (int)$b['related_animal_id'] : null,
        'unit_price' => isset($b['unit_price']) && $b['unit_price'] !== '' ? (float)$b['unit_price'] : null,
        'notes' => Security::cleanString($b['notes'] ?? '', 400),
    ]);
    if ($newAmt <= (float)$stockItem['min_limit']) {
        $db->insert('notifications', [
            'farm_id' => $farmId,
            'level' => 'warning',
            'title' => 'Düşük Stok Uyarısı',
            'message' => "{$stockItem['name']} kritik seviyenin altında ({$newAmt} {$stockItem['unit']}).",
            'is_read' => 0,
            'link_page' => 'stock',
        ]);
    }
    Security::jsonResponse(['ok' => true, 'movement' => $mov, 'new_amount' => $newAmt], 201);
}
if (preg_match('#^stock/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'stock_items', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'warehouse_id', 'name', 'category', 'amount', 'unit',
            'min_limit', 'unit_cost', 'expiry_date', 'daily_consumption', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 180);
            if ($upd['name'] === '') {
                Security::errorResponse('Ürün adı boş olamaz.');
            }
        }
        foreach (['amount', 'min_limit', 'unit_cost', 'daily_consumption'] as $numField) {
            if (isset($upd[$numField])) {
                $upd[$numField] = max(0, (float)$upd[$numField]);
            }
        }
        if (array_key_exists('warehouse_id', $upd)) {
            $upd['warehouse_id'] = $upd['warehouse_id'] !== '' && $upd['warehouse_id'] !== null ? (int)$upd['warehouse_id'] : null;
        }
        if (array_key_exists('expiry_date', $upd) && $upd['expiry_date'] === '') {
            $upd['expiry_date'] = null;
        }
        $item = $db->update('stock_items', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('stock_movements', ['farm_id' => $farmId, 'stock_item_id' => $id]) as $sm) {
            $db->delete('stock_movements', (int)$sm['id']);
        }
        $db->delete('stock_items', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- FİNANS VE MUHASEBE ---
if ($route === 'finance' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('finance_transactions', ['farm_id' => $farmId]),
        'debts' => $db->all('debts_receivables', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'finance' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $amount = (float)($b['amount'] ?? 0);
    if ($amount <= 0) {
        Security::errorResponse('Tutar sıfırdan büyük olmalıdır.');
    }
    $idemp = Security::cleanString($b['idempotency_key'] ?? '', 120);
    if ($idemp !== '') {
        foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $ex) {
            if (($ex['idempotency_key'] ?? '') === $idemp) {
                Security::jsonResponse(['ok' => true, 'item' => $ex, 'deduplicated' => true]);
            }
        }
    }
    $txType = ($b['tx_type'] ?? $b['type'] ?? 'Gider') === 'Gelir' ? 'Gelir' : 'Gider';
    $txCat = Security::cleanString($b['category'] ?? 'Genel', 120);
    $txDate = $b['tx_date'] ?: $b['date'] ?: date('Y-m-d');
    $txDesc = Security::cleanString($b['description'] ?? '', 255);
    // Aynı işlemin yanlışlıkla iki defa kaydedilmesini önle
    if (empty($b['allow_duplicate'])) {
        foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $ex) {
            if (($ex['tx_type'] ?? '') === $txType
                && strcasecmp((string)($ex['category'] ?? ''), $txCat) === 0
                && abs((float)($ex['amount'] ?? 0) - $amount) < 0.01
                && ($ex['tx_date'] ?? '') === $txDate
                && strcasecmp((string)($ex['description'] ?? ''), $txDesc) === 0
            ) {
                Security::errorResponse('Aynı tarih, kategori, tutar ve açıklamaya sahip bir finans işlemi zaten mevcut (çift kayıt engellendi).', 409);
            }
        }
    }
    $item = $db->insert('finance_transactions', [
        'farm_id' => $farmId,
        'tx_type' => $txType,
        'category' => $txCat,
        'amount' => $amount,
        'tx_date' => $txDate,
        'description' => $txDesc,
        'payment_method' => Security::cleanString($b['payment_method'] ?? 'Nakit', 80),
        'related_type' => !empty($b['related_type']) ? Security::cleanString($b['related_type'], 60) : null,
        'related_id' => !empty($b['related_id']) ? (int)$b['related_id'] : null,
        'contact_id' => !empty($b['contact_id']) ? (int)$b['contact_id'] : null,
        'document_path' => !empty($b['document_path']) ? Security::cleanString($b['document_path'], 500) : null,
        'idempotency_key' => $idemp ?: null,
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'finance_transactions', $item['id']);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'debts' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $partyName = Security::cleanString($b['party_name'] ?? '', 180);
    $amount = max(0, (float)($b['amount'] ?? 0));
    if ($partyName === '' || $amount <= 0) {
        Security::errorResponse('Kişi/firma adı ve sıfırdan büyük tutar zorunludur.');
    }
    $item = $db->insert('debts_receivables', [
        'farm_id' => $farmId,
        'record_type' => ($b['record_type'] ?? 'alacak') === 'borc' ? 'borc' : 'alacak',
        'party_name' => $partyName,
        'amount' => $amount,
        'paid_amount' => max(0, (float)($b['paid_amount'] ?? 0)),
        'due_date' => $b['due_date'] ?: null,
        'status' => Security::cleanString($b['status'] ?? 'acik', 30),
        'notes' => Security::cleanString($b['notes'] ?? '', 400),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^debts/(\d+)/pay$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $debt = assertFarmRecord($db, 'debts_receivables', $id, $farmId);
    $remaining = max(0.0, (float)$debt['amount'] - (float)($debt['paid_amount'] ?? 0));
    if ($remaining <= 0) {
        Security::errorResponse('Bu cari kayıt zaten tamamen kapatılmış.');
    }
    $b = Security::readJsonBody();
    $pay = isset($b['pay_amount']) && (float)$b['pay_amount'] > 0 ? min($remaining, (float)$b['pay_amount']) : $remaining;
    $newPaid = (float)($debt['paid_amount'] ?? 0) + $pay;
    $newStatus = $newPaid >= (float)$debt['amount'] - 0.01 ? 'kapandi' : 'kismi';
    $updated = $db->update('debts_receivables', $id, [
        'paid_amount' => $newPaid,
        'status' => $newStatus,
    ]);
    $isReceivable = ($debt['record_type'] ?? 'alacak') === 'alacak';
    $db->insert('finance_transactions', [
        'farm_id' => $farmId,
        'tx_type' => $isReceivable ? 'Gelir' : 'Gider',
        'category' => $isReceivable ? 'Alacak Tahsilatı' : 'Borç Ödemesi',
        'amount' => $pay,
        'tx_date' => date('Y-m-d'),
        'description' => ($isReceivable ? 'Tahsilat: ' : 'Ödeme: ') . $debt['party_name'],
        'payment_method' => Security::cleanString($b['payment_method'] ?? 'Havale / EFT', 80),
        'related_type' => 'debt',
        'related_id' => $id,
        'idempotency_key' => 'debt-pay-' . $id . '-' . round($newPaid, 2),
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'debt_pay', 'debts_receivables', $id, ['pay' => $pay]);
    Security::jsonResponse(['ok' => true, 'item' => $updated]);
}
if (preg_match('#^debts/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'debts_receivables', $id, $farmId);
    $db->delete('debts_receivables', $id);
    Security::jsonResponse(['ok' => true]);
}
if (preg_match('#^finance/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'finance_transactions', $id, $farmId);
    $db->delete('finance_transactions', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- EKİPMAN VE ARAÇLAR ---
if ($route === 'equipment' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('equipment', ['farm_id' => $farmId]),
        'maintenance' => $db->all('equipment_maintenance', ['farm_id' => $farmId]),
    ]);
}
if ($route === 'equipment' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Ekipman adı zorunludur.');
    }
    $item = $db->insert('equipment', [
        'farm_id' => $farmId,
        'name' => $name,
        'category' => Security::cleanString($b['category'] ?? 'tarim_makinesi', 40),
        'brand_model' => Security::cleanString($b['brand_model'] ?? '', 160),
        'plate_or_serial' => Security::cleanString($b['plate_or_serial'] ?? '', 100),
        'purchase_date' => $b['purchase_date'] ?: null,
        'purchase_price' => isset($b['purchase_price']) && $b['purchase_price'] !== '' ? (float)$b['purchase_price'] : null,
        'assigned_field_id' => !empty($b['assigned_field_id']) ? (int)$b['assigned_field_id'] : null,
        'next_maintenance_date' => $b['next_maintenance_date'] ?: null,
        'status' => Security::cleanString($b['status'] ?? 'aktif', 30),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'equipment-maintenance' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $eqId = (int)($b['equipment_id'] ?? 0);
    assertFarmRecord($db, 'equipment', $eqId, $farmId);
    $desc = Security::cleanString($b['description'] ?? '', 255);
    if ($desc === '') {
        Security::errorResponse('Bakım açıklaması zorunludur.');
    }
    $item = $db->insert('equipment_maintenance', [
        'farm_id' => $farmId,
        'equipment_id' => $eqId,
        'maintenance_date' => $b['maintenance_date'] ?: date('Y-m-d'),
        'description' => $desc,
        'cost' => max(0, (float)($b['cost'] ?? 0)),
        'next_date' => $b['next_date'] ?: null,
    ]);
    if (!empty($b['next_date'])) {
        $db->update('equipment', $eqId, ['next_maintenance_date' => $b['next_date']]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^equipment/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'equipment', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'name', 'category', 'brand_model', 'plate_or_serial', 'purchase_date',
            'purchase_price', 'assigned_field_id', 'next_maintenance_date', 'photo_url', 'status', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 180);
            if ($upd['name'] === '') {
                Security::errorResponse('Ekipman adı boş olamaz.');
            }
        }
        foreach (['purchase_date', 'next_maintenance_date'] as $df) {
            if (array_key_exists($df, $upd) && $upd[$df] === '') {
                $upd[$df] = null;
            }
        }
        if (array_key_exists('assigned_field_id', $upd)) {
            $upd['assigned_field_id'] = $upd['assigned_field_id'] !== '' && $upd['assigned_field_id'] !== null ? (int)$upd['assigned_field_id'] : null;
        }
        if (array_key_exists('purchase_price', $upd)) {
            $upd['purchase_price'] = $upd['purchase_price'] !== '' && $upd['purchase_price'] !== null ? max(0, (float)$upd['purchase_price']) : null;
        }
        $item = $db->update('equipment', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('equipment_maintenance', ['farm_id' => $farmId, 'equipment_id' => $id]) as $em) {
            $db->delete('equipment_maintenance', (int)$em['id']);
        }
        $db->delete('equipment', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- ÇALIŞANLAR VE GÖREVLER ---
if ($route === 'employees' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $fullName = Security::cleanString($b['full_name'] ?? '', 160);
    if ($fullName === '') {
        Security::errorResponse('Ad soyad zorunludur.');
    }
    $item = $db->insert('employees', [
        'farm_id' => $farmId,
        'full_name' => $fullName,
        'role_title' => Security::cleanString($b['role_title'] ?? '', 120),
        'phone' => Security::cleanString($b['phone'] ?? '', 40),
        'salary' => isset($b['salary']) && $b['salary'] !== '' ? (float)$b['salary'] : null,
        'hire_date' => $b['hire_date'] ?: null,
        'status' => Security::cleanString($b['status'] ?? 'aktif', 30),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'tasks' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $title = Security::cleanString($b['title'] ?? '', 200);
    if ($title === '') {
        Security::errorResponse('Görev başlığı zorunludur.');
    }
    $item = $db->insert('tasks', [
        'farm_id' => $farmId,
        'title' => $title,
        'description' => Security::cleanString($b['description'] ?? '', 1000),
        'due_date' => $b['due_date'] ?: date('Y-m-d'),
        'status' => Security::cleanString($b['status'] ?? 'Bekliyor', 40),
        'priority' => Security::cleanString($b['priority'] ?? 'Normal', 30),
        'employee_id' => !empty($b['employee_id']) ? (int)$b['employee_id'] : null,
        'related_type' => !empty($b['related_type']) ? Security::cleanString($b['related_type'], 60) : null,
        'related_id' => !empty($b['related_id']) ? (int)$b['related_id'] : null,
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^tasks/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'tasks', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = ['title', 'description', 'due_date', 'status', 'priority', 'employee_id', 'related_type', 'related_id'];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['title'])) {
            $upd['title'] = Security::cleanString($upd['title'], 200);
            if ($upd['title'] === '') {
                Security::errorResponse('Görev başlığı boş olamaz.');
            }
        }
        if (($upd['status'] ?? '') === 'Tamamlandı') {
            $upd['completed_at'] = date('Y-m-d H:i:s');
        }
        $item = $db->update('tasks', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $db->delete('tasks', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- MÜŞTERİLER & TEDARİKÇİLER ---
if ($route === 'contacts' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Ad / firma adı zorunludur.');
    }
    $item = $db->insert('contacts', [
        'farm_id' => $farmId,
        'contact_type' => Security::cleanString($b['contact_type'] ?? 'musteri', 30),
        'name' => $name,
        'phone' => Security::cleanString($b['phone'] ?? '', 40),
        'email' => Security::cleanString($b['email'] ?? '', 180),
        'address' => Security::cleanString($b['address'] ?? '', 400),
        'tax_no' => Security::cleanString($b['tax_no'] ?? '', 60),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^contacts/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'contacts', $id, $farmId);
    $db->delete('contacts', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- SATIŞ VE SİPARİŞLER ---
if ($route === 'orders' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $customerName = Security::cleanString($b['customer_name'] ?? $b['customer'] ?? '', 180);
    $itemSummary = Security::cleanString($b['item_summary'] ?? $b['animal'] ?? '', 255);
    if ($customerName === '' || $itemSummary === '') {
        Security::errorResponse('Müşteri adı ve ürün/hayvan özeti zorunludur.');
    }
    $amount = max(0, (float)($b['amount'] ?? 0));
    $status = Security::cleanString($b['status'] ?? 'Taslak', 40);

    // ÖNCE stok kontrolünü yap; yetersiz stokta yetim sipariş kaydı oluşturulmasın
    $stockItem = null;
    $stockQty = 0.0;
    if (!empty($b['stock_item_id']) && !empty($b['quantity'])) {
        $stId = (int)$b['stock_item_id'];
        $stockQty = (float)$b['quantity'];
        if ($stockQty <= 0) {
            Security::errorResponse('Düşülecek stok miktarı sıfırdan büyük olmalıdır.');
        }
        $stockItem = assertFarmRecord($db, 'stock_items', $stId, $farmId);
        if ($stockQty > (float)$stockItem['amount']) {
            Security::errorResponse("Yetersiz stok: {$stockItem['name']} (Mevcut: {$stockItem['amount']} {$stockItem['unit']}, Satış: {$stockQty}).");
        }
    }

    $item = $db->insert('orders', [
        'farm_id' => $farmId,
        'contact_id' => !empty($b['contact_id']) ? (int)$b['contact_id'] : null,
        'customer_name' => $customerName,
        'order_type' => Security::cleanString($b['order_type'] ?? 'hayvan_satisi', 40),
        'item_summary' => $itemSummary,
        'amount' => $amount,
        'paid_amount' => max(0, (float)($b['paid_amount'] ?? 0)),
        'status' => $status,
        'order_date' => $b['order_date'] ?: date('Y-m-d'),
        'delivery_date' => $b['delivery_date'] ?: null,
        'finance_synced' => 0,
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    if ($stockItem !== null) {
        $db->update('stock_items', (int)$stockItem['id'], ['amount' => (float)$stockItem['amount'] - $stockQty]);
        $db->insert('stock_movements', [
            'farm_id' => $farmId,
            'stock_item_id' => (int)$stockItem['id'],
            'movement_type' => 'cikis',
            'quantity' => $stockQty,
            'movement_date' => $item['order_date'],
            'notes' => "Sipariş #{$item['id']} satışı: {$item['customer_name']}",
        ]);
    }
    // Kontrollü finans entegrasyonu: Onaylandı veya Teslim edildi ise tekil idempotency anahtarıyla Gelir kaydı oluştur
    if (in_array($status, ['Onaylandı', 'Teslim edildi'], true) && $amount > 0) {
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => 'Gelir',
            'category' => 'Sipariş / Satış',
            'amount' => $amount,
            'tx_date' => $item['order_date'],
            'description' => "Sipariş #{$item['id']}: {$item['customer_name']} - {$item['item_summary']}",
            'payment_method' => 'Sipariş',
            'related_type' => 'order',
            'related_id' => (int)$item['id'],
            'idempotency_key' => 'order-income-' . $item['id'],
        ]);
        $item = $db->update('orders', (int)$item['id'], ['finance_synced' => 1]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^orders/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existing = assertFarmRecord($db, 'orders', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'contact_id', 'customer_name', 'order_type', 'item_summary',
            'amount', 'paid_amount', 'status', 'order_date', 'delivery_date', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['amount'])) {
            $upd['amount'] = max(0, (float)$upd['amount']);
        }
        $item = $db->update('orders', $id, $upd);
        $newStatus = $item['status'] ?? '';
        if (in_array($newStatus, ['Onaylandı', 'Teslim edildi'], true) && !(int)($item['finance_synced'] ?? 0) && (float)$item['amount'] > 0) {
            $db->insert('finance_transactions', [
                'farm_id' => $farmId,
                'tx_type' => 'Gelir',
                'category' => 'Sipariş / Satış',
                'amount' => (float)$item['amount'],
                'tx_date' => $item['order_date'] ?? date('Y-m-d'),
                'description' => "Sipariş #{$id}: {$item['customer_name']} - {$item['item_summary']}",
                'payment_method' => 'Sipariş',
                'related_type' => 'order',
                'related_id' => $id,
                'idempotency_key' => 'order-income-' . $id,
            ]);
            $item = $db->update('orders', $id, ['finance_synced' => 1]);
        }
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $db->delete('orders', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- YEM REÇETELERİ VE OTOMATİK STOK DÜŞME ---
if ($route === 'feed-recipes' && $method === 'GET') {
    Security::jsonResponse(['ok' => true, 'items' => $db->all('feed_recipes', ['farm_id' => $farmId])]);
}
if ($route === 'feed-recipes' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Reçete adı zorunludur.');
    }
    $ingredients = $b['ingredients'] ?? [];
    if (is_string($ingredients)) {
        $ingredients = json_decode($ingredients, true) ?: [];
    }
    $item = $db->insert('feed_recipes', [
        'farm_id' => $farmId,
        'name' => $name,
        'target_group' => Security::cleanString($b['target_group'] ?? 'Genel', 120),
        'ingredients' => is_array($ingredients) ? json_encode($ingredients, JSON_UNESCAPED_UNICODE) : '[]',
        'daily_amount_per_animal' => isset($b['daily_amount_per_animal']) && $b['daily_amount_per_animal'] !== '' ? (float)$b['daily_amount_per_animal'] : null,
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^feed-recipes/(\d+)/apply$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $id = (int)$m[1];
    $recipe = assertFarmRecord($db, 'feed_recipes', $id, $farmId);
    $b = Security::readJsonBody();
    $headCount = max(1, (int)($b['head_count'] ?? 1));
    $days = max(1, (int)($b['days'] ?? 1));
    $multiplier = $headCount * $days;
    $ings = is_string($recipe['ingredients']) ? (json_decode($recipe['ingredients'], true) ?: []) : ($recipe['ingredients'] ?? []);
    if (!$ings) {
        Security::errorResponse('Bu reçetede tanımlı stok bileşeni yok.');
    }
    // Önce negatif stok kontrolü yap
    $deductions = [];
    foreach ($ings as $ing) {
        $stockId = (int)($ing['stock_item_id'] ?? 0);
        $qtyPerHead = (float)($ing['quantity'] ?? 0);
        if ($stockId <= 0 || $qtyPerHead <= 0) continue;
        $st = assertFarmRecord($db, 'stock_items', $stockId, $farmId);
        $totalQty = $qtyPerHead * $multiplier;
        if ($totalQty > (float)$st['amount']) {
            Security::errorResponse("Yetersiz stok: {$st['name']} (Mevcut: {$st['amount']} {$st['unit']}, Gereken: {$totalQty}).");
        }
        $deductions[] = ['stock' => $st, 'qty' => $totalQty];
    }
    $totalCost = 0;
    foreach ($deductions as $d) {
        $st = $d['stock'];
        $qty = $d['qty'];
        $newAmt = (float)$st['amount'] - $qty;
        $db->update('stock_items', (int)$st['id'], ['amount' => $newAmt]);
        $db->insert('stock_movements', [
            'farm_id' => $farmId,
            'stock_item_id' => (int)$st['id'],
            'movement_type' => 'cikis',
            'quantity' => $qty,
            'movement_date' => date('Y-m-d'),
            'related_barn_id' => !empty($b['barn_id']) ? (int)$b['barn_id'] : null,
            'notes' => "Reçete: {$recipe['name']} ({$headCount} hayvan x {$days} gün)",
        ]);
        $totalCost += $qty * (float)($st['unit_cost'] ?? 0);
    }
    $db->audit($farmId, (int)$currentUser['id'], 'apply_recipe', 'feed_recipes', $id, ['head_count' => $headCount, 'days' => $days, 'total_cost' => $totalCost]);
    Security::jsonResponse(['ok' => true, 'total_cost' => $totalCost, 'deducted_count' => count($deductions)]);
}
if (preg_match('#^feed-recipes/(\d+)$#', $route, $m) && $method === 'DELETE') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    assertFarmRecord($db, 'feed_recipes', $id, $farmId);
    $db->delete('feed_recipes', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- FİNANS BÜTÇE VE OTOMATİK PERSONEL MAAŞ GİDERİ ---
if ($route === 'finance/budgets' && $method === 'GET') {
    $raw = $db->getSetting("budgets_farm_{$farmId}");
    Security::jsonResponse(['ok' => true, 'items' => $raw ? (json_decode($raw, true) ?: []) : []]);
}
if ($route === 'finance/budgets' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $cat = Security::cleanString($b['category'] ?? '', 120);
    $limit = max(0, (float)($b['monthly_limit'] ?? 0));
    if ($cat === '') {
        Security::errorResponse('Bütçe kategorisi zorunludur.');
    }
    $raw = $db->getSetting("budgets_farm_{$farmId}");
    $budgets = $raw ? (json_decode($raw, true) ?: []) : [];
    $budgets[$cat] = $limit;
    $db->setSetting("budgets_farm_{$farmId}", json_encode($budgets, JSON_UNESCAPED_UNICODE));
    Security::jsonResponse(['ok' => true, 'items' => $budgets]);
}
if ($route === 'finance/generate-salaries' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $month = preg_match('/^\d{4}-\d{2}$/', (string)($b['month'] ?? '')) ? $b['month'] : date('Y-m');
    $emps = array_filter($db->all('employees', ['farm_id' => $farmId]), fn($e) => ($e['status'] ?? 'aktif') === 'aktif' && (float)($e['salary'] ?? 0) > 0);
    $created = 0;
    $existingKeys = array_column($db->all('finance_transactions', ['farm_id' => $farmId]), 'idempotency_key');
    foreach ($emps as $emp) {
        $key = "salary-{$farmId}-{$emp['id']}-{$month}";
        if (in_array($key, $existingKeys, true)) continue;
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => 'Gider',
            'category' => 'Personel Maaşları',
            'amount' => (float)$emp['salary'],
            'tx_date' => "{$month}-01",
            'description' => "{$month} maaş ödemesi: {$emp['full_name']}",
            'payment_method' => 'Havale / EFT',
            'related_type' => 'employee',
            'related_id' => (int)$emp['id'],
            'idempotency_key' => $key,
        ]);
        $created++;
    }
    Security::jsonResponse(['ok' => true, 'created' => $created, 'month' => $month]);
}

// --- SİPARİŞ / SATIŞ RAPORU ---
if ($route === 'orders/report' && $method === 'GET') {
    $orders = array_filter($db->all('orders', ['farm_id' => $farmId]), fn($o) => ($o['status'] ?? '') !== 'İptal edildi');
    $byCustomer = [];
    $byType = [];
    foreach ($orders as $o) {
        $cust = $o['customer_name'] ?: 'Belirsiz';
        $byCustomer[$cust] = ($byCustomer[$cust] ?? 0) + (float)($o['amount'] ?? 0);
        $tp = $o['order_type'] ?: 'diger';
        $byType[$tp] = ($byType[$tp] ?? 0) + (float)($o['amount'] ?? 0);
    }
    arsort($byCustomer);
    arsort($byType);
    Security::jsonResponse(['ok' => true, 'by_customer' => $byCustomer, 'by_type' => $byType, 'total' => array_sum($byType)]);
}
