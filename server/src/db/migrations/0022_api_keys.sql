-- Keys that let a company's own website or other systems send leads in, and a short log of what arrived.
CREATE TABLE api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  prefix text NOT NULL,               -- the first characters, shown so a key can be recognised
  key_hash text NOT NULL UNIQUE,      -- sha-256 of the key; the key itself is shown once and never stored
  mode text NOT NULL DEFAULT 'review' CHECK (mode IN ('review', 'pipeline')),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX api_keys_tenant ON api_keys (tenant_id);

CREATE TABLE api_requests (
  id bigserial PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key_id uuid REFERENCES api_keys(id) ON DELETE SET NULL,
  at timestamptz NOT NULL DEFAULT now(),
  status int NOT NULL,
  result text,
  summary text
);
CREATE INDEX api_requests_tenant ON api_requests (tenant_id, at DESC);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['api_keys','api_requests'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE api_requests_id_seq TO crm_app;
