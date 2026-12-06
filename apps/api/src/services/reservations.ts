import {
  applyOperations,
  validateChanges,
  type OperationError,
  type Reservation,
  type ReservationOperation,
  type ValidationIssue,
} from "@sekipita/shared";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { withTransaction } from "../db/client";
import { toReservation, toReservationRow, toRestaurantTable } from "../db/mappers";
import { reservations, restaurantTables } from "../db/schema";

export type OperationsResult =
  | {
      ok: true;
      /** 作成・更新後の予約（結合予約の連動分を含む） */
      reservations: Reservation[];
      deletedIds: string[];
      /** 保存はしたが注意が必要な問題（定員超過など） */
      warnings: ValidationIssue[];
    }
  | { ok: false; reason: "not_found"; errors: OperationError[] }
  | { ok: false; reason: "version_conflict"; errors: OperationError[]; current: Reservation[] }
  | { ok: false; reason: "invalid_operation"; errors: OperationError[] }
  | { ok: false; reason: "validation_failed"; issues: ValidationIssue[] };

/** トランザクション内で処理を中断し、結果を呼び出し元に返すための例外 */
class Abort extends Error {
  constructor(readonly result: Extract<OperationsResult, { ok: false }>) {
    super(result.reason);
  }
}

/**
 * 予約操作の実行（作成・更新・削除・一括変更すべての入口）。
 *
 * 1. 対象日の書き込みを pg_advisory_xact_lock で直列化（同時作成によるダブルブッキングを防ぐ）
 * 2. 対象日の予約を読み、shared の applyOperations で操作を適用（クライアントの楽観的更新と同じロジック）
 * 3. version 照合 → 業務ルール検証（validateChanges）→ 問題があればロールバック
 * 4. 差分だけを保存
 */
export async function executeOperations(databaseUrl: string, ops: ReservationOperation[]): Promise<OperationsResult> {
  try {
    return await withTransaction(databaseUrl, async (tx) => {
      // --- 1. 影響する日付を集めてロック ---
      const targetIds = ops.flatMap((op) => (op.type === "create" ? [] : [op.id]));
      const targets = targetIds.length
        ? await tx.select().from(reservations).where(inArray(reservations.id, targetIds))
        : [];
      const dates = new Set<string>([
        ...targets.map((r) => r.reservationDate),
        ...ops.flatMap((op) =>
          op.type === "create" ? [op.data.reservationDate] : op.type === "update" && op.patch.reservationDate ? [op.patch.reservationDate] : [],
        ),
      ]);
      // 常に同じ順序でロックしてデッドロックを避ける
      for (const date of [...dates].sort()) {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`reservations:${date}`}))`);
      }

      // --- 2. ロック後の最新状態に操作を適用 ---
      const [rows, tableRows] = await Promise.all([
        dates.size
          ? tx.select().from(reservations).where(inArray(reservations.reservationDate, [...dates]))
          : Promise.resolve([]),
        tx.select().from(restaurantTables).orderBy(asc(restaurantTables.sortOrder)),
      ]);
      const current = rows.map(toReservation);
      const result = applyOperations(current, ops, {
        now: new Date().toISOString(),
        newId: () => crypto.randomUUID(),
      });

      // --- 3. 操作エラー・業務ルール違反なら中断 ---
      if (result.errors.length) {
        const conflicts = result.errors.filter((e) => e.kind === "version_conflict");
        if (conflicts.length) {
          const ids = new Set(conflicts.map((e) => e.id));
          throw new Abort({
            ok: false,
            reason: "version_conflict",
            errors: result.errors,
            current: current.filter((r) => ids.has(r.id)),
          });
        }
        const reason = result.errors.every((e) => e.kind === "not_found") ? "not_found" : "invalid_operation";
        throw new Abort({ ok: false, reason, errors: result.errors });
      }

      const touched = [...result.created, ...result.updated].map((r) => r.id);
      const { blocking, warnings } = validateChanges(result.next, tableRows.map(toRestaurantTable), touched);
      if (blocking.length) {
        throw new Abort({ ok: false, reason: "validation_failed", issues: blocking });
      }

      // --- 4. 差分を保存 ---
      if (result.deleted.length) {
        await tx.delete(reservations).where(inArray(reservations.id, result.deleted.map((r) => r.id)));
      }
      if (result.created.length) {
        await tx.insert(reservations).values(result.created.map(toReservationRow));
      }
      for (const r of result.updated) {
        const { id, createdAt: _c, ...values } = toReservationRow(r);
        await tx.update(reservations).set(values).where(eq(reservations.id, id));
      }

      return {
        ok: true as const,
        reservations: [...result.created, ...result.updated],
        deletedIds: result.deleted.map((r) => r.id),
        warnings,
      };
    });
  } catch (e) {
    if (e instanceof Abort) return e.result;
    throw e;
  }
}
