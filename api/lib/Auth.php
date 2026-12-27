<?php
declare(strict_types=1);

class Auth
{
    public static function startSession(array $config): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) {
            return;
        }
        session_name($config['security']['session_name'] ?? 'OVA_SID');
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https');
        session_set_cookie_params([
            'lifetime' => 86400 * 7,
            'path' => '/',
            'secure' => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        ini_set('session.use_strict_mode', '1');
        session_start();
    }

    // Eski kayıtlardaki eksik, bozuk veya boş liste hiçbir işletmeye izin vermez.
    public static function parseAllowedFarmIds(mixed $raw): array
    {
        if (is_string($raw)) {
            $raw = str_starts_with(trim($raw), '[') ? json_decode($raw, true) : array_map('trim', explode(',', $raw));
        }
        if (!is_array($raw) || !array_is_list($raw)) {
            return [];
        }
        $ids = [];
        foreach ($raw as $value) {
            if ((!is_int($value) && !is_string($value)) || !preg_match('/^[1-9][0-9]*$/D', (string)$value)
                || (string)(int)$value !== (string)$value) {
                return [];
            }
            $ids[] = (int)$value;
        }
        return array_values(array_unique($ids));
    }

    public static function validateFarmAssignment(mixed $raw, array $farms): array
    {
        $ids = self::parseAllowedFarmIds($raw);
        if (!is_array($raw) || (!$ids && $raw !== []) || array_diff($ids, array_column($farms, 'id'))) {
            Security::errorResponse('Geçerli işletmelerden oluşan bir liste seçin.');
        }
        return $ids;
    }

    public static function canAccessFarm(array $user, int $farmId): bool
    {
        return ($user['role'] ?? '') === 'admin'
            || in_array($farmId, self::parseAllowedFarmIds($user['allowed_farm_ids'] ?? null), true);
    }

    public static function assertFarmAccess(array $user, int $farmId): void
    {
        if (!self::canAccessFarm($user, $farmId)) {
            Security::errorResponse('Bu işletmeye erişim yetkiniz bulunmuyor.', 403);
        }
    }

    public static function filterAccessibleFarms(array $user, array $farms): array
    {
        if (($user['role'] ?? 'viewer') === 'admin') {
            return $farms;
        }
        $allowed = self::parseAllowedFarmIds($user['allowed_farm_ids'] ?? null);
        return array_values(array_filter($farms, fn($f) => in_array((int)($f['id'] ?? 0), $allowed, true)));
    }

    public static function farmIds(Database $db, array $user): array
    {
        $farms = self::filterAccessibleFarms($user, $db->all('farms', [], 'id ASC'));
        return array_map('intval', array_column($farms, 'id'));
    }

    public static function currentUser(Database $db): ?array
    {
        $uid = $_SESSION['user_id'] ?? null;
        if (!$uid) {
            return null;
        }
        $user = $db->find('users', (int)$uid);
        if (!$user || !(int)($user['active'] ?? 1)) {
            return null;
        }
        $user['must_change_password'] = (bool)($_SESSION['must_change_password'] ?? false);
        $user['allowed_farm_ids'] = self::parseAllowedFarmIds($user['allowed_farm_ids'] ?? null);
        $prefs = $user['preferences'] ?? null;
        if (is_string($prefs) && $prefs !== '') {
            $user['preferences'] = json_decode($prefs, true) ?: [];
        } elseif (!is_array($prefs)) {
            $user['preferences'] = [];
        }
        unset($user['password_hash']);
        return $user;
    }

    public static function requireAuth(Database $db): array
    {
        $user = self::currentUser($db);
        if (!$user) {
            Security::errorResponse('Oturum açmanız gerekiyor.', 401);
        }
        return $user;
    }

    public static function requireRole(array $user, array $roles): void
    {
        if (!in_array($user['role'] ?? 'viewer', $roles, true)) {
            Security::errorResponse('Bu işlem için yetkiniz bulunmuyor.', 403);
        }
    }

    public static function login(Database $db, string $username, string $password, string $storageDir = ''): array
    {
        $cleanUser = trim($username);
        $ip = $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
        $rateKey = 'login:' . hash('sha256', $ip . '|' . mb_strtolower($cleanUser));

        if ($storageDir !== '') {
            $limit = Security::checkRateLimit($storageDir, $rateKey, 5, 900);
            if (!$limit['allowed']) {
                $mins = max(1, (int)ceil($limit['retry_after'] / 60));
                Security::errorResponse("Çok fazla başarısız giriş denemesi. Lütfen {$mins} dakika sonra tekrar deneyin.", 429);
            }
        }

        $users = $db->all('users', ['username' => $cleanUser]);
        $user = $users[0] ?? null;
        if (!$user || !password_verify($password, (string)($user['password_hash'] ?? ''))) {
            if ($storageDir !== '') {
                Security::recordRateLimitFailure($storageDir, $rateKey, 900);
            }
            Security::errorResponse('Kullanıcı adı veya parola hatalı.', 401);
        }
        if (!(int)($user['active'] ?? 1)) {
            Security::errorResponse('Hesap pasif durumda.', 403);
        }
        if ($storageDir !== '') {
            Security::clearRateLimit($storageDir, $rateKey);
        }
        session_regenerate_id(true);
        $_SESSION = ['user_id' => (int)$user['id']];
        $db->update('users', (int)$user['id'], ['last_login_at' => date('Y-m-d H:i:s')]);
        $db->audit(null, (int)$user['id'], 'login', 'users', (int)$user['id']);
        $initialPassword = cfg('INITIAL_ADMIN_PASSWORD');
        $_SESSION['must_change_password'] = $initialPassword !== '' && hash_equals($initialPassword, $password);
        return self::requireAuth($db);
    }

    public static function logout(Database $db): void
    {
        $uid = $_SESSION['user_id'] ?? null;
        if ($uid) {
            $db->audit(null, (int)$uid, 'logout', 'users', (int)$uid);
        }
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
        }
        session_destroy();
    }
}
