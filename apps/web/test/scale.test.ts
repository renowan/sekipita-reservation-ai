import { describe, expect, it } from "vitest";
import { GRID_DENSITY } from "../src/lib/design/grid";
import { buildTimeScale } from "../src/lib/timeline/scale";

const m = GRID_DENSITY.compact; // slot 44px / band 24px

describe("buildTimeScale", () => {
  it("すべて: ランチ7スロット + 休憩帯 + ディナー12スロット", () => {
    const s = buildTimeScale("all", m);
    expect(s.width).toBe(7 * 44 + 24 + 12 * 44);
    expect(s.toX("11:30")).toBe(0);
    expect(s.toX("15:00")).toBe(7 * 44);
    expect(s.toX("17:00")).toBe(7 * 44 + 24);
    expect(s.toX("19:00")).toBe(7 * 44 + 24 + 4 * 44);
  });

  it("休憩時間・範囲外の時刻は端に寄せる", () => {
    const s = buildTimeScale("all", m);
    expect(s.toX("16:00")).toBe(7 * 44);
    expect(s.toX("10:00")).toBe(0);
    expect(s.toX("23:30")).toBe(s.width);
  });

  it("ディナーのみ: 17:00 が原点", () => {
    const s = buildTimeScale("dinner", m);
    expect(s.toX("17:00")).toBe(0);
    expect(s.width).toBe(12 * 44);
    expect(s.isVisible("12:00", "13:30")).toBe(false);
    expect(s.isVisible("18:00", "20:00")).toBe(true);
  });

  it("fromX はスロット境界に吸着し、休憩帯は近い側へ寄せる", () => {
    const s = buildTimeScale("all", m);
    expect(s.fromX(s.toX("19:00") + 10)).toBe(19 * 60);
    expect(s.fromX(s.toX("19:00") + 30)).toBe(19 * 60 + 30);
    expect(s.fromX(7 * 44 + 5)).toBe(15 * 60);
    expect(s.fromX(7 * 44 + 20)).toBe(17 * 60);
  });

  it("見出しラベルは区間の始端と毎正時", () => {
    const s = buildTimeScale("lunch", m);
    expect(s.labels.map((l) => [l.time, l.align])).toEqual([
      ["11:30", "start"],
      ["13:00", "center"],
      ["14:00", "center"],
      ["15:00", "end"],
    ]);
  });
});

describe("slotAt", () => {
  const s = buildTimeScale("all", m);
  it("クリック位置を含むスロットの開始時刻（切り捨て）", () => {
    expect(s.slotAt(s.toX("19:00") + 1)).toBe(19 * 60);
    expect(s.slotAt(s.toX("19:00") + 43)).toBe(19 * 60);
    expect(s.slotAt(s.toX("19:30"))).toBe(19 * 60 + 30);
  });
  it("休憩帯と範囲外は null", () => {
    expect(s.slotAt(7 * 44 + 10)).toBeNull();
    expect(s.slotAt(-1)).toBeNull();
    expect(s.slotAt(s.width)).toBeNull();
  });
});
