import { SEED_TABLES, type Reservation } from "@sekipita/shared";
import { describe, expect, it } from "vitest";
import { buildBulkOperations, checkBulk, describeBulk } from "../src/lib/board/bulk";

let seq = 0;
const make = (o: Partial<Reservation> = {}): Reservation => ({
  id: `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`,
  tableId: "T1",
  groupId: null,
  reservationDate: "2026-12-06",
  startTime: "18:00",
  endTime: "20:00",
  guestName: "テスト",
  partySize: 2,
  status: "confirmed",
  notes: "",
  createdBy: "manual",
  version: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  ...o,
});

describe("buildBulkOperations", () => {
  it("結合予約はグループごとに1操作", () => {
    const g = "00000000-0000-4000-8000-999999999999";
    const a = make({ tableId: "T4", groupId: g });
    const b = make({ tableId: "T5", groupId: g });
    const c = make({ tableId: "T1" });
    expect(buildBulkOperations([a, b, c], { type: "delete" })).toHaveLength(2);
  });

  it("ステータスがすでに同じものは含めない", () => {
    const a = make({ status: "seated" });
    const b = make({ tableId: "T2" });
    const ops = buildBulkOperations([a, b], { type: "status", status: "seated" });
    expect(ops).toEqual([{ type: "update", id: b.id, expectedVersion: 1, patch: { status: "seated" } }]);
  });
});

describe("checkBulk", () => {
  it("ずらした先で重複すると blocking", () => {
    const a = make({ tableId: "T1", startTime: "18:00", endTime: "19:00" });
    const other = make({ tableId: "T1", startTime: "19:00", endTime: "20:00" });
    const r = checkBulk([a, other], SEED_TABLES, [a], { type: "shift", minutes: 30 });
    expect(r.blocking.map((i) => i.kind)).toContain("overlap");
  });

  it("一緒に選んだ予約は一緒にずれるので重ならない", () => {
    const a = make({ tableId: "T1", startTime: "18:00", endTime: "19:00" });
    const b = make({ tableId: "T1", startTime: "19:00", endTime: "20:00" });
    const r = checkBulk([a, b], SEED_TABLES, [a, b], { type: "shift", minutes: 30 });
    expect(r.blocking).toEqual([]);
    expect(r.operations).toHaveLength(2);
  });

  it("営業時間外にはみ出すと blocking", () => {
    const a = make({ startTime: "21:00", endTime: "23:00" });
    expect(checkBulk([a], SEED_TABLES, [a], { type: "shift", minutes: 30 }).blocking.map((i) => i.kind)).toContain("outside_hours");
  });

  it("日付をまたぐずらしは invalid", () => {
    const a = make({ startTime: "23:00", endTime: "23:30" });
    expect(checkBulk([a], SEED_TABLES, [a], { type: "shift", minutes: 30 }).invalid).toBe(true);
  });
});

it("describeBulk", () => {
  expect(describeBulk({ type: "shift", minutes: -30 }, 3)).toEqual({ label: "3件を30分前にずらす", done: "3件を30分前にずらしました" });
  expect(describeBulk({ type: "status", status: "seated" }, 2).label).toBe("2件を「来店済」に変更");
});
