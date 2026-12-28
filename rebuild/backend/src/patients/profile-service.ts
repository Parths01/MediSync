import type { User } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { fail } from "../http/errors.js";
import { profileInput } from "./profile-input.js";
import {
  readPatientProfileRow,
  updatePatientProfileRow,
} from "./profile-repository.js";
function patientOnly(user: User) {
  if (user.role !== "patient") fail(403, "Patient account required");
}
export async function readPatientProfile(user: User) {
  patientOnly(user);
  return readPatientProfileRow(user.id);
}
export async function updatePatientProfile(user: User, body: unknown) {
  patientOnly(user);
  const input = profileInput.parse(body);
  return updatePatientProfileRow(
    user.id,
    input,
    Boolean(user.isDemo && config.ENABLE_DEMO_DATA),
  );
}
