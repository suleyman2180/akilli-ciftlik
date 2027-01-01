<?php
declare(strict_types=1);

class AiService
{
    private Database $db;
    private array $config;

    public function __construct(Database $db, array $config)
    {
        $this->db = $db;
        $this->config = $config;
    }

    public function getSettings(): array
    {
        $provider = $this->db->getSetting('ai_provider') ?? $this->config['ai']['provider'] ?? 'openai';
        $apiUrl = $this->db->getSetting('ai_api_url') ?? $this->config['ai']['api_url'] ?? '';
        $model = $this->db->getSetting('ai_model') ?? $this->config['ai']['model'] ?? 'gpt-4o-mini';
        $apiKey = $this->db->getSetting('ai_api_key') ?? $this->config['ai']['api_key'] ?? '';

        return [
            'provider' => $provider,
            'api_url' => $apiUrl,
            'model' => $model,
            'has_api_key' => trim($apiKey) !== '',
        ];
    }

    private function resolveCredentials(): array
    {
        $provider = $this->db->getSetting('ai_provider') ?? $this->config['ai']['provider'] ?? 'openai';
        $apiUrl = $this->db->getSetting('ai_api_url') ?? $this->config['ai']['api_url'] ?? '';
        $model = $this->db->getSetting('ai_model') ?? $this->config['ai']['model'] ?? 'gpt-4o-mini';
        $apiKey = $this->db->getSetting('ai_api_key') ?? $this->config['ai']['api_key'] ?? '';

        $apiUrl = trim($apiUrl);
        if ($apiUrl === '') {
            if ($provider === 'openai') {
                $apiUrl = 'https://api.openai.com/v1/chat/completions';
            } elseif ($provider === 'gemini') {
                $apiUrl = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
            }
        } elseif (!str_ends_with($apiUrl, '/chat/completions')) {
            $trimmed = rtrim($apiUrl, '/');
            if (preg_match('#/v1(?:beta)?(?:/openai)?$#i', $trimmed)) {
                $apiUrl = $trimmed . '/chat/completions';
            }
        }

        $thinking = $this->db->getSetting('ai_thinking') ?? ($this->config['ai']['thinking'] ?? '0');

        return [
            'provider' => $provider,
            'api_url' => $apiUrl,
            'model' => trim($model),
            'api_key' => trim($apiKey),
            // Düşünme (reasoning) modu varsayılan olarak KAPALI: yanıtlar çok daha hızlı gelir.
            'thinking' => in_array(strtolower((string)$thinking), ['1', 'true', 'on', 'yes'], true),
        ];
    }

