#!/usr/bin/env bash
# Switch on the off-server backup. Run on the server:  sudo bash /opt/sales-crm/deploy/backup-setup.sh
# Asks for the storage details (Cloudflare R2 or any S3-compatible storage), writes them to .env,
# starts the backup container and takes the first backup right away.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "No .env here. Run this from the installed copy (for example /opt/sales-crm)."; exit 1; }

echo "Off-server backup setup"
echo "You need, from Cloudflare R2: the S3 API endpoint (or your account ID), the bucket name,"
echo "and an API token's Access Key ID and Secret Access Key (permission: Object Read & Write, that bucket only)."
echo
read -r -p "S3 endpoint or Cloudflare account ID: " endpoint
endpoint="$(echo "$endpoint" | tr -d '[:space:]')"
case "$endpoint" in
  http*) endpoint="$(echo "$endpoint" | sed -E 's#^(https?://[^/]+).*#\1#')" ;;   # drop a trailing /bucket
  *) endpoint="https://${endpoint}.r2.cloudflarestorage.com" ;;
esac
read -r -p "Bucket name [talentlink-backups]: " bucket; bucket="$(echo "${bucket:-talentlink-backups}" | tr -d '[:space:]')"
read -r -p "Access Key ID: " key; key="$(echo "$key" | tr -d '[:space:]')"
read -r -s -p "Secret Access Key (hidden while you paste): " secret; echo; secret="$(echo "$secret" | tr -d '[:space:]')"
[ -n "$endpoint" ] && [ -n "$bucket" ] && [ -n "$key" ] && [ -n "$secret" ] || { echo "Something was left empty. Nothing was changed."; exit 1; }

# Keep an existing passphrase: changing it would lock the backups already taken.
pass="$(sed -n 's/^BACKUP_PASSPHRASE=//p' .env | tail -1)"
new_pass=""

set_env() { # name value
  if grep -q "^$1=" .env; then
    tmp="$(mktemp)"; awk -v k="$1" -v v="$2" 'BEGIN{FS=OFS="="} $1==k {print k "=" v; next} {print}' .env > "$tmp" && cat "$tmp" > .env && rm -f "$tmp"
  else printf '%s=%s\n' "$1" "$2" >> .env; fi
}
cp -p .env ".env.before-backup-setup"
set_env BACKUP_S3_ENDPOINT "$endpoint"; set_env BACKUP_S3_BUCKET "$bucket"; set_env BACKUP_S3_KEY "$key"; set_env BACKUP_S3_SECRET "$secret"
chmod 600 .env .env.before-backup-setup

echo; echo "Saved. Checking the storage..."
docker compose build offsite >/dev/null
# Looking at what the storage holds needs no passphrase; "run" does not start the nightly job.
existing="$(docker compose run --rm -T -e BACKUP_PASSPHRASE="${pass:-not-needed-to-list}" offsite list 2>/dev/null | grep -E '^[0-9]{4}-' || true)"

# A server with no passphrase yet, pointed at storage that already has backups: most likely a new
# server that should get them back, not one that should start backing its empty self up over them.
if [ -n "$existing" ] && [ -z "$pass" ]; then
  echo; echo "This storage already holds backups:"; echo "$existing"; echo
  echo "If this is a new server and you want the latest one restored here, paste the passphrase"
  echo "you saved from the old server. To start fresh instead, just press Enter."
  read -r -s -p "Passphrase (hidden): " old; echo; old="$(echo "$old" | tr -d '[:space:]')"
  if [ -n "$old" ]; then
    set_env BACKUP_PASSPHRASE "$old"
    exec bash "$(dirname "$0")/restore.sh"
  fi
fi

if [ -z "$pass" ]; then pass="$(openssl rand -hex 24)"; new_pass=1; set_env BACKUP_PASSPHRASE "$pass"; fi

echo "Starting the backup container and taking the first backup..."
docker compose up -d offsite >/dev/null
sleep 3
if docker compose exec -T offsite /usr/local/bin/offsite.sh now; then
  echo; echo "The first backup is stored off this server. From now on it runs every night by itself."
  docker compose exec -T offsite /usr/local/bin/offsite.sh list
else
  echo; echo "The first backup did not go through - see the reason above (most often: a wrong key, bucket name or endpoint)."
  echo "Run this script again to re-enter the details."
fi
if [ -n "$new_pass" ]; then
  echo
  echo "================================================================"
  echo " The passphrase that opens your backups:"
  echo "   $pass"
  echo " Save it NOW somewhere off this server (a password manager)."
  echo " Without it the backups cannot be opened - nobody can recover it."
  echo "================================================================"
fi
