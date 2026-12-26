<?php
declare(strict_types=1);

/**
 * Birleşik Veri Katmanı
 * - DB_DRIVER=mysql olduğunda MySQL/MariaDB PDO prepared statements kullanır.
 * - DB_DRIVER=json olduğunda atomik dosya kilitlemeli (LOCK_EX) JSON veritabanı kullanır.
 * Her iki modda da mevcut data.json başlangıç verisini otomatik korur ve aktarır.
 */
class Database
{
    private array $config;
    private ?PDO $pdo = null;
    private string $driver;
    private string $jsonPath;

    public const TABLES = [
        'users', 'farms', 'farm_documents', 'farm_photos',
        'fields', 'soil_analyses', 'crops', 'crop_operations',
        'barns', 'barn_compartments', 'animals', 'animal_movements',
        'health_records', 'breeding_records', 'warehouses',
        'stock_items', 'stock_movements', 'feed_recipes',
        'finance_transactions', 'debts_receivables',
        'equipment', 'equipment_maintenance',
        'employees', 'tasks', 'contacts', 'orders',
        'calendar_events', 'notifications', 'ai_logs', 'audit_logs', 'settings'
    ];

    private const SECRET_SETTINGS = ['ai_api_key', 'weather_api_key'];

    public function __construct(array $config)
    {
        $this->config = $config;
        $this->driver = $config['db']['driver'] ?? 'json';
        $this->jsonPath = rtrim($config['storage_dir'], '/') . '/db.json';

        if (!is_dir($config['storage_dir'])) {
            mkdir($config['storage_dir'], 0775, true);
        }
        if (!is_dir($config['upload_dir'])) {
            mkdir($config['upload_dir'], 0775, true);
        }
        if (!is_dir($config['backup_dir'])) {
            mkdir($config['backup_dir'], 0775, true);
        }

        if ($this->driver === 'mysql') {
            $this->connectMysql();
        } else {
            $this->ensureJsonInitialized();
        }
    }

    public function getDriver(): string
    {
        return $this->driver;
    }

    public function getPdo(): ?PDO
    {
        return $this->pdo;
    }

