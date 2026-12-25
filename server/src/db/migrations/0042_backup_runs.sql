-- Off-server backups: one row per run, written by the backup container (deploy/offsite/offsite.sh)
-- and read by the super admin's screen. Platform-wide, so no tenant and no grant to crm_app.
CREATE TABLE backup_runs (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  started_at timestamptz NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  ok boolean NOT NULL,
  db_bytes bigint NOT NULL DEFAULT 0,
  media_bytes bigint NOT NULL DEFAULT 0,
  error text
);
