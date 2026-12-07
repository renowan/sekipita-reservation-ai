import { todayInStore } from "@sekipita/shared";
import { sql } from "drizzle-orm";
import type { Bindings } from "../env";
import type { Db } from "../db/client";
import { aiUsage } from "../db/schema";

export type LimitResult = { ok: true; day: string } | { ok: false; reason: "rate_limited" | "daily_limit" };

/**
 * AI 呼び出しの前に通す制限。
 * 1. セッションごと・全体の短時間レート制限（Workers Rate Limiting）
 * 2. 1日あたりのリクエスト数・トークン数の上限（DB で集計）
 * リクエスト数は呼び出し前に加算して、同時に大量に来ても上限を超えないようにする。
 */
export async function acquireAiQuota(env: Bindings, db: Db, clientKey: string): Promise<LimitResult> {
  const [perClient, global] = await Promise.all([
    env.AI_RATE_LIMITER.limit({ key: clientKey }),
    env.AI_GLOBAL_RATE_LIMITER.limit({ key: "global" }),
  ]);
  if (!perClient.success || !global.success) return { ok: false, reason: "rate_limited" };

  const day = todayInStore();
  const [row] = await db
    .insert(aiUsage)
    .values({ day, requests: 1 })
    .onConflictDoUpdate({
      target: aiUsage.day,
      set: { requests: sql`${aiUsage.requests} + 1`, updatedAt: sql`now()` },
    })
    .returning();
  const requestLimit = Number(env.AI_DAILY_REQUEST_LIMIT);
  const tokenLimit = Number(env.AI_DAILY_TOKEN_LIMIT);
  if (!row || row.requests > requestLimit || row.inputTokens + row.outputTokens >= tokenLimit) {
    return { ok: false, reason: "daily_limit" };
  }
  return { ok: true, day };
}

export type TokenUsage = { inputTokens: number; outputTokens: number; cacheReadTokens: number };

/** 呼び出し後に実際のトークン数を加算する */
export async function recordAiUsage(db: Db, day: string, u: TokenUsage) {
  await db
    .update(aiUsage)
    .set({
      inputTokens: sql`${aiUsage.inputTokens} + ${u.inputTokens}`,
      outputTokens: sql`${aiUsage.outputTokens} + ${u.outputTokens}`,
      cacheReadTokens: sql`${aiUsage.cacheReadTokens} + ${u.cacheReadTokens}`,
      updatedAt: sql`now()`,
    })
    .where(sql`${aiUsage.day} = ${day}`);
}
