-- Team hierarchy: every user may report to a manager; each role says how far its holders can see.
ALTER TABLE users ADD COLUMN manager_id uuid;
ALTER TABLE users ADD FOREIGN KEY (tenant_id, manager_id) REFERENCES users(tenant_id, id) ON DELETE SET NULL (manager_id);
CREATE INDEX users_manager_idx ON users (tenant_id, manager_id);

-- own  = only their own records
-- team = their own plus everyone below them in the reporting tree, at any depth
-- all  = the whole company
ALTER TABLE roles ADD COLUMN scope text NOT NULL DEFAULT 'own' CHECK (scope IN ('own','team','all'));
UPDATE roles SET scope = 'all' WHERE is_system OR permissions ? 'leads.view_all';

INSERT INTO roles (tenant_id, name, permissions, scope)
SELECT t.id, 'Team Leader', '["leads.create","leads.edit","leads.assign"]'::jsonb, 'team'
  FROM tenants t WHERE NOT EXISTS (SELECT 1 FROM roles r WHERE r.tenant_id = t.id AND r.name = 'Team Leader');
