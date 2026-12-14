-- Task reminders: when to remind (minutes before the task), the moment that works out to (moved by a snooze), and
-- whether the pop-up was dismissed. People choose for themselves whether reminders and a morning summary are emailed.
ALTER TABLE tasks
  ADD COLUMN remind_minutes int NOT NULL DEFAULT 15 CHECK (remind_minutes BETWEEN 0 AND 10080),
  ADD COLUMN remind_at timestamptz,
  ADD COLUMN popup_dismissed_at timestamptz;
UPDATE tasks SET remind_at = due_at - interval '15 minutes';
-- Tasks already past when this ships stay quiet: no flood of pop-ups for old work.
UPDATE tasks SET popup_dismissed_at = now() WHERE due_at < now();
ALTER TABLE tasks ALTER COLUMN remind_at SET NOT NULL;
CREATE INDEX tasks_remind_idx ON tasks (assigned_to, remind_at) WHERE done_at IS NULL AND popup_dismissed_at IS NULL;

ALTER TABLE users
  ADD COLUMN email_reminders boolean NOT NULL DEFAULT false,
  ADD COLUMN email_digest boolean NOT NULL DEFAULT false,
  ADD COLUMN digest_sent_on date;

-- Quote approvals: a quote that falls under the company's rule waits for a manager above its author before it can
-- be sent. approved_total / approved_discount remember what was approved, so a later price change asks again.
ALTER TABLE quotes
  ADD COLUMN approval text CHECK (approval IN ('pending', 'approved', 'rejected')),
  ADD COLUMN approval_requested_at timestamptz,
  ADD COLUMN approval_by uuid,
  ADD COLUMN approval_at timestamptz,
  ADD COLUMN approval_note text,
  ADD COLUMN approved_total numeric(14,2),
  ADD COLUMN approved_discount numeric(6,2);
CREATE INDEX quotes_approval_idx ON quotes (tenant_id) WHERE approval = 'pending';
