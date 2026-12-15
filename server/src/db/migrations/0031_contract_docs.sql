-- The contract as a printed document. The customer's legal details go on their account, the signing details on the
-- contract, and the company's own wording (title, intro, clauses) is kept in tenant_settings under 'contract_template'.
ALTER TABLE customers
  ADD COLUMN cr_number text,       -- commercial register number
  ADD COLUMN tax_number text,
  ADD COLUMN signatory text,       -- who signs for the customer
  ADD COLUMN legal_address text;
ALTER TABLE contracts
  ADD COLUMN sign_date date,
  ADD COLUMN sign_place text,
  ADD COLUMN quote_id uuid REFERENCES quotes(id) ON DELETE SET NULL;  -- the quote the contract refers to
