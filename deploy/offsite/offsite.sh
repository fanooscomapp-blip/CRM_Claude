#!/usr/bin/env bash
# Off-server backup: the database and the stored files, encrypted, to S3-compatible storage
# (Cloudflare R2, Backblaze B2, ...). Runs in the "offsite" container of docker-compose.yml.
#
#   offsite.sh daemon            wait for BACKUP_HOUR every day and back up (the container's job)
#   offsite.sh now               back up right now
#   offsite.sh list              the backups held off the server
#   offsite.sh restore [name]    put a backup back (the latest when no name is given)
#
# Each backup is a folder named by its time: db.dump.enc, media.tar.gz.enc, env.enc and done.txt.
# done.txt is written last, after reading both files back, so a folder with it is a whole backup.
set -uo pipefail

MEDIA_ROOT="${MEDIA_ROOT:-/data}"          # holds media/ (WhatsApp and email attachments)
WORK_DIR="${WORK_DIR:-/backups}"            # scratch space for a restore (a host folder)
ENV_FILE="${ENV_FILE:-/config/app.env}"     # the server's .env: the keys that open what the database stores encrypted
KEEP="${BACKUP_KEEP:-3}"
HOUR="${BACKUP_HOUR:-3}"
export PGDATABASE="${PGDATABASE:-crm}"

# rclone reads its remote from the environment, so no config file holds the keys.
export RCLONE_CONFIG="${RCLONE_CONFIG:-/tmp/rclone-empty.conf}"; [ -e "$RCLONE_CONFIG" ] || : > "$RCLONE_CONFIG"
export RCLONE_CONFIG_OFFSITE_TYPE=s3
export RCLONE_CONFIG_OFFSITE_PROVIDER="${BACKUP_S3_PROVIDER:-Cloudflare}"
export RCLONE_CONFIG_OFFSITE_ENDPOINT="${BACKUP_S3_ENDPOINT:-}"
export RCLONE_CONFIG_OFFSITE_ACCESS_KEY_ID="${BACKUP_S3_KEY:-}"
export RCLONE_CONFIG_OFFSITE_SECRET_ACCESS_KEY="${BACKUP_S3_SECRET:-}"
export RCLONE_CONFIG_OFFSITE_REGION="${BACKUP_S3_REGION:-auto}"
# A key limited to one bucket may not create or check buckets; the bucket already exists.
export RCLONE_CONFIG_OFFSITE_NO_CHECK_BUCKET=true
# Bigger parts so one file can pass 300 GB; two at a time keeps memory small.
export RCLONE_S3_CHUNK_SIZE="${RCLONE_S3_CHUNK_SIZE:-32M}" RCLONE_S3_UPLOAD_CONCURRENCY="${RCLONE_S3_UPLOAD_CONCURRENCY:-2}"
export RCLONE_LOG_LEVEL="${RCLONE_LOG_LEVEL:-ERROR}"
REMOTE="${BACKUP_REMOTE:-offsite:${BACKUP_S3_BUCKET:-}/${BACKUP_PREFIX:-crm}}"

log() { echo "[offsite $(date '+%F %T')] $*"; }

configured() {
  [ -n "${BACKUP_PASSPHRASE:-}" ] || return 1
  [ -n "${BACKUP_REMOTE:-}" ] && return 0
  [ -n "${BACKUP_S3_BUCKET:-}" ] && [ -n "${BACKUP_S3_ENDPOINT:-}" ] && [ -n "${BACKUP_S3_KEY:-}" ] && [ -n "${BACKUP_S3_SECRET:-}" ]
}

seal()   { openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE; }
unseal() { openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE; }
sum()    { sha256sum | cut -d' ' -f1; }
size_of() { rclone lsf --format s "$1" 2>/dev/null | head -1; }
# The last line of a tool's error output, short enough for the status screen.
why() { tail -n 1 "$1" 2>/dev/null | sed 's/^[0-9/]* [0-9:]* ERROR *: *//' | cut -c1-240; }
# The checksum is written by a side process; give it a moment to finish.
read_sum() { local i; for i in $(seq 1 100); do [ "$(wc -c < "$1" 2>/dev/null || echo 0)" -ge 64 ] && break; sleep 0.2; done; cat "$1" 2>/dev/null; }

