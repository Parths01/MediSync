// Invoked only under the existing dedicated authenticated Redis fixture.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Redis } from "ioredis";
import { config } from "../src/config/config.js";
import {
  getPublicTaxonomy,
  publicTaxonomyCategories,
} from "../src/search/public-taxonomy-redis.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA ||
  !config.ENABLE_DEMO_QUEUE ||
  config.DEMO_QUEUE_TOPOLOGY !== "loopback"
)
  throw Error("Dedicated Redis and synthetic configuration required");
test("actual Redis fixed public taxonomy hit, bounded TTL, invalid payload rejected", async () => {
  const redis = new Redis({
    host: "127.0.0.1",
    port: config.DEMO_QUEUE_REDIS_PORT,
    password: config.DEMO_QUEUE_REDIS_PASSWORD,
    connectTimeout: 1000,
    commandTimeout: 1000,
    lazyConnect: true,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  });
  redis.on("error", () => {});
  const key = config.DB_NAME + ":public-synthetic-taxonomy:v1";
  const taxonomy = {
    cities: [{ city: "Pune" }],
    categories: publicTaxonomyCategories,
    specialties: [{ id: 1, name: "General Practice" }],
  };
  let loads = 0;
  const load = async () => {
    loads++;
    return taxonomy;
  };
  try {
    await redis.connect();
    // This unique cache key is reserved for the dedicated CI fixture only.
    await redis.del(key);
    assert.deepEqual(await getPublicTaxonomy(load), taxonomy);
    assert.equal(loads, 1);
    assert.deepEqual(JSON.parse((await redis.get(key))!), taxonomy);
    const ttl = await redis.pttl(key);
    assert.ok(ttl > 0 && ttl <= 15000);
    assert.deepEqual(await getPublicTaxonomy(load), taxonomy);
    assert.equal(loads, 1);
    for (const raw of [
      JSON.stringify({ ...taxonomy, private: "not-public" }),
      JSON.stringify({ ...taxonomy, cities: [{ city: "Private patient" }] }),
      "x".repeat(4500),
    ]) {
      await redis.set(key, raw, "EX", 15);
      const before = loads;
      assert.deepEqual(await getPublicTaxonomy(load), taxonomy);
      assert.equal(loads, before + 1);
    }
    await redis.set(key, JSON.stringify(taxonomy)); // no TTL is not trusted
    const before = loads;
    assert.deepEqual(await getPublicTaxonomy(load), taxonomy);
    assert.equal(loads, before + 1);
    assert.ok((await redis.pttl(key)) > 0);
  } finally {
    await redis.del(key).catch(() => {});
    redis.disconnect();
  }
});
