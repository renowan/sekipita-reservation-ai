import { neon, Pool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleWs } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";

/** 読み取り・単発クエリ用: Neon の HTTP ドライバ（Workers でも Node でも動く・接続確立が速い） */
export function createDb(databaseUrl: string) {
  return drizzleHttp({ client: neon(databaseUrl), schema });
}

export type Db = ReturnType<typeof createDb>;

/**
 * 対話的トランザクション用: WebSocket ドライバ。
 * 「ロック → 読む → 判断 → 書く」を1トランザクションで行う書き込み系で使う。
 * Workers ではリクエストをまたいで接続を持てないため、リクエストごとに作って必ず閉じる。
 */
export async function withTransaction<T>(
  databaseUrl: string,
  fn: (tx: Parameters<Parameters<ReturnType<typeof drizzleWs<typeof schema>>["transaction"]>[0]>[0]) => Promise<T>,
): Promise<T> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const db = drizzleWs({ client: pool, schema });
    return await db.transaction(fn);
  } finally {
    await pool.end();
  }
}
