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
export function productionApiAllowed(method: string, path: string): boolean {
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
};
export function validateRuntimeGrants(statements: string[]): boolean {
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
      allowed = requiredGrants[table];
    if (!allowed) return false;
    const privileges = match[1]!
      .split(/,(?![^()]*\))/)
      .map((x) => x.replace(/\s/g, ""));
    const collection = seen.get(table) || new Set<string>();
    for (const p of privileges) {
      if (!allowed.includes(p)) return false;
      collection.add(p);
    }
    seen.set(table, collection);
  }
  return Object.entries(requiredGrants).every(([table, privileges]) =>
    privileges.every((p) => seen.get(table)?.has(p)),
  );
}
