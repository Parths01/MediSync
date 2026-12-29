import { pool, rows } from "../db/database.js";

// Restrict the scan to opted-in, active synthetic patients. No external effects.
export async function findReminderRecipients(afterId: number) {
  const batch = await rows<{ id: number }>(
    pool,
    "SELECT u.id FROM users u JOIN demo_notification_delivery_preferences p ON p.user_id=u.id WHERE u.id>? AND u.role='patient' AND u.is_demo=TRUE AND u.is_active=TRUE AND p.reminder_delivery=TRUE ORDER BY u.id LIMIT 100",
    [afterId],
  );
  return batch.map((row) => Number(row.id));
}
