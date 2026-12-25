-- Two-step sign-in for platform admins: a code from an authenticator app after the password.
-- The secret is stored encrypted; recovery codes are stored as hashes and each works once.
ALTER TABLE platform_admins
  ADD COLUMN totp_secret_enc text,
  ADD COLUMN totp_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN totp_last_step bigint,
  ADD COLUMN recovery_hashes jsonb NOT NULL DEFAULT '[]';
