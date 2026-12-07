import Anthropic from "@anthropic-ai/sdk";
import { aiChatRequestSchema } from "@sekipita/shared";
import { asc } from "drizzle-orm";
import { Hono } from "hono";
import { runAssistant } from "../ai/agent";
import { acquireAiQuota, recordAiUsage } from "../ai/limits";
import { createDb } from "../db/client";
import { toRestaurantTable } from "../db/mappers";
import { restaurantTables } from "../db/schema";
import type { AppEnv } from "../env";
import { sessionId } from "../lib/auth";
import { validate } from "../lib/validator";

export const aiRoutes = new Hono<AppEnv>().post("/chat", validate("json", aiChatRequestSchema), async (c) => {
  const { date, messages } = c.req.valid("json");
  const db = createDb(c.env.DATABASE_URL);

  // requireSession を通っているので必ずある。利用者ごとの制限はセッション単位で数える
  const quota = await acquireAiQuota(c.env, db, `session:${(await sessionId(c)) ?? "unknown"}`);
  if (!quota.ok) {
    return c.json(
      {
        error: quota.reason,
        message:
          quota.reason === "rate_limited"
            ? "短時間に依頼が集中しています。少し待ってからお試しください"
            : "本日の AI 利用上限に達しました。明日またお試しください",
      },
      429,
    );
  }

  const tables = (await db.select().from(restaurantTables).orderBy(asc(restaurantTables.sortOrder))).map(toRestaurantTable);
  try {
    const result = await runAssistant({
      apiKey: c.env.ANTHROPIC_API_KEY,
      model: c.env.ANTHROPIC_MODEL,
      db,
      tables,
      boardDate: date,
      messages,
    });
    // 集計の失敗で回答を捨てない
    c.executionCtx.waitUntil(recordAiUsage(db, quota.day, result.usage).catch((e) => console.error("recordAiUsage", e)));
    const { usage: _usage, ...body } = result;
    return c.json(body);
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError || e instanceof Anthropic.APIConnectionError) {
      console.error("anthropic unavailable", e);
      return c.json({ error: "ai_unavailable", message: "AI が混み合っています。少し待ってからお試しください" }, 503);
    }
    if (e instanceof Anthropic.APIError) {
      console.error("anthropic error", e.status, e.message);
      return c.json({ error: "ai_error", message: "AI の呼び出しに失敗しました" }, 502);
    }
    throw e;
  }
});
