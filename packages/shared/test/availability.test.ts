import { describe, expect, it } from "vitest";
import { formatAvailability, searchAvailability, type RangeAvailabilityQuery } from "../src";
import { makeReservation, tables } from "./fixtures";

// 2026-12-07 は月曜
const now = { today: "2026-12-07", minutes: 10 * 60 };
const query = (o: Partial<RangeAvailabilityQuery> = {}): RangeAvailabilityQuery => ({
  dateFrom: "2026-12-07",
  dateTo: "2026-12-09",
  timeFrom: "19:00",
  timeTo: "19:30",
  partySize: 2,
  area: "counter",
  durationMinutes: null,
  weekdays: null,
  ...o,
});
const ok = (r: ReturnType<typeof searchAvailability>) => {
  if (!r.ok) throw new Error(r.reason);
  return r;
};

describe("searchAvailability", () => {
  it("日ごと・開始時刻ごとに、入れる席を返す", () => {
    const rs = [
      makeReservation({ tableId: "C1", reservationDate: "2026-12-08", startTime: "19:00", endTime: "21:00" }),
      makeReservation({ tableId: "C1", reservationDate: "2026-12-09", startTime: "18:00", endTime: "22:00" }),
      makeReservation({ tableId: "C2", reservationDate: "2026-12-09", startTime: "18:00", endTime: "22:00" }),
    ];
    const r = ok(searchAvailability(rs, tables, query(), now));
    expect(r.days.map((d) => [d.date, d.slots.map((s) => `${s.start} ${s.options.join(",")}`)])).toEqual([
      ["2026-12-07", ["19:00 C1,C2", "19:30 C1,C2"]],
      ["2026-12-08", ["19:00 C2", "19:30 C2"]],
      ["2026-12-09", []],
    ]);
  });

  it("取り消し済みの予約は空きとして扱う", () => {
    const rs = [makeReservation({ tableId: "C1", reservationDate: "2026-12-07", startTime: "19:00", endTime: "21:00", status: "cancelled" })];
    const r = ok(searchAvailability(rs, tables, query({ dateTo: "2026-12-07", timeTo: "19:00" }), now));
    expect(r.days[0]!.slots[0]!.options).toEqual(["C1", "C2"]);
  });

  it("1卓で足りなければ結合席を返す", () => {
    const r = ok(searchAvailability([], tables, query({ partySize: 8, area: "center", dateTo: "2026-12-07", timeTo: "19:00" }), now));
    expect(r.days[0]!.slots[0]!.options).toEqual(["T4+T5"]);
  });

  it("曜日で絞り込み、過去の日と過ぎた時刻は除く", () => {
    const r = ok(
      searchAvailability([], tables, query({ dateFrom: "2026-12-01", dateTo: "2026-12-13", weekdays: ["sat", "sun"] }), {
        today: "2026-12-07",
        minutes: 0,
      }),
    );
    expect(r.dateFrom).toBe("2026-12-07");
    expect(r.days.map((d) => d.date)).toEqual(["2026-12-12", "2026-12-13"]);

    const late = ok(searchAvailability([], tables, query({ dateTo: "2026-12-07" }), { today: "2026-12-07", minutes: 19 * 60 }));
    expect(late.days[0]!.slots.map((s) => s.start)).toEqual(["19:30"]);
  });

  it("滞在時間の指定がなければ営業終了で打ち切り、指定があれば収まらない枠を除く", () => {
    const base = { dateTo: "2026-12-07", timeFrom: "21:30", timeTo: "22:30" };
    const r = ok(searchAvailability([], tables, query(base), now));
    expect(r.days[0]!.slots.map((s) => `${s.start}-${s.end}`)).toEqual(["21:30-23:00", "22:00-23:00", "22:30-23:00"]);
    const fixed = ok(searchAvailability([], tables, query({ ...base, durationMinutes: 90 }), now));
    expect(fixed.days[0]!.slots.map((s) => s.start)).toEqual(["21:30"]);
  });

  it("時間帯の指定がなければ、休憩時間を除く営業時間すべてを調べる", () => {
    const r = ok(searchAvailability([], tables, query({ dateFrom: "2026-12-08", dateTo: "2026-12-08", timeFrom: null, timeTo: null }), now));
    const starts = r.days[0]!.slots.map((s) => s.start);
    expect(starts[0]).toBe("11:30");
    expect(starts).not.toContain("15:00");
    expect(starts).not.toContain("16:30");
    expect(starts.at(-1)).toBe("22:30");
  });

  it("不正な条件はエラーにする", () => {
    expect(searchAvailability([], tables, query({ dateFrom: "2026-12-07", dateTo: "2027-01-07" }), now).ok).toBe(false);
    expect(searchAvailability([], tables, query({ dateFrom: "2026-12-09", dateTo: "2026-12-08" }), now).ok).toBe(false);
    expect(searchAvailability([], tables, query({ dateFrom: "2026-12-01", dateTo: "2026-12-06" }), now).ok).toBe(false);
    expect(searchAvailability([], tables, query({ timeFrom: "19:15" }), now).ok).toBe(false);
    expect(searchAvailability([], tables, query({ durationMinutes: 45 }), now).ok).toBe(false);
  });
});

describe("formatAvailability", () => {
  it("連続する枠をまとめ、空きなしの日は日付だけ並べる", () => {
    const rs = [
      makeReservation({ tableId: "C1", reservationDate: "2026-12-08", startTime: "17:00", endTime: "19:00" }),
      makeReservation({ tableId: "C1", reservationDate: "2026-12-09", startTime: "17:00", endTime: "23:00" }),
      makeReservation({ tableId: "C2", reservationDate: "2026-12-09", startTime: "17:00", endTime: "23:00" }),
    ];
    const r = ok(searchAvailability(rs, tables, query({ timeFrom: "17:00", timeTo: "19:00" }), now));
    expect(formatAvailability(r).split("\n").slice(2)).toEqual([
      "12/7(月) 17:00〜19:00 C1,C2",
      "12/8(火) 17:00〜18:30 C2 / 19:00 C1,C2",
      "空きなし: 12/9(水)",
    ]);
  });

  it("空きのある日が多いときは上限で切る", () => {
    const r = ok(searchAvailability([], tables, query({ dateTo: "2026-12-20" }), now));
    const text = formatAvailability(r, 3);
    expect(text).toContain("空きあり14日");
    expect(text).toContain("ほか11日も空きあり");
    expect(text.split("\n")).toHaveLength(2 + 3 + 1);
  });
});