    public function handleTask(int $farmId, int $userId, array $payload): array
    {
        $task = Security::cleanString($payload['task'] ?? 'chat', 80);

        // "küpe no 3 öldü", "... küpe no 3 42.300tl satıldı" gibi net komutlar AI'ya gitmeden, anında ve güvenilir işlenir.
        if (in_array($task, ['propose_action', 'parse_voice_command'], true)) {
            $quick = $this->quickIntent($farmId, (string)($payload['command'] ?? $payload['prompt'] ?? ''));
            if ($quick !== null) {
                $this->db->insert('ai_logs', [
                    'farm_id' => $farmId,
                    'user_id' => $userId,
                    'task_type' => $task,
                    'prompt_summary' => mb_substr((string)($payload['command'] ?? $payload['prompt'] ?? ''), 0, 500),
                    'response_summary' => 'hızlı-komut: ' . mb_substr((string)$quick['reply'], 0, 900),
                    'draft_action' => isset($quick['draft_action']) ? json_encode($quick['draft_action'], JSON_UNESCAPED_UNICODE) : null,
                    'status' => 'suggested',
                ]);
                return array_merge(['ok' => true, 'configured' => true], $quick);
            }
        }

        $creds = $this->resolveCredentials();

        if ($creds['api_key'] === '' || $creds['api_url'] === '') {
            return [
                'ok' => false,
                'configured' => false,
                'error' => 'AI bağlantısı henüz yapılandırılmamış. Ayarlar > API Bağlantısı bölümünden API URL, Model ve API Key bilgilerini ekleyin.',
            ];
        }

        // İsim önerisi / fotoğraf analizi için tüm işletme verisini göndermeye gerek yok (hız).
        $light = in_array($task, ['suggest_animal_name', 'analyze_photo'], true);
        $farmContext = $light ? [] : $this->buildFarmContext($farmId);

        $res = $this->requestLlm($creds, $this->buildMessagesForTask($task, $payload, $farmContext), $task);

        // Model görsel desteklemiyorsa ya da görsel yüzünden hata verdiyse isim önerisini yalnızca metinle tekrar dene.
        if (!$res['ok'] && $task === 'suggest_animal_name' && !empty($payload['image_data'])) {
            $payload['image_data'] = null;
            $res = $this->requestLlm($creds, $this->buildMessagesForTask($task, $payload, $farmContext), $task);
        }

        if (!$res['ok']) {
            if ($task === 'suggest_animal_name') {
                // AI ulaşılamasa da kullanıcı boş elle dönmesin: yerel isim listesinden öner.
                $info = is_array($payload['animal_info'] ?? null) ? $payload['animal_info'] : [];
                return [
                    'ok' => true,
                    'configured' => true,
                    'name' => $this->fallbackName($info),
                    'reason' => 'AI yanıt vermedi (' . $res['error'] . '); yerel öneri kullanıldı.',
                    'fallback' => true,
                ];
            }
            return [
                'ok' => false,
                'configured' => true,
                'status' => 502,
                'error' => $res['error'],
            ];
        }

        $rawText = $res['text'];
        $parsed = $this->parseStructuredResponse($task, $rawText, $farmId);
        $sources = $light ? [] : $this->buildContextSources($farmId, $farmContext);

        $this->db->insert('ai_logs', [
            'farm_id' => $farmId,
            'user_id' => $userId,
            'task_type' => $task,
            'prompt_summary' => mb_substr((string)($payload['prompt'] ?? $payload['command'] ?? $task), 0, 500),
            'response_summary' => mb_substr($rawText, 0, 1000),
            'draft_action' => isset($parsed['draft_action']) ? json_encode($parsed['draft_action'], JSON_UNESCAPED_UNICODE) : null,
            'status' => 'suggested',
        ]);

        return array_merge(['ok' => true, 'configured' => true, 'sources' => $sources], $parsed);
    }

    private function buildFarmContext(int $farmId): array
    {
        $farm = $this->db->find('farms', $farmId);
        $animals = array_filter($this->db->all('animals', ['farm_id' => $farmId]), fn($a) => ($a['status'] ?? 'aktif') === 'aktif');
        $barns = $this->db->all('barns', ['farm_id' => $farmId]);
        $fields = $this->db->all('fields', ['farm_id' => $farmId]);
        $stock = $this->db->all('stock_items', ['farm_id' => $farmId]);
        $tx = $this->db->all('finance_transactions', ['farm_id' => $farmId]);
        $tasks = $this->db->all('tasks', ['farm_id' => $farmId]);

        $income = array_sum(array_map(fn($t) => ($t['tx_type'] ?? '') === 'Gelir' ? (float)$t['amount'] : 0, $tx));
        $expense = array_sum(array_map(fn($t) => ($t['tx_type'] ?? '') === 'Gider' ? (float)$t['amount'] : 0, $tx));

        return [
            'farm_name' => $farm['name'] ?? 'Çiftlik',
            'animal_count' => count($animals),
            'animals_sample' => array_map(fn($a) => [
                'id' => $a['id'],
                'tag_id' => $a['tag_id'],
                'name' => $a['name'],
                'type' => $a['type'],
                'breed' => $a['breed'],
                'barn' => $a['barn_name'],
            ], array_slice(array_values($animals), 0, 40)),
            'barns' => array_map(fn($b) => [
                'id' => $b['id'],
                'name' => $b['name'],
                'capacity' => $b['capacity'],
                'occupied' => $b['occupied'],
            ], $barns),
            'fields' => array_map(fn($f) => [
                'id' => $f['id'],
                'name' => $f['name'],
                'type' => $f['field_type'],
                'area_dekar' => $f['area_dekar'],
            ], $fields),
            'stock' => array_map(fn($s) => [
                'id' => $s['id'],
                'name' => $s['name'],
                'amount' => $s['amount'],
                'unit' => $s['unit'],
                'min_limit' => $s['min_limit'],
                'daily_consumption' => $s['daily_consumption'] ?? 0,
            ], $stock),
            'finance_summary' => [
                'total_income' => $income,
                'total_expense' => $expense,
                'net' => $income - $expense,
            ],
            'pending_tasks' => count(array_filter($tasks, fn($t) => ($t['status'] ?? '') !== 'Tamamlandı')),
        ];
    }

