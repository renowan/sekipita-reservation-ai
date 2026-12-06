import { describe, expect, it } from "vitest";
import { addDays, fromMinutes, isOnSlotBoundary, rangesOverlap, toMinutes, todayInStore } from "../src";

describe("time", () => {
  it("toMinutes / fromMinutes は往復できる", () => {
    expect(toMinutes("19:30")).toBe(1170);
    expect(fromMinutes(1170)).toBe("19:30");
    expect(fromMinutes(toMinutes("09:00"))).toBe("09:00");
  });

  it("30分刻みの判定", () => {
    expect(isOnSlotBoundary("18:30")).toBe(true);
    expect(isOnSlotBoundary("18:15")).toBe(false);
  });

  it("半開区間で重なりを判定する（終了と開始が同時刻なら重ならない）", () => {
    expect(rangesOverlap("18:00", "20:00", "19:00", "21:00")).toBe(true);
    expect(rangesOverlap("18:00", "20:00", "20:00", "21:00")).toBe(false);
    expect(rangesOverlap("18:00", "20:00", "17:00", "18:00")).toBe(false);
  });

  it("addDays は月・年をまたげる", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("todayInStore は東京時間で日付を決める", () => {
    // UTC 2026-12-05 15:30 は 東京 2026-12-06 00:30
    expect(todayInStore(new Date("2026-12-05T15:30:00Z"))).toBe("2026-12-06");
  });
});
