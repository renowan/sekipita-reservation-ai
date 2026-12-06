import type { ReservationOperation } from "./operations";
import type { Reservation, ReservationPatch } from "./schemas";

const RESTORABLE_FIELDS = [
  "tableId",
  "reservationDate",
  "startTime",
  "endTime",
  "guestName",
  "partySize",
  "status",
  "notes",
] as const satisfies readonly (keyof ReservationPatch)[];

/**
 * 書き込みを打ち消す操作列を作る（Undo 用）。
 *
 * - before: 操作前の対象予約（結合予約は全卓分）
 * - after: サーバーが返した操作後の予約と削除ID、今回作成した予約ID
 *
 * expectedVersion には「操作直後のバージョン」を入れる。
 * その後に誰かが同じ予約を変更していれば 409 になり、他人の変更を黙って上書きしない。
 */
export function buildUndoOperations(
  before: Reservation[],
  after: { reservations: Reservation[]; deletedIds: string[]; createdIds: string[] },
): ReservationOperation[] {
  const afterById = new Map(after.reservations.map((r) => [r.id, r]));
  const deleted = new Set(after.deletedIds);
  const doneGroups = new Set<string>();
  const ops: ReservationOperation[] = [];

  // 作成したもの → 削除（結合予約は1件消せば全卓消える）
  for (const id of after.createdIds) {
    const r = afterById.get(id);
    if (!r) continue;
    if (r.groupId) {
      if (doneGroups.has(r.groupId)) continue;
      doneGroups.add(r.groupId);
    }
    ops.push({ type: "delete", id, expectedVersion: r.version });
  }

  for (const b of before) {
    // 削除したもの → 同じIDで作り直す
    if (deleted.has(b.id)) {
      const { id, createdBy, version: _v, createdAt: _c, updatedAt: _u, ...data } = b;
      ops.push({ type: "create", id, createdBy, data });
      continue;
    }
    // 更新したもの → 変わったフィールドを元の値に戻す
    const a = afterById.get(b.id);
    if (!a) continue;
    if (b.groupId) {
      // 結合予約の共有フィールドは1件の更新で全卓に反映される（2件目以降はバージョンがずれるため送らない）
      if (doneGroups.has(b.groupId)) continue;
      doneGroups.add(b.groupId);
    }
    const patch: Record<string, unknown> = {};
    for (const k of RESTORABLE_FIELDS) if (a[k] !== b[k]) patch[k] = b[k];
    if (b.groupId) delete patch.tableId;
    if (Object.keys(patch).length) ops.push({ type: "update", id: b.id, expectedVersion: a.version, patch: patch as ReservationPatch });
  }
  return ops;
}
