import { Hono } from "hono";
import { createDb } from "../db/client";
import { resetDemoData } from "../db/reset";
import type { AppEnv } from "../env";

export const demoRoutes = new Hono<AppEnv>().post("/reset", async (c) => {
  const result = await resetDemoData(createDb(c.env.DATABASE_URL));
  return c.json({ ok: true, ...result });
});
