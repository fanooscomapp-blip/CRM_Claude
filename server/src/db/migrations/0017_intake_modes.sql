-- Each company decides, per source, whether what arrives waits for review or becomes a deal straight away.
ALTER TABLE meta_pages
  ADD COLUMN comments_mode text NOT NULL DEFAULT 'review' CHECK (comments_mode IN ('pipeline', 'review')),
  ADD COLUMN ig_comments_mode text NOT NULL DEFAULT 'review' CHECK (ig_comments_mode IN ('pipeline', 'review'));
-- Finds the deal a person's earlier message already became, so their next message joins it instead of opening another.
CREATE INDEX intake_items_sender_idx ON intake_items (tenant_id, channel, sender_key) WHERE lead_id IS NOT NULL;
