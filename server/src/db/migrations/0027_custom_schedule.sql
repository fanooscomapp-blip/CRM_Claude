-- A contract can be paid in instalments the team sets by hand (each with its own date and amount),
-- besides the fixed cycles.
ALTER TABLE contracts DROP CONSTRAINT contracts_billing_cycle_check;
ALTER TABLE contracts ADD CONSTRAINT contracts_billing_cycle_check
  CHECK (billing_cycle IN ('none', 'once', 'monthly', 'quarterly', 'semiannual', 'yearly', 'custom'));
