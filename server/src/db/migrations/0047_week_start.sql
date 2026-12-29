-- The day a company's week starts on: 0 Sunday, 1 Monday, 6 Saturday. "This week" on the dashboard and the
-- tasks calendar follow it.
ALTER TABLE tenants ADD COLUMN week_start smallint NOT NULL DEFAULT 0 CHECK (week_start IN (0, 1, 6));
