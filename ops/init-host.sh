#!/usr/bin/env bash
set -euo pipefail
cd "${1:-/opt/worksphere}"
origin=${2:?Pass https://your-domain}
[[ "$origin" =~ ^https://[a-zA-Z0-9.-]+$ ]]
[[ ! -e .env ]] || { echo 'Refusing to overwrite .env'; exit 1; }
umask 077
set -o noclobber
p=$(openssl rand -hex 32)
cat > .env <<ENV
PUBLIC_ORIGIN=$origin
GATEWAY_PORT=8080
POSTGRES_PASSWORD=$p
DATABASE_URL=postgresql://worksphere:$p@postgres:5432/worksphere_db?schema=public
JWT_ACCESS_SECRET=$(openssl rand -hex 32)
ANALYTICS_SERVICE_TOKEN=$(openssl rand -hex 32)
API_IMAGE=worksphere-api:unconfigured
MIGRATE_IMAGE=worksphere-migrate:unconfigured
FRONTEND_IMAGE=worksphere-frontend:unconfigured
ANALYTICS_IMAGE=worksphere-analytics:unconfigured
INTEGRATION_ORG_ID=
RESEND_WEBHOOK_SECRET=
ENV
