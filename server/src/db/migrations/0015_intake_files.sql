-- Files that arrived with a review-queue message (email attachments).
CREATE TABLE intake_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  item_id uuid NOT NULL,
  name text NOT NULL,
  mime text,
  size int NOT NULL,
  path text NOT NULL,          -- under MEDIA_DIR, always starting with the company's id
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, item_id) REFERENCES intake_items(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX intake_files_item_idx ON intake_files (tenant_id, item_id);
ALTER TABLE intake_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON intake_files
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON intake_files TO crm_app;
