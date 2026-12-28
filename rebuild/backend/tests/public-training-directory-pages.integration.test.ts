import { after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, execute } from "../src/db/database.js";

if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic fixtures only");
const app = createApp(),
  tag = randomUUID().slice(0, 8);
after(async () => pool.end());
test("public synthetic hospital pharmacy and laboratory pages have bounded filtered totals and literal search", async () => {
  const types = [
    ["hospital", "hospitals"],
    ["pharmacy", "pharmacies"],
    ["laboratory", "laboratories"],
  ] as const;
  const fixture = async (
    type: string,
    label: string,
    city: string,
    isDemo: boolean,
    verified: boolean,
  ) =>
    (
      await execute(
        pool,
        "INSERT INTO organizations(name,type,city,is_demo,verified) VALUES(?,?,?,?,?)",
        [label, type, city, isDemo, verified],
      )
    ).insertId;
  for (const [type] of types) {
    await fixture(type, `Demo Directory ${tag} %_! A`, "Pune", true, true);
    await fixture(type, `Demo Directory ${tag} %_! B`, "Pune", true, true);
    await fixture(type, `Demo Directory ${tag} %_! C`, "Mumbai", true, false);
    await fixture(type, `Demo Directory ${tag} Plain`, "Pune", true, true);
    await fixture(type, `Real Directory ${tag} %_! Real`, "Pune", false, true);
    await fixture(
      type,
      `Private Directory ${tag} %_! Hidden`,
      "Pune",
      false,
      false,
    );
  }
  for (const [type, path] of types) {
    const url = "/api/v1/" + path + "/page";
    const query = {
      q: tag + " %_!",
      status: "TRAINING_VERIFIED",
      city: "Pune",
      sort: "title",
      limit: 1,
    };
    const first = await request(app).get(url).query(query);
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.deepEqual(first.body.data.meta, {
      page: 1,
      limit: 1,
      total: 2,
      hasMore: true,
    });
    const row = first.body.data.items[0];
    assert.equal(row.type, type);
    assert.equal(row.name, `Demo Directory ${tag} %_! A`);
    assert.equal(row.city, "Pune");
    assert.equal(row.isDemo, true);
    assert.equal(row.trainingVerified, true);
    assert.equal(row.status, "TRAINING_VERIFIED");
    assert.equal(first.body.data.simulationOnly, true);
    const second = await request(app)
      .get(url)
      .query({ ...query, page: 2 });
    assert.equal(second.body.data.items[0].name, `Demo Directory ${tag} %_! B`);
    assert.equal(second.body.data.meta.hasMore, false);
    const empty = await request(app)
      .get(url)
      .query({ ...query, page: 3 });
    assert.equal(empty.body.data.meta.total, 2);
    assert.deepEqual(empty.body.data.items, []);
    const all = await request(app).get(url).query({ q: tag });
    assert.equal(all.body.data.meta.total, 4);
    assert.ok(
      all.body.data.items.every(
        (x: any) => x.type === type && x.isDemo === true,
      ),
    );
    const unverified = await request(app)
      .get(url)
      .query({ q: tag, status: "TRAINING_UNVERIFIED", city: "Mumbai" });
    assert.equal(unverified.body.data.meta.total, 1);
    assert.equal(unverified.body.data.items[0].trainingVerified, false);
    assert.equal(
      (
        await request(app)
          .get(url)
          .query({ q: tag, status: "all", city: "Delhi" })
      ).body.data.meta.total,
      0,
    );
    assert.equal(
      (await request(app).get(url).query({ limit: 51 })).status,
      400,
    );
    assert.equal((await request(app).get(url).query({ page: 0 })).status, 400);
    assert.equal(
      (await request(app).get(url).query({ sort: "random" })).status,
      400,
    );
    assert.equal(
      (await request(app).get(url).query({ status: "VERIFIED" })).status,
      400,
    );
    assert.equal(
      (await request(app).get(url).query({ city: " " })).status,
      400,
    );
    assert.equal(
      (await request(app).get(url).query({ other: "bad" })).status,
      400,
    );
    const legacy = await request(app).get("/api/v1/" + path);
    assert.equal(legacy.status, 200);
    assert.ok(Array.isArray(legacy.body.data));
  }
});
