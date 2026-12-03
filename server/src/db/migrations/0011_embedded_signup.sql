-- Embedded Signup / coexistence bookkeeping on a WhatsApp connection.
ALTER TABLE whatsapp_connections
  ADD COLUMN business_id text,
  ADD COLUMN pin_enc text,                 -- two-step PIN we set when registering a Cloud API number
  ADD COLUMN sync_status text,             -- coexistence: requested / contacts / history / done / declined / failed
  ADD COLUMN sync_progress int,
  ADD COLUMN connected_at timestamptz;
UPDATE whatsapp_connections SET connected_at = created_at WHERE connected_at IS NULL;
