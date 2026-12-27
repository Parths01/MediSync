import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  generateCollection,
  serialized,
  profiles,
} from "../../scripts/generate-postman.mjs";

const contracts = [
  "get",
  "head",
  "post",
  "put",
  "patch",
  "delete",
  "options",
  "trace",
];
test("checked-in collection reproducibly matches all exact OpenAPI source checksums", async () => {
  const generated = await generateCollection();
  const checked = await readFile(
    new URL("../../postman.collection.json", import.meta.url),
    "utf8",
  );
  assert.equal(checked, serialized(generated));
  assert.ok(generated.variable.every((v) => v.value === ""));
  assert.equal(generated.auth.type, "noauth");
});
test("profile-specific path/method parity, no live hosts, no secret body values", async () => {
  const collection = await generateCollection();
  for (const [i, p] of profiles.entries()) {
    const spec = JSON.parse(
      await readFile(new URL("../../" + p.file, import.meta.url), "utf8"),
    );
    const expected = new Set(
      Object.entries(spec.paths).flatMap(([path, item]) =>
        Object.keys(item)
          .filter((k) => contracts.includes(k))
          .map((m) => m.toUpperCase() + " " + path),
      ),
    );
    const rows = collection.item[i].item.flatMap((g) => g.item);
    const actual = new Set(rows.map((r) => r.name));
    assert.deepEqual([...actual].sort(), [...expected].sort());
    assert.equal(rows.length, expected.size);
    for (const r of rows) {
      assert.ok(r.request.url.raw.startsWith("{{" + p.base + "}}/"));
      assert.equal(r.response.length, 0);
      if (r.request.body) {
        assert.ok(
          Object.values(JSON.parse(r.request.body.raw)).every(
            (v) => v === null,
          ),
        );
      }
      for (const h of r.request.header) {
        assert.notEqual(h.key.toLowerCase(), "cookie");
        assert.notEqual(h.key.toLowerCase(), "authorization");
        if (h.key === "Origin") assert.equal(h.value, "{{" + p.origin + "}}");
      }
      if (r.request.auth.type === "bearer")
        assert.equal(r.request.auth.bearer[0].value, "{{demoPassportBearer}}");
    }
  }
});
