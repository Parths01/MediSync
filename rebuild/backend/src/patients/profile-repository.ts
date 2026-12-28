import { pool, rows, execute, transaction } from "../db/database.js";
import { fail } from "../http/errors.js";
import { lockActivePatient } from "./patient-policy.js";
import type { PatientProfileInput } from "./profile-input.js";
export async function readPatientProfileRow(uid: number) {
  const [p] = await rows(
    pool,
    "SELECT u.display_name AS displayName,p.phone,p.city,COALESCE(p.preferred_language,'en') AS preferredLanguage FROM users u LEFT JOIN patient_profiles p ON p.user_id=u.id WHERE u.id=? AND u.role='patient' AND u.is_active=TRUE",
    [uid],
  );
  if (!p) fail(403, "Account inactive");
  return p;
}
export async function updatePatientProfileRow(
  uid: number,
  b: PatientProfileInput,
  persistDemoLanguage: boolean,
) {
  const displayName = await transaction(async (tx) => {
    await lockActivePatient(tx, uid);
    if (b.displayName !== undefined) {
      await execute(
        tx,
        "UPDATE users SET display_name=? WHERE id=? AND role='patient' AND is_active=TRUE",
        [b.displayName, uid],
      );
    }
    await execute(
      tx,
      "INSERT INTO patient_profiles(user_id,phone,city,preferred_language) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE phone=VALUES(phone),city=VALUES(city),preferred_language=VALUES(preferred_language)",
      [uid, b.phone, b.city, b.preferredLanguage],
    );
    if (persistDemoLanguage)
      await execute(
        tx,
        "INSERT INTO demo_ui_preferences(user_id,language) VALUES(?,?) ON DUPLICATE KEY UPDATE language=VALUES(language)",
        [uid, b.preferredLanguage],
      );
    const [account] = await rows<{ displayName: string }>(
      tx,
      "SELECT display_name AS displayName FROM users WHERE id=?",
      [uid],
    );
    if (!account) fail(403, "Account inactive");
    return account.displayName;
  });
  return { ...b, displayName };
}
