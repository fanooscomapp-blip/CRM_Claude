-- Core CRM: tasks/calendar, richer activity log, lead fields, password reset.

ALTER TABLE leads
  ADD COLUMN expected_close date,
  ADD COLUMN lost_reason text,
  ADD COLUMN stage_changed_at timestamptz NOT NULL DEFAULT now();
UPDATE leads SET stage_changed_at = updated_at;

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  lead_id uuid,
  assigned_to uuid NOT NULL,
  created_by uuid,
  type text NOT NULL DEFAULT 'task' CHECK (type IN ('task','call','meeting','follow_up')),
  title text NOT NULL,
  notes text,
  due_at timestamptz NOT NULL,
  duration_min int CHECK (duration_min > 0),
  done_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, lead_id) REFERENCES leads(tenant_id, id) ON DELETE CASCADE,
  FOREIGN KEY (tenant_id, assigned_to) REFERENCES users(tenant_id, id)
);
CREATE INDEX tasks_tenant_due_idx ON tasks (tenant_id, due_at);
CREATE INDEX tasks_tenant_assignee_idx ON tasks (tenant_id, assigned_to, done_at);
CREATE INDEX tasks_lead_idx ON tasks (tenant_id, lead_id);

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tasks
  USING (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON tasks TO crm_app;

-- Single-use, hashed, short-lived password reset tokens (platform-level, never exposed to tenants).
CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
