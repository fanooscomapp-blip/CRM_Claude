-- Entering a WhatsApp number's IDs and token by hand is for the platform's own numbers (the test number, numbers of the
-- portfolio that owns the Meta app, which Meta's sign-up refuses). Companies connect with the button; the platform
-- switches the manual form on per company.
ALTER TABLE tenants ADD COLUMN wa_manual boolean NOT NULL DEFAULT false;
-- Companies connected by hand so far keep the form.
UPDATE tenants t SET wa_manual = true WHERE EXISTS (SELECT 1 FROM whatsapp_connections w WHERE w.tenant_id = t.id AND w.business_id IS NULL);
