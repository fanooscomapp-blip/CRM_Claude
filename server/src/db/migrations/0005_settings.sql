-- Platform email settings, user invitations, custom fields.

CREATE TABLE platform_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN invite_pending boolean NOT NULL DEFAULT false;
ALTER TABLE password_resets ADD COLUMN kind text NOT NULL DEFAULT 'reset';

CREATE TABLE custom_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  entity text NOT NULL CHECK (entity IN ('lead','contact')),
  label text NOT NULL,
  type text NOT NULL CHECK (type IN ('text','number','date','select','checkbox')),
  options jsonb NOT NULL DEFAULT '[]',
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE custom_fields ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON custom_fields
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON custom_fields TO crm_app;

-- Values live on the record, keyed by custom field id.
ALTER TABLE leads ADD COLUMN custom jsonb NOT NULL DEFAULT '{}';
ALTER TABLE contacts ADD COLUMN custom jsonb NOT NULL DEFAULT '{}';
