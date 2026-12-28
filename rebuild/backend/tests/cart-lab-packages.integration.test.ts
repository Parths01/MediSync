import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app.js";
import { config } from "../src/config/config.js";
import { pool, rows, execute } from "../src/db/database.js";
import { todayIST } from "../src/patients/patient-extended.js";
if (
  config.NODE_ENV !== "test" ||
  config.DB_NAME !== "medisync_rebuild_test" ||
  !config.ENABLE_DEMO_DATA
)
  throw Error("Isolated synthetic test database required");
const app = createApp(),
  owner = request.agent(app),
  other = request.agent(app),
  pharmacy = request.agent(app),
  lab = request.agent(app),
  outsideLab = request.agent(app);
const origin = config.CLIENT_URL,
  pw = "synthetic-cart-package-only!",
  tag = randomUUID().slice(0, 8).toUpperCase();
const shop = "/api/v1/demo-pharmacy-shopping",
  packages = "/api/v1/demo-lab-packages";
const tomorrow = todayIST(Date.now() + 86400000),
  later = todayIST(Date.now() + 2 * 86400000);
let uid: number,
  pharmUser: number,
  labUser: number,
  pharmacyId: number,
  labId: number,
  availableId: number,
  unknownId: number,
  noneId: number,
  restrictedId: number,
  testA: number,
  testB: number,
  foreignTest: number;
const post = (a: typeof owner, p: string, b: unknown) =>
  a.post(p).set("Origin", origin).send(b);
const put = (a: typeof owner, p: string, b: unknown) =>
  a.put(p).set("Origin", origin).send(b);
const patch = (a: typeof owner, p: string, b: unknown) =>
  a.patch(p).set("Origin", origin).send(b);
