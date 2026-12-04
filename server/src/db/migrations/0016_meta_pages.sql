-- Facebook Pages (and the Instagram account linked to each) a company connected as lead sources:
-- lead ad forms, comments on the Page's posts, comments on the Instagram account's posts.
CREATE TABLE meta_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  page_id text NOT NULL UNIQUE,        -- a Page reports to one company only: incoming events are routed by it
  name text NOT NULL,
  token_enc text NOT NULL,             -- Page access token, encrypted
  ig_id text,
  ig_username text,
  leads_enabled boolean NOT NULL DEFAULT false,
  leads_mode text NOT NULL DEFAULT 'pipeline' CHECK (leads_mode IN ('pipeline', 'review')),
  comments_enabled boolean NOT NULL DEFAULT false,
  post_ids text[],                     -- only these posts' comments; NULL = every post
  ig_comments_enabled boolean NOT NULL DEFAULT false,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);
CREATE INDEX meta_pages_ig_idx ON meta_pages (ig_id) WHERE ig_id IS NOT NULL;
ALTER TABLE meta_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON meta_pages
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON meta_pages TO crm_app;
