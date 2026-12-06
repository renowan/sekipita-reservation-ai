import {
  bulkOperationsRequestSchema,
  dateSchema,
  reservationInputSchema,
  reservationPatchSchema,
} from "@sekipita/shared";
import { asc, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { createDb } from "../db/client";
import { toReservation, toRestaurantTable } from "../db/mappers";
import { reservations, restaurantTables } from "../db/schema";
import type { AppEnv } from "../env";
import { validate } from "../lib/validator";
import { executeOperations, type OperationsResult } from "../services/reservations";

const idParam = z.object({ id: z.uuid() });
const version = z.coerce.number().int().positive();

/** サービスの結果を HTTP ステータスに対応づける */
function respond(c: Context<AppEnv>, result: OperationsResult, successStatus: 200 | 201 = 200) {
  if (result.ok) {
    const { ok: _ok, ...body } = result;
    return c.json(body, successStatus);
  }
  switch (result.reason) {
    case "not_found":
      return c.json({ error: "not_found", errors: result.errors }, 404);
    case "version_conflict":
      // 最新の状態を返し、クライアントが画面を最新化できるようにする
      return c.json({ error: "version_conflict", errors: result.errors, current: result.current }, 409);
    case "invalid_operation":
      return c.json({ error: "invalid_operation", errors: result.errors }, 422);
    case "validation_failed":
      return c.json({ error: "validation_failed", issues: result.issues }, 422);
  }
}

export const reservationRoutes = new Hono<AppEnv>()
  .get("/tables", async (c) => {
    const db = createDb(c.env.DATABASE_URL);
    const rows = await db.select().from(restaurantTables).orderBy(asc(restaurantTables.sortOrder));
    return c.json({ tables: rows.map(toRestaurantTable) });
  })
  .get("/reservations", validate("query", z.object({ date: dateSchema })), async (c) => {
    const { date } = c.req.valid("query");
    const db = createDb(c.env.DATABASE_URL);
    const rows = await db
      .select()
      .from(reservations)
      .where(eq(reservations.reservationDate, date))
      .orderBy(asc(reservations.startTime), asc(reservations.tableId));
    return c.json({ date, reservations: rows.map(toReservation) });
  })
  // 作成（id はクライアント採番可。楽観的更新の仮IDをそのまま本IDにできる）
  .post(
    "/reservations",
    validate("json", z.object({ id: z.uuid().optional(), data: reservationInputSchema })),
    async (c) => {
      const { id, data } = c.req.valid("json");
      const result = await executeOperations(c.env.DATABASE_URL, [{ type: "create", id, data, createdBy: "manual" }]);
      return respond(c, result, 201);
    },
  )
  // 一括操作（複数の作成・更新・削除を1トランザクションで。AI提案の適用もここ）
  .post("/reservations/bulk", validate("json", bulkOperationsRequestSchema), async (c) => {
    const { operations } = c.req.valid("json");
    return respond(c, await executeOperations(c.env.DATABASE_URL, operations));
  })
  .patch(
    "/reservations/:id",
    validate("param", idParam),
    validate("json", z.object({ expectedVersion: version, patch: reservationPatchSchema })),
    async (c) => {
      const { id } = c.req.valid("param");
      const { expectedVersion, patch } = c.req.valid("json");
      return respond(c, await executeOperations(c.env.DATABASE_URL, [{ type: "update", id, expectedVersion, patch }]));
    },
  )
  .delete(
    "/reservations/:id",
    validate("param", idParam),
    validate("query", z.object({ expectedVersion: version })),
    async (c) => {
      const { id } = c.req.valid("param");
      const { expectedVersion } = c.req.valid("query");
      return respond(c, await executeOperations(c.env.DATABASE_URL, [{ type: "delete", id, expectedVersion }]));
    },
  );
