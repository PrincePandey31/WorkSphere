#!/usr/bin/env bash
set -euo pipefail
base=${1:?HTTPS origin required}
[[ "$base" =~ ^https://[a-zA-Z0-9.-]+$ ]]
for route in health ready login; do curl --fail --silent --show-error --max-time 15 "$base/$route" >/dev/null; done
code=$(curl --silent --show-error --max-time 15 -o /dev/null -w '%{http_code}' "$base/api/v1/organizations")
[[ "$code" == 401 ]]
echo 'Public HTTPS smoke checks passed (not an authenticated browser test).'
