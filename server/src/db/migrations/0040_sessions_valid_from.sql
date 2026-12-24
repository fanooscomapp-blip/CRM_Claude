-- Changing or resetting a password signs every other device out: sessions that started before this moment are refused.
ALTER TABLE users ADD COLUMN sessions_valid_from timestamptz;
