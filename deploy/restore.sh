#!/usr/bin/env bash
# Put an off-server backup back: the database and the stored files. Run on the server:
#   sudo bash /opt/sales-crm/deploy/restore.sh list              the backups you can restore
#   sudo bash /opt/sales-crm/deploy/restore.sh                   restore the latest
#   sudo bash /opt/sales-crm/deploy/restore.sh 2026-12-25-030000 restore that one
# The app is stopped while it runs and started again after. What was there before is kept in
# ./backups/before-restore-*.dump, in case the restore was a mistake.
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose up -d db >/dev/null
docker compose build offsite >/dev/null
if [ "${1:-}" = list ]; then docker compose run --rm offsite list; exit 0; fi
docker compose stop app >/dev/null
ok=""
docker compose run --rm offsite restore "$@" && ok=1
docker compose up -d >/dev/null
if [ -n "$ok" ]; then echo "Restored. The system is running again."; else echo "The restore did not finish - read the message above. The system has been started again."; exit 1; fi