before(async () => {
  const hash = await bcrypt.hash(pw, 10);
  for (const [i, a, role] of [
    [1, owner, "patient"],
    [2, other, "patient"],
    [3, pharmacy, "pharmacist"],
    [4, lab, "lab_technician"],
    [5, outsideLab, "lab_technician"],
  ] as const) {
    const email = `shopping-${tag.toLowerCase()}-${i}@demo.invalid`;
    const u = await execute(
      pool,
      "INSERT INTO users(email,password_hash,display_name,role,is_demo,email_verified_at) VALUES(?,?,?,?,TRUE,UTC_TIMESTAMP())",
      [email, hash, `Demo cart lab exercise ${i}`, role],
    );
    if (i === 1) uid = u.insertId;
    if (i === 3) pharmUser = u.insertId;
    if (i === 4) labUser = u.insertId;
    assert.equal(
      (await post(a, "/api/v1/auth/login", { email, password: pw })).status,
      200,
    );
  }
  pharmacyId = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'pharmacy','Pune',TRUE)",
      [`Demo pharmacy ${tag}`],
    )
  ).insertId;
  labId = (
    await execute(
      pool,
      "INSERT INTO organizations(name,type,city,is_demo) VALUES(?,'laboratory','Pune',TRUE)",
      [`Demo lab ${tag}`],
    )
  ).insertId;
  await execute(
    pool,
    "INSERT INTO organization_members(organization_id,user_id) VALUES(?,?),(?,?)",
    [pharmacyId, pharmUser, labId, labUser],
  );
  for (const [key, restricted] of [
    ["AVAILABLE", false],
    ["UNKNOWN", false],
    ["NONE", false],
    ["RESTRICTED", true],
  ] as const) {
    const m = (
      await execute(
        pool,
        "INSERT INTO medicines(name,category,prescription_required,is_demo) VALUES(?,'Demo',?,TRUE)",
        [`Demo ${tag} ${key}`, restricted],
      )
    ).insertId;
    if (key === "AVAILABLE") availableId = m;
    if (key === "UNKNOWN") unknownId = m;
    if (key === "NONE") noneId = m;
    if (key === "RESTRICTED") restrictedId = m;
    await execute(
      pool,
      "INSERT INTO pharmacy_catalog(pharmacy_id,medicine_id) VALUES(?,?)",
      [pharmacyId, m],
    );
  }
  await execute(
    pool,
    "INSERT INTO demo_pharmacy_batches(pharmacy_id,medicine_id,batch_label,quantity,expiry_date) VALUES(?,?,?,5,?),(?,?,?,0,?)",
    [
      pharmacyId,
      availableId,
      "DEMO-BATCH-A-" + tag,
      later,
      pharmacyId,
      noneId,
      "DEMO-BATCH-N-" + tag,
      later,
    ],
  );
  for (const i of [1, 2, 3]) {
    const t = (
      await execute(
        pool,
        "INSERT INTO lab_tests(name,category,is_demo) VALUES(?,'Demo',TRUE)",
        [`Demo catalog test ${tag} ${i}`],
      )
    ).insertId;
    if (i === 1) testA = t;
    if (i === 2) testB = t;
    if (i === 3) foreignTest = t;
    if (i <= 2)
      await execute(
        pool,
        "INSERT INTO lab_catalog(lab_id,test_id) VALUES(?,?)",
        [labId, t],
      );
  }
});
after(async () => pool.end());
const pair = (medicineId: number) => ({ pharmacyId, medicineId });
test("owned wishlist/cart and exactly-once local checkout, actual stock availability and existing order lifecycle", async () => {
  const initial = await owner.get(shop);
  assert.equal(initial.status, 200);
  const catalog = initial.body.data.catalog.filter(
    (x: any) => x.pharmacyId === pharmacyId,
  );
  assert.equal(
    catalog.find((x: any) => x.medicineId === availableId).availability,
    "AVAILABLE",
  );
  assert.equal(
    catalog.find((x: any) => x.medicineId === availableId)
      .trainingAvailableUnits,
    5,
  );
  assert.equal(
    catalog.find((x: any) => x.medicineId === unknownId).availability,
    "UNKNOWN",
  );
  assert.equal(
    catalog.find((x: any) => x.medicineId === unknownId).trainingAvailableUnits,
    null,
  );
  assert.equal(
    catalog.find((x: any) => x.medicineId === noneId).availability,
    "NONE",
  );
  assert.ok(!catalog.some((x: any) => x.medicineId === restrictedId));
  assert.equal((await pharmacy.get(shop)).status, 403);
  assert.equal(
    (await put(owner, shop + "/wishlist", pair(restrictedId))).status,
    404,
  );
  assert.equal(
    (await put(owner, shop + "/wishlist", pair(availableId))).status,
    200,
  );
  assert.equal(
    (await put(owner, shop + "/wishlist", pair(availableId))).status,
    200,
  );
  assert.equal((await owner.get(shop)).body.data.wishlist.length, 1);
  assert.equal((await other.get(shop)).body.data.wishlist.length, 0);
  assert.equal(
    (await put(owner, shop + "/cart", { ...pair(availableId), quantity: 0 }))
      .status,
    400,
  );
  assert.equal(
    (await put(owner, shop + "/cart", { ...pair(availableId), quantity: 2 }))
      .body.data.illustrativeLinePaise,
    5000,
  );
  assert.equal(
    (await put(owner, shop + "/cart", { ...pair(unknownId), quantity: 3 }))
      .status,
    200,
  );
  assert.equal(
    (await put(owner, shop + "/cart", { ...pair(noneId), quantity: 1 })).status,
    200,
  );
  const key = randomUUID();
  assert.equal(
    (
      await post(owner, shop + "/checkout", {
        checkoutKey: key,
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal((await owner.get(shop)).body.data.cart.length, 3);
  assert.equal(
    (
      await rows(pool, "SELECT id FROM pharmacy_requests WHERE patient_id=?", [
        uid,
      ])
    ).length,
    0,
  );
  assert.equal(
    (
      await owner
        .delete(shop + "/cart/" + pharmacyId + "/" + noneId)
        .set("Origin", origin)
    ).status,
    200,
  );
  assert.equal(
    (
      await other
        .delete(shop + "/cart/" + pharmacyId + "/" + availableId)
        .set("Origin", origin)
    ).status,
    200,
  );
  assert.equal((await owner.get(shop)).body.data.cart.length, 2);
  const results = await Promise.all([
    post(owner, shop + "/checkout", {
      checkoutKey: key,
      confirmedTraining: true,
    }),
    post(owner, shop + "/checkout", {
      checkoutKey: key,
      confirmedTraining: true,
    }),
  ]);
  assert.deepEqual(results.map((x) => x.status).sort(), [200, 201]);
  const a = results[0].body.data,
    b = results[1].body.data;
  assert.deepEqual(a, b);
  assert.equal(a.illustrativeTotalPaise, 12500);
  assert.equal(a.items.length, 2);
  assert.ok(
    a.items.every(
      (x: any) => x.status === "REQUESTED" && x.illustrativeUnitPaise === 2500,
    ),
  );
  assert.equal(
    (
      await rows(pool, "SELECT id FROM pharmacy_requests WHERE patient_id=?", [
        uid,
      ])
    ).length,
    2,
  );
  const [stock] = await rows<{ quantity: number }>(
    pool,
    "SELECT quantity FROM demo_pharmacy_batches WHERE pharmacy_id=? AND medicine_id=?",
    [pharmacyId, availableId],
  );
  assert.equal(Number(stock?.quantity), 5);
  assert.equal((await owner.get(shop)).body.data.cart.length, 0);
  assert.equal((await other.get(shop)).body.data.orders.length, 0);
  assert.equal(
    (
      await post(other, shop + "/checkout", {
        checkoutKey: key,
        confirmedTraining: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (await put(owner, shop + "/cart", { ...pair(unknownId), quantity: 1 }))
      .status,
    200,
  );
  assert.equal(
    (
      await post(owner, shop + "/checkout", {
        checkoutKey: key,
        confirmedTraining: true,
      })
    ).status,
    200,
  );
  assert.equal((await owner.get(shop)).body.data.cart.length, 1);
  assert.equal(
    (
      await rows(pool, "SELECT id FROM pharmacy_requests WHERE patient_id=?", [
        uid,
      ])
    ).length,
    2,
  );
  const r = a.items[0].requestId;
  assert.equal(
    (
      await patch(pharmacy, "/api/v1/orders/" + r + "/status", {
        status: "REVIEWED",
      })
    ).status,
    200,
  );
  const receipt = (await owner.get(shop)).body.data.orders.find(
    (x: any) => x.id === a.id,
  );
  assert.equal(
    receipt.items.find((x: any) => x.requestId === r).status,
    "REVIEWED",
  );
});
test("actual scoped package catalog, illustrative price and date request lifecycle/calendar", async () => {
  const input = {
    labId,
    label: "DEMO-PACKAGE-A",
    testIds: [testA, testB],
    confirmedTraining: true,
  };
  assert.equal(
    (await post(outsideLab, packages + "/packages", input)).status,
    404,
  );
  assert.equal((await post(owner, packages + "/packages", input)).status, 403);
  assert.equal(
    (
      await post(lab, packages + "/packages", {
        ...input,
        testIds: [testA, testA],
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(lab, packages + "/packages", {
        ...input,
        testIds: [testA, foreignTest],
      })
    ).status,
    404,
  );
  const created = await post(lab, packages + "/packages", input);
  assert.equal(created.status, 201);
  const pkg = created.body.data,
    pid = pkg.id;
  assert.equal(pkg.illustrativePricePaise, 10000);
  assert.equal(pkg.items.length, 2);
  assert.ok(pkg.preparation.includes("no clinical preparation"));
  const ownList = await lab.get(packages);
  assert.ok(ownList.body.data.packages.some((x: any) => x.id === pid));
  assert.ok(
    !(await outsideLab.get(packages)).body.data.packages.some(
      (x: any) => x.id === pid,
    ),
  );
  const patientList = await owner.get(packages);
  assert.ok(patientList.body.data.packages.some((x: any) => x.id === pid));
  const req = {
    packageId: pid,
    requestedDate: tomorrow,
    confirmedTraining: true,
  };
  assert.equal(
    (
      await post(owner, packages + "/bookings", {
        ...req,
        requestedDate: "2020-01-01",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(owner, packages + "/bookings", {
        ...req,
        confirmedTraining: false,
      })
    ).status,
    400,
  );
  const booking = await post(owner, packages + "/bookings", req);
  assert.equal(booking.status, 201);
  const bid = booking.body.data.id;
  assert.equal(booking.body.data.status, "REQUESTED");
  assert.equal(booking.body.data.illustrativePricePaise, 10000);
  assert.equal((await post(owner, packages + "/bookings", req)).status, 409);
  assert.equal(
    (await other.get(packages + "/bookings/" + bid + "/calendar.ics")).status,
    404,
  );
  assert.equal(
    (
      await patch(outsideLab, packages + "/bookings/" + bid + "/status", {
        status: "REVIEWED",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await patch(other, packages + "/bookings/" + bid + "/status", {
        status: "CANCELLED",
      })
    ).status,
    404,
  );
  assert.equal(
    (await patch(outsideLab, packages + "/packages/" + pid, { enabled: false }))
      .status,
    404,
  );
  const ics = await owner.get(packages + "/bookings/" + bid + "/calendar.ics");
  assert.equal(ics.status, 200);
  assert.ok(ics.headers["content-type"].startsWith("text/calendar"));
  assert.ok(
    ics.text.includes("DTSTART;VALUE=DATE:" + tomorrow.replaceAll("-", "")),
  );
  assert.ok(ics.text.includes("STATUS:TENTATIVE"));
  assert.ok(!ics.text.includes(tag));
  assert.ok(!ics.text.includes("patientId"));
  assert.equal(
    (await patch(lab, packages + "/packages/" + pid, { enabled: false })).body
      .data.enabled,
    false,
  );
  assert.equal(
    (
      await post(owner, packages + "/bookings", {
        ...req,
        requestedDate: later,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await patch(lab, packages + "/bookings/" + bid + "/status", {
        status: "REVIEWED",
      })
    ).body.data.status,
    "REVIEWED",
  );
  assert.equal(
    (
      await patch(owner, packages + "/bookings/" + bid + "/status", {
        status: "CANCELLED",
      })
    ).status,
    409,
  );
  assert.equal(
    (await patch(lab, packages + "/packages/" + pid, { enabled: true })).body
      .data.enabled,
    true,
  );
  const second = await post(owner, packages + "/bookings", {
    ...req,
    requestedDate: later,
  });
  assert.equal(second.status, 201);
  const bid2 = second.body.data.id;
  assert.equal(
    (
      await patch(owner, packages + "/bookings/" + bid2 + "/status", {
        status: "CANCELLED",
      })
    ).body.data.status,
    "CANCELLED",
  );
  assert.equal(
    (await owner.get(packages + "/bookings/" + bid2 + "/calendar.ics")).status,
    404,
  );
  assert.equal(
    (await rows(pool, "SELECT id FROM lab_requests WHERE patient_id=?", [uid]))
      .length,
    0,
  );
  assert.ok(
    !(await other.get(packages)).body.data.bookings.some(
      (x: any) => x.id === bid,
    ),
  );
});
