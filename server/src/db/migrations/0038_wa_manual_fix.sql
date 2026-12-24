-- A number that runs with the mobile app can only have come through Meta's sign-up, even when Meta sent no portfolio id:
-- those companies do not need the manual form.
UPDATE tenants t SET wa_manual = false
 WHERE wa_manual AND NOT EXISTS (SELECT 1 FROM whatsapp_connections w WHERE w.tenant_id = t.id AND w.mode <> 'coexistence');
