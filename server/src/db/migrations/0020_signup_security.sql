-- A company owner who signed up but has not yet confirmed their email address cannot sign in.
ALTER TABLE users ADD COLUMN email_verify_pending boolean NOT NULL DEFAULT false;
