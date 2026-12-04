-- Messenger and Instagram direct messages as lead sources, next to lead forms and comments.
ALTER TABLE meta_pages
  ADD COLUMN messages_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN messages_mode text NOT NULL DEFAULT 'review' CHECK (messages_mode IN ('pipeline', 'review')),
  ADD COLUMN ig_messages_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN ig_messages_mode text NOT NULL DEFAULT 'review' CHECK (ig_messages_mode IN ('pipeline', 'review'));
ALTER TABLE intake_items DROP CONSTRAINT intake_items_channel_check;
ALTER TABLE intake_items ADD CONSTRAINT intake_items_channel_check
  CHECK (channel IN ('email', 'facebook_comment', 'instagram_comment', 'facebook_lead', 'instagram_lead', 'messenger', 'instagram_message', 'api'));
