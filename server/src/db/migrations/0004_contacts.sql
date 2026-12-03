-- Contacts and companies become records of their own; a lead (deal) points at a contact.
-- One person can now have several deals, and a phone number identifies one contact per tenant
-- (which is also how WhatsApp conversations will be matched later).

CREATE TABLE companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  phone text,
  website text,
  address text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE UNIQUE INDEX companies_name_key ON companies (tenant_id, lower(name));

CREATE TABLE contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  company_id uuid,
  name text NOT NULL,
  phone text,
  email text,
  position text,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  src_lead uuid,
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, company_id) REFERENCES companies(tenant_id, id) ON DELETE SET NULL (company_id)
);
CREATE UNIQUE INDEX contacts_phone_key ON contacts (tenant_id, phone) WHERE phone IS NOT NULL;
CREATE INDEX contacts_company_idx ON contacts (tenant_id, company_id);

-- Move existing lead data across.
INSERT INTO companies (tenant_id, name)
SELECT DISTINCT ON (tenant_id, lower(btrim(company))) tenant_id, btrim(company)
  FROM leads WHERE btrim(COALESCE(company, '')) <> '';

ALTER TABLE leads ADD COLUMN contact_id uuid;

-- Leads that share a phone number become deals of the same contact.
INSERT INTO contacts (tenant_id, name, phone, email, company_id, created_by)
SELECT DISTINCT ON (s.tenant_id, s.p) s.tenant_id, s.name, s.p, NULLIF(btrim(s.email), ''), co.id, s.owner_id
  FROM (SELECT l.*, NULLIF(regexp_replace(COALESCE(l.phone, ''), '[^0-9+]', '', 'g'), '') AS p FROM leads l) s
  LEFT JOIN companies co ON co.tenant_id = s.tenant_id AND lower(co.name) = lower(btrim(s.company))
 WHERE s.p IS NOT NULL
 ORDER BY s.tenant_id, s.p, s.created_at;

UPDATE leads l SET contact_id = c.id FROM contacts c
 WHERE c.tenant_id = l.tenant_id
   AND c.phone = NULLIF(regexp_replace(COALESCE(l.phone, ''), '[^0-9+]', '', 'g'), '');

INSERT INTO contacts (tenant_id, name, email, company_id, created_by, src_lead)
SELECT l.tenant_id, l.name, NULLIF(btrim(l.email), ''), co.id, l.owner_id, l.id
  FROM leads l LEFT JOIN companies co ON co.tenant_id = l.tenant_id AND lower(co.name) = lower(btrim(l.company))
 WHERE l.contact_id IS NULL;
UPDATE leads l SET contact_id = c.id FROM contacts c WHERE c.src_lead = l.id;
ALTER TABLE contacts DROP COLUMN src_lead;

ALTER TABLE leads
  ALTER COLUMN contact_id SET NOT NULL,
  ADD FOREIGN KEY (tenant_id, contact_id) REFERENCES contacts(tenant_id, id),
  DROP COLUMN phone, DROP COLUMN email, DROP COLUMN company;
CREATE INDEX leads_contact_idx ON leads (tenant_id, contact_id);
-- leads.name stays as the deal title.

-- In-app notifications and task reminders.
ALTER TABLE tasks ADD COLUMN reminded_at timestamptz;
UPDATE tasks SET reminded_at = now() WHERE due_at < now();

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  title text NOT NULL,
  due_at timestamptz,
  lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
  task_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user_idx ON notifications (tenant_id, user_id, created_at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['companies','contacts','notifications'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
  END LOOP;
END $$;