# The status the super admin's screen reads. Never lets a database problem stop a backup.
record() { # ok name started db_bytes media_bytes error
  psql -q -v ON_ERROR_STOP=1 -v ok="$1" -v name="$2" -v started="$3" -v db="${4:-0}" -v media="${5:-0}" -v err="${6:-}" >/dev/null 2>&1 <<'SQL' || log "could not record the result in the database"
INSERT INTO backup_runs (ok, name, started_at, db_bytes, media_bytes, error)
VALUES (:'ok'::boolean, :'name', :'started'::timestamptz, :'db'::bigint, :'media'::bigint, NULLIF(:'err', ''));
DELETE FROM backup_runs WHERE id NOT IN (SELECT id FROM backup_runs ORDER BY id DESC LIMIT 90);
SQL
}

# Whole backups only (those with done.txt), oldest first.
backups() {
  local d
  for d in $(rclone lsf --dirs-only "$REMOTE" 2>/dev/null | sed 's:/$::' | sort); do
    [ -n "$(size_of "$REMOTE/$d/done.txt")" ] && echo "$d"
  done
}

backup() {
  local name started dest tmp err="" db_bytes=0 media_bytes=0 db_sum="" media_sum="" st
  name="$(date +%F-%H%M%S)"; started="$(date -u +%FT%TZ)"; dest="$REMOTE/$name"; tmp="$(mktemp -d)"
  log "backup $name starting"

  # 1) The database: contracts, quotes, customer files, the library, payment slips.
  pg_dump -Fc -Z 3 2>"$tmp/dump.err" | tee >(sum > "$tmp/db.sum") | seal | rclone rcat "$dest/db.dump.enc" 2>"$tmp/up.err"
  st=("${PIPESTATUS[@]}")
  # A failed upload breaks the steps before it too, so look at it first.
  if [ "${st[3]}" != 0 ]; then err="upload failed: $(why "$tmp/up.err")"; elif [ "${st[2]}" != 0 ]; then err="encryption failed"; elif [ "${st[0]}" != 0 ]; then err="database dump failed: $(why "$tmp/dump.err")"; fi

  # 2) Files kept on disk: WhatsApp and email attachments.
  if [ -z "$err" ] && [ -d "$MEDIA_ROOT/media" ]; then
    tar -C "$MEDIA_ROOT" -cf - media 2>"$tmp/tar.err" | gzip -1 | tee >(sum > "$tmp/media.sum") | seal | rclone rcat "$dest/media.tar.gz.enc" 2>"$tmp/up.err"
    st=("${PIPESTATUS[@]}")
    # tar exits 1 when a file changed while it was read (a message arriving): the archive is still good.
    if [ "${st[4]}" != 0 ]; then err="upload of the files failed: $(why "$tmp/up.err")"; elif [ "${st[3]}" != 0 ]; then err="encryption failed"; elif [ "${st[0]}" -gt 1 ]; then err="packing the files failed: $(why "$tmp/tar.err")"; fi
  fi

  # The settings file (.env). It holds the key that opens the tokens stored in the database,
  # so a restore on a new server needs it. Encrypted like the rest.
  if [ -z "$err" ] && [ -f "$ENV_FILE" ]; then
    seal < "$ENV_FILE" | rclone rcat "$dest/env.enc" 2>"$tmp/up.err"
    st=("${PIPESTATUS[@]}")
    [ "${st[1]}" = 0 ] && [ "${st[0]}" = 0 ] || err="upload of the settings file failed: $(why "$tmp/up.err")"
  fi

  # 3) Read both back from storage and compare: proves the upload is whole and the passphrase opens it.
  if [ -z "$err" ]; then
    db_sum="$(read_sum "$tmp/db.sum")"
    db_bytes="$(size_of "$dest/db.dump.enc")"
    [ "$(rclone cat "$dest/db.dump.enc" | unseal 2>/dev/null | sum)" = "$db_sum" ] || err="the stored database copy does not match"
    [ "${db_bytes:-0}" -gt 1000 ] || err="the stored database copy is empty"
  fi
  if [ -z "$err" ] && [ -e "$tmp/media.sum" ]; then
    media_sum="$(read_sum "$tmp/media.sum")"
    media_bytes="$(size_of "$dest/media.tar.gz.enc")"
    [ "$(rclone cat "$dest/media.tar.gz.enc" | unseal 2>/dev/null | sum)" = "$media_sum" ] || err="the stored files copy does not match"
  fi

  # A database less than half the size of the last backup is stored like any other, but the older
  # ones are kept and the run is flagged: an emptied or brand-new server must not push out good copies.
  local prev prev_bytes shrunk=""
  if [ -z "$err" ]; then
    prev="$(backups | grep -vx "$name" | tail -1)"
    [ -n "$prev" ] && prev_bytes="$(rclone cat "$REMOTE/$prev/done.txt" 2>/dev/null | sed -n 's/^db_bytes=//p')"
    [ "${prev_bytes:-0}" -gt 0 ] && [ $(( db_bytes * 2 )) -lt "$prev_bytes" ] && shrunk=1
  fi

  # 4) Mark it whole, then drop the old ones.
  if [ -z "$err" ]; then
    printf 'name=%s\ndb_sha256=%s\nmedia_sha256=%s\ndb_bytes=%s\nmedia_bytes=%s\nflag=%s\n' "$name" "$db_sum" "$media_sum" "$db_bytes" "${media_bytes:-0}" "${shrunk:+shrunk}" | rclone rcat "$dest/done.txt" || err="upload failed (marker)"
  fi
  rm -rf "$tmp"

  if [ -n "$err" ]; then
    log "backup $name FAILED: $err"
    rclone purge "$dest" >/dev/null 2>&1
    record false "$name" "$started" 0 0 "$err"
    return 1
  fi
  if [ -n "$shrunk" ]; then
    err="the database is less than half the size of the previous backup (${prev_bytes} -> ${db_bytes} bytes). This backup is stored and the older ones were kept. If a lot was deleted on purpose, ignore this."
    log "backup $name stored, with a WARNING: $err"
    record false "$name" "$started" "$db_bytes" "${media_bytes:-0}" "$err"
    return 1
  fi
  prune "$name"
  record true "$name" "$started" "$db_bytes" "${media_bytes:-0}" ""
  log "backup $name done: database ${db_bytes} bytes, files ${media_bytes:-0} bytes"
}

