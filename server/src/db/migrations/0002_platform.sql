-- Platform layer: subscription plans, company approval, and platform (super) admins.

CREATE TABLE plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  max_users int CHECK (max_users > 0),   -- NULL = unlimited
  max_leads int CHECK (max_leads > 0),   -- NULL = unlimited
  features jsonb NOT NULL DEFAULT '{}',  -- e.g. {"whatsapp": true, "meta": false}
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX plans_one_default ON plans (is_default) WHERE is_default;
INSERT INTO plans (name, max_users, max_leads, features, is_default)
VALUES ('Trial', 3, 100, '{"whatsapp": false, "meta": false}', true);
GRANT SELECT ON plans TO crm_app;

-- New companies start as 'pending' until a platform admin approves them.
-- Companies that already exist stay active, with no plan (= no limits) until one is assigned.
ALTER TABLE tenants
  ADD COLUMN status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  ADD COLUMN plan_id uuid REFERENCES plans(id);
UPDATE tenants SET status = CASE WHEN is_active THEN 'active' ELSE 'suspended' END;
ALTER TABLE tenants DROP COLUMN is_active, DROP COLUMN plan;

CREATE TABLE platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX platform_admins_email_key ON platform_admins (lower(email));
