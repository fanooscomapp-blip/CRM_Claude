-- Selling the product: plans carry prices per country and how they show on the public page; companies carry a
-- trial end and a paid-until date; more than one platform admin; a record of what platform admins did.
ALTER TABLE plans
  ADD COLUMN name_en text,
  ADD COLUMN tagline text,
  ADD COLUMN tagline_en text,
  ADD COLUMN price_model text NOT NULL DEFAULT 'flat' CHECK (price_model IN ('flat', 'per_user')),
  ADD COLUMN prices jsonb NOT NULL DEFAULT '{}',   -- {"EG": {"currency": "EGP", "monthly": 500, "yearly": 5000}, "default": {...}}
  ADD COLUMN is_public boolean NOT NULL DEFAULT false,
  ADD COLUMN is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN sort_order int NOT NULL DEFAULT 0,
  ADD COLUMN trial_days int NOT NULL DEFAULT 14 CHECK (trial_days BETWEEN 0 AND 365);

-- A company with neither date is not time-limited (companies created before this, or made unlimited by an admin).
ALTER TABLE tenants
  ADD COLUMN country text,
  ADD COLUMN trial_ends_at timestamptz,
  ADD COLUMN paid_until date,
  ADD COLUMN last_seen_at timestamptz;

-- An invited platform admin has no password until they open their invitation.
ALTER TABLE platform_admins
  ALTER COLUMN password_hash DROP NOT NULL,
  ADD COLUMN invite_hash text,
  ADD COLUMN invite_expires_at timestamptz;

CREATE TABLE platform_audit (
  id bigserial PRIMARY KEY,
  admin_id uuid,
  admin_email text,
  action text NOT NULL,
  target text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
