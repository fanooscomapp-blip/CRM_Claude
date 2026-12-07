-- Paying without a gateway: a company asks for a plan, a renewal, an upgrade or more users; the app works out
-- what is due (by the days left in the period where that applies), shows where to transfer the money, the company
-- attaches the transfer receipt, and a platform admin confirms it. Confirming applies the change.
ALTER TABLE tenants
  ADD COLUMN extra_users int NOT NULL DEFAULT 0 CHECK (extra_users >= 0),
  ADD COLUMN billing_cycle text CHECK (billing_cycle IN ('monthly', 'yearly'));
UPDATE tenants SET billing_cycle = COALESCE(requested_cycle, 'monthly') WHERE paid_until IS NOT NULL;

CREATE TABLE billing_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ref text NOT NULL UNIQUE,                 -- what the company writes on its transfer
  kind text NOT NULL CHECK (kind IN ('subscribe', 'renew', 'upgrade', 'add_users')),
  plan_id uuid REFERENCES plans(id) ON DELETE SET NULL,
  plan_name text,
  cycle text NOT NULL CHECK (cycle IN ('monthly', 'yearly')),
  users_qty int NOT NULL DEFAULT 0,         -- add_users: how many to add; subscribe / renew: extra users in the new period
  currency text NOT NULL,
  amount numeric(14,2) NOT NULL,
  lines jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN ('awaiting_payment', 'submitted', 'paid', 'rejected', 'cancelled')),
  expires_at timestamptz NOT NULL,          -- the amount holds until then; a submitted order no longer expires
  payment_method text,
  payment_ref text,
  proof bytea,
  proof_type text,
  note text,                                -- the admin's reason when rejecting
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by text
);
CREATE INDEX billing_orders_tenant ON billing_orders (tenant_id, created_at DESC);
CREATE INDEX billing_orders_open ON billing_orders (status, created_at DESC);

ALTER TABLE billing_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON billing_orders
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE ON billing_orders TO crm_app;
