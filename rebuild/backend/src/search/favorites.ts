import { Router } from "express";
import { z } from "zod";
import { current, requireAuth } from "../accounts/auth.js";
import { config } from "../config/config.js";
import { rows, execute, transaction, pool } from "../db/database.js";
import { fail, send } from "../http/errors.js";
import { id } from "../http/validation.js";
export const favorites = Router();
favorites.use(requireAuth);
const entityType = z.enum(["doctor", "hospital"]);
const doctorVisibility =
  "u.is_active=TRUE AND ((d.verified=TRUE AND NOT d.is_demo) OR (? AND d.is_demo))";
const hospitalVisibility =
  "o.type='hospital' AND ((o.verified=TRUE AND NOT o.is_demo) OR (? AND o.is_demo))";
favorites.get("/", async (req, res) => {
  const u = current(req, "patient"),
    demo = u.isDemo && config.ENABLE_DEMO_DATA;
  const data = await rows(
    pool,
    `
 SELECT 'doctor' AS entityType,d.id AS entityId,u.display_name AS name,d.city,s.name AS specialty,d.is_demo AS isDemo
 FROM favorite_doctors f JOIN doctors d ON d.id=f.doctor_id JOIN users u ON u.id=d.user_id JOIN specialties s ON s.id=d.specialty_id
 WHERE f.patient_id=? AND d.is_demo=? AND ${doctorVisibility}
 UNION ALL
 SELECT 'hospital' AS entityType,o.id AS entityId,o.name,o.city,NULL AS specialty,o.is_demo AS isDemo
 FROM favorite_hospitals f JOIN organizations o ON o.id=f.hospital_id
 WHERE f.patient_id=? AND o.is_demo=? AND ${hospitalVisibility}
 ORDER BY name LIMIT 200`,
    [u.id, u.isDemo, demo, u.id, u.isDemo, demo],
  );
  send(res, data);
});
favorites.post("/", async (req, res) => {
  const u = current(req, "patient"),
    b = z.object({ entityType, entityId: id }).strict().parse(req.body);
  const demo = u.isDemo && config.ENABLE_DEMO_DATA;
  await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND is_active=TRUE AND role='patient' FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(403, "Account inactive");
    const found =
      b.entityType === "doctor"
        ? await rows(
            tx,
            `SELECT d.id FROM doctors d JOIN users u ON u.id=d.user_id WHERE d.id=? AND d.is_demo=? AND ${doctorVisibility} FOR SHARE`,
            [b.entityId, u.isDemo, demo],
          )
        : await rows(
            tx,
            `SELECT o.id FROM organizations o WHERE o.id=? AND o.is_demo=? AND ${hospitalVisibility} FOR SHARE`,
            [b.entityId, u.isDemo, demo],
          );
    if (!found.length) fail(404, "Visible provider not found");
    const table =
        b.entityType === "doctor" ? "favorite_doctors" : "favorite_hospitals",
      column = b.entityType === "doctor" ? "doctor_id" : "hospital_id";
    await execute(
      tx,
      `INSERT INTO ${table}(patient_id,${column}) VALUES(?,?) ON DUPLICATE KEY UPDATE patient_id=VALUES(patient_id)`,
      [u.id, b.entityId],
    );
  });
  send(res, b, "Favorite saved");
});
favorites.delete("/:entityType/:entityId", async (req, res) => {
  const u = current(req, "patient"),
    type = entityType.parse(req.params.entityType),
    target = id.parse(req.params.entityId);
  const table = type === "doctor" ? "favorite_doctors" : "favorite_hospitals",
    column = type === "doctor" ? "doctor_id" : "hospital_id";
  await transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND is_active=TRUE AND role='patient' FOR UPDATE",
          [u.id],
        )
      ).length
    )
      fail(403, "Account inactive");
    await execute(
      tx,
      `DELETE FROM ${table} WHERE patient_id=? AND ${column}=?`,
      [u.id, target],
    );
  });
  send(res, null, "Favorite removed");
});
