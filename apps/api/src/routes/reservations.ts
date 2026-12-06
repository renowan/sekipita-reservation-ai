import { zValidator } from "@hono/zod-validator";
import { dateSchema } from "@sekipita/shared";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb } from "../db/client";
import { reservations, restaurantTables } from "../db/schema";
import type { AppEnv } from "../env";

export const reservationRoutes = new Hono<AppEnv>()
  .get("/tables", async (c) => {
    const db = createDb(c.env.DATABASE_URL);
    const rows = await db.select().from(restaurantTables).orderBy(asc(restaurantTables.sortOrder));
    return c.json({ tables: rows });
  })
  .get("/reservations", zValidator("query", z.object({ date: dateSchema })), async (c) => {
    const { date } = c.req.valid("query");
    const db = createDb(c.env.DATABASE_URL);
    const rows = await db
      .select()
      .from(reservations)
      .where(eq(reservations.reservationDate, date))
      .orderBy(asc(reservations.startTime));
    return c.json({ date, reservations: rows });
  });
