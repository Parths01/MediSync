import { runAutomaticEventBatch } from "../messaging/demo-event-delivery.js";
import { deliverDueReminders } from "../messaging/inapp-delivery.js";
import { publishDueArticles } from "../content/editorial-extended.js";
import { findReminderRecipients } from "../repositories/demo-reminder-repository.js";
import { noEffects, type LocalJob } from "../jobs/demo-local-job-controls.js";

type JobResult = {
  processedCount: number;
  createdCount: number;
  publishedCount: number;
  cancelledCount: number;
};
export type LocalWork = (name: LocalJob) => Promise<JobResult>;

export function createDemoQueueWork(): LocalWork {
  // Cursor belongs to this worker instance, not the HTTP/status module.
  let cursor = 0;
  return async (name) => {
    if (name === "event_delivery") return runAutomaticEventBatch();
    if (name === "article_publication")
      return { ...noEffects(), ...(await publishDueArticles()) };
    const batch = await findReminderRecipients(cursor);
    let createdCount = 0;
    for (const id of batch) {
      createdCount += await deliverDueReminders(id);
      cursor = id;
    }
    if (batch.length < 100) cursor = 0;
    return { ...noEffects(), processedCount: batch.length, createdCount };
  };
}