    private function buildContextSources(int $farmId, array $ctx): array
    {
        if (!$ctx) {
            return [];
        }
        $sources = [];
        $add = function (string $module, string $page, string $label, ?int $id = null) use (&$sources, $farmId): void {
            $item = ['module'=>$module, 'page'=>$page, 'label'=>$label, 'farm_id'=>$farmId];
            if ($id !== null && $id > 0) $item['record_id'] = $id;
            $sources[] = $item;
        };
        $add('İşletme','farms',(string)($ctx['farm_name'] ?? "İşletme #{$farmId}"),$farmId);
        $add('Hayvanlar','animals',($ctx['animal_count'] ?? 0) . ' aktif kayıt');
        $add('Araziler','fields',count($ctx['fields'] ?? []) . ' parsel/tarla');
        $add('Stok','stock',count($ctx['stock'] ?? []) . ' kalem');
        $fin = $ctx['finance_summary'] ?? [];
        $add('Finans','finance','Gelir ' . number_format((float)($fin['total_income'] ?? 0), 0, ',', '.') . ' ₺ / Gider ' . number_format((float)($fin['total_expense'] ?? 0), 0, ',', '.') . ' ₺');
        $add('Görevler','tasks',($ctx['pending_tasks'] ?? 0) . ' bekleyen görev');
        // These are examples of records actually present in the provided context,
        // not invented model citations. Aggregate-only inputs remain aggregate links.
        foreach (['animals_sample'=>['Hayvanlar','animals'], 'barns'=>['Ahırlar','barns'],
                  'fields'=>['Araziler','fields'], 'stock'=>['Stok','stock']] as $key=>[$module,$page]) {
            foreach (array_slice($ctx[$key] ?? [], 0, 5) as $record) {
                $id = (int)($record['id'] ?? 0);
                if ($id > 0) $add($module,$page,(string)($record['name'] ?? "#{$id}"),$id);
            }
        }
        return $sources;
    }

