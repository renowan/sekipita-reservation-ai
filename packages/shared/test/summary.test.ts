import { describe, expect, it } from "vitest";
import { buildSeedReservations, detectMarkers, nowMinutesInStore, summarizeDay, toBookings, type Reservation } from "../src";
import { uuid } from "./fixtures";

const DATE = "2026-12-06";
const seed: Reservation[] = buildSeedReservations(DATE, uuid)
  .filter((r) => r.reservationDate === DATE)
  .map((r) => ({ ...r, id: uuid(), createdBy: "manual", version: 1, createdAt: "", updatedAt: "" }));

describe("detectMarkers", () => {
  it("備考のキーワードと結合情報から判定する", () => {
    expect(detectMarkers({ notes: "記念日（結婚5周年）", groupId: null })).toEqual(["anniversary"]);
    expect(detectMarkers({ notes: "えびアレルギー1名", groupId: null })).toEqual(["allergy"]);
    expect(detectMarkers({ notes: "窓際希望", groupId: null })).toEqual(["note"]);
    expect(detectMarkers({ notes: "T4+T5 結合", groupId: "g" })).toEqual(["group", "note"]);
    expect(detectMarkers({ notes: "", groupId: null })).toEqual([]);
  });
});

describe("toBookings", () => {
  it("結合予約は1件にまとめ、開始時刻順に並べる", () => {
    const bookings = toBookings(seed);
    expect(bookings).toHaveLength(11);
    expect(bookings.find((b) => b.guestName === "山本 大輔")?.tableIds).toEqual(["T4", "T5"]);
    expect(bookings[0]?.startTime).toBe("11:30");
  });
});

describe("summarizeDay", () => {
  it("シードの今日分（18:45 時点）", () => {
    const s = summarizeDay(seed, 18 * 60 + 45);
    expect(s.bookings).toBe(11);
    expect(s.guests).toBe(34);
    expect(s.byPeriod).toEqual({ lunch: { bookings: 4, guests: 12 }, dinner: { bookings: 7, guests: 22 } });
    expect(s.byStatus).toEqual({ confirmed: 8, tentative: 2, seated: 1, cancelled: 0 });
    expect(s.inUse).toEqual({ tables: 2, guests: 5 });
    expect(s.next?.startTime).toBe("19:00");
    expect(s.next?.bookings.map((b) => b.guestName)).toEqual(["中村 商事 様", "山本 大輔"]);
    expect(s.peak).toEqual({ tables: 6, start: "19:30", end: "21:00" });
    expect(s.attention).toEqual({ tentative: 2, allergy: 1, anniversary: 2 });
  });

  it("今日以外（now なし）は利用中・次の来店を出さない", () => {
    const s = summarizeDay(seed, null);
    expect(s.inUse).toBeNull();
    expect(s.next).toBeNull();
  });

  it("キャンセルは件数から除外し byStatus にだけ数える", () => {
    const cancelled = seed.map((r) => (r.guestName === "高橋 誠" ? { ...r, status: "cancelled" as const } : r));
    const s = summarizeDay(cancelled, null);
    expect(s.bookings).toBe(10);
    expect(s.byStatus.cancelled).toBe(1);
  });

  it("nowMinutesInStore は東京時刻", () => {
    expect(nowMinutesInStore(new Date("2026-12-06T09:45:00Z"))).toBe(18 * 60 + 45);
  });
});
