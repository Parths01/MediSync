import { ZodError } from "zod";
import type { ErrorRequestHandler, Response } from "express";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function fail(status: number, message: string): never {
  throw new ApiError(status, message);
}
export function send(
  res: Response,
  data: unknown,
  message = "Operation completed successfully",
  status = 200,
) {
  return res.status(status).json({ success: true, message, data });
}
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ success: false, message: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: "Invalid input",
      issues: err.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    return;
  }
  if (err?.code === "ER_DUP_ENTRY") {
    res.status(409).json({
      success: false,
      message: "This resource already exists or is reserved",
    });
    return;
  }
  if (err?.type === "entity.parse.failed") {
    res.status(400).json({ success: false, message: "Invalid JSON" });
    return;
  }
  console.error("Request failure", err?.code || err?.name || "unknown");
  res
    .status(503)
    .json({ success: false, message: "Service is temporarily unavailable" });
};
