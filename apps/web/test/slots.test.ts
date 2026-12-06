import { describe, expect, it } from "vitest";
import { defaultEndTime, endTimeOptions, startTimeOptions } from "../src/lib/timeline/slots";

describe("slots", () => {
  it("開始時刻はランチ 11:30–14:30・ディナー 17:00–22:30", () => {
    const opts = startTimeOptions();
    expect(opts[0]).toBe("11:30");
    expect(opts).toContain("14:30");
    expect(opts).not.toContain("15:00");
    expect(opts).toContain("17:00");
    expect(opts.at(-1)).toBe("22:30");
  });

  it("終了時刻は同じ営業時間帯の終わりまで", () => {
    expect(endTimeOptions("14:00")).toEqual(["14:30", "15:00"]);
    expect(endTimeOptions("22:00")).toEqual(["22:30", "23:00"]);
  });

  it("既定の終了は2時間後、営業終了で打ち切り", () => {
    expect(defaultEndTime("19:00")).toBe("21:00");
    expect(defaultEndTime("14:00")).toBe("15:00");
  });
});
