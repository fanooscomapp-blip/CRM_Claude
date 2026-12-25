# Backups

Two layers run by themselves:

| | Where | What | Kept |
|---|---|---|---|
| Local (`backup` service) | `./backups` on the server | the database | 14 days |
| Off-server (`offsite` service) | S3-compatible storage (Cloudflare R2, Backblaze B2...) | the database, the files on disk (WhatsApp and email attachments) and `.env`, all encrypted | the last 3 (`BACKUP_KEEP`) |

The local one covers mistakes found late. The off-server one covers losing the server.

## Switch the off-server backup on

1. At Cloudflare: enable R2, create a bucket (for example `talentlink-backups`), and create an R2 API token
   with **Object Read & Write** on that bucket only. Note the Access Key ID, the Secret Access Key and the S3 endpoint.
2. On the server: `sudo bash /opt/sales-crm/deploy/backup-setup.sh` and paste the values when asked.
3. It takes the first backup at once and prints a **passphrase**. Save it off the server (a password manager).
   Without it the backups cannot be opened.

After that it runs every night at 03:00 (`BACKUP_HOUR`). Each run reads its upload back and compares it, so a
backup marked done is one that opens. The super admin screen (Setup tab) shows the last runs; platform admins
are emailed when a day passes without a good backup.

A backup whose database is less than half the size of the one before it is stored, flagged, and does not push
older backups out; "restore the latest" skips it.

## Restore

    sudo bash /opt/sales-crm/deploy/restore.sh list                # what can be restored
    sudo bash /opt/sales-crm/deploy/restore.sh                     # the latest
    sudo bash /opt/sales-crm/deploy/restore.sh 2026-12-25-030000   # a chosen one

It downloads and checks the copy before touching anything, saves what is there now to
`./backups/before-restore-*.dump`, replaces the database and the files, and starts the system again.
Needs free disk space of about twice the database backup's size.

### On a new server

1. Install as usual (`deploy/server-setup.sh`).
2. `sudo bash /opt/sales-crm/deploy/backup-setup.sh`, give the same storage details; it sees the existing backups
   and asks for the saved passphrase, then restores the latest.
3. The restore leaves the old server's settings at `./backups/env-from-backup-<name>`. Copy its
   `ENCRYPTION_KEY` and `JWT_SECRET` (and the Meta and mail values) into `.env`, then `docker compose up -d`.
   Without the old `ENCRYPTION_KEY`, stored WhatsApp/Meta tokens cannot be read and companies must reconnect.

## By hand

    docker compose exec offsite offsite.sh now     # back up now
    docker compose exec offsite offsite.sh list
    docker compose logs offsite
