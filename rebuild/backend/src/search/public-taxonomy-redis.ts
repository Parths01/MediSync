// Only the fixed, public synthetic search-options payload is eligible.
// No user-controlled cache keys, personal data, search results or HTTP caching.
import { Redis } from "ioredis";
import { z } from "zod";
import { config } from "../config/config.js";
export const publicTaxonomyCategories = [
  "doctor",
  "hospital",
  "pharmacy",
  "laboratory",
  "insurer",
  "medicine",
  "lab_test",
  "article",
] as const;
const cities = [
  "Pune",
  "Mumbai",
  "Delhi",
  "Bengaluru",
  "Hyderabad",
  "Chennai",
  "Nagpur",
  "Ahmedabad",
  "Kolkata",
] as const;
const specialties = [
  "General Practice",
  "Cardiology",
  "Dermatology",
  "Pediatrics",
  "Orthopedics",
  "Neurology",
  "Ophthalmology",
  "Psychiatry",
] as const;
const schema = z
  .object({
    cities: z
      .array(z.object({ city: z.enum(cities) }).strict())
      .max(cities.length),
    categories: z.tuple([
      z.literal("doctor"),
      z.literal("hospital"),
      z.literal("pharmacy"),
      z.literal("laboratory"),
      z.literal("insurer"),
      z.literal("medicine"),
      z.literal("lab_test"),
      z.literal("article"),
    ]),
    specialties: z
      .array(
        z
          .object({
            id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            name: z.enum(specialties),
          })
          .strict(),
      )
      .max(specialties.length),
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.cities.map((x) => x.city)).size === v.cities.length &&
      new Set(v.specialties.map((x) => x.name)).size === v.specialties.length &&
      new Set(v.specialties.map((x) => x.id)).size === v.specialties.length,
  );
const key = config.DB_NAME + ":public-synthetic-taxonomy:v1";
const ttl = 15;
const maxBytes = 4096;
const client = () => {
  const redis = new Redis({
    host:
      config.DEMO_QUEUE_TOPOLOGY === "private_container"
        ? "redis"
        : "127.0.0.1",
    port: config.DEMO_QUEUE_REDIS_PORT,
    password: config.DEMO_QUEUE_REDIS_PASSWORD,
    lazyConnect: true,
    connectTimeout: 500,
    commandTimeout: 500,
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    retryStrategy: () => null,
  });
  redis.on("error", () => {
    /* no infrastructure details or secrets in logs */
  });
  return redis;
};
function enabled() {
  return (
    config.NODE_ENV !== "production" &&
    config.ENABLE_DEMO_DATA &&
    config.ENABLE_DEMO_QUEUE &&
    config.PRODUCTION_PROFILE === "disabled"
  );
}
type PublicTaxonomy = {
  cities: { city: string }[];
  categories: readonly string[];
  specialties: { id: number; name: string }[];
};
export async function getPublicTaxonomy(
  load: () => Promise<PublicTaxonomy>,
): Promise<PublicTaxonomy> {
  if (!enabled()) return load();
  const redis = client();
  try {
    await redis.connect();
    // One bounded atomic read, never deserialize unbounded remote bytes.
    const result = await redis.eval(
      "local t=redis.call('PTTL',KEYS[1]); if t<=0 or t>tonumber(ARGV[1]) then return false end; return redis.call('GETRANGE',KEYS[1],0,tonumber(ARGV[2]))",
      1,
      key,
      ttl * 1000,
      maxBytes,
    );
    if (typeof result === "string" && Buffer.byteLength(result) <= maxBytes) {
      try {
        const parsed = schema.safeParse(JSON.parse(result));
        if (parsed.success) return parsed.data;
      } catch {
        /* malformed value: use authoritative source */
      }
    }
  } catch {
    // Optional cache failure must not fail valid public DB-backed requests.
    redis.disconnect();
    return load();
  } finally {
    redis.disconnect();
  }
  const fresh = await load(); // database failures propagate; never fake data.
  const parsed = schema.safeParse(fresh);
  if (parsed.success) {
    const value = JSON.stringify(parsed.data);
    if (Buffer.byteLength(value) <= maxBytes) {
      const writer = client();
      try {
        await writer.connect();
        await writer.set(key, value, "EX", ttl);
      } catch {
        /* optional cache unavailable */
      } finally {
        writer.disconnect();
      }
    }
  }
  return fresh;
}