    private function buildMessagesForTask(string $task, array $payload, array $ctx): array
    {
        $sysBase = "Sen OVA Akıllı Çiftlik 3.0 Yönetim Sistemi'nin yapay zeka asistanısın. Yanıtlarını Türkçe ver. Veritabanına doğrudan yazma yetkin yok.";
        // Sohbet/özet/analiz: DÜZ METİN. (Eskiden her görevde "JSON döndür" deniyordu; model sohbette bile ham JSON basıyordu.)
        $sys = $sysBase . " Soruya kısa, anlaşılır, düz metin bir Türkçe yanıt ver (en fazla 5-6 cümle). JSON, kod bloğu veya tablo kullanma. Yalnızca verilen işletme verilerine dayan; veride olmayan bir şeyi uydurma, bilmiyorsan söyle.";
        $sysAction = $sysBase . " Bu görevde yalnızca geçerli JSON döndür, başka metin yazma.";
        $ctxJson = json_encode($ctx, JSON_UNESCAPED_UNICODE);

        if ($task === 'suggest_animal_name') {
            $raw = is_array($payload['animal_info'] ?? null) ? $payload['animal_info'] : [];
            $keep = ['type', 'breed', 'sex', 'age', 'birth_date'];
            $info = array_filter(array_intersect_key($raw, array_flip($keep)), fn($v) => is_string($v) && trim($v) !== '');
            $infoJson = json_encode($info, JSON_UNESCAPED_UNICODE);
            $nameSys = 'Sen bir çiftlik hayvanı isimlendirme asistanısın. Yalnızca geçerli JSON döndür, başka metin yazma.';
            $userContent = "Bu hayvan için kısa (1-2 kelime), sevimli, özgün bir Türkçe isim öner. "
                . "Cinsiyete ve görünüme uygun olsun. Yalnızca şu JSON'u döndür: {\"name\":\"İsim\",\"reason\":\"Tek cümle\"}. "
                . "Hayvan bilgileri: {$infoJson}";
            if (!empty($payload['image_data']) && str_starts_with((string)$payload['image_data'], 'data:image/')) {
                return [
                    ['role' => 'system', 'content' => $nameSys],
                    ['role' => 'user', 'content' => [
                        ['type' => 'text', 'text' => $userContent],
                        ['type' => 'image_url', 'image_url' => ['url' => $payload['image_data']]],
                    ]],
                ];
            }
            return [
                ['role' => 'system', 'content' => $nameSys],
                ['role' => 'user', 'content' => $userContent],
            ];
        }

        if ($task === 'analyze_photo') {
            $prompt = "Bu fotoğrafı çiftlik yönetimi açısından analiz et (hayvan, ekipman veya tarımsal ürün). JSON döndür: {\"category\":\"hayvan|ekipman|urun\",\"summary\":\"...\",\"suggested_name\":\"...\"}.";
            $content = [['type' => 'text', 'text' => $prompt]];
            if (!empty($payload['image_data'])) {
                $content[] = ['type' => 'image_url', 'image_url' => ['url' => $payload['image_data']]];
            }
            return [
                ['role' => 'system', 'content' => $sys],
                ['role' => 'user', 'content' => $content],
            ];
        }

        if ($task === 'parse_voice_command' || $task === 'propose_action') {
            $cmd = (string)($payload['command'] ?? $payload['prompt'] ?? '');
            $userPrompt = "Kullanıcı komutu: \"{$cmd}\"\nİşletme verileri: {$ctxJson}\n"
                . "Sistemin DESTEKLEDİĞİ işlemler yalnızca şunlardır: move_animal (hayvanı ahıra taşı), add_task (görev ekle), add_finance (gelir/gider kaydı), sell_animal (hayvan satışı), animal_dead (hayvan öldü). Başka action_type UYDURMA.\n"
                . "Komut bunlardan biriyse SADECE şu JSON formatında yanıt ver:\n"
                . "{\"reply\":\"Kullanıcıya onay özeti\",\"draft_action\":{\"action_type\":\"move_animal|add_task|add_finance|sell_animal|animal_dead\",\"summary\":\"...\",\"params\":{...}}}\n"
                . "move_animal params: {\"animal_id\":number,\"animal_name\":\"...\",\"from_barn\":\"...\",\"target_barn_id\":number,\"target_barn_name\":\"...\"}\n"
                . "add_task params: {\"title\":\"...\",\"due_date\":\"YYYY-MM-DD\",\"priority\":\"Düşük|Normal|Yüksek\"}\n"
                . "add_finance params: {\"tx_type\":\"Gelir|Gider\",\"category\":\"...\",\"amount\":number,\"tx_date\":\"YYYY-MM-DD\",\"description\":\"...\"}\n"
                . "sell_animal params: {\"tag_id\":\"küpe no\",\"sale_price\":number,\"buyer\":\"alıcı adı\",\"sale_date\":\"YYYY-MM-DD\"}\n"
                . "animal_dead params: {\"tag_id\":\"küpe no\"}\n"
                . "Komut desteklenmeyen bir işlemse (ör. stok çıkışı) draft_action EKLEME; yalnızca {\"reply\":\"Bu işlemi şu an AI üzerinden yapamıyorum, ... bölümünden yapabilirsiniz.\"} döndür.";
            return [
                ['role' => 'system', 'content' => $sysAction],
                ['role' => 'user', 'content' => $userPrompt],
            ];
        }

        $prompt = (string)($payload['prompt'] ?? 'İşletme durumunu özetle.');
        return [
            ['role' => 'system', 'content' => $sys],
            ['role' => 'user', 'content' => "Görev: {$task}\nİşletme Özeti: {$ctxJson}\nİstek: {$prompt}"],
        ];
    }

