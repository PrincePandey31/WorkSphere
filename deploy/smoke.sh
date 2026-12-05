#!/usr/bin/env bash
set -euo pipefail
base=${1:-http://localhost:8080}
curl --fail --silent --show-error "$base/health" >/dev/null
curl --fail --silent --show-error "$base/ready" >/dev/null
curl --fail --silent --show-error "$base/login" >/dev/null
code=$(curl -sS -o /dev/null -w '%{http_code}' "$base/api/v1/organizations")
[[ "$code" == 401 ]]
echo 'Gateway smoke checks passed'
