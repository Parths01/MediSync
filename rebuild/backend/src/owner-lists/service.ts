import { config } from "../config.js";
import { fail } from "../errors.js";
import type { User } from "../auth.js";
import { parseOwnerListQuery } from "./query.js";
import { readOwnMetadata } from "./repository.js";
export async function getPrivateOwnerList(user: User, raw: unknown) {
  if (
    config.NODE_ENV === "production" ||
    !config.ENABLE_DEMO_DATA ||
    !user.isDemo ||
    user.role !== "patient"
  )
    fail(403, "Private synthetic patient lists only");
  return readOwnMetadata(user.id, parseOwnerListQuery(raw));
}
