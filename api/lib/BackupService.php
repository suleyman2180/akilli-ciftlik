<?php
declare(strict_types=1);

class BackupService
{
    private Database $db;
    private array $config;

    public function __construct(Database $db, array $config)
    {
        $this->db = $db;
        $this->config = $config;
    }

    private const SECRET_KEYS = ['ai_api_key', 'weather_api_key'];

    public function exportAll(): array
    {
        $payload = [
            'exported_at' => date('c'),
            'driver' => $this->db->getDriver(),
            'tables' => [],
        ];
        foreach (Database::TABLES as $table) {
            if ($table === 'users') {
                continue;
            }
            $rows = $this->db->all($table, [], 'id ASC');
            if ($table === 'settings') {
                $rows = array_values(array_filter(
                    $rows,
                    fn($r) => !in_array((string)($r['setting_key'] ?? ''), self::SECRET_KEYS, true)
                ));
            }
            if ($table === 'iot_devices') {
                $rows = array_map(function ($r) {
                    $r['token_hash'] = '';
                    return $r;
                }, $rows);
            }
            $payload['tables'][$table] = $rows;
        }
        return $payload;
    }

    public function createBackupFile(): array
    {
        $dir = rtrim($this->config['backup_dir'], '/');
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $filename = 'backup-' . date('Ymd-His') . '.json';
        $fullPath = $dir . '/' . $filename;
        $data = $this->exportAll();
        file_put_contents($fullPath, json_encode($data, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
        return [
            'filename' => $filename,
            'size' => filesize($fullPath),
            'created_at' => date('Y-m-d H:i:s'),
        ];
    }

    public function listBackups(): array
    {
        $dir = rtrim($this->config['backup_dir'], '/');
        if (!is_dir($dir)) {
            return [];
        }
        $files = glob($dir . '/backup-*.json') ?: [];
        rsort($files);
        return array_map(fn($f) => [
            'filename' => basename($f),
            'size' => filesize($f),
            'created_at' => date('Y-m-d H:i:s', filemtime($f)),
        ], $files);
    }

    public function restoreFromPayload(array $payload): array
    {
        $tables = $payload['tables'] ?? null;
        if (!is_array($tables)) {
            Security::errorResponse('Geçersiz yedek dosyası formatı.', 400);
        }
        $restoredCount = 0;
        if ($this->db->getDriver() === 'json') {
            $this->db->mutateJsonStore(function (&$store) use ($tables, &$restoredCount) {
                $existingSecretSettings = array_values(array_filter(
                    $store['settings'] ?? [],
                    fn($r) => in_array((string)($r['setting_key'] ?? ''), self::SECRET_KEYS, true)
                ));
                foreach ($tables as $t => $rows) {
                    if (!in_array($t, Database::TABLES, true) || $t === 'users' || !is_array($rows)) {
                        continue;
                    }
                    if ($t === 'settings') {
                        // Yedek dosyasında gizli anahtar yoksa sunucudaki mevcut şifreli anahtarları koru
                        $incomingKeys = array_column($rows, 'setting_key');
                        foreach ($existingSecretSettings as $secRow) {
                            if (!in_array($secRow['setting_key'] ?? '', $incomingKeys, true)) {
                                $rows[] = $secRow;
                            }
                        }
                    }
                    $store[$t] = array_values($rows);
                    $maxId = 0;
                    foreach ($rows as $r) {
                        $maxId = max($maxId, (int)($r['id'] ?? 0));
                    }
                    $store['_meta']['auto_ids'][$t] = $maxId;
                    $restoredCount += count($rows);
                }
            });
        } else {
            $pdo = $this->db->getPdo();
            $preservedSecrets = [];
            foreach ($this->db->all('settings', [], 'id ASC') as $sRow) {
                if (in_array((string)($sRow['setting_key'] ?? ''), self::SECRET_KEYS, true)) {
                    $preservedSecrets[] = $sRow;
                }
            }
            $pdo->beginTransaction();
            $pdo->exec('SET FOREIGN_KEY_CHECKS=0');
            try {
                foreach ($tables as $t => $rows) {
                    if (!in_array($t, Database::TABLES, true) || $t === 'users' || !is_array($rows)) {
                        continue;
                    }
                    $pdo->exec("DELETE FROM `{$t}`");
                    if ($t === 'settings') {
                        $incomingKeys = array_column($rows, 'setting_key');
                        foreach ($preservedSecrets as $secRow) {
                            if (!in_array($secRow['setting_key'] ?? '', $incomingKeys, true)) {
                                $rows[] = $secRow;
                            }
                        }
                    }
                    foreach ($rows as $r) {
                        $this->db->insert($t, $r, true);
                        $restoredCount++;
                    }
                }
                $pdo->commit();
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            } finally {
                $pdo->exec('SET FOREIGN_KEY_CHECKS=1');
            }
        }
        return ['restored_records' => $restoredCount];
    }
}
