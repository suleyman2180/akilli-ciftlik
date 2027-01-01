#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "=== 1/5 PHP Sözdizimi Kontrolü (php -l) ==="
while IFS= read -r -d '' f; do
  php -l "$f" >/dev/null
done < <(find . -name '*.php' -not -path './.git/*' -print0)
echo "Tüm PHP dosyaları temiz."

echo "=== 2/5 JavaScript Sözdizimi Kontrolü (node --check) ==="
while IFS= read -r -d '' f; do
  node --check "$f"
done < <(find . -name '*.js' -not -path './.git/*' -not -path './node_modules/*' -print0)
echo "Tüm JS dosyaları temiz."

echo "=== 3/5 Service Worker regresyon testleri ==="
node --test tests/service_worker_test.mjs tests/finance_period_test.mjs

echo "=== 4/5 PHP API Entegrasyon Testleri ==="
php tests/api_integration_test.php

echo "=== 5/5 Başsız Tarayıcı E2E Testleri ==="
node tests/e2e_browser_test.mjs

echo "=== TÜM TESTLER BAŞARIYLA GEÇTİ ==="
