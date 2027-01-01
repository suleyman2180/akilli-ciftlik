<?php
declare(strict_types=1);

/**
 * Operasyonel Modül Rotaları: Yem & Stok, Finans (Düzeltme/İzlenebilirlik), Ekipman & Çalışma Saatleri, Çalışan & Görevler, Müşteri/Tedarikçi, Siparişler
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
if ($route === 'warehouses' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 160);
    if ($name === '') Security::errorResponse('Depo adı zorunludur.');
    createFarmRecord($db, $farmId, 'warehouses', $b, function ($key) use ($db, $farmId, $b, $name) {
        if ($db->all('warehouses', ['farm_id' => $farmId, 'name' => $name])) {
            Security::errorResponse('Bu adla bir depo zaten var.', 409);
        }
        return ['item' => $db->insert('warehouses', [
            'farm_id' => $farmId,
            'name' => $name,
            'location' => Security::cleanString($b['location'] ?? '', 200),
            'idempotency_key' => $key,
        ])];
    });
}
if ($route === 'stock' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    createFarmRecord($db, $farmId, 'stock_items', $b, function ($key) use ($db, $farmId, $b, $currentUser) {
        $name = Security::cleanString($b['name'] ?? '', 180);
        if ($name === '') {
            Security::errorResponse('Ürün adı zorunludur.');
        }
        $amount = max(0, (float)($b['amount'] ?? 0));
        $unit = Security::cleanString($b['unit'] ?? 'kg', 30);
        if ($unit === '') {
            Security::errorResponse('Ölçü birimi zorunludur.');
        }
        $lotNo = Security::cleanString($b['lot_no'] ?? '', 80);
        $supplier = Security::cleanString($b['supplier_name'] ?? '', 160);
        $whId = isset($b['warehouse_id']) && $b['warehouse_id'] !== '' ? (int)$b['warehouse_id'] : null;
        if ($whId) {
            assertFarmRecord($db, 'warehouses', $whId, $farmId);
        }
        $item = $db->insert('stock_items', [
            'idempotency_key' => $key,
            'farm_id' => $farmId,
            'warehouse_id' => $whId,
            'name' => $name,
            'category' => Security::cleanString($b['category'] ?? 'Yem', 80),
            'amount' => $amount,
            'unit' => $unit,
            'min_limit' => max(0, (float)($b['min_limit'] ?? $b['limit'] ?? 0)),
            'unit_cost' => max(0, (float)($b['unit_cost'] ?? 0)),
            'expiry_date' => ($b['expiry_date'] ?? null) ?: null,
            'daily_consumption' => max(0, (float)($b['daily_consumption'] ?? 0)),
            'lot_no' => $lotNo,
            'supplier_name' => $supplier,
            'notes' => Security::cleanString($b['notes'] ?? '', 500),
        ]);
        if ($amount > 0) {
            $db->insert('stock_movements', [
                'farm_id' => $farmId,
                'stock_item_id' => (int)$item['id'],
                'movement_type' => 'giris',
                'quantity' => $amount,
                'movement_date' => date('Y-m-d'),
                'unit_price' => (float)$item['unit_cost'],
                'lot_no' => $lotNo,
                'supplier_name' => $supplier,
                'notes' => 'İlk stok girişi',
            ]);
        }
        return ['item' => $item];
    });
}
if ($route === 'stock-movements' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    createFarmRecord($db, $farmId, 'stock_movements', $b, function ($key) use ($db, $farmId, $b, $currentUser) {
        $itemId = (int)($b['stock_item_id'] ?? 0);
        $stockItem = assertFarmRecord($db, 'stock_items', $itemId, $farmId);

        $allowedTypes = ['giris', 'cikis', 'transfer', 'satis', 'duzeltme', 'fire'];
        $type = (string)($b['movement_type'] ?? 'cikis');
        if (!in_array($type, $allowedTypes, true)) {
            Security::errorResponse('Geçersiz stok hareket türü.');
        }
        if (!empty($b['unit']) && strcasecmp(trim((string)$b['unit']), (string)$stockItem['unit']) !== 0) {
            Security::errorResponse("Hatalı ölçü birimi! Bu ürün '{$stockItem['unit']}' birimiyle takip ediliyor.");
        }

        $idemp = $key ?? '';
        if ($idemp !== '') {
            foreach ($db->all('stock_movements', ['farm_id' => $farmId]) as $ex) {
                if (empty($ex['idempotency_key']) && str_ends_with((string)($ex['notes'] ?? ''), "[id:{$idemp}]")) {
                    return ['movement' => $ex, 'new_amount' => (float)$stockItem['amount'], 'deduplicated' => true];
                }
            }
        }

        $qty = (float)($b['quantity'] ?? 0);
        $currentAmt = (float)$stockItem['amount'];
        $targetWhId = !empty($b['target_warehouse_id']) ? (int)$b['target_warehouse_id'] : null;

        if ($type === 'duzeltme') {
            Auth::requireRole($currentUser, ['admin', 'manager']);
            if ($qty < 0) {
                Security::errorResponse('Düzeltme sonrası stok miktarı negatif olamaz.');
            }
            $newAmt = $qty;
            $movQty = abs($newAmt - $currentAmt);
        } else {
            if ($qty <= 0) {
                Security::errorResponse('Miktar sıfırdan büyük olmalıdır.');
            }
            $movQty = $qty;
            if ($type === 'giris') {
                $newAmt = $currentAmt + $qty;
            } elseif ($type === 'transfer') {
                if (!$targetWhId) {
                    Security::errorResponse('Depo transferi için hedef depo seçilmelidir.');
                }
                assertFarmRecord($db, 'warehouses', $targetWhId, $farmId);
                if ((int)$stockItem['warehouse_id'] === $targetWhId) {
                    Security::errorResponse('Kaynak ve hedef depo aynı olamaz.');
                }
                if ($qty > $currentAmt) {
                    Security::errorResponse("Yetersiz stok! Mevcut: {$currentAmt} {$stockItem['unit']}, Transfer: {$qty}.");
                }
                $newAmt = $currentAmt - $qty;
                // Hedef depoda aynı ürün yoksa yeni stok kartı aç veya miktarı ekle
                $targetMatch = null;
                foreach ($db->all('stock_items', ['farm_id' => $farmId]) as $si) {
                    if ((int)($si['warehouse_id'] ?? 0) === $targetWhId
                        && strcasecmp((string)$si['name'], (string)$stockItem['name']) === 0
                        && $si['unit'] === $stockItem['unit']
                        && ($si['lot_no'] ?? '') === ($stockItem['lot_no'] ?? '')
                        && ($si['supplier_name'] ?? '') === ($stockItem['supplier_name'] ?? '')
                        && ($si['expiry_date'] ?? null) === ($stockItem['expiry_date'] ?? null)) {
                        $targetMatch = $si;
                        break;
                    }
                }
                if ($targetMatch) {
                    $db->update('stock_items', (int)$targetMatch['id'], ['amount' => (float)$targetMatch['amount'] + $qty]);
                } else {
                    $db->insert('stock_items', [
                        'farm_id' => $farmId,
                        'warehouse_id' => $targetWhId,
                        'name' => $stockItem['name'],
                        'category' => $stockItem['category'],
                        'amount' => $qty,
                        'unit' => $stockItem['unit'],
                        'min_limit' => (float)$stockItem['min_limit'],
                        'unit_cost' => (float)$stockItem['unit_cost'],
                        'expiry_date' => $stockItem['expiry_date'] ?? null,
                        'daily_consumption' => 0,
                        'lot_no' => $stockItem['lot_no'] ?? '',
                        'supplier_name' => $stockItem['supplier_name'] ?? '',
                        'notes' => 'Depo transferi ile oluşturuldu',
                    ]);
                }
            } else {
                // cikis, satis, fire
                if ($qty > $currentAmt) {
                    Security::errorResponse("Yetersiz stok! Mevcut: {$currentAmt} {$stockItem['unit']}, İstenen: {$qty}. Negatif stok oluşturulamaz.");
                }
                $newAmt = $currentAmt - $qty;
            }
        }

        $db->update('stock_items', $itemId, ['amount' => $newAmt]);
        $notes = Security::cleanString($b['notes'] ?? '', 350);
        $relBarnId = !empty($b['related_barn_id']) ? (int)$b['related_barn_id'] : null;
        if ($relBarnId) {
            assertFarmRecord($db, 'barns', $relBarnId, $farmId);
        }
        $relAnimalId = !empty($b['related_animal_id']) ? (int)$b['related_animal_id'] : null;
        if ($relAnimalId) {
            assertFarmRecord($db, 'animals', $relAnimalId, $farmId);
        }
        $mov = $db->insert('stock_movements', [
            'idempotency_key' => $key,
            'farm_id' => $farmId,
            'stock_item_id' => $itemId,
            'movement_type' => $type,
            'quantity' => $movQty,
            'movement_date' => ($b['movement_date'] ?? null) ?: date('Y-m-d'),
            'related_barn_id' => $relBarnId,
            'related_animal_id' => $relAnimalId,
            'target_warehouse_id' => $targetWhId,
            'unit_price' => isset($b['unit_price']) && $b['unit_price'] !== '' ? (float)$b['unit_price'] : null,
            'lot_no' => Security::cleanString(($b['lot_no'] ?? '') ?: ($stockItem['lot_no'] ?? ''), 80),
            'supplier_name' => Security::cleanString($b['supplier_name'] ?? $stockItem['supplier_name'] ?? '', 160),
            'notes' => $notes,
        ]);
        if ($newAmt <= (float)$stockItem['min_limit']) {
            $notifs = $db->all('notifications', ['farm_id' => $farmId]);
            ensureNotification($db, $farmId, "low-stock:{$itemId}:" . date('Y-m-d'), [
                'level' => 'warning',
                'title' => 'Düşük Stok Uyarısı',
                'message' => "{$stockItem['name']} kritik seviyenin altında ({$newAmt} {$stockItem['unit']}).",
                'link_page' => 'stock',
                'related_type' => 'stock',
                'related_id' => $itemId,
            ], $notifs);
        }
        $db->audit($farmId, (int)$currentUser['id'], "stock_{$type}", 'stock_items', $itemId, ['qty' => $movQty, 'new_amount' => $newAmt]);
        return ['movement' => $mov, 'new_amount' => $newAmt];
    });
}
if (preg_match('#^stock/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'stock_items', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'warehouse_id', 'name', 'category', 'amount', 'unit',
            'min_limit', 'unit_cost', 'expiry_date', 'daily_consumption',
            'lot_no', 'supplier_name', 'notes',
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
            if ($upd['warehouse_id']) {
                assertFarmRecord($db, 'warehouses', $upd['warehouse_id'], $farmId);
            }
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
    $txDate = ($b['tx_date'] ?? null) ?: ($b['date'] ?? null) ?: date('Y-m-d');
    $txDesc = Security::cleanString($b['description'] ?? '', 255);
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
    $docPath = !empty($b['document_path']) ? Security::sanitizeLocalOrHttpPath((string)$b['document_path'], 500) : null;
    if ($docPath) Security::assertUploadAccess($db, $docPath, $farmId);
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
        'document_path' => $docPath ?: null,
        'idempotency_key' => $idemp ?: null,
        'is_reversal' => 0,
        'reversal_of_id' => null,
        'created_by' => (int)$currentUser['id'],
    ]);
    $db->audit($farmId, (int)$currentUser['id'], 'create', 'finance_transactions', $item['id']);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if (preg_match('#^finance/(\d+)/reverse$#', $route, $m) && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager']);
    $id = (int)$m[1];
    $b = Security::readJsonBody();
    $reason = Security::cleanString($b['reason'] ?? 'Muhasebe düzeltme fişi', 160);
    $rev = $db->farmWrite($farmId, fn() => reverseFinance($db, $farmId, $currentUser, $id, $reason));
    Security::jsonResponse(['ok' => true, 'item' => $rev], 201);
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
        'due_date' => ($b['due_date'] ?? null) ?: null,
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
        'is_reversal' => 0,
        'reversal_of_id' => null,
        'created_by' => (int)$currentUser['id'],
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
    $db->audit($farmId, (int)$currentUser['id'], 'delete', 'finance_transactions', $id);
    Security::jsonResponse(['ok' => true]);
}

// --- EKİPMAN, ARAÇLAR VE YAKIT/ÇALIŞMA SAATİ ---
if ($route === 'equipment' && $method === 'GET') {
    Security::jsonResponse([
        'ok' => true,
        'items' => $db->all('equipment', ['farm_id' => $farmId]),
        'maintenance' => $db->all('equipment_maintenance', ['farm_id' => $farmId]),
        'logs' => $db->all('equipment_logs', ['farm_id' => $farmId], 'log_date DESC'),
    ]);
}
if ($route === 'equipment' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $name = Security::cleanString($b['name'] ?? '', 180);
    if ($name === '') {
        Security::errorResponse('Ekipman adı zorunludur.');
    }
    $photoUrl = Security::sanitizeLocalOrHttpPath((string)($b['photo_url'] ?? ''), 500);
    Security::assertUploadAccess($db, $photoUrl, $farmId);
    $item = $db->insert('equipment', [
        'farm_id' => $farmId,
        'name' => $name,
        'category' => Security::cleanString($b['category'] ?? 'tarim_makinesi', 40),
        'brand_model' => Security::cleanString($b['brand_model'] ?? '', 160),
        'plate_or_serial' => Security::cleanString($b['plate_or_serial'] ?? '', 100),
        'purchase_date' => ($b['purchase_date'] ?? null) ?: null,
        'purchase_price' => isset($b['purchase_price']) && $b['purchase_price'] !== '' ? (float)$b['purchase_price'] : null,
        'assigned_field_id' => !empty($b['assigned_field_id']) ? (int)$b['assigned_field_id'] : null,
        'next_maintenance_date' => ($b['next_maintenance_date'] ?? null) ?: null,
        'working_hours' => max(0, (float)($b['working_hours'] ?? 0)),
        'fuel_type' => Security::cleanString($b['fuel_type'] ?? 'Dizel', 40),
        'photo_url' => $photoUrl,
        'status' => Security::cleanString($b['status'] ?? 'aktif', 30),
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'equipment-maintenance' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $eqId = (int)($b['equipment_id'] ?? 0);
    $eq = assertFarmRecord($db, 'equipment', $eqId, $farmId);
    $desc = Security::cleanString($b['description'] ?? '', 255);
    if ($desc === '') {
        Security::errorResponse('Bakım açıklaması zorunludur.');
    }
    $cost = max(0, (float)($b['cost'] ?? 0));
    $mDate = ($b['maintenance_date'] ?? null) ?: date('Y-m-d');
    $item = $db->insert('equipment_maintenance', [
        'farm_id' => $farmId,
        'equipment_id' => $eqId,
        'maintenance_date' => $mDate,
        'description' => $desc,
        'cost' => $cost,
        'next_date' => ($b['next_date'] ?? null) ?: null,
    ]);
    if (!empty($b['next_date'])) {
        $db->update('equipment', $eqId, ['next_maintenance_date' => $b['next_date']]);
    }
    if ($cost > 0 && !empty($b['sync_finance'])) {
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => 'Gider',
            'category' => 'Bakım / Onarım',
            'amount' => $cost,
            'tx_date' => $mDate,
            'description' => "Ekipman bakımı ({$eq['name']}): {$desc}",
            'payment_method' => 'Nakit',
            'related_type' => 'equipment',
            'related_id' => $eqId,
            'idempotency_key' => 'eq-maint-' . $item['id'],
            'is_reversal' => 0,
            'reversal_of_id' => null,
            'created_by' => (int)$currentUser['id'],
        ]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'equipment-logs' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    $eqId = (int)($b['equipment_id'] ?? 0);
    $eq = assertFarmRecord($db, 'equipment', $eqId, $farmId);
    $hoursAdded = max(0, (float)($b['hours_added'] ?? 0));
    $fuelLiters = max(0, (float)($b['fuel_liters'] ?? 0));
    $fuelCost = max(0, (float)($b['fuel_cost'] ?? 0));
    if ($hoursAdded <= 0 && $fuelLiters <= 0 && $fuelCost <= 0) {
        Security::errorResponse('Çalışma saati veya yakıt miktarı girilmelidir.');
    }
    $newTotalHours = round((float)($eq['working_hours'] ?? 0) + $hoursAdded, 1);
    $logDate = ($b['log_date'] ?? null) ?: date('Y-m-d');
    $fieldId = !empty($b['field_id']) ? (int)$b['field_id'] : null;
    if ($fieldId) {
        assertFarmRecord($db, 'fields', $fieldId, $farmId);
    }
    $log = $db->insert('equipment_logs', [
        'farm_id' => $farmId,
        'equipment_id' => $eqId,
        'log_date' => $logDate,
        'hours_added' => $hoursAdded,
        'total_hours' => $newTotalHours,
        'fuel_liters' => $fuelLiters,
        'fuel_cost' => $fuelCost,
        'operator_name' => Security::cleanString($b['operator_name'] ?? '', 140),
        'field_id' => $fieldId,
        'notes' => Security::cleanString($b['notes'] ?? '', 400),
    ]);
    $db->update('equipment', $eqId, ['working_hours' => $newTotalHours]);
    if ($fuelCost > 0 && !empty($b['sync_finance'])) {
        $db->insert('finance_transactions', [
            'farm_id' => $farmId,
            'tx_type' => 'Gider',
            'category' => 'Yakıt',
            'amount' => $fuelCost,
            'tx_date' => $logDate,
            'description' => "Yakıt: {$eq['name']} ({$fuelLiters} L)",
            'payment_method' => 'Nakit',
            'related_type' => 'equipment',
            'related_id' => $eqId,
            'idempotency_key' => 'eq-fuel-' . $log['id'],
            'is_reversal' => 0,
            'reversal_of_id' => null,
            'created_by' => (int)$currentUser['id'],
        ]);
    }
    Security::jsonResponse(['ok' => true, 'item' => $log, 'total_hours' => $newTotalHours], 201);
}
if (preg_match('#^equipment/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    assertFarmRecord($db, 'equipment', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = [
            'name', 'category', 'brand_model', 'plate_or_serial', 'purchase_date',
            'purchase_price', 'assigned_field_id', 'next_maintenance_date',
            'working_hours', 'fuel_type', 'photo_url', 'status', 'notes',
        ];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['name'])) {
            $upd['name'] = Security::cleanString($upd['name'], 180);
            if ($upd['name'] === '') {
                Security::errorResponse('Ekipman adı boş olamaz.');
            }
        }
        if (isset($upd['photo_url'])) {
            $upd['photo_url'] = Security::sanitizeLocalOrHttpPath((string)$upd['photo_url'], 500);
            Security::assertUploadAccess($db, $upd['photo_url'], $farmId);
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
        if (isset($upd['working_hours'])) {
            $upd['working_hours'] = max(0, (float)$upd['working_hours']);
        }
        $item = $db->update('equipment', $id, $upd);
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        foreach ($db->all('equipment_maintenance', ['farm_id' => $farmId, 'equipment_id' => $id]) as $em) {
            $db->delete('equipment_maintenance', (int)$em['id']);
        }
        foreach ($db->all('equipment_logs', ['farm_id' => $farmId, 'equipment_id' => $id]) as $el) {
            $db->delete('equipment_logs', (int)$el['id']);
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
        'hire_date' => ($b['hire_date'] ?? null) ?: null,
        'status' => Security::cleanString($b['status'] ?? 'aktif', 30),
    ]);
    Security::jsonResponse(['ok' => true, 'item' => $item], 201);
}
if ($route === 'tasks' && $method === 'POST') {
    Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
    $b = Security::readJsonBody();
    createFarmRecord($db, $farmId, 'tasks', $b, function ($key) use ($db, $farmId, $b, $currentUser) {
        $title = Security::cleanString($b['title'] ?? '', 200);
        if ($title === '') {
            Security::errorResponse('Görev başlığı zorunludur.');
        }
        $rec = in_array($b['recurrence'] ?? '', ['yok', 'gunluk', 'haftalik', 'aylik'], true) ? $b['recurrence'] : 'yok';
        if (!empty($b['employee_id'])) assertFarmRecord($db, 'employees', (int)$b['employee_id'], $farmId);
        $item = $db->insert('tasks', [
            'idempotency_key' => $key,
            'farm_id' => $farmId,
            'title' => $title,
            'description' => Security::cleanString($b['description'] ?? '', 1000),
            'due_date' => ($b['due_date'] ?? null) ?: date('Y-m-d'),
            'status' => Security::cleanString($b['status'] ?? 'Bekliyor', 40),
            'priority' => Security::cleanString($b['priority'] ?? 'Normal', 30),
            'recurrence' => $rec,
            'duration_minutes' => isset($b['duration_minutes']) && $b['duration_minutes'] !== '' ? max(0, (int)$b['duration_minutes']) : null,
            'employee_id' => !empty($b['employee_id']) ? (int)$b['employee_id'] : null,
            'related_type' => !empty($b['related_type']) ? Security::cleanString($b['related_type'], 60) : null,
            'related_id' => !empty($b['related_id']) ? (int)$b['related_id'] : null,
        ]);
        return ['item' => $item];
    });
}
if (preg_match('#^tasks/(\d+)$#', $route, $m)) {
    $id = (int)$m[1];
    $existingTask = assertFarmRecord($db, 'tasks', $id, $farmId);
    if ($method === 'PUT' || $method === 'PATCH') {
        Auth::requireRole($currentUser, ['admin', 'manager', 'worker']);
        $b = Security::readJsonBody();
        $allowed = ['title', 'description', 'due_date', 'status', 'priority', 'recurrence', 'duration_minutes', 'employee_id', 'related_type', 'related_id'];
        $upd = array_intersect_key($b, array_flip($allowed));
        if (isset($upd['title'])) {
            $upd['title'] = Security::cleanString($upd['title'], 200);
            if ($upd['title'] === '') {
                Security::errorResponse('Görev başlığı boş olamaz.');
            }
        }
        if (!empty($upd['employee_id'])) assertFarmRecord($db, 'employees', (int)$upd['employee_id'], $farmId);
        if (isset($upd['duration_minutes'])) {
            $upd['duration_minutes'] = $upd['duration_minutes'] !== '' && $upd['duration_minutes'] !== null ? max(0, (int)$upd['duration_minutes']) : null;
        }
        $wasCompleted = ($existingTask['status'] ?? '') === 'Tamamlandı';
        if (($upd['status'] ?? '') === 'Tamamlandı') {
            $upd['completed_at'] = date('Y-m-d H:i:s');
            // Bağlı bildirimleri otomatik okundu yap
            foreach ($db->all('notifications', ['farm_id' => $farmId]) as $n) {
                if (!(int)($n['is_read'] ?? 0) && (($n['related_type'] ?? '') === 'task' && (int)($n['related_id'] ?? 0) === $id)) {
                    $db->update('notifications', (int)$n['id'], ['is_read' => 1]);
                }
            }
        }
        $item = $db->update('tasks', $id, $upd);
        // Tekrarlayan görev ilk kez tamamlandıysa bir sonraki periyodu oluştur
        $rec = (string)($item['recurrence'] ?? 'yok');
        if (!$wasCompleted && ($item['status'] ?? '') === 'Tamamlandı' && in_array($rec, ['gunluk', 'haftalik', 'aylik'], true)) {
            $baseDate = !empty($item['due_date']) ? substr((string)$item['due_date'], 0, 10) : date('Y-m-d');
            $step = $rec === 'gunluk' ? '+1 day' : ($rec === 'haftalik' ? '+7 days' : '+1 month');
            $nextDue = date('Y-m-d', strtotime($baseDate . ' ' . $step));
            $db->insert('tasks', [
                'farm_id' => $farmId,
                'title' => $item['title'],
                'description' => $item['description'] ?? '',
                'due_date' => $nextDue,
                'status' => 'Bekliyor',
                'priority' => $item['priority'] ?? 'Normal',
                'recurrence' => $rec,
                'duration_minutes' => $item['duration_minutes'] ?? null,
                'employee_id' => $item['employee_id'] ?? null,
                'related_type' => $item['related_type'] ?? null,
                'related_id' => $item['related_id'] ?? null,
            ]);
        }
        Security::jsonResponse(['ok' => true, 'item' => $item]);
    }
    if ($method === 'DELETE') {
        Auth::requireRole($currentUser, ['admin', 'manager']);
        $db->delete('tasks', $id);
        Security::jsonResponse(['ok' => true]);
    }
}

// --- MÜŞTERİLER VE TEDARİKÇİLER ---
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
        'order_date' => ($b['order_date'] ?? null) ?: date('Y-m-d'),
        'delivery_date' => ($b['delivery_date'] ?? null) ?: null,
        'finance_synced' => 0,
        'notes' => Security::cleanString($b['notes'] ?? '', 500),
    ]);
    if ($stockItem !== null) {
        $db->update('stock_items', (int)$stockItem['id'], ['amount' => (float)$stockItem['amount'] - $stockQty]);
        $db->insert('stock_movements', [
            'farm_id' => $farmId,
            'stock_item_id' => (int)$stockItem['id'],
            'movement_type' => 'satis',
            'quantity' => $stockQty,
            'movement_date' => $item['order_date'],
            'notes' => "Sipariş #{$item['id']} satışı: {$item['customer_name']}",
        ]);
    }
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
            'is_reversal' => 0,
            'reversal_of_id' => null,
            'created_by' => (int)$currentUser['id'],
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
                'is_reversal' => 0,
                'reversal_of_id' => null,
                'created_by' => (int)$currentUser['id'],
            ]);
            $item = $db->update('orders', $id, ['finance_synced' => 1]);
        } elseif ($newStatus === 'İptal edildi' && (int)($existing['finance_synced'] ?? 0) === 1 && (float)$existing['amount'] > 0) {
            $cancelKey = 'order-cancel-' . $id;
            $already = false;
            foreach ($db->all('finance_transactions', ['farm_id' => $farmId]) as $tx) {
                if (($tx['idempotency_key'] ?? '') === $cancelKey) {
                    $already = true;
                    break;
                }
            }
            if (!$already) {
                $db->insert('finance_transactions', [
                    'farm_id' => $farmId,
                    'tx_type' => 'Gider',
                    'category' => 'Sipariş İptal İadesi',
                    'amount' => (float)$existing['amount'],
                    'tx_date' => date('Y-m-d'),
                    'description' => "Sipariş #{$id} iptali ters kaydı: {$existing['customer_name']}",
                    'payment_method' => 'Sipariş',
                    'related_type' => 'order',
                    'related_id' => $id,
                    'idempotency_key' => $cancelKey,
                    'is_reversal' => 1,
                    'reversal_of_id' => null,
                    'created_by' => (int)$currentUser['id'],
                ]);
            }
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
            'is_reversal' => 0,
            'reversal_of_id' => null,
            'created_by' => (int)$currentUser['id'],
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
