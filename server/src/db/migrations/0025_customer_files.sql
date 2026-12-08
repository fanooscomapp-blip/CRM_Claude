-- Documents kept on a customer's account: the commercial register, the tax card, a signed contract.
CREATE TABLE customer_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  name text NOT NULL,            -- the file's own name
  label text,                    -- what it is, in the person's words ("Tax card")
  mime text NOT NULL,
  size int NOT NULL,
  data bytea NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX customer_files_customer ON customer_files (tenant_id, customer_id, created_at DESC);
ALTER TABLE customer_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON customer_files
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON customer_files TO crm_app;
