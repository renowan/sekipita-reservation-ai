import type { Reservation } from "@sekipita/shared";
import { describe, expect, it } from "vitest";
import { describeChanges } from "../src/lib/ai/format";
import { toHistory, type ChatItem } from "../src/lib/store/ai-chat";

const r = (o: Partial<Reservation>): Reservation => ({
  id: "a",
  tableId: "T1",
  groupId: null,
  reservationDate: "2026-12-08",
  startTime: "18:00",
  endTime: "20:00",
  guestName: "森",
  partySize: 2,
  status: "confirmed",
  notes: "",
  createdBy: "ai",
  version: 1,
  createdAt: "",
  updatedAt: "",
  ...o,
});

describe("describeChanges", () => {
  it("結合予約の作成は1行にまとめる", () => {
    const lines = describeChanges([
      { type: "create", after: r({ id: "1", tableId: "T5", groupId: "g", partySize: 8 }) },
      { type: "create", after: r({ id: "2", tableId: "T4", groupId: "g", partySize: 8 }) },
    ]);
    expect(lines).toEqual([expect.objectContaining({ kind: "create", title: "森", detail: "8名・12/8 18:00–20:00・T4+T5" })]);
  });

  it("変更は変わった項目だけを書く", () => {
    const [line] = describeChanges([{ type: "update", before: r({}), after: r({ startTime: "18:30", endTime: "20:30", tableId: "T3" }) }]);
    expect(line!.detail).toBe("12/8 T3・18:00–20:00 → 18:30–20:30・T1 → T3");
  });
});

describe("toHistory", () => {
  const user = (text: string): ChatItem => ({ id: text, role: "user", text });
  const ai = (text: string, extra: Partial<Extract<ChatItem, { role: "assistant" }>> = {}): ChatItem => ({
    id: text,
    role: "assistant",
    text,
    toolCalls: [],
    proposal: null,
    proposalState: "pending",
    ...extra,
  });

  it("エラー表示は除き、提案の扱いを書き添える", () => {
    const proposal = { summary: "林様を追加", operations: [], changes: [], warnings: [] };
    const h = toHistory([user("a"), ai("失敗", { error: true }), user("b"), ai("案です", { proposal, proposalState: "applied" })]);
    expect(h).toEqual([
      { role: "user", text: "a" },
      { role: "user", text: "b" },
      { role: "assistant", text: "案です\n（提案「林様を追加」: スタッフが適用済み）" },
    ]);
  });

  it("上限件数に切り詰め、先頭は user から", () => {
    const items = Array.from({ length: 12 }, (_, i) => (i % 2 ? ai(`a${i}`) : user(`u${i}`)));
    const h = toHistory(items);
    expect(h[0]!.role).toBe("user");
    expect(h.length).toBeLessThanOrEqual(10);
  });
});
