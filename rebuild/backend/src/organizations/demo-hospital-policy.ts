import { rows, type Sql } from "../db/database.js";
import { fail } from "../http/errors.js";
type Gate =
  "appointments_open" | "training_intake_open" | "staff_scheduling_open";
// Local demo workflow controls only. Organization lock serializes policy changes
// with new exercises; existing reservations/records are never cancelled.
export async function assertDemoHospitalGate(
  tx: Sql,
  hospitalId: number | null,
  gate: Gate,
) {
  if (hospitalId === null) return;
  const [org] = await rows<{ id: number }>(
    tx,
    "SELECT id FROM organizations WHERE id=? AND type='hospital' AND is_demo=TRUE FOR SHARE",
    [hospitalId],
  );
  if (!org) return;
  const [rule] = await rows<{ enabled: number }>(
    tx,
    `SELECT ${gate} AS enabled FROM demo_hospital_service_settings WHERE hospital_id=? FOR SHARE`,
    [hospitalId],
  );
  if (rule && !rule.enabled)
    fail(409, "This synthetic hospital workflow is temporarily closed");
}
