import { describe, expect, it } from "vitest";
import { applyOperations, buildUndoOperations, type Reservation, type ReservationOperation } from "../src";
import { makeReservation, uuid } from "./fixtures";

const ctx = { now: "2026-12-06T09:00:00.000Z", newId: uuid };

/** 操作 → Undo を適用すると元の状態（version・更新日時以外）に戻ることを確かめる */
function roundTrip(initial: Reservation[], ops: ReservationOperation[]) {
  const done = applyOperations(initial, ops, ctx);
  expect(done.errors).toEqual([]);
  const touchedIds = new Set([...done.updated, ...done.deleted].map((r) => r.id));
  const undo = buildUndoOperations(
    initial.filter((r) => touchedIds.has(r.id)),
    {
      reservations: [...done.created, ...done.updated],
      deletedIds: done.deleted.map((r) => r.id),
      createdIds: done.created.map((r) => r.id),
    },
  );
  const undone = applyOperations(done.next, undo, ctx);
  expect(undone.errors).toEqual([]);
  const strip = (rs: Reservation[]) =>
    rs.map(({ version: _v, updatedAt: _u, createdAt: _c, ...rest }) => rest).sort((a, b) => a.id.localeCompare(b.id));
  expect(strip(undone.next)).toEqual(strip(initial));
  return undo;
}

describe("buildUndoOperations", () => {
  it("移動を元に戻す（変わったフィールドだけ・操作後の version で照合）", () => {
    const a = makeReservation({ version: 3 });
    const undo = roundTrip([a], [{ type: "update", id: a.id, expectedVersion: 3, patch: { startTime: "19:00", endTime: "21:00", tableId: "T3" } }]);
    expect(undo).toEqual([
      { type: "update", id: a.id, expectedVersion: 4, patch: { tableId: "T1", startTime: "18:00", endTime: "20:00" } },
    ]);
  });

  it("作成を元に戻す = 削除", () => {
    const id = uuid();
    const undo = roundTrip([], [
      { type: "create", id, data: { tableId: "T3", reservationDate: "2026-12-06", startTime: "19:00", endTime: "21:00", guestName: "林", partySize: 2 } },
    ]);
    expect(undo).toEqual([{ type: "delete", id, expectedVersion: 1 }]);
  });

  it("削除を元に戻す = 同じIDで作り直す（作成元も復元）", () => {
    const a = makeReservation({ createdBy: "ai", notes: "窓際希望" });
    const undo = roundTrip([a], [{ type: "delete", id: a.id, expectedVersion: 1 }]);
    expect(undo[0]).toMatchObject({ type: "create", id: a.id, createdBy: "ai" });
  });

  it("結合予約の時間変更は1件の更新で戻す", () => {
    const groupId = uuid();
    const a = makeReservation({ tableId: "T4", groupId, partySize: 6 });
    const b = makeReservation({ tableId: "T5", groupId, partySize: 6 });
    const undo = roundTrip([a, b], [{ type: "update", id: a.id, expectedVersion: 1, patch: { startTime: "18:30", endTime: "20:30" } }]);
    expect(undo).toHaveLength(1);
  });

  it("結合予約の削除は全卓を作り直す", () => {
    const groupId = uuid();
    const a = makeReservation({ tableId: "T4", groupId });
    const b = makeReservation({ tableId: "T5", groupId });
    const undo = roundTrip([a, b], [{ type: "delete", id: b.id, expectedVersion: 1 }]);
    expect(undo.map((o) => o.type)).toEqual(["create", "create"]);
  });

  it("その後に他の人が変更していたら version_conflict になる", () => {
    const a = makeReservation();
    const done = applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 1, patch: { startTime: "19:00", endTime: "21:00" } }], ctx);
    const undo = buildUndoOperations([a], { reservations: done.updated, deletedIds: [], createdIds: [] });
    const someoneElse = applyOperations(done.next, [{ type: "update", id: a.id, expectedVersion: 2, patch: { partySize: 3 } }], ctx);
    expect(applyOperations(someoneElse.next, undo, ctx).errors[0]?.kind).toBe("version_conflict");
  });
});
