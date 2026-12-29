import {
  probeDevelopmentDatabase,
  probeRestrictedDatabase,
} from "../repositories/readiness-repository.js";
import { makeReadinessProbe } from "./readiness-probe.js";
const development = makeReadinessProbe(probeDevelopmentDatabase);
const production = makeReadinessProbe(probeRestrictedDatabase);
export function databaseReadiness(restrictedProduction: boolean) {
  return restrictedProduction ? production() : development();
}
