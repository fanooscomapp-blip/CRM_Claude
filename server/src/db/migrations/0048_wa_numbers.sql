-- More than one WhatsApp number per company. A plan includes some numbers; a company may hold extra ones (bought
-- per month like extra users, or granted by the platform). Each number has a name and, optionally, a list of the
-- employees who work it.
ALTER TABLE plans ADD COLUMN wa_numbers int NOT NULL DEFAULT 1 CHECK (wa_numbers > 0);
ALTER TABLE tenants ADD COLUMN extra_numbers int NOT NULL DEFAULT 0 CHECK (extra_numbers >= 0);

ALTER TABLE billing_orders ADD COLUMN numbers_qty int NOT NULL DEFAULT 0;  -- add_numbers: how many to add; otherwise the extra numbers in the new period
ALTER TABLE billing_orders DROP CONSTRAINT billing_orders_kind_check;
ALTER TABLE billing_orders ADD CONSTRAINT billing_orders_kind_check CHECK (kind IN ('subscribe', 'renew', 'upgrade', 'add_users', 'add_numbers'));

ALTER TABLE whatsapp_connections
  ADD COLUMN label text,                                  -- the company's own name for the number ("Cairo branch")
  ADD COLUMN restricted boolean NOT NULL DEFAULT false;   -- true: only the listed employees see its chats

CREATE TABLE whatsapp_connection_users (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL REFERENCES whatsapp_connections(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  PRIMARY KEY (connection_id, user_id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES users(tenant_id, id) ON DELETE CASCADE
);
ALTER TABLE whatsapp_connection_users ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON whatsapp_connection_users
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON whatsapp_connection_users TO crm_app;
