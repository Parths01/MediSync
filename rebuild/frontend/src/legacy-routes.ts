// Explicit old Next.js routes. No old IDs, arbitrary query strings, or
// clinical/administrator claims are translated into newer privileges.
export const legacyRouteMappings = [
  { path: "/profile", target: "/dashboard/profile", scope: "patient" },
  { path: "/history", target: "/dashboard/records", scope: "patient" },
  { path: "/appointments/new", target: "/dashboard/doctors", scope: "patient" },
  { path: "/contact", target: "/help", scope: "public" },
  { path: "/admin", target: "/dashboard", scope: "admin" },
  { path: "/admin/reports", target: "/dashboard/audit", scope: "admin" },
  { path: "/admin/insights", target: "/dashboard/audit", scope: "admin" },
] as const;
export const retiredLegacyRoutes = [
  "/symptoms",
  "/ai-assistant",
  "/admin/ai",
  "/admin/doctors",
  "/admin/appointments",
  "/admin/feedback",
] as const;
export type LegacyRoute = (typeof legacyRouteMappings)[number];

export function safeWorkspaceReturn(value: unknown): string {
  // After a security operation revokes sessions, never automatically reopen
  // the sensitive security workflow; sign-in goes to the normal overview.
  if (typeof value === "string" && /^\/dashboard\/security(?:\/|$)/.test(value))
    return "/dashboard";
  if (
    typeof value === "string" &&
    legacyRouteMappings.some((r) => r.scope !== "public" && r.path === value)
  )
    return value;
  if (
    typeof value !== "string" ||
    !/^\/dashboard(?:\/[A-Za-z0-9_-]+)*$/.test(value)
  )
    return "/dashboard";
  return value;
}
