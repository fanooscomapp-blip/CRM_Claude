-- Media attached to WhatsApp messages (images, voice notes, documents...). Files live on disk under MEDIA_DIR.
ALTER TABLE messages
  ADD COLUMN media_id text,     -- Meta's media id
  ADD COLUMN media_mime text,
  ADD COLUMN media_name text,
  ADD COLUMN media_path text;   -- relative path once downloaded
