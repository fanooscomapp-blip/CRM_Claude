-- A contract is written, sent, then signed. Money falls due and reminders go out only once it is signed; before
-- that it is a document. Everything that existed before this was signed already.
ALTER TABLE contracts ADD COLUMN stage text NOT NULL DEFAULT 'signed' CHECK (stage IN ('draft', 'sent', 'signed')), ADD COLUMN signed_at timestamptz;
UPDATE contracts SET signed_at = created_at;
ALTER TABLE contracts ALTER COLUMN stage SET DEFAULT 'draft';
-- The account behind a deal can be opened before the deal is won, to hold its documents, its legal details and a
-- contract being prepared. Until a deal is won or a contract signed it is a prospect, and stays out of the customers list.
ALTER TABLE customers ADD COLUMN is_prospect boolean NOT NULL DEFAULT false;
