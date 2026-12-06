import { describe, expect, it } from "vitest";
import { applyOperations } from "../src";
import { makeReservation, uuid } from "./fixtures";

const NOW = "2026-12-06T09:00:00.000Z";
const ctx = { now: NOW, newId: uuid };

describe("applyOperations", () => {
  it("create: 指定IDで作成し version=1、作成元を記録する", () => {
    const id = uuid();
    const r = applyOperations(
      [],
      [{ type: "create", id, createdBy: "ai", data: { tableId: "T3", reservationDate: "2026-12-06", startTime: "19:00", endTime: "21:00", guestName: "林 愛", partySize: 4 } }],
      ctx,
    );
    expect(r.errors).toEqual([]);
    expect(r.created).toHaveLength(1);
    expect(r.created[0]).toMatchObject({ id, version: 1, status: "confirmed", notes: "", groupId: null, createdBy: "ai" });
  });

  it("update: 部分更新して version を上げる", () => {
    const a = makeReservation();
    const r = applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 1, patch: { startTime: "18:30", endTime: "20:30" } }], ctx);
    expect(r.updated[0]).toMatchObject({ startTime: "18:30", endTime: "20:30", version: 2, updatedAt: NOW });
  });

  it("update: version が古いと version_conflict", () => {
    const a = makeReservation({ version: 3 });
    const r = applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 2, patch: { partySize: 1 } }], ctx);
    expect(r.errors).toEqual([{ kind: "version_conflict", id: a.id, expectedVersion: 2, actualVersion: 3 }]);
    expect(r.updated).toEqual([]);
  });

  it("update: checkVersion=false（楽観的更新）なら照合しない", () => {
    const a = makeReservation({ version: 3 });
    const r = applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 1, patch: { partySize: 1 } }], { ...ctx, checkVersion: false });
    expect(r.errors).toEqual([]);
  });

  it("update: マージ結果で開始 >= 終了になると invalid_fields", () => {
    const a = makeReservation({ startTime: "18:00", endTime: "20:00" });
    const r = applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 1, patch: { startTime: "20:00" } }], ctx);
    expect(r.errors[0]?.kind).toBe("invalid_fields");
  });

  it("結合予約: 時間変更は全卓に伝播し、卓の変更は拒否する", () => {
    const g = "22222222-2222-4222-8222-222222222222";
    const a = makeReservation({ tableId: "T4", groupId: g });
    const b = makeReservation({ tableId: "T5", groupId: g });
    const moved = applyOperations([a, b], [{ type: "update", id: a.id, expectedVersion: 1, patch: { startTime: "19:00", endTime: "21:00" } }], ctx);
    expect(moved.updated.map((r) => [r.tableId, r.startTime, r.version])).toEqual([
      ["T4", "19:00", 2],
      ["T5", "19:00", 2],
    ]);

    const retable = applyOperations([a, b], [{ type: "update", id: a.id, expectedVersion: 1, patch: { tableId: "T1" } }], ctx);
    expect(retable.errors).toEqual([{ kind: "group_table_change", id: a.id }]);
  });

  it("delete: 結合予約は全卓まとめて削除する", () => {
    const g = "33333333-3333-4333-8333-333333333333";
    const a = makeReservation({ tableId: "T4", groupId: g });
    const b = makeReservation({ tableId: "T5", groupId: g });
    const other = makeReservation({ tableId: "T1" });
    const r = applyOperations([a, b, other], [{ type: "delete", id: b.id, expectedVersion: 1 }], ctx);
    expect(r.deleted.map((d) => d.id).sort()).toEqual([a.id, b.id].sort());
    expect(r.next).toEqual([other]);
  });

  it("存在しないIDは not_found", () => {
    const r = applyOperations([], [{ type: "delete", id: uuid(), expectedVersion: 1 }], ctx);
    expect(r.errors[0]?.kind).toBe("not_found");
  });

  it("同一バッチで作成→更新→削除しても差分に残らない", () => {
    const id = uuid();
    const r = applyOperations(
      [],
      [
        { type: "create", id, data: { tableId: "T1", reservationDate: "2026-12-06", startTime: "18:00", endTime: "19:00", guestName: "仮", partySize: 1 } },
        { type: "update", id, expectedVersion: 1, patch: { partySize: 2 } },
        { type: "delete", id, expectedVersion: 1 },
      ],
      ctx,
    );
    expect(r).toMatchObject({ created: [], updated: [], deleted: [], errors: [] });
  });

  it("入力を破壊しない", () => {
    const a = makeReservation();
    const snapshot = structuredClone(a);
    applyOperations([a], [{ type: "update", id: a.id, expectedVersion: 1, patch: { partySize: 1 } }], ctx);
    expect(a).toEqual(snapshot);
  });
});
