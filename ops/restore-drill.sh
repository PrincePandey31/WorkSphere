#!/usr/bin/env bash
set -euo pipefail
# Restore into a fresh throwaway container, never the live database.
f=$(realpath "${1:?backup file required}")
(cd "$(dirname "$f")" && sha256sum -c "$(basename "$f").sha256")
name="ws-restore-$(openssl rand -hex 6)"
trap 'docker rm -f -v "$name" >/dev/null 2>&1 || true' EXIT
docker run -d --name "$name" --network none -e POSTGRES_PASSWORD="$(openssl rand -hex 32)" -e POSTGRES_USER=worksphere -e POSTGRES_DB=worksphere_restore postgres:17-alpine >/dev/null
for i in $(seq 1 60); do docker exec "$name" pg_isready -U worksphere -d worksphere_restore >/dev/null 2>&1 && break; sleep 1; done
docker exec -i "$name" pg_restore --exit-on-error --no-owner --no-privileges -U worksphere -d worksphere_restore < "$f"
docker exec "$name" psql -v ON_ERROR_STOP=1 -U worksphere -d worksphere_restore -c 'SELECT count(*) FROM tasks;' -c 'SELECT count(*) FROM organizations;' -c 'SELECT count(*) FROM outbox_events;'
echo 'Disposable restore completed; compare counts with backup-time evidence.'
