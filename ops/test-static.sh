#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
for f in bootstrap.sh init-host.sh backup.sh restore-drill.sh verify.sh; do bash -n "$f"; done
# This test creates a temporary host environment only, not real deployment credentials.
d=$(mktemp -d); trap 'rm -rf "$d"' EXIT
bash init-host.sh "$d" https://example.com
[[ $(stat -c %a "$d/.env") == 600 ]]
grep -Eq '^JWT_ACCESS_SECRET=[0-9a-f]{64}$' "$d/.env"
if bash init-host.sh "$d" https://example.com >/dev/null 2>&1; then exit 1; fi
if bash init-host.sh "$d" http://example.com >/dev/null 2>&1; then exit 1; fi
echo 'Static shell checks, secret generation and overwrite refusal passed.'
