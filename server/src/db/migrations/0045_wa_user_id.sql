-- WhatsApp usernames: a person who took a username can write without showing their phone number. Meta then
-- identifies them by a business-scoped user ID (BSUID, like "EG.13491208655302741918") and sends no phone.
-- A contact can therefore exist with a WhatsApp ID and no phone; the phone is added if it shows up later.
ALTER TABLE contacts ADD COLUMN wa_user_id text;
ALTER TABLE contacts ADD COLUMN wa_username text;
CREATE UNIQUE INDEX contacts_wa_user_key ON contacts (tenant_id, wa_user_id) WHERE wa_user_id IS NOT NULL;
