import { describe, expect, it } from "vitest";
import { GRID_DENSITY } from "../src/lib/design/grid";
import { computeDragPatch } from "../src/lib/timeline/drag";
import { buildTimeScale } from "../src/lib/timeline/scale";

const m = GRID_DENSITY.compact;
const scale = buildTimeScale("all", m);
const base = {
  scale,
  rowHeight: m.rowHeight,
  tableIds: ["T1", "T2", "T3"],
  lockTable: false,
  dy: 0,
};
const dinner = { startTime: "19:00", endTime: "21:00", tableId: "T2" };

describe("computeDragPatch", () => {
  it("move: 半スロット未満は動かない", () => {
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "move", dx: m.slotWidth * 0.4 })).toEqual({});
  });

  it("move: スロットに吸着して滞在時間を保つ", () => {
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "move", dx: m.slotWidth * 1.6 })).toEqual({
      startTime: "20:00",
      endTime: "22:00",
    });
  });

  it("move: 営業終了をはみ出す分は帯の内側に押し戻す", () => {
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "move", dx: m.slotWidth * 20 })).toEqual({
      startTime: "21:00",
      endTime: "23:00",
    });
  });

  it("move: 休憩帯をまたいでランチに移せる", () => {
    const lunch = { startTime: "13:00", endTime: "14:30", tableId: "T1" };
    const toDinner = scale.toX("17:30") - scale.toX("13:00");
    expect(computeDragPatch({ ...base, reservation: lunch, mode: "move", dx: toDinner })).toEqual({
      startTime: "17:30",
      endTime: "19:00",
    });
  });

  it("move: 縦方向は行単位で席を変え、端で止まる", () => {
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "move", dx: 0, dy: m.rowHeight * 0.7 })).toEqual({ tableId: "T3" });
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "move", dx: 0, dy: -m.rowHeight * 5 })).toEqual({ tableId: "T1" });
  });

  it("move: 結合予約は席を変えない", () => {
    expect(computeDragPatch({ ...base, lockTable: true, reservation: dinner, mode: "move", dx: 0, dy: m.rowHeight })).toEqual({});
  });

  it("resize: 終了だけ変わり、最短30分・営業終了まで", () => {
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "resize", dx: m.slotWidth })).toEqual({ endTime: "21:30" });
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "resize", dx: -m.slotWidth * 10 })).toEqual({ endTime: "19:30" });
    expect(computeDragPatch({ ...base, reservation: dinner, mode: "resize", dx: m.slotWidth * 10 })).toEqual({ endTime: "23:00" });
  });
});
