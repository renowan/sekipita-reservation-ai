import { SERVICE_PERIODS, SLOT_MINUTES, type ServicePeriodId } from "./constants";
import type { Reservation } from "./schemas";
import { fromMinutes, toMinutes } from "./time";

export type ReservationMarker = "anniversary" | "allergy" | "note" | "group";

const ANNIVERSARY = /記念日|誕生日|周年|プロポーズ|バースデー/;
const ALLERGY = /アレルギー|ベジタリアン|ヴィーガン|グルテン/;

/** 備考と結合情報からブロックに出すマーカーを判定する */
export function detectMarkers(r: Pick<Reservation, "notes" | "groupId">): ReservationMarker[] {
  const markers: ReservationMarker[] = [];
  if (r.groupId) markers.push("group");
  if (ANNIVERSARY.test(r.notes)) markers.push("anniversary");
  if (ALLERGY.test(r.notes)) markers.push("allergy");
  if (r.notes.trim() && !markers.some((m) => m === "anniversary" || m === "allergy")) markers.push("note");
  return markers;
}

/** 結合予約（複数卓）を1件にまとめた予約単位 */
export type Booking = {
  key: string;
  reservations: Reservation[];
  tableIds: string[];
  guestName: string;
  partySize: number;
  status: Reservation["status"];
  startTime: string;
  endTime: string;
  notes: string;
  period: ServicePeriodId | null;
};

export function periodOf(startTime: string): ServicePeriodId | null {
  const m = toMinutes(startTime);
  return SERVICE_PERIODS.find((p) => m >= toMinutes(p.start) && m < toMinutes(p.end))?.id ?? null;
}

export function toBookings(reservations: Reservation[]): Booking[] {
  const groups = new Map<string, Reservation[]>();
  for (const r of reservations) {
    const key = r.groupId ?? r.id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.entries()]
    .map(([key, rs]) => {
      const head = rs[0]!;
      return {
        key,
        reservations: rs,
        tableIds: rs.map((r) => r.tableId).sort(),
        guestName: head.guestName,
        partySize: head.partySize,
        status: head.status,
        startTime: head.startTime,
        endTime: head.endTime,
        notes: head.notes,
        period: periodOf(head.startTime),
      };
    })
    .sort((a, b) => toMinutes(a.startTime) - toMinutes(b.startTime) || a.tableIds[0]!.localeCompare(b.tableIds[0]!));
}

export type DaySummary = {
  bookings: number;
  guests: number;
  byPeriod: Record<ServicePeriodId, { bookings: number; guests: number }>;
  byStatus: Record<Reservation["status"], number>;
  /** 30分ごとの利用卓数（ピーク表示・混雑グラフ用） */
  occupancy: { time: string; tables: number }[];
  peak: { tables: number; start: string; end: string } | null;
  /** 現在時刻を渡したときのみ */
  inUse: { tables: number; guests: number } | null;
  next: { startTime: string; bookings: Booking[] } | null;
  attention: { tentative: number; allergy: number; anniversary: number };
};

/**
 * 1日分の予約サマリー。キャンセルは件数・人数・利用状況から除外し、byStatus にのみ数える。
 * @param nowMinutes 店舗時刻の「今」（0時からの分）。対象日が今日でなければ null
 */
export function summarizeDay(reservations: Reservation[], nowMinutes: number | null): DaySummary {
  const all = toBookings(reservations);
  const active = all.filter((b) => b.status !== "cancelled");

  const byPeriod = { lunch: { bookings: 0, guests: 0 }, dinner: { bookings: 0, guests: 0 } };
  for (const b of active) {
    if (!b.period) continue;
    byPeriod[b.period].bookings++;
    byPeriod[b.period].guests += b.partySize;
  }

  const byStatus = { confirmed: 0, tentative: 0, seated: 0, cancelled: 0 };
  for (const b of all) byStatus[b.status]++;

  const occupancy = SERVICE_PERIODS.flatMap((p) => {
    const slots = [];
    for (let m = toMinutes(p.start); m < toMinutes(p.end); m += SLOT_MINUTES) {
      const tables = active
        .filter((b) => toMinutes(b.startTime) <= m && m < toMinutes(b.endTime))
        .reduce((n, b) => n + b.tableIds.length, 0);
      slots.push({ time: fromMinutes(m), tables });
    }
    return slots;
  });

  const max = Math.max(0, ...occupancy.map((o) => o.tables));
  let peak: DaySummary["peak"] = null;
  if (max > 0) {
    const i = occupancy.findIndex((o) => o.tables === max);
    let j = i;
    while (occupancy[j + 1]?.tables === max && toMinutes(occupancy[j + 1]!.time) - toMinutes(occupancy[j]!.time) === SLOT_MINUTES) j++;
    peak = { tables: max, start: occupancy[i]!.time, end: fromMinutes(toMinutes(occupancy[j]!.time) + SLOT_MINUTES) };
  }

  let inUse: DaySummary["inUse"] = null;
  let next: DaySummary["next"] = null;
  if (nowMinutes !== null) {
    const seatedNow = active.filter((b) => toMinutes(b.startTime) <= nowMinutes && nowMinutes < toMinutes(b.endTime));
    inUse = {
      tables: seatedNow.reduce((n, b) => n + b.tableIds.length, 0),
      guests: seatedNow.reduce((n, b) => n + b.partySize, 0),
    };
    const upcoming = active.filter(
      (b) => (b.status === "confirmed" || b.status === "tentative") && toMinutes(b.startTime) > nowMinutes,
    );
    const first = upcoming[0];
    if (first) next = { startTime: first.startTime, bookings: upcoming.filter((b) => b.startTime === first.startTime) };
  }

  const markers = active.map((b) => detectMarkers(b.reservations[0]!));
  return {
    bookings: active.length,
    guests: active.reduce((n, b) => n + b.partySize, 0),
    byPeriod,
    byStatus,
    occupancy,
    peak,
    inUse,
    next,
    attention: {
      tentative: byStatus.tentative,
      allergy: markers.filter((m) => m.includes("allergy")).length,
      anniversary: markers.filter((m) => m.includes("anniversary")).length,
    },
  };
}

/** 店舗タイムゾーンでの現在時刻（0時からの分） */
export function nowMinutesInStore(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return get("hour") * 60 + get("minute");
}
