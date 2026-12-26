-- WhatsApp: who decides that a chat is a deal.
--   auto   = every new number that writes becomes a card in the pipeline (how it worked until now)
--   manual = messages stay in the chat screen; someone opens a deal for the ones that are real customers
-- New companies start on manual: a company number also receives suppliers, staff and wrong numbers.
-- Companies already connected keep what they have.
ALTER TABLE tenants ADD COLUMN wa_lead_mode text NOT NULL DEFAULT 'manual' CHECK (wa_lead_mode IN ('auto', 'manual'));
UPDATE tenants t SET wa_lead_mode = 'auto' WHERE EXISTS (SELECT 1 FROM whatsapp_connections c WHERE c.tenant_id = t.id);

-- A number marked "not a customer": it never opens a deal and its chat leaves the list.
ALTER TABLE contacts ADD COLUMN wa_ignored boolean NOT NULL DEFAULT false;

-- A chat the customer wrote in while connected, as opposed to old chats imported from the phone app.
-- On manual, live chats that nobody owns yet are shown to everyone who works the chat screen.
ALTER TABLE conversations ADD COLUMN live boolean NOT NULL DEFAULT false;
UPDATE conversations cv SET live = true
 WHERE cv.unread > 0 OR EXISTS (SELECT 1 FROM leads l WHERE l.contact_id = cv.contact_id AND l.source = 'whatsapp');
