import axios from "axios";
import { z } from "zod";

const kindSchema = z.enum(["hospital", "pharmacy", "laboratory"]);
const statusSchema = z.enum(["TRAINING_VERIFIED", "TRAINING_UNVERIFIED"]);
const endpoints = {
  hospital: "/hospitals/page",
  pharmacy: "/pharmacies/page",
  laboratory: "/laboratories/page",
} as const;

export const trainingDirectoryFiltersSchema = z
  .object({
    q: z.string().trim().max(100),
    city: z.string().trim().max(100),
    status: z.enum(["all", "TRAINING_VERIFIED", "TRAINING_UNVERIFIED"]),
    sort: z.enum(["recent", "oldest", "title"]),
    limit: z.number().int().min(1).max(50),
  })
  .strict();
const pageSchema = z.number().int().min(1).max(100);

const trainingRowSchema = z
  .object({
    id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    title: z.string().min(1).max(160),
    name: z.string().min(1).max(160),
    city: z.string().max(100),
    type: kindSchema,
    status: statusSchema,
    observedAt: z.iso.datetime(),
    isDemo: z.literal(true),
    trainingVerified: z.boolean(),
  })
  .strict()
  .refine(
    (x) =>
      x.name === x.title &&
      x.trainingVerified === (x.status === "TRAINING_VERIFIED"),
  );
const directoryPageSchema = z
  .object({
    items: z.array(trainingRowSchema).max(50),
    meta: z
      .object({
        page: pageSchema,
        limit: z.number().int().min(1).max(50),
        total: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
        hasMore: z.boolean(),
      })
      .strict(),
    simulationOnly: z.literal(true),
  })
  .strict();
const envelopeSchema = z
  .object({
    success: z.literal(true),
    message: z.string(),
    data: directoryPageSchema,
  })
  .strict();

export type TrainingDirectoryKind = z.infer<typeof kindSchema>;
export type TrainingDirectoryFilters = z.infer<
  typeof trainingDirectoryFiltersSchema
>;
export type TrainingDirectoryPage = z.infer<typeof directoryPageSchema>;
export type TrainingDirectoryFailure = "filters" | "unavailable" | "connection";

export class PublicTrainingDirectoryError extends Error {
  constructor(public reason: TrainingDirectoryFailure) {
    super("Fictional public directory request failed");
  }
}

// The endpoint is picked from a closed list, never accepted from a caller as
// a raw URL. Query values are serialized as literal URLSearchParams values.
export function buildTrainingDirectoryRequest(
  kind: TrainingDirectoryKind,
  raw: TrainingDirectoryFilters,
  page: number,
) {
  const checkedKind = kindSchema.parse(kind);
  const checkedPage = pageSchema.parse(page);
  const filters = trainingDirectoryFiltersSchema.parse(raw);
  const params = new URLSearchParams({
    page: String(checkedPage),
    limit: String(filters.limit),
    status: filters.status,
    sort: filters.sort,
  });
  if (filters.q) params.set("q", filters.q);
  if (filters.city) params.set("city", filters.city);
  return {
    path: endpoints[checkedKind],
    params,
    page: checkedPage,
    limit: filters.limit,
    kind: checkedKind,
  };
}

export function parseTrainingDirectoryResponse(
  raw: unknown,
  kind: TrainingDirectoryKind,
  page: number,
  limit: number,
): TrainingDirectoryPage {
  const result = envelopeSchema.safeParse(raw);
  if (!result.success) throw new PublicTrainingDirectoryError("connection");
  const { items, meta } = result.data.data;
  if (
    meta.page !== page ||
    meta.limit !== limit ||
    meta.hasMore !== page * limit < meta.total ||
    items.length > limit ||
    items.length > Math.max(0, meta.total - (page - 1) * limit) ||
    items.some((x) => x.type !== kind) ||
    new Set(items.map((x) => x.id)).size !== items.length
  )
    throw new PublicTrainingDirectoryError("connection");
  return result.data.data;
}

// Same-origin API prefix is the existing Vite dev/preview proxy and production
// reverse proxy route. Fetch adapter explicitly omits even same-origin account
// credentials; no redirects, cache, authorization headers or raw errors.
const publicDirectoryTransport = axios.create({
  baseURL: "/api/v1",
  allowAbsoluteUrls: false,
  adapter: "fetch",
  timeout: 15_000,
  withCredentials: false,
  withXSRFToken: false,
  headers: { Accept: "application/json" },
  fetchOptions: { cache: "no-store", mode: "same-origin", redirect: "error" },
});

export async function loadTrainingDirectory(
  kind: TrainingDirectoryKind,
  filters: TrainingDirectoryFilters,
  page: number,
  signal: AbortSignal,
): Promise<TrainingDirectoryPage> {
  let req: ReturnType<typeof buildTrainingDirectoryRequest>;
  try {
    req = buildTrainingDirectoryRequest(kind, filters, page);
  } catch {
    throw new PublicTrainingDirectoryError("filters");
  }
  try {
    const response = await publicDirectoryTransport.get<unknown>(req.path, {
      params: req.params,
      signal,
    });
    signal.throwIfAborted();
    return parseTrainingDirectoryResponse(
      response.data,
      req.kind,
      req.page,
      req.limit,
    );
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof PublicTrainingDirectoryError) throw error;
    // Expose neither Axios request metadata nor server-provided content.
    if (axios.isAxiosError(error) && error.response?.status === 404)
      throw new PublicTrainingDirectoryError("unavailable");
    throw new PublicTrainingDirectoryError("connection");
  }
}
