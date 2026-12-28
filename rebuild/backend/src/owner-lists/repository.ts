import { rows, transaction } from "../db/database.js";
import { fail } from "../http/errors.js";
import { domains } from "./catalog.js";
import { literalSearch, type OwnerListQuery } from "./query.js";
export async function readOwnMetadata(ownerId: number, b: OwnerListQuery) {
  const d = domains[b.kind];
  return transaction(async (tx) => {
    if (
      !(
        await rows(
          tx,
          "SELECT id FROM users WHERE id=? AND role='patient' AND is_demo=TRUE AND is_active=TRUE FOR SHARE",
          [ownerId],
        )
      ).length
    )
      fail(403, "Private synthetic patient unavailable");
    const terms: string[] = [],
      params: unknown[] = [ownerId];
    if (b.status !== "all") {
      terms.push("x.status=?");
      params.push(b.status);
    }
    if (b.q) {
      terms.push("x.title LIKE ? ESCAPE '!'");
      params.push(literalSearch(b.q));
    }
    if (b.from && b.to) {
      terms.push(
        "x.observed_at>=DATE_SUB(CONCAT(?,' 00:00:00'),INTERVAL 330 MINUTE) AND x.observed_at<DATE_SUB(DATE_ADD(CONCAT(?,' 00:00:00'),INTERVAL 1 DAY),INTERVAL 330 MINUTE)",
      );
      params.push(b.from, b.to);
    }
    const sql =
      " FROM (" +
      d.source +
      ") x" +
      (terms.length ? " WHERE " + terms.join(" AND ") : "");
    const [total] = await rows<{ n: number }>(
      tx,
      "SELECT COUNT(*) AS n" + sql,
      params,
    );
    const order =
      b.sort === "title"
        ? "x.title,x.id"
        : b.sort === "oldest"
          ? "x.observed_at ASC,x.id ASC"
          : "x.observed_at DESC,x.id DESC";
    const items = await rows(
      tx,
      "SELECT x.id,x.title,x.status,CONCAT(DATE_FORMAT(x.observed_at,'%Y-%m-%dT%H:%i:%s'),'Z') AS observedAt" +
        sql +
        " ORDER BY " +
        order +
        " LIMIT ? OFFSET ?",
      [...params, b.limit, (b.page - 1) * b.limit],
    );
    const n = Number(total?.n ?? 0);
    return {
      kind: b.kind,
      items,
      meta: {
        page: b.page,
        limit: b.limit,
        total: n,
        hasMore: b.page * b.limit < n,
      },
      statuses: ["all", ...d.statuses],
      notice:
        "Own fictional metadata only. No message body, clinical content, attachment data or actual charge.",
    };
  });
}
