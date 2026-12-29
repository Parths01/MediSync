// Production profile is intentionally account-only. No clinical, provider,
// payment, AI, real enrollment or other demo endpoints are mounted in it.
const readOnly = new Set([
  "/health",
  "/health/ready",
  "/api/v1/system/capabilities",
  "/api/v1/auth/me",
  "/api/v1/auth/sessions",
  "/api/v1/auth/login-history",
  "/api/v1/users/me/account-export",
]);
const mutations = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/refresh",
  "/api/v1/auth/logout",
  "/api/v1/auth/logout-all",
  "/api/v1/auth/password/change",
]);
const scheduleReads = new Set([
  "/api/v1/scheduling/providers",
  "/api/v1/scheduling/me/provider",
  "/api/v1/scheduling/me/slots",
  "/api/v1/scheduling/me/bookings",
  "/api/v1/scheduling/admin/providers",
  "/api/v1/scheduling/admin/audit-summary",
]);
const scheduleWrites = new Set([
  "/api/v1/scheduling/me/provider",
  "/api/v1/scheduling/me/slots",
  "/api/v1/scheduling/me/bookings",
]);
const uuid = "[0-9a-fA-F-]{36}";
export function productionApiAllowed(
  method: string,
  path: string,
  scheduling = false,
  clientHelp = false,
): boolean {
  if (
    scheduling &&
    clientHelp &&
    method === "POST" &&
    path === "/api/v1/platform-help/gemini"
  )
    return true;
  if (scheduling) {
    if (
      (method === "GET" || method === "HEAD") &&
      (scheduleReads.has(path) ||
        new RegExp(`^/api/v1/scheduling/providers/${uuid}/slots$`).test(path))
    )
      return true;
    if (method === "POST" && scheduleWrites.has(path)) return true;
    if (
      method === "PATCH" &&
      new RegExp(
        `^/api/v1/scheduling/(admin/providers/${uuid}|me/slots/${uuid}|me/bookings/${uuid}/(cancel|reschedule))$`,
      ).test(path)
    )
      return true;
  }
  if ((method === "GET" || method === "HEAD") && readOnly.has(path))
    return true;
  if (method === "POST" && mutations.has(path)) return true;
  return (
    method === "PATCH" &&
    /^\/api\/v1\/auth\/sessions\/[0-9a-fA-F-]{36}\/revoke$/.test(path)
  );
}
export function isApiLike(path: string): boolean {
  // Do not let case/trailing-slash/encoded API lookalikes fall back to the SPA.
  const lower = path.toLowerCase();
  return (
    lower.startsWith("/api") ||
    lower.startsWith("/health") ||
    lower.startsWith("/openapi") ||
    lower.includes("%") ||
    lower.includes("\\")
  );
}

// No global/schema grants, role inheritance or access to clinical tables.
const requiredGrants: Record<string, readonly string[]> = {
  schema_migrations: ["SELECT"],
  users: ["SELECT", "UPDATE(PASSWORD_HASH)"],
  sessions: ["SELECT", "INSERT", "UPDATE"],
  login_history: ["SELECT", "INSERT"],
  demo_mfa_credentials: ["SELECT"],
  account_action_tokens: ["SELECT", "UPDATE(REVOKED_AT)"],
  production_account_provisioning: ["SELECT", "UPDATE(MUST_ROTATE,ROTATED_AT)"],
};
const schedulingGrants: Record<string, readonly string[]> = {
  scheduling_providers: [
    "SELECT",
    "INSERT",
    "UPDATE(EVIDENCE_REF,REVIEWED_AT,REVIEWED_BY,STATUS)",
  ],
  scheduling_slots: ["SELECT", "INSERT", "UPDATE(ENABLED)"],
  scheduling_bookings: ["SELECT", "INSERT", "UPDATE(SLOT_ID,STATUS)"],
  scheduling_audit: ["SELECT", "INSERT"],
};
export function validateRuntimeGrants(
  statements: string[],
  scheduling = false,
): boolean {
  const required = scheduling
    ? { ...requiredGrants, ...schedulingGrants }
    : requiredGrants;

  const seen = new Map<string, Set<string>>();
  for (const statement of statements) {
    const normalized = statement
      .replace(/`/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
    if (/WITH (GRANT|ADMIN) OPTION/.test(normalized)) return false;
    if (/^GRANT USAGE ON \*\.\* TO /.test(normalized)) continue;
    const match = normalized.match(
      /^GRANT (.+?) ON MEDISYNC_PRODUCTION\.([A-Z0-9_]+) TO /,
    );
    if (!match) return false;
    const table = match[2]!.toLowerCase(),
      allowed = required[table];
    if (!allowed) return false;
    const privileges = match[1]!
      .split(/,(?![^()]*\))/)
      .map((x) => x.replace(/\s/g, ""))
      .map((x) =>
        x.replace(
          /\(([^)]+)\)/,
          (_, cols: string) => "(" + cols.split(",").sort().join(",") + ")",
        ),
      );
    const collection = seen.get(table) || new Set<string>();
    for (const p of privileges) {
      if (!allowed.includes(p)) return false;
      collection.add(p);
    }
    seen.set(table, collection);
  }
  return Object.entries(required).every(([table, privileges]) =>
    privileges.every((p) => seen.get(table)?.has(p)),
  );
}
