import { z } from "zod";
import type { LocalJob } from "./demo-local-job-controls.js";
export const jobs = [
  "reminder_delivery",
  "article_publication",
  "event_delivery",
] as const;
export const minuteNow = () => Math.floor(Date.now() / 60000);
const known = (name: string): name is LocalJob => jobs.some((x) => x === name);
export function validJob(
  job: { name: string; id?: string; data: unknown },
  now = minuteNow(),
) {
  if (
    !known(job.name) ||
    typeof job.id !== "string" ||
    !z.object({}).strict().safeParse(job.data).success ||
    !job.id.startsWith(job.name + "-")
  )
    return false;
  const raw = job.id.slice(job.name.length + 1);
  if (!/^\d{1,12}$/.test(raw)) return false;
  const m = Number(raw);
  return m <= now && m >= now - 1440;
}
