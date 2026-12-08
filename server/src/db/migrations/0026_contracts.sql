-- What a customer signed: a contract with its value, its period, its warranty / maintenance cover, and how it is
-- billed. Each bill is an "amount due" with a date; the team marks it paid. This is follow-up, not accounting.
CREATE TABLE contracts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,   -- the deal it came from, when there is one
  title text NOT NULL,
  value numeric(14,2) NOT NULL DEFAULT 0,
  start_date date,
  end_date date,
  warranty_until date,                                     -- null = no warranty / maintenance cover
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'cancelled')),
  billing_cycle text NOT NULL DEFAULT 'none' CHECK (billing_cycle IN ('none', 'once', 'monthly', 'quarterly', 'semiannual', 'yearly')),
  billing_amount numeric(14,2),
  first_due date,
  notes text,
  warranty_reminded_at timestamptz,
  end_reminded_at timestamptz,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, customer_id) REFERENCES customers(tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX contracts_customer ON contracts (tenant_id, customer_id);

CREATE TABLE contract_dues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL,
  due_date date NOT NULL,
  amount numeric(14,2) NOT NULL,
  note text,
  manual boolean NOT NULL DEFAULT false,   -- added by hand, not by the contract's billing cycle
  voided boolean NOT NULL DEFAULT false,   -- cancelled: kept so the cycle does not create it again
  paid_at date,
  paid_note text,
  paid_by uuid,
  reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, contract_id) REFERENCES contracts(tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX contract_dues_cycle ON contract_dues (contract_id, due_date) WHERE NOT manual;
CREATE INDEX contract_dues_open ON contract_dues (tenant_id, due_date) WHERE paid_at IS NULL AND NOT voided;

ALTER TABLE contracts ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON contracts
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
ALTER TABLE contract_dues ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON contract_dues
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON contracts, contract_dues TO crm_app;
