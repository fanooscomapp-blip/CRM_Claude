-- A company asks for a plan from inside the app; a platform admin activates it (there is no payment gateway).
ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS requested_plan_id uuid REFERENCES plans(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS requested_cycle text CHECK (requested_cycle IN ('monthly', 'yearly')),
  ADD COLUMN IF NOT EXISTS plan_requested_at timestamptz;
