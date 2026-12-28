import { rows, type Sql } from "../db/database.js";
import { fail } from "../http/errors.js";
export async function lockActivePatient(tx: Sql, uid: number) {
  if (
    !(
      await rows(
        tx,
        "SELECT id FROM users WHERE id=? AND role='patient' AND is_active=TRUE FOR UPDATE",
        [uid],
      )
    ).length
  )
    fail(403, "Account inactive");
}