    /**
     * LLM isteği. Başarısızlıkta hata fırlatmaz, ['ok'=>false,'error'=>...] döner.
     */
    private function requestLlm(array $creds, array $messages, string $task): array
    {
        $isName = $task === 'suggest_animal_name';
        $maxTokens = $isName ? 200 : ($task === 'analyze_photo' ? 500 : 900);
        $temperature = $isName ? 0.8 : 0.4;
        $timeout = $isName ? 45 : 70;

        $host = strtolower((string)parse_url($creds['api_url'], PHP_URL_HOST));
        $isNvidia = str_contains($host, 'nvidia.com') || str_contains(strtolower($creds['model']), 'nemotron');
        $extras = [];
        if ($isNvidia && !$creds['thinking']) {
            // Nemotron bir "reasoning" modelidir; düşünme açıkken önce uzun bir akıl yürütme üretir (yavaş + boş yanıt riski).
            $extras['chat_template_kwargs'] = ['enable_thinking' => false];
        }

        $attempts = [['extras' => $extras, 'max' => $maxTokens]];
        if ($extras) {
            $attempts[] = ['extras' => [], 'max' => $maxTokens * 4]; // parametre reddedilirse yedek deneme
        }

        $last = ['ok' => false, 'code' => 0, 'error' => 'AI isteği başlatılamadı.'];
        foreach ($attempts as $a) {
            $payload = array_merge([
                'model' => $creds['model'],
                'messages' => $messages,
                'temperature' => $temperature,
                'max_tokens' => $a['max'],
                'stream' => false,
            ], $a['extras']);
            $last = $this->httpPost($creds, $payload, $timeout);
            if ($last['ok']) {
                return $last;
            }
            if (!empty($last['empty_length'])) {
                // Token sınırı düşünmeye harcandı: sınırı genişleterek bir kez daha dene.
                $payload['max_tokens'] = 4096;
                $last = $this->httpPost($creds, $payload, $timeout + 20);
                if ($last['ok']) {
                    return $last;
                }
                break;
            }
            if (!in_array($last['code'], [400, 422], true)) {
                break;
            }
        }
        return $last;
    }

    private function httpPost(array $creds, array $payload, int $timeout): array
    {
        $allowLocal = in_array(strtolower((string)cfg('AI_ALLOW_LOCAL', '0')), ['1', 'true', 'yes'], true);
        $urlCheck = Security::validateExternalUrl($creds['api_url'], $allowLocal);
        if (!$urlCheck['ok']) {
            return ['ok' => false, 'code' => 400, 'error' => $urlCheck['error']];
        }

        $body = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);

