import { SEED_TABLES, buildSeedReservations, todayInStore } from "@sekipita/shared";
import type { Db } from "./client";
import { reservations, restaurantTables } from "./schema";

/**
 * デモデータを初期状態に戻す。
 * 予約を全削除 → 席マスタを入れ直し → 今日を基準にシード予約を投入。
 * neon-http の batch は1トランザクションで実行されるので、途中失敗で中途半端な状態にならない。
 */
export async function resetDemoData(db: Db, baseDate: string = todayInStore()) {
  const seed = buildSeedReservations(baseDate, () => crypto.randomUUID());
  await db.batch([
    db.delete(reservations),
    db.delete(restaurantTables),
    db.insert(restaurantTables).values(SEED_TABLES),
    db.insert(reservations).values(seed.map((r) => ({ ...r, createdBy: "manual" as const }))),
  ]);
  return { tables: SEED_TABLES.length, reservations: seed.length, baseDate };
}
