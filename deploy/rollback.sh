#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
[[ -f previous.release ]] || { echo 'No previous release'; exit 1; }
[[ ${CONFIRM_SCHEMA_COMPATIBLE:-} == yes ]] || { echo 'Review database schema compatibility before rollback'; exit 1; }
exec bash release.sh previous.release
