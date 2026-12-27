<?php
declare(strict_types=1);

class WeatherService
{
    private Database $db;
    private array $config;

    public function __construct(Database $db, array $config)
    {
        $this->db = $db;
        $this->config = $config;
    }

    public function getForecast(float $lat, float $lon): array
    {
        $provider = $this->db->getSetting('weather_provider') ?? $this->config['weather']['provider'] ?? 'open-meteo';
        $apiKey = $this->db->getSetting('weather_api_key') ?? $this->config['weather']['api_key'] ?? '';

        if ($provider === 'openweathermap') {
            if (trim($apiKey) === '') {
                return [
                    'ok' => false,
                    'error' => 'OpenWeatherMap API anahtarı ayarlanmamış. Ayarlar bölümünden ekleyin veya Open-Meteo sağlayıcısını seçin.',
                ];
            }
            return $this->fetchOpenWeatherMap($lat, $lon, $apiKey);
        }

        return $this->fetchOpenMeteo($lat, $lon);
    }

    private function fetchOpenMeteo(float $lat, float $lon): array
    {
        $url = sprintf(
            'https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration&timezone=auto&forecast_days=7',
            urlencode((string)$lat),
            urlencode((string)$lon)
        );
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 12,
        ]);
        $resp = curl_exec($ch);
        $err = curl_error($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($resp === false || $code >= 400) {
            return [
                'ok' => false,
                'error' => 'Hava durumu verisi alınamadı: ' . ($err ?: "HTTP {$code}"),
            ];
        }
        $data = json_decode($resp, true);
        if (!is_array($data) || !isset($data['current'], $data['daily'])) {
            return ['ok' => false, 'error' => 'Hava durumu servisinden geçersiz yanıt alındı.'];
        }

        $alerts = [];
        $daily = [];
        $dates = $data['daily']['time'] ?? [];
        foreach ($dates as $i => $d) {
            $tMin = (float)($data['daily']['temperature_2m_min'][$i] ?? 0);
            $tMax = (float)($data['daily']['temperature_2m_max'][$i] ?? 0);
            $rain = (float)($data['daily']['precipitation_sum'][$i] ?? 0);
            $et0 = isset($data['daily']['et0_fao_evapotranspiration'][$i]) ? round((float)$data['daily']['et0_fao_evapotranspiration'][$i], 2) : null;
            if ($tMin <= 0) {
                $alerts[] = "{$d}: Don uyarısı (En düşük {$tMin}°C)";
            }
            if ($tMax >= 35) {
                $alerts[] = "{$d}: Yüksek sıcaklık stresi uyarısı (En yüksek {$tMax}°C)";
            }
            if ($rain >= 20) {
                $alerts[] = "{$d}: Şiddetli yağış uyarısı ({$rain} mm)";
            }
            $daily[] = [
                'date' => $d,
                'temp_min' => $tMin,
                'temp_max' => $tMax,
                'precipitation' => $rain,
                'et0' => $et0,
                'weather_code' => (int)($data['daily']['weather_code'][$i] ?? 0),
            ];
        }

        return [
            'ok' => true,
            'provider' => 'open-meteo',
            'fetched_at' => date('c'),
            'advisory_note' => 'Sulama ve don göstergeleri yalnızca planlama destek amaçlıdır; tarım uzmanı kararının yerine geçmez ve fiziksel pompa kontrolü yapmaz.',
            'current' => [
                'temp' => $data['current']['temperature_2m'] ?? null,
                'humidity' => $data['current']['relative_humidity_2m'] ?? null,
                'precipitation' => $data['current']['precipitation'] ?? 0,
                'wind_speed' => $data['current']['wind_speed_10m'] ?? null,
            ],
            'daily' => $daily,
            'alerts' => $alerts,
        ];
    }

    private function fetchOpenWeatherMap(float $lat, float $lon, string $apiKey): array
    {
        $url = sprintf(
            'https://api.openweathermap.org/data/2.5/forecast?lat=%s&lon=%s&appid=%s&units=metric&lang=tr',
            urlencode((string)$lat),
            urlencode((string)$lon),
            urlencode($apiKey)
        );
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 12]);
        $resp = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($resp === false || $code >= 400) {
            return ['ok' => false, 'error' => "OpenWeatherMap verisi alınamadı (HTTP {$code})."];
        }
        $data = json_decode($resp, true);
        $list = $data['list'] ?? [];
        if (!$list) {
            return ['ok' => false, 'error' => 'OpenWeatherMap boş tahmin döndürdü.'];
        }

        $first = $list[0];
        $byDay = [];
        foreach ($list as $item) {
            $day = substr((string)($item['dt_txt'] ?? ''), 0, 10);
            if (!$day) {
                continue;
            }
            if (!isset($byDay[$day])) {
                $byDay[$day] = ['min' => 999, 'max' => -999, 'rain' => 0];
            }
            $t = (float)($item['main']['temp'] ?? 0);
            $byDay[$day]['min'] = min($byDay[$day]['min'], $t);
            $byDay[$day]['max'] = max($byDay[$day]['max'], $t);
            $byDay[$day]['rain'] += (float)($item['rain']['3h'] ?? 0);
        }

        $daily = [];
        $alerts = [];
        foreach (array_slice($byDay, 0, 7, true) as $d => $v) {
            if ($v['min'] <= 0) {
                $alerts[] = "{$d}: Don uyarısı ({$v['min']}°C)";
            }
            $daily[] = [
                'date' => $d,
                'temp_min' => round($v['min'], 1),
                'temp_max' => round($v['max'], 1),
                'precipitation' => round($v['rain'], 1),
                'weather_code' => 0,
            ];
        }

        return [
            'ok' => true,
            'provider' => 'openweathermap',
            'fetched_at' => date('c'),
            'advisory_note' => 'Sulama ve don göstergeleri yalnızca planlama destek amaçlıdır; tarım uzmanı kararının yerine geçmez ve fiziksel pompa kontrolü yapmaz.',
            'current' => [
                'temp' => $first['main']['temp'] ?? null,
                'humidity' => $first['main']['humidity'] ?? null,
                'precipitation' => $first['rain']['3h'] ?? 0,
                'wind_speed' => $first['wind']['speed'] ?? null,
            ],
            'daily' => $daily,
            'alerts' => $alerts,
        ];
    }
}
