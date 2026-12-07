-- Customers: the account a contact (a person) or a company becomes once a deal is won. Every later deal of
-- that person or company hangs off the same account. Lost deals keep a reason and the time they were closed.
CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('company', 'person')),
  company_id uuid,
  contact_id uuid,
  owner_id uuid,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  CHECK ((kind = 'company' AND company_id IS NOT NULL AND contact_id IS NULL)
      OR (kind = 'person' AND contact_id IS NOT NULL AND company_id IS NULL)),
  FOREIGN KEY (tenant_id, company_id) REFERENCES companies(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, owner_id) REFERENCES users(tenant_id, id) ON DELETE SET NULL (owner_id)
);
CREATE UNIQUE INDEX customers_company_key ON customers (tenant_id, company_id) WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX customers_contact_key ON customers (tenant_id, contact_id) WHERE contact_id IS NOT NULL;

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON customers
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON customers TO crm_app;

ALTER TABLE leads ADD COLUMN lost_reason_code text, ADD COLUMN closed_at timestamptz;
UPDATE leads l SET closed_at = l.stage_changed_at FROM stages s WHERE s.id = l.stage_id AND s.kind <> 'open';
UPDATE leads l SET lost_reason_code = 'other' FROM stages s WHERE s.id = l.stage_id AND s.kind = 'lost';

-- Deals already won before this release make their company (or the person, when there is no company) a customer.
INSERT INTO customers (tenant_id, kind, company_id, owner_id, created_at)
SELECT DISTINCT ON (c.tenant_id, c.company_id) c.tenant_id, 'company', c.company_id, l.owner_id, COALESCE(l.stage_changed_at, l.created_at)
  FROM leads l JOIN stages s ON s.id = l.stage_id AND s.kind = 'won' JOIN contacts c ON c.id = l.contact_id
 WHERE c.company_id IS NOT NULL
 ORDER BY c.tenant_id, c.company_id, COALESCE(l.stage_changed_at, l.created_at);
INSERT INTO customers (tenant_id, kind, contact_id, owner_id, created_at)
SELECT DISTINCT ON (c.tenant_id, c.id) c.tenant_id, 'person', c.id, l.owner_id, COALESCE(l.stage_changed_at, l.created_at)
  FROM leads l JOIN stages s ON s.id = l.stage_id AND s.kind = 'won' JOIN contacts c ON c.id = l.contact_id
 WHERE c.company_id IS NULL
 ORDER BY c.tenant_id, c.id, COALESCE(l.stage_changed_at, l.created_at);