        $ch = curl_init($urlCheck['url']);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4, // IPv6 zaman aşımı beklemesini önler
            CURLOPT_ENCODING => '',
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/json',
                'Accept: application/json',
                'Authorization: Bearer ' . $creds['api_key'],
            ],
            CURLOPT_POSTFIELDS => $body,
        ]);

        $resp = curl_exec($ch);
        $err = curl_error($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($resp === false || $err !== '') {
            $timedOut = stripos($err, 'timed out') !== false;
            return [
                'ok' => false,
                'code' => 0,
                'error' => $timedOut ? "AI servisi {$timeout} sn içinde yanıt vermedi." : 'AI servisine bağlanılamadı: ' . $err,
            ];
        }

        $decoded = json_decode((string)$resp, true);
        if ($code >= 400 || !is_array($decoded)) {
            $msg = null;
            if (is_array($decoded)) {
                $e = $decoded['error'] ?? null;
                $msg = is_array($e) ? ($e['message'] ?? null) : (is_string($e) ? $e : null);
                $msg ??= $decoded['detail'] ?? $decoded['message'] ?? null;
                if ($msg !== null && !is_string($msg)) {
                    $msg = json_encode($msg, JSON_UNESCAPED_UNICODE);
                }
            }
            return ['ok' => false, 'code' => $code, 'error' => $msg ?: "AI servisi HTTP {$code} hatası döndürdü."];
        }

        $choice = $decoded['choices'][0] ?? [];
        $text = $this->extractText($choice['message']['content'] ?? '');
        if ($text === '') {
            $len = ($choice['finish_reason'] ?? '') === 'length';
            return [
                'ok' => false,
                'code' => 0,
                'empty_length' => $len,
                'error' => $len
                    ? 'Model, yanıt üretmeden token sınırına ulaştı (düşünme modu açık olabilir).'
                    : 'AI servisinden boş veya beklenmeyen yanıt alındı.',
            ];
        }
        return ['ok' => true, 'code' => $code, 'text' => $text];
    }

    private function extractText(mixed $content): string
    {
        if (is_array($content)) {
            $parts = [];
            foreach ($content as $p) {
                if (is_array($p) && isset($p['text'])) {
                    $parts[] = (string)$p['text'];
                } elseif (is_string($p)) {
                    $parts[] = $p;
                }
            }
            $content = implode("\n", $parts);
        }
        $text = (string)$content;
        $text = preg_replace('#<think>.*?</think>#s', '', $text) ?? $text;  // tamamlanmış düşünme bloğu
        $text = preg_replace('#^.*?</think>#s', '', $text) ?? $text;        // yalnızca kapanış etiketi kalmışsa
        $text = preg_replace('#<think>.*$#s', '', $text) ?? $text;          // yarıda kesilmiş düşünme
        return trim($text);
    }

    private function decodeJson(string $raw): ?array
    {
        $clean = trim($raw);
        if (preg_match('/```(?:json)?\s*(\{.*\})\s*```/s', $clean, $m)) {
            $clean = $m[1];
        }
        $json = json_decode($clean, true);
        if (is_array($json)) {
            return $json;
        }
        $s = strpos($clean, '{');
        $e = strrpos($clean, '}');
        if ($s !== false && $e !== false && $e > $s) {
            $json = json_decode(substr($clean, $s, $e - $s + 1), true);
            if (is_array($json)) {
                return $json;
            }
        }
        return null;
    }

    private function findActiveAnimalByTag(int $farmId, string $tag): ?array
    {
        $tag = mb_strtolower(trim($tag));
        foreach ($this->db->all('animals', ['farm_id' => $farmId]) as $a) {
            if (($a['status'] ?? 'aktif') === 'aktif' && mb_strtolower(trim((string)($a['tag_id'] ?? ''))) === $tag) {
                return $a;
            }
        }
        return null;
    }

    private function parseTrNumber(string $s): float
    {
        $s = trim($s);
        if (preg_match('/^\d{1,3}(\.\d{3})+(,\d+)?$/', $s)) {      // 42.300 veya 1.250.000,50
            $s = str_replace(',', '.', str_replace('.', '', $s));
        } else {                                                       // 42300 veya 42,5
            $s = str_replace(',', '.', $s);
        }
        return (float)$s;
    }

    private function quickIntent(int $farmId, string $text): ?array
    {
        $text = trim($text);
        $isDead = (bool)preg_match('/(öldü|ölmüş|ölü\s+bulun|telef\s+(?:oldu|olmuş)|vefat)/iu', $text);
        $isSale = (bool)preg_match('/(sat[ıi]ld[ıi]|sattım|sattık)/iu', $text);
        if ($text === '' || (!$isDead && !$isSale)) {
            return null;
        }
        if (!preg_match('/küpe\s*(?:no|numarası|numara|id)?\s*[:#.]?\s*([\p{L}\p{N}\-]+)/iu', $text, $m)) {
            return null; // küpe no yoksa AI yorumlasın
        }
        $tag = $m[1];
        $animal = $this->findActiveAnimalByTag($farmId, $tag);
        if (!$animal) {
            return ['reply' => "Küpe no {$tag} ile kayıtlı aktif bir hayvan bulunamadı. Küpe numarasını kontrol edin."];
        }
        $label = "Küpe {$animal['tag_id']} (" . ($animal['name'] ?: 'İsimsiz hayvan') . ($animal['barn_name'] ? ', ' . $animal['barn_name'] : '') . ')';

        if ($isDead) {
            return [
                'reply' => "{$label} ölü olarak işaretlensin mi? Hayvan aktif listeden çıkar, ahır doluluğu güncellenir.",
                'draft_action' => [
                    'action_type' => 'animal_dead',
                    'summary' => "{$label} öldü olarak kaydedilecek",
                    'params' => ['animal_id' => (int)$animal['id'], 'tag_id' => (string)$animal['tag_id'], 'animal_name' => (string)($animal['name'] ?? '')],
                ],
            ];
        }

        if (!preg_match('/(\d[\d\.,]*)\s*(?:tl|₺|lira)/iu', $text, $pm) || $this->parseTrNumber($pm[1]) <= 0) {
            return ['reply' => "{$label} için satış tutarını da yazar mısınız? Örn: \"küpe no {$animal['tag_id']} Ahmet Güven'e 42.300 TL'ye satıldı\"."];
        }
        $price = $this->parseTrNumber($pm[1]);
        $buyer = '';
        if (preg_match('/^\s*([\p{L}][\p{L}\s\.]*?)\s*[\'’]?(?:[ea]|ye|ya)\s+(?:\d+|bir)\s+adet/iu', $text, $bm)) {
            $buyer = mb_convert_case(trim($bm[1]), MB_CASE_TITLE, 'UTF-8');
        }
        $priceTxt = number_format($price, 0, ',', '.') . ' ₺';
        return [
            'reply' => "{$label} " . ($buyer ? "{$buyer} adına " : '') . "{$priceTxt} bedelle satıldı olarak kaydedilsin mi? Tutar finansa gelir olarak işlenir.",
            'draft_action' => [
                'action_type' => 'sell_animal',
                'summary' => "{$label} satışı: {$priceTxt}" . ($buyer ? " ({$buyer})" : ''),
                'params' => [
                    'animal_id' => (int)$animal['id'],
                    'tag_id' => (string)$animal['tag_id'],
                    'animal_name' => (string)($animal['name'] ?? ''),
                    'sale_price' => $price,
                    'buyer' => $buyer,
                    'sale_date' => date('Y-m-d'),
                ],
            ],
        ];
    }

    private function cleanName(string $name): string
    {
        $name = trim($name);
        $lines = preg_split('/\R/u', $name) ?: [$name];
        $name = trim((string)($lines[0] ?? ''), " \t\"'“”‘’`*.:;-");
        $name = preg_replace('/^(isim|ad|name)\s*[:：\-]\s*/iu', '', $name) ?? $name;
        $name = trim($name, " \t\"'“”‘’`*.:;-");
        // Cümleye benzeyen yanıtlar isim değildir.
        if ($name === '' || count(preg_split('/\s+/u', $name) ?: []) > 3 || mb_strlen($name) > 30) {
            return '';
        }
        return $name;
    }

    private function fallbackName(array $info): string
    {
        $female = ['Benekli', 'Sarıkız', 'Karagöz', 'Pamuk', 'Duru', 'Alaca', 'Gülpembe', 'Fındık', 'Bahar', 'Tarçın', 'Lale', 'Nazlı'];
        $male = ['Poyraz', 'Aslan', 'Boran', 'Şahin', 'Tosun', 'Yıldırım', 'Bozkurt', 'Kızıl', 'Efe', 'Karabaş', 'Paşa', 'Gürbüz'];
        $pool = (($info['sex'] ?? '') === 'Erkek') ? $male : $female;
        return $pool[random_int(0, count($pool) - 1)];
    }

    private function parseStructuredResponse(string $task, string $rawText, int $farmId): array
    {
        $json = $this->decodeJson($rawText);

        if ($task === 'suggest_animal_name') {
            $name = is_array($json) ? (string)($json['name'] ?? '') : '';
            if ($name === '' && preg_match('/"name"\s*:\s*"([^"]+)"/u', $rawText, $m)) {
                $name = $m[1];
            }
            if ($name === '') {
                $name = $rawText;
            }
            $name = $this->cleanName($name);
            $fallback = false;
            if ($name === '') {
                $name = $this->fallbackName([]);
                $fallback = true;
            }
            return [
                'name' => $name,
                'reason' => (!$fallback && is_array($json)) ? (string)($json['reason'] ?? '') : '',
                'reply' => $name,
                'fallback' => $fallback,
            ];
        }

        if (is_array($json) && isset($json['draft_action'])) {
            $draft = $json['draft_action'];
            $type = (string)($draft['action_type'] ?? '');
            if (!in_array($type, ['move_animal', 'add_task', 'add_finance', 'sell_animal', 'animal_dead'], true)) {
                return ['reply' => 'Bu işlemi şu an AI üzerinden yapamıyorum; ilgili bölümden manuel yapabilirsiniz.'];
            }
            if (in_array($type, ['sell_animal', 'animal_dead'], true)) {
                $tag = trim((string)($draft['params']['tag_id'] ?? ''));
                $animal = $tag !== '' ? $this->findActiveAnimalByTag($farmId, $tag) : null;
                if (!$animal) {
                    return ['reply' => "Küpe no {$tag} ile kayıtlı aktif bir hayvan bulunamadı. Küpe numarasını kontrol edin."];
                }
                $draft['params']['animal_id'] = (int)$animal['id'];
                $draft['params']['animal_name'] = (string)($animal['name'] ?? '');
                if ($type === 'sell_animal' && (float)($draft['params']['sale_price'] ?? 0) <= 0) {
                    return ['reply' => 'Satış tutarını da yazar mısınız? Örn: "küpe no 3 hayvanını Ahmet Güven\'e 42.300 TL\'ye sattım".'];
                }
            }
            if (($draft['action_type'] ?? '') === 'move_animal') {
                $targetId = (int)($draft['params']['target_barn_id'] ?? 0);
                if ($targetId > 0) {
                    $barn = $this->db->find('barns', $targetId);
                    if ($barn && (int)$barn['farm_id'] === $farmId) {
                        $draft['capacity_check'] = [
                            'capacity' => (int)$barn['capacity'],
                            'occupied' => (int)$barn['occupied'],
                            'available' => max(0, (int)$barn['capacity'] - (int)$barn['occupied']),
                            'will_exceed' => ((int)$barn['occupied'] + 1) > (int)$barn['capacity'],
                        ];
                    }
                }
            }
            return [
                'reply' => (string)($json['reply'] ?? 'İşlem taslağı hazırlandı. Onaylıyor musunuz?'),
                'draft_action' => $draft,
            ];
        }

        // Sohbet/analiz görevleri düz metin olmalı. Model yine de JSON döndürdüyse ham JSON'u kullanıcıya gösterme.
        if (is_array($json)) {
            if ($task === 'analyze_photo') {
                $parts = [];
                if (!empty($json['category'])) $parts[] = 'Kategori: ' . $json['category'];
                if (!empty($json['summary'])) $parts[] = (string)$json['summary'];
                if (!empty($json['suggested_name'])) $parts[] = 'Önerilen ad: ' . $json['suggested_name'];
                if ($parts) {
                    return ['reply' => implode("\n", $parts), 'parsed' => $json];
                }
            }
            foreach (['reply', 'answer', 'response', 'summary', 'message', 'text'] as $k) {
                if (isset($json[$k]) && is_string($json[$k]) && trim($json[$k]) !== '') {
                    return ['reply' => trim($json[$k]), 'parsed' => $json];
                }
            }
            return [
                'reply' => 'Sorunuzu tam anlayamadım. Lütfen farklı ifade edin. İşlem için "… ahırına taşı", "görev ekle: …" veya "… TL gider kaydet" gibi yazabilirsiniz.',
                'parsed' => $json,
            ];
        }

        return ['reply' => $rawText, 'parsed' => null];
    }
}
