-- Review queue: people who reached the company through a channel that gives too little to be a deal yet
-- (a comment, an email). Someone looks at each, completes the details and moves it to a pipeline, or dismisses it.
CREATE TABLE intake_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel text NOT NULL CHECK (channel IN ('email', 'facebook_comment', 'instagram_comment', 'facebook_lead', 'instagram_lead', 'api')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'converted', 'ignored')),
  name text,
  phone text,
  email text,
  body text,                 -- what they wrote; later messages from the same sender are added below
  source_label text,         -- email subject, post or ad or form name
  source_url text,           -- link to the post or ad
  sender_key text,           -- who it is on that channel (address, commenter id), to keep one row per person while it waits
  external_id text,          -- the channel's own id of the latest message, so a redelivery is not stored twice
  messages int NOT NULL DEFAULT 1,
  lead_id uuid,
  handled_by uuid,
  handled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, lead_id) REFERENCES leads(tenant_id, id) ON DELETE SET NULL (lead_id),
  FOREIGN KEY (tenant_id, handled_by) REFERENCES users(tenant_id, id) ON DELETE SET NULL (handled_by)
);
CREATE INDEX intake_items_list_idx ON intake_items (tenant_id, status, updated_at DESC);
CREATE UNIQUE INDEX intake_items_waiting_idx ON intake_items (tenant_id, channel, sender_key) WHERE status = 'new' AND sender_key IS NOT NULL;
CREATE TABLE intake_seen (   -- message ids already taken in, per company
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel text NOT NULL,
  external_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, channel, external_id)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['intake_items','intake_seen'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO crm_app', t);
  END LOOP;
END $$;

-- Where a deal came from, in detail (which post, ad or email), kept after it leaves the review queue.
ALTER TABLE leads ADD COLUMN source_detail text, ADD COLUMN source_url text;

-- Each company's private code inside its inbound email address (leads-<code>@<inbound domain>).
ALTER TABLE tenants ADD COLUMN inbound_code text UNIQUE;
