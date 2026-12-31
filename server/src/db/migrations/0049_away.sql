-- Reply outside working hours, set per WhatsApp number: its own working days and hours, time zone,
-- holidays, waiting time and message. NULL = never set (off).
ALTER TABLE whatsapp_connections ADD COLUMN away jsonb;
-- When the automatic reply is due for a chat, and when it was last sent (once per closed period).
ALTER TABLE conversations ADD COLUMN away_due_at timestamptz, ADD COLUMN away_sent_at timestamptz;
CREATE INDEX conversations_away_due_idx ON conversations (away_due_at) WHERE away_due_at IS NOT NULL;
-- A message the system sent by itself, so the chat can say so.
ALTER TABLE messages ADD COLUMN auto boolean NOT NULL DEFAULT false;
