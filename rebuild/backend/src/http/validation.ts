import { z } from "zod";
export const id = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number),
  ])
  .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER));
export const text = (max: number) => z.string().trim().min(1).max(max);
export const date = z.iso.date();
export const timestamp = z.iso
  .datetime({ offset: true })
  .transform((x) => new Date(x))
  .transform((x) => x.toISOString().slice(0, 19).replace("T", " "));
export const status = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
] as const;
export const transitions: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED", "NO_SHOW"],
  CHECKED_IN: ["IN_PROGRESS", "CANCELLED"],
  IN_PROGRESS: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};
export const canTransition = (from: string, to: string) =>
  transitions[from]?.includes(to) === true;
export const unitFor = {
  weight: "kg",
  heart_rate: "bpm",
  blood_glucose: "mg/dL",
  temperature: "°C",
  oxygen_saturation: "%",
  sleep: "h",
  water: "mL",
  steps: "steps",
  systolic_bp: "mmHg",
  diastolic_bp: "mmHg",
} as const;

export const metricBounds: Record<keyof typeof unitFor, [number, number]> = {
  weight: [0.1, 1000],
  heart_rate: [1, 350],
  blood_glucose: [1, 2000],
  temperature: [20, 50],
  oxygen_saturation: [0, 100],
  sleep: [0, 24],
  water: [0, 30000],
  steps: [0, 200000],
  systolic_bp: [1, 350],
  diastolic_bp: [1, 300],
};

export type RequestStatus = "REQUESTED" | "REVIEWED" | "DECLINED" | "CANCELLED";
export function canReviewRequest(
  status: RequestStatus,
  next: RequestStatus,
  actor: "patient" | "reviewer",
) {
  return (
    status === "REQUESTED" &&
    (actor === "patient"
      ? next === "CANCELLED"
      : ["REVIEWED", "DECLINED"].includes(next))
  );
}

export type IntakeStatus =
  "REQUESTED" | "RESERVED" | "DECLINED" | "CANCELLED" | "RELEASED";
export function canIntakeTransition(
  from: IntakeStatus,
  to: IntakeStatus,
  provider: boolean,
) {
  return provider
    ? (from === "REQUESTED" && ["RESERVED", "DECLINED"].includes(to)) ||
        (from === "RESERVED" && to === "RELEASED")
    : from === "REQUESTED" && to === "CANCELLED";
}
