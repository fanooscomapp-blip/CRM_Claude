-- What happened in each company, for the platform admins: sign-up, email confirmation, sign-ins, integrations switched
-- on or off, plan and payment steps. Written and read by the platform only; companies never see it.
CREATE TABLE tenant_events (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL,
  user_id uuid,
  actor text,            -- who did it, as a name and email kept at the time
  detail jsonb,
  ip text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tenant_events_tenant ON tenant_events (tenant_id, created_at DESC);

ALTER TABLE users ADD COLUMN last_login_at timestamptz, ADD COLUMN email_verified_at timestamptz;

-- Companies that exist already: their sign-up is known from the date they were created.
INSERT INTO tenant_events (tenant_id, kind, actor, detail, created_at)
SELECT t.id, 'signup', (SELECT u.name || ' <' || u.email || '>' FROM users u WHERE u.tenant_id = t.id ORDER BY u.created_at LIMIT 1),
       jsonb_build_object('country', t.country, 'backfilled', true), t.created_at FROM tenants t;
