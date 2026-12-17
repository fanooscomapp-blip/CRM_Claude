-- A contract can need a manager's approval before it is printed, the way a quote does before it is sent.
-- The approval covers the value it was given for: a contract whose value changed afterwards asks again.
ALTER TABLE contracts
  ADD COLUMN approval text CHECK (approval IN ('pending', 'approved', 'rejected')),
  ADD COLUMN approval_requested_at timestamptz,
  ADD COLUMN approval_by uuid,
  ADD COLUMN approval_at timestamptz,
  ADD COLUMN approval_note text,
  ADD COLUMN approved_value numeric(14,2);