# Keep the newest $KEEP whole backups; remove the rest, and any unfinished folder older than this run.
prune() {
  local current="$1" all keep d
  all="$(backups)"; keep="$(echo "$all" | tail -n "$KEEP")"
  for d in $(rclone lsf --dirs-only "$REMOTE" 2>/dev/null | sed 's:/$::' | sort); do
    [ "$d" = "$current" ] && continue
    echo "$keep" | grep -qx "$d" && continue
    [[ "$d" > "$current" ]] && continue
    log "removing old backup $d"; rclone purge "$REMOTE/$d" >/dev/null 2>&1 || log "could not remove $d (does the storage key allow deleting?)"
  done
}

seconds_to_hour() {
  local now=$(( 10#$(date +%H) * 3600 + 10#$(date +%M) * 60 + 10#$(date +%S) )) wait
  wait=$(( (HOUR * 3600 - now + 86400) % 86400 )); [ "$wait" -lt 60 ] && wait=$(( wait + 86400 ))
  echo "$wait"
}

daemon() {
  if ! configured; then log "not set up: fill the BACKUP_ values in .env to switch off-server backups on"; exec sleep infinity; fi
  log "off-server backups on: every day at ${HOUR}:00, keeping the last ${KEEP}"
  # After being switched on, or after a day was missed, do not wait for the night.
  sleep "${BACKUP_START_DELAY:-90}"
  local age
  age="$(psql -Atqc "SELECT COALESCE(EXTRACT(EPOCH FROM now() - max(finished_at))::int, 999999) FROM backup_runs WHERE ok" 2>/dev/null || echo 999999)"
  [ "${age:-999999}" -gt 93600 ] && backup
  while true; do sleep "$(seconds_to_hour)"; backup; done
}

flagged() { rclone cat "$REMOTE/$1/done.txt" 2>/dev/null | grep -qx 'flag=shrunk'; }
# The newest backup that was not flagged as suspiciously small.
latest() { local d; for d in $(backups | sort -r); do flagged "$d" || { echo "$d"; return; }; done; }

list() {
  configured || { echo "Off-server backups are not set up (BACKUP_ values in .env)."; return 1; }
  local d any=""
  for d in $(backups); do any=1; echo "$d  $(rclone cat "$REMOTE/$d/done.txt" 2>/dev/null | grep -E '^(db_bytes|media_bytes)=' | tr '\n' ' ')$(flagged "$d" && echo ' (much smaller than the one before it)')"; done
  [ -n "$any" ] || echo "No backups yet."
}

restore() {
  configured || { echo "Off-server backups are not set up (BACKUP_ values in .env)."; return 1; }
  local name="${1:-}" yes="${2:-}" src marker db_sum media_sum file answer
  [ "$name" = "--yes" ] && { name=""; yes="--yes"; }
  [ -z "$name" ] || [ "$name" = latest ] && name="$(latest)"
  [ -n "$name" ] || { echo "No backup found."; return 1; }
  src="$REMOTE/$name"
  marker="$(rclone cat "$src/done.txt" 2>/dev/null)" || true
  [ -n "$marker" ] || { echo "Backup $name is not there, or is not whole. Available:"; list; return 1; }
  db_sum="$(echo "$marker" | sed -n 's/^db_sha256=//p')"; media_sum="$(echo "$marker" | sed -n 's/^media_sha256=//p')"

  echo "This replaces the database \"$PGDATABASE\" and the stored files with the backup of $name."
  echo "Everything entered after that time will be gone."
  if [ "$yes" != "--yes" ]; then read -r -p "Type RESTORE to go on: " answer; [ "$answer" = RESTORE ] || { echo "Stopped. Nothing was changed."; return 1; }; fi

  # 1) Bring the database copy down and check it BEFORE touching anything.
  mkdir -p "$WORK_DIR"; file="$WORK_DIR/.restore-$name.dump"
  log "downloading the database copy"
  rclone cat "$src/db.dump.enc" | unseal > "$file" || { rm -f "$file"; echo "Could not download or open the backup (wrong BACKUP_PASSPHRASE?). Nothing was changed."; return 1; }
  [ "$(sha256sum "$file" | cut -d' ' -f1)" = "$db_sum" ] || { rm -f "$file"; echo "The downloaded copy is damaged or the passphrase is wrong. Nothing was changed."; return 1; }
  pg_restore -l "$file" >/dev/null || { rm -f "$file"; echo "The downloaded copy is not a readable database backup. Nothing was changed."; return 1; }

  # 2) Keep what is there now, in case this restore was a mistake.
  if psql -Atqc "SELECT 1" >/dev/null 2>&1; then
    log "saving the current database to $WORK_DIR/before-restore-$(date +%F-%H%M%S).dump"
    pg_dump -Fc -Z 3 > "$WORK_DIR/before-restore-$(date +%F-%H%M%S).dump" || log "could not save the current database (going on)"
  fi

  # 3) A clean database, then the copy.
  log "restoring the database"
  psql -q -d postgres -v ON_ERROR_STOP=1 -v db="$PGDATABASE" <<'SQL' || { echo "Could not recreate the database. The downloaded copy is kept at $file"; return 1; }
SELECT format('DROP DATABASE IF EXISTS %I WITH (FORCE)', :'db') \gexec
SELECT format('CREATE DATABASE %I', :'db') \gexec
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_app') THEN CREATE ROLE crm_app NOLOGIN; END IF; END $$;
GRANT crm_app TO CURRENT_USER;
SQL
  pg_restore --no-owner --exit-on-error -d "$PGDATABASE" "$file" || { echo "The restore stopped with an error. The downloaded copy is kept at $file"; return 1; }
  rm -f "$file"

  # 4) The files on disk.
  if [ -n "$media_sum" ]; then
    log "restoring the files"
    [ -d "$MEDIA_ROOT/media" ] && mv "$MEDIA_ROOT/media" "$MEDIA_ROOT/media.before-restore-$(date +%F-%H%M%S)"
    rclone cat "$src/media.tar.gz.enc" | unseal | gzip -d | tar -C "$MEDIA_ROOT" -xf - || { echo "The database is restored, but the files could not be unpacked."; return 1; }
    [ -n "${MEDIA_OWNER:-}" ] && chown -R "$MEDIA_OWNER" "$MEDIA_ROOT/media"
  fi

  # 5) The settings file is handed over, not put in place: on the same server .env is already right.
  if [ -n "$(size_of "$src/env.enc")" ]; then
    ( umask 077; rclone cat "$src/env.enc" | unseal > "$WORK_DIR/env-from-backup-$name" ) \
      && log "the settings file of that backup is saved as backups/env-from-backup-$name (on a new server, copy it over .env)"
  fi
  log "restore of $name finished"
}

case "${1:-daemon}" in
  daemon) daemon ;;
  now) configured || { echo "Off-server backups are not set up (BACKUP_ values in .env)."; exit 1; }; backup ;;
  list) list ;;
  restore) shift; restore "$@" ;;
  *) echo "usage: offsite.sh daemon|now|list|restore [name]"; exit 2 ;;
esac