    private function connectMysql(): void
    {
        $db = $this->config['db'];
        $dsn = sprintf(
            'mysql:host=%s;port=%d;dbname=%s;charset=%s',
            $db['host'],
            $db['port'],
            $db['name'],
            $db['charset']
        );
        $this->pdo = new PDO($dsn, $db['user'], $db['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
    }

    private function ensureJsonInitialized(): void
    {
        if (is_file($this->jsonPath)) {
            return;
        }
        $data = [
            '_meta' => ['version' => 1, 'auto_ids' => []],
        ];
        foreach (self::TABLES as $t) {
            $data[$t] = [];
            $data['_meta']['auto_ids'][$t] = 0;
        }

        // Sadece yeni JSON depolarında ilk yönetici hesabını oluştur.
        $initialPassword = cfg('INITIAL_ADMIN_PASSWORD');
        if (strlen($initialPassword) < 12 || strlen($initialPassword) > 72 || trim($initialPassword) === '') {
            throw new RuntimeException('İlk kurulum için INITIAL_ADMIN_PASSWORD değerini 12–72 bayt olarak ayarlayın.');
        }
        $data['_meta']['auto_ids']['users'] = 1;
        $data['users'][] = [
            'id' => 1,
            'username' => 'admin',
            'full_name' => 'Çiftlik Yöneticisi',
            'email' => 'yonetici@cinarciftlik.local',
            'password_hash' => password_hash($initialPassword, PASSWORD_DEFAULT),
            'role' => 'admin',
            'active' => 1,
            'last_login_at' => null,
            'created_at' => date('Y-m-d H:i:s'),
            'updated_at' => date('Y-m-d H:i:s'),
        ];

        // Varsayılan işletme: Çınar Çiftliği
        $data['_meta']['auto_ids']['farms'] = 1;
        $data['farms'][] = [
            'id' => 1,
            'name' => 'Çınar Çiftliği',
            'logo_url' => '',
            'address' => 'Merkez Çiftlik Yerleşkesi',
            'city' => 'Bursa',
            'district' => 'Nilüfer',
            'neighborhood' => 'Çınar Mahallesi',
            'latitude' => 40.1885,
            'longitude' => 28.9784,
            'phone' => '',
            'email' => '',
            'notes' => 'Ana çiftlik işletmesi',
            'created_at' => date('Y-m-d H:i:s'),
            'updated_at' => date('Y-m-d H:i:s'),
        ];

        // Varsayılan depo
        $data['_meta']['auto_ids']['warehouses'] = 1;
        $data['warehouses'][] = [
            'id' => 1,
            'farm_id' => 1,
            'name' => 'Ana Yem Deposu',
            'location' => 'Merkez Avlu',
            'capacity_note' => '50 ton',
            'created_at' => date('Y-m-d H:i:s'),
        ];

        // Mevcut data.json içeriğini veri kaybı olmadan içe aktar
        $seedFile = $this->config['root_dir'] . '/data.json';
        if (is_file($seedFile)) {
            $seed = json_decode((string)file_get_contents($seedFile), true);
            if (is_array($seed)) {
                $this->seedFromLegacyArray($data, $seed, 1);
            }
        }

        $this->writeJsonStore($data);
    }

    public function seedFromLegacyArray(array &$store, array $legacy, int $farmId): void
    {
        $barnNameToId = [];
        foreach (($legacy['barns'] ?? []) as $b) {
            $id = ++$store['_meta']['auto_ids']['barns'];
            $name = (string)($b['name'] ?? ('Ahır ' . $id));
            $barnNameToId[$name] = $id;
            $store['barns'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'name' => $name,
                'barn_type' => str_contains(mb_strtolower($name), 'ağıl') ? 'Ağıl' : 'Ahır',
                'capacity' => (int)($b['capacity'] ?? 0),
                'occupied' => (int)($b['occupied'] ?? 0),
                'address' => '',
                'latitude' => null,
                'longitude' => null,
                'photo_url' => '',
                'last_cleaning_date' => null,
                'next_cleaning_date' => null,
                'notes' => '',
                'created_at' => date('Y-m-d H:i:s'),
                'updated_at' => date('Y-m-d H:i:s'),
            ];
        }

        foreach (($legacy['animals'] ?? []) as $a) {
            $tagId = (string)($a['id'] ?? $a['tag_id'] ?? ('H-' . rand(100, 999)));
            $exists = false;
            foreach ($store['animals'] as $ex) {
                if ((int)$ex['farm_id'] === $farmId && $ex['tag_id'] === $tagId) {
                    $exists = true;
                    break;
                }
            }
            if ($exists) {
                continue;
            }
            $id = ++$store['_meta']['auto_ids']['animals'];
            $barnName = (string)($a['barn'] ?? $a['barn_name'] ?? '');
            $store['animals'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'tag_id' => $tagId,
                'name' => trim((string)($a['name'] ?? '')) ?: 'İsimsiz hayvan',
                'type' => (string)($a['type'] ?? 'Büyükbaş'),
                'breed' => (string)($a['breed'] ?? ''),
                'sex' => (string)($a['sex'] ?? 'Dişi'),
                'birth_date' => $a['birth_date'] ?? null,
                'age' => (string)($a['age'] ?? ''),
                'mother_tag_id' => (string)($a['mother_tag_id'] ?? ''),
                'father_tag_id' => (string)($a['father_tag_id'] ?? ''),
                'purchase_date' => $a['purchase_date'] ?? null,
                'purchase_price' => $a['purchase_price'] ?? null,
                'sale_date' => $a['sale_date'] ?? null,
                'sale_price' => $a['sale_price'] ?? null,
                'barn_id' => $barnNameToId[$barnName] ?? null,
                'barn_name' => $barnName,
                'compartment_id' => null,
                'compartment_name' => '',
                'field_id' => null,
                'photo' => (string)($a['photo'] ?? ''),
                'status' => 'aktif',
                'archived_at' => null,
                'notes' => (string)($a['notes'] ?? ''),
                'created_at' => date('Y-m-d H:i:s'),
                'updated_at' => date('Y-m-d H:i:s'),
            ];
        }

        foreach (($legacy['stock'] ?? []) as $s) {
            $id = ++$store['_meta']['auto_ids']['stock_items'];
            $store['stock_items'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'warehouse_id' => 1,
                'name' => (string)($s['name'] ?? 'Yem'),
                'category' => 'Yem',
                'amount' => (float)($s['amount'] ?? 0),
                'unit' => (string)($s['unit'] ?? 'kg'),
                'min_limit' => (float)($s['limit'] ?? $s['min_limit'] ?? 0),
                'unit_cost' => 0,
                'expiry_date' => null,
                'daily_consumption' => 0,
                'notes' => '',
                'created_at' => date('Y-m-d H:i:s'),
                'updated_at' => date('Y-m-d H:i:s'),
            ];
        }

        foreach (($legacy['transactions'] ?? []) as $t) {
            $id = ++$store['_meta']['auto_ids']['finance_transactions'];
            $store['finance_transactions'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'tx_type' => (string)($t['type'] ?? $t['tx_type'] ?? 'Gider'),
                'category' => (string)($t['category'] ?? 'Genel'),
                'amount' => (float)($t['amount'] ?? 0),
                'tx_date' => (string)($t['date'] ?? $t['tx_date'] ?? date('Y-m-d')),
                'description' => (string)($t['description'] ?? ''),
                'payment_method' => 'Nakit',
                'related_type' => null,
                'related_id' => null,
                'contact_id' => null,
                'document_path' => null,
                'idempotency_key' => null,
                'created_at' => date('Y-m-d H:i:s'),
            ];
        }

        foreach (($legacy['orders'] ?? []) as $o) {
            $id = ++$store['_meta']['auto_ids']['orders'];
            $statusMap = ['Bekliyor' => 'Onaylandı', 'Kapora alındı' => 'Hazırlanıyor', 'Teslim edildi' => 'Teslim edildi'];
            $rawStatus = (string)($o['status'] ?? 'Taslak');
            $store['orders'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'contact_id' => null,
                'customer_name' => (string)($o['customer'] ?? $o['customer_name'] ?? 'Müşteri'),
                'order_type' => 'hayvan_satisi',
                'item_summary' => (string)($o['animal'] ?? $o['item_summary'] ?? ''),
                'amount' => (float)($o['amount'] ?? 0),
                'paid_amount' => 0,
                'status' => $statusMap[$rawStatus] ?? $rawStatus,
                'order_date' => date('Y-m-d'),
                'delivery_date' => null,
                'finance_synced' => 0,
                'notes' => '',
                'created_at' => date('Y-m-d H:i:s'),
            ];
        }

        foreach (($legacy['reminders'] ?? []) as $r) {
            $id = ++$store['_meta']['auto_ids']['tasks'];
            $store['tasks'][] = [
                'id' => $id,
                'farm_id' => $farmId,
                'title' => (string)($r['title'] ?? 'Hatırlatma'),
                'description' => '',
                'due_date' => (string)($r['date'] ?? date('Y-m-d')),
                'status' => (string)($r['status'] ?? 'Bekliyor'),
                'priority' => 'Normal',
                'employee_id' => null,
                'related_type' => null,
                'related_id' => null,
                'completed_at' => null,
                'created_at' => date('Y-m-d H:i:s'),
            ];
        }
    }

    public function readJsonStore(): array
    {
        $fp = fopen($this->jsonPath, 'r');
        if (!$fp) {
            return [];
        }
        flock($fp, LOCK_SH);
        $raw = stream_get_contents($fp);
        flock($fp, LOCK_UN);
        fclose($fp);
        return json_decode($raw ?: '{}', true) ?: [];
    }

    public function writeJsonStore(array $data): void
    {
        $fp = fopen($this->jsonPath, 'c+');
        if (!$fp) {
            throw new RuntimeException('Veritabanı dosyası açılamadı.');
        }
        flock($fp, LOCK_EX);
        try {
            ftruncate($fp, 0);
            rewind($fp);
            fwrite($fp, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
            fflush($fp);
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    /**
     * Okuma-değiştirme-yazma döngüsünü tek bir LOCK_EX kilidi altında atomik çalıştırır
     */
    public function mutateJsonStore(callable $callback): mixed
    {
        $fp = fopen($this->jsonPath, 'c+');
        if (!$fp) {
            throw new RuntimeException('Veritabanı dosyası açılamadı.');
        }
        flock($fp, LOCK_EX);
        try {
            $raw = stream_get_contents($fp);
            $store = json_decode($raw ?: '{}', true);
            if (!is_array($store)) {
                $store = [];
            }
            $result = $callback($store);
            ftruncate($fp, 0);
            rewind($fp);
            fwrite($fp, json_encode($store, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
            fflush($fp);
            return $result;
        } finally {
            flock($fp, LOCK_UN);
            fclose($fp);
        }
    }

    private function parseOrderBy(string $orderBy): array
    {
        if (preg_match('/^\s*([a-zA-Z0-9_]+)(?:\s+(ASC|DESC))?\s*$/i', $orderBy, $m)) {
            return [$m[1], strtoupper($m[2] ?? 'ASC')];
        }
        return ['id', 'DESC'];
    }

    private function assertTable(string $table): void
    {
        if (!in_array($table, self::TABLES, true)) {
            throw new InvalidArgumentException("Geçersiz tablo: {$table}");
        }
    }

    public function all(string $table, array $where = [], string $orderBy = 'id DESC'): array
    {
        $this->assertTable($table);
        [$sortCol, $sortDir] = $this->parseOrderBy($orderBy);
        if ($this->driver === 'mysql') {
            $sql = "SELECT * FROM `{$table}`";
            $params = [];
            if ($where) {
                $clauses = [];
                foreach ($where as $k => $v) {
                    $col = preg_replace('/[^a-zA-Z0-9_]/', '', $k);
                    $clauses[] = "`{$col}` = ?";
                    $params[] = $v;
                }
                $sql .= " WHERE " . implode(' AND ', $clauses);
            }
            $sql .= " ORDER BY `{$sortCol}` {$sortDir}";
            $stmt = $this->pdo->prepare($sql);
            $stmt->execute($params);
            return $stmt->fetchAll();
        }

        $store = $this->readJsonStore();
        $rows = $store[$table] ?? [];
        if ($where) {
            $rows = array_values(array_filter($rows, function ($row) use ($where) {
                foreach ($where as $k => $v) {
                    if (($row[$k] ?? null) != $v) {
                        return false;
                    }
                }
                return true;
            }));
        }
        usort($rows, function ($a, $b) use ($sortCol, $sortDir) {
            $va = $a[$sortCol] ?? null;
            $vb = $b[$sortCol] ?? null;
            if ($va === $vb) {
                $cmp = ((int)($a['id'] ?? 0)) <=> ((int)($b['id'] ?? 0));
            } elseif (is_numeric($va) && is_numeric($vb)) {
                $cmp = (float)$va <=> (float)$vb;
            } else {
                $cmp = strcmp((string)$va, (string)$vb);
            }
            return $sortDir === 'DESC' ? -$cmp : $cmp;
        });
        return $rows;
    }

    public function find(string $table, int $id): ?array
    {
        $this->assertTable($table);
        if ($this->driver === 'mysql') {
            $stmt = $this->pdo->prepare("SELECT * FROM `{$table}` WHERE id = ? LIMIT 1");
            $stmt->execute([$id]);
            $row = $stmt->fetch();
            return $row ?: null;
        }
        $store = $this->readJsonStore();
        foreach (($store[$table] ?? []) as $row) {
            if ((int)($row['id'] ?? 0) === $id) {
                return $row;
            }
        }
        return null;
    }

    public function insert(string $table, array $data): array
    {
        $this->assertTable($table);
        $now = date('Y-m-d H:i:s');
        if (!isset($data['created_at'])) {
            $data['created_at'] = $now;
        }
        if ($this->driver === 'mysql') {
            unset($data['id']);
            $cols = array_keys($data);
            $placeholders = implode(',', array_fill(0, count($cols), '?'));
            $colSql = implode(',', array_map(fn($c) => '`' . preg_replace('/[^a-zA-Z0-9_]/', '', $c) . '`', $cols));
            $stmt = $this->pdo->prepare("INSERT INTO `{$table}` ({$colSql}) VALUES ({$placeholders})");
            $stmt->execute(array_values($data));
            $id = (int)$this->pdo->lastInsertId();
            return $this->find($table, $id) ?? array_merge(['id' => $id], $data);
        }

        return $this->mutateJsonStore(function (&$store) use ($table, $data) {
            $id = (int)($store['_meta']['auto_ids'][$table] ?? 0) + 1;
            $store['_meta']['auto_ids'][$table] = $id;
            $row = array_merge(['id' => $id], $data);
            $store[$table][] = $row;
            return $row;
        });
    }

    public function update(string $table, int $id, array $data): ?array
    {
        $this->assertTable($table);
        unset($data['id']);
        if ($this->driver === 'mysql') {
            if (!$data) {
                return $this->find($table, $id);
            }
            $sets = [];
            $params = [];
            foreach ($data as $k => $v) {
                $col = preg_replace('/[^a-zA-Z0-9_]/', '', $k);
                $sets[] = "`{$col}` = ?";
                $params[] = $v;
            }
            $params[] = $id;
            $stmt = $this->pdo->prepare("UPDATE `{$table}` SET " . implode(', ', $sets) . " WHERE id = ?");
            $stmt->execute($params);
            return $this->find($table, $id);
        }

        return $this->mutateJsonStore(function (&$store) use ($table, $id, $data) {
            $updated = null;
            if (!isset($store[$table]) || !is_array($store[$table])) {
                return null;
            }
            foreach ($store[$table] as &$row) {
                if ((int)($row['id'] ?? 0) === $id) {
                    foreach ($data as $k => $v) {
                        $row[$k] = $v;
                    }
                    if (array_key_exists('updated_at', $row)) {
                        $row['updated_at'] = date('Y-m-d H:i:s');
                    }
                    $updated = $row;
                    break;
                }
            }
            unset($row);
            return $updated;
        });
    }

    public function delete(string $table, int $id): bool
    {
        $this->assertTable($table);
        if ($this->driver === 'mysql') {
            $stmt = $this->pdo->prepare("DELETE FROM `{$table}` WHERE id = ?");
            $stmt->execute([$id]);
            return $stmt->rowCount() > 0;
        }
        return (bool)$this->mutateJsonStore(function (&$store) use ($table, $id) {
            $before = count($store[$table] ?? []);
            $store[$table] = array_values(array_filter($store[$table] ?? [], fn($r) => (int)($r['id'] ?? 0) !== $id));
            return count($store[$table]) < $before;
        });
    }

    public function getSetting(string $key, ?string $default = null): ?string
    {
        $rows = $this->all('settings', ['setting_key' => $key]);
        if (!isset($rows[0]['setting_value'])) {
            return $default;
        }
        $val = (string)$rows[0]['setting_value'];
        if (in_array($key, self::SECRET_SETTINGS, true)) {
            $secret = (string)($this->config['security']['app_secret'] ?? '');
            return Security::decryptSecret($val, $secret);
        }
        return $val;
    }

    public function setSetting(string $key, string $value): void
    {
        $stored = $value;
        if ($value !== '' && in_array($key, self::SECRET_SETTINGS, true)) {
            $secret = (string)($this->config['security']['app_secret'] ?? '');
            $stored = Security::encryptSecret($value, $secret);
        }
        $rows = $this->all('settings', ['setting_key' => $key]);
        if ($rows) {
            $this->update('settings', (int)$rows[0]['id'], ['setting_value' => $stored]);
        } else {
            $this->insert('settings', ['setting_key' => $key, 'setting_value' => $stored]);
        }
    }

    public function audit(?int $farmId, ?int $userId, string $action, string $entity, string|int|null $entityId = null, array $details = []): void
    {
        $this->insert('audit_logs', [
            'farm_id' => $farmId,
            'user_id' => $userId,
            'action' => $action,
            'entity' => $entity,
            'entity_id' => $entityId !== null ? (string)$entityId : null,
            'details' => json_encode($details, JSON_UNESCAPED_UNICODE),
            'ip_address' => $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1',
        ]);
    }
}
