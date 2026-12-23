-- A payment received: how it came, and optionally the transfer slip, which is kept among the customer's documents.
ALTER TABLE contract_dues
  ADD COLUMN paid_method text CHECK (paid_method IN ('transfer', 'cash', 'cheque', 'card', 'wallet', 'other')),
  ADD COLUMN receipt_file_id uuid REFERENCES customer_files(id) ON DELETE SET NULL;
