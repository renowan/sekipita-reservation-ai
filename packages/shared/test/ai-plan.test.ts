import { describe, expect, it } from "vitest";
import { findAvailableTables, planAiProposal, type AiOperationInput } from "../src";
import { makeReservation, tables, uuid } from "./fixtures";

const ctx = { now: "2026-12-06T09:00:00.000Z", newId: uuid };
const blank: Omit<AiOperationInput, "type"> = {
  id: null,
  group_key: null,
  table_id: null,
  reservation_date: null,
  start_time: null,
  end_time: null,
  guest_name: null,
  party_size: null,
  status: null,
  notes: null,
};
const create = (o: Partial<AiOperationInput>): AiOperationInput => ({
  ...blank,
  type: "create",
  table_id: "T3",
  reservation_date: "2026-12-06",
  start_time: "19:00",
  end_time: "21:00",
  guest_name: "林 愛",
  party_size: 4,
  ...o,
});

describe("planAiProposal", () => {
  it("作成は createdBy=ai・既定ステータスで操作列と差分を返す", () => {
    const r = planAiProposal([], tables, "林様を追加", [create({})], ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.proposal.operations[0]).toMatchObject({ type: "create", createdBy: "ai", data: { status: "confirmed", notes: "" } });
    expect(r.proposal.changes[0]).toMatchObject({ type: "create", after: { guestName: "林 愛", createdBy: "ai" } });
  });

  it("更新は変わる項目だけを patch にし、expectedVersion は現在の値を入れる", () => {
    const a = makeReservation({ version: 5 });
    const r = planAiProposal([a], tables, "移動", [{ ...blank, type: "update", id: a.id, start_time: "18:30", end_time: "20:30", table_id: "T1" }], ctx);
    expect(r.ok && r.proposal.operations[0]).toEqual({
      type: "update",
      id: a.id,
      expectedVersion: 5,
      patch: { startTime: "18:30", endTime: "20:30" },
    });
  });

  it("存在しない id は理由つきで差し戻す", () => {
    const r = planAiProposal([], tables, "x", [{ ...blank, type: "delete", id: "nope" }], ctx);
    expect(r).toEqual({ ok: false, problems: [expect.stringContaining("見つかりません")] });
  });

  it("重複する提案は相手の名前つきで差し戻す", () => {
    const a = makeReservation({ tableId: "T3", startTime: "19:30", endTime: "21:30", guestName: "伊藤" });
    const r = planAiProposal([a], tables, "x", [create({})], ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problems[0]).toContain("伊藤");
  });

  it("group_key が同じ create は1つの結合予約になる", () => {
    const r = planAiProposal(
      [],
      tables,
      "8名",
      [create({ table_id: "T4", group_key: "g", party_size: 8 }), create({ table_id: "T5", group_key: "g", party_size: 8 })],
      ctx,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const groupIds = r.proposal.changes.map((c) => (c.type === "create" ? c.after.groupId : null));
    expect(groupIds[0]).toBeTruthy();
    expect(groupIds[0]).toBe(groupIds[1]);
    expect(r.proposal.warnings).toEqual([]); // 4+4=8名で定員内
  });

  it("定員超過は警告として通す", () => {
    const r = planAiProposal([], tables, "x", [create({ table_id: "C1", party_size: 3 })], ctx);
    expect(r.ok && r.proposal.warnings.map((w) => w.kind)).toEqual(["over_capacity"]);
  });
});

describe("findAvailableTables", () => {
  const q = { date: "2026-12-06", startTime: "19:00", endTime: "21:00", partySize: 4, area: null };

  it("空いている席を定員の小さい順に返す", () => {
    const busy = makeReservation({ tableId: "T3", startTime: "20:00", endTime: "22:00" });
    const r = findAvailableTables([busy], tables, q);
    expect(r.ok && r.single.map((t) => t.id)).toEqual(["T4", "T5", "P1"]);
  });

  it("キャンセル済みは空きとして扱う", () => {
    const cancelled = makeReservation({ tableId: "T3", status: "cancelled" });
    const r = findAvailableTables([cancelled], tables, { ...q, area: "window" });
    expect(r.ok && r.single.map((t) => t.id)).toEqual(["T3"]);
  });

  it("1卓で足りなければ結合候補を返す", () => {
    const r = findAvailableTables([], tables, { ...q, partySize: 8, area: "center" });
    expect(r.ok && r.combined).toEqual([{ tableIds: ["T4", "T5"], capacity: 8 }]);
  });

  it("営業時間外・刻み違いは理由を返す", () => {
    expect(findAvailableTables([], tables, { ...q, startTime: "15:30", endTime: "16:30" }).ok).toBe(false);
    expect(findAvailableTables([], tables, { ...q, startTime: "19:15" }).ok).toBe(false);
  });
});
