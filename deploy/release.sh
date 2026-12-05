#!/usr/bin/env bash
# Run on a trusted Linux deployment host; never source untrusted env files.
set -euo pipefail
cd "$(dirname "$0")"
exec 9>.release.lock
flock -n 9 || { echo 'Another deployment is running'; exit 1; }
[[ -f .env && -f "$1" ]] || { echo 'Missing host configuration or release manifest'; exit 1; }
manifest=$(realpath "$1")
# Require exactly four digest-pinned references, no shell evaluation.
python3 - "$manifest" <<'CHECK'
import re,sys
lines=open(sys.argv[1]).read().splitlines()
keys=['API_IMAGE','MIGRATE_IMAGE','FRONTEND_IMAGE','ANALYTICS_IMAGE']
assert len(lines)==4
for key in keys:
    assert sum(bool(re.fullmatch(key+r'=ghcr\.io/[a-z0-9_./-]+@sha256:[a-f0-9]{64}',l)) for l in lines)==1
CHECK
compose(){ docker compose --env-file .env --env-file "$1" -f compose.yml "${@:2}"; }
# Preflight without printing resolved secrets.
compose "$manifest" config --quiet
compose "$manifest" pull
# Stop writers before migrations. Backup and compatibility review are operator prerequisites.
compose "$manifest" stop gateway worker api frontend
compose "$manifest" up -d --wait postgres redis analytics
compose "$manifest" run --rm --no-deps migrate
compose "$manifest" up -d --wait --force-recreate api worker frontend gateway
port=$(compose "$manifest" port gateway 8080 | sed 's/.*://')
bash smoke.sh "http://127.0.0.1:$port"
cp "$manifest" current.release.tmp
if [[ -f current.release ]]; then cp current.release previous.release; fi
mv current.release.tmp current.release
echo 'Release deployed; current manifest recorded'
