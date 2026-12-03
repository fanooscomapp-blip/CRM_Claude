-- WhatsApp inbox: one conversation per (connected number, contact), with its messages.

ALTER TABLE whatsapp_connections ADD COLUMN verified_name text;

CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES whatsapp_connections(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL,
  assigned_to uuid,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_inbound_at timestamptz,          -- drives the 24-hour customer service window
  last_preview text,
  unread int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  UNIQUE (connection_id, contact_id),
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, assigned_to) REFERENCES users(tenant_id, id)
);
CREATE INDEX conversations_recent_idx ON conversations (tenant_id, last_message_at DESC);

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  source text NOT NULL CHECK (source IN ('customer','api','app')),  -- app = sent from the WhatsApp Business mobile app
  wa_id text,
  type text NOT NULL DEFAULT 'text',
  body text,
  status text,
  error text,
  sent_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, conversation_id) REFERENCES conversations(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX messages_wa_id_key ON messages (tenant_id, wa_id) WHERE wa_id IS NOT NULL;
CREATE INDEX messages_thread_idx ON messages (tenant_id, conversation_id, created_at);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conversations','messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
  END LOOP;
END $$;
