-- Materials library: brochures, presentations and feature lists a company keeps to send to its clients.
-- How much a company may keep is set per company by the platform (megabytes).
ALTER TABLE tenants ADD COLUMN library_mb int NOT NULL DEFAULT 1024 CHECK (library_mb BETWEEN 0 AND 102400);

CREATE TABLE library_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,   -- NULL = general, not about one product
  title text NOT NULL,
  description text,
  kind text NOT NULL DEFAULT 'brochure' CHECK (kind IN ('brochure', 'presentation', 'features', 'pricelist', 'other')),
  name text NOT NULL,            -- the file's own name
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX library_files_tenant ON library_files (tenant_id, created_at DESC);
ALTER TABLE library_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON library_files
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON library_files TO crm_app;

-- One link handed to one client (or copied with no client): who sent which file, how, and whether it was opened.
CREATE TABLE library_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES library_files(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  token text NOT NULL UNIQUE,
  channel text NOT NULL CHECK (channel IN ('link', 'whatsapp', 'email')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  first_opened_at timestamptz,
  last_opened_at timestamptz,
  opens int NOT NULL DEFAULT 0
);
CREATE INDEX library_shares_file ON library_shares (tenant_id, file_id);
CREATE INDEX library_shares_lead ON library_shares (tenant_id, lead_id, created_at DESC);
ALTER TABLE library_shares ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON library_shares
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON library_shares TO crm_app;
