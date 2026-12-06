import { describe, expect, it } from "vitest";
import { validateChanges, validateReservations } from "../src";
import { makeReservation, tables } from "./fixtures";

describe("validateReservations", () => {
  it("同じ席・同じ日で時間が重なると overlap を双方に出す", () => {
    const a = makeReservation({ startTime: "18:00", endTime: "20:00" });
    const b = makeReservation({ startTime: "19:00", endTime: "21:00" });
    const issues = validateReservations([a, b], tables);
    expect(issues.filter((i) => i.kind === "overlap").map((i) => i.reservationId).sort()).toEqual([a.id, b.id].sort());
  });

  it("キャンセル済み・別の席・別の日は重複扱いしない", () => {
    const a = makeReservation();
    const cancelled = makeReservation({ status: "cancelled" });
    const otherTable = makeReservation({ tableId: "T2" });
    const otherDay = makeReservation({ reservationDate: "2026-12-07" });
    expect(validateReservations([a, cancelled, otherTable, otherDay], tables)).toEqual([]);
  });

  it("営業時間外（休憩帯にまたがる・閉店後）を検出する", () => {
    const acrossBreak = makeReservation({ startTime: "14:00", endTime: "17:30" });
    const afterClose = makeReservation({ tableId: "T2", startTime: "22:30", endTime: "23:30" });
    const kinds = validateReservations([acrossBreak, afterClose], tables).map((i) => i.kind);
    expect(kinds).toEqual(["outside_hours", "outside_hours"]);
  });

  it("定員超過を検出し、結合予約は卓の定員を合算する", () => {
    const over = makeReservation({ tableId: "T1", partySize: 3 });
    const g = "11111111-1111-4111-8111-111111111111";
    const groupA = makeReservation({ tableId: "T4", groupId: g, partySize: 8, startTime: "19:00", endTime: "21:00" });
    const groupB = makeReservation({ tableId: "T5", groupId: g, partySize: 8, startTime: "19:00", endTime: "21:00" });
    const issues = validateReservations([over, groupA, groupB], tables);
    expect(issues).toEqual([{ kind: "over_capacity", reservationId: over.id, capacity: 2, partySize: 3 }]);
  });
});

describe("validateChanges", () => {
  it("変更に関係する問題だけを返し、定員超過は警告に分類する", () => {
    const existingA = makeReservation({ tableId: "T3", startTime: "18:00", endTime: "20:00" });
    const existingB = makeReservation({ tableId: "T3", startTime: "19:00", endTime: "21:00" }); // 既存の重複
    const moved = makeReservation({ tableId: "T1", partySize: 3 });
    const { blocking, warnings } = validateChanges([existingA, existingB, moved], tables, [moved.id]);
    expect(blocking).toEqual([]);
    expect(warnings.map((w) => w.kind)).toEqual(["over_capacity"]);
  });

  it("変更した予約が既存予約と重なると blocking になる", () => {
    const existing = makeReservation({ tableId: "T2", startTime: "20:00", endTime: "21:30" });
    const moved = makeReservation({ tableId: "T2", startTime: "20:30", endTime: "22:00" });
    const { blocking } = validateChanges([existing, moved], tables, [moved.id]);
    expect(blocking.map((b) => b.reservationId).sort()).toEqual([existing.id, moved.id].sort());
  });
});
