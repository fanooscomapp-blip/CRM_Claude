import { systemQuery } from '../db/index.js';
import { sendContractReminders } from './contracts.js';

// Turns tasks that are about to be due into in-app notifications for their assignee.
// Runs across all companies with the platform connection; each notification row keeps its tenant_id.
export async function sendDueReminders() {
  const { rowCount } = await systemQuery(
    `WITH due AS (
       UPDATE tasks SET reminded_at = now()
        WHERE done_at IS NULL AND reminded_at IS NULL
          AND due_at <= now() + interval '15 minutes' AND due_at > now() - interval '1 day'
       RETURNING tenant_id, assigned_to, id, lead_id, title, due_at)
     INSERT INTO notifications (tenant_id, user_id, type, title, lead_id, task_id, due_at)
     SELECT tenant_id, assigned_to, 'task_due', title, lead_id, id, due_at FROM due`);
  return rowCount;
}

export function startReminders() {
  const tick = () => sendDueReminders().catch((err) => console.error('reminders failed:', err.message));
  tick();
  setInterval(tick, 60 * 1000).unref();
  // Contracts move by the day, not the minute: twice an hour is plenty.
  const slow = () => sendContractReminders().catch((err) => console.error('contract reminders failed:', err.message));
  slow();
  setInterval(slow, 30 * 60 * 1000).unref();
}
