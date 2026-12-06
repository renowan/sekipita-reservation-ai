import { SLOT_MINUTES, STORE_TIME_ZONE } from "./constants";

/** "HH:MM" -> 0時からの分 */
export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** 0時からの分 -> "HH:MM" */
export function fromMinutes(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 時刻がスロット境界（30分刻み）に乗っているか */
export function isOnSlotBoundary(time: string): boolean {
  return toMinutes(time) % SLOT_MINUTES === 0;
}

/** [aStart, aEnd) と [bStart, bEnd) が重なるか */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return toMinutes(aStart) < toMinutes(bEnd) && toMinutes(bStart) < toMinutes(aEnd);
}

/** 店舗タイムゾーンでの日付 "YYYY-MM-DD" */
export function todayInStore(now: Date = new Date()): string {
  // en-CA ロケールは YYYY-MM-DD 形式で出力される
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: STORE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** "YYYY-MM-DD" に日数を加算 */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
