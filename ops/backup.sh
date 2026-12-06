#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "${DEPLOY_DIR:-/opt/worksphere}"
[[ -f current.release ]]
dir=${BACKUP_DIR:-/var/backups/worksphere}
mkdir -p "$dir"
exec 9> .release.lock
flock -w 60 9
file="$dir/worksphere-$(date -u +%Y%m%dT%H%M%SZ).dump"
[[ ! -e "$file" ]]
trap 'rm -f "$file.tmp"' EXIT
docker compose --env-file .env --env-file current.release -f compose.yml exec -T postgres pg_dump -U worksphere -d worksphere_db -Fc > "$file.tmp"
test -s "$file.tmp"
docker compose --env-file .env --env-file current.release -f compose.yml exec -T postgres pg_restore -l < "$file.tmp" >/dev/null
mv "$file.tmp" "$file"
(cd "$dir" && sha256sum "$(basename "$file")" > "$(basename "$file").sha256")
echo "Backup created: $file"
