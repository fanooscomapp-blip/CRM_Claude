-- Chats are shared by the team: when one person opens new messages, the alert goes away for everyone, and the
-- chat keeps a record of who opened them first and when.
ALTER TABLE notifications ADD COLUMN conversation_id uuid REFERENCES conversations(id) ON DELETE CASCADE;
CREATE INDEX notifications_conversation ON notifications (conversation_id) WHERE read_at IS NULL;

CREATE TABLE conversation_opens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  unread int NOT NULL,            -- how many new messages were waiting when it was opened
  opened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX conversation_opens_conv ON conversation_opens (tenant_id, conversation_id, opened_at);
ALTER TABLE conversation_opens ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON conversation_opens
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON conversation_opens TO crm_app;
