import type { RequestHandler } from "express";

// Explicit retirement notices for old incompatible API contracts. Never
// transfer old session cookies, IDs, request bodies or query parameters.
const routes = [
  {
    method: "PATCH",
    path: /^\/api\/v1\/patient\/profile$/,
    successor: "PATCH /api/v1/patients/profile",
  },
  {
    method: "GET",
    path: /^\/api\/v1\/patient\/appointments$/,
    successor: "GET /api/v1/appointments",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/patient\/appointments$/,
    successor: "POST /api/v1/appointments",
  },
  {
    method: "GET",
    path: /^\/api\/v1\/patient\/history$/,
    successor: "GET /api/v1/medical-records",
  },
  { method: "POST", path: /^\/api\/v1\/patient\/history$/, successor: null },
  {
    method: "GET",
    path: /^\/api\/v1\/patient\/doctors\/[1-9]\d{0,15}\/availability$/,
    successor: "GET /api/v1/doctors",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/patient\/appointments\/[1-9]\d{0,15}\/cancel$/,
    successor: "GET /api/v1/appointments",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/patient\/contact$/,
    successor: "POST /api/v1/support",
  },
  { method: "POST", path: /^\/api\/v1\/patient\/feedback$/, successor: null },
  {
    method: "POST",
    path: /^\/api\/v1\/patient\/symptom-check$/,
    successor: null,
  },
  { method: "GET", path: /^\/api\/v1\/auth\/csrf$/, successor: null },
] as const;
export function legacyApiHint(method: string, path: string) {
  return routes.find((r) => r.method === method && r.path.test(path));
}
export const legacyApiNotice: RequestHandler = (req, res, next) => {
  const route = legacyApiHint(req.method, req.path);
  if (!route) {
    next();
    return;
  }
  if (route.successor) {
    const path = route.successor.split(" ")[1];
    res.set("Link", "<" + path + '>; rel="successor-version"');
  }
  res
    .set("Cache-Control", "no-store")
    .status(410)
    .json({
      success: false,
      message: route.successor
        ? "Legacy API retired. Use " +
          route.successor +
          " with the current contract and authorization. Legacy identifiers are not transferred."
        : "Legacy API retired. No equivalent authorized workflow is enabled.",
    });
};
